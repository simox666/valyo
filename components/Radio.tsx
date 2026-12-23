"use client";

// La radio de Valyo : les articles du fil lus à la suite, un « flash » d'une trentaine de secondes
// chacun (la source, le titre, l'essentiel), habillés comme une antenne : l'heure, l'annonce de la station
// et les titres à l'ouverture, une phrase de liaison entre deux articles, le rappel des titres et le mot de
// fin (lib/radio.ts), à deux voix. « Radio Tout » ou « Radio <thème> » selon le filtre du fil.
//
// RadioBanner (en tête du fil) et StationCard (page /radio) envoient leur liste d'écoute ; RadioDock, posé une fois dans
// la mise en page, joue et reste en place quand on change de page. Voix naturelle du serveur ; si elle
// n'est pas disponible pour un article (plafond atteint, service en panne), la voix de l'appareil prend
// le relais pour celui-là. Les articles déjà écoutés sont retenus sur l'appareil pour reprendre aux nouveaux.

import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import { speechChunks } from "@/lib/lecture.ts";
import { readVoice, writeVoice, withVoice, VOICE_EVENT, type VoiceChoice } from "@/lib/voix-pref.ts";
import { DEFAULT_SETTINGS, EXPRESS_TRACKS, readSettings, writeSettings, SETTINGS_EVENT, type RadioSettings } from "@/lib/radio-reglages.ts";
import { breakSegments, isMusicBreak, songAt } from "@/lib/radio-chansons.ts";
import { closingSegments, flashVoice, linkSegments, openingSegments, type RadioSegment, type RadioTheme, type RadioVoice } from "@/lib/radio.ts";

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

// Deux voix à l'antenne : celle choisie par l'auditeur présente ; chaque flash a la sienne, fixée par l'article.
const flashUrl = (id: string) => withVoice(`/api/posts/${id}/lecture?type=flash`, flashVoice(id));
const lineUrl = (key: string, voice: RadioVoice) => withVoice(`/api/radio/voix?c=${encodeURIComponent(key)}`, voice);
const segmentUrl = (segment: RadioSegment) => (segment.kind === "son" ? segment.url : lineUrl(segment.key, segment.voice));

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

// Les chansons passent à tour de rôle, d'une écoute à l'autre : le rang est retenu sur l'appareil.
const SONG_KEY = "valyo:radio-chanson";
function nextSong() {
  let turn = Math.floor(Math.random() * 1000);
  try { const kept = Number.parseInt(window.localStorage.getItem(SONG_KEY) ?? "", 10); if (Number.isFinite(kept)) turn = kept + 1; window.localStorage.setItem(SONG_KEY, String(turn)); } catch { /* sans mémoire : une chanson au hasard */ }
  return songAt(turn);
}

const unheard = (tracks: RadioTrack[]) => { const heard = new Set(readHeard()); return tracks.filter((t) => !heard.has(t.id)); };

const ON_AIR = "valyo:radio-antenne";
let onAir: string | null = null; // la station en cours, pour une carte affichée après le lancement

/** Nom de la station à l'antenne, ou null. */
function useOnAir(): string | null {
  const [name, setName] = useState<string | null>(null);
  useEffect(() => {
    const sync = () => setName(onAir);
    sync();
    window.addEventListener(ON_AIR, sync);
    return () => window.removeEventListener(ON_AIR, sync);
  }, []);
  return name;
}

/** Nombre d'articles pas encore écoutés quand l'auditeur a déjà entamé la station ; null sinon. */
function useRemaining(tracks: RadioTrack[]): number | null {
  const [left, setLeft] = useState<number | null>(null);
  useEffect(() => {
    const sync = () => { const n = unheard(tracks).length; setLeft(n > 0 && n < tracks.length ? n : null); };
    sync();
    window.addEventListener(ON_AIR, sync);
    return () => window.removeEventListener(ON_AIR, sync);
  }, [tracks]);
  return left;
}
const count = (n: number, left: number | null) => left ? `Reprendre : ${left} flash${left > 1 ? "s" : ""} à écouter` : `${n} flash${n > 1 ? "s" : ""}`;

