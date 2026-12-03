import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle, Check, CheckCircle2, ClipboardPen, FileText, Info, Maximize2, Minimize2, Minus, PhoneCall, RefreshCw,
  Settings as SettingsIcon, Sparkles, Ticket, X, Laptop, Menu, PanelLeftClose, PanelLeftOpen, ArrowLeft, Eraser, Sun, Moon,
} from 'lucide-react';
import { getBoot, VERSION } from '../boot';
import { useT } from '../i18n';
import { hostAllowed } from '../core/settings';
import { quickSignature } from '../core/sn/context';
import { useDerived, useStore, type TabId } from '../state/store';
import { Badge, Button, cx, IconButton, ProgressRing, Tooltip } from './components/ui';
import { OdidoLogo } from '../../shared/OdidoLogo';
import { useHw } from '../state/hwStore';
import { FloatingWindow, type WindowControls } from './FloatingWindow';
import { OutputPanel } from './OutputPanel';
import { AuthorizeScreen } from './AuthorizeScreen';
import { visibility } from './visibility';
import { hardwareOnly, isStandalone } from '../env';
import { PasteDialog } from './PasteDialog';
import { ThemeSwitch } from './ThemeSwitch';
import { LanguageSwitch } from './LanguageSwitch';
import { ClipboardPaste } from 'lucide-react';
import { TicketTab } from './tabs/TicketTab';
import { ContactTab } from './tabs/ContactTab';
import { UpdateTab } from './tabs/UpdateTab';
import { TemplatesTab } from './tabs/TemplatesTab';
import { AssistantTab } from './tabs/AssistantTab';
import { SettingsTab } from './tabs/SettingsTab';
import { HardwareFormsTab } from './tabs/HardwareFormsTab';

const NAV: { id: TabId; label: string; icon: (s: number) => JSX.Element }[] = [
  { id: 'ticket', label: 'Ticket', icon: (s) => <Ticket size={s} /> },
  { id: 'contact', label: 'Contact User', icon: (s) => <PhoneCall size={s} /> },
  { id: 'update', label: 'Update Ticket', icon: (s) => <ClipboardPen size={s} /> },
  { id: 'templates', label: 'Templates', icon: (s) => <FileText size={s} /> },
  { id: 'assistant', label: 'AI Assistant', icon: (s) => <Sparkles size={s} /> },
  { id: 'hardware', label: 'Hardware Forms', icon: (s) => <Laptop size={s} /> },
  { id: 'settings', label: 'Settings', icon: (s) => <SettingsIcon size={s} /> },
];

function useDarkMode() {
  const theme = useStore((s) => s.settings.theme);
  const [sysDark, setSysDark] = useState(() => window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false);
  useEffect(() => {
    const mq = window.matchMedia?.('(prefers-color-scheme: dark)');
    if (!mq) return;
    const h = (e: MediaQueryListEvent) => setSysDark(e.matches);
    mq.addEventListener?.('change', h);
    return () => mq.removeEventListener?.('change', h);
  }, []);
  const dark = theme === 'dark' || (theme === 'system' && sysDark);
  useEffect(() => {
    if (!isStandalone()) return;
    const html = document.documentElement;
    html.classList.toggle('tk-dark', dark);
    html.style.colorScheme = dark ? 'dark' : 'light';
    html.style.background = dark ? 'rgb(var(--ink-950))' : 'rgb(var(--ink-50))';
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#1d1d1d' : '#ffffff');
  }, [dark]);
  return dark;
}

function useAuthorized() {
  const allowed = useStore((s) => s.settings.allowedDomains);
  return useMemo(() => {
    const boot = getBoot();
    const explicit = [...boot.domains.filter((d) => !d.trim().startsWith('*')), ...allowed];
    return isStandalone() || hostAllowed(location.hostname, explicit);
  }, [allowed]);
}

