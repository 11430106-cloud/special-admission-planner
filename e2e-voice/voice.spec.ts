import { expect, test, type Page } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';
import { emptyProfile } from '../src/state/profile';
import { act, item, says, step } from '../tests/voice-actions';
import { fakeFunctions, session } from '../tests/voice-server';

const KEY = 'sap_profile_v3_116';
const KEY_LOCAL = 'sb_publishable_ACJWlzQHlZjBrEguHvfOxg_3BJgxAaH';
const 清大物光 = '1yft1ip';
const 清大資工 = '1qwop6g';
const 陽交資工 = '0zsmbmx';
const 陽交電機 = '064dhsy';

const profile = (page: Page) =>
  page.evaluate((k) => JSON.parse(localStorage.getItem(k)!), KEY);

const 物光報名 = '清大物光報名好了';
const 三校 = '清大物光報名好了，陽明交大的備審還在寫，成大電機報名好了';
const 講錯 = '不是清大物光，是清大資工';
const 很多 = '清大物光報名好了，陽明交大的備審還在寫，幫我加清大資工，成大電機報名好了，清大物光自傳備註第二段要重寫，補上科展的過程';
const 錄音 = '清大物光報名好了，陽明交大的自傳還在寫，幫我加清大';
const 自傳寫好 = '自傳寫好了';
const ANSWERS = {
  [自傳寫好]: says(item('', '自傳', 'ready', { all: true })),
  [物光報名]: says(step('清大物光', ['報名'])),
  [三校]: says(step('清大物光', ['報名']), item('陽明交大', '備審資料', 'preparing'), step('成大電機', ['報名'])),
  [講錯]: says(step('清大資工', ['報名'], { replaces: 'e1' })),
  [很多]: says(
    step('清大物光', ['報名']),
    item('陽明交大', '備審資料', 'preparing'),
    act({ heard: '清大資工', action: 'watch' }),
    step('成大電機', ['報名']),
    act({ heard: '清大物光', action: 'addNote', item: '自傳', note: '第二段要重寫，補上科展的過程' }),
  ),
  [錄音]: says(step('清大物光', ['報名']), act({ heard: '清大藝術與設計', action: 'watch' })),
};
let asked: Awaited<ReturnType<typeof fakeFunctions>>;

const settings = async (page: Page) => (await profile(page)).settings;

/** 日期固定在清大、陽明交大報名期間 */
async function open(page: Page, watchlist: string[], setup = false) {
  await page.clock.install({ time: new Date('2026-10-10T10:00:00+08:00') });
  const auth = await session(
    createClient('http://127.0.0.1:54321', KEY_LOCAL, { auth: { persistSession: false } }),
  );
  asked = await fakeFunctions(page, ANSWERS, 錄音);
  const p = emptyProfile();
  p.settings.watchlist = watchlist;
  p.settings.clashDaily = false;
  await page.addInitScript(
    ([auth, id, key, profile]) => {
      if (localStorage.getItem('sap_auth_116')) return;
      localStorage.setItem('sap_auth_116', auth);
      if (id) localStorage.setItem('sap_setup_116', id);
      localStorage.setItem(key, profile);
    },
    [auth, setup ? '' : JSON.parse(auth).user.id, KEY, JSON.stringify(p)] as const,
  );
  await page.goto('./');
  await expect(page.locator(setup ? '.voice-setup' : '.voice-bar textarea')).toBeVisible();
}
async function say(page: Page, text: string, where = '.voice-bar') {
  await page.locator(`${where} textarea`).fill(text);
  await page.locator(where).getByRole('button', { name: '送出' }).click();
}
/** 錄完先放在訊息框，按送出才整理 */
async function sendRecorded(page: Page, where = '.voice-bar') {
  await expect(page.locator(`${where} textarea`)).toHaveValue(錄音, { timeout: 9000 });
  await expect(sheet(page)).toHaveCount(0);
  await page.locator(where).getByRole('button', { name: '送出' }).click();
}
const sheet = (page: Page) => page.getByRole('dialog', { name: '確認修改' });
const confirm = (page: Page) => sheet(page).getByRole('button', { name: '確認', exact: true });

