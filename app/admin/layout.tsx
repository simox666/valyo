import type { ReactNode } from "react";
import { getCurrentUser } from "@/lib/auth";
import { AdminNav } from "./AdminNav";

// Navigation commune aux pages d'administration et de modération. Chaque page garde son propre contrôle d'accès :
// sans droit, elle répond « introuvable » et cette barre n'est pas affichée.
export default async function AdminLayout({ children }: { children: ReactNode }) {
  const user = await getCurrentUser();
  return <>{user?.isAdmin && <AdminNav />}{children}</>;
}
