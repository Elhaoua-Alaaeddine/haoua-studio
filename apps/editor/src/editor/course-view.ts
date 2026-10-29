import type { Course } from '@haoua/course-format';
import { toCourseJson } from '@haoua/schema';
import { useSyncExternalStore } from 'react';
import type * as Y from 'yjs';

/**
 * The course as plain course.json, re-read after each change to the document (local edits,
 * undo, another device's updates). Components read this view and edit through CourseDoc.
 * It listens to the document only while something is subscribed.
 */
export class CourseView {
  private version = 0;
  private cached: { version: number; course: Course } | null = null;
  private readonly listeners = new Set<() => void>();

  constructor(private readonly doc: Y.Doc) {}

  readonly subscribe = (listener: () => void): (() => void) => {
    if (this.listeners.size === 0) this.doc.on('update', this.onUpdate);
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
      if (this.listeners.size === 0) this.doc.off('update', this.onUpdate);
    };
  };

  readonly current = (): Course => {
    if (this.cached?.version !== this.version) {
      // Company details stay references here; the editor resolves them to publish and preview.
      const course = toCourseJson(this.doc, { resolveDetails: false });
      this.cached = { version: this.version, course };
    }
    return this.cached.course;
  };

  private readonly onUpdate = () => {
    this.version++;
    for (const listener of this.listeners) listener();
  };
}

export function useCourse(view: CourseView): Course {
  return useSyncExternalStore(view.subscribe, view.current);
}
