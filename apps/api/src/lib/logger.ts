import pino from 'pino'

const isDevelopment = process.env.NODE_ENV === 'development'

export const logger = pino({
  level: process.env.LOG_LEVEL || 'info',
  transport: isDevelopment ? {
    target: 'pino-pretty',
    options: {
      colorize: true,
      translateTime: 'HH:MM:ss Z',
      ignore: 'pid,hostname'
    }
  } : undefined,
  base: {
    pid: process.pid,
    hostname: undefined,
    service: 'ufo-sightings-api'
  },
  timestamp: pino.stdTimeFunctions.isoTime
})

// Request logging middleware helper
export const createRequestLogger = () => {
  return logger.child({ component: 'http' })
}

// Service logging helpers
export const createServiceLogger = (service: string) => {
  return logger.child({ service })
}

// Error logging helper
export const logError = (error: Error, context?: Record<string, any>) => {
  logger.error({
    error: {
      name: error.name,
      message: error.message,
      stack: error.stack
    },
    ...context
  }, 'Unhandled error occurred')
}