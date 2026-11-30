import type { Metadata } from "next";
import Link from "next/link";
import { UnsubscribeForm } from "./UnsubscribeForm";

export const metadata: Metadata = { title: "Se désabonner", robots: { index: false } };

const LABELS = { messages: "les avis de messages privés", abonnements: "les avis de nouveaux abonnés" } as const;

/** Arrivée depuis le lien d'un e-mail : un bouton à confirmer (un simple chargement de page ne désabonne pas). */
export default async function UnsubscribePage({ searchParams }: { searchParams: Promise<{ u?: string; t?: string; type?: string }> }) {
  const { u = "", t = "", type = "" } = await searchParams;
  const kind = type === "messages" || type === "abonnements" ? type : null;
  return (
    <div className="card mx-auto max-w-lg space-y-3 p-6">
      <h1 className="text-2xl font-bold">Se désabonner</h1>
      {kind && u && t ? (
        <UnsubscribeForm userId={u} token={t} kind={kind} label={LABELS[kind]} />
      ) : (
        <p className="text-soft">Ce lien de désabonnement est incomplet. Vous pouvez régler vos e-mails dans <Link href="/parametres#emails-titre" className="btn-link">vos paramètres</Link>.</p>
      )}
    </div>
  );
}
