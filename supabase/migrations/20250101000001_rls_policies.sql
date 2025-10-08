-- Enable Row Level Security on all tables
ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE sightings ENABLE ROW LEVEL SECURITY;
ALTER TABLE media ENABLE ROW LEVEL SECURITY;
ALTER TABLE comments ENABLE ROW LEVEL SECURITY;
ALTER TABLE flags ENABLE ROW LEVEL SECURITY;
ALTER TABLE admin_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_log ENABLE ROW LEVEL SECURITY;

-- ============================================================================
-- PROFILES POLICIES
-- ============================================================================

-- Anyone can view public profiles
CREATE POLICY "Public profiles are viewable by everyone"
ON profiles
FOR SELECT
TO anon, authenticated
USING (true);

-- Users can insert their own profile
CREATE POLICY "Users can create their own profile"
ON profiles
FOR INSERT
TO authenticated
WITH CHECK (auth.uid() = id);

-- Users can update their own profile
CREATE POLICY "Users can update their own profile"
ON profiles
FOR UPDATE
TO authenticated
USING (auth.uid() = id)
WITH CHECK (auth.uid() = id);

-- ============================================================================
-- SIGHTINGS POLICIES
-- ============================================================================

-- Anyone can view non-spam, reviewed sightings
CREATE POLICY "Anyone can view approved sightings"
ON sightings
FOR SELECT
TO anon, authenticated
USING (tier != 'spam' AND review_status = 'reviewed');

-- Authenticated users can view their own pending sightings
CREATE POLICY "Users can view their own sightings"
ON sightings
FOR SELECT
TO authenticated
USING (auth.uid() = created_by);

-- Admins can view all sightings
CREATE POLICY "Admins can view all sightings"
ON sightings
FOR SELECT
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM admin_users
    WHERE admin_users.user_id = auth.uid()
  )
);

-- Authenticated users can create sightings
CREATE POLICY "Authenticated users can create sightings"
ON sightings
FOR INSERT
TO authenticated
WITH CHECK (auth.uid() = created_by);

-- Users can update their own pending sightings
CREATE POLICY "Users can update own pending sightings"
ON sightings
FOR UPDATE
TO authenticated
USING (
  auth.uid() = created_by 
  AND review_status = 'pending'
)
WITH CHECK (
  auth.uid() = created_by 
  AND review_status = 'pending'
);

-- Admins can update any sighting
CREATE POLICY "Admins can update any sighting"
ON sightings
FOR UPDATE
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM admin_users
    WHERE admin_users.user_id = auth.uid()
  )
);

-- Users can delete their own pending sightings
CREATE POLICY "Users can delete own pending sightings"
ON sightings
FOR DELETE
TO authenticated
USING (
  auth.uid() = created_by 
  AND review_status = 'pending'
);

-- Admins can delete any sighting
CREATE POLICY "Admins can delete any sighting"
ON sightings
FOR DELETE
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM admin_users
    WHERE admin_users.user_id = auth.uid()
  )
);

-- ============================================================================
-- MEDIA POLICIES
-- ============================================================================

-- Anyone can view media for approved sightings
CREATE POLICY "Anyone can view media for approved sightings"
ON media
FOR SELECT
TO anon, authenticated
USING (
  EXISTS (
    SELECT 1 FROM sightings
    WHERE sightings.id = media.sighting_id
    AND sightings.tier != 'spam'
    AND sightings.review_status = 'reviewed'
  )
);

-- Users can view media for their own sightings
CREATE POLICY "Users can view media for own sightings"
ON media
FOR SELECT
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM sightings
    WHERE sightings.id = media.sighting_id
    AND sightings.created_by = auth.uid()
  )
);

-- Admins can view all media
CREATE POLICY "Admins can view all media"
ON media
FOR SELECT
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM admin_users
    WHERE admin_users.user_id = auth.uid()
  )
);

-- Authenticated users can upload media
CREATE POLICY "Authenticated users can upload media"
ON media
FOR INSERT
TO authenticated
WITH CHECK (auth.uid() = uploaded_by);

-- Users can delete their own media
CREATE POLICY "Users can delete own media"
ON media
FOR DELETE
TO authenticated
USING (auth.uid() = uploaded_by);

