# Regulatory template library and emission factors

Assay ships five templates for regulatory supplier data requests (gallery: **Templates → New from gallery**) and a library of emission factors that formulas can use through `ef("key")`. This page covers what each template asks for, where the requirement comes from, what we simplified, and how to adapt it.

> Research status: November 2026. Rules in this area changed a lot in 2025–2026: EU Omnibus I, the CBAM definitive period and SEBI's 2025 revisions. Some primary texts (EUR-Lex, EFRAG, CEA, gov.uk) could not be opened from the build environment. Those points rest on official summaries, law-firm and auditor briefings, or third-party transcriptions, and are marked **(secondary)**. Check them against the primary text before you rely on them for a filing.

Code: `src/lib/gallery-regulatory.ts` (templates), `src/lib/emission-factors.ts` (factors), `src/lib/formula.ts` (`ef()`), `src/lib/score-service.ts` (`vendor.country` in the scoring context), and the data-dictionary fields in `STARTER_FIELDS` (`src/lib/starter.ts`). Tests: `tests/emission-factors.test.ts` and `tests/starter.test.ts` (every gallery template passes `validateTemplate`).

---

## 1. VSME basic module (EU SME sustainability) — `vsme_basic`

**Why this template.** The Omnibus I Directive amends the CSRD. Parliament adopted it in December 2025, the Council in February 2026, and it entered into force in March 2026. It adds a **value-chain cap**: a CSRD reporter may not ask value-chain companies with up to 1,000 employees for more sustainability information than the voluntary standard sets out. That standard is based on the **VSME**. Until the Commission adopts the delegated act for it, companies may report under Commission Recommendation (EU) 2025/1710 (the VSME, 30 July 2025). This template stays inside the **basic module (B1–B11)**, so you can send it to any SME supplier without going over the cap. The cap does not limit due diligence under the CSDDD.

| Section | VSME disclosure | What we ask |
|---|---|---|
| B1 | Basis for preparation | Period, basic vs basic+comprehensive option, individual vs consolidated (subsidiaries), legal form, NACE code(s), turnover, balance-sheet total, employees (headcount/FTE), country, sites with geolocation, sustainability labels, omitted classified/sensitive information |
| B2 | Practices, policies, future initiatives | Matrix over the ten sustainability matters (climate … business conduct) with *public policy / internal policy / practices only / nothing*; targets |
| B3 | Energy and GHG | **Electricity bill upload with AI extraction** (pre-fills MWh total and renewable); energy from fuels and the renewable part; gross Scope 1; gross location-based Scope 2; optional market-based Scope 2; method |
| B4 | Pollution | Asked only if the company already has to report pollutants (permit / E-PRTR): pollutant, medium, amount; file |
| B5 | Biodiversity | Number and area (ha) of sites in or near biodiversity-sensitive areas; optional sealed area |
| B6 | Water | Total withdrawal; withdrawal in high water-stress areas; consumption (if water-intensive) |
| B7 | Resource use, circular economy, waste | Circular principles (y/n + description); hazardous / non-hazardous waste; waste diverted to recycling/reuse; key material flows |
| B8 | Workforce — general | Employees by contract type and gender; by country; turnover rate (50+ employees) |
| B9 | Health and safety | Recordable work-related accidents, hours worked (for the rate), fatalities |
| B10 | Remuneration, collective bargaining, training | Minimum-wage compliance, gender pay gap, collective-bargaining coverage, average training hours by gender |
| B11 | Corruption and bribery | Number of convictions and total fines; optional upload of a full VSME report with extraction of headline numbers |

Metrics: total energy, renewable share, Scope 1+2, GHG intensity per EUR million turnover, accident rate per million hours, female share, waste total and diversion rate.

**Simplifications and open points**
- The Recommendation dropped the B3 **GHG intensity** datapoint and reduced quantitative biodiversity datapoints. We still calculate GHG intensity as a *metric* for you; the supplier is not asked for it. **(secondary)**
- The B8–B10 breakdowns are exempt for companies with fewer than 150 employees (falling to 100 from 7 June 2031). Our questions are optional apart from the accidents/fatalities counts. One practitioner source describes a "VS 2026" revision of the delegated-act draft that moves turnover rate to the comprehensive module and drops the training-by-gender split. The Commission's May 2026 Q&A still shows that draft under public feedback, so we follow the 2025 Recommendation. **(secondary)**
- B4 pollutants are free text, not a structured pollutant table.
- Energy is asked in MWh (as VSME does). The bill extraction converts from kWh automatically.

