import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildPrograms, parseSheetCsv } from '../scripts/build';
import { toEvents } from '../src/calendar/events';
import { buildIcs, fold } from '../src/calendar/ics';
import { computeStatus } from '../src/gantt/status';
import { computeRange } from '../src/gantt/scale';
import { dayNum } from '../src/lib/dates';
import { applyFilters, emptySelection, facetCounts, fuzzy, sanitizeSelection, tok, type Filters } from '../src/state/filter';
import { toFile } from '../scripts/build';
import { defaultSettings, deserialize, migrateIds, serialize } from '../src/state/persist';
import type { Program } from '../src/types';

// 瀏覽器專用 API 的最小替身
(globalThis as any).location = { origin: 'https://example.github.io' };

const rows = parseSheetCsv(readFileSync(resolve(__dirname, 'fixtures/sheet.csv'), 'utf8'));
const { programs } = buildPrograms(rows, null);
const f = (sel: Partial<Filters['sel']> = {}, showNotOffered = false): Filters => ({
  sel: { ...emptySelection(), ...sel },
  showNotOffered,
});

describe('篩選', () => {
  it('未勾選＝不限（但預設隱藏未招生）', () => {
    const all = applyFilters(programs, f());
    expect(all.every((p) => p.plan !== '116未招生')).toBe(true);
    expect(applyFilters(programs, f({}, true))).toHaveLength(programs.length);
  });

  it('同維度 OR', () => {
    const n = applyFilters(programs, f({ region: [tok('北區')] })).length;
    const s = applyFilters(programs, f({ region: [tok('南區')] })).length;
    expect(applyFilters(programs, f({ region: [tok('北區'), tok('南區')] }))).toHaveLength(n + s);
  });

  it('跨維度 AND', () => {
    const r = applyFilters(programs, f({ region: [tok('北區')], ownership: [tok('私立')] }));
    expect(r.length).toBeGreaterThan(0);
    expect(r.every((p) => p.region === '北區' && p.ownership === '私立')).toBe(true);
  });

  it('多值學群任一命中', () => {
    const r = applyFilters(programs, f({ cluster: [tok('資訊學群')] }));
    expect(r.some((p) => p.clusters.length > 1)).toBe(true);
    expect(r.every((p) => p.clusters.includes('資訊學群'))).toBe(true);
  });

  it('所有資安外加歸為同一個系', () => {
    const r = applyFilters(programs, f({ dept: [tok('資安外加')] }));
    expect(r.length).toBe(programs.filter((p) => p.plan === '資安外加').length);
    expect(new Set(r.map((p) => p.dept)).size).toBeGreaterThan(5);
  });

  it('facet 計數不受自身維度影響', () => {
    const c = facetCounts(programs, f({ region: [tok('北區')] }), 'region');
    expect(c.get(tok('南區'))).toBeGreaterThan(0);
  });

  it('facet 計數跟隨頂端搜尋，仍保留同維度的其他選項', () => {
    const selection = f({ region: [tok('北區')] });
    const q = '資工';
    const matches = applyFilters(programs, f(), q);
    expect(matches.length).toBeGreaterThan(0);
    const counts = facetCounts(programs, selection, 'region', q);
    for (const region of ['北區', '中區', '南區', '東區']) {
      expect(counts.get(tok(region)) ?? 0).toBe(matches.filter((p) => p.region === region).length);
    }
    expect(facetCounts(programs, selection, 'school', '查無這間學校').size).toBe(0);
  });

  it('丟掉不存在的選項與重複', () => {
    const { options } = toFile(programs);
    const sel = { ...emptySelection(), dept: ['zzzzzz', tok('資安外加'), tok('資安外加')], cluster: [tok('資訊學群')] };
    const clean = sanitizeSelection(sel, options);
    expect(clean.dept).toEqual([tok('資安外加')]);
    expect(clean.cluster).toEqual([tok('資訊學群')]);
  });

  it('模糊搜尋', () => {
    expect(fuzzy('國立臺灣師範大學資訊工程學系', '師大資工')).toBe(true);
    expect(applyFilters(programs, f(), '台大資工').some((p) => p.school === '國立臺灣大學')).toBe(true);
  });
});

