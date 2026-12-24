# CN7000 dissertation — outline & evidence pack (Phase 8)

**Academic integrity boundary:** this file is an outline and evidence
structure only. The dissertation itself — analysis, argument, reflection and
writing — is the student's own academic work, following UEL's academic
integrity and permitted-AI-use policies and the official CN7000 brief.
No chapter text, results, feedback or references are fabricated here.
Confirm word limit, structure, referencing style, ethics and deadlines from
the current module handbook/supervisor; anything not confirmed is marked
"to confirm", never guessed.

Programme: MSc Computer Science, University of East London.
Module: CN7000 2627 (T2) Mental Wealth; Professional Life (Dissertation).
Proposed title: *Design, Development and Evaluation of an AI and IoT-Based
Smart Farming Ecosystem for Tea Cultivation in Nepal.*

## Research framing (to refine with supervisor)

- Aim: design, develop and evaluate a cross-platform decision-support system
  combining AI leaf screening, IoT monitoring and evidence-based soil
  suitability for tea farmers in Nepal.
- RQ1 integration architecture; RQ2 leaf-model effectiveness on verified
  data; RQ3 combining IoT + documented parameters for suitability; RQ4
  usefulness/explainability for farmers. Drop or rescope any RQ the collected
  evidence cannot answer (e.g. RQ2 needs a trained, evaluated model; RQ4
  needs approved participant research).

## Chapter outline

1. **Introduction** — smart agriculture, Nepal tea context (Ilam/Jhapa/
   Panchthar/Dhankuta), problem, aim/objectives/RQs, scope, contribution map.
2. **Literature review** — precision agriculture; plant-disease CV
   (transfer learning, EfficientNet/MobileNet, dataset geography limits);
   IoT soil sensing + MQTT/LoRaWAN; FAO land evaluation + tea soil science;
   RAG/explainable decision support; comparison table; evidenced research gap
   (do not claim no similar system exists).
3. **Methodology** — justify Design Science Research (artefact + evaluation),
   data/dataset methods, testing strategy, ethics, limitations.
4. **System analysis & design** — requirements, roles/use cases, architecture,
   ERD, API, IoT and AI inference design, security — as actually implemented.
5. **Implementation** — web/mobile/backend/IoT firmware/simulator/soil engine/
   i18n/offline; screenshots and small code excerpts only where they add value.
6. **Testing & evaluation** — evidence only: automated test results, soil
   engine worked examples, simulated-telemetry integration (labelled),
   model metrics **only if** trained/evaluated on held-out data, usability
   **only if** ethics-approved. State missing evaluations as limitations.
7. **Discussion** — objectives achieved/partial/not, comparison with
   literature, honest limits (no physical pilot, no Nepal model validation
   yet, translation review pending).
8. **Conclusion & future work** — contribution, limitations, Nepal dataset,
   physical deployment, LoRaWAN, expert validation.

Plus, per brief (to confirm): poster, presentation + demo script with
fallback recording, viva preparation, project-management/reflection section.

## Evidence register (fill from the real repo; do not invent)

| ID | Area | Evidence | Location | Chapter | Status |
|---|---|---|---|---|---|
| E-01 | Prototype audit | Screen/function inventory | `docs/architecture/phase1-audit-and-migration.md` | 4 | Exists |
| E-02 | Architecture | Component/data-flow design | `docs/architecture/system-architecture.md` | 4 | Exists |
| E-03 | Backend | API tests output | test report (run + paste) | 5–6 | To run/record |
| E-04 | Web/mobile | Screenshots of running local app | capture yourself | 5 | To capture |
| E-05 | Soil engine | Worked assessments + sources | `datasets/soil-research/`, API responses | 5–6 | To record |
| E-06 | IoT | Simulator dashboard (labelled simulated) | screenshots + logs | 5–6 | To capture |
| E-07 | AI model | Metrics/confusion matrix | `services/ml-service/` | 6 | **Not available — no model trained yet** |
| E-08 | Security | Threat model + permission tests | `docs/security/` | 4, 6 | Partial |
| E-09 | i18n | Completeness check output | `npm run i18n:check` | 6 | To run/record |
| E-10 | Traceability | Requirement → status map | `docs/REQUIREMENTS_TRACEABILITY.md` | 4, 6–7 | Exists |

## Ethics & referencing checklist

- [ ] Official CN7000 requirements verified (structure, words, style, dates)
- [ ] Ethics approval obtained **before** any participant research; consent,
      participant information, withdrawal, farm-location/photo privacy
- [ ] Every reference verified (author, year, title, venue, DOI/URL);
      primary sources preferred (NARC, National Tea & Coffee Development
      Board, FAO, peer-reviewed work); no invented citations
- [ ] AI-use declaration per UEL policy; simulated vs physical evidence
      labelled throughout
