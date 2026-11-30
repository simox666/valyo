// Mesure d'audience maison, sans cookie ni traceur tiers.
// Une page vue = une ligne. Le visiteur est une empreinte qui change chaque jour (sel quotidien effacé
// le lendemain) : on sait compter les visites d'un jour, pas suivre quelqu'un d'un jour à l'autre.
// Ni l'adresse IP ni le navigateur ne sont enregistrés. Jours en temps universel (UTC), comme les autres indicateurs.

import { createHash, randomBytes } from "node:crypto";
import type { Query } from "./editorial/types.ts";

export const AUDIENCE_PERIODS = [7, 30, 90] as const;
/** Au-delà, les pages vues d'un même visiteur ne sont plus enregistrées ce jour-là (robot déguisé, onglet qui boucle). */
export const MAX_VIEWS_PER_VISITOR = 300;
/** Durée de conservation des pages vues, en jours (13 mois). */
export const RETENTION_DAYS = 396;

const BOT = /bot|crawl|spider|slurp|curl|wget|python|go-http|node-fetch|axios|headless|lighthouse|scan|monitor|uptime|preview|facebookexternalhit|whatsapp|telegram|okhttp|java\/|libwww|feedfetcher|gptbot|claude|bytespider|ahrefs|semrush|zgrab|censys|googleother|google-inspectiontool|chrome-lighthouse|pingdom|phantomjs/i;

export function isBot(ua: string | null): boolean {
  return !ua || ua.length < 20 || BOT.test(ua);
}

export type Device = "mobile" | "tablette" | "ordinateur";
export function deviceOf(ua: string): Device {
  if (/iPad|Tablet|Android(?!.*Mobile)/i.test(ua)) return "tablette";
  if (/iPhone|iPod|Android|Mobile/i.test(ua)) return "mobile";
  return "ordinateur";
}

/** Sections dont on garde le détail (toutes publiques). Ailleurs, seule la section est retenue. */
const DETAILED = new Set(["p", "theme", "jeux", "simulateurs", "recap"]);
const SEGMENT = /^[A-Za-z0-9_-]{1,80}$/;

/**
 * Chemin tel qu'il est enregistré, ou null s'il ne doit pas l'être. Jamais de paramètres d'URL ;
 * hors des sections publiques détaillées, tout ce qui suit la section est remplacé par « … »
 * (pas de nom de membre, d'identifiant de salon ou de conversation, ni de jeton).
 */
