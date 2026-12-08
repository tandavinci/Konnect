-- Migration 022: posts, media, interest tags, reactions, reports.
-- Reactions live in post_reactions. They never touch raves_log (that table feeds the Shield Check).
CREATE TABLE posts (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    author_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    kind VARCHAR(10) NOT NULL DEFAULT 'text' CHECK (kind IN ('text', 'image', 'link')),
    body TEXT NOT NULL CHECK (char_length(body) BETWEEN 1 AND 2000),
    link_url VARCHAR(500),
    status VARCHAR(10) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'removed')),
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_posts_status_created ON posts(status, created_at DESC);
CREATE INDEX idx_posts_author_created ON posts(author_id, created_at DESC);

CREATE TABLE post_media (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    post_id UUID NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
    position SMALLINT NOT NULL CHECK (position BETWEEN 1 AND 4),
    url VARCHAR(500) NOT NULL,
    mime VARCHAR(50) NOT NULL,
    bytes INT NOT NULL,
    UNIQUE (post_id, position)
);

CREATE TABLE post_interests (
    post_id UUID NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
    interest_id INT NOT NULL REFERENCES interests(id) ON DELETE CASCADE,
    PRIMARY KEY (post_id, interest_id)
);
CREATE INDEX idx_post_interests_interest ON post_interests(interest_id, post_id);

CREATE TABLE post_reactions (
    post_id UUID NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (post_id, user_id)
);
CREATE INDEX idx_post_reactions_user ON post_reactions(user_id);

CREATE TABLE content_reports (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    reporter_id UUID REFERENCES users(id) ON DELETE SET NULL,
    target_type VARCHAR(20) NOT NULL CHECK (target_type IN ('post', 'post_comment')),
    target_id UUID NOT NULL,
    reason VARCHAR(500) NOT NULL,
    status VARCHAR(10) NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'actioned', 'dismissed')),
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (reporter_id, target_type, target_id)
);
CREATE INDEX idx_content_reports_open ON content_reports(status, created_at DESC);
