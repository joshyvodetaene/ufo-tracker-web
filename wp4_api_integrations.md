# Workpackage 4 – API Integrations (NASA / CelesTrak / OpenSky / SpaceTrack)

## Ziel
Externe APIs einbinden

## Aufgaben
1. Implementiere Klassen:
   - `SpaceTrackAPI`
   - `CelesTrakAPI`
   - `NASAFireballAPI`
   - `OpenSkyAPI`
2. Polling-Scheduler (BullMQ oder Cron)
3. Deduplication & Upsert in Supabase
4. Error Handling + Logging

## Deliverables
- `/services/api-integrations/*.ts`
- `/workers/api-poller.worker.ts`
- `APIIntegrationService.ts`
