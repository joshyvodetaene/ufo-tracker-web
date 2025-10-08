import { logger } from '../../lib/logger'
import { NormalizedSighting } from './Normalizer'

export interface ValidationError {
  field: string
  code: string
  message: string
  severity: 'error' | 'warning' | 'info'
  value?: any
}

export interface ValidationResult {
  isValid: boolean
  score: number // 0-100 validation score
  errors: ValidationError[]
  warnings: ValidationError[]
  info: ValidationError[]
  summary: {
    totalIssues: number
    criticalIssues: number
    warnings: number
    infoMessages: number
  }
  recommendations: string[]
}

export interface ValidationRule {
  name: string
  field: string
  validator: (value: any, sighting?: NormalizedSighting) => ValidationError | null
  required: boolean
  weight: number // How much this rule affects the overall score
}

export interface ValidationConfig {
  strictMode: boolean
  minDescriptionLength: number
  maxDescriptionLength: number
  requireLocation: boolean
  requireCoordinates: boolean
  allowFutureDates: boolean
  minConfidenceScore: number
  allowedShapes: string[]
  maxDurationHours: number
  blockedDomains: string[]
  suspiciousKeywords: string[]
}

export class Validator {
  private readonly DEFAULT_CONFIG: ValidationConfig = {
    strictMode: false,
    minDescriptionLength: 50,
    maxDescriptionLength: 5000,
    requireLocation: false,
    requireCoordinates: false,
    allowFutureDates: false,
    minConfidenceScore: 0.2,
    allowedShapes: ['disc', 'sphere', 'triangle', 'cigar', 'chevron', 'formation', 'light', 'other'],
    maxDurationHours: 24,
    blockedDomains: [],
    suspiciousKeywords: [
      'hoax', 'fake', 'prank', 'joke', 'movie', 'film', 'cgi', 'animation',
      'dream', 'hallucination', 'drugs', 'alcohol', 'medication'
    ]
  }

