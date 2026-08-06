-- Migration 007: Job Requirements / Postings

CREATE TABLE job_postings (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    poster_id UUID REFERENCES users(id) ON DELETE CASCADE,
    target_craft_id INT REFERENCES crafts_taxonomy(id),
    title VARCHAR(255) NOT NULL,
    description TEXT NOT NULL,
    location VARCHAR(255),
    budget_range VARCHAR(100),
    status VARCHAR(50) DEFAULT 'OPEN',     -- OPEN, CLOSED, FILLED
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_job_postings_poster ON job_postings(poster_id);
CREATE INDEX idx_job_postings_craft ON job_postings(target_craft_id);
CREATE INDEX idx_job_postings_status ON job_postings(status);
CREATE INDEX idx_job_postings_created_at ON job_postings(created_at DESC);
