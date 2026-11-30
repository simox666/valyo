// Sources d'actualités qu'un membre a masquées de son propre fil. Réglage personnel et réversible :
// les autres membres continuent de voir ces articles.

import type { Query } from "../editorial/types.ts";

export async function mutedSources(q: Query, userId: string): Promise<string[]> {
  return (await q<{ source_name: string }>(`SELECT source_name FROM user_muted_sources WHERE user_id = $1 ORDER BY source_name`, [userId])).map((r) => r.source_name);
}

/** Masque ou réaffiche une source. Faux si aucun article publié ne porte ce nom de source. */
export async function setSourceMuted(q: Query, userId: string, source: string, muted: boolean): Promise<boolean> {
  const name = source.trim();
  if (!muted) {
    await q(`DELETE FROM user_muted_sources WHERE user_id = $1 AND source_name = $2`, [userId, name]);
    return true;
  }
  const [known] = await q(`SELECT 1 FROM posts WHERE source_name = $1 LIMIT 1`, [name]);
  if (!known) return false;
  await q(`INSERT INTO user_muted_sources (user_id, source_name) VALUES ($1, $2) ON CONFLICT DO NOTHING`, [userId, name]);
  return true;
}

/** Toutes les sources présentes dans le fil, pour la liste des réglages. */
export async function knownSources(q: Query): Promise<string[]> {
  return (await q<{ source_name: string }>(`SELECT DISTINCT source_name FROM posts WHERE source_name IS NOT NULL AND status = 'published' ORDER BY source_name`)).map((r) => r.source_name);
}
