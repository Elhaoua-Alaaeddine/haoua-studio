import { t } from '../i18n';

export function App() {
  return (
    <main className="flex h-full flex-col items-center justify-center gap-2">
      <h1 className="font-semibold text-2xl">{t('app.name')}</h1>
      <p className="text-muted-foreground">{t('home.tagline')}</p>
    </main>
  );
}
