-- Migration 013: Crew Calls - Smart matching engine for last-minute hiring

CREATE TABLE crew_calls (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    poster_id UUID REFERENCES users(id) ON DELETE CASCADE,
    -- What they need
    title VARCHAR(255) NOT NULL,
    description TEXT,
    target_craft_id INT REFERENCES crafts_taxonomy(id),
    required_skills TEXT[] DEFAULT '{}',          -- Array of skill tags to match
    required_equipment TEXT[] DEFAULT '{}',       -- Array of gear/brand names to match
    -- When & Where
    start_date DATE NOT NULL,
    end_date DATE NOT NULL,
    location_city VARCHAR(100),
    location_state VARCHAR(100),
    location_coordinates GEOGRAPHY(Point, 4326), -- For radius matching
    radius_km INT DEFAULT 50,                    -- Search radius for candidates
    -- Compensation
    day_rate VARCHAR(100),
    budget_notes TEXT,
    -- Status
    status VARCHAR(30) DEFAULT 'OPEN',           -- OPEN, FILLED, CANCELLED, EXPIRED
    urgency VARCHAR(20) DEFAULT 'normal',        -- 'urgent' (today/tomorrow), 'normal', 'planned'
    max_applicants INT DEFAULT 20,
    -- Timestamps
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    expires_at TIMESTAMP WITH TIME ZONE          -- Auto-expire after date passes
);

CREATE INDEX idx_crew_calls_poster ON crew_calls(poster_id);
CREATE INDEX idx_crew_calls_craft ON crew_calls(target_craft_id);
CREATE INDEX idx_crew_calls_status ON crew_calls(status);
CREATE INDEX idx_crew_calls_dates ON crew_calls(start_date, end_date);
CREATE INDEX idx_crew_calls_location ON crew_calls USING GIST (location_coordinates);
CREATE INDEX idx_crew_calls_urgency ON crew_calls(urgency) WHERE status = 'OPEN';

-- One-tap applications
CREATE TABLE crew_call_applications (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    crew_call_id UUID REFERENCES crew_calls(id) ON DELETE CASCADE,
    applicant_id UUID REFERENCES users(id) ON DELETE CASCADE,
    day_rate VARCHAR(50),                        -- Applicant's proposed rate
    note TEXT,                                   -- Optional short pitch
    status VARCHAR(20) DEFAULT 'pending',        -- 'pending', 'accepted', 'rejected', 'withdrawn'
    applied_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    responded_at TIMESTAMP WITH TIME ZONE,
    CONSTRAINT unique_crew_call_application UNIQUE(crew_call_id, applicant_id)
);

CREATE INDEX idx_crew_call_apps_call ON crew_call_applications(crew_call_id);
CREATE INDEX idx_crew_call_apps_applicant ON crew_call_applications(applicant_id);
CREATE INDEX idx_crew_call_apps_status ON crew_call_applications(status);
