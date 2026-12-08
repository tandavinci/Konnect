-- Migration 018: per-user settings (role intent, theme, interest picker state, tracking consent)
CREATE TABLE user_settings (
    user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    intent TEXT NOT NULL DEFAULT 'both' CHECK (intent IN ('crew', 'recruiter', 'both')),
    theme TEXT NOT NULL DEFAULT 'system' CHECK (theme IN ('system', 'light', 'dark')),
    interests_completed_at TIMESTAMP WITH TIME ZONE,
    interests_skipped_at TIMESTAMP WITH TIME ZONE,
    tracking_consent BOOLEAN NOT NULL DEFAULT false,
    tracking_consent_at TIMESTAMP WITH TIME ZONE,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- One row for every existing user. New users get theirs at registration.
INSERT INTO user_settings (user_id)
SELECT id FROM users
ON CONFLICT (user_id) DO NOTHING;
