import nodemailer from "nodemailer";
import { db } from "./db";
import { appName, emailFooter, fromHeader, parseBranding } from "./brand";

let transport: ReturnType<typeof nodemailer.createTransport> | null | undefined;
function getTransport() {
  if (transport !== undefined) return transport;
  transport = process.env.SMTP_URL ? nodemailer.createTransport(process.env.SMTP_URL) : null;
  return transport;
}

const APP = () => process.env.APP_URL ?? "http://localhost:3000";

/**
 * Every email is recorded in the Outbox (EmailLog). Delivery, in order of preference:
 *   RESEND_API_KEY -> Resend HTTP API (works on serverless hosts)
 *   SMTP_URL       -> nodemailer
 *   neither        -> logged only (status LOGGED)
 * EMAIL_REDIRECT_TO (testing): deliver everything to that one inbox; the intended recipient is kept in the subject.
 */
export async function sendEmail(orgId: string, to: string, kind: string, subject: string, body: string) {
  const redirect = process.env.EMAIL_REDIRECT_TO?.trim();
  const deliverTo = redirect || to;
  const org = await db.organization.findUnique({ where: { id: orgId }, select: { name: true, branding: true } }).catch(() => null);
  const branding = parseBranding(org?.branding);
  body = `${body.trimEnd()}\n\n${emailFooter(org?.name ?? "", branding)}`;
  const deliverSubject = redirect ? `[${appName()} test → ${to}] ${subject}` : subject;
  const deliverBody = redirect ? `(Test mode: this email was meant for ${to}.)\n\n${body}` : body;
  const log = await db.emailLog.create({ data: { orgId, to, kind, subject, body } });
  const baseFrom = process.env.EMAIL_FROM ?? `${appName()} <onboarding@resend.dev>`;
  const fromName = branding.emailFromName || branding.appName || (process.env.APP_NAME ? appName() : "");
  const from = fromName ? fromHeader(baseFrom, fromName) : baseFrom;
  try {
    if (process.env.RESEND_API_KEY) {
      const r = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { authorization: `Bearer ${process.env.RESEND_API_KEY}`, "content-type": "application/json" },
        body: JSON.stringify({ from, to: [deliverTo], subject: deliverSubject, text: deliverBody }),
      });
      if (!r.ok) throw new Error(`Resend ${r.status}: ${(await r.text()).slice(0, 200)}`);
    } else {
      const t = getTransport();
      if (!t) {
        await db.emailLog.update({ where: { id: log.id }, data: { status: "LOGGED", error: redirect ? `would deliver to ${deliverTo}` : null } });
        return;
      }
      await t.sendMail({ from, to: deliverTo, subject: deliverSubject, text: deliverBody });
    }
    await db.emailLog.update({ where: { id: log.id }, data: { status: "SENT", error: redirect ? `delivered to ${deliverTo} (test mode)` : null } });
  } catch (e) {
    await db.emailLog.update({ where: { id: log.id }, data: { status: "FAILED", error: (e as Error).message } });
  }
}

const fmt = (d: Date) => d.toISOString().slice(0, 10);

export const templates = {
  invite: (o: { org: string; vendor: string; campaign: string; period: string; due: Date; token: string }) => ({
    subject: `${o.org}: please complete "${o.campaign}" (${o.period})`,
    body: `Hello ${o.vendor} team,\n\n${o.org} has requested your ${o.period} data for "${o.campaign}".\nDue: ${fmt(o.due)}\n\nTip: upload your supporting documents first (bills, certificates, reports) — we'll pre-fill most of the form for you.\n\nOpen the survey: ${APP()}/s/${o.token}`,
  }),
  reminder: (o: { org: string; campaign: string; period: string; due: Date; token: string; daysLeft: number }) => ({
    subject: `Reminder: "${o.campaign}" (${o.period}) due in ${o.daysLeft} day${o.daysLeft === 1 ? "" : "s"}`,
    body: `This is a reminder that ${o.org}'s "${o.campaign}" for ${o.period} is due on ${fmt(o.due)}.\n\nContinue: ${APP()}/s/${o.token}`,
  }),
  overdue: (o: { org: string; campaign: string; period: string; due: Date; token: string }) => ({
    subject: `Overdue: "${o.campaign}" (${o.period})`,
    body: `"${o.campaign}" for ${o.period} was due on ${fmt(o.due)} and has not been submitted.\n\nSubmit now: ${APP()}/s/${o.token}`,
  }),
  submitted: (o: { vendor: string; campaign: string; period: string; id: string }) => ({
    subject: `${o.vendor} submitted "${o.campaign}" (${o.period})`,
    body: `${o.vendor} has submitted ${o.period} data. Review it here: ${APP()}/reviews/${o.id}`,
  }),
  changesRequested: (o: { org: string; campaign: string; period: string; note: string; token: string }) => ({
    subject: `Changes requested: "${o.campaign}" (${o.period})`,
    body: `${o.org} reviewed your submission and requested changes:\n\n${o.note}\n\nUpdate it here: ${APP()}/s/${o.token}`,
  }),
  approved: (o: { org: string; campaign: string; period: string }) => ({
    subject: `Approved: "${o.campaign}" (${o.period})`,
    body: `${o.org} has approved your ${o.period} submission for "${o.campaign}". Thank you!`,
  }),
  welcome: (o: { org: string; name: string; loginUrl: string; tempPassword?: string }) => ({
    subject: `You've been added to ${o.org} on ${appName()}`,
    body: `Hi ${o.name},\n\nYou now have access to ${o.org} on ${appName()}.\nSign in: ${o.loginUrl}${o.tempPassword ? `\nTemporary password: ${o.tempPassword} (change it after signing in)` : ""}\n`,
  }),
};
