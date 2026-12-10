/** Per-user settings stored in User.preferences. Hints default to ON so first-time users get guidance. */
export type SurveyView = "cards" | "form";
export interface Preferences {
  /** Tutorial mode: walk-throughs on first visit, "need a hand?" nudges when idle, arrows to the right button. */
  hints: boolean;
  /** How surveys are shown: one question at a time ("cards") or the whole form. */
  surveyView: SurveyView;
  /** Tour ids already finished or skipped, so they don't auto-start again. */
  toursDone: string[];
}

export const DEFAULT_PREFERENCES: Preferences = { hints: true, surveyView: "cards", toursDone: [] };

export function parsePreferences(raw: unknown): Preferences {
  const r = (raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {}) as Record<string, unknown>;
  return {
    hints: typeof r.hints === "boolean" ? r.hints : DEFAULT_PREFERENCES.hints,
    surveyView: r.surveyView === "form" || r.surveyView === "cards" ? r.surveyView : DEFAULT_PREFERENCES.surveyView,
    toursDone: Array.isArray(r.toursDone) ? r.toursDone.filter((x): x is string => typeof x === "string").slice(0, 200) : [],
  };
}

/** Applies a client patch: only known keys, validated; `tourDone` appends one id, `resetTours` clears them. */
export function applyPreferencePatch(cur: Preferences, patch: unknown): Preferences {
  const p = (patch && typeof patch === "object" ? patch : {}) as Record<string, unknown>;
  const next = { ...cur, toursDone: [...cur.toursDone] };
  if (typeof p.hints === "boolean") next.hints = p.hints;
  if (p.surveyView === "cards" || p.surveyView === "form") next.surveyView = p.surveyView;
  if (typeof p.tourDone === "string" && /^[a-z0-9:_-]{1,64}$/.test(p.tourDone) && !next.toursDone.includes(p.tourDone)) next.toursDone.push(p.tourDone);
  if (p.resetTours === true) next.toursDone = [];
  next.toursDone = next.toursDone.slice(-200);
  return next;
}
