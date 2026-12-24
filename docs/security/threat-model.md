# Threat Model & Security Design

Scope: web (Next.js), mobile (Expo Android/iOS), FastAPI backend, PostgreSQL,
Redis, MQTT broker + ESP32 devices, ML service, object storage. Method: STRIDE
per component + OWASP ASVS/API Security Top 10 mapping. This is a design
document; controls marked *(planned)* are not yet verified by testing.

## Assets

Farmer identity/contact data, farm locations (PostGIS geometry — commercially
and personally sensitive), soil/lab reports, leaf photos, sensor telemetry,
expert consultations, credentials/tokens, device secrets, agronomic rule data,
translations, audit logs.

## Threats & mitigations

### Web
| Threat | Mitigation |
|---|---|
| XSS via community posts, farm names, translations | React escaping by default; sanitize any rich text; CSP headers; no `dangerouslySetInnerHTML` on user content |
| CSRF on cookie-authenticated requests | SameSite cookies + CSRF token for state-changing requests; prefer Authorization header for API |
| Token theft from localStorage | **Never** store access/refresh tokens, passwords, MQTT or API secrets in localStorage; secure HttpOnly cookies on web |
| Clickjacking / MIME sniffing | `X-Frame-Options`/CSP `frame-ancestors`, `X-Content-Type-Options: nosniff`, HSTS |
| Malicious uploads (leaf/lab files) | Server-side type/size validation, image re-encode, random object keys, private bucket + signed URLs, AV scan *(planned)* |

### Mobile (Android/iOS)
| Threat | Mitigation |
|---|---|
| Credential extraction from device storage | Expo SecureStore (iOS Keychain / Android Keystore-backed); short-lived access tokens, rotating refresh tokens |
| Insecure transport / MITM | HTTPS everywhere, TLS for MQTT; certificate pinning *(planned, evaluate breakage risk)* |
| Excess permissions | Camera/location/notifications only with consent and purpose strings; location optional, coarse where possible |
| Offline data exposure | SQLite for non-sensitive cache only; encrypt sensitive fields *(planned)*; wipe on logout/account deletion |
| Reverse-engineered API keys in bundle | No secrets in the app bundle; all privileged calls go through the API |

### Backend API
| Threat | Mitigation |
|---|---|
| Broken object-level authorisation (farmer reads another's farm) | Resource-level checks on every query (owner/shared-with), permission tests in CI |
| Auth attacks (credential stuffing, brute force) | Argon2id password hashing, rate limiting, lockout/backoff, breached-password check *(planned)* |
| SQL injection | SQLAlchemy parameterised queries only; no string-built SQL |
| Mass assignment / over-posting | Pydantic schemas with explicit fields; role fields never client-settable |
| DoS / resource exhaustion | Rate limits, pagination caps, upload size caps, timeouts, Redis-backed throttling |
| SSRF via weather/URL fetches | Provider allow-list, no user-supplied fetch URLs |
| Sensitive data in logs | Structured logging with redaction; never log tokens, passwords, device secrets |

### IoT devices & MQTT
| Threat | Mitigation |
|---|---|
| Stolen/cloned device credential publishes fake telemetry | Unique per-device credential, topic ACL pinned to its own `farm/plot/device` path, revocation (below), anomaly flags (impossible values, sequence gaps) |
| Eavesdropping / MITM | MQTT over TLS (8883) in production; plaintext 1883 dev-only, never exposed publicly |
| Topic spoofing (publish to another farm) | Broker ACLs (`infrastructure/mqtt/acl.example`); ingestion service re-validates ids in topic vs payload vs registry |
| Replay / duplicate messages | Sequence numbers + device timestamp; dedup on `(device_id, sequence)`; QoS 1 at-least-once assumed |
| Physical tampering / sensor spoofing | Tamper-evident enclosure guidance; calibration records; data-quality flags; never present readings as lab results |
| Firmware compromise | Signed OTA *(planned)*; no secrets in firmware repo — `config.h` is git-ignored, only `config.h.example` committed |

### AI / ML service
| Threat | Mitigation |
|---|---|
| Adversarial / non-leaf images | Image validation, low-confidence → "insufficient confidence, ask expert"; never a forced label |
| Farmer data sent to external AI providers | Consent + data-processing terms before any external call; prefer self-hosted inference; strip EXIF/GPS from uploads |
| Unsafe agronomic advice | Verified knowledge base with citations; **no generated pesticide dosages**; safety content human-reviewed, not raw machine translation |
| Model/dataset poisoning | Versioned datasets/models, provenance + licence records, held-out evaluation before release |

## Secrets handling

- All secrets via environment variables / secret manager; `.env.example` files
  contain placeholders only; real `.env` and firmware `config.h` are git-ignored.
- Rotate on suspected compromise; separate dev/test/prod credentials; least
  privilege DB users (API user ≠ migration user ≠ read-only analytics).
- CI uses repository secrets; dependency + secret scanning in CI *(planned)*.

## Device credential lifecycle

1. **Provision**: admin/farmer registers device → API generates a unique
   credential, shown once, stored hashed server-side; broker password file/ACL
   entry created for exactly its topic subtree.
2. **Use**: device connects over TLS, publishes telemetry/status, subscribes
   only to its `commands` topic. Heartbeat + LWT mark it offline.
3. **Rotate**: re-provisioning issues a new credential and invalidates the old.
4. **Revoke**: on loss/theft/sale — disable registry entry, remove broker
   credential/ACL, reject further ingestion, keep historical readings (flagged
   with revocation time). Revocation must take effect without redeploying the API.

## Privacy, consent, account deletion

- Collect minimum data; explain purpose in the user's language (en/ne/hi);
  separate consent for location, photos, external AI processing, community sharing.
- Experts see only data explicitly shared with them; admins are role-gated and audited.
- Data export (farms, records, diagnoses) and **account deletion**: delete or
  anonymise personal data, revoke tokens and device credentials, remove objects
  from storage; retain only what law/audit requires, documented per record type.
- Farm location precision: allow approximate location; never publish exact plot
  geometry in community/marketplace views.

## Roles

Farmer, farm manager, agricultural expert, agricultural administrator, IoT device
administrator, platform administrator — least privilege, resource-level checks,
full audit trail for admin and agronomic-rule changes (who/when/evidence).

## Local-delivery note

This ZIP runs locally (SQLite, uvicorn, Next.js dev server, Expo Go,
simulator). The seeded demo account (`demo@chiyasathi.local`) and every
`change-me-local-only` placeholder must be changed/removed before any
network exposure. LAN access for Expo Go means anyone on the same Wi-Fi can
reach the API — use a trusted network, keep the host firewall on, and never
port-forward this local setup to the internet. Production hardening
(HTTPS/TLS, managed secrets, store signing) is documented future work in
`docs/deployment/local-deployment.md`, not part of this delivery.
