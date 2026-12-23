// L'habillage de la radio : ce qui en fait une antenne plutôt qu'une liste de lecture. Chaque édition
// s'ouvre sur l'heure, l'annonce de la station et les titres, enchaîne les flashs avec une phrase de
// liaison, et se referme sur le rappel des titres et un mot de fin.
// Deux voix se partagent l'antenne : celle que l'auditeur a choisie présente (annonces, mot de fin) ;
// chaque flash a sa voix, fixée par l'article et non par l'auditeur — un flash n'est donc fabriqué
// qu'une fois — et c'est l'autre voix qui le lance.
// Les phrases sont fixes et retrouvées par leur clé : le texte dit par la voix ne vient jamais du navigateur.
// Module pur, partagé par le lecteur (qui compose l'édition) et le serveur (qui retrouve chaque phrase).

export interface RadioTheme { slug: string; name: string }
export interface RadioLine { key: string; text: string }
export type RadioVoice = "femme" | "homme";

/** La station « tous thèmes ». */
export const RADIO_ALL = "tout";

const LINKS = [
  "On enchaîne.",
  "Autre information.",
  "Dans l’actualité également.",
  "On continue.",
  "À suivre maintenant.",
  "Toujours dans l’actualité.",
] as const;
const SECTIONS = [(name: string) => `À présent, la rubrique ${name}.`, (name: string) => `On change de sujet : rubrique ${name}.`, (name: string) => `Rubrique ${name}, maintenant.`] as const;

const stationName = (theme: RadioTheme | null) => (theme ? `Radio ${theme.name}` : "Radio Tout");
const other = (voice: RadioVoice): RadioVoice => (voice === "femme" ? "homme" : "femme");

// ——— Les éditions ———

export const EDITIONS = ["matin", "midi", "apres-midi", "soir", "nuit"] as const;
export type Edition = (typeof EDITIONS)[number];
const EDITION_NAME: Record<Edition, string> = { matin: "du matin", midi: "de la mi-journée", "apres-midi": "de l’après-midi", soir: "du soir", nuit: "de la nuit" };

/** L'édition qui correspond à une heure de la journée (heure de l'auditeur). */
export function editionAt(hour: number): Edition {
  if (hour >= 5 && hour < 11) return "matin";
  if (hour >= 11 && hour < 14) return "midi";
  if (hour >= 14 && hour < 18) return "apres-midi";
  if (hour >= 18 && hour < 23) return "soir";
  return "nuit";
}

/** L'heure, dite comme à l'antenne : « Il est 8 heures 20. » */
export function timeLine(hour: number, minute: number): RadioLine {
  const h = ((Math.trunc(hour) % 24) + 24) % 24;
  const m = ((Math.trunc(minute) % 60) + 60) % 60;
  const said = h === 0 ? "minuit" : h === 12 ? "midi" : h === 1 ? "1 heure" : `${h} heures`;
  return { key: `heure-${String(h).padStart(2, "0")}-${String(m).padStart(2, "0")}`, text: `Il est ${said}${m ? ` ${m}` : ""}.` };
}

/** Annonce d'ouverture : la station et l'édition. */
export function introLine(theme: RadioTheme | null, edition: Edition): RadioLine {
  const hello = edition === "soir" || edition === "nuit" ? "Bonsoir" : "Bonjour";
  return { key: `intro-${theme?.slug ?? RADIO_ALL}-${edition}`, text: `${hello}, et bienvenue sur ${stationName(theme)}, la radio de Valyo. Voici l’édition ${EDITION_NAME[edition]}.` };
}

/** Annonce des clients restés sur l'ancienne version du lecteur (clés « jour » et « soir »). */
function legacyIntro(theme: RadioTheme | null, evening: boolean): string {
  const programme = theme ? `Au programme : les dernières actualités de la rubrique ${theme.name}.` : "Au programme : toute l’actualité des sciences et de la tech.";
  return `${evening ? "Bonsoir" : "Bonjour"}, vous écoutez ${stationName(theme)}, sur Valyo. ${programme} C’est parti.`;
}

