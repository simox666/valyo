import { z } from "zod";
import { db } from "@/lib/db";
import { fail, json, readJson, requireActiveUser } from "@/lib/http";
import { mutedSources, setSourceMuted } from "@/lib/social/muted-sources.ts";

const bodySchema = z.object({ source: z.string().min(1).max(120), muted: z.boolean() });

/** Masque ou réaffiche une source d'actualités dans le fil du membre connecté. */
export async function POST(request: Request) {
  const guard = await requireActiveUser(request);
  if (guard.response) return guard.response;
  const parsed = bodySchema.safeParse(await readJson(request));
  if (!parsed.success) return fail("Requête invalide.", 400);
  if (!(await setSourceMuted(db.query, guard.user.id, parsed.data.source, parsed.data.muted))) return fail("Source inconnue.", 404);
  return json({ ok: true, muted: await mutedSources(db.query, guard.user.id) });
}
