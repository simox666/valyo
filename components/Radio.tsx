"use client";

// La radio de Valyo : les articles du fil lus à la suite, un « flash » d'une trentaine de secondes
// chacun (la source, le titre, l'essentiel), habillés comme une antenne : annonce de la station à
// l'ouverture, phrase de liaison entre deux articles, mot de fin (lib/radio.ts). « Radio Tout » ou « Radio <thème> » selon le filtre du fil.
//
// Deux composants : RadioButton, dans le fil, envoie sa liste d'écoute ; RadioDock, posé une fois dans
// la mise en page, joue et reste en place quand on change de page. Voix naturelle du serveur ; si elle
// n'est pas disponible pour un article (plafond atteint, service en panne), la voix de l'appareil prend
// le relais pour celui-là. Les articles déjà écoutés sont retenus sur l'appareil pour reprendre aux nouveaux.

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { speechChunks } from "@/lib/lecture.ts";
import { otherVoice, readVoice, writeVoice, withVoice, VOICE_EVENT, type VoiceChoice } from "@/lib/voix-pref.ts";
import { introLine, linkLine, outroLine, type RadioLine, type RadioTheme } from "@/lib/radio.ts";

export interface RadioTrack {
  id: string;
  title: string;
  source: string;
  /** Ce que lit la voix de l'appareil si la voix naturelle manque. */
  text: string;
  /** Rubrique de l'article : annoncée quand elle change, sur la radio tous thèmes. */
  theme: RadioTheme | null;
}

/** `theme` : le thème de la station, ou null pour la radio tous thèmes. */
interface Station { name: string; theme: RadioTheme | null; tracks: RadioTrack[] }

const START = "valyo:radio";
const LISTEN = "valyo:lecture"; // même signal que les boutons « Écouter » : un seul son à la fois
const HEARD_KEY = "valyo:radio-ecoutes";
const DOCK_ID = "radio";

const flashUrl = (id: string) => withVoice(`/api/posts/${id}/lecture?type=flash`, readVoice());
const lineUrl = (key: string) => withVoice(`/api/radio/voix?c=${encodeURIComponent(key)}`, readVoice());

function readHeard(): string[] {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(HEARD_KEY) ?? "[]");
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === "string") : [];
  } catch { return []; }
}
function markHeard(id: string) {
  try { window.localStorage.setItem(HEARD_KEY, JSON.stringify([...readHeard().filter((x) => x !== id), id].slice(-400))); } catch { /* stockage indisponible : la radio marche, sans mémoire */ }
}

const ICON = { width: 18, height: 18, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.9, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true };
const Antenna = () => <svg {...ICON}><circle cx="12" cy="12" r="2" /><path d="M7.8 16.2a6 6 0 0 1 0-8.4M16.2 7.8a6 6 0 0 1 0 8.4M4.9 19.1a10 10 0 0 1 0-14.2M19.1 4.9a10 10 0 0 1 0 14.2" /></svg>;

/** Dans le fil : lance la radio sur les articles affichés. */
export function RadioButton({ name, theme, tracks }: Station) {
  if (tracks.length === 0) return null;
  return (
    <button type="button" onClick={() => window.dispatchEvent(new CustomEvent<Station>(START, { detail: { name, theme, tracks } }))}
      className="ml-auto inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-lg px-3 text-sm font-semibold text-accent ring-1 ring-accent-line transition hover:bg-accent-soft"
      title={`Écouter les ${tracks.length} articles à la suite`}>
      <Antenna />{name}
    </button>
  );
}

