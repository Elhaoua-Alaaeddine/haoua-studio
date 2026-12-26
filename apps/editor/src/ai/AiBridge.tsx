import type { CourseDoc, Outline } from '@haoua/schema';
import { useEffect, useRef, useState } from 'react';
import { Button } from '../components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../components/ui/dialog';
import { Message } from '../components/ui/info-tip';
import { t } from '../i18n';
import { guideFor, outlineContext } from '../outline/outline';
import type { Platform } from '../platform/platform';
import { answerAiRequest } from './answer';
import { askForReview } from './review';

interface AiBridgeProps {
  platform: Platform;
  /** The open project's course, or null on the home screen. */
  course: CourseDoc | null;
  /** Opens New project for an AI app's outline; resolves with what to tell the app. */
  onNewProject(client: string, outline: Outline): Promise<string>;
}

/**
 * Answers AI apps for as long as the app runs (stage P, ADR 0037), and asks the author, once
 * per app, whether it may use Haoua, by the name the app reports.
 */
export function AiBridge({ platform, course, onNewProject }: AiBridgeProps) {
  const courseRef = useRef(course);
  courseRef.current = course;
  const newProjectRef = useRef(onNewProject);
  newProjectRef.current = onNewProject;
  const [asking, setAsking] = useState<{ client: string; answer(allowed: boolean): void } | null>(
    null,
  );

  useEffect(
    () =>
      platform.onAiRequest((request) =>
        answerAiRequest(request, {
          settings: () => platform.aiSettings(),
          allow: (client) =>
            new Promise<boolean>((resolve) => {
              setAsking({
                client,
                answer: (allowed) => {
                  setAsking(null);
                  void platform.decideAiApp(client, allowed).then(() => resolve(allowed));
                },
              });
            }),
          course: () => courseRef.current,
          outlineContext,
          guide: guideFor,
          review: askForReview,
          newProject: (client, outline) => newProjectRef.current(client, outline),
        }),
      ),
    [platform],
  );

  if (!asking) return null;
  return (
    <Dialog open onOpenChange={(open) => !open && asking.answer(false)}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t('ai.askTitle', { client: asking.client })}</DialogTitle>
          <DialogDescription>
            <Message text={t('ai.askWhat', { client: asking.client })} />
          </DialogDescription>
        </DialogHeader>
        <p className="text-muted-foreground text-sm">{t('ai.askCompany')}</p>
        <DialogFooter>
          <Button variant="outline" onClick={() => asking.answer(false)}>
            {t('ai.refuse')}
          </Button>
          <Button onClick={() => asking.answer(true)}>{t('ai.allow')}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
