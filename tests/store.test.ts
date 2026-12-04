import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { batch } from '@preact/signals';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildPrograms, parseSheetCsv, toFile } from '../scripts/build';
import { emptySelection, tok } from '../src/state/filter';
import { COOKIE, defaultSettings, serialize, SETTINGS_KEY } from '../src/state/persist';
import { parseTransfer, serializeTransfer } from '../src/state/transfer';
import type { Program } from '../src/types';

let store: typeof import('../src/state/store');
const storage = new Map<string, string>();
const cookies = new Map<string, string>();
const events = new Map<string, () => void>();
let cookiesAllowed = true;
const storageApi = {
  getItem: (key: string) => storage.get(key) ?? null,
  setItem: vi.fn((key: string, value: string) => { storage.set(key, value); }),
  removeItem: (key: string) => { storage.delete(key); },
};
const { programs } = buildPrograms(parseSheetCsv(readFileSync(resolve(__dirname, 'fixtures/sheet.csv'), 'utf8')), null);
const sample = programs[0];
const target: Program = { ...sample, id: 'target', school: '目標大學', deptDisplay: '搜尋學系', plan: '特殊選才' };
const keep: Program = { ...sample, id: 'keep', school: '保留大學', deptDisplay: '其他學系', plan: '特殊選才' };

beforeAll(async () => {
  vi.useFakeTimers();
  vi.stubGlobal('window', {
    matchMedia: () => ({ matches: false }),
    addEventListener: (name: string, callback: () => void) => events.set(name, callback),
  });
  vi.stubGlobal('location', { protocol: 'http:' });
  vi.stubGlobal('localStorage', storageApi);
  vi.stubGlobal('document', {
    get cookie() { return [...cookies].map(([key, value]) => `${key}=${value}`).join('; '); },
    set cookie(raw: string) {
      if (!cookiesAllowed) return;
      const [pair] = raw.split(';');
      const split = pair.indexOf('=');
      const key = pair.slice(0, split);
      if (raw.includes('Max-Age=0')) cookies.delete(key);
      else cookies.set(key, pair.slice(split + 1));
    },
    documentElement: { dataset: {} },
    querySelector: () => null,
    addEventListener: vi.fn(),
  });
  store = await import('../src/state/store');
});

