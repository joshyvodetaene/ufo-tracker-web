import crypto from 'crypto'
import { logger } from '../../lib/logger'
import { NormalizedSighting } from './Normalizer'

export interface DuplicateGroup {
  id: string
  sightings: NormalizedSighting[]
  confidence: number
  reason: string
  canonicalSighting: NormalizedSighting
}

export interface DuplicateDetectionResult {
  originalCount: number
  duplicatesRemoved: number
  uniqueSightings: NormalizedSighting[]
  duplicateGroups: DuplicateGroup[]
  statistics: {
    totalProcessed: number
    duplicatesFound: number
    duplicatesRemoved: number
    processingTime: number
  }
}

export interface SimilarityThresholds {
  location: number // Maximum distance in kilometers
  time: number // Maximum time difference in hours
  description: number // Minimum text similarity score (0-1)
  shape: boolean // Whether shape must match exactly
  confidence: number // Minimum confidence score threshold
}

export class Deduplicator {
  private readonly DEFAULT_THRESHOLDS: SimilarityThresholds = {
    location: 5, // 5 kilometers
    time: 2, // 2 hours
    description: 0.7, // 70% text similarity
    shape: false, // Shape doesn't need to match exactly
    confidence: 0.3 // Minimum 30% confidence
  }

  private readonly STOP_WORDS = new Set([
    'the', 'a', 'an', 'and', 'or', 'but', 'in', 'on', 'at', 'to', 'for', 'of', 'with', 'by',
    'was', 'were', 'been', 'have', 'has', 'had', 'do', 'does', 'did', 'will', 'would', 'could', 'should',
    'i', 'me', 'my', 'we', 'our', 'us', 'they', 'them', 'their', 'he', 'she', 'him', 'her', 'it',
    'saw', 'seen', 'witnessed', 'spotted', 'noticed', 'observed', 'viewed', 'watched',
    'object', 'craft', 'ufo', 'light', 'lights', 'thing', 'something', 'anything',
    'night', 'sky', 'air', 'cloud', 'clouds', 'weather', 'dark', 'evening', 'morning',
    'moving', 'flying', 'hovering', 'stationary', 'fast', 'slow', 'quick', 'speed'
  ])

  /**
   * Remove duplicates from a list of sightings
   */
  public async removeDuplicates(
    sightings: NormalizedSighting[],
    thresholds?: Partial<SimilarityThresholds>
  ): Promise<DuplicateDetectionResult> {
    const startTime = Date.now()
    const finalThresholds = { ...this.DEFAULT_THRESHOLDS, ...thresholds }

    logger.info('Starting duplicate detection', {
      totalSightings: sightings.length,
      thresholds: finalThresholds
    })

    try {
      // Sort sightings by datetime for better processing
      const sortedSightings = [...sightings].sort((a, b) =>
        a.datetime.getTime() - b.datetime.getTime()
      )

      const duplicateGroups: DuplicateGroup[] = []
      const processedIndices = new Set<number>()
      const uniqueSightings: NormalizedSighting[] = []

      // Process each sighting
      for (let i = 0; i < sortedSightings.length; i++) {
        if (processedIndices.has(i)) continue

        const currentSighting = sortedSightings[i]
        const similarSightings: NormalizedSighting[] = [currentSighting]
        const similarIndices = [i]

        // Find similar sightings
        for (let j = i + 1; j < sortedSightings.length; j++) {
          if (processedIndices.has(j)) continue

          const otherSighting = sortedSightings[j]
          const similarity = this.calculateSimilarity(currentSighting, otherSighting, finalThresholds)

          if (similarity.isDuplicate) {
            similarSightings.push(otherSighting)
            similarIndices.push(j)
            processedIndices.add(j)
          }
        }

        // Mark current index as processed
        processedIndices.add(i)

        // Determine if this is a duplicate group
        if (similarSightings.length > 1) {
          const canonicalSighting = this.selectCanonicalSighting(similarSightings)
          const confidence = this.calculateGroupConfidence(similarSightings)
          const reason = this.generateDuplicateReason(similarSightings, finalThresholds)

          const duplicateGroup: DuplicateGroup = {
            id: crypto.randomUUID(),
            sightings: similarSightings,
            confidence,
            reason,
            canonicalSighting
          }

          duplicateGroups.push(duplicateGroup)
          uniqueSightings.push(canonicalSighting)
        } else {
          uniqueSightings.push(currentSighting)
        }
      }

      const processingTime = Date.now() - startTime
      const duplicatesRemoved = sightings.length - uniqueSightings.length

      const result: DuplicateDetectionResult = {
        originalCount: sightings.length,
        duplicatesRemoved,
        uniqueSightings,
        duplicateGroups,
        statistics: {
          totalProcessed: sightings.length,
          duplicatesFound: duplicateGroups.reduce((sum, group) => sum + group.sightings.length - 1, 0),
          duplicatesRemoved,
          processingTime
        }
      }

      logger.info('Duplicate detection completed', {
        original: result.originalCount,
        duplicatesRemoved: result.duplicatesRemoved,
        unique: result.uniqueSightings.length,
        processingTime: result.statistics.processingTime
      })

      return result

    } catch (error) {
      logger.error('Duplicate detection failed', {
        error: error instanceof Error ? error.message : 'Unknown error',
        sightingsCount: sightings.length
      })

      // Return original sightings on error
      return {
        originalCount: sightings.length,
        duplicatesRemoved: 0,
        uniqueSightings: sightings,
        duplicateGroups: [],
        statistics: {
          totalProcessed: sightings.length,
          duplicatesFound: 0,
          duplicatesRemoved: 0,
          processingTime: Date.now() - startTime
        }
      }
    }
  }

