import {PROFILE_KEY} from '../src/state/profile';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { batch } from '@preact/signals';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildPrograms, parseSheetCsv, toFile } from '../scripts/build';
import { emptySelection, tok } from '../src/state/filter';
import { COOKIE, defaultSettings, serialize, SETTINGS_KEY } from '../src/state/persist';
import { serializeTransfer } from '../src/state/transfer';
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
    const saved = JSON.parse(storage.get(PROFILE_KEY)!);
    expect(saved.settings.watchlist).toEqual(['target']);
    expect(saved.portfolio.target).toEqual(['https://example.com/latest']);
  });

  it('只有cookie可用時拒絕匯入，不改原選校', () => {
    storage.clear();
    store.hydrate(null);
    const before = [...store.watchlist.value];
    storageApi.setItem.mockImplementation(() => { throw new Error('Storage disabled'); });
    expect(() => store.importSettings('f:target.t:l.n:0')).toThrow('Storage disabled');
    expect(store.watchlist.value).toEqual(before);
  });

  it('本機舊設定因容量限制無法更新時會顯示保存失敗', () => {
    expect(storage.has(PROFILE_KEY)).toBe(true);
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
    storage.delete(PROFILE_KEY);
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
    expect(storage.has(PROFILE_KEY)).toBe(true);
  });
});

it('完整備份拒絕覆寫另一分頁較新版本', () => {
  const backup = store.exportPlanner();
  const latest = JSON.parse(storage.get(PROFILE_KEY)!);
  latest.revision = 999;
  storage.set(PROFILE_KEY, JSON.stringify(latest));
  expect(() => store.importPlanner(backup)).toThrow('其他分頁已更新');
  expect(JSON.parse(storage.get(PROFILE_KEY)!).revision).toBe(999);
});

it('偏好cookie不包含私人選校、進度或優待身分', () => {
  store.watchlist.value = ['target'];
  store.todo.value = {target:3};
  store.identity.value = 'low';
  vi.advanceTimersByTime(300);
  const cookie = cookies.get(COOKIE)!;
  expect(cookie).not.toMatch(/(?:^|\.)(?:f|q|i|g):/);
});

