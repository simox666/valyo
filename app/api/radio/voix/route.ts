import { audioResponse } from "@/lib/audio-response.ts";
import { clientIp, createIpLimiter } from "@/lib/ip-limit.ts";
import { getOrCreateLine, naturalVoice, parseGender } from "@/lib/lecture-audio.ts";
import { radioLine } from "@/lib/radio.ts";
import { db } from "@/lib/db";
import { listActiveThemes } from "@/lib/data/themes";

// Les phrases sont fixes et peu nombreuses ; la limite ne vise que la fabrication (les sons déjà faits sont servis sans compter).
const perIp = createIpLimiter(40, 60 * 60 * 1000);

/**
 * Une phrase de l'habillage de la radio (`?c=<clé>` : annonce, liaison ou mot de fin), dite par la voix
 * naturelle. Le texte est retrouvé ici à partir de la clé, jamais fourni par le navigateur.
 * 404 si la voix naturelle manque : le lecteur dit alors la phrase avec la voix de l'appareil.
 */
export async function GET(request: Request) {
  const search = new URL(request.url).searchParams;
  const key = search.get("c") ?? "";
  const gender = parseGender(search.get("voix"));
  const text = radioLine(key, await listActiveThemes());
  if (!text) return new Response("Introuvable", { status: 404 });
  let file = await getOrCreateLine(db.query, text, null, gender); // déjà fabriquée : servie sans compter
  const voice = naturalVoice(gender);
  if (!file && voice && perIp.allow(clientIp(request))) file = await getOrCreateLine(db.query, text, voice, gender);
  if (!file) return new Response("Voix naturelle indisponible", { status: 404 });
  return audioResponse(request, file, 86_400);
}
