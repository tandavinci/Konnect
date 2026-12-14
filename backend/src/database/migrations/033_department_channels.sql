-- Migration 033: department channels, read-only channels, pinned set cards and acknowledgments
ALTER TABLE make_channels ADD COLUMN IF NOT EXISTS is_readonly BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE make_channels ADD COLUMN IF NOT EXISTS allowed_departments TEXT[] NOT NULL DEFAULT '{}';
ALTER TABLE make_channels DROP CONSTRAINT IF EXISTS make_channels_kind_check;
ALTER TABLE make_channels ADD CONSTRAINT make_channels_kind_check
    CHECK (kind IN ('general', 'announcements', 'department', 'custom'));

UPDATE make_channels SET is_readonly = true WHERE kind = 'announcements';

-- The four department channels for every existing team (new teams get them from createDefaultChannels)
INSERT INTO make_channels (team_id, slug, name, kind, allowed_departments)
SELECT id, 'call-sheets-and-locations', 'call-sheets-and-locations', 'department', '{}' FROM project_teams
ON CONFLICT (team_id, slug) DO NOTHING;
INSERT INTO make_channels (team_id, slug, name, kind, allowed_departments)
SELECT id, 'camera-and-lighting', 'camera-and-lighting', 'department', ARRAY['Camera'] FROM project_teams
ON CONFLICT (team_id, slug) DO NOTHING;
INSERT INTO make_channels (team_id, slug, name, kind, allowed_departments)
SELECT id, 'sound-and-art', 'sound-and-art', 'department', ARRAY['Sound', 'Art'] FROM project_teams
ON CONFLICT (team_id, slug) DO NOTHING;
INSERT INTO make_channels (team_id, slug, name, kind, allowed_departments)
SELECT id, 'dailies-and-files', 'dailies-and-files', 'department', '{}' FROM project_teams
ON CONFLICT (team_id, slug) DO NOTHING;

ALTER TABLE team_messages ADD COLUMN IF NOT EXISTS pinned_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE team_messages ADD COLUMN IF NOT EXISTS card JSONB;
CREATE INDEX IF NOT EXISTS idx_team_messages_pinned ON team_messages(channel_id, pinned_at) WHERE pinned_at IS NOT NULL;

ALTER TABLE make_shoot_days ADD COLUMN IF NOT EXISTS wrapped_at TIMESTAMP WITH TIME ZONE;

CREATE TABLE IF NOT EXISTS team_message_acks (
    message_id UUID NOT NULL REFERENCES team_messages(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    acked_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (message_id, user_id)
);

