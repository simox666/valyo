import "server-only";
import webpush from "web-push";
import { db } from "../db";
import { sendNotice } from "../email.ts";
import { claimEmailNotices } from "../social/email-notices.ts";
import { apnsDevicesOf, claimPending, removeApnsDevice, removeSubscription, subscriptionsOf, type PushMessage } from "./core.ts";
import { apnsConfig, isDeadToken, sendApns } from "./apns.ts";

// Envoi réseau des notifications push. Les clés VAPID identifient ce serveur auprès des
// services de push (Apple, Google, Mozilla) : prises dans l'environnement si elles y sont
// (VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY), sinon générées une fois et gardées en base.

interface Vapid { publicKey: string; privateKey: string }

declare global {
  // eslint-disable-next-line no-var
  var __valyoVapid: Promise<Vapid> | undefined;
  // eslint-disable-next-line no-var
  var __valyoPushLoop: ReturnType<typeof setInterval> | undefined;
}

async function loadVapid(): Promise<Vapid> {
  if (process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY) {
    return { publicKey: process.env.VAPID_PUBLIC_KEY, privateKey: process.env.VAPID_PRIVATE_KEY };
  }
  const fresh = webpush.generateVAPIDKeys();
  // La première instance qui écrit gagne ; les autres relisent la même paire.
  await db.query(`INSERT INTO push_keys (public_key, private_key) VALUES ($1, $2) ON CONFLICT (id) DO NOTHING`, [fresh.publicKey, fresh.privateKey]);
  const [row] = await db.query<{ public_key: string; private_key: string }>(`SELECT public_key, private_key FROM push_keys`);
  return { publicKey: row.public_key, privateKey: row.private_key };
}

export function vapid(): Promise<Vapid> {
  globalThis.__valyoVapid ??= loadVapid().catch((error) => { globalThis.__valyoVapid = undefined; throw error; });
  return globalThis.__valyoVapid;
}

/** Envoie ces messages aux appareils abonnés de leurs destinataires ; rend le nombre d'envois acceptés et refusés. */
export async function deliver(messages: PushMessage[]): Promise<{ sent: number; failed: number }> {
  const tally = { sent: 0, failed: 0 };
  if (!messages.length) return tally;
  const userIds = [...new Set(messages.map((m) => m.userId))];
  const apple = deliverToApp(messages, userIds, tally);
  const keys = await vapid();
  const subject = process.env.VAPID_SUBJECT || process.env.APP_URL || "https://www.valyo.si";
  const subs = await subscriptionsOf(db.query, userIds);
  await Promise.all(messages.flatMap((message) =>
    subs.filter((s) => s.user_id === message.userId).map(async (s) => {
      try {
        await webpush.sendNotification(
          { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
          JSON.stringify({ title: message.title, body: message.body, url: message.url, tag: message.tag }),
          { vapidDetails: { subject, publicKey: keys.publicKey, privateKey: keys.privateKey }, TTL: 3600, urgency: "normal", timeout: 10000 },
        );
        tally.sent++;
      } catch (error) {
        tally.failed++;
        const status = (error as { statusCode?: number }).statusCode;
        // 404/410 : l'appareil s'est désabonné (application supprimée, autorisation retirée).
        if (status === 404 || status === 410) await removeSubscription(db.query, s.endpoint).catch(() => {});
        else console.error("[push] envoi refusé :", status ?? (error as Error).message);
      }
    }),
  ));
  await apple;
  return tally;
}

/** L'app iPhone : mêmes messages, par le service d'Apple. Sans clé Apple configurée, rien n'est tenté. */
async function deliverToApp(messages: PushMessage[], userIds: string[], tally: { sent: number; failed: number }): Promise<void> {
  const config = apnsConfig();
  if (!config) return;
  try {
    const devices = await apnsDevicesOf(db.query, userIds);
    if (!devices.length) return;
    for (const message of messages) {
      for (const sandbox of [false, true]) {
        const tokens = devices.filter((d) => d.user_id === message.userId && d.sandbox === sandbox).map((d) => d.token);
        for (const result of await sendApns(config, sandbox, tokens, message)) {
          if (result.status === 200) { tally.sent++; continue; }
          tally.failed++;
          if (isDeadToken(result.status, result.reason)) await removeApnsDevice(db.query, result.token).catch(() => {});
          else console.error("[push] envoi refusé par Apple :", result.status, result.reason ?? "");
        }
      }
    }
  } catch (error) {
    console.error("[push] envoi vers l'app en échec :", (error as Error).message);
  }
}

/** Un passage : réserve ce qui est en attente, puis envoie. */
export async function flushPushes(): Promise<number> {
  const messages = await db.transaction((q) => claimPending(q));
  await deliver(messages);
  return messages.length;
}

/** Un passage des avis par e-mail (message privé reçu, nouvel abonné). Sans clé Resend, rien n'est réservé. */
export async function flushEmailNotices(): Promise<number> {
  if (!process.env.RESEND_API_KEY) return 0;
  const notices = await db.transaction((q) => claimEmailNotices(q));
  for (const notice of notices) {
    try { await sendNotice(notice); } catch (error) { console.error("[e-mails] avis non envoyé :", (error as Error).message); }
  }
  return notices.length;
}

const INTERVAL_MS = 8000;

/** Boucle d'envoi du serveur web, lancée une fois au démarrage (instrumentation.ts). */
export function startPushLoop(): void {
  if (globalThis.__valyoPushLoop) return;
  let busy = false;
  globalThis.__valyoPushLoop = setInterval(async () => {
    if (busy) return;
    busy = true;
    try { await flushPushes(); } catch (error) { console.error("[push] passage en échec :", (error as Error).message); }
    try { await flushEmailNotices(); } catch (error) { console.error("[e-mails] passage en échec :", (error as Error).message); } finally { busy = false; }
  }, INTERVAL_MS);
  globalThis.__valyoPushLoop.unref?.();
}
