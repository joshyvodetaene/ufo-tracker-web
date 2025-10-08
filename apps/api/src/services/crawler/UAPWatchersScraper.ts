import { BaseScraper, RawSighting, ScrapingResult } from './BaseScraper'
import { logger } from '../../lib/logger'
import puppeteer, { Browser, Page } from 'puppeteer'

interface UAPReport {
  id: string
  title: string
  date: string
  time: string
  location: string
  description: string
  latitude?: number
  longitude?: number
  url?: string
  metadata?: Record<string, any>
}

export class UAPWatchersScraper extends BaseScraper {
  private browser: Browser | null = null

  constructor() {
    super(
      'UAP Watchers',
      'https://uapwatchers.com',
      {
        requestsPerMinute: 5, // Be very respectful - Puppeteer is resource intensive
        requestsPerHour: 50,
        cooldownMs: 12000 // 12 seconds between requests
      }
    )
  }

  public async scrape(): Promise<ScrapingResult> {
    const startTime = Date.now()
    logger.info(`${this.name}: Starting UAP Watchers scrape`)

    try {
      await this.initBrowser()
      const sightings: RawSighting[] = []

      // Scrape main sightings map page
      const reports = await this.scrapeSightingsMap()

      // Convert reports to sightings
      for (const report of reports) {
        const sighting = this.convertToSighting(report)
        if (sighting) {
          sightings.push(sighting)
        }
      }

      // Save to database
      const savedCount = await this.saveSightings(sightings)

      const executionTime = Date.now() - startTime
      await this.logCrawlerRun(
        savedCount === reports.length ? 'success' : 'partial',
        reports.length,
        savedCount,
        executionTime
      )

      logger.info(`${this.name}: Scrape completed`, {
        found: reports.length,
        saved: savedCount,
        executionTime: `${executionTime}ms`
      })

      return {
        success: true,
        sightings,
        itemCount: reports.length,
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
    } finally {
      await this.closeBrowser()
    }
  }

  private async initBrowser(): Promise<void> {
    try {
      this.browser = await puppeteer.launch({
        headless: true, // Use true for production
        args: [
          '--no-sandbox',
          '--disable-setuid-sandbox',
          '--disable-dev-shm-usage',
          '--disable-accelerated-2d-canvas',
          '--no-first-run',
          '--no-zygote',
          '--single-process',
          '--disable-gpu'
        ]
      })

      logger.info(`${this.name}: Browser initialized`)
    } catch (error) {
      logger.error(`${this.name}: Failed to initialize browser:`, error)
      throw error
    }
  }

  private async closeBrowser(): Promise<void> {
    if (this.browser) {
      try {
        await this.browser.close()
        this.browser = null
        logger.info(`${this.name}: Browser closed`)
      } catch (error) {
        logger.error(`${this.name}: Error closing browser:`, error)
      }
    }
  }

  private async scrapeSightingsMap(): Promise<UAPReport[]> {
    const reports: UAPReport[] = []

    if (!this.browser) {
      throw new Error('Browser not initialized')
    }

    const page = await this.browser.newPage()

    try {
      // Set user agent and viewport
      await page.setUserAgent(this.getUserAgent())
      await page.setViewport({ width: 1366, height: 768 })

      // Enable request interception to block unnecessary resources
      await page.setRequestInterception(true)
      page.on('request', (req) => {
        const resourceType = req.resourceType()
        if (['image', 'stylesheet', 'font', 'media'].includes(resourceType)) {
          req.abort()
        } else {
          req.continue()
        }
      })

      // Navigate to the sightings map page
      logger.info(`${this.name}: Loading UAP Watchers map page`)
      await page.goto(`${this.baseUrl}/ufo-sightings-map/`, {
        waitUntil: 'networkidle2',
        timeout: 30000
      })

      // Wait for the map to load
      await page.waitForTimeout(5000)

      // Try to find markers or data on the page
      const data = await this.extractDataFromPage(page)

      // Look for individual sighting details
      const individualReports = await this.extractIndividualReports(page)
      reports.push(...data, ...individualReports)

      logger.info(`${this.name}: Found ${reports.length} reports from map page`)

    } catch (error) {
      logger.error(`${this.name}: Error scraping sightings map:`, error)
    } finally {
      await page.close()
    }

    return reports
  }

  private async extractDataFromPage(page: Page): Promise<UAPReport[]> {
    const reports: UAPReport[] = []

    try {
      // Try multiple selectors to find sighting data
      const selectors = [
        '[data-sighting]',
        '.sighting-marker',
        '.ufo-marker',
        '.marker',
        '[class*="sighting"]',
        '[class*="marker"]'
      ]

      for (const selector of selectors) {
        try {
          const elements = await page.$$(selector)

          if (elements.length > 0) {
            logger.info(`${this.name}: Found ${elements.length} elements with selector "${selector}"`)

            for (const element of elements) {
              try {
                const data = await element.evaluate((el) => {
                  // Extract data attributes
                  const id = el.getAttribute('data-sighting-id') ||
                           el.getAttribute('data-id') ||
                           Math.random().toString(36).substr(2, 9)

                  const title = el.getAttribute('data-title') ||
                             el.getAttribute('data-name') ||
                             el.querySelector('.title')?.textContent ||
                             el.textContent?.substring(0, 100)

                  const date = el.getAttribute('data-date') ||
                            el.getAttribute('data-time') ||
                            el.querySelector('.date')?.textContent

                  const location = el.getAttribute('data-location') ||
                               el.getAttribute('data-city') ||
                               el.querySelector('.location')?.textContent

                  const description = el.getAttribute('data-description') ||
                                   el.querySelector('.description')?.textContent ||
                                   el.textContent?.substring(0, 500)

                  const lat = parseFloat(el.getAttribute('data-lat') || el.getAttribute('data-latitude') || '0')
                  const lng = parseFloat(el.getAttribute('data-lng') || el.getAttribute('data-longitude') || '0')

                  return { id, title, date, location, description, lat, lng }
                })

                if (data && data.date && data.location) {
                  reports.push({
                    id: data.id,
                    title: data.title || 'UAP Sighting',
                    date: data.date,
                    time: '',
                    location: data.location,
                    description: data.description || 'No description available',
                    latitude: data.lat || undefined,
                    longitude: data.lng || undefined,
                    url: `${this.baseUrl}/sighting/${data.id}`,
                    metadata: {
                      extracted_from: 'map_marker',
                      scraper_version: '1.0.0'
                    }
                  })
                }
              } catch (elementError) {
                logger.warn(`${this.name}: Error extracting data from element:`, elementError)
                continue
              }
            }
          }
        } catch (selectorError) {
          logger.debug(`${this.name}: Selector "${selector}" failed:`, selectorError)
          continue
        }
      }

      // Try to extract data from JavaScript variables
      try {
        const jsData = await page.evaluate(() => {
          // Look for common JavaScript variable names
          const variableNames = [
            'sightings',
            'markers',
            'ufoData',
            'sightingData',
            'mapData'
          ]

          for (const varName of variableNames) {
            if (window[varName as keyof Window] && Array.isArray(window[varName as keyof Window])) {
              return (window as any)[varName]
            }
          }

          return null
        })

        if (jsData && Array.isArray(jsData)) {
          logger.info(`${this.name}: Found JavaScript data with ${jsData.length} items`)

          for (const item of jsData.slice(0, 50)) { // Limit to 50 items
            try {
              const report: UAPReport = {
                id: item.id || Math.random().toString(36).substr(2, 9),
                title: item.title || item.name || 'UAP Sighting',
                date: item.date || item.datetime || item.time,
                time: item.time || '',
                location: item.location || item.city || item.address || 'Unknown location',
                description: item.description || item.summary || 'No description available',
                latitude: item.lat || item.latitude,
                longitude: item.lng || item.longitude,
                url: item.url || `${this.baseUrl}/sighting/${item.id}`,
                metadata: {
                  extracted_from: 'javascript_variable',
                  scraper_version: '1.0.0'
                }
              }

              if (report.date && report.location) {
                reports.push(report)
              }
            } catch (itemError) {
              logger.warn(`${this.name}: Error processing JavaScript data item:`, itemError)
            }
          }
        }
      } catch (jsError) {
        logger.debug(`${this.name}: JavaScript extraction failed:`, jsError)
      }

    } catch (error) {
      logger.error(`${this.name}: Error extracting data from page:`, error)
    }

    return reports
  }

  private async extractIndividualReports(page: Page): Promise<UAPReport[]> {
    const reports: UAPReport[] = []

    try {
      // Look for links to individual sighting pages
      const reportLinks = await page.$$eval('a[href*="sighting"], a[href*="report"], a[href*="ufo"]', (links) => {
        return links.map(link => ({
          url: link.getAttribute('href'),
          text: link.textContent?.trim()
        })).filter(item => item.url && item.text && item.text.length > 10)
      })

      logger.info(`${this.name}: Found ${reportLinks.length} potential report links`)

      // Process a limited number of links to avoid overloading
      const linksToProcess = reportLinks.slice(0, 10) // Limit to 10 for performance

      for (const linkData of linksToProcess) {
        try {
          const fullUrl = linkData.url!.startsWith('http')
            ? linkData.url
            : `${this.baseUrl}${linkData.url}`

          const report = await this.extractReportFromPage(fullUrl, linkData.text!)
          if (report) {
            reports.push(report)
          }

          // Add delay between individual report scrapes
          await page.waitForTimeout(2000)
        } catch (linkError) {
          logger.warn(`${this.name}: Error processing link ${linkData.url}:`, linkError)
        }
      }

    } catch (error) {
      logger.error(`${this.name}: Error extracting individual reports:`, error)
    }

    return reports
  }

  private async extractReportFromPage(url: string, linkText: string): Promise<UAPReport | null> {
    if (!this.browser) {
      return null
    }

    const page = await this.browser.newPage()

    try {
      await page.setUserAgent(this.getUserAgent())
      await page.setRequestInterception(true)
      page.on('request', (req) => {
        const resourceType = req.resourceType()
        if (['image', 'stylesheet', 'font', 'media'].includes(resourceType)) {
          req.abort()
        } else {
          req.continue()
        }
      })

      await page.goto(url, { waitUntil: 'networkidle2', timeout: 15000 })
      await page.waitForTimeout(2000)

      const report = await page.evaluate(() => {
        // Extract title
        const title = document.querySelector('h1, .title, .sighting-title')?.textContent?.trim() ||
                    document.title.replace(/UAP Watchers?/, '').trim()

        // Extract date
        const date = document.querySelector('.date, .time, .sighting-date, [datetime]')?.textContent?.trim() ||
                   document.querySelector('meta[property="article:published_time"]')?.getAttribute('content')

        // Extract location
        const location = document.querySelector('.location, .city, .sighting-location')?.textContent?.trim()

        // Extract description
        const description = document.querySelector('.description, .summary, .sighting-description, .content')?.textContent?.trim() ||
                         document.querySelector('meta[name="description"]')?.getAttribute('content')

        // Extract coordinates if available
        const lat = parseFloat(document.querySelector('[data-lat], [data-latitude]')?.getAttribute('data-lat') || '0')
        const lng = parseFloat(document.querySelector('[data-lng], [data-longitude]')?.getAttribute('data-lng') || '0')

        return { title, date, location, description, lat, lng }
      })

      if (report && (report.date || report.location)) {
        return {
          id: url.split('/').pop() || Math.random().toString(36).substr(2, 9),
          title: report.title || linkText,
          date: report.date || new Date().toISOString().split('T')[0],
          time: '',
          location: report.location || 'Unknown location',
          description: report.description || linkText,
          latitude: report.lat || undefined,
          longitude: report.lng || undefined,
          url,
          metadata: {
            extracted_from: 'individual_page',
            scraper_version: '1.0.0'
          }
        }
      }

    } catch (error) {
      logger.warn(`${this.name}: Error extracting report from ${url}:`, error)
    } finally {
      await page.close()
    }

    return null
  }

  private convertToSighting(report: UAPReport): RawSighting | null {
    try {
      const date = this.parseDate(report.date)

      return {
        date,
        location: this.cleanText(report.location),
        description: this.cleanText(report.description),
        source: 'UAP Watchers',
        url: report.url,
        metadata: {
          title: report.title,
          time: report.time,
          latitude: report.latitude,
          longitude: report.longitude,
          original_id: report.id,
          ...report.metadata
        }
      }
    } catch (error) {
      logger.warn(`${this.name}: Error converting report to sighting:`, error)
      return null
    }
  }

  // Override health check to include browser
  public async healthCheck(): Promise<{ status: 'healthy' | 'error'; lastRun?: Date; error?: string }> {
    try {
      await this.initBrowser()
      const result = await super.healthCheck()
      await this.closeBrowser()
      return result
    } catch (error) {
      await this.closeBrowser()
      return {
        status: 'error',
        error: error instanceof Error ? error.message : 'Browser initialization failed'
      }
    }
  }
}