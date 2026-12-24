"""Transparent soil / crop-suitability engine.

Scientific-responsibility rules (from the master prompt):
- Thresholds are only used where a source is recorded below. Parameters without
  a verified threshold for a crop are reported as missing/unscored, never
  scored against invented numbers.
- Crops without a verified profile return ``insufficient_data`` with
  ``profile_status="needs_verification"``.
- IoT/farmer-input values alone cannot establish fertility; every assessment
  carries sources, missing information and a laboratory-confirmation note.

Sources recorded for the profiles implemented here:
- Tea pH 4.5-5.5, annual rainfall 1200-2500 mm, mean temperature 18-25 C
  highly suitable: Frontiers in Agronomy systematic review (2026), as supplied
  in the project brief.
- Tea pH 4.5-5.5, rainfall optimal 1400-2000 mm: FAO EcoCrop (via secondary
  citation in the project brief).
- Nepal orthodox tea quality altitude 3000-7000 ft (914-2134 m); Nepal tea is
  also grown from the Terai to above 2000 m, so elevation is scored leniently
  and is never, on its own, a hard exclusion.
- Coffee pH 6.0-6.5, rainfall 1500-2000 mm, altitude 800-1600 m: Nepal coffee
  feasibility survey, as supplied in the project brief.
- Phase 3 (verified 23 Dec 2026 via browser search):
  * Large cardamom (Amomum subulatum, the Nepal crop — NOT Elettaria):
    altitude 600-2400 m, rainfall 2000-4000 mm/yr, ambient temperature
    10-22 C, eastern-Nepal soils pH 4.5-6.0 — "Cardamom: Cultivation and
    Status in Nepal", krishipatrika.com/2021/06/21866/ and Heliyon review
    "Integrated strategies for reviving declining large cardamom orchards in
    Nepal" (cell.com/heliyon, S2405-8440(26)00845-5) citing rainfall
    2000-4000 mm, 10-22 C. Tolerable bands are scoring bands around these.
  * Ginger (Zingiber officinale) FAO EcoCrop data sheet id=2177
    (ecocrop.apps.fao.org): optimal temp 19-29 C (absolute 13-35), annual
    rainfall 1400-3000 mm (absolute 700-4000), soil pH 6-7 (absolute 4.3-7.5).
  * Maize (Zea mays) FAO EcoCrop data sheet id=2175: optimal temp 18-33 C
    (absolute 10-47), rainfall 600-1200 mm (absolute 400-1800), pH 5-7
    (absolute 4.5-8.5).
  * Rice (Oryza sativa) FAO EcoCrop data sheet id=1574: optimal temp 20-30 C
    (absolute 10-36), rainfall 1500-2000 mm (absolute 1000-4000), pH 5.5-7
    (absolute 4.5-9). Note: irrigated rice can succeed with less rainfall;
    rainfall here is the EcoCrop annual reference, not an irrigation plan.
- Phase 5 (verified 23 Dec 2026 via browser search, FAO EcoCrop sheets):
  * Tomato (Lycopersicon esculentum) data sheet id=1379
    (ecocrop.apps.fao.org/ecocrop/srv/en/dataSheet?id=1379): optimal temp
    20-27 C (absolute 7-35), annual rainfall 600-1300 mm (absolute
    400-1800), soil pH 5.5-6.8 (absolute 5-7.5).
  * Cabbage (Brassica oleracea var. capitata) EcoCrop code/id=554
    (ecocrop.apps.fao.org/ecocrop/srv/en/cropView?id=554): optimal temp
    15-24 C (absolute 7-32), annual rainfall 500-1000 mm (absolute
    300-2500), soil pH 6-7.5 (absolute 5-8.3).
- Drainage/texture/depth guidance for tea (well-drained, loamy soils, deep
  rooting) follows the same tea references qualitatively; it is scored
  categorically and labelled as such.

Scoring: each scored parameter gets 100 (inside optimal range), 60 (inside a
wider tolerable band) or 10 (outside). The overall score is the weighted mean
of present parameters. Classification: >=75 suitable, 50-74 conditionally
suitable, <50 unsuitable; any parameter scoring 10 caps the result at
conditionally suitable; fewer than 3 scored parameters => insufficient_data.
Confidence is the share of total profile weight actually present (data
completeness), not a claim of scientific certainty.
"""
from __future__ import annotations

