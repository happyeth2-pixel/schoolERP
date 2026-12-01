# Testing Strategy — School ERP

**Goal of this document:** answer, honestly, "how do we know this works?" A reviewer should be able to find this in under a minute instead of having to go digging through the test directories themselves.

**Last verified:** 2026-11-29/30, during a production-readiness audit (see `PRODUCTION_READINESS_REPORT.md` for the broader pass; this document is specifically about the testing picture).

---

## 1. Backend automated tests (the primary safety net)

- **1392 passing tests, 248,293 assertions** (full suite, verified by actually running `php artisan test`, not estimated). One pre-existing, disclosed exception: `ReportCardController@computeReportCard` and `ReportCardLookupController@form` are flagged by the project's own static `ControllerAuthorizationAuditTest` as lacking a recognized authorization marker — both are deliberately public, unauthenticated routes (the no-login report-card lookup), so this is a known false-positive in the checker, not an unverified action.
- **Run it:** `php artisan test` (or `composer test`, which also clears config cache first). Uses an in-memory SQLite database (`phpunit.xml`) so it needs no external services and runs the same way on a laptop or in CI.
- **What's covered:** every one of the 105 controllers has at least some test coverage; branch/school data isolation, permission enforcement, and the full financial engine (invoices, payments, refunds, reversals, discounts, waivers, the ledger) are especially heavily tested, since money and privacy are the two places a bug does the most damage. See `PRODUCTION_READINESS_REPORT.md` §0 for a per-area pass/warning table from the most recent hardening pass.
- **Structure:** `tests/Unit` (pure logic, e.g. the Ethiopian calendar converter, payroll tax brackets, backup file naming) and `tests/Feature` (one file per module, hitting real HTTP routes through the full middleware stack — auth, permissions, rate limiting, the lot).

### What this number does *not* tell you (disclosed gaps, not fixed here)

- **No code-coverage percentage has ever been generated.** This environment has neither Xdebug nor PCOV installed, and installing a coverage driver is a real infrastructure change, not something to do silently as a side effect of writing this document. 1392 passing tests is strong evidence of *breadth* (every module has tests, many edge cases are covered) but is not the same claim as "X% of lines are covered." **Action for whoever next has a Linux/CI environment with Xdebug or PCOV available:** `php artisan test --coverage` (needs one of those two extensions) will produce a real number. Worth doing once and recording here, specifically to find any *fully untested* file a 1392-tests count can hide.
- **No load/performance testing has been done.** Nothing in this repo exercises concurrent users, request throughput, or behavior under sustained load — the backend test suite proves correctness, not capacity. Combined with the known, disclosed pagination gap in `PRODUCTION_READINESS_REPORT.md` §3.1 (`StudentController`/`StaffController`/`ParentController`/`InvoiceController` load every matching row with no pagination), a school with hundreds of students is the realistic scenario worth a real load test against before a wide rollout — a tool like k6 or Artillery pointed at a staging copy, with a few hundred synthetic students/invoices, would answer this directly. Not attempted in this pass.

---

## 2. End-to-end browser tests (Playwright/Python)

**45 scripts under `tests/e2e/`** — previously undocumented anywhere a reviewer would see them, which is its own small gap now closed by this section. These are real-browser checks (Chromium via Playwright), not mocked, covering nearly every module by name: `accounting.py`, `assets.py`, `attendance.py`, `auth_phone.py`, `calendar.py`, `complaints.py`, `discipline.py`, `family_portal.py`, `fees.py`, `hr*.py` (6 scripts), `inventory.py`, `library.py`, `marks.py`, `medical_records.py`, `payments.py`, `procurement.py`, `requisitions.py`, `stocktakes.py`, `timetable.py`, `ui_kit.py`, and others — one file per feature area, each walking through the real UI as a user would.

- **Run them:** `bash scripts/usability/prepare-session.sh --serve` builds a fresh, fake-data-only SQLite copy of the app and serves it at `http://127.0.0.1:8011` (never touches a real dev or production database — safe to run anytime, and safe to re-run between sessions since it resets everything). Then run any individual script, e.g. `python tests/e2e/attendance.py`, against that server.
- **Not currently wired into CI** (see §3) — they're run manually, which is also why they weren't previously documented anywhere. Every module touched by the last several hardening passes was re-verified this way (see `PRODUCTION_READINESS_REPORT.md` §1's "Regression testing" note), but there is no automatic, scheduled, or on-every-push run of the full 45-script suite today.
- **`tests/js/ui_kit.py`-style scripts also catch translated-string overflow** at a real 390px mobile viewport in Amharic/Afaan Oromo/Tigrinya (which run longer than English) — part of why the UX redesign (`UX_GUIDELINES.md`) trusts this suite for mobile verification, not just the backend tests.

---

## 3. Continuous Integration

**A real CI pipeline now exists** (`.github/workflows/tests.yml`, added alongside this document): on every push and pull request to `main`, GitHub Actions runs the full backend suite (`php artisan test`) and both translation-parity checks (`tests/js/i18n-parity.mjs`, `tests/js/calendar-parity.mjs`) automatically. Before this, there was no CI at all — tests only ran when a developer remembered to run them locally.

**Deliberately not yet in CI** (disclosed, not hidden):
- The 45-script Playwright e2e suite above. It needs a running server and a built frontend, which is a heavier CI job than the backend suite — a reasonable next step is a separate, slower workflow (or a nightly schedule rather than every push) that runs `scripts/usability/prepare-session.sh --serve` in the background and then the e2e scripts against it.
- `npm run build` / a frontend-only check (e.g. `eslint`, if one is ever added) — there is currently no frontend lint/build step in CI either, only the backend test suite and the two translation-parity scripts.

---

## 4. Translation / localization parity

Two standalone Node scripts, dependency-free (no `npm install` needed), now run in CI (§3) as well as locally:

- `node tests/js/i18n-parity.mjs` — fails if any of the 4 locale files (`en`/`am`/`om`/`ti`) has a key the others don't, or is missing one the others have. See `LOCALIZATION.md` for the full policy.
- `node tests/js/calendar-parity.mjs` — the same idea, specifically for Ethiopian-calendar-related strings.

---

## 5. Honest summary

| Question | Answer |
|---|---|
| Automated backend tests? | Yes — 1392 passing, 248,293 assertions, runs in ~9 minutes |
| A documented coverage percentage? | **No** — no coverage driver installed in this environment; disclosed as a real gap above, not fabricated |
| An end-to-end/browser test strategy? | Yes — 45 Playwright scripts, one per module; previously undocumented, now described in §2 |
| A CI pipeline? | **Yes, as of this pass** — `.github/workflows/tests.yml`, runs on every push/PR to `main` |
| Load-test results? | **No** — not attempted; see the pagination gap this document links to as the first thing worth load-testing |
| Backups / disaster recovery / rollback for deploys? | Covered in detail, with an actually-executed restore drill, in `DISASTER_RECOVERY.md` — a separate document because it's a separate concern from testing |
| Monitoring / alerting beyond raw Sentry capture? | Covered in detail, with an actually-executed PII-scrubbing drill, in `MONITORING.md` — an uptime monitor, a backup heartbeat, and a written incident procedure, not just an SDK install |
