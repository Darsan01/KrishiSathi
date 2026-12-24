# KrishiSathi — Advanced Agricultural Intelligence Enhancements

Status: **Partial / experimental until parent integration verification.**
This document records the research basis, architecture, safety limits and
provider configuration for six enhancement modules. It does not claim live
satellite, laboratory, disease-outbreak, irrigation-control or yield-forecast
validation. Unconfigured providers must return `not_configured`; no value in
these modules may be fabricated.

## Reused existing modules

Farm/plot records and ownership/RBAC, soil samples and suitability engine,
IoT devices/telemetry/calibration, weather provider abstraction, disease
library, expert queue, harvest/finance records, analytics/exports, i18n
(en/ne/hi), audit log, PostGIS-ready production database configuration.

## 1. Satellite and GIS intelligence (Sentinel-2)

- NDVI = (B8 − B4) / (B8 + B4). B4 red (~665 nm) and B8 NIR (~842 nm) are
  10 m bands. NDVI indicates vegetation greenness/vigour only.
- NDMI = (B8 − B11) / (B8 + B11). B11 SWIR (~1610 nm) is a 20 m band, so
  NDMI is a 20 m product even if displayed on a 10 m grid; resampling does
  not create detail. NDMI indicates canopy moisture conditions only.
- Sentinel-2 MSI has 13 bands: four at 10 m, six at 20 m, three at 60 m.
  Use Level-2A surface reflectance with the Scene Classification Layer to
  mask cloud, cloud shadow and cirrus; always store observation date,
  scene/product identifier, cloud percentage, valid-pixel percentage,
  spatial resolution and provider.
- Small tea plots may contain few pure 10 m/20 m pixels and mixed edge
  pixels (paths, shade trees, neighbouring land). Report pixel count and
  valid-pixel fraction; suppress or flag statistics from too few pixels.
- Vegetation indices are **not** confirmed disease, pest, nutrient or soil
  diagnoses. A change is a prompt to inspect the plot or seek expert advice.
- Architecture: plot boundary polygon (GeoJSON, WGS84) → provider adapter
  (Copernicus Data Space / Sentinel Hub Statistical API for aggregated
  statistics, Process API only if raster imagery is required) → observation
  records (date, NDVI/NDMI mean/median/min/max, cloud %, valid %, source)
  → trend/comparison/export. Cache observations; never re-query silently
  with different geometry or masking and present it as the same series.

### Provider configuration (optional, off by default)

1. Register at Copernicus Data Space Ecosystem (dataspace.copernicus.eu).
2. In the Sentinel Hub dashboard: User Settings → OAuth clients → Create
   (server-side client; secret shown once).
3. Set server-only environment variables (never in web/mobile bundles):
   `COPERNICUS_CLIENT_ID`, `COPERNICUS_CLIENT_SECRET`.
4. Token endpoint:
   `https://identity.dataspace.copernicus.eu/auth/realms/CDSE/protocol/openid-connect/token`
   (OAuth2 client-credentials).
5. Without credentials the API returns `not_configured` and the UI shows
   that state. Respect provider quotas/licence and attribution.

## 2. Soil laboratory integration

- Every soil value carries a measurement source: `laboratory`,
  `sensor_estimated`, `manual_entry`, `simulated` or `document_extracted`
  (unconfirmed until a user confirms each extracted value).
- Laboratory records store lab name/identifier, sampling date, location,
  depth, method if stated, report file reference and parameter values with
  units. Historical comparison is lab-to-lab; IoT comparison is shown
  side-by-side, never merged into one series.
- Why separation matters: accredited labs chemically extract plant-available
  nutrients (e.g. Mehlich-3/Bray-type extractants) and quantify them with
  calibrated instruments. Low-cost in-ground NPK probes generally infer
  values indirectly (often from bulk EC/moisture) and drift with salinity,
  clay, temperature and contact quality; they are trend indicators, not
  laboratory replacements and not a basis for fertiliser dosing.
- Document extraction (OCR/PDF parsing) is optional and assistive only:
  extracted values stay `document_extracted` + unconfirmed until the farmer
  or expert reviews them against the report.
- Interpretation reuses the existing source-cited suitability thresholds;
  no new threshold is introduced without a cited reference.

## 3. Tea disease early warning (environmental risk, not diagnosis)

Explainable, configurable risk monitoring from leaf wetness, temperature,
relative humidity, rainfall and sensor history. Output: risk level,
supporting measurements, explanation, data completeness and a
monitor/seek-expert recommendation. A warning is never a confirmed
outbreak, and no pesticide dosage is generated.

Research basis (blister blight, *Exobasidium vexans* — not currently a
class in the leaf-screening model):

- Relative humidity above ~80% is reported essential for basidiospore
  formation/ejection/germination, with maximum penetration around 90% and
  leaf wetness identified as the most important factor (North Bengal
  University study, 5 years of hill/plain estate data; RH correlation with
  incidence 0.72 in hills).
- Field ecology in Japan found a favourable daily-average temperature range
  of 15–22 °C, with long high-humidity/low-sunlight duration before
  outbreaks the key trigger; only very young leaves are invaded.
- Sri Lanka epidemiology work likewise identifies spore supply and leaf-
  wetness duration as the two major factors, with spore liberation strongly
  humidity-driven.

