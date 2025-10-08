import { logger } from '../../lib/logger'
import * as cheerio from 'cheerio'
import { supabase } from '../../lib/supabase'

export interface RawSighting {
  date: string
  location: string
  description: string
  source: string
  url?: string
  metadata?: Record<string, any>
}

export interface ScrapingResult {
  success: boolean
  sightings: RawSighting[]
  error?: string
  itemCount: number
  executionTime: number
}

export interface RateLimitConfig {
  requestsPerMinute: number
  requestsPerHour: number
  cooldownMs: number
}

export abstract class BaseScraper {
  protected name: string
  protected baseUrl: string
  protected rateLimit: RateLimitConfig
  protected lastRequestTime: number = 0
  protected requestCount: number = 0
  protected requestWindowStart: number = Date.now()

  constructor(
    name: string,
    baseUrl: string,
    rateLimit: RateLimitConfig = {
      requestsPerMinute: 30,
      requestsPerHour: 1000,
      cooldownMs: 1000
    }
  ) {
    this.name = name
    this.baseUrl = baseUrl
    this.rateLimit = rateLimit
  }

  protected async checkRateLimit(): Promise<void> {
    const now = Date.now()
    const minuteMs = 60 * 1000
    const hourMs = 60 * 60 * 1000

    // Reset counters if window expired
    if (now - this.requestWindowStart > hourMs) {
      this.requestCount = 0
      this.requestWindowStart = now
    }

    // Check hourly limit
    if (this.requestCount >= this.rateLimit.requestsPerHour) {
      const waitTime = hourMs - (now - this.requestWindowStart)
      logger.warn(`${this.name}: Hourly rate limit reached, waiting ${waitTime}ms`)
      await this.sleep(waitTime)
      return this.checkRateLimit()
    }

    // Check per-minute limit (simplified)
    const recentRequests = this.requestCount
    if (recentRequests >= this.rateLimit.requestsPerMinute) {
      logger.warn(`${this.name}: Rate limit reached, applying cooldown`)
      await this.sleep(this.rateLimit.cooldownMs)
    }

    // Minimum delay between requests
    const timeSinceLastRequest = now - this.lastRequestTime
    if (timeSinceLastRequest < this.rateLimit.cooldownMs) {
      await this.sleep(this.rateLimit.cooldownMs - timeSinceLastRequest)
    }
  }

