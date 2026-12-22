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
  attemptServiceUrl: string;
  examServiceUrl: string;
  awsRegion: string;
  s3Bucket: string;
  snsTopicArn: string;
}

export function loadConfig(): AppConfig {
  const nodeEnv = process.env.NODE_ENV || 'development';
  const jwtSecret = process.env.JWT_SECRET || '';
  const internalApiKey = process.env.INTERNAL_API_KEY || '';

  if (nodeEnv !== 'test') {
    if (!jwtSecret) throw new Error('JWT_SECRET environment variable is required');
    if (!internalApiKey) throw new Error('INTERNAL_API_KEY environment variable is required');
  }

  return {
    nodeEnv,
    port: Number(process.env.PORT || 3004),
    dbHost: process.env.DB_HOST || '127.0.0.1',
    dbPort: Number(process.env.DB_PORT || 3306),
    dbName: process.env.DB_NAME || 'result_db',
    dbUser: process.env.DB_USER || 'result_user',
    dbPassword: process.env.DB_PASSWORD || '',
    dbSsl: process.env.DB_SSL === 'true',
    jwtSecret: jwtSecret || 'test-jwt-secret-only',
    internalApiKey: internalApiKey || 'test-internal-key-only',
    attemptServiceUrl: process.env.ATTEMPT_SERVICE_URL || 'http://attempt-service:3003',
    examServiceUrl: process.env.EXAM_SERVICE_URL || 'http://exam-service:3002',
    awsRegion: process.env.AWS_REGION || 'ap-south-1',
    s3Bucket: (process.env.S3_BUCKET || '').trim(),
    snsTopicArn: (process.env.SNS_TOPIC_ARN || '').trim()
  };
}
