# Test report — <date> — <tester>

Copy this file per test run. Status values: PASS / FAIL / BLOCKED /
NOT TESTED. Never mark PASS without executed evidence (command + output).

Environment: OS ___ · Node ___ · Python ___ · commit/ZIP version ___

| Test ID | Objective | Steps / command | Expected | Actual | Status | Evidence (paste output / screenshot ref) |
|---|---|---|---|---|---|---|
| T-API | Backend test suite | `cd services/api && python -m pytest -q` | All tests pass | | NOT TESTED | |
| T-I18N | Translation completeness | `npm run i18n:check` | Identical en/ne/hi keys | | NOT TESTED | |
| T-WEB | Web typecheck + build | `npm run typecheck && npm run build:web` | No errors | | NOT TESTED | |
| M-01…M-09 | Manual journeys | See test-plan.md | As specified | | NOT TESTED | |

## Bugs found

| Bug ID | Component | Severity (Critical/High/Medium/Low) | Reproduction | Expected | Actual | Resolution | Verified |
|---|---|---|---|---|---|---|---|
| | | | | | | | |

## Notes

- Simulated vs physical data used in this run: ___
- Blocked items and what unblocks them: ___
