# Konnect

A professional networking, hiring, and portfolio platform for filmmakers and crew across all 24 film crafts.

Reddit-style meritocracy meets LinkedIn-style professional networking. Public comment pitches for job postings, gated direct messaging, and a karma-based "Rave" system for verified social proof.

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Frontend | Next.js 14 (App Router), React 18, TypeScript |
| Backend | Node.js, Express, TypeScript |
| Database | PostgreSQL 16 + PostGIS |
| Cache | Redis 7 |
| Real-Time | Socket.io |
| Auth | JWT with refresh token rotation |
| Uploads | Multer (local disk, S3-ready) |

## Project Structure

```
konnect/
├── backend/                 # Express API server
│   ├── src/
│   │   ├── config/         # Database, Redis, env config
│   │   ├── database/       # Migrations & seed scripts
│   │   ├── middleware/     # Auth, validation, rate limiting, uploads
│   │   ├── routes/         # REST API route handlers
│   │   ├── services/       # Business logic layer
│   │   ├── utils/          # Helpers (pagination, response)
│   │   ├── validators/     # Zod request schemas
│   │   ├── app.ts          # Express app setup
│   │   └── server.ts       # HTTP + WebSocket server entry
│   └── uploads/            # Local file storage
├── frontend/               # Next.js web dashboard
│   └── src/
│       ├── app/            # Pages (App Router)
│       ├── components/     # Shared UI components
│       ├── context/        # React contexts (Auth)
│       └── lib/            # API client, Socket.io client
├── scripts/                # Utility scripts
├── docker-compose.yml      # One-command dev environment
└── .kiro/steering/         # AI steering docs
```

## Quick Start

### Option A: Docker (Recommended)

```bash
# Start all services (PostgreSQL, Redis, Backend, Frontend)
docker-compose up -d

# Run migrations and seed the database
docker exec konnect-backend npm run migrate
docker exec konnect-backend npm run seed

# Access the app
# Frontend: http://localhost:3001
# Backend API: http://localhost:3000
# Health check: http://localhost:3000/health
```

### Option B: Local Development

Prerequisites: Node.js 20+, PostgreSQL 16 with PostGIS, Redis 7

```bash
# Install all dependencies
npm run install:all

# Set up environment variables
cp backend/.env.example backend/.env
# Edit backend/.env with your database credentials

# Run database migrations
npm run migrate

# Seed demo data (optional)
npm run seed

# Start both backend and frontend in dev mode
npm run dev

# Or start individually:
npm run dev:backend   # http://localhost:3000
npm run dev:frontend  # http://localhost:3000 (Next.js default)
```

### Demo Credentials (after seeding)

| Email | Password | Tier |
|-------|----------|------|
| director@demo.com | demo123456 | Free |
| dop@demo.com | demo123456 | Pro |
| studio@demo.com | demo123456 | Studio |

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

### Location (PostGIS)
| Method | Endpoint | Description |
|--------|----------|-------------|
| PUT | `/api/v1/location/home` | Set home location |
| PUT | `/api/v1/location/live` | Update GPS coords |
| GET | `/api/v1/location/me` | Get my location |
| GET | `/api/v1/location/nearby` | Find nearby crew |
| GET | `/api/v1/location/search` | Search by city |
| GET | `/api/v1/location/hubs` | Film hub cities |

### Profiles & Crafts
| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/v1/profiles/:userId` | Public profile |
| PUT | `/api/v1/profiles` | Update profile |
| GET | `/api/v1/crafts` | All crafts (grouped) |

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

Connect to `ws://localhost:3000` with path `/ws` and auth token.

| Event | Direction | Description |
|-------|-----------|-------------|
| `join_room` | Client -> Server | Join a chat room |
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
