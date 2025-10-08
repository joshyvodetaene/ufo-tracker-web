import { Client } from '@googlemaps/google-maps-services-js'
import { logger } from '../../lib/logger'
import { supabase } from '../../lib/supabase'
import crypto from 'crypto'

export interface GeocodingResult {
  latitude: number
  longitude: number
  formattedAddress?: string
  addressComponents?: {
    country?: string
    administrativeArea?: string
    locality?: string
    sublocality?: string
    postalCode?: string
    route?: string
    streetNumber?: string
  }
  provider: 'google' | 'nominatim'
  confidenceScore: number
}

export interface NominatimResult {
  place_id: number
  licence: string
  osm_type: string
  osm_id: number
  lat: string
  lon: string
  display_name: string
  address: {
    [key: string]: string
  }
  boundingbox: [string, string, string, string]
}

export class GeocodingService {
  private googleClient: Client
  private nominatimBaseUrl = 'https://nominatim.openstreetmap.org'
  private readonly CACHE_TTL_DAYS = 365
  private readonly MAX_RETRIES = 3
  private readonly RETRY_DELAY_MS = 1000

  constructor() {
    this.googleClient = new Client({})
  }

  /**
   * Main geocoding method with Google Maps as primary and Nominatim as fallback
   */
  public async geocode(address: string): Promise<GeocodingResult | null> {
    if (!address || address.trim().length === 0) {
      logger.warn('GeocodingService: Empty address provided')
      return null
    }

    const normalizedAddress = this.normalizeAddress(address)

    try {
      // Check cache first
      const cachedResult = await this.getCachedResult(normalizedAddress)
      if (cachedResult) {
        logger.debug('GeocodingService: Cache hit for address', { address: normalizedAddress })
        return cachedResult
      }

      // Try Google Maps first
      const googleResult = await this.geocodeWithGoogle(normalizedAddress)
      if (googleResult) {
        await this.cacheResult(normalizedAddress, googleResult)
        return googleResult
      }

      // Fallback to Nominatim
      logger.info('GeocodingService: Google failed, trying Nominatim', { address: normalizedAddress })
      const nominatimResult = await this.geocodeWithNominatim(normalizedAddress)
      if (nominatimResult) {
        await this.cacheResult(normalizedAddress, nominatimResult)
        return nominatimResult
      }

      logger.warn('GeocodingService: All geocoding methods failed', { address: normalizedAddress })
      return null

    } catch (error) {
      logger.error('GeocodingService: Unexpected error during geocoding', {
        address: normalizedAddress,
        error: error instanceof Error ? error.message : 'Unknown error'
      })
      return null
    }
  }

  /**
   * Reverse geocoding: coordinates to address
   */
  public async reverseGeocode(latitude: number, longitude: number): Promise<GeocodingResult | null> {
    const coords = `${latitude},${longitude}`

    try {
      // Check cache first
      const cachedResult = await this.getCachedResult(coords)
      if (cachedResult) {
        logger.debug('GeocodingService: Cache hit for reverse geocoding', { coords })
        return cachedResult
      }

      // Try Google Maps first
      const googleResult = await this.reverseGeocodeWithGoogle(latitude, longitude)
      if (googleResult) {
        await this.cacheResult(coords, googleResult)
        return googleResult
      }

      // Fallback to Nominatim
      logger.info('GeocodingService: Google reverse geocoding failed, trying Nominatim', { coords })
      const nominatimResult = await this.reverseGeocodeWithNominatim(latitude, longitude)
      if (nominatimResult) {
        await this.cacheResult(coords, nominatimResult)
        return nominatimResult
      }

      logger.warn('GeocodingService: All reverse geocoding methods failed', { coords })
      return null

    } catch (error) {
      logger.error('GeocodingService: Unexpected error during reverse geocoding', {
        coords,
        error: error instanceof Error ? error.message : 'Unknown error'
      })
      return null
    }
  }

