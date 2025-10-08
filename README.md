# UFO Sightings & Space Anomalies Tracker

A real-time, interactive web application for tracking and visualizing UFO sightings and space anomalies from around the globe.

## 🚀 Features

- **Interactive Global Map**: Real-time visualization of sightings with color-coded markers
- **Sighting Submission**: Easy-to-use form for reporting new sightings
- **Advanced Search**: Filter by location, date, shape, and verification tier
- **Real-time Updates**: Live notifications for nearby sightings
- **Verification System**: 5-tier classification system for data integrity
- **Admin Dashboard**: Moderation tools and analytics
- **Media Support**: Upload photos and videos of sightings
- **Responsive Design**: Works seamlessly on desktop and mobile

## 🛠️ Tech Stack

- **Frontend**: React 18 + TypeScript + Vite
- **UI**: Tailwind CSS + shadcn/ui
- **Mapping**: Leaflet.js with clustering
- **Backend**: Supabase (PostgreSQL + Auth + Realtime + Storage)
- **State Management**: React Query + Zustand
- **Forms**: React Hook Form + Zod
- **Deployment**: Vercel

## 📋 Prerequisites

- Node.js 18+ and npm/pnpm/yarn
- Supabase account (free tier is fine)
- Mapbox account (free tier) for mapping
- Git

## 🚀 Quick Start

### 1. Clone the repository

```bash
git clone <your-repo-url>
cd ufo-sightings
```

### 2. Install dependencies

```bash
npm install
# or
pnpm install
# or
yarn install
```

### 3. Install Supabase CLI

```bash
npm install -g supabase
```

### 4. Set up Supabase locally

```bash
# Initialize Supabase (if not already done)
supabase init

# Start local Supabase instance
supabase start
```

This will start a local Supabase instance with PostgreSQL, Auth, and Realtime. You'll see output with your local credentials.

### 5. Set up environment variables

Copy the `.env.example` file to `.env`:

```bash
cp .env.example .env
```

Fill in your credentials:

```env
# Supabase (from supabase start output)
VITE_SUPABASE_URL=http://localhost:54321
VITE_SUPABASE_ANON_KEY=your-anon-key

# Mapbox
VITE_MAPBOX_TOKEN=your-mapbox-token

# reCAPTCHA (optional for development)
VITE_RECAPTCHA_SITE_KEY=your-recaptcha-key
```

### 6. Run database migrations

```bash
supabase db reset
```

This will apply all migrations from the `supabase/migrations` folder.

### 7. Start the development server

```bash
npm run dev
```

