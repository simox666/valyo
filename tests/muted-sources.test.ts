// Un membre masque une source : ses articles sortent de SON fil, pas de celui des autres.
import assert from "node:assert/strict";
import { test } from "node:test";
import { knownSources, mutedSources, setSourceMuted } from "../lib/social/muted-sources.ts";
import { createTestDb } from "./editorial-helpers.ts";

test("masquer puis réafficher une source, pour un seul membre", async () => {
  const { db } = await createTestDb();
  const user = async (h: string) => (await db.query<{ id: string }>(`INSERT INTO users (email, handle, display_name, rules_accepted_at) VALUES ($1, $2, $2, now()) RETURNING id`, [`${h}@exemple.fr`, h]))[0].id;
  const [ana, ben] = [await user("ana"), await user("ben")];
  const [{ id: agent }] = await db.query<{ id: string }>(`SELECT id FROM users WHERE handle = 'valyo-actus'`);
  for (const [title, source] of [["A1", "Source A"], ["A2", "Source A"], ["B1", "Source B"]]) {
    await db.query(`INSERT INTO posts (author_id, kind, title, body, status, source_name) VALUES ($1, 'news', $2, 'x', 'published', $3)`, [agent, title, source]);
  }
  await db.query(`INSERT INTO posts (author_id, kind, title, body, status) VALUES ($1, 'question', 'Publication de Ben', 'x', 'published')`, [ben]);
  assert.deepEqual(await knownSources(db.query), ["Source A", "Source B"]);

  assert.equal(await setSourceMuted(db.query, ana, "Source inventée", true), false);
  assert.equal(await setSourceMuted(db.query, ana, "Source A", true), true);
  assert.equal(await setSourceMuted(db.query, ana, "Source A", true), true, "masquer deux fois ne casse rien");
  assert.deepEqual(await mutedSources(db.query, ana), ["Source A"]);
  assert.deepEqual(await mutedSources(db.query, ben), []);

  // La condition utilisée par le fil (lib/data/posts.ts) : ce que voit chaque membre.
  const visible = async (userId: string) => (await db.query<{ title: string }>(
    `SELECT p.title FROM posts p WHERE p.status = 'published' AND p.title IN ('A1', 'A2', 'B1', 'Publication de Ben')
       AND (p.source_name IS NULL OR NOT EXISTS (SELECT 1 FROM user_muted_sources ms WHERE ms.user_id = $1 AND ms.source_name = p.source_name))
     ORDER BY p.title`, [userId])).map((r) => r.title);
  assert.deepEqual(await visible(ana), ["B1", "Publication de Ben"], "les articles de la source masquée sortent, les textes de membres restent");
  assert.deepEqual(await visible(ben), ["A1", "A2", "B1", "Publication de Ben"]);

  await setSourceMuted(db.query, ana, "Source A", false);
  assert.deepEqual(await visible(ana), ["A1", "A2", "B1", "Publication de Ben"]);
});