  private readonly VALIDATION_RULES: ValidationRule[] = [
    // Datetime validation
    {
      name: 'datetime_not_future',
      field: 'datetime',
      validator: (value: Date) => {
        if (value > new Date()) {
          return {
            field: 'datetime',
            code: 'FUTURE_DATE',
            message: 'Sighting date cannot be in the future',
            severity: 'error',
            value: value
          }
        }
        return null
      },
      required: true,
      weight: 15
    },

    // Description validation
    {
      name: 'description_length',
      field: 'description',
      validator: (value: string, sighting?: NormalizedSighting) => {
        const config = sighting?._validationConfig || this.DEFAULT_CONFIG
        if (!value || value.trim().length === 0) {
          return {
            field: 'description',
            code: 'MISSING_DESCRIPTION',
            message: 'Description is required',
            severity: 'error',
            value: value
          }
        }
        if (value.trim().length < config.minDescriptionLength) {
          return {
            field: 'description',
            code: 'DESCRIPTION_TOO_SHORT',
            message: `Description must be at least ${config.minDescriptionLength} characters`,
            severity: 'error',
            value: value
          }
        }
        if (value.trim().length > config.maxDescriptionLength) {
          return {
            field: 'description',
            code: 'DESCRIPTION_TOO_LONG',
            message: `Description cannot exceed ${config.maxDescriptionLength} characters`,
            severity: 'warning',
            value: value
          }
        }
        return null
      },
      required: true,
      weight: 20
    },

    // Description content validation
    {
      name: 'description_content',
      field: 'description',
      validator: (value: string, sighting?: NormalizedSighting) => {
        const config = sighting?._validationConfig || this.DEFAULT_CONFIG
        const lowercaseValue = value.toLowerCase()

        // Check for suspicious keywords
        for (const keyword of config.suspiciousKeywords) {
          if (lowercaseValue.includes(keyword)) {
            return {
              field: 'description',
              code: 'SUSPICIOUS_CONTENT',
              message: `Description contains potentially suspicious content: "${keyword}"`,
              severity: 'warning',
              value: value
            }
          }
        }

        // Check for gibberish (high percentage of special characters or repeated characters)
        const specialCharRatio = (value.match(/[^a-zA-Z0-9\s]/g) || []).length / value.length
        if (specialCharRatio > 0.3) {
          return {
            field: 'description',
            code: 'EXCESSIVE_SPECIAL_CHARS',
            message: 'Description contains too many special characters',
            severity: 'warning',
            value: value
          }
        }

        // Check for repeated characters
        const repeatedPattern = value.match(/(.)\1{4,}/g)
        if (repeatedPattern) {
          return {
            field: 'description',
            code: 'REPEATED_CHARACTERS',
            message: 'Description contains repeated character patterns',
            severity: 'warning',
            value: value
          }
        }

        return null
      },
      required: true,
      weight: 15
    },

    // Location validation
    {
      name: 'location_required',
      field: 'location',
      validator: (value: any, sighting?: NormalizedSighting) => {
        const config = sighting?._validationConfig || this.DEFAULT_CONFIG
        if (config.requireLocation && !value) {
          return {
            field: 'location',
            code: 'MISSING_LOCATION',
            message: 'Location is required',
            severity: 'error',
            value: value
          }
        }
        return null
      },
      required: false,
      weight: 10
    },

    // Coordinates validation
    {
      name: 'coordinates_valid',
      field: 'location.coordinates',
      validator: (value: any, sighting?: NormalizedSighting) => {
        const config = sighting?._validationConfig || this.DEFAULT_CONFIG
        if (!value) return null

        if (config.requireCoordinates) {
          return {
            field: 'location.coordinates',
            code: 'MISSING_COORDINATES',
            message: 'GPS coordinates are required',
            severity: 'error',
            value: value
          }
        }

        const { latitude, longitude } = value
        if (typeof latitude !== 'number' || typeof longitude !== 'number') {
          return {
            field: 'location.coordinates',
            code: 'INVALID_COORDINATE_TYPE',
            message: 'Coordinates must be numbers',
            severity: 'error',
            value: value
          }
        }

        if (latitude < -90 || latitude > 90) {
          return {
            field: 'location.coordinates',
            code: 'INVALID_LATITUDE',
            message: 'Latitude must be between -90 and 90',
            severity: 'error',
            value: value
          }
        }

        if (longitude < -180 || longitude > 180) {
          return {
            field: 'location.coordinates',
            code: 'INVALID_LONGITUDE',
            message: 'Longitude must be between -180 and 180',
            severity: 'error',
            value: value
          }
        }

        // Check for obviously invalid coordinates (like 0,0 in the ocean)
        if (Math.abs(latitude) < 0.01 && Math.abs(longitude) < 0.01) {
          return {
            field: 'location.coordinates',
            code: 'NULL_ISLAND_COORDINATES',
            message: 'Coordinates appear to be invalid (near 0,0)',
            severity: 'warning',
            value: value
          }
        }

        return null
      },
      required: false,
      weight: 10
    },

    // Shape validation
    {
      name: 'shape_valid',
      field: 'shape',
      validator: (value: string, sighting?: NormalizedSighting) => {
        const config = sighting?._validationConfig || this.DEFAULT_CONFIG
        if (!value) {
          return {
            field: 'shape',
            code: 'MISSING_SHAPE',
            message: 'Shape is required',
            severity: 'error',
            value: value
          }
        }

        if (!config.allowedShapes.includes(value)) {
          return {
            field: 'shape',
            code: 'INVALID_SHAPE',
            message: `Shape "${value}" is not in the allowed list`,
            severity: 'warning',
            value: value
          }
        }

        return null
      },
      required: true,
      weight: 5
    },

    // Duration validation
    {
      name: 'duration_reasonable',
      field: 'duration',
      validator: (value: any, sighting?: NormalizedSighting) => {
        const config = sighting?._validationConfig || this.DEFAULT_CONFIG
        if (!value || !value.value || !value.unit) return null

        // Convert to hours for comparison
        let hours = value.value
        if (value.unit === 'seconds') hours = value.value / 3600
        else if (value.unit === 'minutes') hours = value.value / 60

        if (hours > config.maxDurationHours) {
          return {
            field: 'duration',
            code: 'EXCESSIVE_DURATION',
            message: `Duration of ${hours.toFixed(1)} hours seems unusually long`,
            severity: 'warning',
            value: value
          }
        }

        if (hours === 0) {
          return {
            field: 'duration',
            code: 'ZERO_DURATION',
            message: 'Duration of 0 seconds may indicate an instant event',
            severity: 'info',
            value: value
          }
        }

        return null
      },
      required: false,
      weight: 5
    },

    // Confidence validation
    {
      name: 'confidence_minimum',
      field: 'confidence',
      validator: (value: any, sighting?: NormalizedSighting) => {
        const config = sighting?._validationConfig || this.DEFAULT_CONFIG
        if (!value || typeof value.overall !== 'number') return null

        if (value.overall < config.minConfidenceScore) {
          return {
            field: 'confidence',
            code: 'LOW_CONFIDENCE',
            message: `Confidence score ${value.overall} is below minimum threshold ${config.minConfidenceScore}`,
            severity: 'warning',
            value: value
          }
        }

        return null
      },
      required: false,
      weight: 10
    },

    // Email validation
    {
      name: 'email_format',
      field: 'contactEmail',
      validator: (value: string) => {
        if (!value) return null

        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
        if (!emailRegex.test(value)) {
          return {
            field: 'contactEmail',
            code: 'INVALID_EMAIL_FORMAT',
            message: 'Email address format is invalid',
            severity: 'warning',
            value: value
          }
        }

        // Check for blocked domains
        const domain = value.split('@')[1]?.toLowerCase()
        const blockedDomains = ['tempmail.org', '10minutemail.com', 'guerrillamail.com'] // Add more as needed
        if (blockedDomains.some(blocked => domain?.includes(blocked))) {
          return {
            field: 'contactEmail',
            code: 'BLOCKED_EMAIL_DOMAIN',
            message: 'Email domain is associated with temporary email services',
            severity: 'warning',
            value: value
          }
        }

        return null
      },
      required: false,
      weight: 5
    },

    // Media validation
    {
      name: 'media_urls_valid',
      field: 'media',
      validator: (value: string[]) => {
        if (!value || !Array.isArray(value) || value.length === 0) return null

        for (const url of value) {
          try {
            new URL(url)
          } catch {
            return {
              field: 'media',
              code: 'INVALID_MEDIA_URL',
              message: `Invalid media URL: ${url}`,
              severity: 'error',
              value: url
            }
          }
        }

        return null
      },
      required: false,
      weight: 5
    }
  ]

