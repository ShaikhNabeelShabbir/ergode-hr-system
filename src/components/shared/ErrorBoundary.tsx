import * as React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';

interface ErrorBoundaryState {
  hasError: boolean;
}

/**
 * Top-level React error boundary preventing raw crash stack traces or blank
 * screens from leaking to end users.
 */
export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error): void {
    console.error('Unhandled UI error:', error.message);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-background p-6">
          <Card className="w-full max-w-md space-y-4 p-6 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-status-missing-bg text-status-missing-fg">
              <AlertTriangle className="h-5 w-5" strokeWidth={1.75} />
            </div>
            <div className="space-y-1">
              <h1 className="text-base font-semibold text-foreground">Something went wrong</h1>
              <p className="text-[13px] leading-5 text-foreground-secondary">
                An unexpected error interrupted this view. Reloading the page should restore your
                workspace safely.
              </p>
            </div>
            <Button
              type="button"
              onClick={() => window.location.reload()}
              className="w-full sm:w-auto"
            >
              <RotateCcw className="h-4 w-4" strokeWidth={1.75} />
              Reload Application
            </Button>
          </Card>
        </div>
      );
    }
    return this.props.children;
  }
}
