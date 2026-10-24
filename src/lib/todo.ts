/** 待辦進度：0 = 未開始，1..4 = 已完成到第幾步 */
export const TODO_STEPS = ['報名', '繳費', '備審完成', '上傳資料'] as const;
export const TODO_MAX = TODO_STEPS.length;

/** 狀態按鈕上顯示的文字 */
export const todoLabel = (step: number) => (step <= 0 ? '未開始' : TODO_STEPS[step - 1]);

/** 往回可一次跳很多格；往前一次只能一格 */
export const canMoveTo = (from: number, to: number) => to !== from && to >= 0 && to <= TODO_MAX && to <= from + 1;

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
