import { Router } from 'express'
import { asyncHandler } from '../middleware/errorHandler'
import { logger } from '../lib/logger'
import { geocodingService } from '../services/geocoding/GeocodingService'
import { normalizer, SightingInput } from '../services/data-processing/Normalizer'
import { deduplicator } from '../services/data-processing/Deduplicator'
import { validator } from '../services/data-processing/Validator'

const router = Router()

// GET /api/v1/geocoding/search - Geocode an address
router.get('/search', asyncHandler(async (req, res) => {
  const { address, format = 'json' } = req.query

  if (!address || typeof address !== 'string') {
    return res.status(400).json({
      status: 'error',
      message: 'Address parameter is required',
      example: '/api/v1/geocoding/search?address=1600%20Pennsylvania%20Ave%2C%20Washington%20DC'
    })
  }

  logger.info('Geocoding request', { address, ip: req.ip })

  try {
    const result = await geocodingService.geocode(address)

    if (!result) {
      return res.status(404).json({
        status: 'error',
        message: 'Location not found',
        address,
        timestamp: new Date().toISOString()
      })
    }

    if (format === 'xml') {
      // Return XML format if requested
      const xml = generateGeocodingXML(result)
      res.setHeader('Content-Type', 'application/xml')
      return res.send(xml)
    }

    res.json({
      status: 'ok',
      data: result,
      address,
      timestamp: new Date().toISOString()
    })

  } catch (error) {
    logger.error('Geocoding failed', {
      address,
      error: error instanceof Error ? error.message : 'Unknown error'
    })

    res.status(500).json({
      status: 'error',
      message: 'Geocoding service unavailable',
      address,
      timestamp: new Date().toISOString()
    })
  }
}))

// GET /api/v1/geocoding/reverse - Reverse geocoding
router.get('/reverse', asyncHandler(async (req, res) => {
  const { lat, lng, latitude: latParam, longitude: lngParam, format = 'json' } = req.query

  // Support both lat/lng and latitude/longitude parameters
  const latValue = lat || latParam
  const lngValue = lng || lngParam

  if (!latValue || !lngValue) {
    return res.status(400).json({
      status: 'error',
      message: 'Latitude and longitude parameters are required',
      example: '/api/v1/geocoding/reverse?lat=40.7128&lng=-74.0060'
    })
  }

  const parsedLatitude = parseFloat(latValue.toString())
  const parsedLongitude = parseFloat(lngValue.toString())

  if (isNaN(parsedLatitude) || isNaN(parsedLongitude)) {
    return res.status(400).json({
      status: 'error',
      message: 'Invalid latitude or longitude values',
      provided: { latitude: parsedLatitude, longitude: parsedLongitude }
    })
  }

  // Validate coordinate ranges
  if (parsedLatitude < -90 || parsedLatitude > 90 || parsedLongitude < -180 || parsedLongitude > 180) {
    return res.status(400).json({
      status: 'error',
      message: 'Coordinates out of valid range',
      latitude: parsedLatitude,
      longitude: parsedLongitude,
      validRanges: {
        latitude: '-90 to 90',
        longitude: '-180 to 180'
      }
    })
  }

  logger.info('Reverse geocoding request', { latitude: parsedLatitude, longitude: parsedLongitude, ip: req.ip })

  try {
    const result = await geocodingService.reverseGeocode(parsedLatitude, parsedLongitude)

    if (!result) {
      return res.status(404).json({
        status: 'error',
        message: 'No address found for coordinates',
        latitude: parsedLatitude,
        longitude: parsedLongitude,
        timestamp: new Date().toISOString()
      })
    }

    if (format === 'xml') {
      const xml = generateReverseGeocodingXML(result)
      res.setHeader('Content-Type', 'application/xml')
      return res.send(xml)
    }

    res.json({
      status: 'ok',
      data: result,
      coordinates: { latitude: parsedLatitude, longitude: parsedLongitude },
      timestamp: new Date().toISOString()
    })

  } catch (error) {
    logger.error('Reverse geocoding failed', {
      latitude: parsedLatitude,
      longitude: parsedLongitude,
      error: error instanceof Error ? error.message : 'Unknown error'
    })

    res.status(500).json({
      status: 'error',
      message: 'Reverse geocoding service unavailable',
      coordinates: { latitude: parsedLatitude, longitude: parsedLongitude },
      timestamp: new Date().toISOString()
    })
  }
}))

