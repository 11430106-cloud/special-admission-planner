import { expect, it, vi } from 'vitest';
const callFunction = vi.hoisted(() => vi.fn(async () => ({ token: 'fake-token' })));
vi.mock('../src/state/sync', () => ({ callFunction }));
import { forgetToken, syncBusy, syncToGoogle } from '../src/calendar/gcal';

const known = () =>
  new Response(
    JSON.stringify({ summary: '特殊選才申請規劃 116', description: 'special-admission-planner:116' }),
  );
it('CAL-04 第一輪進行中再叫一次，共用同一個 Promise 與 API 流程', async () => {
  let release!: (v: Response) => void;
  const deferred = new Promise<Response>((resolve) => (release = resolve));
  const fetch = vi.fn(async (url: string) => {
    if (url.endsWith('/calendars/known')) return deferred;
    if (url.includes('/events?')) return new Response(JSON.stringify({ items: [] }));
    throw Error('unexpected mock request');
  });
  vi.stubGlobal('fetch', fetch);
  const first = syncToGoogle([], 'known');
  expect(syncToGoogle([], 'known')).toBe(first);
  expect(syncBusy.value).toBe(true);
  release(known());
  await first;
  expect(syncBusy.value).toBe(false);
  expect(fetch).toHaveBeenCalledTimes(2);
  vi.unstubAllGlobals();
});
it('憑證過期時換一張再試', async () => {
  forgetToken();
  callFunction.mockClear();
  let calls = 0;
  vi.stubGlobal('fetch', async (url: string) => {
    if (!calls++) return new Response('', { status: 401 });
    return url.includes('/events?') ? new Response(JSON.stringify({ items: [] })) : known();
  });
  await syncToGoogle([], 'known');
  expect(callFunction).toHaveBeenCalledTimes(2);
  vi.unstubAllGlobals();
});