test('錄音、核對、確認、復原', async ({ page }) => {
  await open(page, [清大物光, 陽交資工]);
  await page.getByRole('button', { name: '開始錄音' }).click();
  await expect(page.getByRole('button', { name: '停止錄音' })).toBeVisible();
  await page.clock.runFor(3000);
  await expect(page.getByRole('timer')).toHaveText('0:03');
  await page.getByRole('button', { name: '停止錄音' }).click();
  await sendRecorded(page);
  await expect(sheet(page)).toBeVisible();
  // 沒按確認前不能動到資料
  expect((await settings(page)).todo).toEqual({});

  await expect(confirm(page)).toBeDisabled();
  await sheet(page).getByRole('combobox').selectOption({ index: 1 });
  await confirm(page).click();
  await expect(sheet(page)).toHaveCount(0);
  expect((await settings(page)).todo).toEqual({ [清大物光]: 1 });
  expect((await settings(page)).watchlist).toHaveLength(3);

  const clash = page.getByRole('dialog');
  if (await clash.count()) await clash.getByRole('button', { name: '關閉' }).click();
  await page.getByRole('button', { name: '復原', exact: true }).click();
  await expect.poll(async () => (await settings(page)).todo).toEqual({});
  expect((await settings(page)).watchlist).toEqual([清大物光, 陽交資工]);
});

test('滿 2 分鐘自動停；取消錄音不會跳核對', async ({ page }) => {
  // 讀不到音量的瀏覽器不會自己停，只剩時間上限
  await page.addInitScript(() => {
    AudioContext.prototype.createMediaStreamSource = () => {
      throw new DOMException('', 'NotSupportedError');
    };
  });
  await open(page, [清大物光]);
  await page.getByRole('button', { name: '開始錄音' }).click();
  await expect(page.getByRole('timer')).toBeVisible();
  await page.clock.runFor(120_000);
  await expect(page.locator('.voice-bar textarea')).toHaveValue(錄音);

  await page.getByRole('button', { name: '開始錄音' }).click();
  const before = asked.length;
  await page.getByRole('button', { name: '取消錄音' }).click();
  await page.waitForTimeout(1500);
  expect(asked).toHaveLength(before);
  await expect(page.getByRole('button', { name: '開始錄音' })).toBeEnabled();
  await expect(sheet(page)).toHaveCount(0);
});

/** 假的麥克風：預設那支沒聲音；sounds 是另一支有聲音的時段（秒） */
const fakeMics = (page: Page, sounds: [number, number][]) =>
  page.addInitScript((sounds) => {
    const devices = navigator.mediaDevices;
    devices.enumerateDevices = async () =>
      ['空的', '好的'].map((deviceId) => ({ kind: 'audioinput', deviceId }) as MediaDeviceInfo);
    devices.getUserMedia = async (c) => {
      const ctx = new AudioContext();
      const out = ctx.createMediaStreamDestination();
      const gain = new GainNode(ctx, { gain: 0 });
      const tone = new OscillatorNode(ctx);
      tone.connect(gain).connect(out);
      tone.start();
      const good = (c!.audio as MediaTrackConstraints).deviceId;
      if (good && sounds.length) {
        gain.gain.value = 0.001;
        for (const [from, to] of sounds) {
          gain.gain.setValueAtTime(0.3, ctx.currentTime + from);
          gain.gain.setValueAtTime(0.001, ctx.currentTime + to);
        }
      }
      const track = out.stream.getAudioTracks()[0];
      track.getSettings = () => ({ deviceId: good ? '好的' : '空的' });
      return out.stream;
    };
  }, sounds);

