# Backend Design Assumptions

1. **Authentication & Cookie Behavior**
   - JWT is signed with HS256 using `JWT_SECRET` and stored in an `httpOnly`, `SameSite=Strict`, `Path=/` cookie named `token` with an 8-hour TTL (`28800` seconds).
   - `COOKIE_SECURE=true` sets the `Secure` attribute on the cookie (production HTTPS behind Caddy); `COOKIE_SECURE=false` omits `Secure` for local HTTP development.
   - `GET /api/auth/me` queries the database to verify the user is still active and returns the current `mustChangePassword` flag.

2. **CSRF Protection**
   - All state-changing HTTP methods (`POST`, `PUT`, `PATCH`, `DELETE`) under `/api/*` require the exact header `X-Requested-With: exam-portal`.
   - `/health`, `/ready`, and `/internal/*` routes are exempt from `X-Requested-With` (internal routes require `X-Internal-Key`).

3. **Login Throttling**
   - Failed login attempts are tracked per lowercased email address in memory (single EC2 instance, single `auth-service` container) with a 15-minute sliding window and a maximum of 5 failed attempts before returning HTTP `429`.
   - Throttling is never keyed by IP address alone because up to 100 students may share one campus NAT IP.

4. **Password Reset & User Import**
   - `POST /api/users/:id/reset-password` accepts an optional `{ "newPassword": "..." }` body; if omitted, a cryptographically random 12-character temporary password is generated and returned once in the response. In both cases `mustChangePassword` is set to `true`.
   - `POST /api/users/import` creates users with role `STUDENT`, `active: true`, and `mustChangePassword: true`. Duplicate emails (existing in DB or repeated in the CSV) are reported in `errors` and skipped without failing valid rows.

5. **Question Duplicate Detection & Soft Delete**
   - Duplicates during `POST /api/questions/import` are detected using a normalized fingerprint of `subject + topic + text` (trimmed, lowercased, collapsed whitespace) against both previously seen rows in the same file and active (non-deleted) questions in `exam_db`.
   - `PUT /api/questions/:id` increments the question's `version` integer. Soft-deleted questions remain in the database so historical references and regrade lookups remain resolvable.

6. **Exam Locking Once Attempts Begin**
   - Before modifying an exam's settings or question list (`PUT /api/exams/:id`, `PUT /api/exams/:id/questions`, `DELETE /api/exams/:id`), `exam-service` calls `attempt-service` (`GET /internal/attempts/exam/:id/has-started`).
   - If one or more attempts exist, only closing the exam (`POST /api/exams/:id/close`) or extending `endsAt` (strictly later than the current `endsAt`) is permitted. If `attempt-service` is unreachable during an edit check on a `PUBLISHED` exam, edits are conservatively rejected with `503` while closing remains allowed.

7. **Attempt Resume, Snapshot & Resilience**
   - `POST /api/attempts` is idempotent per `(examId, studentId)`: if an attempt already exists, it is returned directly (resuming `IN_PROGRESS` attempts or returning the finalized status if already submitted).
   - When starting an attempt, `attempt-service` fetches the exam paper from `exam-service` and optionally refreshes student name/email from `auth-service` (falling back to JWT claims `name` and `email` if `auth-service` is temporarily down).
   - `PUT /api/attempts/:id/answers/:questionId` allows a 5-second grace period past `deadlineAt` to absorb network latency. Saves with `seq <= storedSeq` are safely ignored and return `200` with `{ "saved": false, "ignored": true, "answer": ... }`.

8. **Scoring, Regrade & Result Visibility**
   - `result-service` polls `attempt-service` every 10 seconds with a 60-second lookback overlap from the last synced timestamp and relies on a `UNIQUE` constraint on `attempt_id` for idempotent catch-up after downtime.
   - Students only see results where both `published = true` (set via `POST /api/results/publish`) AND `showResultToStudent = true` (from the exam configuration).
   - Regrade fetches the latest answer keys from `exam-service` (`GET /internal/questions?ids=...`), recalculates every stored result for that exam, updates the stored per-question details, and writes an entry to `regrade_audits`.

9. **CSV/XLSX Formula Injection Protection**
   - Any exported string cell starting with `=`, `+`, `-`, `@`, `\t`, or `\r` is prefixed with a single quote (`'`) in CSV and XLSX exports.

10. **Lock File Generation**
    - Each service and `db-init` pins exact dependency versions in `package.json`. Dockerfiles use `npm install --omit=dev` / `npm install` so clean clones build immediately without requiring pre-committed lock files.
