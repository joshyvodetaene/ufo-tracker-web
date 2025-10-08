# 🚀 Deployment Guide - UFO Sightings Tracker

Vollständige Anleitung zum Deployen aller Services.

## 📋 Voraussetzungen

- Node.js 20+
- Docker & Docker Compose
- Git
- Supabase Account
- Google Maps API Key

## 🎯 Deployment-Optionen

### Option 1: Alles lokal (Entwicklung)

**Schritt 1: Frontend**
```bash
# Im Hauptverzeichnis
npm install
cp .env.example .env

# Bearbeite .env:
# VITE_SUPABASE_URL=http://localhost:54321
# VITE_SUPABASE_ANON_KEY=<von supabase start>
# VITE_GOOGLE_MAPS_API_KEY=<dein key>

npm run dev
# Öffne http://localhost:5173
```

**Schritt 2: Supabase lokal**
```bash
supabase start
# Speichere die Ausgabe (URL, Keys)

# Migrationen anwenden
supabase db reset
```

**Schritt 3: Backend Services (Docker)**
```bash
# Alle Services starten
docker-compose up -d

# Logs anschauen
docker-compose logs -f

# Services stoppen
docker-compose down
```

---

### Option 2: Hybrid (Frontend + Supabase Cloud, Services lokal)

**Schritt 1: Supabase Cloud Setup**
1. Gehe zu https://supabase.com
2. Erstelle neues Projekt
3. Warte 2 Minuten bis fertig
4. Kopiere URL und Keys aus Settings > API

**Schritt 2: Migrationen deployen**
```bash
# Verbinde lokales Projekt mit Cloud
supabase link --project-ref <your-project-ref>

# Push Migrationen
supabase db push

# Verifiziere
supabase db diff
```

**Schritt 3: Frontend deployen (Vercel)**
```bash
# Frontend build
npm run build

# Vercel CLI installieren
npm i -g vercel

# Deploy
vercel

# Environment Variables in Vercel setzen:
# - VITE_SUPABASE_URL
# - VITE_SUPABASE_ANON_KEY
# - VITE_GOOGLE_MAPS_API_KEY

# Production deploy
vercel --prod
```

**Schritt 4: Backend Services (Fly.io)**
```bash
# Webcrawler
cd services/webcrawler
fly launch
fly secrets set SUPABASE_URL=your-url
fly secrets set SUPABASE_SERVICE_KEY=your-service-key
fly secrets set REDDIT_CLIENT_ID=your-id
fly secrets set REDDIT_CLIENT_SECRET=your-secret
fly secrets set REDDIT_USERNAME=your-username
fly secrets set REDDIT_PASSWORD=your-password
fly deploy

# API Poller
cd ../api-poller
fly launch
fly secrets set SUPABASE_URL=your-url
fly secrets set SUPABASE_SERVICE_KEY=your-service-key
fly secrets set NASA_API_KEY=your-key
fly secrets set SPACETRACK_USERNAME=your-username
fly secrets set SPACETRACK_PASSWORD=your-password
fly deploy
```

---

### Option 3: Vollständig in der Cloud

**Frontend: Vercel** (wie Option 2)

**Backend Services: Railway**
```bash
# Railway CLI installieren
npm i -g railway

# Login
railway login

# Webcrawler deployen
cd services/webcrawler
railway init
railway up

# Environment Variables setzen
railway variables set SUPABASE_URL=your-url
railway variables set SUPABASE_SERVICE_KEY=your-key
# ... alle anderen vars

# API Poller deployen
cd ../api-poller
railway init
railway up
railway variables set ...
```

**Oder mit Docker auf VPS:**
```bash
# Auf deinem Server
git clone your-repo
cd ufo-sightings

# .env erstellen
nano .env
# Füge alle Environment Variables ein

# Services starten
docker-compose up -d

# Nginx Setup für Frontend
# Frontend build kopieren nach /var/www/ufo-sightings
```

---

## 🔑 API Keys Setup

### 1. Google Maps API
```
1. https://console.cloud.google.com/
2. Neues Projekt erstellen
3. APIs & Services > Library
4. Suche "Maps JavaScript API"
5. Enable
6. Credentials > Create Credentials > API Key
7. Restrict Key:
   - Application restrictions: HTTP referrers
   - Websites: yourdomain.com, localhost:5173
   - API restrictions: Maps JavaScript API
```

### 2. Supabase
```
1. https://supabase.com/dashboard
2. New Project
3. Settings > API
4. Kopiere: URL, anon key, service_role key
```

### 3. Reddit API
```
1. https://www.reddit.com/prefs/apps
2. Create App
3. Typ: script
4. Redirect URI: http://localhost
5. Kopiere: client_id, client_secret
```

### 4. NASA API
```
1. https://api.nasa.gov/
2. Generate API Key
3. ODER nutze: DEMO_KEY (limitiert)
```

### 5. Space-Track.org
```
1. https://www.space-track.org/auth/createAccount
2. Kostenlose Registrierung
3. Login credentials = API credentials
```

---

## 📊 Monitoring & Logs

### Vercel (Frontend)
```bash
# Logs
vercel logs

# Dashboard
https://vercel.com/dashboard
```

