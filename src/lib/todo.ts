/** 待辦進度：0 = 未開始，1..4 = 已完成到第幾步 */
export const TODO_STEPS = ['備審完成', '報名', '繳費', '上傳資料'] as const;
export const TODO_MAX = TODO_STEPS.length;

/** 狀態按鈕上顯示的文字 */
export const todoLabel = (step: number) => (step <= 0 ? '未開始' : TODO_STEPS[Math.min(step, TODO_MAX) - 1]);

/** 往回可一次跳很多格；往前一次只能一格，且不能超過 max（報名開始前只能完成備審） */
export const canMoveTo = (from: number, to: number, max: number = TODO_MAX) =>
  to !== from && to >= 0 && to <= TODO_MAX && (to < from || (to === from + 1 && to <= max));

/** 備審連結只接受 http(s) */
export function normalizeUrl(raw: string): string | null {
  const s = raw.trim();
  if (!s) return null;
  try {
    const u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(s) ? s : `https://${s}`);
    return u.protocol === 'http:' || u.protocol === 'https:' ? u.href : null;
  } catch {
    return null;
  }
}

/** 進入複試（或單階段的錄取），存在待辦進度的第 5 格 */
export const TODO_PASSED = TODO_MAX + 1;

export interface TodoView {
  /** steps：照順序點選；waiting：報名已截止，等複試名單；result：已公布複試名單（或單階段放榜） */
  mode: 'steps' | 'waiting' | 'result';
  /** 報名截止前三天內仍未完成 */
  urgent: boolean;
  label: string;
  /** 結果模式下選「通過」後顯示的文字 */
  passed?: string;
  /** 手機窄欄用的短字 */
  short?: string;
  /** 目前最多能點到第幾步：報名開始前只能到備審完成 */
  max: number;
}

interface TodoProgram {
  stage1?: string;
  notice?: string;
  phases: Record<'register' | 'exam' | 'result', { kind: string; start?: string; end?: string }>;
}

const days = (a: string, b: string) => (Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / 864e5;
const md = (iso: string) => `${Number(iso.slice(5, 7))}/${Number(iso.slice(8, 10))}`;

export function todoView(p: TodoProgram, step: number, today: string): TodoView {
  const reg = p.phases.register;
  const res = p.phases.result;
  const resultDate = res.kind === 'date' ? res.start : undefined;
  const single = p.stage1 === 'none' || p.phases.exam.kind === 'announced';
  const stage1 = p.stage1 && p.stage1 !== 'none' ? p.stage1 : undefined;

  if (stage1 && today >= stage1) return { mode: 'result', urgent: false, max: TODO_MAX, label: '複試名單公布', passed: '進入複試', short: '名單' };
  if (!stage1 && single && resultDate && today >= resultDate) return { mode: 'result', urgent: false, max: TODO_MAX, label: '放榜', passed: '錄取', short: '放榜' };

  if (reg.kind === 'date' && reg.end && today > reg.end) {
    if (stage1) return { mode: 'waiting', urgent: false, max: TODO_MAX, label: `${md(stage1)}複試名單`, short: md(stage1) };
    const exam = p.phases.exam;
    if (!stage1 && p.notice && today < p.notice)
      return { mode: 'waiting', urgent: false, max: TODO_MAX, label: `${md(p.notice)}面試公告`, short: md(p.notice) };
    if (!stage1 && exam.kind === 'date' && exam.start && today <= (exam.end ?? exam.start))
      return { mode: 'waiting', urgent: false, max: TODO_MAX, label: `${md(exam.start)}面試`, short: md(exam.start) };
    if (single && resultDate) return { mode: 'waiting', urgent: false, max: TODO_MAX, label: `${md(resultDate)}放榜`, short: md(resultDate) };
    return { mode: 'waiting', urgent: false, max: TODO_MAX, label: '等複試名單' };
  }

  const left = reg.kind === 'date' && reg.end ? days(reg.end, today) : null;
  const before = reg.kind === 'date' && reg.start ? today < reg.start : false;
  return {
    mode: 'steps',
    urgent: step < TODO_MAX && left !== null && left >= 0 && left <= 3,
    label: todoLabel(step),
    max: before ? 1 : TODO_MAX,
  };
}
