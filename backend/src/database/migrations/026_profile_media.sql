-- Migration 026: profile media. Slots 1-3 are still images, slot 4 is one video of up to 60 seconds.
-- "3 stills + 1 video" is a completeness target shown on the profile, not a gate: a row exists only for filled slots.
CREATE TABLE profile_media (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    slot SMALLINT NOT NULL,
    kind VARCHAR(10) NOT NULL,
    url VARCHAR(500) NOT NULL,
    thumb_url VARCHAR(500),
    poster_url VARCHAR(500),
    storage_key VARCHAR(300) NOT NULL,
    extra_keys TEXT[] NOT NULL DEFAULT '{}',
    mime VARCHAR(50) NOT NULL,
    bytes BIGINT NOT NULL,
    width INT,
    height INT,
    duration_ms INT,
    status VARCHAR(10) NOT NULL DEFAULT 'ready' CHECK (status IN ('pending', 'ready', 'rejected')),
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT profile_media_user_slot UNIQUE (user_id, slot),
    CONSTRAINT profile_media_slot_kind CHECK (
        (kind = 'still' AND slot IN (1, 2, 3)) OR (kind = 'video' AND slot = 4)
    )
);
