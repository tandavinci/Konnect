# Konnect readiness audit (read-only)

Date: audit run on the working tree at c:\GIT\konnect (git HEAD 33ff41c "Initial commit"; 71 modified/untracked paths are uncommitted).
Limits: Postgres, PostGIS, Redis and Docker are not available. Real-mode code was judged by reading SQL and code. Where noted, I ran SQL in PGlite (WASM Postgres, no PostGIS, `geography` swapped for `text`) in a temp dir outside the repo. No repo files were changed. The demo server I started on port 3999 has been stopped.

## 1. Summary answer

Konnect is a compiling, demo-grade prototype. Demo mode works end to end for reading data. Real mode (a real database) has never run, and reading it turns up at least two defects that will break core crew-call features the first time they run, plus several security holes.

Breakers on a real database:
- The crew-call matching query is invalid in Postgres (`SELECT DISTINCT` with a non-listed `ORDER BY`). Reproduced in PGlite.
- `GET /crew-calls/my/applications` is shadowed by `/:id/applications` and returns 500.
- Mobile push can never work: `isDevice` is undefined, there is no token endpoint, and the backend never sends push.
- No UI can set a user's craft, so matching would find nobody.

Security: SQL injection in `createCrewCall`, an IDOR that lets anyone post into any team chat, stale JWT rave count for the Shield Check, stored XSS via upload file extension, and a default JWT secret with wildcard CORS.

### Readiness per area

| Area | Rating | Evidence |
|---|---|---|
| Backend, demo mode | Working and verified | Ran `DEMO_MODE=true` on port 3999. Login, me, feed, jobs, crafts, crew-calls, teams, notifications, nearby and chat rooms all returned 200 (section 4). |
| Backend, real mode | Partial (unverified, with known bugs) | `npx tsc --noEmit` exits 0. No DB run ever. Matching SQL fails in Postgres (B1); route shadowing (B2). |
| Web (Next.js 14) | Working but unverified | `npx next build` succeeds, 11 routes. No `/crewcalls` or `/teams` pages (`frontend/src/app` listing). No browser testing done by me. |
| Mobile (Expo SDK 51) | Working but unverified | `npx tsc --noEmit --skipLibCheck` exits 0. Never run on a device. LAN IP hard-coded (`mobile/src/constants/config.ts:15,19`). Browse and apply screens exist; creation and review screens are missing. |
| Database migrations | Working but unverified (partial confidence) | 001-014 ran cleanly in PGlite with PostGIS stubbed (all OK, rave trigger works). PostGIS DDL, GIST indexes and `CREATE EXTENSION postgis` not exercised. |
| Auth / security | Partial | bcrypt, refresh rotation and zod validation exist. Findings S1-S9 below. |
| Real-time chat / teams / notifications | Working but unverified, partial | Socket.io JWT handshake and membership checks exist (`chat.service.ts:24-230`). REST team post has no membership check (S2). No push (P3). Sockets do not work in demo mode. |
| Crew-call matching | Partial / broken in real mode | Matching SQL invalid (B1). No data seeded (skills, gear, availability). No UI sets craft/skills/gear/availability. |
| Deploy / Docker | Partial | `docker-compose.yml` (postgis/postgis:16-3.4, redis:7, backend, frontend) is dev-only: Dockerfiles run `npm run dev`, mount `src`, no migration step, JWT secret literal in compose. Never run. |
| Tests | Missing | `git ls-files` shows no test files, no test script in any package.json, no `.github` CI. |

## 2. Hypotheses (a)-(j): verdicts