  /**
   * Google Maps geocoding
   */
  private async geocodeWithGoogle(address: string): Promise<GeocodingResult | null> {
    if (!process.env.GOOGLE_MAPS_API_KEY) {
      logger.warn('GeocodingService: Google Maps API key not configured')
      return null
    }

    for (let attempt = 1; attempt <= this.MAX_RETRIES; attempt++) {
      try {
        const response = await this.googleClient.geocode({
          params: {
            address,
            key: process.env.GOOGLE_MAPS_API_KEY,
            region: 'us', // Bias towards US results
            language: 'en'
          }
        })

        if (response.data.status === 'OK' && response.data.results.length > 0) {
          const result = response.data.results[0]
          return this.convertGoogleResult(result)
        } else if (response.data.status === 'ZERO_RESULTS') {
          logger.info('GeocodingService: Google returned zero results', { address })
          return null
        } else {
          logger.warn('GeocodingService: Google geocoding failed', {
            address,
            status: response.data.status,
            error_message: response.data.error_message
          })
          return null
        }

      } catch (error) {
        if (attempt === this.MAX_RETRIES) {
          logger.error('GeocodingService: Google geocoding failed after all retries', {
            address,
            error: error instanceof Error ? error.message : 'Unknown error'
          })
          return null
        }

        logger.warn(`GeocodingService: Google geocoding attempt ${attempt} failed, retrying...`, {
          address,
          error: error instanceof Error ? error.message : 'Unknown error'
        })

        // Exponential backoff
        await this.sleep(this.RETRY_DELAY_MS * Math.pow(2, attempt - 1))
      }
    }

    return null
  }

  /**
   * Google Maps reverse geocoding
   */
  private async reverseGeocodeWithGoogle(latitude: number, longitude: number): Promise<GeocodingResult | null> {
    if (!process.env.GOOGLE_MAPS_API_KEY) {
      logger.warn('GeocodingService: Google Maps API key not configured')
      return null
    }

    try {
      const response = await this.googleClient.reverseGeocode({
        params: {
          latlng: { lat: latitude, lng: longitude },
          key: process.env.GOOGLE_MAPS_API_KEY,
          language: 'en'
        }
      })

      if (response.data.status === 'OK' && response.data.results.length > 0) {
        const result = response.data.results[0]
        return this.convertGoogleResult(result)
      } else {
        logger.warn('GeocodingService: Google reverse geocoding failed', {
          latitude,
          longitude,
          status: response.data.status
        })
        return null
      }

    } catch (error) {
      logger.error('GeocodingService: Google reverse geocoding failed', {
        latitude,
        longitude,
        error: error instanceof Error ? error.message : 'Unknown error'
      })
      return null
    }
  }

  /**
   * OpenStreetMap Nominatim geocoding
   */
  private async geocodeWithNominatim(address: string): Promise<GeocodingResult | null> {
    for (let attempt = 1; attempt <= this.MAX_RETRIES; attempt++) {
      try {
        const url = `${this.nominatimBaseUrl}/search`
        const params = new URLSearchParams({
          q: address,
          format: 'json',
          addressdetails: '1',
          limit: '1',
          countrycodes: 'us' // Bias towards US results
        })

        const response = await fetch(`${url}?${params}`, {
          headers: {
            'User-Agent': 'UFO-Sightings-App/1.0 (geocoding@ufo-sightings.com)' // Nominatim requires user agent
          }
        })

        if (!response.ok) {
          throw new Error(`HTTP ${response.status}: ${response.statusText}`)
        }

        const data: NominatimResult[] = await response.json()

        if (data && data.length > 0) {
          return this.convertNominatimResult(data[0])
        } else {
          logger.info('GeocodingService: Nominatim returned zero results', { address })
          return null
        }

      } catch (error) {
        if (attempt === this.MAX_RETRIES) {
          logger.error('GeocodingService: Nominatim geocoding failed after all retries', {
            address,
            error: error instanceof Error ? error.message : 'Unknown error'
          })
          return null
        }

        logger.warn(`GeocodingService: Nominatim geocoding attempt ${attempt} failed, retrying...`, {
          address,
          error: error instanceof Error ? error.message : 'Unknown error'
        })

        // Exponential backoff with respect for Nominatim's rate limits
        await this.sleep(this.RETRY_DELAY_MS * Math.pow(2, attempt - 1) * 2)
      }
    }

    return null
  }

