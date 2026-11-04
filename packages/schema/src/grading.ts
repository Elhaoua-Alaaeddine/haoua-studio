import type { Migration } from './migrations';

/**
 * Schema 13 (stage V, ADR 0026): multiple response questions with several right choices,
 * graded slides whose right answer is a set of conditions, result slides that score a chosen
 * set of questions, and the quiz settings for the reported result and review. A marker: an
 * older app would read multiple response as multiple choice and score every question once.
 */
export const QUIZ_MIGRATION: Migration = {
  to: 13,
  description: 'Multiple response, graded slides, several result slides and quiz review',
  migrate() {},
};
