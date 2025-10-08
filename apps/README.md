# Apps Directory Structure

This directory contains the main applications for the UFO Sightings Tracker project.

## Directory Structure

```
apps/
├── api/                     # Backend API service
│   ├── src/
│   │   ├── index.ts        # Main server entry point
│   │   └── health.ts       # Health check endpoints
│   ├── package.json        # Backend dependencies
│   └── tsconfig.json       # TypeScript configuration
└── web/                    # Frontend web application
    ├── src/                # React application source
    ├── package.json        # Frontend dependencies
    └── vite.config.ts      # Vite build configuration
```

## Quick Start

### Backend API (apps/api)

```bash
cd apps/api
npm install
npm run dev
```

The API will be available at `http://localhost:3001`
Health check: `http://localhost:3001/health`

### Frontend Web (apps/web)

```bash
cd apps/web
npm install
npm run dev
```

The web app will be available at `http://localhost:5173`

## Services Integration

- **Redis**: Shared caching and queue service
- **Supabase**: Shared database and authentication
- **External APIs**: Integrated via background services

## Environment Configuration

Both applications share the root `.env.example` file. Copy it to `.env` and configure:

```bash
cp .env.example .env
# Edit .env with your configuration
```

## Deployment

- **Frontend**: Vercel deployment ready
- **Backend**: Railway/Fly.io deployment ready
- **Database**: Supabase managed PostgreSQL
- **Caching**: Redis (Upstash or self-hosted)