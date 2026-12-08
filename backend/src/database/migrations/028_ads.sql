-- Migration 028: house ads only. No billing, bidding or ad-network tables. Impressions and clicks are rolled up per day.
CREATE TABLE ad_campaigns (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    advertiser_name VARCHAR(120) NOT NULL,
    kind VARCHAR(10) NOT NULL DEFAULT 'house' CHECK (kind = 'house'),
    headline VARCHAR(120) NOT NULL,
    body VARCHAR(300) NOT NULL,
    media_url VARCHAR(500),
    cta_label VARCHAR(40) NOT NULL,
    cta_url VARCHAR(500) NOT NULL,
    interest_ids INT[] NOT NULL DEFAULT '{}',
    craft_ids INT[] NOT NULL DEFAULT '{}',
    city VARCHAR(100),
    starts_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    ends_at TIMESTAMP WITH TIME ZONE,
    status VARCHAR(10) NOT NULL DEFAULT 'active' CHECK (status IN ('draft', 'active', 'paused', 'ended')),
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_ad_campaigns_status ON ad_campaigns(status);

CREATE TABLE ad_stats (
    ad_id UUID NOT NULL REFERENCES ad_campaigns(id) ON DELETE CASCADE,
    day DATE NOT NULL,
    impressions INT NOT NULL DEFAULT 0,
    clicks INT NOT NULL DEFAULT 0,
    PRIMARY KEY (ad_id, day)
);
