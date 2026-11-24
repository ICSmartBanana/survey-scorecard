import Link from "next/link";
import { LoginForm } from "./form";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ org?: string; error?: string }> }) {
  const sp = await searchParams;
  return (
    <main className="flex min-h-screen items-center justify-center p-6">
      <div className="w-full max-w-sm">
        <Link href="/" className="mb-8 block text-center text-xl font-semibold tracking-tight">Assay</Link>
        <div className="card p-6">
          <h1 className="mb-4 text-lg font-semibold">Sign in to your organization</h1>
          {sp.error && <p className="mb-3 rounded bg-red-50 p-2 text-sm text-red-700">{sp.error.replace(/_/g, " ")}</p>}
          <LoginForm defaultOrg={sp.org ?? ""} />
        </div>
        <p className="mt-4 text-center text-sm text-zinc-500">New here? <Link href="/signup" className="text-brand-700 underline">Create an organization</Link></p>
      </div>
    </main>
  );
}
