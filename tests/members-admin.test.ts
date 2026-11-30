// La liste des membres de la modération : tout le monde sauf l'agent et les comptes supprimés.
import assert from "node:assert/strict";
import { test } from "node:test";
import { listMembers, memberCounts } from "../lib/social/members-admin.ts";
import { createTestDb } from "./editorial-helpers.ts";

test("liste des membres : filtres, recherche, compteurs, sans agent ni compte supprimé", async () => {
  const { db } = await createTestDb();
  const user = async (h: string, extra = "") => (await db.query<{ id: string }>(
    `INSERT INTO users (email, handle, display_name, rules_accepted_at${extra ? ", status" : ""}) VALUES ($1, $2, $3, now()${extra ? `, '${extra}'` : ""}) RETURNING id`,
    [`${h}@exemple.fr`, h, `Nom ${h}`]))[0].id;
  const ada = await user("ada");
  const bob = await user("bob", "suspended");
  await user("parti", "deleted");
  await db.query(`INSERT INTO users (email) VALUES ('nouveau@exemple.fr')`);
  await db.query(`INSERT INTO posts (author_id, kind, title, body) VALUES ($1, 'question', 'Titre', 'Texte')`, [ada]);
  await db.query(`INSERT INTO member_follows (follower_id, followee_id) VALUES ($1, $2)`, [bob, ada]);
  await db.query(`INSERT INTO user_activity_days (user_id, day) VALUES ($1, '2026-11-29')`, [ada]);
  await db.query(`INSERT INTO reports (reporter_id, target_kind, target_id, target_user_id, reason) VALUES ($1, 'member', $2, $2, 'spam')`, [ada, bob]);

  assert.deepEqual(await memberCounts(db.query), { total: 3, active: 1, sanctioned: 1, unfinished: 1 });
  const all = await listMembers(db.query);
  assert.equal(all.length, 3);
  assert.ok(!all.some((m) => m.handle === "agent-editorial" || m.handle === "parti"));
  assert.ok(!JSON.stringify(all).includes("exemple.fr"), "aucune adresse e-mail ne sort");
  const a = all.find((m) => m.handle === "ada")!;
  assert.deepEqual([a.posts, a.followers, a.lastDay, a.openReports], [1, 1, "2026-11-29", 0]);
  assert.equal(all.find((m) => m.handle === "bob")!.openReports, 1);
  assert.deepEqual((await listMembers(db.query, { filter: "sanctionnes" })).map((m) => m.handle), ["bob"]);
  assert.deepEqual((await listMembers(db.query, { filter: "inacheves" })).map((m) => m.onboarded), [false]);
  assert.deepEqual((await listMembers(db.query, { search: "@AD" })).map((m) => m.handle), ["ada"]);
  assert.equal((await listMembers(db.query, { search: "%" })).length, 0, "le % est cherché tel quel");
});