/** Watches for ticket navigation (Workspace tabs, Next Experience iframe, classic) and rescans. */
function useAutoRescan(enabled: boolean) {
  const rescan = useStore((s) => s.rescan);
  const auto = useStore((s) => s.settings.autoRescan);
  useEffect(() => {
    if (!enabled) return;
    rescan();
    if (!auto) return;
    let last = quickSignature();
    let timer: number | undefined;
    const iv = window.setInterval(() => {
      const sig = quickSignature();
      if (sig !== last) {
        last = sig;
        window.clearTimeout(timer);
        timer = window.setTimeout(() => rescan(), 900);
      }
    }, 1500);
    const unsub = visibility.subscribe((v) => v && rescan());
    return () => {
      window.clearInterval(iv);
      window.clearTimeout(timer);
      unsub();
    };
  }, [enabled, auto, rescan]);
}

/** open → closing (exit animation) → closed */
function useOpenState() {
  const [phase, setPhase] = useState<'open' | 'closing' | 'closed'>(visibility.get() ? 'open' : 'closed');
  useEffect(() => {
    let t: number | undefined;
    const u = visibility.subscribe((v) => {
      window.clearTimeout(t);
      if (v) setPhase('open');
      else {
        setPhase('closing');
        t = window.setTimeout(() => setPhase('closed'), 170);
      }
    });
    return () => {
      u();
      window.clearTimeout(t);
    };
  }, []);
  return phase;
}

export function App() {
  const dark = useDarkMode();
  const authorized = useAuthorized();
  const phase = useOpenState();
  useAutoRescan(authorized && !isStandalone());

  if (phase === 'closed') return null;
  return (
    <div className={cx(dark && 'tk-dark')}>
      <div className="tk-root font-sans text-ink-900 dark:text-ink-100">
        <FloatingWindow fill={isStandalone()} closing={phase === 'closing'} minimizedView={(c) => <MiniBar controls={c} />}>
          {(c) => (
            <>
              <Header controls={c} authorized={authorized} />
              {authorized ? <Body width={c.width} /> : <AuthorizeScreen />}
              {isStandalone() && <PasteDialog />}
              <Toasts />
            </>
          )}
        </FloatingWindow>
      </div>
    </div>
  );
}

/** Odido logo (or the official logo uploaded in Hardware Forms → Form settings) + product name. */
function Brand({ compact = false, small = false }: { compact?: boolean; small?: boolean }) {
  const t = useT();
  const custom = useHw((s) => s.prefs.logo);
  return (
    <div className={cx('flex shrink-0 items-center', small ? 'gap-2' : 'gap-3')}>
      {custom ? (
        <img src={custom} alt="Odido" className={cx('w-auto object-contain', small ? 'h-5 max-w-[72px]' : 'h-7 max-w-[110px]')} />
      ) : (
        <OdidoLogo height={small ? 16 : compact ? 20 : 24} className="shrink-0" />
      )}
      <span className={cx('w-px shrink-0 bg-ink-200 dark:bg-ink-700', small ? 'h-6' : 'h-7')} />
      <div className="flex min-w-0 flex-col leading-tight">
        <span className={cx('whitespace-nowrap font-semibold', small ? 'text-body' : 'text-control')}>ITSM Toolkit</span>
        {!compact && <span className={cx('whitespace-nowrap text-ink-500 dark:text-ink-400', small ? 'text-micro' : 'text-micro')}>{t('Version')} {VERSION}</span>}
      </div>
    </div>
  );
}

function MiniBar({ controls }: { controls: WindowControls }) {
  const t = useT();
  const snap = useStore((s) => s.snapshot);
  const { completion } = useDerived();
  return (
    <div
      {...controls.dragHandleProps}
      className="flex w-[380px] cursor-grab items-center gap-3 rounded-2xl border border-ink-200/80 bg-white/95 py-2.5 pl-3 pr-2 shadow-window backdrop-blur active:cursor-grabbing dark:border-ink-700 dark:bg-ink-925/95"
    >
      <div className="min-w-0 flex-1">
        <Brand compact />
        <div className="mt-0.5 truncate pl-[86px] text-help text-ink-500">{snap?.fields.number?.display || t('No ticket detected')}</div>
      </div>
      <ProgressRing pct={completion.pct} />
      <IconButton label={t('Restore window')} onClick={controls.toggleMin} tipSide="top">
        <Maximize2 size={15} />
      </IconButton>
      <IconButton label={t('Close')} onClick={() => visibility.set(false)} tipSide="top" tipAlign="right">
        <X size={17} />
      </IconButton>
    </div>
  );
}