  /**
   * Validate a normalized sighting
   */
  public validateSighting(
    sighting: NormalizedSighting,
    config?: Partial<ValidationConfig>
  ): ValidationResult {
    const validationConfig = { ...this.DEFAULT_CONFIG, ...config }

    // Attach config to sighting for use in validators
    ;(sighting as any)._validationConfig = validationConfig

    logger.debug('Starting sighting validation', {
      shape: sighting.shape,
      hasLocation: !!sighting.location,
      strictMode: validationConfig.strictMode
    })

    const errors: ValidationError[] = []
    const warnings: ValidationError[] = []
    const info: ValidationError[] = []
    const recommendations: string[] = []

    // Run validation rules
    for (const rule of this.VALIDATION_RULES) {
      try {
        const value = this.getFieldValue(sighting, rule.field)

        // Skip validation if field is not required and value is empty/null
        if (!rule.required && (value === undefined || value === null || value === '')) {
          continue
        }

        const error = rule.validator(value, sighting)
        if (error) {
          switch (error.severity) {
            case 'error':
              errors.push(error)
              break
            case 'warning':
              warnings.push(error)
              break
            case 'info':
              info.push(error)
              break
          }
        }
      } catch (err) {
        logger.error('Validation rule failed', {
          rule: rule.name,
          field: rule.field,
          error: err instanceof Error ? err.message : 'Unknown error'
        })

        // Add error for validation rule failure
        errors.push({
          field: rule.field,
          code: 'VALIDATION_RULE_ERROR',
          message: 'Validation rule failed to execute',
          severity: 'error',
          value: err instanceof Error ? err.message : 'Unknown error'
        })
      }
    }

    // Calculate validation score
    const score = this.calculateValidationScore(errors, warnings, this.VALIDATION_RULES)

    // Generate recommendations
    if (errors.length > 0) {
      recommendations.push('Address all validation errors before submission')
    }

    if (warnings.length > 0) {
      recommendations.push('Review warnings to improve data quality')
    }

    if (score < 50 && errors.length === 0) {
      recommendations.push('Consider adding more details to improve validation score')
    }

    // In strict mode, warnings are treated as errors
    if (validationConfig.strictMode) {
      errors.push(...warnings)
      warnings.length = 0
    }

    const result: ValidationResult = {
      isValid: errors.length === 0,
      score,
      errors,
      warnings,
      info,
      summary: {
        totalIssues: errors.length + warnings.length + info.length,
        criticalIssues: errors.length,
        warnings: warnings.length,
        infoMessages: info.length
      },
      recommendations
    }

    logger.debug('Sighting validation completed', {
      isValid: result.isValid,
      score: result.score,
      errors: result.errors.length,
      warnings: result.warnings.length
    })

    return result
  }

