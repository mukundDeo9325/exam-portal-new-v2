import pino from 'pino';

export const logger = pino({
  name: 'exam-service',
  level: process.env.LOG_LEVEL || (process.env.NODE_ENV === 'test' ? 'silent' : 'info'),
  timestamp: pino.stdTimeFunctions.isoTime
});
