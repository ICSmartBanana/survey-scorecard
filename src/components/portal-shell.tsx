import Link from "next/link";
import type { ReactNode } from "react";
import { ROLE_LABELS } from "@/lib/rbac";
import type { Role } from "@/lib/types";

/** Header + container for supplier-portal sub-pages. */
export function PortalShell({ u, children }: { u: { name: string; role: string; org: { name: string }; vendor: { name: string } | null }; children: ReactNode }) {
  return (
    <div className="min-h-screen">
      <header className="border-b border-line bg-white/60 backdrop-blur">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-4">
          <div><Link href="/portal" className="text-xs font-semibold uppercase tracking-wide text-stone-500 hover:underline">← {u.org.name} supplier portal</Link><div className="font-hand text-3xl font-bold">{u.vendor?.name}</div></div>
          <div className="text-right text-sm"><div>{u.name} · {ROLE_LABELS[u.role as Role]}</div><form action="/api/auth/logout" method="post"><button className="text-xs text-stone-500 underline">Sign out</button></form></div>
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-4 py-8">{children}</main>
    </div>
  );
}