const launch = (station: Station) => window.dispatchEvent(new CustomEvent<Station>(START, { detail: station }));
const Play = ({ size = 18 }: { size?: number }) => <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden><path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.5-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5z" /></svg>;
const Bars = () => (
  <span aria-hidden className="flex h-4 items-end gap-[3px]">
    {[0, 1, 2].map((i) => <span key={i} className="w-[3px] animate-pulse rounded-sm bg-current" style={{ height: `${[60, 100, 75][i]}%`, animationDelay: `${i * 180}ms` }} />)}
  </span>
);

/** En tête du fil : le bandeau de la radio, qui lance la station du filtre en cours. */
export function RadioBanner({ name, theme, tracks, minutes, label = "L’actu à écouter" }: Station & { minutes: number; /** Petite ligne au-dessus du nom de la station. */ label?: string }) {
  const live = useOnAir() === name;
  const left = useRemaining(tracks);
  if (tracks.length === 0) return null;
  return (
    <section aria-label="La radio de Valyo" className="flex items-center gap-3 rounded-card bg-accent-soft p-3 text-ink ring-1 ring-accent-line sm:p-4">
      <button type="button" onClick={() => launch({ name, theme, tracks })} aria-label={`Écouter ${name}`}
        className="group flex min-w-0 flex-1 items-center gap-3 text-left">
        <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-accent text-white transition group-hover:scale-105">
          {live ? <Bars /> : <Play size={22} />}
        </span>
        <span className="min-w-0">
          <span className="flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-wide text-accent"><Antenna />{live ? "À l’antenne" : label}</span>
          <span className="block truncate text-base font-semibold sm:text-lg">{name}</span>
          <span className="block truncate text-xs text-soft">{count(tracks.length, left)}{!left && ` · environ ${minutes} min`}<span className="hidden sm:inline"> · à écouter les mains libres</span></span>
        </span>
      </button>
      <Link href="/radio" className="shrink-0 rounded-lg px-2.5 py-2 text-xs font-semibold text-accent ring-1 ring-accent-line hover:bg-white sm:text-sm">Stations<span className="hidden sm:inline"> par thème</span></Link>
    </section>
  );
}

/** Page /radio : une station, lancée d'un toucher. `lead` : la grande carte de la radio tous thèmes. */
export function StationCard({ name, theme, tracks, minutes, lead = false, children }: Station & { minutes: number; lead?: boolean; children?: React.ReactNode }) {
  const live = useOnAir() === name;
  const left = useRemaining(tracks);
  const empty = tracks.length === 0;
  const skin = lead ? "bg-ink text-white" : `bg-white text-ink ring-1 ${live ? "ring-accent" : "ring-line hover:ring-accent"}`;
  const soft = lead ? "text-white/70" : "text-muted";
  return (
    <button type="button" disabled={empty} onClick={() => launch({ name, theme, tracks })} aria-label={empty ? `${name} : rien à écouter pour l’instant` : `Écouter ${name}`}
      className={`group flex w-full items-center gap-3 rounded-card p-3.5 text-left transition disabled:opacity-60 ${lead ? "sm:p-5" : ""} ${skin}`}>
      {children}
      <span className="min-w-0 flex-1">
        <span className={`block truncate font-semibold ${lead ? "text-lg sm:text-xl" : "text-[15px]"}`}>{name}</span>
        <span className={`block truncate text-xs ${soft}`}>
          {empty ? "Rien à écouter pour l’instant" : live ? "À l’antenne" : left ? count(tracks.length, left) : `${count(tracks.length, null)} · environ ${minutes} min`}
        </span>
        {!empty && <span className={`mt-1 block truncate text-xs ${soft}`}>{lead ? "À la une : " : ""}{tracks[0].title}</span>}
      </span>
      {!empty && (
        <span className={`flex shrink-0 items-center justify-center rounded-full bg-accent text-white transition group-hover:scale-105 ${lead ? "h-14 w-14" : "h-10 w-10"}`}>
          {live ? <Bars /> : <Play size={lead ? 24 : 18} />}
        </span>
      )}
    </button>
  );
}

