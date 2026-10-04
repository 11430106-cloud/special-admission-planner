import * as cheerio from 'cheerio';
import { makeLink, parseDateField } from '../src/lib/parse';
import type { DateValue, Link, PhaseKey } from '../src/types';

export const MOE_URL = 'https://srecruit.moe.edu.tw/';

export interface MoeRecord {
  school: string;
  dept: string;
  plan: string;
  quotaText: string;
  phases: Partial<Record<PhaseKey, DateValue>>;
  phaseText: Partial<Record<PhaseKey, string>>;
  contact: string;
  links: Link[];
  note: string;
}

const PHASE_TAGS: Record<string, PhaseKey> = {
  簡章公告: 'announce',
  報名日期: 'register',
  考試日期: 'exam',
  放榜日期: 'result',
};

const clean = (s: string) => s.replace(/\s+/g, ' ').trim();

/** 以 <p> / <br> 斷行取純文字 */
function cellLines($: cheerio.CheerioAPI, el: cheerio.Cheerio<any>): string[] {
  const html = ($.html(el) ?? '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n');
  return cheerio
    .load(html)
    .text()
    .split('\n')
    .map(clean)
    .filter(Boolean);
}

export function parseMoeHtml(html: string): MoeRecord[] {
  const $ = cheerio.load(html);
  const rows = $('#school-table > tbody > tr').toArray();
  const out: MoeRecord[] = [];
  let school = '';
  let dept = '';
  for (let i = 0; i < rows.length; i++) {
    const tds = $(rows[i]).children('td');
    // 一個系所可有多個計畫：第一個計畫列 7 格（學校、系所 rowspan=3N），之後的計畫列 5 格
    let o: number;
    if (tds.length === 7 && Number(tds.first().attr('rowspan')) >= 3) {
      school = clean($(tds[0]).text()).replace(/^【.*?】\s*/, '');
      dept = clean($(tds[1]).text());
      o = 2;
    } else if (tds.length === 5 && tds.first().attr('rowspan') === '3' && school) {
      o = 0;
    } else continue;
    const plan = clean($(tds[o]).text());
    const quotaText = clean($(tds[o + 2]).text());

    const phases: MoeRecord['phases'] = {};
    const phaseText: MoeRecord['phaseText'] = {};
    for (const line of cellLines($, $(tds[o + 4]))) {
      const m = /^【(.+?)】\s*(.*)$/.exec(line);
      if (!m || !PHASE_TAGS[m[1]]) continue;
      const key = PHASE_TAGS[m[1]];
      phaseText[key] = m[2];
      const v = parseDateField(m[2]);
      // 教育部站上單日考試寫成 "2026/12/08 ~ 2026/12/08"，parseDateField 已會轉為 start===end
      phases[key] = v;
    }

    let contact = '';
    const links: Link[] = [];
    const second = rows[i + 1] ? $(rows[i + 1]).children('td') : null;
    if (second && second.length) {
      contact = cellLines($, $(second[0])).join('\n');
      $(second)
        .find('a[href]')
        .each((_, a) => {
          const l = makeLink(clean($(a).text()), $(a).attr('href') ?? '', 'moe');
          if (l) links.push(l);
        });
    }
    const third = rows[i + 2] ? $(rows[i + 2]).children('td') : null;
    const note = third && third.length === 1 ? cellLines($, $(third[0])).join('\n') : '';

    out.push({ school, dept, plan, quotaText, phases, phaseText, contact, links, note });
  }
  return out;
}

export async function fetchMoe(): Promise<MoeRecord[]> {
  const res = await fetchWithRetry(MOE_URL);
  const html = await res.text();
  const records = parseMoeHtml(html);
  if (records.length < 100) throw new Error(`教育部網站僅解析到 ${records.length} 筆，疑似格式變更`);
  return records;
}

export async function fetchWithRetry(url: string, tries = 3): Promise<Response> {
  let lastErr: unknown;
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetch(url, {
        signal: AbortSignal.timeout(60_000),
        headers: { 'user-agent': 'special-admission-gantt/1.0 (+github actions daily sync)' },
      });
      if (!res.ok) throw new Error(`HTTP ${res.status} ${url}`);
      return res;
    } catch (e) {
      lastErr = e;
      await new Promise((r) => setTimeout(r, 2000 * 2 ** i));
    }
  }
  throw lastErr;
}
