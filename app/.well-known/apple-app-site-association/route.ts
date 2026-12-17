// Liens universels de l'app iPhone : ce fichier dit à iOS que l'app « si.valyo.app » peut ouvrir les liens
// de valyo.si — en premier lieu le lien de connexion reçu par e-mail, qui sans cela s'ouvrirait dans Safari
// et y laisserait la session. L'identifiant d'équipe Apple vient de la variable APPLE_TEAM_ID ; tant
// qu'elle manque, le fichier n'existe pas (404) et rien ne change pour personne.

export const dynamic = "force-dynamic";

const BUNDLE_ID = "si.valyo.app";

export function GET() {
  const team = (process.env.APPLE_TEAM_ID ?? "").trim();
  if (!/^[A-Z0-9]{10}$/.test(team)) return new Response("Not found", { status: 404 });
  return Response.json(
    { applinks: { details: [{ appIDs: [`${team}.${BUNDLE_ID}`], components: [{ "/": "/*" }] }] } },
    { headers: { "Cache-Control": "public, max-age=3600" } },
  );
}
