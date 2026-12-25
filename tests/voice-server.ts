import { randomUUID } from 'node:crypto';
import type { BrowserContext, Page } from '@playwright/test';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { PlanRequest, PlanResult } from '../supabase/functions/plan/prompt';

/** 每項測試用新帳號；GitHub 登入換成直接放入 session */
export async function session(api: SupabaseClient): Promise<string> {
  const { data, error } = await api.auth.signUp({
    email: `${randomUUID()}@example.com`,
    password: randomUUID(),
  });
  if (error) throw error;
  return JSON.stringify(data.session);
}

/** 不呼叫模型：依講的話回傳寫好的整理結果，回傳收到的請求 */
export async function fakeFunctions(
  target: BrowserContext | Page,
  answers: Record<string, PlanResult>,
  transcript = '',
) {
  const asked: PlanRequest[] = [];
  const headers = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*' };
  await target.route('**/functions/v1/*', async (route) => {
    const req = route.request();
    if (req.method() === 'OPTIONS') return route.fulfill({ headers });
    if (/\/(transcribe|live)$/.test(req.url()))
      return req.headers()['content-type']?.startsWith('audio/')
        ? route.fulfill({ headers, json: { text: transcript } })
        : route.fulfill({ headers, status: 400, json: { error: '沒有錄音格式' } });
    const body = req.postDataJSON() as PlanRequest;
    asked.push(body);
    return route.fulfill({
      headers,
      json: answers[body.text] ?? { remove: [], actions: [] },
    });
  });
  return asked;
}
