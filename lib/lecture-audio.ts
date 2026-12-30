import { createHash, randomUUID } from "node:crypto";
import { mkdir, readdir, rename, stat, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import type { Query } from "./editorial/types.ts";

// Lecture audio avec une voix naturelle (service de synthèse vocale). Le son est fabriqué au premier
// clic sur « Écouter », puis conservé : les écoutes suivantes ne coûtent rien. Un fichier par
// publication et par type (article ou synthèse) ; si le texte change, il est refait.
// Garde-fous : longueur plafonnée par écoute, et nombre de caractères plafonné par jour.

export type AudioKind = "article" | "synthese" | "flash";
/** Fabrique le son d'un passage (MP3). Injecté : les tests n'appellent aucun service. */
export type Voice = ((text: string, lang: "fr" | "en") => Promise<Buffer>) & { /** Longueur maximale d'un appel, si elle est plus courte que celle par défaut. */ maxChars?: number };

/** L'auditeur choisit une voix de femme ou d'homme (9 décembre 2026) ; un son est gardé par voix. */
export const VOICE_GENDERS = ["femme", "homme"] as const;
export type VoiceGender = (typeof VOICE_GENDERS)[number];
export const parseGender = (value: unknown): VoiceGender => (value === "homme" ? "homme" : "femme");

export const MAX_SPOKEN_CHARS = 6000;
/** Limite par appel du service de voix (4 096 caractères), avec une marge. */
const REQUEST_CHARS = 3800;

const uploadsDir = () => process.env.UPLOADS_DIR || path.join(process.cwd(), ".data", "uploads");
export const lectureDir = () => path.join(uploadsDir(), "lecture");
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export const lectureFile = (id: string) => path.join(lectureDir(), id);

/**
 * Plafond quotidien de caractères envoyés au service de voix. Plus bas avec ElevenLabs, facturé nettement plus cher
 * au caractère. Zéro est une vraie valeur : il arrête toute fabrication (audit du 7 décembre 2026, A01).
 */
export function dailyCharLimit(): number {
  const raw = (process.env.VALYO_AUDIO_CARACTERES_PAR_JOUR ?? "").trim();
  const set = /^\d+$/.test(raw) ? Number.parseInt(raw, 10) : NaN;
  return Number.isFinite(set) ? set : process.env.ELEVENLABS_API_KEY ? 30_000 : 200_000;
}

/**
 * Réserve `chars` caractères sur le budget du jour (UTC) AVANT tout appel au service de voix, en une seule
 * instruction atomique : deux fabrications simultanées, même sur deux instances, ne peuvent pas dépasser le
 * plafond à elles deux. Une réservation n'est jamais rendue : un appel qui échoue a pu être facturé.
 */
export async function reserveAudioChars(q: Query, chars: number): Promise<boolean> {
  const limit = dailyCharLimit();
  if (chars <= 0 || chars > limit) return false;
  const rows = await q(
    `INSERT INTO audio_budget (day, chars) VALUES ((now() AT TIME ZONE 'utc')::date, $1)
     ON CONFLICT (day) DO UPDATE SET chars = audio_budget.chars + EXCLUDED.chars
       WHERE audio_budget.chars + EXCLUDED.chars <= $2
     RETURNING chars`,
    [chars, limit],
  );
  return rows.length > 0;
}

/**
 * Rend une réservation quand le service de voix a refusé la demande faute de crédits : ce refus n'est pas facturé,
 * et sans cela une panne de crédits épuise aussi le plafond du jour (30 décembre 2026). Tout autre échec reste compté.
 */
async function refundIfOutOfCredits(q: Query, chars: number, error: unknown): Promise<void> {
  if (!/quota_exceeded/.test((error as Error)?.message ?? "")) return;
  await q(`UPDATE audio_budget SET chars = greatest(0, chars - $1) WHERE day = (now() AT TIME ZONE 'utc')::date`, [chars]).catch(() => {});
}

/** Au plus quatre appels au service de voix en même temps dans ce processus. */
const MAX_VOICE_CALLS = 4;
let voiceCalls = 0;
const voiceQueue: (() => void)[] = [];
async function withVoiceSlot<T>(work: () => Promise<T>): Promise<T> {
  if (voiceCalls >= MAX_VOICE_CALLS) await new Promise<void>((resolve) => voiceQueue.push(resolve));
  else voiceCalls++;
  try { return await work(); } finally {
    const next = voiceQueue.shift();
    if (next) next(); else voiceCalls--;
  }
}

/** La voix naturelle n'est proposée que si une clé d'un service de voix est configurée. */
export const naturalVoiceEnabled = () => Boolean(process.env.ELEVENLABS_API_KEY || process.env.OPENAI_API_KEY);

/** Texte réellement lu : espaces normalisés, adresses retirées, coupé proprement à la fin d'une phrase. */
export function spokenText(text: string, max = MAX_SPOKEN_CHARS): string {
  const clean = text.replace(/https?:\/\/\S+/g, " ").replace(/[*_#>`]+/g, " ").replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  const slice = clean.slice(0, max);
  const end = Math.max(slice.lastIndexOf(". "), slice.lastIndexOf("! "), slice.lastIndexOf("? "));
  return end > max * 0.5 ? slice.slice(0, end + 1) : slice;
}

/** Découpe en morceaux acceptés par le service, sans couper une phrase quand c'est possible. */
export function requestChunks(text: string, max = REQUEST_CHARS): string[] {
  const chunks: string[] = [];
  let rest = text.trim();
  while (rest.length > max) {
    const slice = rest.slice(0, max);
    const end = Math.max(slice.lastIndexOf(". "), slice.lastIndexOf("! "), slice.lastIndexOf("? "), slice.lastIndexOf("… "));
    const at = end > max * 0.4 ? end + 1 : slice.lastIndexOf(" ") > 0 ? slice.lastIndexOf(" ") : max;
    chunks.push(rest.slice(0, at).trim());
    rest = rest.slice(at).trim();
  }
  if (rest) chunks.push(rest);
  return chunks;
}

/** Voix choisie à l'oreille par le porteur le 30 novembre 2026, parmi douze essais (dossier essais-voix). */
export const DEFAULT_VOICE = "ash";
export const DEFAULT_VOICE_MODEL = "gpt-4o-mini-tts";
/** Consigne de diction : sans elle, ces voix conçues pour l'anglais gardent une pointe d'accent. */
export const FRENCH_DICTION = "Tu présentes le journal d'une radio française et tu es de Paris. Parle un français de France parfaitement naturel, sans aucune trace d'accent anglais ou américain : « r » français, voyelles nasales nettes, liaisons faites. Ton chaleureux et vivant, débit posé, légère pause après chaque phrase. Ne lis jamais comme un robot.";

/** Modèle et voix en service : entrent dans l'empreinte des sons, pour qu'un changement de voix les fasse refaire. */
export const voiceSignature = (gender: VoiceGender = "femme") =>
  process.env.ELEVENLABS_API_KEY
    ? `elevenlabs/${ELEVEN_MODEL}/${ELEVEN_VOICES[gender].id}`
    : `${process.env.VALYO_VOIX_MODELE || DEFAULT_VOICE_MODEL}/${process.env.VALYO_VOIX || DEFAULT_VOICE}`;

/**
 * Voix françaises d'ElevenLabs, choisies à l'oreille par le porteur le 9 décembre 2026 (dossier essais-voix/elevenlabs) :
 * Anaïs et Peter, avec le modèle le plus expressif. Elles remplacent la voix d'OpenAI, dont l'arrêt est annoncé pour le 6 janvier 2027.
 */
export const ELEVEN_MODEL = "eleven_v3";
export const ELEVEN_VOICES: Record<VoiceGender, { id: string; name: string }> = {
  femme: { id: "5OnMHwgTFgvPVwE8jP6B", name: "Anaïs" },
  homme: { id: "JdwJ7jL68CWmQZuo7KgG", name: "Peter" },
};

export function elevenLabsVoice(options: { apiKey: string; gender: VoiceGender; fetchFn?: typeof fetch }): Voice {
  const send = options.fetchFn ?? fetch;
  const voice: Voice = async (text, lang) => {
    const response = await send(`https://api.elevenlabs.io/v1/text-to-speech/${ELEVEN_VOICES[options.gender].id}?output_format=mp3_44100_128`, {
      method: "POST",
      headers: { "xi-api-key": options.apiKey, "Content-Type": "application/json" },
      body: JSON.stringify({ text, model_id: ELEVEN_MODEL, language_code: lang }),
      signal: AbortSignal.timeout(120_000),
    });
    if (!response.ok) throw new Error(`Service de voix : réponse ${response.status} ${(await response.text()).slice(0, 200)}`);
    return Buffer.from(await response.arrayBuffer());
  };
  voice.maxChars = 2500; // marge sous la limite par appel de ce modèle
  return voice;
}

/** La voix naturelle en service pour ce choix de l'auditeur, ou null si aucun service n'est configuré. */
export function naturalVoice(gender: VoiceGender): Voice | null {
  if (process.env.ELEVENLABS_API_KEY) return elevenLabsVoice({ apiKey: process.env.ELEVENLABS_API_KEY, gender });
  if (process.env.OPENAI_API_KEY) return openAiVoice({ apiKey: process.env.OPENAI_API_KEY });
  return null;
}

export function openAiVoice(options: { apiKey: string; model?: string; voice?: string; fetchFn?: typeof fetch }): Voice {
  const model = options.model || process.env.VALYO_VOIX_MODELE || DEFAULT_VOICE_MODEL;
  const voice = options.voice || process.env.VALYO_VOIX || DEFAULT_VOICE;
  const send = options.fetchFn ?? fetch;
  return async (text, lang) => {
    const body: Record<string, unknown> = { model, voice, input: text, response_format: "mp3" };
    // Les voix sont réglées pour l'anglais : on précise la langue et le ton (ignoré par les anciens modèles tts-1).
    if (!model.startsWith("tts-1")) {
      body.instructions = lang === "fr"
        ? FRENCH_DICTION
        : "Read this text in clear, natural English, in the calm tone of a radio journalist.";
    }
    const response = await send("https://api.openai.com/v1/audio/speech", {
      method: "POST",
      headers: { Authorization: `Bearer ${options.apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(60_000),
    });
    if (!response.ok) throw new Error(`Service de voix : réponse ${response.status} ${(await response.text()).slice(0, 200)}`);
    return Buffer.from(await response.arrayBuffer());
  };
}

export type AudioResult =
  | { ok: true; file: string; bytes: number; created: boolean }
  | { ok: false; reason: "vide" | "quota" | "service" };

export interface AudioInput { postId: string; kind: AudioKind; text: string; lang: "fr" | "en"; gender?: VoiceGender }

const inFlight = new Map<string, Promise<AudioResult>>();

/**
 * Renvoie le fichier audio de cette publication, en le fabriquant si besoin.
 * `voice` absent (pas de clé) : seul un son déjà fabriqué peut être servi.
 */
export function getOrCreateAudio(q: Query, input: AudioInput, voice: Voice | null): Promise<AudioResult> {
  const key = `${input.postId}:${input.kind}:${input.gender ?? "femme"}`;
  const running = inFlight.get(key);
  if (running) return running; // deux écoutes simultanées : une seule fabrication
  const work = produce(q, input, voice).finally(() => inFlight.delete(key));
  inFlight.set(key, work);
  return work;
}

async function produce(q: Query, input: AudioInput, voice: Voice | null): Promise<AudioResult> {
  const text = spokenText(input.text);
  if (text.length < 20) return { ok: false, reason: "vide" };
  const gender = input.gender ?? "femme";
  const hash = createHash("sha256").update(`${input.lang}\n${voiceSignature(gender)}\n${text}`).digest("hex");
  const [existing] = await q<{ id: string; text_hash: string; bytes: number }>(`SELECT id, text_hash, bytes FROM post_audio WHERE post_id = $1 AND kind = $2 AND voice = $3`, [input.postId, input.kind, gender]);
  if (existing && existing.text_hash === hash) {
    try { await stat(lectureFile(existing.id)); return { ok: true, file: lectureFile(existing.id), bytes: existing.bytes, created: false }; } catch { /* fichier perdu : on le refait */ }
  }
  if (!voice) return { ok: false, reason: "service" };
  if (!(await reserveAudioChars(q, text.length))) return { ok: false, reason: "quota" };

  let audio: Buffer;
  try {
    const parts: Buffer[] = [];
    for (const chunk of requestChunks(text, voice.maxChars ?? REQUEST_CHARS)) parts.push(await withVoiceSlot(() => voice(chunk, input.lang)));
    audio = Buffer.concat(parts);
  } catch (error) {
    console.error("[lecture] fabrication en échec :", (error as Error).message);
    await refundIfOutOfCredits(q, text.length, error);
    return { ok: false, reason: "service" };
  }
  if (audio.length < 200) return { ok: false, reason: "service" };

  const id = randomUUID();
  await mkdir(lectureDir(), { recursive: true });
  await writeFile(`${lectureFile(id)}.tmp`, audio);
  await rename(`${lectureFile(id)}.tmp`, lectureFile(id));
  await q(
    `INSERT INTO post_audio (id, post_id, kind, voice, text_hash, bytes, chars) VALUES ($1, $2, $3, $4, $5, $6, $7)
     ON CONFLICT (post_id, kind, voice) DO UPDATE SET id = EXCLUDED.id, text_hash = EXCLUDED.text_hash, bytes = EXCLUDED.bytes, chars = EXCLUDED.chars, created_at = now()`,
    [id, input.postId, input.kind, gender, hash, audio.length, text.length],
  );
  if (existing) await unlink(lectureFile(existing.id)).catch(() => {});
  return { ok: true, file: lectureFile(id), bytes: audio.length, created: true };
}

/** Efface les sons des publications retirées ou supprimées, et les fichiers sans ligne en base. */
export async function sweepLecture(q: Query, minAgeMs = 10 * 60 * 1000): Promise<number> {
  await q(`DELETE FROM post_audio a USING posts p WHERE p.id = a.post_id AND p.status <> 'published'`);
  let names: string[];
  try { names = await readdir(lectureDir()); } catch { return 0; }
  const ids = names.filter((n) => UUID.test(n));
  const known = new Set(ids.length ? (await q<{ id: string }>(`SELECT id FROM post_audio WHERE id = ANY($1::uuid[])`, [ids])).map((r) => r.id) : []);
  let removed = 0;
  for (const name of [...ids.filter((id) => !known.has(id)), ...names.filter((n) => n.endsWith(".tmp"))]) {
    const file = path.join(lectureDir(), name);
    try {
      if (Date.now() - (await stat(file)).mtimeMs < minAgeMs) continue;
      await unlink(file);
      removed++;
    } catch { /* déjà parti */ }
  }
  return removed;
}

/**
 * Son d'une phrase fixe de la radio (annonce, liaison, mot de fin) : fabriqué une fois, gardé sur le
 * volume sous un nom tiré du texte et de la voix. Comptée dans le plafond quotidien comme le reste. Renvoie le chemin du fichier, ou null si la voix naturelle n'est pas disponible.
 */
const linesInFlight = new Map<string, Promise<string | null>>();
export function getOrCreateLine(q: Query, text: string, voice: Voice | null, gender: VoiceGender = "femme", lang: "fr" | "en" = "fr"): Promise<string | null> {
  const name = `radio-${createHash("sha256").update(`${voiceSignature(gender)}\n${text}`).digest("hex").slice(0, 32)}`;
  const file = path.join(lectureDir(), name);
  const running = linesInFlight.get(name);
  if (running) return running;
  const work = (async () => {
    try { await stat(file); return file; } catch { /* pas encore fabriqué */ }
    if (!voice) return null;
    try {
      if (!(await reserveAudioChars(q, text.length))) return null;
      const audio = await withVoiceSlot(() => voice(text, lang)).catch(async (error) => { await refundIfOutOfCredits(q, text.length, error); throw error; });
      if (audio.length < 200) return null;
      await mkdir(lectureDir(), { recursive: true });
      const tmp = `${file}.${randomUUID()}.tmp`;
      await writeFile(tmp, audio);
      await rename(tmp, file);
      return file;
    } catch (error) {
      console.error("[radio] phrase en échec :", (error as Error).message);
      return null;
    }
  })().finally(() => linesInFlight.delete(name));
  linesInFlight.set(name, work);
  return work;
}
