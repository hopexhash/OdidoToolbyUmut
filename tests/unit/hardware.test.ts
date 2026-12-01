import { describe, expect, it } from 'vitest';
import { emptyForm, longDate, pdfFileName, suggestType, validate } from '../../src/toolkit/core/hardware/model';
import { buildBookmarklet } from '../../src/shared/bookmarklet';

describe('hardware form model', () => {
  it('formats the date like the original form', () => {
    expect(longDate('2026-12-01')).toBe('Tuesday, December 1, 2026');
  });
  it('builds a safe filename', () => {
    expect(pdfFileName({ name: 'Chloë de Behr', reference: 'RITM0012345' })).toBe('Odido_Hardware_Form_Chloe_de_Behr_RITM0012345.pdf');
    expect(pdfFileName({ name: 'Jan', reference: '' })).toBe('Odido_Hardware_Form_Jan.pdf');
  });
  it('suggests a type but never forces one', () => {
    expect(suggestType('Leaver - return laptop')).toBe('leaver');
    expect(suggestType('Nieuwe medewerker start maandag')).toBe('joiner');
    expect(suggestType('Laptop screen broken')).toBe('swap_defect');
    expect(suggestType('Laptop upgrade end of life')).toBe('swap_upgrade');
    expect(suggestType('Printer issue')).toBe('');
  });
  it('blocks generation without name and type, warns for the rest', () => {
    const f = emptyForm('2026-12-01');
    const v = validate(f);
    expect(v.errors).toHaveLength(2);
    const ok = validate({ ...f, type: 'leaver', name: 'Chloe Behr' });
    expect(ok.errors).toHaveLength(0);
    expect(ok.warnings.length).toBeGreaterThan(0);
  });
  it('hardware bookmarklet opens the hardware section', () => {
    expect(buildBookmarklet('https://x.example/', ['a.service-now.com'], { open: 'hardware' })).toContain('open:"hardware"');
    expect(buildBookmarklet('https://x.example/', ['a.service-now.com'])).not.toContain('open:');
  });
});
