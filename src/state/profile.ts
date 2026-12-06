import type { Program } from '../types';
import { defaultSettings, type Settings } from './persist';
import { parseTransfer, type PersonalData } from './transfer';
import {
  emptyPreparation,
  validatePreparation,
  type Preparation,
} from '../preparation/model';
import { isTodoValue } from '../lib/todo';

export const YEAR = 116;
export const PROFILE_KEY = 'sap_profile_v3_116';
export const OLD_PROFILE_KEY = 'sap_profile_v2_116';
export const MAX_BYTES = 5 * 1024 * 1024;
export interface Unresolved {
  programId: string;
  wasWatched: boolean;
  wasDropped: boolean;
  todo: number | null;
  portfolio: string[];
  feeOverride: number | null;
}
export interface Profile {
  app: 'special-admission-planner';
  version: 3;
  academicYear: 116;
  revision: number;
  updatedAt: string;
  settings: Settings;
  portfolio: Record<string, string[]>;
  feeOverrides: Record<string, number>;
  preparation: Preparation;
  legacyUnresolved: Unresolved[];
  legacyBaseline: string | null;
}
const record = (v: unknown): v is Record<string, any> =>
  !!v &&
  typeof v === 'object' &&
  !Array.isArray(v) &&
  Object.getPrototypeOf(v) === Object.prototype;
const id = (s: unknown): s is string =>
  typeof s === 'string' && /^[a-z0-9-]{1,200}$/.test(s);
const safeKey = (s: string) =>
  !['__proto__', 'constructor', 'prototype'].includes(s);
