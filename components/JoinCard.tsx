// Invitation à s'inscrire, montrée aux seuls visiteurs sans compte au bas d'un article :
// la plupart arrivent d'un moteur de recherche sur cette page et ne savent pas ce qu'est Valyo.

import Link from "next/link";

const REASONS = [
  ["Un fil à votre goût", "l’actualité IA, espace, sciences et tech, triée selon vos thèmes."],
  ["La discussion", "commentez, posez vos questions, rejoignez les salons."],
  ["Les jeux", "le défi du jour et le classement des Valyors."],
] as const;

export function JoinCard({ next }: { next: string }) {
  return (
    <aside aria-labelledby="rejoindre-titre" className="card overflow-hidden border-l-4 border-accent p-5 sm:p-6">
      <p className="label-mono text-accent">Vous lisez Valyo</p>
      <h2 id="rejoindre-titre" className="mt-1 text-xl font-bold leading-snug">Le réseau des passionnés de tech et de sciences</h2>
      <ul className="mt-3 space-y-1.5 text-sm text-soft">
        {REASONS.map(([title, text]) => (
          <li key={title}><strong className="font-semibold text-ink">{title}</strong> : {text}</li>
        ))}
      </ul>
      <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2">
        <Link href={`/connexion?next=${encodeURIComponent(next)}`} className="btn-primary">Créer un compte gratuit</Link>
        <Link href="/" className="btn-link">Voir le fil d’abord</Link>
      </div>
      <p className="mt-3 text-xs text-muted">Une adresse e-mail suffit, sans mot de passe. Elle n’est jamais affichée.</p>
    </aside>
  );
}
