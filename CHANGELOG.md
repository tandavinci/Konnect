# Changelog

All notable changes to Konnect are recorded here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [phase3-briefs-workspaces]
Rich crew call briefs, Slack-style department channels with set cards, crew packages, Verified Shoot Raves and emergency dispatch. Migrations 032-035.
### Added
- Crew call briefs (032): project format, 8 or 12 hour shift, overtime terms, perks, production-provided gear next to crew-owned gear, up to 3 screening questions answered on apply, and a brief file (PDF, PNG, JPEG, WebP up to 15 MB) in the private bucket with a magic-byte check and 300 s signed links. Jobs get the same optional brief columns without questions or files.
- Department channels and set cards (033): new teams get six channels, `#general-announcements` is read-only for crew, existing teams get the four department channels. `/callsheet` pins a call-time card with a map link and a Got it tracker (`POST /teams/:teamId/messages/:messageId/ack`, socket `team_ack`), `/wrap` marks the day shot, `/gear` sends an urgent kit request (10 a day). Notification types `TEAM_CALLSHEET`, `TEAM_GEAR_REQUEST`.
- Crew packages (034): up to three rate-card tiers per person (Crew Only, Crew + Core Kit, Full Turnkey Unit), shown on profiles, `package_tier` and `max_day_rate` filters on nearby search, package invites with a 20-a-day cap. Notification type `PACKAGE_INVITE`.
- Verified Shoot Raves (035): `raves_log.verified_shoot` and `verified_shoot_team_id`. A Rave is tagged when both people are active members of a team with a shoot day marked shot; existing Raves are tagged when `/wrap` runs or a day is set to shot. Shown as a "Verified Shoot" label on profile Rave lists on web and mobile. Counts and the Shield Check are unchanged.
- Available Today (`GET/PUT /crew-calls/profile/availability/today`) and emergency dispatch (`POST /crew-calls/:id/dispatch`): poster only, urgent calls starting within 24 hours, crew of the call's craft who are Available Today with a live location within 25 km (parameterized `ST_DWithin`), 3 a day per poster in Redis (503 when Redis is down). Notification type `CREW_CALL_EMERGENCY`, high-priority push on a new Android `urgent` channel, recorded in `push_deliveries`.
- Demo mode mirrors every new route; the parity test, the smoke script (33 steps) and Playwright specs `brief-form`, `workspace-cards`, `packages` and `dispatch` cover them.
### Changed
- Dependencies: zod 4, Next.js 15.5, Expo SDK 58 (React Native 0.88, React 19), Node 22 in CI and Dockerfiles. No critical or high `npm audit` advisories remain.
- Docker Compose: host ports from `BACKEND_HOST_PORT` and `FRONTEND_HOST_PORT`, healthchecks for the backend and frontend.
- CI runs on `phase3-briefs-workspaces`; the e2e API rate limit is 3000 per window.
### Not verified
- Real AWS S3, real Expo push delivery and a physical phone in Expo Go: see the phase 3 final report and the README known limitations.
## [demo1 / Phase 2]
Personalised feed, profile media, identity verification, the Make workspace, light and dark themes, and a demo showcase. Migrations 018-031.
### Added
- Light and dark themes from `design/tokens.json` (orange `#FE5000` accent, 60-30-10), saved per account; `npm run check:contrast` and a mobile hex guard in CI.
- First-login interest picker (intent, craft, 3-10 interests, home base, radius) with skip and nudge.
- Ranked feed with For you, Following, Rising and Nearby; posts with photos, links and tags; reactions; comments for verified users; reports; hide; reason lines; up to 3 labelled Sponsored house ads.
- Opt-in activity tracking with 90-day retention, reset and delete; learned interest affinity.
- Identity verification behind a provider interface (stub in test mode; HyperVerge adapter not verified against a live sandbox); follows and comments need a verified identity.
- Profile links (IMDb, YouTube, Vimeo, Instagram, any https) and profile media: 3 stills and 1 video of up to 60 seconds.
- Make: channels, tasks, shoot days, call sheets, private team files, scheduled Meet/Zoom calls with .ics and optional per-user Google Calendar sync (not verified against Google). Notification types `MAKE_*`, `NEW_FOLLOWER`, `POST_COMMENT_RECEIVED`.
- Demo showcase for `npm run demo`: 10 crew across Mumbai, Bengaluru, Chennai, Hyderabad, Delhi, Lisbon and London, every verification state, posts with comments, three Sponsored cards, profile media served by the demo server, a seeded Make team, and a demo-only "Preview: paid boost" toggle. README has a walkthrough.
- `npm run moderate` operator script for content reports and profile media.
- Tests for socket handlers (`join_team`, `team_send_message`, `team_typing`), pitch comment caps and the disabled paid boost.
### Changed
- Mobile Discover tab is replaced by Make; Discover opens from the search icon on Feed.
- Team socket messages broadcast through a static `getIO` import (the lazy `require` skipped the broadcast under the test runner).

