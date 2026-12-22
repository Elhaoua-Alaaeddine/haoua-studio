import type { Course, Language, LanguageId, ObjectStateName } from '@haoua/course-format';
import type { CourseDoc, Detail, ObjectAddress, TranslationGap } from '@haoua/schema';
import { createContext, useContext } from 'react';
import type * as Y from 'yjs';
import type { OpenedProject } from '../app/projects';
import type { Platform } from '../platform/platform';
import type { CourseView } from './course-view';

/** Everything the editor's panels share: the course, its view, undo, and what is selected. */
export interface Editor {
  project: OpenedProject;
  platform: Platform;
  course: CourseDoc;
  view: CourseView;
  /** The course as course.json, current as of the last change, company details unresolved. */
  current: Course;
  /** The course as learners get it: company details written out (preview, publish, check). */
  publishable: Course;
  /** The course's company details (stage J2). */
  details: Detail[];
  undo: Y.UndoManager;
  /** The slide on the stage; null when the course has no slides. */
  slideId: string | null;
  selectSlide(slideId: string | null): void;
  /** The layer being edited on the stage: the slide's base layer or one of its layers. */
  layerId: string;
  selectLayer(layerId: string | null): void;
  /** Selected objects on the stage, in the order they were picked. */
  selection: string[];
  select(objectIds: string[]): void;
  /**
   * The layout shown on the stage: English or Arabic, a dialect's parent while the dialect is
   * edited, and an added language's by its direction (ADR 0053). Positions and sizes are edited
   * in it. F8 and the language menu switch it.
   */
  language: Language;
  /** Dialects (ADR 0053): the language or dialect being edited, such as `ar-ae` or `ur`. */
  editingLanguage: LanguageId;
  /**
   * The language whose words the panels edit: English or Arabic, a dialect's language (a dialect
   * changes its own words on the stage and in Translations), or an added language itself, whose
   * words are never another language's (ADR 0053).
   */
  textLanguage: LanguageId;
  setLanguage(language: LanguageId): void;
  /**
   * The course as the stage shows it: in a dialect, its own words in its parent's place, as a
   * package offering it plays it. Otherwise the course itself.
   */
  shown: Course;
  /** What one language has and the other doesn't yet, for the missing-translation markers. */
  gaps: TranslationGap[];
  /** URL of an asset of the open project; the same function for the whole session. */
  assetUrl(key: string): string;
  /**
   * Runs a command (add, delete, move, rename) as its own undo step. Changes made close
   * together are otherwise merged, which suits typing but not separate commands.
   */
  commit<T>(change: () => T): T;
  /**
   * Tells the author something in the bar under the header; problems are announced. An action
   * shows as a button beside the text ("Layout changed to … · Undo", decision 61).
   */
  notify(text: string, kind?: 'info' | 'problem', action?: NoticeAction): void;
  /**
   * Where the timeline's playhead is (stage L): the stage shows the edited layer as it is at
   * that moment. Null when not timing: the stage shows everything for editing.
   */
  playhead: number | null;
  setPlayhead(ms: number | null): void;
  /**
   * The state whose look the stage shows on one object while its states are edited (stage Q);
   * null shows every object as it normally looks.
   */
  statePreview: StatePreview | null;
  setStatePreview(preview: StatePreview | null): void;
  /** The side panel's tab: properties, triggers, the quiz form of a quiz slide, or the script. */
  sideTab: SideTab;
  setSideTab(tab: SideTab): void;
  /** Phase 5: a painter picked up from an object, given to the next one clicked. */
  painter: Painter | null;
  setPainter(painter: Painter | null): void;
}

/** The format or animation painter (ADR 0041); `sticky` keeps painting until Esc. */
export interface Painter {
  kind: 'format' | 'animation';
  from: ObjectAddress;
  sticky: boolean;
}

/** A button in the notice bar, such as Undo. */
export interface NoticeAction {
  label: string;
  run(): void;
}

export type SideTab = 'properties' | 'triggers' | 'quiz' | 'script' | 'find';

export interface StatePreview {
  objectId: string;
  state: ObjectStateName;
}

const EditorContext = createContext<Editor | null>(null);

export const EditorProvider = EditorContext.Provider;

export function useEditor(): Editor {
  const editor = useContext(EditorContext);
  if (!editor) throw new Error('useEditor must be used inside the editor.');
  return editor;
}