These are literature-reported favourable conditions from specific regions,
not universal Nepal thresholds. Risk-model parameters must be configurable,
labelled with their source, and locally validated with expert-confirmed
incidence before any operational claim. Missing/stale sensors reduce data
completeness and must lower confidence, not silently default to "low risk".

## 4. Smart irrigation (recommendation-only by default)

- Records: irrigation events, water use, schedules, soil-moisture trends,
  plot-level monitoring, recommendation with reasons and data completeness.
- Scheduling basis: FAO-56 crop evapotranspiration ETc = Kc × ET0 and
  root-zone available water (TAW = 1000 × (θFC − θWP) × root depth;
  readily available water RAW = p × TAW). A soil-moisture percentage alone
  is meaningless without field capacity, wilting point, root depth, soil
  texture and sensor calibration for that plot — so no universal
  "irrigate below X%" rule is hard-coded.
- Tea-specific studies (e.g. drip wetting-front work in China's Yangtze
  region) show emitter flow/spacing and initial moisture control wetting
  depth; transfer to Nepal hill tea requires local field validation.
- ESP32 relay control is an optional interface only. Automatic control
  requires, before enablement: explicit user authorisation, manual
  override, maximum run-time/volume limits, sensor-failure protection
  (fail closed), emergency shutdown and device status confirmation.
  No physical relay/pump has been tested; never claim otherwise.

## 5. Harvest and yield analytics

- Plot-level yield history, seasonal comparison, quality records, labour /
  fertiliser / other costs, revenue and profitability from existing
  harvest + finance records, with currency and period explicit.
- Yield forecasting only when enough verified historical data exists
  (multiple seasons, consistent plot area and quality grading); until
  then the module reports descriptive analytics and says forecasting is
  not available. No invented predictions.

## 6. Farm management GIS

- GPS plot boundaries (GeoJSON), geodesic area calculation, plot
  comparison, soil/suitability overlays, optional satellite layers.
- Elevation/slope/aspect, if added, come from a named DEM with stated
  resolution and date. Reference option: Copernicus DEM GLO-30 — 30 m
  digital *surface* model (includes canopy/buildings), TanDEM-X based,
  absolute vertical accuracy <4 m (90% linear error), EGM2008 heights.
  At 30 m it describes hillsides, not terraces/ditches; slope/aspect are
  derived estimates, never measured soil values.
- Every geographical value displays source, resolution and date.

## Safety limits (all modules)

1. Simulated data stays labelled simulated; sensor-estimated, laboratory,
   satellite-derived and document-extracted values are never conflated.
2. No confirmed diagnosis/outbreak/yield claim from indices, risk scores
   or the screening model; expert verification path always shown.
3. No pesticide or fertiliser dosage generation.
4. Role-based permissions and farm ownership enforced server-side; provider
   credentials server-only.
5. Unavailable provider → `not_configured`, never fabricated data.

## Implemented vs not configured

Implemented in this enhancement round (Partial until parent verifies):
backend foundations for laboratory records, GIS boundaries/area, satellite
observation records with provider abstraction, disease-risk calculation,
irrigation records/recommendations and yield analytics, with tests, plus
web/mobile surfaces where delivered by sibling agents.

Not configured / not validated: live Copernicus credentials and imagery,
DEM provider, laboratory document extraction accuracy, Nepal disease-risk
validation, physical irrigation relay/pump, yield forecasting data.

## Sources

- Copernicus Sentinel-2 MSI band/resolution specification:
  https://s2.pages.eopf.copernicus.eu/msi/s2msi/vf1-prep/PDFS_ADFS/index.html
- NDVI/NDMI band formulas and SCL cloud masking:
  https://www.bishalnneupane.com.np/blog/vegetation-indices-ndvi-ndwi-savi-sentinel-2.html
- Copernicus Data Space / Sentinel Hub Statistical API and OAuth clients:
  https://documentation.dataspace.copernicus.eu/notebook-samples/sentinelhub/getting_started/introduction_to_SH_APIs.html
  https://documentation.dataspace.copernicus.eu/notebook-samples/sentinelhub/workshops/2025/BIDs_2025_Intro_to_StatAPI.html
- Copernicus DEM GLO-30 specifications:
  https://dataspace.copernicus.eu/explore-data/data-collections/copernicus-contributing-missions/collections-description/COP-DEM
- Blister blight environmental conditions (North Bengal University):
  https://ir.nbu.ac.in/server/api/core/bitstreams/b0c8bec4-0829-4a18-91cb-36ced8952b26/content
- Blister blight ecology, Japan (15–22 °C, humidity duration):
  https://www.jstage.jst.go.jp/article/cha1953/1956/8/1956_8_21/_article/-char/en
- Blister blight epidemiology, Sri Lanka (leaf wetness, humidity):
  https://dl-tri.nsf.gov.lk/tri/api/core/bitstreams/ed8e87bc-45f6-4dff-87a9-1de116374c72/content
- Soil lab extraction vs low-cost NPK probe estimation:
  https://foxygardens.org/guides/optical-soil-npk-sensor-accuracy-review/
- FAO-56 irrigation scheduling (ETc, TAW/RAW):
  https://umn-digitalag.com/news/irrigation-scheduling-fao-56
  http://www.fao.org/4/w3094e/w3094e06.htm
- Tea drip irrigation wetting-front study (Yangtze region, Agronomy 2026):
  https://mdpi-res.com/d_attachment/agronomy/agronomy-16-01089/article_deploy/agronomy-16-01089.pdf