test('錄音選到沒聲音的麥克風會換一支，邊講邊出現文字，停 5 秒自己停', async ({ page }, info) => {
  await fakeMics(page, [[0.5, 3], [4.5, 5.5]]);
  await open(page, [清大物光]);
  // 第一句停頓後才會送第二句
  let first = 0;
  await page.route('**/functions/v1/live', (route) => {
    if (route.request().method() !== 'POST') return route.fallback();
    first ||= Date.now();
    return route.fulfill({
      headers: { 'Access-Control-Allow-Origin': '*' },
      json: { text: Date.now() - first < 3000 ? '清大物光報名好了，' : '幫我加清大' },
    });
  });
  await page.getByRole('button', { name: '開始錄音' }).click();
  await expect(page.locator('.voice-live')).toHaveText('清大物光報名好了，', { timeout: 9000 });
  await expect(page.locator('.voice-live')).toHaveText('清大物光報名好了，幫我加清大', { timeout: 9000 });
  await page.screenshot({ path: `.verification-tmp/voice-shots/${info.project.name}-邊講邊轉.png` });
  await expect(page.getByRole('button', { name: '停止錄音' })).toBeVisible();
  await sendRecorded(page);
  await expect(sheet(page)).toBeVisible();
  expect(asked.at(-1)!.text).toBe(錄音);
  await expect(page.locator('.voice-live')).toHaveCount(0);
});

test('錄音後可以打字改、接著再錄，改好的才送出', async ({ page }, info) => {
  await open(page, [清大物光]);
  const box = page.locator('.voice-bar textarea');
  const record = async () => {
    await page.getByRole('button', { name: '開始錄音' }).click();
    await page.getByRole('button', { name: '停止錄音' }).click();
  };
  await record();
  await expect(box).toHaveValue(錄音);
  await expect(box).toBeFocused();
  await page.screenshot({ path: `.verification-tmp/voice-shots/${info.project.name}-錄完可以改.png` });
  expect(asked).toEqual([]);

  await box.fill('先打的字，');
  await record();
  await expect(box).toHaveValue(`先打的字，${錄音}`);
  await page.getByRole('button', { name: '開始錄音' }).click();
  await page.getByRole('button', { name: '取消錄音' }).click();
  await expect(box).toHaveValue(`先打的字，${錄音}`);

  await box.fill(物光報名);
  await page.locator('.voice-bar').getByRole('button', { name: '送出' }).click();
  await expect(sheet(page)).toBeVisible();
  expect(asked.map((a) => a.text)).toEqual([物光報名]);
  // 修正還沒送出前不能確認
  await expect(confirm(page)).toBeEnabled();
  await sheet(page).locator('textarea').fill('還有');
  await expect(confirm(page)).toBeDisabled();
});

for (const [name, reply] of [
  ['沒聽出來', { status: 200, json: { text: '' } }],
  ['連不上', { status: 502, json: { error: '現在連不上，請再試一次' } }],
] as const)
  test(`錄音停止後重聽${name}，用邊講邊出現的文字`, async ({ page }) => {
    await fakeMics(page, [[0.5, 3]]);
    await open(page, [清大物光]);
    await page.route('**/functions/v1/transcribe', (route) =>
      route.request().method() === 'POST'
        ? route.fulfill({ headers: { 'Access-Control-Allow-Origin': '*' }, ...reply })
        : route.fallback(),
    );
    await page.getByRole('button', { name: '開始錄音' }).click();
    await expect(page.locator('.voice-live')).toHaveText(錄音, { timeout: 9000 });
    await page.getByRole('button', { name: '停止錄音' }).click();
    await expect(page.locator('.voice-bar textarea')).toHaveValue(錄音);
    await expect(page.getByRole('alert')).toHaveCount(0);
  });

test('錄音完全沒聲音時會說麥克風沒有聲音', async ({ page }) => {
  await fakeMics(page, []);
  await open(page, [清大物光]);
  await page.getByRole('button', { name: '開始錄音' }).click();
  await expect(page.getByRole('alert')).toHaveText('麥克風沒有聲音，換一支再試', { timeout: 9000 });
  await expect(page.getByRole('button', { name: '開始錄音' })).toBeVisible();
  expect(asked).toEqual([]);
});

test('錄音到一半拔掉麥克風，用已經錄到的整理', async ({ page }) => {
  await page.addInitScript(() => {
    const get = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    const tracks: MediaStreamTrack[] = [];
    navigator.mediaDevices.getUserMedia = async (c) => {
      const stream = await get(c);
      tracks.push(...stream.getTracks());
      return stream;
    };
    Object.assign(window, {
      unplug: () =>
        tracks.forEach((t) => {
          t.stop();
          t.dispatchEvent(new Event('ended'));
        }),
    });
  });
  await open(page, [清大物光]);
  await page.getByRole('button', { name: '開始錄音' }).click();
  await expect(page.getByRole('timer')).toBeVisible();
  await page.waitForTimeout(1000);
  await page.evaluate(() => (window as unknown as { unplug: () => void }).unplug());
  await sendRecorded(page);
  await expect(sheet(page)).toBeVisible();
});

