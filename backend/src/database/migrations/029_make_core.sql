-- Migration 029: Make release 1 (channels, tasks, shoot days, call sheets)
CREATE TABLE make_channels (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    team_id UUID NOT NULL REFERENCES project_teams(id) ON DELETE CASCADE,
    slug VARCHAR(60) NOT NULL,
    name VARCHAR(60) NOT NULL,
    kind VARCHAR(20) NOT NULL DEFAULT 'custom' CHECK (kind IN ('general', 'announcements', 'custom')),
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    archived_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (team_id, slug)
);

-- One #general and one #announcements per existing team
INSERT INTO make_channels (team_id, slug, name, kind)
SELECT id, 'general', 'general', 'general' FROM project_teams
ON CONFLICT (team_id, slug) DO NOTHING;
INSERT INTO make_channels (team_id, slug, name, kind)
SELECT id, 'announcements', 'announcements', 'announcements' FROM project_teams
ON CONFLICT (team_id, slug) DO NOTHING;

ALTER TABLE team_messages ADD COLUMN channel_id UUID REFERENCES make_channels(id) ON DELETE SET NULL;
UPDATE team_messages tm SET channel_id = mc.id
FROM make_channels mc
WHERE mc.team_id = tm.team_id AND mc.slug = 'general' AND tm.channel_id IS NULL;
CREATE INDEX idx_team_messages_channel ON team_messages(channel_id, created_at DESC);

CREATE TABLE make_shoot_days (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    team_id UUID NOT NULL REFERENCES project_teams(id) ON DELETE CASCADE,
    shoot_date DATE NOT NULL,
    title VARCHAR(200) NOT NULL,
    call_time TIME,
    wrap_time TIME,
    location_name VARCHAR(200),
    address VARCHAR(500),
    notes TEXT,
    status VARCHAR(20) NOT NULL DEFAULT 'planned' CHECK (status IN ('planned', 'shot', 'cancelled')),
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_make_shoot_days_team_date ON make_shoot_days(team_id, shoot_date);

CREATE TABLE make_tasks (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    team_id UUID NOT NULL REFERENCES project_teams(id) ON DELETE CASCADE,
    channel_id UUID REFERENCES make_channels(id) ON DELETE SET NULL,
    title VARCHAR(200) NOT NULL,
    description TEXT,
    status VARCHAR(20) NOT NULL DEFAULT 'todo' CHECK (status IN ('todo', 'doing', 'blocked', 'done')),
    priority VARCHAR(20) NOT NULL DEFAULT 'normal' CHECK (priority IN ('low', 'normal', 'high')),
    assignee_id UUID REFERENCES users(id) ON DELETE SET NULL,
    due_date DATE,
    shoot_day_id UUID REFERENCES make_shoot_days(id) ON DELETE SET NULL,
    position INT NOT NULL DEFAULT 0,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_make_tasks_team_status ON make_tasks(team_id, status);
CREATE INDEX idx_make_tasks_assignee ON make_tasks(assignee_id, status);

CREATE TABLE make_call_sheets (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    shoot_day_id UUID NOT NULL UNIQUE REFERENCES make_shoot_days(id) ON DELETE CASCADE,
    team_id UUID NOT NULL REFERENCES project_teams(id) ON DELETE CASCADE,
    general_call_time TIME,
    hospital_name VARCHAR(200),
    hospital_address VARCHAR(500),
    emergency_contact VARCHAR(200),
    weather_note VARCHAR(500),
    scenes JSONB NOT NULL DEFAULT '[]'::jsonb,
    notes TEXT,
    status VARCHAR(20) NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published')),
    version INT NOT NULL DEFAULT 1,
    published_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_make_call_sheets_team_status ON make_call_sheets(team_id, status);

CREATE TABLE make_call_sheet_entries (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    call_sheet_id UUID NOT NULL REFERENCES make_call_sheets(id) ON DELETE CASCADE,
    user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    display_name VARCHAR(200) NOT NULL,
    role VARCHAR(100),
    call_time TIME,
    notes VARCHAR(500)
);
CREATE INDEX idx_make_call_sheet_entries_sheet ON make_call_sheet_entries(call_sheet_id);
