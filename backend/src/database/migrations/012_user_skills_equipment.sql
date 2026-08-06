-- Migration 012: User Skills, Equipment, and Availability for Crew Call matching

-- Skills tagging (standardized tags: e.g., "Steadicam", "Color Grading", "Dialogue Editing")
CREATE TABLE user_skills (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID REFERENCES users(id) ON DELETE CASCADE,
    skill_name VARCHAR(100) NOT NULL,
    category VARCHAR(50) DEFAULT 'general', -- 'technical', 'software', 'specialty', 'general'
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT unique_user_skill UNIQUE(user_id, skill_name)
);

CREATE INDEX idx_user_skills_user ON user_skills(user_id);
CREATE INDEX idx_user_skills_name ON user_skills(LOWER(skill_name));

-- Equipment/Gear inventory (brands and specific items)
CREATE TABLE user_equipment (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID REFERENCES users(id) ON DELETE CASCADE,
    equipment_name VARCHAR(150) NOT NULL,    -- e.g., "Arri Skypanel S60"
    brand VARCHAR(100),                      -- e.g., "Arri", "RED", "DJI"
    category VARCHAR(50) DEFAULT 'other',    -- 'camera', 'lighting', 'grip', 'audio', 'drone', 'lens', 'other'
    owns BOOLEAN DEFAULT true,               -- true = owns, false = has access to
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT unique_user_equipment UNIQUE(user_id, equipment_name)
);

CREATE INDEX idx_user_equipment_user ON user_equipment(user_id);
CREATE INDEX idx_user_equipment_brand ON user_equipment(LOWER(brand));
CREATE INDEX idx_user_equipment_category ON user_equipment(category);

-- Availability calendar (date ranges when user is available for work)
CREATE TABLE user_availability (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID REFERENCES users(id) ON DELETE CASCADE,
    status VARCHAR(20) DEFAULT 'available',  -- 'available', 'busy', 'tentative'
    available_from DATE NOT NULL,
    available_to DATE NOT NULL,
    day_rate VARCHAR(50),                    -- e.g., "5000 INR", "500 USD"
    notes TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_user_availability_user ON user_availability(user_id);
CREATE INDEX idx_user_availability_dates ON user_availability(available_from, available_to);
CREATE INDEX idx_user_availability_status ON user_availability(status);