test('不能錄音時改用打字', async ({ page }) => {
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = () =>
      Promise.reject(new DOMException('', 'NotAllowedError'));
  });
  await open(page, [清大物光]);
  await page.getByRole('button', { name: '開始錄音' }).click();
  await expect(page.locator('.voice-bar textarea')).toBeFocused();
  await say(page, '清大物光報名好了');
  await expect(sheet(page).getByText('未開始 → 報名')).toBeVisible();
});

test('逐項勾選、選校系、再講一次修正', async ({ page }) => {
  await open(page, [清大物光, 陽交資工, 陽交電機]);
  await say(page, 三校);
  const rows = sheet(page).locator('.review-list ul li');
  await expect(rows).toHaveCount(3);
  await expect(rows.nth(2)).toContainText('報名還沒開始');
  await expect(rows.nth(2).getByRole('checkbox')).toBeDisabled();
  await expect(confirm(page)).toBeDisabled();

  await sheet(page).getByRole('combobox').selectOption(陽交電機);
  await expect(confirm(page)).toBeEnabled();
  await say(page, 講錯, '.modal-foot');
  await expect(sheet(page).getByRole('combobox')).toHaveCount(0);
  expect(asked.at(-1)!.pending[0].text).toContain('物理學系光電物理組');
  await expect(sheet(page).locator('.review-list > li').first()).toContainText('清大資工');
  await expect(sheet(page).locator('.g-row.changed')).toHaveCount(2);

  await rows.nth(0).getByRole('checkbox').uncheck();
  await expect(sheet(page).locator('.g-row.changed')).toHaveCount(1);
  await confirm(page).click();
  await expect(sheet(page)).toHaveCount(0);
  const p = await profile(page);
  expect(p.settings.todo).toEqual({});
  expect(p.settings.watchlist).not.toContain(清大資工);
  expect(Object.values(p.preparation.applications[`116:${陽交電機}`])).toMatchObject([
    { title: '備審資料', status: 'preparing' },
  ]);
});

test('設定裡復原，一次只退一步', async ({ page }) => {
  await open(page, [清大物光]);
  const undo = async () => {
    const gear = page.getByRole('button', { name: '設定', exact: true });
    if (await gear.isVisible()) await gear.click();
    else {
      await page.getByRole('button', { name: '更多' }).click();
      await page.getByRole('menuitem', { name: '設定' }).click();
    }
    await page.getByRole('button', { name: '復原到前一版' }).click();
  };
  await say(page, '清大物光報名好了');
  await confirm(page).click();
  await expect.poll(async () => (await settings(page)).todo).toEqual({ [清大物光]: 1 });
  await undo();
  await expect.poll(async () => (await settings(page)).todo).toEqual({});

  await say(page, '清大物光報名好了');
  await confirm(page).click();
  await expect(sheet(page)).toHaveCount(0);
  await page.getByRole('button', { name: /從觀察清單移除/ }).first().click();
  await expect.poll(async () => (await settings(page)).watchlist).toEqual([]);
  // 等移除的那次也同步上去，復原只換回那一次
  await page.waitForTimeout(1500);
  await undo();
  await expect.poll(async () => (await settings(page)).watchlist).toEqual([清大物光]);
});

test('聽不懂時留在原畫面', async ({ page }) => {
  await open(page, [清大物光]);
  await say(page, '今天天氣不錯');
  await expect(page.getByRole('alert')).toContainText('這裡用來更新進度');
  await expect(sheet(page)).toHaveCount(0);
});

test('不能更新的句子說清楚原因，可以到待辦清單和說明', async ({ page }) => {
  await open(page, [清大物光]);
  await say(page, '今天天氣不錯');
  await page.getByRole('alert').getByRole('button', { name: '待辦清單' }).click();
  await expect(page.getByRole('heading', { name: '待辦清單' })).toBeVisible();
  // 打好的字還在，待辦清單這頁也能送
  await expect(page.locator('.voice-bar textarea')).toHaveValue('今天天氣不錯');
  await say(page, 物光報名);
  await confirm(page).click();
  await page.getByText(/^已完成/).click();
  await expect(page.getByRole('checkbox', { name: /^報名 / })).toBeChecked();
});

