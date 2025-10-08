-- Enable Realtime for specific tables
-- Note: This is configured via Supabase dashboard, but we document it here

-- Create publication for realtime (if not exists)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime'
  ) THEN
    CREATE PUBLICATION supabase_realtime;
  END IF;
END $$;

-- Add tables to realtime publication
ALTER PUBLICATION supabase_realtime ADD TABLE sightings;
ALTER PUBLICATION supabase_realtime ADD TABLE comments;

-- ============================================================================
-- HELPER FUNCTIONS
-- ============================================================================

-- Function to get nearby sightings
CREATE OR REPLACE FUNCTION get_nearby_sightings(
  user_lat DOUBLE PRECISION,
  user_lng DOUBLE PRECISION,
  radius_meters DOUBLE PRECISION DEFAULT 100000,
  limit_count INTEGER DEFAULT 50
)
RETURNS TABLE (
  id UUID,
  datetime TIMESTAMPTZ,
  address TEXT,
  shape TEXT,
  tier verification_tier,
  distance_meters DOUBLE PRECISION
) AS $$
BEGIN
  RETURN QUERY
  SELECT 
    s.id,
    s.datetime,
    s.address,
    s.shape,
    s.tier,
    ST_Distance(
      s.location,
      ST_SetSRID(ST_MakePoint(user_lng, user_lat), 4326)::geography
    ) as distance_meters
  FROM sightings s
  WHERE 
    s.tier != 'spam'
    AND s.review_status = 'reviewed'
    AND ST_DWithin(
      s.location,
      ST_SetSRID(ST_MakePoint(user_lng, user_lat), 4326)::geography,
      radius_meters
    )
  ORDER BY distance_meters ASC
  LIMIT limit_count;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Function to search sightings by text
CREATE OR REPLACE FUNCTION search_sightings(
  search_query TEXT,
  limit_count INTEGER DEFAULT 50,
  offset_count INTEGER DEFAULT 0
)
RETURNS TABLE (
  id UUID,
  datetime TIMESTAMPTZ,
  address TEXT,
  shape TEXT,
  tier verification_tier,
  description TEXT,
  rank REAL
) AS $$
BEGIN
  RETURN QUERY
  SELECT 
    s.id,
    s.datetime,
    s.address,
    s.shape,
    s.tier,
    s.description,
    ts_rank(
      to_tsvector('english', s.description || ' ' || COALESCE(s.address, '')),
      plainto_tsquery('english', search_query)
    ) as rank
  FROM sightings s
  WHERE 
    s.tier != 'spam'
    AND s.review_status = 'reviewed'
    AND (
      to_tsvector('english', s.description || ' ' || COALESCE(s.address, '')) 
      @@ plainto_tsquery('english', search_query)
    )
  ORDER BY rank DESC, s.datetime DESC
  LIMIT limit_count
  OFFSET offset_count;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Function to get sightings statistics
CREATE OR REPLACE FUNCTION get_sightings_stats()
RETURNS TABLE (
  total_sightings BIGINT,
  sightings_last_24h BIGINT,
  sightings_last_week BIGINT,
  sightings_last_month BIGINT,
  tier1_count BIGINT,
  tier2_count BIGINT,
  tier3_count BIGINT,
  tier4_count BIGINT,
  most_common_shape TEXT
) AS $$
BEGIN
  RETURN QUERY
  WITH stats AS (
    SELECT
      COUNT(*) FILTER (WHERE tier != 'spam') as total,
      COUNT(*) FILTER (WHERE datetime > NOW() - INTERVAL '24 hours' AND tier != 'spam') as last_24h,
      COUNT(*) FILTER (WHERE datetime > NOW() - INTERVAL '7 days' AND tier != 'spam') as last_week,
      COUNT(*) FILTER (WHERE datetime > NOW() - INTERVAL '30 days' AND tier != 'spam') as last_month,
      COUNT(*) FILTER (WHERE tier = 'tier1') as t1,
      COUNT(*) FILTER (WHERE tier = 'tier2') as t2,
      COUNT(*) FILTER (WHERE tier = 'tier3') as t3,
      COUNT(*) FILTER (WHERE tier = 'tier4') as t4
    FROM sightings
    WHERE review_status = 'reviewed'
  ),
  common_shape AS (
    SELECT shape
    FROM sightings
    WHERE tier != 'spam' AND review_status = 'reviewed'
    GROUP BY shape
    ORDER BY COUNT(*) DESC
    LIMIT 1
  )
  SELECT
    stats.total,
    stats.last_24h,
    stats.last_week,
    stats.last_month,
    stats.t1,
    stats.t2,
    stats.t3,
    stats.t4,
    common_shape.shape
  FROM stats, common_shape;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Function to increment flagged count
