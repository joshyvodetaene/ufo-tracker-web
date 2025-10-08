import { logger } from '../../lib/logger'

export interface NormalizedSighting {
  datetime: Date
  location?: {
    address?: string
    city?: string
    state?: string
    country?: string
    coordinates?: {
      latitude: number
      longitude: number
    }
  }
  shape: string
  duration: {
    value: number
    unit: 'seconds' | 'minutes' | 'hours'
    original: string
  }
  description: string
  witnessName?: string
  contactEmail?: string
  media?: string[]
  source?: {
    type: 'user_submission' | 'api_integration' | 'web_crawler'
    name: string
    url?: string
    metadata?: Record<string, any>
  }
  confidence: {
    location: number
    datetime: number
    description: number
    overall: number
  }
}

export interface SightingInput {
  datetime?: string | Date
  location?: string
  city?: string
  state?: string
  country?: string
  latitude?: number
  longitude?: number
  shape?: string
  duration?: string
  description?: string
  witnessName?: string
  contactEmail?: string
  media?: string[]
  source?: {
    type: 'user_submission' | 'api_integration' | 'web_crawler'
    name: string
    url?: string
    metadata?: Record<string, any>
  }
}

export class Normalizer {
  private readonly SHAPES = [
    'disc', 'sphere', 'triangle', 'cigar', 'chevron',
    'formation', 'light', 'other'
  ]

  private readonly SHAPE_ALIASES: Record<string, string> = {
    // Common misspellings and variations
    'saucer': 'disc',
    'ufo': 'disc',
    'orb': 'sphere',
    'ball': 'sphere',
    'circle': 'disc',
    'circular': 'disc',
    'triangular': 'triangle',
    'delta': 'triangle',
    'cylinder': 'cigar',
    'tube': 'cigar',
    'v-shape': 'chevron',
    'v': 'chevron',
    'wedge': 'chevron',
    'lights': 'light',
    'glowing': 'light',
    'flash': 'light',
    'unknown': 'other',
    'unidentified': 'other',
    'weird': 'other',
    'strange': 'other'
  }

  private readonly COUNTRY_ALIASES: Record<string, string> = {
    'usa': 'United States',
    'us': 'United States',
    'uk': 'United Kingdom',
    'america': 'United States',
    'canada': 'Canada',
    'australia': 'Australia',
    'mexico': 'Mexico',
    'germany': 'Germany',
    'france': 'France',
    'italy': 'Italy',
    'spain': 'Spain',
    'japan': 'Japan',
    'china': 'China',
    'russia': 'Russia',
    'india': 'India',
    'brazil': 'Brazil'
  }

  private readonly STATE_ALIASES: Record<string, string> = {
    // US state abbreviations and variations
    'ca': 'California',
    'california': 'California',
    'calif': 'California',
    'ny': 'New York',
    'new york': 'New York',
    'nyc': 'New York',
    'tx': 'Texas',
    'texas': 'Texas',
    'fl': 'Florida',
    'florida': 'Florida',
    'wa': 'Washington',
    'washington': 'Washington',
    'or': 'Oregon',
    'oregon': 'Oregon',
    'az': 'Arizona',
    'arizona': 'Arizona',
    'co': 'Colorado',
    'colorado': 'Colorado'
  }

  private readonly DURATION_PATTERNS = [
    // Match patterns like "5 minutes", "2h", "30 secs", etc.
    /(\d+(?:\.\d+)?)\s*(seconds?|secs?|s|min(?:utes?)?|h(?:ours?)?|hours?)\b/gi,
    // Match patterns like "5-10 minutes"
    /(\d+(?:\.\d+)?)\s*-\s*(\d+(?:\.\d+)?)\s*(seconds?|secs?|s|min(?:utes?)?|h(?:ours?)?|hours?)\b/gi,
    // Match patterns like "a few minutes", "several hours"
    /(a few|several|some|about|around|approximately)\s+(\d+(?:\.\d+)?)?\s*(seconds?|secs?|s|min(?:utes?)?|h(?:ours?)?|hours?)\b/gi,
    // Match patterns like "instant", "moment", "brief"
    /(instant|moment|brief|quick|flash|split second)/gi
  ]

  private readonly DATETIME_PATTERNS = [
    // ISO 8601 format
    /\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?(?:Z|[+-]\d{2}:\d{2})/,
    // US format: MM/DD/YYYY, MM-DD-YYYY
    /\d{1,2}[\/\-]\d{1,2}[\/\-]\d{2,4}/,
    // European format: DD/MM/YYYY, DD-MM-YYYY
    /\d{1,2}[\/\-]\d{1,2}[\/\-]\d{2,4}/,
    // Natural language patterns
    /(today|yesterday|last night|this morning|this evening|tonight)/gi,
    // Relative time patterns
    /(\d+)\s*(hours?|days?|weeks?|months?|years?)\s+ago/gi
  ]

