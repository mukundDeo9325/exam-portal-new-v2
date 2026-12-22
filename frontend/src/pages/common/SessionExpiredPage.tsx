import { ClockAlert } from 'lucide-react';
import React from 'react';
import { Link } from 'react-router-dom';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';

export function SessionExpiredPage() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 p-4 dark:bg-slate-950">
      <Card className="w-full max-w-md space-y-4 text-center">
        <ClockAlert className="mx-auto h-12 w-12 text-warning-600" />
        <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">Session expired</h1>
        <p className="text-sm text-slate-600 dark:text-slate-300">
          Your login session has expired or you were signed out. Sign in again to continue—any in-progress exam can be resumed.
        </p>
        <Link to="/login" className="inline-block">
          <Button>Return to Sign In</Button>
        </Link>
      </Card>
    </div>
  );
}
