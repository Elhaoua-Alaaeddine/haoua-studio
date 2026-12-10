import { useRef } from 'react';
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
import { shownSize, usePanelSize, useWindowSize } from './panel-size';
import { ResizeHandle, useContentWidth } from './ResizeHandle';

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
  // Resizable from its start edge, never narrower than its tabs (Session 3 findings 7, 8).
  const [width, setWidth, resetWidth] = usePanelSize('side');
  const tabs = useRef<HTMLDivElement>(null);
  // The tabs' margins (m-2 on both sides) and the panel's border.
  const floor = useContentWidth(tabs, 17);
  const shownWidth = shownSize('side', width, useWindowSize().width, floor);

  return (
    <aside
      aria-label={t('side.region')}
      style={{ width: shownWidth }}
      className="relative flex shrink-0 flex-col border-s bg-background"
    >
      <ResizeHandle
        panel="side"
        edge="start"
        size={shownWidth}
        floor={floor}
        label={t('panels.resizeSide')}
        onResize={setWidth}
        onReset={resetWidth}
      />
      <Tabs
        value={shown}
        onValueChange={(tab) => setSideTab(tab as SideTab)}
        className="flex min-h-0 flex-1 flex-col overflow-x-hidden overflow-y-auto"
      >
        <TabsList ref={tabs} className="m-2 w-max shrink-0 self-start">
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
