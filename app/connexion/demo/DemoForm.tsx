"use client";

import { useState } from "react";
import { api } from "@/lib/client";

export function DemoForm() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    const result = await api<{ next?: string }>("POST", "/api/auth/demo", { email, password });
    if (result.ok) {
      // Rechargement complet : toute l'interface repart avec la session ouverte.
      window.location.assign(result.data.next ?? "/");
      return;
    }
    setBusy(false);
    setError(result.data.error ?? "Une erreur est survenue.");
  }

  return (
    <form onSubmit={submit} className="mt-6 space-y-4" noValidate>
      <div>
        <label htmlFor="demo-email" className="label">Identifiant</label>
        <input id="demo-email" type="email" autoComplete="username" autoCapitalize="none" required value={email}
          onChange={(e) => setEmail(e.target.value)} className="field" />
      </div>
      <div>
        <label htmlFor="demo-password" className="label">Mot de passe</label>
        <input id="demo-password" type="password" autoComplete="current-password" required value={password}
          onChange={(e) => setPassword(e.target.value)} className={`field ${error ? "field-invalid" : ""}`} aria-invalid={Boolean(error)} />
        {error && <p role="alert" className="error-text">{error}</p>}
      </div>
      <button type="submit" disabled={busy || !email || !password} className="btn-primary w-full">
        {busy ? "Connexion…" : "Se connecter"}
      </button>
    </form>
  );
}
