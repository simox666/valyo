import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { DailyBars } from "@/components/admin/DailyBars";
import { AUDIENCE_PERIODS, AUDIENCE_WHO, audience, type AudienceRow, type AudienceWho } from "@/lib/audience.ts";
import { getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";

export const metadata: Metadata = { title: "Audience", robots: { index: false } };
export const dynamic = "force-dynamic";

const nf = new Intl.NumberFormat("fr-FR");
const pct = (part: number, total: number) => (total === 0 ? "—" : `${Math.round((part / total) * 100)} %`);
const frDay = (day: string) => `${day.slice(8, 10)}/${day.slice(5, 7)}`;
const WHO_LABELS: Record<AudienceWho, string> = { tous: "Tout le monde", visiteurs: "Visiteurs non inscrits", membres: "Membres connectés" };
const DEVICE_LABELS: Record<string, string> = { mobile: "Téléphone", tablette: "Tablette", ordinateur: "Ordinateur" };
const PAGE_LABELS: Record<string, string> = {
  "/": "Accueil (le fil)", "/jeux": "Jeux", "/simulateurs": "Simulateurs", "/salons": "Salons", "/connexion": "Connexion", "/recherche": "Recherche",
  "/regles": "Règles de la communauté", "/confidentialite": "Confidentialité", "/m/…": "Profils de membres", "/salons/…": "Un salon", "/messages": "Messages",
  "/messages/…": "Une conversation", "/notifications": "Notifications", "/parametres": "Paramètres", "/bienvenue": "Fin d’inscription",
};

function Tile({ label, value, note, delta }: { label: string; value: string; note: string; delta?: number }) {
  return (
    <div className="card px-4 py-3.5">
      <p className="label-mono">{label}</p>
      <p className="mt-1 font-display text-[30px] font-bold leading-none">{value}</p>
      <p className="mt-1.5 text-xs text-soft">{note}</p>
      {delta !== undefined && (
        <p className="mt-0.5 text-xs font-medium text-muted">
          <span aria-hidden>{delta > 0 ? "▲" : delta < 0 ? "▼" : "＝"}</span> {delta > 0 ? "+" : ""}{nf.format(delta)} par rapport à la période précédente
        </p>
      )}
    </div>
  );
}

/** Classement : libellé, barre proportionnelle aux visites, puis les chiffres. */
function Ranking({ rows, name, total, unit = "visites" }: { rows: AudienceRow[]; name: (r: AudienceRow) => React.ReactNode; total: number; unit?: string }) {
  if (rows.length === 0) return <p className="mt-3 text-sm text-soft">Rien à afficher sur la période.</p>;
  const max = Math.max(1, ...rows.map((r) => (unit === "visites" ? r.visits : r.views)));
  return (
    <table className="mt-3 w-full text-left text-sm">
      <thead className="sr-only"><tr><th scope="col">Élément</th><th scope="col">Visites</th><th scope="col">Pages vues</th></tr></thead>
      <tbody>
        {rows.map((r) => {
          const v = unit === "visites" ? r.visits : r.views;
          return (
            <tr key={r.label} className="border-b border-line last:border-0">
              <th scope="row" className="py-2 pr-3 font-medium">
                <span className="line-clamp-2">{name(r)}</span>
                <span aria-hidden className="mt-1 block h-1 rounded-full bg-ink" style={{ width: `${Math.max(2, (v / max) * 100)}%` }} />
              </th>
              <td className="whitespace-nowrap py-2 pl-2 text-right align-top font-semibold" title={unit === "visites" ? `${pct(r.visits, total)} des visites` : undefined}>{nf.format(v)}</td>
              <td className="whitespace-nowrap py-2 pl-3 text-right align-top text-xs text-muted">{unit === "visites" ? pct(r.visits, total) : `${nf.format(r.visits)} visite${r.visits > 1 ? "s" : ""}`}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

const pageName = (r: AudienceRow) =>
  r.label.startsWith("/p/")
    ? <Link href={r.label} className="hover:text-accent">{r.title ?? "Publication retirée"}</Link>
    : <>{PAGE_LABELS[r.label] ?? r.label}{PAGE_LABELS[r.label] && <span className="ml-2 font-mono text-xs font-normal text-muted">{r.label}</span>}</>;

// Audience du site, membres et visiteurs non connectés. Réservée aux administrateurs.
export default async function AudiencePage({ searchParams }: { searchParams: Promise<{ j?: string; qui?: string }> }) {
  const user = await getCurrentUser();
  if (!user?.isAdmin) notFound();
  const params = await searchParams;
  const asked = Number(params.j);
  const who: AudienceWho = (AUDIENCE_WHO as readonly string[]).includes(params.qui ?? "") ? (params.qui as AudienceWho) : "tous";
  const href = (j: number, w: AudienceWho) => `/admin/audience?j=${j}${w === "tous" ? "" : `&qui=${w}`}`;
  const days = (AUDIENCE_PERIODS as readonly number[]).includes(asked) ? asked : 30;
  const { daily, totals: t, pages, entries, sources, devices } = await audience(db.query, days, new Date(), who);
  const anon = t.visits - t.member_visits;

  return (
    <div className="wide-page max-w-5xl space-y-8">
      <div>
        <h1 className="text-2xl font-bold sm:text-[28px]">Audience</h1>
        <p className="mt-1 text-soft">
          Qui passe sur Valyo, membres et visiteurs non connectés. Une <strong>visite</strong> est un navigateur un jour donné ; elle peut compter
          plusieurs <strong>pages vues</strong>. Les robots reconnus et les administrateurs ne sont pas comptés. Jours en temps universel (UTC).
        </p>
        <nav aria-label="Période" className="mt-3 flex flex-wrap items-center gap-2">
          {AUDIENCE_PERIODS.map((p) => (
            <Link key={p} href={href(p, who)} aria-current={p === days ? "page" : undefined} className={`chip ${p === days ? "border-accent text-accent" : ""}`}>{p} jours</Link>
          ))}
        </nav>
        <nav aria-label="Qui" className="mt-2 flex flex-wrap items-center gap-2">
          {AUDIENCE_WHO.map((w) => (
            <Link key={w} href={href(days, w)} aria-current={w === who ? "page" : undefined} className={`chip ${w === who ? "border-accent text-accent" : ""}`}>{WHO_LABELS[w]}</Link>
          ))}
        </nav>
        {who !== "tous" && (
          <p className="mt-2 text-sm text-soft">
            {who === "visiteurs"
              ? "Tous les chiffres ci-dessous portent sur les visites sans connexion : personnes non inscrites, ou membres qui n’étaient pas connectés ce jour-là."
              : "Tous les chiffres ci-dessous portent sur les visites de membres connectés."}
          </p>
        )}
      </div>

      <section aria-label="Vue d’ensemble" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Tile label="Visites aujourd’hui" value={nf.format(t.today_visits)} note={`${nf.format(t.today_views)} page${t.today_views > 1 ? "s" : ""} vue${t.today_views > 1 ? "s" : ""}`} />
        <Tile label={`Visites sur ${days} jours`} value={nf.format(t.visits)} note={who === "tous" ? `${nf.format(anon)} sans connexion, ${nf.format(t.member_visits)} de membres` : WHO_LABELS[who].toLowerCase()} delta={t.visits - t.prev_visits} />
        <Tile label="Pages vues" value={nf.format(t.views)} note={t.visits ? `${(t.views / t.visits).toFixed(1).replace(".", ",")} par visite en moyenne` : "aucune visite"} delta={t.views - t.prev_views} />
        <Tile label="Inscriptions" value={nf.format(t.signups)} note={anon && who !== "membres" ? `${(Math.round((t.signups / anon) * 1000) / 10).toString().replace(".", ",")} pour 100 visites sans connexion` : "sur la période"} />
      </section>

      <section className="card p-5" aria-labelledby="jours-titre">
        <h2 id="jours-titre" className="text-lg font-bold">Jour par jour</h2>
        <div className="mt-4 grid gap-6 lg:grid-cols-2">
          <DailyBars title="Visites par jour" unit="visites" days={daily} pick={(d) => d.visits} />
          <DailyBars title="Pages vues par jour" unit="pages vues" days={daily} pick={(d) => d.views} />
        </div>
        <details className="mt-4 text-sm">
          <summary className="cursor-pointer text-soft">Voir le tableau jour par jour</summary>
          <div className="mt-2 max-h-72 overflow-auto">
            <table className="w-full min-w-[24rem] text-left">
              <thead className="border-b border-line text-soft"><tr><th scope="col" className="py-1.5 pr-3">Jour</th><th scope="col" className="py-1.5 pr-3">Visites</th><th scope="col" className="py-1.5 pr-3">dont membres</th><th scope="col" className="py-1.5 pr-3">Pages vues</th></tr></thead>
              <tbody>
                {[...daily].reverse().map((d) => (
                  <tr key={d.day} className="border-b border-line last:border-0">
                    <th scope="row" className="py-1.5 pr-3 font-mono text-xs font-medium">{frDay(d.day)}</th>
                    <td className="py-1.5 pr-3">{d.visits}</td><td className="py-1.5 pr-3">{d.members}</td><td className="py-1.5 pr-3">{d.views}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      </section>

      <section className="card p-5" aria-labelledby="qualite-titre">
        <h2 id="qualite-titre" className="text-lg font-bold">Comment se passent les visites</h2>
        <dl className="mt-3 grid grid-cols-[1fr_auto] gap-x-6 gap-y-2 text-sm sm:max-w-xl">
          <dt className="text-soft">Visites d’une seule page</dt><dd className="font-semibold">{nf.format(t.single_page)} ({pct(t.single_page, t.visits)})</dd>
          <dt className="text-soft">Visites de deux pages ou plus</dt><dd className="font-semibold">{nf.format(t.visits - t.single_page)} ({pct(t.visits - t.single_page, t.visits)})</dd>
          {who === "tous" && <><dt className="text-soft">Visites sans connexion</dt><dd className="font-semibold">{nf.format(anon)} ({pct(anon, t.visits)})</dd></>}
          <dt className="text-soft">Visites sur téléphone</dt><dd className="font-semibold">{nf.format(t.mobile)} ({pct(t.mobile, t.visits)})</dd>
        </dl>
      </section>

      <div className="grid gap-8 lg:grid-cols-2">
        <section className="card p-5" aria-labelledby="sources-titre">
          <h2 id="sources-titre" className="text-lg font-bold">D’où viennent les visites</h2>
          <p className="mt-1 text-sm text-soft">Le site d’où l’on arrive, quand le navigateur le transmet. Un lien partagé avec <span className="font-mono text-xs">?utm_source=nom</span> apparaît sous ce nom.</p>
          <Ranking rows={sources} total={t.visits} name={(r) => r.label || "Accès direct ou origine inconnue"} />
        </section>
        <section className="card p-5" aria-labelledby="entrees-titre">
          <h2 id="entrees-titre" className="text-lg font-bold">Pages d’arrivée</h2>
          <p className="mt-1 text-sm text-soft">La première page vue de chaque visite.</p>
          <Ranking rows={entries} total={t.visits} name={pageName} />
        </section>
      </div>

      <div className="grid gap-8 lg:grid-cols-[2fr_1fr]">
        <section className="card p-5" aria-labelledby="pages-titre">
          <h2 id="pages-titre" className="text-lg font-bold">Pages les plus vues</h2>
          <p className="mt-1 text-sm text-soft">Les profils, salons et conversations sont regroupés : on ne sait pas lesquels ont été ouverts.</p>
          <Ranking rows={pages} total={t.visits} unit="pages vues" name={pageName} />
        </section>
        <section className="card p-5" aria-labelledby="appareils-titre">
          <h2 id="appareils-titre" className="text-lg font-bold">Appareils</h2>
          <Ranking rows={devices} total={t.visits} name={(r) => DEVICE_LABELS[r.label] ?? r.label} />
        </section>
      </div>

      <p className="text-sm text-soft">
        Mesure maison, sans cookie ni service extérieur. Ni l’adresse IP ni le navigateur ne sont enregistrés : chaque visiteur reçoit une empreinte
        qui change tous les jours, donc un habitué compte pour une visite par jour et on ne peut pas dire combien de personnes différentes sont
        venues sur la période. Les navigateurs qui demandent à ne pas être suivis ne sont pas comptés. Les pages vues sont gardées 13 mois.
      </p>
    </div>
  );
}
