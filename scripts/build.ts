import Papa from 'papaparse';
import { createHash } from 'node:crypto';
import {
  deptDisplayName,
  deptGroupName,
  formatDateValue,
  isSecurityDept,
  mergeLinks,
  parseDateField,
  parseSheetLinks,
  programIdBase,
  sameDates,
  splitClusters,
  token,
} from '../src/lib/parse';
import type {
  ChangeEntry,
  Dimension,
  Option,
  PhaseKey,
  Program,
  ProgramsFile,
} from '../src/types';
import { DIMENSIONS, PHASES } from '../src/types';
import type { MoeRecord } from './moe';

/**
 * 人工逐份核對簡章後的考試日期（data/brochure-exam.json），優先於試算表與教育部。
 * exam：'YYYY-MM-DD'、'YYYY-MM-DD~YYYY-MM-DD'，或 'none'（不面試，只審書面資料）
 */
export interface BrochureExam {
  exam: string;
  note?: string;
  /** 一階放榜（第一階段通過名單公告）；none = 單階段 */
  stage1?: string;
  /** 不篩選的學系公告面試順序、地點的日期 */
  notice?: string;
}
export type BrochureFile = Record<
  string,
  {
    source: string;
    checkedAt: string;
    /** 簡章重要日程表的全校日期（同格式），套用到 depts 內列出的校系 */
    schedule?: Partial<Record<'announce' | 'register' | 'result' | 'stage1', string>>;
    depts: Record<string, BrochureExam>;
  }
>;

export function brochureExamValue(e: BrochureExam): Program['phases']['exam'] {
  if (e.exam === 'none') return { kind: 'announced', text: '書面審查，不面試' };
  const [start, end = start] = e.exam.split('~');
  return { kind: 'date', start, end, tentative: false };
}

export const COLUMNS = [
  '區域別', '立別', '學校', '系所', '學群', '計畫類別', '系所招生對象', '招生名額',
  '考試項目', '簡章公告', '報名日期', '考試日期', '放榜日期', '相關連結', '備註',
] as const;

const PHASE_COLUMN: Record<PhaseKey, string> = {
  announce: '簡章公告',
  register: '報名日期',
  exam: '考試日期',
  result: '放榜日期',
};

const REGIONS = ['北區', '中區', '南區', '東區'];
/**
 * 在試算表學群之外額外補上的學群（不取代原值）。key：`學校|系所`
 * 試算表仍是主要依據，這裡只放使用者明確指定的補充。
 */
export const CLUSTER_EXTRA: Record<string, string[]> = {
  '國立陽明交通大學|百川學士學位學程': ['不分系學群'],
  '國立中正大學|紫荊科際整合學士學位學程': ['不分系學群'],
};

/** 系所改名：舊名 → 新名。key：`學校|舊系所名` */
export const DEPT_RENAMES: Record<string, string> = {
  '國立中正大學|紫荊不分系學士學位學程': '紫荊科際整合學士學位學程',
  // 教育部特殊選才網站 116 學年度只列「資訊工程學系」
  '國立政治大學|資訊科學系': '資訊工程學系',
};

/** 只是佔位、沒有實際內容的計畫類別（試算表沿用去年、標記待確認的列） */
const PLACEHOLDER_PLANS = new Set(['未公布', '詳見簡章']);

/** 18 學群的慣用順序，其後為不分系、待查、未填 */
export const CLUSTER_ORDER = [
  '資訊學群', '工程學群', '數理化學群', '醫藥衛生學群', '生命科學學群', '生物資源學群',
  '地球與環境學群', '建築與設計學群', '藝術學群', '社會與心理學群', '大眾傳播學群', '外語學群',
  '文史哲學群', '教育學群', '法政學群', '管理學群', '財經學群', '遊憩與運動學群',
  '不分系學群', '待查', '未填學群',
];
const OWNERSHIP = ['國立', '私立'];

export interface Warning { row: number; field: string; value: string }

export function parseSheetCsv(csv: string): Record<string, string>[] {
  if (/^\s*<(!doctype|html)/i.test(csv)) throw new Error('試算表回傳 HTML，可能已關閉共用');
  const res = Papa.parse<Record<string, string>>(csv, { header: true, skipEmptyLines: 'greedy' });
  const header = res.meta.fields ?? [];
  const missing = COLUMNS.filter((c) => !header.includes(c));
  if (missing.length) throw new Error(`試算表缺少欄位：${missing.join('、')}`);
  return res.data.filter((r) => r['學校']?.trim());
}

