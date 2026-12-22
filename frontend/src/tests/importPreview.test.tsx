import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import * as endpoints from '../api/endpoints';
import { ToastProvider } from '../components/ui/Toast';
import { QuestionImportWizardModal } from '../pages/admin/AdminQuestionsPage';

describe('QuestionImportWizardModal', () => {
  it('displays dry-run preview counts and row errors before confirming import', async () => {
    const importSpy = vi.spyOn(endpoints.questionsApi, 'importFile').mockResolvedValueOnce({
      data: {
        valid: 3,
        invalid: 1,
        duplicates: 2,
        errors: [{ row: 4, message: 'correct: SINGLE question must have 1 correct answer' }]
      }
    });

    const qc = new QueryClient();
    render(
      <QueryClientProvider client={qc}>
        <ToastProvider>
          <QuestionImportWizardModal open={true} onClose={() => {}} onImported={() => {}} />
        </ToastProvider>
      </QueryClientProvider>
    );

    const fileInput = screen.getByLabelText(/Step 2: Drop or select/i);
    const file = new File(['[]'], 'questions.json', { type: 'application/json' });
    fireEvent.change(fileInput, { target: { files: [file] } });

    expect(await screen.findByText('Valid: 3')).toBeInTheDocument();
    expect(screen.getByText('Invalid: 1')).toBeInTheDocument();
    expect(screen.getByText('Duplicates: 2')).toBeInTheDocument();
    expect(screen.getByText(/Row 4:/i)).toBeInTheDocument();
    expect(importSpy).toHaveBeenCalledWith(file, true);
  });
});
