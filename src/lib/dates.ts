const DAY = 864e5;

/** ISO yyyy-mm-dd → 自 1970-01-01 起的日數 */
export function dayNum(iso: string): number {
  const [y, m, d] = iso.split('-').map(Number);
  return Date.UTC(y, m - 1, d) / DAY;
}

export function isoFromDay(n: number): string {
  return new Date(n * DAY).toISOString().slice(0, 10);
}

/** 全站時間一律以 UTC+8 計算 */
export const UTC8_MS = 8 * 3600e3;

const shifted = (d: Date) => new Date(d.getTime() + UTC8_MS);

export function todayTaipei(now = new Date()): string {
  return shifted(now).toISOString().slice(0, 10);
}

/** 2026/10/04 16:18（UTC+8） */
export function formatUtc8(iso: string | Date): string {
  const s = shifted(new Date(iso)).toISOString();
  return `${s.slice(0, 10).replace(/-/g, '/')} ${s.slice(11, 16)}`;
}

/** ISO 8601，帶 +08:00 位移，例：2026-10-04T16:18:00+08:00 */
export function isoUtc8(d = new Date()): string {
  return shifted(d).toISOString().slice(0, 19) + '+08:00';
}

/** 0 = 週日 */
export const weekday = (n: number) => (n + 4) % 7;

export const shortDate = (iso: string) => {
  const [, m, d] = iso.split('-').map(Number);
  return `${m}/${d}`;
};

export const compact = (iso: string) => iso.replace(/-/g, '');

export function isCalendarDate(value:string):boolean{try{return /^\d{4}-\d{2}-\d{2}$/.test(value)&&new Date(`${value}T00:00:00Z`).toISOString().slice(0,10)===value;}catch{return false;}}
