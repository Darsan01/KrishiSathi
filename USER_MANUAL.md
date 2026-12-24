# KrishiSathi — User Manual

Complete guide for farmers, farm managers, agricultural experts,
administrators and IoT administrators using the local Chiya Sathi
application. For installation and developer setup see
[RUN_IN_VSCODE.md](RUN_IN_VSCODE.md); for a short review route see
[REVIEW_GUIDE.md](REVIEW_GUIDE.md); for verified status and honest limits
see [STATUS.md](STATUS.md).

> **Safety first:** AI leaf results are screening only, not a definitive
> diagnosis. Confirm serious, unusual or spreading problems with a qualified
> agricultural professional. The app does not calculate pesticide dosages.
> Simulated sensor readings are labelled simulated and must never be treated
> as real field measurements.

## 1. Starting and signing in

### Start the application

- **Windows:** open the single `chiya-sathi` folder and double-click
  `START_CHIYA.bat`. Keep the backend/web windows open while using it.
- **macOS/Linux:** run `./start-chiya.sh` from the project folder.
- **VS Code:** use **Terminal → Run Task → Chiya: 0 START EVERYTHING**.
- Open the web app at `http://localhost:3000`.
- Mobile uses Expo Go on the same Wi-Fi network; follow
  [RUN_IN_VSCODE.md](RUN_IN_VSCODE.md) for the phone's API address. A phone
  cannot use the computer's `localhost` address to reach the backend.

### Local demonstration accounts

| Purpose | Email | Password | Role |
|---|---|---|---|
| Farmer demo | `demo@chiyasathi.local` | `Demo1234!` | Farmer |
| Local administrator | `admin@chiyasathi.local` | `Admin1234!` | Platform administrator |

These accounts are for **local review only**. Before any shared or public
deployment, change/remove them, use unique passwords, enable two-factor
authentication where appropriate, and never publish these credentials.

There is no separate seeded expert password in the standard local seed. To
review the expert workflow, register a second account, sign in as the local
administrator, open **Admin → Users**, and change that account's role to
**Agricultural expert**. Sign out and sign in with the expert account.

### Register, language and accessibility

1. Choose **Register**, enter the requested details, and sign in.
2. Use the language selector for English, Nepali (नेपाली) or Hindi (हिन्दी).
   Translation completeness is checked in code, but agricultural wording
   still needs native-speaker review before safety-critical use.
3. Use the theme control for light/dark/system appearance where available.
4. Keyboard users can use the skip-to-content link and visible focus rings.
   Text contrast was checked against WCAG AA in the web interface; this is
   not a claim of a complete independent accessibility audit.

## 2. Roles and permissions

Permissions are enforced by the backend, not merely hidden in the interface.
A user should only see or change records allowed for their role and ownership.

| Role | Main purpose | Typical access |
|---|---|---|
| Farmer | Own farm work | Own farms/plots/tasks, soil, scans, sensors, finance, harvest, community, marketplace, learning and expert requests |
| Farm manager | Help manage assigned farm work | Farm operations permitted by the backend; cannot become platform administrator or change other users' roles |
| Agricultural expert | Advise farmers | Expert queue, assign/reply to requests, verify diagnoses; does not receive unrestricted ownership of farmer records |
| Agricultural administrator | Agricultural oversight | Expert/admin agricultural functions allowed by the backend, including relevant user/request oversight |
| IoT administrator | Device operations | Device/sensor administration allowed by the backend; device secrets must never be shared in screenshots or messages |
| Platform administrator | Whole local platform | Admin statistics, users and role changes, audit records/exports, translation editing and other platform controls |

Important role rules:

- Farmers cannot reply as experts, verify their own diagnosis as an expert,
  change roles, or read the platform audit log.
- Experts can work the expert queue and verify scans, but expert verification
  is stored separately and does not overwrite the AI prediction.
- The platform administrator cannot demote their own account away from
  platform administrator through the role screen; this prevents accidental
  lockout.
- Device secrets are shown only when a device is registered. Store a real
  device secret in the device configuration, not in the web/mobile app.
- If a screen is missing, first check the signed-in role. Signing out and
  back in is required after an administrator changes a user's role.

## 3. Farmer guide

### Dashboard and search

The dashboard summarises farms, scans, pending tasks, unread notifications,
recommendations and sensor status. Recommendations show priority and a reason
where available. Use search and its type filters to find farms, plots, tasks,
scans, diseases, lessons and products. An empty result means no matching
record was returned; it does not prove that a disease or product does not
exist outside the app.

