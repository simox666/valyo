import { z } from "zod";
import { db } from "@/lib/db";
import { fail, json, readJson, requireAdmin } from "@/lib/http";
import { setSourceEnabled } from "@/lib/actus/source-state.ts";

const bodySchema = z.object({ id: z.string().min(1).max(60), enabled: z.boolean() });

/** Active ou coupe une source d'actualités (administrateurs). */
export async function POST(request: Request) {
  const guard = await requireAdmin(request);
  if (guard.response) return guard.response;
  const parsed = bodySchema.safeParse(await readJson(request));
  if (!parsed.success) return fail("Requête invalide.", 400);
  if (!(await setSourceEnabled(db.query, parsed.data.id, parsed.data.enabled))) return fail("Source inconnue.", 404);
  return json({ ok: true });
}
