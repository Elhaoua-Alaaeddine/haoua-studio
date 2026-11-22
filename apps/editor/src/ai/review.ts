/**
 * An AI app's outline, waiting for the author's review (stage P): the editor screen opens the
 * Import outline review with it, already checked, and says what the author did. A review asked
 * for before the editor screen is open (a project just made from an outline) waits for it.
 */
export interface AppReview {
  /** The name the AI app reported. */
  client: string;
  /** The outline, as JSON. */
  text: string;
  /** What to tell the AI app: what was built and left out, or that nothing changed. */
  finished(result: string): void;
}

let reviewer: ((review: AppReview) => void) | null = null;
const waiting: AppReview[] = [];

/** The editor screen takes reviews from now on; returns how to stop. */
export function takeReviews(take: (review: AppReview) => void): () => void {
  reviewer = take;
  for (const review of waiting.splice(0)) take(review);
  return () => {
    if (reviewer === take) reviewer = null;
  };
}

/** Shows `text` to the author for review; resolves with what to tell the AI app. */
export function askForReview(client: string, text: string): Promise<string> {
  return new Promise((resolve) => {
    let done = false;
    const review: AppReview = {
      client,
      text,
      finished(result) {
        if (done) return;
        done = true;
        resolve(result);
      },
    };
    if (reviewer) reviewer(review);
    else waiting.push(review);
  });
}
