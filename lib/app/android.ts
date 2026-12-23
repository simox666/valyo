// App Android : lien de confiance entre l'app « si.valyo.app » et le site. Android n'affiche le site en
// plein écran (sans barre d'adresse) et n'ouvre les liens valyo.si dans l'app que si le site cite
// l'empreinte SHA-256 du certificat qui signe l'app. Il y en a deux : la clé de signature de Google Play
// (celle des téléphones) et la clé d'envoi (celle des essais installés à la main).
// Elles viennent de la variable ANDROID_CERT_SHA256, séparées par des virgules ; ce sont des valeurs publiques.

export const ANDROID_PACKAGE = "si.valyo.app";

/** Les empreintes valides de la variable, au format attendu par Android (AA:BB:…), sans doublon. */
export function androidFingerprints(raw: string | undefined): string[] {
  const found = new Set<string>();
  for (const part of (raw ?? "").split(/[,\s]+/)) {
    const hex = part.replace(/:/g, "").toUpperCase();
    if (/^[0-9A-F]{64}$/.test(hex)) found.add(hex.match(/.{2}/g)!.join(":"));
  }
  return [...found];
}

export function assetLinks(fingerprints: string[]) {
  return [
    {
      relation: ["delegate_permission/common.handle_all_urls"],
      target: { namespace: "android_app", package_name: ANDROID_PACKAGE, sha256_cert_fingerprints: fingerprints },
    },
  ];
}