| # | Verdict | Evidence |
|---|---|---|
| a | Confirmed: injection. Placeholder numbering is correct. | `crewcall.service.ts:33-35` interpolates `data.longitude`/`data.latitude` into `ST_MakePoint(...)`. `routes/crewcall.routes.ts:15-17` passes `req.body` with no zod validation, so strings reach the SQL. Placeholders: `$1..$10`, then the inline point, then `$11..$14` with 14 params; this INSERT shape ran OK in PGlite. Also `data.latitude && data.longitude` is falsy for 0. |
| b | Confirmed | `services/auth.service.ts:202-208` signs `totalRaves` and `accountTier` into the JWT (7d, `config/index.ts:23`). `middleware/auth.ts:31` trusts it. `job.service.ts:28-39` and `crewcall.service.ts:29-31` use it. A user with a new 5th Rave stays blocked until refresh. A downgraded Pro keeps access up to 7 days. |
| c | Confirmed, and worse | `mobile/app/(tabs)/_layout.tsx:19` calls `registerForPushNotifications()` and discards the token. No push-token table or endpoint, and no Expo push call in the backend (grep). Additionally `mobile/src/lib/notifications.ts:20` uses `expo-constants` `isDevice`; expo-constants 16.0.2 has no `isDevice` anywhere, so the function always returns null. `expo-device` is not installed. `app.json` has no `extra.eas.projectId`. |
| d | Confirmed | `crewcall.service.ts:150` and `:240` use `'rave_received'`; `:179` uses `'comment_on_job'`; `team.service.ts:55,240` use `'rave_received'`. `NotificationType` (`notification.service.ts:14`) only allows three values. The DB column is free `VARCHAR(50)` (`011_notifications.sql`), so a new type is accepted (PGlite insert OK). The real type is hidden in `data.type`. |
| e | Confirmed | `mobile/src/lib/api.ts` has `createCrewCall`, `respondToApplication`, `getCrewCallApplications`, `createTeamFromCrewCall`, but no screen under `mobile/app` calls them. No api methods exist for skills, equipment or availability. Web `frontend/src/app` has no crew-call or team route; `frontend/src/lib/api.ts` has no such methods. No UI sets `primary_craft_id` (only `api.updateProfile({ bio })`) or home location (`setHomeLocation` unused). |
| f | Partly confirmed | Migrations 001-014: no ordering or syntax errors (PGlite). Seed craft ids correct (Director 1, Cinematographer 3, Editor 10, Producer 13, Actor 23, counted from `003_crafts_taxonomy.sql`). `home_country` has a default so `seed.ts` is fine. Caveats: `009` `UNIQUE(job_id, p1, p2)` does not dedupe when `job_id` is NULL; seed creates no skills, gear, availability, crew calls or teams; no `push_tokens` table. Seed and PostGIS calls were not run. |
| g | Confirmed | See S5-S9. |
| h | Confirmed | See section 5. |
| i | Confirmed | `config.ts:15` and `:19` return `http://10.92.97.44:3000` for android and ios. Prod URL `https://api.konnect.app` is a placeholder. No `EXPO_PUBLIC_API_URL` support. |
| j | Confirmed | See section 6. |

## 3. Ranked points of failure

Verified = reproduced or directly read as a certain defect. Suspected = depends on runtime I could not run.

### Blockers and high severity

**B1. Matching query invalid in Postgres (verified, PGlite).** `crewcall.service.ts:80` `SELECT DISTINCT ...` with `ORDER BY (sum expr)` at `:125`. Error: "for SELECT DISTINCT, ORDER BY expressions must appear in select list". This breaks `GET /crew-calls/:id/matches` and the notify step after create (swallowed by `.catch` at `:62`, so no one is ever notified). Fix: drop `DISTINCT` (the joins are 1:1 per user), or select a `match_score` expression and `ORDER BY match_score DESC`.

**B2. Route shadowing (verified by reading plus uuid cast error in PGlite).** `crewcall.routes.ts:77` `GET /:id/applications` matches `/my/applications` (id = "my") before `:100`. Result: `invalid input syntax for type uuid: "my"`, HTTP 500. Fix: declare `/my/applications` and `/profile/*` before `/:id*` routes. The demo declares them first, so demo hides this.

**S1. SQL injection (verified).** `crewcall.service.ts:33-35`, no validation at the route. Fix: `ST_SetSRID(ST_MakePoint($n, $m), 4326)::geography` with numeric params plus zod schema (`z.number().min(-90).max(90)`); also validate dates, urgency, arrays.

**S2. Anyone can post into any team chat (verified).** `team.routes.ts:70-77` calls `teamService.sendMessage` (`team.service.ts:164`) with no membership check, and it broadcasts to `team:<id>`. Same service lets any user call `POST /teams` with arbitrary `member_ids` (`team.service.ts:44-60`), adding and notifying others without consent. Fix: check active membership in `sendMessage` for REST; restrict `member_ids` to accepted applicants of the owner's call.

**S3. Stale JWT claims for Shield Check (verified).** See (b). Fix: query `users.account_tier, total_raves` live in `canPostJob` and `createCrewCall`; stop trusting claims for business logic.

**P1. Matching returns nobody in practice (verified by reading).** `findMatchingCandidates` requires `up.primary_craft_id = $2` and, with a location, `ul.live_coordinates IS NOT NULL`. No UI sets craft; skills/gear/availability have no editor; `availability` is only a score bonus, not a filter (spec says "Available on those dates").

**P3. Push pipeline absent (verified).** See (c). Need: `push_tokens` table, `POST /notifications/token`, an Expo push sender, a fix of `isDevice` (use `expo-device`), and an EAS projectId.

### Medium

**S4. Upload hardening (verified by reading).** `middleware/upload.ts:15-19` keeps the client-supplied extension and trusts client `mimetype`. A file named `x.html` with `Content-Type: image/png` is stored as `.html` and served from `/uploads` (`app.ts:30`) as `text/html` (stored XSS). No magic-byte check. Local disk, no cloud storage. Fix: derive the extension from detected type, check magic bytes, or move to S3/Cloudinary.

