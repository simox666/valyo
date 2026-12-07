// Le choix de voix de l'auditeur (femme ou homme), gardé sur son appareil et partagé par la radio et les boutons « Écouter ».

export type VoiceChoice = "femme" | "homme";
const KEY = "valyo:voix";
export const VOICE_EVENT = "valyo:voix-change";

export function readVoice(): VoiceChoice {
  try { return window.localStorage.getItem(KEY) === "homme" ? "homme" : "femme"; } catch { return "femme"; }
}

export function writeVoice(choice: VoiceChoice) {
  try { window.localStorage.setItem(KEY, choice); } catch { /* stockage indisponible : le choix vaut pour cette page */ }
  window.dispatchEvent(new CustomEvent<VoiceChoice>(VOICE_EVENT, { detail: choice }));
}

export const otherVoice = (choice: VoiceChoice): VoiceChoice => (choice === "femme" ? "homme" : "femme");
export const withVoice = (url: string, choice: VoiceChoice) => `${url}${url.includes("?") ? "&" : "?"}voix=${choice}`;
