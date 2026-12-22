export interface AppConfig {
  nodeEnv: string;
  port: number;
  dbHost: string;
  dbPort: number;
  dbName: string;
  dbUser: string;
  dbPassword: string;
  dbSsl: boolean;
  jwtSecret: string;
  internalApiKey: string;
  cookieSecure: boolean;
  adminEmail: string;
  adminPassword: string;
}

export function loadConfig(): AppConfig {
  const nodeEnv = process.env.NODE_ENV || 'development';
  const jwtSecret = process.env.JWT_SECRET || '';
  const internalApiKey = process.env.INTERNAL_API_KEY || '';

  if (nodeEnv !== 'test') {
    if (!jwtSecret) {
      throw new Error('JWT_SECRET environment variable is required');
    }
    if (!internalApiKey) {
      throw new Error('INTERNAL_API_KEY environment variable is required');
    }
  }

  return {
    nodeEnv,
    port: Number(process.env.PORT || 3001),
    dbHost: process.env.DB_HOST || '127.0.0.1',
    dbPort: Number(process.env.DB_PORT || 3306),
    dbName: process.env.DB_NAME || 'auth_db',
    dbUser: process.env.DB_USER || 'auth_user',
    dbPassword: process.env.DB_PASSWORD || '',
    dbSsl: process.env.DB_SSL === 'true',
    jwtSecret: jwtSecret || 'test-jwt-secret-only',
    internalApiKey: internalApiKey || 'test-internal-key-only',
    cookieSecure: process.env.COOKIE_SECURE === 'true',
    adminEmail: (process.env.ADMIN_EMAIL || '').trim().toLowerCase(),
    adminPassword: process.env.ADMIN_PASSWORD || ''
  };
}