  /**
   * Get field value from sighting using dot notation
   */
  private getFieldValue(sighting: NormalizedSighting, field: string): any {
    const parts = field.split('.')
    let value: any = sighting

    for (const part of parts) {
      if (value && typeof value === 'object' && part in value) {
        value = value[part]
      } else {
        return undefined
      }
    }

    return value
  }

  /**
   * Calculate validation score (0-100)
   */
  private calculateValidationScore(
    errors: ValidationError[],
    warnings: ValidationError[],
    rules: ValidationRule[]
  ): number {
    const totalWeight = rules.reduce((sum, rule) => sum + rule.weight, 0)

    let deductedWeight = 0
    const errorFields = new Set(errors.map(e => e.field))
    const warningFields = new Set(warnings.map(w => w.field))

    for (const rule of rules) {
      if (errorFields.has(rule.field)) {
        deductedWeight += rule.weight
      } else if (warningFields.has(rule.field)) {
        deductedWeight += rule.weight * 0.5 // Warnings count as half penalty
      }
    }

    const score = Math.max(0, 100 - (deductedWeight / totalWeight) * 100)
    return Math.round(score * 10) / 10 // Round to 1 decimal place
  }

  /**
   * Validate multiple sightings
   */
  public validateBatch(
    sightings: NormalizedSighting[],
    config?: Partial<ValidationConfig>
  ): ValidationResult[] {
    return sightings.map(sighting => this.validateSighting(sighting, config))
  }

