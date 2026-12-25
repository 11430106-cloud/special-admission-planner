import { deptAbbr, schoolAbbr } from '../lib/abbr';
import { fuzzy } from '../state/filter';
import type { Program } from '../types';

export interface Mention {
  start: number;
  end: number;
  heard: string;
  ids: string[];
  /** 有對到系名；false 表示只對到學校 */
  dept: boolean;
}

/** 校名簡稱表以外的常見叫法 */
const NICKNAMES: Record<string, string[]> = {
  國立清華大學: ['清華'],
  國立陽明交通大學: ['交大', '陽明'],
  國立臺灣師範大學: ['臺師大'],
  國立臺北教育大學: ['國北教'],
  國立暨南國際大學: ['暨南'],
};
const base = (school: string) => school.replace(/\(.*?\)|（.*?）/g, '');

function schoolAliases(programs: Program[]): [string, Program[]][] {
  const out = new Map<string, Program[]>();
  for (const p of programs) {
    const name = base(p.school);
    for (const alias of new Set([
      p.school,
      name,
      name.replace(/^國立/, ''),
      schoolAbbr(p.school),
      schoolAbbr(name),
      ...(NICKNAMES[name] ?? []),
    ]))
      out.set(alias, [...(out.get(alias) ?? []), p]);
  }
  return [...out].sort(([a], [b]) => b.length - a.length);
}

/** 先比系名與簡稱，都不同才用依序出現的字找 */
function matchDept(phrase: string, pool: Program[]): Program[] {
  const short = phrase.replace(/系$/, '');
  const exact = pool.filter((p) =>
    p.plan === '資安外加'
      ? phrase === '資安' || phrase === p.deptDisplay
      : [phrase, `${short}系`, `${short}學系`].includes(p.dept) ||
        short === deptAbbr(p.dept, p.plan),
  );
  return exact.length
    ? exact
    : pool.filter((p) => fuzzy(p.deptDisplay, phrase));
}

const SEPARATOR = /[，。！？；、,.!?;\s]/;

/** 從 at 開始取最長的系名 */
function readDept(text: string, at: number, pool: Program[]) {
  const stop = text.slice(at).search(SEPARATOR);
  const max = Math.min(16, stop < 0 ? text.length - at : stop);
  for (let n = max; n >= 2; n--) {
    const hit = matchDept(text.slice(at, at + n), pool);
    if (hit.length) return { end: at + n, hit };
  }
  return null;
}

/** 找出話裡提到的校系。只講校名時回傳該校全部校系 */
export function findMentions(raw: string, programs: Program[]): Mention[] {
  const text = raw.replace(/台/g, '臺');
  const aliases = schoolAliases(programs.filter((p) => p.plan !== '116未招生'));
  const out: Mention[] = [];
  const add = (start: number, end: number, hit: Program[], dept = true) =>
    out.push({
      start,
      end,
      heard: raw.slice(start, end),
      ids: hit.map((p) => p.id),
      dept,
    });
  for (let i = 0; i < text.length; ) {
    const found = aliases.find(([a]) => text.startsWith(a, i));
    // 「完成大概」裡的成大不是學校
    if (!found || (found[0] === '成大' && text[i - 1] === '完')) {
      i++;
      continue;
    }
    const [alias, pool] = found;
    const after = i + alias.length;
    const gap = /^[\s的]*/.exec(text.slice(after))![0].length;
    const dept = readDept(text, after + gap, pool);
    let end = dept?.end ?? after;
    add(i, end, dept?.hit ?? pool, !!dept);
    // 「清大資工和電機」後面的系沿用同一所學校
    while (dept) {
      const link = /^\s*[和跟與及、]\s*/.exec(text.slice(end));
      if (!link) break;
      const at = end + link[0].length;
      if (aliases.some(([a]) => text.startsWith(a, at))) break;
      const next = readDept(text, at, pool);
      if (!next) break;
      add(at, next.end, next.hit);
      end = next.end;
    }
    i = end;
  }
  return out;
}