/** 試算表中所有欄位都相同的列只保留第一筆 */
export function dropDuplicateRows(rows: Record<string, string>[]): {
  rows: Record<string, string>[];
  rowNumbers: number[];
  dropped: number[];
} {
  const seen = new Set<string>();
  const out: Record<string, string>[] = [];
  const rowNumbers: number[] = [];
  const dropped: number[] = [];
  rows.forEach((r, i) => {
    const key = COLUMNS.map((c) => (r[c] ?? '').trim()).join('\u0001');
    // 試算表列號：第 1 列為表頭
    if (seen.has(key)) dropped.push(i + 2);
    else {
      seen.add(key);
      out.push(r);
      rowNumbers.push(i + 2);
    }
  });
  return { rows: out, rowNumbers, dropped };
}

function withExtraClusters(base: string[], extra?: string[]): string[] {
  if (!extra) return base;
  const real = base.filter((c) => c !== '待查' && c !== '未填學群');
  return [...new Set([...real, ...extra])];
}

export function buildPrograms(allRows: Record<string, string>[], moe: MoeRecord[] | null, brochure: BrochureFile = {}) {
  const warnings: Warning[] = [];
  const { rows, rowNumbers, dropped } = dropDuplicateRows(allRows);
  for (const row of dropped) warnings.push({ row, field: '整列', value: '與前面某列完全相同，已合併' });
  const seen = new Map<string, number>();
  const moeByKey = new Map<string, MoeRecord>();
  const moeBySchoolDept = new Map<string, MoeRecord[]>();
  for (const m of moe ?? []) {
    moeByKey.set(`${m.school}|${m.dept}|${m.plan}`, m);
    const k = `${m.school}|${m.dept}`;
    moeBySchoolDept.set(k, [...(moeBySchoolDept.get(k) ?? []), m]);
  }
  let moeMatched = 0;
  const renamedFrom = new Map<string, string>();
  const rowOf = new Map<string, number>();

  const all: Program[] = rows.map((r, i) => {
    const rowNo = rowNumbers[i];
    const t = (k: string) => (r[k] ?? '').trim();
    const school = t('學校');
    const rawDept = t('系所');
    const dept = DEPT_RENAMES[`${school}|${rawDept}`] ?? rawDept;
    const plan = t('計畫類別');
    if (!REGIONS.includes(t('區域別'))) warnings.push({ row: rowNo, field: '區域別', value: t('區域別') });
    if (!OWNERSHIP.includes(t('立別'))) warnings.push({ row: rowNo, field: '立別', value: t('立別') });

    const baseKey = `${school}|${dept}|${plan}`;
    const n = (seen.get(baseKey) ?? 0) + 1;
    seen.set(baseKey, n);
    const id = programIdBase(baseKey) + (n > 1 ? `-${n}` : '');
    // 改名前的 ID，讓舊的觀察清單能對應過來
    rowOf.set(id, rowNo);
    if (rawDept !== dept) renamedFrom.set(id, programIdBase(`${school}|${rawDept}|${plan}`));

    const phases = {} as Program['phases'];
    for (const p of PHASES) {
      const v = parseDateField(r[PHASE_COLUMN[p]]);
      if (v.kind === 'invalid') warnings.push({ row: rowNo, field: PHASE_COLUMN[p], value: v.text });
      phases[p] = v;
    }

    // 疑似年份打錯：與其他階段差距超過 200 天
    const starts = PHASES.map((k) => phases[k]).filter((v) => v.kind === 'date').map((v) => Date.parse((v as any).start));
    const suspect: PhaseKey[] = [];
    if (starts.length >= 2) {
      const sorted = [...starts].sort((a, b) => a - b);
      const median = sorted[Math.floor(sorted.length / 2)];
      for (const k of PHASES) {
        const v = phases[k];
        if (v.kind === 'date' && Math.abs(Date.parse(v.start) - median) > 200 * 864e5) {
          suspect.push(k);
          warnings.push({ row: rowNo, field: PHASE_COLUMN[k], value: `疑似年份錯誤：${v.start}` });
        }
      }
    }

    const quotaText = t('招生名額');
    let links = parseSheetLinks(r['相關連結']);

    // 對應教育部資料：先比對計畫類別，同校同系只有一筆時退而比對校系
    let m = moeByKey.get(baseKey);
    if (!m) {
      const cands = moeBySchoolDept.get(`${school}|${dept}`);
      if (cands?.length === 1) m = cands[0];
    }
    let moeInfo: Program['moe'] = null;
    if (m) {
      moeMatched++;
      links = mergeLinks(links, m.links);
      const diffs: NonNullable<Program['moe']>['diffs'] = [];
      for (const p of PHASES) {
        const mv = m.phases[p];
        const sv = phases[p];
        if (mv?.kind === 'date' && sv.kind === 'date' && !sameDates(sv, mv)) {
          diffs.push({ phase: p, sheet: formatDateValue(sv), moe: m.phaseText[p] ?? '' });
          // 試算表標★暫定、教育部已有確定日期 → 採用教育部日期
          if (sv.tentative && !mv.tentative) phases[p] = mv;
        }
        // 試算表尚未公告但教育部已有日期 → 採用教育部日期
        if (mv?.kind === 'date' && (sv.kind === 'pending' || sv.kind === 'announced')) {
          phases[p] = mv;
          diffs.push({ phase: p, sheet: sv.text, moe: m.phaseText[p] ?? '' });
        }
      }
      moeInfo = { contact: m.contact, diffs };
    }

    const checked = brochure[school]?.depts[`${dept}|${plan}`];
    let examSource: Program['examSource'];
    let stage1: Program['stage1'];
    let notice: Program['notice'];
    if (checked) {
      phases.exam = brochureExamValue(checked);
      const { stage1: schoolStage1, ...schedule } = brochure[school].schedule ?? {};
      for (const [k, v] of Object.entries(schedule)) phases[k as PhaseKey] = brochureExamValue({ exam: v });
      const s1 = checked.stage1 ?? (checked.exam === 'none' ? 'none' : schoolStage1);
      if (s1) stage1 = s1;
      if (checked.notice) notice = checked.notice;
      examSource = { url: brochure[school].source, checkedAt: brochure[school].checkedAt, ...(checked.note ? { note: checked.note } : {}) };
    }

    return {
      id,
      region: t('區域別'),
      ownership: t('立別'),
      school,
      dept,
      deptDisplay: deptDisplayName(dept, plan),
      deptGroup: deptGroupName(dept, plan),
      clusters: withExtraClusters(splitClusters(r['學群']), CLUSTER_EXTRA[`${school}|${dept}`]),
      plan,
      security: plan === '資安外加' || isSecurityDept(dept),
      target: t('系所招生對象'),
      quota: /^\d+$/.test(quotaText) ? Number(quotaText) : null,
      quotaText,
      examItems: t('考試項目'),
      phases,
      links,
      note: t('備註'),
      moe: moeInfo,
      ...(examSource ? { examSource } : {}),
      ...(stage1 ? { stage1 } : {}),
      ...(notice ? { notice } : {}),
      suspect,
    };
  });

  // 同校同系已有正式計畫時，丟掉「未公布」佔位列（例：改名後舊名的佔位列）
  const aliases: Record<string, string> = {};
  const real = new Map<string, Program>();
  for (const p of all) if (!PLACEHOLDER_PLANS.has(p.plan)) real.set(`${p.school}|${p.dept}`, p);
  const programs = all.filter((p) => {
    const keep = real.get(`${p.school}|${p.dept}`);
    if (PLACEHOLDER_PLANS.has(p.plan) && keep) {
      aliases[p.id] = keep.id;
      warnings.push({ row: rowOf.get(p.id) ?? 0, field: '整列', value: `「${p.plan}」佔位列，已併入「${keep.plan}」` });
      const old = renamedFrom.get(p.id);
      if (old) aliases[old] = keep.id;
      return false;
    }
    return true;
  });
  for (const [id, old] of renamedFrom) if (programs.some((p) => p.id === id)) aliases[old] = id;

  const ids = new Set<string>();
  for (const p of programs) {
    if (ids.has(p.id)) throw new Error(`ID 碰撞：${p.id} (${p.school} ${p.dept})`);
    ids.add(p.id);
  }

  return { programs, warnings, moeMatched, aliases };
}

