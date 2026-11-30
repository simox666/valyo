"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/client";

/** Sur une carte d'article : « ne plus voir cette source dans mon fil ». Demande confirmation, réversible dans les paramètres. */
export function MuteSourceButton({ source }: { source: string }) {
  const router = useRouter();
  const box = useRef<HTMLSpanElement>(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!open) return;
    const close = (event: PointerEvent) => { if (!box.current?.contains(event.target as Node)) setOpen(false); };
    const key = (event: KeyboardEvent) => { if (event.key === "Escape") setOpen(false); };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", key);
    return () => { document.removeEventListener("pointerdown", close); document.removeEventListener("keydown", key); };
  }, [open]);

  async function mute() {
    setBusy(true);
    setError("");
    const result = await api("POST", "/api/me/sources", { source, muted: true });
    setBusy(false);
    if (!result.ok) { setError(result.data.error ?? "Action impossible."); return; }
    setOpen(false);
    router.refresh(); // le fil se recharge sans les articles de cette source
  }

  return (
    <span ref={box} className="relative shrink-0">
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-label={`Options pour ${source}`} title="Masquer cette source"
        className="flex h-8 w-8 items-center justify-center rounded-md text-muted hover:bg-chip hover:text-ink">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden><circle cx="5" cy="12" r="1.8" /><circle cx="12" cy="12" r="1.8" /><circle cx="19" cy="12" r="1.8" /></svg>
      </button>
      {open && (
        <span role="dialog" aria-label={`Masquer ${source}`} className="absolute right-0 top-full z-20 mt-1 block w-72 max-w-[calc(100vw-3rem)] rounded-card bg-white p-4 text-left shadow-lg ring-1 ring-line">
          <span className="block text-sm font-semibold text-ink">Ne plus voir {source} ?</span>
          <span className="mt-1 block text-sm text-soft">Ses articles disparaîtront de votre fil et de votre radio. Vous pourrez la réafficher dans vos paramètres.</span>
          <span className="mt-3 flex flex-wrap gap-2">
            <button type="button" onClick={mute} disabled={busy} className="btn-primary px-3 py-2">{busy ? "Un instant…" : "Masquer cette source"}</button>
            <button type="button" onClick={() => setOpen(false)} className="btn-secondary px-3 py-2">Annuler</button>
          </span>
          {error && <span role="alert" className="error-text block">{error}</span>}
        </span>
      )}
    </span>
  );
}
