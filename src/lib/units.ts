/** Unit normalisation and conversion so "12.4 MWh" and "12,400 kWh" mean the same thing. */
type Family = "energy" | "mass" | "volume" | "length" | "time" | "ratio";
const UNITS: Record<string, { family: Family; factor: number }> = {
  wh: { family: "energy", factor: 1 / 1000 }, kwh: { family: "energy", factor: 1 }, mwh: { family: "energy", factor: 1000 }, gwh: { family: "energy", factor: 1e6 },
  gj: { family: "energy", factor: 277.7778 }, mj: { family: "energy", factor: 0.2777778 },
  g: { family: "mass", factor: 0.001 }, kg: { family: "mass", factor: 1 }, t: { family: "mass", factor: 1000 }, lb: { family: "mass", factor: 0.45359237 },
  ml: { family: "volume", factor: 0.001 }, l: { family: "volume", factor: 1 }, kl: { family: "volume", factor: 1000 }, m3: { family: "volume", factor: 1000 }, gal: { family: "volume", factor: 3.785411784 },
  m: { family: "length", factor: 0.001 }, km: { family: "length", factor: 1 }, mi: { family: "length", factor: 1.609344 },
  h: { family: "time", factor: 1 }, min: { family: "time", factor: 1 / 60 }, d: { family: "time", factor: 24 },
  "%": { family: "ratio", factor: 1 }, ppm: { family: "ratio", factor: 0.0001 },
};
const ALIASES: Record<string, string> = {
  "kilowatt hour": "kwh", "kilowatt hours": "kwh", "kilowatt-hour": "kwh", "kw h": "kwh", "units": "kwh", "kwhr": "kwh", "kvah": "kwh",
  "megawatt hour": "mwh", "megawatt hours": "mwh", "watt hour": "wh",
  "tonne": "t", "tonnes": "t", "ton": "t", "tons": "t", "mt": "t", "metric ton": "t", "kgs": "kg", "kilogram": "kg", "kilograms": "kg", "lbs": "lb", "pound": "lb", "pounds": "lb",
  "litre": "l", "litres": "l", "liter": "l", "liters": "l", "ltr": "l", "ltrs": "l", "kilolitre": "kl", "kiloliter": "kl", "cubic metre": "m3", "cubic meter": "m3", "m³": "m3", "cum": "m3", "gallon": "gal", "gallons": "gal",
  "hours": "h", "hour": "h", "hrs": "h", "hr": "h", "minutes": "min", "days": "d", "day": "d",
  "percent": "%", "pct": "%", "per cent": "%", "kilometre": "km", "kilometres": "km", "kilometer": "km", "miles": "mi",
};

export function normalizeUnit(u?: string | null): string | null {
  if (!u) return null;
  const s = u.trim().toLowerCase().replace(/\.$/, "").replace(/\s+/g, " ");
  if (UNITS[s]) return s;
  if (ALIASES[s]) return ALIASES[s];
  const compact = s.replace(/[\s-]/g, "");
  return UNITS[compact] ? compact : ALIASES[compact] ?? null;
}

/** Convert value between units of the same family; returns null if not convertible. */
export function convert(value: number, from?: string | null, to?: string | null): number | null {
  const f = normalizeUnit(from), t = normalizeUnit(to);
  if (!f || !t) return f === t ? value : null;
  if (f === t) return value;
  const a = UNITS[f], b = UNITS[t];
  if (!a || !b || a.family !== b.family) return null;
  return +((value * a.factor) / b.factor).toPrecision(12);
}

/** Pull a trailing/leading unit out of a string like "12,450 kWh" or "Rs 98,212.50". */
export function parseQuantity(s: string): { value: number; unit: string | null } | null {
  const m = s.match(/(-?\d[\d,]*(?:\.\d+)?)\s*([A-Za-z%³][A-Za-z0-9%³ .-]{0,14})?/);
  if (!m) return null;
  const value = Number(m[1].replace(/,/g, ""));
  if (!Number.isFinite(value)) return null;
  const unit = m[2] ? normalizeUnit(m[2].trim().split(/\s{2,}/)[0]) : null;
  return { value, unit };
}

/** Normalise a free-text label for synonym matching. */
export const normLabel = (s: string) => s.toLowerCase().replace(/\([^)]*\)/g, " ").replace(/[^a-z0-9]+/g, " ").trim();
