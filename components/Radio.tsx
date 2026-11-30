"use client";

// La radio de Valyo : les articles du fil lus à la suite, un « flash » d'une trentaine de secondes
// chacun (la source, le titre, l'essentiel). « Radio Tout » ou « Radio <thème> » selon le filtre du fil.
//
// Deux composants : RadioButton, dans le fil, envoie sa liste d'écoute ; RadioDock, posé une fois dans
// la mise en page, joue et reste en place quand on change de page. Voix naturelle du serveur ; si elle
// n'est pas disponible pour un article (plafond atteint, service en panne), la voix de l'appareil prend
// le relais pour celui-là. Les articles déjà écoutés sont retenus sur l'appareil pour reprendre aux nouveaux.

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { speechChunks } from "@/lib/lecture.ts";

export interface RadioTrack {
  id: string;
  title: string;
  source: string;
  /** Ce que lit la voix de l'appareil si la voix naturelle manque. */
  text: string;
}

interface Station { name: string; tracks: RadioTrack[] }

const START = "valyo:radio";
const LISTEN = "valyo:lecture"; // même signal que les boutons « Écouter » : un seul son à la fois
const HEARD_KEY = "valyo:radio-ecoutes";
const DOCK_ID = "radio";

const flashUrl = (id: string) => `/api/posts/${id}/lecture?type=flash`;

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
export function RadioButton({ name, tracks }: Station) {
  if (tracks.length === 0) return null;
  return (
    <button type="button" onClick={() => window.dispatchEvent(new CustomEvent<Station>(START, { detail: { name, tracks } }))}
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
  const audio = useRef<HTMLAudioElement | null>(null);
  const run = useRef(0); // invalide les rappels d'une piste quittée
  const live = useRef<{ station: Station | null; index: number }>({ station: null, index: 0 });
  live.current = { station, index };

  const stopSpeech = () => { if ("speechSynthesis" in window) window.speechSynthesis.cancel(); };

  function play(next: Station, at: number) {
    const mine = ++run.current;
    stopSpeech();
    if (at >= next.tracks.length) { audio.current?.pause(); setState("ended"); return; }
    const track = next.tracks[at];
    setStation(next); setIndex(at); setState("loading"); setDeviceVoice(false);
    window.dispatchEvent(new CustomEvent(LISTEN, { detail: DOCK_ID }));
    const done = () => { if (run.current === mine) { markHeard(track.id); play(next, at + 1); } };

    // Voix de l'appareil, en secours pour cette piste.
    const speak = () => {
      if (run.current !== mine) return;
      if (!("speechSynthesis" in window)) return done();
      setDeviceVoice(true); setState("playing");
      const parts = speechChunks(track.text);
      const say = (k: number) => {
        if (run.current !== mine) return;
        if (k >= parts.length) return done();
        const u = new SpeechSynthesisUtterance(parts[k]);
        u.lang = "fr-FR";
        u.onend = () => say(k + 1);
        u.onerror = () => done();
        window.speechSynthesis.speak(u);
      };
      say(0);
    };

    // Un seul élément audio pour toute la radio : sur iPhone, c'est ce qui autorise l'enchaînement sans nouveau toucher.
    const el = audio.current ?? new Audio();
    audio.current = el;
    el.preload = "auto";
    el.onplaying = () => {
      if (run.current !== mine) return;
      setState("playing");
      // Pendant l'écoute, on fait préparer le flash suivant : pas de blanc entre deux articles.
      const following = next.tracks[at + 1];
      if (following) void fetch(flashUrl(following.id)).then((r) => r.arrayBuffer()).catch(() => {});
    };
    el.onended = done;
    el.onerror = speak;
    el.src = flashUrl(track.id);
    el.play().catch((error: Error) => { if (run.current === mine && error.name === "NotAllowedError") setState("paused"); });

    if ("mediaSession" in navigator) {
      navigator.mediaSession.metadata = new MediaMetadata({ title: track.title, artist: track.source, album: next.name });
      navigator.mediaSession.setActionHandler("nexttrack", () => play(next, at + 1));
      navigator.mediaSession.setActionHandler("previoustrack", () => play(next, Math.max(0, at - 1)));
    }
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
    if (state === "ended") return play(s, 0);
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
      play(next, first < 0 ? 0 : first);
    };
    const other = (event: Event) => {
      if ((event as CustomEvent<string>).detail === DOCK_ID || !live.current.station) return;
      // Un bouton « Écouter » démarre : la radio se met en pause.
      run.current++;
      stopSpeech();
      audio.current?.pause();
      setState("paused");
    };
    window.addEventListener(START, start);
    window.addEventListener(LISTEN, other);
    return () => { window.removeEventListener(START, start); window.removeEventListener(LISTEN, other); };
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
        {!ended && <p className="truncate text-xs text-white/70">{track.source}</p>}
      </div>
      <button type="button" onClick={() => play(station, index - 1)} disabled={ended || index === 0} aria-label="Article précédent" className={button}><svg {...ICON}><path d="M18 6v12L9 12zM6 6v12" /></svg></button>
      <button type="button" onClick={() => play(station, index + 1)} disabled={ended} aria-label="Article suivant" className={button}><svg {...ICON}><path d="M6 6v12l9-6zM18 6v12" /></svg></button>
      <button type="button" onClick={close} aria-label="Fermer la radio" className={button}><svg {...ICON}><path d="M6 6l12 12M18 6 6 18" /></svg></button>
    </section>
  );
}
