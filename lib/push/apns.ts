// Envoi des notifications à l'app iPhone par le service d'Apple (APNs).
//
// Le serveur s'identifie par un jeton signé avec la clé de l'équipe Apple (fichier .p8) :
//   APNS_KEY_P8  : contenu du fichier .p8 (les « \n » littéraux sont acceptés)
//   APNS_KEY_ID  : identifiant de cette clé (10 caractères)
//   APPLE_TEAM_ID : identifiant de l'équipe (10 caractères)
// Tant que l'une manque, rien n'est envoyé et rien n'échoue.
//
// Les fonctions de ce fichier qui ne touchent pas au réseau sont pures (testées) ; `sendApns` parle HTTP/2.

import { createPrivateKey, sign } from "node:crypto";
import http2 from "node:http2";
import type { PushMessage } from "./core.ts";

export const APNS_TOPIC = "si.valyo.app";
const HOSTS = { production: "https://api.push.apple.com", sandbox: "https://api.sandbox.push.apple.com" } as const;

export interface ApnsConfig { key: string; keyId: string; teamId: string }

export function apnsConfig(env: Record<string, string | undefined> = process.env): ApnsConfig | null {
  const key = (env.APNS_KEY_P8 ?? "").replace(/\\n/g, "\n").trim();
  const keyId = (env.APNS_KEY_ID ?? "").trim();
  const teamId = (env.APPLE_TEAM_ID ?? "").trim();
  if (!key.includes("PRIVATE KEY") || !/^[A-Z0-9]{10}$/.test(keyId) || !/^[A-Z0-9]{10}$/.test(teamId)) return null;
  return { key, keyId, teamId };
}

const b64 = (value: Buffer | string) => Buffer.from(value).toString("base64url");

/** Jeton d'identification du serveur (ES256), valable une heure chez Apple. */
export function apnsJwt(config: ApnsConfig, now: Date = new Date()): string {
  const head = b64(JSON.stringify({ alg: "ES256", kid: config.keyId }));
  const claims = b64(JSON.stringify({ iss: config.teamId, iat: Math.floor(now.getTime() / 1000) }));
  const signature = sign("sha256", Buffer.from(`${head}.${claims}`), { key: createPrivateKey(config.key), dsaEncoding: "ieee-p1363" });
  return `${head}.${claims}.${b64(signature)}`;
}

/** Ce que reçoit l'app : le texte affiché, un regroupement par étiquette, et la page à ouvrir au toucher. */
export function apnsPayload(message: PushMessage): string {
  return JSON.stringify({
    aps: { alert: { title: message.title, body: message.body }, sound: "default", "thread-id": message.tag },
    url: message.url,
  });
}

/** Deux notifications de même étiquette se remplacent ; Apple limite cet identifiant à 64 octets. */
export function collapseId(tag: string): string {
  return Buffer.from(tag).subarray(0, 64).toString().replace(/�+$/, "");
}

/** Refus définitifs : l'app a été supprimée ou le jeton n'est pas le bon. Le jeton doit être oublié. */
export function isDeadToken(status: number, reason: string | undefined): boolean {
  return status === 410 || (status === 400 && (reason === "BadDeviceToken" || reason === "DeviceTokenNotForTopic"));
}

let cachedJwt: { value: string; at: number; keyId: string } | null = null;
function bearer(config: ApnsConfig): string {
  // Apple refuse un jeton de plus d'une heure, et aussi un jeton renouvelé trop souvent : on le garde 40 minutes.
  if (!cachedJwt || cachedJwt.keyId !== config.keyId || Date.now() - cachedJwt.at > 40 * 60_000) {
    cachedJwt = { value: apnsJwt(config), at: Date.now(), keyId: config.keyId };
  }
  return cachedJwt.value;
}

export interface ApnsResult { token: string; status: number; reason?: string }

/** Envoie un message à des appareils d'un même environnement, sur une seule connexion. Ne lève pas : un échec réseau rend le statut 0. */
export async function sendApns(config: ApnsConfig, sandbox: boolean, tokens: string[], message: PushMessage): Promise<ApnsResult[]> {
  if (!tokens.length) return [];
  const payload = apnsPayload(message);
  const authorization = `bearer ${bearer(config)}`;
  return new Promise((resolve) => {
    const results: ApnsResult[] = [];
    const client = http2.connect(sandbox ? HOSTS.sandbox : HOSTS.production);
    const finish = () => {
      clearTimeout(timer);
      client.close();
      // Tout appareil sans réponse est compté en échec réseau.
      resolve(tokens.map((token) => results.find((r) => r.token === token) ?? { token, status: 0 }));
    };
    const timer = setTimeout(() => { client.destroy(); finish(); }, 10_000);
    let open = tokens.length;
    const done = (result: ApnsResult) => { results.push(result); if (--open === 0) finish(); };
    client.on("error", () => { client.destroy(); finish(); });
    for (const token of tokens) {
      const request = client.request({
        ":method": "POST",
        ":path": `/3/device/${token}`,
        authorization,
        "apns-topic": APNS_TOPIC,
        "apns-push-type": "alert",
        "apns-collapse-id": collapseId(message.tag),
        "apns-expiration": String(Math.floor(Date.now() / 1000) + 3600),
        "content-type": "application/json",
      });
      let status = 0;
      let body = "";
      request.on("response", (headers) => { status = Number(headers[":status"]) || 0; });
      request.on("data", (chunk) => { body += chunk; });
      request.on("end", () => {
        let reason: string | undefined;
        try { reason = body ? (JSON.parse(body) as { reason?: string }).reason : undefined; } catch { /* corps illisible */ }
        done({ token, status, reason });
      });
      request.on("error", () => done({ token, status: 0 }));
      request.end(payload);
    }
  });
}
