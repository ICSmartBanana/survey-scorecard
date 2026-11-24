/**
 * Pure helpers for the AI survey generator: repair any model output into a template that passes
 * validateTemplate, and a keyword-based fallback generator for when AI is unavailable.
 */
import { validate as validateFormula } from "./formula";
import { validateTemplate } from "./validate-template";
import { QUESTION_TYPES, type Metric, type Option, type Question, type QuestionType, type Section, type TemplateDefinition } from "./types";

const RESERVED = new Set(["prev", "period", "value", "vendor", "true", "false", "null"]);
const CHOICE: QuestionType[] = ["select", "radio", "checkbox", "ranking"];

export const slugKey = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 40);
const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : undefined);
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : undefined);

function uniqueKey(raw: string, seen: Set<string>, fallback: string): string {
  let k = slugKey(raw) || fallback;
  if (!/^[a-z]/.test(k)) k = `q_${k}`;
  if (RESERVED.has(k)) k = `${k}_q`;
  const base = k;
  let n = 2;
  while (seen.has(k)) k = `${base}_${n++}`.slice(0, 48);
  seen.add(k);
  return k;
}

function cleanOptions(raw: unknown): Option[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: Option[] = [];
  for (const o of raw) {
    const r = (o ?? {}) as Record<string, unknown>;
    const label = str(r.label) ?? str(r.value);
    if (!label) continue;
    let value = slugKey(str(r.value) ?? label) || `opt_${out.length + 1}`;
    if (seen.has(value)) value = `${value}_${out.length + 1}`;
    seen.add(value);
    const score = num(r.score);
    out.push({ value, label, ...(score !== undefined ? { score } : {}) });
  }
  return out;
}

/** Turn arbitrary (model) output into a valid TemplateDefinition, repairing or dropping invalid parts. */
export function repairTemplate(raw: unknown): TemplateDefinition {
  const r = (raw ?? {}) as Record<string, unknown>;
  const seen = new Set<string>();
  const sections: Section[] = [];
  const rawSections = Array.isArray(r.sections) ? r.sections : [];
  rawSections.forEach((sRaw, si) => {
    const s = (sRaw ?? {}) as Record<string, unknown>;
    const questions: Question[] = [];
    for (const qRaw of Array.isArray(s.questions) ? s.questions : []) {
      const qr = (qRaw ?? {}) as Record<string, unknown>;
      const label = str(qr.label);
      if (!label) continue;
      let type: QuestionType = (QUESTION_TYPES as readonly string[]).includes(qr.type as string) ? (qr.type as QuestionType) : "text";
      if (type === "computed") continue; // the generator never invents formulas for answers
      const q: Question = { key: "", label, type };
      if (qr.required === true) q.required = true;
      const help = str(qr.help); if (help) q.help = help;
      const placeholder = str(qr.placeholder); if (placeholder) q.placeholder = placeholder;
      const unit = str(qr.unit); if (unit) q.unit = unit;
      if (CHOICE.includes(type) || type === "matrix") {
        const opts = cleanOptions(qr.options);
        if (!opts.length) type = "text";
        else q.options = opts;
      }
      if (type === "matrix") {
        const rows = cleanOptions(qr.rows);
        if (rows.length) q.rows = rows;
        else { type = q.options ? "radio" : "text"; }
      }
      q.type = type;
      if (!CHOICE.includes(type) && type !== "matrix") delete q.options;
      if (["number", "slider", "rating"].includes(type)) {
        const min = num(qr.min), max = num(qr.max);
        if (min !== undefined) q.min = min;
        if (max !== undefined && (min === undefined || max > min)) q.max = max;
        if (type === "rating" && (q.max === undefined || q.max < 2 || q.max > 10)) q.max = 5;
        if (type === "slider") { q.min ??= 0; q.max ??= 100; }
      }
      if (type === "file") q.accept = ["pdf", "jpg", "png", "docx", "xlsx"];
      if ((type === "radio" || type === "select" || type === "checkbox") && qr.allowOther === true) q.allowOther = true;
      const showIf = str(qr.showIf); if (showIf) q.showIf = showIf;
      q.key = uniqueKey(str(qr.key) ?? label, seen, `q${seen.size + 1}`);
      questions.push(q);
    }
    if (!questions.length) return;
    const description = str(s.description);
    sections.push({ id: `s${sections.length + 1}`, title: str(s.title) ?? `Section ${si + 1}`, ...(description ? { description } : {}), questions });
  });

  // show-if conditions may only reference real questions and must parse
  const qKeys = new Set(seen);
  for (const s of sections) for (const q of s.questions) if (q.showIf && validateFormula(q.showIf, qKeys)) delete q.showIf;

  const metrics: Metric[] = [];
  for (const mRaw of Array.isArray(r.metrics) ? r.metrics : []) {
    const m = (mRaw ?? {}) as Record<string, unknown>;
    const expression = str(m.expression);
    if (!expression) continue;
    const key = slugKey(str(m.key) ?? str(m.label) ?? "");
    if (!key || !/^[a-z]/.test(key) || RESERVED.has(key) || seen.has(key)) continue;
    const known = new Set([...seen, key]);
    if (validateFormula(expression, known)) continue;
    seen.add(key);
    const label = str(m.label);
    metrics.push({ key, expression, ...(label ? { label } : {}) });
  }

  const sr = (r.settings ?? {}) as Record<string, unknown>;
  const settings = { ...(sr.paged === true ? { paged: true } : {}), ...(sr.showProgress === true ? { showProgress: true } : {}), ...(str(sr.thankYou) ? { thankYou: str(sr.thankYou) } : {}) };
  let def: TemplateDefinition = { sections, metrics, ...(Object.keys(settings).length ? { settings } : {}) };

  // Belt and braces: drop whatever validateTemplate still complains about.
  for (let i = 0; i < 5 && validateTemplate(def).length; i++) {
    const errs = validateTemplate(def);
    const bad = new Set(errs.map((e) => e.match(/"([a-z0-9_]+)"/)?.[1]).filter(Boolean) as string[]);
    def = {
      ...def,
      metrics: def.metrics.filter((m) => !bad.has(m.key) && !errs.some((e) => e.startsWith(`Metric "${m.key}"`))),
      sections: def.sections.map((s) => ({ ...s, questions: s.questions.filter((q) => !bad.has(q.key)).map((q) => ({ ...q, showIf: undefined })) })).filter((s) => s.questions.length),
    };
  }
  if (!def.sections.length) def.sections = [{ id: "s1", title: "Questions", questions: [{ key: "comments", label: "Comments", type: "textarea" }] }];
  return def;
}

