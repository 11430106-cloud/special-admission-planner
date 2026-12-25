import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import type { Program } from '../src/types';
import { emptyPreparation, withRequirements } from '../src/preparation/model';
import {
  loadRequirements, mergeRequirements, requirements, requirementsError, requirementsStatus,
} from '../src/preparation/requirements';

const valid = readFileSync('public/data/requirements.json', 'utf8');
const brochure = readFileSync('public/data/brochure.json', 'utf8');
const programs = new Map<string, Program>(JSON.parse(readFileSync('public/data/programs.json', 'utf8')).programs.map((p: Program) => [p.id, p]));
afterEach(() => vi.unstubAllGlobals());
describe('校方要求載入錯誤', () => {
  it.each([404, 500])('保留 HTTP %s 原因並維持載入失敗狀態', async (status) => {
    vi.stubGlobal('fetch', async () => new Response('not available', { status }));
    await loadRequirements(new Map());
    expect(requirementsStatus.value).toBe('error');
    expect(requirements.value).toBeNull();
    expect(requirementsError.value?.message).toBe(`要求資料 HTTP ${status}`);
  });
  it('網路錯誤保留原本的 Error 物件', async () => {
    const error = new TypeError('network offline');
    vi.stubGlobal('fetch', async () => { throw error; });
    await loadRequirements(new Map());
    expect(requirementsStatus.value).toBe('error');
    expect(requirementsError.value).toBe(error);
  });
  it('保留 JSON 解析錯誤類型', async () => {
    vi.stubGlobal('fetch', async () => new Response('{invalid'));
    await loadRequirements(new Map());
    expect(requirementsStatus.value).toBe('error');
    expect(requirements.value).toBeNull();
    expect(requirementsError.value).toBeInstanceOf(SyntaxError);
  });
  it('保留資料格式驗證訊息', async () => {
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ schemaVersion: 99 })));
    await loadRequirements(new Map());
    expect(requirementsStatus.value).toBe('error');
    expect(requirementsError.value?.message).toBe('要求資料版本無效');
  });
  it('重新載入時清除舊錯誤，成功後提供通過驗證的資料', async () => {
    vi.stubGlobal('fetch', async () => { throw new Error('offline'); });
    await loadRequirements(new Map());
    let resolve!: () => void;
    const wait = new Promise<void>((done) => { resolve = done; });
    vi.stubGlobal('fetch', async (url: string) => { await wait; return new Response(url.includes('brochure') ? brochure : valid); });
    const pending = loadRequirements(new Map());
    expect(requirementsStatus.value).toBe('loading');
    expect(requirementsError.value).toBeNull();
    resolve();await pending;
    expect(requirementsStatus.value).toBe('ready');
    expect(requirements.value?.schemaVersion).toBe(1);
    expect(Object.keys(requirements.value!.programs)).toHaveLength(3);
    expect(requirementsError.value).toBeNull();
  });
});

describe('簡章整理的繳交資料', () => {
  const file = mergeRequirements(JSON.parse(valid), JSON.parse(brochure), programs);
  const of = (school: string, dept: string) =>
    Object.values(file.programs).find((p) => p.school === school && p.deptDisplay === dept)!;
  it('清大資工列出五項指定資料、頁碼和截止時間', () => {
    const { requirements: list } = of('國立清華大學', '資訊工程學系');
    expect(list.map((r) => r.title)).toEqual(expect.arrayContaining(['個人學習資料表', '成績單', '自傳', '推薦函', '其他有利審查資料', '學歷證明']));
    const letter = list.find((r) => r.title === '推薦函')!;
    expect(letter.specification).toContain('2 封');
    expect(letter.sources[0].pageOrSection).toBe('PDF第21頁');
    expect(letter.deadline).toBeNull();
    expect(list.find((r) => r.title === '自傳')!.deadline).toMatchObject({ date: '2026-10-13', time: '17:00' });
  });
  it('人工核對過的校系不會被蓋掉', () => {
    expect(file.programs['116:10ldb84']).toEqual(JSON.parse(valid).programs['116:10ldb84']);
  });
  it('全校共同和系所分則重複的證明只列一次', () => {
    for (const p of Object.values(file.programs)) {
      const titles = p.requirements.map((r) => r.title);
      expect(new Set(titles).size, p.programId).toBe(titles.length);
    }
  });
  it('觀察中的校系直接帶出項目，動過的保留進度', () => {
    const { programId, requirements: list } = of('國立清華大學', '資訊工程學系');
    const key = `116:${programId}`;
    const shown = withRequirements(emptyPreparation(), [programId], file);
    const items = Object.values(shown.applications[key]);
    expect(items).toHaveLength(list.length);
    const mine = emptyPreparation();
    mine.applications[key] = { [items[0].id]: { ...items[0], status: 'ready' } };
    const again = withRequirements(mine, [programId], file).applications[key];
    expect(again[items[0].id].status).toBe('ready');
    expect(Object.keys(again)).toHaveLength(list.length);
    expect(Object.keys(mine.applications[key])).toHaveLength(1);
  });
});
