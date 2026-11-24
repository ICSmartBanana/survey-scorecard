"use client";
import { useActionState, useState } from "react";
import { setupAction, signupAction } from "../actions";

/** Organization + owner form, used by /signup and by first-run /setup (`setup`). */
export function SignupForm({ setup = false }: { setup?: boolean }) {
  const [state, action, pending] = useActionState(setup ? setupAction : signupAction, {});
  const [orgName, setOrgName] = useState("");
  const [slug, setSlug] = useState("");
  const [touched, setTouched] = useState(false);
  return (
    <form action={action} className="space-y-3">
      <div>
        <label className="label">Organization name</label>
        <input name="orgName" className="input" value={orgName} required onChange={(e) => { setOrgName(e.target.value); if (!touched) setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")); }} />
      </div>
      <div>
        <label className="label">Organization ID (used to sign in)</label>
        <input name="slug" className="input" value={slug} required onChange={(e) => { setTouched(true); setSlug(e.target.value); }} />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div><label className="label">Your name</label><input name="name" className="input" required /></div>
        <div><label className="label">Work email</label><input name="email" type="email" className="input" required /></div>
      </div>
      <div><label className="label">Password</label><input name="password" type="password" minLength={10} className="input" required /></div>
      {state.error && <p className="text-sm text-red-700">{state.error}</p>}
      <button className="btn-primary w-full" disabled={pending}>{pending ? "Creating…" : "Create organization"}</button>
    </form>
  );
}
