-- Migration 020: identity verification records.
-- Stores the outcome only. Never store ID or face images, document numbers, or raw vendor payloads.
CREATE TABLE identity_verifications (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    provider VARCHAR(30) NOT NULL,
    provider_ref VARCHAR(120) NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'verified', 'rejected', 'expired', 'cancelled')),
    -- The user agreed to the stated purpose before the session started. Required.
    consent_at TIMESTAMP WITH TIME ZONE NOT NULL,
    verified_at TIMESTAMP WITH TIME ZONE,
    reason_code VARCHAR(60),
    -- Whitelisted, non-identifying facts only: { country, doc_type, liveness }
    meta JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT identity_verifications_provider_ref_key UNIQUE (provider, provider_ref)
);
-- At most one live attempt (pending or verified) per user.
CREATE UNIQUE INDEX idx_identity_verifications_active
    ON identity_verifications(user_id) WHERE status IN ('pending', 'verified');
CREATE INDEX idx_identity_verifications_user ON identity_verifications(user_id, created_at DESC);