export function buildOptions(programs: Program[]): Record<Dimension, Option[]> {
  const values: Record<Dimension, (p: Program) => string[]> = {
    region: (p) => [p.region],
    ownership: (p) => [p.ownership],
    school: (p) => [p.school],
    dept: (p) => [p.deptGroup],
    cluster: (p) => p.clusters,
    plan: (p) => [p.plan],
  };
  const order: Partial<Record<Dimension, string[]>> = { region: REGIONS, ownership: OWNERSHIP, cluster: CLUSTER_ORDER };
  const out = {} as Record<Dimension, Option[]>;
  for (const d of DIMENSIONS) {
    const count = new Map<string, number>();
    for (const p of programs) for (const v of values[d](p)) count.set(v, (count.get(v) ?? 0) + 1);
    const tokens = new Map<string, string>();
    const opts = [...count].map(([label, c]) => {
      const tk = token(label);
      if (tokens.has(tk)) throw new Error(`token 碰撞：${label} / ${tokens.get(tk)}`);
      tokens.set(tk, label);
      return { token: tk, label, count: c };
    });
    const ord = order[d];
    // 「待查」「未填學群」這類非正式分類排到最後
    const last = (l: string) => (/^(待查|未填學群)$/.test(l) ? 1 : 0);
    // 不在固定順序裡的新值排到最後
    const pos = (l: string) => (ord!.indexOf(l) < 0 ? ord!.length : ord!.indexOf(l));
    opts.sort((a, b) =>
      ord
        ? pos(a.label) - pos(b.label) || b.count - a.count
        : last(a.label) - last(b.label) || b.count - a.count || a.label.localeCompare(b.label, 'zh-Hant'),
    );
    out[d] = opts;
  }
  return out;
}

