/**
 * Emission-factor library usable in formulas via ef("key"), e.g. ef("grid_IN"), ef("diesel_l").
 *
 * Units are chosen so formulas stay simple:
 *   grid_XX            kg CO2e per kWh  (numerically equal to t CO2e per MWh)
 *   <fuel>_l           kg CO2e per litre
 *   natural_gas_kwh    kg CO2e per kWh (gross calorific value)
 *   coal_t             kg CO2e per tonne
 *
 * Every entry names its source, data year and URL. Entries with `estimate: true` are not from the
 * official national publisher (third-party compilation, older year, or a value we could not confirm
 * against the primary document) — replace them with your own factors before using them in a
 * regulated disclosure. See docs/templates.md for the research notes.
 */
export interface EmissionFactor {
  key: string;
  label: string;
  value: number;
  unit: string;
  source: string;
  year: number;          // data / publication year the factor represents
  url: string;
  estimate?: boolean;
  note?: string;
}

const g = (cc: string, country: string, value: number, source: string, year: number, url: string, extra: Partial<EmissionFactor> = {}): EmissionFactor => ({
  key: `grid_${cc}`, label: `Grid electricity — ${country}`, value, unit: "kg CO2e/kWh", source, year, url, ...extra,
});

export const EMISSION_FACTORS: EmissionFactor[] = [
  // ---- Grid electricity (location-based, average) ----
  g("IN", "India", 0.727, "CEA CO2 Baseline Database v20.0 — weighted average incl. RE, FY2023-24", 2024, "https://cea.nic.in/wp-content/uploads/2021/03/User_Guide_Version_20.0.pdf",
    { note: "CEA v22.0 (Aug 2026) replaces provisional FY2023-24 data with final data; check for revisions." }),
  g("CN", "China", 0.5306, "MEE & NBS — national average CO2 emission factor for electricity, 2023", 2023, "https://www.climatiq.io/data/source/ministry-of-ecology-and-environment-national-bureau-of-statistics",
    { note: "CO2 only (CH4/N2O excluded). Confirmed via Climatiq's transcription of MEE/NBS Table 1." }),
  g("US", "United States", 0.34967, "US EPA eGRID2023 (Rev. 2, Jun 2025) — U.S. total CO2e output emission rate 770.884 lb/MWh", 2023, "https://www.epa.gov/egrid/summary-data",
    { note: "Use the eGRID subregion factor for site-level accuracy." }),
  g("GB", "United Kingdom", 0.177, "DESNZ GHG conversion factors 2025 — UK electricity (generation)", 2025, "https://www.gov.uk/government/publications/greenhouse-gas-reporting-conversion-factors-2025",
    { note: "The 2026 set (new, less-lagged method) is ~26% lower (≈0.131). Excludes T&D losses." }),
  g("DE", "Germany", 0.363, "Umweltbundesamt — CO2 emission factor of the German electricity mix, 2024", 2024, "https://www.umweltbundesamt.de/themen/co2-emissionen-pro-kilowattstunde-strom-2024",
    { note: "UBA's 2024 value is itself an estimate; UBA's FAQ gives 344 g/kWh for 2025. Direct CO2 only." }),
  g("FR", "France", 0.0196, "RTE Bilan électrique 2025 — GHG intensity of French generation (19.6 gCO2e/kWh)", 2025, "https://analysesetdonnees.rte-france.com/en/annual-review-2025/ghg-emissions",
    { note: "Generation-based, direct emissions. Lifecycle databases (e.g. ADEME Base Empreinte) give higher values." }),
  g("VN", "Viet Nam", 0.6592, "MONRE Department of Climate Change — Viet Nam grid emission factor 2023 (announced Dec 2024)", 2023, "https://www.spglobal.com/energy/en/news-research/latest-news/energy-transition/020325-vietnam-pushes-launch-of-official-carbon-market-to-2029",
    { note: "A 2024 study with the Ministry of Agriculture and Environment estimated 0.681 for 2024 (not yet official when researched)." }),
  g("TH", "Thailand", 0.475, "Thailand Greenhouse Gas Management Organization (TGO) — Scope 2 grid electricity factor incl. T&D losses (announced Nov 2025)", 2025, "https://www.nationthailand.com/news/policy/40059019",
    { note: "TGO also publishes 0.0812 kgCO2e/kWh upstream (Scope 3) for fuel supply." }),
  g("ID", "Indonesia", 0.68, "Ember — Indonesia electricity carbon intensity 2024 (~680 gCO2/kWh, via secondary compilation)", 2024, "https://maptheory.org/stats/carbon-intensity-of-electricity",
    { estimate: true, note: "Ember intensity uses lifecycle factors; no official ESDM national factor confirmed. JAMALI grid ≈70% of sales." }),
  g("BD", "Bangladesh", 0.694, "Ember — Bangladesh electricity carbon intensity 2024 (~694 gCO2/kWh, via secondary compilation)", 2024, "https://maptheory.org/stats/carbon-intensity-of-electricity",
    { estimate: true, note: "No official national grid factor found; replace with SREDA/DoE value if your supplier has one." }),
  g("TR", "Türkiye", 0.474, "Ministry of Energy and Natural Resources — 2022 consumption-side factor (distribution-connected)", 2022, "https://enerji.gov.tr/Media/Dizin/EVCED/tr/%C3%87evreVe%C4%B0klim/%C4%B0klimDe%C4%9Fi%C5%9Fikli%C4%9Fi/EmisyonFaktorleri/2022_Uretim_Tuketim_EF.pdf",
    { note: "Same form: 0.442 for gross generation of fossil plants. CO2-eq value 0.478." }),
  g("MX", "Mexico", 0.423, "SEMARNAT FESEN — Sistema Eléctrico Nacional emission factor 2021", 2021, "https://energiaadebate.com/el-sector-electrico-mexicano-aumenta-sus-emisiones-de-efecto-invernadero",
    { estimate: true, note: "Older year: later FESEN values (2022–2024) are higher; update from SEMARNAT's RENE publication." }),
  g("BR", "Brazil", 0.0385, "MCTI — average CO2 emission factor of the Sistema Interligado Nacional, 2023 (38.5 kg/MWh)", 2023, "https://eixos.com.br/brasil-tem-menor-taxa-de-emissao-de-carbono-na-geracao-eletrica-em-onze-anos/",
    { note: "Varies strongly by month and year (2025 monthly values 0.02–0.03)." }),
  g("JP", "Japan", 0.423, "MOE/METI national average emission factor (FY2023 results, used for FY2024 reporting)", 2023, "https://www.enecho.meti.go.jp/category/electricity_and_gas/electric/gwc/gwc_002.html",
    { note: "CO2 only. Supplier-specific (電気事業者別) factors are preferred under Japan's reporting scheme." }),
  g("KR", "Korea, Republic of", 0.4781, "GIR (Greenhouse Gas Inventory & Research Center) national power emission factor, as commonly cited", 2021, "https://www.gir.go.kr/",
    { estimate: true, note: "Could not confirm against the primary GIR publication; verify before use." }),

  // ---- Fuels (Scope 1, combustion) ----
  { key: "diesel_l", label: "Diesel (average biofuel blend)", value: 2.57082, unit: "kg CO2e/litre", source: "DESNZ GHG conversion factors 2025 — Fuels", year: 2025, url: "https://www.gov.uk/government/publications/greenhouse-gas-reporting-conversion-factors-2025",
    note: "UK forecourt blend (~7% biodiesel)." },
  { key: "diesel_mineral_l", label: "Diesel (100% mineral)", value: 2.66155, unit: "kg CO2e/litre", source: "DESNZ GHG conversion factors — Fuels, 100% mineral diesel", year: 2025, url: "https://www.gov.uk/government/publications/greenhouse-gas-reporting-conversion-factors-2025",
    estimate: true, note: "Year of the value not confirmed from the primary workbook. Better proxy for unblended diesel outside the UK." },
  { key: "petrol_l", label: "Petrol (average biofuel blend)", value: 2.06916, unit: "kg CO2e/litre", source: "DESNZ GHG conversion factors 2025 — Fuels", year: 2025, url: "https://www.gov.uk/government/publications/greenhouse-gas-reporting-conversion-factors-2025" },
  { key: "lpg_l", label: "LPG", value: 1.55713, unit: "kg CO2e/litre", source: "DESNZ GHG conversion factors — Fuels (held constant since 2021; DUKES 2025 Annex A gives 1.555 kg CO2/l)", year: 2025, url: "https://www.gov.uk/government/publications/greenhouse-gas-reporting-conversion-factors-2025" },
  { key: "natural_gas_kwh", label: "Natural gas", value: 0.18296, unit: "kg CO2e/kWh (gross CV)", source: "DESNZ GHG conversion factors 2025 — Fuels", year: 2025, url: "https://www.gov.uk/government/publications/greenhouse-gas-reporting-conversion-factors-2025",
    note: "Per kWh of gas on a gross calorific value basis (as billed in the UK/EU)." },
  { key: "coal_t", label: "Coal (industrial)", value: 2395.29, unit: "kg CO2e/tonne", source: "DESNZ GHG conversion factors 2025 — Coal (industrial)", year: 2025, url: "https://www.gov.uk/government/publications/greenhouse-gas-reporting-conversion-factors-2025",
    note: "DUKES 2025 Annex A gives 2,371 kg CO2/t (CO2 only). Coal quality varies widely by country — prefer a national or supplier-specific factor." },
  { key: "fuel_oil_l", label: "Fuel oil (residual)", value: 3.17493, unit: "kg CO2e/litre", source: "DESNZ GHG conversion factors — Fuels, fuel oil (held constant since 2021)", year: 2025, url: "https://www.gov.uk/government/publications/greenhouse-gas-reporting-conversion-factors-2025",
    estimate: true, note: "A third-party summary lists 3.24; not confirmed against the primary workbook." },
];

