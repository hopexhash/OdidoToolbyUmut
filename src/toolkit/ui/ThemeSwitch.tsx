import { Monitor, Moon, Sun } from 'lucide-react';
import type { Settings } from '../core/settings';
import { useT } from '../i18n';
import { useStore } from '../state/store';
import { cx } from './components/ui';

const OPTIONS: { id: Settings['theme']; label: string; icon: JSX.Element }[] = [
  { id: 'light', label: 'Light', icon: <Sun size={15} /> },
  { id: 'dark', label: 'Dark', icon: <Moon size={15} /> },
  { id: 'system', label: 'System', icon: <Monitor size={15} /> },
];

/** Light / Dark / System — saved in settings (localStorage) and applied immediately. */
export function ThemeSwitch({ compact = false }: { compact?: boolean }) {
  const t = useT();
  const theme = useStore((s) => s.settings.theme);
  const update = useStore((s) => s.updateSettings);
  return (
    <div role="radiogroup" aria-label={t('Theme')} className="grid grid-cols-3 gap-1 rounded-xl bg-ink-100 p-1 dark:bg-ink-850">
      {OPTIONS.map((o) => {
        const on = theme === o.id;
        return (
          <button
            key={o.id}
            type="button"
            role="radio"
            aria-checked={on}
            aria-label={t(o.label)}
            onClick={() => update({ theme: o.id })}
            className={cx(
              'flex items-center justify-center gap-1.5 rounded-lg font-medium transition duration-150',
              compact ? 'h-9 text-[12.5px]' : 'h-10 text-[13px]',
              on ? 'bg-white text-ink-900 shadow-card dark:bg-ink-700 dark:text-ink-50' : 'text-ink-600 hover:text-ink-900 dark:text-ink-400 dark:hover:text-ink-100',
            )}
          >
            {o.icon}
            {t(o.label)}
          </button>
        );
      })}
    </div>
  );
}
