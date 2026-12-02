// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { emptyForm, longDate, pdfFileName, suggestType, validate } from '../../src/toolkit/core/hardware/model';
import { buildBookmarklet } from '../../src/shared/bookmarklet';

describe('hardware form model', () => {
  it('formats the date like the original form', () => {
    expect(longDate('2026-12-01')).toBe('Tuesday, December 1, 2026');
  });
  it('names the file "FULL NAME - LAPTOP.pdf"', () => {
    expect(pdfFileName({ name: 'Peter Janse', currentDevice: 'OLT-753X362', newDevice: '' })).toBe('Peter Janse - OLT-753X362.pdf');
    expect(pdfFileName({ name: 'Jan', currentDevice: '', newDevice: 'OLT-NEW1' })).toBe('Jan - OLT-NEW1.pdf');
    expect(pdfFileName({ name: 'Jan', currentDevice: '', newDevice: '' })).toBe('Jan.pdf');
    expect(pdfFileName({ name: 'A/B: C', currentDevice: 'OLT?1', newDevice: '' })).toBe('A B C - OLT 1.pdf');
  });
  it('suggests a type but never forces one', () => {
    expect(suggestType('Leaver - return laptop')).toBe('leaver');
    expect(suggestType('Nieuwe medewerker start maandag')).toBe('joiner');
    expect(suggestType('Laptop screen broken')).toBe('swap_defect');
    expect(suggestType('Laptop upgrade end of life')).toBe('swap_upgrade');
    expect(suggestType('Medewerker komt headset en muis ophalen')).toBe('handed_out');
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

import { findDeviceNames } from '../../src/toolkit/core/paste';

describe('current laptop', () => {
  it('spots laptop names by prefix in copied text', () => {
    expect(findDeviceNames('Configuration item OLTfg1rj64 assigned', ['OLT'])).toEqual(['OLTfg1rj64']);
    expect(findDeviceNames('BOLT nothing here', ['OLT'])).toEqual([]);
  });
  it('fills the current device from a copied user page that mentions the laptop', () => {
    const p = parsePasted('First name\nPeter\nLast name\nJanse\nEmployee number\nID090403\nAssets\nOLTpj7k2m1 HP EliteBook', { devicePrefixes: ['OLT'] })!;
    expect(p.currentDevice).toBe('OLTpj7k2m1');
  });
  it('reads an asset export (alm_hardware) and uses the CI name', () => {
    const xml = '<unload><alm_hardware><display_name>HP EliteBook</display_name><ci display_value="OLTpj7k2m1">abc</ci><serial_number>5CG4</serial_number><model_category display_value="Computer">x</model_category></alm_hardware></unload>';
    const p = parsePasted(xml)!;
    expect(p.devices[0].name).toBe('OLTpj7k2m1');
    expect(p.devices[0].computer).toBe(true);
  });
});

import { buildLaptopList, findLaptops, parseCsv } from '../../src/toolkit/core/hardware/laptopList';

describe('SharePoint laptop list', () => {
  const csv = '﻿Title,State,Location,Assignee to,Employee,Mail\r\nOLT-7HPP374,In use,The Hague,Aafke Geers,ID090569,aafke.geers@odido.nl\r\nOLT-OLD1,In stock,The Hague,Jan Jansen,ID011111,jan.jansen@odido.nl\r\nOLT-J12RJ64,In use,"The Hague, HQ",Jan Jansen,ID011111,jan.jansen@odido.nl\r\n';
  it('parses quoted CSV', () => {
    expect(parseCsv(csv)[3][2]).toBe('The Hague, HQ');
  });
  it('recognises the columns by content (ID and email) even with other header names', () => {
    const l = buildLaptopList(csv, 'x.csv');
    expect(l.entries[0]).toMatchObject({ device: 'OLT-7HPP374', id: 'ID090569', email: 'aafke.geers@odido.nl', name: 'Aafke Geers' });
  });
  it('finds by ID, then email, then name — in-use laptop first', () => {
    const l = buildLaptopList(csv, 'x.csv');
    expect(findLaptops(l, { id: 'id011111' })[0].device).toBe('OLT-J12RJ64');
    expect(findLaptops(l, { email: 'AAFKE.GEERS@odido.nl' })[0].device).toBe('OLT-7HPP374');
    expect(findLaptops(l, { name: 'Jan Jansen' })).toHaveLength(2);
    expect(findLaptops(l, { name: 'Jan' })).toHaveLength(0);
  });
  it('handles semicolon CSV (Dutch Excel)', () => {
    const l = buildLaptopList('Title;State;Assignee to;ID\nOLT-AAA111;In use;Piet Pieters;ID022222\n', 'x.csv');
    expect(findLaptops(l, { id: 'ID022222' })[0].device).toBe('OLT-AAA111');
  });
});

import { drawHardwareForm, fontMeasure, PAGE_H, type Painter } from '../../src/toolkit/core/hardware/layout';
import { DOC } from '../../src/toolkit/core/hardware/model';

describe('PDF layout', () => {
  it('fits all articles on one A4 page without running into the footer', () => {
    const texts: { s: string; y: number }[] = [];
    const noop = () => {};
    const p: Painter = { background: noop, rect: noop, roundRect: noop, line: noop, mark: noop, logo: noop, text: (s, _x, y) => texts.push({ s, y }) };
    const f = { ...emptyForm('2026-12-02', 'Umut Tester'), type: 'swap_defect' as const, name: 'Chloe Behr', reference: 'RITM0012345', reasonText: 'Battery swells' };
    drawHardwareForm(p, f, fontMeasure());
    const footerY = Math.max(...texts.filter((t) => t.s.startsWith('ODIDO Netherlands B.V. · Hardware asset form')).map((t) => t.y));
    expect(footerY).toBeLessThan(PAGE_H);
    for (const a of DOC.articles) expect(texts.some((t) => t.s === a.title)).toBe(true);
    expect(DOC.articles.map((a) => a.title)).toEqual(['Article 1', 'Article 2', 'Article 3', 'Article 4']);
    const body = texts.filter((t) => t.y < footerY - 2 && t.y > 0);
    const lastArticleLine = Math.max(...texts.filter((t) => t.y < footerY - 2).map((t) => t.y));
    expect(lastArticleLine).toBeLessThan(footerY - 12); // stays above the footer rule
    expect(body.length).toBeGreaterThan(50);
  });
});
