import Link from "next/link";
import { LoginForm } from "./form";
import { seedDemo, DEMO_PASSWORD } from "@/lib/demo-seed";
import { db } from "@/lib/db";
import { appName, publicSignupEnabled } from "@/lib/instance";

const demo = () => process.env.DEMO_MODE === "1";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ org?: string; error?: string }> }) {
  const sp = await searchParams;
  // Public demo: create the sample organization the first time anyone opens it.
  let preparing = false;
  if (demo() && (sp.org ?? "acme") === "acme") {
    const ready = await db.organization.findUnique({ where: { slug: "acme" }, select: { id: true } });
    if (!ready) {
      preparing = true;
      if (process.env.NETLIFY_SEED_IN_BACKGROUND !== "0" && process.env.URL) {
        // Hosted: hand the slow seeding to a background function.
        await fetch(`${process.env.URL}/.netlify/functions/seed-demo-background`, { method: "POST", headers: { authorization: `Bearer ${process.env.CRON_SECRET}` } }).catch(() => {});
      } else {
        await seedDemo({ reset: false });
        preparing = false;
      }
    }
  }
  // Fresh self-hosted install: point the first visitor at first-run setup.
  const needsSetup = !preparing && !demo() && (await db.organization.count()) === 0;
  return (
    <main className="flex min-h-screen items-center justify-center p-6">
      <div className="w-full max-w-sm">
        <Link href="/" className="font-hand mb-6 block text-center text-5xl font-bold text-brand-700">{appName()}</Link>
        <div className="card p-6">
          <h1 className="mb-4 text-3xl">Sign in to your organization</h1>
          {needsSetup && <p className="mb-3 rounded-xl bg-butter p-3 text-sm text-amber-900">This installation has no organizations yet. <Link href="/setup" className="font-semibold underline">Run first-time setup</Link> to create the first one.</p>}
          {preparing && <p className="mb-3 rounded-xl bg-butter p-3 text-sm text-amber-900">Setting up the demo organization with two years of sample data — this takes about two minutes on first visit. Refresh shortly.</p>}
          {sp.error && <p className="mb-3 rounded bg-red-50 p-2 text-sm text-red-700">{sp.error.replace(/_/g, " ")}</p>}
          <LoginForm defaultOrg={sp.org ?? ""} />
        </div>
        {demo() && (
          <div className="card mt-4 p-4 text-sm text-stone-600">
            <div className="font-hand text-2xl text-ink">Try the demo</div>
            <p className="mt-1">Organization <code>acme</code> (also for vendor users), password <code>{DEMO_PASSWORD}</code> for every account</p>
            <ul className="mt-2 space-y-0.5 text-xs">
              <li><code>owner@acme.test</code> — owner, sees everything</li>
              <li><code>reviewer@acme.test</code> — reviews vendor submissions</li>
              <li><code>cfo@acme.test</code> — read-only viewer</li>
              <li><code>buyer@acme.test</code> — manager · <code>admin@acme.test</code> — admin</li>
              <li><code>admin@northwind.test</code>, <code>admin@zenith.test</code>, <code>admin@kaveri.test</code>, <code>admin@bluepeak.test</code> — vendor admins (supplier portal)</li>
              <li><code>data@northwind.test</code>, <code>data@zenith.test</code>, <code>data@kaveri.test</code>, <code>data@bluepeak.test</code> — vendor contributors (can fill, not submit)</li>
            </ul>
          </div>
        )}
        {publicSignupEnabled() && <p className="mt-4 text-center text-sm text-stone-500">New here? <Link href="/signup" className="text-brand-700 underline">Create an organization</Link></p>}
      </div>
    </main>
  );
}
