import assert from "node:assert/strict";
import { test } from "node:test";
import {
  closingSegments, detailLine, editionAt, EDITIONS, flashVoice, headlinesLine, HEADLINES, introLine, linkLine, linkSegments,
  openingSegments, outroLine, radioLine, recapLine, resumeLine, spokenTitle, timeLine, titleKey, titlePostId, titleVoice,
} from "../lib/radio.ts";

const themes = [{ slug: "espace", name: "Espace" }, { slug: "ia", name: "Intelligence artificielle" }];
const id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
const tracks = [1, 2, 3, 4, 5].map((n) => ({ id: id(n), title: `Titre ${n}`, theme: themes[n % 2] }));
const keys = (segments: ReturnType<typeof openingSegments>) => segments.map((s) => (s.kind === "voix" ? s.key : s.url));

test("radio : l'annonce nomme la station et l'édition, et le serveur retrouve chaque phrase par sa clé", () => {
  assert.equal(introLine(themes[0], "matin").text, "Bonjour, et bienvenue sur Radio Espace, la radio de Valyo. Voici l’édition du matin.");
  assert.match(introLine(null, "nuit").text, /^Bonsoir, et bienvenue sur Radio Tout, .* l’édition de la nuit\.$/);
  const lines = [
    ...EDITIONS.flatMap((e) => [introLine(themes[0], e), introLine(null, e)]),
    timeLine(8, 20), timeLine(0, 0), timeLine(23, 59), headlinesLine(), detailLine(), recapLine(),
    resumeLine(themes[0]), resumeLine(null), outroLine(themes[1]), outroLine(null),
    ...[1, 2, 3, 4, 5, 6, 7].flatMap((i) => [linkLine(i, null), linkLine(i, themes[1])]),
  ];
  for (const line of lines) assert.equal(radioLine(line.key, themes), line.text, line.key);
  // Un lecteur resté sur l'ancienne version demande encore « jour » : il garde son annonce.
  assert.match(radioLine("intro-espace-jour", themes) ?? "", /^Bonjour, vous écoutez Radio Espace/);
});

test("radio : l'heure est dite comme à l'antenne", () => {
  assert.equal(timeLine(8, 20).text, "Il est 8 heures 20.");
  assert.equal(timeLine(8, 0).text, "Il est 8 heures.");
  assert.equal(timeLine(1, 5).text, "Il est 1 heure 5.");
  assert.equal(timeLine(12, 0).text, "Il est midi.");
  assert.equal(timeLine(0, 30).text, "Il est minuit 30.");
  assert.equal(timeLine(8, 5).key, "heure-08-05");
});

test("radio : chaque heure de la journée a son édition", () => {
  assert.deepEqual([4, 5, 10, 11, 13, 14, 17, 18, 22, 23, 0].map(editionAt), ["nuit", "matin", "matin", "midi", "midi", "apres-midi", "apres-midi", "soir", "soir", "nuit", "nuit"]);
});

test("radio : la rubrique est annoncée quand elle change, et deux liaisons de suite diffèrent", () => {
  assert.match(linkLine(3, themes[1]).text, /rubrique Intelligence artificielle/);
  assert.notEqual(linkLine(1, null).text, linkLine(2, null).text);
});

test("radio : une clé inconnue ou un thème inexistant ne donne aucune phrase", () => {
  for (const key of ["", "intro-inconnu-jour", "intro-inconnu-matin", "reprise-inconnu", "fin-inconnu", "rubrique-tout-0", "rubrique-espace-9", "suite-9", "intro-espace-demain", "heure-24-00", "heure-08-60", "heure-8-5", "titre-abc", "n'importe quoi"]) {
    assert.equal(radioLine(key, themes), null, key);
  }
});

test("radio : la voix d'un flash dépend de l'article seul, et l'autre voix l'annonce", () => {
  assert.equal(flashVoice(id(2)), "femme");
  assert.equal(flashVoice(id(3)), "homme");
  assert.equal(flashVoice("00000000-0000-4000-8000-00000000000f"), "homme");
  for (const n of [1, 2, 3, 4]) assert.notEqual(titleVoice(id(n)), flashVoice(id(n)));
});

test("radio : la clé d'un titre ne désigne qu'un identifiant d'article bien formé", () => {
  assert.equal(titlePostId(titleKey(id(1))), id(1));
  for (const key of ["titre-", "titre-abc", `titre-${id(1)}x`, `intro-${id(1)}`]) assert.equal(titlePostId(key), null, key);
  assert.equal(spokenTitle(" Un titre "), "Un titre.");
  assert.equal(spokenTitle("Déjà ponctué ?"), "Déjà ponctué ?");
});

test("radio : l'ouverture dit l'heure, la station, puis les titres ; la reprise va droit au but", () => {
  const opening = openingSegments(themes[0], tracks, "femme", { hour: 8, minute: 20 }, false);
  assert.deepEqual(keys(opening), ["heure-08-20", "intro-espace-matin", "une", ...tracks.slice(0, HEADLINES).map((t) => titleKey(t.id)), "detail"]);
  // L'animateur choisi par l'auditeur présente ; chaque titre garde la voix fixée par son article.
  assert.equal(opening[0].kind === "voix" && opening[0].voice, "femme");
  assert.equal(opening[3].kind === "voix" && opening[3].voice, titleVoice(tracks[0].id));
  // Trop peu d'articles pour des titres : on entre dans le sujet.
  assert.deepEqual(keys(openingSegments(null, tracks.slice(0, 2), "homme", { hour: 20, minute: 0 }, false)), ["heure-20-00", "intro-tout-soir"]);
  assert.deepEqual(keys(openingSegments(themes[0], tracks, "homme", { hour: 8, minute: 20 }, true)), ["reprise-espace"]);
});

test("radio : la liaison est dite par la voix qui ne lit pas le flash suivant", () => {
  const [link] = linkSegments(null, tracks, 1);
  assert.equal(link.kind === "voix" && link.voice, titleVoice(tracks[1].id));
  assert.equal(link.kind === "voix" && link.key, "rubrique-espace-1"); // la rubrique change entre le 1er et le 2e article
  assert.equal(keys(linkSegments(themes[0], tracks, 1))[0], "suite-1"); // sur une station à thème, pas d'annonce de rubrique
  assert.deepEqual(linkSegments(null, tracks, 0), []);
  assert.deepEqual(linkSegments(null, tracks, tracks.length), []);
});

test("radio : la fermeture rappelle les titres d'une édition longue, puis dit le mot de fin", () => {
  assert.deepEqual(keys(closingSegments(null, tracks, "femme")), ["rappel", ...tracks.slice(0, HEADLINES).map((t) => titleKey(t.id)), "fin-tout"]);
  assert.deepEqual(keys(closingSegments(themes[1], tracks.slice(0, HEADLINES), "femme")), ["fin-ia"]);
});

test("radio : sans les titres, ni annonce à la une ni rappel", () => {
  assert.deepEqual(keys(openingSegments(themes[0], tracks, "femme", { hour: 8, minute: 20 }, false, false)), ["heure-08-20", "intro-espace-matin"]);
  assert.deepEqual(keys(closingSegments(null, tracks, "femme", false)), ["fin-tout"]);
});
