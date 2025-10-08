import { BaseScraper, RawSighting, ScrapingResult } from './BaseScraper'
import { logger } from '../../lib/logger'

interface RedditPost {
  id: string
  title: string
  author: string
  subreddit: string
  created_utc: number
  url: string
  permalink: string
  selftext: string
  score: number
  num_comments: number
  over_18: boolean
  thumbnail: string
}

export class RedditScraper extends BaseScraper {
  private readonly pushshiftUrl = 'https://api.pushshift.io/reddit'
  private readonly redditUrl = 'https://www.reddit.com'

  constructor() {
    super(
      'Reddit UFO Subreddits',
      'https://www.reddit.com',
      {
        requestsPerMinute: 20, // Pushshift allows higher rates
        requestsPerHour: 1000,
        cooldownMs: 3000 // 3 seconds between requests
      }
    )
  }

  public async scrape(): Promise<ScrapingResult> {
    const startTime = Date.now()
    logger.info(`${this.name}: Starting Reddit scrape`)

    try {
      const sightings: RawSighting[] = []

      // Define subreddits to scrape
      const subreddits = ['UFOs', 'aliens', 'HighStrangeness', 'UFO', 'ufo', 'UFOsightings']

      // Scrape each subreddit
      for (const subreddit of subreddits) {
        try {
          const posts = await this.scrapeSubreddit(subreddit)
          logger.info(`${this.name}: Found ${posts.length} posts in r/${subreddit}`)

          for (const post of posts) {
            const sighting = this.convertPostToSighting(post, subreddit)
            if (sighting) {
              sightings.push(sighting)
            }
          }

          // Add delay between subreddit scrapes
          await this.sleep(2000)
        } catch (error) {
          logger.warn(`${this.name}: Failed to scrape r/${subreddit}:`, error)
          continue
        }
      }

      // Save to database
      const savedCount = await this.saveSightings(sightings)

      const executionTime = Date.now() - startTime
      await this.logCrawlerRun(
        savedCount === sightings.length ? 'success' : 'partial',
        sightings.length,
        savedCount,
        executionTime
      )

      logger.info(`${this.name}: Scrape completed`, {
        found: sightings.length,
        saved: savedCount,
        executionTime: `${executionTime}ms`
      })

      return {
        success: true,
        sightings,
        itemCount: sightings.length,
        executionTime
      }

    } catch (error) {
      const executionTime = Date.now() - startTime
      const errorMessage = error instanceof Error ? error.message : 'Unknown error'

      logger.error(`${this.name}: Scrape failed:`, error)
      await this.logCrawlerRun('error', 0, 0, executionTime, errorMessage)

      return {
        success: false,
        sightings: [],
        error: errorMessage,
        itemCount: 0,
        executionTime
      }
    }
  }

  private async scrapeSubreddit(subreddit: string): Promise<RedditPost[]> {
    const posts: RedditPost[] = []

    try {
      // Get posts from the last 24 hours
      const endTime = Math.floor(Date.now() / 1000)
      const startTime = endTime - (24 * 60 * 60) // 24 hours ago

      // Build Pushshift API query
      const apiUrl = `${this.pushshiftUrl}/search/submission?subreddit=${subreddit}&size=100&sort=desc&sort_type=created_utc&after=${startTime}&before=${endTime}&fields=id,title,author,subreddit,created_utc,url,permalink,selftext,score,num_comments,over_18,thumbnail`

      logger.info(`${this.name}: Fetching posts from r/${subreddit}`)
      const response = await this.fetchWithRetry(apiUrl, {}, 2) // Lower retry for API

      const data = JSON.parse(response)

      if (data && data.data && Array.isArray(data.data)) {
        // Filter for relevant posts about sightings
        const relevantPosts = data.data.filter((post: RedditPost) => this.isRelevantPost(post))
        posts.push(...relevantPosts)
      }

      logger.info(`${this.name}: Retrieved ${data?.data?.length || 0} posts, ${relevantPosts.length} relevant`)

    } catch (error) {
      logger.error(`${this.name}: Failed to scrape r/${subreddit}:`, error)
    }

    return posts
  }

