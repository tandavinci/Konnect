# Konnect Platform - Master Architecture & Steering

## 1. Executive Summary & Core Value Proposition

**Concept:** A specialized networking, hiring, and portfolio platform for filmmakers and crew across all 24 film crafts.

**Core Interaction:** Reddit-style meritocracy combined with LinkedIn-style professional networking. Public comment pitches for job postings, gated direct messaging, and a karma-based "Rave" system for verified social proof.

**Monetization:** Freemium tiering. Free users need 5 Raves to publish job requirements, while Pro/Studio users bypass the threshold and get account boosts.

## 2. Global Tech Stack

- **Frontend:** React Native / Flutter (Mobile-first) & Next.js (Web dashboard for production houses)
- **Backend Framework:** Node.js (TypeScript) / Express
- **Database:** PostgreSQL with PostGIS extension for spatial radius queries
- **Cache & Rate Limiting:** Redis for daily post/comment limits and active WebSocket session storage
- **Storage & CDN:** AWS S3 / Cloudinary for direct image/headshot hosting; YouTube/Vimeo/Instagram APIs for external embeds
- **Auth:** JWT / Firebase SSO
- **Real-Time:** Socket.io with Redis adapter

## 3. Database Schema Blueprint (PostgreSQL + PostGIS)

```sql
-- Extensions
CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- 1. Base Users Table
CREATE TABLE users (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    email VARCHAR(255) UNIQUE NOT NULL,
    full_name VARCHAR(255) NOT NULL,
    account_tier INT DEFAULT 0, -- 0 = Free, 1 = Pro, 2 = Studio
    total_raves INT DEFAULT 0,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- 2. Film Crafts Taxonomy (24 Crafts)
CREATE TABLE crafts_taxonomy (
    id SERIAL PRIMARY KEY,
    department VARCHAR(100) NOT NULL,
    craft_name VARCHAR(100) NOT NULL,
    UNIQUE(department, craft_name)
);

-- 3. Profiles & Portfolio Links
CREATE TABLE user_profiles (
    user_id UUID REFERENCES users(id) ON DELETE CASCADE PRIMARY KEY,
    primary_craft_id INT REFERENCES crafts_taxonomy(id),
    secondary_craft_id INT REFERENCES crafts_taxonomy(id),
    bio TEXT,
    portfolio_urls JSONB,
    headshot_url VARCHAR(500)
);

-- 4. Hybrid Location Table
CREATE TABLE user_locations (
    user_id UUID REFERENCES users(id) ON DELETE CASCADE PRIMARY KEY,
    home_city VARCHAR(100) NOT NULL,
    home_state VARCHAR(100) NOT NULL,
    live_coordinates GEOGRAPHY(Point, 4326),
    last_updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX user_locations_gix ON user_locations USING GIST (live_coordinates);

-- 5. Rave Social Proof System
CREATE TABLE raves_log (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    giver_id UUID REFERENCES users(id) ON DELETE SET NULL,
    receiver_id UUID REFERENCES users(id) ON DELETE CASCADE,
    context VARCHAR(100) DEFAULT 'Portfolio Appreciation',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT unique_user_pair_rave UNIQUE(giver_id, receiver_id)
);

-- 6. Job Requirements & Public Comments
CREATE TABLE job_postings (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    poster_id UUID REFERENCES users(id) ON DELETE CASCADE,
    target_craft_id INT REFERENCES crafts_taxonomy(id),
    title VARCHAR(255) NOT NULL,
    description TEXT NOT NULL,
    status VARCHAR(50) DEFAULT 'OPEN',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE public_comments (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    job_id UUID REFERENCES job_postings(id) ON DELETE CASCADE,
    commenter_id UUID REFERENCES users(id) ON DELETE CASCADE,
    comment_text TEXT NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);
```

## 4. Module Specifications

### Module A: The Rave System (Karma Engine)

- **Mechanic:** Any registered user can award a Rave to another user's profile or showcase work.
- **Anti-Spam:** Enforced unique constraint on (giver_id, receiver_id). One Rave per user pair.
- **Rave Velocity Algorithm:** Score = Raves_Received / (Hours_Since_Posted)^1.5

### Module B: Job Board & Public Comments Workflow

- **Creation:** User submits a job requirement attached to a target_craft_id.
- **Shield Check:**
  - IF account_tier > 0 → Allow posting.
  - ELSE IF total_raves >= 5 → Allow posting.
  - ELSE → Reject with HTTP 403.
- **Public Pitch:** Crew members comment on the job posting with pitch text and portfolio links.
- **Hiring Connection:** Poster clicks "Message" on a comment → Backend spawns a private 1-on-1 WebSocket chat room.

### Module C: Dual-Layer Location Engine

- **Onboarding Phase:** Static selection (Country → State → City/Film Hub).
- **Live Discovery Phase:** Real-time GPS coordinate sync.
- **Geospatial Query:** ST_DWithin for nearby filmmakers within R km radius.

## 5. Security & Access Control Matrix

| Action | Free (<5 Raves) | Free (≥5 Raves) | Pro/Studio |
|--------|-----------------|-----------------|------------|
| Showcase Feed Uploads | Unlimited | Unlimited | Unlimited (Boosted) |
| Give Rave to Profile | 1 per user | 1 per user | 1 per user |
| Comment on Job | Max 5/day | Max 15/day | Unlimited |
| Post Job Requirement | Blocked | Up to 10/day | Unlimited |
| Initiate DM | Only via job comment | Only via job comment | Any pitch comment |

## 6. API Design Conventions

- RESTful endpoints under `/api/v1/`
- JWT Bearer tokens for authentication
- Standard error response format: `{ error: { code, message, details } }`
- Pagination via `?page=1&limit=20`
- Rate limiting headers: `X-RateLimit-Limit`, `X-RateLimit-Remaining`, `X-RateLimit-Reset`
