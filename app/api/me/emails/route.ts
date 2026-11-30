import { z } from "zod";
import { db } from "@/lib/db";
import { fail, json, readJson, requireActiveUser } from "@/lib/http";
import { emailPrefs, setEmailPref } from "@/lib/social/email-notices.ts";

const bodySchema = z.object({ kind: z.enum(["messages", "abonnements"]), on: z.boolean() });

/** Réglage d'un avis par e-mail (message privé reçu, nouvel abonné) pour le membre connecté. */
export async function POST(request: Request) {
  const guard = await requireActiveUser(request);
  if (guard.response) return guard.response;
  const parsed = bodySchema.safeParse(await readJson(request));
  if (!parsed.success) return fail("Requête invalide.", 400);
  await setEmailPref(db.query, guard.user.id, parsed.data.kind, parsed.data.on);
  return json({ ok: true, prefs: await emailPrefs(db.query, guard.user.id) });
}
