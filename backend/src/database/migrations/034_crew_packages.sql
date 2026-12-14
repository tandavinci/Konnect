-- Migration 034: crew packages (rate-card tiers) and package invites
CREATE TABLE IF NOT EXISTS crew_packages (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title VARCHAR(120) NOT NULL,
    tier_type VARCHAR(20) NOT NULL CHECK (tier_type IN ('crew_only', 'crew_core_kit', 'full_turnkey')),
    day_rate INT NOT NULL CHECK (day_rate > 0),
    shift_hours INT NOT NULL DEFAULT 12 CHECK (shift_hours IN (8, 12)),
    gear_included TEXT[] NOT NULL DEFAULT '{}',
    deliverables TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT crew_packages_user_tier_unique UNIQUE (user_id, tier_type)
);
CREATE INDEX IF NOT EXISTS idx_crew_packages_tier_rate ON crew_packages (tier_type, day_rate);

CREATE TABLE IF NOT EXISTS crew_package_invites (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    package_id UUID NOT NULL REFERENCES crew_packages(id) ON DELETE CASCADE,
    from_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    to_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    crew_call_id UUID REFERENCES crew_calls(id) ON DELETE SET NULL,
    message VARCHAR(500),
    status VARCHAR(20) NOT NULL DEFAULT 'sent' CHECK (status IN ('sent', 'accepted', 'declined')),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);
-- One invite per package, sender and call; NULL calls are treated as one slot (NULLS NOT DISTINCT needs PG15)
CREATE UNIQUE INDEX IF NOT EXISTS crew_package_invites_unique
    ON crew_package_invites (package_id, from_user_id, COALESCE(crew_call_id, '00000000-0000-0000-0000-000000000000'::uuid));
CREATE INDEX IF NOT EXISTS idx_crew_package_invites_to ON crew_package_invites (to_user_id, created_at DESC);