export function normalizePath(raw: unknown): string | null {
  if (typeof raw !== "string" || !raw.startsWith("/") || raw.length > 400) return null;
  const segments = raw.split(/[?#]/)[0].split("/").filter(Boolean);
  if (segments.length === 0) return "/";
  const [first, ...rest] = segments;
  if (!SEGMENT.test(first) || first === "admin" || first === "api" || first === "_next") return null;
  if (DETAILED.has(first) && rest.length <= 2 && rest.every((s) => SEGMENT.test(s))) return `/${[first, ...rest].join("/")}`;
  return rest.length ? `/${first}/…` : `/${first}`;
}

const KNOWN_SOURCES: [RegExp, string][] = [
  [/(^|\.)google\.[a-z.]+$|googlequicksearchbox|^com\.google\./, "Google"],
  [/(^|\.)bing\.com$/, "Bing"],
  [/(^|\.)duckduckgo\.com$/, "DuckDuckGo"],
  [/(^|\.)qwant\.com$/, "Qwant"],
  [/(^|\.)ecosia\.org$/, "Ecosia"],
  [/(^|\.)yahoo\.[a-z.]+$/, "Yahoo"],
  [/(^|\.)(facebook\.com|fb\.com|fb\.me)$|^com\.facebook\./, "Facebook"],
  [/(^|\.)instagram\.com$|^com\.instagram\./, "Instagram"],
  [/(^|\.)(twitter\.com|x\.com)$|^t\.co$|^com\.twitter\./, "X (Twitter)"],
  [/(^|\.)(linkedin\.com|lnkd\.in)$|^com\.linkedin\./, "LinkedIn"],
  [/(^|\.)(youtube\.com|youtu\.be)$/, "YouTube"],
  [/(^|\.)reddit\.com$/, "Reddit"],
  [/(^|\.)(chatgpt\.com|openai\.com)$/, "ChatGPT"],
  [/(^|\.)(claude\.ai|perplexity\.ai)$/, "Assistants IA (autres)"],
  [/(^|\.)(whatsapp\.com|wa\.me)$|^com\.whatsapp/, "WhatsApp"],
  [/(^|\.)(mail\.google\.com|outlook\.[a-z.]+|mail\.yahoo\.com|proton\.me)$/, "E-mail"],
];

/**
 * D'où vient la visite : le paramètre utm_source d'un lien s'il existe, sinon le site d'où l'on arrive
 * (son nom de domaine seulement, jamais l'adresse complète). Chaîne vide : accès direct, ou origine non transmise.
 */
export function sourceOf(referrer: unknown, utm: unknown, ownHost: string): string {
  if (typeof utm === "string" && /^[A-Za-z0-9._-]{1,40}$/.test(utm)) return utm.toLowerCase();
  if (typeof referrer !== "string" || !referrer || referrer.length > 2000) return "";
  let host: string;
  try { host = new URL(referrer).hostname.toLowerCase().replace(/^www\./, ""); } catch { return ""; }
  if (!host || host === ownHost.toLowerCase().replace(/^www\./, "") || host === "localhost") return "";
  if (/^mail\.|webmail/.test(host)) return "E-mail";
  for (const [pattern, name] of KNOWN_SOURCES) if (pattern.test(host)) return name;
  return host.slice(0, 80);
}

const dayOf = (now: Date) => now.toISOString().slice(0, 10);

async function saltFor(q: Query, day: string): Promise<string> {
  const [existing] = await q<{ salt: string }>(`SELECT salt FROM visit_salts WHERE day = $1::date`, [day]);
  if (existing) return existing.salt;
  await q(`INSERT INTO visit_salts (day, salt) VALUES ($1::date, $2) ON CONFLICT DO NOTHING`, [day, randomBytes(24).toString("hex")]);
  // Nouveau jour : les sels passés sont détruits (les empreintes d'hier deviennent définitivement anonymes),
  // et les pages vues trop anciennes sont effacées.
  await q(`DELETE FROM visit_salts WHERE day < $1::date`, [day]);
  await q(`DELETE FROM page_views WHERE day < $1::date - ${RETENTION_DAYS}`, [day]);
  return (await q<{ salt: string }>(`SELECT salt FROM visit_salts WHERE day = $1::date`, [day]))[0].salt;
}

export interface ViewInput {
  ip: string | null;
  ua: string | null;
  path: unknown;
  referrer?: unknown;
  utm?: unknown;
  member: boolean;
  ownHost: string;
  now?: Date;
}

/** Enregistre une page vue. Faux si elle est écartée (robot, chemin non suivi, plafond du jour). */
export async function recordView(q: Query, input: ViewInput): Promise<boolean> {
  const path = normalizePath(input.path);
  if (!path || !input.ua || isBot(input.ua)) return false;
  const day = dayOf(input.now ?? new Date());
  const salt = await saltFor(q, day);
  const visitor = createHash("sha256").update(`${salt}|${input.ip ?? ""}|${input.ua}`).digest("hex").slice(0, 20);
  const [{ n }] = await q<{ n: number }>(`SELECT count(*)::int AS n FROM page_views WHERE day = $1::date AND visitor = $2`, [day, visitor]);
  if (n >= MAX_VIEWS_PER_VISITOR) return false;
  await q(
    `INSERT INTO page_views (day, at, visitor, path, source, device, member) VALUES ($1::date, $2, $3, $4, $5, $6, $7)`,
    [day, (input.now ?? new Date()).toISOString(), visitor, path, sourceOf(input.referrer, input.utm, input.ownHost), deviceOf(input.ua), input.member],
  );
  return true;
}

export type AudienceDay = { day: string; visits: number; views: number; members: number };
export type AudienceTotals = {
  visits: number; views: number; member_visits: number; single_page: number; mobile: number;
  prev_visits: number; prev_views: number; signups: number; today_visits: number; today_views: number;
};
export type AudienceRow = { label: string; visits: number; views: number; title?: string | null };

/**
 * Tout le tableau de bord d'audience sur `days` jours (aujourd'hui compris).
 * Une visite = un visiteur un jour donné. Une visite est « de membre » si au moins une de ses pages a été vue connecté.
 */
export const AUDIENCE_WHO = ["tous", "visiteurs", "membres"] as const;
export type AudienceWho = (typeof AUDIENCE_WHO)[number];

/** `who` restreint tout le tableau de bord aux visites sans connexion (« visiteurs ») ou aux visites de membres. */
export async function audience(q: Query, days: number, now: Date = new Date(), who: AudienceWho = "tous") {
  const today = dayOf(now);
  const visits = `
    WITH v AS (
      SELECT day, visitor, count(*)::int AS views, bool_or(member) AS member, min(id) AS first_id
      FROM page_views WHERE day > $1::date - $2::int AND day <= $1::date GROUP BY day, visitor
    ), e AS (SELECT v.*, f.path AS entry, f.source, f.device FROM v JOIN page_views f ON f.id = v.first_id
            WHERE $3::text = 'tous' OR v.member = ($3::text = 'membres'))`;
  const [daily, [totals], pages, entries, sources, devices] = await Promise.all([
    q<AudienceDay>(
      `${visits}
       SELECT to_char(d.day, 'YYYY-MM-DD') AS day, count(e.visitor)::int AS visits, coalesce(sum(e.views), 0)::int AS views,
              count(e.visitor) FILTER (WHERE e.member)::int AS members
       FROM generate_series($1::date - ($2::int - 1), $1::date, interval '1 day') AS d(day)
       LEFT JOIN e ON e.day = d.day::date GROUP BY d.day ORDER BY d.day`, [today, days, who]),
    q<AudienceTotals>(
      `${visits}, prev AS (
         SELECT * FROM (SELECT count(*) AS views, bool_or(member) AS member FROM page_views
           WHERE day > $1::date - 2 * $2::int AND day <= $1::date - $2::int GROUP BY day, visitor) x
         WHERE $3::text = 'tous' OR x.member = ($3::text = 'membres'))
       SELECT count(*)::int AS visits, coalesce(sum(views), 0)::int AS views,
         count(*) FILTER (WHERE member)::int AS member_visits,
         count(*) FILTER (WHERE views = 1)::int AS single_page,
         count(*) FILTER (WHERE device = 'mobile')::int AS mobile,
         count(*) FILTER (WHERE day = $1::date)::int AS today_visits,
         coalesce(sum(views) FILTER (WHERE day = $1::date), 0)::int AS today_views,
         (SELECT count(*)::int FROM prev) AS prev_visits,
         (SELECT coalesce(sum(views), 0)::int FROM prev) AS prev_views,
         (SELECT count(*)::int FROM users WHERE role IN ('member', 'admin') AND rules_accepted_at IS NOT NULL
            AND (rules_accepted_at AT TIME ZONE 'UTC')::date > $1::date - $2::int) AS signups
       FROM e`, [today, days, who]),
    q<AudienceRow>(
      `${visits}
       SELECT pv.path AS label, count(DISTINCT (pv.day, pv.visitor))::int AS visits, count(*)::int AS views, max(p.title) AS title
       FROM page_views pv JOIN e ON e.day = pv.day AND e.visitor = pv.visitor
       LEFT JOIN posts p ON pv.path LIKE '/p/%' AND p.id::text = substr(pv.path, 4) AND p.status = 'published'
       GROUP BY pv.path ORDER BY views DESC, pv.path LIMIT 20`, [today, days, who]),
    q<AudienceRow>(
      `${visits}
       SELECT e.entry AS label, count(*)::int AS visits, sum(e.views)::int AS views, max(p.title) AS title
       FROM e LEFT JOIN posts p ON e.entry LIKE '/p/%' AND p.id::text = substr(e.entry, 4) AND p.status = 'published'
       GROUP BY e.entry ORDER BY visits DESC, e.entry LIMIT 12`, [today, days, who]),
    q<AudienceRow>(`${visits} SELECT source AS label, count(*)::int AS visits, sum(views)::int AS views FROM e GROUP BY source ORDER BY visits DESC, source LIMIT 15`, [today, days, who]),
    q<AudienceRow>(`${visits} SELECT device AS label, count(*)::int AS visits, sum(views)::int AS views FROM e GROUP BY device ORDER BY visits DESC`, [today, days, who]),
  ]);
  return { daily, totals, pages, entries, sources, devices };
}
