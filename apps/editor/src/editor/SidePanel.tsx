import { Tabs, TabsContent, TabsList, TabsTrigger } from '../components/ui/tabs';
import { FindPanel } from '../find/FindPanel';
import { t } from '../i18n';
import { PropertiesPanel } from '../properties/PropertiesPanel';
import { DrawPanel } from '../quiz/DrawPanel';
import { QuestionPanel } from '../quiz/QuestionPanel';
import { ResultPanel } from '../quiz/ResultPanel';
import { ScriptPanel } from '../script/ScriptPanel';
import { TriggerPanel } from '../triggers/TriggerPanel';
import { editedSlide, isBackground } from './edited-slide';
import { type SideTab, useEditor } from './editor-context';

/**
 * The panel on the right, as in Storyline and PowerPoint: properties and triggers, on a
 * question or result slide its quiz settings as a form, and the slide's script (stage K).
 */
export function SidePanel() {
  const { current, slideId, sideTab, setSideTab } = useEditor();
  const slide = editedSlide(current, slideId);
  // The course background has no triggers, timeline or script: only its properties.
  const background = isBackground(slideId);
  const quiz = slide?.question
    ? 'question'
    : slide?.result
      ? 'result'
      : slide?.draw
        ? 'draw'
        : null;
  // The quiz tab exists on quiz slides only; elsewhere it falls back to Properties.
  const shown = background || (sideTab === 'quiz' && !quiz) ? 'properties' : sideTab;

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
          {!background && <TabsTrigger value="triggers">{t('triggers.title')}</TabsTrigger>}
          {quiz && (
            <TabsTrigger value="quiz">
              {t(
                quiz === 'question'
                  ? 'quiz.questionTab'
                  : quiz === 'draw'
                    ? 'draw.tab'
                    : 'quiz.resultTab',
              )}
            </TabsTrigger>
          )}
          {!background && <TabsTrigger value="script">{t('script.title')}</TabsTrigger>}
          <TabsTrigger value="find" title={t('find.title')}>
            {t('find.tab')}
          </TabsTrigger>
        </TabsList>
        <TabsContent value="properties">
          <PropertiesPanel />
        </TabsContent>
        <TabsContent value="triggers">
          <TriggerPanel />
        </TabsContent>
        <TabsContent value="script">
          <ScriptPanel />
        </TabsContent>
        <TabsContent value="find" forceMount className="data-[state=inactive]:hidden">
          <FindPanel />
        </TabsContent>
        {slide && quiz && (
          <TabsContent value="quiz">
            {slide.question && <QuestionPanel slide={slide} question={slide.question} />}
            {slide.result && <ResultPanel slide={slide} result={slide.result} />}
            {slide.draw && <DrawPanel slide={slide} draw={slide.draw} />}
          </TabsContent>
        )}
      </Tabs>
    </aside>
  );
}
