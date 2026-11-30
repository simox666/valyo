// Liste de tous les membres pour la modération. Réservée aux administrateurs (la page vérifie le droit).
// Volontairement sans adresse e-mail : le modérateur n'en a pas besoin pour modérer.

import type { Query } from "../editorial/types.ts";

export const MEMBER_FILTERS = ["tous", "actifs", "sanctionnes", "inacheves"] as const;
export type MemberFilter = (typeof MEMBER_FILTERS)[number];
export const MEMBERS_PAGE = 300;

export interface MemberRow {
  id: string;
  handle: string | null;
  name: string | null;
  role: "member" | "admin";
  status: "active" | "suspended" | "banned";
  /** Inscription terminée (règles acceptées) ; sinon le compte n'a qu'une adresse confirmée. */
  onboarded: boolean;
  joinedAt: string;
  /** Dernier jour d'activité connu (UTC), ou null. */
  lastDay: string | null;
  posts: number;
  comments: number;
  followers: number;
  openReports: number;
}

export interface MemberCounts { total: number; active: number; sanctioned: number; unfinished: number }

const BASE = `FROM users u WHERE u.role IN ('member', 'admin') AND u.status <> 'deleted'`;

const FILTER_SQL: Record<MemberFilter, string> = {
  tous: "",
  actifs: ` AND u.status = 'active' AND u.rules_accepted_at IS NOT NULL`,
  sanctionnes: ` AND u.status IN ('suspended', 'banned')`,
  inacheves: ` AND u.rules_accepted_at IS NULL`,
};

export async function memberCounts(q: Query): Promise<MemberCounts> {
  const [row] = await q<Record<string, number>>(
    `SELECT count(*)::int AS total,
       count(*) FILTER (WHERE u.status = 'active' AND u.rules_accepted_at IS NOT NULL)::int AS active,
       count(*) FILTER (WHERE u.status IN ('suspended', 'banned'))::int AS sanctioned,
       count(*) FILTER (WHERE u.rules_accepted_at IS NULL)::int AS unfinished ${BASE}`,
  );
  return { total: row.total, active: row.active, sanctioned: row.sanctioned, unfinished: row.unfinished };
}

/** Les membres, du plus récent au plus ancien. `search` porte sur le nom affiché et l'identifiant. */
export async function listMembers(q: Query, args: { search?: string; filter?: MemberFilter } = {}): Promise<MemberRow[]> {
  const search = (args.search ?? "").trim().replace(/^@/, "").slice(0, 60);
  const like = `%${search.replace(/[\\%_]/g, "\\$&")}%`;
  const rows = await q<Record<string, unknown>>(
    `SELECT u.id, u.handle, u.display_name, u.role, u.status, u.rules_accepted_at, u.created_at,
       (SELECT max(d.day)::text FROM user_activity_days d WHERE d.user_id = u.id) AS last_day,
       (SELECT count(*)::int FROM posts p WHERE p.author_id = u.id AND p.status = 'published') AS posts,
       (SELECT count(*)::int FROM comments c WHERE c.author_id = u.id AND c.status = 'published') AS comments,
       (SELECT count(*)::int FROM member_follows f WHERE f.followee_id = u.id) AS followers,
       (SELECT count(*)::int FROM reports r WHERE r.target_user_id = u.id AND r.status = 'open') AS open_reports
     ${BASE}${FILTER_SQL[args.filter ?? "tous"]}
       AND ($1 = '' OR u.handle ILIKE $2 OR u.display_name ILIKE $2)
     ORDER BY coalesce(u.rules_accepted_at, u.created_at) DESC, u.id
     LIMIT ${MEMBERS_PAGE}`,
    [search, like],
  );
  return rows.map((r) => ({
    id: r.id as string,
    handle: (r.handle as string) ?? null,
    name: (r.display_name as string) ?? null,
    role: r.role as MemberRow["role"],
    status: r.status as MemberRow["status"],
    onboarded: r.rules_accepted_at != null,
    joinedAt: new Date((r.rules_accepted_at ?? r.created_at) as string).toISOString(),
    lastDay: (r.last_day as string) ?? null,
    posts: Number(r.posts),
    comments: Number(r.comments),
    followers: Number(r.followers),
    openReports: Number(r.open_reports),
  }));
}
