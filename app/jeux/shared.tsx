"use client";

// Ce que partagent tous les jeux : l'envoi de la partie au serveur et la note de points en fin de partie.

import Link from "next/link";
import { useState } from "react";
import type { Game } from "@/lib/jeux/tirage.ts";

/** Ce que le serveur a fait de la partie : points gagnés, ou partie déjà comptée aujourd'hui. */
export type Outcome = { state: "sending" } | { state: "done"; counted: boolean; points: number; streakBonus: number } | { state: "error" } | null;

export async function sendScore(body: { game: Game; seed: string; theme?: string; day?: string; picks: number[] | number[][] }): Promise<Outcome> {
  try {
    const response = await fetch("/api/jeux", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    if (!response.ok) return { state: "error" };
    const data = await response.json();
    return { state: "done", counted: Boolean(data.counted), points: Number(data.points) || 0, streakBonus: Number(data.streakBonus) || 0 };
  } catch {
    return { state: "error" };
  }
}

/** Partage d'un score : feuille de partage du téléphone si elle existe, sinon copie du texte. */
export function ShareScore({ game, score, total }: { game: string; score: number; total: number }) {
  const [copied, setCopied] = useState(false);
  async function share() {
    const text = `${game} sur Valyo : ${score}/${total}. À vous de jouer !\n${window.location.origin}/jeux`;
    try {
      if (navigator.share) { await navigator.share({ text }); return; }
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch { /* Partage annulé ou presse-papiers refusé : rien à faire. */ }
  }
  return <button type="button" onClick={share} className="btn-secondary">{copied ? "Score copié" : "Partager mon score"}</button>;
}

/** `daily` : la partie est le défi du jour, qui sera compté à la connexion (il est gardé dans le navigateur). */
export function PointsNote({ outcome, isMember, daily = false }: { outcome: Outcome; isMember: boolean; daily?: boolean }) {
  if (!isMember) {
    return (
      <div className="mx-auto mt-4 max-w-md rounded-card bg-accent-soft p-4">
        <p className="font-semibold">Ce score ne compte pas encore au classement.</p>
        <p className="mt-1 text-sm text-soft">
          {daily
            ? "Créez un compte gratuit : votre défi d’aujourd’hui sera compté, et votre série de jours gardée."
            : "Créez un compte gratuit pour marquer des points et vous mesurer aux autres Valyors."}
        </p>
        <Link href="/connexion?next=/jeux" className="btn-primary mt-3">Entrer au classement</Link>
      </div>
    );
  }
  if (!outcome || outcome.state === "sending") return <p className="mt-3 text-sm text-muted">Calcul des points…</p>;
  if (outcome.state === "error") return <p className="mt-3 text-sm text-muted">Les points n’ont pas pu être enregistrés cette fois.</p>;
  return outcome.counted
    ? <p className="mt-3 text-sm font-semibold text-accent">+{outcome.points} points au classement{outcome.streakBonus > 0 ? ` (dont ${outcome.streakBonus} de série)` : ""}</p>
    : <p className="mt-3 text-sm text-muted">Partie déjà comptée pour ce jeu : seule la première rapporte des points.</p>;
}

export function scoreMessage(score: number, total: number): string {
  const ratio = score / total;
  if (ratio === 1) return "Sans faute ! Vous avez votre place dans les salons.";
  if (ratio >= 0.75) return "Très solide. Encore une partie et c'est le sans-faute ?";
  if (ratio >= 0.5) return "Pas mal du tout — les explications aident à progresser.";
  return "L'occasion d'apprendre ! Suivez les thèmes sur Valyo pour creuser le sujet.";
}

/** Écran de fin commun aux jeux visuels. */
export function EndScreen({ title, score, total, unit, outcome, isMember, onReplay, onExit }: {
  title: string;
  score: number;
  total: number;
  /** Ce que compte le score : « objets bien placés », « points de courbe justes »… */
  unit: string;
  outcome: Outcome;
  isMember: boolean;
  onReplay: () => void;
  onExit: () => void;
}) {
  return (
    <section className="card p-6 text-center" aria-live="polite">
      <p className="label-mono text-accent">{title}</p>
      <p className="mt-3 text-4xl font-bold">{score} / {total}</p>
      <p className="mt-1 text-sm text-muted">{unit}</p>
      <p className="mt-2 text-soft">{scoreMessage(score, total)}</p>
      <PointsNote outcome={outcome} isMember={isMember} />
      <div className="mt-5 flex flex-wrap justify-center gap-2">
        <button type="button" onClick={onReplay} className="btn-primary">Rejouer</button>
        <ShareScore game={title} score={score} total={total} />
        <button type="button" onClick={onExit} className="btn-secondary">Changer de jeu</button>
      </div>
    </section>
  );
}

/** Ce que reçoit chaque jeu visuel de la page. */
export interface VisualGameProps {
  /** Graine de la partie : le parent remonte le composant (key) à chaque nouvelle graine. */
  seed: string;
  themeNames: Map<string, string>;
  isMember: boolean;
  outcome: Outcome;
  /** Fin de partie : une ligne de réponses par manche. */
  onFinish: (picks: number[][]) => void;
  onReplay: () => void;
  onExit: () => void;
}
