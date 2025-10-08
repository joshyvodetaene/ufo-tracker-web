import { createClient } from '@supabase/supabase-js'
import type { Sighting, VerificationTier, ReviewStatus } from '@/types'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

// For MVP, use mock client if Supabase not configured
export const supabase = supabaseUrl && supabaseAnonKey && supabaseUrl !== 'http://localhost:54321'
  ? createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: true
      },
      realtime: {
        params: {
          eventsPerSecond: 10
        }
      }
    })
  : null // Mock client for development

// Mock data for MVP development
const mockSightings: Sighting[] = [
  {
    id: '1',
    datetime: '2024-01-15T20:30:00Z',
    location: { lat: 52.5200, lng: 13.4050 }, // Berlin
    address: 'Berlin, Germany',
    shape: 'disc',
    duration: '5 minutes',
    description: 'A silent disc-shaped object hovered above the city center before rapidly ascending.',
    witness_name: 'Anonymous',
    tier: 'tier1',
    review_status: 'reviewed',
    source: 'NUFORC',
    created_at: '2024-01-15T21:00:00Z',
    updated_at: '2024-01-15T21:00:00Z'
  },
  {
    id: '2',
    datetime: '2024-01-14T22:15:00Z',
    location: { lat: 48.8566, lng: 2.3522 }, // Paris
    address: 'Paris, France',
    shape: 'triangle',
    duration: '10 minutes',
    description: 'Three bright lights in triangular formation moving silently across the night sky.',
    witness_name: 'M. Dubois',
    tier: 'tier2',
    review_status: 'reviewed',
    source: 'MUFON',
    created_at: '2024-01-14T22:45:00Z',
    updated_at: '2024-01-14T22:45:00Z'
  },
  {
    id: '3',
    datetime: '2024-01-13T19:45:00Z',
    location: { lat: 51.5074, lng: -0.1278 }, // London
    address: 'London, UK',
    shape: 'sphere',
    duration: '2 minutes',
    description: 'Orange sphere hovering over the Thames, emitting no sound.',
    witness_name: 'J. Smith',
    tier: 'tier3',
    review_status: 'reviewed',
    source: 'Local Report',
    created_at: '2024-01-13T20:00:00Z',
    updated_at: '2024-01-13T20:00:00Z'
  },
  {
    id: '4',
    datetime: '2024-01-12T01:30:00Z',
    location: { lat: 40.7128, lng: -74.0060 }, // New York
    address: 'New York, USA',
    shape: 'light',
    duration: '15 minutes',
    description: 'Pulsating light that changed colors and moved erratically.',
    witness_name: 'Anonymous',
    tier: 'tier4',
    review_status: 'reviewed',
    source: 'UFO Watcher',
    created_at: '2024-01-12T01:45:00Z',
    updated_at: '2024-01-12T01:45:00Z'
  }
]

export async function getSightings(filter?: {
  timeRange?: string
  tier?: VerificationTier[]
}): Promise<Sighting[]> {
  // For MVP, return mock data with artificial delay
  return new Promise((resolve) => {
    setTimeout(() => {
      let filtered = mockSightings

      if (filter?.tier && filter.tier.length > 0) {
        filtered = filtered.filter(s => filter.tier!.includes(s.tier))
      }

      if (filter?.timeRange && filter.timeRange !== 'all') {
        const now = new Date()
        let cutoffDate: Date

        switch (filter.timeRange) {
          case '24h':
            cutoffDate = new Date(now.getTime() - 24 * 60 * 60 * 1000)
            break
          case '7d':
            cutoffDate = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000)
            break
          case '30d':
            cutoffDate = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000)
            break
          default:
            cutoffDate = new Date(0)
        }

        filtered = filtered.filter(s => new Date(s.datetime) >= cutoffDate)
      }

      resolve(filtered)
    }, 500) // Simulate network delay
  })
}

export async function getSightingById(id: string): Promise<Sighting | null> {
  return new Promise((resolve) => {
    setTimeout(() => {
      const sighting = mockSightings.find(s => s.id === id)
      resolve(sighting || null)
    }, 300)
  })
}