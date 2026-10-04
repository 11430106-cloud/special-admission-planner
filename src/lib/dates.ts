const DAY = 864e5;

/** ISO yyyy-mm-dd → 自 1970-01-01 起的日數 */
export function dayNum(iso: string): number {
  const [y, m, d] = iso.split('-').map(Number);
  return Date.UTC(y, m - 1, d) / DAY;
}

export function isoFromDay(n: number): string {
  return new Date(n * DAY).toISOString().slice(0, 10);
}

export function todayTaipei(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Taipei' }).format(now);
}

/** 0 = 週日 */
export const weekday = (n: number) => (n + 4) % 7;

export const shortDate = (iso: string) => {
  const [, m, d] = iso.split('-').map(Number);
  return `${m}/${d}`;
};

export const compact = (iso: string) => iso.replace(/-/g, '');
