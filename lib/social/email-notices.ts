// E-mails de notification : « X vous a écrit » et « X s'est abonné à vous ».
// Sobriété voulue :
//  - un message privé n'est signalé qu'après quelques minutes, et seulement s'il n'a pas été lu entre-temps
//    (on ne reçoit rien pendant une conversation en direct) ;
//  - un seul e-mail par correspondant tant qu'on n'a pas rouvert la conversation ;
//  - l'e-mail ne contient jamais le texte du message : il dit qui a écrit et donne le lien ;
//  - chaque membre peut couper l'un ou l'autre type, dans ses paramètres ou depuis le lien de chaque e-mail.

import { randomBytes, timingSafeEqual } from "node:crypto";
import type { Query } from "../editorial/types.ts";

export type NoticeKind = "messages" | "abonnements";
const COLUMN: Record<NoticeKind, string> = { messages: "email_messages", abonnements: "email_follows" };

/** Délai avant de signaler un message privé par e-mail. */
export const MESSAGE_DELAY_MINUTES = 3;
const BATCH = 100;

export interface EmailNotice {
  userId: string;
  to: string;
  token: string;
  kind: NoticeKind;
  actorName: string;
  actorHandle: string | null;
  /** Messages privés : combien sont en attente de ce correspondant. */
  count: number;
}

/** Réserve ce qui reste à signaler par e-mail et rend les avis à envoyer. À appeler dans une transaction. */
export async function claimEmailNotices(q: Query): Promise<EmailNotice[]> {
  type Row = { user_id: string; email: string; token: string | null; actor_name: string | null; actor_handle: string | null; n: number };
  const out: { row: Row; kind: NoticeKind }[] = [];

  const follows = await q<{ id: string }>(
    `UPDATE notifications SET emailed_at = now()
     WHERE id IN (SELECT id FROM notifications WHERE emailed_at IS NULL AND kind = 'follow' ORDER BY created_at LIMIT ${BATCH} FOR UPDATE SKIP LOCKED)
     RETURNING id`,
  );
  if (follows.length) {
    const rows = await q<Row>(
      `SELECT u.id AS user_id, u.email, u.email_unsub_token AS token, a.display_name AS actor_name, a.handle AS actor_handle, 1 AS n
       FROM notifications n
       JOIN users u ON u.id = n.user_id AND u.status = 'active' AND u.email IS NOT NULL AND u.email_follows
       JOIN users a ON a.id = n.actor_id AND a.status = 'active'
       WHERE n.id = ANY($1::uuid[]) AND n.read_at IS NULL AND n.created_at > now() - interval '2 hours'
       ORDER BY n.created_at`,
      [follows.map((f) => f.id)],
    );
    out.push(...rows.map((row) => ({ row, kind: "abonnements" as const })));
  }

  const dms = await q<{ id: string }>(
    `UPDATE direct_messages SET emailed_at = now()
     WHERE id IN (SELECT id FROM direct_messages WHERE emailed_at IS NULL AND created_at < now() - interval '${MESSAGE_DELAY_MINUTES} minutes'
                  ORDER BY created_at LIMIT ${BATCH} FOR UPDATE SKIP LOCKED)
     RETURNING id`,
  );
  if (dms.length) {
    const rows = await q<Row>(
      `WITH pending AS (
         SELECT m.id, m.conversation_id, m.sender_id, m.created_at,
                CASE WHEN c.user_a = m.sender_id THEN c.user_b ELSE c.user_a END AS recipient_id
         FROM direct_messages m JOIN conversations c ON c.id = m.conversation_id
         WHERE m.id = ANY($1::uuid[]) AND m.created_at > now() - interval '6 hours'
       )
       SELECT u.id AS user_id, u.email, u.email_unsub_token AS token, s.display_name AS actor_name, s.handle AS actor_handle, count(*)::int AS n
       FROM pending p
       JOIN users u ON u.id = p.recipient_id AND u.status = 'active' AND u.email IS NOT NULL AND u.email_messages
       JOIN users s ON s.id = p.sender_id AND s.status = 'active'
       LEFT JOIN conversation_reads r ON r.conversation_id = p.conversation_id AND r.user_id = p.recipient_id
       WHERE p.created_at > coalesce(r.last_read_at, '-infinity')
         AND NOT EXISTS (SELECT 1 FROM user_blocks b WHERE b.blocker_id = p.recipient_id AND b.blocked_id = p.sender_id)
         -- Déjà prévenu pour ce correspondant et toujours pas lu : on n'insiste pas.
         AND NOT EXISTS (
           SELECT 1 FROM direct_messages earlier
           WHERE earlier.conversation_id = p.conversation_id AND earlier.sender_id = p.sender_id
             AND earlier.emailed_at IS NOT NULL AND NOT (earlier.id = ANY($1::uuid[]))
             AND earlier.created_at > coalesce(r.last_read_at, '-infinity'))
       GROUP BY u.id, u.email, u.email_unsub_token, s.display_name, s.handle`,
      [dms.map((d) => d.id)],
    );
    out.push(...rows.map((row) => ({ row, kind: "messages" as const })));
  }

  const notices: EmailNotice[] = [];
  const tokens = new Map<string, string>();
  for (const { row, kind } of out) {
    let token = row.token ?? tokens.get(row.user_id);
    if (!token) {
      token = randomBytes(24).toString("base64url");
      await q(`UPDATE users SET email_unsub_token = $2 WHERE id = $1 AND email_unsub_token IS NULL`, [row.user_id, token]);
      const [saved] = await q<{ email_unsub_token: string }>(`SELECT email_unsub_token FROM users WHERE id = $1`, [row.user_id]);
      token = saved.email_unsub_token;
    }
    tokens.set(row.user_id, token);
    notices.push({ userId: row.user_id, to: row.email, token, kind, actorName: row.actor_name || "Un membre", actorHandle: row.actor_handle, count: row.n });
  }
  return notices;
}

export async function emailPrefs(q: Query, userId: string): Promise<Record<NoticeKind, boolean>> {
  const [row] = await q<{ email_messages: boolean; email_follows: boolean }>(`SELECT email_messages, email_follows FROM users WHERE id = $1`, [userId]);
  return { messages: row?.email_messages ?? true, abonnements: row?.email_follows ?? true };
}

export async function setEmailPref(q: Query, userId: string, kind: NoticeKind, on: boolean): Promise<void> {
  await q(`UPDATE users SET ${COLUMN[kind]} = $2 WHERE id = $1`, [userId, on]);
}

/** Désabonnement depuis le lien d'un e-mail, sans connexion : le jeton fait foi. Vrai si c'est fait. */
export async function unsubscribeByToken(q: Query, userId: string, token: string, kind: NoticeKind): Promise<boolean> {
  if (!/^[0-9a-f-]{36}$/.test(userId) || !(kind in COLUMN)) return false;
  const [row] = await q<{ email_unsub_token: string | null }>(`SELECT email_unsub_token FROM users WHERE id = $1`, [userId]);
  const expected = row?.email_unsub_token ?? "";
  if (!expected || expected.length !== token.length || !timingSafeEqual(Buffer.from(expected), Buffer.from(token))) return false;
  await setEmailPref(q, userId, kind, false);
  return true;
}
