import { computed, effect, signal } from '@preact/signals';
import { todayTaipei } from '../lib/dates';
import { computeStatus } from '../gantt/status';
import type { Meta, Program, ProgramsFile } from '../types';
import { applyFilters, emptySelection, type Filters } from './filter';
import {
  cookiesEnabled,
  defaultSettings,
  deserialize,
  migrateFavorites,
  readCookie,
  serialize,
  writeCookie,
  type Scale,
  type Theme,
  type View,
} from './persist';

export type SortKey = 'urgency' | 'school' | 'register';

export const data = signal<ProgramsFile | null>(null);
export const meta = signal<Meta | null>(null);
export const loadError = signal<string | null>(null);

export const filters = signal<Filters>({ sel: emptySelection(), showNotOffered: false });
export const query = signal('');
export const favorites = signal<string[]>([]);
export const view = signal<View>('all');
export const sortKey = signal<SortKey>('urgency');
export const scale = signal<Scale>(window.matchMedia('(max-width: 639px)').matches ? 'month' : 'week');
export const theme = signal<Theme>('system');
export const calendarId = signal<string | null>(null);
export const today = signal(todayTaipei());

export const detailId = signal<string | null>(null);
export const linksId = signal<string | null>(null);
export const filterOpen = signal(false);
export const modal = signal<null | 'changelog' | 'calendar' | 'settings' | 'help'>(null);
export const toast = signal<{ text: string; tone?: 'error' | 'ok' } | null>(null);
export const missingFavorites = signal<string[]>([]);
export const cookieWarning = signal(false);

let toastTimer: ReturnType<typeof setTimeout> | undefined;
export function showToast(text: string, tone?: 'error' | 'ok', ms = 4000) {
  toast.value = { text, tone };
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (toast.value = null), ms);
}

export const byId = computed(() => new Map((data.value?.programs ?? []).map((p) => [p.id, p])));
export const favoriteSet = computed(() => new Set(favorites.value));

export const filtered = computed(() =>
  data.value ? applyFilters(data.value.programs, filters.value, query.value) : [],
);

export const statuses = computed(() => {
  const t = today.value;
  return new Map((data.value?.programs ?? []).map((p) => [p.id, computeStatus(p, t)]));
});

const firstStart = (p: Program) => (p.phases.register.kind === 'date' ? p.phases.register.start : '9999');

export const visible = computed(() => {
  let list: Program[];
  if (view.value === 'favorites') {
    const nq = query.value.trim();
    list = favorites.value.map((id) => byId.value.get(id)).filter((p): p is Program => !!p);
    if (nq) list = list.filter((p) => filtered.value.includes(p));
  } else list = filtered.value;
  const st = statuses.value;
  const cmpName = (a: Program, b: Program) =>
    a.school.localeCompare(b.school, 'zh-Hant') || a.deptDisplay.localeCompare(b.deptDisplay, 'zh-Hant');
  const sorted = [...list];
  if (sortKey.value === 'urgency') sorted.sort((a, b) => st.get(a.id)!.key - st.get(b.id)!.key || cmpName(a, b));
  else if (sortKey.value === 'register') sorted.sort((a, b) => firstStart(a).localeCompare(firstStart(b)) || cmpName(a, b));
  else sorted.sort(cmpName);
  return sorted;
});

export function toggleFavorite(id: string) {
  const s = new Set(favorites.value);
  if (s.has(id)) s.delete(id);
  else {
    if (s.size >= 200) {
      showToast('關注清單最多 200 個', 'error');
      return;
    }
    s.add(id);
  }
  favorites.value = [...s];
}

// ── 主題 ───────────────────────────────────────────
const THEME_COLOR: Record<Exclude<Theme, 'system'>, string> = {
  light: '#ffffff',
  dark: '#111318',
  tea: '#fbf6ef',
  'lemon-tea': '#fffcef',
};
effect(() => {
  const t = theme.value;
  const root = document.documentElement;
  if (t === 'system') delete root.dataset.theme;
  else root.dataset.theme = t;
  const dark = t === 'dark' || (t === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  const color = t === 'system' ? (dark ? THEME_COLOR.dark : THEME_COLOR.light) : THEME_COLOR[t];
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', color);
});

// ── 設定持久化 ─────────────────────────────────────
let hydrated = false;

export function hydrate(file: ProgramsFile, m: Meta | null) {
  const raw = readCookie();
  const s = raw ? deserialize(raw) : defaultSettings();
  const valid = new Set(file.programs.map((p) => p.id));
  const { favorites: favs, missing } = migrateFavorites(s.favorites, m?.idAliases ?? {}, valid);
  filters.value = { sel: s.sel, showNotOffered: s.showNotOffered };
  favorites.value = favs;
  view.value = favs.length ? s.view : 'all';
  theme.value = s.theme;
  if (s.scale) scale.value = s.scale;
  calendarId.value = s.calendarId;
  missingFavorites.value = missing;
  cookieWarning.value = !cookiesEnabled();
  hydrated = true;
}

let saveTimer: ReturnType<typeof setTimeout> | undefined;
effect(() => {
  const value = serialize({
    sel: filters.value.sel,
    showNotOffered: filters.value.showNotOffered,
    favorites: favorites.value,
    view: view.value,
    theme: theme.value,
    scale: scale.value,
    calendarId: calendarId.value,
  });
  if (!hydrated) return;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    if (!writeCookie(value)) showToast('設定過大，無法存入 cookie，請減少關注或篩選項目', 'error');
  }, 300);
});

/** 跨午夜時更新今天 */
function tick() {
  const t = todayTaipei();
  if (t !== today.value) today.value = t;
}
setInterval(tick, 60_000);
document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && tick());
