"use client";

// Passerelle avec l'app iPhone (ios/). L'app appelle `window.valyoActualiser()` quand l'utilisateur tire
// la page vers le bas : les données sont rechargées sans recharger la page, pour ne pas couper la radio
// (le lecteur vit dans la mise en page et survit à ce rafraîchissement, pas à un rechargement complet).

import { useRouter } from "next/navigation";
import { useEffect } from "react";

declare global {
  interface Window { valyoActualiser?: () => void }
}

export function AppBridge() {
  const router = useRouter();
  useEffect(() => {
    window.valyoActualiser = () => router.refresh();
    return () => { delete window.valyoActualiser; };
  }, [router]);
  return null;
}
