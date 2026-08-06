-- Migration 006: Rave Social Proof System (Karma Engine)

CREATE TABLE raves_log (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    giver_id UUID REFERENCES users(id) ON DELETE SET NULL,
    receiver_id UUID REFERENCES users(id) ON DELETE CASCADE,
    context VARCHAR(100) DEFAULT 'Portfolio Appreciation',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    -- Anti-spam: One Rave per unique user pair
    CONSTRAINT unique_user_pair_rave UNIQUE(giver_id, receiver_id)
);

CREATE INDEX idx_raves_receiver ON raves_log(receiver_id);
CREATE INDEX idx_raves_giver ON raves_log(giver_id);
CREATE INDEX idx_raves_created_at ON raves_log(created_at DESC);

-- Trigger to increment total_raves on user table when a rave is given
CREATE OR REPLACE FUNCTION increment_rave_count()
RETURNS TRIGGER AS $$
BEGIN
    UPDATE users SET total_raves = total_raves + 1 WHERE id = NEW.receiver_id;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trigger_increment_rave
AFTER INSERT ON raves_log
FOR EACH ROW
EXECUTE FUNCTION increment_rave_count();

-- Trigger to decrement total_raves when a rave is removed
CREATE OR REPLACE FUNCTION decrement_rave_count()
RETURNS TRIGGER AS $$
BEGIN
    UPDATE users SET total_raves = total_raves - 1 WHERE id = OLD.receiver_id;
    RETURN OLD;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trigger_decrement_rave
AFTER DELETE ON raves_log
FOR EACH ROW
EXECUTE FUNCTION decrement_rave_count();
