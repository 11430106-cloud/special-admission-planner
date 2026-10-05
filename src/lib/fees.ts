import type { Program } from '../types';

export type FeeStatus = 'found' | 'not_published' | 'not_found';

export interface SchoolFee {
  school: string;
  status: FeeStatus;
  fee: number | null;
  stage2Fee: number | null;
  planFees?: Record<string, number>;
  deptFees?: { dept: string; fee: number }[];
  /** 優待原文 */
  lowIncome?: string;
  midLowIncome?: string;
  /** 依原文換算的應繳比例；沒有時以一般規定估算 */
  lowRate?: number;
  midLowRate?: number;
  /** 限報幾系 */
  maxDepts?: number;
  /** 同校第二系起每系費用 */
  additionalFee?: number;
  /** 優待只適用前幾系 */
  discountLimit?: number;
  /** 簡章未公告時，往年金額（僅供參考，不計入） */
  prevFee?: number;
  prevYear?: number;
  source?: string;
  quote?: string;
  note?: string;
  checkedAt?: string;
}

export interface FeesFile {
  updatedAt: string;
  schools: Record<string, SchoolFee>;
}

export type Identity = 'general' | 'midLow' | 'low';

export interface ProgramFee {
  id: string;
  /** 第一階段（報名）費用，未套優待；null = 未知 */
  fee: number | null;
  /** 第二階段另收費用 */
  stage2: number | null;
  payable: number | null;
  payableStage2: number | null;
  /** 優待為估算（簡章未寫明或前後矛盾） */
  estimated: boolean;
  /** 這是同校第幾個系（0 起算），用來套第二系起價格與優待上限 */
  nth: number;
  /** 超過該校限報系數 */
  overLimit: boolean;
  maxDepts: number | null;
  /** 簡章未公告時的往年金額 */
  prev: { fee: number; year: number } | null;
  source: string | null;
  status: FeeStatus | 'missing';
  overridden: boolean;
}

/** 多數簡章：低收入戶免繳、中低收入戶減免 60% */
const DEFAULT_RATE: Record<Exclude<Identity, 'general'>, number> = { low: 0, midLow: 0.4 };

export function baseFee(p: Program, s: SchoolFee | undefined, nth = 0): number | null {
  if (!s) return null;
  const dept = s.deptFees?.find((d) => d.dept === p.dept || d.dept === p.deptDisplay);
  if (dept) return dept.fee;
  if (s.planFees && p.plan in s.planFees) return s.planFees[p.plan];
  if (nth > 0 && s.additionalFee !== undefined) return s.additionalFee;
  return s.fee;
}

export function feeFor(
  p: Program,
  fees: FeesFile | null,
  identity: Identity,
  override?: number | null,
  nth = 0,
): ProgramFee {
  const s = fees?.schools[p.school];
  const overridden = override !== undefined && override !== null;
  const fee = overridden ? override! : baseFee(p, s, nth);
  const stage2 = overridden ? null : (s?.stage2Fee ?? null);

  let rate = 1;
  let estimated = false;
  if (identity !== 'general' && !(s?.discountLimit !== undefined && nth >= s.discountLimit)) {
    const r = identity === 'low' ? s?.lowRate : s?.midLowRate;
    if (r !== undefined) rate = r;
    else {
      rate = DEFAULT_RATE[identity];
      estimated = true;
    }
  }
  const apply = (n: number | null) => (n === null ? null : Math.round(n * rate));
  return {
    id: p.id,
    fee,
    stage2,
    payable: apply(fee),
    payableStage2: apply(stage2),
    estimated: estimated && fee !== null,
    nth,
    overLimit: s?.maxDepts !== undefined && nth >= s.maxDepts,
    maxDepts: s?.maxDepts ?? null,
    prev: s && s.status !== 'found' && s.prevFee !== undefined ? { fee: s.prevFee, year: s.prevYear ?? 0 } : null,
    source: s?.source ?? null,
    status: overridden ? 'found' : (s?.status ?? 'missing'),
    overridden,
  };
}

/** 依清單順序計算，同校第二系起套用該校的多系規則 */
export function computeFees(
  programs: Program[],
  fees: FeesFile | null,
  identity: Identity,
  overrides: Record<string, number> = {},
): ProgramFee[] {
  const seen = new Map<string, number>();
  return programs.map((p) => {
    const nth = seen.get(p.school) ?? 0;
    seen.set(p.school, nth + 1);
    return feeFor(p, fees, identity, overrides[p.id], nth);
  });
}

export interface FeeTotal {
  stage1: number;
  withStage2: number;
  known: number;
  unknown: number;
  /** 超過限報系數、不計入的系所數 */
  over: number;
}

export function sumFees(list: ProgramFee[]): FeeTotal {
  let stage1 = 0;
  let stage2 = 0;
  let known = 0;
  let unknown = 0;
  let over = 0;
  for (const f of list) {
    if (f.overLimit) {
      over++;
      continue;
    }
    if (f.payable === null) {
      unknown++;
      continue;
    }
    known++;
    stage1 += f.payable;
    stage2 += f.payableStage2 ?? 0;
  }
  return { stage1, withStage2: stage1 + stage2, known, unknown, over };
}

export const formatNtd = (n: number) => `NT$${n.toLocaleString('en-US')}`;
