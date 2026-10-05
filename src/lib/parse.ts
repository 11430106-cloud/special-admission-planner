import type { DateValue, Link, LinkCategory } from '../types';

const pad = (n: string) => n.padStart(2, '0');

/** 2026/12/05、115/12/05（民國）、12/06（沿用前一個日期的年份） */
function parseOneDate(s: string, fallbackYear?: number): string | null {
  let m = /^(\d{3,4})[/\-.](\d{1,2})[/\-.](\d{1,2})$/.exec(s);
  let y: number;
  if (m) y = Number(m[1]) < 1000 ? Number(m[1]) + 1911 : Number(m[1]);
  else {
    m = /^()(\d{1,2})[/.](\d{1,2})$/.exec(s);
    if (!m || !fallbackYear) return null;
    y = fallbackYear;
  }
  const [mo, d] = [Number(m[2]), Number(m[3])];
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
  return `${y}-${pad(m[2])}-${pad(m[3])}`;
}

export function parseDateField(raw: string): DateValue {
  const text = (raw ?? '').trim();
  const tentative = text.includes('★');
  // 「|各學系自訂」之類的附註不影響日期
  const s = text.replace(/★/g, '').replace(/[|｜].*$/, '').replace(/\s+/g, '');
  // 區間：~ ～ 或「-」（日期內部的 - 不會出現在年份後兩段之間，故以「日期-日期」判斷）
  // 多日：2026/12/05、12/06 → 取第一天到最後一天
  const parts = s.includes('~') || s.includes('～')
    ? s.split(/[~～]/)
    : s.includes('、')
      ? s.split('、')
      : /^\d{3,4}\/\d{1,2}\/\d{1,2}-\d{1,4}\//.test(s)
        ? s.split(/(?<=\/\d{1,2})-(?=\d)/)
        : [s];
  if (parts.length >= 1 && parts[0]) {
    const dates: string[] = [];
    let year: number | undefined;
    for (const part of parts) {
      const d = parseOneDate(part, year);
      if (!d) {
        dates.length = 0;
        break;
      }
      dates.push(d);
      year = Number(d.slice(0, 4));
    }
    if (dates.length && (parts.length <= 2 || s.includes('、'))) {
      const start = dates[0];
      const end = dates[dates.length - 1];
      if (end < start) return { kind: 'invalid', text };
      return { kind: 'date', start, end, tentative };
    }
  }
  if (/書面審查|不另舉辦|免面試|無考試/.test(s)) return { kind: 'announced', text };
  if (/未(公告|公布)/.test(s) || s === '') return { kind: 'pending', text: text || '未公告' };
  if (/已公告/.test(s)) return { kind: 'announced', text };
  if (/未招生/.test(s)) return { kind: 'not-offered', text };
  return { kind: 'invalid', text };
}

export function formatDateValue(v: DateValue): string {
  if (v.kind !== 'date') return v.text;
  const fmt = (iso: string) => iso.replace(/-/g, '/');
  const body = v.start === v.end ? fmt(v.start) : `${fmt(v.start)} ~ ${fmt(v.end)}`;
  return v.tentative ? `${body}（暫定）` : body;
}

export function sameDates(a: DateValue, b: DateValue): boolean {
  return a.kind === 'date' && b.kind === 'date' && a.start === b.start && a.end === b.end;
}

export function categorizeLink(label: string): LinkCategory {
  if (/簡章/.test(label)) return 'brochure';
  if (/報名|系統|查詢/.test(label)) return 'register';
  if (/招生|入學|選才|admission/i.test(label)) return 'admission';
  if (/系|學程|學院|學士班|介紹/.test(label)) return 'dept';
  return 'other';
}

const isHttp = (u: string) => /^https?:\/\//i.test(u);

/** 試算表「相關連結」：每行 `標籤 ( URL )` */
export function parseSheetLinks(raw: string): Link[] {
  const out: Link[] = [];
  for (const line of (raw ?? '').split(/\r?\n/)) {
    const m = /^(.*?)\s*\(\s*(https?:\/\/\S+?)\s*\)\s*$/.exec(line.trim());
    if (!m) continue;
    const label = m[1].trim() || '連結';
    out.push({ label, url: m[2], category: categorizeLink(label), source: 'sheet' });
  }
  return out;
}

export function makeLink(label: string, url: string, source: Link['source']): Link | null {
  url = url.trim();
  if (!isHttp(url)) return null;
  label = label.trim() || '連結';
  return { label, url, category: categorizeLink(label), source };
}

export function normalizeUrl(u: string): string {
  return u.trim().replace(/^http:/i, 'https:').replace(/\/+$/, '').toLowerCase();
}

export function mergeLinks(a: Link[], b: Link[]): Link[] {
  const seen = new Set(a.map((l) => normalizeUrl(l.url)));
  const out = [...a];
  for (const l of b) {
    const k = normalizeUrl(l.url);
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(l);
  }
  return out;
}

export function deptDisplayName(dept: string, plan: string): string {
  return plan === '資安外加' ? `${dept}資安外加` : dept;
}

export const deptGroupName = (dept: string, plan: string) => (plan === '資安外加' ? '資安外加' : dept);

export const isSecurityDept = (dept: string) => /資安|資訊安全|網路安全/.test(dept);

export function splitClusters(raw: string): string[] {
  const list = (raw ?? '')
    .split(/[、,，]/)
    .map((s) => s.trim())
    .filter(Boolean);
  return list.length ? list : ['未填學群'];
}

export function fnv1a32(s: string): number {
  let h = 0x811c9dc5;
  for (const ch of new TextEncoder().encode(s)) {
    h ^= ch;
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

export const token = (label: string) => fnv1a32(label).toString(36).padStart(7, '0').slice(0, 6);
export const programIdBase = (key: string) => fnv1a32(key).toString(36).padStart(7, '0');
