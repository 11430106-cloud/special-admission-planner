import { describe, expect, it } from 'vitest';
import { CALENDAR_SCOPES, exchangeBody, readLink } from '../supabase/functions/calendar/google';

const idToken = `x.${Buffer.from(JSON.stringify({ email: 'a@example.com' })).toString('base64url')}.y`;
describe('連結 Google 日曆', () => {
  it('讀出帳號和授權', () => {
    expect(
      readLink({ scope: `openid ${CALENDAR_SCOPES.join(' ')}`, refresh_token: 'r', id_token: idToken }),
    ).toEqual({ email: 'a@example.com', refreshToken: 'r' });
  });
  it('只勾一部分權限不算連結', () => {
    expect(() =>
      readLink({ scope: `openid ${CALENDAR_SCOPES[0]}`, refresh_token: 'r', id_token: idToken }),
    ).toThrow('要勾選全部');
  });
  it('格式不對不送到 Google', () => {
    expect(() => exchangeBody({ code: 'c', verifier: '', redirect: 'x' })).toThrow('格式不對');
    expect(() => exchangeBody({ code: ['c'], verifier: 'v', redirect: 'x' })).toThrow('格式不對');
  });
});