/** One-click light/dark switch for the header (the "System" option stays in Settings). */
function ThemeToggle() {
  const t = useT();
  const theme = useStore((s) => s.settings.theme);
  const dark = useDarkMode();
  return (
    <IconButton
      label={dark ? t('Switch to light mode') : t('Switch to dark mode')}
      tipAlign="right"
      aria-pressed={dark}
      onClick={() => useStore.getState().updateSettings({ theme: dark ? 'light' : 'dark' })}
      data-theme-current={theme}
    >
      {dark ? <Sun size={18} /> : <Moon size={18} />}
    </IconButton>
  );
}

/** Web version with only Hardware Forms: language, settings and paste live in the header. */
function HardwareOnlyActions({ narrow, width }: { narrow: boolean; width: number }) {
  const t = useT();
  const tab = useStore((s) => s.tab);
  const setTab = useStore((s) => s.setTab);
  const inSettings = tab === 'settings';
  return (
    <div data-nodrag className={cx('ml-auto flex shrink-0 items-center', narrow ? 'gap-0.5' : 'gap-2.5')}>
      <LanguageSwitch size="sm" />
      {/* Below 1024px "Clear form" sits at the top of the form itself (see HardwareFormsTab). */}
      {!inSettings && width >= 1024 && (
        <Button
          variant="secondary"
          icon={<Eraser size={16} />}
          className="shrink-0"
          onClick={() => {
            if (confirm(t('Clear the whole form?'))) useHw.getState().clear();
          }}
        >
          {t('Clear form')}
        </Button>
      )}
      <ThemeToggle />
      <IconButton
        label={inSettings ? t('Back to the hardware form') : t('Settings')}
        tipAlign="right"
        aria-pressed={inSettings}
        onClick={() => setTab(inSettings ? 'hardware' : 'settings')}
        className={cx(inSettings && '!bg-brand-50 !text-brand-700 dark:!bg-brand-400/15 dark:!text-brand-200')}
      >
        <SettingsIcon size={18} />
      </IconButton>
      {!narrow && (
        <Button variant="primary" icon={<ClipboardPaste size={16} />} className="shrink-0" onClick={() => useStore.getState().setPasteOpen(true)}>
          {t('Paste from ServiceNow')}
        </Button>
      )}
    </div>
  );
}

/** Desktop/tablet: folds the section menu on the left away (and back). The choice is remembered. */
function SidebarToggle() {
  const t = useT();
  const hidden = useStore((s) => s.settings.sidebarHidden);
  const label = hidden ? t('Show menu') : t('Hide menu');
  return (
    <span data-nodrag className="-ml-1 shrink-0">
      <IconButton label={label} tipAlign="left" aria-expanded={!hidden} onClick={() => useStore.getState().updateSettings({ sidebarHidden: !hidden })}>
        {hidden ? <PanelLeftOpen size={19} /> : <PanelLeftClose size={19} />}
      </IconButton>
    </span>
  );
}

