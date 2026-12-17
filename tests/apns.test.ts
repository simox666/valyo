// App iPhone : jeton d'identification du serveur, charge utile, tri des refus, et stockage des appareils.
import assert from "node:assert/strict";
import { createPublicKey, generateKeyPairSync, verify } from "node:crypto";
import { test } from "node:test";
import { apnsConfig, apnsJwt, apnsPayload, collapseId, isDeadToken } from "../lib/push/apns.ts";
import { APNS_TOKEN, apnsDevicesOf, removeApnsDevice, saveApnsDevice } from "../lib/push/core.ts";
import { eraseAccount } from "../lib/social/account.ts";
import { createTestDb } from "./editorial-helpers.ts";

const { privateKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
const pem = privateKey.export({ type: "pkcs8", format: "pem" }).toString();

test("sans les trois réglages Apple, l'envoi vers l'app est simplement désactivé", () => {
  assert.equal(apnsConfig({}), null);
  assert.equal(apnsConfig({ APNS_KEY_P8: pem, APNS_KEY_ID: "ABCDE12345" }), null, "équipe manquante");
  assert.equal(apnsConfig({ APNS_KEY_P8: "pas une clé", APNS_KEY_ID: "ABCDE12345", APPLE_TEAM_ID: "TEAM123456" }), null);
  assert.equal(apnsConfig({ APNS_KEY_P8: pem, APNS_KEY_ID: "trop-court", APPLE_TEAM_ID: "TEAM123456" }), null);
  // La clé collée sur une ligne, avec des « \n » littéraux, est acceptée.
  const config = apnsConfig({ APNS_KEY_P8: pem.replace(/\n/g, "\\n"), APNS_KEY_ID: "ABCDE12345", APPLE_TEAM_ID: "TEAM123456" });
  assert.ok(config);
  assert.equal(config.key, pem.trim());
});

test("le jeton du serveur est signé ES256 avec la clé de l'équipe", () => {
  const config = { key: pem, keyId: "ABCDE12345", teamId: "TEAM123456" };
  const now = new Date("2026-12-17T10:00:00Z");
  const [head, claims, signature] = apnsJwt(config, now).split(".");
  assert.deepEqual(JSON.parse(Buffer.from(head, "base64url").toString()), { alg: "ES256", kid: "ABCDE12345" });
  assert.deepEqual(JSON.parse(Buffer.from(claims, "base64url").toString()), { iss: "TEAM123456", iat: Math.floor(now.getTime() / 1000) });
  const ok = verify("sha256", Buffer.from(`${head}.${claims}`), { key: createPublicKey(privateKey), dsaEncoding: "ieee-p1363" }, Buffer.from(signature, "base64url"));
  assert.ok(ok, "signature vérifiable avec la clé publique");
});

test("charge utile : titre, texte, regroupement et page à ouvrir", () => {
  const payload = JSON.parse(apnsPayload({ userId: "u", title: "Ana vous a répondu", body: "« Titre »", url: "/p/1", tag: "n-1" }));
  assert.deepEqual(payload, { aps: { alert: { title: "Ana vous a répondu", body: "« Titre »" }, sound: "default", "thread-id": "n-1" }, url: "/p/1" });
  assert.equal(collapseId("salon-abc"), "salon-abc");
  assert.ok(Buffer.byteLength(collapseId("é".repeat(100))) <= 64, "64 octets au plus, sans caractère coupé");
  assert.match(collapseId("é".repeat(100)), /^é+$/);
});

test("seuls les refus définitifs font oublier un appareil", () => {
  assert.ok(isDeadToken(410, "Unregistered"));
  assert.ok(isDeadToken(400, "BadDeviceToken"));
  assert.equal(isDeadToken(400, "BadCollapseId"), false);
  assert.equal(isDeadToken(403, "InvalidProviderToken"), false, "clé du serveur refusée : les appareils n'y sont pour rien");
  assert.equal(isDeadToken(429, "TooManyRequests"), false);
  assert.equal(isDeadToken(0, undefined), false, "panne réseau");
});

test("appareils : un jeton par appareil, changement de compte, suppression de compte", async () => {
  const { db } = await createTestDb();
  const user = async (h: string) =>
    (await db.query<{ id: string }>(`INSERT INTO users (email, handle, display_name, rules_accepted_at) VALUES ($1, $2, $2, now()) RETURNING id`, [`${h}@exemple.fr`, h]))[0].id;
  const [ana, ben] = [await user("ana"), await user("ben")];
  const phone = "a1".repeat(32);
  assert.ok(APNS_TOKEN.test(phone));
  assert.equal(APNS_TOKEN.test("A1".repeat(32)), false, "minuscules seulement");
  assert.equal(APNS_TOKEN.test("zz".repeat(32)), false);

  await saveApnsDevice(db.query, ana, phone, true);
  await saveApnsDevice(db.query, ana, phone, true);
  assert.deepEqual(await apnsDevicesOf(db.query, [ana]), [{ user_id: ana, token: phone, sandbox: true }]);

  // Le même iPhone, connecté à un autre compte : il change de propriétaire.
  await saveApnsDevice(db.query, ben, phone, false);
  assert.deepEqual(await apnsDevicesOf(db.query, [ana]), []);
  assert.deepEqual(await apnsDevicesOf(db.query, [ben]), [{ user_id: ben, token: phone, sandbox: false }]);

  // Un autre membre ne peut pas retirer l'appareil de Ben.
  await removeApnsDevice(db.query, phone, ana);
  assert.equal((await apnsDevicesOf(db.query, [ben])).length, 1);

  await db.transaction((q) => eraseAccount(q, ben));
  assert.equal((await db.query(`SELECT 1 FROM apns_devices`)).length, 0, "le jeton part avec le compte");
  await assert.rejects(db.query(`INSERT INTO apns_devices (token, user_id) VALUES ('court', $1)`, [ana]), "jeton mal formé refusé par la base");
});
