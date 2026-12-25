import { computed, signal } from '@preact/signals';
import { todayTaipei } from '../lib/dates';
import { byId, commitPreparation, data, preparation, watched, withProfileLock } from '../state/store';
import { callFunction } from '../state/sync';
import { expandBrochure, type BrochureFile, type Due, type Item } from './brochure';
import { checkBrochure, pickPages } from './pages';
import { captcha, requirements } from './requirements';
import type { RequirementsFile } from './types';

/** 網站整理的優先，沒有的才用自己上傳的 */
export const allRequirements = computed((): RequirementsFile | null => {
  const site = requirements.value;
  const own = preparation.value.brochure;
  if (!site || !own) return site;
  return { ...site, programs: { ...expandBrochure(own, byId.value), ...site.programs } };
});

/** 正在整理哪間學校 */
export const reading = signal('');

interface Result {
  found: boolean;
  items: [...Item, number][];
  deadline: Due | null;
}

/** 一次整理清單裡同校的校系，回傳簡章裡找不到的 */
export async function uploadBrochure(file: File, school: string): Promise<string[]> {
  reading.value = school;
  try {
    const { readPdf } = await import('./pdf');
    const pages = await readPdf(file).catch(() => {
      throw Error('打不開這份PDF');
    });
    checkBrochure(pages, school, 116);
    const { common, dept } = pickPages(
      pages,
      data.value!.programs.filter((p) => p.school === school),
    );
    const mine = watched.value.filter((p) => p.school === school);
    const ask = (body: object) =>
      // 函式裡最多呼叫模型四次
      callFunction<Result>('brochure', { school, ...body }, new AbortController().signal, 240_000);
    const [shared, ...own] = await Promise.all([
      common.length
        ? ask({ dept: null, plan: '', pages: common })
        : { items: [], deadline: null },
      ...mine.map(async (p) => {
        const near = dept(p);
        const r = near.length
          ? await ask({ dept: p.deptDisplay, plan: p.plan, pages: near })
          : null;
        return { p, items: r?.found ? r.items : [] };
      }),
    ]);
    const found = own.filter((o) => o.items.length);
    if (found.length)
      await withProfileLock(() => {
        const next = structuredClone(preparation.peek());
        const old: BrochureFile = next.brochure ?? { checkedAt: '', schools: {}, programs: {} };
        next.brochure = {
          checkedAt: todayTaipei(new Date()),
          schools: {
            ...old.schools,
            [school]: {
              url: captcha.value[school],
              ...(shared.deadline && { deadline: shared.deadline }),
              common: shared.items,
            },
          },
          programs: {
            ...old.programs,
            ...Object.fromEntries(
              found.map(({ p, items }) => [p.id, { page: items[0][5], items }]),
            ),
          },
        };
        commitPreparation(next);
      });
    return own.filter((o) => !o.items.length).map((o) => o.p.deptDisplay);
  } finally {
    reading.value = '';
  }
}
