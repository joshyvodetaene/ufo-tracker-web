export interface Sighting {
  id: string
  datetime: string
  location: {
    lat: number
    lng: number
  }
  address?: string
  shape: string
  duration: string
  description: string
  witness_name?: string
  tier: VerificationTier
  review_status: ReviewStatus
  source?: string
  created_at: string
  updated_at: string
}

export type VerificationTier = 'tier1' | 'tier2' | 'tier3' | 'tier4' | 'spam'
export type ReviewStatus = 'pending' | 'reviewed' | 'flagged'

export interface MapMarker {
  id: string
  position: {
    lat: number
    lng: number
  }
  title: string
  description: string
  tier: VerificationTier
  datetime: string
  source?: string
  distance?: number
}

export interface UserLocation {
  lat: number
  lng: number
}

export interface SightingsFilter {
  timeRange: '24h' | '7d' | '30d' | 'all'
  categories: string[]
  tier?: VerificationTier[]
}