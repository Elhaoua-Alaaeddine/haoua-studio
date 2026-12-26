import {
  allLanguageIds,
  captionsIn,
  isBaseLanguage,
  type LanguageId,
  languageOf,
  mediaIn,
  mediaSource,
  ownValue,
  parentLanguage,
  plainText,
  type RichText,
  type VideoObject,
} from '@haoua/course-format';
import { type ObjectAddress, scriptCaptions } from '@haoua/schema';
import { useId, useState } from 'react';
import { Button } from '../components/ui/button';
import { CheckboxField, FieldGroup } from '../components/ui/fields';
import { InfoTip } from '../components/ui/info-tip';
import { NativeSelect } from '../components/ui/native-select';
import { useEditor } from '../editor/editor-context';
import { t } from '../i18n';
import { importCaptions, replaceVideo } from '../insert/insert-video';
import { withProgress } from '../lib/progress';
import { languageName } from '../translation/LanguageToggle';
import { CaptionsDialog } from './CaptionsDialog';

/** A length as minutes and seconds, such as 1:05. */
function length(ms: number): string {
  const seconds = Math.round(ms / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

/**
 * A video's own properties (stage Y, ADR 0030): its file, shared or one per language, when it
 * plays, its sound, how it fits its frame, and its captions in each language. Stage AP: every
 * course language, a dialect and an added language included, can have its own file and
 * captions; an added language plays its own or the shared file, never English's or Arabic's.
 */
export function VideoFields({ object, address }: { object: VideoObject; address: ObjectAddress }) {
  const { course, current, platform, editingLanguage, commit, notify } = useEditor();
  const startId = useId();
  const [editing, setEditing] = useState<LanguageId | null>(null);
  const fitId = useId();
  const nameOf = (id: LanguageId) => languageName(current, id);
  const languageNamed = nameOf(editingLanguage);
  const source = mediaSource(current, object.media, editingLanguage);
  const own = source === 'own';
  const key = mediaIn(current, object.media, editingLanguage);
  const file = current.assets.find((asset) => asset.key === key);
  const languages = allLanguageIds(current);
  const setFields = (fields: Parameters<typeof course.setObjectFields>[1]) =>
    commit(() => course.setObjectFields(address, fields));
  // Stage AE (ADR 0045): a scenario video's captions can start from its slide's script.
  const scenario = course.isScenarioVideo(address.slideId);
  const segments = scenario ? course.segments(address.slideId) : [];
  const lengthIn = (id: LanguageId) =>
    current.assets.find((asset) => asset.key === mediaIn(current, object.media, id))?.durationMs ??
    0;
  // A dialect's parts without words of their own use its language's.
  const fallbackOf = (id: LanguageId) => {
    const language = languageOf(current, id);
    return language === id ? undefined : language;
  };
  const scriptHas = (id: LanguageId) =>
    segments.some((segment) => {
      const words = (language: LanguageId | undefined) =>
        language ? plainText(ownValue<RichText>(segment.text, language) ?? []).trim() : '';
      return words(id) !== '' || words(fallbackOf(id)) !== '';
    });
  const fromScript = (id: LanguageId) => {
    const captions = scriptCaptions(segments, id, lengthIn(id), fallbackOf(id));
    if (captions.length === 0) return;
    commit(() => course.setVideoCaptions(address, id, captions));
    notify(t('video.captionsFromScript', { count: captions.length, language: nameOf(id) }));
  };

  const replace = async (variant: 'base' | LanguageId) => {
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

  const addCaptions = async (id: LanguageId) => {
    const path = await platform.pickCaptionFile();
    if (!path) return;
    const result = await importCaptions(course, platform, address, id, path);
    if (result.problem) notify(result.problem, 'problem');
    else {
      const values = { count: result.count, language: nameOf(id) };
      notify(
        result.skipped
          ? t('video.captionsImportedSkipped', { ...values, skipped: result.skipped })
          : t('video.captionsImported', values),
      );
    }
  };

  // What the file line says: its own, its language's (a dialect), the shared one, or none.
  const sourceText = own
    ? t('video.ownFile', { language: languageNamed })
    : source === 'base'
      ? languages.length > 2
        ? t('video.sharedFileAll')
        : t('video.sharedFile')
      : source
        ? t('video.languageFile', { language: nameOf(source) })
        : t('video.noFileIn', { language: languageNamed });
  // Replace changes the file this language plays: its own, its language's, or the shared one.
  const replaced: 'base' | LanguageId = own
    ? editingLanguage
    : source && source !== 'base'
      ? source
      : 'base';

  return (
    <FieldGroup title={t('props.typeVideo')}>
      <div className="grid gap-1 text-xs" data-video-file>
        <span className="text-muted-foreground">{sourceText}</span>
        <span dir="auto" className="break-all text-sm">
          {file
            ? t('video.fileAndLength', { name: file.name, length: length(file.durationMs ?? 0) })
            : t('video.noFile')}
        </span>
        <div className="flex flex-wrap gap-1">
          {(own || source !== null || isBaseLanguage(editingLanguage)) && (
            <Button size="sm" variant="outline" onClick={() => void replace(replaced)}>
              {t('video.replace')}
            </Button>
          )}
          {own ? (
            <Button
              size="sm"
              variant="ghost"
              onClick={() =>
                commit(() =>
                  course.transact(() => {
                    course.setMedia(address, editingLanguage, null);
                    course.setPoster(address, editingLanguage, null);
                  }),
                )
              }
            >
              {t('video.useShared', { language: languageNamed })}
            </Button>
          ) : (
            <Button size="sm" variant="ghost" onClick={() => void replace(editingLanguage)}>
              {t('video.addVersion', { language: languageNamed })}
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

      <fieldset
        aria-label={t('video.captions')}
        className="grid gap-1.5 text-xs"
        data-video-captions
      >
        <legend className="mb-1 flex items-center gap-1 text-muted-foreground">
          {t('video.captions')}
          <InfoTip
            about={t('video.captions')}
            text={[
              object.muted ? t('video.captionsHelpMuted') : t('video.captionsHelp'),
              ...(scenario ? [t('video.scriptHelp')] : []),
            ].join(' ')}
          />
        </legend>
        {languages.map((id) => {
          const ownCaptions = ownValue<unknown[]>(object.captions, id);
          const count = Array.isArray(ownCaptions) ? ownCaptions.length : 0;
          const name = nameOf(id);
          // A dialect without captions of its own shows its language's.
          const language = languageOf(current, id);
          const borrowed =
            count === 0 && language !== id ? captionsIn(current, object, language).length : 0;
          return (
            <div key={id} className="flex flex-wrap items-center gap-1" data-captions-language={id}>
              <span className="min-w-0 flex-1 text-sm">
                {count
                  ? t('video.captionCount', { language: name, count })
                  : borrowed
                    ? t('video.captionBorrowed', { language: name, from: nameOf(language) })
                    : t('video.captionNone', { language: name })}
              </span>
              <Button size="sm" variant="outline" onClick={() => void addCaptions(id)}>
                {t('video.importCaptions')}
                <span className="sr-only">{t('video.captionsFor', { language: name })}</span>
              </Button>
              {count === 0 && scriptHas(id) && (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={lengthIn(id) === 0}
                  title={lengthIn(id) === 0 ? t('video.scriptNeedsVideo') : undefined}
                  onClick={() => fromScript(id)}
                >
                  {t('video.startFromScript')}
                  <span className="sr-only">{t('video.captionsFor', { language: name })}</span>
                </Button>
              )}
              {count > 0 && (
                <Button size="sm" variant="outline" onClick={() => setEditing(id)}>
                  {t('captions.edit')}
                  <span className="sr-only">{t('video.captionsFor', { language: name })}</span>
                </Button>
              )}
              {count > 0 && (
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => commit(() => course.setVideoCaptions(address, id, null))}
                >
                  {t('video.removeCaptions')}
                  <span className="sr-only">{t('video.captionsFor', { language: name })}</span>
                </Button>
              )}
            </div>
          );
        })}
      </fieldset>
      {editing && (
        <CaptionsDialog
          title={t('captions.title', { language: nameOf(editing) })}
          onSave={(captions) => course.setVideoCaptions(address, editing, captions)}
          language={parentLanguage(current, editing)}
          languageId={editing}
          languageNamed={nameOf(editing)}
          captions={ownValue<VideoObject['captions']['en']>(object.captions, editing) ?? []}
          videoUrl={(() => {
            const key = mediaIn(current, object.media, editing);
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