**S5. Defaults (verified).** `config/index.ts:22` falls back to `'dev-secret-change-me'`; `app.ts:21` and `chat.service.ts:17` use `CORS_ORIGIN || '*'`; `docker-compose.yml` has a literal secret. Fix: throw on startup if `JWT_SECRET`/`CORS_ORIGIN` are unset when `NODE_ENV=production`.

**S6. Rate limits fail open when Redis is down (verified by reading).** `job.service.ts:43,62` use `safeRedisGet` (returns null when down) and `:81` skips increment. Daily caps (5/15 comments, 10 job posts) vanish silently. The global limiter (`middleware/rateLimiter.ts`) is in-memory per process, not Redis-backed, and `trust proxy` is not set. Crew calls have no daily cap at all.

**S7. Refresh-token handling (verified by reading).** Rotation exists, but no reuse detection. Expired rows are only deleted on use. `/auth/refresh` has no rate limiter (`auth.routes.ts:57`). Mobile (`api.ts:56-100`) has no refresh mutex; two parallel 401s cause the second refresh to fail with an invalid token, `clearTokens()` and a forced logout (suspected under load, logic is certain).

**S8. Free-tier Shield bypassable by sock puppets (design gap).** No email verification at register (`auth.validators.ts`); 5 fake accounts can give 5 Raves.

**S9. Sockets leak and trust (verified).** `chat.service.ts:116` sets `sender_name: user.email` (leaks email to the counterpart). `typing` events (`:165`) are not membership-checked. Chat `createRoom` and `getRoomMessages` throw plain `Error` (`:266`, `:346`), so `getRoomMessages` returns 500 instead of 403. `/crew-calls/:id/matches` is documented "poster only" but any authenticated user can call it (`crewcall.routes.ts:54-59`).

**N1. `addMember` cannot re-add a member who left (verified in PGlite).** `team.service.ts:228` plain INSERT hits `unique_team_member` and reports "already on the team".

**N2. Crew-call logic gaps (verified by reading).** `respondToApplication` does not validate `accept` or whether the application was already answered. `applyToCrewCall` ignores `expires_at` and `max_applicants`. `createTeamFromCrewCall` does not require an OPEN call and is not transactional. `createTeam` is also not transactional. No `start_date <= end_date` check.

**N3. Mobile realtime race (suspected).** `app/(tabs)/_layout.tsx:21` reads `getSocket()` once on mount; if the socket is not connected yet (`connectSocket` runs in AuthContext after login), the `notification` listener is never attached.

**N4. Packaging (verified).** `npm run build` (tsc) does not copy `.sql`; `migrate` uses ts-node so it works only with dev dependencies installed. Dockerfiles are dev-only. `npm run demo` uses `set DEMO_MODE=true&&`, Windows only. 71 changed/untracked paths are uncommitted, so GitHub has only the initial commit.

## 4. Commands run and results

| Command | Result |
|---|---|
| `backend: npx tsc --noEmit` | exit 0 |
| `mobile: npx tsc --noEmit --skipLibCheck` | exit 0 |
| `frontend: npx next build` | success; 11 routes incl. `/jobs/[jobId]`, `/profile/[userId]`; no crew-call/team routes |
| Demo server, `DEMO_MODE=true PORT=3999` | `/health` returns `demo_mode: true` |
| Demo API (login `dop@demo.com` / `demo123456`) | PASS: login, `/auth/me`, `/raves/feed`, `/jobs`, `/crafts`, `/crew-calls`, `/crew-calls/my/applications`, `/crew-calls/profile/skills`, `/teams`, `/notifications`, `/location/nearby`, `/chat/rooms`. Expected rejections behaved correctly: wrong password gives 401 `INVALID_CREDENTIALS`, POST `/jobs` without a token gives 401. `/crew-calls/:id/matches` gives 404 (route absent in demo). |
| PGlite: migrations 001-014 (PostGIS stubbed) | all OK |
| PGlite: matching query copied from `crewcall.service.ts` | FAIL (DISTINCT/ORDER BY) |
| PGlite: createCrewCall INSERT with `NULL` point | OK |
| PGlite: rave trigger; notifications with a new type; team re-add after leave | trigger OK (count = 1); new type accepted; re-add FAILS on `unique_team_member` |
| `npx expo install --check` | mismatches: `@expo/vector-icons` 14.0.2 (want ^14.0.3), `react-native` 0.74.2 (want 0.74.5), `react-native-safe-area-context` 4.10.1 (want 4.10.5) |

## 5. Demo vs real divergences (verified, `backend/src/demo/routes.ts`)

