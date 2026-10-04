import { computed, effect, signal } from '@preact/signals';
import { buildAbbrs } from '../lib/abbr';
import { todayTaipei } from '../lib/dates';
import { computeStatus } from '../gantt/status';
import type { Meta, Program, ProgramsFile } from '../types';
import { applyFilters, emptySelection, type Filters } from './filter';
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
/** 篩選條件以外，個別加入的系所 */
export const includes = signal<string[]>([]);
/** 個別隱藏的系所 */
export const excludes = signal<string[]>([]);
export const scale = signal<Scale>(window.matchMedia('(max-width: 639px)').matches ? 'month' : 'week');
export const theme = signal<Theme>('system');
export const calendarId = signal<string | null>(null);
/** 濃縮模式：資訊欄只留「師大資工＋連結」與即時狀態 */
export const compact = signal(false);
export const today = signal(todayTaipei());

/** 桌機的側欄偏好（存 cookie）；窄螢幕一律預設收合 */
export const sidebarPref = signal<boolean>(true);
export const sidebarOpen = signal<boolean>(!narrow());

export const detailId = signal<string | null>(null);
export const linksId = signal<string | null>(null);
export const modal = signal<null | 'calendar' | 'settings'>(null);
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
export const excludeSet = computed(() => new Set(excludes.value));
export const includeSet = computed(() => new Set(includes.value));

/** 只依篩選條件（不含個別調整） */
export const filtered = computed(() => (data.value ? applyFilters(data.value.programs, filters.value) : []));
const filteredSet = computed(() => new Set(filtered.value.map((p) => p.id)));

export const statuses = computed(() => {
  const t = today.value;
  return new Map((data.value?.programs ?? []).map((p) => [p.id, computeStatus(p, t)]));
});

/** 我的清單 =（篩選結果 ∪ 個別加入）− 個別隱藏 */
export const myList = computed(() => {
  const ex = excludeSet.value;
  const out = filtered.value.filter((p) => !ex.has(p.id));
  const fs = filteredSet.value;
  for (const id of includes.value) {
    const p = byId.value.get(id);
    if (p && !fs.has(id) && !ex.has(id)) out.push(p);
  }
  return out;
});

const cmpName = (a: Program, b: Program) =>
  a.school.localeCompare(b.school, 'zh-Hant') || a.deptDisplay.localeCompare(b.deptDisplay, 'zh-Hant');

/** 畫面上的列：我的清單再套搜尋，依最近要發生的事排序 */
export const visible = computed(() => {
  const q = query.value.trim();
  let list = myList.value;
  if (q) {
    const hit = new Set(applyFilters(list, { sel: emptySelection(), showNotOffered: true }, q).map((p) => p.id));
    list = list.filter((p) => hit.has(p.id));
  }
  const st = statuses.value;
  return [...list].sort((a, b) => st.get(a.id)!.key - st.get(b.id)!.key || cmpName(a, b));
});

export function hideProgram(id: string) {
  includes.value = includes.value.filter((x) => x !== id);
  if (filteredSet.value.has(id) && !excludeSet.value.has(id)) excludes.value = [...excludes.value, id];
}

export function addProgram(id: string) {
  excludes.value = excludes.value.filter((x) => x !== id);
  if (!filteredSet.value.has(id) && !includeSet.value.has(id)) includes.value = [...includes.value, id];
}

export const inMyList = (id: string) =>
  !excludeSet.value.has(id) && (filteredSet.value.has(id) || includeSet.value.has(id));

// ── 主題 ───────────────────────────────────────────
const THEME_COLOR: Record<Exclude<Theme, 'system'>, string> = {
  light: '#fbfaf8',
  dark: '#1e1f23',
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
  filters.value = { sel: s.sel, showNotOffered: s.showNotOffered };
  includes.value = migrateIds(s.includes, aliases, valid).favorites;
  excludes.value = migrateIds(s.excludes, aliases, valid).favorites;
  theme.value = s.theme;
  if (s.scale) scale.value = s.scale;
  calendarId.value = s.calendarId;
  compact.value = s.compact;
  if (s.sidebar !== null) {
    sidebarPref.value = s.sidebar;
    if (!narrow()) sidebarOpen.value = s.sidebar;
  }
}

export function hydrate(m: Meta | null) {
  const raw = readCookie();
  applySettings(raw ? deserialize(raw) : defaultSettings(), m);
  cookieWarning.value = !cookiesEnabled();
  hydrated = true;
}

export const currentSettings = (): Settings => ({
  sel: filters.value.sel,
  showNotOffered: filters.value.showNotOffered,
  includes: includes.value,
  excludes: excludes.value,
  theme: theme.value,
  scale: scale.value,
  calendarId: calendarId.value,
  sidebar: sidebarPref.value,
  compact: compact.value,
});

let saveTimer: ReturnType<typeof setTimeout> | undefined;
effect(() => {
  const value = serialize(currentSettings());
  if (!hydrated) return;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    if (!writeCookie(value)) showToast('設定過大，無法存入 cookie，請減少個別加入或隱藏的系所', 'error');
  }, 300);
});

/** 跨午夜時更新今天 */
function tick() {
  const t = todayTaipei();
  if (t !== today.value) today.value = t;
}
setInterval(tick, 60_000);
document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && tick());
