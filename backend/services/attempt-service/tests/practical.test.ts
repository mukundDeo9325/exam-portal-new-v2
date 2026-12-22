import jwt from 'jsonwebtoken';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { loadConfig } from '../src/config';
import { IPracticalRepository, PracticalAssignment, PracticalConfig } from '../src/practical/practicalRepository';
import { buildVideoFileName } from '../src/practical/practicalService';
import { IVideoStorage, S3VideoStorage } from '../src/practical/videoStorage';

const config = loadConfig();
const NOW = new Date('2026-12-22T10:00:00Z');

function setup() {
  let now = NOW;
  const attempt = {
    id: 'a1', examId: 'e1', studentId: 's1', studentName: 'Rahul Kumar Sharma', studentEmail: 'r@x.in',
    status: 'IN_PROGRESS', deadlineAt: '2026-12-22T11:00:00Z', submittedAt: null as string | null
  };
  const configs = new Map<string, PracticalConfig>();
  const assignments = new Map<string, PracticalAssignment>();
  const objects = new Map<string, number>();
  const repo: IPracticalRepository = {
    getConfig: async (id) => configs.get(id) || null,
    saveConfig: async (c) => void configs.set(c.examId, c),
    getAssignment: async (id) => assignments.get(id) || null,
    createAssignment: async (a) => void (assignments.has(a.attemptId) || assignments.set(a.attemptId, { ...a, upload: null })),
    saveUpload: async (id, upload) => void assignments.set(id, { ...assignments.get(id)!, upload }),
    listAssignments: async (id) => [...assignments.values()].filter((a) => a.examId === id)
  };
  const storage: IVideoStorage = {
    createUpload: async (key) => ({ url: 'https://bucket.example', fields: { key } }),
    stat: async (key) => (objects.has(key) ? { size: objects.get(key)!, versionId: 'v1' } : null),
    createViewUrl: async (key) => `https://view.example/${key}`
  };
  const app = createApp({
    config,
    attemptRepo: { findById: async (id: string) => (id === 'a1' ? attempt : null) } as never,
    internalClient: {} as never,
    checkReadiness: async () => true,
    nowFn: () => now,
    practical: { repo, storage }
  });
  const cookie = (role: 'ADMIN' | 'STUDENT', sub: string) =>
    `token=${jwt.sign({ sub, role, name: 'N', email: 'n@x.in' }, config.jwtSecret)}`;
  const call = (method: 'get' | 'put' | 'post', path: string, who = cookie('STUDENT', 's1')) =>
    request(app)[method](`/api/attempts/practical${path}`).set('Cookie', who).set('X-Requested-With', 'exam-portal');
  return {
    attempt, objects, call, admin: cookie('ADMIN', 'adm'), other: cookie('STUDENT', 's2'),
    setNow: (iso: string) => (now = new Date(iso))
  };
}

const questions = ['Q-one', 'Q-two', 'Q-three', 'Q-four', 'Q-five'];
const file = { fileName: 'clip.MP4', fileSize: 1000 };

describe('practical video question', () => {
  let t: ReturnType<typeof setup>;
  beforeEach(() => {
    t = setup();
  });
  const enable = () => t.call('put', '/exams/e1', t.admin).send({ enabled: true, questions });

  it('names files firstname_surname', () => {
    expect(buildVideoFileName('Rahul Kumar Sharma', 'mp4')).toBe('Rahul_Sharma.mp4');
    expect(buildVideoFileName('Priya', 'mov')).toBe('Priya.mov');
    expect(buildVideoFileName('../../etc', 'mp4')).toBe('etc.mp4');
    expect(buildVideoFileName('राहुल शर्मा', 'mp4')).toBe('राहुल_शर्मा.mp4');
  });

  it('is off until the admin enables it', async () => {
    expect((await t.call('get', '/attempts/a1')).body.data).toEqual({ enabled: false });
  });

  it('keeps the same random question on reload', async () => {
    await enable();
    const first = (await t.call('get', '/attempts/a1')).body.data.questionText;
    expect(questions).toContain(first);
    for (let i = 0; i < 5; i++) {
      expect((await t.call('get', '/attempts/a1')).body.data.questionText).toBe(first);
    }
  });

  it('enforces roles, ownership, five questions, size and type', async () => {
    expect((await t.call('put', '/exams/e1').send({ enabled: true, questions })).status).toBe(403);
    expect((await t.call('put', '/exams/e1', t.admin).send({ enabled: true, questions: ['a'] })).status).toBe(422);
    await enable();
    expect((await t.call('get', '/attempts/a1', t.other)).status).toBe(403);
    await t.call('get', '/attempts/a1');
    const post = (body: object) => t.call('post', '/attempts/a1/upload-url').send(body);
    expect((await post({ ...file, fileSize: 300 * 1024 * 1024 + 1 })).status).toBe(422);
    expect((await post({ ...file, fileName: 'x.exe' })).status).toBe(422);
    expect((await post(file)).body.data.key).toMatch(/^practical\/e1\/s1\/[\w-]+\/Rahul_Sharma\.mp4$/);
  });

  it('records an upload only once it exists in storage, then lets the admin view it', async () => {
    await enable();
    await t.call('get', '/attempts/a1');
    const { key } = (await t.call('post', '/attempts/a1/upload-url').send(file)).body.data;
    const confirm = (k: string) => t.call('post', '/attempts/a1/confirm').send({ key: k });
    expect((await confirm(key)).status).toBe(422);
    expect((await confirm('practical/e1/s2/x/a.mp4')).status).toBe(403);
    t.objects.set(key, 1000);
    expect((await confirm(key)).body.data.upload.fileName).toBe('Rahul_Sharma.mp4');
    const list = (await t.call('get', '/exams/e1/submissions', t.admin)).body.data;
    expect(list[0].fileName).toBe('Rahul_Sharma.mp4');
    expect((await t.call('get', '/videos/a1', t.admin)).body.data.url).toContain(key);
    expect((await t.call('get', '/videos/a1')).status).toBe(403);
  });

  it('allows a short grace after time runs out, but not after an early submit', async () => {
    await enable();
    await t.call('get', '/attempts/a1');
    const { key } = (await t.call('post', '/attempts/a1/upload-url').send(file)).body.data;
    t.objects.set(key, 1000);
    const confirm = () => t.call('post', '/attempts/a1/confirm').send({ key });

    t.attempt.status = 'SUBMITTED';
    t.attempt.submittedAt = '2026-12-22T10:30:00Z';
    expect((await confirm()).status).toBe(409);

    t.attempt.submittedAt = '2026-12-22T11:00:00Z';
    t.setNow('2026-12-22T11:01:00Z');
    expect((await confirm()).status).toBe(200);
    t.setNow('2026-12-22T11:03:00Z');
    expect((await confirm()).status).toBe(409);
  });

  it('signs an S3 policy that caps the size at 300 MB', async () => {
    process.env.AWS_ACCESS_KEY_ID = 'test';
    process.env.AWS_SECRET_ACCESS_KEY = 'test';
    const signed = await new S3VideoStorage('my-bucket', 'ap-south-1').createUpload('practical/k.mp4', 'video/mp4');
    const policy = JSON.parse(Buffer.from(signed.fields.Policy, 'base64').toString());
    expect(signed.url).toBe('https://my-bucket.s3.ap-south-1.amazonaws.com/');
    expect(policy.conditions).toContainEqual(['content-length-range', 1, 314572800]);
  });
});
