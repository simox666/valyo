// Les réglages de la radio, propres à chaque auditeur et gardés sur son appareil.

import { PAUSES, type Pauses } from "./radio-chansons.ts";

export interface RadioSettings {
  /** Annoncer les titres à l'ouverture et les rappeler à la fin. */
  titres: boolean;
  /** Flash express : les premiers articles seulement, au lieu de l'édition complète. */
  express: boolean;
  /** Fréquence de la pause musicale. */
  pauses: Pauses;
}

export const DEFAULT_SETTINGS: RadioSettings = { titres: true, express: false, pauses: "parfois" };
/** Nombre d'articles d'un flash express. */
export const EXPRESS_TRACKS = 5;

const KEY = "valyo:radio-reglages";
export const SETTINGS_EVENT = "valyo:radio-reglages-change";

/** Des réglages lus on ne garde que les champs connus et bien typés ; le reste prend la valeur par défaut. */
export function parseSettings(raw: unknown): RadioSettings {
  const value = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  return {
    titres: typeof value.titres === "boolean" ? value.titres : DEFAULT_SETTINGS.titres,
    express: typeof value.express === "boolean" ? value.express : DEFAULT_SETTINGS.express,
    pauses: PAUSES.includes(value.pauses as Pauses) ? (value.pauses as Pauses) : DEFAULT_SETTINGS.pauses,
  };
}

export function readSettings(): RadioSettings {
  try { return parseSettings(JSON.parse(window.localStorage.getItem(KEY) ?? "{}")); } catch { return DEFAULT_SETTINGS; }
}

export function writeSettings(settings: RadioSettings) {
  try { window.localStorage.setItem(KEY, JSON.stringify(settings)); } catch { /* stockage indisponible : le réglage vaut pour cette page */ }
  window.dispatchEvent(new Event(SETTINGS_EVENT));
}
