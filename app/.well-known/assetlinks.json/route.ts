// Pendant Android du fichier d'association Apple : voir lib/app/android.ts. Tant que la variable
// ANDROID_CERT_SHA256 manque, le fichier n'existe pas (404) et rien ne change pour personne.

import { androidFingerprints, assetLinks } from "@/lib/app/android";

export const dynamic = "force-dynamic";

export function GET() {
  const fingerprints = androidFingerprints(process.env.ANDROID_CERT_SHA256);
  if (fingerprints.length === 0) return new Response("Not found", { status: 404 });
  return Response.json(assetLinks(fingerprints), { headers: { "Cache-Control": "public, max-age=3600" } });
}
