-- Migration 019: interests (craft, genre, topic) and what each user picked
CREATE TABLE interests (
    id SERIAL PRIMARY KEY,
    slug VARCHAR(80) NOT NULL UNIQUE,
    label VARCHAR(100) NOT NULL,
    kind VARCHAR(20) NOT NULL CHECK (kind IN ('craft', 'genre', 'topic', 'format')),
    craft_id INT REFERENCES crafts_taxonomy(id),
    sort_order INT NOT NULL DEFAULT 0
);

-- One craft interest per row in crafts_taxonomy
INSERT INTO interests (slug, label, kind, craft_id, sort_order)
SELECT 'craft-' || trim(both '-' from lower(regexp_replace(craft_name, '[^a-zA-Z0-9]+', '-', 'g'))),
       craft_name, 'craft', id, id
FROM crafts_taxonomy
ORDER BY id;

INSERT INTO interests (slug, label, kind, sort_order) VALUES
    ('genre-drama', 'Drama', 'genre', 1),
    ('genre-documentary', 'Documentary', 'genre', 2),
    ('genre-short-film', 'Short film', 'genre', 3),
    ('genre-music-video', 'Music video', 'genre', 4),
    ('genre-ad-film', 'Ad film', 'genre', 5),
    ('genre-horror', 'Horror', 'genre', 6),
    ('genre-comedy', 'Comedy', 'genre', 7),
    ('genre-thriller', 'Thriller', 'genre', 8),
    ('genre-animation', 'Animation', 'genre', 9),
    ('genre-fashion', 'Fashion', 'genre', 10),
    ('genre-web-series', 'Web series', 'genre', 11),
    ('genre-indie', 'Indie', 'genre', 12),
    ('topic-gear', 'Gear', 'topic', 1),
    ('topic-lighting', 'Lighting', 'topic', 2),
    ('topic-colour-and-grade', 'Colour and grade', 'topic', 3),
    ('topic-sound-design', 'Sound design', 'topic', 4),
    ('topic-screenwriting', 'Screenwriting', 'topic', 5),
    ('topic-casting', 'Casting', 'topic', 6),
    ('topic-behind-the-scenes', 'Behind the scenes', 'topic', 7),
    ('topic-showreels', 'Showreels', 'topic', 8),
    ('topic-festivals', 'Festivals', 'topic', 9),
    ('topic-budgeting', 'Budgeting', 'topic', 10),
    ('topic-student-films', 'Student films', 'topic', 11),
    ('topic-regional-cinema', 'Regional cinema', 'topic', 12);

CREATE TABLE user_interests (
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    interest_id INT NOT NULL REFERENCES interests(id) ON DELETE CASCADE,
    weight REAL NOT NULL DEFAULT 1.0,
    source VARCHAR(20) NOT NULL DEFAULT 'onboarding' CHECK (source IN ('onboarding', 'profile', 'inferred')),
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (user_id, interest_id)
);
CREATE INDEX idx_user_interests_interest ON user_interests(interest_id);
