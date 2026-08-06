-- Migration 014: Project Teams - Formed teams with group collaboration

CREATE TABLE project_teams (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name VARCHAR(255) NOT NULL,                  -- e.g., "Sunrise Feature Film - Crew"
    description TEXT,
    owner_id UUID REFERENCES users(id) ON DELETE CASCADE,
    crew_call_id UUID REFERENCES crew_calls(id) ON DELETE SET NULL,  -- Link back to crew call
    status VARCHAR(20) DEFAULT 'active',         -- 'active', 'completed', 'archived'
    -- Project context
    project_start DATE,
    project_end DATE,
    location VARCHAR(255),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_project_teams_owner ON project_teams(owner_id);
CREATE INDEX idx_project_teams_status ON project_teams(status);

-- Team members
CREATE TABLE team_members (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    team_id UUID REFERENCES project_teams(id) ON DELETE CASCADE,
    user_id UUID REFERENCES users(id) ON DELETE CASCADE,
    role VARCHAR(100) NOT NULL,                   -- Their craft/role in the team
    status VARCHAR(20) DEFAULT 'active',          -- 'active', 'left', 'removed'
    joined_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT unique_team_member UNIQUE(team_id, user_id)
);

CREATE INDEX idx_team_members_team ON team_members(team_id);
CREATE INDEX idx_team_members_user ON team_members(user_id);

-- Team group chat messages (separate from 1-on-1 chat)
CREATE TABLE team_messages (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    team_id UUID REFERENCES project_teams(id) ON DELETE CASCADE,
    sender_id UUID REFERENCES users(id) ON DELETE SET NULL,
    message_text TEXT NOT NULL,
    message_type VARCHAR(20) DEFAULT 'text',     -- 'text', 'system', 'file', 'announcement'
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_team_messages_team ON team_messages(team_id, created_at DESC);
CREATE INDEX idx_team_messages_sender ON team_messages(sender_id);
