-- Migration 030: Make release 2 (files in the private bucket, scheduled calls, unread counts)
CREATE TABLE make_files (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    team_id UUID NOT NULL REFERENCES project_teams(id) ON DELETE CASCADE,
    channel_id UUID REFERENCES make_channels(id) ON DELETE SET NULL,
    uploaded_by UUID REFERENCES users(id) ON DELETE SET NULL,
    name VARCHAR(255) NOT NULL,
    storage_key VARCHAR(400) NOT NULL UNIQUE,
    mime VARCHAR(100) NOT NULL,
    bytes BIGINT NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'ready')),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_make_files_team ON make_files(team_id, status, created_at DESC);

CREATE TABLE make_calls (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    team_id UUID NOT NULL REFERENCES project_teams(id) ON DELETE CASCADE,
    title VARCHAR(200) NOT NULL,
    starts_at TIMESTAMP WITH TIME ZONE NOT NULL,
    duration_min INT NOT NULL CHECK (duration_min BETWEEN 5 AND 720),
    join_url VARCHAR(1000) NOT NULL,
    provider VARCHAR(20) NOT NULL CHECK (provider IN ('google_meet', 'zoom', 'external')),
    notes VARCHAR(1000),
    status VARCHAR(20) NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled', 'cancelled')),
    ics_uid VARCHAR(100) NOT NULL,
    sequence INT NOT NULL DEFAULT 0,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_make_calls_team_start ON make_calls(team_id, starts_at);

CREATE TABLE make_channel_reads (
    channel_id UUID NOT NULL REFERENCES make_channels(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    last_read_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (channel_id, user_id)
);