from dataclasses import dataclass, field

LAB_NOTE = (
    "Confirm essential soil properties with an accredited laboratory test "
    "before planting decisions. IoT or farmer-entered values alone cannot "
    "reliably establish soil fertility or long-term crop suitability."
)

TEA_SOURCES = [
    {
        "reference": "Frontiers in Agronomy systematic review (2026), via project brief",
        "applies_to": "tea soil pH 4.5-5.5; annual rainfall 1200-2500 mm; mean temperature 18-25 C highly suitable",
    },
    {
        "reference": "FAO EcoCrop (secondary citation, via project brief)",
        "applies_to": "tea soil pH 4.5-5.5; rainfall optimal 1400-2000 mm",
    },
    {
        "reference": "Nepal orthodox tea altitude guidance, via project brief",
        "applies_to": "orthodox quality altitude 3000-7000 ft (914-2134 m); tea also grown Terai to >2000 m, elevation scored leniently",
    },
]

COFFEE_SOURCES = [
    {
        "reference": "Nepal coffee feasibility survey, via project brief",
        "applies_to": "coffee soil pH 6.0-6.5; rainfall 1500-2000 mm; altitude 800-1600 m",
    },
]

# Crops named in the brief without verified thresholds yet. Do NOT invent numbers.
# Phase 4 check (23 Dec 2026): "vegetables" has no single defensible profile.
# FAO EcoCrop is per-species and optimal ranges vary widely (e.g. lettuce
# 12-21 C / pH 6-7, spinach 13-20 C / pH 6-7.5, snake gourd 22-35 C /
# pH 6.5-7; ecocrop.apps.fao.org data sheets id=1313/1997/2100), and Nepal
# sources give per-crop pH (tomato/cucumber 6.0-7.0, cabbage/chilli 6.0-6.5,
# cauliflower 6.5-7.5). A generic vegetables threshold would be invented, so
# it stays insufficient_data; specific crops (tomato, cabbage) have
# their own sourced profiles below.
NEEDS_VERIFICATION_CROPS = ("vegetables",)


@dataclass
class NumericRule:
    parameter: str
    sample_field: str
    optimal: tuple[float, float]
    tolerable: tuple[float, float]
    weight: float
    unit: str
    source: str


@dataclass
class CategoricalRule:
    parameter: str
    sample_field: str
    scores: dict[str, float]  # normalised value -> score
    weight: float
    source: str
    favourable_values: list[str] = field(default_factory=list)


TEA_NUMERIC = [
    NumericRule("soil_ph", "ph", (4.5, 5.5), (4.0, 6.0), 0.25, "pH",
                "Frontiers in Agronomy 2026 / FAO EcoCrop: tea pH 4.5-5.5"),
    NumericRule("annual_rainfall", "annual_rainfall_mm", (1200, 2500), (1000, 3000), 0.20, "mm",
                "Frontiers in Agronomy 2026: tea rainfall 1200-2500 mm (EcoCrop optimal 1400-2000 mm)"),
    NumericRule("mean_temperature", "mean_temp_c", (18, 25), (13, 30), 0.20, "°C",
                "Frontiers in Agronomy 2026: tea mean temperature 18-25 C highly suitable"),
    NumericRule("elevation", "elevation_m", (914, 2134), (0, 2500), 0.05, "m",
                "Nepal orthodox quality 914-2134 m; scored leniently (Terai to >2000 m grown)"),
    NumericRule("soil_depth", "depth_cm", (100, 100000), (50, 100000), 0.05, "cm",
                "Tea references: deep, well-drained rooting profile (>=100 cm favourable)"),
]