  private isRelevantPost(post: RedditPost): boolean {
    const title = post.title.toLowerCase()
    const content = post.selftext.toLowerCase()
    const combinedText = `${title} ${content}`

    // Minimum requirements
    if (post.score < 1 && post.num_comments < 1) {
      return false // Skip very low engagement posts
    }

    if (post.over_18) {
      return false // Skip NSFW posts
    }

    // Keywords that indicate actual sightings
    const sightingKeywords = [
      'sighting', 'saw', 'witnessed', 'witness', 'seen', 'spotted',
      'encounter', 'experience', 'happened', 'observed', 'noticed',
      'flying', 'hovering', 'appeared', 'object', 'craft', 'lights',
      'ufo', 'uap', 'orb', 'sphere', 'triangle', 'disc', 'cigar',
      'meteor', 'fireball', 'satellite', 'space station', 'iss'
    ]

    // Keywords that might indicate non-sighting content
    const excludeKeywords = [
      'question', 'theory', 'debunk', 'hoax', 'fake', 'cgi',
      'movie', 'tv show', 'documentary', 'book', 'video game',
      'meme', 'joke', 'what if', 'discussion', 'podcast',
      'subreddit', 'mod', 'rules', 'meta'
    ]

    // Must contain at least one sighting keyword
    const hasSightingKeyword = sightingKeywords.some(keyword => combinedText.includes(keyword))

    // Must not contain any exclude keywords in title
    const hasExcludeKeyword = excludeKeywords.some(keyword => title.includes(keyword))

    return hasSightingKeyword && !hasExcludeKeyword
  }

  private convertPostToSighting(post: RedditPost, subreddit: string): RawSighting | null {
    try {
      // Extract date from timestamp
      const date = new Date(post.created_utc * 1000).toISOString()

      // Combine title and selftext for description
      let description = post.title
      if (post.selftext && post.selftext.trim() && post.selftext !== post.title) {
        description += '\n\n' + post.selftext
      }

      // Limit description length
      if (description.length > 2000) {
        description = description.substring(0, 2000) + '...'
      }

      // Try to extract location from title or content
      const location = this.extractLocation(post.title, post.selftext)

      return {
        date,
        location: location || 'Unknown location',
        description: this.cleanText(description),
        source: `Reddit r/${subreddit}`,
        url: `${this.reddit.url}${post.permalink}`,
        metadata: {
          reddit_id: post.id,
          author: post.author,
          subreddit: post.subreddit,
          score: post.score,
          num_comments: post.num_comments,
          thumbnail: post.thumbnail,
          created_utc: post.created_utc,
          scraper_version: '1.0.0'
        }
      }
    } catch (error) {
      logger.warn(`${this.name}: Error converting Reddit post to sighting:`, error)
      return null
    }
  }

  private extractLocation(title: string, content: string): string | null {
    const text = `${title} ${content}`.toLowerCase()

    // Common location patterns
    const locationPatterns = [
      // US states and cities
      /\b(alabama|alaska|arizona|arkansas|california|colorado|connecticut|delaware|florida|georgia|hawaii|idaho|illinois|indiana|iowa|kansas|kentucky|louisiana|maine|maryland|massachusetts|michigan|minnesota|mississippi|missouri|montana|nebraska|nevada|new hampshire|new jersey|new mexico|new york|north carolina|north dakota|ohio|oklahoma|oregon|pennsylvania|rhode island|south carolina|south dakota|tennessee|texas|utah|vermont|virginia|washington|west virginia|wisconsin|wyoming)\b/i,

      // US state abbreviations
      /\b(AL|AK|AZ|AR|CA|CO|CT|DE|FL|GA|HI|ID|IL|IN|IA|KS|KY|LA|ME|MD|MA|MI|MN|MS|MO|MT|NE|NV|NH|NJ|NM|NY|NC|ND|OH|OK|OR|PA|RI|SC|SD|TN|TX|UT|VT|VA|WA|WV|WI|WY)\b/i,

      // Major US cities
      /\b(new york|los angeles|chicago|houston|phoenix|philadelphia|san antonio|san diego|dallas|san jose|austin|jacksonville|fort worth|columbus|charlotte|san francisco|indianapolis|seattle|denver|washington dc|boston|el paso|detroit|nashville|portland|memphis|oklahoma city|las vegas|louisville|baltimore|milwaukee|albuquerque|tucson|fresno|sacramento|kansas city|mesa|atlanta|omaha|colorado springs|raleigh|miami|oakland|tampa|tulsa|minneapolis|arlington|wichita|new orleans|bakersfield|cleveland|aurora|anaheim|honolulu|santa ana|riverside|corpus christi|lexington|stockton|toledo|st. paul|newark|chula vista|greensboro|plano|lincoln|anchorage|buffalo|jersey city|chandler|laredo|norfolk|durham|madison|lubbock|irvine|scottsdale|gilbert|reno|glendale|fort wayne|north las vegas|hialeah|chula vista|garland|irving|huntington beach|fremont|boise|richmond|baton rouge)saint paul\b/i,

      // Countries
      /\b(canada|united kingdom|australia|germany|france|italy|spain|mexico|brazil|japan|india|china|russia)\b/i,

      // UK cities
      /\b(london|manchester|birmingham|leeds|glasgow|sheffield|bradford|liverpool|edinburgh|manchester|bristol|cardiff|coventry|nottingham|leicester|belfast|newcastle upon tyne)\b/i,

      // Canadian cities
      /\b(toronto|montreal|vancouver|calgary|edmonton|ottawa|winnipeg|quebec city|hamilton|kitchener|london|halifax|victoria)\b/i,

      // Australian cities
      /\b(sydney|melbourne|brisbane|perth|adelaide|gold coast|canberra|newcastle|wollongong|logan|geelong)\b/i
    ]

    for (const pattern of locationPatterns) {
      const match = text.match(pattern)
      if (match) {
        // Capitalize the first letter of each word in the location
        return match[0].split(' ').map(word =>
          word.charAt(0).toUpperCase() + word.slice(1).toLowerCase()
        ).join(' ')
      }
    }

    // Look for patterns like "near X" or "outside Y"
    const nearPattern = /\b(near|outside|close to|around|by)\s+([a-z\s]{3,30})/i
    const nearMatch = text.match(nearPattern)
    if (nearMatch && nearMatch[2]) {
      return nearMatch[2].trim()
    }

    // Look for coordinates (rare but possible)
    const coordPattern = /\b(\d+\.?\d*)[°,]\s*(-?\d+\.?\d*)[°,]/i
    const coordMatch = text.match(coordPattern)
    if (coordMatch) {
      return `${coordMatch[1]}, ${coordMatch[2]}`
    }

    return null
  }