  /**
   * Normalize raw sighting data into standard format
   */
  public normalizeSighting(input: SightingInput): NormalizedSighting {
    try {
      const normalized: NormalizedSighting = {
        datetime: this.normalizeDateTime(input.datetime),
        shape: this.normalizeShape(input.shape),
        duration: this.normalizeDuration(input.duration),
        description: this.normalizeDescription(input.description),
        confidence: {
          location: 0,
          datetime: 0,
          description: 0,
          overall: 0
        }
      }

      // Normalize location information
      if (input.location || input.city || input.state || input.country) {
        normalized.location = this.normalizeLocation({
          address: input.location,
          city: input.city,
          state: input.state,
          country: input.country,
          latitude: input.latitude,
          longitude: input.longitude
        })
        normalized.confidence.location = this.calculateLocationConfidence(normalized.location)
      }

      // Normalize optional fields
      if (input.witnessName) {
        normalized.witnessName = this.normalizeWitnessName(input.witnessName)
      }

      if (input.contactEmail) {
        normalized.contactEmail = this.normalizeEmail(input.contactEmail)
      }

      if (input.media && input.media.length > 0) {
        normalized.media = this.normalizeMediaUrls(input.media)
      }

      if (input.source) {
        normalized.source = this.normalizeSource(input.source)
      }

      // Calculate datetime confidence
      normalized.confidence.datetime = this.calculateDatetimeConfidence(input.datetime)

      // Calculate description confidence
      normalized.confidence.description = this.calculateDescriptionConfidence(normalized.description)

      // Calculate overall confidence
      normalized.confidence.overall = this.calculateOverallConfidence(normalized.confidence)

      logger.debug('Sighting normalized successfully', {
        shape: normalized.shape,
        hasLocation: !!normalized.location,
        confidence: normalized.confidence.overall
      })

      return normalized

    } catch (error) {
      logger.error('Sighting normalization failed', {
        input,
        error: error instanceof Error ? error.message : 'Unknown error'
      })

      // Return minimal normalized data on error
      return {
        datetime: new Date(),
        shape: 'other',
        duration: { value: 0, unit: 'seconds', original: input.duration || 'unknown' },
        description: this.normalizeDescription(input.description) || 'No description provided',
        confidence: {
          location: 0,
          datetime: 0,
          description: 0,
          overall: 0
        }
      }
    }
  }

  /**
   * Normalize datetime string to Date object
   */
  private normalizeDateTime(datetime?: string | Date): Date {
    if (!datetime) {
      return new Date()
    }

    if (datetime instanceof Date) {
      return isNaN(datetime.getTime()) ? new Date() : datetime
    }

    const trimmed = datetime.trim().toLowerCase()

    // Handle relative time expressions
    const relativeMatch = trimmed.match(/(\d+)\s+(hours?|days?|weeks?|months?|years?)\s+ago/)
    if (relativeMatch) {
      const value = parseInt(relativeMatch[1])
      const unit = relativeMatch[2]
      const date = new Date()

      switch (unit) {
        case 'hours':
        case 'hour':
          date.setHours(date.getHours() - value)
          break
        case 'days':
        case 'day':
          date.setDate(date.getDate() - value)
          break
        case 'weeks':
        case 'week':
          date.setDate(date.getDate() - (value * 7))
          break
        case 'months':
        case 'month':
          date.setMonth(date.getMonth() - value)
          break
        case 'years':
        case 'year':
          date.setFullYear(date.getFullYear() - value)
          break
      }

      return date
    }

    // Handle natural language expressions
    if (trimmed.includes('today')) {
      return new Date()
    } else if (trimmed.includes('yesterday')) {
      const yesterday = new Date()
      yesterday.setDate(yesterday.getDate() - 1)
      return yesterday
    } else if (trimmed.includes('last night')) {
      const lastNight = new Date()
      lastNight.setDate(lastNight.getDate() - 1)
      lastNight.setHours(22, 0, 0, 0) // 10 PM
      return lastNight
    } else if (trimmed.includes('this morning')) {
      const thisMorning = new Date()
      thisMorning.setHours(8, 0, 0, 0) // 8 AM
      return thisMorning
    } else if (trimmed.includes('this evening') || trimmed.includes('tonight')) {
      const thisEvening = new Date()
      thisEvening.setHours(19, 0, 0, 0) // 7 PM
      return thisEvening
    }

    // Try parsing as ISO 8601
    const isoMatch = datetime.match(/\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?(?:Z|[+-]\d{2}:\d{2})/)
    if (isoMatch) {
      const parsed = new Date(datetime)
      if (!isNaN(parsed.getTime())) {
        return parsed
      }
    }

    // Try parsing US format (MM/DD/YYYY)
    const usMatch = datetime.match(/(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})/)
    if (usMatch) {
      const month = parseInt(usMatch[1])
      const day = parseInt(usMatch[2])
      const year = parseInt(usMatch[3])
      const fullYear = year < 100 ? 2000 + year : year

      const parsed = new Date(fullYear, month - 1, day)
      if (!isNaN(parsed.getTime())) {
        return parsed
      }
    }

