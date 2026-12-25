import { UserError } from '../_shared/error.ts';
import { admin, handle } from '../_shared/http.ts';
import { exchangeBody, readLink, refreshBody } from './google.ts';

const table = () => admin.from('google_calendar');

async function google(body: Record<string, string>) {
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    body: new URLSearchParams({
      ...body,
      client_id: Deno.env.get('GOOGLE_CLIENT_ID')!,
      client_secret: Deno.env.get('GOOGLE_CLIENT_SECRET')!,
    }),
    signal: AbortSignal.timeout(20_000),
  });
  return { status: res.status, body: await res.json() };
}

async function link(user: string, v: any) {
  const r = await google(exchangeBody(v));
  if (r.status !== 200) {
    console.error('calendar', r.status, r.body.error);
    throw new UserError('Google 日曆沒有連結成功，再試一次', 502);
  }
  const { email, refreshToken } = readLink(r.body);
  const { error } = await table().upsert({ user_id: user, email, refresh_token: refreshToken });
  if (error) throw error;
  return { email };
}

async function token(user: string) {
  const { data, error } = await table().select('refresh_token').eq('user_id', user).maybeSingle();
  if (error) throw error;
  if (!data) throw new UserError('還沒連結 Google 日曆', 409);
  const r = await google(refreshBody(data.refresh_token));
  // 使用者在 Google 那邊取消授權
  if (r.body.error === 'invalid_grant') {
    await table().delete().eq('user_id', user).eq('refresh_token', data.refresh_token);
    throw new UserError('Google 日曆的授權已經失效，請重新連結', 409);
  }
  if (r.status !== 200) throw Error(`${r.status} ${r.body.error}`);
  return { token: r.body.access_token };
}

async function unlink(user: string) {
  const { data, error } = await table().delete().eq('user_id', user).select('refresh_token').maybeSingle();
  if (error) throw error;
  if (data) {
    const res = await fetch('https://oauth2.googleapis.com/revoke', {
      method: 'POST',
      body: new URLSearchParams({ token: data.refresh_token }),
    });
    if (!res.ok) console.error('calendar revoke', res.status);
  }
  return {};
}

handle('calendar', async (req, user) => {
  const v = await req.json();
  if (v.action === 'link') return link(user, v);
  if (v.action === 'token') return token(user);
  if (v.action === 'unlink') return unlink(user);
  throw new UserError('內容格式不對');
});