  /**
   * Calculate similarity between two sightings
   */
  public calculateSimilarity(
    sighting1: NormalizedSighting,
    sighting2: NormalizedSighting,
    thresholds: SimilarityThresholds
  ): { isDuplicate: boolean; score: number; details: any } {
    const details = {
      location: this.compareLocation(sighting1.location, sighting2.location, thresholds.location),
      time: this.compareTime(sighting1.datetime, sighting2.datetime, thresholds.time),
      description: this.compareDescription(sighting1.description, sighting2.description),
      shape: this.compareShape(sighting1.shape, sighting2.shape),
      confidence: this.compareConfidence(sighting1.confidence, sighting2.confidence, thresholds.confidence)
    }

    // Calculate overall similarity score
    const weights = {
      location: 0.3,
      time: 0.25,
      description: 0.3,
      shape: 0.1,
      confidence: 0.05
    }

    const overallScore =
      details.location.score * weights.location +
      details.time.score * weights.time +
      details.description.score * weights.description +
      details.shape.score * weights.shape +
      details.confidence.score * weights.confidence

    const isDuplicate =
      details.location.matches &&
      details.time.matches &&
      details.description.matches &&
      details.shape.matches &&
      details.confidence.matches

    return {
      isDuplicate,
      score: overallScore,
      details
    }
  }

  /**
   * Compare locations between two sightings
   */
  private compareLocation(
    location1?: NormalizedSighting['location'],
    location2?: NormalizedSighting['location'],
    maxDistanceKm: number
  ): { matches: boolean; score: number; distance?: number } {
    if (!location1?.coordinates || !location2?.coordinates) {
      // Compare text-based locations if coordinates are missing
      const textSimilarity = this.compareLocationText(location1, location2)
      return {
        matches: textSimilarity > 0.6,
        score: textSimilarity
      }
    }

    const distance = this.calculateDistance(
      location1.coordinates.latitude,
      location1.coordinates.longitude,
      location2.coordinates.latitude,
      location2.coordinates.longitude
    )

    const matches = distance <= maxDistanceKm
    const score = Math.max(0, 1 - (distance / maxDistanceKm))

    return { matches, score, distance }
  }

  /**
   * Compare text-based locations
   */
  private compareLocationText(
    location1?: NormalizedSighting['location'],
    location2?: NormalizedSighting['location']
  ): number {
    if (!location1 && !location2) return 1
    if (!location1 || !location2) return 0

    const parts1 = [
      location1.address,
      location1.city,
      location1.state,
      location1.country
    ].filter(Boolean).join(' ').toLowerCase()

    const parts2 = [
      location2.address,
      location2.city,
      location2.state,
      location2.country
    ].filter(Boolean).join(' ').toLowerCase()

    return this.calculateTextSimilarity(parts1, parts2)
  }

