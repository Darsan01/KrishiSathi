# Agricultural knowledge assistant (RAG) — design and status

## Implementation status (honest)

**Design only in this build.** No LLM/RAG service is connected locally
(no API key, local-only run), so the assistant must not pretend to answer
from retrieved knowledge. What exists now: this design, the verified
source list, and rule-based backend recommendations
(`recommendation-engine.md`) that explain themselves from real farm data.
When an LLM provider/key or a local model is available, implement the
pipeline below behind the backend API; until then the UI shows the
assistant as unavailable/experimental rather than fabricating answers.

## Verified knowledge sources

National Tea and Coffee Development Board Nepal; Nepal Agricultural
Research Council (NARC); Agriculture and Forestry University Nepal; FAO;
ICAR; peer-reviewed tea agronomy; established tea research institutes;
verified government agricultural publications. Unverified web articles
are not authoritative guidance and are excluded or clearly demoted.

Every ingested document stores: title, author/publisher, publication
date, source URL, document type, crop, subject, geographic relevance,
licence/usage restrictions, ingestion date, version. Duplicate detection
by content hash; citations must resolve to these records — never invented.

## Pipeline design

Ingestion → text extraction → cleaning → chunking (with section metadata)
→ embeddings (sentence-transformers, multilingual model for en/ne/hi) →
vector index (PostgreSQL + pgvector when running the full stack; a local
file-based index is acceptable for the local-only demo) → semantic
retrieval with relevance filtering → answer generation grounded only in
retrieved passages, with source references attached to important claims.
Verified knowledge is visually separated from AI interpretation.

## Context and privacy

With the farmer's authorisation, answers may use their selected farm/plot,
crop, soil lab results, sensor readings, weather, previous diagnoses and
recommendations — only data they are authorised to access, minimised, and
never sent to an external model provider without consent and data
safeguards. The assistant never fabricates sensor data, soil measurements,
research or government guidance; insufficient evidence is stated plainly.

## Answer quality and safety

Each important answer: direct explanation, reasoning, supporting data,
source references, limitations, recommended next action, in the selected
language (en/ne/hi; safety-relevant translations human-reviewed, not raw
machine translation). Hard prohibitions: unsupported pesticide doses,
dangerous chemical combinations, definitive diagnosis from one uncertain
image, invented lab results, treating sensor estimates as verified soil
science, costly-change recommendations without uncertainty. Encourage
qualified expert consultation where appropriate.

## Testing when implemented

Ingestion/dedup tests, retrieval relevance on a labelled question set,
citation accuracy checks, unsupported-question behaviour (must decline or
qualify), access-control tests, and language consistency checks.
