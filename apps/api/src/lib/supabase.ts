import { createClient } from '@supabase/supabase-js'
import { config } from 'dotenv'
import type {
  Sighting,
  CreateSightingRequest,
  UpdateSightingRequest,
  GetSightingsQuery,
  SightingStats,
  VerificationTier,
  ReviewStatus
} from '../types'

// Load environment variables
config()

const supabaseUrl = process.env.SUPABASE_URL
const supabaseServiceKey = process.env.SUPABASE_SERVICE_KEY

if (!supabaseUrl || !supabaseServiceKey) {
  console.warn('⚠️  Supabase environment variables not configured. Using mock mode.')
  console.warn('Please set SUPABASE_URL and SUPABASE_SERVICE_KEY in your .env file')

  // For development, we can still start the server but database operations will fail
  // This allows the API to run for testing endpoints that don't require database
}

export const supabase = (supabaseUrl && supabaseServiceKey)
  ? createClient(supabaseUrl, supabaseServiceKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false
      }
    })
  : null

// Sightings CRUD operations
export class SightingsService {
  // Get sightings with pagination and filtering
  static async getSightings(query: GetSightingsQuery) {
    if (!supabase) {
      throw new Error('Database not configured. Please set SUPABASE_URL and SUPABASE_SERVICE_KEY environment variables.')
    }

    let supabaseQuery = supabase
      .from('sightings')
      .select('*', { count: 'exact' })

    // Apply filters
    if (query.tier && query.tier.length > 0) {
      supabaseQuery = supabaseQuery.in('tier', query.tier)
    }

    if (query.review_status) {
      supabaseQuery = supabaseQuery.eq('review_status', query.review_status)
    }

    if (query.start_date) {
      supabaseQuery = supabaseQuery.gte('datetime', query.start_date)
    }

    if (query.end_date) {
      supabaseQuery = supabaseQuery.lte('datetime', query.end_date)
    }

    // Geospatial query if lat/lng/radius provided
    if (query.lat !== undefined && query.lng !== undefined && query.radius_km !== undefined) {
      // PostGIS query for locations within radius
      supabaseQuery = supabaseQuery
        .select('*', { count: 'exact' })
        .filter('location', 'ST_DWithin', `ST_MakePoint(${query.lng}, ${query.lat})::geography, ${query.radius_km * 1000}::geography`)
    }

    // Apply pagination and ordering
    const offset = (query.page! - 1) * query.limit!
    supabaseQuery = supabaseQuery
      .order('datetime', { ascending: false })
      .range(offset, offset + query.limit! - 1)

    const { data, error, count } = await supabaseQuery

    if (error) {
      throw new Error(`Failed to fetch sightings: ${error.message}`)
    }

    // Transform PostGIS point to lat/lng - handle multiple formats
    const sightings = (data || []).map(sighting => {
      let lat = 0
      let lng = 0

      if (sighting.location) {
        // Try different PostGIS point formats
        // Standard format: POINT(lng lat)
        let pointMatch = sighting.location.match(/POINT\(([^ ]+) ([^ ]+)\)/)

        if (pointMatch) {
          lng = parseFloat(pointMatch[1])
          lat = parseFloat(pointMatch[2])
        } else {
          // Try EWKT format: SRID=4326;POINT(lng lat)
          pointMatch = sighting.location.match(/SRID=\d+;POINT\(([^ ]+) ([^ ]+)\)/)
          if (pointMatch) {
            lng = parseFloat(pointMatch[1])
            lat = parseFloat(pointMatch[2])
          } else {
            // Try GeoJSON format that might be returned
            if (typeof sighting.location === 'object' && sighting.location.coordinates) {
              lng = sighting.location.coordinates[0]
              lat = sighting.location.coordinates[1]
            }
          }
        }
      }

      return {
        ...sighting,
        location: {
          lat: isNaN(lat) ? 0 : lat,
          lng: isNaN(lng) ? 0 : lng,
        }
      }
    })

    return {
      data: sightings as Sighting[],
      pagination: {
        page: query.page!,
        limit: query.limit!,
        total: count || 0,
        total_pages: Math.ceil((count || 0) / query.limit!)
      }
    }
  }

