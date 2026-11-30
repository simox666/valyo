import { NextResponse } from "next/server";
import { recordView } from "@/lib/audience.ts";
import { getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { readJson, sameOrigin } from "@/lib/http";
import { clientIp, createIpLimiter } from "@/lib/ip-limit.ts";

// Une page vue, envoyée par le navigateur (components/Audience.tsx). Aucune réponse utile : 204 dans tous les cas,
// pour ne rien révéler de ce qui est compté. L'adresse IP sert au calcul de l'empreinte du jour et n'est pas enregistrée.
const limiter = createIpLimiter(120, 60_000);
const done = () => new NextResponse(null, { status: 204 });

export async function POST(request: Request) {
  if (!sameOrigin(request)) return done();
  const ip = clientIp(request);
  if (!limiter.allow(ip)) return done();
  const body = (await readJson(request, 2048)) as { p?: unknown; r?: unknown; u?: unknown } | null;
  if (!body) return done();
  try {
    const user = await getCurrentUser();
    // Les administrateurs ne sont pas comptés : leurs allers-retours fausseraient les chiffres.
    if (user?.isAdmin) return done();
    const ownHost = process.env.APP_URL ? new URL(process.env.APP_URL).hostname : (request.headers.get("host") ?? "").split(":")[0];
    await recordView(db.query, { ip, ua: request.headers.get("user-agent"), path: body.p, referrer: body.r, utm: body.u, member: Boolean(user), ownHost });
  } catch (error) {
    console.error("Mesure d'audience : page vue non enregistrée.", error instanceof Error ? error.message : error);
  }
  return done();
}
