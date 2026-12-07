// En-têtes de protection du navigateur, sur toutes les réponses (audit de sécurité du 7 décembre 2026, A04).
// La politique de contenu se limite aux directives sans effet sur les scripts de Next.js : interdiction d'encadrer
// le site, d'y injecter une balise <base>, un greffon, ou d'envoyer un formulaire vers un autre site.
const SECURITY_HEADERS = [
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // Sans includeSubDomains tant que les sous-domaines n'ont pas été vérifiés.
  { key: "Strict-Transport-Security", value: "max-age=31536000" },
  // Le micro sert aux messages vocaux ; le reste n'est pas utilisé.
  { key: "Permissions-Policy", value: "microphone=(self), camera=(), geolocation=(), payment=(), usb=()" },
];

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // PGlite (base locale embarquée) charge un binaire WASM au runtime : il doit
  // rester un module Node externe, pas être empaqueté par Next.
  serverExternalPackages: ["@electric-sql/pglite", "pg", "web-push"],
  async headers() {
    return [{ source: "/:path*", headers: SECURITY_HEADERS }];
  },
};

module.exports = nextConfig;