-- Admins can delete any media
CREATE POLICY "Admins can delete any media"
ON media
FOR DELETE
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM admin_users
    WHERE admin_users.user_id = auth.uid()
  )
);

-- ============================================================================
-- COMMENTS POLICIES
-- ============================================================================

-- Anyone can view comments on approved sightings
CREATE POLICY "Anyone can view comments on approved sightings"
ON comments
FOR SELECT
TO anon, authenticated
USING (
  EXISTS (
    SELECT 1 FROM sightings
    WHERE sightings.id = comments.sighting_id
    AND sightings.tier != 'spam'
    AND sightings.review_status = 'reviewed'
  )
);

-- Authenticated users can create comments
CREATE POLICY "Authenticated users can create comments"
ON comments
FOR INSERT
TO authenticated
WITH CHECK (auth.uid() = user_id);

-- Users can update their own comments
CREATE POLICY "Users can update own comments"
ON comments
FOR UPDATE
TO authenticated
USING (auth.uid() = user_id)
WITH CHECK (auth.uid() = user_id);

-- Users can delete their own comments
CREATE POLICY "Users can delete own comments"
ON comments
FOR DELETE
TO authenticated
USING (auth.uid() = user_id);

-- Admins can delete any comment
CREATE POLICY "Admins can delete any comment"
ON comments
FOR DELETE
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM admin_users
    WHERE admin_users.user_id = auth.uid()
  )
);

-- ============================================================================
-- FLAGS POLICIES
-- ============================================================================

-- Users can view their own flags
CREATE POLICY "Users can view their own flags"
ON flags
FOR SELECT
TO authenticated
USING (auth.uid() = flagged_by);

-- Admins can view all flags
CREATE POLICY "Admins can view all flags"
ON flags
FOR SELECT
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM admin_users
    WHERE admin_users.user_id = auth.uid()
  )
);

-- Authenticated users can create flags
CREATE POLICY "Authenticated users can create flags"
ON flags
FOR INSERT
TO authenticated
WITH CHECK (auth.uid() = flagged_by);

-- Admins can update flags
CREATE POLICY "Admins can update flags"
ON flags
FOR UPDATE
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM admin_users
    WHERE admin_users.user_id = auth.uid()
  )
);

-- ============================================================================
-- ADMIN_USERS POLICIES
-- ============================================================================

-- Only super admins can view admin users
CREATE POLICY "Super admins can view admin users"
ON admin_users
FOR SELECT
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM admin_users
    WHERE admin_users.user_id = auth.uid()
    AND admin_users.role = 'super_admin'
  )
);

-- Only super admins can manage admin users
CREATE POLICY "Super admins can manage admin users"
ON admin_users
FOR ALL
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM admin_users
    WHERE admin_users.user_id = auth.uid()
    AND admin_users.role = 'super_admin'
  )
);

-- ============================================================================
-- AUDIT_LOG POLICIES
-- ============================================================================

-- Only admins can view audit logs
CREATE POLICY "Admins can view audit logs"
ON audit_log
FOR SELECT
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM admin_users
    WHERE admin_users.user_id = auth.uid()
  )
);

-- No one can modify audit logs (insert-only via trigger)
-- Insert policy handled by trigger function

-- ============================================================================
-- HELPER FUNCTIONS FOR RLS
-- ============================================================================

-- Function to check if user is admin
CREATE OR REPLACE FUNCTION is_admin()
RETURNS BOOLEAN AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1 FROM admin_users
    WHERE user_id = auth.uid()
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Function to check if user is super admin
CREATE OR REPLACE FUNCTION is_super_admin()
RETURNS BOOLEAN AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1 FROM admin_users
    WHERE user_id = auth.uid()
    AND role = 'super_admin'
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Comments
COMMENT ON POLICY "Anyone can view approved sightings" ON sightings 
IS 'Public read access for verified, non-spam sightings';

COMMENT ON POLICY "Authenticated users can create sightings" ON sightings 
IS 'Registered users can submit new sighting reports';

COMMENT ON FUNCTION is_admin() 
IS 'Helper function to check if current user has admin privileges';