/** 涵蓋選項與資料，任一改變都會重新寫檔 */
export function contentHash(value: unknown): string {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0, 16);
}

export function toFile(programs: Program[]): ProgramsFile {
  const options = buildOptions(programs);
  return { version: 1, contentHash: contentHash({ options, programs }), options, programs };
}

const summarize = (p: Program): Record<string, string> => ({
  名額: p.quotaText,
  計畫類別: p.plan,
  ...Object.fromEntries(PHASES.map((k) => [PHASE_COLUMN[k], formatDateValue(p.phases[k])])),
});

export function diffPrograms(
  prev: Program[],
  next: Program[],
  at: string,
  extraAliases: Record<string, string> = {},
): ChangeEntry[] {
  const before = new Map(prev.map((p) => [p.id, p]));
  const after = new Map(next.map((p) => [p.id, p]));
  // 計畫類別改變（例：未公布→特殊選才）會換 ID；同校同系一對一時視為同一筆的變更
  const aliases = { ...computeAliases(prev, next), ...extraAliases };
  const renamed = new Map(Object.entries(aliases).map(([o, n]) => [n, before.get(o)!]));
  const out: ChangeEntry[] = [];
  for (const p of next) {
    const o = before.get(p.id) ?? renamed.get(p.id);
    if (!o) {
      out.push({ at, id: p.id, school: p.school, deptDisplay: p.deptDisplay, kind: 'added' });
      continue;
    }
    const a = summarize(o);
    const b = summarize(p);
    const fields = Object.keys(b)
      .filter((k) => a[k] !== b[k])
      .map((k) => ({ field: k, from: a[k], to: b[k] }));
    if (fields.length) out.push({ at, id: p.id, school: p.school, deptDisplay: p.deptDisplay, kind: 'changed', fields });
  }
  for (const o of prev) {
    if (!after.has(o.id) && !aliases[o.id]) out.push({ at, id: o.id, school: o.school, deptDisplay: o.deptDisplay, kind: 'removed' });
  }
  return out;
}

/** 計畫類別改變（如 未公布→特殊選才）會換 ID，以「校|系」唯一對應補上別名 */
export function computeAliases(prev: Program[], next: Program[]): Record<string, string> {
  const nextIds = new Set(next.map((p) => p.id));
  const bySD = (list: Program[]) => {
    const m = new Map<string, Program[]>();
    for (const p of list) {
      const k = `${p.school}|${p.dept}`;
      m.set(k, [...(m.get(k) ?? []), p]);
    }
    return m;
  };
  const prevBy = bySD(prev);
  const nextBy = bySD(next);
  const out: Record<string, string> = {};
  for (const [k, olds] of prevBy) {
    const news = nextBy.get(k);
    if (olds.length !== 1 || news?.length !== 1) continue;
    if (!nextIds.has(olds[0].id)) out[olds[0].id] = news[0].id;
  }
  return out;
}
