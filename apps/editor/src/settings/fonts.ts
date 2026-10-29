import type { Language } from '@haoua/course-format';

/**
 * The fonts Haoua ships (decision 10; six more on 29 Oct). A package carries only those its
 * course uses. The Arabic fonts have Latin letters too, so English can use them.
 */
const ARABIC_FONTS = ['Tajawal', 'Cairo', 'IBM Plex Sans Arabic'];
export const FONTS: Record<Language, string[]> = {
  en: [
    'Raleway',
    'Montserrat',
    'IBM Plex Sans',
    'Open Sans',
    'Lato',
    'Titillium Web',
    ...ARABIC_FONTS,
  ],
  ar: ARABIC_FONTS,
};
