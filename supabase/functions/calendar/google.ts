import { UserError } from '../_shared/error.ts';

export const CALENDAR_SCOPES = [
  // 只能動這個網站自己建立的日曆，看不到其他行程
  'https://www.googleapis.com/auth/calendar.app.created',
  'https://www.googleapis.com/auth/calendar.calendarlist.readonly',
];

export function exchangeBody(v: any): Record<string, string> {
  for (const k of ['code', 'verifier', 'redirect'])
    if (typeof v[k] !== 'string' || !v[k] || v[k].length > 2000)
      throw new UserError('內容格式不對');
  return {
    grant_type: 'authorization_code',
    code: v.code,
    code_verifier: v.verifier,
    redirect_uri: v.redirect,
  };
}

export const refreshBody = (refreshToken: string) => ({
  grant_type: 'refresh_token',
  refresh_token: refreshToken,
});

/** 授權畫面上可以只勾一部分 */
export function readLink(r: any): { email: string; refreshToken: string } {
  const granted = String(r.scope ?? '').split(' ');
  if (!CALENDAR_SCOPES.every((s) => granted.includes(s)))
    throw new UserError('要勾選全部的日曆權限才能連結');
  if (!r.refresh_token) throw Error('沒有 refresh_token');
  // 直接從 Google 拿到的，不用再驗簽章
  const payload = r.id_token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
  return { email: JSON.parse(atob(payload)).email, refreshToken: r.refresh_token };
}