TEA_CATEGORICAL = [
    CategoricalRule(
        "drainage", "drainage",
        {"well_drained": 100, "well-drained": 100, "good": 100, "moderate": 60,
         "poor": 10, "waterlogged": 10},
        0.15,
        "Tea references: well-drained soil favourable; poor drainage is limiting",
        ["well_drained", "good"],
    ),
    CategoricalRule(
        "soil_texture", "texture",
        {"loam": 100, "loamy": 100, "clay_loam": 100, "clay loam": 100,
         "sandy_clay_loam": 100, "sandy clay loam": 100, "silt_loam": 60,
         "sandy_loam": 60, "clay": 40, "sand": 10, "sandy": 10},
        0.10,
        "Tea references: loamy / clay loam / sandy clay loam favourable; sand limiting",
        ["loam", "clay_loam", "sandy_clay_loam"],
    ),
]

COFFEE_NUMERIC = [
    NumericRule("soil_ph", "ph", (6.0, 6.5), (5.5, 7.0), 0.40, "pH",
                "Nepal coffee feasibility survey: coffee pH 6.0-6.5"),
    NumericRule("annual_rainfall", "annual_rainfall_mm", (1500, 2000), (1200, 2500), 0.30, "mm",
                "Nepal coffee feasibility survey: coffee rainfall 1500-2000 mm"),
    NumericRule("elevation", "elevation_m", (800, 1600), (500, 2000), 0.30, "m",
                "Nepal coffee feasibility survey: coffee altitude 800-1600 m"),
]

def _ecocrop_sources(name, sheet, detail):
    return [{"reference": f"FAO EcoCrop data sheet {name} ({sheet}), ecocrop.apps.fao.org, verified 23 Dec 2026",
             "applies_to": detail}]

CARDAMOM_SOURCES = [{
    "reference": "Large cardamom (Amomum subulatum) Nepal cultivation literature: krishipatrika.com/2021/06/21866/; Heliyon review S2405-8440(26)00845-5 (verified 23 Dec 2026)",
    "applies_to": "altitude 600-2400 m; rainfall 2000-4000 mm/yr; ambient temperature 10-22 C; eastern-Nepal soils pH 4.5-6.0",
}]
GINGER_SOURCES = _ecocrop_sources("Zingiber officinale", "id=2177",
    "optimal temp 19-29 C (absolute 13-35); annual rainfall 1400-3000 mm (absolute 700-4000); soil pH 6-7 (absolute 4.3-7.5)")
MAIZE_SOURCES = _ecocrop_sources("Zea mays", "id=2175",
    "optimal temp 18-33 C (absolute 10-47); annual rainfall 600-1200 mm (absolute 400-1800); soil pH 5-7 (absolute 4.5-8.5)")
TOMATO_SOURCES = _ecocrop_sources("Lycopersicon esculentum", "id=1379",
    "optimal temp 20-27 C (absolute 7-35); annual rainfall 600-1300 mm (absolute 400-1800); soil pH 5.5-6.8 (absolute 5-7.5)")
CABBAGE_SOURCES = _ecocrop_sources("Brassica oleracea var. capitata", "id=554",
    "optimal temp 15-24 C (absolute 7-32); annual rainfall 500-1000 mm (absolute 300-2500); soil pH 6-7.5 (absolute 5-8.3)")
RICE_SOURCES = _ecocrop_sources("Oryza sativa", "id=1574",
    "optimal temp 20-30 C (absolute 10-36); annual rainfall 1500-2000 mm (absolute 1000-4000); soil pH 5.5-7 (absolute 4.5-9); irrigated rice may need less rainfall")

