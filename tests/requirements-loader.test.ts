import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  loadRequirements, requirements, requirementsError, requirementsStatus,
} from '../src/preparation/requirements';

const valid = readFileSync('public/data/requirements.json', 'utf8');
afterEach(() => vi.unstubAllGlobals());
describe('校方要求載入錯誤', () => {
  it.each([404, 500])('保留 HTTP %s 原因並維持載入失敗狀態', async (status) => {
    vi.stubGlobal('fetch', async () => new Response('not available', { status }));
    await loadRequirements();
    expect(requirementsStatus.value).toBe('error');
    expect(requirements.value).toBeNull();
    expect(requirementsError.value?.message).toBe(`要求資料 HTTP ${status}`);
  });
  it('網路錯誤保留原本的 Error 物件', async () => {
    const error = new TypeError('network offline');
    vi.stubGlobal('fetch', async () => { throw error; });
    await loadRequirements();
    expect(requirementsStatus.value).toBe('error');
    expect(requirementsError.value).toBe(error);
  });
  it('保留 JSON 解析錯誤類型', async () => {
    vi.stubGlobal('fetch', async () => new Response('{invalid'));
    await loadRequirements();
    expect(requirementsStatus.value).toBe('error');
    expect(requirements.value).toBeNull();
    expect(requirementsError.value).toBeInstanceOf(SyntaxError);
  });
  it('保留資料格式驗證訊息', async () => {
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ schemaVersion: 99 })));
    await loadRequirements();
    expect(requirementsStatus.value).toBe('error');
    expect(requirementsError.value?.message).toBe('要求資料版本無效');
  });
  it('重新載入時清除舊錯誤，成功後提供通過驗證的資料', async () => {
    vi.stubGlobal('fetch', async () => { throw new Error('offline'); });
    await loadRequirements();
    let resolve!: (response: Response) => void;
    vi.stubGlobal('fetch', () => new Promise<Response>((done) => { resolve = done; }));
    const pending = loadRequirements();
    expect(requirementsStatus.value).toBe('loading');
    expect(requirementsError.value).toBeNull();
    resolve(new Response(valid));await pending;
    expect(requirementsStatus.value).toBe('ready');
    expect(requirements.value?.schemaVersion).toBe(1);
    expect(Object.keys(requirements.value!.programs)).toHaveLength(3);
    expect(requirementsError.value).toBeNull();
  });
});
