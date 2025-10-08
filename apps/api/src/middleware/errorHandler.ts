import { Request, Response, NextFunction } from 'express'
import { logger, logError } from '../lib/logger'
import type { ApiError } from '../types'

export interface CustomError extends Error {
  statusCode?: number
  details?: any
}

export const errorHandler = (
  error: CustomError,
  req: Request,
  res: Response,
  next: NextFunction
) => {
  // Log the error
  logError(error, {
    method: req.method,
    url: req.url,
    ip: req.ip,
    userAgent: req.get('User-Agent')
  })

  // Determine status code
  const statusCode = error.statusCode || error.name === 'ValidationError' ? 400 : 500

  // Prepare error response
  const errorResponse: ApiError = {
    error: error.name || 'InternalServerError',
    message: error.message || 'Internal server error',
    details: error.details,
    timestamp: new Date().toISOString()
  }

  // Send error response
  res.status(statusCode).json(errorResponse)
}

export const notFoundHandler = (req: Request, res: Response) => {
  const error: ApiError = {
    error: 'NotFound',
    message: `Route ${req.method} ${req.path} not found`,
    timestamp: new Date().toISOString()
  }

  res.status(404).json(error)
}

export const asyncHandler = (fn: Function) => {
  return (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req, res, next)).catch(next)
  }
}