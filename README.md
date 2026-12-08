# Konnect

Konnect is a hiring and portfolio network for film crew across all 24 crafts. A director or producer posts a crew call for specific shoot dates. Konnect lists the crew who match on craft, skills, gear, availability dates and distance, and the poster picks applicants and forms a team with a group chat. Crew build a public profile with portfolio links and collect Raves (one per person) from people they have worked with.

Alongside crew calls there is a public job board where crew pitch in comments, gated direct messaging, and a Rave-based Shield Check: free accounts need 5 Raves before they can post jobs.

The app runs against a real database by default. A no-database demo mode exists, but you have to turn it on (see [Demo mode](#demo-mode-opt-in)).

## Features

- **Real mode by default.** Postgres 16 with PostGIS, Redis and MinIO (S3-compatible storage) run from `docker-compose.yml`. `npm run setup` starts them, runs migrations 001-017 and loads seed data.
- **Crew Calls.** Create, edit and cancel a call with craft, dates, location, day rate, required skills and gear. Matching filters by craft, skills, gear, availability dates and radius (PostGIS) and orders by match score. Crew apply in one tap with a rate and a note. The poster reviews applicants and accepts or declines. A daily cap limits how many calls one user can post.
- **Teams.** The poster forms a team from the accepted applicants of a call. Members get a group chat (REST history plus live Socket.io). Members can be added, removed or can leave.
- **Onboarding and profile editor.** Craft, home city, optional live location, skills, gear, availability windows and day rate, on web and mobile.
- **Notifications and push.** Crew call and team events use their own types: `CREW_CALL_INVITE`, `CREW_CALL_APPLICATION`, `CREW_CALL_ACCEPTED`, `CREW_CALL_REJECTED`, `TEAM_FORMED`, `TEAM_MEMBER_ADDED`. The mobile app registers its Expo push token with the backend. The backend sends through the Expo push API and stores each delivery result.
- **Uploads.** Headshots and portfolio images go to an S3-compatible bucket. File type is checked by content, not by file name.
- **Fail-closed security.** The server will not start without `JWT_SECRET`, `DATABASE_URL`, `REDIS_URL` and an explicit `CORS_ORIGIN` (`*` is rejected). Rate limits live in Redis and return 503 when Redis is down. Refresh tokens rotate, and reusing an old one revokes the whole token family. The Shield Check reads Raves and tier from the database, not from the token.
- **Web parity.** Crew calls, applications, teams, onboarding and profile editor on the web dashboard. `Ctrl+K` / `Cmd+K` opens the command menu, `Esc` closes menus, drawers and dialogs, and `g c` / `g t` jump to Crew calls and Teams.
- **Tests and CI.** vitest + supertest on real Postgres and Redis, a 17-step smoke script against a live API, Playwright specs for the web app, and a GitHub Actions workflow.
- **Opt-in demo mode.** `npm run demo` serves in-memory, stateful data without a database. A parity test compares it to the real API.

## Known limitations / not yet verified

- The app has not run in Expo Go on a physical phone. Only the Expo web build over the LAN was exercised.
- Real push delivery is unverified. It needs an EAS project id and a physical device. Only a local stand-in for the Expo push API was used.
- Uploads were tested against MinIO only, not AWS S3. Cloudinary is not implemented.
- The GitHub Actions workflow has not completed a run on GitHub yet. It passes actionlint.
- Email verification and checks against fake accounts giving Raves are deferred (they need an email provider and a product rule).
- Breaking dependency upgrades are pending: Next.js (critical advisories), the Expo SDK, socket.io-client, zod 4, uuid. See `npm audit`.
- Not exercised: socket handler edge cases, the 11th-crew-call daily cap, the pitch comment caps, live-location pin on a device, mobile edit/cancel buttons, and a full `docker compose up` of the backend and frontend containers.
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
npm test --prefix backend            # vitest: Shield Check, matching, auth, rate limits, teams, push, demo parity
npm run smoke --prefix backend       # 17 steps against a running API on :4000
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

Same API, same demo logins as above. Crew calls, applications, teams, notifications and profile tags keep state until the server restarts. Uploads, location search and chat history are canned. `backend/test/demo-parity.test.ts` runs one scripted session against the real API and the demo router and fails if status codes, keys or value types differ, so the web and mobile apps behave the same in both modes.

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
