// Une source coupée dans l'administration n'est plus importée ; la réactiver la remet en service.
import assert from "node:assert/strict";
import { test } from "node:test";
import { disabledSourceIds, setSourceEnabled, sourceOverview } from "../lib/actus/source-state.ts";
import { ACTU_SOURCES } from "../lib/actus/sources.ts";
import { createTestDb } from "./editorial-helpers.ts";

test("couper puis réactiver une source ; une source inconnue est refusée", async () => {
  const { db } = await createTestDb();
  const id = ACTU_SOURCES[0].id;
  assert.equal((await disabledSourceIds(db.query)).size, 0);
  assert.equal(await setSourceEnabled(db.query, "source-inventee", false), false);
  assert.equal(await setSourceEnabled(db.query, id, false), true);
  assert.equal(await setSourceEnabled(db.query, id, false), true, "couper deux fois ne casse rien");
  assert.deepEqual([...(await disabledSourceIds(db.query))], [id]);
  const rows = await sourceOverview(db.query);
  assert.equal(rows.length, ACTU_SOURCES.length);
  assert.equal(rows.find((r) => r.id === id)!.enabled, false);
  assert.ok(rows.filter((r) => r.id !== id).every((r) => r.enabled));
  await setSourceEnabled(db.query, id, true);
  assert.equal((await disabledSourceIds(db.query)).size, 0);
});

test("import : une source coupée n'est même pas interrogée", async () => {
  const { importActus } = await import("../lib/actus/import.ts");
  const { db } = await createTestDb();
  const source = ACTU_SOURCES[0];
  let calls = 0;
  const transport = { get: async () => { calls++; throw new Error("réseau interdit dans ce test"); } };
  await setSourceEnabled(db.query, source.id, false);
  const report = await importActus({ db, transport: transport as never, now: new Date("2026-11-30T08:00:00Z"), sources: [source] });
  assert.equal(calls, 0);
  assert.equal(report.imported, 0);
  await setSourceEnabled(db.query, source.id, true);
  await importActus({ db, transport: transport as never, now: new Date("2026-11-30T08:00:00Z"), sources: [source] });
  assert.equal(calls, 1, "réactivée : le flux est de nouveau demandé");
});