const SONG_NOW = "valyo:radio-chanson-maintenant";

/** Les réglages de l'auditeur. `dark` : dans le lecteur (fond sombre) ; sinon, sur une page (fond clair). */
function SettingsRows({ dark, onSong }: { dark: boolean; /** Absent : pas de radio à l'antenne, donc pas de chanson à lancer. */ onSong?: () => void }) {
  const [voice, setVoice] = useState<VoiceChoice>("femme");
  const [settings, setSettings] = useState<RadioSettings>(DEFAULT_SETTINGS);
  useEffect(() => {
    const sync = () => { setVoice(readVoice()); setSettings(readSettings()); };
    sync();
    window.addEventListener(VOICE_EVENT, sync);
    window.addEventListener(SETTINGS_EVENT, sync);
    return () => { window.removeEventListener(VOICE_EVENT, sync); window.removeEventListener(SETTINGS_EVENT, sync); };
  }, []);
  const choice = (on: boolean) => `rounded-md px-2.5 py-1.5 text-xs font-semibold transition ${
    dark ? (on ? "bg-white text-ink" : "text-white/80 ring-1 ring-white/25 hover:bg-white/10") : (on ? "bg-ink text-white" : "text-soft ring-1 ring-line hover:ring-accent")}`;
  const soft = dark ? "text-white/60" : "text-muted";
  const row = (label: string, hint: string, buttons: React.ReactNode) => (
    // Dans le lecteur, le libellé et les choix tiennent sur une ligne ; sur une page, la carte peut être étroite : ils s'empilent.
    <div className={dark ? "flex items-center justify-between gap-3" : "space-y-1.5"}>
      <p className="min-w-0 text-sm"><span className="font-semibold">{label}</span><span className={`block text-xs ${soft}`}>{hint}</span></p>
      <div className={`flex shrink-0 flex-wrap gap-1.5 ${dark ? "justify-end" : ""}`}>{buttons}</div>
    </div>
  );
  const set = (next: Partial<RadioSettings>) => writeSettings({ ...settings, ...next });
  return (
    <div className="space-y-3">
      {row("À la présentation", "L’autre voix lit une partie des flashs.", <>
        <button type="button" aria-pressed={voice === "femme"} onClick={() => writeVoice("femme")} className={choice(voice === "femme")}>Anaïs</button>
        <button type="button" aria-pressed={voice === "homme"} onClick={() => writeVoice("homme")} className={choice(voice === "homme")}>Peter</button>
      </>)}
      {row("Les titres", "Annoncés à l’ouverture, rappelés à la fin.", <>
        <button type="button" aria-pressed={settings.titres} onClick={() => set({ titres: true })} className={choice(settings.titres)}>Oui</button>
        <button type="button" aria-pressed={!settings.titres} onClick={() => set({ titres: false })} className={choice(!settings.titres)}>Non</button>
      </>)}
      {row("Format", `Le flash express s’arrête après ${EXPRESS_TRACKS} articles.`, <>
        <button type="button" aria-pressed={!settings.express} onClick={() => set({ express: false })} className={choice(!settings.express)}>Complète</button>
        <button type="button" aria-pressed={settings.express} onClick={() => set({ express: true })} className={choice(settings.express)}>Express</button>
      </>)}
      {row("Pause musicale", "Une chanson tous les 5 flashs, ou tous les 3.", (["jamais", "parfois", "souvent"] as const).map((value) => (
        <button key={value} type="button" aria-pressed={settings.pauses === value} onClick={() => set({ pauses: value })} className={choice(settings.pauses === value)}>
          {value === "jamais" ? "Jamais" : value === "parfois" ? "Parfois" : "Souvent"}
        </button>
      )))}
      {onSong && <button type="button" onClick={onSong} className="w-full rounded-md bg-accent px-3 py-2 text-sm font-semibold text-white hover:opacity-90">♪ Écouter une chanson maintenant</button>}
      <p className={`text-xs ${soft}`}>Présentation, titres et format valent à partir de la prochaine édition lancée.</p>
    </div>
  );
}

