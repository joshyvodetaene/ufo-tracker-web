# UFO Sightings Tracker - Frontend MVP

A React 18 + TypeScript + Vite frontend application for tracking and visualizing UFO sightings in real-time.

## Features

### 🚀 Core Functionality
- **Interactive Google Maps**: Dark-themed map with custom markers
- **Real-time Geolocation**: Auto-detects user location with fallback
- **Sighting Visualization**: Color-coded markers by verification tier
- **Filter System**: Time range and classification filters
- **Responsive Design**: Works seamlessly on desktop and mobile

### 🎨 UI/UX
- **Dark Mode**: Default dark theme with glass morphism effects
- **Loading States**: Smooth animations and loading indicators
- **Interactive Info Windows**: Click markers for detailed sighting information
- **One-Click Access**: Simple "Show All Sightings" button for immediate access

### 🛸 Sighting Classification
- **Tier 1 (Red)**: Very Credible
- **Tier 2 (Orange)**: Credible
- **Tier 3 (Yellow)**: Unexplained
- **Tier 4 (Blue)**: Likely Explainable

## Tech Stack

- **Framework**: React 18 with TypeScript
- **Build Tool**: Vite
- **Styling**: Tailwind CSS (dark mode by default)
- **Maps**: Google Maps JavaScript API
- **State Management**: React Query (TanStack Query)
- **Icons**: Custom SVG markers
- **Type Safety**: Full TypeScript configuration

## Quick Start

### Prerequisites
- Node.js 18+
- Google Maps API key

### Installation

1. **Clone and navigate to the app:**
```bash
cd apps/web
```

2. **Install dependencies:**
```bash
npm install
```

3. **Set up environment variables:**
```bash
# Create .env file from example
cp ../../.env.example .env
```

4. **Add your Google Maps API key:**
```env
VITE_MAPBOX_TOKEN=your-google-maps-api-key-here
```

5. **Start development server:**
```bash
npm run dev
```

6. **Open your browser:**
Navigate to `http://localhost:5173`

## Available Scripts

```bash
# Development
npm run dev          # Start dev server
npm run build        # Build for production
npm run preview      # Preview production build

# Code Quality
npm run lint         # Run ESLint
npm run format       # Format with Prettier
npm run type-check   # TypeScript type checking

# Testing
npm test             # Run tests
npm run test:ui      # Run tests with UI
```

## Project Structure

```
src/
├── components/          # React components
│   ├── GoogleMap.tsx   # Map component with markers
│   └── MapControls.tsx # Filter and control UI
├── hooks/              # Custom React hooks
│   ├── useGeolocation.ts
│   └── useSightings.ts
├── lib/                # Utilities and services
│   ├── google-maps.ts  # Maps utilities and markers
│   └── supabase.ts     # Data service (mock data for MVP)
├── types/              # TypeScript definitions
│   └── index.ts
├── App.tsx             # Main application component
├── main.tsx            # Application entry point
└── index.css           # Global styles with Tailwind
```

## Mock Data

For MVP purposes, the app includes mock sighting data from:
- Berlin, Germany (Tier 1 - Disc)
- Paris, France (Tier 2 - Triangle)
- London, UK (Tier 3 - Sphere)
- New York, USA (Tier 4 - Light)

## Google Maps Setup

1. **Get API Key:**
   - Visit [Google Cloud Console](https://console.cloud.google.com/)
   - Create a new project or select existing one
   - Enable Maps JavaScript API
   - Create credentials (API Key)

2. **Configure API Key:**
   ```env
   VITE_MAPBOX_TOKEN=your-actual-api-key
   ```

3. **Security (Recommended):**
   - Restrict API key to your domain
   - Enable HTTP referrers for production

## Environment Variables

Required variables in `.env`:

```env
# Supabase (for future integration)
VITE_SUPABASE_URL=your-supabase-url
VITE_SUPABASE_ANON_KEY=your-supabase-anon-key

# Google Maps API (required for MVP)
VITE_MAPBOX_TOKEN=your-google-maps-api-key

# Optional features
VITE_ENABLE_REALTIME=true
VITE_ENABLE_COMMENTS=true
VITE_ENABLE_MEDIA_UPLOAD=true
```

## Features in Detail

### Map Interaction
- Click markers to see detailed sighting information
- Automatic map centering on user location
- Custom tier-based marker colors
- Smooth animations and transitions

### Filtering System
- **Time Range**: 24 hours, 7 days, 30 days, or all time
- **Classification**: Filter by verification tiers
- **Real-time Updates**: Instant filter application

### Responsive Design
- Mobile-first approach
- Touch-friendly controls
- Optimized for various screen sizes
- Adaptive map controls

## Future Enhancements

- [ ] Real Supabase integration
- [ ] Marker clustering for performance
- [ ] Sighting submission form
- [ ] User authentication
- [ ] Admin dashboard
- [ ] Advanced search capabilities
- [ ] Export functionality
- [ ] Push notifications

## Troubleshooting

### Maps Not Loading
- Verify Google Maps API key is valid
- Check browser console for API errors
- Ensure API key has Maps JavaScript API enabled

### Geolocation Issues
- Check browser location permissions
- Verify HTTPS (required for geolocation)
- Fallback to default location (Berlin) if denied

### Performance Issues
- Enable marker clustering for many sightings
- Check network connection
- Verify API key quotas

## License

This project is part of the UFO Sightings Tracker system.