### Fly.io (Backend)
```bash
# Logs
fly logs -a webcrawler-app
fly logs -a api-poller-app

# Status
fly status

# Metrics
fly dashboard
```

### Railway
```bash
railway logs
railway status
```

### Docker Compose (Lokal)
```bash
# Alle Logs
docker-compose logs -f

# Einzelner Service
docker-compose logs -f webcrawler

# Status
docker-compose ps
```

### Supabase
```bash
# Lokale Logs
supabase db logs

# Cloud Dashboard
https://app.supabase.com/project/your-project/logs
```

---

## 🐛 Troubleshooting

### Frontend zeigt keine Karte
```bash
# Prüfe Browser Console
# Häufige Fehler:
# - Google Maps API Key fehlt/ungültig
# - Domain nicht in API Key whitelisted
# - Billing nicht aktiviert

# Fix:
# 1. Google Cloud Console > APIs & Services > Credentials
# 2. Prüfe Key Restrictions
# 3. Aktiviere Billing Account
```

### Keine Sichtungen in der Karte
```bash
# Prüfe Datenbank
supabase db psql
SELECT COUNT(*) FROM sightings WHERE review_status='reviewed';

# Wenn 0:
# 1. Seed-Daten importieren (Kaggle Dataset)
# 2. Oder Crawler laufen lassen
# 3. Oder manuell Testdaten einfügen
```

### Webcrawler findet nichts
```bash
# Logs prüfen
docker-compose logs webcrawler

# Häufige Fehler:
# - Website-Struktur geändert (NUFORC)
# - API Rate Limits (Reddit)
# - Credentials falsch

# Fix:
# 1. Prüfe Website manuell
# 2. Update Selektoren in nuforc-crawler.ts
# 3. Verifiziere API Credentials
```

### Supabase Connection Error
```bash
# Lokale Supabase:
supabase status
# Wenn nicht running:
supabase start

# Cloud Supabase:
# Prüfe URL und Keys in .env
# Prüfe Firewall/Network
# Prüfe Supabase Dashboard Status
```

---

## 📈 Performance & Skalierung

### Kostenlose Tier Limits

**Vercel:**
- 100GB Bandwidth/Monat
- Unbegrenzte Requests
- ✅ Ausreichend für 5000+ Nutzer/Monat

**Supabase Free:**
- 500MB Database
- 2GB Bandwidth
- ⚠️ Für ~1000 Sichtungen
- Upgrade auf Pro ($25/mo) für 8GB

**Fly.io Free:**
- 3 VMs @ 256MB RAM
- 3GB persistent disk
- 160GB Bandwidth
- ✅ Gut für beide Services

**Google Maps:**
- $200 Gratis/Monat
- ~28,000 Map Loads
- ✅ Ausreichend für Start

### Bei Wachstum:

**10K Nutzer/Monat:**
- Supabase Pro: $25/mo
- Google Maps: ~$50/mo
- Fly.io: $10-20/mo
- **Total: ~$85/mo**

**100K Nutzer/Monat:**
- Supabase Team: $599/mo
- Google Maps: ~$500/mo
- Fly.io: $100/mo
- CDN (Cloudflare): $20/mo
- **Total: ~$1220/mo**

---

## ✅ Deployment Checklist

### Vor dem Launch:

- [ ] Alle Environment Variables gesetzt
- [ ] Google Maps API Key aktiviert & restricted
- [ ] Supabase Migrationen applied
- [ ] Seed-Daten importiert (optional)
- [ ] Frontend build erfolgreich
- [ ] Backend Services laufen
- [ ] Logs zeigen keine Errors
- [ ] Test-Sichtung auf Karte sichtbar
- [ ] Mobile Ansicht getestet
- [ ] Error Tracking aktiviert (Sentry)
- [ ] Analytics aktiviert (Plausible/GA)
- [ ] Domain konfiguriert
- [ ] SSL Zertifikat aktiv
- [ ] Backup-Strategie definiert

### Nach dem Launch:

- [ ] Monitoring aufgesetzt
- [ ] Alerts konfiguriert
- [ ] Performance gemessen
- [ ] Feedback gesammelt
- [ ] Erste Daten gesammelt
- [ ] Community informiert

---

## 🎉 Launch-Kommandos

**All-in-One Prod Deployment:**

```bash
#!/bin/bash
# deploy.sh

echo "🚀 Deploying UFO Sightings Tracker..."

# 1. Frontend
echo "📦 Building Frontend..."
npm run build
vercel --prod

# 2. Database Migrations
echo "🗄️ Pushing Database Migrations..."
supabase db push

# 3. Webcrawler
echo "🕷️ Deploying Webcrawler..."
cd services/webcrawler
fly deploy
cd ../..

# 4. API Poller
echo "📡 Deploying API Poller..."
cd services/api-poller
fly deploy
cd ../..

echo "✅ Deployment Complete!"
echo "🌐 Frontend: https://yourdomain.com"
echo "📊 Supabase: https://app.supabase.com/project/your-project"
echo "🔧 Fly.io: https://fly.io/dashboard"
```

Mach es ausführbar:
```bash
chmod +x deploy.sh
./deploy.sh
```

---

**Viel Erfolg beim Deployment! 🛸**
