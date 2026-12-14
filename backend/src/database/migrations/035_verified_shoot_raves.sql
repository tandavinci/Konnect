-- Migration 035: Verified Shoot Raves
-- A Rave is "Verified Shoot" when giver and receiver were on the same team that wrapped a shoot day.
ALTER TABLE raves_log ADD COLUMN IF NOT EXISTS verified_shoot BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE raves_log ADD COLUMN IF NOT EXISTS verified_shoot_team_id UUID REFERENCES project_teams(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_raves_log_verified ON raves_log (receiver_id) WHERE verified_shoot;

-- Retro-tag Raves between members of teams that already have a shot day.
UPDATE raves_log r
SET verified_shoot = true, verified_shoot_team_id = t.team_id
FROM (
  SELECT DISTINCT ON (g.user_id, rc.user_id) g.team_id, g.user_id AS giver_id, rc.user_id AS receiver_id
  FROM team_members g
  JOIN team_members rc ON rc.team_id = g.team_id AND rc.status = 'active'
  WHERE g.status = 'active'
    AND EXISTS (SELECT 1 FROM make_shoot_days d WHERE d.team_id = g.team_id AND d.status = 'shot')
) t
WHERE r.giver_id = t.giver_id AND r.receiver_id = t.receiver_id AND r.verified_shoot = false;
