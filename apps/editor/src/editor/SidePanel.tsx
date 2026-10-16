import { Tabs, TabsContent, TabsList, TabsTrigger } from '../components/ui/tabs';
import { t } from '../i18n';
import { PropertiesPanel } from '../properties/PropertiesPanel';
import { TriggerPanel } from '../triggers/TriggerPanel';

/** The panel on the right, as in Storyline and PowerPoint: properties and triggers. */
export function SidePanel() {
  return (
    <aside
      aria-label={t('side.region')}
      className="flex w-80 shrink-0 flex-col overflow-x-hidden overflow-y-auto border-s bg-background"
    >
      <Tabs defaultValue="properties" className="flex flex-col">
        <TabsList className="m-2">
          <TabsTrigger value="properties">{t('props.title')}</TabsTrigger>
          <TabsTrigger value="triggers">{t('triggers.title')}</TabsTrigger>
        </TabsList>
        <TabsContent value="properties">
          <PropertiesPanel />
        </TabsContent>
        <TabsContent value="triggers">
          <TriggerPanel />
        </TabsContent>
      </Tabs>
    </aside>
  );
}
