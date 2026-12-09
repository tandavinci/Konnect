-- Migration 031: per-user Google Calendar connection and per-member event sync state
CREATE TABLE calendar_connections (
    user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    provider VARCHAR(20) NOT NULL DEFAULT 'google' CHECK (provider = 'google'),
    refresh_token_enc TEXT NOT NULL,
    token_iv TEXT NOT NULL,
    token_tag TEXT NOT NULL,
    scope VARCHAR(500),
    google_email VARCHAR(255),
    connected_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE make_call_calendar_events (
    call_id UUID NOT NULL REFERENCES make_calls(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    google_event_id VARCHAR(255),
    status VARCHAR(20) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'synced', 'deleted', 'error')),
    last_error VARCHAR(500),
    synced_at TIMESTAMP WITH TIME ZONE,
    PRIMARY KEY (call_id, user_id)
);
