export type DateValue =
  | { kind: 'date'; start: string; end: string; tentative: boolean }
  | { kind: 'pending'; text: string }
  | { kind: 'announced'; text: string }
  | { kind: 'not-offered'; text: string }
  | { kind: 'invalid'; text: string };

export type PhaseKey = 'announce' | 'register' | 'exam' | 'result';
export const PHASES: PhaseKey[] = ['announce', 'register', 'exam', 'result'];
export const PHASE_LABEL: Record<PhaseKey, string> = {
  announce: '簡章公告',
  register: '報名',
  exam: '考試',
  result: '放榜',
};

export type LinkCategory = 'brochure' | 'register' | 'admission' | 'dept' | 'other';
export const LINK_CATEGORY_LABEL: Record<LinkCategory, string> = {
  brochure: '招生簡章',
  register: '報名系統',
  admission: '招生資訊',
  dept: '學系網站',
  other: '其他連結',
};

export interface Link {
  label: string;
  url: string;
  category: LinkCategory;
  source: 'sheet' | 'moe';
}

export interface MoeInfo {
  contact: string;
  /** 教育部網站上的日期原文，僅在與試算表不一致時保留 */
  diffs: { phase: PhaseKey; sheet: string; moe: string }[];
}

export interface Program {
  id: string;
  region: string;
  ownership: string;
  school: string;
  dept: string;
  deptDisplay: string;
  /** 篩選用的系所分組：所有資安外加歸為同一個「資安外加」 */
  deptGroup: string;
  clusters: string[];
  plan: string;
  security: boolean;
  target: string;
  quota: number | null;
  quotaText: string;
  examItems: string;
  phases: Record<PhaseKey, DateValue>;
  links: Link[];
  note: string;
  moe: MoeInfo | null;
  /** 考試日期已逐份核對簡章 */
  examSource?: { url: string; checkedAt: string; note?: string };
  /** 一階放榜日（YYYY-MM-DD，依簡章）；none = 單階段，沒有一階放榜 */
  stage1?: string;
  /** 不篩選、所有考生都面試的學系，公告面試順序與地點的日期 */
  notice?: string;
  /** 日期與同列其他階段差距過大，疑似年份打錯 */
  suspect: PhaseKey[];
}

export interface Option {
  token: string;
  label: string;
  count: number;
}

export type Dimension = 'region' | 'ownership' | 'school' | 'dept' | 'cluster' | 'plan';
export const DIMENSIONS: Dimension[] = ['region', 'ownership', 'school', 'dept', 'cluster', 'plan'];
export const DIMENSION_LABEL: Record<Dimension, string> = {
  region: '區域別',
  ownership: '立別',
  school: '學校',
  dept: '系所',
  cluster: '學群',
  plan: '計畫類別',
};

export interface ProgramsFile {
  version: 1;
  contentHash: string;
  options: Record<Dimension, Option[]>;
  programs: Program[];
}

export interface ChangeEntry {
  at: string;
  id: string;
  school: string;
  deptDisplay: string;
  kind: 'added' | 'removed' | 'changed';
  fields?: { field: string; from: string; to: string }[];
}

export interface Meta {
  checkedAt: string;
  changedAt: string;
  rowCount: number;
  moeCount: number;
  moeFetchedAt: string | null;
  warnings: { row: number; field: string; value: string }[];
  idAliases: Record<string, string>;
  changelog: ChangeEntry[];
}
