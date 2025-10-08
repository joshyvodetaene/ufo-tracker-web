-- Enable necessary extensions
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "postgis";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- Create custom types
CREATE TYPE verification_tier AS ENUM ('tier1', 'tier2', 'tier3', 'tier4', 'spam');
CREATE TYPE review_status AS ENUM ('pending', 'reviewed', 'flagged');
CREATE TYPE admin_role AS ENUM ('moderator', 'admin', 'super_admin');
CREATE TYPE flag_status AS ENUM ('pending', 'resolved', 'dismissed');

-- Create profiles table (extends auth.users)
CREATE TABLE profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  username TEXT UNIQUE,
  display_name TEXT,
  bio TEXT,
  avatar_url TEXT,
  location TEXT,
  reputation_score INTEGER DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Create sightings table
CREATE TABLE sightings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  datetime TIMESTAMPTZ NOT NULL,
  location GEOGRAPHY(POINT, 4326) NOT NULL,
  address TEXT,
  shape TEXT NOT NULL CHECK (shape IN ('disc', 'sphere', 'triangle', 'cigar', 'chevron', 'formation', 'light', 'other')),
  duration TEXT NOT NULL,
  description TEXT NOT NULL CHECK (char_length(description) >= 50 AND char_length(description) <= 5000),
  witness_name TEXT,
  contact_email TEXT, -- Will be encrypted
  tier verification_tier DEFAULT 'tier3',
  review_status review_status DEFAULT 'pending',
  flagged_count INTEGER DEFAULT 0,
  media_urls TEXT[],
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  
  -- Constraints
  CONSTRAINT future_date_check CHECK (datetime <= NOW()),
  CONSTRAINT valid_tier CHECK (tier IS NOT NULL)
);

-- Create media table
CREATE TABLE media (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sighting_id UUID REFERENCES sightings(id) ON DELETE CASCADE,
  file_url TEXT NOT NULL,
  file_type TEXT NOT NULL,
  file_size INTEGER NOT NULL,
  thumbnail_url TEXT,
  uploaded_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  
  CONSTRAINT valid_file_size CHECK (file_size > 0 AND file_size <= 10485760) -- 10MB max
);

-- Create comments table
CREATE TABLE comments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sighting_id UUID REFERENCES sightings(id) ON DELETE CASCADE,
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  content TEXT NOT NULL CHECK (char_length(content) >= 1 AND char_length(content) <= 2000),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Create flags table
CREATE TABLE flags (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sighting_id UUID REFERENCES sightings(id) ON DELETE CASCADE,
  flagged_by UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  reason TEXT NOT NULL,
  status flag_status DEFAULT 'pending',
  created_at TIMESTAMPTZ DEFAULT NOW(),
  resolved_at TIMESTAMPTZ,
  resolved_by UUID REFERENCES auth.users(id) ON DELETE SET NULL
);

-- Create admin_users table
CREATE TABLE admin_users (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  role admin_role DEFAULT 'moderator',
  granted_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  granted_at TIMESTAMPTZ DEFAULT NOW()
);

-- Create audit_log table
CREATE TABLE audit_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id UUID NOT NULL,
  old_value JSONB,
  new_value JSONB,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Create indexes for performance
CREATE INDEX idx_sightings_location ON sightings USING GIST (location);
CREATE INDEX idx_sightings_datetime ON sightings (datetime DESC);
CREATE INDEX idx_sightings_shape ON sightings (shape);
CREATE INDEX idx_sightings_tier ON sightings (tier);
CREATE INDEX idx_sightings_review_status ON sightings (review_status);
CREATE INDEX idx_sightings_created_by ON sightings (created_by);
CREATE INDEX idx_sightings_description_fts ON sightings USING GIN (to_tsvector('english', description));

CREATE INDEX idx_media_sighting_id ON media (sighting_id);
CREATE INDEX idx_media_uploaded_by ON media (uploaded_by);

CREATE INDEX idx_comments_sighting_id ON comments (sighting_id);
CREATE INDEX idx_comments_user_id ON comments (user_id);

CREATE INDEX idx_flags_sighting_id ON flags (sighting_id);
CREATE INDEX idx_flags_status ON flags (status);

CREATE INDEX idx_audit_log_admin_id ON audit_log (admin_id);
CREATE INDEX idx_audit_log_entity ON audit_log (entity_type, entity_id);
CREATE INDEX idx_audit_log_created_at ON audit_log (created_at DESC);

-- Create updated_at trigger function
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Add updated_at triggers
CREATE TRIGGER update_profiles_updated_at
  BEFORE UPDATE ON profiles
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_sightings_updated_at
  BEFORE UPDATE ON sightings
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_comments_updated_at
  BEFORE UPDATE ON comments
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at_column();

-- Function to encrypt contact email
CREATE OR REPLACE FUNCTION encrypt_contact_email()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.contact_email IS NOT NULL AND NEW.contact_email != '' THEN
    NEW.contact_email = encode(
      encrypt(NEW.contact_email::bytea, 'encryption-key'::bytea, 'aes'),
      'base64'
    );
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER encrypt_sighting_email
  BEFORE INSERT OR UPDATE ON sightings
  FOR EACH ROW
  WHEN (NEW.contact_email IS NOT NULL)
  EXECUTE FUNCTION encrypt_contact_email();

-- Function to log admin actions
CREATE OR REPLACE FUNCTION log_admin_action()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO audit_log (admin_id, action, entity_type, entity_id, old_value, new_value)
  VALUES (
    auth.uid(),
    TG_OP,
    TG_TABLE_NAME,
    COALESCE(NEW.id, OLD.id),
    to_jsonb(OLD),
    to_jsonb(NEW)
  );
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER log_sighting_tier_changes
  AFTER UPDATE OF tier ON sightings
  FOR EACH ROW
  WHEN (OLD.tier IS DISTINCT FROM NEW.tier)
  EXECUTE FUNCTION log_admin_action();

-- Materialized view for analytics
CREATE MATERIALIZED VIEW sightings_by_month AS
SELECT 
  DATE_TRUNC('month', datetime) as month,
  COUNT(*) as count,
  shape,
  tier
FROM sightings
WHERE tier != 'spam'
GROUP BY month, shape, tier;

CREATE INDEX idx_sightings_by_month ON sightings_by_month (month DESC);

-- Function to refresh materialized view
CREATE OR REPLACE FUNCTION refresh_sightings_analytics()
RETURNS void AS $$
BEGIN
  REFRESH MATERIALIZED VIEW CONCURRENTLY sightings_by_month;
END;
$$ LANGUAGE plpgsql;

-- Comments
COMMENT ON TABLE sightings IS 'Core table storing UFO and space anomaly sighting reports';
COMMENT ON TABLE profiles IS 'Extended user profiles with reputation system';
COMMENT ON TABLE media IS 'Photos and videos attached to sightings';
COMMENT ON TABLE comments IS 'User comments and discussions on sightings';
COMMENT ON TABLE flags IS 'User-reported issues with sightings for moderation';
COMMENT ON TABLE admin_users IS 'Users with administrative privileges';
COMMENT ON TABLE audit_log IS 'Audit trail of all administrative actions';
