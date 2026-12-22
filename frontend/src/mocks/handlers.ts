import { http, HttpResponse } from 'msw';
import { AuthUser, ExamItem, QuestionItem } from '../types/api';

let currentUser: AuthUser | null = null;

const mockQuestions: QuestionItem[] = [
  {
    id: 'q-1',
    subject: 'Cloud Computing',
    topic: 'EC2',
    difficulty: 'EASY',
    type: 'SINGLE',
    text: 'Which AWS service provides resizable virtual server capacity?',
    options: [
      { key: 'A', text: 'Amazon S3' },
      { key: 'B', text: 'Amazon EC2' },
      { key: 'C', text: 'Amazon RDS' },
      { key: 'D', text: 'Amazon SNS' }
    ],
    correct: ['B'],
    explanation: 'Amazon EC2 provides virtual servers.',
    version: 1,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  },
  {
    id: 'q-2',
    subject: 'Web Security',
    topic: 'Cookies',
    difficulty: 'MEDIUM',
    type: 'MULTIPLE',
    text: 'Which cookie flags help protect session tokens?',
    options: [
      { key: 'A', text: 'HttpOnly' },
      { key: 'B', text: 'SameSite=Strict' },
      { key: 'C', text: 'Max-Age=0' }
    ],
    correct: ['A', 'B'],
    explanation: 'HttpOnly and SameSite=Strict mitigate XSS theft and CSRF.',
    version: 1,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  }
];

const mockExams: ExamItem[] = [
  {
    id: 'exam-1',
    title: 'Cloud & Security Midterm',
    instructions: 'Answer all questions. No negative marking on skipped questions.',
    durationMinutes: 20,
    startsAt: new Date(Date.now() - 10 * 60_000).toISOString(),
    endsAt: new Date(Date.now() + 50 * 60_000).toISOString(),
    marksPerQuestion: 4,
    negativeMarks: 1,
    passPercentage: 40,
    shuffleQuestions: false,
    shuffleOptions: false,
    status: 'PUBLISHED',
    showResultToStudent: true,
    questionIds: ['q-1', 'q-2'],
    studentIds: ['stu-1']
  }
];

export const handlers = [
  http.post('/api/auth/login', async ({ request }) => {
    const body = (await request.json()) as { email: string; password: string };
    if (body.email.toLowerCase().includes('admin')) {
      currentUser = {
        id: 'admin-1',
        name: 'Demo Admin',
        email: body.email,
        role: 'ADMIN',
        mustChangePassword: false
      };
    } else {
      currentUser = {
        id: 'stu-1',
        name: 'Aarav Sharma',
        email: body.email,
        role: 'STUDENT',
        mustChangePassword: false
      };
    }
    return HttpResponse.json({ data: { user: currentUser } });
  }),

  http.post('/api/auth/logout', () => {
    currentUser = null;
    return HttpResponse.json({ data: { loggedOut: true } });
  }),

  http.get('/api/auth/me', () => {
    if (!currentUser) {
      return HttpResponse.json(
        { error: { code: 'UNAUTHORIZED', message: 'Not signed in', details: [] } },
        { status: 401 }
      );
    }
    return HttpResponse.json({ data: { user: currentUser } });
  }),

  http.get('/api/users', () =>
    HttpResponse.json({
      data: [
        {
          id: 'stu-1',
          name: 'Aarav Sharma',
          email: 'aarav@college.edu',
          role: 'STUDENT',
          active: true,
          mustChangePassword: false,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString()
        }
      ],
      meta: { page: 1, pageSize: 20, total: 1 }
    })
  ),

  http.get('/api/questions', () =>
    HttpResponse.json({
      data: mockQuestions,
      meta: { page: 1, pageSize: 20, total: mockQuestions.length }
    })
  ),

  http.post('/api/questions/import', () =>
    HttpResponse.json({
      data: {
        valid: 2,
        invalid: 1,
        duplicates: 0,
        errors: [{ row: 3, message: 'correct: SINGLE type question must have exactly 1 correct answer' }]
      }
    })
  ),

  http.get('/api/exams', () =>
    HttpResponse.json({ data: mockExams, meta: { page: 1, pageSize: 20, total: mockExams.length } })
  ),

  http.get('/api/exams/mine', () =>
    HttpResponse.json({ data: mockExams, meta: { page: 1, pageSize: 20, total: mockExams.length } })
  ),

  http.get('/api/exams/:id', () => HttpResponse.json({ data: mockExams[0] })),

  http.post('/api/attempts', () =>
    HttpResponse.json({
      data: {
        id: 'att-1',
        examId: 'exam-1',
        title: mockExams[0].title,
        status: 'IN_PROGRESS',
        serverTime: new Date().toISOString(),
        deadlineAt: new Date(Date.now() + 15 * 60_000).toISOString(),
        questions: mockQuestions.map(({ id, text, type, options }) => ({ id, text, type, options })),
        answers: []
      }
    })
  ),

  http.get('/api/attempts/mine', () =>
    HttpResponse.json({ data: [], meta: { page: 1, pageSize: 20, total: 0 } })
  ),

  http.get('/api/attempts/:id', () =>
    HttpResponse.json({
      data: {
        id: 'att-1',
        examId: 'exam-1',
        title: mockExams[0].title,
        status: 'IN_PROGRESS',
        serverTime: new Date().toISOString(),
        deadlineAt: new Date(Date.now() + 15 * 60_000).toISOString(),
        questions: mockQuestions.map(({ id, text, type, options }) => ({ id, text, type, options })),
        answers: []
      }
    })
  ),

  http.put('/api/attempts/:id/answers/:qId', () =>
    HttpResponse.json({ data: { saved: true, ignored: false } })
  ),

  http.post('/api/attempts/:id/submit', () =>
    HttpResponse.json({
      data: { id: 'att-1', status: 'SUBMITTED', submittedAt: new Date().toISOString() }
    })
  ),

  http.get('/api/attempts', () =>
    HttpResponse.json({ data: [], meta: { page: 1, pageSize: 20, total: 0 } })
  ),

  http.get('/api/results/mine', () =>
    HttpResponse.json({ data: [], meta: { page: 1, pageSize: 20, total: 0 } })
  ),

  http.get('/api/results/summary', () =>
    HttpResponse.json({
      data: {
        examId: 'exam-1',
        examTitle: mockExams[0].title,
        attempted: 1,
        average: 4,
        highest: 4,
        lowest: 4,
        passCount: 1,
        passRate: 100,
        perQuestion: [
          {
            questionId: 'q-1',
            text: mockQuestions[0].text,
            correctCount: 1,
            wrongCount: 0,
            unansweredCount: 0,
            correctPercentage: 100
          }
        ],
        rankList: [
          {
            rank: 1,
            attemptId: 'att-1',
            studentId: 'stu-1',
            studentName: 'Aarav Sharma',
            studentEmail: 'aarav@college.edu',
            score: 4,
            maxScore: 8,
            percentage: 50,
            passed: true,
            submittedAt: new Date().toISOString()
          }
        ]
      }
    })
  )
];
