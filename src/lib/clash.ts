import { dayNum, isoFromDay } from './dates';
import type { Program } from '../types';

/** 考試期間超過這個天數視為「各系自訂」的長區間，不判斷撞期 */
export const CLASH_MAX_DAYS = 7;

export interface Clash {
  start: string;
  end: string;
  /** 組內至少一對校系的正式考試日期為同一天 */
  sure: boolean;
  ids: string[];
}

export interface ClashResult {
  list: Clash[];
  /** 每個系日期重疊的對象，true 表示雙方均為正式單日日期 */
  byId: Map<string, Map<string, boolean>>;
}

interface Window {
  id: string;
  s: number;
  e: number;
  single: boolean;
}

function windows(programs: Program[], today: number): Window[] {
  const out: Window[] = [];
  for (const p of programs) {
    const v = p.phases.exam;
    if (v.kind !== 'date') continue;
    const s = dayNum(v.start);
    const e = dayNum(v.end);
    if (e < today || e - s + 1 > CLASH_MAX_DAYS) continue;
    out.push({ id: p.id, s, e, single: s === e && !v.tentative });
  }
  return out;
}

/** 找出考試日期重疊的系所；已考完的不算 */
export function findClashes(programs: Program[], todayIso: string): ClashResult {
  const ws = windows(programs, dayNum(todayIso));
  const byId = new Map<string, Map<string, boolean>>();
  for (let i = 0; i < ws.length; i++)
    for (let j = i + 1; j < ws.length; j++) {
      const a = ws[i];
      const b = ws[j];
      if (a.s > b.e || b.s > a.e) continue;
      const sure = a.single && b.single;
      if (!byId.has(a.id)) byId.set(a.id, new Map());
      if (!byId.has(b.id)) byId.set(b.id, new Map());
      byId.get(a.id)!.set(b.id, sure);
      byId.get(b.id)!.set(a.id, sure);
    }

  // 互相重疊的系串成一組，依考試日期排序
  const groups: Clash[] = [];
  const done = new Set<string>();
  const win = new Map(ws.map((w) => [w.id, w]));
  const order = new Map(ws.map((w, i) => [w.id, i]));
  for (const w of [...ws].sort((a, b) => a.s - b.s || a.e - b.e)) {
    if (!byId.has(w.id) || done.has(w.id)) continue;
    const ids: string[] = [];
    let sure = false;
    const stack = [w.id];
    done.add(w.id);
    while (stack.length) {
      const id = stack.pop()!;
      ids.push(id);
      for (const [o, isSure] of byId.get(id)!) {
        sure ||= isSure;
        if (!done.has(o)) {
          done.add(o);
          stack.push(o);
        }
      }
    }
    const members = ids.map((id) => win.get(id)!).sort((a, b) => a.s - b.s || a.e - b.e || order.get(a.id)! - order.get(b.id)!);
    groups.push({
      start: isoFromDay(members[0].s),
      end: isoFromDay(Math.max(...members.map((m) => m.e))),
      sure,
      ids: members.map((m) => m.id),
    });
  }
  return { list: groups, byId };
}

/** 新加入的系各自撞到哪些系 */
export function newClashes(after: ClashResult, added: Set<string>): { id: string; with: string[]; sure: boolean }[] {
  return [...added]
    .filter((id) => after.byId.has(id))
    .map((id) => {
      const m = after.byId.get(id)!;
      return { id, with: [...m.keys()], sure: [...m.values()].some(Boolean) };
    });
}
