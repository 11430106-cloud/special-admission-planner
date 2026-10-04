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
  const until = (n: number, what: string) => (n === 0 ? `今天${what}` : `剩 ${n} 天${what}`);

  if (ann !== null && t <= ann) return { label: until(ann - t, '簡章公告'), tone: ann - t <= 3 ? 'soon' : 'wait', key: ann };
  if (regS !== null && t < regS) {
    const n = regS - t;
    return { label: until(n, '開放報名'), tone: n <= 7 ? 'soon' : 'wait', key: regS };
  }
  if (regS !== null && regE !== null && t <= regE) {
    const n = regE - t;
    return {
      label: n === 0 ? '今天報名截止' : `報名中，剩 ${n} 天截止`,
      tone: n <= 3 ? 'urgent' : 'active',
      key: regE,
    };
  }
  if (exS !== null && t < exS) return { label: until(exS - t, '考試'), tone: exS - t <= 7 ? 'soon' : 'wait', key: exS };
  if (exS !== null && exE !== null && t <= exE) {
    return { label: exE > t ? `考試中，剩 ${exE - t} 天結束` : '今天考試', tone: 'active', key: exE };
  }
  if (res !== null && t <= res) return { label: until(res - t, '放榜'), tone: res - t <= 3 ? 'soon' : 'wait', key: res };
  if (res !== null) return { label: '已放榜', tone: 'done', key: INF };
  if (regE !== null && t > regE) return { label: '報名已截止，待公告考試日期', tone: 'wait', key: INF };
  return { label: '日期未齊', tone: 'none', key: INF + 1 };
}
