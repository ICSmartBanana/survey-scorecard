/**
 * Questionnaire-import agent: turns an existing questionnaire (docx / pdf / xlsx / image)
 * into an editable Assay template, so customers don't retype their current forms.
 */
import Anthropic from "@anthropic-ai/sdk";
import { normalize, type NormalizedDoc } from "./readers";
import { aiEnabled } from "./extractor";
import { QUESTION_TYPES, type TemplateDefinition, type Question } from "../types";

const SCHEMA = {
  type: "object", additionalProperties: false, required: ["sections"],
  properties: {
    sections: {
      type: "array",
      items: {
        type: "object", additionalProperties: false, required: ["title", "questions"],
        properties: {
          title: { type: "string" },
          questions: {
            type: "array",
            items: {
              type: "object", additionalProperties: false, required: ["key", "label", "type", "required", "options", "unit", "help"],
              properties: {
                key: { type: "string", description: "snake_case identifier, unique across the template" },
                label: { type: "string" },
                type: { type: "string", enum: QUESTION_TYPES.filter((t) => t !== "computed") },
                required: { type: "boolean" },
                options: { type: "array", items: { type: "object", additionalProperties: false, required: ["value", "label"], properties: { value: { type: "string" }, label: { type: "string" } } } },
                unit: { anyOf: [{ type: "string" }, { type: "null" }] },
                help: { anyOf: [{ type: "string" }, { type: "null" }] },
              },
            },
          },
        },
      },
    },
  },
};

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 40) || "q";

function dedupe(def: TemplateDefinition): TemplateDefinition {
  const seen = new Set<string>();
  def.sections.forEach((s, i) => {
    s.id = s.id || `s${i + 1}`;
    s.questions = s.questions.map((q) => {
      let k = slug(q.key || q.label);
      if (/^[0-9]/.test(k)) k = `q_${k}`;
      let n = 2; const base = k;
      while (seen.has(k)) k = `${base}_${n++}`;
      seen.add(k);
      const out: Question = { ...q, key: k };
      if (!["select", "radio", "checkbox"].includes(q.type)) delete out.options;
      if (!out.unit) delete out.unit;
      if (!out.help) delete out.help;
      if (q.type === "file") out.accept = ["pdf", "jpg", "png", "docx"];
      return out;
    });
  });
  def.metrics = [];
  return def;
}

function heuristic(doc: NormalizedDoc): TemplateDefinition {
  const lines = doc.text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const sections: TemplateDefinition["sections"] = [];
  let cur = { id: "s1", title: "General", questions: [] as Question[] };
  for (const l of lines) {
    const isHeading = /^(section\s+\d+.*|[A-Z][A-Z0-9 &/,-]{3,})$/i.test(l) && l === l.toUpperCase() && !l.includes("?");
    if (isHeading && cur.questions.length) { sections.push(cur); cur = { id: `s${sections.length + 1}`, title: l.replace(/^\d+\.\s*/, ""), questions: [] }; continue; }
    if (isHeading) { if (/^section\s+\d+$/i.test(l)) continue; cur.title = l.replace(/^\d+\.\s*/, ""); continue; }
    if (!/\?|:$|_{3,}|\(yes\s*\/\s*no\)/i.test(l)) continue;
    const label = l.replace(/^[\d.)\s-]+/, "").replace(/[:_\s]+$/, "");
    let type: Question["type"] = "text";
    if (/\b(yes\s*\/\s*no|y\/n)\b/i.test(l)) type = "radio";
    else if (/\b(how many|number of|total|amount|kwh|tonnes|litres|%|percentage)\b/i.test(l)) type = "number";
    else if (/\bdate\b/i.test(l)) type = "date";
    else if (/\b(attach|upload|provide a copy|certificate)\b/i.test(l)) type = "file";
    else if (/\b(describe|explain|details)\b/i.test(l)) type = "textarea";
    cur.questions.push({ key: label, label: label.replace(/\s*\(yes\s*\/\s*no\)\s*/i, ""), type, ...(type === "radio" ? { options: [{ value: "yes", label: "Yes" }, { value: "no", label: "No" }] } : {}) });
  }
  if (cur.questions.length) sections.push(cur);
  return dedupe({ sections, metrics: [] });
}

export async function importQuestionnaire(data: Buffer, filename: string, mime: string): Promise<{ definition: TemplateDefinition; mode: "ai" | "heuristic" }> {
  const doc = await normalize(data, filename, mime);
  if (!aiEnabled()) return { definition: heuristic(doc), mode: "heuristic" };
  const client = new Anthropic();
  const response = await client.beta.messages.create({
    model: "claude-opus-5-5",
    max_tokens: 32000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: { effort: "medium", format: { type: "json_schema", schema: SCHEMA } },
    messages: [{
      role: "user",
      content: [
        ...(doc.visuals as Anthropic.Beta.BetaContentBlockParam[]),
        { type: "text", text: `Convert this supplier/vendor questionnaire into a structured survey template.
- Keep the original wording of questions and the original section structure.
- Choose the most specific input type: number for quantities (put the unit in "unit"), radio for single choice incl. yes/no, checkbox for "select all that apply", select for long single-choice lists, date, daterange for "from/to" periods, file where evidence/attachments are requested, textarea for open-ended answers, email/url where obvious.
- Mark questions as required only when the document says so (e.g. "*", "mandatory").
- Use empty options [] for non-choice questions.${doc.text ? `\n\n<document_text>\n${doc.text}\n</document_text>` : ""}` },
      ],
    }],
  });
  if (response.stop_reason === "refusal") throw new Error("The model declined to process this document.");
  const text = response.content.filter((b) => b.type === "text").map((b) => (b as { text: string }).text).join("");
  const parsed = JSON.parse(text) as { sections: { title: string; questions: Question[] }[] };
  return { definition: dedupe({ sections: parsed.sections.map((s, i) => ({ id: `s${i + 1}`, ...s })), metrics: [] }), mode: "ai" };
}
