import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { appName } from "@/lib/instance";
import { SignupForm } from "../signup/form";

export const dynamic = "force-dynamic";

/** First-run setup for a fresh installation. Disappears (404) as soon as any organization exists. */
export default async function SetupPage() {
  if ((await db.organization.count()) > 0) notFound();
  return (
    <main className="flex min-h-screen items-center justify-center p-6">
      <div className="w-full max-w-md">
        <Link href="/" className="font-hand mb-6 block text-center text-5xl font-bold text-brand-700">{appName()}</Link>
        <div className="card p-6">
          <h1 className="mb-1 text-3xl">Set up {appName()}</h1>
          <p className="mb-4 text-sm text-stone-500">Welcome to your new installation. Create the first organization — you&apos;ll be its owner and can invite your team, connect SSO and add vendors afterwards. This page is only available until the first organization exists.</p>
          <SignupForm setup />
        </div>
      </div>
    </main>
  );
}
