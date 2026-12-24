# Mobile authentication audit
Root cause: localhost default (context.tsx:32) unreachable from physical Expo Go devices; generic error handling hid network vs auth failures; no diagnostics screen; registration fields incomplete vs spec (confirm password/phone/district/language/consent).
Backend auth itself verified: register/login/TOTP/refresh rotation/sessions tested in backend suite; same account works web+mobile when API reachable.
Fix direction: LAN-IP env, URL validation, connection test/diagnostics, field-level errors, error-code mapping, keyboard-safe forms, SecureStore tokens.
Physical phone verification remains external (user device + same Wi-Fi + firewall).
