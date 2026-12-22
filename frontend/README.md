# Online MCQ Exam Portal — Frontend (`/frontend`)

## Generating Lock File (from a clean clone)
```bash
npm install --package-lock-only
```

## Running Locally
```bash
# With live backend services (Vite proxies /api/* to ports 3001-3004)
npm install
npm run dev

# Preview UI without a backend using MSW mock mode
npm run msw:init
VITE_USE_MOCKS=true npm run dev
```

## Building & Running via Docker
```bash
docker build -t exam-portal-frontend .
docker run -p 8080:8080 exam-portal-frontend
```

## Running Tests
```bash
npm test
```

## Requirement-to-File Checklist
- Design system (indigo `#4F46E5`, Inter bundled locally, light/dark mode, 8px grid, 12px radius): `tailwind.config.ts`, `src/index.css`, `src/context/ThemeContext.tsx`
- Reusable UI kit (14 components): `src/components/ui/{Button,Input,Select,Modal,Table,Card,Badge,Tabs,Toast,Skeleton,EmptyState,ConfirmDialog,Pagination,FileDrop}.tsx`
- API client (cookie credentials, `X-Requested-With: exam-portal`, global 401): `src/api/client.ts`, `src/api/endpoints.ts`
- Role route guards & common screens (login, forced change password, session expired, 404): `src/components/RouteGuard.tsx`, `src/pages/common/*.tsx`
- Student dashboard, instructions, exam screen (server-synced timer, autosave + offline retry, palette drawer, tab-switch warning, submit modal), results & review: `src/pages/student/*.tsx`, `src/hooks/{useServerTimer,useExamAutosave}.ts`
- Admin sidebar layout, dashboard, questions + import wizard, 5-step exam builder, students + CSV import, 15s live monitor, results + Recharts + archive download: `src/layouts/AdminLayout.tsx`, `src/pages/admin/*.tsx`
- Production Nginx & multi-stage unprivileged Dockerfile: `Dockerfile`, `nginx.conf`
- Dev-only MSW mock mode: `src/mocks/{handlers,browser}.ts`, `src/main.tsx`
- Vitest + Testing Library tests: `src/tests/{authAndGuards,timer,autosave,importPreview}.test.tsx`
