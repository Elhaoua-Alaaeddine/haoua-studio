/**
 * Where the editor's problems go (ADR 0028): the app's local error log, once the platform is
 * known. Errors nothing else caught on the page, and the editor stopping to draw, are recorded
 * with their stack, for "Copy diagnostics". Nothing leaves the machine.
 */
type Sink = (source: string, message: string, detail?: string) => void;

let sink: Sink | null = null;

export function sendProblemsTo(to: Sink | null): void {
  sink = to;
}

export function reportProblem(source: string, message: string, detail?: string): void {
  try {
    sink?.(source, message, detail);
  } catch {
    // A log that can't be written is no reason to stop the author.
  }
}

/** Records errors nothing else caught on the page. */
export function watchPageErrors(target: Window): void {
  target.addEventListener('error', (event) => {
    const error = event.error instanceof Error ? event.error : null;
    reportProblem('editor', error?.message ?? event.message, error?.stack);
  });
  target.addEventListener('unhandledrejection', (event) => {
    const reason = event.reason;
    reportProblem(
      'editor',
      reason instanceof Error ? reason.message : String(reason),
      reason instanceof Error ? reason.stack : undefined,
    );
  });
}
