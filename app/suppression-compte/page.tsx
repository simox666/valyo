import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Supprimer son compte",
  description: "Comment supprimer votre compte Valyo et les données associées, depuis l’application ou par e-mail.",
  alternates: { canonical: "/suppression-compte" },
};

const CONTACT = "rgpd@valyo.si";

// Page exigée par les boutiques d'applications : elle doit dire, sans connexion, comment demander
// la suppression du compte et ce que deviennent les données. Le détail reste dans /confidentialite.
export default function DeleteAccountHelpPage() {
  return (
    <article className="space-y-5 leading-relaxed">
      <h1 className="text-2xl font-bold sm:text-[28px]">Supprimer son compte Valyo</h1>
      <p>
        Cette page concerne l’application et le site Valyo, édités par M2S Consulting. Vous pouvez supprimer votre compte vous-même,
        à tout moment, ou nous le demander par e-mail.
      </p>

      <h2 className="text-lg font-bold">Depuis l’application ou le site</h2>
      <ol className="list-decimal space-y-1 pl-5">
        <li>Connectez-vous à Valyo.</li>
        <li>Ouvrez le menu de votre compte, puis <Link href="/parametres" className="btn-link">Paramètres</Link>.</li>
        <li>En bas de la page, choisissez « Supprimer mon compte » et confirmez.</li>
      </ol>
      <p>
        La suppression est immédiate et définitive. Si vous êtes propriétaire d’un salon actif, il faut d’abord le confier à un autre
        membre ou l’archiver.
      </p>

      <h2 className="text-lg font-bold">Par e-mail</h2>
      <p>
        Si vous ne pouvez plus vous connecter, écrivez à <a href={`mailto:${CONTACT}`} className="btn-link">{CONTACT}</a> depuis
        l’adresse e-mail du compte. Nous le supprimons sous 30 jours et vous le confirmons.
      </p>

      <h2 className="text-lg font-bold">Ce qui est supprimé</h2>
      <ul className="list-disc space-y-1 pl-5">
        <li>votre adresse e-mail, y compris dans les traces de connexion ;</li>
        <li>votre profil (pseudonyme, nom affiché, présentation, photo, bannière, liens, thèmes suivis) ;</li>
        <li>vos abonnements, vos messages privés, vos notifications et vos messages vocaux ;</li>
        <li>vos scores aux jeux, votre historique de présence et l’abonnement de vos appareils aux notifications.</li>
      </ul>

      <h2 className="text-lg font-bold">Ce qui reste</h2>
      <p>
        Vos publications, commentaires et messages de salon écrits restent visibles pour la continuité des discussions, attribués à
        « Membre supprimé », sans lien vers vous. Si vous ne voulez pas qu’ils restent, supprimez-les avant de supprimer le compte.
        L’historique de modération (signalements et sanctions) est conservé, sans votre adresse e-mail, pour protéger la communauté.
      </p>

      <p>
        Le détail des données et des durées de conservation figure dans la page{" "}
        <Link href="/confidentialite" className="btn-link">Confidentialité</Link>.
      </p>
    </article>
  );
}
