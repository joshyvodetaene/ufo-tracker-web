# UFO Sightings Project Setup Guide

This guide will help you set up the UFO Sightings Tracker project using Claude Code and the provided files.

## 📁 Project Files Created

The following files have been generated for you:

```
ufo-sightings/
├── .env.example              # Environment variables template
├── .gitignore               # Git ignore rules
├── README.md                # Project documentation
├── package.json             # Dependencies and scripts
├── tsconfig.json            # TypeScript configuration
├── tsconfig.node.json       # TypeScript config for Node
├── vite.config.ts           # Vite bundler configuration
├── tailwind.config.js       # Tailwind CSS configuration
├── postcss.config.js        # PostCSS configuration
├── index.html               # HTML entry point
└── supabase/
    └── migrations/
        ├── 20250101000000_initial_schema.sql
        ├── 20250101000001_rls_policies.sql
        ├── 20250101000002_realtime_and_functions.sql
        └── 20250101000003_seed_data.sql
```

## 🚀 Quick Start with Claude Code

### Step 1: Install Dependencies

Open your terminal in the project directory and run:

```bash
cd ufo-sightings
npm install
```

This will install all necessary dependencies defined in `package.json`.

### Step 2: Install Supabase CLI

```bash
npm install -g supabase
```

### Step 3: Initialize Supabase

```bash
supabase init
```

This creates a `.supabase` directory (already in .gitignore).

### Step 4: Start Local Supabase

```bash
supabase start
```

This command will:
- Start a local PostgreSQL database
- Start Supabase Auth, Storage, and Realtime services
- Output your local credentials

