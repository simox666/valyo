"use client";

// Passerelle avec l'app iPhone (ios/). Deux rôles.
// 1. L'app appelle `window.valyoActualiser()` quand l'utilisateur tire
// la page vers le bas : les données sont rechargées sans recharger la page, pour ne pas couper la radio
// (le lecteur vit dans la mise en page et survit à ce rafraîchissement, pas à un rechargement complet).
// 2. À chaque ouverture, si les notifications sont déjà autorisées, le jeton de l'appareil est renvoyé au
// serveur : il peut avoir changé, ou l'appareil avoir changé de compte. Un visiteur est simplement refusé.

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { APP_PUSH_EVENT, askApp, inApp, mutedInApp, registerAppToken, type AppPushDetail } from "@/lib/app-push.ts";

declare global {
  interface Window { valyoActualiser?: () => void }
}

export function AppBridge() {
  const router = useRouter();
  useEffect(() => {
    window.valyoActualiser = () => router.refresh();
    return () => { delete window.valyoActualiser; };
  }, [router]);
  useEffect(() => {
    if (!inApp()) return;
    const onPush = (event: Event) => {
      const detail = (event as CustomEvent<AppPushDetail>).detail;
      if (detail?.etat === "on" && detail.jeton && !mutedInApp()) void registerAppToken(detail);
    };
    window.addEventListener(APP_PUSH_EVENT, onPush);
    askApp("etat");
    return () => window.removeEventListener(APP_PUSH_EVENT, onPush);
  }, []);
  return null;
}
