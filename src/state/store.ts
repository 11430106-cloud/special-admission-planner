import { computed, effect, signal } from '@preact/signals';
import { buildAbbrs } from '../lib/abbr';
import { findClashes, newClashes } from '../lib/clash';
import type { FeesFile, Identity } from '../lib/fees';
import { todayTaipei } from '../lib/dates';
import { computeStatus } from '../gantt/status';
import type { Meta, Program, ProgramsFile } from '../types';
import { applyFilters, emptySelection, hasAnyFilter, sanitizeSelection, type Filters } from './filter';
import {
  cookiesEnabled,
  defaultSettings,
  deserialize,
  migrateIds,
  readCookie,
  serialize,
  writeCookie,
  type Scale,
  type Settings,
  type Theme,
} from './persist';

const narrow = () => window.matchMedia('(max-width: 1023px)').matches;

export const data = signal<ProgramsFile | null>(null);
export const meta = signal<Meta | null>(null);
export const loadError = signal<string | null>(null);

export const filters = signal<Filters>({ sel: emptySelection(), showNotOffered: false });
export const query = signal('');
/** 觀察清單（明確列出的系所） */
export const watchlist = signal<string[]>([]);
export const WATCH_MAX = 400;
export const scale = signal<Scale>(window.matchMedia('(max-width: 639px)').matches ? 'month' : 'week');
export const theme = signal<Theme>('system');
export const calendarId = signal<string | null>(null);
/** 各校報名費（public/data/fees.json） */
export const fees = signal<FeesFile | null>(null);
/** 報名費優待身分，存 cookie */
export const identity = signal<Identity>('general');

// 使用者自行輸入的報名費：每個瀏覽器自己的便利設定，存 localStorage
const FEE_KEY = 'sag_fee_override';
function loadOverrides(): Record<string, number> {
  try {
    const v = JSON.parse(localStorage.getItem(FEE_KEY) ?? '{}');
    return v && typeof v === 'object' ? v : {};
  } catch {
    return {};
  }
}
export const feeOverrides = signal<Record<string, number>>(loadOverrides());
export function setFeeOverride(id: string, value: number | null) {
  const next = { ...feeOverrides.value };
  if (value === null || Number.isNaN(value)) delete next[id];
  else next[id] = Math.max(0, Math.round(value));
  feeOverrides.value = next;
  try {
    localStorage.setItem(FEE_KEY, JSON.stringify(next));
  } catch {
    /* 無法保存時只在本次有效 */
  }
}

/** 待辦進度（cookie）與待辦欄開關 */
export const todo = signal<Record<string, number>>({});
export const todoOn = signal(true);
export function setTodoStep(id: string, step: number) {
  const next = { ...todo.value };
  if (step > 0) next[id] = step;
  else delete next[id];
  todo.value = next;
}

// 備審連結：網址太長放不進 cookie，存 localStorage；每個系最多 5 個
const PORTFOLIO_KEY = 'sag_portfolio';
export const PORTFOLIO_MAX = 5;
function loadPortfolio(): Record<string, string[]> {
  try {
    const v = JSON.parse(localStorage.getItem(PORTFOLIO_KEY) ?? '{}');
    if (!v || typeof v !== 'object') return {};
    // 舊版只存一個字串
    return Object.fromEntries(
      Object.entries(v as Record<string, unknown>).flatMap(([id, x]) => {
        const list = (Array.isArray(x) ? x : [x]).filter((u): u is string => typeof u === 'string' && !!u);
        return list.length ? [[id, list.slice(0, PORTFOLIO_MAX)]] : [];
      }),
    );
  } catch {
    return {};
  }
}
export const portfolio = signal<Record<string, string[]>>(loadPortfolio());
export const portfolioId = signal<string | null>(null);
export function setPortfolio(id: string, urls: string[]) {
  const next = { ...portfolio.value };
  if (urls.length) next[id] = urls.slice(0, PORTFOLIO_MAX);
  else delete next[id];
  portfolio.value = next;
  try {
    localStorage.setItem(PORTFOLIO_KEY, JSON.stringify(next));
  } catch {
    showToast('無法保存備審連結', 'error');
  }
}

/** 濃縮模式：資訊欄只留「師大資工＋連結」與即時狀態 */
export const compact = signal(false);
/** 使用者是否手動切換過濃縮模式；沒有時手機預設開啟 */
const compactExplicit = signal(false);
const isPhone = () => window.matchMedia('(max-width: 639px)').matches;
export function setCompact(on: boolean) {
  compact.value = on;
  compactExplicit.value = true;
}
export const today = signal(todayTaipei());

/** 桌機的側欄偏好（存 cookie）；窄螢幕一律預設收合 */
export const sidebarPref = signal<boolean>(true);
export const sidebarOpen = signal<boolean>(!narrow());

