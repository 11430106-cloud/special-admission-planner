import { expect, test, type Page } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';
import { emptyProfile } from '../src/state/profile';
import { session } from '../tests/voice-server';

const KEY = 'sap_profile_v3_116';
const 海洋資工 = '0yd3bka';
const 海洋輪機 = '1q04o0y';
const PDF = 'tests/fixtures/海洋大學簡章.pdf';

interface Asked {
  dept: string | null;
  pages: { n: number; text: string }[];
}

/** 不呼叫模型，每次回傳寫好的整理結果 */
async function open(page: Page, signedIn = true) {
  const asked: Asked[] = [];
  const headers = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*' };
  await page.route('**/functions/v1/brochure', async (route) => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ headers });
    const r: Asked = route.request().postDataJSON();
    asked.push(r);
    const json =
      r.dept === null
        ? {
            found: true,
            items: [['在學證明', 'basic', 'r', '應屆畢業生繳交在學證明', 1, 2]],
            deadline: ['2026-11-06', '17:00', '115年11月6日(星期五)下午5時止', 2],
          }
        : r.dept === '資訊工程學系'
          ? { found: true, items: [['作品集', 'portfolio', 'r', '程式設計作品集', 1, 3]], deadline: null }
          : { found: false, items: [], deadline: null };
    return route.fulfill({ headers, json });
  });
  const auth = signedIn
    ? await session(
        createClient('http://127.0.0.1:54321', 'sb_publishable_ACJWlzQHlZjBrEguHvfOxg_3BJgxAaH', {
          auth: { persistSession: false },
        }),
      )
    : '';
  const p = emptyProfile();
  p.settings.watchlist = [海洋資工, 海洋輪機];
  p.settings.clashDaily = false;
  await page.addInitScript(
    ([auth, key, profile]) => {
      if (localStorage.getItem(key)) return;
      if (auth) {
        localStorage.setItem('sap_auth_116', auth);
        localStorage.setItem('sap_setup_116', JSON.parse(auth).user.id);
      }
      localStorage.setItem(key, profile);
    },
    [auth, KEY, JSON.stringify(p)] as const,
  );
  await page.goto('./');
  return asked;
}
const sheet = (page: Page) => page.getByRole('dialog');
async function openProgram(page: Page, name: string) {
  await page.getByRole('button', { name: '我的申請' }).first().click();
  await sheet(page).getByRole('button', { name }).first().click();
}
const upload = (page: Page, file: string | { name: string; mimeType: string; buffer: Buffer }) =>
  sheet(page).locator('input[type=file]').setInputFiles(file);

test('簡章：上傳後變成跟其他校系一樣，重新整理還在', async ({ page }) => {
  const asked = await open(page);
  await openProgram(page, '資訊工程學系');
  await expect(sheet(page).getByText('簡章要輸入驗證碼才能下載')).toBeVisible();
  await expect(sheet(page).getByRole('link', { name: '下載簡章' })).toHaveAttribute(
    'href',
    'https://admission.ntou.edu.tw/info.aspx?v=2950',
  );
  await upload(page, PDF);
  await expect(page.getByText('簡章裡找不到輪機工程學系')).toBeVisible();
  await expect(sheet(page).getByText('作品集', { exact: true })).toBeVisible();
  await expect(sheet(page).getByText('在學證明', { exact: true })).toBeVisible();
  await expect(sheet(page).getByText('已備妥 0/2')).toBeVisible();
  await expect(sheet(page).getByText('官方截止 2026-11-06 17:00')).toHaveCount(2);
  await expect(sheet(page).getByRole('button', { name: '重新上傳簡章' })).toBeEnabled();
  // 瀏覽器有讀到中文，也只送挑過的頁
  const 資工 = asked.find((r) => r.dept === '資訊工程學系')!;
  expect(資工.pages.map((p) => p.text).join()).toContain('程式設計作品集');
  expect(asked).toHaveLength(3);

  await page.reload();
  await openProgram(page, '資訊工程學系');
  await expect(sheet(page).getByText('作品集', { exact: true })).toBeVisible();
});

test('簡章：別的PDF、壞掉的檔案不送出去', async ({ page }) => {
  const asked = await open(page);
  await openProgram(page, '資訊工程學系');
  await upload(page, { name: 'x.pdf', mimeType: 'application/pdf', buffer: Buffer.from('不是PDF') });
  await expect(page.getByText('打不開這份PDF')).toBeVisible();
  await expect(sheet(page).getByRole('button', { name: '上傳簡章' })).toBeEnabled();
  expect(asked).toHaveLength(0);
});

test('簡章：整理失敗可以再傳一次，原本的不會動到', async ({ page }) => {
  await open(page);
  await openProgram(page, '資訊工程學系');
  await page.route('**/functions/v1/brochure', (route) =>
    route.fulfill({
      status: route.request().method() === 'OPTIONS' ? 200 : 429,
      headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*' },
      json: { error: '今天的次數用完了' },
    }),
  );
  await upload(page, PDF);
  await expect(page.getByText('今天的次數用完了')).toBeVisible();
  await expect(sheet(page).getByRole('button', { name: '上傳簡章' })).toBeEnabled();
  await expect(sheet(page).getByText('簡章要輸入驗證碼才能下載')).toBeVisible();
});

test('簡章：沒登入先請他登入', async ({ page }) => {
  await open(page, false);
  await openProgram(page, '資訊工程學系');
  await expect(sheet(page).getByRole('button', { name: '登入後上傳簡章' })).toBeVisible();
  await expect(sheet(page).getByRole('link', { name: '下載簡章' })).toBeVisible();
});
