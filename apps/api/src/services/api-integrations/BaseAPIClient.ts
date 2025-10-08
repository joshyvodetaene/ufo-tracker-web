import { logger } from '../../lib/logger'

export interface APIData {
  date: string
  location: {
    lat: number
    lng: number
    text?: string
  }
  title?: string
  description: string
  category: 'ufo' | 'meteor' | 'satellite' | 'anomaly' | 'report'
  source: {
    name: string
    url: string
  }
  metadata?: Record<string, any>
}

export interface APIResponse {
  success: boolean
  data: APIData[]
  error?: string
  rateLimit?: {
    remaining: number
    resetTime: Date
  }
}

export abstract class BaseAPIClient {
  protected baseUrl: string
  protected apiKey?: string
  protected rateLimit: {
    requestsPerMinute: number
    requestsPerHour: number
    currentRequests: number
    lastReset: Date
  }

  constructor(config: {
    baseUrl: string
    apiKey?: string
    requestsPerMinute?: number
    requestsPerHour?: number
  }) {
    this.baseUrl = config.baseUrl
    this.apiKey = config.apiKey
    this.rateLimit = {
      requestsPerMinute: config.requestsPerMinute || 60,
      requestsPerHour: config.requestsPerHour || 1000,
      currentRequests: 0,
      lastReset: new Date()
    }
  }

  protected async checkRateLimit(): Promise<void> {
    const now = new Date()
    const minutesSinceReset = (now.getTime() - this.rateLimit.lastReset.getTime()) / (1000 * 60)

    if (minutesSinceReset >= 1) {
      this.rateLimit.currentRequests = 0
      this.rateLimit.lastReset = now
    }

    if (this.rateLimit.currentRequests >= this.rateLimit.requestsPerMinute) {
      const waitTime = Math.ceil(60 - minutesSinceReset)
      logger.warn(`Rate limit reached for ${this.constructor.name}, waiting ${waitTime} seconds`)
      await new Promise(resolve => setTimeout(resolve, waitTime * 1000))
    }
  }

  protected async makeRequest<T>(
    endpoint: string,
    options: RequestInit = {}
  ): Promise<T> {
    await this.checkRateLimit()
    this.rateLimit.currentRequests++

    const url = `${this.baseUrl}${endpoint}`
    const headers: HeadersInit = {
      'Content-Type': 'application/json',
      'User-Agent': 'UFO-Tracker-API/1.0 (Research; +https://ufo-tracker.com)',
      ...options.headers,
    }

    if (this.apiKey) {
      headers['Authorization'] = `Bearer ${this.apiKey}`
    }

    try {
      logger.info(`Making request to ${this.constructor.name}: ${url}`)

      const response = await fetch(url, {
        ...options,
        headers,
      })

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`)
      }

      const data = await response.json()
      return data
    } catch (error) {
      logger.error(`Request failed for ${this.constructor.name}:`, {
        url,
        error: error instanceof Error ? error.message : 'Unknown error',
      })
      throw error
    }
  }

  protected generateDataHash(data: APIData): string {
    const crypto = require('crypto')
    const hashInput = `${data.date}${data.location.lat}${data.location.lng}${data.description}`
    return crypto.createHash('sha256').update(hashInput).digest('hex')
  }

  protected validateData(data: any): APIData | null {
    try {
      if (!data.date || !data.location || !data.description) {
        logger.warn('Invalid API data: missing required fields', data)
        return null
      }

      const location = {
        lat: parseFloat(data.location.lat || data.latitude),
        lng: parseFloat(data.location.lng || data.longitude),
      }

      if (isNaN(location.lat) || isNaN(location.lng)) {
        logger.warn('Invalid coordinates in API data', data)
        return null
      }

      if (location.lat < -90 || location.lat > 90 || location.lng < -180 || location.lng > 180) {
        logger.warn('Coordinates out of valid range', data)
        return null
      }

      return {
        date: new Date(data.date).toISOString(),
        location: {
          ...location,
          text: data.location.text || data.location_name || data.city,
        },
        title: data.title || data.name,
        description: data.description || data.summary || data.details,
        category: this.normalizeCategory(data.category || data.type),
        source: {
          name: this.getSourceName(),
          url: data.url || data.link || `${this.baseUrl}${endpoint || ''}`,
        },
        metadata: data.metadata || {},
      }
    } catch (error) {
      logger.error('Error validating API data:', error)
      return null
    }
  }

  protected normalizeCategory(category: string): APIData['category'] {
    const normalized = category.toLowerCase()

    switch (normalized) {
      case 'meteor':
      case 'fireball':
      case 'bolide':
        return 'meteor'
      case 'satellite':
      case 'starlink':
      case 'debris':
        return 'satellite'
      case 'ufo':
      case 'uap':
      case 'unknown':
        return 'ufo'
      case 'report':
      case 'sighting':
        return 'report'
      default:
        return 'anomaly'
    }
  }

  protected abstract getSourceName(): string
  public abstract fetchLatest(): Promise<APIResponse>
  public abstract fetchHistorical(startDate: Date, endDate: Date): Promise<APIResponse>
}