Sources: [CMS — final adoption of Omnibus I](https://cms.law/en/lux/legal-updates/final-adoption-of-omnibus-i-directive-simplifying-csrd-and-csddd) · [Forvis Mazars — Omnibus I adopted](https://www.forvismazars.com/uk/en/insights/sustainability-insights/eu-omnibus-i-adopted) · [A&L Goodbody — VSME and the delegated act](https://www.algoodbody.com/insights-publications/vsme-standards-a-guide-to-preparing-for-reporting-against-the-standards) · [European Commission — value-chain cap feedback, May 2026](https://finance.ec.europa.eu/news/feedback-sustainability-reporting-standards-additional-explanatory-information-regarding-value-chain-2026-05-06_en) · [Commission Recommendation VSME, Annex I (PDF)](https://ec.europa.eu/finance/docs/law/250730-recommendation-vsme-annex-1_en.pdf) · [EFRAG VSME knowledge hub](https://knowledgehub.efrag.org/eng/interactive/vsme/vsme-standard-annex-i/2025-07-30-ec-rec/b5-biodiversity) · [BDO — VSME at a glance (2025-07)](https://www.bdo.global/getmedia/16df7d6e-f532-4cbe-8c8c-0aedca53bc4d/Sustainability-At-a-Glance-VSME-Standard-(2025-07).pdf?ext=.pdf) · [IBR-IRE — EC vs EFRAG VSME differences](https://www.ibr-ire.be/docs/default-source/nl/documents/actueel/nieuws/ec-da-vs-vs-efrag-vsme-en.pdf) · [Ditto — VSME indicators list](https://www.trustditto.com/en/collection/vsme/vsme-indicators-complete-list-smes)

---

## 2. BRSR Core — value chain partner data (India) — `brsr_core_value_chain`

**Why this template.** SEBI's BRSR Core is the assured subset of BRSR KPIs, grouped into nine attributes. It is now Annexure 17A of the LODR Master Circular, consolidated on 30 January 2026 **(secondary)**. The 28 March 2025 circular changed the value-chain rules:
- **Who counts as a value-chain partner:** a partner that individually makes up **2% or more** of the listed entity's purchases or sales by value. Disclosure may be limited to 75% of purchases/sales.
- **Timing:** for the **top 250** listed entities, value-chain disclosures are **voluntary from FY 2025-26**, and assessment/assurance is voluntary from FY 2026-27.
- **Green credits:** a new disclosure of green credits generated or procured by the entity and its top-ten value-chain partners.

Sources disagree on whether "voluntary" or "comply-or-explain" applies, and whether the top 1,000 must follow later. Check the circular for your year.

| Section | BRSR Core attribute | What we ask |
|---|---|---|
| About you | — | FY, upstream/downstream, CIN/GSTIN, MSME status, revenue from operations (INR crore), boundary |
| 1 & 3 | GHG footprint, energy footprint | **Electricity bill extraction**, grid electricity (kWh) and renewable part, total energy (GJ) and renewable part, Scope 1, Scope 2 (optional — estimated otherwise) |
| 2 | Water footprint | Withdrawal (kl) by source, consumption, discharge, treatment of discharge |
| 4 | Embracing circularity | Waste by BRSR category (free text), total, hazardous, recovered, disposed |
| 5 | Employee wellbeing and safety | Wellbeing spend, headcount, person-hours, LTIs, recordable injuries, high-consequence injuries, fatalities |
| 6 | Gender diversity | Total gross wages, gross wages paid to females, POSH complaints |
| 7 | Inclusive development | % inputs from MSMEs/small producers, % from within India, % of wages in smaller towns |
| — | 2025 additions | Green credits; assurance status and **assurance statement extraction** (provider, standard, level, period, assured Scope 1) |

Metrics: Scope 2 used (reported, or electricity × `ef("grid_" + vendor.country)` with India's CEA factor as default), GHG / energy / water / waste intensity per INR crore, renewable %, waste recovery %, LTIFR, wellbeing spend as % of revenue, female wages %.

**Simplifications**
- We could not get the exact KPI list for the value-chain annexure from a primary text. Practitioner summaries list GHG, water, energy and waste intensity, wellbeing spend, gender wages, safety, openness and job creation in smaller towns, so the template covers attributes 1–7. Attributes 8 (fairness with customers and suppliers) and 9 (openness of business: concentration, related-party transactions) concern the listed entity's own dealings and are left out. Add them if your assurance provider expects them.
- BRSR intensity ratios use revenue **adjusted for purchasing power parity**. We compute plain INR-crore intensities. The listed entity applies the PPP adjustment when it consolidates.
- Waste by category is free text. Split it into numeric questions if you need it machine-readable.

Sources: [Mongabay — 2025 rules redefine key suppliers](https://india.mongabay.com/2025/04/latest-esg-reporting-rules-redefine-key-suppliers-and-customers-of-listed-companies/) · [Vinod Kothari — value-chain disclosures eased (Apr 2025)](https://vinodkothari.com/2025/04/brsr-disclosures-for-value-chain-partners-eased-by-sebi/) · [Vinod Kothari — SEBI amendments (Dec 2024)](https://vinodkothari.com/2024/12/sebi-approves-cartload-of-amendments/) · [SEBI board memo, Dec 2024 (PDF)](https://www.sebi.gov.in/sebi_data/meetingfiles/dec-2024/1735040682024_1.pdf) · [SEBI circular, 12 Jul 2023 (PDF)](https://nsearchives.nseindia.com/web/sites/default/files/inline-files/SEBI_Circular_12072023.pdf) · [KPMG — BRSR Core and value chain overview](https://assets.kpmg.com/content/dam/kpmg/in/pdf/2023/07/vor-overview-of-sebi-framework-on-brsr-core-and-value-chain.pdf) · [Taxguru — BRSR Core and value chain circular](https://taxguru.in/sebi/sebi-circular-brsr-core-esg-disclosures-value-chain-july.html) · [Envint — BRSR for value chain](https://envintglobal.com/brsr-for-value-chain-compliance-and-implementation/)

---

## 3. CBAM supplier data pack (EU importer → non-EU producer) — `cbam_supplier`

**Why this template.** The CBAM **definitive period started on 1 January 2026**. Since then, importers must be **authorised CBAM declarants** to import CBAM goods. Each year they declare the emissions embedded in those imports and surrender CBAM certificates. The first annual declaration, for 2026 imports, is due in 2027 (one source says 30 September 2027). Certificate sales start in February 2027 per EY. The CBAM Omnibus, **Regulation (EU) 2025/2083**, added a **single mass-based threshold of 50 tonnes per importer per calendar year**; importers under it are exempt (hydrogen and electricity are excluded from the threshold). Declarants may report actual embedded emissions or use default values for goods other than electricity. Actual emissions must be **verified by an accredited verifier**, and **default values usually cost more**, so importers need verified data from each installation, including precursors.

| Section | What we ask (definitive-period terminology) |
|---|---|
| Installation and operator | Operator, CBAM Registry operator/installation identifier, installation name, address, country, UN/LOCODE, coordinates, contact |
| Goods supplied | Reporting period, **CN code**, CBAM sector, **aggregated goods category**, **production route** (BF-BOF, DRI-EAF, scrap EAF, primary/secondary aluminium, clinker kiln, Haber-Bosch, electrolysis…), production and quantity supplied (t), qualifying parameters |
| Embedded emissions | Actual vs default; **specific direct embedded emissions (SEE direct)**; electricity consumed per tonne, its source (grid / direct technical connection / PPA / own) and **emission factor**; **SEE indirect**; **precursors** (CN code, quantity, SEE, installation); upload of the Commission's **communication template** with extraction |
| Carbon price paid | Carbon price effectively paid in the country of origin, instrument, amount per tonne after rebates/free allocation, evidence |
| Verification | **Verification report upload** with extraction: verifier, accreditation body, installation, operator, period start/end, verified SEE direct/indirect, opinion, site visit. Checks: period inside the request period, operator name ≈ vendor, SEE ≥ 0 |

Metrics:
- `grid_ef_used`: the supplier's factor, or `ef("grid_" + installation country, falling back to vendor.country)`.
- `see_indirect_used`: reported value, or electricity per tonne × that factor.
- `see_total`.
- **`see_cbam_relevant`**: direct + indirect for cement and fertilisers, direct only for iron/steel, aluminium and hydrogen. This matches Annex II of the CBAM Regulation as we understand it; check it for your goods.
- `embedded_supplied_tco2e`.
- Carbon price paid on supplied goods.

**Simplifications**
- One goods category per response. Send one request per CN code / installation, or duplicate the goods section.
- Precursors are free text plus the communication-template upload, not a repeating table.
- Grid electricity factors come from our library (national averages). CBAM default electricity factors are published by the Commission, and some come from IEA data. Override `electricity_ef` where they differ.
- Default values, benchmarks, free-allocation phase-out and certificate prices are out of scope. This template collects installation data; it does not compute the CBAM liability.

Sources: [European Commission — CBAM](https://taxation-customs.ec.europa.eu/carbon-border-adjustment-mechanism_en) · [European Commission — CBAM definitive regime](https://taxation-customs.ec.europa.eu/carbon-border-adjustment-mechanism/cbam-definitive-regime_en) · [EY — EU adopts CBAM Omnibus Regulation](https://www.ey.com/en_gl/technical/tax-alerts/eu-adopts-cbam-omnibus-regulation) · [HSF Kramer — operationalisation and simplification of CBAM (Jan 2026)](https://www.hsfkramer.com/notes/crt/2026-01/operationalisation-and-simplification-of-the-eu-cbam-starting-the-year-with-a-cbam) · [BSI — the 2026/2027 transition explained](https://www.bsigroup.com/en-GB/insights-and-media/insights/blogs/preparing-for-eu-cbam-the-20262027-transition-explained)

---

## 4. Supplier energy & GHG (Scope 3 cat. 1 supplier-specific) — `supplier_ghg`

**Why this template.** Under the GHG Protocol Scope 3 Standard, category 1 (purchased goods and services) can use the **supplier-specific** or **hybrid** method: collect the supplier's own Scope 1 and 2 data and allocate a share to your purchases. Primary data replaces spend-based estimates and shows real reductions. The data also feeds CSRD E1, SBTi supplier-engagement targets and BRSR Core value-chain GHG.

Questions:
- Site country, which picks the grid factor.
- Revenue and revenue from us, or a mass-based share.
- **Electricity bill extraction**, electricity (kWh) and renewable part, optional supplier-specific grid factor.
- Diesel, petrol, LPG, natural gas, coal and fuel oil, with **fuel invoice extraction**.
- Optional own inventory (Scope 1, market-based Scope 2) with **GHG statement extraction**.
- SBTi/net-zero target status.

Metrics, all calculated with the factor library:
```
grid_ef                    = coalesce(supplier_grid_ef, ef('grid_' + coalesce(site_country, vendor.country)))
scope1_calc_tco2e          = Σ fuel × ef('<fuel>') / 1000
scope2_location_calc_tco2e = electricity_kwh × grid_ef / 1000
scope2_market_calc_tco2e   = max(electricity_kwh − renewable_kwh, 0) × grid_ef / 1000
allocation_share           = mass share if chosen, else revenue_from_us / total_revenue
scope3_cat1_tco2e          = (scope1 + scope2 market) × allocation_share
```

**Simplifications**
- Covers only the supplier's Scope 1 (stationary and mobile fuel combustion) and Scope 2. It leaves out refrigerants and process emissions, and the supplier's own upstream (its Scope 3, i.e. cradle-to-gate). It is the "supplier-specific Scope 1+2 allocation" part of the hybrid method. Add purchased-material questions × material factors for full cradle-to-gate.
- Market-based Scope 2 is simplified: certified renewable kWh count as zero and the rest uses the **location-based** grid factor. Proper market-based accounting uses supplier-specific or residual-mix factors.
- When the supplier also reports its own inventory, both values are kept. Compare `scope1_calc_tco2e` with `reported_scope1_tco2e` in a verification rule or parameter if you want a consistency check.

Sources: [GHG Protocol — Scope 3 Calculation Guidance, category 1](https://ghgprotocol.org/scope-3-calculation-guidance-2) and the factor sources below.

---

## 5. Supplier code of conduct & human-rights due diligence — `supplier_conduct`

**Why this template.** The **CSDDD** was cut back by Omnibus I. It now covers companies above **5,000 employees and EUR 1.5 bn turnover** (non-EU: EUR 1.5 bn EU turnover). Member States transpose by 26 July 2028 and the rules apply from **26 July 2029**. Germany's LkSG and France's Loi de vigilance already apply. The **EU Forced Labour Regulation (EU) 2024/3015** bans products made with forced labour from the EU market and, to our knowledge, applies from 14 December 2027 (not re-verified for this note). Customs and buyer audits ask for the same evidence: policies, risk assessment, controls on recruitment fees and document retention, grievance channels and independent audits. These obligations are risk-based due diligence, so the VSME value-chain cap does not limit them.

Sections:
- **Policies:** signed code of conduct; human-rights policy, scored by publicity and board approval; topic coverage, option-scored to 100 across forced and child labour, freedom of association, discrimination, wages and hours, health and safety, environment, bribery and whistleblower protection; **policy upload with extraction** (approval date, covers forced/child labour, grievance).
- **Risk assessment:** frequency, salient risks, % of suppliers screened, code cascaded to sub-suppliers, high-risk inputs (cotton, polysilicon, cobalt, mica, 3TG, palm oil, seafood) with traceability documents.
- **Forced/child labour controls:** age verification, recruitment fees (employer-pays principle), ID retention, freedom to resign and to leave the premises, agency and migrant labour vetting, number of young workers. These follow the ILO forced-labour indicators.
- **Grievance mechanism:** who runs it, who can use it, anonymity, received and resolved counts, link.
- **Social audits:** SMETA, SA8000, amfori BSCI, RBA VAP, customer audit or none, with **audit report extraction** (standard, firm, site, date, non-conformities, critical findings, open actions) and a verification rule that flags critical findings.

Metrics: policy coverage (0–100), grievance resolution %, forced/child labour control score (average of option scores).

**Simplifications:** this template is a self-assessment questionnaire, not an audit. The scores are illustrative and should be tuned to your own risk methodology. Country/sector risk scoring is not included; use vendor categories and campaigns for that.

Sources: [Accountancy Europe — Omnibus explained: CSDDD factsheet](https://accountancyeurope.eu/wp-content/uploads/2026/01/260129-Omnibus-explained-CSDDD-factseet.pdf) · [Clifford Chance — Omnibus I concludes CSDDD and CSRD reforms](https://www.cliffordchance.com/insights/resources/blogs/business-and-human-rights-insights/2026/02/omnibus-i-the-european-union-concludes-csddd-and-csrd-reforms.html) · [White & Case — Simplified, not abandoned](https://www.whitecase.com/insight-alert/simplified-not-abandoned-eu-corporate-sustainability-after-omnibus-i-package) · UN Guiding Principles on Business and Human Rights · OECD Due Diligence Guidance for Responsible Business Conduct · ILO Indicators of Forced Labour.

---

## Emission-factor library — `src/lib/emission-factors.ts`

Use factors in any formula (template metric, computed question, rating parameter):

```
ef("grid_IN")                          → 0.727   (kg CO2e/kWh = t CO2e/MWh)
ef("diesel_l")                         → 2.57082 (kg CO2e/litre)
ef("grid_" + vendor.country)           → the vendor's national grid factor
electricity_kwh * ef("grid_" + coalesce(site_country, vendor.country)) / 1000   → tCO2e
```

- `ef()` returns **NaN when a key is unknown**. Metrics then come out empty (`null`), never wrong. Wrap it in `coalesce(ef(...), fallback)` if you want a default.
- Grid keys take any case and country names as well as codes: `grid_in`, `grid_India`, `grid_UK` → GB.
- `vendor.country` is available when submissions are scored (`src/lib/score-service.ts` passes `vendor: { name, code, category, country }`; country is normalised to ISO alpha-2 where recognisable). It is **not** available in the live survey preview of computed questions, so ask for the site country in the survey where the factor matters.

| Key | Value | Unit | Source (year) | Status |
|---|---|---|---|---|
| grid_IN | 0.727 | kg CO2e/kWh | CEA CO2 Baseline Database v20.0, weighted average incl. RE, FY2023-24 | official; v22.0 (Aug 2026) may revise |
| grid_CN | 0.5306 | kg CO2/kWh | MEE & NBS national average 2023 (via Climatiq transcription) | official, CO2 only **(secondary)** |
| grid_US | 0.34967 | kg CO2e/kWh | EPA eGRID2023 Rev. 2, U.S. total 770.884 lb/MWh | official |
| grid_GB | 0.177 | kg CO2e/kWh | DESNZ conversion factors 2025, UK electricity generation | official; the 2026 set is ~26% lower (≈0.131) because of a methodology change |
| grid_DE | 0.363 | kg CO2/kWh | Umweltbundesamt, German mix 2024 (UBA estimate; 2025 ≈ 0.344) | official |
| grid_FR | 0.0196 | kg CO2e/kWh | RTE Bilan électrique 2025, generation intensity | official, generation-based |
| grid_VN | 0.6592 | kg CO2/kWh | MONRE Dept. of Climate Change, 2023 (a 2024 study estimates 0.681) | official **(secondary)** |
| grid_TH | 0.475 | kg CO2e/kWh | TGO Scope 2 factor incl. T&D losses, announced Nov 2025 | official **(secondary)** |
| grid_ID | 0.68 | kg CO2/kWh | Ember 2024 intensity via compilation | **estimate** |
| grid_BD | 0.694 | kg CO2/kWh | Ember 2024 intensity via compilation | **estimate** |
| grid_TR | 0.474 | kg CO2/kWh | Ministry of Energy, 2022, distribution-connected consumption | official |
| grid_MX | 0.423 | kg CO2e/kWh | SEMARNAT FESEN 2021 (later years higher) | **estimate** (out of date) |
| grid_BR | 0.0385 | kg CO2/kWh | MCTI SIN average 2023 | official **(secondary)** |
| grid_JP | 0.423 | kg CO2/kWh | National average, FY2023 results for FY2024 reporting | official **(secondary)** |
| grid_KR | 0.4781 | kg CO2e/kWh | GIR national power factor as commonly cited | **estimate** (not confirmed) |
| diesel_l | 2.57082 | kg CO2e/l | DESNZ 2025, average biofuel blend | official |
| diesel_mineral_l | 2.66155 | kg CO2e/l | DESNZ, 100% mineral diesel | **estimate** (year unconfirmed) |
| petrol_l | 2.06916 | kg CO2e/l | DESNZ 2025, average biofuel blend | official |
| lpg_l | 1.55713 | kg CO2e/l | DESNZ (held constant since 2021; DUKES 2025: 1.555 kg CO2/l) | official |
| natural_gas_kwh | 0.18296 | kg CO2e/kWh (gross CV) | DESNZ 2025 | official |
| coal_t | 2395.29 | kg CO2e/t | DESNZ 2025, industrial coal (DUKES: 2,371 kg CO2/t) | official **(secondary)** |
| fuel_oil_l | 3.17493 | kg CO2e/l | DESNZ fuel oil (held constant since 2021) | **estimate** (third party lists 3.24) |

Each entry in the code carries `source`, `year`, `url` and a `note`. Caveats:
- **Different methods.** The national factors are not like-for-like. Some are CO2 only, some CO2e. Some are generation-based, some consumption-based, some include T&D losses. Ember intensities are lifecycle-based. They suit supplier screening and Scope 3 estimates. For a regulated Scope 2 or CBAM figure, use the factor your regulator or verifier prescribes.
- **UK fuel factors elsewhere.** The fuel factors are UK (DESNZ) values, which assume UK fuel blends. They are good proxies for diesel, petrol, LPG and natural gas elsewhere. For coal, national or supplier-specific factors are much better.
- **Updating factors.** Edit `EMISSION_FACTORS` (the key, value and unit contract is all that formulas depend on). Results are recomputed whenever a submission is re-scored. Per-organisation factor overrides are not built yet, so a change applies to every organisation on the deployment.

Factor sources:
- [CEA CO2 Baseline Database user guide v20](https://cea.nic.in/wp-content/uploads/2021/03/User_Guide_Version_20.0.pdf)
- [SolarQuarter — CEA baseline FY2023-24](https://solarquarter.com/2025/01/06/co2-baseline-database-highlights-indias-progress-in-renewable-energy-and-emission-reduction-cea/)
- [Climatiq — MEE/NBS factors](https://www.climatiq.io/data/source/ministry-of-ecology-and-environment-national-bureau-of-statistics)
- [EPA eGRID summary data](https://www.epa.gov/egrid/summary-data)
- [DESNZ conversion factors 2025](https://www.gov.uk/government/publications/greenhouse-gas-reporting-conversion-factors-2025)
- [DESNZ 2026 major changes report](https://assets.publishing.service.gov.uk/media/6a2940653b15d05a7ce3202f/2026-GHG-conversion-factors-major-changes-report.pdf)
- [DUKES 2025 Annexes](https://assets.publishing.service.gov.uk/media/68dbe486dadf7616351e4c4b/DUKES_2025_Annexes_A-J.pdf)
- [UBA — CO2 per kWh 2024](https://www.umweltbundesamt.de/themen/co2-emissionen-pro-kilowattstunde-strom-2024)
- [RTE — GHG emissions, annual review 2025](https://analysesetdonnees.rte-france.com/en/annual-review-2025/ghg-emissions)
- [S&P Global — Vietnam grid factor 2023](https://www.spglobal.com/energy/en/news-research/latest-news/energy-transition/020325-vietnam-pushes-launch-of-official-carbon-market-to-2029)
- [Viet Nam News — 2024 grid study](https://vietnamnews.vn/environment/1716087/study-shows-coal-power-dominant-as-viet-nam-s-grid-emissions-climbed-in-2024.html)
- [The Nation — TGO factor](https://www.nationthailand.com/news/policy/40059019)
- [Ember Global Electricity Review 2025](https://ember-energy.org/latest-insights/global-electricity-review-2025/major-countries-and-regions/)
- [maptheory — 2024 intensities](https://maptheory.org/stats/carbon-intensity-of-electricity)
- [Türkiye Ministry of Energy 2022 factors](https://enerji.gov.tr//Media/Dizin/EVCED/tr/ÇevreVeİklim/İklimDeğişikliği/EmisyonFaktorleri/2022_Uretim_Tuketim_EF.pdf)
- [Energía a Debate — SEMARNAT factor](https://energiaadebate.com/el-sector-electrico-mexicano-aumenta-sus-emisiones-de-efecto-invernadero)
- [eixos — MCTI 2023 factor](https://eixos.com.br/brasil-tem-menor-taxa-de-emissao-de-carbono-na-geracao-eletrica-em-onze-anos/)
- [METI/ANRE — 電気事業者別排出係数](https://www.enecho.meti.go.jp/category/electricity_and_gas/electric/gwc/gwc_002.html)

---

## Adapting a template

1. **Create from the gallery** (Templates → gallery). This creates an editable draft. Published versions are immutable, so history stays comparable.
2. **Trim to what you need.** Every question is optional to keep. If you are a CSRD reporter, do not *add* questions to the VSME template for suppliers with up to 1,000 employees: that would go over the value-chain cap. Put extra asks in a separate, clearly voluntary template.
3. **Set the period and frequency on the campaign.** VSME and BRSR are annual. CBAM follows the importer's calendar-year declaration (ask early in the year for the previous year). The Scope 3 template works quarterly or annually.
4. **Data dictionary.** Questions link to dictionary fields through `field` (e.g. `scope1_tco2e`, `water_withdrawal_m3`, `cbam_see_direct`), so values extracted from any document land in the right question with unit conversion (MWh ↔ kWh, kl ↔ m³). New fields and synonyms were added to `STARTER_FIELDS`. Existing organisations pick them up when `seedDictionary` runs again, or you can add them on the Fields page.
5. **Rating.** Use the metrics in rating parameters, e.g. `scope3_cat1_tco2e`, `ghg_intensity`, `forced_labour_controls`, `score(hr_policy)`.
6. **Factors.** Replace `ef(...)` with your own number, or wrap it: `coalesce(my_factor, ef('grid_' + vendor.country))`.
7. **Verification rules.** Each extraction schema has period and entity checks. Add rules such as `see_direct < 5` for plausibility, or tighten `maxChangePct` on the bills.
