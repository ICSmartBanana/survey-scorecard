import { describe, it, expect } from "vitest";
import { availableLanguages, buildTranslation, extractStrings, localize, missingCount, pickLanguage, seedTranslation, validateLanguages } from "@/lib/i18n";
import { validateTemplate } from "@/lib/validate-template";
import type { TemplateDefinition } from "@/lib/types";

const def: TemplateDefinition = {
  sections: [{ id: "s1", title: "About you", description: "Basics", questions: [
    { key: "mood", label: "How are you?", type: "radio", help: "Pick one", options: [{ value: "good", label: "Good" }, { value: "bad", label: "Bad" }] },
    { key: "grid", label: "Rate", type: "matrix", rows: [{ value: "q", label: "Quality" }], options: [{ value: "1", label: "Low" }, { value: "5", label: "High" }] },
    { key: "note", label: "Notes", type: "text", placeholder: "Type here" },
  ] }],
  metrics: [],
  settings: { thankYou: "Thanks!" },
  languages: ["fr", "de"],
  translations: {
    fr: {
      sections: { s1: { title: "À propos" } },
      questions: { mood: { label: "Comment allez-vous ?", options: { good: "Bien" } }, grid: { rows: { q: "Qualité" } } },
      thankYou: "Merci !",
    },
  },
};

describe("i18n", () => {
  it("applies overrides and falls back to base text", () => {
    const fr = localize(def, "fr");
    expect(fr.sections[0].title).toBe("À propos");
    expect(fr.sections[0].description).toBe("Basics");
    const mood = fr.sections[0].questions[0];
    expect(mood.label).toBe("Comment allez-vous ?");
    expect(mood.help).toBe("Pick one");
    expect(mood.options?.map((o) => o.label)).toEqual(["Bien", "Bad"]);
    expect(mood.options?.map((o) => o.value)).toEqual(["good", "bad"]);
    expect(fr.sections[0].questions[1].rows?.[0].label).toBe("Qualité");
    expect(fr.sections[0].questions[2].placeholder).toBe("Type here");
    expect(fr.settings?.thankYou).toBe("Merci !");
    // a language without translations and the base language return the base text
    expect(localize(def, "de")).toBe(def);
    expect(localize(def, "en")).toBe(def);
    expect(localize(def, "fr-CA").sections[0].title).toBe("À propos");
  });

  it("ignores empty override strings", () => {
    const d = { ...def, translations: { fr: { questions: { mood: { label: "  " } } } } };
    expect(localize(d, "fr").sections[0].questions[0].label).toBe("How are you?");
  });

  it("picks org default, then browser language, then base", () => {
    expect(availableLanguages(def)).toEqual(["en", "fr", "de"]);
    expect(pickLanguage(def, { orgDefault: "de", browser: ["fr"] })).toBe("de");
    expect(pickLanguage(def, { orgDefault: "ja", browser: ["fr-FR", "en"] })).toBe("fr");
    expect(pickLanguage(def, { browser: ["es"] })).toBe("en");
    expect(pickLanguage({ ...def, languages: undefined }, { orgDefault: "fr" })).toBe("en");
  });

  it("round-trips strings into a translation and counts missing ones", () => {
    const items = extractStrings(def);
    expect(items.map((i) => i.id)).toContain("q:mood:opt:good");
    expect(items.map((i) => i.id)).toContain("q:grid:row:q");
    const t = buildTranslation(def, items.map((i) => ({ id: i.id, text: i.text.toUpperCase() })).concat([{ id: "q:nope:label", text: "x" }]));
    expect(t.questions?.mood?.options?.good).toBe("GOOD");
    expect(t.questions?.nope).toBeUndefined();
    expect(missingCount(def, "de")).toBe(items.length);
    expect(missingCount({ ...def, translations: { de: t } }, "de")).toBe(0);
    expect(missingCount(def, "fr")).toBe(items.length - 5);
    // non-AI fallback copies base text but keeps existing translations
    const seeded = seedTranslation(def, def.translations!.fr);
    expect(seeded.questions?.mood?.label).toBe("Comment allez-vous ?");
    expect(seeded.questions?.mood?.options?.bad).toBe("Bad");
    expect(seeded.questions?.note?.placeholder).toBe("Type here");
  });

  it("keeps validateTemplate passing and flags bad language codes", () => {
    expect(validateTemplate(def)).toEqual([]);
    expect(validateLanguages({ ...def, languages: ["fr", "not a code"] })).toHaveLength(1);
    expect(validateTemplate({ ...def, baseLanguage: "??" })).toHaveLength(1);
  });
});