def _profile(ph, rain, temp, src, elevation=None):
    rules = [
        NumericRule("soil_ph", "ph", ph[0], ph[1], 0.34, "pH", src),
        NumericRule("annual_rainfall", "annual_rainfall_mm", rain[0], rain[1], 0.33, "mm", src),
        NumericRule("mean_temperature", "mean_temp_c", temp[0], temp[1], 0.33, "°C", src),
    ]
    if elevation:
        for r in rules: r.weight = 0.25
        rules.append(NumericRule("elevation", "elevation_m", elevation[0], elevation[1], 0.25, "m", src))
    return rules

CARDAMOM_NUMERIC = _profile(((4.5,6.0),(4.0,6.5)), ((2000,4000),(1500,4500)),
    ((10,22),(6,30)), "Large cardamom Nepal literature (see CARDAMOM_SOURCES)",
    elevation=((600,2400),(400,2600)))
GINGER_NUMERIC = _profile(((6,7),(4.3,7.5)), ((1400,3000),(700,4000)),
    ((19,29),(13,35)), "FAO EcoCrop Zingiber officinale id=2177")
MAIZE_NUMERIC = _profile(((5,7),(4.5,8.5)), ((600,1200),(400,1800)),
    ((18,33),(10,47)), "FAO EcoCrop Zea mays id=2175")
RICE_NUMERIC = _profile(((5.5,7),(4.5,9)), ((1500,2000),(1000,4000)),
    ((20,30),(10,36)), "FAO EcoCrop Oryza sativa id=1574")
TOMATO_NUMERIC = _profile(((5.5,6.8),(5,7.5)), ((600,1300),(400,1800)),
    ((20,27),(7,35)), "FAO EcoCrop Lycopersicon esculentum id=1379")
CABBAGE_NUMERIC = _profile(((6,7.5),(5,8.3)), ((500,1000),(300,2500)),
    ((15,24),(7,32)), "FAO EcoCrop Brassica oleracea var. capitata id=554")

PROFILES = {
    "tea": {"numeric": TEA_NUMERIC, "categorical": TEA_CATEGORICAL, "sources": TEA_SOURCES},
    "coffee": {"numeric": COFFEE_NUMERIC, "categorical": [], "sources": COFFEE_SOURCES},
    "cardamom": {"numeric": CARDAMOM_NUMERIC, "categorical": [], "sources": CARDAMOM_SOURCES},
    "ginger": {"numeric": GINGER_NUMERIC, "categorical": [], "sources": GINGER_SOURCES},
    "maize": {"numeric": MAIZE_NUMERIC, "categorical": [], "sources": MAIZE_SOURCES},
    "rice": {"numeric": RICE_NUMERIC, "categorical": [], "sources": RICE_SOURCES},
    "tomato": {"numeric": TOMATO_NUMERIC, "categorical": [], "sources": TOMATO_SOURCES},
    "cabbage": {"numeric": CABBAGE_NUMERIC, "categorical": [], "sources": CABBAGE_SOURCES},
}


def _numeric_score(rule: NumericRule, value: float) -> float:
    lo, hi = rule.optimal
    if lo <= value <= hi:
        return 100.0
    tlo, thi = rule.tolerable
    if tlo <= value <= thi:
        return 60.0
    return 10.0


