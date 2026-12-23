import type { Metadata } from "next";
import Link from "next/link";
import { getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { FEED_PAGE, listFeed } from "@/lib/data/posts";
import { listActiveThemes } from "@/lib/data/themes";
import { getSyntheses } from "@/lib/actus/synthesis.ts";
import { stationMinutes, stationTracks } from "@/lib/radio-stations.ts";
import { RadioSettingsCard, StationCard } from "@/components/Radio";
import { ThemeTile } from "@/components/ThemeTile";
import { ShareButton } from "@/components/ShareButton";

export const metadata: Metadata = {
  title: "Radio",
  description: "La radio de Valyo : l’actualité tech et sciences lue à la suite, un flash d’une trentaine de secondes par article. Une station pour tout, et une par thème : IA, espace, sciences, santé, climat…",
  alternates: { canonical: "/radio" },
};

/** Les stations : la radio tous thèmes, puis une par thème. Écoutables par tous, sans compte. */
export default async function RadioPage() {
  const [user, themes] = await Promise.all([getCurrentUser(), listActiveThemes()]);
  const feeds = await Promise.all([
    listFeed({ view: "recent", viewerId: user?.id, limit: FEED_PAGE }),
    ...themes.map((t) => listFeed({ view: "recent", viewerId: user?.id, themeId: t.id, limit: FEED_PAGE })),
  ]);
  const syntheses = await getSyntheses(db.query, [...new Set(feeds.flatMap((f) => f.posts.map((p) => p.id)))]);
  const [all, ...byTheme] = feeds.map((f) => stationTracks(f.posts, syntheses));
  const stations = themes.map((t, i) => ({ theme: { slug: t.slug, name: t.name }, tracks: byTheme[i] }));
  // Les stations qui ont de quoi écouter d'abord.
  stations.sort((a, b) => Number(b.tracks.length > 0) - Number(a.tracks.length > 0));

  return (
    <div className="xl:grid xl:grid-cols-[minmax(0,1fr)_20rem] xl:items-start xl:gap-8">
    <div className="space-y-6">
      <header>
        <p className="label-mono text-accent">L’actu à écouter</p>
        <h1 className="mt-1 text-2xl font-bold sm:text-[28px]">Radio Valyo</h1>
        <p className="mt-2 text-soft">
          Les nouvelles tech et sciences lues à la suite, comme à l’antenne : un flash d’une trentaine de secondes par article, la source
          citée à chaque fois. Lancez une station et gardez les mains libres.
        </p>
      </header>

      <StationCard lead name="Radio Tout" theme={null} tracks={all} minutes={stationMinutes(all.length)} />
      <div className="!mt-2 flex items-center justify-between gap-2 text-xs">
        <Link href="/radio/tout" className="px-1 text-muted hover:text-accent hover:underline">Programme de Radio Tout →</Link>
        <ShareButton path="/radio" title="Radio Valyo : l’actu tech et sciences à écouter" />
      </div>

      {/* Sur téléphone et petit écran, les réglages viennent ici ; sur grand écran, ils sont dans la colonne de droite. */}
      <div className="xl:hidden"><RadioSettingsCard /></div>

      <section aria-labelledby="stations-themes">
        <h2 id="stations-themes" className="label-mono">Une station par thème</h2>
        <ul className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
          {stations.map((s) => (
            <li key={s.theme.slug}>
              <StationCard name={`Radio ${s.theme.name}`} theme={s.theme} tracks={s.tracks} minutes={stationMinutes(s.tracks.length)}>
                <ThemeTile slug={s.theme.slug} name={s.theme.name} size="md" />
              </StationCard>
              <Link href={`/radio/${s.theme.slug}`} className="mt-1 inline-block px-1 text-xs text-muted hover:text-accent hover:underline">Programme et lien à partager →</Link>
            </li>
          ))}
        </ul>
      </section>

      <section className="card space-y-2 p-4 text-sm text-soft" aria-labelledby="radio-mode-emploi">
        <h2 id="radio-mode-emploi" className="text-base font-semibold text-ink">Comment ça marche</h2>
        <ul className="list-disc space-y-1 pl-5">
          <li>Le lecteur reste en bas de l’écran pendant que vous parcourez le site ; le titre en cours mène à l’article.</li>
          <li>La radio reprend au premier article que vous n’avez pas encore écouté.</li>
          <li>Présentation, titres, format et pause musicale : tout se règle ici ou depuis le lien « réglages » du lecteur.</li>
          <li>Seuls des articles de presse sont lus, jamais les textes des membres.</li>
        </ul>
        {!user && <p>Pour commenter ce que vous entendez et suivre vos thèmes : <Link href="/connexion?next=/radio" className="font-semibold text-accent hover:underline">rejoindre Valyo</Link>.</p>}
      </section>
    </div>
    <aside className="sticky top-24 hidden xl:block"><RadioSettingsCard /></aside>
    </div>
  );
}
