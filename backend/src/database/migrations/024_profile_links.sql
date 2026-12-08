-- Migration 024: links to a member's work elsewhere (IMDb, YouTube, Instagram, Vimeo, any site). Max 8, enforced in the API.
CREATE TABLE profile_links (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    label VARCHAR(60) NOT NULL,
    url VARCHAR(500) NOT NULL,
    platform VARCHAR(20) NOT NULL CHECK (platform IN ('imdb', 'youtube', 'instagram', 'vimeo', 'website')),
    position SMALLINT NOT NULL CHECK (position >= 0),
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_profile_links_user ON profile_links(user_id, position);
