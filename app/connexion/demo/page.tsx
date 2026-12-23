import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { demoAccess } from "@/lib/demo-access";
import { DemoForm } from "./DemoForm";

export const metadata: Metadata = { robots: { index: false }, title: "Accès de démonstration" };
export const dynamic = "force-dynamic";

// Page réservée aux équipes qui examinent l'app pour les boutiques d'applications (voir lib/demo-access.ts).
export default async function DemoLoginPage() {
  if (!demoAccess()) notFound();
  const user = await getCurrentUser();
  if (user) redirect(user.onboarded ? "/" : "/bienvenue");

  return (
    <div className="mx-auto max-w-md">
      <h1 className="text-2xl font-bold sm:text-[28px]">Accès de démonstration</h1>
      <p className="mt-2 text-soft">
        Réservé aux équipes qui examinent l’application. Les membres se connectent par{" "}
        <Link href="/connexion" className="btn-link">lien reçu par e-mail</Link>, sans mot de passe.
      </p>
      <DemoForm />
    </div>
  );
}
