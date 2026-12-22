export interface ScoredQuestionDetail {
  questionId: string;
  text: string;
  type: 'SINGLE' | 'MULTIPLE';
  options: { key: string; text: string }[];
  selected: string[];
  correct: string[];
  explanation: string;
  status: 'CORRECT' | 'WRONG' | 'UNANSWERED';
  marksAwarded: number;
}

export interface ScoreComputation {
  totalQuestions: number;
  attemptedCount: number;
  correctCount: number;
  wrongCount: number;
  unansweredCount: number;
  score: number;
  maxScore: number;
  percentage: number;
  passed: boolean;
  details: ScoredQuestionDetail[];
}

export interface ScoringQuestionInput {
  id: string;
  text: string;
  type: 'SINGLE' | 'MULTIPLE';
  options: { key: string; text: string }[];
  correct: string[];
  explanation: string;
}

export interface ScoringAnswerInput {
  questionId: string;
  selected: string[];
}

function normalizeKeys(keys: string[]): string[] {
  return Array.from(new Set(keys.map((k) => k.trim().toUpperCase()).filter(Boolean))).sort();
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function scoreAttempt(params: {
  questions: ScoringQuestionInput[];
  answers: ScoringAnswerInput[];
  marksPerQuestion: number;
  negativeMarks: number;
  passPercentage: number;
}): ScoreComputation {
  const answerMap = new Map<string, string[]>();
  for (const ans of params.answers) {
    answerMap.set(ans.questionId, normalizeKeys(ans.selected));
  }

  let attemptedCount = 0;
  let correctCount = 0;
  let wrongCount = 0;
  let unansweredCount = 0;
  let rawScore = 0;

  const details: ScoredQuestionDetail[] = params.questions.map((q) => {
    const selected = answerMap.get(q.id) || [];
    const correct = normalizeKeys(q.correct);

    if (selected.length === 0) {
      unansweredCount++;
      return {
        questionId: q.id,
        text: q.text,
        type: q.type,
        options: q.options,
        selected: [],
        correct,
        explanation: q.explanation,
        status: 'UNANSWERED',
        marksAwarded: 0
      };
    }

    attemptedCount++;
    const exactMatch =
      selected.length === correct.length && selected.every((key, idx) => key === correct[idx]);

    if (exactMatch) {
      correctCount++;
      rawScore += params.marksPerQuestion;
      return {
        questionId: q.id,
        text: q.text,
        type: q.type,
        options: q.options,
        selected,
        correct,
        explanation: q.explanation,
        status: 'CORRECT',
        marksAwarded: round2(params.marksPerQuestion)
      };
    }

    wrongCount++;
    rawScore -= params.negativeMarks;
    return {
      questionId: q.id,
      text: q.text,
      type: q.type,
      options: q.options,
      selected,
      correct,
      explanation: q.explanation,
      status: 'WRONG',
      marksAwarded: round2(-params.negativeMarks)
    };
  });

  const totalQuestions = params.questions.length;
  const maxScore = round2(totalQuestions * params.marksPerQuestion);
  const score = round2(rawScore);
  const percentage = maxScore > 0 ? round2((score / maxScore) * 100) : 0;
  const passed = percentage >= params.passPercentage;

  return {
    totalQuestions,
    attemptedCount,
    correctCount,
    wrongCount,
    unansweredCount,
    score,
    maxScore,
    percentage,
    passed,
    details
  };
}
