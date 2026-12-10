import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { can } from "@/lib/rbac";
import { ROLE_LABELS } from "@/lib/rbac";
import type { Role } from "@/lib/types";
import { NavLink } from "@/components/nav-link";
import { displayName, parseBranding } from "@/lib/brand";
import { GuideProvider } from "@/components/guide";
import { parsePreferences } from "@/lib/preferences";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const product = displayName(parseBranding(user.org.branding));
  const prefs = parsePreferences(user.preferences);
  const nav = [
    { href: "/dashboard", label: "Dashboard", show: true, tour: "nav-dashboard" },
    { href: "/vendors", label: "Vendors", show: true, tour: "nav-vendors" },
    { href: "/campaigns", label: "Surveys & schedules", show: true, tour: "nav-campaigns" },
    { href: "/reviews", label: "Review queue", show: can(user.role, "submissions.review"), tour: "nav-reviews" },
    { href: "/templates", label: "Templates", show: true },
    { href: "/framework", label: "Rating framework", show: true },
    { href: "/fields", label: "Data dictionary", show: true },
    { href: "/connectors", label: "Connected systems", show: can(user.role, "integrations.manage") },
    { href: "/users", label: "People", show: can(user.role, "users.manage") },
    { href: "/settings", label: "Settings & SSO", show: can(user.role, "sso.manage") },
    { href: "/outbox", label: "Email outbox", show: can(user.role, "audit.view") },
    { href: "/audit", label: "Audit log", show: can(user.role, "audit.view") },
  ];
  return (
    <GuideProvider audience="org" signedIn hints={prefs.hints} toursDone={prefs.toursDone}>
    <div className="flex min-h-screen">
      <aside className="print:hidden sticky top-0 hidden h-screen w-60 shrink-0 flex-col border-r border-line bg-white/55 backdrop-blur-md md:flex">
        <div className="px-5 py-5">
          <Link href="/dashboard" className="font-hand text-3xl font-bold text-brand-700">{product}</Link>
          <div className="mt-0.5 truncate text-xs text-stone-500">{user.org.name}</div>
        </div>
        <nav className="flex-1 space-y-0.5 px-3">
          {nav.filter((n) => n.show).map((n) => <NavLink key={n.href} href={n.href} tour={"tour" in n ? n.tour : undefined}>{n.label}</NavLink>)}
        </nav>
        <div className="border-t border-line p-4 text-sm">
          <div className="truncate font-medium">{user.name}</div>
          <div className="truncate text-xs text-stone-500">{user.email} · {ROLE_LABELS[user.role as Role]}</div>
          <div className="mt-2 flex gap-3 text-xs"><Link href="/account" data-tour="me-settings" className="text-stone-600 underline">My settings</Link><form action="/api/auth/logout" method="post"><button className="text-stone-500 underline">Sign out</button></form></div>
        </div>
      </aside>
      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between border-b border-line bg-white/70 px-4 py-3 backdrop-blur md:hidden print:hidden">
          <Link href="/dashboard" className="font-hand text-2xl font-bold text-brand-700">{product}</Link>
          <details className="relative">
            <summary className="btn-secondary btn-sm list-none">Menu</summary>
            <div className="absolute right-0 z-10 mt-1 w-56 rounded-2xl border border-line bg-white p-2 shadow-lg">
              {nav.filter((n) => n.show).map((n) => <NavLink key={n.href} href={n.href}>{n.label}</NavLink>)}
              <NavLink href="/account">My settings</NavLink>
            </div>
          </details>
        </div>
        <main className="mx-auto max-w-6xl px-4 py-8 md:px-8 print:max-w-none print:p-0">{children}</main>
      </div>
    </div>
    </GuideProvider>
  );
}
