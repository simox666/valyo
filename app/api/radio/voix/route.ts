import { audioResponse } from "@/lib/audio-response.ts";
import { clientIp, createIpLimiter } from "@/lib/ip-limit.ts";
import { getOrCreateLine, naturalVoice, parseGender } from "@/lib/lecture-audio.ts";
import { radioLine, spokenTitle, titlePostId, titleVoice } from "@/lib/radio.ts";
import { guessLang } from "@/lib/lecture.ts";
import { getPost } from "@/lib/data/posts";
import { db } from "@/lib/db";
import { listActiveThemes } from "@/lib/data/themes";

// Les phrases sont fixes et peu nombreuses ; la limite ne vise que la fabrication (les sons déjà faits sont servis sans compter).
const perIp = createIpLimiter(40, 60 * 60 * 1000);

/**
 * Une phrase de l'habillage de la radio (`?c=<clé>` : heure, annonce, liaison, mot de fin, ou le titre d'un
 * article de presse annoncé à la une), dite par la voix naturelle. Le texte est retrouvé ici à partir de
 * la clé, jamais fourni par le navigateur.
 * 404 si la voix naturelle manque : le lecteur dit alors la phrase avec la voix de l'appareil.
 */
export async function GET(request: Request) {
  const search = new URL(request.url).searchParams;
  const key = search.get("c") ?? "";
  let gender = parseGender(search.get("voix"));
  let text: string | null;
  let lang: "fr" | "en" = "fr";
  const postId = titlePostId(key);
  if (postId) {
    // Titre d'un article : presse seulement (rien d'écrit par un membre ne part au service de voix),
    // et une seule voix par article, pour ne le fabriquer qu'une fois.
    const post = await getPost(postId);
    text = post && post.status === "published" && post.sourceName ? spokenTitle(post.title) : null;
    gender = titleVoice(postId);
    if (text) lang = guessLang(text);
  } else {
    text = radioLine(key, await listActiveThemes());
  }
  if (!text) return new Response("Introuvable", { status: 404 });
  let file = await getOrCreateLine(db.query, text, null, gender, lang); // déjà fabriquée : servie sans compter
  const voice = naturalVoice(gender);
  if (!file && voice && perIp.allow(clientIp(request))) file = await getOrCreateLine(db.query, text, voice, gender, lang);
  if (!file) return new Response("Voix naturelle indisponible", { status: 404 });
  return audioResponse(request, file, 86_400);
}
