import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { LocalTime } from "@/components/LocalTime";
import { getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { MEMBER_FILTERS, MEMBERS_PAGE, listMembers, memberCounts, type MemberFilter, type MemberRow } from "@/lib/social/members-admin.ts";

export const metadata: Metadata = { title: "Membres", robots: { index: false } };
export const dynamic = "force-dynamic";

const FILTER_LABELS: Record<MemberFilter, string> = { tous: "Tous", actifs: "Actifs", sanctionnes: "Sanctionnés", inacheves: "Inscription non terminée" };

function state(m: MemberRow): { label: string; tone: string } {
  if (m.status === "banned") return { label: "Banni", tone: "text-red-700" };
  if (m.status === "suspended") return { label: "Suspendu", tone: "text-red-700" };
  if (!m.onboarded) return { label: "Inscription non terminée", tone: "text-muted" };
  return { label: m.role === "admin" ? "Actif · administrateur" : "Actif", tone: "" };
}

const day = (iso: string) => iso.slice(0, 10).split("-").reverse().join("/");

// Tous les membres, pour la modération. Réservée aux administrateurs (modérateurs de plateforme).
// Aucune adresse e-mail n'est affichée.
export default async function MembersPage({ searchParams }: { searchParams: Promise<{ q?: string; etat?: string }> }) {
  const user = await getCurrentUser();
  if (!user?.isAdmin) notFound();
  const params = await searchParams;
  const search = (params.q ?? "").trim();
  const filter: MemberFilter = (MEMBER_FILTERS as readonly string[]).includes(params.etat ?? "") ? (params.etat as MemberFilter) : "tous";
  const [counts, members] = await Promise.all([memberCounts(db.query), listMembers(db.query, { search, filter })]);
  const countOf: Record<MemberFilter, number> = { tous: counts.total, actifs: counts.active, sanctionnes: counts.sanctioned, inacheves: counts.unfinished };
  const href = (f: MemberFilter) => `/admin/membres?${new URLSearchParams({ ...(search ? { q: search } : {}), ...(f !== "tous" ? { etat: f } : {}) })}`;

  return (
    <div className="wide-page max-w-5xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold sm:text-[28px]">Membres</h1>
        <p className="mt-1 text-soft">
          Tous les comptes de Valyo, du plus récent au plus ancien. Les comptes supprimés n’y figurent pas, et les adresses e-mail ne sont pas affichées.
        </p>
        <p className="mt-1"><Link href="/admin/moderation" className="btn-link">Signalements et sanctions →</Link></p>
      </div>

      <div className="card space-y-4 p-5">
        <form method="get" action="/admin/membres" className="flex flex-wrap gap-2" role="search">
          {filter !== "tous" && <input type="hidden" name="etat" value={filter} />}
          <label htmlFor="recherche-membre" className="sr-only">Chercher un membre par nom ou identifiant</label>
          <input id="recherche-membre" name="q" type="search" defaultValue={search} placeholder="Nom ou @identifiant" className="field min-w-0 flex-1" />
          <button type="submit" className="btn-secondary">Chercher</button>
        </form>
        <nav aria-label="Filtrer les membres" className="flex flex-wrap gap-2">
          {MEMBER_FILTERS.map((f) => (
            <Link key={f} href={href(f)} aria-current={f === filter ? "page" : undefined} className={`chip ${f === filter ? "border-accent text-accent" : ""}`}>
              {FILTER_LABELS[f]} ({countOf[f]})
            </Link>
          ))}
        </nav>

        {members.length === 0 ? (
          <p className="text-soft">Aucun membre ne correspond.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[44rem] text-left text-sm">
              <thead className="border-b border-line text-soft">
                <tr>
                  <th scope="col" className="py-2 pr-3">Membre</th>
                  <th scope="col" className="py-2 pr-3">État</th>
                  <th scope="col" className="py-2 pr-3">Inscrit</th>
                  <th scope="col" className="whitespace-nowrap py-2 pr-3">Dernière activité</th>
                  <th scope="col" className="py-2 pr-3">Publications</th>
                  <th scope="col" className="py-2 pr-3">Commentaires</th>
                  <th scope="col" className="py-2 pr-3">Abonnés</th>
                  <th scope="col" className="whitespace-nowrap py-2">Signalements ouverts</th>
                </tr>
              </thead>
              <tbody>
                {members.map((m) => {
                  const s = state(m);
                  return (
                    <tr key={m.id} className="border-b border-line last:border-0">
                      <th scope="row" className="py-2.5 pr-3 font-medium">
                        {m.handle && m.onboarded
                          ? <Link href={`/m/${m.handle}`} className="hover:underline">{m.name ?? m.handle}</Link>
                          : <span className="text-muted">{m.name ?? "Sans nom"}</span>}
                        {m.handle && <span className="block text-xs font-normal text-muted">@{m.handle}</span>}
                      </th>
                      <td className={`py-2.5 pr-3 ${s.tone}`}>{s.label}</td>
                      <td className="whitespace-nowrap py-2.5 pr-3"><LocalTime iso={m.joinedAt} /></td>
                      <td className="whitespace-nowrap py-2.5 pr-3">{m.lastDay ? day(m.lastDay) : "—"}</td>
                      <td className="py-2.5 pr-3">{m.posts}</td>
                      <td className="py-2.5 pr-3">{m.comments}</td>
                      <td className="py-2.5 pr-3">{m.followers}</td>
                      <td className="py-2.5">{m.openReports > 0 ? <Link href="/admin/moderation" className="font-semibold text-red-700 hover:underline">{m.openReports}</Link> : "0"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {members.length === MEMBERS_PAGE && <p className="text-sm text-muted">Seuls les {MEMBERS_PAGE} plus récents sont affichés : affinez avec la recherche.</p>}
      </div>
    </div>
  );
}
