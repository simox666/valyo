// Mesure d'audience : ce qui est enregistré, ce qui ne l'est pas, et les totaux du tableau de bord.
import assert from "node:assert/strict";
import { test } from "node:test";
import { audience, deviceOf, isBot, normalizePath, recordView, sourceOf } from "../lib/audience.ts";
import { createTestDb } from "./editorial-helpers.ts";

const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
const MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36";

test("chemins : détail des sections publiques, le reste regroupé, rien de privé", () => {
  assert.equal(normalizePath("/"), "/");
  assert.equal(normalizePath("/p/0b1c2d3e-aaaa-bbbb-cccc-000000000001?x=1#c"), "/p/0b1c2d3e-aaaa-bbbb-cccc-000000000001");
  assert.equal(normalizePath("/theme/espace"), "/theme/espace");
  assert.equal(normalizePath("/m/ada"), "/m/…");
  assert.equal(normalizePath("/salons/abc123"), "/salons/…");
  assert.equal(normalizePath("/messages/123/456"), "/messages/…");
  assert.equal(normalizePath("/desabonnement?jeton=secret"), "/desabonnement");
  for (const refused of ["/admin/audience", "/api/vu", "https://ailleurs.fr/", "", null, 42, "/<script>"]) assert.equal(normalizePath(refused), null);
});

test("robots, appareils, origines", () => {
  assert.ok(isBot("Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)"));
  assert.ok(isBot(null) && isBot("curl/8.4.0"));
  assert.ok(!isBot(IPHONE) && !isBot(MAC));
  assert.deepEqual([deviceOf(IPHONE), deviceOf(MAC), deviceOf("Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit Safari")], ["mobile", "ordinateur", "tablette"]);
  assert.equal(sourceOf("https://www.google.fr/search?q=valyo+secret", "", "www.valyo.si"), "Google");
  assert.equal(sourceOf("android-app://com.google.android.googlequicksearchbox/", "", "www.valyo.si"), "Google");
  assert.equal(sourceOf("https://blog.exemple.org/un/article?id=3", "", "www.valyo.si"), "blog.exemple.org", "le domaine seul, jamais l'adresse");
  assert.equal(sourceOf("https://valyo.si/jeux", "", "www.valyo.si"), "", "navigation interne");
  assert.equal(sourceOf("https://t.co/abc", "Lettre-Nov", "www.valyo.si"), "lettre-nov", "utm_source l'emporte");
  assert.equal(sourceOf("pas une adresse", "<x>", "www.valyo.si"), "");
});

test("enregistrement et tableau de bord", async () => {
  const { db } = await createTestDb();
  const q = db.query;
  const now = new Date("2026-11-30T10:00:00Z");
  const yesterday = new Date("2026-11-29T10:00:00Z");
  const base = { ownHost: "www.valyo.si", member: false };
  const [post] = await q<{ id: string }>(`INSERT INTO posts (author_id, kind, title, body) SELECT id, 'news', 'Un article', 'Texte' FROM users LIMIT 1 RETURNING id`);

  // Visiteur A (téléphone, venu de Google) : 3 pages aujourd'hui. Visiteur B (ordinateur, membre) : 1 page.
  assert.ok(await recordView(q, { ...base, ip: "203.0.113.7", ua: IPHONE, path: `/p/${post.id}`, referrer: "https://www.google.com/", now }));
  await recordView(q, { ...base, ip: "203.0.113.7", ua: IPHONE, path: "/", now });
  await recordView(q, { ...base, ip: "203.0.113.7", ua: IPHONE, path: "/jeux", now });
  await recordView(q, { ...base, member: true, ip: "198.51.100.2", ua: MAC, path: "/", now });
  // Écartés : robot, chemin d'administration.
  assert.equal(await recordView(q, { ...base, ip: "192.0.2.1", ua: "Mozilla/5.0 (compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm)", path: "/", now }), false);
  assert.equal(await recordView(q, { ...base, ip: "203.0.113.7", ua: IPHONE, path: "/admin/membres", now }), false);

  const stored = JSON.stringify(await q(`SELECT * FROM page_views`));
  assert.ok(!stored.includes("203.0.113") && !stored.includes("iPhone"), "ni adresse IP ni navigateur en base");

  const a = await audience(q, 7, now);
  assert.deepEqual(
    [a.totals.visits, a.totals.views, a.totals.member_visits, a.totals.single_page, a.totals.mobile, a.totals.today_visits],
    [2, 4, 1, 1, 1, 2],
  );
  assert.equal(a.daily.length, 7);
  assert.deepEqual(a.daily.at(-1), { day: "2026-11-30", visits: 2, views: 4, members: 1 });
  assert.deepEqual(a.sources.map((s) => [s.label, s.visits]), [["", 1], ["Google", 1]]);
  assert.deepEqual(a.entries.find((e) => e.label.startsWith("/p/"))?.title, "Un article");
  assert.deepEqual(a.pages[0], { label: "/", visits: 2, views: 2, title: null });
  assert.deepEqual(a.devices.map((d) => d.label).sort(), ["mobile", "ordinateur"]);

  // Filtre « visiteurs non inscrits » : seule la visite sans connexion reste, partout.
  const v = await audience(q, 7, now, "visiteurs");
  assert.deepEqual([v.totals.visits, v.totals.views, v.totals.member_visits], [1, 3, 0]);
  assert.deepEqual(v.daily.at(-1), { day: "2026-11-30", visits: 1, views: 3, members: 0 });
  assert.deepEqual(v.sources.map((s) => s.label), ["Google"]);
  assert.deepEqual(v.devices.map((d) => d.label), ["mobile"]);
  assert.equal(v.pages.find((r) => r.label === "/")!.views, 1);
  const m = await audience(q, 7, now, "membres");
  assert.deepEqual([m.totals.visits, m.totals.views, m.pages.length], [1, 1, 1]);
});

test("l'empreinte change chaque jour et le sel de la veille est détruit", async () => {
  const { db } = await createTestDb();
  const q = db.query;
  const view = (now: Date) => recordView(q, { ownHost: "www.valyo.si", member: false, ip: "203.0.113.7", ua: IPHONE, path: "/", now });
  await view(new Date("2026-11-29T10:00:00Z"));
  await view(new Date("2026-11-30T10:00:00Z"));
  await view(new Date("2026-11-30T11:00:00Z"));
  const rows = await q<{ day: string; visitor: string }>(`SELECT day::text, visitor FROM page_views ORDER BY id`);
  assert.notEqual(rows[0].visitor, rows[1].visitor, "même visiteur, deux jours : deux empreintes");
  assert.equal(rows[1].visitor, rows[2].visitor, "même jour : même empreinte");
  assert.deepEqual((await q<{ day: string }>(`SELECT day::text FROM visit_salts`)).map((r) => r.day), ["2026-11-30"]);
  const a = await audience(q, 7, new Date("2026-11-30T12:00:00Z"));
  assert.deepEqual([a.totals.visits, a.totals.views], [2, 3]);
});
