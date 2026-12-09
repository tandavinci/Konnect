# Project Steering & Architectural Guardrails

## 1. Current System Reality & State
* **Status:** Working prototype on a real stack. Real mode is the default and runs on Postgres + PostGIS, Redis and MinIO. Do **not** treat it as production-ready.
* **Verified (branch demo1, Phase 2):** Migrations 001-031 and `seed.ts` ran on a real database, twice each (idempotent). Backend vitest suite (27 files, 249 tests, including socket handlers, the 11th-crew-call cap, pitch caps 5/15/unlimited, the disabled paid boost, the moderation script and demo parity/showcase), the 28-step smoke script and 13 Playwright specs in light and dark (88 tests) passed locally. GitHub Actions runs on demo1 (backend with migrate x2, seed, tests, smoke; frontend with check:contrast; mobile with the theme guard; Playwright). Every Expo web screen was rendered in both themes against the demo API. `npm run demo` serves the showcase (see README "Demo walkthrough").
* **Unverified / Open:**
  * **Mobile Hardware:** Expo Go on a physical phone is untested, including native photo/video pickers and uploads. Real push delivery needs an EAS project id and a device.
  * **Storage:** Only MinIO was tested, not real AWS S3. Cloudinary is not implemented.
  * **Vendors:** HyperVerge identity adapter not run against a live sandbox (no account). Google Calendar sync not run against Google (no OAuth client); only mocked-Google tests, the .ics download and the template link exist.
  * **Deferred:** Email verification and sock-puppet checks for Raves. Paid-tier feed boost (constant off; demo has a labelled preview only). Breaking dependency upgrades (Next.js, Expo SDK, zod 4).
  * **Local flake:** On this Windows machine vitest workers sometimes exit with 0xC0000409; crashed files pass alone and CI on Linux is the reference.
  * **Not exercised:** Full `docker compose up` of backend and frontend containers; live-location pin on a device.

---

## 2. Hard Engineering Rules (Mandatory Fixes & Constraints)
When writing or modifying backend/mobile code, strictly enforce these rules:

1. **Zero Raw SQL Interpolation (Fix `crewcall.service.ts`):**
   * Never interpolate user inputs (including `latitude` and `longitude`) directly into SQL query strings.
   * Always use parameterized queries (`$1, $2...`) or PostGIS safe functions (`ST_SetSRID(ST_MakePoint($1, $2), 4326)`).
2. **No Stale Auth Claims for Business Logic:**
   * Do not read mutable state (like `rave_count` for the **Shield Check**) from the decoded JWT payload. Always query the live database or invalidated Redis cache.
3. **Strict Notification Typing:**
   * Never reuse existing notification types (`"Rave"`, `"comment"`) for Crew Calls or Teams. Use explicit, distinct enum values (e.g., `CREW_CALL_INVITE`, `CREW_CALL_ACCEPTED`, `TEAM_FORMED`).
4. **Push Notifications Must Persist & Deliver:**
   * Do not rely solely on WebSockets/live events. Mobile must POST its Expo Push Token to the backend on auth/startup, and backend triggers for Crew Calls must dispatch via Expo Push API so closed apps receive alerts.
5. **No Hardcoded Network Addresses:**
   * Never hardcode LAN IPs (e.g., `10.92.97.44`). All API and socket URLs must read from environment variables (`EXPO_PUBLIC_API_URL`, `NEXT_PUBLIC_API_URL`, etc.).
6. **Fail-Closed Security & Demo Parity:**
   * Never add fallback JWT secrets, wildcard `*` CORS, or silent rate-limit bypasses when Redis is unavailable.
   * Any change to real API response shapes must be mirrored in Demo Mode types/mocks to prevent demo drift.
   * File uploads must target cloud storage abstractions (S3/Cloudinary), never local disk storage.

---

## 3. UI/UX & Anti-"AI Slop" Design Rules
When building the missing Crew Call and Team screens (Web & Expo), strictly follow these design standards:

* **No Blank-Canvas Chat:** Never default to chat interfaces or prompt boxes. Use structured inputs, toggles, gear/skill tags, and clear step-by-step forms.
* **No Generic SaaS Boilerplate:**
  * Do **not** use default indigo/violet gradients, neon dark-mode glows, or sparkle (`✨`) icons.
  * Do **not** wrap every element in identical `rounded-xl shadow-sm` bento cards. Use typography, spacing, and crisp dividers for hierarchy.
* **Mandatory UI States:** Every new screen/component must explicitly implement:
  1. **Empty State** (actionable guidance, not blank space)
  2. **Loading State** (skeleton loaders, no generic spinners)
  3. **Error State** (plain-English explanation + retry action)
* **Human Microcopy:** Ban corporate AI buzzwords (*delve, unleash, supercharge, seamless, elevate, game-changer*). Write concise, utilitarian copy tailored to film/production crews.
* **Power-User Ergonomics (Web):** All modals must close on `Esc`, command menus must support `Cmd+K` / `Ctrl+K`, and forms must have logical keyboard tab order.

---

## 4. Immediate Priority Roadmap (Execution Order)
When asked "what's next" or given broad tasks, prioritize in this exact sequence:
1. **Infrastructure & DB:** Spin up Postgres + PostGIS + Redis, run all 14 migrations and `seed.ts`, and fix broken SQL/schema issues.
2. **Critical Bug & Security Fixes:** Parameterize PostGIS queries in `crewcall.service.ts`, fix Shield Check live `rave_count` lookup, and separate notification types.
3. **End-to-End Push Pipeline:** Build device token registration endpoint + Expo push worker for Crew Calls.
4. **Missing Core UI (Mobile & Web):**
   * Create/Edit Crew Call flow
   * User Profile: Skills, Gear, and Availability editor
   * Applicant review, acceptance, and Team formation screens
   * Web parity for Crew Calls and Teams
5. **Testing & Hardening:** Add automated tests (matching logic, Shield Check, auth), configure CI, swap local uploads to S3/Cloudinary, and lock down CORS/JWT secrets.
