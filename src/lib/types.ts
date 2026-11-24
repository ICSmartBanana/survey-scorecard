export const QUESTION_TYPES = [
  "text", "textarea", "number", "email", "url", "date", "daterange",
  "select", "radio", "checkbox", "boolean", "rating", "file", "computed",
  "matrix", "ranking", "slider", "nps", "time",
] as const;
export type QuestionType = (typeof QUESTION_TYPES)[number];

export interface Option { value: string; label: string; score?: number }

export interface ExtractionField {
  key: string;
  label: string;
  type: "string" | "number" | "date" | "boolean";
  description?: string;
  required?: boolean;
  /** question key in this template to prefill with the extracted value */
  prefill?: string;
  unit?: string;          // unit the value must be reported in (converted automatically)
  synonyms?: string[];    // other names this value goes by on documents
}

export interface ExtractionSchema {
  documentType?: string;          // e.g. "Electricity bill"
  instructions?: string;          // extra guidance for the agent
  fields: ExtractionField[];
  verification?: {
    periodField?: string;         // extracted date field that must fall within the submission period
    entityField?: string;         // extracted name field that should match the vendor name
    rules?: { expression: string; message: string }[]; // formula over extracted fields; false => flag
    maxChangePct?: number;        // flag if a numeric prefilled value moved more than this vs last period
  };
  minConfidence?: number;         // below this, the field is flagged for review (default 0.7)
}

export interface Question {
  key: string;
  label: string;
  type: QuestionType;
  required?: boolean;
  help?: string;
  options?: Option[];
  min?: number;
  max?: number;
  unit?: string;
  accept?: string[];              // file: allowed extensions e.g. ["pdf","jpg","docx","mp4"]
  multiple?: boolean;
  showIf?: string;                // formula; question hidden when falsy
  expression?: string;            // computed questions
  extraction?: ExtractionSchema;  // file questions: what the AI agents should pull out
  rows?: Option[];                // matrix: row statements (options are the columns)
  step?: number;                  // slider
  allowOther?: boolean;           // radio/select/checkbox: adds "Other (please specify)"
  randomize?: boolean;            // shuffle option order per respondent
  placeholder?: string;
  answeredBy?: "vendor" | "org";  // "org": filled from connected systems, hidden from vendor editing
  field?: string;                 // data-dictionary key this question maps to (defaults to key)
  sourceHint?: string;            // "org" questions: where the data agent should look
}

export interface Section { id: string; title: string; description?: string; questions: Question[] }
export interface Metric { key: string; label?: string; expression: string }

export interface TemplateSettings {
  paged?: boolean;         // one section per page with Back / Next
  showProgress?: boolean;  // progress bar
  thankYou?: string;       // message after submit
}

/** Per-question translated text; anything missing falls back to the base text. */
export interface QuestionTranslation {
  label?: string;
  help?: string;
  placeholder?: string;
  options?: Record<string, string>; // option value -> label
  rows?: Record<string, string>;    // matrix row value -> label
}
/** Overrides for one language. Keys are section ids / question keys of the base template. */
export interface TemplateTranslation {
  sections?: Record<string, { title?: string; description?: string }>;
  questions?: Record<string, QuestionTranslation>;
  thankYou?: string;
}
export interface TemplateDefinition {
  sections: Section[];
  metrics: Metric[];
  settings?: TemplateSettings;
  /** Language code of the base text (default "en"). */
  baseLanguage?: string;
  /** Extra languages respondents can switch to, e.g. ["fr", "de"]. */
  languages?: string[];
  /** language code -> overrides; missing strings fall back to the base text. */
  translations?: Record<string, TemplateTranslation>;
}

export const OTHER = "__other";

export type Scoring =
  | { method: "linear"; min: number; max: number; higherIsBetter: boolean }
  | { method: "bands"; bands: { gte: number; score: number }[]; higherIsBetter?: boolean }
  | { method: "formula"; expression: string }; // `value` is the raw value; must return 0..100

export const INTERNAL_ROLES = ["OWNER", "ADMIN", "MANAGER", "REVIEWER", "VIEWER"] as const;
export const VENDOR_ROLES = ["VENDOR_ADMIN", "VENDOR_CONTRIBUTOR", "VENDOR_VIEWER"] as const;
export type InternalRole = (typeof INTERNAL_ROLES)[number];
export type VendorRole = (typeof VENDOR_ROLES)[number];
export type Role = InternalRole | VendorRole;

export function allQuestions(def: TemplateDefinition): Question[] {
  return def.sections.flatMap((s) => s.questions);
}

/** Display name for a response: the vendor, or the public-link respondent. */
export function respondentLabel(s: { vendor?: { name: string } | null; respondent?: unknown }): string {
  if (s.vendor) return s.vendor.name;
  const r = (s.respondent ?? {}) as { name?: string; email?: string };
  return r.name || r.email || "Anonymous respondent";
}
