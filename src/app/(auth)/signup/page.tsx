import Link from "next/link";
import { SignupForm } from "./form";
export default function SignupPage() {
  return (
    <main className="flex min-h-screen items-center justify-center p-6">
      <div className="w-full max-w-md">
        <Link href="/" className="mb-8 block text-center text-xl font-semibold tracking-tight">Assay</Link>
        <div className="card p-6">
          <h1 className="mb-1 text-lg font-semibold">Create your organization</h1>
          <p className="mb-4 text-sm text-zinc-500">You&apos;ll be the owner. We&apos;ll set up a starter ESG + supplier-performance framework you can edit.</p>
          <SignupForm />
        </div>
      </div>
    </main>
  );
}
