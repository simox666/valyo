"use client";

// La page Jeux, en deux familles :
//  - Culture générale : le défi du jour (le même pour tous, une fois par jour), le quiz de la semaine
//    et le quiz libre (un thème ou tous) ;
//  - Coup d'œil : les jeux visuels (app/jeux/VisualGames.tsx).
// Chaque jeu a sa vignette illustrée (app/jeux/Covers.tsx) et chaque famille sa couleur.
// Tout se joue sans compte : le résultat du défi du jour est alors gardé dans le navigateur.
// Un membre connecté envoie en fin de partie ses réponses et la graine de la manche à
// /api/jeux : le serveur rejoue, note et attribue les points du classement.

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { COURBE_ROUND } from "@/lib/jeux/courbes.ts";
import { ECHELLE_BOARDS, ECHELLE_ITEMS } from "@/lib/jeux/echelle.ts";
import { weeklyRound, type WeeklyQuestion } from "@/lib/jeux/hebdo.ts";
import { previousDay, questionRound, ALL_THEMES, DAILY_SIZE, FRISE_EVENTS, FRISE_ROUND, type PlayableQuestion } from "@/lib/jeux/tirage.ts";
import { PointsNote, ShareScore, scoreMessage, sendScore, type Outcome } from "./shared";
import { Cover, type CoverId, type Family } from "./Covers";
import { CourbeGame, EchelleGame, FriseGame } from "./VisualGames";

interface ThemeOption {
  slug: string;
  name: string;
}

type Visual = "echelle" | "courbe" | "frise";
type Mode = { kind: "quiz"; theme: string } | { kind: "defi" } | { kind: "hebdo" } | { kind: Visual } | null;
const isVisual = (mode: Mode): mode is { kind: Visual } => mode?.kind === "echelle" || mode?.kind === "courbe" || mode?.kind === "frise";

/** Le quiz de la semaine en cours : son lundi, ses questions et, pour un membre, son score déjà compté. */
export interface WeeklyQuiz {
  week: string;
  questions: WeeklyQuestion[];
  played: { correct: number; total: number } | null;
}

interface DailyResult {
  day: string;
  marks: boolean[];
  streak: number;
  /** Réponses données (gardées dans le navigateur) : un visiteur qui se connecte ensuite voit son défi compté. */
  picks?: number[];
}

const DAILY_KEY = "valyo:defi";

const newSeed = () => Math.random().toString(36).slice(2, 12);

function readDaily(): DailyResult | null {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(DAILY_KEY) ?? "null");
    if (parsed && typeof parsed.day === "string" && Array.isArray(parsed.marks) && Number.isInteger(parsed.streak)) {
      const picks = Array.isArray(parsed.picks) && parsed.picks.every(Number.isInteger) ? (parsed.picks as number[]) : undefined;
      return { day: parsed.day, marks: parsed.marks.map(Boolean), streak: parsed.streak, picks };
    }
  } catch { /* Stockage indisponible (navigation privée…) : le défi reste jouable, sans mémoire. */ }
  return null;
}

function writeDaily(result: DailyResult) {
  try { window.localStorage.setItem(DAILY_KEY, JSON.stringify(result)); } catch { /* idem */ }
}

function buildRound(mode: Mode, day: string, seed: string, weekly: WeeklyQuiz | null): PlayableQuestion[] {
  if (!mode || isVisual(mode)) return [];
  if (mode.kind === "hebdo") return weekly ? weeklyRound(weekly.questions, seed) : [];
  return questionRound(mode.kind, { seed, theme: mode.kind === "quiz" ? mode.theme : undefined, day });
}