// POST /api/v1/geocoding/batch - Batch geocoding
router.post('/batch', asyncHandler(async (req, res) => {
  const { addresses, format = 'json' } = req.body

  if (!Array.isArray(addresses) || addresses.length === 0) {
    return res.status(400).json({
      status: 'error',
      message: 'Addresses array is required and cannot be empty',
      example: {
        addresses: ['1600 Pennsylvania Ave, Washington DC', '1 Times Square, New York, NY']
      }
    })
  }

  if (addresses.length > 100) {
    return res.status(400).json({
      status: 'error',
      message: 'Maximum 100 addresses per batch request'
    })
  }

  logger.info('Batch geocoding request', { addressCount: addresses.length, ip: req.ip })

  try {
    const results = await Promise.allSettled(
      addresses.map(async (address) => {
        if (typeof address !== 'string') {
          throw new Error('Address must be a string')
        }
        return {
          address,
          result: await geocodingService.geocode(address)
        }
      })
    )

    const successful = results.filter(r => r.status === 'fulfilled') as PromiseFulfilledResult<any>[]
    const failed = results.filter(r => r.status === 'rejected') as PromiseRejectedResult[]

    const responseData = successful.map(r => r.value)

    res.json({
      status: 'ok',
      data: responseData,
      summary: {
        total: addresses.length,
        successful: successful.length,
        failed: failed.length,
        successRate: (successful.length / addresses.length) * 100
      },
      timestamp: new Date().toISOString()
    })

  } catch (error) {
    logger.error('Batch geocoding failed', {
      addressCount: addresses.length,
      error: error instanceof Error ? error.message : 'Unknown error'
    })

    res.status(500).json({
      status: 'error',
      message: 'Batch geocoding service unavailable',
      timestamp: new Date().toISOString()
    })
  }
}))

// GET /api/v1/geocoding/cache/stats - Get cache statistics
router.get('/cache/stats', asyncHandler(async (req, res) => {
  logger.info('Cache statistics request', { ip: req.ip })

  try {
    const stats = await geocodingService.getCacheStats()

    res.json({
      status: 'ok',
      data: stats,
      timestamp: new Date().toISOString()
    })

  } catch (error) {
    logger.error('Cache statistics failed', {
      error: error instanceof Error ? error.message : 'Unknown error'
    })

    res.status(500).json({
      status: 'error',
      message: 'Unable to retrieve cache statistics',
      timestamp: new Date().toISOString()
    })
  }
}))

// POST /api/v1/geocoding/cache/cleanup - Clean up old cache entries
router.post('/cache/cleanup', asyncHandler(async (req, res) => {
  logger.info('Cache cleanup request', { ip: req.ip })

  try {
    const deletedCount = await geocodingService.cleanupCache()

    res.json({
      status: 'ok',
      message: 'Cache cleanup completed',
      deletedEntries: deletedCount,
      timestamp: new Date().toISOString()
    })

  } catch (error) {
    logger.error('Cache cleanup failed', {
      error: error instanceof Error ? error.message : 'Unknown error'
    })

    res.status(500).json({
      status: 'error',
      message: 'Cache cleanup failed',
      timestamp: new Date().toISOString()
    })
  }
}))

// POST /api/v1/processing/normalize - Normalize sighting data
router.post('/normalize', asyncHandler(async (req, res) => {
  const { sightings } = req.body

  if (!Array.isArray(sightings) || sightings.length === 0) {
    return res.status(400).json({
      status: 'error',
      message: 'Sightings array is required and cannot be empty'
    })
  }

  if (sightings.length > 1000) {
    return res.status(400).json({
      status: 'error',
      message: 'Maximum 1000 sightings per request'
    })
  }

  logger.info('Data normalization request', { sightingCount: sightings.length, ip: req.ip })

  try {
    const normalizedSightings = normalizer.normalizeBatch(sightings as SightingInput[])
    const stats = normalizer.getNormalizationStats(normalizedSightings)

    res.json({
      status: 'ok',
      data: normalizedSightings,
      statistics: stats,
      timestamp: new Date().toISOString()
    })

  } catch (error) {
    logger.error('Data normalization failed', {
      sightingCount: sightings.length,
      error: error instanceof Error ? error.message : 'Unknown error'
    })

    res.status(500).json({
      status: 'error',
      message: 'Data normalization service unavailable',
      timestamp: new Date().toISOString()
    })
  }
}))

