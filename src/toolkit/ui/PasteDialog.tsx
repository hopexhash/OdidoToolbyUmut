import { useEffect, useMemo, useRef, useState } from 'react';
import { Boxes, CheckCircle2, ClipboardPaste, Download, FileUp, Info, Laptop, Link2, User } from 'lucide-react';
import { buildAssetsLink, buildDataLink, buildDevicesLink, buildUserLink, isEmptyExport, mergeUser, parsePasted, type PastedData } from '../core/paste';
import { storage } from '../core/storage';
import { useT } from '../i18n';
import { useHw } from '../state/hwStore';
import { useStore } from '../state/store';
import { hardwareOnly } from '../env';
import { Button, cx, Field, Input, Modal, Notice, TextArea } from './components/ui';

type Stage = 'record' | 'user' | 'devices';

/**
 * Standalone mode: brings ServiceNow data into the toolkit without bookmarklets.
 * Uses ServiceNow's built-in XML export with the technician's normal login:
 *   record  → the ticket or user (from its address)
 *   user    → the employee's details (email, ID) when a ticket was imported
 *   devices → the employee's computers (Hardware Forms, optional)
 * The downloaded file is dropped in, or its text pasted.
 */
export function PasteDialog() {
  const t = useT();
  const { pasteOpen, pasteStage, setPasteOpen, loadPasted, toast, tab } = useStore();
  const importFromPaste = useHw((s) => s.importFromPaste);
  const userRef = useHw((s) => s.userRef);
  const setUserRef = useHw((s) => s.setUserRef);
  const prefixes = useHw((s) => s.prefs.devicePrefixes);
  const [url, setUrl] = useState('');
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [stage, setStage] = useState<Stage>('record');
  const [ticket, setTicket] = useState<PastedData | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const link = useMemo(() => buildDataLink(url), [url]);
  const host = link?.host || userRef?.host || storage.get<string>('paste.host', '');
  useEffect(() => {
    if (pasteOpen) setStage(pasteStage);
  }, [pasteOpen, pasteStage]);

  // The employee whose devices we fetch: from this dialog, or remembered from an earlier import.
  const employee = ticket?.userSysId && host ? { host, sysId: ticket.userSysId } : stage === 'devices' && link?.table === 'sys_user' ? { host: link.host, sysId: link.sysId } : userRef;
  const stepLink =
    stage === 'record' ? link?.url : stage === 'user' && ticket?.userSysId && host ? buildUserLink(host, ticket.userSysId) : stage === 'devices' && employee ? buildDevicesLink(employee.host, employee.sysId) : '';
  const assetsLink = stage === 'devices' && employee ? buildAssetsLink(employee.host, employee.sysId) : '';

  const reset = () => {
    setText('');
    setError('');
    setStage('record');
    setTicket(null);
  };
  const close = () => {
    setPasteOpen(false);
    reset();
  };

  const apply = (input = text) => {
    if (isEmptyExport(input)) {
      setText('');
      setError(
        stage === 'devices'
          ? t('This list is empty: no devices are linked to this employee there. Try the other download button, or type the laptop name yourself.')
          : t('ServiceNow returned an empty list. Check that you copied the right address.'),
      );
      return;
    }
    const p = parsePasted(input, { devicePrefixes: prefixes });
    if (!p) {
      setError(t('No ServiceNow information was found. Use the downloaded file or copy the whole page (Ctrl+A, Ctrl+C).'));
      return;
    }
    setError('');
    setText('');
    if (link) storage.set('paste.host', link.host);

    // Devices
    if (p.devices.length && !p.user && !Object.keys(p.fields).length) {
      importFromPaste(p);
      toast('success', 'Devices added', t('{n} device(s) found.', { n: p.devices.length }));
      close();
      return;
    }
    // Employee record after a ticket → merge
    const data = stage === 'user' && ticket ? mergeUser(ticket, p) : p;
    // A user record's own address identifies the employee.
    if (!data.userSysId && link?.table === 'sys_user') data.userSysId = link.sysId;
    if (data.userSysId && host) setUserRef({ host, sysId: data.userSysId });
    loadPasted(data);
    importFromPaste(data);
    setTicket(data);
    toast('success', 'Filled in from ServiceNow', data.fields.number || data.user?.name || '');
    if (hardwareOnly() && tab !== 'hardware') useStore.getState().setTab('hardware');

    const needUser = stage === 'record' && data.userSysId && host && !data.user?.email && !data.user?.userName;
    if (needUser) return setStage('user');
    if ((tab === 'hardware' || hardwareOnly()) && data.userSysId && host && stage !== 'devices' && !data.currentDevice) return setStage('devices');
    close();
  };

  const readFile = async (f: File) => {
    if (f.size > 2_000_000) return setError(t('This file is too large.'));
    const content = await f.text();
    setText(content);
    apply(content);
  };

  const fromClipboard = async () => {
    try {
      setText(await navigator.clipboard.readText());
    } catch {
      setError(t('Your browser did not allow reading the clipboard. Click in the box and press Ctrl+V.'));
    }
  };

  const stageInfo: Record<Stage, { title: string; button: string; icon: JSX.Element }> = {
    record: { title: 'Download the record from ServiceNow', button: 'Download from ServiceNow', icon: <Download size={15} /> },
    user: { title: 'Now get the employee’s details', button: 'Download employee details', icon: <User size={15} /> },
    devices: { title: 'Optional: get the employee’s devices', button: 'Download devices', icon: <Laptop size={15} /> },
  };
  const info = stageInfo[stage];

  return (
    <Modal
      open={pasteOpen}
      wide
      onClose={close}
      title={t('Paste from ServiceNow')}
      description={t('Bring a ticket or user from ServiceNow into the toolkit — with your own ServiceNow login.')}
      footer={
        <>
          <Button onClick={close}>{stage === 'record' ? t('Cancel') : stage === 'devices' ? t('Skip') : t('Done')}</Button>
          <Button variant="primary" icon={<CheckCircle2 size={16} />} disabled={!text.trim()} onClick={() => apply()}>
            {t('Fill in')}
          </Button>
        </>
      }
    >
      <div className="space-y-6">
        {(stage === 'record' || (stage === 'devices' && !employee)) && (
          <section>
            <div className="mb-2 flex items-center gap-2 text-[14px] font-semibold">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand-600 text-[12px] text-white">1</span>
              {stage === 'devices' ? t('Copy the address of the employee (user page) in ServiceNow') : t('Copy the address of the ticket or user in ServiceNow')}
            </div>
            <Field label={t('ServiceNow address')} help={t('Click the address bar in your ServiceNow tab, press Ctrl+C and paste it here.')}>
              <div className="relative">
                <Link2 size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-400" />
                <Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://servicenow.odido.nl/…" className="!pl-9" aria-label={t('ServiceNow address')} />
              </div>
            </Field>
            {url && !link && <p className="tk-help !text-amber-700">{t('This is not the address of a ServiceNow record. Open the ticket or user first, then copy the address.')}</p>}
          </section>
        )}
        {stage !== 'record' && ticket && (
          <Notice tone="green" icon={<CheckCircle2 size={16} />} title={t('Filled in from {record}', { record: ticket?.fields.number || ticket?.user?.name || '' })}>
            {stage === 'user' ? t('One more step to add the employee’s email and ID.') : t('Add the employee’s devices, or click Skip.')}
          </Notice>
        )}

        {stepLink && (
          <section className="rounded-xl border border-ink-200 bg-ink-25 p-4 dark:border-ink-700 dark:bg-ink-850">
            <div className="mb-2 flex items-center gap-2 text-[14px] font-semibold">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand-600 text-[12px] text-white">2</span>
              {t(info.title)}
            </div>
            <a
              href={stepLink}
              target="_blank"
              rel="noreferrer"
              className="inline-flex h-10 items-center gap-2 rounded-[10px] bg-ink-900 px-4 text-[13.5px] font-medium text-white transition hover:bg-ink-800 dark:bg-white dark:text-ink-900"
            >
              {info.icon} {t(info.button)}
            </a>
            {assetsLink && (
              <a
                href={assetsLink}
                target="_blank"
                rel="noreferrer"
                className="ml-2 inline-flex h-10 items-center gap-2 rounded-[10px] border border-ink-200 bg-white px-4 text-[13.5px] font-medium text-ink-800 transition hover:bg-ink-50 dark:border-ink-700 dark:bg-ink-800 dark:text-ink-100"
              >
                <Boxes size={15} /> {t('Download assets')}
              </a>
            )}
            <p className="tk-help">
              {t('ServiceNow opens with your own login and gives you a small file. Drag that file into the box below (or open it, press Ctrl+A, Ctrl+C and paste it).')}
              {assetsLink && ` ${t('No laptop in the first file? Try "Download assets" — some organisations register laptops as assets.')}`}
            </p>
          </section>
        )}

        <section>
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-[14px] font-semibold">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand-600 text-[12px] text-white">3</span>
              {t('Drop the file or paste the text here')}
            </div>
            <div className="flex gap-2">
              <input ref={fileRef} type="file" accept=".xml,.json,.txt,text/xml,application/json" className="hidden" aria-label={t('Choose file')} onChange={(e) => (e.target.files?.[0] && readFile(e.target.files[0]), (e.target.value = ''))} />
              <Button size="sm" variant="secondary" icon={<FileUp size={14} />} onClick={() => fileRef.current?.click()}>
                {t('Choose file')}
              </Button>
              <Button size="sm" variant="secondary" icon={<ClipboardPaste size={14} />} onClick={fromClipboard}>
                {t('Paste')}
              </Button>
            </div>
          </div>
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragOver(false);
              const f = e.dataTransfer.files?.[0];
              if (f) readFile(f);
              else {
                const d = e.dataTransfer.getData('text');
                if (d) setText(d);
              }
            }}
            className={cx('rounded-xl transition', dragOver && 'ring-2 ring-brand-500 ring-offset-2')}
          >
            <TextArea rows={6} value={text} onChange={(e) => setText(e.target.value)} placeholder={t('Drag the downloaded file here, or press Ctrl+V')} aria-label={t('Pasted ServiceNow data')} className="font-mono !text-[12px]" />
          </div>
          {error && <p className="tk-help !text-rose-600">{error}</p>}
        </section>

        {stage === 'record' && (
          <Notice tone="gray" icon={<Info size={16} />}>
            {t('Download does not work? Open the ticket in ServiceNow, select the whole page (Ctrl+A), copy it (Ctrl+C) and paste it here. Check the result — not every field can be read that way.')}
          </Notice>
        )}
      </div>
    </Modal>
  );
}