test('清單是空的時候講自傳，不會默默消失', async ({ page }) => {
  await open(page, []);
  await say(page, 自傳寫好);
  await expect(page.getByRole('alert')).toContainText('清單裡還沒有校系');
  await expect(page.locator('.voice-bar textarea')).toHaveValue(自傳寫好);
});

test('使用說明可以問怎麼用，失敗時留著問題', async ({ page }) => {
  await open(page, [清大物光]);
  if (await page.getByRole('button', { name: '開啟側欄' }).isVisible())
    await page.getByRole('button', { name: '開啟側欄' }).click();
  await page.getByRole('button', { name: '使用說明', exact: true }).click();
  const got: any[] = [];
  await page.route('**/functions/v1/help', (route) => {
    if (route.request().method() !== 'POST') return route.fallback();
    got.push(route.request().postDataJSON());
    const headers = { 'Access-Control-Allow-Origin': '*' };
    return got.length === 2
      ? route.fulfill({ headers, status: 502, json: { error: '現在連不上，請再試一次' } })
      : route.fulfill({ headers, json: { answer: '<b>按「新增」</b>' } });
  });
  const box = page.locator('.voice-bar textarea');
  await box.fill('怎麼新增');
  await box.press('Enter');
  await expect(page.locator('.help-chat p')).toHaveText('<b>按「新增」</b>');
  await expect(page.locator('.help-chat p')).toBeInViewport();
  await box.fill('那刪除呢');
  await box.press('Enter');
  await expect(page.locator('.help-chat .voice-problem')).toHaveText('現在連不上，請再試一次');
  await expect(box).toHaveValue('那刪除呢');
  await box.press('Enter');
  await expect(page.locator('.help-chat article')).toHaveCount(2);
  // 只送問題和前面的問答，不送個人資料
  expect(got[2]).toEqual({ question: '那刪除呢', turns: [{ question: '怎麼新增', answer: '<b>按「新增」</b>' }] });
  expect(asked).toEqual([]);
});

test('畫面沒有超出寬度', async ({ page }, info) => {
  await open(page, [清大物光, 陽交資工, 陽交電機]);
  const shot = (name: string) =>
    page.screenshot({ path: `.verification-tmp/voice-shots/${info.project.name}-${name}.png` });
  await shot('主頁');
  await page.getByRole('button', { name: '開始錄音' }).click();
  await expect(page.getByRole('timer')).toBeVisible();
  await page.clock.runFor(4000);
  await shot('錄音');
  await page.getByRole('button', { name: '取消錄音' }).click();
  await say(page, 很多);
  await expect(sheet(page)).toBeVisible();
  const box = (await sheet(page).boundingBox())!;
  const { width, height } = page.viewportSize()!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(width);
  expect(box.y + box.height).toBeLessThanOrEqual(height);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  // 預覽停在今天附近，看得到報名長條
  await expect(sheet(page).locator('.g-row.changed .bar-register').first()).toBeInViewport();
  await shot('核對');
  await page.evaluate(() => (document.documentElement.dataset.theme = 'dark'));
  await shot('核對深色');
});

test('連不上時留著錄音和打好的字，可以重試', async ({ page }) => {
  await open(page, [清大物光]);
  let down: false | 'quota' | 'network' = 'quota';
  await page.route('**/functions/v1/plan', (route) => {
    if (!down || route.request().method() !== 'POST') return route.fallback();
    if (down === 'network') return route.abort('internetdisconnected');
    return route.fulfill({
      status: 429,
      headers: { 'Access-Control-Allow-Origin': '*' },
      json: { error: '這個月的額度用完了' },
    });
  });
  await say(page, 物光報名);
  await expect(page.getByRole('alert')).toHaveText('這個月的額度用完了');
  await expect(page.locator('.voice-bar textarea')).toHaveValue(物光報名);
  await page.locator('.voice-bar textarea').fill('');

  down = 'network';
  await page.getByRole('button', { name: '開始錄音' }).click();
  await page.getByRole('button', { name: '停止錄音' }).click();
  await sendRecorded(page);
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(page.locator('.voice-bar textarea')).toHaveValue(錄音);
  down = false;
  await page.getByRole('button', { name: '重試' }).click();
  await expect(sheet(page)).toBeVisible();
  expect(asked.at(-1)!.text).toBe(錄音);
});