    // Try parsing as regular date
    const parsed = new Date(datetime)
    if (!isNaN(parsed.getTime())) {
      return parsed
    }

    // Fallback to current time
    logger.warn('Could not parse datetime, using current time', { datetime })
    return new Date()
  }

  /**
   * Normalize shape to standard values
   */
  private normalizeShape(shape?: string): string {
    if (!shape) {
      return 'other'
    }

    const normalized = shape.toLowerCase().trim()

    // Direct match
    if (this.SHAPES.includes(normalized)) {
      return normalized
    }

    // Check aliases
    if (this.SHAPE_ALIASES[normalized]) {
      return this.SHAPE_ALIASES[normalized]
    }

    // Check if normalized contains any known shape or alias
    for (const [alias, standard] of Object.entries(this.SHAPE_ALIASES)) {
      if (normalized.includes(alias)) {
        return standard
      }
    }

    for (const standardShape of this.SHAPES) {
      if (normalized.includes(standardShape)) {
        return standardShape
      }
    }

    logger.debug('Unknown shape normalized to "other"', { original: shape, normalized })
    return 'other'
  }

  /**
   * Normalize duration to standard format
   */
  private normalizeDuration(duration?: string): { value: number; unit: 'seconds' | 'minutes' | 'hours'; original: string } {
    if (!duration) {
      return { value: 0, unit: 'seconds', original: 'unknown' }
    }

    const original = duration.trim().toLowerCase()

    // Handle instant/moment descriptions
    if (/instant|moment|brief|quick|flash|split second/.test(original)) {
      return { value: 1, unit: 'seconds', original }
    }

    // Find duration patterns
    for (const pattern of this.DURATION_PATTERNS) {
      const matches = original.match(pattern)
      if (matches) {
        return this.parseDurationMatch(matches, original)
      }
    }

    // If no pattern matches, try to extract numbers
    const numberMatch = original.match(/(\d+(?:\.\d+)?)/)
    if (numberMatch) {
      const value = parseFloat(numberMatch[1])
      return { value, unit: 'seconds', original }
    }

    // Fallback
    return { value: 0, unit: 'seconds', original }
  }

  /**
   * Parse duration match from regex
   */
  private parseDurationMatch(matches: RegExpMatchArray, original: string): { value: number; unit: 'seconds' | 'minutes' | 'hours'; original: string } {
    // Handle range (e.g., "5-10 minutes")
    if (matches[2] && matches[3]) {
      const min = parseFloat(matches[1])
      const max = parseFloat(matches[2])
      const unit = this.normalizeDurationUnit(matches[3])
      const average = (min + max) / 2
      return { value: average, unit, original }
    }

    // Handle descriptive terms (e.g., "a few minutes")
    if (matches[2] && matches[3]) {
      const descriptive = matches[1].toLowerCase()
      let multiplier = 1

      if (descriptive.includes('few')) multiplier = 3
      else if (descriptive.includes('several')) multiplier = 5
      else if (descriptive.includes('some')) multiplier = 4

      const value = parseFloat(matches[2]) || multiplier
      const unit = this.normalizeDurationUnit(matches[3])
      return { value, unit, original }
    }

    // Handle simple duration (e.g., "5 minutes")
    if (matches[1] && matches[2]) {
      const value = parseFloat(matches[1])
      const unit = this.normalizeDurationUnit(matches[2])
      return { value, unit, original }
    }

    return { value: 0, unit: 'seconds', original }
  }

  /**
   * Normalize duration unit
   */
  private normalizeDurationUnit(unit: string): 'seconds' | 'minutes' | 'hours' {
    const normalized = unit.toLowerCase()

    if (normalized.startsWith('s')) return 'seconds'
    if (normalized.startsWith('min')) return 'minutes'
    if (normalized.startsWith('h')) return 'hours'

    return 'seconds' // default
  }

  /**
   * Normalize description
   */
  private normalizeDescription(description?: string): string {
    if (!description) {
      return ''
    }

    return description
      .trim()
      // Remove excessive whitespace
      .replace(/\s+/g, ' ')
      // Remove excessive punctuation
      .replace(/([.!?])\1+/g, '$1')
      // Ensure proper spacing after punctuation
      .replace(/([.!?])([^\s])/g, '$1 $2')
      // Remove HTML tags (basic)
      .replace(/<[^>]*>/g, '')
      // Remove URLs (optional, can be kept if needed)
      .replace(/https?:\/\/[^\s]+/g, '[URL]')
  }

  /**
   * Normalize location information
   */
  private normalizeLocation(locationData: {
    address?: string
    city?: string
    state?: string
    country?: string
    latitude?: number
    longitude?: number
  }): NormalizedSighting['location'] {
    const normalized: NormalizedSighting['location'] = {}

    if (locationData.address) {
      normalized.address = this.normalizeAddress(locationData.address)
    }

    if (locationData.city) {
      normalized.city = this.normalizeCity(locationData.city)
    }

    if (locationData.state) {
      normalized.state = this.normalizeState(locationData.state)
    }

    if (locationData.country) {
      normalized.country = this.normalizeCountry(locationData.country)
    }

    // Add coordinates if available and valid
    if (locationData.latitude !== undefined && locationData.longitude !== undefined) {
      const lat = parseFloat(locationData.latitude.toString())
      const lng = parseFloat(locationData.longitude.toString())

      if (!isNaN(lat) && !isNaN(lng) &&
          lat >= -90 && lat <= 90 &&
          lng >= -180 && lng <= 180) {
        normalized.coordinates = { latitude: lat, longitude: lng }
      }
    }

    return normalized
  }

  /**
   * Normalize address
   */
  private normalizeAddress(address: string): string {
    return address
      .trim()
      .replace(/\s+/g, ' ')
      // Title case for proper formatting
      .replace(/\b\w+/g, (word) => {
        const lower = word.toLowerCase()
        return lower.charAt(0).toUpperCase() + lower.slice(1)
      })
  }

  /**
   * Normalize city name
   */
  private normalizeCity(city: string): string {
    return city
      .trim()
      .toLowerCase()
      .replace(/\s+/g, ' ')
      .replace(/\b\w+/g, (word) => {
        return word.charAt(0).toUpperCase() + word.slice(1)
      })
  }

  /**
   * Normalize state/province
   */
  private normalizeState(state: string): string {
    const normalized = state.toLowerCase().trim()

    // Check state aliases
    if (this.STATE_ALIASES[normalized]) {
      return this.STATE_ALIASES[normalized]
    }

    // Title case for proper formatting
    return normalized.replace(/\b\w+/g, (word) => {
      return word.charAt(0).toUpperCase() + word.slice(1)
    })
  }

  /**
   * Normalize country name
   */
  private normalizeCountry(country: string): string {
    const normalized = country.toLowerCase().trim()

    // Check country aliases
    if (this.COUNTRY_ALIASES[normalized]) {
      return this.COUNTRY_ALIASES[normalized]
    }

    // Title case for proper formatting
    return normalized.replace(/\b\w+/g, (word) => {
      return word.charAt(0).toUpperCase() + word.slice(1)
    })
  }

  /**
   * Normalize witness name
   */
  private normalizeWitnessName(name: string): string {
    return name
      .trim()
      .replace(/\s+/g, ' ')
      // Remove numbers and special characters (keep letters, spaces, hyphens, apostrophes)
      .replace(/[^a-zA-Z\s\-\']/g, '')
      // Title case
      .replace(/\b\w+/g, (word) => {
        return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase()
      })
  }

  /**
   * Normalize email address
   */
  private normalizeEmail(email: string): string {
    return email.toLowerCase().trim()
  }

  /**
   * Normalize media URLs
   */
  private normalizeMediaUrls(urls: string[]): string[] {
    return urls
      .filter(url => url && url.trim().length > 0)
      .map(url => url.trim())
      .filter(url => {
        // Basic URL validation
        try {
          new URL(url)
          return true
        } catch {
          // Try adding protocol if missing
          try {
            new URL(`https://${url}`)
            return true
          } catch {
            return false
          }
        }
      })
  }

  /**
   * Normalize source information
   */
  private normalizeSource(source: SightingInput['source']): SightingInput['source'] {
    return {
      ...source,
      name: source.name.trim(),
      url: source.url?.trim(),
      metadata: source.metadata || {}
    }
  }

  /**
   * Calculate location confidence score
   */
  private calculateLocationConfidence(location?: NormalizedSighting['location']): number {
    if (!location) return 0

    let confidence = 0

    // Coordinates provide highest confidence
    if (location.coordinates) {
      confidence += 0.6
    }

    // Full address provides good confidence
    if (location.address && location.address.length > 10) {
      confidence += 0.3
    }

    // City, state, country add confidence
    if (location.city) confidence += 0.1
    if (location.state) confidence += 0.1
    if (location.country) confidence += 0.1

    return Math.min(confidence, 1.0)
  }

  /**
   * Calculate datetime confidence score
   */
  private calculateDatetimeConfidence(datetime?: string | Date): number {
    if (!datetime) return 0.2 // Low confidence for missing datetime

    if (datetime instanceof Date) {
      return isNaN(datetime.getTime()) ? 0.2 : 0.8
    }

    const str = datetime.toString().toLowerCase()

    // High confidence for ISO 8601
    if (str.includes('t') && str.includes('z')) {
      return 0.9
    }

    // Medium confidence for specific dates
    if (/\d{1,2}[\/\-]\d{1,2}[\/\-]\d{2,4}/.test(str)) {
      return 0.7
    }

    // Low confidence for relative terms
    if (/today|yesterday|last night|this morning/.test(str)) {
      return 0.5
    }

    // Very low confidence for "X hours ago" format
    if (/\d+\s+hours?\s+ago/.test(str)) {
      return 0.3
    }

    return 0.2
  }

  /**
   * Calculate description confidence score
   */
  private calculateDescriptionConfidence(description: string): number {
    if (!description || description.trim().length === 0) {
      return 0
    }

    const length = description.trim().length

    // Length-based confidence
    if (length >= 100) return 0.9
    if (length >= 50) return 0.7
    if (length >= 25) return 0.5
    if (length >= 10) return 0.3

    return 0.1
  }

  /**
   * Calculate overall confidence score
   */
  private calculateOverallConfidence(confidence: NormalizedSighting['confidence']): number {
    // Weighted average of different confidence scores
    const weights = {
      location: 0.3,
      datetime: 0.2,
      description: 0.5
    }

    return (
      confidence.location * weights.location +
      confidence.datetime * weights.datetime +
      confidence.description * weights.description
    )
  }

  /**
   * Batch normalize multiple sightings
   */
  public normalizeBatch(inputs: SightingInput[]): NormalizedSighting[] {
    return inputs.map(input => this.normalizeSighting(input))
  }

  /**
   * Get normalization statistics
   */
  public getNormalizationStats(normalizedSightings: NormalizedSighting[]): {
    total: number
    shapeDistribution: Record<string, number>
    averageConfidence: number
    locationCoverage: number
    durationStats: {
      average: number
      median: number
      mostCommonUnit: string
    }
  } {
    const total = normalizedSightings.length
    const shapeDistribution: Record<string, number> = {}
    let totalConfidence = 0
    let locationCount = 0
    const durations: number[] = []
    const units: Record<string, number> = {}

    normalizedSightings.forEach(sighting => {
      // Shape distribution
      shapeDistribution[sighting.shape] = (shapeDistribution[sighting.shape] || 0) + 1

      // Confidence
      totalConfidence += sighting.confidence.overall

      // Location coverage
      if (sighting.location) locationCount++

      // Duration
      let durationInSeconds = sighting.duration.value
      if (sighting.duration.unit === 'minutes') durationInSeconds *= 60
      else if (sighting.duration.unit === 'hours') durationInSeconds *= 3600
      durations.push(durationInSeconds)

      // Duration units
      units[sighting.duration.unit] = (units[sighting.duration.unit] || 0) + 1
    })

    // Calculate average duration
    durations.sort((a, b) => a - b)
    const average = durations.length > 0 ? durations.reduce((a, b) => a + b, 0) / durations.length : 0
    const median = durations.length > 0 ? durations[Math.floor(durations.length / 2)] : 0
    const mostCommonUnit = Object.entries(units).sort(([,a], [,b]) => b - a)[0]?.[0] || 'seconds'

    return {
      total,
      shapeDistribution,
      averageConfidence: total / total,
      locationCoverage: locationCount / total,
      durationStats: {
        average,
        median,
        mostCommonUnit
      }
    }
  }
}

// Export singleton instance
export const normalizer = new Normalizer()