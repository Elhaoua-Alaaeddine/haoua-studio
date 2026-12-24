// Dev page: plays the golden sample course. Query parameters:
//   lang=ar            start in Arabic
//   course=six         the sample in English, Arabic, Urdu, Hindi, French and Chinese
//   slide=3            start on that slide (1-based)
//   numerals=arab      Arabic-Indic numerals
//   score=80           set the built-in score
//   resume=H1…         resume data the preview LMS gives back (the resume question)
import '../fonts/fonts.css';
import '../src/styles/player.css';
import {
  BUILT_IN_VARIABLES,
  type Course,
  DEFAULT_PLAYER_LABELS,
  PLAYER_LABEL_KEYS,
} from '@haoua/course-format';
import { COPY_NAMES, MockAdapter } from '@haoua/lms';
import { minutesInWords } from '../src/chrome/labels';
import { Player } from '../src/index';
import { LAUNCH_MESSAGES } from '../src/messages';

const params = new URLSearchParams(location.search);
const source = params.get('course') === 'six' ? 'six-languages' : 'course';
const course = (await (await fetch(`/sample/${source}.json`)).json()) as Course;
const numerals = params.get('numerals');
if (numerals === 'arab' || numerals === 'latn') course.settings.numerals = numerals;

const root = document.getElementById('player');
if (!root) throw new Error('The dev page is missing #player.');
const startSlide = course.slides[Number(params.get('slide') ?? '1') - 1];
// The preview LMS: logs every call, as the editor's preview panel will show them.
const resume = params.get('resume');
const lms = new MockAdapter(resume ? { resume } : {}, (call) =>
  console.debug('[lms]', call.method, ...call.args),
);
const player = new Player(root, course, {
  language: params.get('lang') === 'ar' ? 'ar' : 'en',
  ...(startSlide ? { slideId: startSlide.id } : {}),
  assetUrl: (key) => `/sample/assets/${key}`,
  lms,
});
const score = params.get('score');
if (score !== null) player.setVariable(BUILT_IN_VARIABLES.score, Number(score));

// Exposed for end-to-end tests, and the words for the Arabic labels page (pnpm labels:arabic).
Object.assign(window, {
  player,
  lms,
  words: {
    labels: DEFAULT_PLAYER_LABELS,
    keys: PLAYER_LABEL_KEYS,
    launch: LAUNCH_MESSAGES,
    copies: COPY_NAMES,
    minutes: (language: 'en' | 'ar', n: number) => minutesInWords(course, language, n),
    /** Opens the more-time dialog for `n` minutes in all, as the player does. */
    askMoreTime: (n: number) => {
      void (
        player as unknown as { chrome: { askMoreTime(n: number): Promise<boolean> } }
      ).chrome.askMoreTime(n);
    },
  },
});
