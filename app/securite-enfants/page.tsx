import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Sécurité des enfants",
  description: "Les normes de Valyo contre l’exploitation et les abus sexuels sur mineurs : ce qui est interdit, comment signaler, ce que nous faisons.",
  alternates: { canonical: "/securite-enfants" },
};

const CONTACT = "rgpd@valyo.si";

// Normes publiées contre l'exploitation et les abus sexuels sur mineurs, exigées des réseaux sociaux
// par les boutiques d'applications. Les règles générales restent dans /regles.
export default function ChildSafetyPage() {
  return (
    <article className="space-y-5 leading-relaxed">
      <h1 className="text-2xl font-bold sm:text-[28px]">Sécurité des enfants</h1>
      <p>
        Ces normes s’appliquent à l’application et au site Valyo, édités par M2S Consulting. Valyo est réservé aux personnes de
        15 ans et plus, et applique une tolérance zéro envers l’exploitation et les abus sexuels sur mineurs.
      </p>

      <h2 className="text-lg font-bold">Ce qui est interdit</h2>
      <ul className="list-disc space-y-1 pl-5">
        <li>tout contenu représentant ou décrivant des abus sexuels sur un mineur, réel ou fictif, y compris sous forme d’image générée ;</li>
        <li>toute sexualisation d’un mineur ;</li>
        <li>toute tentative d’approcher un mineur à des fins sexuelles, de lui demander des images intimes ou de le faire chanter ;</li>
        <li>tout partage de liens ou d’indications menant à de tels contenus ;</li>
        <li>toute forme de traite ou de mise en danger d’un mineur.</li>
      </ul>

      <h2 className="text-lg font-bold">Signaler</h2>
      <p>
        Dans l’application, chaque publication, commentaire, message de salon et profil a une action « Signaler ». Vous pouvez aussi
        bloquer un membre depuis son profil. Sans compte, ou pour une urgence, écrivez à{" "}
        <a href={`mailto:${CONTACT}`} className="btn-link">{CONTACT}</a>. L’identité de la personne qui signale n’est jamais
        communiquée au membre signalé.
      </p>
      <p>Si un enfant est en danger immédiat, contactez d’abord les services d’urgence (112 en Europe).</p>

      <h2 className="text-lg font-bold">Ce que nous faisons</h2>
      <ul className="list-disc space-y-1 pl-5">
        <li>Chaque signalement est examiné par la modération ; ceux qui concernent un mineur passent avant tous les autres.</li>
        <li>Le contenu est retiré et le compte banni définitivement, sans avertissement préalable.</li>
        <li>
          Les faits sont signalés aux autorités compétentes, conformément à la loi : en Belgique la police et Child Focus, et les
          organismes équivalents du pays concerné.
        </li>
        <li>Les éléments utiles à une enquête sont conservés et remis aux autorités sur demande légale.</li>
      </ul>

      <h2 className="text-lg font-bold">Contact</h2>
      <p>
        Le point de contact pour la sécurité des enfants sur Valyo est{" "}
        <a href={`mailto:${CONTACT}`} className="btn-link">{CONTACT}</a>.
      </p>

      <p>
        Les autres règles de conduite figurent dans les <Link href="/regles" className="btn-link">règles de la communauté</Link>.
      </p>
    </article>
  );
}
