# Implementation Plan: Konnect design / UX / copy pass

Decisions (each lives in exactly one place per app so it is easy to change):

- Palette "Darkroom": warm charcoal and bone, one brick accent. Not the purple/navy set.
  - background `#14110F`, raised surface `#1C1815` (modals, menus, inputs only; list content is NOT boxed), hairline `#2E2822`
  - text `#F2EBDD` (bone), muted text `#A39A8B`
  - primary accent `#C8553D` (brick/safelight), hover `#B24A34`, text-on-primary `#14110F`
  - brass `#C9A45C` (Rave counts, warnings), success `#7A9A6B`, error `#D4604A`
  - No gradients, glows or shadows. Focus ring: 2px bone outline with 2px offset.
- Fonts: Fraunces (display serif: headings, wordmark, big numbers) + Instrument Sans (UI/body). Web: `next/font/google` in `frontend/src/app/layout.tsx`, exposed as CSS vars `--font-display`, `--font-ui` in globals.css. Mobile: `@expo-google-fonts/fraunces` + `@expo-google-fonts/instrument-sans` loaded with `useFonts` in `mobile/app/_layout.tsx`, names exported from `mobile/src/constants/theme.ts` as `Fonts`. Mobile falls back to system font if loading fails (do not block the app).
- Layout: editorial. Lists are rows separated by 1px hairlines, with whitespace and type for hierarchy. Cards remain only for modals, menus, the command palette, inputs and the one-tap-apply Crew Call panel. Radii shrink to 2-4px.
- Icons: web gets an inline-SVG `Icon` component (no new dependency, stroke icons, no sparkles). Mobile uses existing `Ionicons` outline set.
- Copy voice: a crew coordinator talking to a colleague. Banned words: delve, unleash, elevate, supercharge, seamless, game-changer, tapestry, testament, revolutionize, plus "Welcome ... Tap to", exclamation marks and emoji in titles. Errors say what failed and what to do.
- Realistic data: keep demo logins/emails and ids. Rewrite names/bios/titles to real crew phrasing (Mumbai/Bengaluru/Chennai film hubs, gear such as ARRI SkyPanel S60, RED Komodo, Sound Devices 833, day rates). Replace "FilmCraft Studios" with a plausible production company ("Lantern Reel Films"), keep `studio@demo.com`.

Build/test commands (read from package.json; no unit tests for web/mobile, backend has only stale compiled `*.test.js` in dist):
- backend: `npm run build` (tsc) in `backend/`
- web: `npx tsc --noEmit` and `npm run build` in `frontend/`
- mobile: `npx tsc --noEmit` in `mobile/`, then Expo web check (`npx expo start --web`, port 8082) with demo login `dop@demo.com` / `demo123456`
- PowerShell: no `&&`; use `cwd` or `;`.

Do not commit or push. Do not delete features. Do not change route paths, response shapes or error `code` values (only `message` text changes).

- [ ] 1. Backend copy and demo data (FEAT-001).
      Rewrite user-facing strings; remove emoji from titles/bodies; keep codes and shapes.
      Files: `backend/src/services/notification.service.ts` (titles 'New Rave!', 'New pitch on your job' and bodies), `backend/src/services/crewcall.service.ts` (lines ~30, 75, 151-152 `'🎬 Crew Call Match!'`, 165-166, 180-181, 187, 241-242 `'🎉 Application Accepted!'`, 341, 364), `backend/src/services/team.service.ts` (lines 56-57, 64, 241-242 emoji titles, 80, 141, 225, 233, 262), `backend/src/services/auth.service.ts`, `rave.service.ts`, `job.service.ts` (lines 34, 46, 69 multi-line messages, 181-241, 321), `location.service.ts`, `chat.service.ts` (socket `error` messages lines 65-220, 266, 346), `backend/src/middleware/errorHandler.ts` (line 33 'An unexpected error occurred'), `middleware/rateLimiter.ts` (lines 12, 26), `backend/src/routes/crafts.routes.ts`, `profile.routes.ts`, `team.routes.ts`, `backend/src/demo/data.ts` (users at lines ~1-60: names, bios, job and crew call titles), `backend/src/demo/routes.ts` (line 403 emoji system message, plus any titles/messages in mock responses).
      Example rewrites: 'Invalid email or password' -> 'That email and password don't match. Check both and try again.'; 'An unexpected error occurred' -> 'Something went wrong on our end. Try again in a minute.'; 'Too many requests, please try again later.' -> 'Slow down a little. Try again in a minute.'; crew call match title -> 'Crew call near you: Gaffer' with body '"{title}" needs a {craft}. Open it to apply with one tap.'; accepted title -> 'You're booked: {title}'.
      Verify: `npm run build` in `backend/` exits 0. Then start demo (`$env:DEMO_MODE='true'; npm run dev` in `backend/`), POST /api/v1/auth/login with dop@demo.com / demo123456 returns the same JSON shape, GET /api/v1/jobs and /api/v1/crew-calls (check path in `routes/index.ts`) return data with the new realistic text.

