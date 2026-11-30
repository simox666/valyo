// « X s'est abonné à vous » : une notification par paire de membres, jamais vers quelqu'un qui a bloqué l'abonné.
import assert from "node:assert/strict";
import { test } from "node:test";
import { listNotifications, notifyFollow } from "../lib/social/notifications.ts";
import { claimPending } from "../lib/push/core.ts";
import { createTestDb } from "./editorial-helpers.ts";

test("abonnement : notifié une fois, avec le profil de l'abonné ; rien si bloqué", async () => {
  const { db } = await createTestDb();
  const user = async (h: string) => (await db.query<{ id: string }>(`INSERT INTO users (email, handle, display_name, rules_accepted_at) VALUES ($1, $2, $3, now()) RETURNING id`, [`${h}@exemple.fr`, h, h.toUpperCase()]))[0].id;
  const [ana, ben, cleo] = [await user("ana"), await user("ben"), await user("cleo")];

  await notifyFollow(db.query, ben, ana);
  await notifyFollow(db.query, ben, ana); // désabonné puis réabonné : pas de seconde notification
  const inbox = await listNotifications(db.query, ana);
  assert.deepEqual(inbox.map((n) => [n.kind, n.actorName, n.actorHandle, n.read]), [["follow", "BEN", "ben", false]]);

  await db.query(`INSERT INTO user_blocks (blocker_id, blocked_id) VALUES ($1, $2)`, [ana, cleo]);
  await notifyFollow(db.query, cleo, ana);
  assert.equal((await listNotifications(db.query, ana)).length, 1, "un membre bloqué ne notifie pas");

  const push = await claimPending(db.query);
  assert.deepEqual(push.map((m) => [m.title, m.url]), [["BEN s’est abonné à vous", "/m/ben"]]);
});
