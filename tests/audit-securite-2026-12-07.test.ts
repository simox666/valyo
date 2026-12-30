// Audit de sécurité du 7 décembre 2026 : les reproductions des défauts A01 et A03, retournées en tests de
// non-régression après correction (9 décembre 2026). Un test réussi confirme désormais le comportement sûr.
// Bases en mémoire, voix simulée et serveur HTTP local uniquement. Aucun secret ni coût réel.
import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import http from "node:http";
import { once } from "node:events";
import { createTestDb, addMemberPost } from "./editorial-helpers.ts";
import { dailyCharLimit, getOrCreateAudio, reserveAudioChars, spokenText, type Voice } from "../lib/lecture-audio.ts";
import { createHttpTransport } from "../lib/editorial/fetch.ts";
import { clientIp, createIpLimiter } from "../lib/ip-limit.ts";

async function audioFixture(run: (db: Awaited<ReturnType<typeof createTestDb>>["db"], postId: string) => Promise<void>) {
  const savedDir = process.env.UPLOADS_DIR;
  const savedLimit = process.env.VALYO_AUDIO_CARACTERES_PAR_JOUR;
  const dir = await mkdtemp(path.join(tmpdir(), "valyo-audit-dec07-"));
  process.env.UPLOADS_DIR = dir;
  const { db, lite } = await createTestDb();
  try {
    const { postId } = await addMemberPost(db);
    await run(db, postId);
  } finally {
    await lite.close();
    await rm(dir, { recursive: true, force: true });
    if (savedDir === undefined) delete process.env.UPLOADS_DIR; else process.env.UPLOADS_DIR = savedDir;
    if (savedLimit === undefined) delete process.env.VALYO_AUDIO_CARACTERES_PAR_JOUR; else process.env.VALYO_AUDIO_CARACTERES_PAR_JOUR = savedLimit;
  }
}

test("A01 corrigé : quatre fabrications simultanées ne dépassent pas le plafond audio", { timeout: 20_000 }, async (t) => {
  await audioFixture(async (db, postId) => {
    process.env.VALYO_AUDIO_CARACTERES_PAR_JOUR = "150";
    const text = "Une observation scientifique. ".repeat(4).trim();
    const posts = [postId];
    for (let i = 0; i < 3; i++) {
      const [p] = await db.query<{ id: string }>(`INSERT INTO posts (author_id, kind, title, body) SELECT author_id, kind, title, body FROM posts WHERE id = $1 RETURNING id`, [postId]);
      posts.push(p.id);
    }
    let calls = 0;
    let release!: () => void;
    let allStarted!: () => void;
    const barrier = new Promise<void>((resolve) => { release = resolve; });
    const entered = new Promise<void>((resolve) => { allStarted = resolve; });
    const voice: Voice = async () => { calls++; return Buffer.alloc(400); };
    const results = await Promise.all(posts.map((id) => getOrCreateAudio(db.query, { postId: id, kind: "article", text, lang: "fr" }, voice)));
    const [{ chars }] = await db.query<{ chars: number }>(`SELECT coalesce(sum(chars), 0)::int AS chars FROM audio_budget`);
    t.diagnostic(JSON.stringify({ limit: 150, calls, reservedChars: chars, successful: results.filter((r) => r.ok).length }));
    assert.equal(calls, 1, "une seule fabrication tient dans le plafond");
    assert.equal(results.filter((r) => r.ok).length, 1);
    assert.equal(results.filter((r) => !r.ok && r.reason === "quota").length, 3);
    assert.ok(chars <= 150);
  });
});

