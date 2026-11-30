"use client";

import { useState } from "react";

/** Sources d'actualités affichées dans mon fil : décocher masque la source, pour moi seulement. */
export function SourcePrefs({ sources, initialMuted }: { sources: string[]; initialMuted: string[] }) {
  const [muted, setMuted] = useState(new Set(initialMuted));
  const [note, setNote] = useState("");
  async function toggle(source: string, shown: boolean) {
    const before = muted;
    const next = new Set(muted);
    if (shown) next.delete(source); else next.add(source);
    setMuted(next);
    setNote("");
    try {
      const response = await fetch("/api/me/sources", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ source, muted: !shown }) });
      if (!response.ok) throw new Error();
      setNote(shown ? `${source} est de nouveau affichée.` : `${source} est masquée de votre fil.`);
    } catch {
      setMuted(before);
      setNote("Le réglage n’a pas pu être enregistré.");
    }
  }
  return (
    <div>
      <ul className="grid gap-x-6 gap-y-2 sm:grid-cols-2">
        {sources.map((source) => (
          <li key={source}>
            <label className="flex cursor-pointer items-center gap-3">
              <input type="checkbox" checked={!muted.has(source)} onChange={(e) => toggle(source, e.target.checked)} className="h-5 w-5 shrink-0 accent-[rgb(var(--c-accent))]" />
              <span className={muted.has(source) ? "text-muted line-through" : ""}>{source}</span>
            </label>
          </li>
        ))}
      </ul>
      <p role="status" className="mt-3 min-h-5 text-sm text-muted">{note}</p>
    </div>
  );
}