/** Page /radio : les réglages, sans avoir à lancer une station pour les trouver. */
export function RadioSettingsCard() {
  const live = useOnAir() !== null;
  const title = useId(); // la carte figure deux fois dans la page (colonne de droite et corps), une seule visible
  return (
    <section aria-labelledby={title} className="card space-y-3 p-4 text-ink">
      <h2 id={title} className="label-mono text-accent">Réglages de la radio</h2>
      <SettingsRows dark={false} onSong={live ? () => window.dispatchEvent(new Event(SONG_NOW)) : undefined} />
    </section>
  );
}

/** Dans la mise en page : le lecteur, visible seulement quand une radio est lancée. */
export function RadioDock() {
  const [station, setStation] = useState<Station | null>(null);
  const [index, setIndex] = useState(0);
  const [state, setState] = useState<"loading" | "playing" | "paused" | "ended">("loading");
  const [deviceVoice, setDeviceVoice] = useState(false);
  const [panel, setPanel] = useState(false);
  const [song, setSong] = useState<string | null>(null); // titre de la chanson en cours, pendant une pause musicale
  const onBreak = useRef(false);
  onBreak.current = song !== null;
  const audio = useRef<HTMLAudioElement | null>(null);
  const run = useRef(0); // invalide les rappels d'une piste quittée
  const live = useRef<{ station: Station | null; index: number }>({ station: null, index: 0 });
  live.current = { station, index };
  useEffect(() => {
    onAir = station && state !== "ended" ? station.name : null;
    window.dispatchEvent(new Event(ON_AIR));
  }, [station, state]);

  const stopSpeech = () => { if ("speechSynthesis" in window) window.speechSynthesis.cancel(); };

  /**
   * Joue l'article `at`. `lead` : "ouverture" fait précéder l'heure, l'annonce de la station et les titres,
   * "reprise" une simple annonce, "liaison" une phrase d'enchaînement ; rien quand l'auditeur saute
   * lui-même d'un article à l'autre.
   */
  function play(next: Station, at: number, lead: "ouverture" | "reprise" | "liaison" | "chanson" | null = null) {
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
        // Un son d'habillage qui manque ne se remplace pas : on passe à la suite.
        if (!text || !("speechSynthesis" in window)) return then();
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
      el.onplaying = () => { if (run.current === mine) { setDeviceVoice(false); setState("playing"); onPlaying(); } };
      el.onended = () => { if (run.current === mine) then(); };
      el.onerror = speak;
      el.src = url;
      el.play().catch((error: Error) => { if (run.current === mine && error.name === "NotAllowedError") setState("paused"); });
    };

    /** Joue des morceaux d'antenne à la suite (jingle, phrases, titres), en préparant chaque fois le suivant. */
    const sequence = (segments: RadioSegment[], then: () => void, beforeEnd: () => void = () => {}) => {
      const step = (k: number) => {
        if (run.current !== mine) return;
        if (k >= segments.length) return then();
        const segment = segments[k];
        const following = segments[k + 1];
        const title = segment.kind === "son" ? segment.title ?? null : null;
        setSong(title);
        if (title && "mediaSession" in navigator) navigator.mediaSession.metadata = new MediaMetadata({ title, artist: "Pause musicale", album: next.name });
        // Une chanson n'est pas préparée d'avance : elle pèse plusieurs mégaoctets et se lit au fil de l'eau.
        const ready = () => (following ? (following.kind === "son" && following.title ? undefined : warm(segmentUrl(following))) : beforeEnd());
        sound(segmentUrl(segment), segment.kind === "voix" ? segment.text : "", ready, () => { setSong(null); step(k + 1); });
      };
      step(0);
    };
    const anchor = readVoice();
    const { titres: headlines, pauses } = readSettings();
    setSong(null);

    // Après le dernier article : le rappel des titres et le mot de fin, puis l'arrêt.
    if (at >= next.tracks.length) {
      const finish = () => { if (run.current === mine) { el.pause(); setState("ended"); } };
      if (!lead || next.tracks.length === 0) return finish();
      setIndex(next.tracks.length - 1); setState("playing");
      return sequence(closingSegments(next.theme, next.tracks, anchor, headlines), finish);
    }

    const track = next.tracks[at];
    setIndex(at); setState("loading");
    const flash = () => {
      if (run.current !== mine) return;
      setDeviceVoice(false);
      sound(flashUrl(track.id), track.text, () => {
        // Pendant l'écoute, on fait préparer la suite (liaison et flash, ou fermeture) : pas de blanc entre deux articles.
        const following = next.tracks[at + 1];
        const ahead = following ? linkSegments(next.theme, next.tracks, at + 1) : closingSegments(next.theme, next.tracks, anchor, headlines);
        if (ahead[0]) warm(segmentUrl(ahead[0]));
        if (following) warm(flashUrl(following.id));
      }, () => { markHeard(track.id); play(next, at + 1, "liaison"); });
    };
    const now = new Date();
    // De temps en temps, selon le réglage de l'auditeur, une chanson remplace la liaison.
    const musicBreak = (position: number) => { const pick = isMusicBreak(position, pauses) ? nextSong() : null; return pick ? breakSegments(pick, anchor) : null; };
    // Chanson demandée par l'auditeur depuis les réglages : tout de suite, quel que soit le réglage de fréquence.
    const songNow = () => { const pick = nextSong(); return pick ? breakSegments(pick, anchor) : []; };
    const before = lead === "ouverture" || lead === "reprise"
      ? openingSegments(next.theme, next.tracks, anchor, { hour: now.getHours(), minute: now.getMinutes() }, lead === "reprise", headlines)
      : lead === "liaison" ? musicBreak(at) ?? linkSegments(next.theme, next.tracks, at)
      : lead === "chanson" ? songNow() : [];
    sequence(before, flash, () => warm(flashUrl(track.id)));

    if ("mediaSession" in navigator) {
      navigator.mediaSession.metadata = new MediaMetadata({ title: track.title, artist: track.source, album: next.name });
      navigator.mediaSession.setActionHandler("nexttrack", skip);
      navigator.mediaSession.setActionHandler("previoustrack", () => play(next, Math.max(0, at - 1)));
    }
  }

  // L'auditeur passe lui-même à la suite : l'article sauté ne reviendra pas à la reprise.
  function skip() {
    const { station: s, index: i } = live.current;
    if (!s) return;
    if (onBreak.current) return play(s, i); // pendant une chanson : on la passe, et le flash qu'elle précédait est joué
    if (s.tracks[i]) markHeard(s.tracks[i].id);
    play(s, i + 1);
  }

  // « Écouter une chanson maintenant » : la chanson passe, puis l'article en cours reprend à son début.
  function playSong() {
    const { station: s, index: i } = live.current;
    if (!s || s.tracks.length === 0) return;
    setPanel(false);
    play(s, state === "ended" ? 0 : Math.min(i, s.tracks.length - 1), "chanson");
  }
  const playSongRef = useRef(playSong); // la page /radio peut aussi demander une chanson (RadioSettingsCard)
  playSongRef.current = playSong;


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
      // Reprise : seuls les articles pas encore écoutés, les plus récents d'abord — les nouveautés arrivées
      // depuis la dernière écoute passent donc en premier, et rien de déjà entendu n'est rejoué.
      // Rien d'écouté, ou tout écouté : la station entière, depuis le début.
      const fresh = unheard(next.tracks);
      const resuming = fresh.length > 0 && fresh.length < next.tracks.length;
      // Flash express : l'essentiel seulement, les premiers articles de ce qui allait être joué.
      const list = resuming ? fresh : next.tracks;
      play({ ...next, tracks: readSettings().express ? list.slice(0, EXPRESS_TRACKS) : list }, 0, resuming ? "reprise" : "ouverture");
    };
    const other = (event: Event) => {
      if ((event as CustomEvent<string>).detail === DOCK_ID || !live.current.station) return;
      // Un bouton « Écouter » démarre : la radio se met en pause.
      run.current++;
      stopSpeech();
      audio.current?.pause();
      setState("paused");
    };
    const songNow = () => playSongRef.current();
    window.addEventListener(SONG_NOW, songNow);
    window.addEventListener(START, start);
    window.addEventListener(LISTEN, other);
    return () => { window.removeEventListener(SONG_NOW, songNow); window.removeEventListener(START, start); window.removeEventListener(LISTEN, other); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!station) return null;
  const track = station.tracks[Math.min(index, station.tracks.length - 1)];
  const ended = state === "ended";
  const button = "flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-white/80 transition hover:bg-white/10 hover:text-white disabled:opacity-30";
  return (
    <>
    {panel && (
      <section id="radio-reglages" aria-label="Réglages de la radio"
        className="fixed inset-x-2 bottom-[148px] z-30 mx-auto max-w-xl space-y-3 rounded-card bg-ink p-4 text-white shadow-xl ring-1 ring-black/10 lg:inset-x-auto lg:bottom-24 lg:right-5 lg:w-[26rem]">
        <div className="flex items-center justify-between">
          <h2 className="font-mono text-[11px] uppercase tracking-wide text-white/70">Réglages de la radio</h2>
          <button type="button" onClick={() => setPanel(false)} className="text-xs underline decoration-white/40 underline-offset-2 hover:text-white">Fermer</button>
        </div>
        <SettingsRows dark onSong={playSong} />
      </section>
    )}
    <section aria-label={`Lecteur : ${station.name}`}
      className="fixed inset-x-2 bottom-[76px] z-30 mx-auto flex max-w-xl items-center gap-2 rounded-card bg-ink px-3 py-2 text-white shadow-xl ring-1 ring-black/10 lg:inset-x-auto lg:bottom-5 lg:right-5 lg:w-[26rem]">
      <button type="button" onClick={toggle} aria-label={state === "playing" || state === "loading" ? "Mettre en pause" : ended ? "Réécouter depuis le début" : "Reprendre"}
        className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-accent text-white ${state === "loading" ? "animate-pulse" : ""}`}>
        <svg {...ICON} fill="currentColor" stroke="none">{state === "playing" || state === "loading" ? <path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" /> : <path d="M8 5v14l11-7z" />}</svg>
      </button>
      <div className="min-w-0 flex-1" aria-live="polite">
        <p className="truncate font-mono text-[11px] uppercase tracking-wide text-white/70">
          <Link href={`/radio/${station.theme?.slug ?? "tout"}`} className="hover:text-white hover:underline" title="La page de cette station">{station.name}</Link> · {ended ? "terminé" : `${index + 1} / ${station.tracks.length}`}{state === "loading" ? " · préparation…" : deviceVoice ? " · voix de l’appareil" : ""}
        </p>
        {ended
          ? <p className="truncate text-sm font-semibold">Vous avez tout écouté.</p>
          : song ? <p className="truncate text-sm font-semibold" title={song}>♪ {song}</p>
          : <Link href={`/p/${track.id}`} className="block truncate text-sm font-semibold hover:underline" title={track.title}>{track.title}</Link>}
        {!ended && (
          <p className="flex items-center gap-1.5 text-xs text-white/70">
            <span className="truncate">{song ? "Pause musicale" : track.source}</span>
            <span aria-hidden>·</span>
<button type="button" onClick={() => setPanel((open) => !open)} aria-expanded={panel} aria-controls="radio-reglages" className="shrink-0 underline decoration-white/40 underline-offset-2 hover:text-white">
              réglages
            </button>
          </p>
        )}
      </div>
      <button type="button" onClick={() => play(station, index - 1)} disabled={ended || index === 0} aria-label="Article précédent" className={button}><svg {...ICON}><path d="M18 6v12L9 12zM6 6v12" /></svg></button>
      <button type="button" onClick={skip} disabled={ended} aria-label="Article suivant" className={button}><svg {...ICON}><path d="M6 6v12l9-6zM18 6v12" /></svg></button>
      <button type="button" onClick={close} aria-label="Fermer la radio" className={button}><svg {...ICON}><path d="M6 6l12 12M18 6 6 18" /></svg></button>
    </section>
    </>
  );
}