### My Farms and plots

1. Open **My Farms** and add a farm with its name, location/district and area.
2. Open the farm and add plots. Keep plot names stable so soil, sensor,
   harvest and task records remain understandable.
3. Edit details when they change. Delete only records created in error;
   historical records should normally be retained.
4. Coordinates, when entered, should be checked against the real farm. Do not
   publish a farmer's precise location without permission.

### Tasks, repeat tasks and calendar

1. Open **Tasks**, create a task, choose farm/plot where relevant, priority
   and due date.
2. Mark work complete when it is actually done; do not back-date completion
   to make reports look better.
3. Use **Repeat** to create future copies at an interval in days. Review the
   copies after creation and delete any that do not apply.
4. Download the `.ics` calendar file to import dated tasks into a calendar
   application. Re-download after major task changes; the file is a snapshot.
5. On web, a task created during a network failure may be queued locally.
   Check the queued count and use **Sync now** after reconnecting. Do not
   clear browser storage before queued work has synchronised.

### Soil samples and crop suitability

1. Open **Soil & Suitability** and select the correct plot.
2. Enter laboratory or carefully measured values with the correct units:
   pH, organic matter, nutrients, electrical conductivity, texture, depth,
   drainage, elevation, slope, rainfall and temperature where available.
3. Run the tea assessment or compare supported crops. Supported sourced
   profiles include tea, coffee, large cardamom, ginger, maize, rice, tomato
   and cabbage; generic “vegetables” remains **insufficient data** because
   vegetable species have different requirements.
4. Read favourable factors, limiting factors, missing data, score and
   confidence together. A high score from incomplete data is not a planting
   guarantee.
5. Confirm important decisions with an accredited soil laboratory and local
   agricultural advice. Sensor pH alone is not a substitute for a lab test.
6. CSV import is available for bulk soil samples. Keep the template headers,
   use plot IDs belonging to your account, review per-row errors, and do not
   import the same file repeatedly without checking for duplicates.

### Scan Leaf and disease library

1. Open **Scan Leaf**, take or upload a clear, close photograph of one leaf
   in good light. Avoid hands, soil and multiple leaves filling the frame.
2. Submit the image and read the predicted class, confidence and status.
   Classes are algal spot, brown blight, gray blight, healthy, helopeltis and
   red spot.
3. Treat low-confidence or “uncertain” results as inconclusive. Photograph
   again or ask an expert.
4. If the result is `pending_model`, the AI service/model is not running;
   the app is deliberately not inventing a prediction. Start the AI service
   using the VS Code AI setup task described in the run guide.
5. Use **Disease Library** to compare visible signs, conditions and general
   prevention. It does not provide pesticide dosage.
6. For spreading damage, send an expert request with location, recent weather,
   affected area and clear photographs.

The model was evaluated on held-out images with accuracy 0.958, but the
dataset may contain augmented near-duplicates and has not been validated on
Nepal field photographs. Field performance may therefore be lower.

### Sensors, alerts and calibration

1. Open **Sensors** and select the farm/device.
2. Check metric, value, unit, recorded time and freshness. “Live”,
   “last known”, “offline” and “simulated” mean different things; old data
   must not be read as current.
3. Use **Check alerts** to evaluate the latest readings for dry/wet soil,
   high-humidity fungal-risk watch and soil pH outside the tea reference
   range. Alerts are prompts to inspect, not proof of disease.
4. The simulator is for testing the data flow. Its readings are labelled
   simulated. Real ESP32 hardware has not been physically validated in this
   delivery.
5. Calibration records compare a reference value with the sensor's measured
   value; the backend computes `offset = reference - measured`. Record the
   metric, values, date and note after a genuine calibration check. Do not
   invent calibration values to make readings look correct.
6. Revoke a device credential if a device is lost, replaced or suspected to
   be compromised, then register the replacement as a new device.

### Weather and seasonal calendar

Weather is shown only when a real provider key is configured. Without a key,
the correct result is **not configured**; the app does not fabricate a
forecast. When configured, compare current conditions and forecast with local
observations before spraying, fertilising, irrigating or harvesting. The
seasonal calendar gives general Nepal tea guidance by month; timing varies by
altitude and district, so verify locally.

### AI Assistant

