import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { LocalTime } from "@/components/LocalTime";
import { sourceOverview } from "@/lib/actus/source-state.ts";
import { getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { SourceSwitch } from "./SourceSwitch";

export const metadata: Metadata = { title: "Sources d’actualités", robots: { index: false } };
export const dynamic = "force-dynamic";

export default async function SourcesPage() {
  const user = await getCurrentUser();
  if (!user?.isAdmin) notFound();
  const sources = await sourceOverview(db.query);
  const off = sources.filter((s) => !s.enabled).length;
  return (
    <div className="wide-page max-w-5xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold sm:text-[28px]">Sources d’actualités</h1>
        <p className="mt-1 text-soft">
          Les sites dont les articles alimentent le fil. Couper une source arrête l’arrivée de ses nouveaux articles, dès le prochain passage
          (au plus une heure). Ceux déjà publiés restent en place : retirez-les par la modération si besoin.
        </p>
        <p className="mt-1 text-sm text-muted">{sources.length - off} source{sources.length - off > 1 ? "s" : ""} active{sources.length - off > 1 ? "s" : ""}, {off} coupée{off > 1 ? "s" : ""}. <Link href="/admin/indicateurs" className="btn-link">Statistiques →</Link></p>
      </div>
      <div className="card overflow-x-auto p-5">
        <table className="w-full min-w-[40rem] text-left text-sm">
          <thead className="border-b border-line text-soft">
            <tr>
              <th scope="col" className="py-2 pr-3">Source</th>
              <th scope="col" className="whitespace-nowrap py-2 pr-3">Articles (7 j)</th>
              <th scope="col" className="whitespace-nowrap py-2 pr-3">Articles (30 j)</th>
              <th scope="col" className="py-2 pr-3">Réactions et commentaires (30 j)</th>
              <th scope="col" className="py-2 pr-3">Dernier article</th>
              <th scope="col" className="py-2">État</th>
            </tr>
          </thead>
          <tbody>
            {sources.map((s) => (
              <tr key={s.id} className={`border-b border-line last:border-0 ${s.enabled ? "" : "text-muted"}`}>
                <th scope="row" className="py-2.5 pr-3 font-medium">
                  {s.name}
                  <span className="block text-xs font-normal text-muted">{s.site}{s.generalist ? " · généraliste, filtrée sur le titre" : ""}</span>
                </th>
                <td className="py-2.5 pr-3">{s.posts7d}</td>
                <td className="py-2.5 pr-3">{s.posts30d}</td>
                <td className="py-2.5 pr-3">{s.engagement30d}</td>
                <td className="whitespace-nowrap py-2.5 pr-3">{s.lastAt ? <LocalTime iso={s.lastAt} /> : "—"}</td>
                <td className="py-2.5"><SourceSwitch id={s.id} name={s.name} enabled={s.enabled} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
