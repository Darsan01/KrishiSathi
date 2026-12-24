# Soil suitability research and scoring rationale

## Purpose

Help a farmer understand whether a plot is suitable for tea (first
profile), which factors help or limit, what is unknown, and what to test
next — without pretending a few sensor readings prove soil fertility.

## Sources (priority order)

1. National Tea and Coffee Development Board Nepal, incl. *Analysis of
   Habitat Suitability of Orthodox Tea (Camellia spp.) in Nepal* (2018) —
   elevation, slope, aspect, temperature, precipitation, land cover.
2. Nepal Agricultural Research Council (NARC); Agriculture and Forestry
   University Nepal.
3. FAO Framework for Land Evaluation (suitability classes S1/S2/S3/N
   inspiration) and FAO EcoCrop tea requirements.
4. Peer-reviewed research, e.g. *Frontiers in Agronomy* systematic review
   on criteria for land suitability assessment for tea cultivation (2026):
   highly suitable = pH 4.5–5.5, well-drained nutrient-rich loamy soil,
   elevation 1000–2500 m, slope 5–20°, rainfall 1200–2500 mm, mean
   temperature 18–25 °C, humidity 70–80%.

Nepal applicability check: the review's elevation band describes quality
hill tea, but Nepal also grows CTC tea in the low Terai (Jhapa) and
orthodox tea roughly 914–2134 m (3000–7000 ft). Elevation is therefore a
context/quality factor in `datasets/crop-profiles/tea.json`, never a hard
exclusion. Thresholds from other countries are only adopted where they
agree with Nepal references (e.g. pH 4.5–5.5 appears in both).

## Parameters and measurement sources

Physical (sand/silt/clay, texture, depth, drainage, water retention),
chemical (pH, organic matter/carbon, N, P, K, EC, salinity,
micronutrients where lab data exists) and environmental (soil moisture
and temperature, rainfall, air temperature, elevation, slope, aspect,
water availability). Every value is classified by source: laboratory
analysis, physical IoT sensor, farmer-entered, GIS/environmental dataset,
or derived estimate — and displayed as such. Low-cost pH/EC/NPK probes
are estimates requiring lab validation; they are never mixed silently
with laboratory results. OCR-extracted lab values stay unverified until
a human confirms them.

## Scoring rationale

- Transparent weighted multi-criteria scoring per crop profile
  (`datasets/crop-profiles/*.json`); each parameter scores individually
  and is reported as favourable, limiting or missing.
- Classification: suitable / conditionally suitable / unsuitable /
  insufficient data (FAO-inspired; mapping to S1/S2/S3/N can be shown in
  reports). Suitability is not a guarantee of production or profit.
- **Weights are experimental**, not expert-approved. They are labelled as
  such in the profile, must be sensitivity-tested, and should be reviewed
  with NARC/NTCDB experts. Every assessment stores the profile version,
  inputs, sources, date and confidence so results are reproducible and
  never overwritten by newer assessments.
- Confidence comes from data completeness and source quality (lab >
  calibrated sensor > farmer entry > GIS estimate). Fewer than 3 assessed
  parameters, or missing pH + drainage together, returns
  `insufficient_data` with the missing items listed.
- Coffee has a preliminary sourced profile; cardamom, ginger, maize,
  rice and vegetables remain `needs_verification` with no invented
  thresholds, so comparison returns `insufficient_data` for them until
  profiles are researched and reviewed.

## Uncertainty and farmer-facing language

Assessments always show: overall class, per-parameter results, positive
and limiting factors, missing information, confidence, data sources,
assessment date, and recommended additional tests — including accredited
laboratory analysis for essential properties before planting decisions.
IoT data alone cannot establish long-term fertility or suitability, and
the UI must say so in the farmer's language (en/ne/hi keys, reviewed
translations for safety-relevant text).
