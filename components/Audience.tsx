"use client";

// Mesure d'audience maison : signale chaque page ouverte à /api/vu. Pas de cookie, rien d'écrit sur l'appareil.
// Le site d'où l'on arrive n'est transmis qu'à la première page. Rien n'est envoyé si le navigateur
// demande à ne pas être suivi (« Do Not Track » ou « Global Privacy Control »).

import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

export function Audience() {
  const pathname = usePathname();
  const first = useRef(true);
  useEffect(() => {
    if (!pathname || pathname.startsWith("/admin")) return;
    const nav = navigator as Navigator & { globalPrivacyControl?: boolean };
    if (nav.doNotTrack === "1" || nav.globalPrivacyControl) return;
    const entry = first.current;
    first.current = false;
    let utm = "";
    try { utm = new URLSearchParams(location.search).get("utm_source") ?? ""; } catch {}
    const body = JSON.stringify({ p: pathname, r: entry ? document.referrer : "", u: entry ? utm : "" });
    try {
      fetch("/api/vu", { method: "POST", headers: { "Content-Type": "application/json" }, body, keepalive: true }).catch(() => {});
    } catch {}
  }, [pathname]);
  return null;
}
