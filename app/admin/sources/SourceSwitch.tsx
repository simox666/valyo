"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "@/lib/client";

export function SourceSwitch({ id, name, enabled }: { id: string; name: string; enabled: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function toggle() {
    setBusy(true);
    setError("");
    const result = await api("POST", "/api/admin/actus-sources", { id, enabled: !enabled });
    setBusy(false);
    if (!result.ok) { setError(result.data.error ?? "Action impossible."); return; }
    router.refresh();
  }
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <span className={`chip ${enabled ? "bg-success-soft text-success" : ""}`}>{enabled ? "Active" : "Coupée"}</span>
      <button type="button" onClick={toggle} disabled={busy} aria-label={`${enabled ? "Couper" : "Réactiver"} ${name}`} className={enabled ? "btn-link text-red-700" : "btn-link"}>
        {busy ? "…" : enabled ? "Couper" : "Réactiver"}
      </button>
      {error && <span role="alert" className="error-text">{error}</span>}
    </span>
  );
}
