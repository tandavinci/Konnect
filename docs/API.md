# Konnect API reference

All paths start with `/api/v1`. They match the files in `backend/src/routes/`. Send `Authorization: Bearer <access token>` unless the table says Public. Errors have the shape `{ error: { code, message, details } }`. Lists take `?page=1&limit=20` unless the feed or messages row says otherwise. Rate limit headers are `X-RateLimit-Limit`, `X-RateLimit-Remaining` and `X-RateLimit-Reset`.

`npm run demo` serves the same paths from memory. Make files and Google Calendar answer "not available in demo mode" there.

## Auth (`/auth`)
| Method | Path | Description |
|--------|------|-------------|
| POST | `/auth/register` | Create account |
| POST | `/auth/login` | Log in, get access and refresh tokens |
| POST | `/auth/refresh` | Rotate the refresh token. Reusing an old one revokes the whole family |
| POST | `/auth/change-password` | Change password |
| POST | `/auth/logout` | Revoke tokens |
| GET | `/auth/me` | Current user, tier, Raves, settings |

## Raves (`/raves`)
| Method | Path | Description |
|--------|------|-------------|
| POST / DELETE | `/raves/:receiverId` | Give or revoke a Rave (one per pair). The response carries `verified_shoot` |
| GET | `/raves/check/:receiverId` | Have I raved this person |
| GET | `/raves/user/:userId` | Raves a user received. Each row has `verified_shoot`: true when giver and receiver are active members of the same team and that team has a shoot day marked `shot` (by `/wrap` or by hand). Existing Raves are tagged when a day is wrapped. The Rave count and the Shield Check are unchanged |
| GET | `/raves/feed` | Rave-velocity ranked list |
| GET | `/raves/leaderboard` | Most raved users |

## Jobs and pitches (`/jobs`)
| Method | Path | Description |
|--------|------|-------------|
| POST | `/jobs` | Post a job (Shield Check) |
| GET | `/jobs` | List jobs (`craft_id`, `status`, `poster_id`) |
| GET / PATCH | `/jobs/:jobId` | Details, update |
| POST / GET | `/jobs/:jobId/comments` | Pitch on a job, list pitches (daily cap 5, 15, unlimited by tier) |
| DELETE | `/jobs/:jobId/comments/:commentId` | Delete a pitch |

## Location (`/location`)
| Method | Path | Description |
|--------|------|-------------|
| PUT | `/location/home` | Set home city and state |
| PUT / DELETE | `/location/live` | Share or stop sharing live coordinates |
| GET | `/location/me` | My location |
| GET | `/location/nearby` | Crew within a radius (PostGIS). Optional `package_tier` (`crew_only`, `crew_core_kit`, `full_turnkey`) and `max_day_rate`; rows carry `packages[]` |
| GET | `/location/search` | Search by city |
| GET | `/location/hubs` | Film hub cities |

## Crew calls (`/crew-calls`)
| Method | Path | Description |
|--------|------|-------------|
| POST | `/crew-calls` | Post a call (Shield Check, daily cap for free accounts). Brief fields: `project_type` (Commercial, Feature, Music Video, OTT, Short), `shift_hours` (8 or 12), `overtime_policy`, `perks` (travel, food, stay), `production_gear`, `screening_questions` (up to 3, `[{ text }]`). `required_equipment` is gear the crew owns and brings |
| GET | `/crew-calls` | Open calls (`craft_id`, `city`, `urgency`) |
| GET | `/crew-calls/:id` | Call details |
| PUT / DELETE | `/crew-calls/:id` | Edit or cancel (poster only) |
| GET | `/crew-calls/:id/matches` | Matching crew with match score (poster only) |
| POST | `/crew-calls/:id/dispatch` | Emergency dispatch (poster only). The call must be `urgent`, start today or tomorrow and have a map point. Notifies crew of the call's craft who are Available Today and whose live location is within 25 km, as `CREW_CALL_EMERGENCY` with a high-priority push on the Android `urgent` channel. Returns `{ notified, radius_km }`. Errors: 403 `FORBIDDEN`, 400 `NOT_URGENT` / `NOT_WITHIN_24H` / `NO_LOCATION` / `CALL_CLOSED`, 429 after 3 a day, 503 when Redis is down |
| POST | `/crew-calls/:id/apply` | Apply with rate and note. `answers` `[{ question_id, answer }]` must cover every screening question (400 `ANSWERS_REQUIRED`); a call with no questions applies in one tap |
| POST | `/crew-calls/:id/brief/init` | Start a brief file upload (poster only): presigned POST to the private bucket. PDF, PNG, JPEG or WebP, up to 15 MB, 20 per day |
| POST | `/crew-calls/:id/brief/complete` | Check the file's magic bytes and attach it, body `{ key, name, mime }` (poster only) |
| GET | `/crew-calls/:id/brief/url` | Signed link to the brief file, valid 300 s (signed-in users) |
| GET | `/crew-calls/:id/applications` | Applicants (poster only) |
| PATCH | `/crew-calls/applications/:appId` | Accept or decline, body `{ accept }` |
| GET | `/crew-calls/my/applications` | My applications |
| GET, POST | `/crew-calls/profile/skills` | List, add skills |
| DELETE | `/crew-calls/profile/skills/:skillId` | Remove a skill |
| GET, POST | `/crew-calls/profile/equipment` | List, add gear |
| DELETE | `/crew-calls/profile/equipment/:equipmentId` | Remove gear |
| GET, POST | `/crew-calls/profile/availability` | List, add availability windows |
| DELETE | `/crew-calls/profile/availability/:availabilityId` | Remove a window |
| GET, PUT | `/crew-calls/profile/availability/today` | Read or toggle Available Today. PUT body `{ available: boolean }` adds or removes a one-day `available` window for today; both return `{ available_today }` (true when any available window covers today) |