export const headlinesLine = (): RadioLine => ({ key: "une", text: "À la une de cette édition." });
export const detailLine = (): RadioLine => ({ key: "detail", text: "Le détail de ces informations, tout de suite." });
export const recapLine = (): RadioLine => ({ key: "rappel", text: "Avant de se quitter, le rappel des titres." });
/** Autour d'une chanson (lib/radio-chansons.ts). */
export const pauseLine = (): RadioLine => ({ key: "pause", text: "Une pause en musique." });
export const backLine = (): RadioLine => ({ key: "retour", text: "On reprend le fil de l’actualité." });

/** Reprise : l'auditeur revient sur une station qu'il a déjà écoutée en partie. */
export function resumeLine(theme: RadioTheme | null): RadioLine {
  return { key: `reprise-${theme?.slug ?? RADIO_ALL}`, text: `Vous retrouvez ${stationName(theme)}, sur Valyo. Voici ce que vous n’avez pas encore entendu.` };
}

/**
 * Liaison avant l'article de rang `position` : la rubrique est annoncée quand elle change
 * (`section`), sinon une courte relance, différente d'un article au suivant.
 */
export function linkLine(position: number, section: RadioTheme | null): RadioLine {
  if (section) {
    const n = position % SECTIONS.length;
    return { key: `rubrique-${section.slug}-${n}`, text: SECTIONS[n](section.name) };
  }
  const n = position % LINKS.length;
  return { key: `suite-${n}`, text: LINKS[n] };
}

export function outroLine(theme: RadioTheme | null): RadioLine {
  return { key: `fin-${theme?.slug ?? RADIO_ALL}`, text: `C’était ${stationName(theme)}, sur Valyo. Merci de votre écoute, et à très bientôt.` };
}

/** Côté serveur : la phrase que désigne une clé, ou null si la clé ne correspond à rien. */
export function radioLine(key: string, themes: readonly RadioTheme[]): string | null {
  const theme = (slug: string) => (slug === RADIO_ALL ? null : themes.find((t) => t.slug === slug));
  if (key === "une") return headlinesLine().text;
  if (key === "detail") return detailLine().text;
  if (key === "rappel") return recapLine().text;
  if (key === "pause") return pauseLine().text;
  if (key === "retour") return backLine().text;
  let m = /^heure-([01]\d|2[0-3])-([0-5]\d)$/.exec(key);
  if (m) return timeLine(Number(m[1]), Number(m[2])).text;
  m = /^intro-([a-z0-9-]{1,60}?)-(matin|midi|apres-midi|soir|nuit)$/.exec(key);
  if (m) { const t = theme(m[1]); if (t !== undefined) return introLine(t, m[2] as Edition).text; }
  m = /^intro-([a-z0-9-]{1,60})-jour$/.exec(key);
  if (m) { const t = theme(m[1]); return t === undefined ? null : legacyIntro(t, false); }
  m = /^reprise-([a-z0-9-]{1,60})$/.exec(key);
  if (m) { const t = theme(m[1]); return t === undefined ? null : resumeLine(t).text; }
  m = /^fin-([a-z0-9-]{1,60})$/.exec(key);
  if (m) { const t = theme(m[1]); return t === undefined ? null : outroLine(t).text; }
  m = /^rubrique-([a-z0-9-]{1,60})-(\d)$/.exec(key);
  if (m) { const t = theme(m[1]); return t && Number(m[2]) < SECTIONS.length ? SECTIONS[Number(m[2])](t.name) : null; }
  m = /^suite-(\d)$/.exec(key);
  if (m) return LINKS[Number(m[1])] ?? null;
  return null;
}

// ——— Les deux voix ———

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** La voix qui lit le flash d'un article : fixée par l'article, la même pour tous les auditeurs. */
export function flashVoice(postId: string): RadioVoice {
  return Number.parseInt(postId.slice(-1), 16) % 2 === 0 ? "femme" : "homme";
}
/** La voix qui annonce le titre d'un article et lance son flash : l'autre. */
export const titleVoice = (postId: string): RadioVoice => other(flashVoice(postId));

