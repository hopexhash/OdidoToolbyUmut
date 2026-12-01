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

import { parsePasted } from '../../src/toolkit/core/paste';
import { pickEmployeeId } from '../../src/toolkit/core/hardware/model';

describe('pasted ServiceNow user page (Ctrl+A, Ctrl+C)', () => {
  const page = `User\nPeter Janse\nFirst name\nPeter\nLast name\nJanse\nUser ID\npeter.janse@odido.nl\nEmployee number\nID070001\nTitle\nEngineer\nEmail\npeter.janse@odido.nl\nMobile phone\n+31627047958`;
  it('reads first + last name and the employee number', () => {
    const p = parsePasted(page)!;
    expect(p.user?.name).toBe('Peter Janse');
    expect(pickEmployeeId(p.user?.employeeNumber, p.user?.userName)).toBe('ID070001');
    expect(p.user?.email).toBe('peter.janse@odido.nl');
    expect(p.user?.phone).toBe('+31627047958');
  });
  it('never uses an email address as the employee ID', () => {
    const p = parsePasted('First name\nPeter\nLast name\nJanse\nUser ID\npeter.janse@odido.nl')!;
    expect(pickEmployeeId(p.user?.employeeNumber, p.user?.userName)).toBe('');
  });
  it('does not take the next label as a value when a field is empty', () => {
    const p = parsePasted('First name\nPeter\nLast name\nJanse\nEmployee number\nEmail\npeter.janse@odido.nl')!;
    expect(p.user?.employeeNumber).toBe('');
    expect(p.user?.email).toBe('peter.janse@odido.nl');
  });
});
