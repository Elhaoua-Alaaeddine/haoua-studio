import { Component, type ErrorInfo, type ReactNode } from 'react';
import { Button } from '../components/ui/button';
import { t } from '../i18n';
import { reportProblem } from '../platform/problems';

interface ErrorBoundaryState {
  error: Error | null;
}

/**
 * Catches an error nothing else expected, while drawing the editor, and says so in plain
 * words instead of leaving an empty window. Work is saved as the author goes (ADR 0005), so at
 * most the last moment of typing may be missing. The technical details are there for a bug
 * report, folded away.
 */
export class ErrorBoundary extends Component<{ children: ReactNode }, ErrorBoundaryState> {
  override state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    return { error: error instanceof Error ? error : new Error(String(error)) };
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('Haoua Studio stopped drawing the editor:', error, info.componentStack);
    reportProblem(
      'editor stopped',
      error.message,
      `${error.stack ?? ''}\n${info.componentStack ?? ''}`,
    );
  }

  override render(): ReactNode {
    const { error } = this.state;
    if (!error) return this.props.children;
    return (
      <main role="alert" className="mx-auto grid max-w-xl gap-4 p-8">
        <h1 className="font-semibold text-xl">{t('crash.title')}</h1>
        <p>{t('crash.saved')}</p>
        <p>{t('crash.next')}</p>
        <div>
          <Button onClick={() => window.location.reload()}>{t('crash.reload')}</Button>
        </div>
        <details className="rounded-md border p-3 text-sm">
          <summary className="cursor-pointer">{t('crash.details')}</summary>
          <pre dir="ltr" className="mt-2 overflow-auto whitespace-pre-wrap text-xs">
            {`${error.name}: ${error.message}\n${error.stack ?? ''}`}
          </pre>
        </details>
      </main>
    );
  }
}
