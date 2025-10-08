import { BaseScraper, RawSighting, ScrapingResult } from './BaseScraper'
import { logger } from '../../lib/logger'

interface NUFORCReport {
  date: string
  city: string
  state: string
  country: string
  shape: string
  duration: string
  summary: string
  posted: string
  url?: string
}

export class NUFORCScraper extends BaseScraper {
  constructor() {
    super(
      'NUFORC',
      'https://nuforc.org',
      {
        requestsPerMinute: 10, // Be respectful to NUFORC servers
        requestsPerHour: 200,
        cooldownMs: 6000 // 6 seconds between requests
      }
    )
  }

  public async scrape(): Promise<ScrapingResult> {
    const startTime = Date.now()
    logger.info(`${this.name}: Starting NUFORC scrape`)

    try {
      const sightings: RawSighting[] = []

      // Scrape the main database page
      const reports = await this.scrapeDatabasePage()

      // Process each report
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
    }
  }

  private async scrapeDatabasePage(): Promise<NUFORCReport[]> {
    const reports: NUFORCReport[] = []

    try {
      // Fetch the main database page
      const html = await this.fetchWithRetry(`${this.baseUrl}/webreports/ndxevent.html`)
      const $ = this.parseHTML(html)

      // NUFORC uses tables for their reports
      $('table tr').each((index, element) => {
        if (index === 0) return // Skip header row

        const row = $(element)
        const cells = row.find('td')

        if (cells.length >= 7) {
          const report = this.parseReportRow($, cells)
          if (report) {
            reports.push(report)
          }
        }
      })

      logger.info(`${this.name}: Found ${reports.length} reports on main page`)

      // Also try to get more recent reports
      const recentReports = await this.scrapeRecentReports()
      reports.push(...recentReports)

      return reports
    } catch (error) {
      logger.error(`${this.name}: Failed to scrape database page:`, error)
      return []
    }
  }

  private async scrapeRecentReports(): Promise<NUFORCReport[]> {
    const reports: NUFORCReport[] = []

    try {
      // Try to get the latest reports page
      const html = await this.fetchWithRetry(`${this.baseUrl}/webreports/ndxevent.html`)
      const $ = this.parseHTML(html)

      // Look for recent report links
      $('a[href*="rnd"]').each((index, element) => {
        const link = $(element)
        const href = link.attr('href')

        if (href && !href.includes('http')) {
          const fullUrl = `${this.baseUrl}${href}`
          // For now, we'll just extract what we can from the link text
          const text = this.cleanText(link.text())

          if (text && text.length > 10) {
            // Simple parsing of link text for date/location
            const parts = text.split(/\s+/)
            if (parts.length >= 2) {
              const dateStr = parts[0]
              const location = parts.slice(1).join(' ').replace(/\(\s*\d+\s*\)/, '') // Remove (XX) parts

              if (dateStr && location) {
                reports.push({
                  date: dateStr,
                  city: location,
                  state: '',
                  country: 'USA', // Assume USA for NUFORC
                  shape: 'unknown',
                  duration: 'unknown',
                  summary: `Report from ${location} on ${dateStr}`,
                  posted: dateStr,
                  url: fullUrl
                })
              }
            }
          }
        }
      })

      logger.info(`${this.name}: Found ${reports.length} additional recent reports`)
    } catch (error) {
      logger.warn(`${this.name}: Failed to scrape recent reports:`, error)
    }

    return reports
  }

  private parseReportRow($: cheerio.CheerioAPI, cells: cheerio.Cheerio<cheerium.Element>): NUFORCReport | null {
    try {
      // Extract data from table cells
      const dateOccurred = this.cleanText($(cells[0]).text())
      const city = this.cleanText($(cells[1]).text())
      const state = this.cleanText($(cells[2]).text())
      const country = this.cleanText($(cells[3]).text()) || 'USA'
      const shape = this.cleanText($(cells[4]).text())
      const duration = this.cleanText($(cells[5]).text())
      const summary = this.cleanText($(cells[6]).text())
      const posted = this.cleanText($(cells[7]).text())

      // Skip if we don't have essential data
      if (!dateOccurred || !city) {
        return null
      }

      // Get the report URL if available
      const reportLink = $(cells[0]).find('a').first()
      const url = reportLink.attr('href')
        ? `${this.baseUrl}/${reportLink.attr('href')}`
        : undefined

      return {
        date: dateOccurred,
        city,
        state,
        country,
        shape: shape || 'unknown',
        duration: duration || 'unknown',
        summary: summary || 'No summary available',
        posted: posted || dateOccurred,
        url
      }
    } catch (error) {
      logger.warn(`${this.name}: Error parsing report row:`, error)
      return null
    }
  }