test("A01 corrigé : un échec au second morceau reste compté, et les tentatives suivantes sont refusées", async (t) => {
  await audioFixture(async (db, postId) => {
    process.env.VALYO_AUDIO_CARACTERES_PAR_JOUR = "6000";
    const text = "Une observation scientifique. ".repeat(205);
    let calls = 0;
    let completedChars = 0;
    const voice: Voice = async (chunk) => {
      calls++;
      if (calls % 2 === 0) throw new Error("Échec simulé du second morceau");
      completedChars += chunk.length;
      return Buffer.alloc(400);
    };
    const results = [];
    for (let i = 0; i < 3; i++) results.push(await getOrCreateAudio(db.query, { postId, kind: "article", text, lang: "fr" }, voice));
    const [{ chars }] = await db.query<{ chars: number }>(`SELECT coalesce(sum(chars), 0)::int AS chars FROM audio_budget`);
    t.diagnostic(JSON.stringify({ limit: 6000, calls, completedChars, reservedChars: chars, inputLength: spokenText(text).length }));
    assert.deepEqual(results, [{ ok: false, reason: "service" }, { ok: false, reason: "quota" }, { ok: false, reason: "quota" }]);
    assert.equal(calls, 2, "aucun appel après l'épuisement du plafond");
    assert.ok(completedChars <= 6000);
    assert.equal(chars, spokenText(text).length, "la tentative échouée reste comptée");
  });
});

test("A01 corrigé : un plafond audio à zéro arrête toute fabrication", async () => {
  await audioFixture(async (db, postId) => {
    process.env.VALYO_AUDIO_CARACTERES_PAR_JOUR = "0";
    assert.equal(dailyCharLimit(), 0);
    let calls = 0;
    const voice: Voice = async () => { calls++; return Buffer.alloc(400); };
    assert.deepEqual(await getOrCreateAudio(db.query, { postId, kind: "article", text: "Une observation scientifique. ".repeat(4), lang: "fr" }, voice), { ok: false, reason: "quota" });
    assert.equal(await reserveAudioChars(db.query, 1), false);
    assert.equal(calls, 0);
    delete process.env.VALYO_AUDIO_CARACTERES_PAR_JOUR;
    assert.equal(dailyCharLimit(), 200_000, "sans réglage : valeur par défaut");
  });
});

test("A03 corrigé : un serveur qui envoie régulièrement est coupé au délai total", { timeout: 10_000 }, async (t) => {
  const server = http.createServer((_req, res) => {
    res.writeHead(200, { "Content-Type": "text/html" });
    res.write("<p>");
    let n = 0;
    const timer = setInterval(() => {
      res.write("texte ");
      if (++n === 12) { clearInterval(timer); res.end("</p>"); }
    }, 40);
    res.once("close", () => clearInterval(timer));
  });
  try {
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const address = server.address();
    assert.ok(address && typeof address !== "string");
    const transport = createHttpTransport({ timeoutMs: 120, isAllowed: () => true });
    const start = performance.now();
    await assert.rejects(transport.get(`http://127.0.0.1:${address.port}/fixture`, "html"), /Délai dépassé/);
    const elapsed = Math.round(performance.now() - start);
    t.diagnostic(JSON.stringify({ configuredTimeoutMs: 120, elapsedMs: elapsed }));
    assert.ok(elapsed < 300, `coupé à ${elapsed} ms`);
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test("limite IP : l'en-tête garanti par l'hébergeur passe avant X-Forwarded-For, que le visiteur peut fournir", () => {
  const limiter = createIpLimiter(1, 60_000);
  const req = (forged: string) => new Request("https://valyo.example/", { headers: { "x-forwarded-for": `${forged}, 192.0.2.10`, "x-real-ip": "203.0.113.7" } });
  assert.equal(limiter.allow(clientIp(req("198.51.100.1"))), true);
  assert.equal(limiter.allow(clientIp(req("198.51.100.2"))), false, "changer X-Forwarded-For ne contourne plus la limite");
});

test("voix : un refus faute de crédits ne consomme pas le plafond du jour, un autre échec si", async () => {
  await audioFixture(async (db, postId) => {
    const refused: Voice = async () => { throw new Error('Service de voix : réponse 401 {"detail":{"code":"quota_exceeded"}}'); };
    const broken: Voice = async () => { throw new Error("Service de voix : réponse 500"); };
    const text = "Un texte assez long pour être lu à voix haute par le service.";
    const total = async () => (await db.query<{ chars: number }>(`SELECT coalesce(sum(chars), 0)::int AS chars FROM audio_budget`))[0].chars;
    await getOrCreateAudio(db.query, { postId, kind: "article", text, lang: "fr" }, refused);
    assert.equal(await total(), 0);
    await getOrCreateAudio(db.query, { postId, kind: "article", text, lang: "fr" }, broken);
    assert.equal(await total(), text.length);
  });
});