- Route order hides B2 (`/my/applications` first at `:417`).
- `POST /crew-calls` (`:484`) has no Shield Check and does not persist; `apply`, `PATCH applications/:appId`, `POST /teams`, `POST /teams/from-crew-call`, members endpoints are stateless echoes. `GET /teams/:id` always returns team 0. No filters on crew-call list (craft/city).
- `/crew-calls/:id/matches` does not exist in demo.
- Demo `POST /jobs` has no validation, no daily limits.
- Auth: demo refresh token is `demo-refresh-<userId>` (predictable; demo only). Register returns a smaller user object than the real `getMe`.
- Socket.io starts in demo mode (`server.ts:9`), but its handlers query Postgres, so chat, team chat and live notifications do not work in demo (by reading; I did not open a socket).
- Response envelope and pagination shapes match the real `{ data }` / `{ data, pagination }` helpers for the endpoints I compared (jobs, crew-calls, crafts).

## 6. Dependencies

`npm audit --omit=dev`: backend 9 vulnerabilities (1 critical: transitive `proxy-addr` via express; high: `ws` via socket.io, `zod`). Frontend 7 (1 critical: `next` 14.2.35 with many advisories, including RCE in Image Optimization; `ws` via socket.io-client; `source-map-js`). Mobile 75 (3 critical, 33 high), mostly transitive Expo tooling. Backend and frontend: `npm audit fix` is non-breaking for some; Next needs a minor/major upgrade; mobile needs the Expo SDK upgrade to clear most. Expo version warnings listed in section 4.

## 7. What is needed for an MVP on a real database

Effort: S = under a day, M = 1-3 days, L = a week or more.

### Blockers
1. Stand up Postgres + PostGIS + Redis, run `npm run migrate` and `npm run seed`, fix whatever fails on the real engine (including PostGIS DDL). **M**
2. Fix B1 (matching SQL) and B2 (route order), and test against real data. **S**
3. Fix S1 (parameterize and validate crew-call input; add zod schemas for crew calls, teams, profile). **S**
4. Fix S3 (live rave/tier lookup in Shield Check). **S**
5. Fix S2 (team message and `member_ids` authorization). **S**
6. Add onboarding/profile editor: primary craft, home location, skills, gear, availability (mobile and web), plus seed data for them. Without it matching returns nothing. **M**
7. Crew-call creation, applicant review (accept/reject) and "form team" screens on mobile. **M**
8. Production config: no default JWT secret, explicit CORS, env-driven API URLs (replace hard-coded `10.92.97.44`), a prod Dockerfile, a migration step. **S-M**

### Should-have
9. Push pipeline: `push_tokens` table and endpoint, Expo push sender on crew-call match/accept/team events, fix `isDevice` with `expo-device`, EAS projectId. **M**
10. Distinct notification types (e.g. `crew_call_match`, `crew_call_application`, `application_accepted`, `team_added`) in `NotificationType`, clients and demo. **S**
11. Upload hardening or cloud storage (S4). **M**
12. Redis-backed rate limiting that fails closed; daily cap on crew calls; refresh endpoint limiter; mobile refresh mutex (S6, S7). **S-M**
13. Web parity: crew-call and team pages. **L**
14. Automated tests and CI: matching, Shield Check, auth, team authorization; run against a real Postgres container. **M**
15. Make demo mode stateful and mirror real shapes/Shield Check (guards against drift). **S-M**
16. Dependency upgrades: `next`, `npm audit fix` (backend and frontend), Expo patch versions. **S-M**
17. Commit and push the 71 uncommitted paths to GitHub. **S**

### Nice-to-have
18. Availability as a hard filter in matching and a daily search radius per user; geographic index tuning. **S-M**
19. Email verification and anti-sockpuppet checks for Raves. **M**
20. Socket fixes: stop sending email as `sender_name`, check membership for `typing`, attach the `notification` listener after socket connect. **S**
21. Team re-join (`ON CONFLICT ... SET status='active'`), transactions around team creation, application state checks. **S**
22. Device testing of Expo Go (blocked by firewall; `scripts/allow-firewall.ps1` exists), plus interactive browser QA of the web UI (Ctrl+K, Esc, error states). **S**

## 8. Verified vs suspected

Verified (ran or read to a certain conclusion): compile results, demo API results, B1, B2 (error reproduced), S1, S2, S3, S4, S5, S6, (c) isDevice, (d), (e), (i), N1, demo divergences.
Suspected / not testable here: PostGIS behaviour (`ST_DWithin`, `geography` casting of the stored hex value in `findMatchingCandidates`), real Redis behaviour, socket behaviour on a device, mobile refresh race under load, Docker build, `seed.ts` execution (read only; all craft ids and placeholder counts checked by reading).