/** Clé du titre d'un article, annoncé à la une et au rappel des titres. */
export const titleKey = (postId: string) => `titre-${postId}`;
/** L'article que désigne une clé de titre, ou null. */
export function titlePostId(key: string): string | null {
  const id = key.startsWith("titre-") ? key.slice(6) : "";
  return UUID.test(id) ? id : null;
}
/** Le titre tel qu'il est dit : avec un point final, pour que la voix marque la pause. */
export const spokenTitle = (title: string) => (/[.!?…]$/.test(title.trim()) ? title.trim() : `${title.trim()}.`);

// ——— L'édition, morceau par morceau ———

/** Un morceau d'antenne : un son d'habillage (jingle, virgule) ou une phrase dite par une des deux voix. */
export type RadioSegment = { kind: "son"; url: string; /** Une chanson : son titre s'affiche dans le lecteur. */ title?: string } | { kind: "voix"; key: string; text: string; voice: RadioVoice };
export interface ProgrammeTrack { id: string; title: string; theme: RadioTheme | null }

/**
 * Les sons d'habillage, dans public/radio/. Tant qu'un fichier n'existe pas, sa valeur reste null
 * et l'antenne s'en passe : les voix s'enchaînent directement.
 */
export const RADIO_SOUNDS: { jingle: string | null; virgule: string | null; fin: string | null } = { jingle: null, virgule: null, fin: null };

/** Nombre de titres annoncés à la une. En dessous de ce nombre d'articles, pas de titres : on entre dans le sujet. */
export const HEADLINES = 3;

const said = (line: RadioLine, voice: RadioVoice): RadioSegment => ({ kind: "voix", ...line, voice });
const sound = (url: string | null): RadioSegment[] => (url ? [{ kind: "son", url }] : []);
const titles = (tracks: readonly ProgrammeTrack[]): RadioSegment[] =>
  tracks.slice(0, HEADLINES).map((t) => ({ kind: "voix", key: titleKey(t.id), text: spokenTitle(t.title), voice: titleVoice(t.id) }));

/**
 * Ouverture : jingle, heure, annonce de la station, puis les titres. À la reprise d'une station entamée,
 * une simple annonce : l'auditeur connaît déjà les titres. `withHeadlines` : réglage de l'auditeur.
 */
export function openingSegments(theme: RadioTheme | null, tracks: readonly ProgrammeTrack[], anchor: RadioVoice, at: { hour: number; minute: number }, resuming: boolean, withHeadlines = true): RadioSegment[] {
  if (resuming) return [...sound(RADIO_SOUNDS.jingle), said(resumeLine(theme), anchor)];
  const headlines = withHeadlines && tracks.length >= HEADLINES ? [said(headlinesLine(), anchor), ...titles(tracks), said(detailLine(), anchor)] : [];
  return [...sound(RADIO_SOUNDS.jingle), said(timeLine(at.hour, at.minute), anchor), said(introLine(theme, editionAt(at.hour)), anchor), ...headlines];
}

/** Entre deux flashs : la virgule sonore, puis la liaison, dite par la voix qui ne lit pas le flash suivant. */
export function linkSegments(theme: RadioTheme | null, tracks: readonly ProgrammeTrack[], position: number): RadioSegment[] {
  if (position <= 0 || position >= tracks.length) return [];
  const section = tracks[position].theme;
  const changed = !theme && section && section.slug !== tracks[position - 1].theme?.slug;
  return [...sound(RADIO_SOUNDS.virgule), said(linkLine(position, changed ? section : null), titleVoice(tracks[position].id))];
}

/** Fermeture : le rappel des titres quand l'édition est assez longue pour en avoir besoin, puis le mot de fin. */
export function closingSegments(theme: RadioTheme | null, tracks: readonly ProgrammeTrack[], anchor: RadioVoice, withHeadlines = true): RadioSegment[] {
  const recap = withHeadlines && tracks.length > HEADLINES ? [said(recapLine(), anchor), ...titles(tracks)] : [];
  return [...sound(RADIO_SOUNDS.virgule), ...recap, said(outroLine(theme), anchor), ...sound(RADIO_SOUNDS.fin)];
}
