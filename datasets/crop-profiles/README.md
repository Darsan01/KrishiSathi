# Crop suitability profiles

Configurable, source-cited profiles consumed by the backend suitability
engine (the backend agent owns the scoring API; these files are the
research data behind it).

- `tea.json` — first profile. Sourced thresholds: soil pH 4.5–5.5,
  rainfall 1200–2500 mm/yr, mean temperature 18–25 °C, drainage, texture,
  depth, slope, and Nepal elevation context (orthodox quality roughly
  914–2134 m; Terai CTC grows far lower, so elevation never hard-excludes).
- `coffee.json` — preliminary sourced profile (pH 6.0–6.5, rainfall
  1500–2000 mm, altitude 800–1600 m, temperature 15–24 °C) from a Nepal
  coffee feasibility survey. Needs expert review.
- `other-crops.json` — cardamom, ginger, maize, rice, vegetables listed as
  `needs_verification` with **no invented numbers**. The engine must
  return `insufficient_data` for them until profiles are sourced.

Rules: every threshold carries its source; weights are experimental until
expert-approved (NARC / National Tea and Coffee Development Board) and
sensitivity-tested; every assessment records the profile version used;
administrators may update profiles only with supporting references and an
audit trail. See `docs/ai-research/soil-suitability-research.md`.
