# Market analysis — Assay

*Prepared November 2026. Market-size figures come from research vendors whose definitions differ widely; treat them as directional, not precise.*

## 1. The problem

Every company that buys from other companies needs data *from* those suppliers: energy and emissions, workforce and safety figures, certifications, delivery and quality KPIs, policies, insurance. Today that data arrives as:

- spreadsheets emailed back and forth, chased manually every quarter;
- numbers typed into a portal **with no evidence behind them**, or evidence (bills, certificates) attached as PDFs that nobody reads;
- fixed questionnaires from rating providers whose methodology the buyer can't change.

Research firms describe the same gap. Mordor Intelligence calls **upstream supplier data quality the biggest operating weakness** in ESG analytics platforms, and MarketsandMarkets says vendors are now competing on *supplier-level data collection*.

**Assay's thesis:** suppliers already hold the source document for most of what they're asked (the electricity bill, the ISO certificate, the payroll summary). Make the **document the input**. Agents extract the fields the buyer defined, check them, and pre-fill the form. Then score the result on the buyer's own framework. This gives better data, less work for suppliers, and an evidence trail auditors accept.

## 2. Why now

| Driver | What it means for supplier data |
|---|---|
| **EU CSRD after Omnibus I** (Directive (EU) 2026/470) | Fewer companies report, but those that do still need value-chain data. A **value-chain cap** limits what they can demand from suppliers with ≤1,000 employees to the voluntary (VSME) standard, from FY2027. That gives a standardized "VSME-shaped" request that ships as a ready-made template. |
| **India: SEBI BRSR Core** | Value-chain ESG disclosure (partners making up ≥2% of purchases or sales, optionally capped at 75% coverage) is **voluntary for the top 250 listed companies from FY2025-26**, with assurance voluntary from FY2026-27. BRSR Core assurance is also phasing toward the top 1,000. Companies are building the muscle now, before it becomes mandatory. |
| **EU CBAM definitive period (from 1 Jan 2026)** | EU importers of steel, aluminium, cement, fertilizer, hydrogen and electricity need **embedded-emissions data from non-EU producers**. From 2026, actual emissions in declarations must be third-party verified; otherwise default values apply, which cost more. A 50-tonne annual de minimis now exempts small importers, but the remaining ones carry most of the emissions. Exporters in India, Turkey, China and Vietnam need a way to collect, evidence and share this data. |
| **LLM document understanding** | Reading arbitrary bills, scans and certificates used to need per-template OCR projects. Now it's a schema and an API call, at roughly cents per document. |

## 3. Market size (directional)

| Segment | Estimate | Source |
|---|---|---|
| Supplier ESG monitoring platforms | ≈ $2.8B (2025) → $3.2B (2026), ~14% CAGR to 2034 | Market Intelo (self-published, treat cautiously) |
| ESG reporting software | $1.83B (2026) → $4.48B (2031), 19.6% CAGR | MarketsandMarkets |
| ESG & human-capital disclosure platforms | $9.57B (2026) → $22.75B (2031) | Mordor / Research and Markets |
| Supplier performance management | ≈ $3.8B (2025) → $8.9B (2034), ~11% CAGR | Market Intelo |
| Vendor management software | $10.4B (2025) → $17.2B (2030), ~10.5% CAGR | Mordor Intelligence |

Assay sits where **supplier ESG data collection** and **supplier performance management** overlap. A realistic serviceable market for a focused product is in the **low billions of dollars**, growing 10–20% a year, and buyers already pay for it (see pricing below).

## 4. Competition

| Player | Model | Where Assay differs |
|---|---|---|
| **EcoVadis** | Standardized rating; median buyer contract ≈ $29k/yr (Vendr); suppliers pay for their own assessment | Assay uses the buyer's *own* framework and charges suppliers nothing, so participation is higher. Assay can store a supplier's EcoVadis scorecard as one more evidence document. |
| **IntegrityNext, Sedex** | Questionnaire + risk monitoring; IntegrityNext from ≈ €9.8k; Sedex is membership-based | Assay is evidence-first (extraction + verification) rather than self-declared answers. |
| **SAP Ariba SLP, Coupa, Zycus** supplier modules | Part of procure-to-pay suites | Heavy to configure and weak at document extraction. Assay can sit alongside them (ERP connectors on the roadmap). |
| **Carbon accounting tools** (Watershed, Persefoni, Sweep, Sphera) | Supplier engagement is a module, not the product | Assay can be the supplier-data front end that feeds them. |
| **Survey tools** (Qualtrics, SurveyMonkey, Typeform, Google Forms) | Generic forms | No recurring vendor periods, scoring framework, evidence or verification. |

