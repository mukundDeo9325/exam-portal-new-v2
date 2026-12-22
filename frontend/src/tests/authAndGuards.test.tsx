import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import React from 'react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { AppRoutes } from '../App';
import * as endpoints from '../api/endpoints';
import { ToastProvider } from '../components/ui/Toast';
import { AuthProvider } from '../context/AuthContext';
import { ThemeProvider } from '../context/ThemeContext';

function renderWithRouter(initialPath: string) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <ThemeProvider>
      <QueryClientProvider client={qc}>
        <ToastProvider>
          <MemoryRouter initialEntries={[initialPath]}>
            <AuthProvider>
              <AppRoutes />
            </AuthProvider>
          </MemoryRouter>
        </ToastProvider>
      </QueryClientProvider>
    </ThemeProvider>
  );
}

describe('Login and Role Route Guards', () => {
  it('redirects unauthenticated users to /login and logs in a student', async () => {
    vi.spyOn(endpoints.authApi, 'me').mockRejectedValueOnce(new Error('Unauthorized'));
    vi.spyOn(endpoints.authApi, 'login').mockResolvedValueOnce({
      data: {
        user: {
          id: 'stu-1',
          name: 'Aarav',
          email: 'aarav@college.edu',
          role: 'STUDENT',
          mustChangePassword: false
        }
      }
    });
    vi.spyOn(endpoints.examsApi, 'listMine').mockResolvedValue({
      data: [],
      meta: { page: 1, pageSize: 20, total: 0 }
    });
    vi.spyOn(endpoints.attemptsApi, 'listMine').mockResolvedValue({
      data: [],
      meta: { page: 1, pageSize: 20, total: 0 }
    });

    renderWithRouter('/admin');

    expect(await screen.findByText('Online MCQ Exam Portal')).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText(/Email address/i), 'aarav@college.edu');
    await userEvent.type(screen.getByLabelText(/Password/i), 'StudentPass123!');
    await userEvent.click(screen.getByRole('button', { name: /Sign in/i }));

    expect(await screen.findByText('My Exams')).toBeInTheDocument();
  });

  it('redirects a student attempting to visit /admin back to /student', async () => {
    vi.spyOn(endpoints.authApi, 'me').mockResolvedValueOnce({
      data: {
        user: {
          id: 'stu-1',
          name: 'Aarav',
          email: 'aarav@college.edu',
          role: 'STUDENT',
          mustChangePassword: false
        }
      }
    });
    vi.spyOn(endpoints.examsApi, 'listMine').mockResolvedValue({
      data: [],
      meta: { page: 1, pageSize: 20, total: 0 }
    });
    vi.spyOn(endpoints.attemptsApi, 'listMine').mockResolvedValue({
      data: [],
      meta: { page: 1, pageSize: 20, total: 0 }
    });

    renderWithRouter('/admin');
    await waitFor(() => expect(screen.getByText('My Exams')).toBeInTheDocument());
  });
});