// ---------- Non-AI fallback ----------

const yesNo: Option[] = [{ value: "yes", label: "Yes", score: 100 }, { value: "no", label: "No", score: 0 }];
const agree: Option[] = [
  { value: "1", label: "Strongly disagree", score: 0 }, { value: "2", label: "Disagree", score: 25 }, { value: "3", label: "Neutral", score: 50 },
  { value: "4", label: "Agree", score: 75 }, { value: "5", label: "Strongly agree", score: 100 },
];

interface Topic { match: RegExp; section: Omit<Section, "id"> }
const TOPICS: Topic[] = [
  { match: /\b(customer|client|satisf|feedback|nps|service|support)\w*/i, section: { title: "Your experience", questions: [
    { key: "nps", label: "How likely are you to recommend us to a friend or colleague?", type: "nps", required: true },
    { key: "overall_satisfaction", label: "Overall, how satisfied are you?", type: "rating", max: 5, required: true },
    { key: "liked_most", label: "What did you like most?", type: "textarea" },
    { key: "improve", label: "What should we improve?", type: "textarea" },
  ] } },
  { match: /\b(employee|staff|engagement|team|workplace|culture|manager)\w*/i, section: { title: "Working here", questions: [
    { key: "engagement", label: "How much do you agree with these statements?", type: "matrix", rows: [
      { value: "valued", label: "I feel valued for my work" }, { value: "growth", label: "I have opportunities to grow" },
      { value: "manager", label: "My manager supports me" }, { value: "recommend", label: "I would recommend this as a place to work" },
    ], options: agree },
    { key: "wellbeing", label: "How would you rate your wellbeing at work?", type: "rating", max: 5 },
    { key: "one_change", label: "If you could change one thing, what would it be?", type: "textarea" },
  ] } },
  { match: /\b(event|conference|webinar|workshop|meetup)\w*/i, section: { title: "The event", questions: [
    { key: "event_rating", label: "How would you rate the event overall?", type: "rating", max: 5, required: true },
    { key: "best_parts", label: "Which parts were most valuable?", type: "checkbox", options: [{ value: "talks", label: "Talks" }, { value: "networking", label: "Networking" }, { value: "workshops", label: "Workshops" }, { value: "venue", label: "Venue & logistics" }], allowOther: true },
    { key: "attend_again", label: "Would you attend again?", type: "radio", options: yesNo },
  ] } },
  { match: /\b(training|course|class|learning|lesson)\w*/i, section: { title: "Training", questions: [
    { key: "training_quality", label: "How would you rate the training?", type: "rating", max: 5, required: true },
    { key: "objectives_met", label: "The training met its stated objectives", type: "radio", options: agree },
    { key: "pace", label: "How was the pace?", type: "radio", options: [{ value: "slow", label: "Too slow" }, { value: "right", label: "About right" }, { value: "fast", label: "Too fast" }] },
  ] } },
  { match: /\b(product|feature|app|software|usability|beta)\w*/i, section: { title: "The product", questions: [
    { key: "usage_frequency", label: "How often do you use the product?", type: "radio", options: [{ value: "daily", label: "Daily" }, { value: "weekly", label: "Weekly" }, { value: "monthly", label: "Monthly" }, { value: "rarely", label: "Rarely" }] },
    { key: "feature_priorities", label: "Rank these areas by importance to you", type: "ranking", options: [{ value: "speed", label: "Speed" }, { value: "ease", label: "Ease of use" }, { value: "features", label: "Features" }, { value: "price", label: "Price" }] },
    { key: "ease_of_use", label: "How easy is the product to use?", type: "slider", min: 0, max: 10 },
  ] } },
  { match: /\b(esg|sustainab|carbon|emission|energy|climate|scope\s*3|environment)\w*/i, section: { title: "Environment", questions: [
    { key: "electricity_kwh", label: "Electricity consumed in the period", type: "number", unit: "kWh", required: true },
    { key: "renewable_share", label: "Share of electricity from renewable sources", type: "number", unit: "%", min: 0, max: 100 },
    { key: "has_climate_target", label: "Do you have a public emissions-reduction target?", type: "radio", options: yesNo },
    { key: "energy_evidence", label: "Upload your electricity bills or energy report", type: "file", multiple: true },
  ] } },
  { match: /\b(security|cyber|privacy|gdpr|risk|compliance|iso|soc\s*2)\w*/i, section: { title: "Security & compliance", questions: [
    { key: "certifications", label: "Which certifications do you hold?", type: "checkbox", options: [{ value: "iso27001", label: "ISO 27001" }, { value: "soc2", label: "SOC 2 Type II" }, { value: "iso9001", label: "ISO 9001" }, { value: "none", label: "None" }], allowOther: true },
    { key: "security_incident", label: "Have you had a security incident in the last 12 months?", type: "radio", options: yesNo, required: true },
    { key: "incident_details", label: "Please describe the incident and remediation", type: "textarea", showIf: 'security_incident == "yes"' },
    { key: "certificate_upload", label: "Upload your current certificates", type: "file", multiple: true },
  ] } },
  { match: /\b(supplier|vendor|onboard|procure|partner)\w*/i, section: { title: "Company information", questions: [
    { key: "company_name", label: "Legal company name", type: "text", required: true },
    { key: "contact_email", label: "Primary contact email", type: "email", required: true },
    { key: "website", label: "Company website", type: "url" },
    { key: "employees", label: "Number of employees", type: "select", options: [{ value: "1_49", label: "1–49" }, { value: "50_249", label: "50–249" }, { value: "250_999", label: "250–999" }, { value: "1000", label: "1,000+" }] },
  ] } },
];

/** Basic template from keywords in the description (used without AI or if the AI call fails). */
export function keywordTemplate(description: string): { name: string; definition: TemplateDefinition } {
  const text = description.trim();
  const hits = TOPICS.filter((t) => t.match.test(text));
  const sections: Section[] = hits.map((t, i) => ({ id: `s${i + 1}`, ...structuredClone(t.section) }));
  if (!sections.length) sections.push({ id: "s1", title: "About you", questions: [
    { key: "name", label: "Your name", type: "text" },
    { key: "email", label: "Email", type: "email" },
    { key: "overall_rating", label: "Overall, how would you rate your experience?", type: "rating", max: 5, required: true },
  ] });
  sections.push({ id: `s${sections.length + 1}`, title: "Anything else?", questions: [{ key: "comments", label: "Any other comments?", type: "textarea" }] });
  const name = (text.split(/[.\n]/)[0] || "New survey").replace(/^(i need|we need|create|make|build)\s+(an?\s+)?/i, "").slice(0, 70).trim();
  return {
    name: name ? name[0].toUpperCase() + name.slice(1) : "New survey",
    definition: repairTemplate({ sections, metrics: [], settings: { showProgress: true, paged: sections.length > 2 } }),
  };
}