  /**
   * Get validation statistics for a batch
   */
  public getBatchStatistics(results: ValidationResult[]): {
    total: number
    valid: number
    invalid: number
    averageScore: number
    scoreDistribution: {
      excellent: number  // 90-100
      good: number       // 70-89
      fair: number       // 50-69
      poor: number       // 0-49
    }
    commonErrors: { code: string; count: number; message: string }[]
    commonWarnings: { code: string; count: number; message: string }[]
  } {
    const total = results.length
    const valid = results.filter(r => r.isValid).length
    const invalid = total - valid
    const averageScore = results.reduce((sum, r) => sum + r.score, 0) / total

    const scoreDistribution = {
      excellent: results.filter(r => r.score >= 90).length,
      good: results.filter(r => r.score >= 70 && r.score < 90).length,
      fair: results.filter(r => r.score >= 50 && r.score < 70).length,
      poor: results.filter(r => r.score < 50).length
    }

    // Count common errors
    const errorCounts: Record<string, { count: number; message: string }> = {}
    results.forEach(result => {
      result.errors.forEach(error => {
        if (!errorCounts[error.code]) {
          errorCounts[error.code] = { count: 0, message: error.message }
        }
        errorCounts[error.code].count++
      })
    })

    const commonErrors = Object.entries(errorCounts)
      .map(([code, data]) => ({ code, ...data }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 10)

    // Count common warnings
    const warningCounts: Record<string, { count: number; message: string }> = {}
    results.forEach(result => {
      result.warnings.forEach(warning => {
        if (!warningCounts[warning.code]) {
          warningCounts[warning.code] = { count: 0, message: warning.message }
        }
        warningCounts[warning.code].count++
      })
    })

    const commonWarnings = Object.entries(warningCounts)
      .map(([code, data]) => ({ code, ...data }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 10)

    return {
      total,
      valid,
      invalid,
      averageScore: Math.round(averageScore * 10) / 10,
      scoreDistribution,
      commonErrors,
      commonWarnings
    }
  }

  /**
   * Auto-fix common validation issues
   */
  public autoFixSighting(
    sighting: NormalizedSighting,
    config?: Partial<ValidationConfig>
  ): { fixedSighting: NormalizedSighting; fixesApplied: string[] } {
    const fixesApplied: string[] = []
    const fixedSighting = { ...sighting }

    try {
      // Fix description length
      const validationResult = this.validateSighting(sighting, config)
      const tooLongError = validationResult.errors.find(e => e.code === 'DESCRIPTION_TOO_LONG')
      if (tooLongError) {
        const maxLength = (sighting as any)._validationConfig?.maxDescriptionLength || this.DEFAULT_CONFIG.maxDescriptionLength
        fixedSighting.description = fixedSighting.description.substring(0, maxLength)
        fixesApplied.push('Truncated description to maximum length')
      }

      // Fix shape if not in allowed list
      const shapeError = validationResult.warnings.find(e => e.code === 'INVALID_SHAPE')
      if (shapeError) {
        fixedSighting.shape = 'other'
        fixesApplied.push('Changed shape to "other" (not in allowed list)')
      }

      // Fix duration if excessive
      const durationError = validationResult.warnings.find(e => e.code === 'EXCESSIVE_DURATION')
      if (durationError && fixedSighting.duration) {
        // Cap at 24 hours
        if (fixedSighting.duration.unit === 'hours' && fixedSighting.duration.value > 24) {
          fixedSighting.duration.value = 24
          fixesApplied.push('Capped duration at maximum allowed value')
        }
      }

      // Remove invalid media URLs
      const mediaError = validationResult.errors.find(e => e.code === 'INVALID_MEDIA_URL')
      if (mediaError && fixedSighting.media) {
        fixedSighting.media = fixedSighting.media.filter(url => {
          try {
            new URL(url)
            return true
          } catch {
            return false
          }
        })
        fixesApplied.push('Removed invalid media URLs')
      }

      logger.info('Auto-fix applied to sighting', { fixesApplied: fixesApplied.length })

      return { fixedSighting, fixesApplied }

    } catch (error) {
      logger.error('Auto-fix failed', {
        error: error instanceof Error ? error.message : 'Unknown error'
      })
      return { fixedSighting: sighting, fixesApplied }
    }
  }

  /**
   * Check if a sighting is likely spam
   */
  public isSpam(sighting: NormalizedSighting): {
    isSpam: boolean
    score: number
    reasons: string[]
  } {
    const reasons: string[] = []
    let spamScore = 0

    // Check description for spam indicators
    const description = sighting.description.toLowerCase()

    // Multiple suspicious keywords
    const suspiciousCount = this.DEFAULT_CONFIG.suspiciousKeywords.filter(keyword =>
      description.includes(keyword)
    ).length

    if (suspiciousCount >= 3) {
      spamScore += 30
      reasons.push('Multiple suspicious keywords in description')
    } else if (suspiciousCount >= 2) {
      spamScore += 15
      reasons.push('Suspicious keywords in description')
    }

    // Check for excessive capitalization
    const uppercaseRatio = (sighting.description.match(/[A-Z]/g) || []).length / sighting.description.length
    if (uppercaseRatio > 0.5) {
      spamScore += 20
      reasons.push('Excessive capitalization in description')
    }

    // Check for very short description
    if (sighting.description.length < 20) {
      spamScore += 25
      reasons.push('Extremely short description')
    }

    // Check for repeated characters
    if (/(.)\1{5,}/.test(sighting.description)) {
      spamScore += 20
      reasons.push('Repeated character patterns')
    }

    // Check for gibberish (high special character ratio)
    const specialCharRatio = (sighting.description.match(/[^a-zA-Z0-9\s]/g) || []).length / sighting.description.length
    if (specialCharRatio > 0.4) {
      spamScore += 15
      reasons.push('High ratio of special characters')
    }

    // Check for suspicious contact info
    if (sighting.contactEmail) {
      const domain = sighting.contactEmail.split('@')[1]?.toLowerCase()
      const tempEmailDomains = ['tempmail.org', '10minutemail.com', 'guerrillamail.com', 'mailinator.com']
      if (tempEmailDomains.some(temp => domain?.includes(temp))) {
        spamScore += 30
        reasons.push('Uses temporary email service')
      }
    }

    const isSpam = spamScore >= 50

    return {
      isSpam,
      score: Math.min(spamScore, 100),
      reasons
    }
  }
}

// Export singleton instance
export const validator = new Validator()