Ask a specific question, for example “What soil pH does tea like?” Read the
answer together with its citations and confidence. If the assistant says it
has insufficient knowledge, do not treat a guess from elsewhere as app advice.
It refuses pesticide-dosage requests. Nepali answers are available; Hindi and
agricultural wording still need native-speaker review.

### Expert support

1. Open **Expert Support** and create a request with a clear topic and message.
2. Include crop/plot, symptoms, affected area, recent weather and what has
   already been tried. Attach or reference scan information where the screen
   allows it.
3. Track status and read the expert reply. Reply with follow-up information
   through a new or updated request as the interface allows.
4. Cancel a request only when help is no longer needed.
5. For urgent crop loss, animal/human poisoning, or chemical exposure, contact
   local emergency/agricultural services directly; do not wait for an app reply.

### Community

Create posts, comment, like and add images where available. Do not post
another person's phone number, precise location, passwords, device secrets or
medical/financial details. Community advice is peer information, not verified
professional advice. Report unsafe dosage or sales claims to an administrator
through your local operating process.

### Marketplace and orders

Browse products, add items to the cart, check quantities and total, then place
the order. Orders remain `pending_payment` because no payment provider is
connected; placing an order in this local version does **not** prove that money
was paid. Sellers/admins can update order status. Stock is decremented for
stock-controlled products and restored on cancellation. Confirm price,
delivery and payment outside the app before dispatch in a local trial.

### Learning

Open **Learning**, read a lesson and mark it complete only after studying it.
Progress percentage is stored for the signed-in user. Lessons are general
education and do not replace local extension advice.

### Finance and harvest

- **Finance:** record income and expenses with category, amount, currency,
  date, farm and note. Review income, expenses, balance and category totals.
  Enter real amounts only; the app is a record book, not a bank or tax system.
- **Harvest:** record crop, quantity in kilograms, quality grade, date, plot
  and note. Review total kilograms and totals by crop.
- Correct mistakes promptly so analytics and reports remain trustworthy.

### Analytics and reports

Analytics summarises farms, plots, tasks, diagnoses, sensor readings, orders,
community activity and learning. Download CSV/PDF farm reports for review.
Reports are snapshots of database records; missing or incorrect source records
produce missing or incorrect report values. Check the generated date and the
account/farm context before sharing a report.

### Tools

The manure calculator multiplies the area in ropani by a rate supplied by the
farmer and can estimate the number of bags. It does not recommend the rate.
Confirm manure/fertiliser rates with a soil test and qualified local advice.

### Notifications, profile and settings

- Review notifications and mark them read. Use the test notification to check
  in-app/browser permission. Browser notifications require permission and a
  secure context or localhost.
- Set quiet hours to suppress non-urgent notifications during those hours.
  Check the timezone in preferences.
- Upload a profile avatar where available. Use an image you have permission
  to use.
- Change your password in Settings. Use a unique password not reused elsewhere.
- Enable TOTP two-factor authentication with an authenticator app, verify a
  code, and keep recovery arrangements safe. If 2FA is enabled, login requires
  the current six-digit code.
- Review login sessions and revoke sessions/devices you do not recognise.
  Revoking a session may require that device to sign in again.
- Download a JSON backup before major changes. Restore imports supported farm,
  task, finance and harvest data into the signed-in account, skips duplicates
  and ignores user/secret fields. Review created/skipped/error counts after
  restore. Keep backups private because they contain farm and financial data.
- Account deletion is destructive. Export needed records first and confirm the
  correct account before proceeding.

## 4. Farm manager guide

1. Sign in with the manager account assigned by an administrator.
2. Work only on farms/plots the backend permits. If a farm is missing, ask the
   owner/administrator to check ownership or role assignment; do not use the
   farmer's password.
3. Coordinate tasks, soil records, harvest and finance entries with the farm
   owner so records are not duplicated.
4. Escalate disease, sensor or safety concerns to the farmer and an expert.
5. Managers do not change platform roles, read audit exports or alter
   translations unless separately granted an administrator role.

## 5. Agricultural expert guide

### Work the queue

1. Sign in with an agricultural expert or agricultural administrator account.
2. Open **Expert Support**. The queue shows open, unassigned requests, oldest
   first where supported.
3. Choose **Assign to me** before starting detailed work so another expert does
   not duplicate the response.
4. Read the farmer's topic, message, farm context and scan information. Ask
   for missing photographs, location/altitude, affected area, recent weather
   and management history when needed.