  protected async sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms))
  }

  protected async fetchWithRetry(
    url: string,
    options: RequestInit = {},
    maxRetries: number = 3
  ): Promise<string> {
    await this.checkRateLimit()

    let lastError: Error | null = null

    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      try {
        this.requestCount++
        this.lastRequestTime = Date.now()

        logger.info(`${this.name}: Fetching ${url} (attempt ${attempt}/${maxRetries})`)

        const response = await fetch(url, {
          ...options,
          headers: {
            'User-Agent': this.getUserAgent(),
            'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
            'Accept-Language': 'en-US,en;q=0.5',
            'Accept-Encoding': 'gzip, deflate',
            'Connection': 'keep-alive',
            'Upgrade-Insecure-Requests': '1',
            ...options.headers,
          },
        })

        if (!response.ok) {
          throw new Error(`HTTP ${response.status}: ${response.statusText}`)
        }

        const html = await response.text()

        if (!html || html.trim().length === 0) {
          throw new Error('Empty response received')
        }

        logger.info(`${this.name}: Successfully fetched ${url} (${html.length} chars)`)
        return html

      } catch (error) {
        lastError = error instanceof Error ? error : new Error(String(error))
        logger.warn(`${this.name}: Attempt ${attempt} failed for ${url}:`, {
          error: lastError.message,
          willRetry: attempt < maxRetries
        })

        if (attempt < maxRetries) {
          const backoffMs = Math.min(1000 * Math.pow(2, attempt), 10000) // Exponential backoff, max 10s
          await this.sleep(backoffMs)
        }
      }
    }

    throw lastError || new Error('All retry attempts failed')
  }

  protected getUserAgent(): string {
    const userAgents = [
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36',
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36',
      'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36'
    ]
    return userAgents[Math.floor(Math.random() * userAgents.length)]
  }

  protected parseHTML(html: string): cheerio.CheerioAPI {
    return cheerio.load(html)
  }

  protected cleanText(text: string): string {
    return text
      .replace(/\s+/g, ' ') // Multiple whitespace to single space
      .replace(/[\r\n\t]/g, ' ') // Remove line breaks and tabs
      .trim()
  }

  protected parseDate(dateString: string): string {
    try {
      // Try various date formats
      const date = new Date(dateString)

      if (isNaN(date.getTime())) {
        // Try some common formats
        const formats = [
          /(\d{1,2})\/(\d{1,2})\/(\d{4})/, // MM/DD/YYYY
          /(\d{4})-(\d{1,2})-(\d{1,2})/, // YYYY-MM-DD
          /(\d{1,2})-(\d{1,2})-(\d{4})/, // MM-DD-YYYY
        ]

        for (const format of formats) {
          const match = dateString.match(format)
          if (match) {
            const [, part1, part2, part3] = match
            // Try different interpretations
            const attempts = [
              new Date(`${part3}-${part1}-${part2}`), // YYYY-MM-DD
              new Date(`${part1}-${part2}-${part3}`), // MM-DD-YYYY
              new Date(`${part2}-${part1}-${part3}`), // DD-MM-YYYY
            ]

            for (const attempt of attempts) {
              if (!isNaN(attempt.getTime())) {
                return attempt.toISOString()
              }
            }
          }
        }

        logger.warn(`${this.name}: Could not parse date: ${dateString}`)
        return new Date().toISOString() // Fallback to current date
      }

      return date.toISOString()
    } catch (error) {
      logger.warn(`${this.name}: Error parsing date ${dateString}:`, error)
      return new Date().toISOString()
    }
  }

  protected generateHash(sighting: RawSighting): string {
    const crypto = require('crypto')
    const hashInput = `${sighting.date}${sighting.location}${sighting.description}${sighting.source}`
    return crypto.createHash('sha256').update(hashInput).digest('hex')
  }

  protected async saveSightings(sightings: RawSighting[]): Promise<number> {
    if (!sightings.length) {
      return 0
    }

    let savedCount = 0
    let skippedCount = 0

    for (const sighting of sightings) {
      try {
        const hash = this.generateHash(sighting)

        // Check if already exists
        const { data: existing } = await supabase
          .from('api_sightings')
          .select('id')
          .eq('data_hash', hash)
          .single()

        if (existing) {
          skippedCount++
          continue
        }

        // Try to geocode the location
        let lat = null
        let lng = null
        try {
          // This is a placeholder - in production you'd use a real geocoding service
          // For now, we'll store the location as text only
          lat = 0
          lng = 0
        } catch (geocodeError) {
          logger.warn(`${this.name}: Geocoding failed for "${sighting.location}":`, geocodeError)
        }

        // Insert new sighting
        const { error } = await supabase
          .from('api_sightings')
          .insert({
            data_hash: hash,
            sighting_date: sighting.date,
            latitude: lat,
            longitude: lng,
            location_text: sighting.location,
            description: sighting.description,
            category: this.categorizeSighting(sighting),
            source_name: this.name,
            source_url: sighting.url || this.baseUrl,
            source_type: 'crawler',
            metadata: {
              ...sighting.metadata,
              raw_text: sighting.description,
              scraper_version: '1.0.0'
            },
            created_at: new Date().toISOString(),
          })

        if (error) {
          logger.error(`${this.name}: Failed to save sighting:`, error)
        } else {
          savedCount++
        }
      } catch (error) {
        logger.error(`${this.name}: Error processing individual sighting:`, error)
      }
    }

    logger.info(`${this.name}: Saved ${savedCount} new sightings, skipped ${skippedCount} duplicates`)
    return savedCount
  }

  protected categorizeSighting(sighting: RawSighting): string {
    const description = sighting.description.toLowerCase()
    const location = sighting.location.toLowerCase()

    // Simple keyword-based categorization
    if (description.includes('meteor') || description.includes('fireball') || description.includes('bolide')) {
      return 'meteor'
    }

    if (description.includes('satellite') || description.includes('starlink') || description.includes('iss')) {
      return 'satellite'
    }

    if (description.includes('plane') || description.includes('aircraft') || description.includes('drone')) {
      return 'anomaly'
    }

    return 'ufo' // Default category
  }

  protected async logCrawlerRun(
    status: 'success' | 'error' | 'partial',
    itemsFound: number,
    itemsAdded: number,
    executionTime: number,
    errorMessage?: string
  ): Promise<void> {
    try {
      await supabase
        .from('crawler_logs')
        .insert({
          source_name: this.name,
          status,
          items_found: itemsFound,
          items_added: itemsAdded,
          error_message: errorMessage,
          execution_time_ms: executionTime,
          created_at: new Date().toISOString(),
        })
    } catch (error) {
      logger.error(`${this.name}: Failed to log crawler run:`, error)
    }
  }

  public abstract scrape(): Promise<ScrapingResult>

  // Health check method
  public async healthCheck(): Promise<{ status: 'healthy' | 'error'; lastRun?: Date; error?: string }> {
    try {
      // Simple health check - try to fetch the main page
      const html = await this.fetchWithRetry(this.baseUrl, {}, 1) // Only 1 retry for health check

      if (html && html.length > 0) {
        return { status: 'healthy' }
      } else {
        return { status: 'error', error: 'Empty response' }
      }
    } catch (error) {
      return {
        status: 'error',
        error: error instanceof Error ? error.message : 'Unknown error'
      }
    }
  }
}