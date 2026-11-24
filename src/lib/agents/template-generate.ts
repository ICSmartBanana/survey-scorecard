/**
 * AI survey generator ("Describe the survey you need") and template translation.
 * Both use Claude structured outputs and fall back to non-AI behaviour when AI is off or the call fails.
 */
import Anthropic from "@anthropic-ai/sdk";
import { aiEnabled } from "./extractor";
import { QUESTION_TYPES, type TemplateDefinition, type TemplateTranslation } from "../types";
import { keywordTemplate, repairTemplate } from "../survey-generator";
import { buildTranslation, extractStrings, languageName, seedTranslation, type TextItem } from "../i18n";

const MODEL = "claude-opus-5-5";
const nullable = (t: object) => ({ anyOf: [t, { type: "null" }] });
const OPTION = { type: "object", additionalProperties: false, required: ["value", "label", "score"], properties: { value: { type: "string" }, label: { type: "string" }, score: nullable({ type: "number" }) } };

const GENERATE_SCHEMA = {
  type: "object", additionalProperties: false, required: ["name", "description", "sections", "metrics", "settings"],
  properties: {
    name: { type: "string" },
    description: { type: "string" },
    settings: { type: "object", additionalProperties: false, required: ["paged", "showProgress", "thankYou"], properties: { paged: { type: "boolean" }, showProgress: { type: "boolean" }, thankYou: nullable({ type: "string" }) } },
    sections: {
      type: "array",
      items: {
        type: "object", additionalProperties: false, required: ["title", "description", "questions"],
        properties: {
          title: { type: "string" },
          description: nullable({ type: "string" }),
          questions: {
            type: "array",
            items: {
              type: "object", additionalProperties: false,
              required: ["key", "label", "type", "required", "help", "options", "rows", "unit", "min", "max", "allowOther", "showIf"],
              properties: {
                key: { type: "string", description: "snake_case identifier, unique across the template" },
                label: { type: "string" },
                type: { type: "string", enum: QUESTION_TYPES.filter((t) => t !== "computed") },
                required: { type: "boolean" },
                help: nullable({ type: "string" }),
                options: { type: "array", items: OPTION, description: "choices for select/radio/checkbox/ranking, or the columns (scale) of a matrix; [] otherwise" },
                rows: { type: "array", items: OPTION, description: "matrix row statements; [] otherwise" },
                unit: nullable({ type: "string" }),
                min: nullable({ type: "number" }),
                max: nullable({ type: "number" }),
                allowOther: { type: "boolean" },
                showIf: nullable({ type: "string", description: 'optional condition over earlier question keys, e.g. has_policy == "yes" or score <= 6' }),
              },
            },
          },
        },
      },
    },
    metrics: {
      type: "array", description: "optional calculated metrics over numeric questions; usually []",
      items: { type: "object", additionalProperties: false, required: ["key", "label", "expression"], properties: { key: { type: "string" }, label: { type: "string" }, expression: { type: "string" } } },
    },
  },
};

async function structured<T>(schema: Record<string, unknown>, prompt: string, maxTokens = 16000): Promise<T> {
  const client = new Anthropic();
  const response = await client.beta.messages.create({
    model: MODEL,
    max_tokens: maxTokens,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: { effort: "medium", format: { type: "json_schema", schema } },
    messages: [{ role: "user", content: prompt }],
  });
  if (response.stop_reason === "refusal") throw new Error("The model declined this request.");
  const text = response.content.filter((b) => b.type === "text").map((b) => (b as { text: string }).text).join("");
  return JSON.parse(text) as T;
}

export interface GeneratedTemplate { name: string; description: string; definition: TemplateDefinition; mode: "ai" | "basic"; note?: string }

export async function generateTemplate(brief: string): Promise<GeneratedTemplate> {
  const basic = (note?: string): GeneratedTemplate => {
    const k = keywordTemplate(brief);
    return { name: k.name, description: `Generated from: ${brief.slice(0, 180)}`, definition: k.definition, mode: "basic", note };
  };
  if (!aiEnabled()) return basic();
  try {
    const out = await structured<{ name: string; description: string; sections: unknown[]; metrics: unknown[]; settings: { paged: boolean; showProgress: boolean; thankYou: string | null } }>(GENERATE_SCHEMA, `Design a survey for this need:

<request>
${brief}
</request>

Guidelines:
- 2–6 sections with clear titles, 3–8 questions each; concise, neutral, unambiguous wording; no double-barrelled or leading questions.
- Pick the most specific type: nps for likelihood-to-recommend, rating (max 5) for satisfaction, matrix for several statements on the same agree/disagree scale (options = scale columns, rows = statements), ranking for priorities, radio for single choice incl. yes/no, checkbox for "select all that apply", select for long lists, number (with unit, min/max) for quantities, slider for 0–10 / 0–100 scales, date, email, url, file where documents/evidence are needed, textarea for open feedback.
- Choice options: short labels; give scores 0–100 only when the options are naturally ordered (else null).
- Use showIf only for clear follow-ups (e.g. explain "no" answers) and only referencing earlier question keys, e.g. has_policy == "no". Otherwise null.
- metrics: only when the survey collects numbers that obviously combine (e.g. a ratio); otherwise [].
- Mark only essential questions as required. Use paged=true when there are more than 3 sections. Write a short thank-you message.`);
    const definition = repairTemplate(out);
    if (!definition.sections.some((s) => s.questions.length > 1)) return basic("The AI result was unusable; a basic template was created instead.");
    return { name: out.name?.trim().slice(0, 80) || keywordTemplate(brief).name, description: out.description?.trim().slice(0, 300) || "", definition, mode: "ai" };
  } catch (e) {
    console.error("[generateTemplate]", (e as Error).message);
    return basic(`AI generation failed (${(e as Error).message.slice(0, 120)}); a basic template was created instead.`);
  }
}

const TRANSLATE_SCHEMA = {
  type: "object", additionalProperties: false, required: ["items"],
  properties: { items: { type: "array", items: { type: "object", additionalProperties: false, required: ["id", "text"], properties: { id: { type: "string" }, text: { type: "string" } } } } },
};

/** Translate every survey string into `lang`. Without AI (or on failure) the base text is copied for manual editing. */
export async function translateTemplate(def: TemplateDefinition, lang: string, existing?: TemplateTranslation): Promise<{ translation: TemplateTranslation; mode: "ai" | "copy"; note?: string }> {
  const copy = (note?: string) => ({ translation: seedTranslation(def, existing), mode: "copy" as const, note });
  const items = extractStrings(def);
  if (!items.length) return copy();
  if (!aiEnabled()) return copy();
  try {
    const out: TextItem[] = [];
    for (let i = 0; i < items.length; i += 250) {
      const chunk = items.slice(i, i + 250);
      const r = await structured<{ items: TextItem[] }>(TRANSLATE_SCHEMA, `Translate these survey strings into ${languageName(lang)} (language code "${lang}").
- Return every id exactly once with its translation in "text".
- Keep placeholders like {{question_key}} unchanged, keep units and numbers, keep it natural and concise for a business survey.

<strings>
${JSON.stringify(chunk)}
</strings>`);
      out.push(...r.items);
    }
    return { translation: seedTranslation(def, buildTranslation(def, out)), mode: "ai" };
  } catch (e) {
    return copy(`AI translation failed (${(e as Error).message.slice(0, 120)}); the base text was copied so you can edit it.`);
  }
}
