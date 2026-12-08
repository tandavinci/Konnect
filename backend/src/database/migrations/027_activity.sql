-- Migration 027: activity signals. Impressions and dwell never become rows: they are Redis counters rolled up into
-- post_stats and user_interest_affinity. activity_events only holds explicit actions (react, comment, apply, hide, ...).
CREATE TABLE activity_events (
    id BIGSERIAL PRIMARY KEY,
    client_id UUID NOT NULL,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    event_type VARCHAR(20) NOT NULL CHECK (event_type IN ('react', 'comment', 'apply', 'hide', 'report', 'message_start', 'ad_click')),
    target_type VARCHAR(20) NOT NULL CHECK (target_type IN ('post', 'profile', 'crew_call', 'ad', 'job')),
    target_id UUID NOT NULL,
    interest_ids INT[] NOT NULL DEFAULT '{}',
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT activity_events_client UNIQUE (user_id, client_id)
);
CREATE INDEX idx_activity_events_user ON activity_events(user_id, created_at DESC);
CREATE INDEX idx_activity_events_created ON activity_events(created_at);

CREATE TABLE user_interest_affinity (
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    interest_id INT NOT NULL REFERENCES interests(id) ON DELETE CASCADE,
    score REAL NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (user_id, interest_id)
);

CREATE TABLE post_stats (
    post_id UUID PRIMARY KEY REFERENCES posts(id) ON DELETE CASCADE,
    impressions INT NOT NULL DEFAULT 0,
    reactions INT NOT NULL DEFAULT 0,
    hides INT NOT NULL DEFAULT 0,
    dwell_ms_total BIGINT NOT NULL DEFAULT 0,
    velocity REAL NOT NULL DEFAULT 0,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);
