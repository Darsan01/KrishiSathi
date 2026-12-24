# Smart recommendation engine — design

## Principle

Deterministic, traceable rules for anything safety-relevant; AI only to
explain and personalise, never to invent scientific facts, thresholds or
dosages. Every recommendation is linked to actual evidence the farmer can
inspect.

## Inputs

IoT measurements (with freshness and simulated/live labelling), historical
sensor data, soil laboratory results, crop suitability assessments,
weather (forecast vs observed kept distinct), leaf screening results with
confidence and model version, farming/task history, and verified
agricultural rules from the crop profiles.

## Example rules (thresholds come from sourced profiles, not code folklore)

1. **Soil moisture:** calibrated reading below the crop profile's
   configured threshold → suggest checking soil and considering
   irrigation; show reading, threshold source, timestamp, sensor and
   calibration limitations. Simulated readings produce simulated-labelled
   recommendations only.
2. **Soil pH:** laboratory pH outside the profile range (tea 4.5–5.5) →
   explain the condition and recommend expert/laboratory interpretation.
   Sensor-estimated pH triggers a "verify with lab test" recommendation,
   not a treatment.
3. **Leaf screening:** low-confidence or unknown prediction → retake a
   clearer photo and seek expert verification; no disease claim.
4. **Weather risk:** prolonged high humidity + rain → monitoring alert for
   conditions favourable to fungal disease, explicitly not a confirmed
   disease prediction.
5. **Drainage:** poor drainage recorded for a tea plot → drainage
   assessment task, citing the profile source.
6. **Missing data:** stale/offline device or missing soil parameters →
   recommendation to restore connectivity or complete a soil test, with
   the data gap stated.

## Recommendation record

ID, farm/plot, source measurements, rule/model version, reason,
confidence, source references, creation time, expiry/review date, user
response (accept / dismiss / save / complete / ask for explanation) and
completion status. History is kept; recommendations are never silently
rewritten when inputs change — a new one supersedes with its own evidence.

## Guardrails

No automated irrigation, fertilisation or chemical application without
explicit user configuration, permission and hardware safety controls.
No pesticide dosages. Costly changes require uncertainty to be explained.
All farmer-facing text via i18n keys (en/ne/hi).

## Status

Rule-based recommendations are implemented in the backend from soil and
telemetry data (backend agent owns that code); this document is the
research/design contract it follows. RAG/LLM explanation is design-only
until a model/provider is connected — see `rag-assistant-design.md`.
