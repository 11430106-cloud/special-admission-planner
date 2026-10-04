import { dayNum, isoFromDay } from '../lib/dates';
import type { Program } from '../types';
import { PHASES } from '../types';

export const PX_PER_DAY = { week: 26, month: 8 } as const;

export interface Range {
  start: number; // day number
  end: number; // inclusive
  days: number;
}

/** 以 1%～99% 分位數為範圍，避免單筆打錯年份的資料把時間軸拉長一年 */
export function computeRange(programs: Program[], todayIso: string): Range {
  const t = dayNum(todayIso);
  const all: number[] = [];
  for (const p of programs) {
    for (const k of PHASES) {
      const v = p.phases[k];
      if (v.kind !== 'date') continue;
      all.push(dayNum(v.start), dayNum(v.end));
    }
  }
  all.sort((a, b) => a - b);
  let lo = t;
  let hi = t;
  if (all.length) {
    const q = (r: number) => all[Math.min(all.length - 1, Math.floor(all.length * r))];
    // 分位數外 45 天內的日期仍納入，更遠的視為離群值
    lo = Math.min(t, Math.max(all[0], q(0.01) - 45));
    hi = Math.max(t, Math.min(all[all.length - 1], q(0.99) + 45));
  }
  // 從該月 1 日開始，結束於次月底，讓刻度整齊
  const s = new Date((lo - 7) * 864e5);
  const start = Date.UTC(s.getUTCFullYear(), s.getUTCMonth(), 1) / 864e5;
  const e = new Date((hi + 14) * 864e5);
  const end = Date.UTC(e.getUTCFullYear(), e.getUTCMonth() + 1, 0) / 864e5;
  return { start, end, days: end - start + 1 };
}

export interface MonthTick {
  label: string;
  x: number;
  width: number;
}

export function monthTicks(r: Range, px: number): MonthTick[] {
  const out: MonthTick[] = [];
  let d = r.start;
  while (d <= r.end) {
    const dt = new Date(d * 864e5);
    const next = Date.UTC(dt.getUTCFullYear(), dt.getUTCMonth() + 1, 1) / 864e5;
    const endD = Math.min(next, r.end + 1);
    out.push({
      label: `${dt.getUTCFullYear()} 年 ${dt.getUTCMonth() + 1} 月`,
      x: (d - r.start) * px,
      width: (endD - d) * px,
    });
    d = next;
  }
  return out;
}

export interface DayTick {
  label: string;
  x: number;
  weekend: boolean;
  monday: boolean;
}

export function dayTicks(r: Range, px: number): DayTick[] {
  const out: DayTick[] = [];
  for (let d = r.start; d <= r.end; d++) {
    const wd = (d + 4) % 7;
    const iso = isoFromDay(d);
    out.push({ label: String(Number(iso.slice(8))), x: (d - r.start) * px, weekend: wd === 0 || wd === 6, monday: wd === 1 });
  }
  return out;
}

export const xOf = (iso: string, r: Range, px: number) => (dayNum(iso) - r.start) * px;
