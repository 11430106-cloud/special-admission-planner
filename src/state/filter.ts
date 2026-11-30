import { token } from '../lib/parse';
import type { Dimension, Program } from '../types';
import { DIMENSIONS } from '../types';

export type Selection = Record<Dimension, string[]>;

export interface Filters {
  sel: Selection;
  showNotOffered: boolean;
}

export const emptySelection = (): Selection =>
  Object.fromEntries(DIMENSIONS.map((d) => [d, []])) as unknown as Selection;

export const dimValues: Record<Dimension, (p: Program) => string[]> = {
  region: (p) => [p.region],
  ownership: (p) => [p.ownership],
  school: (p) => [p.school],
  dept: (p) => [p.deptGroup],
  cluster: (p) => p.clusters,
  plan: (p) => [p.plan],
};

const tokenCache = new Map<string, string>();
export function tok(label: string): string {
  let t = tokenCache.get(label);
  if (!t) tokenCache.set(label, (t = token(label)));
  return t;
}

export const NOT_OFFERED = '116未招生';

function dimMatch(p: Program, d: Dimension, sel: Set<string> | undefined): boolean {
  return !sel || sel.size === 0 || dimValues[d](p).some((v) => sel.has(tok(v)));
}

export function normalizeQuery(q: string) {
  return q.trim().toLowerCase().replace(/\s+/g, '').replace(/台/g, '臺');
}

/** 字元依序出現即命中（例：「師大資工」命中「國立臺灣師範大學 資訊工程學系」） */
export function fuzzy(haystack: string, q: string): boolean {
  const h = haystack.toLowerCase().replace(/台/g, '臺');
  let i = 0;
  for (const ch of q) {
    i = h.indexOf(ch, i);
    if (i < 0) return false;
    i++;
  }
  return true;
}

export function applyFilters(programs: Program[], f: Filters, q = ''): Program[] {
  const sets = Object.fromEntries(DIMENSIONS.map((d) => [d, new Set(f.sel[d])])) as Record<Dimension, Set<string>>;
  const nq = normalizeQuery(q);
  return programs.filter(
    (p) =>
      DIMENSIONS.every((d) => dimMatch(p, d, sets[d])) &&
      (f.showNotOffered || p.plan !== NOT_OFFERED) &&
      (!nq || fuzzy(`${p.school}${p.deptDisplay}`, nq)),
  );
}

/** 每個維度的可選數量：套用「其他」維度後的計數 */
export function facetCounts(programs: Program[], f: Filters, dim: Dimension, q = ''): Map<string, number> {
  const sets = Object.fromEntries(DIMENSIONS.map((d) => [d, new Set(f.sel[d])])) as Record<Dimension, Set<string>>;
  const nq = normalizeQuery(q);
  const out = new Map<string, number>();
  for (const p of programs) {
    if (!f.showNotOffered && p.plan === NOT_OFFERED) continue;
    if (nq && !fuzzy(`${p.school}${p.deptDisplay}`, nq)) continue;
    if (!DIMENSIONS.every((d) => d === dim || dimMatch(p, d, sets[d]))) continue;
    for (const v of new Set(dimValues[dim](p))) {
      const t = tok(v);
      out.set(t, (out.get(t) ?? 0) + 1);
    }
  }
  return out;
}

/** 丟掉資料中已不存在的選項（例如舊 cookie）並去重，避免出現取消不掉的條件 */
export function sanitizeSelection(sel: Selection, options: Record<Dimension, { token: string }[]>): Selection {
  const out = emptySelection();
  for (const d of DIMENSIONS) {
    const valid = new Set((options[d] ?? []).map((o) => o.token));
    out[d] = [...new Set(sel[d] ?? [])].filter((t) => valid.has(t));
  }
  return out;
}

export const hasAnyFilter = (f: Filters) => DIMENSIONS.some((d) => f.sel[d].length > 0);
