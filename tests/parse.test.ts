import { describe, expect, it } from 'vitest';
import {
  categorizeLink,
  deptDisplayName,
  formatDateValue,
  isSecurityDept,
  mergeLinks,
  parseDateField,
  parseSheetLinks,
  splitClusters,
  token,
} from '../src/lib/parse';

describe('parseDateField', () => {
  it.each([
    ['2026/10/01', { kind: 'date', start: '2026-10-01', end: '2026-10-01', tentative: false }],
    ['2026/9/11  ★', { kind: 'date', start: '2026-09-11', end: '2026-09-11', tentative: true }],
    ['2026/11/11 ~ 2026/11/20 ★', { kind: 'date', start: '2026-11-11', end: '2026-11-20', tentative: true }],
    ['2026/11/11 ～ 2026/11/20', { kind: 'date', start: '2026-11-11', end: '2026-11-20', tentative: false }],
    ['2026/12/08 ~ 2026/12/08', { kind: 'date', start: '2026-12-08', end: '2026-12-08', tentative: false }],
  ])('%s', (raw, expected) => {
    expect(parseDateField(raw)).toEqual(expected);
  });

  it('非日期狀態', () => {
    expect(parseDateField('未公告').kind).toBe('pending');
    expect(parseDateField('未公布').kind).toBe('pending');
    expect(parseDateField('').kind).toBe('pending');
    expect(parseDateField('已公告').kind).toBe('announced');
    expect(parseDateField('116未招生').kind).toBe('not-offered');
  });

  it('不合法日期與反向區間', () => {
    expect(parseDateField('2026/02/30').kind).toBe('invalid');
    expect(parseDateField('2026/11/20 ~ 2026/11/11').kind).toBe('invalid');
    expect(parseDateField('下旬').kind).toBe('invalid');
  });

  it('formatDateValue', () => {
    expect(formatDateValue(parseDateField('2026/11/11 ~ 2026/11/20 ★'))).toBe('2026/11/11 ~ 2026/11/20（暫定）');
    expect(formatDateValue(parseDateField('2026/12/08'))).toBe('2026/12/08');
  });
});

describe('連結', () => {
  it('解析試算表多行連結', () => {
    const links = parseSheetLinks('簡章網址 ( https://a.edu.tw/x )\n東海大學報名系統 ( https://b.edu.tw )\n沒有網址');
    expect(links).toHaveLength(2);
    expect(links[0]).toMatchObject({ label: '簡章網址', url: 'https://a.edu.tw/x', category: 'brochure' });
    expect(links[1].category).toBe('register');
  });

  it('分類', () => {
    expect(categorizeLink('簡章網址')).toBe('brochure');
    expect(categorizeLink('招生網路報名')).toBe('register');
    expect(categorizeLink('清華大學招生專區')).toBe('admission');
    expect(categorizeLink('資訊工程學系')).toBe('dept');
    expect(categorizeLink('學校官網')).toBe('other');
  });

  it('合併時以正規化網址去重', () => {
    const a = parseSheetLinks('簡章網址 ( https://a.edu.tw/x/ )');
    const b = [{ label: '簡章網址', url: 'http://A.edu.tw/x', category: 'brochure' as const, source: 'moe' as const }];
    expect(mergeLinks(a, b)).toHaveLength(1);
  });
});

describe('系所與學群', () => {
  it('資安外加顯示名稱', () => {
    expect(deptDisplayName('資訊工程學系', '資安外加')).toBe('資訊工程學系資安外加');
    expect(deptDisplayName('資訊工程學系', '特殊選才')).toBe('資訊工程學系');
  });
  it('資安系判斷', () => {
    expect(isSecurityDept('人工智慧與資訊安全學士學位學程')).toBe(true);
    expect(isSecurityDept('資訊工程學系')).toBe(false);
  });
  it('學群分割', () => {
    expect(splitClusters('資訊學群、工程學群')).toEqual(['資訊學群', '工程學群']);
    expect(splitClusters('')).toEqual(['未填學群']);
  });
  it('token 為 6 字元 ASCII 且穩定', () => {
    expect(token('北區')).toMatch(/^[0-9a-z]{6}$/);
    expect(token('北區')).toBe(token('北區'));
    expect(token('北區')).not.toBe(token('南區'));
  });
});

describe('試算表新出現的日期寫法', () => {
  it.each([
    ['2026/12/05、12/06', { start: '2026-12-05', end: '2026-12-06' }],
    ['2026/12/04-115/12/06|各學系自訂', { start: '2026-12-04', end: '2026-12-06' }],
    ['2026/11/06-115/11/13|各學系自訂', { start: '2026-11-06', end: '2026-11-13' }],
    ['115/10/20 ~ 115/10/27', { start: '2026-10-20', end: '2026-10-27' }],
  ])('%s', (raw, exp) => {
    expect(parseDateField(raw)).toMatchObject({ kind: 'date', ...exp });
  });

  it('採書面審查不是錯誤', () => {
    expect(parseDateField('採書面審查')).toEqual({ kind: 'announced', text: '採書面審查' });
  });

  it('起訖顛倒仍視為錯誤', () => {
    expect(parseDateField('2026/11/14 ~ 2026/11/04').kind).toBe('invalid');
  });
});