export const detailId = signal<string | null>(null);
export const linksId = signal<string | null>(null);
export const modal = signal<null | 'calendar' | 'settings' | 'fees' | 'clash'>(null);
export const toast = signal<{ text: string; tone?: 'error' | 'ok' } | null>(null);
export const cookieWarning = signal(false);

let toastTimer: ReturnType<typeof setTimeout> | undefined;
export function showToast(text: string, tone?: 'error' | 'ok', ms = 3500) {
  toast.value = { text, tone };
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (toast.value = null), ms);
}

export function setSidebar(open: boolean) {
  sidebarOpen.value = open;
  if (!narrow()) sidebarPref.value = open;
}

/** 濃縮模式簡稱（全體資料一起算，確保不重名） */
export const abbrs = computed(() => buildAbbrs(data.value?.programs ?? []));

export const byId = computed(() => new Map((data.value?.programs ?? []).map((p) => [p.id, p])));
export const watchSet = computed(() => new Set(watchlist.value));

/** 篩選結果 */
export const filtered = computed(() => (data.value ? applyFilters(data.value.programs, filters.value) : []));
export const statuses = computed(() => {
  const t = today.value;
  return new Map((data.value?.programs ?? []).map((p) => [p.id, computeStatus(p, t)]));
});

/** 觀察清單內的系所（不受篩選條件影響） */
export const watched = computed(() =>
  watchlist.value.map((id) => byId.value.get(id)).filter((p): p is Program => !!p),
);

/** 觀察清單內考試日期重疊的系所 */
export const clashes = computed(() => findClashes(watched.value, today.value));

/** 撞期視窗：all = 全部（每日提醒或手動開啟），否則只列這些系所在的組 */
export const clashView = signal<{ focus: string[] | null; daily: boolean }>({ focus: null, daily: false });
export const clashDaily = signal(true);

export function openClash(focus: string[] | null = null, daily = false) {
  clashView.value = { focus, daily };
  modal.value = 'clash';
}

/** 加入觀察清單後若產生撞期就跳出視窗 */
function notifyClash(added: string[]) {
  queueMicrotask(() => {
    const fresh = newClashes(clashes.peek(), new Set(added));
    if (fresh.length) openClash(fresh.map((c) => c.id));
  });
}

// 每天第一次開啟：有撞期就跳出（可在視窗內關閉此提醒）
const CLASH_SEEN_KEY = 'sag_clash_seen';
function dailyClashCheck() {
  if (!clashDaily.value || !clashes.value.list.length || modal.peek()) return;
  let seen: string | null = null;
  try {
    seen = localStorage.getItem(CLASH_SEEN_KEY);
  } catch {
    /* 無法讀取時照樣提醒 */
  }
  if (seen === today.value) return;
  try {
    localStorage.setItem(CLASH_SEEN_KEY, today.value);
  } catch {
    /* 無法保存時只在本次有效 */
  }
  openClash(null, true);
}

const cmpName = (a: Program, b: Program) =>
  a.school.localeCompare(b.school, 'zh-Hant') || a.deptDisplay.localeCompare(b.deptDisplay, 'zh-Hant');

const searchHit = (list: Program[], q: string) => {
  if (!q) return list;
  const hit = new Set(applyFilters(list, { sel: emptySelection(), showNotOffered: true }, q).map((p) => p.id));
  return list.filter((p) => hit.has(p.id));
};
const byUrgency = (list: Program[]) => {
  const st = statuses.value;
  return [...list].sort((a, b) => st.get(a.id)!.key - st.get(b.id)!.key || cmpName(a, b));
};

/** 甘特圖的列：觀察清單（正常）在上，篩選或搜尋到但未加入的（半透明預覽）在下 */
export const rows = computed(() => {
  const q = query.value.trim();
  const ws = watchSet.value;
  const watchedRows = byUrgency(searchHit(watched.value, q));
  const filtering = hasAnyFilter(filters.value) || !!q;
  const preview = filtering ? byUrgency(searchHit(filtered.value, q).filter((p) => !ws.has(p.id))) : [];
  return { watched: watchedRows, preview };
});

export const visible = computed(() => [...rows.value.watched, ...rows.value.preview]);

/** 沒進入複試（或未錄取）而移出觀察清單的系：報名費計算仍列入，只算第一階段 */
export const dropped = signal<string[]>([]);
export const droppedPrograms = computed(() =>
  dropped.value.map((id) => byId.value.get(id)).filter((p): p is Program => !!p),
);
export function dropFromWatch(id: string) {
  removeFromWatch([id]);
  if (!dropped.value.includes(id)) dropped.value = [...dropped.value, id];
}
export function undrop(id: string) {
  dropped.value = dropped.value.filter((x) => x !== id);
}

