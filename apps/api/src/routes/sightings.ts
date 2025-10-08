import { Router } from 'express'
import { SightingsService } from '../lib/supabase'
import { validateBody, validateQuery, validateParams } from '../middleware/validation'
import { asyncHandler } from '../middleware/errorHandler'
import {
  CreateSightingSchema,
  UpdateSightingSchema,
  GetSightingsSchema
} from '../types'
import { z } from 'zod'
import { createServiceLogger } from '../lib/logger'

const router = Router()
const logger = createServiceLogger('sightings')

// GET /api/sightings - Get sightings with pagination and filtering
router.get('/', validateQuery(GetSightingsSchema), asyncHandler(async (req, res) => {
  const startTime = Date.now()

  logger.info('Fetching sightings', {
    query: req.query,
    ip: req.ip
  })

  const result = await SightingsService.getSightings(req.query as any)

  const duration = Date.now() - startTime
  logger.info('Sightings fetched successfully', {
    count: result.data.length,
    total: result.pagination.total,
    page: result.pagination.page,
    duration: `${duration}ms`
  })

  res.json(result)
}))

// GET /api/sightings/:id - Get single sighting by ID
router.get('/:id',
  validateParams(z.object({
    id: z.string().uuid()
  })),
  asyncHandler(async (req, res) => {
    const { id } = req.params

    logger.info('Fetching sighting by ID', { id, ip: req.ip })

    const sighting = await SightingsService.getSightingById(id)

    if (!sighting) {
      return res.status(404).json({
        error: 'NotFound',
        message: 'Sighting not found',
        timestamp: new Date().toISOString()
      })
    }

    logger.info('Sighting fetched successfully', { id, tier: sighting.tier })
    res.json(sighting)
  })
)

// POST /api/sightings - Create new sighting
router.post('/',
  validateBody(CreateSightingSchema),
  asyncHandler(async (req, res) => {
    const startTime = Date.now()

    logger.info('Creating new sighting', {
      shape: req.body.shape,
      ip: req.ip,
      userAgent: req.get('User-Agent')
    })

    const sighting = await SightingsService.createSighting(req.body)

    const duration = Date.now() - startTime
    logger.info('Sighting created successfully', {
      id: sighting.id,
      shape: sighting.shape,
      tier: sighting.tier,
      duration: `${duration}ms`
    })

    res.status(201).json(sighting)
  })
)

// PATCH /api/sightings/:id - Update sighting (admin only)
router.patch('/:id',
  validateParams(z.object({
    id: z.string().uuid()
  })),
  validateBody(UpdateSightingSchema),
  asyncHandler(async (req, res) => {
    const { id } = req.params
    const updates = req.body

    logger.info('Updating sighting', {
      id,
      updates,
      ip: req.ip,
      userAgent: req.get('User-Agent')
    })

    const sighting = await SightingsService.updateSighting(id, updates)

    logger.info('Sighting updated successfully', {
      id,
      updates,
      newTier: sighting.tier,
      newStatus: sighting.review_status
    })

    res.json(sighting)
  })
)

// DELETE /api/sightings/:id - Delete sighting (admin only)
router.delete('/:id',
  validateParams(z.object({
    id: z.string().uuid()
  })),
  asyncHandler(async (req, res) => {
    const { id } = req.params

    logger.info('Deleting sighting', { id, ip: req.ip })

    await SightingsService.deleteSighting(id)

    logger.info('Sighting deleted successfully', { id })

    res.status(204).send()
  })
)

export default router