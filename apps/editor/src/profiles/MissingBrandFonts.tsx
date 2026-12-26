import type { CustomFont } from '@haoua/course-format';
import type { ClientProfile } from '@haoua/schema';
import { useState } from 'react';
import { Button } from '../components/ui/button';
import { Message } from '../components/ui/info-tip';
import { customFontOf } from '../fonts/course-fonts';
import { useInstalledFonts } from '../fonts/FontMenu';
import { t } from '../i18n';
import type { ImportedFont, Platform } from '../platform/platform';
import { missingBrandFonts, withBrandFont } from './profiles';

/** No letters asked about: the menu of this computer's fonts only needs their names. */
const NO_LETTERS = {};

/**
 * ADR 0061 (user, 24 Dec 2026): a brand font the profile names but no longer carries, as 0.8.9
 * saved profiles 0.8.10 had given one, said in words, with one click to put it back: "Pick it
 * again" when this computer has the font, else "Add a font file…". Fonts are copied through
 * the open project, so without one the author is asked to open a course.
 */
export function MissingBrandFonts({
  platform,
  profile,
  canAdd,
  onAdded,
}: {
  platform: Platform;
  profile: ClientProfile;
  /** A project is open, which the font's files are copied through. */
  canAdd: boolean;
  /** The profile with the font back in it, and the family it was missing. */
  onAdded(profile: ClientProfile, family: string): Promise<void> | void;
}) {
  const missing = missingBrandFonts(profile);
  const installed = useInstalledFonts(platform, NO_LETTERS);
  const [busy, setBusy] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  if (missing.length === 0) return null;

  const add = async (family: string, from: () => Promise<ImportedFont | null>) => {
    setBusy(family);
    setProblem(null);
    try {
      const font = await from();
      if (!font) return;
      const kept: CustomFont = customFontOf(font);
      await onAdded(withBrandFont(profile, family, kept), family);
    } catch (error) {
      setProblem(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(null);
    }
  };
  const fromComputer = (family: string) => () => platform.importInstalledFont(family);
  const fromFile = (family: string) => async () => {
    const path = await platform.pickFontFile();
    if (!path) return null;
    const fonts = await platform.importFontFile(path);
    return (
      fonts.find((font) => font.family.toLowerCase() === family.toLowerCase()) ?? fonts[0] ?? null
    );
  };

  return (
    <div className="grid gap-2">
      {missing.map((family) => {
        const onComputer = installed?.some(
          (font) => font.family.toLowerCase() === family.toLowerCase(),
        );
        return (
          <div
            key={family}
            role="note"
            data-missing-brand-font={family}
            className="grid gap-2 rounded-md border border-amber-500/50 bg-amber-500/10 p-3 text-sm"
          >
            <p>
              <Message text={t('profiles.missingFont', { family })} />
            </p>
            {!canAdd ? (
              <p className="text-muted-foreground">{t('profiles.missingFontOpenCourse')}</p>
            ) : installed === null ? null : (
              <div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={busy !== null}
                  aria-busy={busy === family || undefined}
                  onClick={() =>
                    void add(family, onComputer ? fromComputer(family) : fromFile(family))
                  }
                >
                  {onComputer ? t('profiles.pickAgain') : t('fonts.addFile')}
                </Button>
              </div>
            )}
          </div>
        );
      })}
      {problem && (
        <p role="alert" className="text-destructive text-sm">
          <Message text={problem} />
        </p>
      )}
    </div>
  );
}
