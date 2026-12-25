import type { Program } from '../types';
import { isCalendarDate } from '../lib/dates';
import {
  categories,
  type Applicability,
  type Category,
  type ProgramRequirements,
  type Requirement,
  type RequirementsFile,
  type Review,
  type Source,
} from './types';

/** 名稱、分類、必繳與否、簡章原文、是否已核對 */
export type Item = [string, Category, 'r' | 'o' | 'c', string, 0 | 1];
/** 日期、時間、原文、PDF頁碼 */
export type Due = [string, string | null, string, number];
/** 從各校簡章整理的繳交資料，同校共用網址和截止時間 */
export interface BrochureFile {
  checkedAt: string;
  /** 要輸入驗證碼才能下載簡章的學校和下載網址 */
  captcha?: Record<string, string>;
  schools: Record<
    string,
    {
      url: string;
      deadline?: Due;
      /** 全校共同那份比審查資料早截止時才有 */
      commonDeadline?: Due;
      /** 全校都要交的，最後一欄是PDF頁碼 */
      common: [...Item, number][];
    }
  >;
  /** 有的項目在下一頁，自己帶頁碼 */
  programs: Record<string, { page: number; deadline?: false; items: [...Item, number?][] }>;
}

const APPLICABILITY: Record<Item[2], Applicability> = {
  r: 'required',
  o: 'optional',
  c: 'conditional',
};
/** 系所分則已經列的證明，全校共同那份就不重複 */
const SAME = [/學歷|在學|畢業|學力/, /成績|學習狀況/, /身分|身份/, /報名表|審核表/, /照片/];

/** 備份和雲端讀回來的內容先檢查過才用 */
export function readUploaded(v: any): BrochureFile {
  const text = (s: unknown, n: number) => typeof s === 'string' && !!s && s.length <= n;
  const page = (n: unknown) => Number.isSafeInteger(n) && (n as number) > 0;
  const day = (s: unknown) => text(s, 10) && isCalendarDate(s as string);
  const due = (d: any) =>
    Array.isArray(d) &&
    d.length === 4 &&
    day(d[0]) &&
    (d[1] === null || /^([01]\d|2[0-3]):[0-5]\d$/.test(d[1])) &&
    text(d[2], 1000) &&
    page(d[3]);
  const items = (list: any) =>
    Array.isArray(list) &&
    list.length <= 50 &&
    new Set(list.map((i) => i?.[0])).size === list.length &&
    list.every(
      (i) =>
        Array.isArray(i) &&
        i.length === 6 &&
        text(i[0], 120) &&
        Object.hasOwn(categories, i[1]) &&
        Object.hasOwn(APPLICABILITY, i[2]) &&
        text(i[3], 1000) &&
        (i[4] === 0 || i[4] === 1) &&
        page(i[5]),
    );
  const entries = (o: any, check: (key: string, v: any) => boolean) =>
    !!o &&
    typeof o === 'object' &&
    Object.keys(o).length <= 800 &&
    Object.entries(o).every(([k, x]) => k !== '__proto__' && !!x && check(k, x));
  if (
    !v ||
    !day(v.checkedAt) ||
    !entries(
      v.schools,
      (school, s) =>
        text(school, 200) &&
        text(s.url, 4096) &&
        /^https:\/\//.test(s.url) &&
        URL.canParse(s.url) &&
        (s.deadline === undefined || due(s.deadline)) &&
        items(s.common),
    ) ||
    !entries(v.programs, (id, p) => /^[a-z0-9-]{1,200}$/.test(id) && page(p.page) && items(p.items))
  )
    throw Error('上傳的簡章資料無效');
  return {
    checkedAt: v.checkedAt,
    schools: Object.fromEntries(
      Object.entries<any>(v.schools).map(([k, { url, deadline, common }]) => [
        k,
        { url, ...(deadline && { deadline }), common },
      ]),
    ),
    programs: Object.fromEntries(
      Object.entries<any>(v.programs).map(([k, { page, items }]) => [k, { page, items }]),
    ),
  };
}

function hash(s: string) {
  let h = 5381;
  for (const c of s) h = (h * 33) ^ c.codePointAt(0)!;
  return (h >>> 0).toString(36);
}

export function expandBrochure(
  file: BrochureFile,
  programs: ReadonlyMap<string, Program>,
): RequirementsFile['programs'] {
  const out: RequirementsFile['programs'] = {};
  for (const [id, { page, deadline, items }] of Object.entries(file.programs)) {
    const program = programs.get(id);
    const school = program && file.schools[program.school];
    if (!school) continue;
    const source = (page: number, quote: string): Source => ({
      url: school.url,
      title: '簡章',
      pageOrSection: `PDF第${page}頁`,
      quote,
      publishedAt: null,
      checkedAt: file.checkedAt,
    });
    const due = deadline === false ? undefined : school.deadline;
    const requirement = (item: Item, page: number, due?: Due): Requirement => {
      const [title, category, need, quote, checked] = item;
      return {
        id: `brochure-${hash(title)}`,
        revision: hash(quote),
        title,
        category,
        applicability: APPLICABILITY[need],
        specification: quote,
        // 推薦函常由推薦人另外寄，截止時間和上傳不一定相同
        deadline:
          due && category !== 'recommendation'
            ? {
                date: due[0],
                time: due[1],
                timezone: 'Asia/Taipei',
                tentative: false,
                originalText: due[2],
              }
            : null,
        review: checked ? 'verified' : 'pending',
        sources: [source(page, quote)],
      };
    };
    const own = items.map(([title, category, need, quote, checked, at = page]) =>
      requirement([title, category, need, quote, checked], at, due),
    );
    const titles = items.map((i) => i[0]);
    const common = school.common
      .filter(
        ([title]) =>
          !titles.includes(title) &&
          !SAME.some((s) => s.test(title) && titles.some((t) => s.test(t))),
      )
      .map(([title, category, need, quote, checked, page]) =>
        requirement([title, category, need, quote, checked], page, school.commonDeadline ?? due),
      );
    const verified = (r: Requirement) => r.review === 'verified';
    // 核對時也找過漏掉的項目，核對過的校系沒有就是簡章沒列
    const field = (category: Category) => {
      const found = own.filter((r) => r.category === category);
      const review: Review = (found.length ? found.every(verified) : own.some(verified))
        ? 'verified'
        : 'pending';
      return {
        value: found.map((r) => r.specification).join('\n') || '簡章沒有列',
        review,
        sources: found[0]?.sources ?? [source(page, '')],
      };
    };
    const requirements = [...own, ...common];
    const entry: ProgramRequirements = {
      academicYear: 116,
      programId: id,
      school: program.school,
      deptDisplay: program.deptDisplay,
      plan: program.plan,
      coverage: requirements.every(verified)
        ? 'complete'
        : 'partial',
      removedRequirementIds: [],
      fields: {
        autobiography: field('autobiography'),
        portfolio: field('portfolio'),
        recommendation: field('recommendation'),
      },
      requirements,
    };
    out[`116:${id}`] = entry;
  }
  return out;
}
