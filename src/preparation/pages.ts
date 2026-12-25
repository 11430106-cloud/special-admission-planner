import type { TextItem } from 'pdfjs-dist/types/src/display/api';
import type { Program } from '../types';

export interface Page {
  n: number;
  /** 照版面排的，表格看得出左右欄 */
  text: string;
  /** 照 PDF 裡的順序，表格同一格的字會連在一起 */
  raw: string;
}

/** 同一行的字由左到右排，隔多遠就空多少 */
export function layout(items: Pick<TextItem, 'str' | 'transform' | 'width' | 'height'>[]): string {
  const lines: { y: number; items: typeof items }[] = [];
  for (const i of items) {
    if (!i.str.trim()) continue;
    const y = i.transform[5];
    const line = lines.find((l) => Math.abs(l.y - y) < i.height / 2);
    if (line) line.items.push(i);
    else lines.push({ y, items: [i] });
  }
  return lines
    .sort((a, b) => b.y - a.y)
    .map((l) => {
      let end = 0;
      return l.items
        .sort((a, b) => a.transform[4] - b.transform[4])
        .map((i) => {
          const gap = Math.round((i.transform[4] - end) / (i.height / 2 || 1));
          end = i.transform[4] + i.width;
          return ' '.repeat(Math.min(Math.max(gap, 0), 30)) + i.str;
        })
        .join('');
    })
    .join('\n');
}

/** 比對時不看空白、標點和臺／台 */
const plain = (s: string) =>
  s
    .normalize('NFKC')
    .replace(/[^\p{L}\p{N}]/gu, '')
    .replace(/台/g, '臺');

const MAX_CHARS = 26_000;
/** 從第一頁開始放，放到字數上限 */
function fit(pages: Page[]): Page[] {
  let left = MAX_CHARS;
  return pages.filter((p) => (left -= p.text.length) >= 0);
}

/** 確認是這間學校這一屆的簡章，傳錯就說明原因 */
export function checkBrochure(pages: Page[], school: string, year: number) {
  const text = plain(pages.map((p) => p.raw).join(''));
  if (text.length < pages.length * 30) throw Error('這份PDF是圖片，讀不到文字');
  if (!text.includes(plain(school.replace(/\(.*\)$/, ''))) || !text.includes(`${year}學年度`))
    throw Error(`這份不是${school}${year}學年度的簡章`);
}

/** 報名資料和截止時間那幾頁會有的字 */
const COMMON = [
  /繳交|應繳|檢附/,
  /上傳/,
  /審查資料|備審/,
  /學歷|在學證明|成績單/,
  /月\d+日.{0,20}(止|前)|截止|期限/,
  /重要日程|日程表|報名日期|報名時間/,
];
/** 附錄的空白表格 */
const FORM = /切結書|委託書|推薦函|申請表|同意書|聲明書/;

/** 只挑要看的頁送去整理，整份太長也太貴 */
export function pickPages(pages: Page[], all: Program[]) {
  const depts = [...new Set(all.map((p) => plain(p.dept)))];
  const read = pages.map((page) => {
    const text = plain(page.raw);
    return { page, text, depts: depts.filter((d) => text.includes(d)).length };
  });
  // 共同規定寫在前面，後面多半是各系分則和附錄
  const common = read
    .filter(({ text, depts }) => {
      const hits = COMMON.filter((r) => r.test(text)).length;
      return !FORM.test(text.slice(0, 60)) && hits >= (depts > 3 ? 4 : 2);
    })
    .map(({ page }) => page);

  const dept = (p: Program): Page[] => {
    const name = plain(p.dept);
    const best = read
      .filter(({ text }) => text.includes(name))
      .map(({ page, text, depts }) => {
        let score = depts > 6 ? -3 : 0;
        if (text.slice(0, 220).includes(name)) score += 3;
        if (/(指定|審查|備審|書面)(審查)?資料/.test(text)) score += 2;
        if (/名額/.test(text)) score += 2;
        if (/資安|資通安全/.test(text) && p.security) score += 2;
        if (/願景/.test(text) && p.plan === '願景計畫') score += 2;
        return { n: page.n, score };
      })
      .sort((a, b) => b.score - a.score || a.n - b.n)
      .slice(0, 3);
    // 分則有時會跨到下一頁
    const near = new Set(best.flatMap(({ n }) => [n, n + 1]));
    return fit(pages.filter((page) => near.has(page.n)));
  };
  return { common: fit(common), dept };
}