const BY_KEY = new Map(EMISSION_FACTORS.map((f) => [f.key.toLowerCase(), f]));

/** Country names and common variants -> ISO 3166-1 alpha-2. */
const COUNTRY_ALIASES: Record<string, string> = {
  india: "IN", bharat: "IN", china: "CN", prc: "CN", "people's republic of china": "CN",
  "united states": "US", "united states of america": "US", usa: "US", america: "US",
  "united kingdom": "GB", uk: "GB", "great britain": "GB", britain: "GB", england: "GB", scotland: "GB", wales: "GB",
  germany: "DE", deutschland: "DE", france: "FR", vietnam: "VN", "viet nam": "VN", thailand: "TH", indonesia: "ID",
  bangladesh: "BD", turkey: "TR", türkiye: "TR", turkiye: "TR", mexico: "MX", méxico: "MX", brazil: "BR", brasil: "BR",
  japan: "JP", korea: "KR", "south korea": "KR", "republic of korea": "KR", "korea, republic of": "KR",
};

/** Normalise a country name or code to ISO alpha-2 (upper case); null if unknown/empty. */
export function countryCode(input: unknown): string | null {
  if (input === null || input === undefined) return null;
  const s = String(input).trim();
  if (!s) return null;
  if (/^[A-Za-z]{2}$/.test(s)) return s.toUpperCase() === "UK" ? "GB" : s.toUpperCase();
  return COUNTRY_ALIASES[s.toLowerCase()] ?? null;
}

/** Look up a factor entry. Grid keys accept country names/codes in any case: grid_in, grid_India. */
export function findFactor(key: unknown): EmissionFactor | undefined {
  const k = String(key ?? "").trim();
  if (!k) return undefined;
  const hit = BY_KEY.get(k.toLowerCase());
  if (hit) return hit;
  const m = /^grid[_\s-]+(.+)$/i.exec(k);
  if (m) {
    const cc = countryCode(m[1]);
    if (cc) return BY_KEY.get(`grid_${cc.toLowerCase()}`);
  }
  return undefined;
}

/** The numeric value used by the formula function ef(key); NaN when unknown. */
export function efValue(key: unknown): number {
  return findFactor(key)?.value ?? NaN;
}
