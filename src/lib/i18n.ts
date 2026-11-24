/** Multi-language surveys: pure merge / extraction logic (used by the survey form, builder and translate agent). */
import type { Question, TemplateDefinition, TemplateTranslation } from "./types";

export const LANGUAGE_NAMES: Record<string, string> = {
  en: "English", fr: "Français", de: "Deutsch", es: "Español", it: "Italiano", pt: "Português", nl: "Nederlands",
  sv: "Svenska", da: "Dansk", no: "Norsk", fi: "Suomi", pl: "Polski", cs: "Čeština", ro: "Română", hu: "Magyar",
  el: "Ελληνικά", tr: "Türkçe", ru: "Русский", uk: "Українська", ar: "العربية", he: "עברית", hi: "हिन्दी",
  bn: "বাংলা", ta: "தமிழ்", th: "ไทย", vi: "Tiếng Việt", id: "Bahasa Indonesia", ms: "Bahasa Melayu",
  zh: "中文", ja: "日本語", ko: "한국어",
};

const CODE = /^[a-z]{2,3}(-[a-z0-9]{2,8})?$/;

/** "fr-FR" -> "fr-fr"; invalid -> null. */
export function normalizeLang(code: unknown): string | null {
  if (typeof code !== "string") return null;
  const c = code.trim().toLowerCase().replace(/_/g, "-");
  return CODE.test(c) ? c : null;
}

export const languageName = (code: string) => LANGUAGE_NAMES[code] ?? LANGUAGE_NAMES[code.split("-")[0]] ?? code.toUpperCase();

export const baseLanguage = (def: TemplateDefinition) => normalizeLang(def.baseLanguage) ?? "en";

/** All languages a respondent can pick, base first, de-duplicated. */
export function availableLanguages(def: TemplateDefinition): string[] {
  const base = baseLanguage(def);
  const extra = (def.languages ?? []).map(normalizeLang).filter((c): c is string => !!c && c !== base);
  return extra.length ? [base, ...new Set(extra)] : [];
}

/**
 * Pick the initial language: org default, else the first browser language we offer (exact, then primary subtag),
 * else the base language.
 */
export function pickLanguage(def: TemplateDefinition, prefs: { orgDefault?: string | null; browser?: readonly string[] }): string {
  const langs = availableLanguages(def);
  const base = baseLanguage(def);
  if (!langs.length) return base;
  const match = (raw: string | null | undefined) => {
    const c = normalizeLang(raw);
    if (!c) return null;
    return langs.find((l) => l === c) ?? langs.find((l) => l.split("-")[0] === c.split("-")[0]) ?? null;
  };
  return match(prefs.orgDefault) ?? (prefs.browser ?? []).map(match).find(Boolean) ?? base;
}

const nonEmpty = (s: unknown): s is string => typeof s === "string" && s.trim() !== "";

/** Returns the definition with the language's overrides applied. Missing strings keep the base text; keys/values never change. */
export function localize(def: TemplateDefinition, lang: string | null | undefined): TemplateDefinition {
  const code = normalizeLang(lang);
  if (!code || code === baseLanguage(def)) return def;
  const t: TemplateTranslation | undefined = def.translations?.[code] ?? def.translations?.[code.split("-")[0]];
  if (!t) return def;
  const tq = (q: Question): Question => {
    const o = t.questions?.[q.key];
    if (!o) return q;
    return {
      ...q,
      label: nonEmpty(o.label) ? o.label : q.label,
      ...(q.help !== undefined || nonEmpty(o.help) ? { help: nonEmpty(o.help) ? o.help : q.help } : {}),
      ...(q.placeholder !== undefined || nonEmpty(o.placeholder) ? { placeholder: nonEmpty(o.placeholder) ? o.placeholder : q.placeholder } : {}),
      ...(q.options ? { options: q.options.map((op) => (nonEmpty(o.options?.[op.value]) ? { ...op, label: o.options![op.value] } : op)) } : {}),
      ...(q.rows ? { rows: q.rows.map((r) => (nonEmpty(o.rows?.[r.value]) ? { ...r, label: o.rows![r.value] } : r)) } : {}),
    };
  };
  return {
    ...def,
    sections: def.sections.map((s) => {
      const so = t.sections?.[s.id];
      return {
        ...s,
        title: nonEmpty(so?.title) ? so.title : s.title,
        ...(s.description !== undefined || nonEmpty(so?.description) ? { description: nonEmpty(so?.description) ? so.description : s.description } : {}),
        questions: s.questions.map(tq),
      };
    }),
    ...(def.settings ? { settings: { ...def.settings, ...(nonEmpty(t.thankYou) && nonEmpty(def.settings.thankYou) ? { thankYou: t.thankYou } : {}) } } : {}),
  };
}

/** A translatable string with a stable id, e.g. "q:energy_kwh:label", "q:mood:opt:good", "s:s1:title", "thankYou". */
export interface TextItem { id: string; text: string }