afterAll(() => {
  vi.clearAllTimers();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

beforeEach(() => {
  vi.clearAllTimers();
  storage.clear();
  cookies.clear();
  cookiesAllowed = true;
  storageApi.setItem.mockImplementation((key, value) => { storage.set(key, value); });
  batch(() => {
    store.data.value = toFile([target, keep]);
    store.filters.value = { sel: emptySelection(), showNotOffered: false };
    store.query.value = '';
    store.watchlist.value = [];
    store.modal.value = null;
    store.meta.value = null;
    store.portfolio.value = {};
    store.feeOverrides.value = {};
    store.todo.value = {};
    store.dropped.value = [];
  });
  store.hydrate(null);
});

describe('搜尋與觀察清單批次操作', () => {
  it('批次加入只加入搜尋結果，與甘特圖預覽相同', () => {
    store.query.value = '目標搜尋';
    expect(store.rows.value.preview.map((p) => p.id)).toEqual(['target']);
    expect(store.filtered.value.map((p) => p.id)).toEqual(['target']);

    expect(store.addToWatch(store.filtered.value.map((p) => p.id))).toBe(1);
    expect(store.watchlist.value).toEqual(['target']);
    expect(store.rows.value.preview).toEqual([]);
    expect(store.rows.value.watched.map((p) => p.id)).toEqual(['target']);
  });

  it('批次移除保留搜尋範圍外已追蹤的校系', () => {
    store.watchlist.value = ['target', 'keep'];
    store.query.value = '目標搜尋';
    expect(store.removeFromWatch(store.filtered.value.map((p) => p.id))).toBe(1);
    expect(store.watchlist.value).toEqual(['keep']);
  });

  it('搜尋與側欄條件取交集，已追蹤校系仍維持原有顯示規則', () => {
    store.watchlist.value = ['target'];
    store.query.value = '目標搜尋';
    store.filters.value = { sel: { ...emptySelection(), school: [tok(keep.school)] }, showNotOffered: false };
    expect(store.filtered.value).toEqual([]);
    expect(store.rows.value.preview).toEqual([]);
    expect(store.rows.value.watched.map((p) => p.id)).toEqual(['target']);
  });

  it('零筆搜尋結果的批次操作不變更清單', () => {
    store.watchlist.value = ['keep'];
    store.query.value = '查無這間學校';
    expect(store.filtered.value).toEqual([]);
    expect(store.addToWatch(store.filtered.value.map((p) => p.id))).toBe(0);
    expect(store.removeFromWatch(store.filtered.value.map((p) => p.id))).toBe(0);
    expect(store.watchlist.value).toEqual(['keep']);
  });

  it('重複或已不存在的 ID 不會加入清單', () => {
    expect(store.addToWatch(['target', 'target', 'gone'])).toBe(1);
    store.toggleWatch('gone');
    expect(store.watchlist.value).toEqual(['target']);
  });

  it('到達上限時只加入剩餘名額，保留上限提示', () => {
    const all = Array.from({ length: 401 }, (_, i) => ({ ...target, id: `p${i}` }));
    store.data.value = toFile(all);
    store.watchlist.value = all.slice(0, 399).map((p) => p.id);
    expect(store.addToWatch(['p399', 'p400', 'p399'])).toBe(1);
    expect(store.watchlist.value).toHaveLength(400);
    expect(store.toast.value?.tone).toBe('error');
  });
});

describe('完整設定保存與匯入', () => {
  it('超過 cookie 大小的完整清單與進度仍可還原', () => {
    const all = Array.from({ length: 400 }, (_, i) => ({ ...target, id: `item${String(i).padStart(3, '0')}` }));
    store.data.value = toFile(all);
    store.watchlist.value = all.map((p) => p.id);
    store.todo.value = Object.fromEntries(all.map((p) => [p.id, 2]));
    vi.advanceTimersByTime(300);
    expect(serialize(store.currentSettings()).length).toBeGreaterThan(3800);
    expect(store.cookieWarning.value).toBe(false);
    store.watchlist.value = [];
    store.todo.value = {};
    store.hydrate(null);
    expect(store.watchlist.value).toHaveLength(400);
    expect(Object.keys(store.todo.value)).toHaveLength(400);
  });

  it('換裝置可還原清單、進度、備審連結與自訂費用', () => {
    store.watchlist.value = ['target'];
    store.todo.value = { target: 2 };
    store.setPortfolio('target', ['https://example.com/portfolio']);
    store.setFeeOverride('target', 850);
    const backup = store.exportSettings();
    expect(store.resetSettings()).toBe(true);
    store.importSettings(`https://example.com/#s=${encodeURIComponent(backup)}`);
    store.hydrate(null);
    expect(store.watchlist.value).toEqual(['target']);
    expect(store.todo.value).toEqual({ target: 2 });
    expect(store.portfolio.value).toEqual({ target: ['https://example.com/portfolio'] });
    expect(store.feeOverrides.value).toEqual({ target: 850 });
  });

  it('無效輸入與儲存失敗均保留匯入前的資料', () => {
    store.watchlist.value = ['target'];
    store.setPortfolio('target', ['https://example.com/portfolio']);
    const before = store.exportSettings();
    expect(() => store.importSettings('garbage')).toThrow();
    expect(store.exportSettings()).toBe(before);
    storageApi.setItem.mockImplementation(() => { throw new Error('QuotaExceededError'); });
    expect(() => store.importSettings('t:l.n:0')).toThrow();
    expect(store.exportSettings()).toBe(before);
  });

  it('清除所有設定後重載也不會復原舊的備審連結與費用', () => {
    storage.set('unrelated', '保留');
    storage.set('sap_portfolio_116', JSON.stringify({ target: 'https://example.com/old' }));
    storage.set('sap_fee_override_116', JSON.stringify({ target: 900 }));
    store.watchlist.value = ['target'];
    store.setPortfolio('target', ['https://example.com/new']);
    store.setFeeOverride('target', 850);
    store.scale.value = 'month';
    store.sidebarPref.value = false;
    expect(store.resetSettings()).toBe(true);
    store.hydrate(null);
    expect(store.watchlist.value).toEqual([]);
    expect(store.portfolio.value).toEqual({});
    expect(store.feeOverrides.value).toEqual({});
    expect(store.scale.value).toBe('week');
    expect(store.sidebarPref.value).toBe(true);
    expect(storage.has('sap_portfolio_116')).toBe(false);
    expect(storage.has('sap_fee_override_116')).toBe(false);
    expect(storage.get('unrelated')).toBe('保留');
  });

  it('cookie 被停用時仍可保存完整設定，離開頁面會立即保存最後的變更', () => {
    cookiesAllowed = false;
    store.watchlist.value = ['target'];
    store.setPortfolio('target', ['https://example.com/latest']);
    events.get('pagehide')!();
    expect(store.cookieWarning.value).toBe(false);
    const saved = parseTransfer(storage.get(SETTINGS_KEY)!);
    expect(saved.settings.watchlist).toEqual(['target']);
    expect(saved.personal?.portfolio.target).toEqual(['https://example.com/latest']);
  });

  it('只有cookie可用時提示新版完整保存失敗', () => {
    storage.clear();
    storageApi.setItem.mockImplementation(() => { throw new Error('Storage disabled'); });
    store.importSettings('f:target.t:l.n:0');
    expect(store.watchlist.value).toEqual(['target']);
    expect(store.theme.value).toBe('light');
    expect(store.cookieWarning.value).toBe(true);
  });

  it('本機舊設定因容量限制無法更新時會顯示保存失敗', () => {
    expect(storage.has(SETTINGS_KEY)).toBe(true);
    storageApi.setItem.mockImplementation(() => { throw new Error('QuotaExceededError'); });
    store.theme.value = 'tea';
    vi.advanceTimersByTime(300);
    expect(store.cookieWarning.value).toBe(true);
    expect(store.toast.value?.tone).toBe('error');
  });

  it('資料 ID 更新時，備審連結、進度及自訂費用一起遷移', () => {
    const settings = defaultSettings();
    settings.watchlist = ['old'];
    settings.todo = { old: 3 };
    storage.set(SETTINGS_KEY, serializeTransfer(settings, {
      portfolio: { old: ['https://example.com/work'] }, feeOverrides: { old: 600 },
    }));
    storage.delete('sap_profile_v2_116');
    const metadata = { idAliases: { old: 'target' } } as unknown as import('../src/types').Meta;
    store.hydrate(metadata);
    expect(store.watchlist.value).toEqual(['target']);
    expect(store.todo.value).toEqual({ target: 3 });
    expect(store.portfolio.value.target).toEqual(['https://example.com/work']);
    expect(store.feeOverrides.value.target).toBe(600);
  });

  it('舊版 cookie 與單一備審連結格式會轉存成完整設定', async () => {
    storage.clear();
    cookies.set(COOKIE, 'f:target.t:l.n:0');
    storage.set('sap_portfolio_116', JSON.stringify({ target: 'https://example.com/old' }));
    storage.set('sap_fee_override_116', JSON.stringify({ target: 850 }));
    vi.resetModules();
    const reloaded = await import('../src/state/store');
    reloaded.data.value = toFile([target, keep]);
    reloaded.hydrate(null);
    expect(reloaded.watchlist.value).toEqual(['target']);
    expect(reloaded.portfolio.value.target).toEqual(['https://example.com/old']);
    expect(reloaded.feeOverrides.value.target).toBe(850);
    expect(storage.has(SETTINGS_KEY)).toBe(true);
  });
});
