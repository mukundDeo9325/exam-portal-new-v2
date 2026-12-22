import bcrypt from 'bcrypt';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { AppConfig } from '../src/config';
import { UserRole } from '../src/middleware/auth';
import { IUserRepository, ListUsersParams, UserRecord } from '../src/repositories/userRepository';
import { LoginThrottle } from '../src/services/loginThrottle';

class InMemoryUserRepository implements IUserRepository {
  private readonly users = new Map<string, UserRecord>();

  async findById(id: string): Promise<UserRecord | null> {
    return this.users.get(id) || null;
  }

  async findByEmail(email: string): Promise<UserRecord | null> {
    const lower = email.toLowerCase();
    for (const user of this.users.values()) {
      if (user.email === lower) return user;
    }
    return null;
  }

  async findByIds(ids: string[]): Promise<UserRecord[]> {
    return ids.map((id) => this.users.get(id)).filter((u): u is UserRecord => Boolean(u));
  }

  async countByRole(role: UserRole): Promise<number> {
    let count = 0;
    for (const user of this.users.values()) {
      if (user.role === role) count++;
    }
    return count;
  }

  async list(params: ListUsersParams): Promise<{ items: UserRecord[]; total: number }> {
    let items = Array.from(this.users.values());
    if (params.search) {
      const s = params.search.toLowerCase();
      items = items.filter((u) => u.name.toLowerCase().includes(s) || u.email.toLowerCase().includes(s));
    }
    if (params.role) items = items.filter((u) => u.role === params.role);
    if (typeof params.active === 'boolean') items = items.filter((u) => u.active === params.active);
    const total = items.length;
    const start = (params.page - 1) * params.pageSize;
    return { items: items.slice(start, start + params.pageSize), total };
  }

  async create(input: {
    id: string;
    name: string;
    email: string;
    passwordHash: string;
    role: UserRole;
    active: boolean;
    mustChangePassword: boolean;
  }): Promise<UserRecord> {
    const now = new Date().toISOString();
    const record: UserRecord = { ...input, email: input.email.toLowerCase(), createdAt: now, updatedAt: now };
    this.users.set(record.id, record);
    return record;
  }

  async update(
    id: string,
    patch: Partial<{ name: string; active: boolean; passwordHash: string; mustChangePassword: boolean }>
  ): Promise<UserRecord | null> {
    const existing = this.users.get(id);
    if (!existing) return null;
    const updated: UserRecord = { ...existing, ...patch, updatedAt: new Date().toISOString() };
    this.users.set(id, updated);
    return updated;
  }
}

const testConfig: AppConfig = {
  nodeEnv: 'test',
  port: 3001,
  dbHost: '127.0.0.1',
  dbPort: 3306,
  dbName: 'auth_db',
  dbUser: 'auth_user',
  dbPassword: '',
  dbSsl: false,
  jwtSecret: 'unit-test-jwt-secret-key',
  internalApiKey: 'unit-test-internal-key',
  cookieSecure: false,
  adminEmail: 'admin@college.edu',
  adminPassword: 'AdminPassword123!'
};

