import { describe, expect, it } from 'vitest';
import { findClashes, newClashes } from '../src/lib/clash';
import type { Program } from '../src/types';

const exam = (id: string, start: string, end = start, tentative = false) =>
  ({ id, phases: { exam: { kind: 'date', start, end, tentative } } }) as unknown as Program;

describe('考試撞期', () => {
  it('正式單日標為同日考試，區間重疊為可能重疊，互相重疊的串成一組', () => {
    const r = findClashes([exam('a', '2026-12-05'), exam('b', '2026-12-05'), exam('c', '2026-12-04', '2026-12-05')], '2026-10-17');
    expect(r.list).toEqual([{ start: '2026-12-04', end: '2026-12-05', sure: true, ids: ['c', 'a', 'b'] }]);
    expect(r.byId.get('a')).toEqual(new Map([['b', true], ['c', false]]));
  });

  it('任一方為暫定單日時只列為可能重疊', () => {
    const r = findClashes([exam('a', '2026-12-05'), exam('b', '2026-12-05', '2026-12-05', true)], '2026-10-17');
    expect(r.list[0].sure).toBe(false);
    expect(r.byId.get('a')?.get('b')).toBe(false);
    expect(newClashes(r, new Set(['b']))).toEqual([{ id: 'b', with: ['a'], sure: false }]);
  });

  it('同一組中分別保留正式日期與暫定日期的配對', () => {
    const r = findClashes([
      exam('a', '2026-12-05'),
      exam('b', '2026-12-05'),
      exam('c', '2026-12-05', '2026-12-05', true),
    ], '2026-10-17');
    expect(r.list[0].sure).toBe(true);
    expect(r.byId.get('c')).toEqual(new Map([['a', false], ['b', false]]));
  });

  it('長區間與已考完的不算', () => {
    expect(findClashes([exam('a', '2026-11-12', '2026-12-22'), exam('b', '2026-12-05')], '2026-10-17').list).toEqual([]);
    expect(findClashes([exam('a', '2026-10-10'), exam('b', '2026-10-10')], '2026-10-17').list).toEqual([]);
  });

  it('不重疊的分成不同組', () => {
    const r = findClashes([exam('a', '2026-12-04'), exam('b', '2026-12-04'), exam('c', '2026-12-11', '2026-12-12'), exam('d', '2026-12-12')], '2026-10-17');
    expect(r.list.map((c) => [c.start, c.end, c.sure, c.ids])).toEqual([
      ['2026-12-04', '2026-12-04', true, ['a', 'b']],
      ['2026-12-11', '2026-12-12', false, ['c', 'd']],
    ]);
  });

  it('提醒新加入的系撞到誰', () => {
    const r = findClashes([exam('a', '2026-12-05'), exam('b', '2026-12-05'), exam('c', '2026-12-20')], '2026-10-17');
    expect(newClashes(r, new Set(['b']))).toEqual([{ id: 'b', with: ['a'], sure: true }]);
    expect(newClashes(r, new Set(['c']))).toEqual([]);
  });
});
