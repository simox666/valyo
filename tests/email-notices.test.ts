// Avis par e-mail : nouvel abonné tout de suite ; message privé après délai, une fois par correspondant,
// jamais s'il a été lu, jamais si le membre a coupé ce type d'e-mail. Désabonnement par jeton.
import assert from "node:assert/strict";
import { test } from "node:test";
import { claimEmailNotices, emailPrefs, MESSAGE_DELAY_MINUTES, setEmailPref, unsubscribeByToken } from "../lib/social/email-notices.ts";
import { notifyFollow } from "../lib/social/notifications.ts";
import { createTestDb } from "./editorial-helpers.ts";

async function setup() {
  const { db } = await createTestDb();
  const user = async (h: string) => (await db.query<{ id: string }>(`INSERT INTO users (email, handle, display_name, rules_accepted_at) VALUES ($1, $2, $3, now()) RETURNING id`, [`${h}@exemple.fr`, h, h.toUpperCase()]))[0].id;
  const [ana, ben, cleo] = [await user("ana"), await user("ben"), await user("cleo")];
  const [a, b] = [ana, ben].sort();
  const [{ id: conv }] = await db.query<{ id: string }>(`INSERT INTO conversations (user_a, user_b) VALUES ($1, $2) RETURNING id`, [a, b]);
  const message = (from: string, minutesAgo: number) => db.query(`INSERT INTO direct_messages (conversation_id, sender_id, body, created_at) VALUES ($1, $2, 'texte privé', now() - ($3::float * interval '1 minute'))`, [conv, from, minutesAgo]);
  return { db, ana, ben, cleo, conv, message };
}

test("nouvel abonné : un e-mail, avec jeton de désabonnement ; rien si le membre a coupé ces avis", async () => {
  const { db, ana, ben, cleo } = await setup();
  await notifyFollow(db.query, ben, ana);
  const [notice, ...rest] = await claimEmailNotices(db.query);
  assert.equal(rest.length, 0);
  assert.deepEqual([notice.to, notice.kind, notice.actorName, notice.actorHandle], ["ana@exemple.fr", "abonnements", "BEN", "ben"]);
  assert.ok(notice.token.length >= 24);
  assert.deepEqual(await claimEmailNotices(db.query), [], "pas de second envoi");

  assert.equal(await unsubscribeByToken(db.query, ana, "mauvais-jeton", "abonnements"), false);
  assert.equal(await unsubscribeByToken(db.query, ana, notice.token, "abonnements"), true);
  assert.deepEqual(await emailPrefs(db.query, ana), { messages: true, abonnements: false });
  await notifyFollow(db.query, cleo, ana);
  assert.deepEqual(await claimEmailNotices(db.query), [], "désabonné : plus d'avis de nouvel abonné");
});

test("message privé : après le délai, une fois par correspondant, jamais si déjà lu", async () => {
  const { db, ana, ben, conv, message } = await setup();
  await message(ben, 0);
  assert.deepEqual(await claimEmailNotices(db.query), [], "trop tôt : la conversation est peut-être en cours");

  await db.query(`UPDATE direct_messages SET created_at = now() - interval '${MESSAGE_DELAY_MINUTES + 1} minutes'`);
  await message(ben, MESSAGE_DELAY_MINUTES + 1);
  const first = await claimEmailNotices(db.query);
  assert.deepEqual(first.map((n) => [n.to, n.kind, n.actorHandle, n.count]), [["ana@exemple.fr", "messages", "ben", 2]], "deux messages, un seul e-mail");

  await message(ben, MESSAGE_DELAY_MINUTES + 1);
  assert.deepEqual(await claimEmailNotices(db.query), [], "déjà prévenue et toujours pas lu : on n'insiste pas");

  // Ana ouvre la conversation, puis Ben récrit : un nouvel avis est légitime.
  await db.query(`INSERT INTO conversation_reads (conversation_id, user_id, last_read_at) VALUES ($1, $2, now() - interval '${MESSAGE_DELAY_MINUTES + 1} minutes' + interval '10 seconds')`, [conv, ana]);
  await message(ben, MESSAGE_DELAY_MINUTES + 0.1); // juste au-delà du délai, donc après la lecture d'Ana
  assert.equal((await claimEmailNotices(db.query)).length, 1);

  // Un message lu avant le délai ne déclenche rien.
  await message(ben, MESSAGE_DELAY_MINUTES + 1);
  await db.query(`UPDATE conversation_reads SET last_read_at = now() WHERE conversation_id = $1 AND user_id = $2`, [conv, ana]);
  assert.deepEqual(await claimEmailNotices(db.query), []);

  await setEmailPref(db.query, ana, "messages", false);
  await message(ben, MESSAGE_DELAY_MINUTES + 1);
  assert.deepEqual(await claimEmailNotices(db.query), [], "avis de messages coupés");
});
