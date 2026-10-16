import { t } from '../i18n';
import { PropertiesPanel } from '../properties/PropertiesPanel';

/** The panel on the right: the selected object's properties. */
export function SidePanel() {
  return (
    <aside
      aria-label={t('side.region')}
      className="flex w-72 shrink-0 flex-col overflow-y-auto border-s bg-background"
    >
      <h2 className="px-3 pt-3 pb-1 font-semibold text-sm">{t('props.title')}</h2>
      <PropertiesPanel />
    </aside>
  );
}