describe('auth-service', () => {
  let repo: InMemoryUserRepository;
  let app: ReturnType<typeof createApp>['app'];

  beforeEach(async () => {
    repo = new InMemoryUserRepository();
    const built = createApp({
      config: testConfig,
      userRepo: repo,
      checkReadiness: async () => true,
      throttle: new LoginThrottle(3, 60_000)
    });
    app = built.app;
    await built.authService.bootstrapAdmin();

    const studentHash = await bcrypt.hash('StudentPass123!', 10);
    await repo.create({
      id: 'student-1',
      name: 'Aarav',
      email: 'aarav@college.edu',
      passwordHash: studentHash,
      role: 'STUDENT',
      active: true,
      mustChangePassword: false
    });
  });

  it('requires X-Requested-With header on state-changing requests', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: 'admin@college.edu', password: 'AdminPassword123!' });
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('CSRF_HEADER_REQUIRED');
  });

  it('logs in admin, sets httpOnly cookie, and enforces role-based access', async () => {
    const adminLogin = await request(app)
      .post('/api/auth/login')
      .set('X-Requested-With', 'exam-portal')
      .send({ email: 'admin@college.edu', password: 'AdminPassword123!' });

    expect(adminLogin.status).toBe(200);
    expect(adminLogin.body.data.user.role).toBe('ADMIN');
    const adminCookie = adminLogin.headers['set-cookie'];
    expect(adminCookie[0]).toContain('HttpOnly');
    expect(adminCookie[0]).toContain('SameSite=Strict');

    const usersRes = await request(app).get('/api/users').set('Cookie', adminCookie);
    expect(usersRes.status).toBe(200);
    expect(usersRes.body.meta.total).toBe(2);

    const studentLogin = await request(app)
      .post('/api/auth/login')
      .set('X-Requested-With', 'exam-portal')
      .send({ email: 'aarav@college.edu', password: 'StudentPass123!' });
    const studentCookie = studentLogin.headers['set-cookie'];

    const forbidden = await request(app).get('/api/users').set('Cookie', studentCookie);
    expect(forbidden.status).toBe(403);
    expect(forbidden.body.error.code).toBe('FORBIDDEN');
  });

  it('throttles login per email without blocking another student on the same IP', async () => {
    for (let i = 0; i < 3; i++) {
      const fail = await request(app)
        .post('/api/auth/login')
        .set('X-Requested-With', 'exam-portal')
        .send({ email: 'aarav@college.edu', password: 'WrongPassword!' });
      expect(fail.status).toBe(401);
    }

    const blocked = await request(app)
      .post('/api/auth/login')
      .set('X-Requested-With', 'exam-portal')
      .send({ email: 'aarav@college.edu', password: 'StudentPass123!' });
    expect(blocked.status).toBe(429);

    const adminOk = await request(app)
      .post('/api/auth/login')
      .set('X-Requested-With', 'exam-portal')
      .send({ email: 'admin@college.edu', password: 'AdminPassword123!' });
    expect(adminOk.status).toBe(200);
  });

  it('blocks deactivated users and supports CSV import with mustChangePassword', async () => {
    const adminLogin = await request(app)
      .post('/api/auth/login')
      .set('X-Requested-With', 'exam-portal')
      .send({ email: 'admin@college.edu', password: 'AdminPassword123!' });
    const adminCookie = adminLogin.headers['set-cookie'];

    const deactivate = await request(app)
      .patch('/api/users/student-1')
      .set('Cookie', adminCookie)
      .set('X-Requested-With', 'exam-portal')
      .send({ active: false });
    expect(deactivate.status).toBe(200);

    const blockedLogin = await request(app)
      .post('/api/auth/login')
      .set('X-Requested-With', 'exam-portal')
      .send({ email: 'aarav@college.edu', password: 'StudentPass123!' });
    expect(blockedLogin.status).toBe(403);
    expect(blockedLogin.body.error.code).toBe('ACCOUNT_DISABLED');

    const csv = 'name,email,password\nDiya,diya@college.edu,Pass12345!\nBad,not-an-email,short\n';
    const importRes = await request(app)
      .post('/api/users/import')
      .set('Cookie', adminCookie)
      .set('X-Requested-With', 'exam-portal')
      .attach('file', Buffer.from(csv, 'utf8'), 'students.csv');
    expect(importRes.status).toBe(200);
    expect(importRes.body.data.created).toBe(1);
    expect(importRes.body.data.skipped).toBe(1);

    const diyaLogin = await request(app)
      .post('/api/auth/login')
      .set('X-Requested-With', 'exam-portal')
      .send({ email: 'diya@college.edu', password: 'Pass12345!' });
    expect(diyaLogin.status).toBe(200);
    expect(diyaLogin.body.data.user.mustChangePassword).toBe(true);
  });

  it('protects /internal/users with X-Internal-Key', async () => {
    const noKey = await request(app).get('/internal/users?ids=student-1');
    expect(noKey.status).toBe(401);

    const ok = await request(app)
      .get('/internal/users?ids=student-1')
      .set('X-Internal-Key', testConfig.internalApiKey);
    expect(ok.status).toBe(200);
    expect(ok.body.data).toHaveLength(1);
    expect(ok.body.data[0].email).toBe('aarav@college.edu');
  });
});