// POST /api/v1/processing/deduplicate - Remove duplicate sightings
router.post('/deduplicate', asyncHandler(async (req, res) => {
  const { sightings, thresholds } = req.body

  if (!Array.isArray(sightings) || sightings.length === 0) {
    return res.status(400).json({
      status: 'error',
      message: 'Sightings array is required and cannot be empty'
    })
  }

  if (sightings.length > 1000) {
    return res.status(400).json({
      status: 'error',
      message: 'Maximum 1000 sightings per request'
    })
  }

  logger.info('Deduplication request', { sightingCount: sightings.length, thresholds, ip: req.ip })

  try {
    const result = await deduplicator.removeDuplicates(sightings, thresholds)
    const report = deduplicator.generateReport(result)

    res.json({
      status: 'ok',
      data: result,
      report,
      timestamp: new Date().toISOString()
    })

  } catch (error) {
    logger.error('Deduplication failed', {
      sightingCount: sightings.length,
      error: error instanceof Error ? error.message : 'Unknown error'
    })

    res.status(500).json({
      status: 'error',
      message: 'Deduplication service unavailable',
      timestamp: new Date().toISOString()
    })
  }
}))

// POST /api/v1/processing/validate - Validate sighting data
router.post('/validate', asyncHandler(async (req, res) => {
  const { sightings, config } = req.body

  if (!Array.isArray(sightings) || sightings.length === 0) {
    return res.status(400).json({
      status: 'error',
      message: 'Sightings array is required and cannot be empty'
    })
  }

  if (sightings.length > 1000) {
    return res.status(400).json({
      status: 'error',
      message: 'Maximum 1000 sightings per request'
    })
  }

  logger.info('Validation request', { sightingCount: sightings.length, config, ip: req.ip })

  try {
    const validationResults = validator.validateBatch(sightings, config)
    const statistics = validator.getBatchStatistics(validationResults)

    res.json({
      status: 'ok',
      data: validationResults,
      statistics,
      timestamp: new Date().toISOString()
    })

  } catch (error) {
    logger.error('Validation failed', {
      sightingCount: sightings.length,
      error: error instanceof Error ? error.message : 'Unknown error'
    })

    res.status(500).json({
      status: 'error',
      message: 'Validation service unavailable',
      timestamp: new Date().toISOString()
    })
  }
}))

// POST /api/v1/processing/autofix - Auto-fix validation issues
router.post('/autofix', asyncHandler(async (req, res) => {
  const { sighting, config } = req.body

  if (!sighting || typeof sighting !== 'object') {
    return res.status(400).json({
      status: 'error',
      message: 'Sighting object is required'
    })
  }

  logger.info('Auto-fix request', { sightingId: sighting.id, ip: req.ip })

  try {
    const { fixedSighting, fixesApplied } = validator.autoFixSighting(sighting, config)

    res.json({
      status: 'ok',
      data: {
        original: sighting,
        fixed: fixedSighting
      },
      fixesApplied,
      timestamp: new Date().toISOString()
    })

  } catch (error) {
    logger.error('Auto-fix failed', {
      sightingId: sighting.id,
      error: error instanceof Error ? error.message : 'Unknown error'
    })

    res.status(500).json({
      status: 'error',
      message: 'Auto-fix service unavailable',
      timestamp: new Date().toISOString()
    })
  }
}))

// POST /api/v1/processing/spam-check - Check if sighting is spam
router.post('/spam-check', asyncHandler(async (req, res) => {
  const { sighting } = req.body

  if (!sighting || typeof sighting !== 'object') {
    return res.status(400).json({
      status: 'error',
      message: 'Sighting object is required'
    })
  }

  logger.info('Spam check request', { sightingId: sighting.id, ip: req.ip })

  try {
    const spamResult = validator.isSpam(sighting)

    res.json({
      status: 'ok',
      data: spamResult,
      timestamp: new Date().toISOString()
    })

  } catch (error) {
    logger.error('Spam check failed', {
      sightingId: sighting.id,
      error: error instanceof Error ? error.message : 'Unknown error'
    })

    res.status(500).json({
      status: 'error',
      message: 'Spam check service unavailable',
      timestamp: new Date().toISOString()
    })
  }
}))

