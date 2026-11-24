"use client";
import { useActionState, useState } from "react";
import { loginAction } from "../actions";

export function LoginForm({ defaultOrg }: { defaultOrg: string }) {
  const [state, action, pending] = useActionState(loginAction, {});
  const [org, setOrg] = useState(defaultOrg);
  const [email, setEmail] = useState("");
  return (
    <form action={action} className="space-y-3">
      <div>
        <label className="label" htmlFor="org">Organization ID <span className="font-normal normal-case text-stone-400">(optional)</span></label>
        <input id="org" name="org" className="input" placeholder="e.g. acme — leave blank if unsure" value={org} onChange={(e) => setOrg(e.target.value)} />
      </div>
      <div>
        <label className="label" htmlFor="email">Work email</label>
        <input id="email" name="email" type="email" className="input" value={email} onChange={(e) => setEmail(e.target.value)} required />
      </div>
      <div>
        <label className="label" htmlFor="password">Password</label>
        <input id="password" name="password" type="password" className="input" />
      </div>
      {state.error && <p className="text-sm text-red-700">{state.error}</p>}
      <button className="btn-primary w-full" disabled={pending}>{pending ? "Signing in…" : "Sign in"}</button>
      <div className="relative py-1 text-center text-xs text-stone-400"><span className="bg-white px-2">or</span></div>
      <a className="btn-secondary w-full" href={`/api/auth/sso/start?${new URLSearchParams({ ...(org ? { org } : {}), ...(email ? { email } : {}) })}`}>
        Continue with SSO
      </a>
    </form>
  );
}