  /**
   * OpenStreetMap Nominatim reverse geocoding
   */
  private async reverseGeocodeWithNominatim(latitude: number, longitude: number): Promise<GeocodingResult | null> {
    try {
      const url = `${this.nominatimBaseUrl}/reverse`
      const params = new URLSearchParams({
        lat: latitude.toString(),
        lon: longitude.toString(),
        format: 'json',
        addressdetails: '1',
        zoom: '18'
      })

      const response = await fetch(`${url}?${params}`, {
        headers: {
          'User-Agent': 'UFO-Sightings-App/1.0 (geocoding@ufo-sightings.com)'
        }
      })

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`)
      }

      const data: NominatimResult = await response.json()

      if (data && !data.error) {
        return this.convertNominatimResult(data)
      } else {
        logger.warn('GeocodingService: Nominatim reverse geocoding failed', {
          latitude,
          longitude,
          error: data?.error
        })
        return null
      }

    } catch (error) {
      logger.error('GeocodingService: Nominatim reverse geocoding failed', {
        latitude,
        longitude,
        error: error instanceof Error ? error.message : 'Unknown error'
      })
      return null
    }
  }

  /**
   * Convert Google Maps result to standardized format
   */
  private convertGoogleResult(result: any): GeocodingResult {
    const addressComponents: GeocodingResult['addressComponents'] = {}

    // Extract address components
    for (const component of result.address_components) {
      if (component.types.includes('country')) {
        addressComponents.country = component.long_name
      }
      if (component.types.includes('administrative_area_level_1')) {
        addressComponents.administrativeArea = component.long_name
      }
      if (component.types.includes('locality')) {
        addressComponents.locality = component.long_name
      }
      if (component.types.includes('sublocality') || component.types.includes('sublocality_level_1')) {
        addressComponents.sublocality = component.long_name
      }
      if (component.types.includes('postal_code')) {
        addressComponents.postalCode = component.long_name
      }
      if (component.types.includes('route')) {
        addressComponents.route = component.long_name
      }
      if (component.types.includes('street_number')) {
        addressComponents.streetNumber = component.long_name
      }
    }

    return {
      latitude: result.geometry.location.lat,
      longitude: result.geometry.location.lng,
      formattedAddress: result.formatted_address,
      addressComponents,
      provider: 'google',
      confidenceScore: this.calculateGoogleConfidence(result)
    }
  }

  /**
   * Convert Nominatim result to standardized format
   */
  private convertNominatimResult(result: NominatimResult): GeocodingResult {
    const addressComponents: GeocodingResult['addressComponents'] = {
      country: result.address.country,
      administrativeArea: result.address.state || result.address.county,
      locality: result.address.city || result.address.town || result.address.village,
      sublocality: result.address.suburb || result.address.neighbourhood,
      postalCode: result.address.postcode,
      route: result.address.road,
      streetNumber: result.address.house_number
    }

    return {
      latitude: parseFloat(result.lat),
      longitude: parseFloat(result.lon),
      formattedAddress: result.display_name,
      addressComponents,
      provider: 'nominatim',
      confidenceScore: this.calculateNominatimConfidence(result)
    }
  }

  /**
   * Calculate confidence score for Google results
   */
  private calculateGoogleConfidence(result: any): number {
    // Google doesn't provide explicit confidence scores, so we calculate based on result quality
    let confidence = 0.5

    // Check if we have detailed address components
    if (result.address_components && result.address_components.length >= 4) {
      confidence += 0.2
    }

    // Check if we have a formatted address
    if (result.formatted_address && result.formatted_address.length > 10) {
      confidence += 0.2
    }

    // Check geometry precision (more precise coordinates get higher confidence)
    if (result.geometry.location_type === 'ROOFTOP') {
      confidence += 0.3
    } else if (result.geometry.location_type === 'RANGE_INTERPOLATED') {
      confidence += 0.2
    } else if (result.geometry.location_type === 'GEOMETRIC_CENTER') {
      confidence += 0.1
    }

    return Math.min(confidence, 1.0)
  }

  /**
   * Calculate confidence score for Nominatim results
   */
  private calculateNominatimConfidence(result: NominatimResult): number {
    let confidence = 0.4 // Base confidence for Nominatim (generally less precise than Google)

    // Check importance score (Nominatim provides this)
    if ('importance' in result && typeof result.importance === 'number') {
      confidence += result.importance * 0.4
    }

    // Check address detail level
    if (result.address && Object.keys(result.address).length >= 3) {
      confidence += 0.2
    }

    return Math.min(confidence, 1.0)
  }

  /**
   * Get cached result from database
   */
  private async getCachedResult(query: string): Promise<GeocodingResult | null> {
    try {
      const queryHash = this.generateQueryHash(query)

      const { data, error } = await supabase.rpc('get_cached_geocoding', {
        query_text: query
      })

      if (error) {
        logger.error('GeocodingService: Cache lookup failed', {
          query,
          error: error.message
        })
        return null
      }

      if (data && data.length > 0) {
        const cached = data[0]
        return {
          latitude: parseFloat(cached.latitude),
          longitude: parseFloat(cached.longitude),
          formattedAddress: cached.formatted_address,
          addressComponents: cached.address_components,
          provider: cached.provider,
          confidenceScore: parseFloat(cached.confidence_score)
        }
      }

      return null

    } catch (error) {
      logger.error('GeocodingService: Cache lookup error', {
        query,
        error: error instanceof Error ? error.message : 'Unknown error'
      })
      return null
    }
  }

  /**
   * Cache geocoding result
   */
  private async cacheResult(query: string, result: GeocodingResult): Promise<void> {
    try {
      const { error } = await supabase.rpc('cache_geocoding_result', {
        query_text: query,
        lat: result.latitude,
        lng: result.longitude,
        formatted_addr: result.formattedAddress,
        address_components: result.addressComponents,
        provider_name: result.provider,
        confidence: result.confidenceScore
      })

      if (error) {
        logger.error('GeocodingService: Cache storage failed', {
          query,
          error: error.message
        })
      } else {
        logger.debug('GeocodingService: Result cached successfully', { query })
      }

    } catch (error) {
      logger.error('GeocodingService: Cache storage error', {
        query,
        error: error instanceof Error ? error.message : 'Unknown error'
      })
    }
  }

  /**
   * Normalize address for consistent caching
   */
  private normalizeAddress(address: string): string {
    return address
      .trim()
      .toLowerCase()
      .replace(/\s+/g, ' ') // Normalize whitespace
      .replace(/,\s*/g, ', ') // Normalize commas
      .replace(/\b\s+,\s*\b/g, ',') // Remove spaces around commas
  }

  /**
   * Generate SHA-256 hash for query
   */
  private generateQueryHash(query: string): string {
    return crypto.createHash('sha256').update(this.normalizeAddress(query)).digest('hex')
  }

  /**
   * Sleep helper for retry delays
   */
  private sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms))
  }

  /**
   * Clean up old cache entries
   */
  public async cleanupCache(): Promise<number> {
    try {
      const { data, error } = await supabase.rpc('cleanup_geocoding_cache')

      if (error) {
        logger.error('GeocodingService: Cache cleanup failed', { error: error.message })
        return 0
      }

      const deletedCount = data || 0
      logger.info('GeocodingService: Cache cleanup completed', { deletedCount })
      return deletedCount

    } catch (error) {
      logger.error('GeocodingService: Cache cleanup error', {
        error: error instanceof Error ? error.message : 'Unknown error'
      })
      return 0
    }
  }

  /**
   * Get cache statistics
   */
  public async getCacheStats(): Promise<{
    totalEntries: number
    entriesByProvider: Record<string, number>
    averageUsageCount: number
    oldestEntry: Date | null
  }> {
    try {
      const { data, error } = await supabase
        .from('geocoding_cache')
        .select(`
          provider,
          usage_count,
          created_at
        `)

      if (error) {
        logger.error('GeocodingService: Cache stats failed', { error: error.message })
        return {
          totalEntries: 0,
          entriesByProvider: {},
          averageUsageCount: 0,
          oldestEntry: null
        }
      }

      const totalEntries = data?.length || 0
      const entriesByProvider: Record<string, number> = {}
      let totalUsage = 0
      let oldestDate: Date | null = null

      data?.forEach(entry => {
        entriesByProvider[entry.provider] = (entriesByProvider[entry.provider] || 0) + 1
        totalUsage += entry.usage_count || 0

        const entryDate = new Date(entry.created_at)
        if (!oldestDate || entryDate < oldestDate) {
          oldestDate = entryDate
        }
      })

      return {
        totalEntries,
        entriesByProvider,
        averageUsageCount: totalEntries > 0 ? totalUsage / totalEntries : 0,
        oldestEntry: oldestDate
      }

    } catch (error) {
      logger.error('GeocodingService: Cache stats error', {
        error: error instanceof Error ? error.message : 'Unknown error'
      })
      return {
        totalEntries: 0,
        entriesByProvider: {},
        averageUsageCount: 0,
        oldestEntry: null
      }
    }
  }
}

// Export singleton instance
export const geocodingService = new GeocodingService()