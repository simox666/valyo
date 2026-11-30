// Sources d'actualités activées ou coupées. La liste des sources vit dans le code (sources.ts) ;
// ce qu'un administrateur a coupé vit en base, pour changer d'avis sans redéployer.
// Couper une source arrête l'import de ses nouveaux articles ; ceux déjà publiés restent en place.

import type { Query } from "../editorial/types.ts";
import { ACTU_SOURCES } from "./sources.ts";

export async function disabledSourceIds(q: Query): Promise<Set<string>> {
  return new Set((await q<{ source_id: string }>(`SELECT source_id FROM actu_sources_off`)).map((r) => r.source_id));
}

/** Faux si la source n'existe pas. */
export async function setSourceEnabled(q: Query, sourceId: string, enabled: boolean): Promise<boolean> {
  if (!ACTU_SOURCES.some((s) => s.id === sourceId)) return false;
  if (enabled) await q(`DELETE FROM actu_sources_off WHERE source_id = $1`, [sourceId]);
  else await q(`INSERT INTO actu_sources_off (source_id) VALUES ($1) ON CONFLICT DO NOTHING`, [sourceId]);
  return true;
}

export interface SourceRow {
  id: string;
  name: string;
  site: string;
  generalist: boolean;
  enabled: boolean;
  /** Articles publiés de cette source sur 7 et 30 jours, et réactions + commentaires de membres sur 30 jours. */
  posts7d: number;
  posts30d: number;
  engagement30d: number;
  lastAt: string | null;
}

export async function sourceOverview(q: Query): Promise<SourceRow[]> {
  const off = await disabledSourceIds(q);
  const stats = new Map((await q<{ source_name: string; d7: number; d30: number; engagement: number; last_at: string | null }>(
    `SELECT p.source_name,
            count(*) FILTER (WHERE p.created_at > now() - interval '7 days')::int AS d7,
            count(*) FILTER (WHERE p.created_at > now() - interval '30 days')::int AS d30,
            (coalesce(sum((SELECT count(*) FROM post_reactions r WHERE r.post_id = p.id AND r.created_at > now() - interval '30 days')), 0)
             + coalesce(sum((SELECT count(*) FROM comments c JOIN users u ON u.id = c.author_id WHERE c.post_id = p.id AND u.role <> 'agent' AND c.status = 'published' AND c.created_at > now() - interval '30 days')), 0))::int AS engagement,
            max(p.created_at)::text AS last_at
     FROM posts p WHERE p.source_name IS NOT NULL AND p.status = 'published' GROUP BY p.source_name`,
  )).map((r) => [r.source_name, r]));
  return ACTU_SOURCES.map((s) => {
    const row = stats.get(s.name);
    return {
      id: s.id, name: s.name, site: new URL(s.url).hostname.replace(/^www\./, ""), generalist: Boolean(s.generalist), enabled: !off.has(s.id),
      posts7d: row?.d7 ?? 0, posts30d: row?.d30 ?? 0, engagement30d: row?.engagement ?? 0, lastAt: row?.last_at ? new Date(row.last_at).toISOString() : null,
    };
  });
}