  private convertToSighting(report: NUFORCReport): RawSighting | null {
    try {
      // Combine city, state, and country for location
      let location = report.city
      if (report.state) {
        location += `, ${report.state}`
      }
      if (report.country && report.country !== 'USA') {
        location += `, ${report.country}`
      }

      // Clean up the summary
      let description = report.summary
      if (report.shape && report.shape !== 'unknown') {
        description = `Shape: ${report.shape}. ${description}`
      }
      if (report.duration && report.duration !== 'unknown') {
        description += ` Duration: ${report.duration}.`
      }

      // Parse the date
      const date = this.parseDate(report.date)

      return {
        date,
        location: this.cleanText(location),
        description: this.cleanText(description),
        source: 'NUFORC',
        url: report.url,
        metadata: {
          original_shape: report.shape,
          original_duration: report.duration,
          posted_date: report.posted,
          scraper_version: '1.0.0'
        }
      }
    } catch (error) {
      logger.warn(`${this.name}: Error converting report to sighting:`, error)
      return null
    }
  }

  // Additional method to scrape by specific date range
  public async scrapeByDateRange(startDate: Date, endDate: Date): Promise<ScrapingResult> {
    const startTime = Date.now()
    logger.info(`${this.name}: Scaping date range ${startDate.toISOString()} to ${endDate.toISOString()}`)

    try {
      const sightings: RawSighting[] = []

      // NUFORC doesn't have a great API for date ranges, so we'll try different approaches
      const reports = await this.scapeByDateRange(startDate, endDate)

      for (const report of reports) {
        const sighting = this.convertToSighting(report)
        if (sighting) {
          sightings.push(sighting)
        }
      }

      const savedCount = await this.saveSightings(sightings)

      const executionTime = Date.now() - startTime
      await this.logCrawlerRun(
        savedCount === reports.length ? 'success' : 'partial',
        reports.length,
        savedCount,
        executionTime
      )

      return {
        success: true,
        sightings,
        itemCount: reports.length,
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

  private async scapeByDateRange(startDate: Date, endDate: Date): Promise<NUFORCReport[]> {
    const reports: NUFORCReport[] = []

    try {
      // Try to construct URL with date parameters
      // This is speculative as NUFORC's URL structure may vary
      const startStr = startDate.toISOString().split('T')[0].replace(/-/g, '')
      const endStr = endDate.toISOString().split('T')[0].replace(/-/g, '')

      // Try different date-based URLs
      const urls = [
        `${this.baseUrl}/webreports/ndxevent.html`,
        `${this.baseUrl}/webreports/ndxevent.html?start=${startStr}&end=${endStr}`,
        `${this.baseUrl}/webreports/ndxeven1.html`
      ]

      for (const url of urls) {
        try {
          const html = await this.fetchWithRetry(url)
          const $ = this.parseHTML(html)

          // Parse the same way as main page
          $('table tr').each((index, element) => {
            if (index === 0) return // Skip header row

            const row = $(element)
            const cells = row.find('td')

            if (cells.length >= 7) {
              const report = this.parseReportRow($, cells)
              if (report) {
                const reportDate = new Date(report.date)
                if (reportDate >= startDate && reportDate <= endDate) {
                  reports.push(report)
                }
              }
            }
          })

          if (reports.length > 0) {
            break // Found reports, no need to try other URLs
          }
        } catch (error) {
          logger.warn(`${this.name}: Failed to fetch ${url}:`, error)
          continue
        }
      }

      logger.info(`${this.name}: Found ${reports.length} reports in date range`)
    } catch (error) {
      logger.error(`${this.name}: Failed to scrape date range:`, error)
    }

    return reports
  }
}