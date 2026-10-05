import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { baseFee, computeFees, feeFor, sumFees, type FeesFile } from '../src/lib/fees';
import type { Program } from '../src/types';

const prog = (over: Partial<Program> = {}): Program =>
  ({ id: Math.random().toString(36).slice(2), school: '甲大學', dept: '資訊工程學系', deptDisplay: '資訊工程學系', plan: '特殊選才', ...over }) as Program;

const fees: FeesFile = {
  updatedAt: '2026-10-05',
  schools: {
    甲大學: {
      school: '甲大學',
      status: 'found',
      fee: 1200,
      stage2Fee: 800,
      planFees: { 願景計畫: 0 },
      deptFees: [{ dept: '音樂學系', fee: 2500 }],
      lowRate: 0,
      midLowRate: 0.4,
    },
    乙大學: { school: '乙大學', status: 'not_published', fee: null, stage2Fee: null, prevFee: 800, prevYear: 115 },
    丙大學: { school: '丙大學', status: 'found', fee: 800, stage2Fee: null, additionalFee: 400, maxDepts: 3, lowRate: 0 },
    丁大學: { school: '丁大學', status: 'found', fee: 1000, stage2Fee: null, discountLimit: 1, lowRate: 0, midLowRate: 0.4 },
  },
};

describe('報名費', () => {
  it('系所 > 計畫 > 第二系起 > 學校 的優先順序', () => {
    expect(baseFee(prog(), fees.schools.甲大學)).toBe(1200);
    expect(baseFee(prog({ plan: '願景計畫' }), fees.schools.甲大學)).toBe(0);
    expect(baseFee(prog({ dept: '音樂學系' }), fees.schools.甲大學)).toBe(2500);
    expect(baseFee(prog({ school: '丙大學' }), fees.schools.丙大學, 1)).toBe(400);
  });

  it('套用身分與第二階段', () => {
    const f = feeFor(prog(), fees, 'midLow');
    expect(f.payable).toBe(480);
    expect(f.payableStage2).toBe(320);
    expect(f.estimated).toBe(false);
    expect(feeFor(prog(), fees, 'low').payable).toBe(0);
  });

  it('簡章沒寫明優待時以一般規定估算並標記', () => {
    const f = feeFor(prog({ school: '丙大學' }), fees, 'midLow');
    expect(f.payable).toBe(320);
    expect(f.estimated).toBe(true);
  });

  it('同校多系：第二系起價格、限報系數、優待上限', () => {
    const c = computeFees([1, 2, 3, 4].map(() => prog({ school: '丙大學' })), fees, 'general');
    expect(c.map((x) => x.payable)).toEqual([800, 400, 400, 400]);
    expect(c.map((x) => x.overLimit)).toEqual([false, false, false, true]);
    const d = computeFees([prog({ school: '丁大學' }), prog({ school: '丁大學' })], fees, 'low');
    expect(d.map((x) => x.payable)).toEqual([0, 1000]);
  });

  it('未公告：不計入，提供往年參考；自行輸入則計入', () => {
    const f = feeFor(prog({ school: '乙大學' }), fees, 'general');
    expect(f.payable).toBeNull();
    expect(f.prev).toEqual({ fee: 800, year: 115 });
    const o = feeFor(prog({ school: '乙大學' }), fees, 'general', 1500);
    expect(o.payable).toBe(1500);
    expect(o.overridden).toBe(true);
  });

  it('合計：未知的不計入但另外計數', () => {
    const t = sumFees(computeFees([prog(), prog({ dept: '音樂學系' }), prog({ school: '乙大學' })], fees, 'general'));
    expect(t).toEqual({ stage1: 3700, withStage2: 5300, known: 2, unknown: 1, over: 0 });
  });

  it('超過限報系數的不計入合計', () => {
    const t = sumFees(computeFees([1, 2, 3, 4].map(() => prog({ school: '丙大學' })), fees, 'general'));
    expect(t.stage1).toBe(1600);
    expect(t.over).toBe(1);
  });

  it('fees.json 格式正確', () => {
    const real = JSON.parse(readFileSync(resolve(__dirname, '../public/data/fees.json'), 'utf8')) as FeesFile;
    const list = Object.values(real.schools);
    expect(list.length).toBeGreaterThan(50);
    for (const s of list) {
      if (s.status === 'found') {
        expect(typeof s.fee).toBe('number');
        expect(s.source).toMatch(/^https?:\/\//);
      } else expect(s.fee).toBeNull();
      for (const r of [s.lowRate, s.midLowRate]) if (r !== undefined) expect(r).toBeGreaterThanOrEqual(0);
    }
  });
});