### Documentation
- README rewritten as an install and usage guide (demo quick start, full install, mobile on a phone, task-based user guide, integrations, troubleshooting). Endpoint tables moved to `docs/API.md` and updated for Phase 2 routes.
## [dec12 update] - 2026-12-12

Moves the app from a demo-only prototype to a real-database app. Postgres, PostGIS, Redis and MinIO now run, and migrations 001-017, the seed, the backend tests, the smoke script and the Playwright specs were run against them.

### Added
- Crew Calls: create, edit and cancel; matching by craft, skills, gear, availability dates and radius with a match score; one-tap apply; applicant review with accept or decline.
- Teams formed from accepted applicants, with group chat over REST and Socket.io, and add, remove and rejoin of members.
- Onboarding and profile editor on web and mobile: craft, home city, live location opt-in and opt-out, skills, gear, availability, day rate.
- Six notification types: `CREW_CALL_INVITE`, `CREW_CALL_APPLICATION`, `CREW_CALL_ACCEPTED`, `CREW_CALL_REJECTED`, `TEAM_FORMED`, `TEAM_MEMBER_ADDED`.
- Push pipeline: `POST/DELETE /api/v1/notifications/token`, Expo push dispatch in batches, delivery results stored in `push_deliveries`, tap routing in the mobile app.
- S3-compatible upload provider with MinIO in local dev.
- Migrations 015 (push tokens and deliveries), 016 (refresh token families), 017 (unique chat room without a job).
- Idempotent seed: 14 users in Mumbai, Bengaluru and Chennai, 4 crew calls, 7 applications, 1 team.
- Web pages for crew calls, applications, teams, onboarding and profile edit. `Ctrl+K` entries, `g c` and `g t` shortcuts, `Esc` to close menus, drawers and dialogs.
- Tests: backend vitest suite (8 files, 35 tests), a 17-step smoke script, 9 Playwright specs.
- GitHub Actions workflow with Postgres and Redis service containers, now also triggered on `dec12`.
- Multi-stage Dockerfile, `.env.example` files, `npm run setup`, `scripts/write-mobile-env.ps1`, `scripts/allow-firewall.ps1`.

### Changed
- Real mode is the default. Demo mode needs `DEMO_MODE=true`, refuses `NODE_ENV=production`, keeps state for crew calls, teams and notifications, and has a parity test against the real API.
- Backend default port is 4000. API and socket URLs in web and mobile come from environment variables, with no built-in addresses.
- `/health` reports database and Redis state and returns 503 when either is down.
- README rewritten for real-mode setup, tests, mobile and demo.
- Non-breaking dependency fixes and Expo patch alignment.

### Fixed
- Crew call matching SQL: removed the invalid `DISTINCT` ordering, parameterized the point, made availability a filter.
- `GET /crew-calls/my/applications` was shadowed by `/:id`.
- Team chat: non-members could post, and `member_ids` accepted users who were not accepted applicants. Both now return 403.
- Socket handlers: sender name field, membership check on `typing`.
- Mobile socket listener race and concurrent token refresh.
- The build now copies the `.sql` migration files to `dist`.

### Security
- Config fails closed: no fallback JWT secret or database password, wildcard CORS rejected, missing variables stop startup.
- Shield Check reads `account_tier` and `total_raves` from the database, not the JWT.
- Crew call inputs are validated with zod. Latitude and longitude never reach SQL as text.
- Rate limits are stored in Redis and return 503 when Redis is unavailable.
- Refresh token reuse revokes the token family.
- Uploads: memory storage, content-based type check, no `/uploads` static route.

### Known issues
- Not run on a physical phone in Expo Go. Real push delivery, real AWS S3 and a GitHub Actions run are unverified.
- Email verification and fake-account checks for Raves are deferred.
- Breaking upgrades pending: Next.js, Expo SDK, socket.io-client, zod 4, uuid.
- Web `refreshUser` clears tokens on any error, so a network drop logs the user out.
- `requireTier` in `middleware/auth.ts` still reads the tier from the JWT. No route uses it.
- Rate limit message says "Try again in a minute" but the global window is 15 minutes.

## [Initial] - Initial commit

Filmmakers platform: auth, Raves, job board with pitches, location, chat, notifications.