/** Every translatable base string (empty strings skipped). */
export function extractStrings(def: TemplateDefinition): TextItem[] {
  const out: TextItem[] = [];
  const add = (id: string, text: unknown) => { if (nonEmpty(text)) out.push({ id, text }); };
  for (const s of def.sections) {
    add(`s:${s.id}:title`, s.title);
    add(`s:${s.id}:description`, s.description);
    for (const q of s.questions) {
      add(`q:${q.key}:label`, q.label);
      add(`q:${q.key}:help`, q.help);
      add(`q:${q.key}:placeholder`, q.placeholder);
      for (const o of q.options ?? []) add(`q:${q.key}:opt:${o.value}`, o.label);
      for (const r of q.rows ?? []) add(`q:${q.key}:row:${r.value}`, r.label);
    }
  }
  add("thankYou", def.settings?.thankYou);
  return out;
}

/** Build a translation from translated items (ids from extractStrings). Unknown ids are ignored. */
export function buildTranslation(def: TemplateDefinition, items: TextItem[]): TemplateTranslation {
  const valid = new Set(extractStrings(def).map((i) => i.id));
  const t: TemplateTranslation = {};
  for (const { id, text } of items) {
    if (!valid.has(id) || !nonEmpty(text)) continue;
    if (id === "thankYou") { t.thankYou = text; continue; }
    const [kind, owner, field, ...rest] = id.split(":");
    if (kind === "s") {
      t.sections ??= {};
      const s = (t.sections[owner] ??= {});
      if (field === "title" || field === "description") s[field] = text;
    } else if (kind === "q") {
      t.questions ??= {};
      const q = (t.questions[owner] ??= {});
      if (field === "label" || field === "help" || field === "placeholder") q[field] = text;
      else if (field === "opt") (q.options ??= {})[rest.join(":")] = text;
      else if (field === "row") (q.rows ??= {})[rest.join(":")] = text;
    }
  }
  return t;
}

/** Non-AI fallback: copy the base text so the author can edit it in place. Existing translated strings are kept. */
export function seedTranslation(def: TemplateDefinition, existing?: TemplateTranslation): TemplateTranslation {
  const base = buildTranslation(def, extractStrings(def));
  if (!existing) return base;
  return mergeTranslations(base, existing);
}

/** b wins over a (deep for sections/questions). */
export function mergeTranslations(a: TemplateTranslation, b: TemplateTranslation): TemplateTranslation {
  const out: TemplateTranslation = structuredClone(a);
  if (nonEmpty(b.thankYou)) out.thankYou = b.thankYou;
  for (const [id, s] of Object.entries(b.sections ?? {})) out.sections = { ...out.sections, [id]: { ...out.sections?.[id], ...strip(s) } };
  for (const [k, q] of Object.entries(b.questions ?? {})) {
    const cur = out.questions?.[k] ?? {};
    out.questions = { ...out.questions, [k]: { ...cur, ...strip({ label: q.label, help: q.help, placeholder: q.placeholder }), ...(q.options ? { options: { ...cur.options, ...(strip(q.options) as Record<string, string>) } } : {}), ...(q.rows ? { rows: { ...cur.rows, ...(strip(q.rows) as Record<string, string>) } } : {}) } };
  }
  return out;
}
function strip<T extends Record<string, unknown>>(o: T): { [K in keyof T]?: string } {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => nonEmpty(v))) as { [K in keyof T]?: string };
}

/** How many base strings have no translation in `lang`. */
export function missingCount(def: TemplateDefinition, lang: string): number {
  const t = def.translations?.[lang] ?? {};
  const have = new Set<string>();
  if (nonEmpty(t.thankYou)) have.add("thankYou");
  for (const [id, s] of Object.entries(t.sections ?? {})) for (const f of ["title", "description"] as const) if (nonEmpty(s[f])) have.add(`s:${id}:${f}`);
  for (const [k, q] of Object.entries(t.questions ?? {})) {
    for (const f of ["label", "help", "placeholder"] as const) if (nonEmpty(q[f])) have.add(`q:${k}:${f}`);
    for (const [v, l] of Object.entries(q.options ?? {})) if (nonEmpty(l)) have.add(`q:${k}:opt:${v}`);
    for (const [v, l] of Object.entries(q.rows ?? {})) if (nonEmpty(l)) have.add(`q:${k}:row:${v}`);
  }
  return extractStrings(def).filter((i) => !have.has(i.id)).length;
}

/** Problems with the language setup (used by validateTemplate). */
export function validateLanguages(def: TemplateDefinition): string[] {
  const errs: string[] = [];
  if (def.baseLanguage !== undefined && !normalizeLang(def.baseLanguage)) errs.push(`Base language "${def.baseLanguage}" is not a valid language code.`);
  if (def.languages !== undefined && !Array.isArray(def.languages)) errs.push("languages must be a list of language codes.");
  for (const l of Array.isArray(def.languages) ? def.languages : []) if (!normalizeLang(l)) errs.push(`"${l}" is not a valid language code (use e.g. "fr" or "pt-br").`);
  if (def.translations !== undefined && (typeof def.translations !== "object" || Array.isArray(def.translations) || def.translations === null)) errs.push("translations must be an object keyed by language code.");
  return errs;
}
