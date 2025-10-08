import { z } from 'zod'

// Database Types
export type VerificationTier = 'tier1' | 'tier2' | 'tier3' | 'tier4' | 'spam'
export type ReviewStatus = 'pending' | 'reviewed' | 'flagged'
export type AdminRole = 'moderator' | 'admin' | 'super_admin'

// Sighting Types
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
  contact_email?: string
  tier: VerificationTier
  review_status: ReviewStatus
  flagged_count: number
  media_urls?: string[]
  source?: string
  created_at: string
  updated_at: string
  created_by?: string
}

// API Request/Response Types
export interface CreateSightingRequest {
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
  contact_email?: string
  source?: string
}

export interface UpdateSightingRequest {
  tier?: VerificationTier
  review_status?: ReviewStatus
  flagged_count?: number
}

export interface GetSightingsQuery {
  page?: number
  limit?: number
  tier?: VerificationTier[]
  review_status?: ReviewStatus
  start_date?: string
  end_date?: string
  lat?: number
  lng?: number
  radius_km?: number
}

export interface SightingsResponse {
  data: Sighting[]
  pagination: {
    page: number
    limit: number
    total: number
    total_pages: number
  }
}

// Stats Types
export interface SightingStats {
  total_sightings: number
  by_tier: Record<VerificationTier, number>
  by_status: Record<ReviewStatus, number>
  recent_count: number
  top_shapes: Array<{ shape: string; count: number }>
  monthly_counts: Array<{ month: string; count: number }>
}

// API Error Types
export interface ApiError {
  error: string
  message: string
  details?: any
  timestamp: string
}

// Health Check Types
export interface HealthCheck {
  status: 'healthy' | 'unhealthy'
  timestamp: string
  services: {
    api: string
    database: string
    redis?: string
  }
  version: string
  uptime: number
}

// Zod Schemas for Validation
export const CreateSightingSchema = z.object({
  datetime: z.string().datetime(),
  location: z.object({
    lat: z.number().min(-90).max(90),
    lng: z.number().min(-180).max(180),
  }),
  address: z.string().optional(),
  shape: z.enum(['disc', 'sphere', 'triangle', 'cigar', 'chevron', 'formation', 'light', 'other']),
  duration: z.string().min(1).max(100),
  description: z.string().min(50).max(5000),
  witness_name: z.string().optional(),
  contact_email: z.string().email().optional(),
  source: z.string().optional(),
})

export const UpdateSightingSchema = z.object({
  tier: z.enum(['tier1', 'tier2', 'tier3', 'tier4', 'spam']).optional(),
  review_status: z.enum(['pending', 'reviewed', 'flagged']).optional(),
  flagged_count: z.number().min(0).optional(),
})

export const GetSightingsSchema = z.object({
  page: z.coerce.number().min(1).default(1),
  limit: z.coerce.number().min(1).max(100).default(20),
  tier: z.array(z.enum(['tier1', 'tier2', 'tier3', 'tier4', 'spam'])).optional(),
  review_status: z.enum(['pending', 'reviewed', 'flagged']).optional(),
  start_date: z.string().datetime().optional(),
  end_date: z.string().datetime().optional(),
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
  radius_km: z.number().min(0).max(1000).optional(),
}).refine(
  (data) => {
    // If lat/lng are provided, radius must also be provided
    if ((data.lat !== undefined || data.lng !== undefined) && data.radius_km === undefined) {
      return false
    }
    return true
  },
  {
    message: "If lat/lng are provided, radius_km must also be provided",
  }
)