test('核對畫面裡聽不懂，看得到提示', async ({ page }) => {
  await open(page, [清大物光]);
  await say(page, 物光報名);
  await say(page, '今天天氣不錯', '.modal-foot');
  await expect(sheet(page).getByRole('alert')).toContainText('這裡用來更新進度');
  await expect(sheet(page).locator('.review-list ul li')).toHaveCount(1);
});

test('首次設定：只有麥克風和提示，沒有麥克風就改成打字', async ({ page }, info) => {
  await open(page, [], true);
  const setup = page.locator('.voice-setup');
  await expect(setup.getByText('自然說明，就像聊天一樣')).toBeVisible();
  await expect(setup.getByRole('button')).toHaveCount(2);
  const shot = (name: string) =>
    page.screenshot({ path: `.verification-tmp/voice-shots/${info.project.name}-${name}.png` });
  await shot('首次設定');
  await setup.getByRole('button', { name: '開始錄音' }).click();
  await expect(setup.getByRole('timer')).toBeVisible();
  await shot('首次設定錄音');
  await setup.getByRole('button', { name: '停止錄音' }).click();
  await expect(setup.locator('textarea')).toHaveValue(錄音);
  await shot('首次設定錄完');
  await sendRecorded(page, '.voice-setup');
  await expect(sheet(page)).toBeVisible();
  await sheet(page).getByRole('button', { name: '關閉' }).click();

  await page.evaluate(() => {
    navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('', 'NotAllowedError'));
  });
  await setup.getByRole('button', { name: '開始錄音' }).click();
  await expect(setup.getByRole('textbox')).toBeFocused();
  await shot('首次設定打字');
});

test('只用鍵盤：錄音、選校系、勾選、確認', async ({ page }, info) => {
  test.skip(info.project.name === '手機');
  await open(page, [清大物光, 陽交資工, 陽交電機]);
  const focused = () =>
    page.evaluate(() => {
      const e = document.activeElement!;
      return e.getAttribute('aria-label') ?? (e as HTMLInputElement).type ?? e.tagName;
    });
  const tabTo = async (name: string) => {
    for (let i = 0; i < 40 && (await focused()) !== name; i++) await page.keyboard.press('Tab');
    expect(await focused()).toBe(name);
  };

  // 沒整理成功，焦點還在輸入框，可以接著改
  const input = page.locator('.voice-bar textarea');
  await input.focus();
  await page.keyboard.type('今天天氣不錯');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(input).toBeFocused();
  await page.keyboard.press('Control+A');
  await page.keyboard.press('Delete');

  await tabTo('開始錄音');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('timer')).toBeVisible();
  expect(await focused()).toBe('停止錄音');
  await page.keyboard.press('Enter');
  // 錄完焦點在訊息框，改好按 Enter 就送出
  await expect(input).toHaveValue(錄音);
  await expect(input).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(sheet(page)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(sheet(page)).toHaveCount(0);
  await expect.poll(focused).toBe('開始錄音');

  await page.keyboard.press('Shift+Tab');
  await page.keyboard.type(三校);
  await page.keyboard.press('Enter');
  await tabTo('陽明交大 是哪個校系');
  // 方向鍵會直接換選項，選過之後要能再改
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  await expect(sheet(page).getByRole('combobox')).toBeFocused();
  await expect(sheet(page).getByRole('combobox')).toHaveValue(陽交電機);
  await tabTo('checkbox');
  await page.keyboard.press('Space');
  await expect(sheet(page).getByRole('checkbox').nth(1)).not.toBeChecked();
  await page.keyboard.press('Space');
  await confirm(page).focus();
  await page.keyboard.press('Enter');
  await expect(sheet(page)).toHaveCount(0);
  expect((await settings(page)).todo).toEqual({ [清大物光]: 1 });
});
