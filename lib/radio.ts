// L'habillage de la radio : ce que dit l'animateur autour des flashs. Une annonce de la station au
// début, une phrase de liaison entre deux articles, un mot de fin. Toutes ces phrases sont fixes et en
// nombre limité : chacune est fabriquée une fois avec la voix naturelle, puis resservie à tous.
// Module pur, partagé par le lecteur (qui choisit la phrase) et le serveur (qui la retrouve par sa clé :
// le texte dit par la voix ne vient jamais du navigateur).

export interface RadioTheme { slug: string; name: string }
export interface RadioLine { key: string; text: string }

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

/** Annonce d'ouverture : qui parle, et ce qu'on va entendre. */
export function introLine(theme: RadioTheme | null, evening: boolean): RadioLine {
  const hello = evening ? "Bonsoir" : "Bonjour";
  const programme = theme
    ? `Au programme : les dernières actualités de la rubrique ${theme.name}.`
    : "Au programme : toute l’actualité des sciences et de la tech.";
  return { key: `intro-${theme?.slug ?? RADIO_ALL}-${evening ? "soir" : "jour"}`, text: `${hello}, vous écoutez ${stationName(theme)}, sur Valyo. ${programme} C’est parti.` };
}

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
  return { key: `fin-${theme?.slug ?? RADIO_ALL}`, text: `C’était ${stationName(theme)}, sur Valyo. Vous avez tout entendu. À très bientôt.` };
}

/** Côté serveur : la phrase que désigne une clé, ou null si la clé ne correspond à rien. */
export function radioLine(key: string, themes: readonly RadioTheme[]): string | null {
  const theme = (slug: string) => (slug === RADIO_ALL ? null : themes.find((t) => t.slug === slug));
  let m = /^intro-([a-z0-9-]{1,60})-(jour|soir)$/.exec(key);
  if (m) { const t = theme(m[1]); return t === undefined ? null : introLine(t, m[2] === "soir").text; }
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