export function GamesClient({ themes, initialTheme, initialSeed, day, dayLabel, isMember, serverDaily, weekly }: {
  themes: ThemeOption[];
  initialTheme: string | null;
  /** Graine tirée par le serveur pour la manche ouverte par /jeux?theme=… : même tirage des deux côtés. */
  initialSeed: string;
  /** Date du jour à Paris (AAAA-MM-JJ), calculée par le serveur : la graine du défi. */
  day: string;
  dayLabel: string;
  /** Membre connecté et actif : ses parties rapportent des points. */
  isMember: boolean;
  /** Défi du jour déjà joué par ce membre, d'après le serveur (vaut sur tous ses appareils). */
  serverDaily: DailyResult | null;
  /** Quiz de la semaine, s'il y en a un de prêt. */
  weekly: WeeklyQuiz | null;
}) {
  const router = useRouter();
  const themeNames = useMemo(() => new Map(themes.map((t) => [t.slug, t.name])), [themes]);
  const initialMode: Mode = initialTheme ? { kind: "quiz", theme: initialTheme } : null;
  const [mode, setMode] = useState<Mode>(initialMode);
  const [seed, setSeed] = useState(initialSeed);
  const [round, setRound] = useState<PlayableQuestion[]>(() => buildRound(initialMode, day, initialSeed, weekly));
  const [step, setStep] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [picks, setPicks] = useState<number[]>([]);
  const [saved, setSaved] = useState<DailyResult | null>(null);
  const [outcome, setOutcome] = useState<Outcome>(null);

  useEffect(() => {
    const stored = readDaily();
    setSaved(stored);
    // Défi joué sans être connecté, puis connexion : on l'envoie tel quel, il compte une seule fois.
    if (isMember && !serverDaily && stored?.day === day && stored.picks) {
      void sendScore({ game: "defi", seed: "", day, picks: stored.picks }).then(() => router.refresh());
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const today = serverDaily ?? (saved?.day === day ? saved : null);
  const marks = picks.map((p, i) => p === round[i]?.answer);

  const start = (next: Mode) => {
    const fresh = newSeed();
    setMode(next);
    setSeed(fresh);
    setRound(buildRound(next, day, fresh, weekly));
    setStep(0);
    setPicked(null);
    setPicks([]);
    setOutcome(null);
    // La carte choisie pouvait être bas dans la page : le jeu s'ouvre en haut de l'écran.
    window.scrollTo({ top: 0 });
  };

  const report = async (body: Parameters<typeof sendScore>[0]) => {
    if (!isMember) return;
    setOutcome({ state: "sending" });
    setOutcome(await sendScore(body));
    router.refresh(); // Le classement, rendu par le serveur, se met à jour.
  };

  if (isVisual(mode)) {
    const kind = mode.kind;
    const Game = kind === "echelle" ? EchelleGame : kind === "courbe" ? CourbeGame : FriseGame;
    return <Game key={seed} seed={seed} themeNames={themeNames} isMember={isMember} outcome={outcome} onFinish={(all) => report({ game: kind, seed, picks: all })} onReplay={() => start({ kind })} onExit={() => start(null)} />;
  }

  // Écran d'accueil : le défi du jour, puis les jeux libres.
  if (!mode || round.length === 0) {
    return (
      <div className="space-y-5">
        {/* À la une : le défi du jour, avec sa vignette en aplat. */}
        <section className="card overflow-hidden sm:flex">
          <Cover id="defi" tone="solid" className="h-28 sm:h-auto sm:w-56 sm:shrink-0" />
          <div className="min-w-0 flex-1 p-5 sm:p-6">
            <p className="label-mono text-accent">À la une · Défi du jour · {dayLabel}</p>
            <h2 className="mt-1 text-xl font-bold leading-snug">{DAILY_SIZE} questions, les mêmes pour tout le monde</h2>
            {today ? (
              <DailySummary result={today} dayLabel={dayLabel} />
            ) : (
              <>
                <p className="mt-1 text-sm text-soft">Une seule tentative par jour. Comparez votre score avec vos proches, et revenez demain pour le suivant.</p>
                <button type="button" onClick={() => start({ kind: "defi" })} className="btn-primary mt-3">Relever le défi</button>
              </>
            )}
          </div>
        </section>

        <FamilyHead family="culture" title="Culture générale" text="Des questions, et une explication à chaque réponse." count={weekly ? 2 : 1} />
        <div className={`grid gap-4 ${weekly ? "sm:grid-cols-2" : ""}`}>
          {weekly && (
            <GameTile cover="hebdo" family="culture" label="Quiz de la semaine" title={`${weekly.questions.length} questions sur l’actualité du fil`}
              text="Tirées des articles publiés sur Valyo ces sept derniers jours ; chaque réponse renvoie à son article. Questions écrites et relues par l’IA.">
              {weekly.played && <p className="mt-2 text-sm font-semibold">Votre score cette semaine : {weekly.played.correct} / {weekly.played.total}</p>}
              <button type="button" onClick={() => start({ kind: "hebdo" })} className={`mt-3 self-start ${weekly.played ? "btn-secondary" : "btn-primary"}`}>
                {weekly.played ? "Rejouer pour le plaisir" : "Jouer"}
              </button>
            </GameTile>
          )}
          <GameTile cover="quiz" family="culture" wide={!weekly} label="Quiz libre" title="Cinq questions, sur le thème de votre choix"
            text="Questions à choix et vrai ou faux, tirés au hasard : différents à chaque partie.">
            <ul className="mt-3 flex flex-wrap gap-2">
              <li>
                <button type="button" onClick={() => start({ kind: "quiz", theme: ALL_THEMES })} className="inline-flex min-h-10 items-center rounded-lg bg-ink px-3 text-sm font-semibold text-white transition hover:opacity-90">
                  Tous les thèmes
                </button>
              </li>
              {themes.map((t) => (
                <li key={t.slug}>
                  <button type="button" onClick={() => start({ kind: "quiz", theme: t.slug })} className="inline-flex min-h-10 items-center rounded-lg bg-white px-3 text-sm font-medium text-ink ring-1 ring-line transition hover:ring-ink">
                    {t.name}
                  </button>
                </li>
              ))}
            </ul>
          </GameTile>
        </div>

        <FamilyHead family="oeil" title="Coup d’œil" text="On place, on trace, on glisse : moins de lecture, plus d’intuition." count={3} />
        <div className="grid gap-4 sm:grid-cols-3">
          <PlayTile cover="echelle" label="À l’échelle" title="Sur la règle" text={`${ECHELLE_BOARDS} règles, ${ECHELLE_ITEMS} objets à placer sur chacune, entre le plus petit et le plus grand.`} onStart={() => start({ kind: "echelle" })} />
          <PlayTile cover="courbe" label="Dessine la courbe" title="À main levée" text={`${COURBE_ROUND} évolutions à tracer au doigt, puis la vraie courbe apparaît par-dessus.`} onStart={() => start({ kind: "courbe" })} />
          <PlayTile cover="frise" label="La frise" title="Dans l’ordre" text={`${FRISE_ROUND} séries de ${FRISE_EVENTS} événements à glisser du plus ancien au plus récent.`} onStart={() => start({ kind: "frise" })} />
        </div>
      </div>
    );
  }

  const anyTheme = mode.kind === "quiz" && mode.theme === ALL_THEMES;
  const title = mode.kind === "defi" ? `Défi du jour · ${dayLabel}`
    : mode.kind === "hebdo" ? "Quiz de la semaine"
    : anyTheme ? "Quiz · tous les thèmes"
    : `Quiz ${themeNames.get(mode.theme) ?? mode.theme}`;
  const score = marks.filter(Boolean).length;

  // Écran de fin : score et relance (le défi du jour, lui, ne se rejoue pas).
  if (step >= round.length) {
    return (
      <section className="card p-6 text-center" aria-live="polite">
        <p className="label-mono text-accent">{title}</p>
        {mode.kind === "defi" && today ? (
          <DailySummary result={today} dayLabel={dayLabel} centered />
        ) : (
          <>
            <p className="mt-3 text-4xl font-bold">{score} / {round.length}</p>
            <p className="mt-2 text-soft">{scoreMessage(score, round.length)}</p>
          </>
        )}
        <PointsNote outcome={outcome} isMember={isMember} daily={mode.kind === "defi"} />
        <div className="mt-5 flex flex-wrap justify-center gap-2">
          {mode.kind !== "defi" && <button type="button" onClick={() => start(mode)} className="btn-primary">Rejouer</button>}
          {mode.kind !== "defi" && <ShareScore game={title} score={score} total={round.length} />}
          <button type="button" onClick={() => start(null)} className="btn-secondary">{mode.kind === "defi" ? "Voir les autres jeux" : "Changer de jeu"}</button>
          {mode.kind === "quiz" && !anyTheme && <Link href={`/theme/${mode.theme}`} className="btn-secondary">Voir le thème</Link>}
        </div>
      </section>
    );
  }

  const q = round[step];
  const answered = picked !== null;
  const next = () => {
    if (step + 1 === round.length) {
      if (mode.kind === "defi") {
        const result = { day, marks, streak: saved?.day === previousDay(day) ? saved.streak + 1 : 1, picks };
        writeDaily(result);
        setSaved(result);
      }
      void report({ game: mode.kind, seed, theme: mode.kind === "quiz" ? mode.theme : undefined, day: mode.kind === "defi" ? day : mode.kind === "hebdo" ? weekly?.week : undefined, picks });
    }
    setStep((s) => s + 1);
    setPicked(null);
  };

  return (
    <section className="card p-5 sm:p-6">
      <div className="flex items-baseline justify-between gap-3">
        <p className="label-mono text-accent">{title}</p>
        <p className="shrink-0 text-sm text-muted">{step + 1} / {round.length}</p>
      </div>
      {(mode.kind !== "quiz" || anyTheme) && q.theme && <p className="mt-2 text-xs font-semibold uppercase tracking-wide text-muted">{themeNames.get(q.theme) ?? q.theme}</p>}
      <p className="mt-2 text-lg font-bold">{q.prompt}</p>
      <ul className="mt-4 space-y-2">
        {q.choices.map((choice, i) => {
          const state = !answered ? "idle" : i === q.answer ? "right" : i === picked ? "wrong" : "muted";
          const cls =
            state === "right" ? "ring-2 ring-accent bg-accent-soft font-semibold"
            : state === "wrong" ? "ring-1 ring-line bg-chip line-through decoration-2 text-muted"
            : state === "muted" ? "ring-1 ring-line text-muted"
            : "ring-1 ring-line hover:ring-accent";
          return (
            <li key={choice}>
              <button
                type="button"
                disabled={answered}
                onClick={() => { setPicked(i); setPicks((p) => [...p, i]); }}
                className={`w-full rounded-lg px-4 py-3 text-left text-[15px] transition ${cls}`}
              >
                {choice}
              </button>
            </li>
          );
        })}
      </ul>
      <div aria-live="polite" className="min-h-6">
        {answered && (
          <p className="mt-4 text-sm text-soft">
            <span className={`font-bold ${picked === q.answer ? "text-accent" : ""}`}>{picked === q.answer ? "Bonne réponse !" : "Raté."}</span>{" "}
            {q.explain}
            {q.link && <>{" "}<Link href={q.link.href} target="_blank" className="btn-link whitespace-nowrap">{q.link.label} →</Link></>}
          </p>
        )}
      </div>
      {answered && (
        <button type="button" onClick={next} className="btn-primary mt-4">
          {step + 1 < round.length ? "Question suivante" : "Voir mon score"}
        </button>
      )}
    </section>
  );
}

/** Bandeau d'une famille de jeux : pastille de couleur, titre, nombre de jeux, filet à la couleur de la famille. */
function FamilyHead({ family, title, text, count }: { family: Family; title: string; text: string; count: number }) {
  const oeil = family === "oeil";
  return (
    <div className={`flex items-center gap-3 border-b-2 pb-3 pt-4 ${oeil ? "border-azur" : "border-accent"}`}>
      <span aria-hidden className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl text-white ${oeil ? "bg-azur-bg" : "bg-accent"}`}>
        <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          {oeil
            ? <><path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12z" /><circle cx="12" cy="12" r="3" /></>
            : <><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z" /><path d="M10.8 9.8a2.3 2.3 0 1 1 3.3 2.1c-.7.4-1.1.9-1.1 1.7" /><circle cx="13" cy="16.2" r=".9" className="fill-current stroke-none" /></>}
        </svg>
      </span>
      <div className="min-w-0 flex-1">
        <h2 className="text-xl font-bold leading-tight">{title}</h2>
        <p className="mt-0.5 text-sm text-soft">{text}</p>
      </div>
      <span className={`label-mono hidden shrink-0 sm:block ${oeil ? "text-azur" : "text-accent"}`}>{count} jeu{count > 1 ? "x" : ""}</span>
    </div>
  );
}

/** Tuile de jeu : la vignette illustrée en tête, puis le nom, l'accroche et ce que la tuile contient (bouton, choix de thème…). */
function GameTile({ cover, family, label, title, text, wide = false, children }: { cover: CoverId; family: Family; label: string; title: string; text: string; /** Tuile seule sur sa ligne : vignette à gauche sur grand écran. */ wide?: boolean; children: ReactNode }) {
  return (
    <section className={`card flex flex-col overflow-hidden ${wide ? "sm:flex-row" : ""}`}>
      <Cover id={cover} tone={family} className={wide ? "h-28 sm:h-auto sm:w-56 sm:shrink-0" : "h-28 sm:h-32"} />
      <div className="flex flex-1 flex-col p-4 sm:p-5">
        <p className={`label-mono ${family === "oeil" ? "text-azur" : "text-accent"}`}>{label}</p>
        <h3 className="mt-0.5 text-lg font-bold leading-snug">{title}</h3>
        <p className="mt-1.5 text-sm text-soft">{text}</p>
        {children}
      </div>
    </section>
  );
}

/** Tuile entièrement cliquable, pour les jeux qui se lancent d'un seul geste. */
function PlayTile({ cover, label, title, text, onStart }: { cover: CoverId; label: string; title: string; text: string; onStart: () => void }) {
  return (
    <button type="button" onClick={onStart} className="card group flex flex-col overflow-hidden text-left transition hover:ring-azur focus-visible:ring-2 focus-visible:ring-azur">
      <Cover id={cover} tone="oeil" className="h-28 w-full sm:h-32" />
      <span className="flex flex-1 flex-col p-4 sm:p-5">
        <span className="label-mono text-azur">{label}</span>
        <span className="mt-0.5 font-display text-lg font-bold leading-snug">{title}</span>
        <span className="mt-1.5 flex-1 text-sm text-soft">{text}</span>
        <span className="mt-3 text-sm font-semibold text-azur">Jouer <span aria-hidden className="inline-block transition group-hover:translate-x-0.5">→</span></span>
      </span>
    </button>
  );
}

/** Résultat du défi du jour : score, grille des réponses, série de jours et partage. */
function DailySummary({ result, dayLabel, centered = false }: { result: DailyResult; dayLabel: string; centered?: boolean }) {
  const [copied, setCopied] = useState(false);
  const score = result.marks.filter(Boolean).length;
  const total = result.marks.length;

  async function share() {
    const text = `Défi Valyo du ${dayLabel} : ${score}/${total}\n${result.marks.map((ok) => (ok ? "🟩" : "🟥")).join("")}\n${window.location.origin}/jeux`;
    try {
      if (navigator.share) { await navigator.share({ text }); return; }
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch { /* Partage annulé ou presse-papiers refusé : rien à faire. */ }
  }

  return (
    <div className={centered ? "flex flex-col items-center" : ""}>
      <p className="mt-3 text-4xl font-bold">{score} / {total}</p>
      <ol aria-label="Détail des réponses" className="mt-3 flex gap-1.5">
        {result.marks.map((ok, i) => (
          <li key={i} aria-label={`Question ${i + 1} : ${ok ? "juste" : "ratée"}`} className={`h-5 w-5 rounded ${ok ? "bg-accent" : "bg-chip ring-1 ring-line"}`} />
        ))}
      </ol>
      <p className="mt-3 text-sm text-soft">
        {result.streak > 1 ? `${result.streak} jours de suite. ` : ""}Prochain défi demain.
      </p>
      <button type="button" onClick={share} className="btn-primary mt-3">{copied ? "Score copié" : "Partager mon score"}</button>
    </div>
  );
}
