"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
export function NavLink({ href, children, tour }: { href: string; children: React.ReactNode; tour?: string }) {
  const p = usePathname();
  const active = p === href || p.startsWith(href + "/");
  return (
    <Link href={href} data-tour={tour} className={`block rounded-full px-3.5 py-1.5 text-sm ${active ? "bg-mint font-bold text-brand-700" : "text-stone-600 hover:bg-white/70"}`}>
      {children}
    </Link>
  );
}
