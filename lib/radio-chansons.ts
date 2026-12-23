// La pause musicale de la radio : des chansons créées pour Valyo, choisies à l'oreille par le porteur,
// rangées dans public/radio/chansons/. L'auditeur règle leur fréquence (lib/radio-reglages.ts).
// Module pur : la liste, et la règle qui dit quand une chanson passe.

import type { RadioSegment, RadioVoice } from "./radio.ts";
import { pauseLine, backLine } from "./radio.ts";

export interface Song { slug: string; title: string }

export const SONGS: readonly Song[] = [
  { slug: "glass-on-fire", title: "Glass on Fire" },
  { slug: "glitch-disco-jazz", title: "Glitch (Disco Jazz Mix)" },
  { slug: "paper-cup-rain", title: "Paper Cup Rain" },
  { slug: "exit-sign", title: "Exit Sign" },
  { slug: "calm-triste-emotion-1", title: "Calm, Triste, Émotion" },
  { slug: "calm-triste-emotion-2", title: "Calm, Triste, Émotion (suite)" },
];

export const songUrl = (song: Song) => `/radio/chansons/${song.slug}.mp3`;

export const PAUSES = ["jamais", "parfois", "souvent"] as const;
export type Pauses = (typeof PAUSES)[number];
/** Une chanson tous les combien de flashs. */
const EVERY: Record<Pauses, number> = { jamais: 0, parfois: 5, souvent: 3 };

/** Une chanson passe-t-elle avant le flash de rang `position` (0 = le premier) ? Jamais avant le premier. */
export function isMusicBreak(position: number, pauses: Pauses): boolean {
  const every = EVERY[pauses];
  return every > 0 && position > 0 && position % every === 0;
}

/** La chanson de rang `turn` : elles passent à tour de rôle. */
export function songAt(turn: number, songs: readonly Song[] = SONGS): Song | null {
  if (songs.length === 0) return null;
  return songs[((Math.trunc(turn) % songs.length) + songs.length) % songs.length];
}

/** La pause : l'animateur l'annonce, la chanson passe, l'animateur reprend la main. */
export function breakSegments(song: Song, anchor: RadioVoice): RadioSegment[] {
  return [
    { kind: "voix", ...pauseLine(), voice: anchor },
    { kind: "son", url: songUrl(song), title: song.title },
    { kind: "voix", ...backLine(), voice: anchor },
  ];
}
