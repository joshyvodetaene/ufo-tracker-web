# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

### user settings
Always search the web for best practices and api documentations before coding.

## Project Overview

This is a **UFO Sightings & Space Anomalies Tracker** - a real-time, interactive web application for tracking and visualizing UFO sightings and space anomalies from around the globe. The application allows users to submit sightings, view them on an interactive map, and filter by various criteria.

## Key Commands

### Development
```bash
# Start development server
npm run dev

# Build for production
npm run build

# Preview production build
npm run preview

# Type checking
npm run type-check
```

### Code Quality
```bash
# Run linter
npm run lint

# Format code
npm run format

# Run tests
npm run test

# Run tests with UI
npm run test:ui

# Run E2E tests
npm run test:e2e
```

### Database Management
```bash
# Start local Supabase instance
supabase start

# Reset local database
supabase db reset

# Push migrations to remote
supabase db push

# Create new migration
supabase migration new <name>
```

### Services
```bash
# Start API poller service
cd services/api-poller
npm install
npm start

# Start webcrawler service
cd services/webcrawler
npm install
npm start
```

## Architecture Overview

### Frontend Architecture
- **React 18 + TypeScript**: Main application framework
- **Vite**: Build tool and development server
- **React Router**: Client-side routing
- **React Query (TanStack Query)**: Server state management and caching
- **Zustand**: Client state management
- **Tailwind CSS + shadcn/ui**: Styling and UI components
- **React Hook Form + Zod**: Form handling and validation

### Mapping & Visualization
- **Google Maps Integration**: Primary mapping service (`src/components/Map/GoogleMapView`)
- **Leaflet.js**: Alternative mapping solution (configured but not currently used)
- **Real-time Updates**: WebSocket connections for live sighting updates

### Backend & Database
- **Supabase**: Backend-as-a-Service providing:
  - PostgreSQL database with PostGIS for geospatial queries
  - Authentication system
  - Realtime subscriptions
  - File storage for media uploads
  - Row Level Security (RLS)

### Database Schema
The application uses these main tables:
- **sightings**: Core sighting reports with geolocation data
- **profiles**: Extended user profiles and preferences
- **media**: Photos and videos attached to sightings
- **comments**: User comments on sightings
- **flags**: User-reported issues with sightings
- **admin_users**: Admin role assignments
- **audit_log**: Track admin actions
- **webcrawler_sources**: Sources for data collection
- **api_poller_configs**: Configuration for external API polling

### External Services
- **API Poller Service** (`services/api-poller/`): Fetches data from external UFO sighting APIs
- **Webcrawler Service** (`services/webcrawler/`): Scrapes UFO reporting websites for new sightings

### Project Structure
```
src/
├── components/
│   └── Map/                  # Map-related components
│       └── GoogleMapView.tsx # Main Google Maps component
├── lib/
│   ├── supabase.ts          # Supabase client configuration
│   └── google-maps.ts       # Google Maps utilities
├── pages/
│   └── SimpleView.tsx       # Main application view
├── App.tsx                  # Root component with routing
└── main.tsx                 # Application entry point

services/
├── api-poller/              # External API data collection
└── webcrawler/              # Website scraping service

supabase/
├── migrations/              # Database schema migrations
└── config.toml             # Supabase configuration
```

### Environment Configuration
Required environment variables (see `.env.example`):
- `VITE_SUPABASE_URL`: Supabase project URL
- `VITE_SUPABASE_ANON_KEY`: Supabase anonymous key
- `VITE_MAPBOX_TOKEN`: Mapbox access token (for alternative mapping)
- `VITE_RECAPTCHA_SITE_KEY`: reCAPTCHA v3 site key (production)

### Key Features Implementation

#### Sighting Classification System
The application uses a 5-tier verification system:
- **Tier 1**: Very credible (red markers)
- **Tier 2**: Credible (orange markers)
- **Tier 3**: Unexplained (yellow markers)
- **Tier 4**: Likely explainable (blue markers)
- **Spam**: Filtered out

#### Real-time Features
- Live sighting updates via Supabase Realtime
- Geolocation-based user positioning
- Dynamic map marker clustering

#### Data Flow
1. **Sighting Submission**: Users submit sightings through forms
2. **Admin Review**: Sightings go through review process
3. **Classification**: Sightings are assigned verification tiers
4. **Real-time Updates**: Approved sightings appear on map immediately

## Development Workflow

### Local Development Setup
1. Install dependencies: `npm install`
2. Set up environment: Copy `.env.example` to `.env` and fill values
3. Start Supabase: `supabase start`
4. Run migrations: `supabase db reset`
5. Start dev server: `npm run dev`

### Testing Strategy
- **Unit Tests**: Component testing with Vitest
- **E2E Tests**: Full application testing with Playwright
- **Type Safety**: Strict TypeScript configuration
- **Code Quality**: ESLint + Prettier configuration

### Database Development
- All schema changes via migrations in `supabase/migrations/`
- Local development uses Docker-based Supabase instance
- RLS policies enforce data security and access control
- PostGIS extension for geospatial queries and indexing

### Performance Optimizations
- Code splitting configured in Vite config
- Lazy loading for map components
- React Query caching for API responses
- Manual chunk optimization for vendor libraries

### Deployment Notes
- Built for Vercel deployment
- Environment-specific configurations
- Supabase production setup required
- Map services API keys needed for production