Open [http://localhost:5173](http://localhost:5173) in your browser.

## 📁 Project Structure

```
ufo-sightings/
├── src/
│   ├── components/          # React components
│   │   ├── Map/            # Map-related components
│   │   ├── SightingForm/   # Submission form
│   │   ├── SightingCard/   # Sighting display card
│   │   ├── SearchFilters/  # Search and filter UI
│   │   └── AdminDashboard/ # Admin interface
│   ├── hooks/              # Custom React hooks
│   │   ├── useSightings.ts
│   │   ├── useRealtime.ts
│   │   └── useGeolocation.ts
│   ├── lib/                # Utility functions
│   │   ├── supabase.ts     # Supabase client
│   │   ├── geocoding.ts    # Geocoding utilities
│   │   └── validation.ts   # Zod schemas
│   ├── pages/              # Page components
│   │   ├── Home.tsx
│   │   ├── SightingDetail.tsx
│   │   ├── Submit.tsx
│   │   └── Admin.tsx
│   ├── types/              # TypeScript types
│   │   └── database.types.ts
│   ├── App.tsx
│   └── main.tsx
├── supabase/
│   ├── migrations/         # Database migrations
│   ├── functions/          # Edge functions
│   └── config.toml         # Supabase config
├── public/                 # Static assets
├── .env.example
├── package.json
├── tsconfig.json
├── vite.config.ts
└── README.md
```

## 🗄️ Database Schema

The database includes these main tables:

- **sightings**: Core sighting reports with geolocation
- **profiles**: Extended user profiles
- **media**: Photos and videos attached to sightings
- **comments**: User comments on sightings
- **flags**: User-reported issues with sightings
- **admin_users**: Admin role assignments
- **audit_log**: Track admin actions

See `supabase/migrations/` for detailed schema definitions.

## 🔐 Authentication

The app uses Supabase Auth with:

- Email/password authentication
- Magic link sign-in
- Social auth (Google, GitHub) - configure in Supabase dashboard
- Row Level Security (RLS) for data protection

## 🗺️ Mapping

The app uses Leaflet.js for mapping with:

- Marker clustering for performance
- Custom markers color-coded by verification tier
- Geospatial search within radius
- Real-time marker updates

## 📊 Admin Features

Access admin dashboard at `/admin` (requires admin role):

- Review pending sightings
- Assign verification tiers
- Moderate media uploads
- View analytics
- Manage user flags

To create an admin user:

```sql
-- In Supabase SQL editor or local psql
INSERT INTO admin_users (user_id, role)
VALUES ('your-user-id', 'admin');
```

## 🚢 Deployment

### Deploy to Vercel

1. Push your code to GitHub
2. Import project in Vercel
3. Add environment variables
4. Deploy!

### Set up production Supabase

1. Create a new project at [supabase.com](https://supabase.com)
2. Run migrations:
   ```bash
   supabase link --project-ref your-project-ref
   supabase db push
   ```
3. Update `.env` with production credentials

## 🧪 Testing

```bash
# Run unit tests
npm test

# Run E2E tests
npm run test:e2e

# Run linting
npm run lint

# Type checking
npm run type-check
```

## 📝 Environment Variables

| Variable | Description | Required |
|----------|-------------|----------|
| `VITE_SUPABASE_URL` | Supabase project URL | Yes |
| `VITE_SUPABASE_ANON_KEY` | Supabase anonymous key | Yes |
| `VITE_MAPBOX_TOKEN` | Mapbox access token | Yes |
| `VITE_RECAPTCHA_SITE_KEY` | reCAPTCHA v3 site key | No (dev only) |

## 🔧 Development Commands

```bash
# Start dev server
npm run dev

# Build for production
npm run build

# Preview production build
npm run preview

# Run linter
npm run lint

# Format code
npm run format

# Type check
npm run type-check

# Database commands
supabase db reset        # Reset local database
supabase db push         # Push migrations to remote
supabase db pull         # Pull schema from remote
supabase migration new   # Create new migration
```

## 🐛 Troubleshooting

### Supabase connection issues

If you can't connect to local Supabase:

```bash
supabase stop
supabase start
```

### Port conflicts

If port 5173 is in use, Vite will automatically try the next available port.

### Migration errors

Reset your local database:

```bash
supabase db reset
```

### Map not loading

Check that your Mapbox token is valid and has the correct permissions.

## 📚 API Documentation

### Public Endpoints

- `GET /api/sightings` - Get sightings with filters
- `GET /api/sightings/:id` - Get single sighting
- `POST /api/sightings` - Submit new sighting (rate-limited)
- `GET /api/sightings/nearby` - Get nearby sightings

### Authenticated Endpoints

- `POST /api/sightings/:id/comments` - Add comment
- `POST /api/sightings/:id/flag` - Flag sighting

### Admin Endpoints

- `PATCH /api/admin/sightings/:id` - Update sighting tier
- `GET /api/admin/review-queue` - Get pending reviews
- `GET /api/admin/analytics` - Get analytics data

See the full PRD document for complete API specifications.

## 🤝 Contributing

1. Fork the repository
2. Create your feature branch: `git checkout -b feature/amazing-feature`
3. Commit your changes: `git commit -m 'Add amazing feature'`
4. Push to the branch: `git push origin feature/amazing-feature`
5. Open a Pull Request

## 📄 License

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.

## 🙏 Acknowledgments

- [NUFORC](https://nuforc.org) for verification tier system inspiration
- [Supabase](https://supabase.com) for the amazing backend platform
- [Leaflet](https://leafletjs.com) for mapping capabilities
- UFO researchers and witnesses worldwide

## 📞 Support

For issues and questions:

- Create an issue in the GitHub repository
- Email: support@ufo-sightings.com
- Documentation: [Full PRD](UFO_Sightings_PRD.md)

## 🗺️ Roadmap

### MVP (Current)
- ✅ Database schema
- ✅ Authentication
- ✅ Sighting submission
- ✅ Map visualization
- ✅ Search functionality

### Phase 2 (Q2 2025)
- [ ] Mobile apps
- [ ] Push notifications
- [ ] ML pattern detection
- [ ] Government API integration

### Phase 3 (Q3 2025)
- [ ] Researcher API
- [ ] AR visualization
- [ ] Advanced analytics

See the [PRD](UFO_Sightings_PRD.md) for the complete roadmap.

---

**Built with ❤️ for the UFO research community**
