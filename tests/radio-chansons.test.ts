import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { test } from "node:test";
import { breakSegments, isMusicBreak, songAt, songUrl, SONGS } from "../lib/radio-chansons.ts";
import { radioLine } from "../lib/radio.ts";

test("pause musicale : jamais avant le premier flash, puis au rythme choisi", () => {
  const breaks = (pauses: Parameters<typeof isMusicBreak>[1]) => Array.from({ length: 11 }, (_, i) => i).filter((i) => isMusicBreak(i, pauses));
  assert.deepEqual(breaks("jamais"), []);
  assert.deepEqual(breaks("parfois"), [5, 10]);
  assert.deepEqual(breaks("souvent"), [3, 6, 9]);
});

test("pause musicale : les chansons passent à tour de rôle, et chaque fichier existe", () => {
  assert.equal(songAt(0), SONGS[0]);
  assert.equal(songAt(SONGS.length), SONGS[0]);
  assert.equal(songAt(-1), SONGS[SONGS.length - 1]);
  assert.equal(songAt(3, []), null);
  assert.equal(new Set(SONGS.map((s) => s.slug)).size, SONGS.length);
  for (const song of SONGS) assert.ok(existsSync(`public${songUrl(song)}`), song.slug);
});

test("pause musicale : l'animateur annonce la chanson puis reprend la main", () => {
  const [before, song, after] = breakSegments(SONGS[0], "homme");
  assert.deepEqual([before.kind, song.kind, after.kind], ["voix", "son", "voix"]);
  assert.equal(song.kind === "son" && song.title, SONGS[0].title);
  for (const line of [before, after]) assert.equal(line.kind === "voix" && radioLine(line.key, []), line.kind === "voix" && line.text);
});
