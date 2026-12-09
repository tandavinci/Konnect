# Konnect

Konnect is a hiring and portfolio network for film crew across all 24 crafts. A director or producer posts a crew call for specific shoot dates. Konnect lists the crew who match on craft, skills, gear, availability dates and distance, and the poster picks applicants and forms a team with a group chat. Crew build a public profile with portfolio links and collect Raves (one per person) from people they have worked with.

Alongside crew calls there is a public job board where crew pitch in comments, gated direct messaging, and a Rave-based Shield Check: free accounts need 5 Raves before they can post jobs.

The app runs against a real database by default. A no-database demo mode exists, but you have to turn it on (see [Demo mode](#demo-mode-opt-in)).

## Features

- **Real mode by default.** Postgres 16 with PostGIS, Redis and MinIO (S3-compatible storage) run from `docker-compose.yml`. `npm run setup` starts them, runs migrations 001-031 and loads seed data.
- **Light and dark themes.** Ivory/ink light mode and pitch-black dark mode with orange `#FE5000` as the one accent, from one token file (`design/tokens.json`). The choice (system, light, dark) is saved per account in Settings. `npm run check:contrast` checks every text and control pair against WCAG AA; a Playwright spec keeps orange under 10 percent of the screen.
- **First-login interests.** New accounts pick what brings them here (find work, hire, both), their craft, 3 to 10 interests (crafts, genres, topics), a home base and a nearby radius. Skipping is allowed and shows a gentle nudge later.
- **Ranked feed.** For you, Following, Rising and Nearby tabs mix posts, people to hire or work with, and crew calls, ranked by interest and craft overlap, social proximity, distance and freshness, with a one-line reason on each card ("Matches your interest: Lighting"). Posts take text, up to 4 photos, a link and 1 to 5 interest tags. Up to 3 clearly labelled Sponsored house ads per session, never in the first 5 items and never on Following. Paid-tier boosting exists in code but is off.
- **Activity learning, opt-in.** With Settings > Activity turned on, the app records which posts you see and how long you stay, to tune the feed. Off by default. Reactions, hides and follows are always used because they are actions you take.
- **Identity verification.** Following and commenting need a verified identity (face plus ID check through a vendor, HyperVerge adapter). Konnect stores only the result. Local and demo runs use a stub labelled "Test mode: no real ID check".
- **Profile media and links.** Three still photos and one video of up to 60 seconds on every profile (shorter is fine), plus links to IMDb, YouTube, Vimeo, Instagram or any https site. Photos are re-encoded with EXIF and GPS removed; videos are checked with ffprobe before they go public.
- **Make.** A workspace for each team: channels (#general, #announcements and your own), a task board, the shoot schedule, call sheets the owner publishes, shared files in a private bucket, and scheduled Google Meet or Zoom calls. Konnect does not host calls. Every call has an .ics download and an "Add to Google Calendar" link; optional Google Calendar sync writes it to each connected member's own calendar.
- **Crew Calls.** Create, edit and cancel a call with craft, dates, location, day rate, required skills and gear. Matching filters by craft, skills, gear, availability dates and radius (PostGIS) and orders by match score. Crew apply in one tap with a rate and a note. The poster reviews applicants and accepts or declines. A daily cap limits how many calls one user can post.
- **Teams.** The poster forms a team from the accepted applicants of a call. Members get a group chat (REST history plus live Socket.io). Members can be added, removed or can leave.
- **Onboarding and profile editor.** Craft, home city, optional live location, skills, gear, availability windows and day rate, on web and mobile.
- **Notifications and push.** Crew call and team events use their own types: `CREW_CALL_INVITE`, `CREW_CALL_APPLICATION`, `CREW_CALL_ACCEPTED`, `CREW_CALL_REJECTED`, `TEAM_FORMED`, `TEAM_MEMBER_ADDED`. The mobile app registers its Expo push token with the backend. The backend sends through the Expo push API and stores each delivery result.
- **Uploads.** Headshots and portfolio images go to an S3-compatible bucket. File type is checked by content, not by file name.
- **Fail-closed security.** The server will not start without `JWT_SECRET`, `DATABASE_URL`, `REDIS_URL` and an explicit `CORS_ORIGIN` (`*` is rejected). Rate limits live in Redis and return 503 when Redis is down. Refresh tokens rotate, and reusing an old one revokes the whole token family. The Shield Check reads Raves and tier from the database, not from the token.
- **Web parity.** Crew calls, applications, teams, onboarding and profile editor on the web dashboard. `Ctrl+K` / `Cmd+K` opens the command menu, `Esc` closes menus, drawers and dialogs, and `g c` / `g t` jump to Crew calls and Teams.
- **Tests and CI.** vitest + supertest on real Postgres and Redis, a 28-step smoke script against a live API, Playwright specs for the web app in both themes, and a GitHub Actions workflow.
- **Opt-in demo mode.** `npm run demo` serves in-memory, stateful showcase data without a database. A parity test compares it to the real API. See the [Demo walkthrough](#demo-walkthrough).

## Known limitations / not yet verified

- The app has not run in Expo Go on a physical phone. Only the Expo web build was exercised (both themes). Native photo and video pickers and uploads are untested on a device.
- Real push delivery is unverified. It needs an EAS project id and a physical device. Only a local stand-in for the Expo push API was used.
- Uploads were tested against MinIO only, not AWS S3. Cloudinary is not implemented.
- The HyperVerge identity adapter has not run against a live sandbox (no vendor account yet). Only the stub was used.
- Google Calendar sync has not run against Google (no OAuth client yet). It is covered by tests with a mocked Google; the .ics download and the "Add to Google Calendar" link work without it.
- Email verification and checks against fake accounts giving Raves are deferred (they need an email provider and a product rule).
- Breaking dependency upgrades are pending: Next.js (critical advisories), the Expo SDK, zod 4, uuid. See `npm audit`.
- Not exercised: live-location pin on a device and a full `docker compose up` of the backend and frontend containers.
## Tech Stack

| Layer | Technology |
|-------|-----------|
| Web | Next.js 14 (App Router), React 18, TypeScript |
| Mobile | Expo SDK 51, expo-router, React Native 0.74 |
| Backend | Node.js 20, Express, TypeScript, zod |
| Database | PostgreSQL 16 + PostGIS |
| Cache and rate limits | Redis 7 |
| Real-time | Socket.io (path `/ws`) |
| Auth | JWT access tokens with rotating refresh tokens |
| Uploads | S3 API (MinIO in local dev, AWS S3 or compatible in production) |
| Push | Expo Push API, tokens stored per user and device |
| Tests | vitest + supertest (backend), Playwright (web), `npm run smoke` (live API) |

## Project Structure

```
konnect/
├── backend/        Express API, migrations (src/database), seed, tests (test/), smoke script (scripts/)
├── frontend/       Next.js web dashboard, Playwright specs (e2e/)
├── mobile/         Expo app
├── scripts/        allow-firewall.ps1, write-mobile-env.ps1, init-db.sh
├── docker-compose.yml   Postgres+PostGIS, Redis, MinIO, and optional backend/frontend containers
└── .github/workflows/ci.yml
```

## Prerequisites

- Node.js 20 or newer and npm
- Docker Desktop (or Docker Engine with the compose plugin), running
- For a physical phone: Expo Go, and the phone on the same Wi-Fi as this machine

Default ports: API 4000, web 3000, Expo web 8082, Postgres 5434, Redis 6380, MinIO 9100 (console 9101). Postgres, Redis and MinIO use non-default host ports so they do not clash with local installs.

## Run it (real mode)

All commands run from the repository root. PowerShell, bash and zsh all work.

1. Install dependencies.

   ```
   npm install
   npm run install:all
   npm install --prefix mobile
   ```

2. Create the env files. Nothing is committed with real values and the server refuses to start with a missing secret or a `*` CORS origin.

   ```
   cp .env.example .env
   cp backend/.env.example backend/.env
   cp frontend/.env.local.example frontend/.env.local
   ```

   Fill in the blanks: `POSTGRES_PASSWORD`, `JWT_SECRET`, `MINIO_ROOT_USER`, `MINIO_ROOT_PASSWORD` in `.env`, and in `backend/.env` the same Postgres password inside `DATABASE_URL`, the same `JWT_SECRET`, and `S3_ACCESS_KEY_ID` / `S3_SECRET_ACCESS_KEY` equal to the MinIO user and password. Generate a secret with:

   ```
   node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
   ```

3. Start Postgres, Redis and MinIO, run all migrations, and load the seed data.

   ```
   npm run setup
   ```

   `setup` waits for Postgres and Redis to be healthy, creates the upload bucket, runs `npm run migrate` and `npm run seed`. Both are safe to run again.

4. Start the API and the web app.

   ```
   npm run dev
   ```

   API: http://localhost:4000 (health at `/health`). Web: http://localhost:3000.

5. Log in with a seeded account. All share the password `demo123456` (development only).

   | Email | Craft | Tier |
   |-------|-------|------|
   | director@demo.com | Director | Free |
   | dop@demo.com | Cinematographer | Pro |
   | studio@demo.com | Producer | Studio |
   | editor@, actor@, gaffer@, sound@, grip@, costume@, composer@, makeup@, ad@, newcomer@ (all `demo.com`) | Other crafts | Free |
   | colorist@demo.com | Colorist | Pro |

The compose file also defines the backend and frontend services for running the apps in containers. The steps above are the tested path.

## Mobile (Expo)

The app reads `EXPO_PUBLIC_API_URL` and `EXPO_PUBLIC_WS_URL` from `mobile/.env`. There is no built-in address, so the app shows a setup message if they are missing.

```
powershell -File scripts/write-mobile-env.ps1      # writes mobile/.env with this machine's LAN IP
npm start --prefix mobile                          # Expo dev server; press w for web, or scan the QR in Expo Go
```

`write-mobile-env.ps1` accepts `-Port` and `-EasProjectId`. Real push tokens need an EAS project id in `EXPO_PUBLIC_EAS_PROJECT_ID`. Emulators and Expo web do not receive pushes.

Windows blocks inbound connections from the phone by default. Once, from an elevated PowerShell:

```
powershell -ExecutionPolicy Bypass -File scripts/allow-firewall.ps1
```

It opens TCP 4000 (API), 8081 and 8082 (Expo). Then restart Expo after any change to `mobile/.env`.

## Tests

Backend tests need the compose Postgres and Redis running and `backend/.env` filled in. They use a separate database (`konnect_test`) and Redis db 1, so dev data is not touched.

```
npm test --prefix backend            # vitest: Shield Check, matching, auth, rate limits, sockets, feed, media, Make, demo parity
npm run smoke --prefix backend       # 28 steps against a running API on :4000
```

Browser tests run against a built web app and the running API:

```
npm run build --prefix frontend
npx playwright install chromium --with-deps    # first time only (frontend/)
npm run e2e --prefix frontend
```

Type checks and builds:

```
cd backend;  npx tsc --noEmit; npm run build
cd frontend; npx tsc --noEmit; npx next build
cd mobile;   npx tsc --noEmit --skipLibCheck; npx expo install --check
```

(Use `;` in PowerShell, `&&` or separate lines in bash.)

CI (`.github/workflows/ci.yml`) runs the backend checks with real Postgres, Redis and MinIO services, the frontend and mobile type checks, and the Playwright specs. It generates throwaway secrets for each run, so it needs no repository secrets.

## Demo mode (opt-in)

Demo mode serves in-memory data and needs no Postgres. It is never the default and it is refused when `NODE_ENV=production`.

```
npm run demo
```

Same API on port 4000. Everything keeps state until the server restarts: posts, comments, reactions, follows, settings, verification, crew calls, teams, Make and notifications. Photo uploads get a placeholder image and the video upload is simulated; Make files and Google Calendar answer "not available in demo mode". `backend/test/demo-parity.test.ts` runs one scripted session against the real API and the demo router and fails if status codes, keys or value types differ, so the web and mobile apps behave the same in both modes. `backend/test/demo-showcase.test.ts` checks the seeded showcase below.

### Demo walkthrough

Start the demo API, then the web app or Expo in a second terminal (`frontend/.env.local` or `mobile/.env` pointing at `http://localhost:4000`). Every demo login uses the password `demo123456`.

| Account | Who | What it shows |
|---------|-----|---------------|
| director@demo.com | Arun Sharma, director, Mumbai | First login: the interest picker. Not verified. |
| actor@demo.com | Meera Kapoor, actor, Delhi | First login: the interest picker. |
| editor@demo.com | Rahul Verma, editor, Hyderabad | Verified, light theme, follows three people. Best account for the feed. |
| studio@demo.com | Lantern Reel Films, studio, Mumbai | Verified, dark theme, owner of the Make team. |
| sound@demo.com | Kavya Reddy, sound designer, Bengaluru | Verified, dark theme, full profile media. |
| colorist@demo.com | Sofia Marques, colorist, Lisbon | Verification pending. |
| designer@demo.com | Ananya Iyer, production designer, Bengaluru | Verification rejected. |
| dop@demo.com, gaffer@demo.com, vfx@demo.com | Chennai, Mumbai, London | Not verified. Priya Nair (dop) has 3 photos, a video and links. |

1. **Interest picker.** Log in as `director@demo.com`. You land on "Step 1 of 5: What brings you here". Pick an intent, craft, 3 or more interests, home base and radius, or press Skip for now.
2. **Themes.** Switch between System, Light and Dark from the account menu on web (or `Ctrl+K`), or Profile > Theme on mobile. `editor@demo.com` opens in light, `studio@demo.com` in dark.
3. **Feed.** Log in as `editor@demo.com`. For you mixes posts, crew calls and people, each with a reason line such as "Matches your interest: Colour and grade". Three cards marked Sponsored appear at positions 6, 15 and 24. Open a post's comments; reacting and commenting work (comments need a verified account). Following shows posts from the three people this account follows. Rising sorts by reactions.
4. **Boost preview (demo only).** Above the feed, "Preview: paid boost (not available in this version)" re-ranks with the 1.10 multiplier for Pro and Studio authors and adds "(Preview: boosted)" to their reason line. The real API ignores the flag and the real setting stays off.
5. **Profile media and links.** Open Priya Nair (search icon on mobile, Discover on web, or her post in the feed). Three stills, a short showreel with a poster, and IMDb, YouTube and Instagram links. The images and the clip come from the demo server, nothing is loaded from other sites.
6. **Verification.** On `director@demo.com`, Follow or Comment asks you to verify. The Verify page is labelled "Test mode: no real ID check"; tick consent and the stub verifies at once. Log in as `colorist@demo.com` (pending) and `designer@demo.com` (rejected) to see those states.
7. **Make.** Log in as `studio@demo.com` and open Make > Sunrise Road: crew. Channels #general and #announcements, a task board (todo, doing, blocked, done), two upcoming shoot days, a published call sheet with crew call times and the nearest hospital, and a scheduled Google Meet call with "Download .ics" and "Add to Google Calendar".
8. **Activity consent.** Settings > Activity has the opt-in toggle, "Reset recommendations" and "Delete my activity data".

## Configuration

`backend/.env.example` lists every variable with no secret values. The Phase 2 ones:

| Variable | Needed for | Default / note |
|----------|-----------|----------------|
| `S3_PRIVATE_BUCKET` | Pending profile videos and Make files. No anonymous read. | `konnect-private`, created by `npm run setup` |
| `S3_PRESIGN_ENDPOINT` | Direct browser/phone uploads when the S3 host they see differs from `S3_ENDPOINT` | empty |
| `FFMPEG_PATH`, `FFPROBE_PATH` | Video checks and poster frames | bundled `ffmpeg-static` / `ffprobe-static` |
| `RETENTION_DAYS` | Raw activity events are deleted after this many days | `90` |
| `IDENTITY_PROVIDER` | `stub` (test mode) or `hyperverge`. Production refuses the stub. | `stub` outside production |
| `HYPERVERGE_WORKFLOW_LINK`, `HYPERVERGE_WEBHOOK_SECRET`, `HYPERVERGE_SIGNATURE_HEADER` | Real identity checks | empty; webhook answers 503 without the secret |
| `GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET`, `GOOGLE_OAUTH_REDIRECT_URI` | Optional Google Calendar sync | empty; Settings > Calendar says it is not set up |
| `CALENDAR_TOKEN_ENC_KEY` | Encrypts stored Google refresh tokens (32 random bytes, base64) | empty; connect answers 503 |

## Moderation

Reports from Report buttons go to `content_reports`. There is no admin screen; an operator works the queue from `backend/` against the database in `DATABASE_URL`:

```
npm run moderate -- --list                              # open reports
npm run moderate -- --report <report-id> --remove       # hide the post or comment, close its reports as actioned
npm run moderate -- --report <report-id> --dismiss      # keep it, close its reports as dismissed
npm run moderate -- --media <profile-media-id> --remove # take down one profile photo or video
```

Removing changes a status column (`removed`, `rejected`); nothing is deleted.

## Privacy

This describes what the code does. It is not legal advice; have it reviewed before launch, including against India's Digital Personal Data Protection Act (DPDP) 2023.

- **Activity tracking is opt-in.** Impressions, dwell time and skips are recorded only after the user turns on Settings > Activity, which explains what is collected. Turning it off stops collection at once. Actions (react, hide, follow, apply) are kept because they are the user's own choices.
- **90-day retention.** Raw activity events are deleted after `RETENTION_DAYS` (90). Only per-interest counters derived from them stay, and "Reset recommendations" clears those. "Delete my activity data" removes both.
- **No "who viewed your profile".** Views are never shown to other users and there is no API for it.
- **Verification stores the result only.** Konnect keeps the status, time, vendor reference and a short list of non-identifying fields (country, document type, liveness result). No ID image, face image or document number is stored. Consent is recorded before the check starts and withdrawing deletes the record.
- **Profile photos** are re-encoded with EXIF and location data stripped.

## Troubleshooting

| Symptom | Fix |
|---------|-----|
| `docker: error during connect` or `npm run setup` hangs | Start Docker Desktop, wait until it reports running, rerun `npm run setup`. |
| Server exits with "Missing required environment variable" | Fill in `backend/.env` from `backend/.env.example`. Wildcard origins are rejected. |
| `password authentication failed` | The password in `DATABASE_URL` must match `POSTGRES_PASSWORD` in the root `.env`. If you changed it after the first start, run `docker compose down -v` (this deletes dev data) and `npm run setup` again. |
| Web shows "The app is missing NEXT_PUBLIC_API_URL" | Create `frontend/.env.local` from `frontend/.env.local.example` and restart `next dev`. |
| Login returns 429 | The auth limiter allows 10 attempts per 15 minutes per IP. Wait, or clear the keys: `docker exec konnect-redis sh -c "redis-cli --scan --pattern 'rl:*' \| xargs -r redis-cli del"`. |
| "You've posted 10 crew calls today" in repeated test runs | Daily caps live in Redis keys `daily:*`. Delete them to reset. |
| Phone cannot reach the API | Same Wi-Fi, `mobile/.env` has the current LAN IP (rerun `write-mobile-env.ps1`), firewall script run once, Expo restarted. |
| Port 3000 or 8082 already in use | Stop the other process, or pick another port (`npx next dev -p 3001`, `npx expo start --port 8083`) and add it to `CORS_ORIGIN`. |
| Uploads fail | MinIO must be running (`docker compose ps`) and `S3_*` in `backend/.env` must match the MinIO credentials. |

## API Endpoints

### Auth
| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/api/v1/auth/register` | Create account |
| POST | `/api/v1/auth/login` | Login, get tokens |
| POST | `/api/v1/auth/refresh` | Refresh access token |
| POST | `/api/v1/auth/change-password` | Change password |
| POST | `/api/v1/auth/logout` | Invalidate tokens |
| GET | `/api/v1/auth/me` | Get current user |

### Raves (Karma System)
| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/api/v1/raves/:receiverId` | Give a Rave |
| DELETE | `/api/v1/raves/:receiverId` | Revoke a Rave |
| GET | `/api/v1/raves/check/:receiverId` | Check if raved |
| GET | `/api/v1/raves/user/:userId` | User's received raves |
| GET | `/api/v1/raves/feed` | Velocity-ranked feed |
| GET | `/api/v1/raves/leaderboard` | Top raved users |

### Jobs & Comments
| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/api/v1/jobs` | Create job (shield check) |
| GET | `/api/v1/jobs` | List jobs (filterable) |
| GET | `/api/v1/jobs/:id` | Job details |
| PATCH | `/api/v1/jobs/:id` | Update job |
| POST | `/api/v1/jobs/:id/comments` | Pitch on a job |
| GET | `/api/v1/jobs/:id/comments` | Get pitches |
| DELETE | `/api/v1/jobs/:id/comments/:commentId` | Delete a pitch |

### Location (PostGIS)
| Method | Endpoint | Description |
|--------|----------|-------------|
| PUT | `/api/v1/location/home` | Set home location |
| PUT | `/api/v1/location/live` | Update GPS coords |
| DELETE | `/api/v1/location/live` | Stop sharing live location |
| GET | `/api/v1/location/me` | Get my location |
| GET | `/api/v1/location/nearby` | Find nearby crew |
| GET | `/api/v1/location/search` | Search by city |
| GET | `/api/v1/location/hubs` | Film hub cities |

### Crew Calls
| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/api/v1/crew-calls` | Post a call (Shield Check, daily cap per user) |
| GET | `/api/v1/crew-calls` | Open calls (`craft_id`, `city`, `urgency`) |
| GET | `/api/v1/crew-calls/:id` | Call details |
| PUT / DELETE | `/api/v1/crew-calls/:id` | Edit or cancel (poster only) |
| GET | `/api/v1/crew-calls/:id/matches` | Matching crew (poster only) |
| POST | `/api/v1/crew-calls/:id/apply` | Apply with rate and note |
| GET | `/api/v1/crew-calls/:id/applications` | Applicants (poster only) |
| PATCH | `/api/v1/crew-calls/applications/:appId` | Accept or decline (`{ accept }`) |
| GET | `/api/v1/crew-calls/my/applications` | My applications |
| GET / POST | `/api/v1/crew-calls/profile/skills`, `/equipment`, `/availability` | List and add skills, gear and availability for matching |
| DELETE | `/api/v1/crew-calls/profile/skills/:skillId`, `/equipment/:equipmentId`, `/availability/:availabilityId` | Remove one entry |

### Teams
| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/api/v1/teams/from-crew-call` | Form a team from accepted applicants |
| POST | `/api/v1/teams` | Create a team |
| GET | `/api/v1/teams`, `/api/v1/teams/:id` | My teams, team with members |
| GET / POST | `/api/v1/teams/:id/messages` | Group chat history and send |
| POST / DELETE | `/api/v1/teams/:id/members[/:userId]` | Add, remove or leave |


### Profiles & Crafts
| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/v1/profiles/:userId` | Public profile |
| PUT | `/api/v1/profiles/me` | Update my craft, bio, portfolio and home city |
| GET | `/api/v1/crafts` | All crafts (grouped) |
| GET | `/api/v1/crafts/:id` | One craft |

### Chat
| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/api/v1/chat/rooms` | Create chat room |
| GET | `/api/v1/chat/rooms` | My chat rooms |
| GET | `/api/v1/chat/rooms/:id/messages` | Room messages |

### Notifications
| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/v1/notifications` | My notifications |
| GET | `/api/v1/notifications/unread-count` | Unread badge count |
| PATCH | `/api/v1/notifications/:id/read` | Mark as read |
| POST | `/api/v1/notifications/read-all` | Mark all read |
| POST / DELETE | `/api/v1/notifications/token` | Register or remove this device's Expo push token |

### Uploads
| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/api/v1/upload/headshot` | Upload profile image |
| POST | `/api/v1/upload/portfolio` | Upload portfolio images |

## Access Control Matrix

| Action | Free (<5 Raves) | Free (>=5 Raves) | Pro/Studio |
|--------|----------------|-----------------|------------|
| Showcase uploads | Unlimited | Unlimited | Unlimited (Boosted) |
| Give Rave | 1 per user | 1 per user | 1 per user |
| Comment on Job | 5/day | 15/day | Unlimited |
| Post Job | Blocked | 10/day | Unlimited |
| Initiate DM | Via job comment | Via job comment | Any comment |

## WebSocket Events

Connect with Socket.io to the API URL (`http://localhost:4000`) with path `/ws` and the access token.

| Event | Direction | Description |
|-------|-----------|-------------|
| `join_room` | Client -> Server | Join a chat room |
| `join_team`, `team_send_message` | Client -> Server | Join and write to a team chat |
| `team_message` | Server -> Client | New team chat message |
| `send_message` | Client -> Server | Send a message |
| `mark_read` | Client -> Server | Mark messages read |
| `typing` | Client -> Server | Typing indicator |
| `new_message` | Server -> Client | New message in room |
| `notification` | Server -> Client | Push notification |
| `message_notification` | Server -> Client | Unread message alert |
| `messages_read` | Server -> Client | Read receipt |

## Key Algorithms

### Rave Velocity Score

Content ranking uses time-decay scoring:

```
Score = total_raves / (hours_since_posted)^1.5
```

Fresh profiles with many raves rank higher in the feed.

### Shield Check (Job Posting)

```
IF account_tier > 0 → Allow
ELSE IF total_raves >= 5 → Allow (max 10/day)
ELSE → HTTP 403
```

## License

Proprietary. All rights reserved.