describe('cookie 設定', () => {
  it('序列化往返', () => {
    const s = defaultSettings();
    s.sel.region = [tok('北區')];
    s.watchlist = ['abc1234', 'abc1234-2'];
    s.sidebar = false;
    s.compact = true;
    s.theme = 'lemon-tea';
    s.scale = 'month';
    s.calendarId = 'xyz@group.calendar.google.com';
    s.todoOn = false;
    s.todo = { abc1234: 2, '0ksl4r8': 14 };
    s.dropped = ['abc1234'];
    expect(deserialize(serialize(s))).toEqual(s);
  });

  it('只含 cookie 安全字元', () => {
    const s = defaultSettings();
    s.theme = 'tea';
    s.watchlist = programs.slice(0, 400).map((p) => p.id);
    const v = serialize(s);
    expect(v).toMatch(/^[0-9a-z.,:%@-]+$/i);
    expect(v.length).toBeLessThan(3800);
  });

  it('濃縮模式三態：未設定、開、關', () => {
    const s = defaultSettings();
    expect(deserialize(serialize(s)).compact).toBeNull();
    s.compact = false;
    expect(deserialize(serialize(s)).compact).toBe(false);
    s.compact = true;
    expect(deserialize(serialize(s)).compact).toBe(true);
  });

  it('損毀內容不會壞掉', () => {
    expect(deserialize('garbage;;;').theme).toBe('system');
    expect(deserialize('t:constructor').theme).toBe('system');
    expect(deserialize('f:ok1,<script>').watchlist).toEqual(['ok1']);
  });

  it('alias 遷移與遺失偵測', () => {
    const r = migrateIds(['old', 'keep', 'gone'], { old: 'new' }, new Set(['new', 'keep']));
    expect(r).toEqual({ favorites: ['new', 'keep'], missing: ['gone'] });
  });
});

const sample = (): Program =>
  structuredClone(programs.find((p) => p.phases.register.kind === 'date' && p.phases.exam.kind === 'date')!);

describe('狀態徽章', () => {
  const p = sample();
  p.phases.announce = { kind: 'date', start: '2026-10-01', end: '2026-10-01', tentative: false };
  p.phases.register = { kind: 'date', start: '2026-11-11', end: '2026-11-20', tentative: false };
  p.phases.exam = { kind: 'date', start: '2026-12-08', end: '2026-12-08', tentative: false };
  p.phases.result = { kind: 'date', start: '2026-12-23', end: '2026-12-23', tentative: false };

  it.each([
    ['2026-09-20', '剩 11 天簡章公告'],
    ['2026-10-01', '今天簡章公告'],
    ['2026-11-10', '剩 1 天開放報名'],
    ['2026-11-11', '報名中，剩 9 天截止'],
    ['2026-11-18', '報名中，剩 2 天截止'],
    ['2026-11-20', '今天報名截止'],
    ['2026-11-21', '剩 17 天考試'],
    ['2026-12-08', '今天考試'],
    ['2026-12-09', '剩 14 天放榜'],
    ['2026-12-23', '今天放榜'],
    ['2026-12-24', '已放榜'],
  ])('%s → %s', (today, label) => {
    expect(computeStatus(p, today).label).toBe(label);
  });

  it('剩 3 天內為緊急', () => {
    expect(computeStatus(p, '2026-11-17').tone).toBe('urgent');
    expect(computeStatus(p, '2026-11-16').tone).toBe('active');
  });
});

describe('時間軸範圍', () => {
  it('排除打錯年份的離群值', () => {
    const r = computeRange(programs, '2026-10-04');
    expect(r.start).toBeGreaterThanOrEqual(dayNum('2026-07-01'));
    expect(r.end).toBeLessThanOrEqual(dayNum('2027-03-31'));
  });
});

describe('行事曆', () => {
  const p = sample();
  p.phases.register = { kind: 'date', start: '2026-11-11', end: '2026-11-20', tentative: true };
  const ev = toEvents(p);

  it('全天事件 end 為 exclusive', () => {
    const reg = ev.find((e) => e.phase === 'register')!;
    expect(reg.start).toBe('2026-11-11');
    expect(reg.endExclusive).toBe('2026-11-21');
    expect(reg.summary).toContain('(暫定)');
  });

  it('額外產生報名截止事件', () => {
    const d = ev.find((e) => e.phase === 'deadline')!;
    expect(d.start).toBe('2026-11-20');
    expect(d.reminderDays).toEqual([3, 1]);
  });

  it('ics 格式', () => {
    const ics = buildIcs(ev, new Date('2026-10-04T00:00:00Z'));
    expect(ics).toContain('BEGIN:VCALENDAR');
    expect(ics).toContain('DTSTART;VALUE=DATE:20261111');
    expect(ics).toContain('DTEND;VALUE=DATE:20261121');
    expect(ics.split('\r\n').every((l) => new TextEncoder().encode(l).length <= 75)).toBe(true);
  });

  it('fold 不切斷多位元組字元', () => {
    const line = 'SUMMARY:' + '特殊選才'.repeat(20);
    const out = fold(line);
    expect(out.replace(/\r\n /g, '')).toBe(line);
  });
});

describe('UTC+8', () => {
  it('今天以 UTC+8 換日', async () => {
    const { todayTaipei, formatUtc8, isoUtc8 } = await import('../src/lib/dates');
    expect(todayTaipei(new Date('2026-10-04T15:59:00Z'))).toBe('2026-10-04');
    expect(todayTaipei(new Date('2026-10-04T16:00:00Z'))).toBe('2026-10-05');
    expect(formatUtc8('2026-10-04T08:18:51Z')).toBe('2026/10/04 16:18');
    expect(isoUtc8(new Date('2026-10-04T08:18:51Z'))).toBe('2026-10-04T16:18:51+08:00');
  });
});
