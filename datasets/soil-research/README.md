# Soil research data

Source material behind the crop suitability profiles in
`../crop-profiles/` and the methodology in
`../../docs/ai-research/soil-suitability-research.md`.

## Tea thresholds used (with sources)

| Parameter | Reference range | Source |
|---|---|---|
| Soil pH | 4.5–5.5 highly suitable | Frontiers in Agronomy systematic review on tea land-suitability criteria (2026); consistent with FAO EcoCrop optimal pH 4.5–5.5 (secondary reporting) |
| Annual rainfall | 1200–2500 mm highly suitable (FAO EcoCrop optimal 1400–2000 mm) | Frontiers in Agronomy review (2026); FAO EcoCrop via secondary literature |
| Mean annual temperature | 18–25 °C highly suitable | Frontiers in Agronomy review (2026) |
| Slope | 5–20° highly suitable | Frontiers in Agronomy review (2026) |
| Elevation (Nepal) | Orthodox quality ~3000–7000 ft (914–2134 m); CTC in low Terai | Nepal tea references / National Tea and Coffee Development Board context |
| Drainage | Well-drained required; waterlogging limiting | FAO/PROSEA summaries; Nepal cultivation references |
| Texture | Clay loam / loamy clay / sandy clay loam favourable; sand poor | Dengiz et al. via Frontiers in Agronomy review (2026) |
| Soil depth | Deep; ~1 m cited in Nepal references, deeper in PROSEA summaries | Nepal tea references; PROSEA via secondary literature |

## Coffee thresholds used

Soil pH 6.0–6.5, rainfall 1500–2000 mm/yr, altitude 800–1600 m
(best 900–1100 m), temperature 15–24 °C — Nepal organic coffee farming
feasibility survey form (coffeenepal.org.np). Preliminary; needs expert
review before advisory use.

## Priority sources still to consult directly

- National Tea and Coffee Development Board Nepal — https://www.teacoffee.gov.np/
  including *Analysis of Habitat Suitability of Orthodox Tea (Camellia
  spp.) in Nepal* (2018):
  https://www.teacoffee.gov.np/storage/files/pdf-1578466612.pdf
  (elevation, slope, aspect, temperature, precipitation, land cover).
- Nepal Agricultural Research Council (NARC) soil and tea publications.
- Agriculture and Forestry University Nepal research.
- FAO Framework for Land Evaluation:
  https://www.fao.org/land-water/land/land-governance-and-planning/land-resources-planning-toolbox/detail/framework-for-land-evaluation-(fle)/en
- Peer-reviewed tea agronomy and soil science; ICAR tea research.

## Rules

- No threshold without a recorded source, publication date and
  applicability (crop, variety, region).
- IoT sensor values (especially low-cost pH/EC/NPK probes) are estimates,
  never laboratory-grade; essential properties need accredited lab tests.
- Weights in the profiles are experimental until expert-approved and
  sensitivity-tested; assessments record the profile version used.
- Other crops (cardamom, ginger, maize, rice, vegetables) stay
  `needs_verification` — no invented numbers.