  // Get single sighting by ID
  static async getSightingById(id: string): Promise<Sighting | null> {
    if (!supabase) {
      throw new Error('Database not configured. Please set SUPABASE_URL and SUPABASE_SERVICE_KEY environment variables.')
    }

    const { data, error } = await supabase
      .from('sightings')
      .select('*')
      .eq('id', id)
      .single()

    if (error) {
      if (error.code === 'PGRST116') {
        return null // Not found
      }
      throw new Error(`Failed to fetch sighting: ${error.message}`)
    }

    // Transform PostGIS point to lat/lng - handle multiple formats
    let lat = 0
    let lng = 0

    if (data.location) {
      // Try different PostGIS point formats
      // Standard format: POINT(lng lat)
      let pointMatch = data.location.match(/POINT\(([^ ]+) ([^ ]+)\)/)

      if (pointMatch) {
        lng = parseFloat(pointMatch[1])
        lat = parseFloat(pointMatch[2])
      } else {
        // Try EWKT format: SRID=4326;POINT(lng lat)
        pointMatch = data.location.match(/SRID=\d+;POINT\(([^ ]+) ([^ ]+)\)/)
        if (pointMatch) {
          lng = parseFloat(pointMatch[1])
          lat = parseFloat(pointMatch[2])
        } else {
          // Try GeoJSON format that might be returned
          if (typeof data.location === 'object' && data.location.coordinates) {
            lng = data.location.coordinates[0]
            lat = data.location.coordinates[1]
          }
        }
      }
    }

    return {
      ...data,
      location: {
        lat: isNaN(lat) ? 0 : lat,
        lng: isNaN(lng) ? 0 : lng,
      }
    } as Sighting
  }

  // Create new sighting
  static async createSighting(sighting: CreateSightingRequest): Promise<Sighting> {
    if (!supabase) {
      throw new Error('Database not configured. Please set SUPABASE_URL and SUPABASE_SERVICE_KEY environment variables.')
    }

    // Transform lat/lng to PostGIS point
    const location = `POINT(${sighting.location.lng} ${sighting.location.lat})`

    const { data, error } = await supabase
      .from('sightings')
      .insert({
        datetime: sighting.datetime,
        location, // PostGIS point format
        address: sighting.address,
        shape: sighting.shape,
        duration: sighting.duration,
        description: sighting.description,
        witness_name: sighting.witness_name,
        tier: 'tier3', // Default tier
        review_status: 'pending', // Default status
        flagged_count: 0,
      })
      .select()
      .single()

    if (error) {
      throw new Error(`Failed to create sighting: ${error.message}`)
    }

    // Transform back to lat/lng format - handle multiple PostGIS formats
    let lat = 0
    let lng = 0

    if (data.location) {
      // Try different PostGIS point formats
      // Standard format: POINT(lng lat)
      let pointMatch = data.location.match(/POINT\(([^ ]+) ([^ ]+)\)/)

      if (pointMatch) {
        lng = parseFloat(pointMatch[1])
        lat = parseFloat(pointMatch[2])
      } else {
        // Try format with brackets: POINT([lng lat])
        pointMatch = data.location.match(/POINT\(\[([^\]]+)\]\)/)
        if (pointMatch) {
          const coords = pointMatch[1].split(' ')
          lng = parseFloat(coords[0])
          lat = parseFloat(coords[1])
        } else {
          // Try EWKT format: SRID=4326;POINT(lng lat)
          pointMatch = data.location.match(/SRID=\d+;POINT\(([^ ]+) ([^ ]+)\)/)
          if (pointMatch) {
            lng = parseFloat(pointMatch[1])
            lat = parseFloat(pointMatch[2])
          } else {
            // Try GeoJSON format that might be returned
            if (typeof data.location === 'object' && data.location.coordinates) {
              lng = data.location.coordinates[0]
              lat = data.location.coordinates[1]
            }
          }
        }
      }
    }