  /**
   * Compare datetime between two sightings
   */
  private compareTime(
    time1: Date,
    time2: Date,
    maxHoursDiff: number
  ): { matches: boolean; score: number; hoursDiff?: number } {
    const diffMs = Math.abs(time1.getTime() - time2.getTime())
    const hoursDiff = diffMs / (1000 * 60 * 60)

    const matches = hoursDiff <= maxHoursDiff
    const score = Math.max(0, 1 - (hoursDiff / maxHoursDiff))

    return { matches, score, hoursDiff }
  }

  /**
   * Compare descriptions between two sightings
   */
  private compareDescription(desc1: string, desc2: string): { matches: boolean; score: number } {
    const score = this.calculateTextSimilarity(desc1, desc2)
    const matches = score >= 0.7

    return { matches, score }
  }

  /**
   * Compare shapes between two sightings
   */
  private compareShape(shape1: string, shape2: string): { matches: boolean; score: number } {
    const matches = shape1 === shape2
    const score = matches ? 1 : 0.5 // Different shapes get partial score

    return { matches, score }
  }

  /**
   * Compare confidence scores between two sightings
   */
  private compareConfidence(
    confidence1: NormalizedSighting['confidence'],
    confidence2: NormalizedSighting['confidence'],
    minThreshold: number
  ): { matches: boolean; score: number } {
    const avgConfidence = (confidence1.overall + confidence2.overall) / 2
    const matches = avgConfidence >= minThreshold
    const score = Math.min(avgConfidence / minThreshold, 1)

    return { matches, score }
  }

  /**
   * Calculate text similarity using cosine similarity
   */
  private calculateTextSimilarity(text1: string, text2: string): number {
    const tokens1 = this.tokenize(text1)
    const tokens2 = this.tokenize(text2)

    if (tokens1.length === 0 && tokens2.length === 0) return 1
    if (tokens1.length === 0 || tokens2.length === 0) return 0

    // Create term frequency vectors
    const allTokens = new Set([...tokens1, ...tokens2])
    const vector1: number[] = []
    const vector2: number[] = []

    for (const token of allTokens) {
      vector1.push(tokens1.filter(t => t === token).length)
      vector2.push(tokens2.filter(t => t === token).length)
    }

    // Calculate cosine similarity
    const dotProduct = vector1.reduce((sum, val, i) => sum + (val * vector2[i]), 0)
    const magnitude1 = Math.sqrt(vector1.reduce((sum, val) => sum + (val * val), 0))
    const magnitude2 = Math.sqrt(vector2.reduce((sum, val) => sum + (val * val), 0))

    if (magnitude1 === 0 || magnitude2 === 0) return 0

    return dotProduct / (magnitude1 * magnitude2)
  }

  /**
   * Tokenize text for similarity comparison
   */
  private tokenize(text: string): string[] {
    return text
      .toLowerCase()
      .replace(/[^\w\s]/g, ' ') // Remove punctuation
      .split(/\s+/) // Split on whitespace
      .filter(word => word.length > 2) // Remove very short words
      .filter(word => !this.STOP_WORDS.has(word)) // Remove stop words
      .filter((word, index, arr) => arr.indexOf(word) === index) // Remove duplicates
  }

  /**
   * Calculate distance between two coordinates using Haversine formula
   */
  private calculateDistance(lat1: number, lon1: number, lat2: number, lon2: number): number {
    const R = 6371 // Earth's radius in kilometers
    const dLat = this.toRadians(lat2 - lat1)
    const dLon = this.toRadians(lon2 - lon1)
    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(this.toRadians(lat1)) * Math.cos(this.toRadians(lat2)) *
      Math.sin(dLon / 2) * Math.sin(dLon / 2)
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
    return R * c
  }

  /**
   * Convert degrees to radians
   */
  private toRadians(degrees: number): number {
    return degrees * (Math.PI / 180)
  }

