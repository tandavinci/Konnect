-- Migration 008: Public Comments (Pitches on Job Postings)

CREATE TABLE public_comments (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    job_id UUID REFERENCES job_postings(id) ON DELETE CASCADE,
    commenter_id UUID REFERENCES users(id) ON DELETE CASCADE,
    comment_text TEXT NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_public_comments_job ON public_comments(job_id);
CREATE INDEX idx_public_comments_commenter ON public_comments(commenter_id);
CREATE INDEX idx_public_comments_created_at ON public_comments(created_at DESC);
