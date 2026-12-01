import { create } from 'zustand';
import { toIsoDate } from '../core/dates';
import { extractHardwareInfo, type DeviceOption, type HwExtract } from '../core/hardware/extract';
import { emptyForm, type HwField, type HwForm } from '../core/hardware/model';
import { storage } from '../core/storage';
import { useStore } from './store';

/**
 * State of the Hardware Form Generator. The form in progress lives in
 * sessionStorage (gone when the browser closes); form preferences
 * (location, theme, custom logo) are remembered in localStorage.
 */
interface Prefs {
  location: string;
  theme: HwForm['theme'];
  logo: string | null;
}

interface HwState {
  form: HwForm;
  devices: DeviceOption[];
  description: string;
  suggestedType: HwForm['type'];
  warnings: string[];
  importing: boolean;
  lastImport: number | null;
  prefs: Prefs;
  patch(p: Partial<HwForm>): void;
  setField(k: HwField, v: string): void;
  importFromServiceNow(): Promise<HwExtract | null>;
  manualEntry(): void;
  clear(): void;
  setPrefs(p: Partial<Prefs>): void;
}

const today = () => toIsoDate(new Date());
const repName = () => {
  const s = useStore.getState();
  return s.settings.technicianName || s.snapshot?.sessionUser || '';
};
const loadPrefs = (): Prefs => ({ location: 'The Hague', theme: 'dark', logo: null, ...storage.get<Partial<Prefs>>('hw.prefs', {}) });
const fresh = (prefs: Prefs): HwForm => ({ ...emptyForm(today(), repName()), location: prefs.location, theme: prefs.theme });

export const useHw = create<HwState>((set, get) => {
  const prefs = loadPrefs();
  const saved = storage.session.get<HwForm | null>('hw.form', null);
  const persist = (form: HwForm) => storage.session.set('hw.form', form);
  return {
    form: saved ? { ...fresh(prefs), ...saved } : fresh(prefs),
    devices: storage.session.get<DeviceOption[]>('hw.devices', []),
    description: '',
    suggestedType: '',
    warnings: [],
    importing: false,
    lastImport: null,
    prefs,

    patch(p) {
      const form = { ...get().form, ...p };
      persist(form);
      set({ form });
    },
    setField(k, v) {
      const form = { ...get().form, [k]: v, fromServiceNow: { ...get().form.fromServiceNow, [k]: false } };
      persist(form);
      set({ form });
    },

    async importFromServiceNow() {
      if (get().importing) return null;
      set({ importing: true });
      try {
        const s = useStore.getState().settings;
        const x = await extractHardwareInfo({ useRest: s.useRestApi, userFields: s.fieldMap.affected_user?.fields });
        const base = fresh(get().prefs);
        const keep = get().form;
        const fromServiceNow: HwForm['fromServiceNow'] = {};
        const form: HwForm = {
          ...base,
          // The technician always chooses the type; a type chosen for this same record is kept.
          type: keep.recordSysId && keep.recordSysId === x.sysId ? keep.type : '',
          items: keep.recordSysId && keep.recordSysId === x.sysId ? keep.items : base.items,
          location: keep.location || base.location,
          date: today(),
          representative: keep.representative || base.representative,
          recordSysId: x.sysId,
          recordLabel: x.recordLabel,
          fromServiceNow,
        };
        for (const [k, v] of Object.entries(x.values) as [HwField, string][]) {
          form[k] = v;
          fromServiceNow[k] = true;
        }
        persist(form);
        storage.session.set('hw.devices', x.devices);
        set({ form, devices: x.devices, description: x.description, suggestedType: x.suggestedType, warnings: x.warnings, lastImport: Date.now() });
        return x;
      } catch {
        set({ warnings: ['The information could not be read from this page. Fill in the form manually.'] });
        return null;
      } finally {
        set({ importing: false });
      }
    },

    manualEntry() {
      const form = { ...fresh(get().prefs), type: get().form.type };
      persist(form);
      set({ form, devices: [], warnings: [], description: '', suggestedType: '', lastImport: null });
    },
    clear() {
      const form = fresh(get().prefs);
      persist(form);
      storage.session.remove('hw.devices');
      set({ form, devices: [], warnings: [], description: '', suggestedType: '', lastImport: null });
    },
    setPrefs(p) {
      const prefs = { ...get().prefs, ...p };
      storage.set('hw.prefs', prefs);
      set({ prefs });
      if (p.theme || p.location) get().patch({ ...(p.theme ? { theme: p.theme } : {}), ...(p.location ? { location: p.location } : {}) });
    },
  };
});