function Header({ controls, authorized }: { controls: WindowControls; authorized: boolean }) {
  const t = useT();
  const { snapshot, scanning, rescan, tab } = useStore();
  const { completion } = useDerived();
  const boot = getBoot();
  const number = snapshot?.fields.number?.display;
  const narrow = controls.width < 560;
  return (
    <div
      {...controls.dragHandleProps}
      className={cx(
        'flex shrink-0 select-none items-center border-b border-ink-200/70 bg-white dark:border-ink-800 dark:bg-ink-925',
        isStandalone() ? 'cursor-auto' : 'cursor-grab active:cursor-grabbing',
        narrow ? 'h-14 gap-2 px-3 pt-[env(safe-area-inset-top)]' : 'h-[60px] gap-3 px-4',
      )}
    >
      {authorized && controls.width >= 768 && !hardwareOnly() && <SidebarToggle />}
      <Brand small={narrow} compact={narrow && hardwareOnly()} />
      {authorized && !hardwareOnly() && (
        <div className="ml-3 hidden min-w-0 items-center gap-2 sm:flex">
          {number ? (
            <Badge tone="blue" icon={<Ticket size={13} />} className="!px-3 !py-1 !text-body">
              {number}
            </Badge>
          ) : (
            <Badge tone="amber" icon={<AlertTriangle size={13} />}>
              {t('No ticket detected')}
            </Badge>
          )}
        </div>
      )}
      <div className="flex-1" />
      {boot.bookmarkletOutdated && (
        <Badge tone="amber" icon={<Info size={13} />}>
          {t('Bookmark update available')}
        </Badge>
      )}
      {authorized && tab !== 'hardware' && !narrow && !hardwareOnly() && (
        <Tooltip label={completion.missing.length ? `${t('Still to do')}: ${completion.missing.map((m) => t(m)).join(', ')}` : t('Everything is filled in')} align="right">
          <span className="flex items-center gap-2 rounded-full py-1 pl-1 pr-3 hover:bg-ink-50 dark:hover:bg-ink-850" tabIndex={0}>
            <ProgressRing pct={completion.pct} />
            <span className="hidden text-help font-medium text-ink-600 md:inline dark:text-ink-300">{t('complete')}</span>
          </span>
        </Tooltip>
      )}
      {hardwareOnly() ? (
        <HardwareOnlyActions narrow={narrow} width={controls.width} />
      ) : (
        !narrow && (
          <div data-nodrag className="hidden xl:block">
            <LanguageSwitch size="sm" />
          </div>
        )
      )}
      {hardwareOnly() ? null : isStandalone() ? (
        <Button
          variant="primary"
          size={narrow ? 'sm' : 'md'}
          icon={<ClipboardPaste size={narrow ? 15 : 16} />}
          aria-label={t('Paste from ServiceNow')}
          className={cx('shrink-0', narrow && '!h-9 !px-3')}
          onClick={() => useStore.getState().setPasteOpen(true)}
        >
          {narrow ? t('Paste') : t('Paste from ServiceNow')}
        </Button>
      ) : (
      <div className="flex items-center gap-0.5">
        {authorized && (
          <IconButton label={t('Read the ticket again')} onClick={() => rescan()}>
            <RefreshCw size={17} className={cx(scanning && 'animate-spin')} />
          </IconButton>
        )}
        <IconButton label={t('Minimize')} onClick={controls.toggleMin}>
          <Minus size={18} />
        </IconButton>
        <IconButton label={controls.maximized ? t('Restore window') : t('Maximize')} onClick={controls.toggleMax}>
          {controls.maximized ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
        </IconButton>
        <IconButton label={t('Close (click the bookmark to reopen)')} tipAlign="right" onClick={() => visibility.set(false)} className="hover:!bg-rose-50 hover:!text-rose-600 dark:hover:!bg-rose-500/15">
          <X size={19} />
        </IconButton>
      </div>
      )}
    </div>
  );
}

function Stepper({ compact }: { compact: boolean }) {
  const t = useT();
  const { steps } = useDerived();
  const setTab = useStore((s) => s.setTab);
  const pulse = useStore((s) => s.pulseOutput);
  const tab = useStore((s) => s.tab);
  const done = steps.filter((s) => s.done).length;
  const next = steps.find((s) => !s.done);
  return (
    <div className="flex shrink-0 items-center gap-1 border-b border-ink-200/70 bg-white/60 px-3 py-2 sm:px-4 sm:py-2.5 dark:border-ink-800 dark:bg-ink-925/60">
      <ol className="tk-noscroll flex min-w-0 flex-1 items-center gap-1 overflow-x-auto">
        {steps.map((s, i) => {
          const current = s === next;
          const active = s.tab === tab;
          return (
            <li key={s.id} className="flex min-w-0 items-center">
              <button
                type="button"
                onClick={() => (s.tab ? setTab(s.tab) : pulse())}
                aria-current={current ? 'step' : undefined}
                title={`${t('Step')} ${s.id}: ${t(s.label)}`}
                className={cx(
                  'flex min-w-0 items-center gap-2 rounded-full py-1 pl-1 pr-2.5 text-help font-medium transition duration-150',
                  active ? 'bg-ink-100 dark:bg-ink-800' : 'hover:bg-ink-100/70 dark:hover:bg-ink-850',
                  s.done ? 'text-ink-800 dark:text-ink-100' : current ? 'text-ink-900 dark:text-white' : 'text-ink-600 dark:text-ink-400',
                )}
              >
                <span
                  className={cx(
                    'flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-micro font-semibold transition duration-300',
                    s.done ? 'bg-emerald-600 text-white' : current ? 'bg-brand-600 text-white' : 'border border-ink-300 bg-white text-ink-500 dark:border-ink-700 dark:bg-ink-850 dark:text-ink-400',
                  )}
                >
                  {s.done ? <Check size={13} strokeWidth={3} /> : s.id}
                </span>
                {(!compact || current) && <span className="truncate">{t(s.label)}</span>}
              </button>
              {i < steps.length - 1 && <span className={cx('mx-0.5 h-px w-3 shrink-0', s.done ? 'bg-emerald-300' : 'bg-ink-200 dark:bg-ink-700')} />}
            </li>
          );
        })}
      </ol>
      <span className="ml-2 hidden shrink-0 text-help font-medium text-ink-500 lg:inline">{t('{n} of 6 done', { n: done })}</span>
    </div>
  );
}

function Body({ width }: { width: number }) {
  const t = useT();
  const lang = useStore((s) => s.settings.uiLanguage);
  const tab = useStore((s) => s.tab);
  const setTab = useStore((s) => s.setTab);
  const sidebarHidden = useStore((s) => s.settings.sidebarHidden);
  const showOutputSide = width >= 1000;
  const labels = width >= 860;
  const mobile = width < 768;
  const content = {
    ticket: <TicketTab />,
    contact: <ContactTab />,
    update: <UpdateTab />,
    templates: <TemplatesTab />,
    assistant: <AssistantTab />,
    hardware: <HardwareFormsTab />,
    settings: <SettingsTab />,
  }[tab];
  if (hardwareOnly())
    return (
      <main key={tab} className={cx('min-h-0 min-w-0 flex-1 animate-tk-rise overflow-y-auto overflow-x-hidden bg-ink-50 dark:bg-ink-950', mobile ? 'px-4 pb-6 pt-5' : 'px-5 py-6 lg:px-7')}>
        <div className={cx('mx-auto', tab === 'settings' ? 'max-w-[760px]' : 'max-w-[1440px]')}>
          {tab === 'settings' && (
            <Button variant="ghost" size="sm" icon={<ArrowLeft size={15} />} className="-ml-2 mb-3" onClick={() => setTab('hardware')}>
              {t('Back to the hardware form')}
            </Button>
          )}
          {tab === 'settings' ? <SettingsTab /> : <HardwareFormsTab />}
        </div>
      </main>
    );
  if (mobile)
    return (
      <div className="flex min-h-0 flex-1 flex-col">
        {tab !== 'hardware' && <Stepper compact />}
        <main key={tab} className="min-h-0 min-w-0 flex-1 animate-tk-rise overflow-y-auto overflow-x-hidden bg-ink-50 px-4 pb-6 pt-5 dark:bg-ink-950">
          <div className="mx-auto w-full max-w-[640px]">{content}</div>
        </main>
        {!['hardware', 'settings', 'assistant'].includes(tab) && <OutputPanel side={false} mobile />}
        <BottomNav />
      </div>
    );
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {tab !== 'hardware' && <Stepper compact={width < (lang === 'nl' ? 1320 : 1100)} />}
      <div className="flex min-h-0 flex-1">
        {!sidebarHidden && (
        <nav
          aria-label={t('Sections')}
          className={cx('flex shrink-0 animate-tk-fade flex-col gap-1 border-r border-ink-200/70 bg-white p-3 dark:border-ink-800 dark:bg-ink-925', labels ? 'w-[236px]' : 'w-[68px] items-center')}
          data-nodrag
        >
          {!labels && (
            <div className="order-last mt-2 w-11">
              <button
                type="button"
                onClick={() => useStore.getState().updateSettings({ uiLanguage: lang === 'nl' ? 'en' : 'nl' })}
                aria-label={t('Toolkit language')}
                title={lang === 'nl' ? 'Switch to English' : 'Schakel naar Nederlands'}
                className="flex h-9 w-11 items-center justify-center rounded-xl border border-ink-200 text-help font-semibold text-ink-700 hover:bg-ink-50 dark:border-ink-800 dark:text-ink-200 dark:hover:bg-ink-850"
              >
                {lang === 'nl' ? 'EN' : 'NL'}
              </button>
            </div>
          )}
          {NAV.map((n) => {
            const on = tab === n.id;
            const btn = (
              <button
                key={n.id}
                type="button"
                onClick={() => setTab(n.id)}
                aria-current={on ? 'page' : undefined}
                aria-label={t(n.label)}
                className={cx(
                  'group flex h-11 items-center gap-3 rounded-xl text-body font-medium transition duration-150',
                  labels ? 'w-full px-3' : 'w-11 justify-center',
                  on
                    ? 'bg-brand-50 font-semibold text-brand-700 dark:bg-brand-400/15 dark:text-brand-200'
                    : 'text-ink-600 hover:bg-ink-50 hover:text-ink-900 dark:text-ink-400 dark:hover:bg-ink-850 dark:hover:text-ink-50',
                  n.id === 'settings' && 'mt-auto',
                )}
              >
                <span className={cx('transition', on ? 'text-brand-600 dark:text-brand-300' : 'text-ink-400 group-hover:text-ink-600 dark:group-hover:text-ink-200')}>{n.icon(19)}</span>
                {labels && <span className="truncate">{t(n.label)}</span>}
              </button>
            );
            return labels ? (
              btn
            ) : (
              <span key={n.id} className={cx(n.id === 'settings' && 'mt-auto')}>
                <Tooltip label={t(n.label)} side="right">
                  {btn}
                </Tooltip>
              </span>
            );
          })}
          {labels && (
            <div className="order-last mt-2 xl:hidden">
              <LanguageSwitch size="sm" />
            </div>
          )}
        </nav>
        )}
        <div className={cx('flex min-h-0 min-w-0 flex-1', showOutputSide ? 'flex-row' : 'flex-col')}>
          <main key={tab} className="min-h-0 min-w-0 flex-1 animate-tk-rise overflow-y-auto overflow-x-hidden bg-ink-50 px-5 py-6 lg:px-7 dark:bg-ink-950">
            <div className={cx('mx-auto', tab === 'hardware' ? 'max-w-[1440px]' : 'max-w-[760px]')}>{content}</div>
          </main>
          {tab !== 'hardware' && <OutputPanel side={showOutputSide} />}
        </div>
      </div>
    </div>
  );
}

