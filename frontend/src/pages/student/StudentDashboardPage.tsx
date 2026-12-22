import { useQuery } from '@tanstack/react-query';
import { CalendarClock, CheckCircle2, PlayCircle } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { attemptsApi, examsApi } from '../../api/endpoints';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { EmptyState } from '../../components/ui/EmptyState';
import { Skeleton } from '../../components/ui/Skeleton';
import { Tabs } from '../../components/ui/Tabs';
import { formatDurationSeconds, formatIST } from '../../utils/time';

export function StudentDashboardPage() {
  const [tab, setTab] = useState<'live' | 'upcoming' | 'completed'>('live');
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const examsQuery = useQuery({ queryKey: ['student-exams'], queryFn: () => examsApi.listMine() });
  const attemptsQuery = useQuery({ queryKey: ['student-attempts'], queryFn: () => attemptsApi.listMine() });

  if (examsQuery.isLoading || attemptsQuery.isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-48" />
        <div className="grid gap-4 md:grid-cols-2">
          <Skeleton className="h-44 w-full" />
          <Skeleton className="h-44 w-full" />
        </div>
      </div>
    );
  }

  if (examsQuery.isError || attemptsQuery.isError) {
    return (
      <Card>
        <p className="text-sm text-danger-600">Failed to load your exams. Please refresh and try again.</p>
      </Card>
    );
  }

  const exams = examsQuery.data?.data || [];
  const attempts = attemptsQuery.data?.data || [];
  const attemptByExam = new Map(attempts.map((a) => [a.examId, a]));

  const live = exams.filter((e) => {
    const att = attemptByExam.get(e.id);
    if (att && att.status !== 'IN_PROGRESS') return false;
    return (
      e.status === 'PUBLISHED' &&
      nowMs >= Date.parse(e.startsAt) &&
      nowMs < Date.parse(e.endsAt)
    );
  });

  const upcoming = exams.filter(
    (e) => e.status === 'PUBLISHED' && nowMs < Date.parse(e.startsAt)
  );

  const completed = exams.filter((e) => {
    const att = attemptByExam.get(e.id);
    return (
      (att && att.status !== 'IN_PROGRESS') ||
      e.status === 'CLOSED' ||
      nowMs >= Date.parse(e.endsAt)
    );
  });

  const activeList = tab === 'live' ? live : tab === 'upcoming' ? upcoming : completed;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">My Exams</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          All times are shown in Asia/Kolkata (IST).
        </p>
      </div>

      <Tabs
        activeId={tab}
        onChange={(id) => setTab(id as 'live' | 'upcoming' | 'completed')}
        tabs={[
          { id: 'live', label: 'Live Now', count: live.length },
          { id: 'upcoming', label: 'Upcoming', count: upcoming.length },
          { id: 'completed', label: 'Completed', count: completed.length }
        ]}
      />

      {activeList.length === 0 ? (
        <EmptyState
          title={`No ${tab} exams`}
          description="Assigned exams will appear here automatically when scheduled by your instructor."
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {activeList.map((exam) => {
            const att = attemptByExam.get(exam.id);
            const startsInSec = Math.max(0, Math.floor((Date.parse(exam.startsAt) - nowMs) / 1000));
            const endsInSec = Math.max(0, Math.floor((Date.parse(exam.endsAt) - nowMs) / 1000));

            return (
              <Card key={exam.id} className="flex flex-col justify-between gap-4">
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">{exam.title}</h2>
                    {tab === 'live' && <Badge tone="success">Live</Badge>}
                    {tab === 'upcoming' && <Badge tone="warning">Upcoming</Badge>}
                    {tab === 'completed' && <Badge tone="neutral">{att?.status || exam.status}</Badge>}
                  </div>
                  <p className="text-sm text-slate-600 dark:text-slate-300">
                    Duration: <strong>{exam.durationMinutes} min</strong> · +{exam.marksPerQuestion} / -{exam.negativeMarks} marks · Pass {exam.passPercentage}%
                  </p>
                  <div className="space-y-1 text-xs text-slate-500 dark:text-slate-400">
                    <p>Window opens: {formatIST(exam.startsAt)}</p>
                    <p>Window closes: {formatIST(exam.endsAt)}</p>
                  </div>
                  {tab === 'upcoming' && (
                    <p className="inline-flex items-center gap-1.5 text-xs font-medium text-warning-700 dark:text-amber-300">
                      <CalendarClock className="h-4 w-4" />
                      Starts in {formatDurationSeconds(startsInSec)}
                    </p>
                  )}
                  {tab === 'live' && (
                    <p className="inline-flex items-center gap-1.5 text-xs font-medium text-success-700 dark:text-green-300">
                      <PlayCircle className="h-4 w-4" />
                      Window closes in {formatDurationSeconds(endsInSec)}
                    </p>
                  )}
                </div>

                <div className="flex justify-end">
                  {tab === 'live' && (
                    <Link to={att ? `/student/attempts/${att.id}` : `/student/exams/${exam.id}/instructions`}>
                      <Button>{att ? 'Resume Exam' : 'View Instructions & Start'}</Button>
                    </Link>
                  )}
                  {tab === 'completed' && att && (
                    <Link to="/student/results">
                      <Button variant="secondary">
                        <CheckCircle2 className="h-4 w-4" />
                        Check Results
                      </Button>
                    </Link>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
