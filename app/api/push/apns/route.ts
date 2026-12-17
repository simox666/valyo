import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { fail, json, readJson, requireContributor, sameOrigin } from "@/lib/http";
import { APNS_TOKEN, removeApnsDevice, saveApnsDevice } from "@/lib/push/core.ts";

const schema = z.object({ token: z.string().regex(APNS_TOKEN, "Jeton invalide."), sandbox: z.boolean().optional() });

/** App iPhone : enregistre le jeton de cet appareil pour le membre connecté. */
export async function POST(request: Request) {
  const guard = await requireContributor(request);
  if (guard.response) return guard.response;
  const parsed = schema.safeParse(await readJson(request));
  if (!parsed.success) return fail("Jeton invalide.", 400);
  await saveApnsDevice(db.query, guard.user.id, parsed.data.token, parsed.data.sandbox === true);
  return json({ ok: true }, 201);
}

/** Désactivation ou déconnexion : cet appareil ne reçoit plus rien pour ce compte. Possible même compte suspendu. */
export async function DELETE(request: Request) {
  if (!sameOrigin(request)) return fail("Requête refusée.", 403);
  const user = await getCurrentUser();
  if (!user) return fail("Connectez-vous pour continuer.", 401);
  const parsed = schema.safeParse(await readJson(request));
  if (!parsed.success) return fail("Requête invalide.", 400);
  await removeApnsDevice(db.query, parsed.data.token, user.id);
  return json({ ok: true });
}