/** Dans la mise en page : le lecteur, visible seulement quand une radio est lancée. */
export function RadioDock() {
  const [station, setStation] = useState<Station | null>(null);
  const [index, setIndex] = useState(0);
  const [state, setState] = useState<"loading" | "playing" | "paused" | "ended">("loading");
  const [deviceVoice, setDeviceVoice] = useState(false);
  const [voice, setVoice] = useState<VoiceChoice>("femme");
  const audio = useRef<HTMLAudioElement | null>(null);
  const run = useRef(0); // invalide les rappels d'une piste quittée
  const live = useRef<{ station: Station | null; index: number }>({ station: null, index: 0 });
  live.current = { station, index };

  const stopSpeech = () => { if ("speechSynthesis" in window) window.speechSynthesis.cancel(); };

  // Phrase de l'animateur avant l'article `at` : l'annonce de la station à l'ouverture, sinon une liaison
  // (la rubrique quand elle change, sur la radio tous thèmes).
  function leadFor(next: Station, at: number, opening: boolean): RadioLine | null {
    if (opening) return introLine(next.theme, new Date().getHours() >= 18 || new Date().getHours() < 5);
    if (at <= 0 || at >= next.tracks.length) return null;
    const section = next.tracks[at].theme;
    const changed = !next.theme && section && section.slug !== next.tracks[at - 1].theme?.slug;
    return linkLine(at, changed ? section : null);
  }

  /**
   * Joue l'article `at`. `lead` : "ouverture" fait précéder l'annonce de la station, "liaison" une phrase
   * d'enchaînement ; rien quand l'auditeur saute lui-même d'un article à l'autre.
   */
  function play(next: Station, at: number, lead: "ouverture" | "liaison" | null = null) {
    const mine = ++run.current;
    stopSpeech();
    setStation(next); setDeviceVoice(false);
    window.dispatchEvent(new CustomEvent(LISTEN, { detail: DOCK_ID }));
    const el = audio.current ?? new Audio(); // un seul élément audio : sur iPhone, c'est ce qui autorise l'enchaînement sans nouveau toucher
    audio.current = el;
    el.preload = "auto";
    const warm = (url: string) => void fetch(url).then((r) => r.arrayBuffer()).catch(() => {});

    /** Joue un son ; s'il manque, la voix de l'appareil dit `text`. `then` à la fin, dans les deux cas. */
    const sound = (url: string, text: string, onPlaying: () => void, then: () => void) => {
      const speak = () => {
        if (run.current !== mine) return;
        if (!("speechSynthesis" in window)) return then();
        setDeviceVoice(true); setState("playing");
        const parts = speechChunks(text);
        // Sur iPhone, la voix de l'appareil peut rester muette si elle n'est pas lancée par un toucher :
        // sans début de parole après quelques secondes, on passe à la suite plutôt que de rester bloqué.
        let started = false;
        let over = false;
        const end = () => { if (!over) { over = true; then(); } };
        setTimeout(() => { if (!started && run.current === mine) { window.speechSynthesis.cancel(); end(); } }, 4000);
        const say = (k: number) => {
          if (run.current !== mine || over) return;
          if (k >= parts.length) return end();
          const u = new SpeechSynthesisUtterance(parts[k]);
          u.lang = "fr-FR";
          u.onstart = () => { started = true; };
          u.onend = () => say(k + 1);
          u.onerror = () => end();
          window.speechSynthesis.speak(u);
        };
        say(0);
      };
      el.onplaying = () => { if (run.current === mine) { setState("playing"); onPlaying(); } };
      el.onended = () => { if (run.current === mine) then(); };
      el.onerror = speak;
      el.src = url;
      el.play().catch((error: Error) => { if (run.current === mine && error.name === "NotAllowedError") setState("paused"); });
    };

    // Après le dernier article : le mot de fin, puis l'arrêt.
    if (at >= next.tracks.length) {
      const finish = () => { if (run.current === mine) { el.pause(); setState("ended"); } };
      if (!lead || next.tracks.length === 0) return finish();
      const outro = outroLine(next.theme);
      setIndex(next.tracks.length - 1); setState("playing");
      return sound(lineUrl(outro.key), outro.text, () => {}, finish);
    }

    const track = next.tracks[at];
    setIndex(at); setState("loading");
    const flash = () => {
      if (run.current !== mine) return;
      setDeviceVoice(false);
      sound(flashUrl(track.id), track.text, () => {
        // Pendant l'écoute, on fait préparer la suite (liaison et flash) : pas de blanc entre deux articles.
        const following = next.tracks[at + 1];
        const link = following ? leadFor(next, at + 1, false) : outroLine(next.theme);
        if (link) warm(lineUrl(link.key));
        if (following) warm(flashUrl(following.id));
      }, () => { markHeard(track.id); play(next, at + 1, "liaison"); });
    };
    const line = lead ? leadFor(next, at, lead === "ouverture") : null;
    if (line) sound(lineUrl(line.key), line.text, () => warm(flashUrl(track.id)), flash);
    else flash();

    if ("mediaSession" in navigator) {
      navigator.mediaSession.metadata = new MediaMetadata({ title: track.title, artist: track.source, album: next.name });
      navigator.mediaSession.setActionHandler("nexttrack", () => play(next, at + 1));
      navigator.mediaSession.setActionHandler("previoustrack", () => play(next, Math.max(0, at - 1)));
    }
  }

  // Changement de voix : l'article en cours reprend au début avec l'autre voix.
  function switchVoice() {
    writeVoice(otherVoice(readVoice()));
    const { station: s, index: i } = live.current;
    if (s && state !== "ended") play(s, i);
  }

  function close() {
    run.current++;
    stopSpeech();
    if (audio.current) { audio.current.pause(); audio.current.removeAttribute("src"); }
    setStation(null);
  }
  function toggle() {
    const { station: s, index: i } = live.current;
    if (!s) return;
    if (state === "ended") return play(s, 0, "ouverture");
    if (state === "paused") {
      if (deviceVoice) return play(s, i); // la voix de l'appareil ne reprend pas au milieu : on relit la piste
      setState("playing");
      void audio.current?.play().catch(() => setState("paused"));
      return;
    }
    run.current += deviceVoice ? 1 : 0;
    stopSpeech();
    audio.current?.pause();
    setState("paused");
  }

  useEffect(() => {
    const start = (event: Event) => {
      const next = (event as CustomEvent<Station>).detail;
      // On reprend au premier article pas encore écouté ; si tout l'a été, on repart du début.
      const heard = new Set(readHeard());
      const first = next.tracks.findIndex((t) => !heard.has(t.id));
      play(next, first < 0 ? 0 : first, "ouverture");
    };
    const other = (event: Event) => {
      if ((event as CustomEvent<string>).detail === DOCK_ID || !live.current.station) return;
      // Un bouton « Écouter » démarre : la radio se met en pause.
      run.current++;
      stopSpeech();
      audio.current?.pause();
      setState("paused");
    };
    setVoice(readVoice());
    const voiceChanged = () => setVoice(readVoice());
    window.addEventListener(VOICE_EVENT, voiceChanged);
    window.addEventListener(START, start);
    window.addEventListener(LISTEN, other);
    return () => { window.removeEventListener(VOICE_EVENT, voiceChanged); window.removeEventListener(START, start); window.removeEventListener(LISTEN, other); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!station) return null;
  const track = station.tracks[Math.min(index, station.tracks.length - 1)];
  const ended = state === "ended";
  const button = "flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-white/80 transition hover:bg-white/10 hover:text-white disabled:opacity-30";
  return (
    <section aria-label={`Lecteur : ${station.name}`}
      className="fixed inset-x-2 bottom-[76px] z-30 mx-auto flex max-w-xl items-center gap-2 rounded-card bg-ink px-3 py-2 text-white shadow-xl ring-1 ring-black/10 lg:inset-x-auto lg:bottom-5 lg:right-5 lg:w-[26rem]">
      <button type="button" onClick={toggle} aria-label={state === "playing" || state === "loading" ? "Mettre en pause" : ended ? "Réécouter depuis le début" : "Reprendre"}
        className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-accent text-white ${state === "loading" ? "animate-pulse" : ""}`}>
        <svg {...ICON} fill="currentColor" stroke="none">{state === "playing" || state === "loading" ? <path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" /> : <path d="M8 5v14l11-7z" />}</svg>
      </button>
      <div className="min-w-0 flex-1" aria-live="polite">
        <p className="truncate font-mono text-[11px] uppercase tracking-wide text-white/70">
          {station.name} · {ended ? "terminé" : `${index + 1} / ${station.tracks.length}`}{state === "loading" ? " · préparation…" : deviceVoice ? " · voix de l’appareil" : ""}
        </p>
        {ended
          ? <p className="truncate text-sm font-semibold">Vous avez tout écouté.</p>
          : <Link href={`/p/${track.id}`} className="block truncate text-sm font-semibold hover:underline" title={track.title}>{track.title}</Link>}
        {!ended && (
          <p className="flex items-center gap-1.5 text-xs text-white/70">
            <span className="truncate">{track.source}</span>
            <span aria-hidden>·</span>
            <button type="button" onClick={switchVoice} className="shrink-0 underline decoration-white/40 underline-offset-2 hover:text-white" title={voice === "femme" ? "Passer à la voix d’homme" : "Passer à la voix de femme"}>
              {voice === "femme" ? "voix de femme" : "voix d’homme"}
            </button>
          </p>
        )}
      </div>
      <button type="button" onClick={() => play(station, index - 1)} disabled={ended || index === 0} aria-label="Article précédent" className={button}><svg {...ICON}><path d="M18 6v12L9 12zM6 6v12" /></svg></button>
      <button type="button" onClick={() => play(station, index + 1)} disabled={ended} aria-label="Article suivant" className={button}><svg {...ICON}><path d="M6 6v12l9-6zM18 6v12" /></svg></button>
      <button type="button" onClick={close} aria-label="Fermer la radio" className={button}><svg {...ICON}><path d="M6 6l12 12M18 6 6 18" /></svg></button>
    </section>
  );
}