**Defensible edges:**
1. Extraction schemas defined per question by the buyer.
2. Verification that improves with history (anomaly checks against each vendor's prior periods).
3. A rating engine with formulas and nested groups.
4. Free for suppliers.
5. Questionnaire import, which turns the buyer's existing forms into templates in minutes.

## 5. Problems it solves beyond ESG (same engine, different templates)

- **Supplier performance scorecards** (delivery, quality, responsiveness, audit findings), quarterly per vendor.
- **Third-party risk and onboarding**: certificates, insurance, bank letters, policies, each read and checked for expiry and holder name.
- **CBAM supplier data packs** for exporters and importers: installation emissions, production data, verifier statements.
- **PE / lender portfolio monitoring**: monthly KPIs and ESG data from portfolio companies, with financials pulled from management accounts.
- **Franchise and site audits**: photos and video walk-throughs answering checklist items such as PPE or fire exits.
- **Grant and CSR program reporting**: implementing partners upload utilization certificates and beneficiary data.
- **Facility and lease management**: utility bills from every site for energy and water dashboards.

## 6. Pricing hypothesis

There are no supplier fees. Buyers pay a platform fee by number of active vendors. AI usage is included up to a document allowance.

| Tier | Price (indicative) | Includes |
|---|---|---|
| Starter | $6k/yr | up to 100 active vendors, 2 schedules, 2,000 documents/yr |
| Growth | $24k/yr | up to 1,000 vendors, unlimited schedules, SSO, 20k documents/yr |
| Enterprise | from $60k/yr | SCIM, custom retention, dedicated environment, assurance workflows |
| Partner (consultancies) | per client org | white-label portal, multi-client console |

Unit economics: on Claude Opus 5.5 ($4 / $20 per M tokens), a 1–3 page bill costs roughly **$0.02–0.06** to extract. Even at 20k documents a year that is well under 5% of a Growth contract. Simple documents can be routed to smaller models later.

## 7. Risks

- **Rating incumbents bundle data collection.** Counter with buyer-defined frameworks, zero supplier fees, and interoperability (accept EcoVadis/CDP outputs as evidence).
- **Regulation softens** (Omnibus, voluntary BRSR value chain). Counter by keeping the product generic: performance, risk, CBAM and portfolio monitoring don't depend on CSRD.
- **Trust in AI extraction.** Counter with confidence plus verbatim evidence on every field, a human review queue, and tiered verification (see README).
- **Data residency and security reviews for enterprise.** Counter with per-region deployments, SSO/SCIM, audit log, and retention controls from day one.

## Sources

- [MarketsandMarkets — ESG reporting software market](https://www.marketsandmarkets.com/Market-Reports/esg-reporting-software-market-173110129.html)
- [Mordor Intelligence — ESG analytics & benchmarking platform market](https://www.mordorintelligence.com/industry-reports/esg-analytics-and-benchmarking-platform-market)
- [Research and Markets — ESG & human capital disclosure platform market](https://www.researchandmarkets.com/reports/6260442/esg-human-capital-disclosure-platform-market)
- [Market Intelo — Supplier ESG monitoring platform market](https://marketintelo.com/report/supplier-esg-monitoring-platform-market)
- [Market Intelo — Supplier performance management market](https://marketintelo.com/report/supplier-performance-management-market)
- [MarketResearch.com / Mordor — Vendor management software](https://www.marketresearch.com/Mordor-Intelligence-LLP-v4018/Vendor-Management-Software-Share-Trends-42574372)
- [Vendr — EcoVadis pricing](https://www.vendr.com/marketplace/ecovadis)
- [Capterra — IntegrityNext](https://www.capterra.com/p/162944/IntegrityNext/)
- [European Commission — value-chain cap feedback, May 2026](https://finance.ec.europa.eu/news/feedback-sustainability-reporting-standards-additional-explanatory-information-regarding-value-chain-2026-05-06_en)
- [Linklaters — CSRD and your supply chain](https://sustainablefutures.linklaters.com/post/102nrnz/eu-csrd-and-your-supply-chain-what-you-can-and-cannot-ask-for)
- [Morrison Foerster — revised ESRS](https://www.mofo.com/resources/insights/260513-european-commission-proposes-revised-esrs)
- [KPMG India — BRSR reporting trends, Feb 2026](https://assets.kpmg.com/content/dam/kpmgsites/in/pdf/2026/02/chapter-1-emerging-trends-in-brsr-reporting-by-listed-companies.pdf.coredownload.pdf)
- [Mongabay India — BRSR value-chain definitions](https://india.mongabay.com/2025/04/latest-esg-reporting-rules-redefine-key-suppliers-and-customers-of-listed-companies/amp/)
- [BSI — CBAM 2026/2027 transition](https://www.bsigroup.com/en-GB/insights-and-media/insights/blogs/preparing-for-eu-cbam-the-20262027-transition-explained)
- [EY — CBAM Omnibus Regulation adopted](https://www.ey.com/en_gl/technical/tax-alerts/eu-adopts-cbam-omnibus-regulation)
- [Linklaters — CBAM simplification](https://sustainablefutures.linklaters.com/post/102lrbo/eu-cbam-simplification-what-has-changed-for-importers)