export function toggleWatch(id: string) {
  if (watchSet.value.has(id)) {
    watchlist.value = watchlist.value.filter((x) => x !== id);
    return;
  }
  if (watchlist.value.length >= WATCH_MAX) {
    showToast(`觀察清單最多 ${WATCH_MAX} 個`, 'error');
    return;
  }
  notifyClash([id]);
  undrop(id);
  watchlist.value = [...watchlist.value, id];
}

/** 把多個系所一次移出觀察清單，回傳實際移除數 */
export function removeFromWatch(ids: string[]): number {
  const drop = new Set(ids);
  const before = watchlist.value.length;
  watchlist.value = watchlist.value.filter((id) => !drop.has(id));
  return before - watchlist.value.length;
}

/** 把多個系所一次加入觀察清單，回傳實際新增數 */
export function addToWatch(ids: string[]): number {
  const set = new Set(watchlist.value);
  const add = ids.filter((id) => !set.has(id));
  const room = WATCH_MAX - set.size;
  const taken = add.slice(0, Math.max(0, room));
  if (taken.length) notifyClash(taken);
  if (taken.some((id) => dropped.value.includes(id))) dropped.value = dropped.value.filter((id) => !taken.includes(id));
  watchlist.value = [...watchlist.value, ...taken];
  if (taken.length < add.length) showToast(`觀察清單最多 ${WATCH_MAX} 個，已加入 ${taken.length} 個`, 'error');
  return taken.length;
}

// ── 主題 ───────────────────────────────────────────
const THEME_COLOR: Record<Exclude<Theme, 'system'>, string> = {
  light: '#f7f5f0',
  dark: '#171614',
  tea: '#d9431f',
  'lemon-tea': '#f9cd1c',
};
effect(() => {
  const t = theme.value;
  const root = document.documentElement;
  if (t === 'system') delete root.dataset.theme;
  else root.dataset.theme = t;
  const dark = window.matchMedia('(prefers-color-scheme: dark)').matches;
  const color = t === 'system' ? (dark ? THEME_COLOR.dark : THEME_COLOR.light) : THEME_COLOR[t];
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', color);
});

// ── 設定持久化 ─────────────────────────────────────
let hydrated = false;

export function applySettings(s: Settings, m: Meta | null) {
  const valid = new Set((data.value?.programs ?? []).map((p) => p.id));
  const aliases = m?.idAliases ?? meta.value?.idAliases ?? {};
  const sel = data.value ? sanitizeSelection(s.sel, data.value.options) : s.sel;
  filters.value = { sel, showNotOffered: s.showNotOffered };
  watchlist.value = migrateIds(s.watchlist, aliases, valid).favorites;
  todo.value = Object.fromEntries(
    Object.entries(s.todo).flatMap(([id, n]) => {
      const to = migrateIds([id], aliases, valid).favorites[0];
      return to ? [[to, n]] : [];
    }),
  );
  todoOn.value = s.todoOn;
  dropped.value = migrateIds(s.dropped, aliases, valid).favorites;
  theme.value = s.theme;
  if (s.scale) scale.value = s.scale;
  calendarId.value = s.calendarId;
  compact.value = s.compact ?? isPhone();
  compactExplicit.value = s.compact !== null;
  identity.value = s.identity;
  clashDaily.value = s.clashDaily;
  if (s.sidebar !== null) {
    sidebarPref.value = s.sidebar;
    if (!narrow()) sidebarOpen.value = s.sidebar;
  }
}

export function hydrate(m: Meta | null) {
  const raw = readCookie();
  applySettings(raw ? deserialize(raw) : defaultSettings(), m);
  cookieWarning.value = !cookiesEnabled();
  if (!watchlist.value.length) sidebarOpen.value = true;
  hydrated = true;
  dailyClashCheck();
}

export const currentSettings = (): Settings => ({
  sel: filters.value.sel,
  showNotOffered: filters.value.showNotOffered,
  watchlist: watchlist.value,
  theme: theme.value,
  scale: scale.value,
  calendarId: calendarId.value,
  sidebar: sidebarPref.value,
  compact: compactExplicit.value ? compact.value : null,
  identity: identity.value,
  clashDaily: clashDaily.value,
  todoOn: todoOn.value,
  todo: todo.value,
  dropped: dropped.value,
});

let saveTimer: ReturnType<typeof setTimeout> | undefined;
effect(() => {
  const value = serialize(currentSettings());
  if (!hydrated) return;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    if (!writeCookie(value)) showToast('設定過大，無法存入 cookie，請減少觀察清單', 'error');
  }, 300);
});

/** 跨午夜時更新今天 */
function tick() {
  const t = todayTaipei();
  if (t !== today.value) {
    today.value = t;
    dailyClashCheck();
  }
}
setInterval(tick, 60_000);
document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && tick());
