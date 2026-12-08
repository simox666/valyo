// Les stations de la radio : « Radio Tout » et une station par thème, avec leur liste d'écoute.
// Articles de presse seulement : un texte écrit par un membre n'est jamais envoyé au service de voix.

import type { Post } from "./data/posts";
import { flashSpeech } from "./lecture.ts";
import type { SynthesisState } from "./actus/synthesis.ts";
import type { RadioTheme } from "./radio.ts";

export interface StationTrack { id: string; title: string; source: string; text: string; theme: RadioTheme | null }

/** Un flash dure une trentaine de secondes, liaison comprise. */
export const FLASH_SECONDS = 35;

export function stationMinutes(count: number): number {
  return Math.max(1, Math.round((count * FLASH_SECONDS) / 60));
}

export function stationTracks(posts: Post[], syntheses: Map<string, SynthesisState>): StationTrack[] {
  return posts.filter((p) => p.sourceName).map((p) => {
    const s = syntheses.get(p.id);
    return {
      id: p.id, title: p.title, source: p.sourceName!,
      theme: p.themes[0] ? { slug: p.themes[0].slug, name: p.themes[0].name } : null,
      text: flashSpeech({ title: p.title, sourceName: p.sourceName!, body: p.body }, s?.status === "ready" ? (s as { content: { essentiel: string } }).content.essentiel : null),
    };
  });
}
