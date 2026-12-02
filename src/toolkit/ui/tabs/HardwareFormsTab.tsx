import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle, ArrowUpCircle, Check, CheckCircle2, CloudDownload, Download, Eraser, FileDown, ImagePlus, Laptop, Maximize2, MapPin, Package, PackageCheck, PenLine,
  RefreshCw, Trash2, Database, ExternalLink, Upload, User, UserMinus, UserPlus, Wrench, XCircle,
} from 'lucide-react';
import { renderLogo } from '../../core/hardware/logo';
import { buildLaptopList, findLaptops } from '../../core/hardware/laptopList';
import { FORM_TYPES, isSwap, ITEMS, pdfFileName, REASONS, validate, type FormType, type HwField } from '../../core/hardware/model';
import { askWhereToSave, buildHardwarePdf, canAskWhereToSave, downloadPdf, savePdfTo } from '../../core/hardware/pdf';
import { previewFontsReady, renderPreview } from '../../core/hardware/render';
import { PAGE_H, PAGE_W } from '../../core/hardware/layout';
import { useT } from '../../i18n';
import { DEFAULT_LAPTOP_LIST_URL, useHw } from '../../state/hwStore';
import { useStore } from '../../state/store';
import { Badge, Button, Card, cx, Disclosure, Field, FlushCards, Input, Modal, Notice, Pill, SectionHeader, TextArea, Tooltip } from '../components/ui';
import { hardwareOnly, isStandalone } from '../../env';
import { ClipboardPaste } from 'lucide-react';

const TYPE_ICON: Record<FormType, JSX.Element> = {
  joiner: <UserPlus size={20} />,
  leaver: <UserMinus size={20} />,
  swap_defect: <Wrench size={20} />,
  swap_upgrade: <ArrowUpCircle size={20} />,
  handed_out: <PackageCheck size={20} />,
};
const TYPE_DESC: Record<FormType, string> = {
  joiner: 'New employee receives hardware',
  leaver: 'Employee hands in hardware',
  swap_defect: 'Broken device is replaced',
  swap_upgrade: 'Device is replaced by a newer one',
  handed_out: 'Employee only picks up items',
};

/** Tracks an element's width; uses a callback ref so it follows re-mounted elements. */
function useWidth<T extends HTMLElement>() {
  const [node, setNode] = useState<T | null>(null);
  const [w, setW] = useState(0);
  useLayoutEffect(() => {
    if (!node) return;
    const ro = new ResizeObserver(([e]) => setW(e.contentRect.width));
    ro.observe(node);
    setW(node.getBoundingClientRect().width);
    return () => ro.disconnect();
  }, [node]);
  return [setNode, w, node] as const;
}

/** Tracks an element's width and height. */
function useSize<T extends HTMLElement>() {
  const [node, setNode] = useState<T | null>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    if (!node) return;
    const ro = new ResizeObserver(([e]) => setSize({ w: e.contentRect.width, h: e.contentRect.height }));
    ro.observe(node);
    const r = node.getBoundingClientRect();
    setSize({ w: r.width, h: r.height });
    return () => ro.disconnect();
  }, [node]);
  return [setNode, size] as const;
}

/** Visible height of the scrolling area the tab lives in (its <main>), minus its vertical padding. */
function useScrollerHeight(node: HTMLElement | null) {
  const [h, setH] = useState(0);
  useLayoutEffect(() => {
    const main = node?.closest('main');
    if (!main) return;
    const measure = () => {
      const st = getComputedStyle(main);
      setH(main.clientHeight - parseFloat(st.paddingTop) - parseFloat(st.paddingBottom));
    };
    const ro = new ResizeObserver(measure);
    ro.observe(main);
    measure();
    return () => ro.disconnect();
  }, [node]);
  return h;
}

function useViewportWidth() {
  const [w, setW] = useState(() => window.innerWidth);
  useEffect(() => {
    const on = () => setW(window.innerWidth);
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
  return w;
}

function useLogo() {
  const logo = useHw((s) => s.prefs.logo);
  const [cv, setCv] = useState<HTMLCanvasElement | null>(null);
  useEffect(() => {
    let alive = true;
    renderLogo(440, 168, logo).then((c) => alive && setCv(c));
    return () => {
      alive = false;
    };
  }, [logo]);
  return cv;
}

function Preview({ width }: { width: number }) {
  const form = useHw((s) => s.form);
  const logo = useLogo();
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (!ref.current || !logo || width <= 0) return;
    const canvas = ref.current;
    const dpr = window.devicePixelRatio || 1;
    const draw = () => renderPreview(canvas, form, logo, (width / PAGE_W) * dpr);
    draw();
    let live = true;
    previewFontsReady().then(() => live && draw()); // redraw once Inter has loaded
    return () => {
      live = false;
    };
  }, [form, logo, width]);
  return <canvas ref={ref} aria-label="Preview" role="img" style={{ width, height: (width * PAGE_H) / PAGE_W }} className="block rounded-lg bg-ink-900 shadow-lift ring-1 ring-ink-200/70 dark:ring-ink-700" />;
}

