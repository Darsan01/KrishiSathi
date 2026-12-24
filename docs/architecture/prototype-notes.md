# Chiya Sathi AI Pro — project notes

Source uploaded by Darsan on 2026-12-22: `~/workspace/user/files/chiya_sathi_ai_pro_frontend.zip`
Extracted prototype: `~/workspace/chiya-sathi-ai-pro/chiya_sathi_ai_pro/`

## What the uploaded application is

A clickable mobile-first frontend/PWA prototype for smart tea farming, built with plain HTML, CSS and JavaScript. No backend, database, real authentication, real AI model, live weather, payments, expert messaging or sensor integration yet — those parts are simulated/hard-coded, as the included README states.

Files: `index.html` (640 lines), `styles.css` (193 lines), `app.js` (374 lines), `manifest.json`, `service-worker.js`, `README.txt`, and 5 SVG assets (tea hero, healthy leaf, diseased leaf, farm, soil). JavaScript syntax checked OK on 2026-12-22.

Design: phone-shell presentation on desktop (max ~440px, notch/status bar), full-screen under 520px; green tea theme (`--primary:#238b43`, accent `#f1a83b`), 18px radius, dark mode, bottom navigation + More sheet, modals and toasts.

## Screens (24)

Onboarding, auth (login/register/demo), home dashboard, leaf scan, diagnosis result, treatment plan, my farms, farm detail/plots, smart sensors, weather & risk, farm tasks, scan history, soil health check, organic manure guide/calculator, disease library, AI assistant chat, expert support, farmer community, marketplace, learning centre, farm analytics, notifications, profile, settings.

## Working prototype behaviour

- Screen navigation with back stack; bottom nav hidden on onboarding/auth/scan/AI assistant.
- English/Nepali switch (currently only greeting strings are translated), dark mode.
- LocalStorage persistence for language, theme, cart count, farms, tasks and scan history.
- Add/search farms; add/complete/delete/filter tasks; search scan history and disease library; search marketplace and add to demo cart; community posting and likes; notifications mark-all-read.
- Leaf image upload preview, then a timed simulated analysis that always lands on the hard-coded Brown Blight result (93% confidence, medium severity, 28% affected area, high spread risk), with treatment tabs (Immediate/Organic/Prevention/Chemical), save-to-history, follow-up task creation and add-treatment-tasks.
- Soil form scoring from pH/organic matter/drainage; manure planning estimate from area/plant age/organic level (labelled educational, needs soil test + local advice).
- Rule-based AI chat replies (yellow leaves, compost/manure, recent scan, rain), canvas line charts for sensors/analytics with hard-coded series.
- Basic PWA manifest + service-worker caching of the shell/assets; online/offline banner; live clock.
- Demo data: farms in Dharan/Sunsari, Phidim/Panchthar and Ilam; diseases Brown Blight, Gray Blight, Red Leaf Spot, Algal Leaf Spot, Red Spider Mite, Healthy Leaf; profile is Darsan Khanal, Tea Farm Manager, London/Nepal.

## Simulated / not yet real

Authentication and password reset, AI diagnosis/heatmap/confidence, weather and fungal-risk score, sensor readings/pairing, expert requests/calls, marketplace checkout/payments, learning content/progress, analytics numbers, voice input, Nepali voice guidance, most settings toggles, and full Nepali translation.

## Darsan's stated direction (2026-12-22)

He asked whether Muse can develop a fully dynamic application from his prompt, as a cross-platform app running on iOS, Android and web, then uploaded this frontend to be read first. His next prompt will define the future generation/build. Do not start generating the new app until that prompt arrives.

Candidate routes already discussed with him: Flutter + Node.js/Laravel backend (he has Flutter/Dart experience), or React Native (Expo) + Next.js web + Node.js backend sharing one API/database. Publishing will need his own Google Play and Apple Developer accounts.

Safety note carried from the prototype: diagnosis is AI-assisted screening; serious/spreading cases need a qualified agricultural professional; no pesticide dosage calculation in the prototype — keep that caution in any real build unless verified guidance is provided.
