// Côté navigateur : dialogue avec l'app iPhone pour les notifications. L'app expose un canal
// (`window.webkit.messageHandlers.valyo`) ; elle répond par l'événement « valyo:push ».
// Dans un navigateur ordinaire, `inApp()` est faux et rien de ce fichier ne sert.

export type AppPushState = "on" | "off" | "denied" | "indisponible";
export interface AppPushDetail { etat: AppPushState; jeton?: string; essai?: boolean }

export const APP_PUSH_EVENT = "valyo:push";
const TOKEN_KEY = "valyo:app-jeton";
const OFF_KEY = "valyo:app-push-coupe";

type Channel = { postMessage: (message: unknown) => void };
const channel = (): Channel | null =>
  typeof window === "undefined" ? null : ((window as unknown as { webkit?: { messageHandlers?: { valyo?: Channel } } }).webkit?.messageHandlers?.valyo ?? null);

export const inApp = () => channel() !== null;
/** "etat" : où en est l'autorisation ; "activer" : la demander à l'utilisateur. La réponse arrive par l'événement. */
export const askApp = (action: "etat" | "activer") => channel()?.postMessage({ action: `push-${action}` });

const read = (key: string) => { try { return window.localStorage.getItem(key); } catch { return null; } };
const write = (key: string, value: string | null) => { try { if (value === null) window.localStorage.removeItem(key); else window.localStorage.setItem(key, value); } catch { /* sans stockage, l'app redonnera le jeton */ } };

/** L'utilisateur a coupé les notifications dans Valyo (sans retirer l'autorisation dans les réglages de l'iPhone). */
export const mutedInApp = () => read(OFF_KEY) === "1";

/** Enregistre le jeton de l'appareil pour le compte connecté. Faux si le serveur refuse (visiteur, panne). */
export async function registerAppToken(detail: AppPushDetail): Promise<boolean> {
  if (!detail.jeton) return false;
  write(TOKEN_KEY, detail.jeton);
  write(OFF_KEY, null);
  try {
    const response = await fetch("/api/push/apns", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token: detail.jeton, sandbox: detail.essai === true }) });
    return response.ok;
  } catch { return false; }
}

/** Retire cet appareil du compte connecté. `mute` : l'utilisateur l'a demandé, on ne le réinscrit pas au prochain lancement. */
export async function unregisterAppToken(mute: boolean): Promise<void> {
  const token = read(TOKEN_KEY);
  if (mute) write(OFF_KEY, "1");
  if (!token) return;
  try { await fetch("/api/push/apns", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token }) }); } catch { /* le serveur oubliera le jeton au premier refus d'Apple */ }
}