## Teams (`/teams`)
| Method | Path | Description |
|--------|------|-------------|
| POST | `/teams` | Create a team |
| POST | `/teams/from-crew-call` | Form a team from accepted applicants |
| GET | `/teams`, `/teams/:teamId` | My teams, one team with members |
| GET, POST | `/teams/:teamId/messages` | Group chat history, send. Optional `channel_id`. Slash commands: `/callsheet HH:MM place [@lat,lng]` (owner, pins a `callsheet_card`), `/wrap` (owner, marks today's shoot day `shot`, posts a `wrap_card` and tags Verified Shoot Raves), `/gear text` (any member, `gear_alert`, 10 a day, 503 when Redis is down). Messages return `message_type`, `card`, `pinned_at`, `ack_count`, `acked_by_me`. Read-only channels accept owner posts only (403) |
| POST | `/teams/:teamId/messages/:messageId/ack` | Acknowledge a call-sheet card (members, idempotent) |
| POST | `/teams/:teamId/members` | Add a member |
| DELETE | `/teams/:teamId/members/:userId` | Remove a member, or leave |

## Profiles, crafts, chat, notifications, uploads
| Method | Path | Description |
|--------|------|-------------|
| GET | `/profiles/:userId` | Public profile (Public) |
| PUT | `/profiles/me`, `/profiles` | Update my craft, bio, portfolio and home city |
| GET, PUT | `/profiles/me/links` | My links (up to 8 https links) |
| GET | `/crafts`, `/crafts/:id` | Crafts grouped by department, one craft |
| POST | `/chat/rooms` | Create a 1-on-1 room |
| GET | `/chat/rooms` | My rooms |
| GET | `/chat/rooms/:roomId/messages` | Room messages |
| GET | `/notifications`, `/notifications/unread-count` | List, unread badge |
| PATCH | `/notifications/:id/read` | Mark one read |
| POST | `/notifications/read-all` | Mark all read |
| POST, DELETE | `/notifications/token` | Register or remove this device's Expo push token |
| POST | `/upload/headshot`, `/upload/portfolio` | Upload profile or portfolio images |

## Feed, posts, follows, interests (Phase 2)
| Method | Path | Description |
|--------|------|-------------|
| GET | `/feed` | Ranked items. `?filter=for_you\|following\|rising\|nearby&cursor=&limit=20`. Each item has a `reason`. The last page has `caught_up` |
| POST | `/feed/hide` | Hide a post, person or crew call |
| POST | `/posts` | Create a post (text, up to 4 photos, link, 1 to 5 tags) |
| GET, DELETE | `/posts/:id` | Read, delete my post |
| POST, DELETE | `/posts/:id/react` | React, remove reaction |
| POST | `/posts/:id/report` | Report a post |
| GET | `/posts/:id/comments` | Comments |
| POST | `/posts/:id/comments` | Comment (verified identity required) |
| DELETE | `/posts/:id/comments/:commentId` | Delete a comment |
| POST | `/posts/:id/comments/:commentId/report` | Report a comment |
| GET, POST, DELETE | `/follows/:userId` | Is following, follow (verified identity required), unfollow |
| GET | `/interests` | Interest catalogue (Public) |
| GET, PUT | `/interests/me` | My interests (3 to 10) |
| POST | `/interests/skip` | Skip the picker |
| POST | `/events` | Activity events (stored only when tracking is on) |

## Settings and verification
| Method | Path | Description |
|--------|------|-------------|
| GET, PUT | `/settings` | Theme, intent, activity tracking |
| POST | `/settings/activity/reset` | Reset recommendations |
| DELETE | `/settings/activity` | Delete my activity data |
| GET | `/verification/status` | Verification state |
| POST | `/verification/start` | Start a check (needs consent) |
| POST | `/verification/stub/complete` | Finish the test-mode check (stub provider only) |
| DELETE | `/verification` | Withdraw and delete my record |
| POST | `/verification/webhook/:provider` | Vendor callback, signature checked (Public) |

## Profile media (`/profile-media`)
| Method | Path | Description |
|--------|------|-------------|
| GET | `/profile-media` | My photos and video |
| POST | `/profile-media/stills/:slot` | Upload photo in slot 1 to 3 |
| POST | `/profile-media/video/init` | Get a presigned upload URL for the video |
| POST | `/profile-media/video/complete` | Check the uploaded video (length, type) and publish it |
| DELETE | `/profile-media/:slot` | Remove a photo or the video |

## Make (`/make/teams/:teamId/...`)
All routes below need team membership. A team formed from now on gets six channels: `#general`, `#general-announcements` (slug `announcements`, read-only for crew), `#call-sheets-and-locations`, `#camera-and-lighting`, `#sound-and-art` and `#dailies-and-files`. Only the team owner can create channels, add, change or delete shoot days, edit and publish call sheets, and post in read-only channels. Changing a shoot day's status to `shot` tags Verified Shoot Raves between the team's members. Any member can post messages, manage tasks (edit or delete limited to the owner, the creator and the assignee), upload files and schedule calls.

| Method | Path | Description |
|--------|------|-------------|
| GET, POST | `/channels` | List, create channels |
| POST | `/channels/:id/read` | Mark a channel read |
| GET, POST | `/messages` | Channel messages, post |
| GET, POST | `/tasks` | List, create tasks |
| PATCH, DELETE | `/tasks/:id` | Update status or fields, delete |
| GET, POST | `/shoot-days` | List, create shoot days |
| PATCH, DELETE | `/shoot-days/:id` | Update, delete |
| GET, PUT | `/shoot-days/:dayId/call-sheet` | Read, save the call sheet for a day |
| GET | `/call-sheets`, `/call-sheets/:id` | List, read |
| POST | `/call-sheets/:id/publish` | Publish (owner only) |
| GET | `/files` | List files |
| POST | `/files/init`, `/files/complete` | Start and finish an upload to the private bucket |
| GET | `/files/:id/url` | Short-lived download URL |
| DELETE | `/files/:id` | Delete a file |
| GET, POST | `/calls` | List, schedule a call (Meet, Zoom or other https link) |
| PATCH, DELETE | `/calls/:id` | Update, cancel |
| GET | `/calls/:id/ics` | Download the .ics file |
| POST | `/calls/:id/ics-link` | Signed 5-minute link to the .ics |
| GET | `/make/ics/:callId?u&exp&sig` | Download through a signed link, no Bearer header (path is `/make/ics/...`) |

## Crew packages (`/packages`)
| Method | Path | Description |
|--------|------|-------------|
| GET | `/packages/user/:userId` | A user's published packages |
| GET | `/packages/mine` | My packages |
| POST | `/packages` | Publish a tier: `title`, `tier_type` (`crew_only`, `crew_core_kit`, `full_turnkey`), `day_rate`, `shift_hours` (8 or 12), `gear_included`, `deliverables`. One per tier, three at most (400 `PACKAGE_LIMIT`, 409 `DUPLICATE_TIER`) |
| PATCH, DELETE | `/packages/:id` | Edit, delete (owner only) |
| POST | `/packages/:id/invite` | Invite the owner to a package, body `{ crew_call_id?, message? }`. Notification `PACKAGE_INVITE`; 20 a day (429, 503 when Redis is down) |
## Calendar (`/calendar`)
| Method | Path | Description |
|--------|------|-------------|
| GET | `/calendar/status` | Is Google Calendar set up and connected |
| POST | `/calendar/google/connect` | Get the Google consent URL |
| GET | `/calendar/google/callback` | Google redirects here (Public, state checked) |
| DELETE | `/calendar/google` | Disconnect |

## Access control

| Action | Free (<5 Raves) | Free (5+ Raves) | Pro / Studio |
|--------|-----------------|-----------------|--------------|
| Post a job or crew call | Blocked (403) | Up to 10 a day | Unlimited |
| Pitch on a job | 5 a day | 15 a day | Unlimited |
| Give a Rave | 1 per person | 1 per person | 1 per person |
| Follow or comment on a post | Verified identity | Verified identity | Verified identity |

The Shield Check reads tier and Raves from the database on every request, not from the token.

## WebSocket

Socket.io on the API URL, path `/ws`, access token in the handshake.

| Event | Direction | Description |
|-------|-----------|-------------|
| `join_room`, `send_message`, `mark_read`, `typing` | Client to server | 1-on-1 chat |
| `new_message`, `messages_read`, `message_notification` | Server to client | 1-on-1 chat updates |
| `join_team`, `leave_team`, `team_send_message` | Client to server | Team chat (`team_send_message` runs the same slash commands as REST) |
| `team_ack` | Client to server | Acknowledge a call-sheet card, `{ team_id, message_id }` |
| `team_ack` | Server to client | `{ team_id, message_id, user_id, ack_count }` |
| `team_message` | Server to client | New team message |
| `notification` | Server to client | New notification |

## Notification types added in phase 3

`TEAM_CALLSHEET` (pinned call sheet), `TEAM_GEAR_REQUEST` (push), `PACKAGE_INVITE` (push), `CREW_CALL_EMERGENCY` (push, high priority, Android channel `urgent`).
