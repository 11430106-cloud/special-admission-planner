import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';
import { session as signUp } from '../tests/voice-server';

const API = 'http://127.0.0.1:54321';
const KEY = 'sb_publishable_ACJWlzQHlZjBrEguHvfOxg_3BJgxAaH';
const headers = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': '*' };

/** Google 和 calendar 函式都是假的，帳號和同步是本機 Supabase */
async function fakeGoogle(context: BrowserContext) {
  const g = {
    linked: false,
    calls: [] as any[],
    authorize: null as URLSearchParams | null,
    answer: 'code=the-code',
    down: false,
    calendars: [] as any[],
    events: new Map<string, any>(),
  };
  await context.route('https://accounts.google.com/**', (route) => {
    g.authorize = new URL(route.request().url()).searchParams;
    const back = `${g.authorize.get('redirect_uri')}?${g.answer}&state=${g.authorize.get('state')}`;
    return route.fulfill({ contentType: 'text/html', body: `<script>location.replace(${JSON.stringify(back)})</script>` });
  });
  await context.route('**/rest/v1/google_calendar**', (route) =>
    route.fulfill({ headers, json: g.linked ? [{ email: 'me@gmail.com' }] : [] }),
  );
  await context.route('**/functions/v1/calendar', (route) => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ headers });
    const body = route.request().postDataJSON();
    g.calls.push(body);
    if (body.action === 'token')
      return g.linked
        ? route.fulfill({ headers, json: { token: 't' } })
        : route.fulfill({ headers, status: 409, json: { error: 'Google 日曆的授權已經失效，請重新連結' } });
    g.linked = body.action === 'link';
    return route.fulfill({ headers, json: g.linked ? { email: 'me@gmail.com' } : {} });
  });
  await context.route('https://www.googleapis.com/calendar/v3/**', (route) => {
    const req = route.request();
    const method = req.method();
    if (method === 'OPTIONS') return route.fulfill({ headers });
    if (g.down) return route.fulfill({ headers, status: 404, body: '' });
    const path = new URL(req.url()).pathname.replace('/calendar/v3', '');
    const id = path.split('/events/')[1];
    if (path === '/users/me/calendarList') return route.fulfill({ headers, json: { items: g.calendars } });
    if (path === '/calendars') {
      g.calendars.push({ id: 'cal-1', ...req.postDataJSON() });
      return route.fulfill({ headers, json: { id: 'cal-1' } });
    }
    if (path === '/calendars/cal-1') return route.fulfill({ headers, json: g.calendars[0] });
    if (method === 'GET') return route.fulfill({ headers, json: { items: [...g.events.values()] } });
    if (method === 'DELETE') {
      g.events.delete(id);
      return route.fulfill({ headers, status: 204 });
    }
    const event = { ...req.postDataJSON(), id: id ?? `e${g.events.size}-${Math.random()}` };
    g.events.set(event.id, event);
    return route.fulfill({ headers, json: event });
  });
  return g;
}
async function open(context: BrowserContext, page: Page) {
  const api = createClient(API, KEY, { auth: { persistSession: false } });
  const session = await signUp(api);
  await context.addInitScript(
    ([s, id]) => {
      localStorage.getItem('sap_auth_116') ?? localStorage.setItem('sap_auth_116', s);
      localStorage.setItem('sap_setup_116', id);
    },
    [session, JSON.parse(session).user.id as string],
  );
  await page.goto('./');
  await addSchool(page, '臺大', 0);
}
async function addSchool(page: Page, query: string, nth: number) {
  await page.getByRole('searchbox', { name: '搜尋學校或系所' }).fill(query);
  await page.locator('[aria-label*="加入觀察清單"]').nth(nth).click();
}
const calendar = (page: Page) => page.getByRole('button', { name: '同步行事曆', exact: true }).click();
const schools = (g: Awaited<ReturnType<typeof fakeGoogle>>) =>
  new Set([...g.events.values()].map((e) => e.extendedProperties.private.pid)).size;

test('連結一次，之後加校系、移除校系，日曆自己更新', async ({ context, page }) => {
  const g = await fakeGoogle(context);
  await open(context, page);
  await calendar(page);
  await page.getByRole('button', { name: '連結 Google 日曆' }).click();
  await expect(page.getByText('已連結 Google 日曆')).toBeVisible();
  expect(new URL(page.url()).search).toBe('');
  expect(g.authorize!.get('access_type')).toBe('offline');
  expect(g.authorize!.get('login_hint')).toContain('@example.com');
  expect(g.calls[0]).toMatchObject({ action: 'link', code: 'the-code' });
  await expect.poll(() => schools(g), { timeout: 10_000 }).toBe(1);

  await addSchool(page, '清大', 0);
  await expect.poll(() => schools(g), { timeout: 10_000 }).toBe(2);
  expect(g.calendars).toHaveLength(1);

  // 內容沒變，重新整理不再連 Google
  const before = g.calls.length;
  await page.reload();
  await page.waitForTimeout(5000);
  expect(g.calls).toHaveLength(before);

  await page.getByRole('searchbox', { name: '搜尋學校或系所' }).fill('清大');
  await page.locator('[aria-label*="從觀察清單移除"]').first().click();
  await expect.poll(() => schools(g), { timeout: 10_000 }).toBe(1);

  await calendar(page);
  await expect(page.getByText('me@gmail.com')).toBeVisible();
  await page.getByRole('button', { name: '解除連結' }).click();
  await expect(page.getByRole('button', { name: '連結 Google 日曆' })).toBeVisible();
  expect(g.calls.at(-1)).toEqual({ action: 'unlink' });
  // 解除後日曆留著，不再更新
  await page.keyboard.press('Escape');
  await addSchool(page, '清大', 0);
  await page.waitForTimeout(4500);
  expect(schools(g)).toBe(1);
});

test('在 Google 按取消，還是登入的，可以再連', async ({ context, page }) => {
  const g = await fakeGoogle(context);
  g.answer = 'error=access_denied';
  await open(context, page);
  await calendar(page);
  await page.getByRole('button', { name: '連結 Google 日曆' }).click();
  await expect(page.getByText('沒有連結 Google 日曆')).toBeVisible();
  expect(g.calls).toEqual([]);
  await calendar(page);
  await expect(page.getByRole('button', { name: '連結 Google 日曆' })).toBeVisible();
});

test('Google 沒回應可以再試，授權失效就要重新連結', async ({ context, page }) => {
  const g = await fakeGoogle(context);
  g.linked = true;
  g.down = true;
  await open(context, page);
  await calendar(page);
  await expect(page.getByRole('alert')).toContainText('Google 日曆沒有回應', { timeout: 10_000 });
  g.down = false;
  await page.getByRole('button', { name: '再試一次' }).click();
  await expect.poll(() => schools(g)).toBe(1);
  await expect(page.getByRole('link', { name: '開啟 Google 日曆' })).toBeVisible();
  await page.keyboard.press('Escape');

  g.linked = false;
  await page.reload();
  await calendar(page);
  await expect(page.getByRole('button', { name: '連結 Google 日曆' })).toBeVisible();
});

test('別的網址帶來的 code 不會拿去連結', async ({ context, page }) => {
  const g = await fakeGoogle(context);
  await open(context, page);
  await page.goto('./?code=evil&state=evil');
  await page.waitForTimeout(2000);
  expect(g.calls).toEqual([]);
});
