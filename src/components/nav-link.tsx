"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
export function NavLink({ href, children }: { href: string; children: React.ReactNode }) {
  const p = usePathname();
  const active = p === href || p.startsWith(href + "/");
  return (
    <Link href={href} className={`block rounded-md px-3 py-1.5 text-sm ${active ? "bg-brand-50 font-medium text-brand-700" : "text-zinc-700 hover:bg-zinc-50"}`}>
      {children}
    </Link>
  );
}
