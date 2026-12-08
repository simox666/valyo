import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { FEED_PAGE, listFeed } from "@/lib/data/posts";
import { getThemeBySlug } from "@/lib/data/themes";
import { getSyntheses } from "@/lib/actus/synthesis.ts";
import { stationMinutes, stationTracks } from "@/lib/radio-stations.ts";
import { StationCard } from "@/components/Radio";
import { ShareButton } from "@/components/ShareButton";

type Params = Promise<{ slug: string }>;

/** « tout » : la radio tous thèmes ; sinon l'identifiant d'un thème actif. */
async function findStation(slug: string) {
  if (slug === "tout") return { name: "Radio Tout", theme: null, themeId: null, about: "toute l’actualité tech et sciences" };
  const theme = await getThemeBySlug(slug);
  return theme ? { name: `Radio ${theme.name}`, theme: { slug: theme.slug, name: theme.name }, themeId: theme.id, about: theme.description } : null;
}

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { slug } = await params;
  const station = await findStation(slug);
  if (!station) return { title: "Radio" };
  return {
    title: station.name,
    description: `${station.name}, sur Valyo : ${station.about.replace(/\.$/, "")}, lue à la suite. Un flash d’une trentaine de secondes par article, la source citée à chaque fois.`,
    alternates: { canonical: `/radio/${slug}` },
  };
}

/** La page d'une station : un lien à partager, qui mène droit au bouton d'écoute et au programme. */
export default async function StationPage({ params }: { params: Params }) {
  const { slug } = await params;
  const station = await findStation(slug);
  if (!station) notFound();
  const user = await getCurrentUser();
  const { posts } = await listFeed({ view: "recent", viewerId: user?.id, themeId: station.themeId, limit: FEED_PAGE });
  const tracks = stationTracks(posts, await getSyntheses(db.query, posts.map((p) => p.id)));

  return (
    <div className="space-y-6">
      <header>
        <p className="label-mono"><Link href="/radio" className="text-accent hover:underline">Radio Valyo</Link> · station</p>
        <h1 className="mt-1 text-2xl font-bold sm:text-[28px]">{station.name}</h1>
        <p className="mt-2 text-soft">
          {station.theme ? station.about : "Toute l’actualité tech et sciences."} Un flash d’une trentaine de secondes par article, lu à la suite comme à l’antenne.
        </p>
      </header>

      <StationCard lead name={station.name} theme={station.theme} tracks={tracks} minutes={stationMinutes(tracks.length)} />
      <div className="!mt-2 flex items-center justify-between gap-2 text-xs">
        <Link href="/radio" className="px-1 text-muted hover:text-accent hover:underline">← Toutes les stations</Link>
        <ShareButton path={`/radio/${slug}`} title={`${station.name}, sur Valyo`} />
      </div>

      {tracks.length > 0 && (
        <section aria-labelledby="programme">
          <h2 id="programme" className="label-mono">Au programme</h2>
          <ol className="card mt-3 divide-y divide-line">
            {tracks.map((t, i) => (
              <li key={t.id} className="flex gap-3 px-4 py-3">
                <span className="shrink-0 pt-0.5 font-mono text-xs text-accent">{String(i + 1).padStart(2, "0")}</span>
                <span className="min-w-0">
                  <Link href={`/p/${t.id}`} className="line-clamp-2 text-sm font-semibold leading-snug hover:text-accent">{t.title}</Link>
                  <span className="block truncate text-xs text-muted">{[t.source, station.theme ? null : t.theme?.name].filter(Boolean).join(" · ")}</span>
                </span>
              </li>
            ))}
          </ol>
        </section>
      )}

      {!user && <p className="text-sm text-soft">Pour commenter ce que vous entendez et suivre vos thèmes : <Link href={`/connexion?next=/radio/${slug}`} className="font-semibold text-accent hover:underline">rejoindre Valyo</Link>.</p>}
    </div>
  );
}
