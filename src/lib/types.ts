export const QUESTION_TYPES = [
  "text", "textarea", "number", "email", "url", "date", "daterange",
  "select", "radio", "checkbox", "boolean", "rating", "file", "computed",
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
}

export interface Section { id: string; title: string; description?: string; questions: Question[] }
export interface Metric { key: string; label?: string; expression: string }

export interface TemplateDefinition { sections: Section[]; metrics: Metric[] }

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
