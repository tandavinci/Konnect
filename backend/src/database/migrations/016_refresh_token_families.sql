-- Migration 016: Refresh token families for rotation and reuse detection
ALTER TABLE refresh_tokens
    ADD COLUMN family_id UUID NOT NULL DEFAULT uuid_generate_v4(),
    ADD COLUMN used_at TIMESTAMP WITH TIME ZONE,
    ADD COLUMN revoked_at TIMESTAMP WITH TIME ZONE;

CREATE INDEX idx_refresh_tokens_family ON refresh_tokens(family_id);
