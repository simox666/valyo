// Radio : le « flash » d'un article — la source, le titre, l'essentiel, coupé proprement.
import assert from "node:assert/strict";
import { test } from "node:test";
import { FLASH_CHARS, flashSpeech } from "../lib/lecture.ts";

test("flash : source, titre puis essentiel de la synthèse ; sinon le début de l'article", () => {
  const post = { title: "Une sonde photographie un astéroïde", sourceName: "NASA", body: "Début de l'article https://exemple.org/x suite du texte.\n\n———\n\nMention de licence à ne pas lire." };
  assert.equal(flashSpeech(post, "La sonde a envoyé ses premières images."), "NASA. Une sonde photographie un astéroïde. La sonde a envoyé ses premières images.");
  const sans = flashSpeech(post, null);
  assert.ok(sans.startsWith("NASA. Une sonde photographie un astéroïde. Début de l'article"));
  assert.ok(!sans.includes("http") && !sans.includes("licence"), "ni adresse web ni mention de bas d'article");
});

test("flash : un texte long est coupé à la fin d'une phrase, un titre ponctué n'est pas doublé", () => {
  const long = Array(40).fill("Voici une phrase de remplissage assez banale.").join(" ");
  const flash = flashSpeech({ title: "Vraiment ?", sourceName: "Source", body: long }, null);
  assert.ok(flash.startsWith("Source. Vraiment ? Voici"));
  assert.ok(flash.length < FLASH_CHARS + 40 && flash.endsWith("banale."));
});
