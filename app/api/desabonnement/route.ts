import { db } from "@/lib/db";
import { fail, json } from "@/lib/http";
import { unsubscribeByToken, type NoticeKind } from "@/lib/social/email-notices.ts";

/**
 * Désabonnement en un clic depuis un e-mail (bouton « Se désabonner » des messageries, ou page /desabonnement).
 * Pas de connexion : l'identifiant et le jeton du lien font foi. Ne fait que couper un type d'e-mail.
 */
export async function POST(request: Request) {
  const params = new URL(request.url).searchParams;
  const kind = params.get("type") === "abonnements" ? "abonnements" : params.get("type") === "messages" ? "messages" : null;
  if (!kind) return fail("Lien de désabonnement invalide.", 400);
  const done = await unsubscribeByToken(db.query, params.get("u") ?? "", params.get("t") ?? "", kind as NoticeKind);
  return done ? json({ ok: true }) : fail("Lien de désabonnement invalide ou périmé.", 400);
}
