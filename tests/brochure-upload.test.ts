import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import type { TextItem } from 'pdfjs-dist/types/src/display/api';
import { expandBrochure, readUploaded } from '../src/preparation/brochure';
import { checkBrochure, layout, pickPages, type Page } from '../src/preparation/pages';
import { emptyProfile, validateProfile } from '../src/state/profile';
import type { Program } from '../src/types';
import { finish, keepQuoted, type BrochureRequest } from '../supabase/functions/brochure/prompt';

const 海洋 = '國立臺灣海洋大學';
const programs: Program[] = JSON.parse(readFileSync('public/data/programs.json', 'utf8')).programs;
const 資工 = programs.find((p) => p.id === '0yd3bka')!;

const pdf = await getDocument({
  data: new Uint8Array(readFileSync('tests/fixtures/海洋大學簡章.pdf')),
  verbosity: 0,
}).promise;
const pages: Page[] = [];
for (let n = 1; n <= pdf.numPages; n++) {
  const { items } = await (await pdf.getPage(n)).getTextContent();
  const text = items.filter((i): i is TextItem => 'str' in i);
  pages.push({ n, text: layout(text), raw: text.map((i) => i.str).join('') });
}
const request: BrochureRequest = { school: 海洋, dept: '資訊工程學系', plan: '特殊選才', pages };
const found = (title: string, quote: string, page = 3) =>
  ({ title, category: 'other', applicability: 'required', quote, page }) as const;

it('排版時同一行由左到右、左右欄之間留空格', () => {
  const at = (str: string, x: number, y: number) =>
    ({ str, transform: [1, 0, 0, 1, x, y], width: str.length * 10, height: 10 });
  expect(layout([at('自傳', 100, 50), at('資料', 0, 51), at('標題', 0, 90)])).toBe(
    '標題\n資料                自傳',
  );
});

it('挑出共同規定和該系那幾頁', () => {
  const { common, dept } = pickPages(pages, programs.filter((p) => p.school === 海洋));
  expect(common.map((p) => p.n)).toContain(2);
  expect(dept(資工).map((p) => p.n)).toContain(3);
  expect(dept({ ...資工, dept: '沒有這個系' })).toEqual([]);
});

it('別校、別屆、掃描的簡章不收', () => {
  expect(() => checkBrochure(pages, 海洋, 116)).not.toThrow();
  expect(() => checkBrochure(pages, 海洋, 117)).toThrow('這份不是國立臺灣海洋大學117學年度的簡章');
  expect(() => checkBrochure(pages, '國立中山大學', 116)).toThrow('這份不是國立中山大學');
  expect(() => checkBrochure([{ n: 1, text: '', raw: '' }], 海洋, 116)).toThrow('圖片');
});

it('簡章裡沒寫的不留，同一句的合成一項', () => {
  const kept = keepQuoted(request, {
    found: true,
    items: [
      found('自傳', '自傳(含申請動機，1000字以內)。'),
      found('申請動機', '自傳(含申請動機，1000字以內)。'),
      found('英文檢定', '多益成績750分以上證明'),
      found('作品集', '程式設計作品集，附原始碼連結。', 9),
    ],
    deadline: null,
  });
  expect(kept.items.map((i) => i.title)).toEqual(['自傳、申請動機']);
});

it('截止時間要和原文同一天，時間對不上就只留日期', () => {
  const quote = '審查資料上傳：115年11月6日(星期五)下午5時止';
  const due = (date: string, time: string | null) =>
    finish(request, { found: true, items: [], deadline: { date, time, quote, page: 2 } }, { checks: [], missing: [] })
      .deadline;
  expect(due('2026-11-06', '17:00')).toEqual(['2026-11-06', '17:00', quote, 2]);
  expect(due('2026-11-06', '18:00')?.[1]).toBeNull();
  expect(due('2026-11-16', '17:00')).toBeNull();
});

it('兩次判斷一樣才算核對過，漏掉的補上；共同那份只留證明', () => {
  const items = [found('成績單', '高中歷年成績單'), found('自傳', '自傳')];
  const checks = [
    { n: 0, belongs: true, applicability: 'required' },
    { n: 1, belongs: false, applicability: 'required' },
  ] as const;
  const missing = [
    found('作品集', '程式設計作品集，附原始碼連結'),
    found('歷年成績', '歷年成績單'),
    found('獎狀', '全國競賽獎狀影本'),
  ];
  const out = { found: true, items, deadline: null };
  const rows = (dept: string | null) =>
    finish({ ...request, dept }, out, { checks: [...checks], missing }).items.map((i) => [i[0], i[4]]);
  expect(rows('資訊工程學系')).toEqual([['成績單', 1], ['自傳', 0], ['作品集', 0]]);
  expect(rows(null)).toEqual([['成績單', 1]]);
});

const uploaded = {
  checkedAt: '2026-12-26',
  schools: {
    [海洋]: {
      url: 'https://admission.ntou.edu.tw/info.aspx?v=2950',
      deadline: ['2026-11-06', '17:00', '11月6日下午5時止', 2],
      common: [['在學證明', 'basic', 'r', '在學證明', 1, 2]],
    },
  },
  programs: { [資工.id]: { page: 3, items: [['自傳', 'autobiography', 'r', '自傳', 1, 4]] } },
};

it('存進個人資料再讀回來，展開後跟其他校系一樣', () => {
  const p = emptyProfile();
  p.preparation.brochure = readUploaded(uploaded);
  const back = validateProfile(JSON.parse(JSON.stringify(p))).preparation.brochure!;
  expect(back).toEqual(uploaded);
  const { requirements } = expandBrochure(back, new Map([[資工.id, 資工]]))[`116:${資工.id}`];
  expect(requirements.map((r) => [r.title, r.deadline?.date, r.sources[0].pageOrSection])).toEqual([
    ['自傳', '2026-11-06', 'PDF第4頁'],
    ['在學證明', '2026-11-06', 'PDF第2頁'],
  ]);
});

it.each([
  ['網址不是 https', { schools: { [海洋]: { ...uploaded.schools[海洋], url: 'javascript:alert(1)' } } }],
  ['日期不存在', { schools: { [海洋]: { ...uploaded.schools[海洋], deadline: ['2026-02-31', null, 'x', 1] } } }],
  ['分類不存在', { programs: { a: { page: 1, items: [['自傳', 'nope', 'r', '自傳', 1, 1]] } } }],
  ['項目重複', { programs: { a: { page: 1, items: Array(2).fill(['自傳', 'other', 'r', '自傳', 1, 1]) } } }],
])('%s就不收', (_, bad) => {
  expect(() => readUploaded({ ...uploaded, ...bad })).toThrow('上傳的簡章資料無效');
});