- [ ] 2. Web foundations (FEAT-002, part 1). Depends on nothing but is needed by 3.
      Replace tokens, fonts and base styles; add shared components.
      Files: `frontend/src/app/globals.css` (swap :root vars to Darkroom; add `--font-display`, `--font-ui`; remove card-everywhere defaults, add `.row`/`.divider` list styles, `.skeleton` shimmer-free pulse (opacity only), button/link hover transitions 150ms, `:focus-visible` ring, `prefers-reduced-motion` guard, `.drawer` slide transition, `.toast`), `frontend/src/app/layout.tsx` (next/font Fraunces + Instrument Sans; metadata title 'Konnect: crew, jobs and last-minute calls for film sets'; description in plain words), NEW `frontend/src/components/Icon.tsx`, `Skeleton.tsx` (`SkeletonRows`, `SkeletonBlock`), `EmptyState.tsx` (title, one line of help, optional action), `ErrorState.tsx` (plain-English message + Retry button), `CommandMenu.tsx`, `useHotkeys.ts` (small hook, ignores keystrokes inside inputs/textareas), `Toast.tsx` (small context for optimistic-update failures).
      Verify: `npx tsc --noEmit` in `frontend/` exits 0; `npm run build` in `frontend/` succeeds.

- [ ] 3. Web NavHeader, command menu, shortcuts (FEAT-002, part 2). Depends on 2.
      Split `NavHeader.tsx` (158 lines: nav links, bell, dropdown, logout in one file) into `NavHeader.tsx` (links + wordmark in Fraunces), `NotificationDrawer.tsx` (slides in from the right, Esc closes, focus moves in and returns to the bell, no emoji; icon per type via `Icon`), and `UserMenu`. Mount `CommandMenu` and global hotkeys in `layout.tsx` inside `AuthProvider`.
      Command menu (Ctrl/Cmd+K, Esc closes, arrow keys + Enter, type to filter, focus trapped, `aria-modal`): Go to Feed, Go to Jobs, Go to Discover, Go to Messages, Go to my Profile, Open notifications, Post a job (navigates to `/jobs?new=1`; `jobs/page.tsx` opens the existing create form when that param is present), Log out. Also search over crafts is NOT added (feature creep).
      Other shortcuts: `g` then `f`/`j`/`d`/`m`/`p` navigates; `n` toggles notifications; `?` shows a shortcut list in the same menu; `Esc` closes drawer/menu/modals (including the create-job form and any modal in chat page); `/` focuses the first search/filter input on a page if present. Shortcuts are disabled while typing in a field.
      Files: `frontend/src/components/NavHeader.tsx`, new `NotificationDrawer.tsx`, `UserMenu.tsx`, `CommandMenu.tsx`, `frontend/src/app/layout.tsx`.
      Verify: `npx tsc --noEmit` and `npm run build` in `frontend/`; in `npm run dev` (port 3000, backend demo on 3001 or as configured in `frontend/src/lib/api.ts`), Ctrl+K opens, typing "jobs" + Enter navigates, Esc closes.

