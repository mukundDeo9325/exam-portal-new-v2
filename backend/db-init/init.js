import mysql from 'mysql2/promise';

const requiredEnv = [
  'DB_HOST',
  'DB_ADMIN_USER',
  'DB_ADMIN_PASSWORD',
  'AUTH_DB_PASSWORD',
  'EXAM_DB_PASSWORD',
  'ATTEMPT_DB_PASSWORD',
  'RESULT_DB_PASSWORD'
];

for (const key of requiredEnv) {
  if (!process.env[key]) {
    console.error(JSON.stringify({ level: 'error', msg: `Missing required environment variable: ${key}` }));
    process.exit(1);
  }
}

const config = {
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_ADMIN_USER,
  password: process.env.DB_ADMIN_PASSWORD,
  ssl: process.env.DB_SSL === 'true' ? { rejectUnauthorized: false } : undefined
};

const targets = [
  { db: 'auth_db', user: 'auth_user', password: process.env.AUTH_DB_PASSWORD },
  { db: 'exam_db', user: 'exam_user', password: process.env.EXAM_DB_PASSWORD },
  { db: 'attempt_db', user: 'attempt_user', password: process.env.ATTEMPT_DB_PASSWORD },
  { db: 'result_db', user: 'result_user', password: process.env.RESULT_DB_PASSWORD }
];

async function connectWithRetry(maxAttempts = 30, delayMs = 2000) {
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const conn = await mysql.createConnection(config);
      await conn.ping();
      console.log(JSON.stringify({ level: 'info', msg: 'Connected to MySQL admin', attempt }));
      return conn;
    } catch (err) {
      console.warn(
        JSON.stringify({
          level: 'warn',
          msg: 'Waiting for MySQL to become reachable',
          attempt,
          error: err.message
        })
      );
      if (attempt === maxAttempts) {
        throw err;
      }
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
  throw new Error('Failed to connect to MySQL');
}

async function run() {
  const conn = await connectWithRetry();
  try {
    for (const target of targets) {
      await conn.query(
        `CREATE DATABASE IF NOT EXISTS \`${target.db}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`
      );
      await conn.query(`CREATE USER IF NOT EXISTS ?@'%' IDENTIFIED BY ?`, [target.user, target.password]);
      await conn.query(`ALTER USER ?@'%' IDENTIFIED BY ?`, [target.user, target.password]);
      await conn.query(`REVOKE ALL PRIVILEGES, GRANT OPTION FROM ?@'%'`, [target.user]).catch(() => {});
      await conn.query(`GRANT ALL PRIVILEGES ON \`${target.db}\`.* TO ?@'%'`, [target.user]);
      console.log(
        JSON.stringify({
          level: 'info',
          msg: 'Initialized database and user',
          database: target.db,
          user: target.user
        })
      );
    }
    await conn.query('FLUSH PRIVILEGES');
    console.log(JSON.stringify({ level: 'info', msg: 'db-init completed successfully' }));
  } finally {
    await conn.end();
  }
}

run().catch((err) => {
  console.error(JSON.stringify({ level: 'error', msg: 'db-init failed', error: err.message }));
  process.exit(1);
});