CREATE OR REPLACE FUNCTION increment_flag_count()
RETURNS TRIGGER AS $$
BEGIN
  UPDATE sightings
  SET flagged_count = flagged_count + 1
  WHERE id = NEW.sighting_id;
  
  -- Auto-flag sightings with 3+ flags
  IF (SELECT flagged_count FROM sightings WHERE id = NEW.sighting_id) >= 3 THEN
    UPDATE sightings
    SET review_status = 'flagged'
    WHERE id = NEW.sighting_id;
  END IF;
  
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER increment_sighting_flag_count
  AFTER INSERT ON flags
  FOR EACH ROW
  EXECUTE FUNCTION increment_flag_count();

-- Function to validate sighting data
CREATE OR REPLACE FUNCTION validate_sighting_submission()
RETURNS TRIGGER AS $$
BEGIN
  -- Check for duplicate submissions (same user, location, time within 1 hour)
  IF EXISTS (
    SELECT 1 FROM sightings
    WHERE created_by = NEW.created_by
    AND ST_DWithin(
      location,
      NEW.location,
      1000 -- within 1km
    )
    AND ABS(EXTRACT(EPOCH FROM (datetime - NEW.datetime))) < 3600 -- within 1 hour
    AND id != NEW.id
  ) THEN
    RAISE EXCEPTION 'Duplicate sighting detected';
  END IF;
  
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER validate_sighting_before_insert
  BEFORE INSERT ON sightings
  FOR EACH ROW
  EXECUTE FUNCTION validate_sighting_submission();

-- Function to create user profile on signup
CREATE OR REPLACE FUNCTION handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO profiles (id, username, display_name)
  VALUES (
    NEW.id,
    NEW.raw_user_meta_data->>'username',
    NEW.raw_user_meta_data->>'display_name'
  );
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Trigger to create profile when user signs up
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION handle_new_user();

-- ============================================================================
-- SCHEDULED JOBS (requires pg_cron extension - configure via Supabase)
-- ============================================================================

-- Refresh materialized views daily (configure via Supabase dashboard)
-- SELECT cron.schedule(
--   'refresh-sightings-analytics',
--   '0 0 * * *', -- Daily at midnight
--   $$ SELECT refresh_sightings_analytics(); $$
-- );

-- ============================================================================
-- RATE LIMITING (via Supabase Edge Functions or middleware)
-- ============================================================================

-- Function to check submission rate limit
CREATE OR REPLACE FUNCTION check_submission_rate_limit()
RETURNS TRIGGER AS $$
DECLARE
  submission_count INTEGER;
BEGIN
  -- Count submissions in last 24 hours from this user
  SELECT COUNT(*) INTO submission_count
  FROM sightings
  WHERE created_by = NEW.created_by
  AND created_at > NOW() - INTERVAL '24 hours';
  
  IF submission_count >= 3 THEN
    RAISE EXCEPTION 'Rate limit exceeded: maximum 3 submissions per day';
  END IF;
  
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER check_rate_limit_before_insert
  BEFORE INSERT ON sightings
  FOR EACH ROW
  EXECUTE FUNCTION check_submission_rate_limit();

-- Comments
COMMENT ON FUNCTION get_nearby_sightings IS 'Get sightings within radius of a location';
COMMENT ON FUNCTION search_sightings IS 'Full-text search across sighting descriptions and addresses';
COMMENT ON FUNCTION get_sightings_stats IS 'Get aggregate statistics about sightings';
COMMENT ON FUNCTION handle_new_user IS 'Automatically create profile when user signs up';
