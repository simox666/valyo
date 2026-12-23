import { createSession, SESSION_COOKIE, sessionCookieOptions } from "@/lib/auth";
import { configuredAdminEmails } from "@/lib/admins";
import { db, queryOne } from "@/lib/db";
import { demoAccess, demoMatches } from "@/lib/demo-access";
import { fail, json, readJson, sameOrigin } from "@/lib/http";
import { clientIp, createIpLimiter } from "@/lib/ip-limit.ts";
import { admitByEmail } from "@/lib/social/invitations.ts";

// Connexion par mot de passe du seul compte de démonstration (voir lib/demo-access.ts).
// Chaque essai compte, réussi ou non : dix par heure et par connexion suffisent à un examinateur
// et rendent la recherche du mot de passe impraticable.
const perIp = createIpLimiter(10, 60 * 60 * 1000);

export async function POST(request: Request) {
  const access = demoAccess();
  if (!access) return fail("Introuvable.", 404);
  if (!sameOrigin(request)) return fail("Requête refusée.", 403);
  if (!perIp.allow(clientIp(request))) return fail("Trop d'essais. Réessayez dans une heure.", 429);

  const body = (await readJson(request)) as { email?: unknown; password?: unknown } | null;
  if (!demoMatches(access, body?.email, body?.password)) return fail("Identifiant ou mot de passe incorrect.", 401);

  // Jamais un compte d'administration : ni par la liste des adresses, ni par le rôle en base.
  if (configuredAdminEmails().includes(access.email)) return fail("Accès de démonstration mal configuré.", 403);
  const user = await admitByEmail(db, access.email, null);
  if (!user) return fail("Le compte de démonstration n'existe pas encore.", 403);
  const profile = await queryOne<{ role: string; handle: string | null; rules_accepted_at: string | null }>(
    `SELECT role, handle, rules_accepted_at FROM users WHERE id = $1`,
    [user.id],
  );
  if (!profile || profile.role !== "member" || user.status !== "active") return fail("Accès de démonstration indisponible.", 403);

  const session = await createSession(user.id);
  if (!session) return fail("Accès de démonstration indisponible.", 403);
  const onboarded = Boolean(profile.handle && profile.rules_accepted_at);
  const response = json({ ok: true, next: onboarded ? "/" : "/bienvenue" });
  response.cookies.set(SESSION_COOKIE, session.token, sessionCookieOptions(session.maxAge));
  return response;
}
