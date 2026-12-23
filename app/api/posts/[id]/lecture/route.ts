import { audioResponse } from "@/lib/audio-response.ts";
import { getSyntheses } from "@/lib/actus/synthesis.ts";
import { getPost } from "@/lib/data/posts";
import { db } from "@/lib/db";
import { clientIp, createIpLimiter } from "@/lib/ip-limit.ts";
import { getOrCreateAudio, naturalVoice, parseGender, type AudioKind } from "@/lib/lecture-audio.ts";
import { flashSpeech, guessLang, synthesisSpeech } from "@/lib/lecture.ts";
import { flashVoice } from "@/lib/radio.ts";

// Fabriquer un son coûte quelques centimes : au plus 60 fabrications par heure et par adresse IP
// (les sons déjà fabriqués ne sont pas comptés), en plus du plafond quotidien global.
const perIp = createIpLimiter(60, 60 * 60 * 1000);

/**
 * Lecture audio d'une publication publique (`?type=article`, `?type=synthese` ou `?type=flash` pour la radio), avec une voix naturelle.
 * Le texte est toujours recalculé ici, jamais fourni par le navigateur. Réponses partielles (Range) prises
 * en charge : Safari les exige. 404 si la voix naturelle n'est pas disponible : le bouton se rabat alors
 * sur la voix de l'appareil.
 */
export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const search = new URL(request.url).searchParams;
  const asked = search.get("type");
  const kind: AudioKind = asked === "synthese" ? "synthese" : asked === "flash" ? "flash" : "article";
  // Radio : la voix d'un flash est fixée par l'article (lib/radio.ts), pas par l'auditeur — un seul son par flash.
  const gender = kind === "flash" ? flashVoice(id) : parseGender(search.get("voix"));
  const post = await getPost(id);
  if (!post || post.status !== "published") return new Response("Introuvable", { status: 404 });

  let text: string;
  let lang: "fr" | "en";
  if (kind === "synthese") {
    const state = (await getSyntheses(db.query, [id])).get(id);
    if (state?.status !== "ready") return new Response("Introuvable", { status: 404 });
    text = synthesisSpeech(state.content);
    lang = "fr";
  } else if (kind === "flash") {
    // Radio : la source, le titre et l'essentiel. Articles de presse seulement, comme ci-dessous.
    if (!post.sourceName) return new Response("Introuvable", { status: 404 });
    const state = (await getSyntheses(db.query, [id])).get(id);
    text = flashSpeech({ title: post.title, sourceName: post.sourceName, body: post.body }, state?.status === "ready" ? state.content.essentiel : null);
    lang = guessLang(text);
  } else {
    // Seuls les articles de presse importés sont envoyés au service de voix : un texte écrit par un
    // membre reste lu par la voix de son appareil (aucune donnée de membre ne quitte Valyo).
    if (!post.sourceName) return new Response("Introuvable", { status: 404 });
    text = `${post.title}. ${post.body.split("\n\n———\n\n")[0]}`;
    lang = guessLang(text);
  }

  // Un son déjà fabriqué est servi sans rien compter : la limite par adresse ne porte que sur les fabrications
  // (un téléphone demande le même son en plusieurs morceaux, et la radio prépare l'article suivant).
  const input = { postId: id, kind, text, lang, gender };
  let result = await getOrCreateAudio(db.query, input, null);
  let allowed = true;
  const voice = naturalVoice(gender);
  if (!result.ok && result.reason === "service" && voice) {
    allowed = perIp.allow(clientIp(request));
    if (allowed) result = await getOrCreateAudio(db.query, input, voice);
  }
  if (!result.ok) return new Response("Voix naturelle indisponible", { status: result.reason === "quota" || !allowed ? 429 : 404 });
  return audioResponse(request, result.file);
}