- [ ] 4. Web pages: de-card, states, copy, optimistic UI (FEAT-002, part 3). Depends on 2-3.
      Per page: replace `.card` boxes with hairline rows; skeleton while loading; `EmptyState` when empty; `ErrorState` with retry on fetch failure (every `catch {}` or `console.error` swallow becomes a visible state); rewrite all labels/placeholders/buttons; set `tabIndex`/label order in forms (`htmlFor`, `autoFocus` on first field, `autoComplete`), keep behavior.
      Files and states:
      - `frontend/src/app/page.tsx`: logged-out headline states what it does ('Find crew, post a job, fill a gap on set tomorrow.'), no hero art; logged-in dashboard becomes a short list (Crew calls near you / latest raves). Replace 'Loading...' with skeleton.
      - `auth/login/page.tsx`, `auth/register/page.tsx`: plain labels, field-level plain-English errors, demo hint line 'Demo: dop@demo.com / demo123456'.
      - `feed/page.tsx` (70 lines): skeleton rows, empty ('No raves yet. Be the first to rave someone's work.'), error+retry. Optimistic Rave if a rave button exists; otherwise none.
      - `jobs/page.tsx` (137): skeleton, empty ('No open jobs for this craft yet.'), error, create form opens via `?new=1`, Esc closes it; split the inline `CreateJobForm` (line ~96) into `frontend/src/components/CreateJobForm.tsx`.
      - `jobs/[jobId]/page.tsx` (165): skeleton, empty pitches ('No pitches yet.'), error (404 'This job was closed or removed.'), optimistic add of a posted pitch with rollback and toast, replace 'Back' with breadcrumb link.
      - `discover/page.tsx` (153): skeleton, empty ('Nobody within {r} km yet. Widen the radius.'), location-denied error text ('Location is off. Pick a city instead, or turn it on in browser settings.'), radius as a slider/segmented control if currently free text.
      - `chat/page.tsx` (213): skeleton room list, empty ('No conversations yet. Messages start from a job pitch or a team.'), error, send failure keeps the text in the box and shows 'Couldn't send. Check your connection and try again.'; split into `ChatRoomList.tsx` and `ChatThread.tsx` components.
      - `profile/page.tsx` (110), `profile/[userId]/page.tsx` (122): skeleton, error, optimistic Rave button (count +1 immediately, rollback on failure), empty portfolio/bio line ('No portfolio links yet.'), portfolio links as tags.
      Verify: `npx tsc --noEmit` and `npm run build` in `frontend/` pass; open `http://localhost:3000` with backend demo, log in as dop@demo.com, visit /feed /jobs /discover /chat /profile; with backend stopped each page shows its error state and Retry.

- [ ] 5. Mobile foundations (FEAT-003, part 1). Independent of web code; do after 4 so tokens match.
      Files: `mobile/package.json` (add `@expo-google-fonts/fraunces`, `@expo-google-fonts/instrument-sans` via `npx expo install` in `mobile/`), `mobile/src/constants/theme.ts` (replace `Colors` with Darkroom values, keep key names `primary`, `background`, `surface`, `surfaceLight`, `textPrimary`, `textSecondary`, `border`, `success`, `warning`, `error`, `secondary` so existing screens keep compiling; add `brass`, `Fonts = { display, displayBold, ui, uiMedium, uiBold }`; shrink `BorderRadius` to sm 2, md 4, lg 6, xl 8), `mobile/app/_layout.tsx` (`useFonts`, keep splash until loaded or failed), NEW `mobile/src/components/Skeleton.tsx` (Animated opacity pulse), `EmptyState.tsx`, `ErrorState.tsx`, `ListRow.tsx` (hairline-separated row replacing the per-item card style), `ScreenHeader.tsx` (single header used by pushed screens, replaces ad-hoc Back/inline headers).
      Verify: `npx tsc --noEmit` in `mobile/` exits 0; `npx expo start --web --port 8082` loads the login screen in the new palette and fonts.

- [ ] 6. Mobile screens (FEAT-003, part 2). Depends on 5.
      Per screen: use `ListRow` and hairlines instead of cards (`styles.card` blocks), skeleton on first load, `EmptyState`, `ErrorState` with retry (replace `console.error` swallows), copy pass, optimistic updates, remove emoji, use `Ionicons` outline names.
      Files: `mobile/app/(tabs)/_layout.tsx` (tab bar colors/fonts, unified header with bell; loading spinner at line ~60 -> splash-colored skeleton), `(tabs)/feed.tsx` (148; spinner at line ~88 -> `SkeletonRows`; empty text), `(tabs)/jobs.tsx` (241), `(tabs)/discover.tsx` (264), `(tabs)/chat.tsx` (153), `(tabs)/profile.tsx` (205), `(auth)/login.tsx` (142), `(auth)/register.tsx` (155), `notifications.tsx` (155; replace the emoji `iconFor` switch at lines 67-70 with Ionicons names: rave `heart-outline`, comment `chatbubble-outline`, message `mail-outline`, default `notifications-outline`; empty 'Nothing new. Raves, pitches and crew calls show up here.'), `crewcalls/index.tsx` (94), `crewcalls/[id].tsx` (127; one-tap apply with optimistic 'Applied' state and rollback; show day rate as a labeled field), `teams/index.tsx` (88; empty 'No teams yet. Accept a crew call or start a team from one.'), `teams/[id].tsx` (150), `job/[id].tsx` (232), `user/[id].tsx` (175; optimistic Rave), `chatroom/[id].tsx` (187; failed send keeps text and shows plain error).
      Large files over ~200 lines (`jobs.tsx`, `discover.tsx`, `job/[id].tsx`, `profile.tsx`): extract the item row and form pieces into `mobile/src/components/` with unchanged behavior.
      Verify: `npx tsc --noEmit` in `mobile/` exits 0; Expo web at 8082 with dop@demo.com: each tab and pushed screen renders, empty/error states appear with backend stopped, no emoji remain.

- [ ] 7. Cross-app consistency check and feature-soup list (FEAT-003, part 3).
      Run full builds, then scan user-facing strings for banned words and emoji; write the confirmation list to `.agents/tasks/design-pass/feature-soup.md`.
      Files: `.agents/tasks/design-pass/feature-soup.md` (new).
      Verify: `npm run build` in `backend/` and `frontend/`, `npx tsc --noEmit` in `mobile/` all exit 0.

## Feature-soup candidates (for the user to confirm; nothing is deleted)

1. Three chat surfaces (job-pitch 1-on-1, team group chat, generic Messages tab). Core action is hire/get hired; consider folding job-pitch chat into Messages.
2. Jobs board and Crew Calls overlap as two hiring flows. Crew Calls match the "tomorrow" use case better; jobs could become a long-form type of call.
3. Rave velocity score shown in the feed API and mobile `FeedItem.velocity_score`; it is ranking input, not something users need to see. Keep hidden in UI.
4. Secondary craft and `portfolio_urls` on profile: useful, but secondary craft adds a second filter axis to Discover.
5. Web notification dropdown plus a mobile notifications screen plus push: three surfaces for one list. Keep the list, drop the dropdown duplication on web (replaced by the drawer).
6. Account tiers (Free/Pro/Studio) UI beyond the Rave gate message: no billing exists, so tier badges add nothing yet.
7. Live GPS coordinates sync alongside city selection on Discover: two location models; keep both but default to city.

## Digest

Verified by reading: backend routes/services use `AppError(status, message, code)` (`middleware/errorHandler.ts`), only `message` changes. Demo users in `backend/src/demo/data.ts`: Arun Sharma, Priya Nair, FilmCraft Studios, Rahul Verma, Meera Kapoor (dop@demo.com = Priya, director@demo.com = Arun, studio@demo.com = studio). Crafts list at data.ts ~line 60-90 (24 crafts, ids 1-24) must be kept as is.

| File | Block | Covered by |
|---|---|---|
| backend/src/services/notification.service.ts | `notifyRave` title/body (lines ~118-119), `notifyCommentOnJob` (127-132) | `npm run build`; demo login smoke |
| backend/src/services/crewcall.service.ts | lines 30, 75, 150-152, 165-166, 180-181, 187, 241-242, 341, 364 | `npm run build` |
| backend/src/services/team.service.ts | lines 56-57, 64, 241-242 | `npm run build` |
| backend/src/middleware/errorHandler.ts / rateLimiter.ts | lines 33; 12, 26 | `npm run build` |
| backend/src/demo/data.ts, demo/routes.ts | users, bios, line 403 | `npm run build`, demo endpoints |
| frontend/src/app/globals.css (209 lines) | `:root` tokens lines 1-14, `.card`, `button`, `.badge` | `npm run build` |
| frontend/src/app/layout.tsx (20 lines) | `metadata`, `RootLayout` | `npm run build` |
| frontend/src/components/NavHeader.tsx (158) | `NavHeader()`, `toggleNotifications`, `navLinks` | `npx tsc --noEmit` |
| frontend/src/app/{page,feed,jobs,discover,chat,profile}/page.tsx, jobs/[jobId], profile/[userId] | whole files | `npm run build` + manual demo run |
| mobile/src/constants/theme.ts (38) | `Colors`, `BorderRadius` | `npx tsc --noEmit` |
| mobile/app/notifications.tsx | `iconFor`-style switch lines 67-70 | `npx tsc --noEmit` + Expo web |
| mobile/app/(tabs)/_layout.tsx | `NotificationBell`, `TabsLayout` loading branch | `npx tsc --noEmit` |
| mobile/app/**/*.tsx (listed in item 6) | `styles.card`, spinner branches, `console.error` catches | `npx tsc --noEmit` + Expo web |

Not verified: whether `npm run build` passes today in each app (not run), and whether web crew-call/team pages exist (they do not; web has no crewcalls or teams routes, so those are mobile-only and no web pages are added).
