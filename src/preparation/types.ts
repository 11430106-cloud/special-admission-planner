export const categories = {
  basic: '基本資料',
  autobiography: '自傳',
  motivation: '申請動機',
  achievement: '特殊表現',
  portfolio: '作品集',
  'study-plan': '讀書計畫',
  recommendation: '推薦函',
  interview: '面試準備',
  other: '其他',
} as const;
export type Category = keyof typeof categories;
export type Review = 'verified' | 'pending' | 'conflict' | 'not-applicable';
export type Applicability = 'required' | 'optional' | 'conditional' | 'unknown';
export interface Source {
  url: string;
  title: string;
  pageOrSection: string;
  quote: string;
  publishedAt: string | null;
  checkedAt: string;
}
export interface Deadline {
  date: string;
  time: string | null;
  timezone: 'Asia/Taipei';
  tentative: boolean;
  originalText: string;
}
export interface Requirement {
  id: string;
  revision: string;
  title: string;
  category: Category;
  applicability: Applicability;
  specification: string;
  deadline: Deadline | null;
  review: Review;
  sources: Source[];
}
export interface RequirementText {
  value: string | null;
  review: Review;
  sources: Source[];
}
export interface ProgramRequirements {
  academicYear: 116;
  programId: string;
  school: string;
  deptDisplay: string;
  plan: string;
  coverage: 'partial' | 'complete';
  removedRequirementIds: string[];
  fields: Record<
    'autobiography' | 'portfolio' | 'recommendation',
    RequirementText
  >;
  requirements: Requirement[];
}
export interface RequirementsFile {
  schemaVersion: 1;
  academicYear: 116;
  dataVersion: string;
  updatedAt: string;
  programs: Record<string, ProgramRequirements>;
}
export type Snapshot = Pick<
  Requirement,
  'revision' | 'applicability' | 'specification' | 'deadline'
>;
