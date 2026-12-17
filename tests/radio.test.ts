import assert from "node:assert/strict";
import { test } from "node:test";
import { introLine, linkLine, outroLine, radioLine, resumeLine } from "../lib/radio.ts";

const themes = [{ slug: "espace", name: "Espace" }, { slug: "ia", name: "Intelligence artificielle" }];

test("radio : l'annonce nomme la station, et le serveur retrouve chaque phrase par sa clé", () => {
  const intro = introLine(themes[0], false);
  assert.match(intro.text, /^Bonjour, vous écoutez Radio Espace, sur Valyo\./);
  assert.match(introLine(null, true).text, /^Bonsoir, vous écoutez Radio Tout, sur Valyo\./);
  const lines = [intro, introLine(null, true), resumeLine(themes[0]), resumeLine(null), outroLine(themes[1]), outroLine(null), ...[1, 2, 3, 4, 5, 6, 7].flatMap((i) => [linkLine(i, null), linkLine(i, themes[1])])];
  for (const line of lines) assert.equal(radioLine(line.key, themes), line.text, line.key);
});

test("radio : la rubrique est annoncée quand elle change, et deux liaisons de suite diffèrent", () => {
  assert.match(linkLine(3, themes[1]).text, /rubrique Intelligence artificielle/);
  assert.notEqual(linkLine(1, null).text, linkLine(2, null).text);
});

test("radio : une clé inconnue ou un thème inexistant ne donne aucune phrase", () => {
  for (const key of ["", "intro-inconnu-jour", "reprise-inconnu", "fin-inconnu", "rubrique-tout-0", "rubrique-espace-9", "suite-9", "intro-espace-nuit", "n'importe quoi"]) {
    assert.equal(radioLine(key, themes), null, key);
  }
});
