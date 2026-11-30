"use client";

import { useState } from "react";

type Kind = "messages" | "abonnements";
const ROWS: [Kind, string, string][] = [
  ["messages", "Un membre m’envoie un message privé", "Quelques minutes après le message, seulement si vous ne l’avez pas lu entre-temps. L’e-mail ne contient jamais le texte du message."],
  ["abonnements", "Un membre s’abonne à moi", "Un e-mail par nouvel abonné."],
];

/** Avis par e-mail : chaque case s'enregistre dès qu'on la touche. */
export function EmailPrefs({ initial }: { initial: Record<Kind, boolean> }) {
  const [prefs, setPrefs] = useState(initial);
  const [note, setNote] = useState("");
  async function toggle(kind: Kind, on: boolean) {
    const before = prefs;
    setPrefs({ ...prefs, [kind]: on });
    setNote("");
    try {
      const response = await fetch("/api/me/emails", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind, on }) });
      if (!response.ok) throw new Error();
      setNote("Enregistré.");
    } catch {
      setPrefs(before);
      setNote("Le réglage n’a pas pu être enregistré.");
    }
  }
  return (
    <div className="space-y-3">
      {ROWS.map(([kind, label, hint]) => (
        <label key={kind} className="flex cursor-pointer items-start gap-3">
          <input type="checkbox" checked={prefs[kind]} onChange={(e) => toggle(kind, e.target.checked)} className="mt-1 h-5 w-5 shrink-0 accent-[rgb(var(--c-accent))]" />
          <span><span className="block font-semibold">{label}</span><span className="block text-sm text-soft">{hint}</span></span>
        </label>
      ))}
      <p role="status" className="min-h-5 text-sm text-muted">{note}</p>
    </div>
  );
}
