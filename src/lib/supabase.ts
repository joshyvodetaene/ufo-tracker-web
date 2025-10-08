import { createClient } from '@supabase/supabase-js'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

if (!supabaseUrl || !supabaseAnonKey) {
  throw new Error('Missing Supabase environment variables')
}

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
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

// Types for database tables
export interface Sighting {
  id: string
  datetime: string
  location: {
    type: string
    coordinates: [number, number]
  }
  address: string | null
  shape: string
  duration: string
  description: string
  witness_name: string | null
  tier: 'tier1' | 'tier2' | 'tier3' | 'tier4' | 'spam'
  review_status: 'pending' | 'reviewed' | 'flagged'
  created_at: string
  updated_at: string
}

export interface SightingWithCoords extends Omit<Sighting, 'location'> {
  lat: number
  lng: number
}
