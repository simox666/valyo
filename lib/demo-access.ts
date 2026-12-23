// Accès de démonstration : les boutiques d'applications (Google Play, App Store) examinent l'app avec un
// identifiant et un mot de passe fixes, et ne peuvent ni créer de compte ni ouvrir un lien reçu par e-mail.
// Un seul compte, ordinaire, peut donc se connecter par mot de passe : celui dont l'adresse est dans
// VALYO_DEMO_EMAIL, avec le mot de passe de VALYO_DEMO_MOT_DE_PASSE. Sans ces deux variables, l'accès
// n'existe pas. Ce compte ne peut jamais être administrateur (la route le refuse).

import { createHash, timingSafeEqual } from "node:crypto";

export interface DemoAccess { email: string; password: string }

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
/** En dessous, un mot de passe se devine : l'accès reste fermé plutôt que faible. */
export const DEMO_PASSWORD_MIN = 16;

export function demoAccess(env: Record<string, string | undefined> = process.env): DemoAccess | null {
  const email = (env.VALYO_DEMO_EMAIL ?? "").trim().toLowerCase();
  const password = env.VALYO_DEMO_MOT_DE_PASSE ?? "";
  if (!EMAIL.test(email) || password.length < DEMO_PASSWORD_MIN) return null;
  return { email, password };
}

const digest = (value: string) => createHash("sha256").update(value).digest();

/** Comparaison à temps constant, pour que la durée de la réponse ne renseigne pas sur le mot de passe. */
export function demoMatches(access: DemoAccess, email: unknown, password: unknown): boolean {
  if (typeof email !== "string" || typeof password !== "string") return false;
  const sameEmail = timingSafeEqual(digest(email.trim().toLowerCase()), digest(access.email));
  const samePassword = timingSafeEqual(digest(password), digest(access.password));
  return sameEmail && samePassword;
}