/** Phone navigation: four main sections + "More" (templates, AI assistant, settings). */
const MAIN_TABS: { id: TabId; short: string; icon: (s: number) => JSX.Element }[] = [
  { id: 'ticket', short: 'Ticket', icon: (s) => <Ticket size={s} /> },
  { id: 'contact', short: 'Contact', icon: (s) => <PhoneCall size={s} /> },
  { id: 'update', short: 'Update', icon: (s) => <ClipboardPen size={s} /> },
  { id: 'hardware', short: 'Hardware', icon: (s) => <Laptop size={s} /> },
];
const MORE_TABS: TabId[] = ['templates', 'assistant', 'settings'];

function BottomNav() {
  const t = useT();
  const tab = useStore((s) => s.tab);
  const setTab = useStore((s) => s.setTab);
  const [more, setMore] = useState(false);
  const inMore = MORE_TABS.includes(tab);
  const item = (on: boolean, icon: JSX.Element, label: string, onClick: () => void, ariaLabel = label) => (
    <button
      type="button"
      onClick={onClick}
      aria-label={ariaLabel}
      aria-current={on ? 'page' : undefined}
      className={cx(
        'relative flex min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-xl py-1.5 text-micro font-medium transition active:scale-95',
        on ? 'text-brand-700 dark:text-brand-200' : 'text-ink-500 dark:text-ink-400',
      )}
    >
      <span className={cx('flex h-8 w-14 items-center justify-center rounded-full transition', on && 'bg-brand-50 dark:bg-brand-400/15')}>{icon}</span>
      <span className="max-w-full truncate px-0.5">{label}</span>
    </button>
  );
  return (
    <>
      {more && (
        <div className="absolute inset-0 z-40 animate-tk-fade bg-ink-900/25" onClick={() => setMore(false)} />
      )}
      <div className="relative z-50 shrink-0">
        {more && (
          // Anchored right on top of the bottom bar, so it never slides behind it, whatever height the browser gives the page.
          <div className="tk-noscroll absolute inset-x-0 bottom-full max-h-[calc(100dvh-150px)] animate-tk-rise overflow-y-auto overscroll-contain rounded-t-3xl bg-white p-3 pb-4 shadow-window dark:bg-ink-880">
            <div className="mx-auto mb-2 h-1 w-10 rounded-full bg-ink-200 dark:bg-ink-700" />
            {MORE_TABS.map((id) => {
              const n = NAV.find((x) => x.id === id)!;
              const on = tab === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    setTab(id);
                    setMore(false);
                  }}
                  aria-current={on ? 'page' : undefined}
                  className={cx('flex h-14 w-full items-center gap-4 rounded-2xl px-4 text-left text-control font-medium', on ? 'bg-brand-50 text-brand-700 dark:bg-brand-400/15 dark:text-brand-200' : 'text-ink-800 active:bg-ink-50 dark:text-ink-100 dark:active:bg-ink-850')}
                >
                  <span className={on ? 'text-brand-600 dark:text-brand-300' : 'text-ink-400'}>{n.icon(22)}</span>
                  {t(n.label)}
                </button>
              );
            })}
            <div className="mx-1 mt-2 border-t border-ink-100 px-1 pt-3 dark:border-ink-800">
              <div className="mb-2 text-help font-medium text-ink-500 dark:text-ink-400">{t('Appearance')}</div>
              <ThemeSwitch compact />
              <div className="mb-2 mt-3 text-help font-medium text-ink-500 dark:text-ink-400">{t('Language')}</div>
              <LanguageSwitch />
            </div>

          </div>
        )}
      <nav
        aria-label={t('Sections')}
        className="relative flex items-stretch gap-1 border-t border-ink-200/70 bg-white/95 px-2 pb-[max(6px,env(safe-area-inset-bottom))] pt-1.5 backdrop-blur dark:border-ink-800 dark:bg-ink-925/95"
      >
        {MAIN_TABS.map((m) => item(tab === m.id && !more, m.icon(21), t(m.short), () => (setTab(m.id), setMore(false)), t(NAV.find((n) => n.id === m.id)!.label)))}
        {item(inMore || more, <Menu size={21} />, t('More'), () => setMore(!more))}
      </nav>
      </div>
    </>
  );
}

