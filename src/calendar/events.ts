import { dayNum, isoFromDay } from '../lib/dates';
import type { Program } from '../types';

export type EventPhase =
  'announce' | 'register' | 'deadline' | 'exam' | 'result';

export interface CalEvent {
  key: string; // `${pid}:${phase}`
  pid: string;
  phase: EventPhase;
  summary: string;
  description: string;
  start: string; // ISO 全天
  endExclusive: string;
  reminderDays: number[];
}

const TAG: Record<EventPhase, string> = {
  announce: '簡章公告',
  register: '報名',
  deadline: '報名截止',
  exam: '考試',
  result: '放榜',
};

export const COLOR_ID: Record<EventPhase, string> = {
  announce: '7',
  register: '9',
  deadline: '11',
  exam: '5',
  result: '10',
};

export const siteUrl = () => location.origin + import.meta.env.BASE_URL;

export function describe(p: Program): string {
  const brochure = p.links.find((l) => l.category === 'brochure') ?? p.links[0];
  const reg = p.links.find((l) => l.category === 'register');
  return [
    `${p.school} ${p.deptDisplay}`,
    `計畫類別：${p.plan}`,
    `招生名額：${p.quotaText}`,
    brochure ? `${brochure.label}：${brochure.url}` : '',
    reg && reg !== brochure ? `${reg.label}：${reg.url}` : '',
    p.note ? `備註：${p.note}` : '',
    '',
    '日期以各校招生簡章為準。',
    `資料來源：${siteUrl()}`,
  ]
    .filter((x, i, a) => x !== '' || a[i - 1] !== '')
    .join('\n');
}

export function toEvents(p: Program): CalEvent[] {
  const out: CalEvent[] = [];
  const desc = describe(p);
  const add = (
    phase: EventPhase,
    start: string,
    end: string,
    tentative: boolean,
    reminderDays: number[] = [],
  ) =>
    out.push({
      key: `${p.id}:${phase}`,
      pid: p.id,
      phase,
      summary: `[${TAG[phase]}] ${p.school} ${p.deptDisplay}${tentative ? ' (暫定)' : ''}`,
      description: desc,
      start,
      endExclusive: isoFromDay(dayNum(end) + 1),
      reminderDays,
    });
  const ph = p.phases;
  if (ph.announce.kind === 'date')
    add(
      'announce',
      ph.announce.start,
      ph.announce.start,
      ph.announce.tentative,
    );
  if (ph.register.kind === 'date') {
    add(
      'register',
      ph.register.start,
      ph.register.end,
      ph.register.tentative,
      [1],
    );
    add(
      'deadline',
      ph.register.end,
      ph.register.end,
      ph.register.tentative,
      [3, 1],
    );
  }
  if (ph.exam.kind === 'date')
    add('exam', ph.exam.start, ph.exam.end, ph.exam.tentative, [1]);
  if (ph.result.kind === 'date')
    add('result', ph.result.start, ph.result.start, ph.result.tentative);
  return out;
}

/** 單筆「加到 Google 日曆」連結，不需授權 */
export function templateUrl(e: CalEvent): string {
  const q = new URLSearchParams({
    action: 'TEMPLATE',
    text: e.summary,
    dates: `${e.start.replace(/-/g, '')}/${e.endExclusive.replace(/-/g, '')}`,
    details: e.description,
    ctz: 'Asia/Taipei',
  });
  return `https://calendar.google.com/calendar/render?${q}`;
}