// POST /api/v1/processing/pipeline - Complete data processing pipeline
router.post('/pipeline', asyncHandler(async (req, res) => {
  const { sightings, config = {} } = req.body

  if (!Array.isArray(sightings) || sightings.length === 0) {
    return res.status(400).json({
      status: 'error',
      message: 'Sightings array is required and cannot be empty'
    })
  }

  if (sightings.length > 500) {
    return res.status(400).json({
      status: 'error',
      message: 'Maximum 500 sightings per pipeline request'
    })
  }

  logger.info('Processing pipeline request', {
    sightingCount: sightings.length,
    config: Object.keys(config),
    ip: req.ip
  })

  const startTime = Date.now()

  try {
    // Step 1: Normalize
    logger.info('Step 1: Normalizing sightings')
    const normalizedSightings = normalizer.normalizeBatch(sightings as SightingInput[])

    // Step 2: Validate
    logger.info('Step 2: Validating normalized sightings')
    const validationResults = validator.validateBatch(normalizedSightings, config.validation)

    // Step 3: Remove spam
    logger.info('Step 3: Filtering spam')
    const nonSpamSightings = normalizedSightings.filter(sighting => {
      const spamResult = validator.isSpam(sighting)
      return !spamResult.isSpam
    })

    // Step 4: Deduplicate
    logger.info('Step 4: Removing duplicates')
    const deduplicationResult = await deduplicator.removeDuplicates(
      nonSpamSightings,
      config.deduplication
    )

    const processingTime = Date.now() - startTime

    const pipelineResult = {
      input: {
        count: sightings.length
      },
      steps: {
        normalization: {
          input: sightings.length,
          output: normalizedSightings.length,
          success: true
        },
        validation: {
          input: normalizedSightings.length,
          output: normalizedSightings.length,
          valid: validationResults.filter(r => r.isValid).length,
          invalid: validationResults.filter(r => !r.isValid).length,
          averageScore: validationResults.reduce((sum, r) => sum + r.score, 0) / validationResults.length
        },
        spamFiltering: {
          input: normalizedSightings.length,
          output: nonSpamSightings.length,
          spamRemoved: normalizedSightings.length - nonSpamSightings.length
        },
        deduplication: {
          input: nonSpamSightings.length,
          output: deduplicationResult.uniqueSightings.length,
          duplicatesRemoved: deduplicationResult.duplicatesRemoved,
          duplicateGroups: deduplicationResult.duplicateGroups.length
        }
      },
      output: {
        count: deduplicationResult.uniqueSightings.length,
        sightings: deduplicationResult.uniqueSightings
      },
      performance: {
        processingTime,
        throughput: Math.round((sightings.length / processingTime) * 1000) // sightings per second
      },
      timestamp: new Date().toISOString()
    }

    logger.info('Processing pipeline completed', {
      input: sightings.length,
      output: pipelineResult.output.count,
      processingTime,
      throughput: pipelineResult.performance.throughput
    })

    res.json({
      status: 'ok',
      data: pipelineResult,
      timestamp: new Date().toISOString()
    })

  } catch (error) {
    logger.error('Processing pipeline failed', {
      sightingCount: sightings.length,
      processingTime: Date.now() - startTime,
      error: error instanceof Error ? error.message : 'Unknown error'
    })

    res.status(500).json({
      status: 'error',
      message: 'Processing pipeline failed',
      processingTime: Date.now() - startTime,
      timestamp: new Date().toISOString()
    })
  }
}))

// Helper functions for XML generation
function generateGeocodingXML(result: any): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<geocoding_result>
  <status>ok</status>
  <provider>${result.provider}</provider>
  <confidence_score>${result.confidenceScore}</confidence_score>
  <coordinates>
    <latitude>${result.latitude}</latitude>
    <longitude>${result.longitude}</longitude>
  </coordinates>
  <formatted_address><![CDATA[${result.formattedAddress || ''}]]></formatted_address>
  <address_components>
    ${Object.entries(result.addressComponents || {}).map(([key, value]) =>
      `<${key}><![CDATA[${value}]]></${key}>`
    ).join('\n    ')}
  </address_components>
  <timestamp>${new Date().toISOString()}</timestamp>
</geocoding_result>`
}

function generateReverseGeocodingXML(result: any): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<reverse_geocoding_result>
  <status>ok</status>
  <provider>${result.provider}</provider>
  <confidence_score>${result.confidenceScore}</confidence_score>
  <coordinates>
    <latitude>${result.latitude}</latitude>
    <longitude>${result.longitude}</longitude>
  </coordinates>
  <formatted_address><![CDATA[${result.formattedAddress || ''}]]></formatted_address>
  <address_components>
    ${Object.entries(result.addressComponents || {}).map(([key, value]) =>
      `<${key}><![CDATA[${value}]]></${key}>`
    ).join('\n    ')}
  </address_components>
  <timestamp>${new Date().toISOString()}</timestamp>
</reverse_geocoding_result>`
}

export default router