5. Reply with clear next steps, uncertainty and when to seek in-person help.
   Do not provide pesticide dosage through the app. Follow current local
   labels, law and professional guidance outside the app where applicable.
6. Update status as work progresses and close/answer only when the response is
   complete. The farmer is notified of replies, subject to quiet hours.

### Verify AI diagnoses

1. Open scan history/diagnoses available to the expert role.
2. Compare the image and model prediction with visible signs and context.
3. Mark expert-verified only when you are satisfied; add the verified label
   where supported. The verified label remains separate from the model label.
4. If the image is inadequate, do not verify it. Request a better photograph.
5. Verified records can be exported by authorised expert/admin users as CSV
   metadata for future model improvement. The export does not include image
   bytes and must still be handled as farmer data.

## 6. Administrator guide

### Platform administrator

1. Sign in with the administrator account and open **Admin**.
2. Review statistics for users, farms, plots, devices, simulated devices,
   diagnoses, orders, posts and open expert requests.
3. In **Users**, check roles carefully before changing them. Promote a second
   account to expert for expert testing. Avoid giving platform administrator
   access for ordinary farm or expert work.
4. Review **Audit** records for sensitive actions and download the audit CSV
   when needed. Store exports securely; they may reveal account activity.
5. Use the translation editor only with reviewed wording. A wrong agricultural
   translation can create safety risk. Keep English/Nepali/Hindi keys complete.
6. Download verified-diagnosis CSV only for an approved data-improvement task.
7. Before shared deployment, remove/change seeded accounts, set strong secrets
   through environment configuration, restrict admin access, enable backups,
   and complete the security checklist in
   [docs/security/SECURITY_CHECKLIST.md](docs/security/SECURITY_CHECKLIST.md).

### Agricultural administrator

Use agricultural oversight and expert functions permitted by the backend.
Check expert queue ageing, unresolved requests and verification quality. Do
not use agricultural administration as a substitute for platform security
administration unless the account also has that role.

### IoT administrator

Register/revoke devices, check simulated versus real labelling, review sensor
freshness and calibration records, and rotate credentials when hardware changes
hands. Physical ESP32/MQTT deployment still requires hardware, broker security,
field calibration and safety testing outside this local delivery.

## 7. Mobile guide

The Expo mobile app provides dashboard, farms, scan, sensors, soil, tasks,
weather/forecast, assistant, expert, community, marketplace, learning,
analytics, disease library, seasonal calendar, finance, harvest, profile and
settings screens according to role and build state. Camera/gallery access
requires phone permission. Offline-cached or queued work must be checked after
reconnecting. Mobile was typecheck-verified but not independently tested on a
physical Android/iOS device in the build environment; test on the target phone
through Expo Go before relying on it in the field.

## 8. Troubleshooting

| Problem | Check |
|---|---|
| Login fails | Correct email/password, backend window still running, caps lock; enter TOTP code if 2FA is enabled |
| Dashboard empty | Correct account, seed/start script completed, refresh after backend starts |
| Sensors empty or old | Device registered, simulator/device running, recorded time and simulated/offline label |
| Scan stays pending | AI setup task completed once and ML service window running; otherwise pending is the honest state |
| Weather not configured | Add your own weather provider key using the run guide and restart backend; never commit the key |
| Expert queue missing | Account role is expert/agricultural admin/platform admin; sign out/in after role change |
| Admin missing | Account is platform administrator, not merely farmer/expert |
| Order not paid | Expected locally: payments are not connected and status remains pending payment until workflow status is changed |
| Queued task not synced | Reconnect, open web app, use Sync now, and do not clear browser storage first |
| Restore skipped records | Duplicates are intentionally skipped; review created/skipped/errors before retrying |
| Mobile cannot connect | Phone and computer on same Wi-Fi, backend reachable at computer LAN address, firewall allows the port |

## 9. Data, privacy and safe use

- Enter only data you have permission to record.
- Do not share passwords, TOTP secrets, device secrets, API keys or backup
  files in community posts, screenshots or chat.
- Precise farm coordinates and finance records are sensitive.
- Exported CSV/PDF/JSON files leave the app's access controls; store and share
  them as carefully as the original records.
- AI, assistant, weather, sensor and suitability outputs support decisions;
  they do not replace laboratory tests, local extension advice or professional
  judgement.
