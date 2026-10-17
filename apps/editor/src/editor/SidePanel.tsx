import { Tabs, TabsContent, TabsList, TabsTrigger } from '../components/ui/tabs';
import { t } from '../i18n';
import { PropertiesPanel } from '../properties/PropertiesPanel';
import { QuestionPanel } from '../quiz/QuestionPanel';
import { ResultPanel } from '../quiz/ResultPanel';
import { TriggerPanel } from '../triggers/TriggerPanel';
import { type SideTab, useEditor } from './editor-context';

/**
 * The panel on the right, as in Storyline and PowerPoint: properties and triggers, and on a
 * question or result slide its quiz settings as a form.
 */
export function SidePanel() {
  const { current, slideId, sideTab, setSideTab } = useEditor();
  const slide = current.slides.find((candidate) => candidate.id === slideId);
  const quiz = slide?.question ? 'question' : slide?.result ? 'result' : null;
  // The quiz tab exists on quiz slides only; elsewhere it falls back to Properties.
  const shown = sideTab === 'quiz' && !quiz ? 'properties' : sideTab;

  return (
    <aside
      aria-label={t('side.region')}
      className="flex w-80 shrink-0 flex-col overflow-x-hidden overflow-y-auto border-s bg-background"
    >
      <Tabs
        value={shown}
        onValueChange={(tab) => setSideTab(tab as SideTab)}
        className="flex flex-col"
      >
        <TabsList className="m-2">
          <TabsTrigger value="properties">{t('props.title')}</TabsTrigger>
          <TabsTrigger value="triggers">{t('triggers.title')}</TabsTrigger>
          {quiz && (
            <TabsTrigger value="quiz">
              {t(quiz === 'question' ? 'quiz.questionTab' : 'quiz.resultTab')}
            </TabsTrigger>
          )}
        </TabsList>
        <TabsContent value="properties">
          <PropertiesPanel />
        </TabsContent>
        <TabsContent value="triggers">
          <TriggerPanel />
        </TabsContent>
        {slide && quiz && (
          <TabsContent value="quiz">
            {slide.question && <QuestionPanel slide={slide} question={slide.question} />}
            {slide.result && <ResultPanel slide={slide} result={slide.result} />}
          </TabsContent>
        )}
      </Tabs>
    </aside>
  );
}
