import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { RouteGuard } from './components/RouteGuard';
import { ToastProvider } from './components/ui/Toast';
import { AuthProvider } from './context/AuthContext';
import { ThemeProvider } from './context/ThemeContext';
import { AdminLayout } from './layouts/AdminLayout';
import { StudentLayout } from './layouts/StudentLayout';
import { AdminDashboardPage } from './pages/admin/AdminDashboardPage';
import { AdminExamBuilderPage } from './pages/admin/AdminExamBuilderPage';
import { AdminExamsPage } from './pages/admin/AdminExamsPage';
import { AdminLiveMonitorPage } from './pages/admin/AdminLiveMonitorPage';
import { AdminQuestionsPage } from './pages/admin/AdminQuestionsPage';
import { AdminResultsPage } from './pages/admin/AdminResultsPage';
import { AdminStudentsPage } from './pages/admin/AdminStudentsPage';
import { ChangePasswordPage } from './pages/common/ChangePasswordPage';
import { LoginPage } from './pages/common/LoginPage';
import { NotFoundPage } from './pages/common/NotFoundPage';
import { SessionExpiredPage } from './pages/common/SessionExpiredPage';
import { ExamInstructionsPage } from './pages/student/ExamInstructionsPage';
import { ExamTakePage } from './pages/student/ExamTakePage';
import { StudentDashboardPage } from './pages/student/StudentDashboardPage';
import { StudentResultDetailPage } from './pages/student/StudentResultDetailPage';
import { StudentResultsPage } from './pages/student/StudentResultsPage';
import { AdminPracticalPage } from './practical/AdminPracticalPage';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: false
    }
  }
});

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<Navigate to="/login" replace />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/session-expired" element={<SessionExpiredPage />} />

      <Route element={<RouteGuard />}>
        <Route path="/change-password" element={<ChangePasswordPage />} />
      </Route>

      <Route element={<RouteGuard allowedRoles={['STUDENT']} />}>
        <Route element={<StudentLayout />}>
          <Route path="/student" element={<StudentDashboardPage />} />
          <Route path="/student/exams/:examId/instructions" element={<ExamInstructionsPage />} />
          <Route path="/student/results" element={<StudentResultsPage />} />
          <Route path="/student/results/:attemptId" element={<StudentResultDetailPage />} />
        </Route>
        <Route path="/student/attempts/:attemptId" element={<ExamTakePage />} />
      </Route>

      <Route element={<RouteGuard allowedRoles={['ADMIN']} />}>
        <Route element={<AdminLayout />}>
          <Route path="/admin" element={<AdminDashboardPage />} />
          <Route path="/admin/questions" element={<AdminQuestionsPage />} />
          <Route path="/admin/exams" element={<AdminExamsPage />} />
          <Route path="/admin/exams/new" element={<AdminExamBuilderPage />} />
          <Route path="/admin/exams/:id/edit" element={<AdminExamBuilderPage />} />
          <Route path="/admin/students" element={<AdminStudentsPage />} />
          <Route path="/admin/monitor" element={<AdminLiveMonitorPage />} />
          <Route path="/admin/results" element={<AdminResultsPage />} />
          <Route path="/admin/practical" element={<AdminPracticalPage />} />
        </Route>
      </Route>

      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}

export function App() {
  return (
    <ThemeProvider>
      <QueryClientProvider client={queryClient}>
        <ToastProvider>
          <BrowserRouter>
            <AuthProvider>
              <AppRoutes />
            </AuthProvider>
          </BrowserRouter>
        </ToastProvider>
      </QueryClientProvider>
    </ThemeProvider>
  );
}
