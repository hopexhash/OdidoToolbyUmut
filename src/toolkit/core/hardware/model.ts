/**
 * Odido Hardware Asset Form — data model and the fixed document text,
 * transcribed from the official Word form (Hardware asset form).
 * Edit the texts here if the official wording changes.
 */
export type FormType = 'joiner' | 'leaver' | 'swap_defect' | 'swap_upgrade' | 'handed_out';
export const FORM_TYPES: { id: FormType; label: string }[] = [
  { id: 'joiner', label: 'Joiner' },
  { id: 'leaver', label: 'Leaver' },
  { id: 'swap_defect', label: 'Swap Defect' },
  { id: 'swap_upgrade', label: 'Swap Upgrade' },
  { id: 'handed_out', label: 'Handed Out' }, // someone only comes to pick up items
];
export const isSwap = (t: FormType | '') => t === 'swap_defect' || t === 'swap_upgrade';

export type ItemKey = 'laptop' | 'adapter' | 'headset' | 'monitor' | 'dock' | 'keyboard' | 'mouse';
export const ITEMS: { id: ItemKey; label: string }[] = [
  { id: 'laptop', label: 'Laptop' },
  { id: 'adapter', label: 'Laptop adapter' },
  { id: 'headset', label: 'Headset' },
  { id: 'monitor', label: 'Monitor' },
  { id: 'dock', label: 'Docking station' },
  { id: 'keyboard', label: 'Keyboard' },
  { id: 'mouse', label: 'Mouse' },
];

export type ReasonKey = 'battery' | 'screen' | 'keyboard' | 'webcam' | 'usbc' | 'other';
export const REASONS: { id: ReasonKey; label: string }[] = [
  { id: 'battery', label: 'Battery' },
  { id: 'screen', label: 'Screen' },
  { id: 'keyboard', label: 'Keyboard' },
  { id: 'webcam', label: 'Webcam' },
  { id: 'usbc', label: 'USB-C port' },
  { id: 'other', label: 'Other' },
];

/** Fields that can come from ServiceNow. */
export type HwField = 'name' | 'employeeId' | 'email' | 'phone' | 'reference' | 'currentDevice' | 'newDevice';

export interface HwForm {
  type: FormType | '';
  name: string;
  employeeId: string;
  email: string;
  phone: string;
  reference: string;
  currentDevice: string;
  newDevice: string;
  items: Record<ItemKey, boolean>;
  reasons: Record<ReasonKey, boolean>;
  reasonText: string;
  location: string;
  date: string; // yyyy-MM-dd
  representative: string;
  theme: 'dark' | 'light';
  /** Which fields were filled in from ServiceNow (for badges in the editor). */
  fromServiceNow: Partial<Record<HwField, boolean>>;
  /** sys_id of the record the form was imported from. */
  recordSysId: string | null;
  recordLabel: string;
}

export function emptyForm(today: string, representative = ''): HwForm {
  return {
    type: '',
    name: '',
    employeeId: '',
    email: '',
    phone: '',
    reference: '',
    currentDevice: '',
    newDevice: '',
    items: { laptop: true, adapter: true, headset: false, monitor: false, dock: false, keyboard: false, mouse: false },
    reasons: { battery: false, screen: false, keyboard: false, webcam: false, usbc: false, other: false },
    reasonText: '',
    location: 'The Hague',
    date: today,
    representative,
    theme: 'light',
    fromServiceNow: {},
    recordSysId: null,
    recordLabel: '',
  };
}

