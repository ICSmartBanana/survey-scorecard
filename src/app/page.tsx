import Link from "next/link";
import { appName, publicSignupEnabled } from "@/lib/instance";

// Read ALLOW_PUBLIC_SIGNUP / APP_NAME at request time (a self-hosted image is built before its env is known).
export const dynamic = "force-dynamic";

const FEATURES = [
  ["Upload first, type less", "Vendors drop in their electricity bill, certificate or audit report. Specialist agents read PDFs, scans, photos, Word, Excel and even site videos, then pre-fill the form. Typing becomes checking."],
  ["You define the schema", "For any attachment, say what to pull out (kWh, account holder, substation, expiry date) and which question it fills. No model training, no templates per utility."],
  ["Verification built in", "Every document is checked for the right period, the right company, duplicates across vendors, impossible values and unusual jumps against last period. Clean documents can be accepted automatically; flagged ones go to a reviewer."],
  ["Your rating, your rules", "Weighted, nested parameter groups (ESG → Environment → Renewable share) scored by thresholds, linear ranges or your own formulas. Change the framework and re-score history."],
  ["Recurring by default", "Monthly, quarterly or yearly schedules to hundreds of vendors with invites, reminders and overdue notices. Two-plus years of history with a full answer-level audit trail."],
  ["Enterprise-ready access", "Separate organizations, internal roles, vendor teams with their own roles, OIDC single sign-on, SCIM provisioning and one-click CSV import of your whole org."],
];

const USES = [
  ["Scope 3 & supplier ESG", "Collect energy, fuel, waste and workforce data from suppliers for CSRD, BRSR Core value-chain and CDP disclosures, with evidence attached."],
  ["Supplier performance scorecards", "On-time delivery, quality PPM, responsiveness and audit findings rolled into one quarterly grade per vendor."],
  ["Third-party risk & onboarding", "Certificates, insurance and policy documents collected, read and checked for expiry and holder name."],
  ["Franchise & site audits", "Monthly photo and video evidence from sites, with checklists answered from what the agents see."],
];

export default function Landing() {
  const signup = publicSignupEnabled();
  const name = appName();
  return (
    <div>
      <header className="mx-auto flex max-w-6xl items-center justify-between px-6 py-5">
        <span className="font-hand text-3xl font-bold text-brand-700">{name}</span>
        <nav className="flex items-center gap-3 text-sm"><Link href="/login" className="text-stone-600 hover:text-stone-900">Sign in</Link>{signup && <Link href="/signup" className="btn-primary">Start free</Link>}</nav>
      </header>
      <section className="mx-auto max-w-6xl px-6 pb-20 pt-14">
        <p className="font-hand mb-3 text-2xl text-brand-600">Vendor data collection · verification · rating</p>
        <h1 className="max-w-3xl text-5xl leading-[1.05] md:text-7xl">Your suppliers send documents. {name} turns them into verified, scored data.</h1>
        <p className="mt-5 max-w-2xl text-lg text-stone-600">Build any questionnaire, schedule it to every vendor, and let AI agents read the bills, certificates and reports they upload. You get pre-filled answers, evidence for every number, and a rating built on your own parameters.</p>
        <div className="mt-8 flex flex-wrap gap-3">{signup ? <Link href="/signup" className="btn-primary px-5 py-2.5 text-base">Create your organization</Link> : <Link href="/login" className="btn-primary px-5 py-2.5 text-base">Sign in</Link>}{process.env.DEMO_MODE === "1" && <Link href="/login?org=acme" className="btn-secondary px-5 py-2.5 text-base">See the demo</Link>}</div>
        <div className="mt-14 grid gap-4 rounded-3xl border border-line bg-white/50 p-5 backdrop-blur md:grid-cols-3">
          <div className="rounded-2xl bg-white/85 p-4 shadow-sm"><div className="text-xs font-semibold uppercase text-stone-500">1 · Vendor uploads</div><div className="mt-2 font-mono text-sm">electricity-bill-sep.pdf</div><div className="mt-1 text-xs text-stone-500">PDF agent · 1 page</div></div>
          <div className="rounded-2xl bg-white/85 p-4 shadow-sm"><div className="text-xs font-semibold uppercase text-stone-500">2 · Agents extract & check</div><div className="mt-2 text-sm">kWh <b>12,450</b> · 97%<br />Account <b>Northwind Castings</b> ✓<br />Period Sep 2026 ✓ · +6% vs Aug</div></div>
          <div className="rounded-2xl bg-white/85 p-4 shadow-sm"><div className="text-xs font-semibold uppercase text-stone-500">3 · Scored</div><div className="mt-2 flex items-center gap-2"><span className="font-hand inline-flex h-8 w-8 items-center justify-center rounded-full bg-[#e6f2cf] text-xl font-bold text-lime-800 ring-1 ring-lime-300">B</span><span className="text-sm">78.4 · Environment 71 · Social 83</span></div></div>
        </div>
      </section>
      <section className="border-y border-line/60 bg-white/40 py-20 backdrop-blur-sm">
        <div className="mx-auto grid max-w-6xl gap-8 px-6 md:grid-cols-3">{FEATURES.map(([t, d]) => <div key={t}><h3 className="text-2xl">{t}</h3><p className="mt-1 text-sm leading-relaxed text-stone-600">{d}</p></div>)}</div>
      </section>
      <section className="mx-auto max-w-6xl px-6 py-20">
        <h2 className="squiggle inline-block text-4xl">One engine, many programs</h2>
        <div className="mt-8 grid gap-4 md:grid-cols-2">{USES.map(([t, d]) => <div key={t} className="card p-5"><h3 className="text-2xl">{t}</h3><p className="mt-1 text-sm text-stone-600">{d}</p></div>)}</div>
      </section>
      <footer className="border-t border-line/60 py-8 text-center text-xs text-stone-400">© {new Date().getFullYear()} {name}</footer>
    </div>
  );
}
