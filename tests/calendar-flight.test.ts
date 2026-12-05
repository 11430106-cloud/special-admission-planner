import { it, expect, vi } from 'vitest';
import { syncToGoogle, syncBusy } from '../src/calendar/gcal';
it('CAL-04 deferred第一輪進行中重開仍共用同一Promise與API流程', async () => {
  vi.stubEnv('VITE_GOOGLE_CLIENT_ID', 'test-client');
  let release!: (v: Response) => void;
  const deferred = new Promise<Response>((resolve) => (release = resolve));
  vi.stubGlobal('window', {
    google: {
      accounts: {
        oauth2: {
          initTokenClient: (options: any) => ({
            requestAccessToken: () =>
              options.callback({ access_token: 'fake-token' }),
          }),
        },
      },
    },
  });
  const fetch = vi.fn(async (url: string) => {
    if (url.endsWith('/calendars/known')) return deferred;
    if (url.includes('/events?'))
      return new Response(JSON.stringify({ items: [] }));
    throw Error('unexpected mock request');
  });
  vi.stubGlobal('fetch', fetch);
  try {
    const first = syncToGoogle([], 'known'),
      second = syncToGoogle([], 'known');
    expect(first).toBe(second);
    expect(syncBusy.value).toBe(true);
    release(
      new Response(
        JSON.stringify({
          summary: '特殊選才申請規劃 116',
          description: 'special-admission-planner:116',
        }),
      ),
    );
    await first;
    expect(syncBusy.value).toBe(false);
    expect(fetch).toHaveBeenCalledTimes(2);
  } finally {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  }
});
