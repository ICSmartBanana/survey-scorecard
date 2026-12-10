import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { accessByToken, attachmentView } from "@/lib/survey-access";
import { SurveyForm } from "@/components/survey-form";
import { StatusBadge, fmtDate } from "@/components/ui";
import type { TemplateDefinition } from "@/lib/types";
import { brandStyle, displayName, parseBranding } from "@/lib/brand";
import { BrandLogo } from "@/components/brand";
import { GuideProvider } from "@/components/guide";
import { currentUser } from "@/lib/auth";
import { parsePreferences } from "@/lib/preferences";

export default async function SurveyPage({ params }: { params: Promise<{ token: string }> }) {
  const a = await accessByToken((await params).token);
  if (!a) notFound();
  const { sub } = a;
  const branding = parseBranding(sub.org.branding);
  const me = await currentUser();
  const prefs = me ? parsePreferences(me.preferences) : null;
  const orgSettings = (sub.org.settings ?? {}) as { defaultLanguage?: string };
  // The supplier's own active connected systems (only offered to people who can fill this survey).
  const vendorSystems = a.canFill && sub.vendorId
    ? (await db.connector.findMany({ where: { orgId: sub.orgId, vendorId: sub.vendorId, status: "ACTIVE" }, select: { name: true }, orderBy: { createdAt: "asc" } })).map((c) => c.name)
    : [];
  return (
    <GuideProvider audience="respondent" signedIn={!!me} hints={prefs?.hints} toursDone={prefs?.toursDone}>
    <div className="min-h-screen" style={brandStyle(branding)}>
      <header className="border-b border-line bg-white/60 backdrop-blur">
        <div className="mx-auto flex max-w-3xl flex-wrap items-center justify-between gap-2 px-4 py-4">
          <div className="flex items-center gap-4">
          <BrandLogo branding={branding} orgName={sub.org.name} />
          <div>
            <div className="text-xs font-bold uppercase tracking-wide text-stone-500">{sub.org.name} requests</div>
            <h1 className="text-4xl leading-tight">{sub.campaign.name}</h1>
            <div className="text-sm text-stone-500">{sub.vendor ? `${sub.vendor.name} · period ${sub.periodKey}` : "Response"} ({fmtDate(sub.periodStart)} – {fmtDate(sub.periodEnd)}) · due {fmtDate(sub.dueDate)}</div>
          </div>
          </div>
          <StatusBadge status={sub.status} />
        </div>
      </header>
      <main className="mx-auto max-w-3xl px-4 py-6">
        {sub.status === "CHANGES_REQUESTED" && sub.reviewNote && <div className="card mb-4 border-orange-200 bg-orange-50 p-3 text-sm"><b>Changes requested:</b> {sub.reviewNote}</div>}
        <SurveyForm
          mode="live" token={sub.accessToken} status={sub.status}
          definition={sub.campaign.templateVersion.definition as unknown as TemplateDefinition}
          initialAnswers={sub.answers as Record<string, unknown>} initialMeta={sub.answerMeta as never}
          attachments={sub.attachments.map(attachmentView)} readOnly={!a.canFill} canSubmit={a.canSubmit}
          orgName={sub.org.name} initialView={prefs?.surveyView} signedIn={!!me} defaultLanguage={typeof orgSettings.defaultLanguage === "string" ? orgSettings.defaultLanguage : null} vendorSystems={vendorSystems}
        />
        <p className="mt-8 text-center text-xs text-stone-400">Powered by {displayName(branding)} · your documents are only shared with {sub.org.name}</p>
      </main>
    </div>
    </GuideProvider>
  );
}