  /**
   * Select the canonical (best) sighting from a group of duplicates
   */
  private selectCanonicalSighting(sightings: NormalizedSighting[]): NormalizedSighting {
    // Sort by confidence score, then by completeness of data
    return sightings.sort((a, b) => {
      // Primary sort: overall confidence
      const confidenceDiff = b.confidence.overall - a.confidence.overall
      if (Math.abs(confidenceDiff) > 0.1) {
        return confidenceDiff
      }

      // Secondary sort: location confidence
      const locationDiff = b.confidence.location - a.confidence.location
      if (Math.abs(locationDiff) > 0.1) {
        return locationDiff
      }

      // Tertiary sort: description length (longer is usually better)
      const descDiff = b.description.length - a.description.length
      if (Math.abs(descDiff) > 10) {
        return descDiff
      }

      // Final sort: datetime precision (more specific is better)
      return a.datetime.getTime() - b.datetime.getTime()
    })[0]
  }

  /**
   * Calculate confidence score for a duplicate group
   */
  private calculateGroupConfidence(sightings: NormalizedSighting[]): number {
    const avgConfidence = sightings.reduce((sum, s) => sum + s.confidence.overall, 0) / sightings.length
    const consistencyScore = this.calculateConsistencyScore(sightings)

    return (avgConfidence * 0.7) + (consistencyScore * 0.3)
  }

  /**
   * Calculate consistency score for a group of sightings
   */
  private calculateConsistencyScore(sightings: NormalizedSighting[]): number {
    if (sightings.length <= 1) return 1

    // Check shape consistency
    const shapes = sightings.map(s => s.shape)
    const uniqueShapes = new Set(shapes)
    const shapeConsistency = 1 - ((uniqueShapes.size - 1) / shapes.length)

    // Check description similarity
    let descriptionSimilarity = 0
    for (let i = 0; i < sightings.length - 1; i++) {
      for (let j = i + 1; j < sightings.length; j++) {
        descriptionSimilarity += this.calculateTextSimilarity(
          sightings[i].description,
          sightings[j].description
        )
      }
    }
    const totalComparisons = (sightings.length * (sightings.length - 1)) / 2
    const avgDescriptionSimilarity = descriptionSimilarity / totalComparisons

    return (shapeConsistency * 0.4) + (avgDescriptionSimilarity * 0.6)
  }

  /**
   * Generate human-readable reason for duplicate detection
   */
  private generateDuplicateReason(
    sightings: NormalizedSighting[],
    thresholds: SimilarityThresholds
  ): string {
    const reasons: string[] = []

    // Time similarity
    const timeSpan = Math.max(...sightings.map(s => s.datetime.getTime())) -
                    Math.min(...sightings.map(s => s.datetime.getTime()))
    const hoursDiff = timeSpan / (1000 * 60 * 60)
    if (hoursDiff <= thresholds.time) {
      reasons.push(`within ${Math.round(hoursDiff)} hours`)
    }

    // Location similarity
    const sightingsWithCoords = sightings.filter(s => s.location?.coordinates)
    if (sightingsWithCoords.length >= 2) {
      let maxDistance = 0
      for (let i = 0; i < sightingsWithCoords.length - 1; i++) {
        for (let j = i + 1; j < sightingsWithCoords.length; j++) {
          const distance = this.calculateDistance(
            sightingsWithCoords[i].location!.coordinates!.latitude,
            sightingsWithCoords[i].location!.coordinates!.longitude,
            sightingsWithCoords[j].location!.coordinates!.latitude,
            sightingsWithCoords[j].location!.coordinates!.longitude
          )
          maxDistance = Math.max(maxDistance, distance)
        }
      }
      reasons.push(`within ${Math.round(maxDistance)}km`)
    }

    // Description similarity
    const avgDescriptionSimilarity = this.calculateAverageDescriptionSimilarity(sightings)
    if (avgDescriptionSimilarity > 0.7) {
      reasons.push('similar descriptions')
    }

    // Shape similarity
    const shapes = [...new Set(sightings.map(s => s.shape))]
    if (shapes.length === 1) {
      reasons.push(`same shape (${shapes[0]})`)
    }

    return reasons.join(', ') || 'multiple similar characteristics'
  }

  /**
   * Calculate average description similarity across a group
   */
  private calculateAverageDescriptionSimilarity(sightings: NormalizedSighting[]): number {
    if (sightings.length <= 1) return 1

    let totalSimilarity = 0
    let comparisons = 0

    for (let i = 0; i < sightings.length - 1; i++) {
      for (let j = i + 1; j < sightings.length; j++) {
        totalSimilarity += this.calculateTextSimilarity(
          sightings[i].description,
          sightings[j].description
        )
        comparisons++
      }
    }

    return comparisons > 0 ? totalSimilarity / comparisons : 0
  }