export const DOC = {
  title: 'Hardware asset form',
  undersigned: 'Undersigned:',
  intro: 'of ODIDO Netherlands B.V. residing in The Hague and Arnhem further mentioned as “ODIDO”, hereinafter referred to as employee:',
  rows: ['ID', 'E-mail', 'Phone number (optional)', 'ServiceNow reference', 'Current Device', 'New Device'],
  typeNote: 'In case of leaver or swap laptop the device is handed in in good condition',
  continuation:
    'with all accessories and the user shall forfeit all the rights to the device after he hands it over to ODIDO. In case of joiner, leaver or swap the conditions in the articles, at the end of this user agreement are applicable.',
  pleaseNote: 'Please note: you will only receive a new laptop when you return your previous laptop.',
  receipt: 'Receipt / Handover',
  swapTitlePre: 'In case of ',
  swapTitleBold: 'swap',
  swapTitlePost: ' (defect or upgrade) Write down cause',
  drawnUp: (place: string) => `This drawn up in duplicate in ${place || '________________'} d.d. `,
  company: 'ODIDO Netherlands B.V.',
  helpdesk: 'OSS Support / IT Helpdesk',
  signatureEmployee: 'Signature employee',
  conditionsTitle: 'Condition of the issuance:',
  articles: [
    {
      title: 'Article 1',
      text: [
        'The device and associated accessories will be distributed by ODIDO to the user on the day this agreement is signed. The device must be used by the user to fulfill his/her work during his/her employment with ODIDO. The laptop must be securely saved at all time. The device and associated accessories remain the property of ODIDO. By signing this agreement, the user declares that he/she received both the device and associated accessories in a good condition and will handle the device with the necessary care.',
      ],
    },
    {
      title: 'Article 2',
      text: [
        'This agreement ends the moment the user’s employment ends or when the user’s function changes and the device is no longer necessary. At the end of this agreement, the user is obliged to return the device and associated accessories in good condition to the ODIDO IT Service Desk immediately. In case his/her employment ends, the end of this agreement will be the last actual working day of the user. When the user does not hand in the device and associated accessories, the current value of the device and accessories, taking the age of the device and the accessories into account, will be deducted from the user’s last salary or the final invoice in case the user is a contractor. Furthermore ODIDO is entitled to end this agreement, effective immediately, if ODIDO finds this necessary (after which the user is obliged to hand in the device and accessories immediately)',
      ],
    },
    {
      title: 'Article 3',
      text: [
        'User shall take reasonable and prudent care to maintain the device in good condition and protect it from loss, theft and damage.',
        'User shall not lend the device to another for his/her individual use.',
        'In the event of damage to or loss/theft of the device or accessories which is attributable to the employee, ODIDO is entitled to claim the cost of the damage or loss/theft from the employee (which cost will be deducted from the user’s salary or invoice in case of a contractor). In case of theft or loss, the user must personally hand in an official police report to a staff member of the ODIDO Business Security.',
      ],
    },
    {
      title: 'Article 4',
      text: [
        'User is obliged to follow the instructions of ODIDO and the points stated in this agreement. Installing illegal software, hacking tools or other software which is not supported by ODIDO is strictly prohibited. Saving non business related music, photos or video files and erotic or pornographic material is not allowed. The user is familiar with the current user policies regarding computers within ODIDO and the ODIDO Code of Conduct (as published on the ODIDO intranet site). ODIDO is authorized to unilaterally change the conditions of this agreement if the company interest of ODIDO justifies this decision.',
      ],
    },
  ],
};

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
/** "Tuesday, December 1, 2026" — the format used on the original form. */
export function longDate(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return '';
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return `${DAYS[d.getDay()]}, ${MONTHS[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`;
}

/**
 * "FULL NAME - LAPTOP.pdf", e.g. "Peter Janse - OLT-753X362.pdf".
 * Uses the current device; for a joiner without a current device, the new device.
 */
export function pdfFileName(f: Pick<HwForm, 'name' | 'currentDevice' | 'newDevice'>): string {
  const clean = (s: string) =>
    s
      .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  const name = clean(f.name) || 'Hardware form';
  const device = clean(f.currentDevice || f.newDevice || '');
  return `${device ? `${name} - ${device}` : name}.pdf`;
}

export interface Validation {
  errors: string[];
  warnings: string[];
}
/** Blocking errors and non-blocking warnings before a PDF is generated. */
export function validate(f: HwForm): Validation {
  const errors: string[] = [];
  const warnings: string[] = [];
  if (!f.type) errors.push('Choose the form type.');
  if (!f.name.trim()) errors.push('The employee name is missing.');
  if (!f.employeeId.trim()) warnings.push('Employee ID is empty — it will be left blank on the form.');
  if (!f.email.trim()) warnings.push('Email is empty — it will be left blank on the form.');
  if (!f.reference.trim()) warnings.push('ServiceNow reference is empty — it will be left blank on the form.');
  if (!f.currentDevice.trim() && f.type !== 'joiner' && f.type !== 'handed_out') warnings.push('Current device is empty — it will be left blank on the form.');
  if (isSwap(f.type) && !Object.values(f.reasons).some(Boolean) && !f.reasonText.trim()) warnings.push('No swap reason selected.');
  if (!Object.values(f.items).some(Boolean)) warnings.push('No hardware items are ticked.');
  return { errors, warnings };
}

/** Suggests a form type from the request text. Only a suggestion — the user always chooses. */
export function suggestType(text: string): FormType | '' {
  const s = text.toLowerCase();
  if (/\b(leaver|uit dienst|offboard|off-board|vertrek|exit|einde dienstverband|inleveren)\b/.test(s)) return 'leaver';
  if (/\b(joiner|new hire|nieuwe medewerker|in dienst|onboard|on-board|starter|new starter)\b/.test(s)) return 'joiner';
  if (/\b(upgrade|vervangingstermijn|end of life|eol|lifecycle|refresh)\b/.test(s)) return 'swap_upgrade';
  if (/\b(ophalen|afhalen|uitgifte|uitgeven|pick ?up|collect|handed out|hand out)\b/.test(s)) return 'handed_out';
  if (/\b(defect|kapot|broken|stuk|damaged|beschadigd|swap|replacement|vervang)/.test(s)) return 'swap_defect';
  return '';
}

/**
 * The form's "ID" (e.g. ID080474). Prefers the employee number; the user ID is only
 * used when it is not an email address (at Odido the user ID is the email address).
 */
export function pickEmployeeId(employeeNumber?: string, userName?: string): string {
  const n = (employeeNumber || '').trim();
  if (n) return n;
  const u = (userName || '').trim();
  return u && !u.includes('@') ? u : '';
}