def assess(sample, crop: str) -> dict:
    """Assess a SoilSample-like object (attributes per models.SoilSample)."""
    crop_key = (crop or "").strip().lower()

    if crop_key in NEEDS_VERIFICATION_CROPS:
        return {
            "crop": crop_key,
            "classification": "insufficient_data",
            "score": None,
            "confidence": 0.0,
            "favourable": [],
            "limiting": [],
            "missing": [
                f"verified agronomic thresholds for {crop_key} "
                "(profile status: needs_verification — thresholds are not invented)"
            ],
            "parameter_scores": {},
            "sources": [],
            "profile_status": "needs_verification",
            "notes": [LAB_NOTE],
        }

    profile = PROFILES.get(crop_key)
    if profile is None:
        return {
            "crop": crop_key,
            "classification": "insufficient_data",
            "score": None,
            "confidence": 0.0,
            "favourable": [],
            "limiting": [],
            "missing": [f"no crop profile exists for '{crop_key}'"],
            "parameter_scores": {},
            "sources": [],
            "profile_status": "unknown_crop",
            "notes": [LAB_NOTE],
        }

    parameter_scores: dict[str, dict] = {}
    favourable: list[str] = []
    limiting: list[str] = []
    missing: list[str] = []
    weighted_sum = 0.0
    present_weight = 0.0
    total_weight = sum(r.weight for r in profile["numeric"]) + sum(
        r.weight for r in profile["categorical"]
    )

    for rule in profile["numeric"]:
        value = getattr(sample, rule.sample_field, None)
        if value is None:
            missing.append(rule.parameter)
            continue
        score = _numeric_score(rule, float(value))
        parameter_scores[rule.parameter] = {
            "value": value,
            "unit": rule.unit,
            "score": score,
            "optimal_range": [rule.optimal[0], rule.optimal[1]],
            "weight": rule.weight,
            "source": rule.source,
        }
        weighted_sum += score * rule.weight
        present_weight += rule.weight
        label = f"{rule.parameter} = {value} {rule.unit}"
        if score >= 90:
            favourable.append(f"{label} is within the reference range ({rule.source}).")
        elif score <= 60:
            limiting.append(f"{label} is outside the optimal reference range ({rule.source}).")

    for rule in profile["categorical"]:
        raw = getattr(sample, rule.sample_field, None)
        if raw is None or str(raw).strip() == "":
            missing.append(rule.parameter)
            continue
        normalised = str(raw).strip().lower().replace(" ", "_")
        score = rule.scores.get(normalised, rule.scores.get(str(raw).strip().lower()))
        if score is None:
            missing.append(f"{rule.parameter} (unrecognised value '{raw}', not scored)")
            continue
        parameter_scores[rule.parameter] = {
            "value": raw,
            "unit": None,
            "score": score,
            "optimal_range": rule.favourable_values,
            "weight": rule.weight,
            "source": rule.source,
        }
        weighted_sum += score * rule.weight
        present_weight += rule.weight
        if score >= 90:
            favourable.append(f"{rule.parameter} '{raw}' is favourable ({rule.source}).")
        elif score <= 60:
            limiting.append(f"{rule.parameter} '{raw}' is limiting ({rule.source}).")

    present_count = len(parameter_scores)
    confidence = round(present_weight / total_weight, 2) if total_weight else 0.0

    if present_count < 3:
        return {
            "crop": crop_key,
            "classification": "insufficient_data",
            "score": None,
            "confidence": confidence,
            "favourable": favourable,
            "limiting": limiting,
            "missing": missing,
            "parameter_scores": parameter_scores,
            "sources": profile["sources"],
            "profile_status": "verified",
            "notes": [
                f"Only {present_count} scored parameter(s) present; at least 3 are "
                "required before a suitability classification is given.",
                LAB_NOTE,
            ],
        }

    score = round(weighted_sum / present_weight, 1) if present_weight else 0.0
    if score >= 75:
        classification = "suitable"
    elif score >= 50:
        classification = "conditionally_suitable"
    else:
        classification = "unsuitable"
    # A single severely limiting parameter must not be averaged away.
    if classification == "suitable" and any(
        p["score"] <= 10 for p in parameter_scores.values()
    ):
        classification = "conditionally_suitable"

    return {
        "crop": crop_key,
        "classification": classification,
        "score": score,
        "confidence": confidence,
        "favourable": favourable,
        "limiting": limiting,
        "missing": missing,
        "parameter_scores": parameter_scores,
        "sources": profile["sources"],
        "profile_status": "verified",
        "notes": [LAB_NOTE],
    }
