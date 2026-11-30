"use client";

import Link from "next/link";
import { useState } from "react";

export function UnsubscribeForm({ userId, token, kind, label }: { userId: string; token: string; kind: string; label: string }) {
  const [state, setState] = useState<"idle" | "busy" | "done" | "error">("idle");
  async function confirm() {
    setState("busy");
    try {
      const response = await fetch(`/api/desabonnement?u=${encodeURIComponent(userId)}&t=${encodeURIComponent(token)}&type=${kind}`, { method: "POST" });
      setState(response.ok ? "done" : "error");
    } catch { setState("error"); }
  }
  if (state === "done") return <p role="status">C’est fait : vous ne recevrez plus {label} par e-mail. Vous pouvez les réactiver à tout moment dans <Link href="/parametres#emails-titre" className="btn-link">vos paramètres</Link>.</p>;
  return (
    <>
      <p className="text-soft">Ne plus recevoir {label} par e-mail ? Les notifications sur le site ne changent pas.</p>
      <button type="button" onClick={confirm} disabled={state === "busy"} className="btn-primary">{state === "busy" ? "Un instant…" : "Oui, me désabonner"}</button>
      {state === "error" && <p role="alert" className="error-text">Ce lien n’est plus valable. Réglez vos e-mails dans <Link href="/parametres#emails-titre" className="btn-link">vos paramètres</Link>.</p>}
    </>
  );
}