    return {
      ...data,
      location: {
        lat: isNaN(lat) ? 0 : lat,
        lng: isNaN(lng) ? 0 : lng,
      }
    } as Sighting
  }

  // Update sighting
  static async updateSighting(id: string, updates: UpdateSightingRequest): Promise<Sighting> {
    const { data, error } = await supabase
      .from('sightings')
      .update(updates)
      .eq('id', id)
      .select()
      .single()

    if (error) {
      if (error.code === 'PGRST116') {
        throw new Error('Sighting not found')
      }
      throw new Error(`Failed to update sighting: ${error.message}`)
    }

    // Transform PostGIS point to lat/lng - handle multiple formats
    let lat = 0
    let lng = 0

    if (data.location) {
      // Try different PostGIS point formats
      // Standard format: POINT(lng lat)
      let pointMatch = data.location.match(/POINT\(([^ ]+) ([^ ]+)\)/)

      if (pointMatch) {
        lng = parseFloat(pointMatch[1])
        lat = parseFloat(pointMatch[2])
      } else {
        // Try EWKT format: SRID=4326;POINT(lng lat)
        pointMatch = data.location.match(/SRID=\d+;POINT\(([^ ]+) ([^ ]+)\)/)
        if (pointMatch) {
          lng = parseFloat(pointMatch[1])
          lat = parseFloat(pointMatch[2])
        } else {
          // Try GeoJSON format that might be returned
          if (typeof data.location === 'object' && data.location.coordinates) {
            lng = data.location.coordinates[0]
            lat = data.location.coordinates[1]
          }
        }
      }
    }

    return {
      ...data,
      location: {
        lat: isNaN(lat) ? 0 : lat,
        lng: isNaN(lng) ? 0 : lng,
      }
    } as Sighting
  }

  // Delete sighting
  static async deleteSighting(id: string): Promise<void> {
    const { error } = await supabase
      .from('sightings')
      .delete()
      .eq('id', id)

    if (error) {
      throw new Error(`Failed to delete sighting: ${error.message}`)
    }
  }

  // Get sightings statistics
  static async getSightingsStats(): Promise<SightingStats> {
    const [totalResult, tierResult, statusResult, recentResult, shapesResult] = await Promise.all([
      // Total count
      supabase.from('sightings').select('id', { count: 'exact', head: true }),

      // Count by tier
      supabase.from('sightings').select('tier'),

      // Count by status
      supabase.from('sightings').select('review_status'),

      // Recent count (last 7 days)
      supabase
        .from('sightings')
        .select('id', { count: 'exact', head: true })
        .gte('datetime', new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString()),

      // Top shapes
      supabase.from('sightings').select('shape')
    ])

    if (totalResult.error || tierResult.error || statusResult.error || recentResult.error || shapesResult.error) {
      throw new Error('Failed to fetch statistics')
    }

    // Process tier counts
    const by_tier = tierResult.data?.reduce((acc, sighting) => {
      acc[sighting.tier as VerificationTier] = (acc[sighting.tier as VerificationTier] || 0) + 1
      return acc
    }, {} as Record<VerificationTier, number>) || {} as Record<VerificationTier, number>

    // Process status counts
    const by_status = statusResult.data?.reduce((acc, sighting) => {
      acc[sighting.review_status as ReviewStatus] = (acc[sighting.review_status as ReviewStatus] || 0) + 1
      return acc
    }, {} as Record<ReviewStatus, number>) || {} as Record<ReviewStatus, number>

    // Process top shapes
    const shapeCounts = shapesResult.data?.reduce((acc, sighting) => {
      acc[sighting.shape] = (acc[sighting.shape] || 0) + 1
      return acc
    }, {} as Record<string, number>) || {}

    const top_shapes = Object.entries(shapeCounts)
      .sort(([, a], [, b]) => b - a)
      .slice(0, 10)
      .map(([shape, count]) => ({ shape, count }))

    return {
      total_sightings: totalResult.count || 0,
      by_tier,
      by_status,
      recent_count: recentResult.count || 0,
      top_shapes,
      monthly_counts: [] // TODO: Implement monthly aggregation
    }
  }
}