**Save the output!** You'll need:
- API URL (usually http://localhost:54321)
- anon key
- service_role key

### Step 5: Set Up Environment Variables

```bash
cp .env.example .env
```

Edit `.env` and add your credentials from Step 4:

```env
VITE_SUPABASE_URL=http://localhost:54321
VITE_SUPABASE_ANON_KEY=your-anon-key-from-step-4
VITE_MAPBOX_TOKEN=get-from-mapbox.com
```

### Step 6: Apply Database Migrations

The migrations are already in `supabase/migrations/`. Apply them:

```bash
supabase db reset
```

This will:
- Create all tables (sightings, profiles, media, comments, flags, etc.)
- Set up Row Level Security policies
- Create helper functions
- Add indexes for performance
- Insert seed data

### Step 7: Verify Database Setup

Check the database:

```bash
supabase db diff
```

Or open the Supabase Studio dashboard:

```bash
supabase start
# Then visit http://localhost:54323
```

## 🎨 Using Claude Code for Development

### Creating the Source Files

Now you can use Claude Code to generate the React application:

#### 1. Create the main Supabase client

```bash
claude-code "Create src/lib/supabase.ts with Supabase client initialization using environment variables"
```

#### 2. Create type definitions

```bash
claude-code "Generate src/types/database.types.ts with TypeScript types matching our database schema"
```

#### 3. Build the Map component

```bash
claude-code "Create src/components/Map/SightingsMap.tsx - an interactive Leaflet map with marker clustering, color-coded by tier, and click handlers for sighting details"
```

#### 4. Build the Submission Form

```bash
claude-code "Create src/components/SightingForm/SubmitForm.tsx with React Hook Form, Zod validation, geolocation picker, and media upload"
```

#### 5. Create custom hooks

```bash
claude-code "Create src/hooks/useSightings.ts using React Query to fetch sightings with filters"
```

```bash
claude-code "Create src/hooks/useRealtime.ts to subscribe to Supabase Realtime updates for new sightings"
```

#### 6. Build the pages

```bash
claude-code "Create src/pages/Home.tsx with the main map view and search filters"
```

```bash
claude-code "Create src/pages/SightingDetail.tsx to display full sighting information"
```

```bash
claude-code "Create src/pages/Submit.tsx with the submission form"
```

```bash
claude-code "Create src/pages/Admin.tsx with moderation dashboard for admins"
```

### Example Claude Code Prompts

Here are detailed prompts you can use:

**For the Supabase client:**
```
Create src/lib/supabase.ts that:
- Imports createClient from @supabase/supabase-js
- Reads VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY from env
- Exports a configured supabase client
- Includes TypeScript types
```

**For the main map:**
```
Create src/components/Map/SightingsMap.tsx that:
- Uses react-leaflet with MapContainer, TileLayer, Marker
- Implements marker clustering with leaflet.markercluster
- Colors markers based on tier (red=tier1, orange=tier2, yellow=tier3, blue=tier4)
- Shows popup on marker click with sighting preview
- Accepts props for filters and onSightingClick callback
- Uses Mapbox tiles
- Centers on user location by default
```

**For real-time updates:**
```
Create src/hooks/useRealtime.ts that:
- Uses Supabase Realtime to subscribe to sightings table
- Listens for INSERT events
- Filters out spam tier
- Returns new sightings and manages subscription cleanup
- Uses React Query to invalidate cache on new sighting
```

## 🧪 Testing Your Setup

### 1. Start the dev server

```bash
npm run dev
```

Visit http://localhost:5173

### 2. Test authentication

```bash
# Create a test user via Supabase Studio
# Go to http://localhost:54323
# Navigate to Authentication > Users
# Click "Add User"
```

### 3. Test submission

- Sign in with your test user
- Navigate to /submit
- Fill out the form
- Submit a sighting
- Check the database in Supabase Studio

### 4. Test admin functions

```sql
-- In Supabase Studio SQL Editor
INSERT INTO admin_users (user_id, role)
VALUES ('your-user-id-here', 'admin');
```

Then visit /admin to test moderation features.

## 📚 Database Schema Reference

### Main Tables

**sightings**
- Core sighting reports
- Geography point for location
- Verification tier enum
- Full-text search index on description

**profiles**
- Extended user data
- Reputation score
- Auto-created on signup

**media**
- Photos/videos linked to sightings
- Stored in Supabase Storage
- Thumbnail generation

**comments**
- Discussion threads
- Linked to authenticated users

**flags**
- Community moderation
- Auto-flag at 3+ flags

**admin_users**
- Role-based access control
- Three roles: moderator, admin, super_admin

**audit_log**
- Tracks all admin actions
- Immutable (no updates/deletes)

### Key Functions

**get_nearby_sightings(lat, lng, radius)**
- Returns sightings within radius
- Orders by distance

**search_sightings(query)**
- Full-text search
- Ranks by relevance

**get_sightings_stats()**
- Aggregate statistics
- Used for dashboard

## 🔒 Security Features

### Row Level Security (RLS)

All tables have RLS enabled. Key policies:

- **Public read**: Only approved, non-spam sightings
- **Authenticated write**: Users can submit sightings
- **Owner access**: Users can edit their own pending sightings
- **Admin access**: Admins can modify any record

### Rate Limiting

Built-in database trigger:
- 3 submissions per user per day
- Can be adjusted in migration file

### Data Protection

- Contact emails are encrypted (pgcrypto)
- Media files scanned on upload
- GDPR-compliant (right to deletion)

## 🚢 Deployment

### Deploy to Production

#### 1. Create Supabase Project

Visit https://supabase.com and create a new project.

#### 2. Link Local to Remote

```bash
supabase link --project-ref your-project-ref
```

#### 3. Push Migrations

```bash
supabase db push
```

#### 4. Deploy Frontend to Vercel

```bash
# Install Vercel CLI
npm i -g vercel

# Deploy
vercel
```

#### 5. Add Environment Variables

In Vercel dashboard, add:
- VITE_SUPABASE_URL (from Supabase project settings)
- VITE_SUPABASE_ANON_KEY (from Supabase project settings)
- VITE_MAPBOX_TOKEN (from Mapbox)
- VITE_RECAPTCHA_SITE_KEY (from Google)

## 🐛 Troubleshooting

### Supabase won't start

```bash
supabase stop
supabase start
```

### Migration errors

```bash
# Reset and reapply
supabase db reset
```

### Port conflicts

Edit `vite.config.ts` to change port:

```typescript
server: {
  port: 3000, // Change this
}
```

### Database connection issues

Check `.env` file has correct credentials from `supabase start` output.

### TypeScript errors

```bash
npm run type-check
```

## 📖 Next Steps

1. **Implement Authentication UI**: Create login/signup forms
2. **Add Search Filters**: Build the filter component
3. **Create Admin Dashboard**: Implement review queue
4. **Add Media Upload**: Integrate Supabase Storage
5. **Implement Real-time**: Add toast notifications
6. **Build Analytics**: Create charts with Recharts
7. **Add Comments**: Implement discussion threads
8. **Mobile Responsive**: Test and optimize for mobile
9. **SEO Optimization**: Add meta tags and sitemap
10. **Testing**: Write unit and E2E tests

## 🤝 Working with Claude Code

### Iterative Development

Claude Code works best with clear, specific prompts:

**Good:**
```
Create a React component that displays a sighting card with:
- Tier badge with color
- Date formatted with date-fns
- Location as clickable link
- Truncated description (100 chars)
- "View Details" button
- Responsive design with Tailwind
```

**Too Vague:**
```
Make a sighting component
```

### Request File Structure

```
Create src/components/SightingCard/index.tsx and src/components/SightingCard/SightingCard.tsx with proper exports
```

### Ask for Tests

```
Create src/components/SightingCard/SightingCard.test.tsx with Vitest tests covering all props and edge cases
```

## 📞 Support

- Full PRD: See `UFO_Sightings_PRD.md`
- Supabase Docs: https://supabase.com/docs
- React Query: https://tanstack.com/query
- Leaflet: https://leafletjs.com/reference.html

---

**Happy coding! 🛸**