  /**
   * Find potential duplicates for a single sighting
   */
  public async findPotentialDuplicates(
    targetSighting: NormalizedSighting,
    existingSightings: NormalizedSighting[],
    thresholds?: Partial<SimilarityThresholds>
  ): Promise<NormalizedSighting[]> {
    const finalThresholds = { ...this.DEFAULT_THRESHOLDS, ...thresholds }
    const potentialDuplicates: NormalizedSighting[] = []

    for (const existing of existingSightings) {
      const similarity = this.calculateSimilarity(targetSighting, existing, finalThresholds)
      if (similarity.isDuplicate) {
        potentialDuplicates.push(existing)
      }
    }

    // Sort by similarity score (highest first)
    return potentialDuplicates.sort((a, b) => {
      const scoreA = this.calculateSimilarity(targetSighting, a, finalThresholds).score
      const scoreB = this.calculateSimilarity(targetSighting, b, finalThresholds).score
      return scoreB - scoreA
    })
  }

  /**
   * Generate duplicate detection report
   */
  public generateReport(result: DuplicateDetectionResult): {
    summary: string
    detailedAnalysis: any
    recommendations: string[]
  } {
    const duplicateRate = (result.duplicatesRemoved / result.originalCount) * 100

    const summary = `Processed ${result.originalCount} sightings, removed ${result.duplicatesRemoved} duplicates (${duplicateRate.toFixed(1)}% duplicate rate). Found ${result.duplicateGroups.length} duplicate groups.`

    const detailedAnalysis = {
      processingTime: `${result.statistics.processingTime}ms`,
      averageGroupSize: result.duplicateGroups.length > 0
        ? result.duplicateGroups.reduce((sum, group) => sum + group.sightings.length, 0) / result.duplicateGroups.length
        : 0,
      topDuplicateReasons: this.getTopDuplicateReasons(result.duplicateGroups),
      confidenceDistribution: this.getConfidenceDistribution(result.duplicateGroups)
    }

    const recommendations = this.generateRecommendations(result)

    return {
      summary,
      detailedAnalysis,
      recommendations
    }
  }

  /**
   * Get most common duplicate reasons
   */
  private getTopDuplicateReasons(groups: DuplicateGroup[]): string[] {
    const reasonCounts: Record<string, number> = {}

    groups.forEach(group => {
      reasonCounts[group.reason] = (reasonCounts[group.reason] || 0) + 1
    })

    return Object.entries(reasonCounts)
      .sort(([,a], [,b]) => b - a)
      .slice(0, 5)
      .map(([reason]) => reason)
  }

  /**
   * Get confidence distribution of duplicate groups
   */
  private getConfidenceDistribution(groups: DuplicateGroup[]): {
    high: number // > 0.8
    medium: number // 0.5 - 0.8
    low: number // < 0.5
  } {
    return groups.reduce((acc, group) => {
      if (group.confidence > 0.8) acc.high++
      else if (group.confidence >= 0.5) acc.medium++
      else acc.low++
      return acc
    }, { high: 0, medium: 0, low: 0 })
  }

  /**
   * Generate recommendations based on duplicate detection results
   */
  private generateRecommendations(result: DuplicateDetectionResult): string[] {
    const recommendations: string[] = []
    const duplicateRate = (result.duplicatesRemoved / result.originalCount) * 100

    if (duplicateRate > 20) {
      recommendations.push('Consider reviewing data quality - high duplicate rate detected')
    }

    if (result.statistics.processingTime > 5000) {
      recommendations.push('Consider optimizing batch sizes for better performance')
    }

    const avgConfidence = result.duplicateGroups.length > 0
      ? result.duplicateGroups.reduce((sum, group) => sum + group.confidence, 0) / result.duplicateGroups.length
      : 0

    if (avgConfidence < 0.6) {
      recommendations.push('Consider adjusting similarity thresholds for better duplicate detection')
    }

    if (recommendations.length === 0) {
      recommendations.push('Duplicate detection performed successfully with optimal parameters')
    }

    return recommendations
  }
}

// Export singleton instance
export const deduplicator = new Deduplicator()