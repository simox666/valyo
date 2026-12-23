import { test } from "node:test";
import assert from "node:assert/strict";
import { demoAccess, demoMatches } from "../lib/demo-access.ts";

const ENV = { VALYO_DEMO_EMAIL: " Demo@Valyo.si ", VALYO_DEMO_MOT_DE_PASSE: "un-mot-de-passe-assez-long" };

test("accès de démonstration : fermé sans les deux variables, ou avec un mot de passe trop court", () => {
  assert.equal(demoAccess({}), null);
  assert.equal(demoAccess({ VALYO_DEMO_EMAIL: "demo@valyo.si" }), null);
  assert.equal(demoAccess({ VALYO_DEMO_MOT_DE_PASSE: ENV.VALYO_DEMO_MOT_DE_PASSE }), null);
  assert.equal(demoAccess({ ...ENV, VALYO_DEMO_MOT_DE_PASSE: "court" }), null);
  assert.equal(demoAccess({ ...ENV, VALYO_DEMO_EMAIL: "pas-une-adresse" }), null);
});

test("accès de démonstration : l'adresse est normalisée", () => {
  assert.deepEqual(demoAccess(ENV), { email: "demo@valyo.si", password: ENV.VALYO_DEMO_MOT_DE_PASSE });
});

test("accès de démonstration : seuls le bon identifiant et le bon mot de passe passent", () => {
  const access = demoAccess(ENV)!;
  assert.equal(demoMatches(access, "demo@valyo.si", ENV.VALYO_DEMO_MOT_DE_PASSE), true);
  assert.equal(demoMatches(access, " DEMO@valyo.si", ENV.VALYO_DEMO_MOT_DE_PASSE), true);
  assert.equal(demoMatches(access, "demo@valyo.si", ENV.VALYO_DEMO_MOT_DE_PASSE + "x"), false);
  assert.equal(demoMatches(access, "autre@valyo.si", ENV.VALYO_DEMO_MOT_DE_PASSE), false);
  assert.equal(demoMatches(access, "demo@valyo.si", ""), false);
  assert.equal(demoMatches(access, undefined, undefined), false);
  assert.equal(demoMatches(access, { a: 1 }, 42), false);
});
