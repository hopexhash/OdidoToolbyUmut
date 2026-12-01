import { useMemo, useState } from 'react';
import { CheckCircle2, ClipboardPaste, ExternalLink, Info, Laptop, Link2 } from 'lucide-react';
import { buildDataLink, buildDevicesLink, parsePasted } from '../core/paste';
import { storage } from '../core/storage';
import { useT } from '../i18n';
import { useHw } from '../state/hwStore';
import { useStore } from '../state/store';
import { Button, Field, Input, Modal, Notice, TextArea } from './components/ui';

/**
 * Standalone mode: brings ServiceNow data into the toolkit by copy & paste.
 * 1. Paste the record's address → the toolkit builds a ServiceNow data link.
 * 2. Open it (own login, own permissions), Ctrl+A, Ctrl+C.
 * 3. Paste it here. Plain page text also works as a fallback.
 */
export function PasteDialog() {
  const t = useT();
  const { pasteOpen, setPasteOpen, loadPasted, toast, tab } = useStore();
  const importFromPaste = useHw((s) => s.importFromPaste);
  const [url, setUrl] = useState('');
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [userName, setUserName] = useState('');
  const link = useMemo(() => buildDataLink(url), [url]);
  const host = link?.host || storage.get<string>('paste.host', '');
  const devicesLink = host && userName ? buildDevicesLink(host, userName) : '';

  const close = () => {
    setPasteOpen(false);
    setText('');
    setError('');
  };

  const fromClipboard = async () => {
    try {
      setText(await navigator.clipboard.readText());
    } catch {
      setError(t('Your browser did not allow reading the clipboard. Click in the box and press Ctrl+V.'));
    }
  };

  const apply = () => {
    const p = parsePasted(text);
    if (!p) {
      setError(t('No ServiceNow information was found in the pasted text. Check that you copied the whole page (Ctrl+A, Ctrl+C).'));
      return;
    }
    setError('');
    if (link) storage.set('paste.host', link.host);
    importFromPaste(p);
    if (p.devices.length && !p.user) {
      toast('success', 'Devices added', t('{n} device(s) found.', { n: p.devices.length }));
      close();
      return;
    }
    loadPasted(p);
    toast('success', 'Filled in from ServiceNow', p.fields.number || p.user?.name || '');
    setText('');
    if (tab === 'hardware' && p.user?.userName && (link || host) && p.kind !== 'text') {
      setUserName(p.user.userName);
      return; // offer the optional devices step
    }
    close();
  };

  return (
    <Modal
      open={pasteOpen}
      wide
      onClose={close}
      title={t('Paste from ServiceNow')}
      description={t('Bring a ticket or user from ServiceNow into the toolkit in three steps.')}
      footer={
        <>
          <Button onClick={close}>{userName ? t('Done') : t('Cancel')}</Button>
          <Button variant="primary" icon={<CheckCircle2 size={16} />} disabled={!text.trim()} onClick={apply}>
            {t('Fill in')}
          </Button>
        </>
      }
    >
      <div className="space-y-6">
        {userName && devicesLink ? (
          <Notice tone="green" icon={<CheckCircle2 size={16} />} title={t('Filled in. Want the employee’s devices too? (optional)')}>
            <ol className="mt-1 list-decimal space-y-1 pl-4">
              <li>
                <a href={devicesLink} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-semibold underline">
                  <Laptop size={13} /> {t('Open the devices page')} <ExternalLink size={12} />
                </a>
              </li>
              <li>{t('Press Ctrl+A and then Ctrl+C on that page.')}</li>
              <li>{t('Paste it below and click Fill in.')}</li>
            </ol>
          </Notice>
        ) : (
          <section>
            <div className="mb-2 flex items-center gap-2 text-[14px] font-semibold">
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-brand-600 text-[12px] text-white">1</span>
              {t('Copy the address of the ticket or user in ServiceNow')}
            </div>
            <Field label={t('ServiceNow address')} help={t('Click the address bar in your ServiceNow tab, press Ctrl+C and paste it here.')}>
              <div className="relative">
                <Link2 size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-400" />
                <Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://odido.service-now.com/…" className="!pl-9" aria-label={t('ServiceNow address')} />
              </div>
            </Field>
            {url && !link && <p className="tk-help !text-amber-700">{t('This is not the address of a ServiceNow record. Open the ticket or user first, then copy the address.')}</p>}
            {link && (
              <div className="mt-4 rounded-xl border border-ink-200 bg-ink-25 p-4 dark:border-ink-700 dark:bg-ink-850">
                <div className="mb-2 flex items-center gap-2 text-[14px] font-semibold">
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-brand-600 text-[12px] text-white">2</span>
                  {t('Open the data page and copy everything')}
                </div>
                <a
                  href={link.url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex h-10 items-center gap-2 rounded-[10px] bg-ink-900 px-4 text-[13.5px] font-medium text-white transition hover:bg-ink-800 dark:bg-white dark:text-ink-900"
                >
                  <ExternalLink size={15} /> {t('Open the data page')}
                </a>
                <p className="tk-help">{t('It opens in a new tab with your own ServiceNow login. Press Ctrl+A and then Ctrl+C there.')}</p>
              </div>
            )}
          </section>
        )}

        <section>
          <div className="mb-2 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-[14px] font-semibold">
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-brand-600 text-[12px] text-white">3</span>
              {t('Paste it here')}
            </div>
            <Button size="sm" variant="secondary" icon={<ClipboardPaste size={14} />} onClick={fromClipboard}>
              {t('Paste')}
            </Button>
          </div>
          <TextArea rows={7} value={text} onChange={(e) => setText(e.target.value)} placeholder={t('Press Ctrl+V here')} aria-label={t('Pasted ServiceNow data')} className="font-mono !text-[12px]" />
          {error && <p className="tk-help !text-rose-600">{error}</p>}
        </section>

        {!userName && (
          <Notice tone="gray" icon={<Info size={16} />}>
            {t('No data page? You can also open the ticket in ServiceNow, select the whole page (Ctrl+A), copy it (Ctrl+C) and paste it here. Check the result — not every field can be read that way.')}
          </Notice>
        )}
      </div>
    </Modal>
  );
}
