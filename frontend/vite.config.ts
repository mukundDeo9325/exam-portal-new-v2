import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api/auth': 'http://localhost:3001',
      '/api/users': 'http://localhost:3001',
      '/api/questions': 'http://localhost:3002',
      '/api/exams': 'http://localhost:3002',
      '/api/attempts': 'http://localhost:3003',
      '/api/results': 'http://localhost:3004'
    }
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/tests/setup.ts'],
    include: ['src/tests/**/*.test.{ts,tsx}']
  }
});
