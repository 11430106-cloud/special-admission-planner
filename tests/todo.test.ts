import { describe, expect, it } from 'vitest';
import { canMoveTo, encodeTodo, normalizeUrl, todoView } from '../src/lib/todo';

describe('待辦進度', () => {
  it('往前一次一格，往回可跳多格', () => {
    expect(canMoveTo(0, 1)).toBe(true);
    expect(canMoveTo(0, 2)).toBe(false);
    expect(canMoveTo(2, 3)).toBe(true);
    expect(canMoveTo(2, 4)).toBe(false);
    expect(canMoveTo(4, 0)).toBe(true);
    expect(canMoveTo(4, 1)).toBe(true);
    expect(canMoveTo(3, 3)).toBe(false);
    expect(canMoveTo(4, 5)).toBe(false);
  });

  it('報名開始前只能完成備審', () => {
    expect(canMoveTo(0, 1, 1)).toBe(true);
    expect(canMoveTo(1, 2, 1)).toBe(false);
    expect(canMoveTo(1, 0, 1)).toBe(true);
  });

  it('新備審連結只接受 HTTPS 且不含帳密，沒寫協定時補 https', () => {
    expect(normalizeUrl(' drive.google.com/file/d/abc ')).toBe('https://drive.google.com/file/d/abc');
    expect(normalizeUrl('http://a.tw/x')).toBeNull();
    expect(normalizeUrl('https://user:pass@a.tw/x')).toBeNull();
    expect(normalizeUrl('javascript:alert(1)')).toBeNull();
    expect(normalizeUrl('')).toBeNull();
    expect(normalizeUrl('bad url here')).toBeNull();
    expect(normalizeUrl('notaurl')).toBeNull();
  });
});

describe('待辦狀態隨日期變化', () => {
  const p = {
    stage1: '2026-12-01',
    phases: {
      register: { kind: 'date', start: '2026-10-21', end: '2026-11-17' },
      exam: { kind: 'date', start: '2026-12-04', end: '2026-12-04' },
      result: { kind: 'date', start: '2026-12-16', end: '2026-12-16' },
    },
  };
  it('報名開始前最多到備審完成', () => {
    expect(todoView(p, 0, '2026-10-20').max).toBe(1);
    expect(todoView(p, 1, '2026-10-21').max).toBe(4);
  });
  it('報名日期暫定時照一般待辦，不限制也不自動完成', () => {
    const q = { ...p, phases: { ...p.phases, register: { ...p.phases.register, tentative: true } } };
    expect(todoView(q, 0, '2026-10-20')).toMatchObject({ mode: 'steps', max: 4 });
    expect(todoView(q, 2, '2026-11-18')).toMatchObject({ mode: 'steps', max: 4 });
  });
  it('報名前完成備審：備審排第一；報名期間：照原順序', () => {
    expect(todoView(p, 0, '2026-10-20').steps[0]).toBe('備審完成');
    expect(todoView(p, encodeTodo(1, true), '2026-10-25')).toMatchObject({ label: '備審完成', early: true });
    expect(todoView(p, encodeTodo(2, true), '2026-10-25').label).toBe('報名');
    expect(todoView(p, 0, '2026-10-25').steps[0]).toBe('報名');
    expect(todoView(p, 3, '2026-10-25')).toMatchObject({ label: '備審完成', early: false });
  });
  it('截止前三天內未完成變紅，完成則不紅', () => {
    expect(todoView(p, 2, '2026-11-14').urgent).toBe(true);
    expect(todoView(p, 2, '2026-11-13').urgent).toBe(false);
    expect(todoView(p, 4, '2026-11-17').urgent).toBe(false);
  });
  it('截止後顯示複試名單日期，名單公布後顯示結果', () => {
    expect(todoView(p, 1, '2026-11-18')).toMatchObject({ mode: 'waiting', label: '12/1複試名單' });
    expect(todoView(p, 1, '2026-12-01')).toMatchObject({ mode: 'result', label: '複試名單公布' });
  });
  it('沒有複試名單但要面試：顯示面試日', () => {
    const q = { ...p, stage1: 'none' };
    expect(todoView(q, 4, '2026-11-20')).toMatchObject({ mode: 'waiting', label: '12/4面試' });
    expect(todoView(q, 4, '2026-12-16')).toMatchObject({ mode: 'result', label: '放榜' });
  });
  it('單階段（不面試）以放榜日為準', () => {
    const q = { ...p, stage1: 'none', phases: { ...p.phases, exam: { kind: 'announced' } } };
    expect(todoView(q, 0, '2026-11-20')).toMatchObject({ mode: 'waiting', label: '12/16放榜' });
    expect(todoView(q, 0, '2026-12-16')).toMatchObject({ mode: 'result', label: '放榜' });
  });
});