export function parseJson(raw: string): any {
  if (new TextEncoder().encode(raw).length > MAX_BYTES)
    throw Error('備份超過5MiB');
  let depth = 0;
  // Bound nesting before JSON.parse; braces inside strings do not count.
  let quoted = false,
    escaped = false;
  for (const ch of raw) {
    if (quoted) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '"') quoted = false;
    } else if (ch === '"') quoted = true;
    else if (ch === '{' || ch === '[') {
      if (++depth > 24) throw Error('備份巢狀過深');
    } else if (ch === '}' || ch === ']') depth--;
  }
  return JSON.parse(raw);
}
export function validateSettings(v: unknown): Settings {
  if (!record(v)) throw Error('設定格式無效');
  const s = defaultSettings();
  if (!record(v.sel)) throw Error('篩選格式無效');
  for (const k of Object.keys(s.sel) as (keyof Settings['sel'])[]) {
    if (
      !Array.isArray(v.sel[k]) ||
      v.sel[k].length > 2000 ||
      !v.sel[k].every(id)
    )
      throw Error('篩選格式無效');
    s.sel[k] = [...new Set(v.sel[k])] as string[];
  }
  for (const k of ['watchlist', 'dropped'] as const) {
    if (
      !Array.isArray(v[k]) ||
      v[k].length > (k === 'watchlist' ? 400 : 2000) ||
      !v[k].every(id)
    )
      throw Error('校系清單格式或數量無效');
    s[k] = [...new Set(v[k])] as string[];
  }
  if (
    !['system', 'light', 'dark', 'tea', 'lemon-tea'].includes(v.theme) ||
    ![null, 'week', 'month'].includes(v.scale) ||
    !['general', 'low', 'midLow'].includes(v.identity)
  )
    throw Error('顯示設定無效');
  for (const k of ['showNotOffered', 'clashDaily', 'todoOn'] as const) {
    if (typeof v[k] !== 'boolean') throw Error('設定開關無效');
    s[k] = v[k];
  }
  for (const k of ['sidebar', 'compact'] as const) {
    if (v[k] !== null && typeof v[k] !== 'boolean') throw Error('設定開關無效');
    s[k] = v[k];
  }
  if (
    v.calendarId !== null &&
    (typeof v.calendarId !== 'string' ||
      v.calendarId.length > 500 ||
      /[\r\n\x00]/.test(v.calendarId))
  )
    throw Error('日曆識別無效');
  if (!record(v.todo) || Object.keys(v.todo).length > 2400)
    throw Error('待辦格式無效');
  s.todo = {};
  for (const [k, n] of Object.entries(v.todo)) {
    if (
      !id(k) ||
      typeof n !== 'number' ||
      !Number.isInteger(n) ||
      !isTodoValue(n)
    )
      throw Error('待辦進度無效');
    s.todo[k] = n;
  }
  return {
    ...s,
    theme: v.theme,
    scale: v.scale,
    identity: v.identity,
    calendarId: v.calendarId,
  };
}
export function validatePersonal(v: unknown): PersonalData {
  if (
    !record(v) ||
    !record(v.portfolio) ||
    !record(v.feeOverrides) ||
    Object.keys(v.portfolio).length > 2400 ||
    Object.keys(v.feeOverrides).length > 2400
  )
    throw Error('私人集合格式無效');
  const p: PersonalData = { portfolio: {}, feeOverrides: {} };
  for (const [k, urls] of Object.entries(v.portfolio)) {
    if (
      !id(k) ||
      !safeKey(k) ||
      !Array.isArray(urls) ||
      urls.length > 5 ||
      !urls.every(
        (u) =>
          typeof u === 'string' && u.length <= 4096 && /^https?:\/\//i.test(u),
      )
    )
      throw Error('連結格式或數量無效');
    p.portfolio[k] = [...new Set(urls)];
  }
  for (const [k, n] of Object.entries(v.feeOverrides)) {
    if (
      !id(k) ||
      !safeKey(k) ||
      typeof n !== 'number' ||
      !Number.isSafeInteger(n) ||
      n < 0
    )
      throw Error('費用無效');
    p.feeOverrides[k] = n;
  }
  return p;
}
export function emptyProfile(): Profile {
  return {
    app: 'special-admission-planner',
    version: 3,
    academicYear: YEAR,
    revision: 0,
    updatedAt: new Date().toISOString(),
    settings: defaultSettings(),
    portfolio: {},
    feeOverrides: {},
    preparation: emptyPreparation(),
    legacyUnresolved: [],
    legacyBaseline: null,
  };
}
export function validateProfile(v: unknown): Profile {
  if (
    !record(v) ||
    v.app !== 'special-admission-planner' ||
    v.version !== 3 ||
    v.academicYear !== YEAR ||
    !Number.isSafeInteger(v.revision) ||
    v.revision < 0 ||
    typeof v.updatedAt !== 'string' ||
    !Number.isFinite(Date.parse(v.updatedAt))
  )
    throw Error('備份版本、年度或修訂無效');
  const personal = validatePersonal(v),
    settings = validateSettings(v.settings),
    preparation = validatePreparation(v.preparation);
  if (preparation.compareSelection.some((k) => !settings.watchlist.includes(k)))
    throw Error('比較校系必須在觀察清單');
  if (!Array.isArray(v.legacyUnresolved) || v.legacyUnresolved.length > 2400)
    throw Error('待對應資料無效');
  const legacyUnresolved = v.legacyUnresolved.map((u: unknown) => {
    if (
      !record(u) ||
      !id(u.programId) ||
      typeof u.wasWatched !== 'boolean' ||
      typeof u.wasDropped !== 'boolean'
    )
      throw Error('待對應資料無效');
    const p = validatePersonal({
      portfolio: { [u.programId]: u.portfolio },
      feeOverrides:
        u.feeOverride === null ? {} : { [u.programId]: u.feeOverride },
    });
    if (u.todo !== null && (!Number.isInteger(u.todo) || !isTodoValue(u.todo)))
      throw Error('待對應進度無效');
    return {
      programId: u.programId,
      wasWatched: u.wasWatched,
      wasDropped: u.wasDropped,
      todo: u.todo,
      portfolio: p.portfolio[u.programId],
      feeOverride: u.feeOverride,
    };
  });
  if (v.legacyBaseline !== null && typeof v.legacyBaseline !== 'string')
    throw Error('遷移基線無效');
  const result: Profile = {
    app: 'special-admission-planner',
    version: 3,
    academicYear: YEAR,
    revision: v.revision,
    updatedAt: v.updatedAt,
    settings,
    ...personal,
    preparation,
    legacyUnresolved,
    legacyBaseline: v.legacyBaseline,
  };
  if (new TextEncoder().encode(JSON.stringify(result)).length > MAX_BYTES)
    throw Error('資料超過5MiB');
  return result;
}
export function migrateProfile(raw: string): Profile {
  const v = parseJson(raw),
    p = v?.kind === 'private-backup' ? v.profile : v;
  if (p?.version === 3) return validateProfile(p);
  if (
    p?.version !== 2 ||
    p.academicYear !== YEAR ||
    typeof p.settings !== 'string'
  )
    throw Error('備份版本或學年度不符');
  const t = parseTransfer(p.settings);
  return validateProfile({
    ...emptyProfile(),
    revision: p.revision ?? 0,
    settings: t.settings,
    ...(t.personal ?? { portfolio: {}, feeOverrides: {} }),
    preparation: validatePreparation(p.preparation),
    legacyBaseline: businessDigest(raw),
  });
}
export function businessDigest(raw: string): string {
  const p = parseJson(raw),
    s = JSON.stringify({ settings: p.settings, preparation: p.preparation });
  let a = 2166136261,
    b = 5381;
  for (let i = 0; i < s.length; i++) {
    a = Math.imul(a ^ s.charCodeAt(i), 16777619);
    b = Math.imul(b, 33) ^ s.charCodeAt(i);
  }
  return `${s.length}:${(a >>> 0).toString(16)}:${(b >>> 0).toString(16)}`;
}
export function migrateAliases(
  input: Profile,
  valid: Set<string>,
  aliases: Record<string, string>,
  programs?: ReadonlyMap<string, Pick<Program, 'school' | 'deptDisplay' | 'plan'>>,
): Profile {
  const p = structuredClone(input);
  const resolve = (k: string) => {
    const seen = new Set<string>();
    let n = k;
    while (!valid.has(n) && aliases[n]) {
      if (seen.has(n) || seen.size > 32) throw Error('校系對應出現循環');
      seen.add(n);
      n = aliases[n];
    }
    return valid.has(n) ? n : null;
  };
  const all = new Set([
    ...p.settings.watchlist,
    ...p.settings.dropped,
    ...Object.keys(p.settings.todo),
    ...Object.keys(p.portfolio),
    ...Object.keys(p.feeOverrides),
    ...Object.keys(p.preparation.applications).map((k) => k.slice(4)),
  ]);
  const portfolio: Record<string, string[]> = {},
    feeOverrides: Record<string, number> = {},
    todo: Record<string, number> = {};
  for (const old of all) {
    const k = resolve(old);
    if (!k) {
      const entry = {
        programId: old,
        wasWatched: p.settings.watchlist.includes(old),
        wasDropped: p.settings.dropped.includes(old),
        todo: p.settings.todo[old] ?? null,
        portfolio: p.portfolio[old] ?? [],
        feeOverride: p.feeOverrides[old] ?? null,
      };
      if (
        !p.legacyUnresolved.some(
          (x) => JSON.stringify(x) === JSON.stringify(entry),
        )
      )
        p.legacyUnresolved.push(entry);
      continue;
    }
    if (p.portfolio[old]) {
      const urls = [...new Set([...(portfolio[k] ?? []), ...p.portfolio[old]])];
      if (urls.length > 5) throw Error('校系合併超過五個連結，請先整理原備份');
      portfolio[k] = urls;
    }
    if (p.feeOverrides[old] !== undefined) {
      if (
        feeOverrides[k] !== undefined &&
        feeOverrides[k] !== p.feeOverrides[old]
      )
        throw Error('校系合併費用衝突');
      feeOverrides[k] = p.feeOverrides[old];
    }
    if (p.settings.todo[old] !== undefined) {
      if (todo[k] !== undefined && todo[k] !== p.settings.todo[old])
        throw Error('校系合併進度衝突');
      todo[k] = p.settings.todo[old];
    }
  }
  p.settings.watchlist = [
    ...new Set(
      p.settings.watchlist.map(resolve).filter((x): x is string => !!x),
    ),
  ];
  p.settings.dropped = [
    ...new Set(p.settings.dropped.map(resolve).filter((x): x is string => !!x)),
  ];
  p.settings.todo = todo;
  p.portfolio = portfolio;
  p.feeOverrides = feeOverrides;
  const apps: Preparation['applications'] = {};
  for (const [key, items] of Object.entries(p.preparation.applications)) {
    const old = key.slice(4),
      k = resolve(old),
      dest = `116:${k ?? old}`;
    apps[dest] ??= {};
    for (const [iid, item] of Object.entries(items)) {
      if (
        apps[dest][iid] &&
        JSON.stringify(apps[dest][iid]) !== JSON.stringify(item)
      )
        throw Error('校系合併材料衝突，請先整理原備份');
      apps[dest][iid] = item;
    }
  }
  p.preparation.applications = apps;
  p.preparation.compareSelection = [
    ...new Set(
      p.preparation.compareSelection
        .map(resolve)
        .filter((x): x is string => !!x && p.settings.watchlist.includes(x)),
    ),
  ];
  if (programs) {
    p.preparation.programSnapshots ??= {};
    for (const key of new Set([
      ...Object.keys(p.preparation.applications),
      ...p.settings.watchlist.map((id) => `116:${id}`),
    ])) {
      const program = programs.get(key.slice(4));
      if (program) p.preparation.programSnapshots[key] = {
        school: program.school,
        deptDisplay: program.deptDisplay,
        plan: program.plan,
      };
    }
  }
  return validateProfile(p);
}
