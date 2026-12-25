import {readFileSync} from 'node:fs';
import { test, expect, type Page } from '@playwright/test';
const key = 'sap_profile_v3_116';
async function settings(page: Page) {
  await expect(page.getByRole('button', { name: '我的申請', exact: true })).toBeVisible();
  const button = page.getByRole('button', { name: '設定', exact: true });
  if (await button.isVisible()) await button.click();
  else {
    await page.getByRole('button', { name: '更多', exact: true }).click();
    await page.getByRole('menuitem', { name: '設定', exact: true }).click();
  }
}
async function seed(page: Page) {
  await page.goto('./');
  await expect(
    page.getByRole('button', { name: '我的申請', exact: true }),
  ).toBeVisible();
  await settings(page);
  await page
    .getByPlaceholder('貼上舊版設定連結或設定字串')
    .fill('f:10ldb84,1yft1ip,0zsmbmx.t:l.n:0');
  page.once('dialog', (d) => d.accept());
  await page.getByRole('button', { name: '匯入', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
}
async function openSchool(page: Page) {
  await page.getByRole('button', { name: '我的申請', exact: true }).click();
  await page.locator('#school-10ldb84').click();
}
test('E01 新資料保存、重載、備份還原；E02 dirty切換保留及放棄', async ({
  page,
}) => {
  await seed(page);
  await openSchool(page);
  await page.getByRole('button', { name: '新增資料項目', exact: true }).click();
  await page.getByLabel('此校項目名稱', { exact: true }).fill('合成作品');
  await page.getByLabel('此校備註', { exact: true }).fill('私人合成備註');
  await page.getByRole('button', { name: '新增資料項目', exact: true }).click();
  await expect(page.getByText('有尚未儲存的修改')).toBeVisible();
  await page.getByRole('button', { name: '繼續編輯', exact: true }).click();
  await expect(page.getByLabel('此校項目名稱', { exact: true })).toHaveValue(
    '合成作品',
  );
  await page.getByLabel('共用資料名稱', { exact: true }).fill('共用稿');
  await page
    .getByLabel('雲端 HTTPS 連結', { exact: false })
    .fill('https://example.com/portfolio');
  await page.getByRole('button', { name: '儲存', exact: true }).click();
  await expect(
    page.locator('.prep-row').filter({ hasText: '合成作品' }),
  ).toBeVisible();
  await page.reload();
  await openSchool(page);
  await expect(
    page.locator('.prep-row').filter({ hasText: '合成作品' }),
  ).toBeVisible();
  await page.getByRole('button', { name: '關閉', exact: true }).click();
  await settings(page);
  const wait = page.waitForEvent('download');
  await page.getByRole('button', { name: '匯出私人備份', exact: true }).click();
  const download = await wait;
  const path = await download.path();
  expect(path).toBeTruthy();
  const saved=JSON.parse(readFileSync(path!,'utf8'));
  expect(await page.getByRole('textbox',{name:'網站連結',exact:true}).inputValue()).not.toContain('#');
  await page.getByLabel('匯入私人備份', { exact: true }).setInputFiles(path!);
  await expect(
    page.getByRole('button', { name: '確認還原', exact: true }),
  ).toBeVisible();
  await page.getByRole('button', { name: '確認還原', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('已還原');
  expect(await page.evaluate(k=>JSON.parse(localStorage.getItem(k)!).preparation,key)).toEqual(saved.profile.preparation);
});
test('E03 官方模板重建不重複、摘要、來源；E04 比較費用及清空', async ({
  page,
}) => {
  await seed(page);
  await openSchool(page);
  const count = 7;
  await expect(page.locator('.prep-row')).toHaveCount(count);
  await expect(
    page.getByRole('link', { name: /臺大116/ }).first(),
  ).toBeVisible();
  await page.getByRole('button', { name: '關閉', exact: true }).click();
  await page.getByRole('button', { name: '比較', exact: true }).click();
  const boxes = page.getByRole('dialog').getByRole('checkbox');
  if (!(await boxes.nth(0).isChecked())) await boxes.nth(0).click();
  await expect(boxes.nth(0)).toBeChecked();
  if (!(await boxes.nth(1).isChecked())) await boxes.nth(1).click();
  await expect(boxes.nth(1)).toBeChecked();
  await expect(
    page.getByRole('heading', { name: '費用', exact: true }),
  ).toBeVisible();
  await boxes.nth(0).click();
  await expect(boxes.nth(0)).not.toBeChecked();
  await boxes.nth(1).click();
  await expect(boxes.nth(1)).not.toBeChecked();
  await page.getByRole('button', { name: '關閉', exact: true }).click();
  await page.getByRole('button', { name: '比較', exact: true }).click();
  await expect(
    page.getByRole('dialog').getByRole('checkbox', { checked: true }),
  ).toHaveCount(0);
});
test('E05 兩頁衝突保留B，A草稿及錯誤仍可見', async ({ page, context }) => {
  await seed(page);
  await openSchool(page);
  await page.getByRole('button', { name: '新增資料項目', exact: true }).click();
  await page.getByLabel('此校項目名稱', { exact: true }).fill('A草稿');
  const b = await context.newPage();
  await b.goto('./');
  await openSchool(b);
  await b.getByRole('button', { name: '新增資料項目', exact: true }).click();
  await b.getByLabel('此校項目名稱', { exact: true }).fill('B已保存');
  await b.getByRole('button', { name: '儲存', exact: true }).click();
  await expect(
    b.locator('.prep-row').filter({ hasText: 'B已保存' }),
  ).toBeVisible();
  await page.getByRole('button', { name: '儲存', exact: true }).click();
  await expect(page.getByLabel('此校項目名稱', { exact: true })).toHaveValue(
    'A草稿',
  );
  await expect(page.getByRole('alert').first()).toContainText('其他分頁');
  expect(await page.evaluate((k) => localStorage.getItem(k), key)).toContain(
    'B已保存',
  );
});
test('E06 quota失敗留下表單與原持久資料', async ({ page }) => {
  await seed(page);
  await openSchool(page);
  const before = await page.evaluate((k) => localStorage.getItem(k), key);
  await page.getByRole('button', { name: '新增資料項目', exact: true }).click();
  await page.getByLabel('此校項目名稱', { exact: true }).fill('quota草稿');
  await page.evaluate(() => {
    Storage.prototype.setItem = function () {
      throw new DOMException('quota', 'QuotaExceededError');
    };
  });
  await page.getByRole('button', { name: '儲存', exact: true }).click();
  await expect(page.getByLabel('此校項目名稱', { exact: true })).toHaveValue(
    'quota草稿',
  );
  expect(await page.evaluate((k) => localStorage.getItem(k), key)).toBe(before);
});
test('E07 requirements404仍能自訂資料及比較', async ({ page }) => {
  await page.route('**/data/requirements.json', (route) =>
    route.fulfill({ status: 404, body: 'not found' }),
  );
  await seed(page);
  await openSchool(page);
  await expect(page.getByText('繳交資料載入失敗', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: '新增資料項目', exact: true }).click();
  await page.getByLabel('此校項目名稱', { exact: true }).fill('離線自訂');
  await page.getByRole('button', { name: '儲存', exact: true }).click();
  await expect(
    page.locator('.prep-row').filter({ hasText: '離線自訂' }),
  ).toBeVisible();
});
for (const width of [360, 390, 768, 1280])
  test(`E08 responsive ${width} keyboard及單一dialog`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await seed(page);
    await openSchool(page);
    await page
      .getByRole('button', { name: '新增資料項目', exact: true })
      .click();
    await page.getByLabel('此校項目名稱', { exact: true }).fill('手機合成資料');
    await page.getByRole('button', { name: '儲存', exact: true }).click();
    expect(await page.locator('dialog[open]').count()).toBe(1);
    const overflow = await page
      .locator('.modal-box')
      .evaluate((e) => e.scrollWidth > e.clientWidth + 2);
    expect(overflow).toBe(false);
    await page.screenshot({path:`docs/verification/20261205-execution/modal-${width}.png`,fullPage:true});
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.locator('#planner-open')).toBeFocused();
    await page.screenshot({
      path: `docs/verification/20261205-execution/viewport-${width}.png`,
      fullPage: true,
    });
  });

test('E09 兩校共用連結、分別進度、改名與明確清理', async ({ page }) => {
  await seed(page);
  await openSchool(page);
  await page.getByRole('button', { name: '新增資料項目', exact: true }).click();
  await page.getByLabel('此校項目名稱', { exact: true }).fill('A作品');
  await page.getByLabel('共用資料名稱', { exact: true }).fill('共同作品');
  await page
    .getByLabel('雲端 HTTPS 連結', { exact: false })
    .fill('https://example.com/shared');
  await page
    .getByRole('combobox', { name: '此校進度', exact: true })
    .selectOption('submitted');
  await page.getByRole('button', { name: '儲存', exact: true }).click();
  await page.getByRole('button', { name: '返回', exact: true }).click();
  await page.locator('#school-1yft1ip').click();
  await page.getByRole('button', { name: '新增資料項目', exact: true }).click();
  await page.getByLabel('此校項目名稱', { exact: true }).fill('B作品');
  await page
    .getByRole('combobox', { name: '共用資料', exact: true })
    .selectOption({ label: '共同作品' });
  await page.getByRole('button', { name: '放棄修改', exact: true }).click();
  await page
    .getByRole('combobox', { name: '此校進度', exact: true })
    .selectOption('preparing');
  await page.getByRole('button', { name: '儲存', exact: true }).click();
  await page
    .locator('.prep-row')
    .filter({ hasText: 'B作品' })
    .getByRole('button', { name: '編輯', exact: true })
    .click();
  await page.getByLabel('共用資料名稱', { exact: true }).fill('共用改名');
  await page
    .getByLabel('雲端 HTTPS 連結', { exact: false })
    .fill('https://example.com/revised');
  page.once('dialog', (d) => d.accept());
  await page.getByRole('button', { name: '儲存', exact: true }).click();
  const p = await page.evaluate(
    (k) => JSON.parse(localStorage.getItem(k)!),
    key,
  );
  expect(Object.values(p.preparation.materials)).toHaveLength(1);
  expect(
    (Object.values(p.preparation.applications['116:10ldb84'])[0] as any).status,
  ).toBe('submitted');
  expect(
    (Object.values(p.preparation.applications['116:1yft1ip'])[0] as any).status,
  ).toBe('preparing');
  await page.getByRole('button', { name: '返回', exact: true }).click();
  page.once('dialog', (d) => d.dismiss());
  await page.getByRole('button', { name: '刪除共用資料', exact: true }).click();
  await expect(page.getByText('共用改名', { exact: true })).toBeVisible();
  page.once('dialog', (d) => d.accept());
  await page.getByRole('button', { name: '刪除共用資料', exact: true }).click();
  await expect(page.getByText('共用改名', { exact: true })).toHaveCount(0);
  const after = await page.evaluate(
    (k) => JSON.parse(localStorage.getItem(k)!),
    key,
  );
  expect(
    Object.values(after.preparation.applications['116:10ldb84'])[0] as any,
  ).toMatchObject({ title: 'A作品', status: 'submitted', materialId: null });
});
const openTodos = (page: Page) =>
  page.getByRole('button', { name: '待辦清單', exact: true }).click();
const todo = (page: Page, title: string) =>
  page.locator('.todo-list > li').filter({ has: page.getByText(title, { exact: true }) });
test('E10 待辦清單新增兩校共用、編輯、打勾、刪除與復原', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-10-10T10:00:00+08:00') });
  await seed(page);
  await openTodos(page);
  await page.getByRole('button', { name: '新增', exact: true }).click();
  await page.getByLabel('待辦事項', { exact: true }).fill('拍大頭貼');
  await page.getByLabel('截止日', { exact: true }).fill('2026-10-11');
  await expect(page.getByRole('button', { name: '儲存', exact: true })).toBeDisabled();
  const schools = page.getByRole('dialog').getByRole('checkbox');
  await schools.nth(0).check();
  await schools.nth(1).check();
  await page.getByRole('button', { name: '儲存', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(todo(page, '拍大頭貼')).toContainText('、');
  await expect(todo(page, '拍大頭貼')).toContainText('10/11');

  await todo(page, '拍大頭貼').getByRole('button').click();
  await page.getByLabel('待辦事項', { exact: true }).fill('洗大頭貼');
  await page.getByRole('dialog').getByRole('checkbox').nth(1).uncheck();
  await page.getByRole('button', { name: '儲存', exact: true }).click();
  await expect(todo(page, '拍大頭貼')).toHaveCount(0);
  await expect(todo(page, '洗大頭貼')).not.toContainText('、');

  await todo(page, '洗大頭貼').getByRole('checkbox').click();
  await expect(todo(page, '洗大頭貼')).toBeHidden();
  await page.getByText(/^已完成/).click();
  await expect(todo(page, '洗大頭貼').getByRole('checkbox')).toBeChecked();
  await page.reload();
  await openTodos(page);
  await page.getByText(/^已完成/).click();
  await todo(page, '洗大頭貼').getByRole('button').click();
  await page.getByRole('button', { name: '刪除', exact: true }).click();
  await expect(todo(page, '洗大頭貼')).toHaveCount(0);
  await page.getByRole('button', { name: '復原', exact: true }).click();
  await expect(todo(page, '洗大頭貼')).toHaveCount(1);
});
test('E10b 刪掉校方要求可以從我的申請加回', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-10-10T10:00:00+08:00') });
  await seed(page);
  await openTodos(page);
  await todo(page, '學習歷程自述書').getByRole('button').click();
  await page.getByRole('button', { name: '刪除', exact: true }).click();
  await expect(todo(page, '學習歷程自述書')).toHaveCount(0);
  await page.getByRole('button', { name: '時程', exact: true }).click();
  await openSchool(page);
  await page.getByRole('button', { name: '加回待辦清單', exact: true }).click();
  await expect(page.getByRole('button', { name: '加回待辦清單', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: '關閉', exact: true }).click();
  await openTodos(page);
  await todo(page, '學習歷程自述書').getByRole('button').click();
  await page.getByRole('button', { name: /簡章原文$/ }).click();
  await expect(page.locator('.prep-row').filter({ hasText: '學習歷程自述書' })).toBeInViewport();
});
test('E11 純文字HTML、安全連結與資料主機零自動請求', async ({ page }) => {
  let requests = 0;
  await page.route('https://example.com/**', (route) => {
    requests++;
    return route.abort();
  });
  await seed(page);
  await openSchool(page);
  await page.getByRole('button', { name: '新增資料項目', exact: true }).click();
  await page
    .getByLabel('此校項目名稱', { exact: true })
    .fill('<img src=x onerror=alert(1)>');
  await page
    .getByLabel('雲端 HTTPS 連結', { exact: false })
    .fill('javascript:alert(1)');
  await page.getByRole('button', { name: '儲存', exact: true }).click();
  await expect(page.getByRole('alert').first()).toContainText('HTTPS');
  await page
    .getByLabel('雲端 HTTPS 連結', { exact: false })
    .fill('https://example.com/private');
  await page.getByRole('button', { name: '儲存', exact: true }).click();
  await expect(
    page.getByText('<img src=x onerror=alert(1)>', { exact: true }),
  ).toBeVisible();
  expect(await page.locator('dialog img').count()).toBe(0);
  expect(requests).toBe(0);
});
test('E12 同revision兩頁同時保存只有一頁成功', async ({ page, context }) => {
  await seed(page);
  await openSchool(page);
  const b = await context.newPage();
  await b.goto('./');
  await openSchool(b);
  for (const [tab, title] of [
    [page, 'concurrent-A'],
    [b, 'concurrent-B'],
  ] as const) {
    await tab
      .getByRole('button', { name: '新增資料項目', exact: true })
      .click();
    await tab.getByLabel('此校項目名稱', { exact: true }).fill(title);
  }
  await Promise.all([
    page.getByRole('button', { name: '儲存', exact: true }).click(),
    b.getByRole('button', { name: '儲存', exact: true }).click(),
  ]);
  await expect
    .poll(
      async () =>
        Object.keys(
          (
            await page.evaluate(
              (k) => JSON.parse(localStorage.getItem(k)!),
              key,
            )
          ).preparation.applications['116:10ldb84'] ?? {},
        ).length,
    )
    .toBe(1);
  expect(
    (await page.getByLabel('此校項目名稱', { exact: true }).count()) +
      (await b.getByLabel('此校項目名稱', { exact: true }).count()),
  ).toBe(1);
});
for(const theme of ['system','light','dark','tea','lemon-tea'])test(`E13 theme ${theme} 表單與錯誤狀態`,async({page})=>{await page.goto('./');await settings(page);await page.getByPlaceholder('貼上舊版設定連結或設定字串').fill(`f:10ldb84.t:${({system:'s',light:'l',dark:'d',tea:'b','lemon-tea':'y'} as const)[theme as 'system']}.n:0`);page.once('dialog',d=>d.accept());await page.getByRole('button',{name:'匯入',exact:true}).click();await openSchool(page);await page.getByRole('button',{name:'新增資料項目',exact:true}).click();await page.getByLabel('此校項目名稱',{exact:true}).fill('主題檢查');await page.getByLabel('雲端 HTTPS 連結',{exact:false}).fill('http://example.com');await page.getByRole('button',{name:'儲存',exact:true}).click();await expect(page.getByRole('alert').first()).toContainText('HTTPS');await page.screenshot({path:`docs/verification/20261205-execution/theme-${theme}.png`,fullPage:true});});
test('E14 無效hash移除私人片段且主功能可用',async({page})=>{await page.goto('./#s=garbage');await expect(page.getByRole('button',{name:'我的申請',exact:true})).toBeVisible();await expect(page).not.toHaveURL(/#s=/);await expect(page.locator('.toast')).toContainText('設定內容無效');});
test('E15 草稿下載及設定匯回編輯器',async({page})=>{await seed(page);await openSchool(page);await page.getByRole('button',{name:'新增資料項目',exact:true}).click();await page.getByLabel('此校項目名稱',{exact:true}).fill('待修改草稿');await page.getByLabel('雲端 HTTPS 連結',{exact:false}).fill('invalid-link');const wait=page.waitForEvent('download');await page.getByRole('button',{name:'下載草稿',exact:true}).click();const path=await(await wait).path();await page.getByRole('button',{name:'關閉',exact:true}).click();await page.getByRole('button',{name:'放棄修改',exact:true}).click();await settings(page);await page.getByLabel('匯入私人備份',{exact:true}).setInputFiles(path!);await expect(page.getByLabel('此校項目名稱',{exact:true})).toHaveValue('待修改草稿');await expect(page.getByLabel('雲端 HTTPS 連結',{exact:false})).toHaveValue('invalid-link');await page.getByRole('button',{name:'儲存',exact:true}).click();await expect(page.getByRole('alert').first()).toContainText('HTTPS');});
test('E16 CSP阻擋動態inline script，主程式表單仍可操作',async({page})=>{await seed(page);expect(await page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute('content')).toContain("script-src 'self'");const ran=await page.evaluate(()=>{const script=document.createElement('script');script.textContent='window.__cspProbeExecuted=true';document.head.append(script);return (window as any).__cspProbeExecuted===true;});expect(ran).toBe(false);await openSchool(page);await expect(page.getByRole('button',{name:'新增資料項目',exact:true})).toBeVisible();});
test('E17 名稱、備註、日期、網址的切換與關閉guard矩陣',async({page})=>{await seed(page);await openSchool(page);await page.getByRole('button',{name:'新增資料項目',exact:true}).click();await page.getByLabel('此校項目名稱',{exact:true}).fill('基準資料');await page.getByLabel('雲端 HTTPS 連結',{exact:false}).fill('https://example.com/baseline');await page.getByRole('button',{name:'儲存',exact:true}).click();for(const [label,value]of [['此校項目名稱','修改名稱'],['此校備註','修改備註'],['個人預定完成日','2026-12-07'],['雲端 HTTPS 連結','https://example.com/changed']]){await page.locator('.prep-row').filter({hasText:'基準資料'}).getByRole('button',{name:'編輯',exact:true}).click();const input=page.getByLabel(label,{exact:label!=='雲端 HTTPS 連結'});await input.fill(value);for(const move of ['新增資料項目','返回','關閉']){await page.getByRole('button',{name:move,exact:true}).click();await expect(page.locator('.draft-confirm')).toBeInViewport();await page.getByRole('button',{name:'繼續編輯',exact:true}).click();await expect(input).toHaveValue(value);}await page.keyboard.press('Escape');await expect(page.locator('.draft-confirm')).toBeInViewport();await page.getByRole('button',{name:'繼續編輯',exact:true}).click();await expect(input).toHaveValue(value);await page.getByRole('button',{name:'取消',exact:true}).click();await page.getByRole('button',{name:'放棄修改',exact:true}).click();}});
test('E18 原甘特、日期清單、搜尋、費用、來源及ICS匯出',async({page})=>{await seed(page);await page.getByRole('button',{name:'日期清單',exact:true}).click();await expect(page.locator('.schedule-list')).toBeVisible();await page.getByRole('button',{name:'甘特圖',exact:true}).click();await page.getByRole('searchbox',{name:'搜尋學校或系所',exact:true}).fill('查無合成字串');await page.getByRole('button',{name:'我的申請',exact:true}).click();await expect(page.locator('#school-10ldb84')).toBeVisible();await page.getByRole('button',{name:'關閉',exact:true}).click();await page.getByRole('searchbox',{name:'搜尋學校或系所',exact:true}).fill('');await page.getByRole('button',{name:'報名費計算',exact:true}).click();await expect(page.getByRole('dialog')).toContainText('報名費合計');await page.getByRole('button',{name:'關閉',exact:true}).click();await page.getByRole('button',{name:'同步行事曆',exact:true}).click();await expect(page.getByRole('region',{name:'Google 日曆'})).toHaveCount(0);const wait=page.waitForEvent('download');await page.getByRole('button',{name:'下載 .ics',exact:true}).click();expect((await wait).suggestedFilename()).toMatch(/\.ics$/);});
test('E19 取消舊hash匯入保留原值並清除片段',async({page})=>{page.once('dialog',d=>d.dismiss());await page.goto('./#s=f:10ldb84.t:l.n:0');await expect(page).not.toHaveURL(/#s=/);await page.getByRole('button',{name:'我的申請',exact:true}).click();await expect(page.locator('#school-10ldb84')).toHaveCount(0);expect((await page.evaluate(k=>JSON.parse(localStorage.getItem(k)!),key)).settings.watchlist).toEqual([]);});
test('E20 官方要求異動保留私人進度，確認後更新快照',async({page})=>{const f=JSON.parse(readFileSync('public/data/requirements.json','utf8'));await page.route('**/data/requirements.json',route=>route.fulfill({json:f}));await seed(page);await openSchool(page);const row=page.locator('.prep-row').filter({hasText:'學習歷程自述書'});await row.getByRole('button',{name:'編輯',exact:true}).click();await page.getByRole('combobox',{name:'此校進度',exact:true}).selectOption('ready');await page.getByLabel('此校備註',{exact:true}).fill('保留私人註記');await page.getByRole('button',{name:'儲存',exact:true}).click();await expect(page.getByLabel('此校項目名稱',{exact:true})).toHaveCount(0);const req=f.programs['116:10ldb84'].requirements.find((r:any)=>r.id==='autobiography');req.revision='synthetic-r2';req.specification='合成測試：規格已更新';await page.reload();await openSchool(page);const changed=page.locator('.prep-row').filter({hasText:'學習歷程自述書'});await expect(changed).toContainText('要求已更新');await expect(changed).toContainText('合成測試：規格已更新');await changed.getByRole('button',{name:'已核對',exact:true}).click();await expect(changed).not.toContainText('要求已更新');const i=await page.evaluate(k=>JSON.parse(localStorage.getItem(k)!).preparation.applications['116:10ldb84']['requirement:autobiography'],key);expect(i).toMatchObject({status:'ready',note:'保留私人註記',acknowledgedRequirement:{revision:'synthetic-r2'}});});
test('E21 官方時刻跨越後自動更新任務分組',async({page})=>{await page.clock.install({time:new Date('2026-12-05T10:59:00+08:00')});const f=JSON.parse(readFileSync('public/data/requirements.json','utf8'));const r=f.programs['116:10ldb84'].requirements.find((r:any)=>r.id==='autobiography');r.deadline={date:'2026-12-05',time:'11:00',timezone:'Asia/Taipei',tentative:false,originalText:'合成時鐘測試'};await page.route('**/data/requirements.json',route=>route.fulfill({json:f}));await seed(page);await openTodos(page);await expect(todo(page,'學習歷程自述書')).toBeVisible();await page.clock.fastForward(2*60000);await expect(todo(page,'學習歷程自述書')).toBeHidden();await page.getByText(/^已截止/).click();await expect(todo(page,'學習歷程自述書')).toBeVisible();});
test('E22 比較顯示限報、估算、自填與未知費用',async({page})=>{const all=JSON.parse(readFileSync('public/data/programs.json','utf8')).programs;const extra=all.find((p:any)=>p.school==='國立臺灣大學'&&p.id!=='10ldb84');await page.route('**/data/fees.json',route=>route.fulfill({json:{updatedAt:'2026-12-05',schools:{'國立臺灣大學':{school:'國立臺灣大學',status:'found',fee:1000,stage2Fee:200,maxDepts:1,source:'https://example.com/synthetic-fee'}}}}));await page.goto('./');await settings(page);await page.getByPlaceholder('貼上舊版設定連結或設定字串').fill(`f:10ldb84,${extra.id},0zsmbmx.t:l.n:0`);page.once('dialog',d=>d.accept());await page.getByRole('button',{name:'匯入',exact:true}).click();await page.getByRole('button',{name:'報名費計算',exact:true}).click();await page.getByRole('button',{name:'低收入戶',exact:true}).click();await page.getByRole('button',{name:'關閉',exact:true}).click();await page.getByRole('button',{name:'比較',exact:true}).click();await expect(page.getByText('超過限報 1 系',{exact:true})).toBeVisible();await expect(page.getByText('優待金額為估算',{exact:true}).first()).toBeVisible();const box=page.getByRole('dialog').getByRole('checkbox').last();await box.click();await expect(page.getByRole('heading',{name:'費用',exact:true}).locator('..')).toContainText('待確認');await page.getByRole('button',{name:'關閉',exact:true}).click();await page.getByRole('button',{name:'報名費計算',exact:true}).click();await page.locator('.fees input[type=number]').first().fill('600');await page.getByRole('button',{name:'關閉',exact:true}).click();await page.getByRole('button',{name:'比較',exact:true}).click();await expect(page.getByText('自填費用',{exact:true})).toBeVisible();});
test('E23 iframe只顯示開站連結，不啟動私人資料介面',async({page})=>{const target=process.env.TEST_URL||'http://127.0.0.1:4173/special-admission-planner/',parent=new URL('frame-test',target).href;let reads=0;page.on('request',r=>{if(r.url().includes('/data/programs.json'))reads++;});await page.route(parent,route=>route.fulfill({contentType:'text/html',body:`<iframe src="${target}" style="width:100%;height:800px"></iframe>`}));await page.route(target,route=>route.fulfill({contentType:'text/html',body:readFileSync('dist/index.html','utf8')}));await page.goto(parent);const frame=page.frameLocator('iframe');await expect(frame.getByRole('link',{name:'在新分頁開啟網站',exact:true})).toBeVisible();await expect(frame.getByRole('button',{name:'我的申請',exact:true})).toHaveCount(0);expect(reads).toBe(0);});
for (const width of [390, 1280])
  test(`E24 左側欄切換篩選、待辦、說明 ${width}`, async ({ page }, info) => {
    await page.clock.install({ time: new Date('2026-10-10T10:00:00+08:00') });
    await page.setViewportSize({ width, height: 900 });
    await seed(page);
    const open = async () => {
      if (width < 1024) await page.getByRole('button', { name: '開啟側欄' }).click();
    };
    const shot = (name: string) => page.screenshot({ path: info.outputPath(`${name}-${width}.png`) });
    await open();
    await shot('選單');
    await page.getByRole('button', { name: '篩選學校', exact: true }).click();
    await expect(page.getByRole('button', { name: '返回選單' })).toBeFocused();
    await page.locator('#sidebar').getByRole('checkbox').first().check();
    await shot('篩選');
    await page.getByRole('button', { name: '返回選單' }).click();
    await page.getByRole('button', { name: '待辦清單', exact: true }).click();
    await expect(page.getByRole('heading', { name: '待辦清單' })).toBeVisible();
    await shot('待辦');
    await todo(page, '學習歷程自述書').getByRole('button').click();
    await shot('編輯');
    await page.keyboard.press('Escape');
    await open();
    await page.getByRole('button', { name: '使用說明', exact: true }).click();
    await expect(page.getByRole('heading', { name: '第一次使用' })).toBeVisible();
    await shot('說明');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await page.getByRole('searchbox', { name: '搜尋學校或系所' }).fill('清大');
    await expect(page.locator('.chart')).toBeVisible();
  });