export function HardwareFormsTab() {
  const t = useT();
  const hw = useHw();
  const { form } = hw;
  const toast = useStore((s) => s.toast);
  const snapshotSysId = useStore((s) => s.snapshot?.sysId ?? null);
  const [rootRef, rootW, rootNode] = useWidth<HTMLDivElement>();
  const [previewRef, previewW] = useWidth<HTMLDivElement>();
  const [stageRef, stage] = useSize<HTMLDivElement>();
  const mainH = useScrollerHeight(rootNode);
  const [enlarged, setEnlarged] = useState(false);
  const [busy, setBusy] = useState(false);
  const [showErrors, setShowErrors] = useState(false);
  const manual = useRef(false);
  const lastAuto = useRef<string | null>(null);
  const logo = useLogo();
  const wide = rootW >= 820;
  // Two field columns only when the editor column is wide enough for the labels.
  const editorW = wide ? rootW * 0.54 - 24 : rootW;
  const twoCol = editorW >= 600;
  // hardware.html: no page title, explanations or extra buttons (paste and "clear form" are in the header).
  const compact = hardwareOnly();
  const vw = useViewportWidth();
  const v = useMemo(() => validate(form), [form]);

  const doImport = useCallback(async (silent = false) => {
    manual.current = false;
    const x = await useHw.getState().importFromServiceNow();
    if (!x) return;
    if (!silent) {
      if (x.values.name) toast('success', 'Form filled in from ServiceNow', x.recordLabel);
      else toast('info', 'Please fill in the form manually', x.warnings[0]);
    }
  }, [toast]);

  // Auto-import when opened on a (new) ServiceNow record.
  useEffect(() => {
    if (manual.current || isStandalone()) return;
    const key = snapshotSysId || 'none';
    if (lastAuto.current === key) return;
    lastAuto.current = key;
    const f = useHw.getState().form;
    if (snapshotSysId && f.recordSysId === snapshotSysId && f.name) return;
    if (!snapshotSysId && f.name) return;
    doImport(true);
  }, [snapshotSysId, doImport]);
  useEffect(() => {
    const h = (e: Event) => {
      if ((e as CustomEvent).detail === 'hardware' && !manual.current) {
        const f = useHw.getState().form;
        if (!f.name || (snapshotSysId && f.recordSysId !== snapshotSysId)) doImport(true);
      }
    };
    window.addEventListener('itsmtk:open', h);
    return () => window.removeEventListener('itsmtk:open', h);
  }, [doImport, snapshotSysId]);

  const generate = async () => {
    setShowErrors(true);
    if (v.errors.length) {
      toast('error', 'The form is not complete yet', v.errors.map((e) => t(e)).join(' '));
      return;
    }
    const name = pdfFileName(form);
    // Computer (Chrome/Edge): ask where to save first — this has to happen right after the click.
    let target = null;
    if (canAskWhereToSave()) {
      try {
        target = await askWhereToSave(name);
      } catch {
        target = undefined; // the "Save as" window is not allowed here → normal download
      }
      if (target === null) return; // cancelled
    }
    setBusy(true);
    try {
      const lg = logo || (await renderLogo(440, 168, hw.prefs.logo));
      const bytes = await buildHardwarePdf(form, lg);
      if (target) {
        await savePdfTo(target, bytes);
        toast('success', 'PDF saved', name);
      } else {
        downloadPdf(bytes, name);
        toast('success', 'PDF downloaded', name);
      }
    } catch {
      toast('error', 'The PDF could not be created', 'Please try again. If it keeps failing, reload the page and open the toolkit again.');
    } finally {
      setBusy(false);
    }
  };

  // "Check in SharePoint": open the laptop list in a new tab; when you come back, ask for the device name.
  const [askDevice, setAskDevice] = useState(false);
  const waitingForSharePoint = useRef(false);
  const checkInSharePoint = () => {
    waitingForSharePoint.current = true;
    window.open(hw.prefs.laptopListUrl || DEFAULT_LAPTOP_LIST_URL, '_blank', 'noopener');
  };
  useEffect(() => {
    const back = () => {
      if (document.visibilityState === 'visible' && waitingForSharePoint.current) {
        waitingForSharePoint.current = false;
        setAskDevice(true);
      }
    };
    window.addEventListener('focus', back);
    document.addEventListener('visibilitychange', back);
    return () => {
      window.removeEventListener('focus', back);
      document.removeEventListener('visibilitychange', back);
    };
  }, []);

  const sn = (k: HwField) => !!form.fromServiceNow[k];
  const laptopHits = useMemo(() => findLaptops(hw.laptops, { id: form.employeeId, email: form.email, name: form.name }), [hw.laptops, form.employeeId, form.email, form.name]);
  const fromList = laptopHits.some((h) => h.device === form.currentDevice);
  const field = (k: HwField, label: string, icon: JSX.Element, opts: { optional?: boolean; placeholder?: string; type?: string } = {}) => (
    <Field
      label={t(label)}
      right={
        k === 'currentDevice' && form.currentDevice && fromList ? (
          <span className="mb-1.5 flex items-center gap-1 text-micro font-medium text-emerald-700 dark:text-emerald-400">
            <CheckCircle2 size={12} /> {t('From laptop list')}
          </span>
        ) : sn(k) ? (
          <span className="mb-1.5 flex items-center gap-1 text-micro font-medium text-emerald-700 dark:text-emerald-400">
            <CheckCircle2 size={12} /> {t('From ServiceNow')}
          </span>
        ) : !form[k] && !opts.optional ? (
          <span className="mb-1.5 flex items-center gap-1 text-micro font-medium text-amber-700 dark:text-amber-400">
            <AlertTriangle size={12} /> {t('Not found')}
          </span>
        ) : null
      }
    >
      {k === 'currentDevice' || k === 'newDevice' ? (
        <DeviceInput
          kind={k}
          value={form[k]}
          onChange={(v) => hw.setField(k, v)}
          placeholder={opts.placeholder ? t(opts.placeholder) : t('Type here')}
          label={t(label)}
          icon={icon}
        />
      ) : (
        <div className="relative">
          <span aria-hidden className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-500 dark:text-ink-400">{icon}</span>
          <Input
            type={opts.type}
            value={form[k]}
            onChange={(e) => hw.setField(k, e.target.value)}
            placeholder={opts.placeholder ? t(opts.placeholder) : t('Type here')}
            aria-label={t(label)}
            className={cx('!pl-9', showErrors && k === 'name' && !form.name.trim() && '!border-rose-400')}
          />
        </div>
      )}
    </Field>
  );

  const swap = isSwap(form.type);
  const pdfButton = (
    <>
      <Button variant="primary" size="lg" className="w-full" loading={busy} icon={<FileDown size={18} />} onClick={generate}>
        {t('Generate PDF')}
      </Button>
      <p className="mt-1.5 truncate text-center text-help text-ink-500" title={pdfFileName(form)}>
        {pdfFileName(form)}
      </p>
    </>
  );
  const issues = (
    <>
      {showErrors && v.errors.length > 0 && (
        <Notice tone="red" icon={<XCircle size={16} />} title={t('Before you can generate the PDF')}>
          <ul className="list-disc pl-4">{v.errors.map((e) => <li key={e}>{t(e)}</li>)}</ul>
        </Notice>
      )}
      {v.warnings.length > 0 && (
        <Notice tone="amber" icon={<AlertTriangle size={16} />} title={t('Please check')}>
          <ul className="list-disc pl-4">{v.warnings.map((e) => <li key={e}>{t(e)}</li>)}</ul>
        </Notice>
      )}
    </>
  );
  // Wide screens: the preview is locked on the right and always shows the whole A4 page, without scrolling.
  const fitW = Math.max(0, Math.min(stage.w, (stage.h * PAGE_W) / PAGE_H));
  const previewPanel = (
    <section className="tk-card sticky top-0 flex flex-col !p-4" style={{ height: Math.max(420, mainH) }}>
      <div className="mb-3 flex shrink-0 items-center justify-between">
        <div>
          <div className="text-title font-semibold">{t('Preview')}</div>
          {!compact && <div className="text-help text-ink-500">{t('Updates while you type')}</div>}
        </div>
        <Tooltip label={t('Show larger')} align="right">
          <button type="button" onClick={() => setEnlarged(true)} aria-label={t('Show larger')} className="rounded-lg p-2 text-ink-500 hover:bg-ink-100 hover:text-ink-900 dark:hover:bg-ink-800">
            <Maximize2 size={16} />
          </button>
        </Tooltip>
      </div>
      <div ref={stageRef} className="flex min-h-0 flex-1 items-start justify-center">
        {fitW > 0 && (
          <div className="cursor-zoom-in" onClick={() => setEnlarged(true)}>
            <Preview width={fitW} />
          </div>
        )}
      </div>
    </section>
  );

  const narrowPreview = (
    <div className="space-y-4">
      {showErrors && v.errors.length > 0 && (
        <Notice tone="red" icon={<XCircle size={16} />} title={t('Before you can generate the PDF')}>
          <ul className="list-disc pl-4">{v.errors.map((e) => <li key={e}>{t(e)}</li>)}</ul>
        </Notice>
      )}
      {v.warnings.length > 0 && (
        <Notice tone="amber" icon={<AlertTriangle size={16} />} title={t('Please check')}>
          <ul className="list-disc pl-4">{v.warnings.map((e) => <li key={e}>{t(e)}</li>)}</ul>
        </Notice>
      )}
      <section className="tk-card !p-3">
        <div className="mb-3 flex items-center justify-between px-1">
          <div>
            <div className="text-title font-semibold">{t('Preview')}</div>
            <div className="text-help text-ink-500">{t('Tap to enlarge')}</div>
          </div>
          <Maximize2 size={16} className="text-ink-400" />
        </div>
        <div ref={previewRef} className="mx-auto w-full max-w-[520px] cursor-zoom-in" onClick={() => setEnlarged(true)}>
          {previewW > 0 && <Preview width={previewW} />}
        </div>
      </section>
    </div>
  );

  const headerBlock = compact ? (
    <>
      {/* The header only has room for "Paste" from 560px and "Clear form" from 1024px wide; below that they sit here. */}
      {vw < 1024 && (
        <div className={cx('grid gap-2', vw < 560 && rootW >= 480 ? 'grid-cols-2' : vw < 560 ? 'grid-cols-1' : 'flex justify-end')}>
          {vw < 560 && (
            <Button variant="secondary" className="w-full" icon={<ClipboardPaste size={16} />} onClick={() => useStore.getState().setPasteOpen(true)}>
              {t('Paste from ServiceNow')}
            </Button>
          )}
          <Button
            variant="secondary"
            className={cx(vw < 560 && 'w-full')}
            icon={<Eraser size={16} />}
            onClick={() => {
              if (confirm(t('Clear the whole form?'))) {
                manual.current = true;
                hw.clear();
                setShowErrors(false);
              }
            }}
          >
            {t('Clear form')}
          </Button>
        </div>
      )}
      {hw.warnings.map((w) => (
        <Notice key={w} tone="amber" icon={<AlertTriangle size={16} />}>
          {t(w)}
        </Notice>
      ))}
    </>
  ) : (
    <>
      <SectionHeader
        title={t('Hardware Forms')}
        description={isStandalone() ? t('Paste a user or ticket from ServiceNow, check the form and download the PDF.') : t('Generate the Odido Hardware Asset Form from the record you have open in ServiceNow.')}
      />
      <div className="grid grid-cols-1 gap-2 min-[420px]:flex min-[420px]:flex-wrap">
        {isStandalone() ? (
          <Button variant="secondary" icon={<ClipboardPaste size={16} />} onClick={() => useStore.getState().setPasteOpen(true)}>
            {t('Paste from ServiceNow')}
          </Button>
        ) : (
          <Button variant="secondary" icon={<CloudDownload size={16} />} loading={hw.importing} onClick={() => doImport(false)}>
            {t('Import from ServiceNow')}
          </Button>
        )}
        <Button
          variant="ghost"
          icon={<PenLine size={16} />}
          onClick={() => {
            manual.current = true;
            hw.manualEntry();
            setShowErrors(false);
          }}
        >
          {t('Manual entry')}
        </Button>
        <Button
          variant="ghost"
          icon={<Eraser size={16} />}
          onClick={() => {
            if (confirm(t('Clear the whole form?'))) {
              manual.current = true;
              hw.clear();
              setShowErrors(false);
            }
          }}
        >
          {t('Clear form')}
        </Button>
      </div>

      {hw.importing ? (
        <Notice tone="blue" icon={<RefreshCw size={16} className="animate-spin" />}>{t('Reading the record from ServiceNow…')}</Notice>
      ) : form.recordLabel && form.name ? (
        <Notice tone="green" icon={<CheckCircle2 size={16} />} title={t('Filled in from {record}', { record: form.recordLabel })}>
          {hw.description ? hw.description : t('Check the details and choose the form type.')}
        </Notice>
      ) : null}
      {hw.warnings.map((w) => (
        <Notice key={w} tone="amber" icon={<AlertTriangle size={16} />}>
          {t(w)}
        </Notice>
      ))}

    </>
  );
  const editorBlock = (
        <div className={cx('min-w-0', !compact && 'space-y-5')}>
          <Card title={t('Form type')} icon={<Package size={18} />} description={t('This box is ticked on the form.')}>
            <div role="radiogroup" aria-label={t('Form type')} className={cx('grid gap-3', editorW >= 520 ? 'grid-cols-2' : 'grid-cols-1')}>
              {FORM_TYPES.map((ft, i) => {
                const on = form.type === ft.id;
                // An odd last card (Handed Out) spans the full row in the two-column layout.
                const fullRow = editorW >= 520 && FORM_TYPES.length % 2 === 1 && i === FORM_TYPES.length - 1;
                return (
                  <div
                    key={ft.id}
                    role="radio"
                    aria-checked={on}
                    aria-label={t(ft.label)}
                    tabIndex={0}
                    onClick={() => hw.patch({ type: ft.id })}
                    onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), hw.patch({ type: ft.id }))}
                    className={cx(
                      'flex cursor-pointer select-none items-center gap-3.5 rounded-2xl border transition duration-150 hover:-translate-y-0.5 active:scale-[.99]',
                      compact ? 'min-h-[60px] px-3.5 py-3' : 'min-h-[72px] p-4',
                      fullRow && 'col-span-2',
                      on ? 'border-brand-500 bg-brand-50 ring-1 ring-brand-500 dark:border-brand-400 dark:bg-brand-400/10 dark:ring-brand-400' : 'border-ink-200 bg-white hover:border-ink-300 hover:shadow-lift dark:border-ink-800 dark:bg-ink-850 dark:hover:border-ink-700',
                      showErrors && !form.type && 'border-rose-300',
                    )}
                  >
                    <span className={cx('flex h-10 w-10 shrink-0 items-center justify-center rounded-xl', on ? 'bg-brand-100 text-brand-700 dark:bg-brand-400/20 dark:text-brand-200' : 'bg-ink-100 text-ink-600 dark:bg-ink-800 dark:text-ink-300')}>
                      {TYPE_ICON[ft.id]}
                    </span>
                    <span className="min-w-0 flex-1 [overflow-wrap:normal] [word-break:normal]">
                      <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-control font-semibold">
                        {t(ft.label)}
                        {hw.suggestedType === ft.id && !on && <Badge tone="blue">{t('Suggested')}</Badge>}
                      </span>
                      <span className="mt-0.5 block text-help leading-snug text-ink-500">{t(TYPE_DESC[ft.id])}</span>
                    </span>
                    <span
                      aria-hidden
                      className={cx(
                        'flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 transition',
                        on ? 'border-brand-600 bg-brand-600 text-white dark:border-brand-400 dark:bg-brand-400 dark:text-ink-950' : 'border-ink-300 dark:border-ink-600',
                      )}
                    >
                      {on && <Check size={14} strokeWidth={3} />}
                    </span>
                  </div>
                );
              })}
            </div>
          </Card>

          <Card title={t('Employee')} icon={<User size={18} />}>
            <div className={cx('grid grid-cols-1 gap-4', twoCol && 'grid-cols-2')}>
              <div className={cx(twoCol && 'col-span-2')}>{field('name', 'Employee name', <User size={15} />)}</div>
              {field('employeeId', 'Employee ID', <span className="text-micro font-semibold">ID</span>)}
              {field('email', 'Email', <span className="text-body">@</span>, { type: 'email' })}
              {field('phone', 'Phone number (optional)', <span className="text-help">☎</span>, { optional: true })}
              {field('reference', 'ServiceNow reference', <span className="text-micro font-semibold">#</span>, { placeholder: 'e.g. RITM0012345' })}
            </div>
          </Card>

          <Card
            title={t('Devices')}
            icon={<Laptop size={18} />}
            actions={
              <Button size="sm" variant={form.currentDevice ? 'ghost' : 'secondary'} icon={<ExternalLink size={14} />} onClick={checkInSharePoint}>
                {t('Check in SharePoint')}
              </Button>
            }
          >
            <div className={cx('grid grid-cols-1 gap-4', twoCol && 'grid-cols-2')}>
              {field('currentDevice', 'Current device', <Laptop size={15} />, { optional: form.type === 'joiner' })}
              {field('newDevice', 'New device', <Laptop size={15} />, { optional: true, placeholder: form.type === 'leaver' ? 'Not needed for a leaver' : 'Type here' })}
            </div>
            <LaptopListPanel hits={laptopHits} />
            {hw.devices.length > 0 && (
              <div className="mt-4">
                <div className="tk-label">{t('Devices of this employee in ServiceNow')}</div>
                <div className="space-y-2">
                  {hw.devices.slice(0, 6).map((d) => {
                    const label = d.name || d.serial;
                    return (
                      <div key={`${d.name}-${d.serial}`} className="flex flex-wrap items-center gap-2 rounded-xl border border-ink-100 bg-ink-25 px-3 py-2 text-help dark:border-ink-800 dark:bg-ink-850">
                        <Laptop size={15} className="text-ink-400" />
                        <span className="font-medium">{label}</span>
                        <span className="min-w-0 flex-1 truncate text-ink-500">{[d.model, d.serial && `SN ${d.serial}`, d.assetTag && `${t('Asset')} ${d.assetTag}`].filter(Boolean).join(' · ')}</span>
                        <Button size="sm" variant={form.currentDevice === label ? 'success' : 'ghost'} aria-pressed={form.currentDevice === label} onClick={() => hw.assignDevice(label, 'current')}>
                          {form.currentDevice === label ? t('Current device') : t('Use as current')}
                        </Button>
                        <Button size="sm" variant={form.newDevice === label ? 'success' : 'ghost'} aria-pressed={form.newDevice === label} onClick={() => hw.assignDevice(label, 'new')}>
                          {form.newDevice === label ? t('New device') : t('Use as new')}
                        </Button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </Card>

          <Card title={t('Hardware handed over')} icon={<Package size={18} />} description={t('Tick everything the employee receives or returns.')}>
            <div className="flex flex-wrap gap-2">
              {ITEMS.map((it) => (
                <Pill key={it.id} on={form.items[it.id]} onClick={() => hw.patch({ items: { ...form.items, [it.id]: !form.items[it.id] } })}>
                  {t(it.label)}
                </Pill>
              ))}
            </div>
          </Card>

          <Card
            title={t('Swap reason')}
            icon={<Wrench size={18} />}
            description={swap ? t('What is wrong with the device?') : t('Only used for Swap Defect and Swap Upgrade.')}
            className={cx(!swap && 'opacity-60')}
          >
            <div className="flex flex-wrap gap-2">
              {REASONS.map((r) => (
                <Pill key={r.id} on={swap && form.reasons[r.id]} onClick={() => swap && hw.patch({ reasons: { ...form.reasons, [r.id]: !form.reasons[r.id] } })} className={cx(!swap && 'pointer-events-none')}>
                  {t(r.label)}
                </Pill>
              ))}
            </div>
            <TextArea
              className="mt-4"
              rows={2}
              disabled={!swap}
              value={form.reasonText}
              onChange={(e) => hw.patch({ reasonText: e.target.value })}
              placeholder={t('Describe the cause, e.g. "Battery swells, screen flickers"')}
              aria-label={t('Describe the cause')}
            />
          </Card>

          <Card title={t('Place, date & signatures')} icon={<MapPin size={18} />} description={t('The signature fields stay empty so both parties can sign.')}>
            <div className={cx('grid grid-cols-1 gap-4', twoCol && 'grid-cols-2')}>
              <Field label={t('Location')}>
                <Input value={form.location} onChange={(e) => hw.patch({ location: e.target.value })} />
              </Field>
              <Field label={t('Date')}>
                <Input type="date" value={form.date} onChange={(e) => hw.patch({ date: e.target.value })} />
              </Field>
              <Field label={t('Odido representative (printed under OSS Support)')} className={cx(twoCol && 'col-span-2')}>
                <Input value={form.representative} onChange={(e) => hw.patch({ representative: e.target.value })} placeholder={t('Your name')} />
              </Field>
            </div>
          </Card>

          <FormAppearance />
        </div>
  );
  return (
    <div ref={rootRef} className={cx(wide ? 'grid grid-cols-[minmax(0,1fr)_minmax(340px,46%)] items-start gap-6' : 'space-y-5')}>
      {wide && compact ? (
        <>
          {/* One flush panel: all sections, then Generate PDF at the bottom (stays in view while scrolling). */}
          <div className="min-w-0 space-y-4">
            {headerBlock}
            <FlushCards.Provider value>
              <section className="tk-card !pb-0">
                {editorBlock}
                {((showErrors && v.errors.length > 0) || v.warnings.length > 0) && <div className="space-y-3 pb-4">{issues}</div>}
                <div className="sticky -bottom-6 z-10 -mx-5 rounded-b-2xl border-t border-ink-100 bg-white px-5 pb-5 pt-4 dark:border-ink-800 dark:bg-ink-880">
                  {pdfButton}
                </div>
              </section>
            </FlushCards.Provider>
          </div>
          {previewPanel}
        </>
      ) : wide ? (
        <>
          <div className="min-w-0 space-y-5">
            {headerBlock}
            {editorBlock}
            {issues}
            {/* Bottom left: always in view while you scroll through the form. */}
            <div className="sticky -bottom-6 z-10 -mx-1 -mb-6 border-t border-ink-200/70 bg-ink-50/95 px-1 pb-8 pt-3 backdrop-blur dark:border-ink-800 dark:bg-ink-950/95">
              {pdfButton}
            </div>
          </div>
          {previewPanel}
        </>
      ) : (
        <>
          {headerBlock}
          <div className="flex flex-col gap-6">
            {compact ? (
              <FlushCards.Provider value>
                <section className="tk-card">{editorBlock}</section>
              </FlushCards.Provider>
            ) : (
              editorBlock
            )}
            {narrowPreview}
          </div>
          <div className="mt-6">{pdfButton}</div>
        </>
      )}

      {askDevice && <DevicePrompt initial={form.currentDevice} onClose={() => setAskDevice(false)} onSave={(v) => (hw.setField('currentDevice', v), setAskDevice(false), toast('success', 'Current device filled in', v))} onReopen={checkInSharePoint} />}

      {enlarged && (
        <Modal open size="xl" onClose={() => setEnlarged(false)} title={t('Preview')} description={pdfFileName(form)} footer={
          <Button variant="primary" loading={busy} icon={<Download size={16} />} onClick={generate}>
            {t('Generate PDF')}
          </Button>
        }>
          <div className="flex justify-center rounded-xl bg-ink-100 p-2 sm:p-6 dark:bg-ink-950">
            <Preview width={Math.max(260, Math.min(820, rootW < 640 ? rootW - 16 : rootW - 120))} />
          </div>
        </Modal>
      )}
    </div>
  );
}

function FormAppearance() {
  const t = useT();
  const { prefs, setPrefs, form } = useHw();
  const toast = useStore((s) => s.toast);
  const fileRef = useRef<HTMLInputElement>(null);
  const onFile = async (f: File) => {
    if (f.size > 400_000) return toast('error', 'This image is too large', 'Use a logo image smaller than 400 KB.');
    const reader = new FileReader();
    reader.onload = () => {
      setPrefs({ logo: String(reader.result) });
      toast('success', 'Logo saved');
    };
    reader.readAsDataURL(f);
  };
  return (
    <Disclosure title={t('Form settings')} description={t('Colours, logo and laptop names')} icon={<ImagePlus size={18} />}>
      <div className="space-y-5">
        <div>
          <div className="tk-label">{t('Colours')}</div>
          <div className="flex flex-wrap gap-2">
            <Pill on={form.theme === 'light'} onClick={() => setPrefs({ theme: 'light' })}>
              {t('Light (standard)')}
            </Pill>
            <Pill on={form.theme === 'dark'} onClick={() => setPrefs({ theme: 'dark' })}>
              {t('Dark')}
            </Pill>
          </div>
        </div>
        <Field label={t('Laptop names start with')} help={t('Used to recognise the laptop in copied ServiceNow text. Separate several with commas, e.g. OLT, ODT.')}>
          <Input
            value={prefs.devicePrefixes.join(', ')}
            onChange={(e) => setPrefs({ devicePrefixes: e.target.value.split(',').map((x) => x.trim()).filter(Boolean) })}
            placeholder="OLT"
          />
        </Field>
        <div>
          <div className="tk-label">{t('Logo')}</div>
          <p className="tk-help !mt-0 mb-3">{t('A built-in Odido wordmark is used. Upload the official logo image for an exact match.')}</p>
          <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/svg+xml" className="hidden" onChange={(e) => (e.target.files?.[0] && onFile(e.target.files[0]), (e.target.value = ''))} />
          <div className="flex flex-wrap gap-2">
            <Button icon={<ImagePlus size={15} />} onClick={() => fileRef.current?.click()}>
              {prefs.logo ? t('Replace logo') : t('Upload official logo')}
            </Button>
            {prefs.logo && (
              <Button variant="ghost" icon={<Trash2 size={15} />} onClick={() => setPrefs({ logo: null })}>
                {t('Use built-in logo')}
              </Button>
            )}
          </div>
        </div>
      </div>
    </Disclosure>
  );
}

const DAY = 24 * 3600 * 1000;

/** Asked when you come back from the SharePoint laptop list: type or paste the device name. */
function DevicePrompt({ initial, onSave, onClose, onReopen }: { initial: string; onSave: (v: string) => void; onClose: () => void; onReopen: () => void }) {
  const t = useT();
  const [v, setV] = useState(initial);
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const id = setTimeout(() => ref.current?.focus(), 60);
    return () => clearTimeout(id);
  }, []);
  const clean = v.replace(/\s+/g, ' ').trim();
  const paste = async () => {
    try {
      setV((await navigator.clipboard.readText()).trim());
    } catch {
      ref.current?.focus();
    }
  };
  return (
    <Modal
      open
      onClose={onClose}
      title={t('What is the device name?')}
      description={t('Type or paste the laptop name you found in SharePoint, e.g. OLT-753X362.')}
      footer={
        <>
          <Button onClick={onClose}>{t('Cancel')}</Button>
          <Button variant="primary" icon={<CheckCircle2 size={16} />} disabled={!clean} onClick={() => onSave(clean)}>
            {t('Use as current device')}
          </Button>
        </>
      }
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (clean) onSave(clean);
        }}
        className="space-y-3"
      >
        <Field label={t('Current device')}>
          <div className="flex gap-2">
            <Input ref={ref} value={v} onChange={(e) => setV(e.target.value)} placeholder="OLT-…" aria-label={t('Device name')} autoComplete="off" spellCheck={false} />
            <Button variant="secondary" icon={<ClipboardPaste size={15} />} onClick={paste}>
              {t('Paste')}
            </Button>
          </div>
        </Field>
        <button type="button" onClick={onReopen} className="inline-flex items-center gap-1.5 text-help font-medium text-brand-700 hover:underline dark:text-brand-300">
          <ExternalLink size={13} /> {t('Open SharePoint again')}
        </button>
      </form>
    </Modal>
  );
}

/** Odido's own laptop CMDB (SharePoint list), loaded as CSV and searched automatically. */
function LaptopListPanel({ hits }: { hits: import('../../core/hardware/laptopList').LaptopEntry[] }) {
  const t = useT();
  const { laptops, setLaptops, form, assignDevice, prefs, setPrefs } = useHw();
  const toast = useStore((s) => s.toast);
  const fileRef = useRef<HTMLInputElement>(null);
  const [drag, setDrag] = useState(false);
  const load = async (f: File) => {
    try {
      const list = buildLaptopList(await f.text(), f.name);
      setLaptops(list);
      toast('success', 'Laptop list loaded', t('{n} laptops', { n: list.entries.length }));
    } catch (e) {
      toast(
        'error',
        'This file could not be read as the laptop list',
        (e as Error).message === 'columns' ? 'Use SharePoint’s Export → Export to CSV on the CMDB-Laptops list.' : 'The file is empty.',
      );
    }
  };
  const input = (
    <input ref={fileRef} type="file" accept=".csv,text/csv" aria-label={t('Load laptop list')} className="hidden" onChange={(e) => (e.target.files?.[0] && load(e.target.files[0]), (e.target.value = ''))} />
  );
  const openBtn = prefs.laptopListUrl ? (
    <a href={prefs.laptopListUrl} target="_blank" rel="noreferrer" className="inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-help font-medium text-brand-700 hover:bg-brand-50 dark:text-brand-300">
      <ExternalLink size={13} /> {t('Open the list in SharePoint')}
    </a>
  ) : null;

  if (!laptops)
    return (
      <div
        onDragOver={(e) => (e.preventDefault(), setDrag(true))}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDrag(false);
          const f = e.dataTransfer.files?.[0];
          if (f) load(f);
        }}
        className={cx('mt-4 rounded-xl border border-dashed border-brand-300 bg-brand-50/50 p-4 dark:border-brand-500/40 dark:bg-brand-500/5', drag && 'ring-2 ring-brand-500')}
      >
        {input}
        <div className="flex items-start gap-3">
          <Database size={18} className="mt-0.5 shrink-0 text-brand-600" />
          <div className="min-w-0 flex-1 text-body">
            <div className="font-semibold">{t('Find laptops automatically with your SharePoint laptop list')}</div>
            <ol className="mt-1.5 list-decimal space-y-0.5 pl-4 text-ink-600 dark:text-ink-300">
              <li>{t('Open the CMDB-Laptops list in SharePoint.')}</li>
              <li>{t('Click Export → Export to CSV.')}</li>
              <li>{t('Drag the downloaded file here (or click Load laptop list).')}</li>
            </ol>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <Button size="sm" variant="primary" icon={<Upload size={14} />} onClick={() => fileRef.current?.click()}>
                {t('Load laptop list')}
              </Button>
              {openBtn}
            </div>
            <Input
              className="mt-3 !h-9 !text-help"
              value={prefs.laptopListUrl}
              onChange={(e) => setPrefs({ laptopListUrl: e.target.value.trim() })}
              placeholder={t('Optional: paste the address of the SharePoint list here')}
              aria-label={t('Address of the SharePoint list')}
            />
          </div>
        </div>
      </div>
    );

  const age = Date.now() - laptops.importedAt;
  const old = age > 7 * DAY;
  const who = form.employeeId || form.email || form.name;
  return (
    <div className="mt-4 rounded-xl border border-ink-100 bg-ink-25 p-3.5 dark:border-ink-800 dark:bg-ink-850">
      {input}
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <Database size={15} className="text-brand-600" />
        <span className="text-body font-semibold">{t('Laptop list (SharePoint)')}</span>
        <span className={cx('text-help', old ? 'font-medium text-amber-700 dark:text-amber-400' : 'text-ink-500')}>
          {t('{n} laptops', { n: laptops.entries.length })} · {old ? t('{d} days old — please update', { d: Math.floor(age / DAY) }) : t('updated {date}', { date: new Date(laptops.importedAt).toLocaleDateString() })}
        </span>
        <span className="flex-1" />
        {openBtn}
        <Button size="sm" variant="ghost" icon={<Upload size={13} />} onClick={() => fileRef.current?.click()}>
          {t('Update list')}
        </Button>
      </div>
      {!who ? (
        <p className="text-help text-ink-500">{t('Import or type the employee first — their laptop is then looked up automatically.')}</p>
      ) : hits.length === 0 ? (
        <p className="flex items-center gap-1.5 text-help text-amber-700 dark:text-amber-400">
          <AlertTriangle size={13} /> {t('This employee was not found in the laptop list (searched by ID, email and name).')}
        </p>
      ) : (
        <div className="space-y-2">
          {hits.slice(0, 6).map((h) => (
            <div key={`${h.device}-${h.id}`} className="flex flex-wrap items-center gap-2 rounded-lg bg-white px-3 py-2 text-help shadow-card dark:bg-ink-880">
              <Laptop size={15} className="text-ink-400" />
              <span className="font-semibold">{h.device}</span>
              {h.state && <Badge tone={/in use|in gebruik/i.test(h.state) ? 'green' : 'gray'}>{h.state}</Badge>}
              <span className="min-w-0 flex-1 truncate text-ink-500">{[h.name, h.id, h.location].filter(Boolean).join(' · ')}</span>
              <Button size="sm" variant={form.currentDevice === h.device ? 'success' : 'ghost'} aria-pressed={form.currentDevice === h.device} onClick={() => assignDevice(h.device, 'current')}>
                {form.currentDevice === h.device ? t('Current device') : t('Use as current')}
              </Button>
              <Button size="sm" variant={form.newDevice === h.device ? 'success' : 'ghost'} aria-pressed={form.newDevice === h.device} onClick={() => assignDevice(h.device, 'new')}>
                {form.newDevice === h.device ? t('New device') : t('Use as new')}
              </Button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

interface Suggestion {
  device: string;
  detail: string;
  state: string;
  own: boolean;
  source: 'list' | 'servicenow';
}
const squash = (x: string) => x.toLowerCase().replace(/[^a-z0-9]/g, '');

/** Device field with type-ahead suggestions from the laptop list and ServiceNow. */
function DeviceInput({ kind, value, onChange, placeholder, label, icon }: { kind: 'currentDevice' | 'newDevice'; value: string; onChange: (v: string) => void; placeholder: string; label: string; icon: JSX.Element }) {
  const t = useT();
  const { laptops, devices, form } = useHw();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const own = useMemo(() => new Set(findLaptops(laptops, { id: form.employeeId, email: form.email, name: form.name }).map((h) => h.device)), [laptops, form.employeeId, form.email, form.name]);

  const items = useMemo(() => {
    const q = squash(value);
    const all: Suggestion[] = [];
    const seen = new Set<string>();
    for (const d of devices) {
      const name = d.name || d.serial;
      if (!name || seen.has(squash(name))) continue;
      seen.add(squash(name));
      all.push({ device: name, detail: [d.model, d.serial && `SN ${d.serial}`].filter(Boolean).join(' · '), state: '', own: true, source: 'servicenow' });
    }
    for (const e of laptops?.entries || []) {
      if (seen.has(squash(e.device))) continue;
      seen.add(squash(e.device));
      all.push({ device: e.device, detail: [e.name, e.location].filter(Boolean).join(' · '), state: e.state, own: own.has(e.device), source: 'list' });
    }
    const inStock = (x: Suggestion) => /in stock|available|op voorraad|beschikbaar/i.test(x.state);
    const inUse = (x: Suggestion) => /in use|in gebruik/i.test(x.state);
    const matches = all.filter((x) => (q ? squash(x.device).includes(q) || squash(x.detail).includes(q) : x.own));
    const rank = (x: Suggestion) =>
      (q && squash(x.device).startsWith(q) ? 0 : 4) + (kind === 'currentDevice' ? (x.own ? 0 : inUse(x) ? 1 : 2) : inStock(x) ? 0 : x.own ? 2 : 1);
    return matches.sort((a, b) => rank(a) - rank(b) || a.device.localeCompare(b.device)).slice(0, 8);
  }, [value, devices, laptops, own, kind]);

  const choose = (d: string) => {
    onChange(d);
    setOpen(false);
  };
  const show = open && items.length > 0 && !(items.length === 1 && items[0].device === value);

  return (
    <div className="relative">
      <span aria-hidden className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-500 dark:text-ink-400">{icon}</span>
      <Input
        value={value}
        role="combobox"
        aria-expanded={show}
        aria-autocomplete="list"
        aria-label={label}
        placeholder={placeholder}
        autoComplete="off"
        className="!pl-9"
        onFocus={() => {
          setOpen(true);
          setActive(0);
        }}
        onBlur={() => setOpen(false)}
        onChange={(e) => {
          onChange(e.target.value);
          setOpen(true);
          setActive(0);
        }}
        onKeyDown={(e) => {
          if (!show) return;
          if (e.key === 'ArrowDown') setActive((a) => Math.min(items.length - 1, a + 1));
          else if (e.key === 'ArrowUp') setActive((a) => Math.max(0, a - 1));
          else if (e.key === 'Enter') choose(items[active].device);
          else if (e.key === 'Escape') setOpen(false);
          else return;
          e.preventDefault();
        }}
      />
      {show && (
        <ul
          ref={(el) => el?.scrollIntoView({ block: 'nearest' })}
          role="listbox"
          aria-label={t('Suggestions')}
          className={cx(
            'absolute z-40 mt-1.5 max-h-80 w-[min(440px,calc(100vw-48px))] min-w-full animate-tk-drop overflow-auto rounded-xl border border-ink-200 bg-white p-1.5 shadow-lift dark:border-ink-700 dark:bg-ink-850',
            kind === 'newDevice' ? 'right-0' : 'left-0',
          )}
        >
          {items.map((x, i) => (
            <li
              key={x.device}
              role="option"
              aria-selected={i === active}
              onMouseDown={(e) => {
                e.preventDefault();
                choose(x.device);
              }}
              onMouseEnter={() => setActive(i)}
              className={cx('flex cursor-pointer items-start gap-2.5 rounded-lg px-2.5 py-2', i === active && 'bg-ink-100 dark:bg-ink-800')}
            >
              <Laptop size={15} className="mt-0.5 shrink-0 text-ink-400" />
              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-center gap-1.5">
                  <span className="whitespace-nowrap text-body font-semibold">{x.device}</span>
                  {x.own && <Badge tone="blue">{t('This employee')}</Badge>}
                  {x.state && <Badge tone={/in use|in gebruik/i.test(x.state) ? 'green' : /stock|available|voorraad|beschikbaar/i.test(x.state) ? 'amber' : 'gray'}>{x.state}</Badge>}
                </span>
                {x.detail && <span className="mt-0.5 block truncate text-help text-ink-500">{x.detail}</span>}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
