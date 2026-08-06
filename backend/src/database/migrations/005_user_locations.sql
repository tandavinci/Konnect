-- Migration 005: Hybrid Location Table (Static + Live GPS)

CREATE TABLE user_locations (
    user_id UUID REFERENCES users(id) ON DELETE CASCADE PRIMARY KEY,
    home_city VARCHAR(100) NOT NULL,
    home_state VARCHAR(100) NOT NULL,
    home_country VARCHAR(100) NOT NULL DEFAULT 'India',
    live_coordinates GEOGRAPHY(Point, 4326),   -- Spatial point for GPS queries
    last_updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Spatial index for geospatial radius queries
CREATE INDEX user_locations_gix ON user_locations USING GIST (live_coordinates);
CREATE INDEX idx_user_locations_city_state ON user_locations(home_city, home_state);
