import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { act, item, says } from '../tests/voice-actions';
import { fakeFunctions, session as signUp } from '../tests/voice-server';

const API = 'http://127.0.0.1:54321';
const KEY = 'sb_publishable_ACJWlzQHlZjBrEguHvfOxg_3BJgxAaH';

let api: SupabaseClient;
let session: string;

// 每項測試用新帳號；GitHub 登入換成直接放入 session
test.beforeEach(async () => {
  api = createClient(API, KEY, { auth: { persistSession: false } });
  session = await signUp(api);
});

async function open(page: Page) {
  await page.goto('./');
  await expect(
    page.getByRole('button', { name: '我的申請', exact: true }),
  ).toBeVisible();
}
/** 直接進主頁 */
const skipSetup = (context: BrowserContext) =>
  context.addInitScript(
    (id) => localStorage.setItem('sap_setup_116', id),
    JSON.parse(session).user.id as string,
  );
async function device(browser: Browser, signedIn = true, setup = false) {
  const context = await browser.newContext();
  if (signedIn)
    await context.addInitScript(
      (s) => localStorage.getItem('sap_auth_116') ?? localStorage.setItem('sap_auth_116', s),
      session,
    );
  if (!setup) await skipSetup(context);
  const page = await context.newPage();
  if (!setup) await open(page);
  else await page.goto('./');
  return { context, page };
}
/** 等 Realtime 訂閱完成，之後的更新才是推播來的 */
async function live(browser: Browser) {
  const context = await browser.newContext();
  await context.addInitScript(
    (s) => localStorage.setItem('sap_auth_116', s),
    session,
  );
  await skipSetup(context);
  const page = await context.newPage();
  const subscribed = new Promise<void>((resolve) =>
    page.on('websocket', (ws) =>
      ws.on('framereceived', ({ payload }) => {
        if (String(payload).includes('Subscribed to PostgreSQL')) resolve();
      }),
    ),
  );
  await open(page);
  await subscribed;
  return { context, page };
}
async function importList(page: Page, code: string) {
  await page.getByRole('button', { name: '設定', exact: true }).click();
  await page.getByPlaceholder('貼上舊版設定連結或設定字串').fill(code);
  page.once('dialog', (d) => d.accept());
  await page.getByRole('button', { name: '匯入', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
}
const list = (page: Page): Promise<string[]> =>
  page.evaluate(
    () =>
      JSON.parse(localStorage.getItem('sap_profile_v3_116')!).settings.watchlist,
  );
const cloud = async () =>
  (await api.from('profiles').select('data, revision').maybeSingle()).data;
const cloudList = async () => (await cloud())?.data.settings.watchlist;

test('一台修改，另一台 5 秒內跟上，之後不再重送', async ({ browser }) => {
  const a = await live(browser);
  const b = await live(browser);
  const started = Date.now();
  await importList(a.page, 'f:10ldb84,1yft1ip');
  await expect
    .poll(() => list(b.page), { timeout: 5000, intervals: [50] })
    .toEqual(['10ldb84', '1yft1ip']);
  console.log(`跨裝置更新 ${Date.now() - started} ms`);
  await importList(b.page, 'f:10ldb84');
  await expect
    .poll(() => list(a.page), { timeout: 5000 })
    .toEqual(['10ldb84']);
  const { revision } = (await cloud())!;
  await a.page.waitForTimeout(3000);
  expect((await cloud())!.revision).toBe(revision);
});

for (const keep of ['用雲端', '用這台'])
  test(`離線時兩邊都改，${keep}，另一份下載成備份`, async ({ browser }) => {
    const a = await device(browser);
    await importList(a.page, 'f:10ldb84,1yft1ip');
    await expect.poll(cloudList).toHaveLength(2);
    const b = await device(browser);
    await expect.poll(() => list(b.page)).toHaveLength(2);

    await b.context.setOffline(true);
    await importList(b.page, 'f:0zsmbmx');
    await importList(a.page, 'f:1yft1ip');
    await expect.poll(cloudList).toEqual(['1yft1ip']);
    expect(await list(b.page)).toEqual(['0zsmbmx']);
    await b.context.setOffline(false);

    const download = b.page.waitForEvent('download');
    await b.page.getByRole('button', { name: new RegExp(keep) }).click();
    const path = await (await download).path();
    const [kept, saved] =
      keep === '用雲端' ? ['1yft1ip', '0zsmbmx'] : ['0zsmbmx', '1yft1ip'];
    expect(
      JSON.parse(readFileSync(path, 'utf8')).profile.settings.watchlist,
    ).toEqual([saved]);
    await expect.poll(() => list(b.page)).toEqual([kept]);
    await expect.poll(cloudList).toEqual([kept]);
    await expect.poll(() => list(a.page)).toEqual([kept]);
    await expect(b.page.getByRole('dialog')).toHaveCount(0);
  });

test('只有一邊離線修改，連線後自動補上', async ({ browser }) => {
  const a = await device(browser);
  await importList(a.page, 'f:10ldb84');
  await expect.poll(cloudList).toHaveLength(1);
  await a.context.setOffline(true);
  await importList(a.page, 'f:10ldb84,0zsmbmx');
  await a.context.setOffline(false);
  await expect.poll(cloudList).toHaveLength(2);
});

test('存到雲端失敗會自己再試', async ({ browser }) => {
  const a = await device(browser);
  let failed = 0;
  await a.context.route('**/rpc/save_profile', (route) =>
    route.request().method() === 'POST' && failed++ < 2
      ? route.abort('connectionreset')
      : route.fallback(),
  );
  await importList(a.page, 'f:10ldb84');
  await expect.poll(cloudList, { timeout: 8000 }).toEqual(['10ldb84']);
  expect(failed).toBe(3);
});

test('存到一半斷網，連回來會重新存', async ({ browser }) => {
  const a = await device(browser);
  let stuck = false;
  await a.context.route('**/rpc/save_profile', (route) => {
    if (stuck || route.request().method() !== 'POST') return route.fallback();
    // 不回應，像斷網時掛著的連線
    stuck = true;
  });
  await importList(a.page, 'f:10ldb84');
  await expect.poll(() => stuck).toBe(true);
  await a.context.setOffline(true);
  await a.context.setOffline(false);
  await expect.poll(cloudList).toEqual(['10ldb84']);
});

test('同一瀏覽器的兩個分頁輪流修改', async ({ browser }) => {
  const a = await device(browser);
  await importList(a.page, 'f:10ldb84');
  await expect.poll(cloudList).toHaveLength(1);
  const second = await a.context.newPage();
  await open(second);
  await importList(a.page, 'f:1yft1ip');
  await expect
    .poll(() => list(second))
    .toEqual(['1yft1ip']);
  await second.waitForTimeout(1000);
  await importList(second, 'f:1yft1ip,0zsmbmx');
  await expect.poll(cloudList).toEqual(['1yft1ip', '0zsmbmx']);
});

test('登出後留著本機資料，不再同步', async ({ browser }) => {
  const a = await device(browser);
  await importList(a.page, 'f:10ldb84');
  await expect.poll(cloudList).toHaveLength(1);
  await a.page.getByRole('button', { name: '設定', exact: true }).click();
  await a.page.getByRole('button', { name: '登出', exact: true }).click();
  await expect(
    a.page.getByRole('button', { name: '使用 GitHub 登入' }),
  ).toBeVisible();
  await a.page.getByRole('button', { name: '關閉', exact: true }).click();
  await importList(a.page, 'f:10ldb84,1yft1ip');
  await a.page.waitForTimeout(2000);
  expect(await cloudList()).toHaveLength(1);
  expect(await list(a.page)).toHaveLength(2);
});

test('同一瀏覽器換成新帳號，兩邊都是空的就不問要留哪一份', async ({ browser }) => {
  const context = await browser.newContext();
  await context.addInitScript((s) => {
    if (localStorage.getItem('sap_auth_116')) return;
    localStorage.setItem('sap_auth_116', s);
    localStorage.setItem('sap_sync_116', JSON.stringify({ userId: 'someone-else', revision: 3, digest: 'x' }));
  }, session);
  await skipSetup(context);
  const page = await context.newPage();
  await open(page);
  await expect.poll(() => page.evaluate(() => localStorage.getItem('sap_sync_116'))).toBeNull();
  await importList(page, 'f:10ldb84');
  await expect.poll(cloudList).toEqual(['10ldb84']);
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('沒登入過就不連 Supabase', async ({ browser }) => {
  const { context, page } = await device(browser, false);
  const hits: string[] = [];
  context.on('request', (r) => {
    if (r.url().startsWith(API)) hits.push(r.url());
  });
  await page.reload();
  await importList(page, 'f:10ldb84');
  await page.waitForTimeout(1500);
  expect(hits).toEqual([]);
});

test('Google 登入帶回憑證後交給 Supabase，網址不留憑證，state 不對就不理', async ({ browser }) => {
  const { context, page } = await device(browser, false);
  let asked!: URLSearchParams;
  await context.route('https://accounts.google.com/**', (route) => {
    asked = new URL(route.request().url()).searchParams;
    return route.fulfill({ status: 302, headers: { location: `${asked.get('redirect_uri')}#state=${asked.get('state')}&id_token=from-google` } });
  });
  const sent: { id_token: string; nonce: string }[] = [];
  await context.route(`${API}/auth/v1/token?grant_type=id_token`, (route) => {
    sent.push(route.request().postDataJSON());
    return route.fulfill({ json: JSON.parse(session) });
  });
  await page.goto('./#state=other&id_token=not-mine');
  await page.waitForTimeout(500);
  expect(sent).toEqual([]);
  await page.getByRole('button', { name: '使用 Google 登入' }).click();
  await expect.poll(() => sent.length).toBe(1);
  expect(sent[0].id_token).toBe('from-google');
  expect(asked.get('nonce')).toBe(createHash('sha256').update(sent[0].nonce).digest('hex'));
  await expect(page.getByRole('button', { name: '使用 Google 登入' })).toHaveCount(0);
  expect(page.url()).not.toContain('id_token');
});

test('Google 登入按取消，回來還能再登入', async ({ browser }) => {
  const { context, page } = await device(browser, false);
  await context.route('https://accounts.google.com/**', (route) => {
    const q = new URL(route.request().url()).searchParams;
    return route.fulfill({ status: 302, headers: { location: `${q.get('redirect_uri')}#state=${q.get('state')}&error=access_denied` } });
  });
  await page.getByRole('button', { name: '使用 Google 登入' }).click();
  await expect(page.getByText('沒有登入')).toBeVisible();
  await expect(page.getByRole('button', { name: '使用 Google 登入' })).toBeVisible();
});

test('GitHub 登入按鈕的回呼指向本機 Supabase', async ({ browser }) => {
  const { context, page } = await device(browser, false);
  let target = '';
  await context.route(`${API}/auth/v1/authorize**`, async (route) => {
    const r = await route.fetch({ maxRedirects: 0 });
    target = r.headers().location;
    await route.fulfill({ body: '' });
  });
  await page.getByRole('button', { name: '使用 GitHub 登入' }).click();
  await expect.poll(() => target).toContain('https://github.com/login/oauth/authorize');
  expect(new URL(target).searchParams.get('redirect_uri')).toBe(
    `${API}/auth/v1/callback`,
  );
});

test('雲端復原：另一台也能換回前一版，再按一次換回來', async ({ browser }) => {
  const a = await device(browser);
  await importList(a.page, 'f:10ldb84');
  await expect.poll(cloudList).toEqual(['10ldb84']);
  await importList(a.page, 'f:10ldb84,1yft1ip');
  await expect.poll(cloudList).toHaveLength(2);
  const b = await device(browser);
  await expect.poll(() => list(b.page)).toHaveLength(2);

  const undo = async (page: Page) => {
    await page.getByRole('button', { name: '設定', exact: true }).click();
    await page.getByRole('button', { name: '復原到前一版' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
  };
  await undo(b.page);
  await expect.poll(cloudList).toEqual(['10ldb84']);
  await expect.poll(() => list(a.page)).toEqual(['10ldb84']);
  await undo(a.page);
  await expect.poll(cloudList).toEqual(['10ldb84', '1yft1ip']);
});

test('第一次上傳沒有前一版可以復原', async ({ browser }) => {
  const a = await device(browser);
  await importList(a.page, 'f:10ldb84');
  await expect.poll(cloudList).toHaveLength(1);
  await a.page.getByRole('button', { name: '設定', exact: true }).click();
  await a.page.getByRole('button', { name: '復原到前一版' }).click();
  await expect(a.page.getByRole('alert')).toHaveText('沒有前一版');
  expect(await list(a.page)).toEqual(['10ldb84']);
});

test('用講的更新會同步到另一台，復原也會', async ({ browser }) => {
  const a = await device(browser);
  await importList(a.page, 'f:0zsmbmx');
  await expect.poll(cloudList).toHaveLength(1);
  const b = await live(browser);
  await expect.poll(() => list(b.page)).toHaveLength(1);
  await fakeFunctions(a.context, { 幫我加清大物光: says(act({ heard: '清大物光', action: 'watch' })) });
  await a.page.getByRole('textbox', { name: '像聊天一樣' }).fill('幫我加清大物光');
  await a.page.getByRole('button', { name: '送出' }).click();
  await a.page.getByRole('button', { name: '確認', exact: true }).click();
  await expect.poll(() => list(b.page), { timeout: 5000 }).toEqual(['0zsmbmx', '1yft1ip']);
  await a.page.getByRole('button', { name: '復原', exact: true }).click();
  await expect.poll(() => list(b.page), { timeout: 5000 }).toEqual(['0zsmbmx']);
});

test('新帳號先到首次設定，講完確認後另一台直接看到主頁和同一份清單', async ({ browser }) => {
  const a = await device(browser, true, true);
  const said = '我想報清大物光跟陽明交大資工，自傳寫好了';
  await fakeFunctions(
    a.context,
    {
      [said]: says(
        act({ heard: '清大物光', action: 'watch' }),
        act({ heard: '陽明交大資工', action: 'watch' }),
        item('', '自傳', 'ready', { all: true }),
      ),
    },
    said,
  );
  const mic = a.page.getByRole('button', { name: '開始錄音' });
  await expect(a.page.getByText('自然說明，就像聊天一樣')).toBeVisible();
  await expect(a.page.locator('.topbar')).toHaveCount(0);
  await mic.click();
  await a.page.getByRole('button', { name: '停止錄音' }).click();
  await a.page.getByRole('button', { name: '送出' }).click();
  await a.page.getByRole('button', { name: '確認', exact: true }).click();
  await expect(a.page.locator('.topbar')).toBeVisible();
  await expect.poll(cloudList).toEqual(['1yft1ip', '0zsmbmx']);

  const b = await device(browser, true, true);
  await expect(b.page.locator('.topbar')).toBeVisible();
  await expect.poll(() => list(b.page)).toEqual(['1yft1ip', '0zsmbmx']);
  await expect(b.page.locator('.voice-setup')).toHaveCount(0);
});

test('首次設定可以跳過，重新整理不會再出現', async ({ browser }) => {
  const a = await device(browser, true, true);
  await a.page.getByRole('button', { name: '跳過' }).click();
  await expect(a.page.locator('.voice-bar')).toBeVisible();
  await a.page.reload();
  await expect(a.page.locator('.voice-bar textarea')).toBeVisible();
  await a.page.waitForTimeout(1500);
  await expect(a.page.locator('.voice-setup')).toHaveCount(0);
});

test('這台已經有資料的人登入，不會被帶去首次設定', async ({ browser }) => {
  const a = await device(browser, false, true);
  await importList(a.page, 'f:10ldb84');
  await a.page.evaluate((s) => localStorage.setItem('sap_auth_116', s), session);
  await a.page.reload();
  await expect.poll(cloudList).toEqual(['10ldb84']);
  await expect(a.page.locator('.voice-setup')).toHaveCount(0);
});
