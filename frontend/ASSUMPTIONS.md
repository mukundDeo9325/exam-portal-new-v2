# Frontend Design Assumptions

1. **Contract Alignment with Backend**
   - Checked against `backend/openapi.yaml` and all four backend services: all paths, camelCase fields, cookie auth (`token`), CSRF header (`X-Requested-With: exam-portal`), pagination shape (`{ data, meta: { page, pageSize, total } }`), and error shape (`{ error: { code, message, details } }`) match with zero conflicts.

2. **Local Font Bundling**
   - `@fontsource/inter` is imported in `src/index.css` so Vite bundles Inter WOFF2 files locally in `dist/assets/`. No Google Fonts or external CDN requests are made.

3. **Mock Mode (`VITE_USE_MOCKS=true`)**
   - Mock Service Worker (MSW) is loaded dynamically only when `import.meta.env.DEV && import.meta.env.VITE_USE_MOCKS === 'true'`. Production Docker builds explicitly set `ENV VITE_USE_MOCKS=false` so mock handlers are excluded from production bundles.
   - To use MSW in the browser during local dev, run `npm run msw:init` once to generate `public/mockServiceWorker.js`.

4. **Dark Mode Persistence**
   - Only the UI theme (`light` | `dark`) is stored in `localStorage`. Authentication tokens are strictly managed via httpOnly cookies and are never stored in `localStorage` or `sessionStorage`.

5. **Exam Autosave & Offline Resilience**
   - Answer changes are debounced by 500 ms and sent with a monotonically increasing `seq` per question.
   - Pending unsaved answers are mirrored to `sessionStorage` keyed by `attemptId` so a page reload or temporary network drop never loses selections. Failed saves retry with exponential backoff + random jitter and flush immediately when `window` fires `online` or when the timer hits zero.
   - Tab switches are counted via `visibilitychange` solely to display a gentle on-screen reminder banner; the UI explicitly notes it does not prevent cheating.

6. **Timezone Display**
   - All API timestamps are ISO 8601 UTC and rendered in `Asia/Kolkata` (IST) using `Intl.DateTimeFormat`. Admin datetime inputs convert between local IST input values and UTC ISO strings.
