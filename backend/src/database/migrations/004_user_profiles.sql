-- Migration 004: Profiles & Portfolio Links

CREATE TABLE user_profiles (
    user_id UUID REFERENCES users(id) ON DELETE CASCADE PRIMARY KEY,
    primary_craft_id INT REFERENCES crafts_taxonomy(id),
    secondary_craft_id INT REFERENCES crafts_taxonomy(id),
    bio TEXT,
    portfolio_urls JSONB DEFAULT '[]'::jsonb,   -- External YouTube/Instagram embeds
    headshot_url VARCHAR(500),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_user_profiles_primary_craft ON user_profiles(primary_craft_id);
CREATE INDEX idx_user_profiles_secondary_craft ON user_profiles(secondary_craft_id);