function Toasts() {
  const t = useT();
  const { toasts, dismissToast } = useStore();
  if (!toasts.length) return null;
  return (
    <div className="pointer-events-none absolute left-3 right-3 top-[62px] z-50 flex flex-col gap-2 max-sm:[&>*:not(:last-child)]:hidden sm:left-auto sm:right-4 sm:top-[72px] sm:w-[360px] sm:gap-2.5" aria-live="polite">
      {toasts.map((x) => (
        <div
          key={x.id}
          className="pointer-events-auto flex animate-tk-drop items-start gap-3 rounded-2xl border border-ink-200/80 bg-white/95 p-3 shadow-window backdrop-blur sm:p-4 dark:border-ink-700 dark:bg-ink-880"
          role={x.kind === 'error' ? 'alert' : 'status'}
        >
          <span
            className={cx(
              'flex h-8 w-8 shrink-0 items-center justify-center rounded-full',
              x.kind === 'success' ? 'bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15' : x.kind === 'error' ? 'bg-rose-50 text-rose-600 dark:bg-rose-500/15' : 'bg-brand-50 text-brand-600 dark:bg-brand-500/15',
            )}
          >
            {x.kind === 'success' ? <CheckCircle2 size={18} /> : x.kind === 'error' ? <AlertTriangle size={18} /> : <Info size={18} />}
          </span>
          <div className="min-w-0 flex-1 pt-0.5">
            <div className="text-body font-semibold text-ink-900 dark:text-white">{t(x.title)}</div>
            {x.text && <div className="mt-0.5 break-words text-help leading-snug text-ink-600 dark:text-ink-300">{t(x.text)}</div>}
          </div>
          <button type="button" aria-label={t('Dismiss')} onClick={() => dismissToast(x.id)} className="rounded-md p-1 text-ink-400 hover:bg-ink-100 hover:text-ink-700 dark:hover:bg-ink-800">
            <X size={15} />
          </button>
        </div>
      ))}
    </div>
  );
}


