import { dayNum } from '../lib/dates';
import type { Program } from '../types';

export type Tone = 'urgent' | 'active' | 'soon' | 'wait' | 'done' | 'none';

export interface Status {
  label: string;
  tone: Tone;
  /** 排序用：越小越緊急 */
  key: number;
}

const INF = 1e9;

export function computeStatus(p: Program, todayIso: string): Status {
  const t = dayNum(todayIso);
  const ph = p.phases;
  if (p.plan === '116未招生' || ph.register.kind === 'not-offered') {
    return { label: '本年度未招生', tone: 'none', key: INF + 2 };
  }
  const d = (v: Program['phases'][keyof Program['phases']], end = false) =>
    v.kind === 'date' ? dayNum(end ? v.end : v.start) : null;

  const ann = d(ph.announce);
  const regS = d(ph.register);
  const regE = d(ph.register, true);
  const exS = d(ph.exam);
  const exE = d(ph.exam, true);
  const res = d(ph.result);

  if (regS === null && exS === null && res === null && ann === null) {
    return { label: '尚未公告', tone: 'none', key: INF + 1 };
  }
  if (ann !== null && t < ann) return { label: `${ann - t} 天後公告`, tone: 'wait', key: ann };
  if (regS !== null && t < regS) {
    const n = regS - t;
    return { label: `${n} 天後開放報名`, tone: n <= 7 ? 'soon' : 'wait', key: regS };
  }
  if (regS !== null && regE !== null && t <= regE) {
    const n = regE - t;
    return {
      label: n === 0 ? '今天報名截止' : `報名中，剩 ${n} 天`,
      tone: n <= 3 ? 'urgent' : 'active',
      key: regE,
    };
  }
  if (exS !== null && t < exS) return { label: `${exS - t} 天後考試`, tone: exS - t <= 7 ? 'soon' : 'wait', key: exS };
  if (exS !== null && exE !== null && t <= exE) return { label: '考試期間', tone: 'active', key: exE };
  if (res !== null && t < res) return { label: `${res - t} 天後放榜`, tone: 'wait', key: res };
  if (res !== null && t >= res) return { label: '已放榜', tone: 'done', key: INF };
  return { label: '日期未齊', tone: 'none', key: INF + 1 };
}
