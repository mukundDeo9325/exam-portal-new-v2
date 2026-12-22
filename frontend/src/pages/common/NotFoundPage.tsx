import React from 'react';
import { Link } from 'react-router-dom';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';

export function NotFoundPage() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 p-4 dark:bg-slate-950">
      <Card className="w-full max-w-md space-y-4 text-center">
        <p className="text-4xl font-bold text-primary-600">404</p>
        <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">Page not found</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          The page you requested does not exist or has been moved.
        </p>
        <Link to="/login" className="inline-block">
          <Button>Go Home</Button>
        </Link>
      </Card>
    </div>
  );
}
