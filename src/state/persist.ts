import { isTodoValue } from '../lib/todo';
import type { Dimension } from '../types';
import { emptySelection, type Selection } from './filter';

export const COOKIE = 'sap_ui_116';
export const SETTINGS_KEY = 'sap_settings_v1_116';
export const MAX_COOKIE = 3800;

export type Theme = 'system' | 'light' | 'dark' | 'tea' | 'lemon-tea';
export type Scale = 'week' | 'month';

export interface Settings {
  sel: Selection;
  /** 觀察清單：明確列出的 program ID */
  watchlist: string[];
  theme: Theme;
  scale: Scale | null;
  showNotOffered: boolean;
  calendarId: string | null;
  sidebar: boolean | null;
  /** null = 未手動設定（手機預設開、其他預設關） */
  compact: boolean | null;
  identity: 'general' | 'midLow' | 'low';
  /** 每天第一次開啟時跳出撞期視窗 */
  clashDaily: boolean;
  /** 待辦欄是否顯示 */
  todoOn: boolean;
  /** 各系待辦進度（只存 1 以上） */
  todo: Record<string, number>;
  /** 沒進入複試（或未錄取）而移出觀察清單的系，報名費仍要算第一階段 */
  dropped: string[];
}

const DIM_KEY: Record<Dimension, string> = {
  region: 'r', ownership: 'o', school: 's', dept: 'd', cluster: 'c', plan: 'p',
};
const THEME_CODE: Record<Theme, string> = { system: 's', light: 'l', dark: 'd', tea: 'b', 'lemon-tea': 'y' };
const CODE_THEME = Object.fromEntries(Object.entries(THEME_CODE).map(([k, v]) => [v, k])) as Record<string, Theme>;

const SAFE = /^[0-9a-z-]+$/;

export const defaultSettings = (): Settings => ({
  sel: emptySelection(),
  watchlist: [],
  theme: 'system',
  scale: null,
  showNotOffered: false,
  calendarId: null,
  sidebar: null,
  compact: null,
  identity: 'general',
  clashDaily: true,
  todoOn: true,
  todo: {},
  dropped: [],
});

export function serialize(s: Settings): string {
  const seg: string[] = [];
  for (const [d, k] of Object.entries(DIM_KEY) as [Dimension, string][]) {
    if (s.sel[d].length) seg.push(`${k}:${s.sel[d].join(',')}`);
  }
  if (s.watchlist.length) seg.push(`f:${s.watchlist.join(',')}`);
  seg.push(`t:${THEME_CODE[s.theme]}`);
  if (s.sidebar !== null) seg.push(`b:${s.sidebar ? 1 : 0}`);
  if (s.compact !== null) seg.push(`k:${s.compact ? 1 : 0}`);
  if (s.identity !== 'general') seg.push(`i:${s.identity === 'low' ? 'l' : 'm'}`);
  if (s.scale) seg.push(`z:${s.scale === 'week' ? 'w' : 'm'}`);
  seg.push(`n:${s.showNotOffered ? 1 : 0}`);
  if (!s.clashDaily) seg.push('x:0');
  if (!s.todoOn) seg.push('u:0');
  if (s.dropped.length) seg.push(`v:${s.dropped.join(',')}`);
  const todo = Object.entries(s.todo).filter(([, n]) => n > 0);
  if (todo.length) seg.push(`q:${todo.map(([id, n]) => `${id}-${n}`).join(',')}`);
  // 日曆 ID 含「.」，需跳脫以免與區段分隔符衝突
  if (s.calendarId) seg.push(`g:${encodeURIComponent(s.calendarId).replace(/\./g, '%2E')}`);
  return seg.join('.');
}

export function deserialize(raw: string): Settings {
  const s = defaultSettings();
  const list = (v: string) => v.split(',').filter((x) => SAFE.test(x));
  for (const part of raw.split('.')) {
    const i = part.indexOf(':');
    if (i < 0) continue;
    const k = part.slice(0, i);
    const v = part.slice(i + 1);
    const dim = (Object.keys(DIM_KEY) as Dimension[]).find((d) => DIM_KEY[d] === k);
    if (dim) s.sel[dim] = list(v);
    else if (k === 'f') s.watchlist = list(v);
    else if (k === 'b') s.sidebar = v === '1';
    else if (k === 'k') s.compact = v === '1' ? true : v === '0' ? false : null;
    else if (k === 'i') s.identity = v === 'l' ? 'low' : v === 'm' ? 'midLow' : 'general';
    else if (k === 't') s.theme = Object.hasOwn(CODE_THEME, v) ? CODE_THEME[v] : 'system';
    else if (k === 'z') s.scale = v === 'w' ? 'week' : v === 'm' ? 'month' : null;
    else if (k === 'n') s.showNotOffered = v === '1';
    else if (k === 'x') s.clashDaily = v !== '0';
    else if (k === 'u') s.todoOn = v !== '0';
    else if (k === 'v') s.dropped = list(v);
    else if (k === 'q') {
      for (const item of v.split(',')) {
        const m = /^([0-9a-z-]+)-(\d{1,2})$/.exec(item);
        if (m && isTodoValue(Number(m[2]))) s.todo[m[1]] = Number(m[2]);
      }
    }
    else if (k === 'g') {
      try {
        s.calendarId = decodeURIComponent(v) || null;
      } catch {
        /* 損毀就略過 */
      }
    }
  }
  return s;
}

export function readCookie(name = COOKIE): string | null {
  const m = document.cookie.split('; ').find((c) => c.startsWith(name + '='));
  return m ? m.slice(name.length + 1) : null;
}

export function writeCookie(value: string, name = COOKIE): boolean {
  if (value.length > MAX_COOKIE) return false;
  try {
    const path = import.meta.env.BASE_URL || '/';
    const secure = location.protocol === 'https:' ? '; Secure' : '';
    document.cookie = `${name}=${value}; Max-Age=31536000; Path=${path}; SameSite=Lax${secure}`;
    return readCookie(name) === value;
  } catch {
    return false;
  }
}

export function clearCookie(name = COOKIE) {
  const path = import.meta.env.BASE_URL || '/';
  document.cookie = `${name}=; Max-Age=0; Path=${path}`;
}

export function cookiesEnabled(): boolean {
  try {
    document.cookie = 'sap_t=1; SameSite=Lax';
    const ok = document.cookie.includes('sap_t=1');
    document.cookie = 'sap_t=; Max-Age=0';
    return ok;
  } catch {
    return false;
  }
}

/** 套用資料更新造成的 ID 變更；回傳找不到的 ID */
export function migrateIds(
  favorites: string[],
  aliases: Record<string, string>,
  validIds: Set<string>,
): { favorites: string[]; missing: string[] } {
  const out: string[] = [];
  const missing: string[] = [];
  for (const id of favorites) {
    let cur = id;
    for (let i = 0; i < 10 && !validIds.has(cur) && aliases[cur]; i++) cur = aliases[cur];
    if (validIds.has(cur)) {
      if (!out.includes(cur)) out.push(cur);
    } else missing.push(id);
  }
  return { favorites: out, missing };
}
