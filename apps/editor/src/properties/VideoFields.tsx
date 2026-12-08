import {
  LANGUAGES,
  type Language,
  plainText,
  resolveMedia,
  type VideoObject,
} from '@haoua/course-format';
import { type ObjectAddress, scriptCaptions } from '@haoua/schema';
import { useId, useState } from 'react';
import { Button } from '../components/ui/button';
import { CheckboxField, FieldGroup } from '../components/ui/fields';
import { NativeSelect } from '../components/ui/native-select';
import { useEditor } from '../editor/editor-context';
import { t } from '../i18n';
import { importCaptions, replaceVideo } from '../insert/insert-video';
import { withProgress } from '../lib/progress';
import { LANGUAGE_NAMES } from '../translation/gaps';
import { CaptionsDialog } from './CaptionsDialog';

/** A length as minutes and seconds, such as 1:05. */
function length(ms: number): string {
  const seconds = Math.round(ms / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

/**
 * A video's own properties (stage Y, ADR 0030): its file, shared or one per language, when it
 * plays, its sound, how it fits its frame, and its captions in each language.
 */
export function VideoFields({ object, address }: { object: VideoObject; address: ObjectAddress }) {
  const { course, current, platform, language, commit, notify } = useEditor();
  const startId = useId();
  const [editing, setEditing] = useState<Language | null>(null);
  const fitId = useId();
  const languageName = t(LANGUAGE_NAMES[language]);
  const own = object.media[language];
  const key = resolveMedia(object.media, language);
  const file = current.assets.find((asset) => asset.key === key);
  const setFields = (fields: Parameters<typeof course.setObjectFields>[1]) =>
    commit(() => course.setObjectFields(address, fields));
  // Stage AE (ADR 0045): a scenario video's captions can start from its slide's script.
  const scenario = course.isScenarioVideo(address.slideId);
  const segments = scenario ? course.segments(address.slideId) : [];
  const lengthIn = (captionLanguage: Language) =>
    current.assets.find((asset) => asset.key === resolveMedia(object.media, captionLanguage))
      ?.durationMs ?? 0;
  const fromScript = (captionLanguage: Language) => {
    const captions = scriptCaptions(segments, captionLanguage, lengthIn(captionLanguage));
    if (captions.length === 0) return;
    commit(() => course.setVideoCaptions(address, captionLanguage, captions));
    notify(
      t('video.captionsFromScript', {
        count: captions.length,
        language: t(LANGUAGE_NAMES[captionLanguage]),
      }),
    );
  };

  const replace = async (variant: 'base' | Language) => {
    const path = await platform.pickVideoFile();
    if (!path) return;
    const problem = await withProgress(
      notify,
      t('video.adding'),
      () => replaceVideo(course, platform, address, variant, path),
      () => t('video.replaced'),
    );
    if (problem) notify(problem, 'problem');
  };

  const addCaptions = async (captionLanguage: Language) => {
    const path = await platform.pickCaptionFile();
    if (!path) return;
    const result = await importCaptions(course, platform, address, captionLanguage, path);
    if (result.problem) notify(result.problem, 'problem');
    else {
      const values = { count: result.count, language: t(LANGUAGE_NAMES[captionLanguage]) };
      notify(
        result.skipped
          ? t('video.captionsImportedSkipped', { ...values, skipped: result.skipped })
          : t('video.captionsImported', values),
      );
    }
  };

  return (
    <FieldGroup title={t('props.typeVideo')}>
      <div className="grid gap-1 text-xs" data-video-file>
        <span className="text-muted-foreground">
          {own ? t('video.ownFile', { language: languageName }) : t('video.sharedFile')}
        </span>
        <span dir="auto" className="break-all text-sm">
          {file
            ? t('video.fileAndLength', { name: file.name, length: length(file.durationMs ?? 0) })
            : t('video.noFile')}
        </span>
        <div className="flex flex-wrap gap-1">
          <Button size="sm" variant="outline" onClick={() => void replace(own ? language : 'base')}>
            {t('video.replace')}
          </Button>
          {own ? (
            <Button
              size="sm"
              variant="ghost"
              onClick={() =>
                commit(() =>
                  course.transact(() => {
                    course.setMedia(address, language, null);
                    course.setPoster(address, language, null);
                  }),
                )
              }
            >
              {t('video.useShared', { language: languageName })}
            </Button>
          ) : (
            <Button size="sm" variant="ghost" onClick={() => void replace(language)}>
              {t('video.addVersion', { language: languageName })}
            </Button>
          )}
        </div>
      </div>

      <label htmlFor={startId} className="grid gap-1 text-xs">
        <span className="text-muted-foreground">{t('video.start')}</span>
        <NativeSelect
          id={startId}
          value={object.start}
          onChange={(event) =>
            setFields({ start: event.target.value === 'trigger' ? 'trigger' : 'timeline' })
          }
        >
          <option value="timeline">{t('video.startTimeline')}</option>
          <option value="trigger">{t('video.startTrigger')}</option>
        </NativeSelect>
      </label>
      <label htmlFor={fitId} className="grid gap-1 text-xs">
        <span className="text-muted-foreground">{t('video.fit')}</span>
        <NativeSelect
          id={fitId}
          value={object.fit}
          onChange={(event) =>
            setFields({ fit: event.target.value === 'cover' ? 'cover' : 'contain' })
          }
        >
          <option value="contain">{t('pictures.fitContain')}</option>
          <option value="cover">{t('pictures.fitCover')}</option>
        </NativeSelect>
      </label>
      <CheckboxField
        label={t('video.muted')}
        checked={object.muted}
        onChange={(muted) => setFields({ muted })}
      />

      <fieldset className="grid gap-1.5 text-xs" data-video-captions>
        <legend className="mb-1 text-muted-foreground">{t('video.captions')}</legend>
        {LANGUAGES.map((captionLanguage) => {
          const count = object.captions[captionLanguage].length;
          const name = t(LANGUAGE_NAMES[captionLanguage]);
          return (
            <div key={captionLanguage} className="flex flex-wrap items-center gap-1">
              <span className="min-w-0 flex-1 text-sm">
                {count
                  ? t('video.captionCount', { language: name, count })
                  : t('video.captionNone', { language: name })}
              </span>
              <Button size="sm" variant="outline" onClick={() => void addCaptions(captionLanguage)}>
                {t('video.importCaptions')}
                <span className="sr-only">{t('video.captionsFor', { language: name })}</span>
              </Button>
              {count === 0 &&
                segments.some((segment) => plainText(segment.text[captionLanguage]).trim()) && (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={lengthIn(captionLanguage) === 0}
                    title={
                      lengthIn(captionLanguage) === 0 ? t('video.scriptNeedsVideo') : undefined
                    }
                    onClick={() => fromScript(captionLanguage)}
                  >
                    {t('video.startFromScript')}
                    <span className="sr-only">{t('video.captionsFor', { language: name })}</span>
                  </Button>
                )}
              {count > 0 && (
                <Button size="sm" variant="outline" onClick={() => setEditing(captionLanguage)}>
                  {t('captions.edit')}
                  <span className="sr-only">{t('video.captionsFor', { language: name })}</span>
                </Button>
              )}
              {count > 0 && (
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() =>
                    commit(() => course.setVideoCaptions(address, captionLanguage, null))
                  }
                >
                  {t('video.removeCaptions')}
                  <span className="sr-only">{t('video.captionsFor', { language: name })}</span>
                </Button>
              )}
            </div>
          );
        })}
        <p className="text-muted-foreground">
          {object.muted ? t('video.captionsHelpMuted') : t('video.captionsHelp')}
        </p>
        {scenario && <p className="text-muted-foreground">{t('video.scriptHelp')}</p>}
      </fieldset>
      {editing && (
        <CaptionsDialog
          title={t('captions.title', { language: t(LANGUAGE_NAMES[editing]) })}
          onSave={(captions) => course.setVideoCaptions(address, editing, captions)}
          language={editing}
          captions={object.captions[editing]}
          videoUrl={(() => {
            const key = resolveMedia(object.media, editing);
            return key ? platform.assetUrl(key) : null;
          })()}
          durationMs={lengthIn(editing)}
          name={file?.name.replace(/\.[^.]+$/, '') || object.name}
          onClose={() => setEditing(null)}
        />
      )}
    </FieldGroup>
  );
}
