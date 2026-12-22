# Online MCQ Exam Portal — Backend (`/backend`)

## Structure
- `db-init/` — One-shot MySQL 8.4 initializer creating `auth_db`, `exam_db`, `attempt_db`, `result_db` and least-privilege users (`auth_user`, `exam_user`, `attempt_user`, `result_user`).
- `services/auth-service/` — Port `3001`, `/api/auth`, `/api/users`, `/internal/users`.
- `services/exam-service/` — Port `3002`, `/api/questions`, `/api/exams`, `/internal/exams/*`, `/internal/questions`.
- `services/attempt-service/` — Port `3003`, `/api/attempts`, `/internal/attempts/*`, 15s auto-submit job.
- `services/result-service/` — Port `3004`, `/api/results`, 10s scoring job, CSV/XLSX/PDF/ZIP exports, optional S3/SNS.
- `openapi.yaml` — OpenAPI 3.0.3 contract for all public endpoints.
- `ASSUMPTIONS.md` — Explicit design decisions and defaults.
- `sample-questions.json`, `sample-questions.csv`, `sample-students.csv` — Ready-to-import test fixtures.

## Generating Lock Files (from a clean clone)
```bash
for dir in db-init services/auth-service services/exam-service services/attempt-service services/result-service; do
  (cd "$dir" && npm install --package-lock-only)
done
```

## Running Locally (after starting MySQL 8.4 and running `db-init`)
```bash
# 1. Initialize databases and users
cd db-init && npm install && node init.js

# 2. Build and start each service (set required env vars from the shared contract)
cd services/auth-service && npm install && npm run build && npm start
cd services/exam-service && npm install && npm run build && npm start
cd services/attempt-service && npm install && npm run build && npm start
cd services/result-service && npm install && npm run build && npm start
```

## Running Tests
```bash
for svc in auth-service exam-service attempt-service result-service; do
  (cd "services/$svc" && npm install && npm test)
done
```
*(Note: Tests use in-memory repository fakes and Supertest, so they run without a live MySQL instance.)*

## Requirement-to-File Checklist
- `db-init` idempotent 4 DBs & 4 isolated users: `db-init/init.js`, `db-init/Dockerfile`
- JWT httpOnly `SameSite=Strict` 8h cookie & CSRF `X-Requested-With: exam-portal`: `services/*/src/middleware/{auth,csrf}.ts`
- Health (`/health`) & DB readiness (`/ready`), graceful shutdown, pool max 10, startup retry + Knex migrations: `services/*/src/{app,index}.ts`, `services/*/src/db/knex.ts`
- Admin bootstrap, bcrypt, per-email login throttling, deactivated user block, student CSV import with `mustChangePassword`: `services/auth-service/src/services/{authService,loginThrottle,userService}.ts`
- Question CRUD with soft delete & version bump, dryRun import + duplicate detection + single transaction + optional S3: `services/exam-service/src/services/{questionService,questionImportService,s3Service}.ts`
- Exam CRUD, publish validation, edit lock after attempts start (except close or extending `endsAt`): `services/exam-service/src/services/examService.ts`
- Attempt paper snapshot, shuffle, resume idempotency, `seq`-ordered autosave, deadline + 5s grace, 15s auto-submit job: `services/attempt-service/src/services/{attemptService,autoSubmitJob}.ts`
- 10s idempotent scoring job, exact match + negative marks + no partial marks, summary & rank list, publish + optional SNS, regrade + audit, CSV/XLSX/PDF/ZIP exports with formula-injection protection + optional S3: `services/result-service/src/services/{scoringEngine,scoringJob,resultService,exportService,awsService}.ts`
- Automated test suites: `services/*/tests/*.test.ts`