describe('保存與恢復回歸 BUG-01/02/04/05/06/11 SEC-02',()=>{
  it('主key配額失敗時匯入的立即、debounce、重載與備份均保留原值',()=>{
    const before=store.exportPlanner(),disk=storage.get(PROFILE_KEY);
    storageApi.setItem.mockImplementation((key,value)=>{if(key===PROFILE_KEY)throw Error('quota');storage.set(key,value);});
    expect(()=>store.importSettings('f:target.t:l.n:0')).toThrow();expect(store.exportPlanner()).toBe(before);vi.advanceTimersByTime(350);expect(storage.get(PROFILE_KEY)).toBe(disk);store.hydrate(null);expect(store.watchlist.value).toEqual([]);
  });
  it('選校、進度與費用寫失敗不提交畫面，候選可下載',()=>{
    storageApi.setItem.mockImplementation(()=>{throw Error('quota');});store.toggleWatch('target');expect(store.watchlist.value).toEqual([]);
    store.setTodoStep('target',2);expect(store.todo.value).toEqual({});store.setFeeOverride('target',900);expect(store.feeOverrides.value).toEqual({});expect(JSON.parse(store.exportPending()).profile.feeOverrides.target).toBe(900);
  });
  it('未知校系連結、身分及進度進待對應集合並往返',()=>{
    const settings=defaultSettings();settings.watchlist=['gone'];settings.todo={gone:3};settings.dropped=['gone'];store.importSettings(serializeTransfer(settings,{portfolio:{gone:['http://example.com/legacy']},feeOverrides:{gone:500}}));
    expect(store.watchlist.value).toEqual([]);const u=store.legacyUnresolved.value[0];expect(u).toMatchObject({programId:'gone',wasWatched:true,wasDropped:true,todo:3,feeOverride:500,portfolio:['http://example.com/legacy']});vi.advanceTimersByTime(350);store.hydrate(null);expect(store.legacyUnresolved.value).toEqual([u]);store.importPlanner(store.exportPlanner());expect(store.legacyUnresolved.value).toEqual([u]);
  });
  it('未來版本鎖住所有一般入口及背景保存，匯出維持原bytes',()=>{
    const raw='{"version":99,"academicYear":116,"revision":77,"private":"keep"}';storage.set(PROFILE_KEY,raw);store.hydrate(null);store.toggleWatch('target');store.setTodoStep('target',2);store.setFeeOverride('target',9);expect(()=>store.importSettings('t:l.n:0')).toThrow();vi.advanceTimersByTime(500);events.get('pagehide')!();expect(storage.get(PROFILE_KEY)).toBe(raw);expect(store.exportPlanner()).toBe(raw);
  });
  it('reset先寫空權威profile，舊key清除失敗後重載不復活',()=>{
    storage.set('sap_settings_v1_116','f:target.t:l.n:0');const original=storageApi.removeItem;storageApi.removeItem=()=>{throw Error('remove denied');};try{expect(store.resetSettings()).toBe(false);store.hydrate(null);expect(store.watchlist.value).toEqual([]);expect(JSON.parse(storage.get(PROFILE_KEY)!).version).toBe(3);}finally{storageApi.removeItem=original;}
  });
  it('V2 application alias後資料、狀態、日期與備註仍可見',()=>{
    storage.delete(PROFILE_KEY);const settings=defaultSettings();settings.watchlist=['old'];const prep={version:1,materials:{},applications:{'116:old':{i:{id:'i',title:'作品',materialId:null,status:'ready',plannedDate:'2026-12-05',note:'keep'}}},compareSelection:['old']};storage.set('sap_profile_v2_116',JSON.stringify({version:2,academicYear:116,revision:5,settings:serializeTransfer(settings,{portfolio:{},feeOverrides:{}}),preparation:prep}));store.hydrate({idAliases:{old:'target'}} as unknown as import('../src/types').Meta);expect(store.preparation.value.applications['116:target'].i).toMatchObject({status:'ready',note:'keep',plannedDate:'2026-12-05'});expect(store.preparation.value.compareSelection).toEqual(['target']);
  });
  it('十個alias連結不截斷，遷移停止並保留原bytes',()=>{
    storage.delete(PROFILE_KEY);const settings=defaultSettings();settings.watchlist=['a','b'];const raw=serializeTransfer(settings,{portfolio:{a:Array.from({length:5},(_,i)=>`https://example.com/a${i}`),b:Array.from({length:5},(_,i)=>`https://example.com/b${i}`)},feeOverrides:{}});storage.set(SETTINGS_KEY,raw);store.hydrate({idAliases:{a:'target',b:'target'}} as unknown as import('../src/types').Meta);expect(store.recovery.value).toBe(true);expect(store.exportPlanner()).toBe(raw);expect(storage.has(PROFILE_KEY)).toBe(false);
  });
  it('有效profile冷啟動立即縮小舊完整cookie',()=>{cookies.set(COOKIE,'f:target.q:target-3.i:l.g:private.t:b.n:0');store.hydrate(null);expect(cookies.get(COOKIE)).not.toMatch(/(?:^|\.)(?:f|q|i|g):/);});
  it('移出觀察時同交易清比較，重加保留資料但不恢復比較',()=>{store.addToWatch(['target','keep']);const prep=structuredClone(store.preparation.value);prep.compareSelection=['target','keep'];prep.applications['116:target']={i:{id:'i',title:'keep',materialId:null,status:'ready',plannedDate:'',note:''}};store.commitPreparation(prep);store.toggleWatch('target');expect(store.preparation.value.compareSelection).toEqual(['keep']);store.toggleWatch('target');expect(store.preparation.value.compareSelection).toEqual(['keep']);expect(store.preparation.value.applications['116:target'].i.title).toBe('keep');});
  it('跨版本舊頁在V3關閉期間寫入，重開可偵測',()=>{storage.delete(PROFILE_KEY);const raw=JSON.stringify({version:2,academicYear:116,revision:1,settings:serializeTransfer(defaultSettings(),{portfolio:{},feeOverrides:{}}),preparation:{version:1,materials:{},applications:{},compareSelection:[]}});storage.set('sap_profile_v2_116',raw);store.hydrate(null);const changed=JSON.parse(raw);changed.settings=serializeTransfer({...defaultSettings(),watchlist:['target']},{portfolio:{},feeOverrides:{}});storage.set('sap_profile_v2_116',JSON.stringify(changed));store.hydrate(null);expect(store.externalUpdate.value).toBe(true);expect(store.watchlist.value).toEqual([]);});
});
it('T31/S01 原站namespace、cookie哨兵在新版匯入及reset後保留',()=>{storage.set('sag_settings_v1_116','original');storage.set('sag_portfolio_116','original-links');cookies.set('sag_ui_116','original-cookie');store.importSettings('f:target.t:l.n:0');store.resetSettings();store.hydrate(null);expect(storage.get('sag_settings_v1_116')).toBe('original');expect(storage.get('sag_portfolio_116')).toBe('original-links');expect(cookies.get('sag_ui_116')).toBe('original-cookie');});
it('T05 stale reset及legacy匯入保留別頁最新資料',()=>{const latest=JSON.parse(storage.get(PROFILE_KEY)!);latest.revision+=50;storage.set(PROFILE_KEY,JSON.stringify(latest));expect(store.resetSettings()).toBe(false);expect(()=>store.importSettings('f:target.t:l.n:0')).toThrow('其他分頁');expect(JSON.parse(storage.get(PROFILE_KEY)!).revision).toBe(latest.revision);});
it('S10 舊debounce與新資料提交共用最新profile，不回寫舊快照',()=>{store.theme.value='tea';const p=structuredClone(store.preparation.value);p.applications['116:target']={i:{id:'i',title:'最新資料',materialId:null,status:'ready',plannedDate:'',note:''}};store.commitPreparation(p);vi.advanceTimersByTime(500);expect(JSON.parse(storage.get(PROFILE_KEY)!).preparation.applications['116:target'].i.title).toBe('最新資料');store.hydrate(null);expect(store.preparation.value.applications['116:target'].i.title).toBe('最新資料');});
it('NEW-001 使用中權威key變成未來版，同revision也不可覆寫',()=>{const raw=JSON.stringify({version:99,revision:JSON.parse(storage.get(PROFILE_KEY)!).revision,academicYear:116});storage.set(PROFILE_KEY,raw);store.toggleWatch('target');expect(store.recovery.value).toBe(true);expect(storage.get(PROFILE_KEY)).toBe(raw);expect(store.exportPlanner()).toBe(raw);});
it('T17 V3冷啟動與延後提醒的seen只在顯示後寫入',async()=>{const exam={kind:'date',start:'2026-12-20',end:'2026-12-20',tentative:false} as const;store.data.value=toFile([{...target,phases:{...target.phases,exam}},{...keep,phases:{...keep.phases,exam}}]);store.today.value='2026-12-05';store.importSettings('f:target,keep.t:l.n:0');store.modal.value='settings';store.hydrate(null);expect(storage.get('sap_clash_seen_116')).toBeUndefined();store.modal.value=null;await Promise.resolve();expect(store.modal.value).toBe('clash');expect(storage.get('sap_clash_seen_116')).toBeUndefined();store.markClashSeen();expect(storage.get('sap_clash_seen_116')).toBe('2026-12-05');});
it('S02 V1只帶一個私人集合時只取代該集合',()=>{store.watchlist.value=['target'];store.setPortfolio('target',['https://example.com/keep']);store.setFeeOverride('target',800);store.importSettings(JSON.stringify({version:1,settings:serialize({...defaultSettings(),watchlist:['target']}),feeOverrides:{target:700}}));expect(store.portfolio.value.target).toEqual(['https://example.com/keep']);expect(store.feeOverrides.value.target).toBe(700);});
it('舊分散集合超限時保留原始bytes，恢復匯出包含兩個來源',()=>{storage.clear();const raw=JSON.stringify({target:Array.from({length:6},(_,i)=>`http://example.com/${i}`)});storage.set('sap_portfolio_116',raw);storage.set('sap_fee_override_116',JSON.stringify({target:700}));store.hydrate(null);expect(store.recovery.value).toBe(true);expect(JSON.parse(store.exportPlanner()).portfolioRaw).toBe(raw);expect(storage.has(PROFILE_KEY)).toBe(false);});
it('S02/S03 複合編碼日曆ID匯入後清空；S05 舊匯入保留未觀察資料',()=>{store.addToWatch(['target','keep']);const prep=structuredClone(store.preparation.value);prep.applications['116:keep']={i:{id:'i',title:'保留B資料',materialId:null,status:'ready',plannedDate:'2026-12-07',note:'B note'}};prep.compareSelection=['target','keep'];store.commitPreparation(prep);const settings={...defaultSettings(),watchlist:['target'],calendarId:'user%name@group.calendar.google.com'};store.importSettings(serializeTransfer(settings,{portfolio:{target:['https://example.com/a']},feeOverrides:{target:600}}));expect(store.calendarId.value).toBeNull();expect(store.preparation.value.compareSelection).toEqual(['target']);expect(store.preparation.value.applications['116:keep'].i).toMatchObject({note:'B note',plannedDate:'2026-12-07',status:'ready'});});
it.each(['{bad','{"version":99}'])('S08 損壞或未來profile保留raw：%s',raw=>{storage.set(PROFILE_KEY,raw);store.hydrate(null);store.setTodoStep('target',2);vi.advanceTimersByTime(350);expect(store.exportPlanner()).toBe(raw);expect(storage.get(PROFILE_KEY)).toBe(raw);});

it('資料提交格式無效時保留已提交資料與記憶體',()=>{
 const raw=storage.get(PROFILE_KEY);const before=JSON.stringify(store.preparation.value);
 const prep=structuredClone(store.preparation.value);prep.applications['116:target']={i:{id:'i',title:'資料',status:'todo',materialId:null,plannedDate:'2026-02-30',note:''}};
 expect(()=>store.commitPreparation(prep)).toThrow('資料進度、日期或引用無效');
 expect(storage.get(PROFILE_KEY)).toBe(raw);expect(JSON.stringify(store.preparation.value)).toBe(before);
});
it('資料提交統一先檢查已保存版本，再驗證候選資料',()=>{
 const latest=JSON.parse(storage.get(PROFILE_KEY)!);latest.revision+=1;storage.set(PROFILE_KEY,JSON.stringify(latest));
 const prep=structuredClone(store.preparation.value);prep.applications['116:target']={i:{id:'i',title:'',status:'todo',materialId:null,plannedDate:'',note:''}};
 expect(()=>store.commitPreparation(prep)).toThrow('其他分頁已更新');
 expect(JSON.parse(storage.get(PROFILE_KEY)!).revision).toBe(latest.revision);
});
