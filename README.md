# Konnect

Konnect is a hiring, portfolio and team workspace for film crew across all 24 crafts. A director or producer posts a job or a crew call with shoot dates, location, day rate, skills and gear. Konnect lists the crew who match on craft, skills, gear, free dates and distance. The poster accepts applicants and forms a team. The team then works in Make: channels, a task board, the shoot schedule, call sheets and shared files, plus a call schedule that adds Google Meet or Zoom links to everyone's calendar. Crew keep a profile with three photos, a video of up to 60 seconds and links to IMDb, YouTube, Instagram or any other site. They collect Raves (one per person) from people they worked with. A ranked feed shows posts, people and calls that fit each person's craft and interests. Following and commenting need a verified identity. Free accounts need 5 Raves before they can post jobs or crew calls (the Shield Check). Pro and Studio accounts do not.

Konnect is a working prototype. Read [Known limitations](#known-limitations-and-what-is-not-verified) before you rely on it.

## Contents

1. [Quick start in 5 minutes (demo mode, no database)](#1-quick-start-in-5-minutes-demo-mode-no-database)
2. [Full install (real mode)](#2-full-install-real-mode)
3. [Running the mobile app](#3-running-the-mobile-app)
4. [How to use Konnect](#4-how-to-use-konnect)
5. [Optional integrations](#5-optional-integrations)
6. [Tests and CI](#6-tests-and-ci)
7. [Moderation](#7-moderation)
8. [Privacy](#8-privacy)
9. [Troubleshooting](#9-troubleshooting)
10. [Project structure](#10-project-structure)
11. [API reference](#11-api-reference)
12. [Known limitations and what is not verified](#known-limitations-and-what-is-not-verified)

Commands are for Windows PowerShell. Where bash differs, the bash line is shown too. Run commands from the repository root unless a step says otherwise.

---

## 1. Quick start in 5 minutes (demo mode, no database)

Demo mode keeps everything in memory. It needs Node.js only: no Docker, Postgres, Redis or MinIO. State resets when you stop the server. It is never the default and it refuses to run with `NODE_ENV=production`.

1. Install Node.js 20 or newer from https://nodejs.org and Git.
2. Clone and install.

   ```
   git clone https://github.com/tandavinci/Konnect.git
   cd Konnect
   git checkout demo1
   npm install
   npm run install:all
   ```

3. Create the env files. Demo mode still reads four values at startup, but it never connects to a database, so these placeholders work.

   PowerShell:

   ```
   Copy-Item backend\.env.example backend\.env
   Copy-Item frontend\.env.local.example frontend\.env.local
   ```

   bash:

   ```
   cp backend/.env.example backend/.env
   cp frontend/.env.local.example frontend/.env.local
   ```

   Open `backend/.env` and set `JWT_SECRET` to any long random text, and replace `<POSTGRES_PASSWORD>` in `DATABASE_URL` with anything. Leave `REDIS_URL` and `CORS_ORIGIN` as they are.

4. Start the demo API in one terminal.

   ```
   npm run demo
   ```

   It prints `*** DEMO MODE ENABLED ***` and listens on http://localhost:4000.

5. Start the web app in a second terminal.

   ```
   npm run dev:frontend
   ```

6. Open http://localhost:3000 and log in. Every demo account uses the password `demo123456`.

   | Login | Who | Start here |
   |-------|-----|-----------|
   | `editor@demo.com` | Rahul Verma, editor, Hyderabad. Verified, light theme, follows three people | **Open this one first.** Feed |
   | `director@demo.com` | Arun Sharma, director, Mumbai. Not verified | The interest picker on first login. Follow and Comment ask you to verify |
   | `studio@demo.com` | Lantern Reel Films, studio, Mumbai. Verified, dark theme | Make > Sunrise Road: crew |
   | `sound@demo.com` | Kavya Reddy, sound designer, Bengaluru. Verified | A full profile with photos and video |
   | `colorist@demo.com` | Sofia Marques, colorist, Lisbon | Verification pending |
   | `designer@demo.com` | Ananya Iyer, production designer, Bengaluru | Verification rejected |
   | `actor@demo.com`, `dop@demo.com`, `gaffer@demo.com`, `vfx@demo.com` | Meera Kapoor (Delhi), Priya Nair (Chennai), Mumbai, London | `dop` has 3 photos, a video and links |

7. What to click first, as `editor@demo.com`:
   - **Feed.** Read the grey reason line on each card, for example "Matches your interest: Colour and grade". Press `r` to react, `h` to hide. Three cards marked Sponsored sit at positions 6, 15 and 24.
   - **Following** and **Rising** tabs.
   - Open a post's comments. Verified accounts can comment.
   - Open Priya Nair's profile to see the three photos, the video and the links.
   - Press `Ctrl+K` and choose "Theme: toggle".
   - Log out, log in as `studio@demo.com`, open **Make**, then Sunrise Road: crew, to see channels, tasks, schedule, a published call sheet and a scheduled Meet call.

The same demo API serves the phone app and the Expo web build. See [section 3](#3-running-the-mobile-app).

Demo only: above the feed there is "Preview: paid boost (not available in this version)". It re-ranks the feed for Pro and Studio authors. The real API ignores it. Photo uploads in demo mode get a placeholder image and the video upload is simulated. Make files and Google Calendar answer "not available in demo mode".

---

## 2. Full install (real mode)

Real mode runs on Postgres 16 with PostGIS, Redis and MinIO (S3-compatible storage) in Docker. The API, the web app and the mobile app run on your machine.

### 2.1 Prerequisites

| Tool | Version | Used for |
|------|---------|----------|
| Node.js | 20 or newer (CI uses 20; 24 also works) | Backend, web, mobile |
| npm | 10 or newer (ships with Node) | Dependencies and scripts |
| Docker Desktop | Current release, running. On Linux: Docker Engine with the compose plugin | Postgres, Redis, MinIO |
| Git | Any recent version | Clone |
| Expo Go | Latest, on your phone | Optional, for the phone app |

You do not need to install ffmpeg or ffprobe. The backend bundles them (`ffmpeg-static`, `ffprobe-static`) and uses them to check profile videos.

### 2.2 Clone and install

```
git clone https://github.com/tandavinci/Konnect.git
cd Konnect
git checkout demo1
npm install
npm run install:all
npm install --prefix mobile
```

`npm install` at the root installs `concurrently`, which `npm run dev` uses. `npm run install:all` installs the backend and the web app only. The mobile app needs its own install, which is the third command.

### 2.3 Create the env files

Nothing is committed with real values. The server will not start with a missing secret or with `*` as the CORS origin.

PowerShell:

```
Copy-Item .env.example .env
Copy-Item backend\.env.example backend\.env
Copy-Item frontend\.env.local.example frontend\.env.local
```

bash:

```
cp .env.example .env
cp backend/.env.example backend/.env
cp frontend/.env.local.example frontend/.env.local
```

Generate a secret (works in PowerShell and bash):

```
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

**Root `.env`** (read by Docker Compose)

| Variable | Required | Notes |
|----------|----------|-------|
| `POSTGRES_PASSWORD` | Yes | Pick one. Must match the password inside `DATABASE_URL` in `backend/.env` |
| `JWT_SECRET` | Yes | Used by the backend container. Use the same value as in `backend/.env` |
| `MINIO_ROOT_USER` | Yes | MinIO admin user. Becomes `S3_ACCESS_KEY_ID` in `backend/.env` |
| `MINIO_ROOT_PASSWORD` | Yes | MinIO admin password. Becomes `S3_SECRET_ACCESS_KEY` in `backend/.env` |
| `CORS_ORIGIN`, `S3_BUCKET`, `S3_PUBLIC_BASE_URL`, `NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_WS_URL` | No | Only for the app containers in Compose. Commented out in the example |
| `BACKEND_HOST_PORT`, `FRONTEND_HOST_PORT` | No | Host ports for the backend and frontend containers. Defaults `4000` and `3000`; set others if those are taken |

**`backend/.env`**

| Variable | Required | Dev value or note |
|----------|----------|-------------------|
| `DATABASE_URL` | Yes | `postgresql://postgres:<POSTGRES_PASSWORD>@localhost:5434/konnect` |
| `REDIS_URL` | Yes | `redis://localhost:6380` |
| `JWT_SECRET` | Yes | Generated secret |
| `CORS_ORIGIN` | Yes | Comma-separated explicit origins. Default `http://localhost:3000,http://localhost:8082`. `*` is rejected. Add your phone's LAN origin if you use one |
| `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` | Yes for uploads | Same as `MINIO_ROOT_USER` and `MINIO_ROOT_PASSWORD` |
| `S3_ENDPOINT` | Yes for MinIO | `http://localhost:9100`. Leave empty for AWS S3 |
| `S3_BUCKET`, `S3_PUBLIC_BASE_URL` | Yes for uploads | `konnect-uploads`, `http://localhost:9100/konnect-uploads` |
| `S3_PRIVATE_BUCKET` | Yes for videos and Make files | `konnect-private`. No public read |
| `S3_REGION` | No | `us-east-1` |
| `PORT` | No | `4000` |
| `NODE_ENV` | No | `development` |
| `JWT_EXPIRES_IN`, `JWT_REFRESH_EXPIRES_IN` | No | `7d`, `30d` |
| `RATE_LIMIT_WINDOW_MS`, `RATE_LIMIT_MAX_REQUESTS` | No | `900000`, `100` |
| `TRUST_PROXY` | No | Leave empty unless the API is behind a proxy |
| `DEMO_MODE` | No | `true` only for the no-database demo. `npm run demo` sets it for you |
| `S3_PRESIGN_ENDPOINT` | No | Host that browsers and phones use for direct video uploads when it differs from `S3_ENDPOINT`, for example your LAN IP |
| `FFMPEG_PATH`, `FFPROBE_PATH` | No | Override the bundled binaries |
| `EXPO_PUSH_URL`, `EXPO_ACCESS_TOKEN` | No | Push. Default URL is already set |
| `IDENTITY_PROVIDER` | No | `stub` (default outside production) or `hyperverge` |
| `HYPERVERGE_WORKFLOW_LINK`, `HYPERVERGE_WEBHOOK_SECRET`, `HYPERVERGE_SIGNATURE_HEADER` | No | See [section 5](#5-optional-integrations) |
| `RETENTION_DAYS` | No | `90`. Raw activity events are deleted after this many days |
| `GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET`, `GOOGLE_OAUTH_REDIRECT_URI`, `CALENDAR_TOKEN_ENC_KEY` | No | Google Calendar sync. See [section 5](#5-optional-integrations) |

**`frontend/.env.local`**: `NEXT_PUBLIC_API_URL=http://localhost:4000` and `NEXT_PUBLIC_WS_URL=http://localhost:4000`. The web app has no built-in fallback and shows a setup message if these are missing.

**`mobile/.env`**: see [section 3](#3-running-the-mobile-app).

### 2.4 Ports

| Service | Host port | Why not the default |
|---------|-----------|---------------------|
| API (backend) | 4000 | Default |
| Web (Next.js) | 3000 | Default |
| Expo web and Metro | 8082 | Metro's default 8081 is often taken. 8082 is also in the default `CORS_ORIGIN` |
| Postgres | 5434 | Avoids a Postgres you may already run on 5432 |
| Redis | 6380 | Avoids a Redis on 6379 |
| MinIO API / console | 9100 / 9101 | Avoids MinIO on 9000 / 9001 |

All of these are configurable. To move a Docker service, edit its `ports:` line in `docker-compose.yml` and update the matching URL in `backend/.env` (`DATABASE_URL`, `REDIS_URL`, `S3_ENDPOINT`, `S3_PUBLIC_BASE_URL`). To move the API, set `PORT` in `backend/.env` and the URLs in `frontend/.env.local` and `mobile/.env`. To move the web app or Expo, pass a port flag and add the new origin to `CORS_ORIGIN`.

### 2.5 Set up the database and storage

Start Docker Desktop and wait until it says it is running, then:

```
npm run setup
docker compose up -d minio-init-private
```

`npm run setup` does this, in order:

1. Starts Postgres (PostGIS) and Redis and waits until both are healthy.
2. Starts MinIO, creates the public upload bucket and sets anonymous read on it.
3. Runs `npm run migrate`: migrations 001 to 031.
4. Runs `npm run seed`: 14 users with profiles, locations, skills, gear and availability, Raves, interests, 4 crew calls, applications, 1 team with 3 members, notifications and sample house ads.

Both the migration and the seed are safe to run again. The second command creates the private bucket (`konnect-private`) that profile videos and Make files use. `npm run setup` does not start that container, so run it once.

### 2.6 Start the apps

```
npm run dev
```

This starts the API on http://localhost:4000 (health check at http://localhost:4000/health) and the web app on http://localhost:3000. To run them in separate terminals use `npm run dev:backend` and `npm run dev:frontend`. For production builds see `npm run build` and `npm run start:backend` / `npm run start:frontend`.

### 2.7 Seeded logins

All seeded accounts use the password `demo123456`. The seed is for development only and refuses to run with `NODE_ENV=production`.

| Login | Craft | Tier | Use it to see |
|-------|-------|------|---------------|
| `director@demo.com` | Director | Free, 5+ Raves | Free account that passes the Shield Check: can post jobs and crew calls, up to 10 a day |
| `editor@demo.com` | Editor | Free, 5+ Raves | Member of the seeded team |
| `gaffer@demo.com`, `sound@demo.com` | Gaffer, Sound mixer | Free, 5+ Raves | Crew to apply to calls |
| `newcomer@demo.com` | Camera operator | Free, under 5 Raves | **Blocked by the Shield Check.** Posting a job or crew call returns "You need 5 Raves". Has a pending and a rejected application |
| `actor@`, `grip@`, `costume@`, `composer@`, `makeup@`, `ad@demo.com` | Other crafts | Free, under 5 Raves | Same limits as the newcomer |
| `dop@demo.com`, `colorist@demo.com` | Cinematographer, Colorist | Pro | Posts without the Raves check and without the daily cap. Pitch limit is unlimited |
| `studio@demo.com` | Producer | Studio | Owner of the seeded team "Web series finale: finishing crew" |

Verified or not: no seeded account is verified. In real mode every account starts unverified, so Follow and Comment ask you to verify first. Open **Verify identity** (account menu), tick consent and press **Start verification**. In test mode the page says "Test mode: no real ID check", and a **Finish test verification** button verifies you at once. Use **Fail the test check** to see the rejected state.

Interest picker: seeded accounts already have interests, so they skip it. Register a new account to see it.

The demo-mode accounts in [section 1](#1-quick-start-in-5-minutes-demo-mode-no-database) are different people and different states. Do not mix the two tables.

---

## 3. Running the mobile app

The mobile app reads `EXPO_PUBLIC_API_URL` and `EXPO_PUBLIC_WS_URL` from `mobile/.env`. If they are missing, the app shows a setup message. There are no built-in addresses.

### 3.1 In a browser (Expo web)

This is the tested path.

1. Make sure the API is running (`npm run dev:backend`, or `npm run demo`).
2. Create `mobile/.env` with the API address. PowerShell:

   ```
   Set-Content mobile\.env "EXPO_PUBLIC_API_URL=http://localhost:4000`nEXPO_PUBLIC_WS_URL=http://localhost:4000"
   ```

   bash:

   ```
   printf 'EXPO_PUBLIC_API_URL=http://localhost:4000\nEXPO_PUBLIC_WS_URL=http://localhost:4000\n' > mobile/.env
   ```

3. Start Expo on port 8082 and press `w`.

   ```
   cd mobile
   npx expo start --port 8082
   ```

   `npm start --prefix mobile` also works but uses Expo's default port 8081, which is not in the default `CORS_ORIGIN`. The browser runs on `http://localhost:8082`, and that origin must be in `CORS_ORIGIN`. It is by default.

### 3.2 On a phone with Expo Go

Not yet verified on a physical phone. Native photo and video pickers and uploads are untested. Expect rough edges and report them.

1. Put the phone and this computer on the same Wi-Fi.
2. Write `mobile/.env` with this computer's LAN IP. The script picks the adapter that owns the default route.

   ```
   powershell -File scripts/write-mobile-env.ps1
   ```

   Options: `-Port 4000` and `-EasProjectId <id>`. It prints the file it wrote, for example `EXPO_PUBLIC_API_URL=http://192.168.1.20:4000`. There is no bash version: write the file by hand with your LAN IP.
3. Open the firewall once. Run this in a PowerShell window opened with **Run as administrator**:

   ```
   powershell -ExecutionPolicy Bypass -File scripts/allow-firewall.ps1
   ```

   It allows inbound TCP 4000 (API), 8081, 8082 and 19000-19006 (Expo).
4. Add the LAN origin to `CORS_ORIGIN` in `backend/.env`, for example `CORS_ORIGIN=http://localhost:3000,http://localhost:8082,http://192.168.1.20:8082`. Native apps do not send a browser origin, so this matters for the web build opened from the phone's browser. Restart the backend after editing.
5. If you want to upload profile videos from the phone, set `S3_PRESIGN_ENDPOINT=http://192.168.1.20:9100` in `backend/.env` so the phone can reach MinIO. Restart the backend.
6. Start Metro bound to the LAN IP.

   PowerShell:

   ```
   cd mobile
   $env:REACT_NATIVE_PACKAGER_HOSTNAME = "192.168.1.20"
   npx expo start --lan --port 8082
   ```

   bash:

   ```
   cd mobile
   REACT_NATIVE_PACKAGER_HOSTNAME=192.168.1.20 npx expo start --lan --port 8082
   ```

7. Scan the QR code with Expo Go (Android) or the Camera app (iOS). If the QR code does not connect, open Expo Go, choose **Enter URL manually** and type `exp://192.168.1.20:8082`.

Restart Expo after every change to `mobile/.env`. If your Wi-Fi changes, your LAN IP changes: rerun `write-mobile-env.ps1`, update `CORS_ORIGIN` and restart both servers.

Real push notifications need an EAS project id in `EXPO_PUBLIC_EAS_PROJECT_ID` and a physical device. Emulators and Expo web do not receive pushes.

---

## 4. How to use Konnect

The steps below are for the web app. The phone app has the same features in tabs: Feed, Jobs, Make, Messages, Profile. On the phone, Profile holds Verify your identity, Photos, video, skills and gear, Settings and activity, My applications, My teams and the theme toggle. Discover opens from the search icon on Feed.

### 4.1 First login and the interest picker

1. Register at `/auth/register`, or log in.
2. A new account lands on the picker, five short steps: **What brings you here** (find work, hire, or both), **Your craft**, **Your interests** (pick 3 to 10 from crafts, genres and topics), **Home base**, **Nearby calls** (radius, and optional location permission from your browser).
3. **Skip for now** is allowed. The feed then shows a nudge to pick interests later. You can change interests under Edit profile.

### 4.2 Set up your profile

Open the account menu, then **Skills, gear, dates** (`/profile/edit`).

1. **Craft, home base and location.** Choose your craft and home city. Live location is optional: you can share it and stop sharing it. It is used only for distance matching.
2. **Skills.** Add skills by type: Technical, Software, Specialty or General.
3. **Gear.** Add each item with an optional brand and a type.
4. **Availability and day rate.** Add date windows (From, To), mark each Available, Tentative or Busy, and optionally enter a day rate. Producers match on these dates. **Available Today** is a one-tap switch at the top of this section: with it on and your live location shared, an urgent call within 25 km can send you an emergency alert.
5. **Crew packages.** Publish up to three rate cards, one per tier: **Crew Only**, **Crew + Core Kit** and **Full Turnkey Unit**. Each has a name, a day rate, an 8 or 12 hour shift, the gear included and what you deliver. They show on your public profile, where producers can send you a package invite.
6. **Photos and video.** Three photo slots (up to 5 MB each) and one video slot of up to 60 seconds. A shorter video is fine. The page refuses a longer video before it uploads. Photos are re-encoded with EXIF and GPS data removed. The video is checked on the server before it goes public.
7. **Links.** Up to 8 links, each a label and a full `https://` address: IMDb, YouTube, Vimeo, Instagram or any site.
8. **Interests.** The same list as the picker.

### 4.3 The feed

Open **Feed** (`g f`).

- **Tabs.** For you, Following, Rising and Nearby. Rising shows posts with reactions in the last week. Nearby needs a home city; sharing live location improves it.
- **What appears.** Posts, people to hire or work with, and crew calls. Ranking uses interest and craft overlap, who you follow, distance and freshness.
- **Reasons line.** Every card says why it is there, for example "Matches your interest: Lighting".
- **Hide.** Use the hide control on a card or press `h`. The feed learns from it, even with activity tracking off.
- **Sponsored.** At most 3 house ads per session, clearly labelled, never in the first 5 items and never on Following.
- **Caught up.** At the end you see "You're caught up".
- **Posting.** Choose **New post** (or `Ctrl+K`, then New post). A post takes text, up to 4 photos, one link and 1 to 5 interest tags.
- **Reactions.** Press the react control or `r` on the selected post.
- **Comments.** Open a post's comments. Only verified accounts can comment. Use Report on a post or comment you want moderated.

### 4.4 Verify your identity

Following people and commenting need a verified identity. Open **Verify identity** (`/verify`).

1. Read what happens, tick the consent box and press **Start verification**.
2. With the stub provider (development), the page is labelled "Test mode: no real ID check". Press **Finish test verification**.
3. With HyperVerge configured, the check opens in a new tab for an ID and face scan. The page updates when the result arrives.
4. Konnect keeps only the result. To remove the record, press **Withdraw and delete my record**.

### 4.5 Follow people

Open a profile (from the feed, Discover or search) and press **Follow**. It needs a verified identity. Followed people feed the **Following** tab. You can also give a Rave from a profile: one per person. A profile lists the Raves it received. A Rave between two people who were on the same team for a wrapped shoot day carries a **Verified Shoot** label. Raves given before the day was wrapped get the label when it is wrapped. The label does not change the Rave count or the Shield Check.

**Discover** (`g d`) finds crew near a point. Filter by craft, and by package tier and a maximum day rate to see only crew who published a matching package.

### 4.6 Post a job

1. Open **Jobs** and press **Post a job** (or `Ctrl+K`, then Post a job).
2. **Shield Check:** a Free account needs at least 5 Raves. Free accounts with 5 or more Raves can post up to 10 a day. Pro and Studio accounts post without the check or the cap. The check reads your live Rave count and tier from the database.
3. Crew open the job and pitch in a comment with text and portfolio links. Pitch caps per day: 5 (Free, under 5 Raves), 15 (Free, 5 or more), unlimited (Pro and Studio).
4. The poster presses **Message** on a pitch to open a private chat with that person. Chats are under **Messages** (`g m`).

### 4.7 Post a crew call, review applicants, form a team

1. Open **Crew calls** (`g c`) and choose **Post a crew call**. Fill in Title, Craft needed, Details, Skills, gear the crew brings, Start, Wrap, City, State, Search radius (km) and Day rate in INR (0 leaves it unlisted). The Shield Check and the 10-a-day cap apply as for jobs.
   The brief is optional: project format (Commercial, Feature, Music Video, OTT, Short), 8 or 12 hour shift, overtime terms, perks (travel, food, stay), gear production provides, up to 3 screening questions, and one brief file (moodboard, lookbook or script sides: PDF, PNG, JPEG or WebP up to 15 MB; the phone app attaches images only). The server checks the file's real type from its first bytes.
2. The call lists matching crew with a match score, based on craft, skills, gear, free dates and radius.
3. Crew open the call and press apply, then add a day rate and a note. A call with screening questions asks for an answer to each one; a call without questions applies in one tap. Applications are under **My applications**. The poster sees the answers next to each applicant.
   **Emergency dispatch.** On an urgent call that starts today or tomorrow and is pinned to a location, the poster sees **Emergency dispatch**. It alerts crew of that craft who switched on Available Today and whose live location is within 25 km, as a high-priority push. Three dispatches a day per poster.
4. The poster opens the call, reads the applicants and presses **Accept** or **Decline** on each. Crew get a notification either way.
5. Once at least one person is accepted, press **Form team from accepted crew**. This closes the call and creates a team with a group chat. The poster can add, remove or re-add members. Members can leave.
6. The team appears under **Teams** (`g t`) and in **Make**.

### 4.8 Make: the team workspace

Open **Make** (`g k`), then pick a team. Make is for teams only. Without a team it says "No team to work in yet." Tabs:

- **Channels.** A new team gets `#general`, `#general-announcements` (read-only for crew), `#call-sheets-and-locations`, `#camera-and-lighting`, `#sound-and-art` and `#dailies-and-files`. Teams made before this change keep `#announcements` under that name and get the four department channels added. Only the owner can post in read-only channels or create new channels. Type `@Full Name` to mention someone.
- **Slash commands.** `/callsheet 06:30 Film City Gate 2 @19.1663,72.8526` (owner) pins a call-time card with a map link; crew tap **Got it** and the owner sees `n of m` acknowledged. `/wrap` (owner) marks today's shoot day shot, which also gives Verified Shoot labels to Raves between team members. `/gear 2 C-stands` (any member, 10 a day) sends an urgent kit request to the team.
- **Tasks.** A board with To do, Doing, Blocked and Done. Any member can add tasks. Only the owner, the person who made the task and its assignee can change or delete it.
- **Schedule.** Shoot days. Only the owner adds or changes them.
- **Call sheets.** The owner writes a call sheet for a shoot day: general call time, scenes, crew call times, nearest hospital, emergency contact, weather and notes. **Members see it only after the owner publishes it.** Save keeps a draft.
- **Files.** Images and PDFs up to 25 MB, video and audio up to 100 MB, kept in the private bucket. Only team members can open them.
- **Calls.** Konnect schedules calls and does not host them. Create the meeting in Google Meet or Zoom, then paste its `https://` link, a title, the time and the length. Each call has **Open meeting link**, **Add to Google Calendar** (a pre-filled Google link), **Download .ics** (works with any calendar), and **Cancel call**. If you connected Google Calendar in Settings, the call is also written to your own calendar and shows "On your Google Calendar".

### 4.9 Messages and notifications

- **Messages** (`g m`) lists one-to-one chats started from job pitches. Team chat is inside the team.
- **Notifications** (bell, or `n`) lists crew call, team, Make, follower, comment, package invite and emergency dispatch events. Mark one or all as read. Each feature has its own notification type, so they never mix with Raves or comments.

### 4.10 Themes

System, Light or Dark. On the web, open `Ctrl+K` and choose **Theme: toggle**, which cycles System, Light, Dark. On the phone, use the theme toggle on Profile. The choice is saved to your account.

### 4.11 Settings: activity tracking

Open **Settings** (`g s`). Under **Activity**:

- **Tracking is off by default.** Turn it on to let the feed learn from what you see and how long you stay. Turn it off and collection stops at once.
- **Reset recommendations** clears what the feed learned. Your picked interests stay.
- **Delete my activity data** deletes recorded actions and what was learned from them. Raw actions also expire after 90 days.
- **Calendar.** Connect or disconnect Google Calendar (only if the server has it set up).

### 4.12 Keyboard shortcuts (web)

Press `?` anywhere to see the list. Plain keys are ignored while you type in a field.

| Keys | Action |
|------|--------|
| `Ctrl+K` / `Cmd+K` | Open the command menu (go to pages, post, toggle theme, log out) |
| `Esc` | Close menus, drawers, dialogs and forms |
| `g` then `f` `j` `d` `c` `t` `k` `m` `p` `s` | Go to Feed, Jobs, Discover, Crew calls, Teams, Make, Messages, Profile, Settings |
| `n` | Open or close notifications |
| `/` | Focus the search box on a page |
| `?` | Show shortcuts |
| `j` / `k` | Next or previous item in the feed |
| `r` | React to the selected post |
| `h` | Hide the selected item |

---

## 5. Optional integrations

None of these are needed to run Konnect. **None has been verified against the real service.**

| Integration | Env vars | Notes |
|-------------|----------|-------|
| **HyperVerge identity check** (not verified) | `IDENTITY_PROVIDER=hyperverge`, `HYPERVERGE_WORKFLOW_LINK`, `HYPERVERGE_WEBHOOK_SECRET`, `HYPERVERGE_SIGNATURE_HEADER` (default `x-hyperverge-signature`) | Create a hosted workflow in your HyperVerge dashboard and put its https link in `HYPERVERGE_WORKFLOW_LINK`. Konnect appends `?transactionId=<id>`. Point the vendor's webhook at `POST /api/v1/verification/webhook/hyperverge`. The server checks an HMAC-SHA256 signature with the shared secret and answers 503 without it. In production `IDENTITY_PROVIDER` is required and the stub refuses to start |
| **Google Calendar sync** (not verified) | `GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET`, `GOOGLE_OAUTH_REDIRECT_URI`, `CALENDAR_TOKEN_ENC_KEY` | In Google Cloud, enable the Calendar API and create a Web application OAuth client. Set the redirect URI to `http://localhost:4000/api/v1/calendar/google/callback` (or your API host) and use the same value in `GOOGLE_OAUTH_REDIRECT_URI`. Request the `calendar.events` scope. It is a sensitive scope, so until Google verifies the app only listed **test users** can connect: add yours on the OAuth consent screen. Generate the key with `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"`. Without the key, connect answers 503. Without any of these, Settings says Calendar is not set up. The .ics download and the Add to Google Calendar link still work |
| **AWS S3** instead of MinIO (not verified) | `S3_ENDPOINT` (empty), `S3_REGION`, `S3_BUCKET`, `S3_PRIVATE_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `S3_PUBLIC_BASE_URL` | Create two buckets. The public one needs a policy that allows anonymous read. The private one must not. `S3_PUBLIC_BASE_URL` is the public URL of the first bucket. Allow browser POST and GET (CORS) from your web and Expo origins on both buckets for video, brief and file uploads. Cloudinary is not implemented |
| **Expo push** (not verified) | `EXPO_PUBLIC_EAS_PROJECT_ID` in `mobile/.env`, optional `EXPO_ACCESS_TOKEN` in `backend/.env` | Create an EAS project (`npx eas init` in `mobile/`), put its id in `mobile/.env` and restart Expo. Test on a physical device. The app posts its Expo push token to the backend on login |

---

## 6. Tests and CI

Backend tests need the Compose Postgres and Redis running and `backend/.env` filled in. They use a separate database (`konnect_test`) and Redis db 1, so your dev data is untouched.

```
npm test --prefix backend                  # vitest: Shield Check, matching, auth, rate limits, sockets, feed, media, Make, demo parity
npm run smoke --prefix backend             # 33 steps against a running API on :4000 (BASE_URL=... for another port). Start that API with RATE_LIMIT_MAX_REQUESTS=1000: the smoke sends about 110 requests
npm run check:contrast --prefix frontend   # WCAG AA for every text and control colour pair in design/tokens.json
npm run check:theme --prefix mobile        # no static colours or stray hex in mobile code
```

Browser tests (Playwright) run against a built web app and a running API. They include `orange-share.spec.ts`, which fails if the orange `#FE5000` covers 10 percent or more of the screen on Feed, Jobs, Crew calls, Profile and Teams, in light and dark.

```
npm run build --prefix frontend
cd frontend
npx playwright install chromium --with-deps    # first time only
cd ..
npm run e2e --prefix frontend
```

Type checks and builds:

PowerShell:

```
cd backend;  npx tsc --noEmit; npm run build; cd ..
cd frontend; npx tsc --noEmit; npx next build; cd ..
cd mobile;   npx tsc --noEmit --skipLibCheck; cd ..
```

bash: replace `;` with `&&` or run one line at a time.

**Windows note.** On some Windows machines vitest workers exit with code `0xC0000409`. Files that crash pass when run alone, for example `npx vitest run test/feed.test.ts` from `backend/`. **CI on Linux is the reference result.**

GitHub Actions (`.github/workflows/ci.yml`) runs on pushes to `demo1`, `dec12` and `phase3-briefs-workspaces`. It has four jobs:

- Backend: type check, build, migrate twice (the second run must skip everything), seed, tests, API start and the smoke script, with real Postgres, Redis and MinIO.
- Frontend: contrast check, type check, `next build`.
- Mobile: theme guard, type check.
- Playwright specs in light and dark.

It generates throwaway secrets for each run, so it needs no repository secrets. Runs: https://github.com/tandavinci/Konnect/actions

---

## 7. Moderation

Reports from Report buttons go to `content_reports`. There is no admin screen. An operator works the queue from `backend/` against the database in `DATABASE_URL`:

```
npm run moderate -- --list                              # open reports
npm run moderate -- --report <report-id> --remove       # hide the post or comment, close its reports as actioned
npm run moderate -- --report <report-id> --dismiss      # keep it, close its reports as dismissed
npm run moderate -- --media <profile-media-id> --remove # take down one profile photo or video
```

Removing changes a status column (`removed`, `rejected`). Nothing is deleted.

---

## 8. Privacy

This describes what the code does. It is not legal advice. Have it reviewed before launch, including against India's Digital Personal Data Protection Act (DPDP) 2023.

- **Activity tracking is opt-in.** Impressions, dwell time and skips are recorded only after the user turns on Settings > Activity, which explains what is collected. Turning it off stops collection at once. Actions (react, hide, follow, apply) are kept because they are the user's own choices.
- **90-day retention.** Raw activity events are deleted after `RETENTION_DAYS` (90). Only per-interest counters derived from them stay. "Reset recommendations" clears those and "Delete my activity data" removes both.
- **No "who viewed your profile".** Views are never shown to other users and there is no API for it.
- **Verification stores the result only.** Konnect keeps the status, time, vendor reference and a short list of non-identifying fields (country, document type, liveness result). No ID image, face image or document number is stored. Consent is recorded before the check starts and withdrawing deletes the record.
- **Profile photos** are re-encoded with EXIF and location data stripped.

---

## 9. Troubleshooting

| Symptom | Fix |
|---------|-----|
| `docker: error during connect` or `npm run setup` hangs | Start Docker Desktop, wait until it reports running, rerun `npm run setup`. |
| Docker images cannot be pulled (timeouts, rate limit, proxy) | Check your network or proxy settings in Docker Desktop, run `docker login` to lift the anonymous pull limit, then rerun `npm run setup`. Images used: `postgis/postgis:16-3.4`, `redis:7-alpine`, a MinIO server and `cgr.dev/chainguard/minio-client`. Pull one by hand with `docker pull <image>` to see the real error. |
| Server exits with "Missing required environment variable" | Fill in `backend/.env` from `backend/.env.example`. `DATABASE_URL`, `REDIS_URL`, `JWT_SECRET` and `CORS_ORIGIN` are required. `*` is rejected. |
| `password authentication failed` | The password in `DATABASE_URL` must match `POSTGRES_PASSWORD` in the root `.env`. If you changed it after the first start, run `docker compose down -v` (this deletes dev data) and `npm run setup` again. |
| Port already in use (`EADDRINUSE`, 3000, 4000, 8082, 5434, 6380, 9100) | Find the process with `Get-NetTCPConnection -LocalPort 4000` (bash: `lsof -i :4000`) and stop it, or pick another port. Web: `npx next dev -p 3001`. Expo: `npx expo start --port 8083`. API: `PORT=` in `backend/.env`. Add any new web or Expo origin to `CORS_ORIGIN`. For Docker ports, edit `docker-compose.yml` and the URLs in `backend/.env`. |
| Web shows "The app is missing NEXT_PUBLIC_API_URL" | Create `frontend/.env.local` from `frontend/.env.local.example` and restart `next dev`. |
| "Can't reach the server" on the web or Expo web build | The API is not running, or the page's origin is not in `CORS_ORIGIN`. Check http://localhost:4000/health, then `CORS_ORIGIN`. Restart the backend after editing. |
| Phone cannot reach the API | Same Wi-Fi. `mobile/.env` has the current LAN IP (rerun `write-mobile-env.ps1`). `allow-firewall.ps1` was run once as administrator. Expo was restarted. Test `http://<LAN IP>:4000/health` in the phone's browser. |
| CORS errors after the Wi-Fi changed | Your LAN IP changed. Rerun `write-mobile-env.ps1`, put the new origin in `CORS_ORIGIN`, restart the backend and Expo. |
| Login returns 429 | The auth limiter allows 10 attempts per 15 minutes per IP. Wait, or clear the keys: `docker exec konnect-redis sh -c "redis-cli --scan --pattern 'rl:*' \| xargs -r redis-cli del"`. |
| "You've posted 10 crew calls today" in repeated test runs | Daily caps live in Redis keys `daily:*`. Delete them the same way: `docker exec konnect-redis sh -c "redis-cli --scan --pattern 'daily:*' \| xargs -r redis-cli del"`. |
| Uploads fail (photos, video, Make files) | MinIO must be running (`docker compose ps`). `S3_*` in `backend/.env` must match the MinIO credentials. Run `docker compose up -d minio-init-private` so the private bucket exists. For a phone, set `S3_PRESIGN_ENDPOINT` to the LAN address of MinIO. |
| A video is refused | It must be an MP4/MOV-type video of 60 seconds or less. The web page also refuses files over 40 MB. |
| `npm run install:all` did not install mobile | It installs only the backend and web app. Run `npm install --prefix mobile`. |
| Vitest workers crash with `0xC0000409` on Windows | Run the crashed file alone. CI on Linux is the reference. |

---

## 10. Project structure

```
konnect/
├── backend/            Express API
│   ├── src/routes/     One file per area (auth, feed, posts, make, calendar ...)
│   ├── src/services/   Business logic
│   ├── src/database/   Migrations 001-031, migrate.ts, seed.ts
│   ├── src/demo/       In-memory API for npm run demo
│   ├── src/feed/ jobs/ media/ verification/ storage/ middleware/ config/
│   ├── test/           vitest suite (27 files)
│   └── scripts/        smoke.ts, moderate.ts, seed-load.ts
├── frontend/           Next.js 14 web app (src/app pages, src/components), Playwright specs in e2e/
├── mobile/             Expo SDK 51 app (app/ screens, src/ components)
├── design/tokens.json  Colour tokens for both themes
├── docs/API.md         Endpoint reference
├── scripts/            write-mobile-env.ps1, allow-firewall.ps1, init-db.sh
├── docker-compose.yml  Postgres+PostGIS, Redis, MinIO, optional backend/frontend containers
└── .github/workflows/ci.yml
```

Tech: Next.js 15, Expo SDK 58 (React Native 0.88, React 19), Node.js 22 in CI and containers, Express, TypeScript, zod, PostgreSQL 16 with PostGIS, Redis 7, Socket.io (path `/ws`), JWT access tokens with rotating refresh tokens, S3 API storage, Expo Push API, vitest, Playwright.

---

## 11. API reference

The full endpoint tables, access rules and WebSocket events are in [docs/API.md](docs/API.md). All paths start with `/api/v1`. Areas:

`/auth`, `/raves`, `/jobs`, `/location`, `/profiles`, `/crafts`, `/chat`, `/upload`, `/notifications`, `/crew-calls`, `/teams`, `/settings`, `/interests`, `/verification`, `/follows`, `/posts`, `/feed`, `/profile-media`, `/events`, `/make`, `/calendar`.

Health check: `GET /health`.

---

## Known limitations and what is not verified

- **Phone.** The app has not run in Expo Go on a physical phone. Only the Expo web build was exercised, in both themes. Native photo and video pickers and uploads are untested.
- **Push.** Real push delivery is unverified. It needs an EAS project id and a device. Only a local stand-in for the Expo push API was used.
- **Storage.** Uploads were tested against MinIO only, not AWS S3. Cloudinary is not implemented.
- **HyperVerge.** The adapter has not run against a live sandbox. Only the stub was used.
- **Google Calendar.** Sync has not run against Google. It is covered by tests with a mocked Google. The .ics download and the Add to Google Calendar link work without it.
- **Docker.** `docker compose up -d --build backend frontend` was run once on host ports 4100 and 3100 with healthchecks and the smoke script passing. The backend container does not hot-reload from a Windows bind mount; restart it after code changes.
- **Live location.** The live-location pin on a device is not exercised.
- **Orange-share check.** `orange-share.spec.ts` covers Feed, Jobs, Crew calls, Profile and Teams. Make, Settings, Verify and Discover are not measured.
- **Deferred.** Email verification and checks against fake accounts giving Raves (the Verified Shoot label separates Raves earned on a wrapped shoot, but unverified Raves still count). Paid-tier feed boost (off; the demo has a labelled preview only). Remaining moderate advisories: backend `uuid`, mobile `minimatch` via Expo. See `npm audit`.
- **Push on Android Expo Go.** Expo Go on SDK 53 and later has no remote push on Android. Android push needs a development build (EAS); iOS Expo Go still receives it.
- **Package invites.** Invites are stored and notified, but there is no accept or decline screen yet.
- **Emergency dispatch in demo mode.** The demo has no coordinates, so it alerts crew of the right craft who are Available Today and shared a live location in that session, without a distance check.
- **Windows tests.** vitest workers sometimes crash on Windows. Linux CI is the reference.
- Web `refreshUser` clears tokens on any error, so a network drop logs the user out.

## License

Proprietary. All rights reserved.
