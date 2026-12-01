import { useStore } from '../state/store';
import { useT } from '../i18n';
import { cx } from './components/ui';

/** NL / EN switch for the toolkit interface (saved in settings, applied immediately). */
export function LanguageSwitch({ size = 'md' }: { size?: 'sm' | 'md' }) {
  const t = useT();
  const lang = useStore((s) => s.settings.uiLanguage);
  const update = useStore((s) => s.updateSettings);
  const opts = [
    { id: 'nl' as const, short: 'NL', long: 'Nederlands' },
    { id: 'en' as const, short: 'EN', long: 'English' },
  ];
  return (
    <div role="radiogroup" aria-label={t('Toolkit language')} className={cx('grid grid-cols-2 gap-1 rounded-xl bg-ink-100 p-1 dark:bg-ink-850', size === 'sm' && 'rounded-lg p-0.5')}>
      {opts.map((o) => {
        const on = lang === o.id;
        return (
          <button
            key={o.id}
            type="button"
            role="radio"
            aria-checked={on}
            aria-label={o.long}
            title={o.long}
            onClick={() => update({ uiLanguage: o.id })}
            className={cx(
              'flex items-center justify-center rounded-lg font-semibold transition duration-150',
              size === 'sm' ? 'h-7 px-2.5 text-[12px] rounded-md' : 'h-9 gap-1.5 px-3 text-[13px]',
              on ? 'bg-white text-ink-900 shadow-card dark:bg-ink-700 dark:text-ink-50' : 'text-ink-600 hover:text-ink-900 dark:text-ink-400 dark:hover:text-ink-100',
            )}
          >
            {size === 'sm' ? o.short : o.long}
          </button>
        );
      })}
    </div>
  );
}
