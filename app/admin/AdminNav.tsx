"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

// Deux espaces, chacun avec ses onglets. Ajouter une page d'administration = l'inscrire ici.
const SECTIONS = [
  {
    name: "Administration",
    tabs: [
      { href: "/admin/indicateurs", label: "Statistiques" },
      { href: "/admin/audience", label: "Audience" },
      { href: "/admin/sources", label: "Sources d’actus" },
      { href: "/admin/editorial", label: "Agent éditorial" },
      { href: "/admin/avis", label: "Avis des testeurs" },
    ],
  },
  {
    name: "Modération",
    tabs: [
      { href: "/admin/moderation", label: "Signalements et sanctions" },
      { href: "/admin/membres", label: "Membres" },
    ],
  },
] as const;

export function AdminNav() {
  const pathname = usePathname() ?? "";
  const within = (href: string) => pathname === href || pathname.startsWith(`${href}/`);
  const current = SECTIONS.find((s) => s.tabs.some((t) => within(t.href))) ?? SECTIONS[0];
  return (
    <div className="wide-page mb-6 max-w-5xl">
      <nav aria-label="Espaces d’administration" className="flex gap-1">
        {SECTIONS.map((s) => (
          <Link key={s.name} href={s.tabs[0].href} aria-current={s === current ? "true" : undefined}
            className={`rounded-t-lg px-4 py-2 font-display text-sm font-semibold ${s === current ? "bg-white text-ink ring-1 ring-line" : "text-soft hover:text-ink"}`}>
            {s.name}
          </Link>
        ))}
      </nav>
      <nav aria-label={current.name} className="-mt-px flex gap-1 overflow-x-auto rounded-b-lg rounded-tr-lg bg-white p-1.5 ring-1 ring-line">
        {current.tabs.map((t) => (
          <Link key={t.href} href={t.href} aria-current={within(t.href) ? "page" : undefined}
            className={`whitespace-nowrap rounded-md px-3 py-1.5 text-sm font-medium ${within(t.href) ? "bg-accent-soft text-accent" : "text-soft hover:bg-chip hover:text-ink"}`}>
            {t.label}
          </Link>
        ))}
      </nav>
    </div>
  );
}
