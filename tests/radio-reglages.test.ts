import assert from "node:assert/strict";
import { test } from "node:test";
import { DEFAULT_SETTINGS, parseSettings } from "../lib/radio-reglages.ts";

test("réglages de la radio : seuls les champs connus et bien typés sont gardés", () => {
  assert.deepEqual(parseSettings(null), DEFAULT_SETTINGS);
  assert.deepEqual(parseSettings("texte"), DEFAULT_SETTINGS);
  assert.deepEqual(parseSettings({ titres: false, express: true, autre: 1 }), { titres: false, express: true });
  assert.deepEqual(parseSettings({ titres: "non", express: 1 }), DEFAULT_SETTINGS);
});