  // Method to scrape by date range
  public async scrapeByDateRange(startDate: Date, endDate: Date): Promise<ScrapingResult> {
    const startTime = Date.now()
    logger.info(`${this.name}: Scraping date range ${startDate.toISOString()} to ${endDate.toISOString()}`)

    try {
      const sightings: RawSighting[] = []
      const subreddits = ['UFOs', 'aliens', 'HighStrangeness']

      const startTimeUnix = Math.floor(startDate.getTime() / 1000)
      const endTimeUnix = Math.floor(endDate.getTime() / 1000)

      for (const subreddit of subreddits) {
        try {
          const apiUrl = `${this.pushshiftUrl}/search/submission?subreddit=${subreddit}&size=200&sort=desc&sort_type=created_utc&after=${startTimeUnix}&before=${endTimeUnix}&fields=id,title,author,subreddit,created_utc,url,permalink,selftext,score,num_comments,over_18,thumbnail`

          const response = await this.fetchWithRetry(apiUrl, {}, 2)
          const data = JSON.parse(response)

          if (data && data.data && Array.isArray(data.data)) {
            const relevantPosts = data.data.filter((post: RedditPost) => this.isRelevantPost(post))

            for (const post of relevantPosts) {
              const sighting = this.convertPostToSighting(post, subreddit)
              if (sighting) {
                sightings.push(sighting)
              }
            }

            logger.info(`${this.name}: Found ${relevantPosts.length} relevant posts in r/${subreddit}`)
          }

          await this.sleep(2000)
        } catch (error) {
          logger.warn(`${this.name}: Failed to scrape r/${subreddit} for date range:`, error)
          continue
        }
      }

      const savedCount = await this.saveSightings(sightings)

      const executionTime = Date.now() - startTime
      await this.logCrawlerRun(
        savedCount === sightings.length ? 'success' : 'partial',
        sightings.length,
        savedCount,
        executionTime
      )

      return {
        success: true,
        sightings,
        itemCount: sightings.length,
        executionTime
      }

    } catch (error) {
      const executionTime = Date.now() - startTime
      const errorMessage = error instanceof Error ? error.message : 'Unknown error'

      logger.error(`${this.name}: Date range scrape failed:`, error)
      await this.logCrawlerRun('error', 0, 0, executionTime, errorMessage)

      return {
        success: false,
        sightings: [],
        error: errorMessage,
        itemCount: 0,
        executionTime
      }
    }
  }

  // Override health check to test Pushshift API
  public async healthCheck(): Promise<{ status: 'healthy' | 'error'; lastRun?: Date; error?: string }> {
    try {
      // Test Pushshift API with a simple request
      const apiUrl = `${this.pushshiftUrl}/metadata`
      const response = await this.fetchWithRetry(apiUrl, {}, 1)

      if (response && response.length > 0) {
        return { status: 'healthy' }
      } else {
        return { status: 'error', error: 'Empty response from Pushshift API' }
      }
    } catch (error) {
      return {
        status: 'error',
        error: error instanceof Error ? error.message : 'Pushshift API unavailable'
      }
    }
  }
}