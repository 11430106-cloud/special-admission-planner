import { plannerView } from '../preparation/route';
import {
  PROFILE_KEY,
  OLD_PROFILE_KEY,
  emptyProfile,
  validateProfile,
  migrateProfile,
  migrateAliases,
  businessDigest,
  parseJson,
  type Profile,
} from './profile';
import { batch, computed, effect, signal } from '@preact/signals';
import { buildAbbrs } from '../lib/abbr';
import { findClashes, newClashes } from '../lib/clash';
import type { FeesFile, Identity } from '../lib/fees';
import { todayTaipei } from '../lib/dates';
import { computeStatus } from '../gantt/status';
import type { Meta, Program, ProgramsFile } from '../types';
import {
  applyFilters,
  emptySelection,
  hasAnyFilter,
  sanitizeSelection,
  type Filters,
} from './filter';
import {
  defaultSettings,
  deserialize,
  readCookie,
  serialize,
  SETTINGS_KEY,
  writeCookie,
  type Scale,
  type Settings,
  type Theme,
} from './persist';
import {
  emptyPreparation,
  type Preparation,
} from '../preparation/model';
import { parseTransfer, serializeTransfer } from './transfer';
import { contentDigest, deviceSettings } from './reconcile';

const narrow = () => window.matchMedia('(max-width: 1023px)').matches;

export const data = signal<ProgramsFile | null>(null);
export const meta = signal<Meta | null>(null);
export const loadError = signal<string | null>(null);

export const filters = signal<Filters>({
  sel: emptySelection(),
  showNotOffered: false,
});
export const query = signal('');
/** 觀察清單（明確列出的系所） */
export const watchlist = signal<string[]>([]);
export const WATCH_MAX = 400;
export const scale = signal<Scale>(
  window.matchMedia('(max-width: 639px)').matches ? 'month' : 'week',
);
export const scheduleView = signal<'timeline' | 'list'>('timeline');
export const theme = signal<Theme>('system');
export const calendarId = signal<string | null>(null);
/** 各校報名費（public/data/fees.json） */
export const fees = signal<FeesFile | null>(null);
/** 報名費優待身分，存 cookie */
export const identity = signal<Identity>('general');

// 使用者自行輸入的報名費，與其他個人設定一起保存在 localStorage。
const FEE_KEY = 'sap_fee_override_116';
function loadOverrides():Record<string,number>{const raw=localStorage.getItem(FEE_KEY);if(!raw)return {};const v=parseJson(raw);if(!v||typeof v!=='object'||Array.isArray(v))throw Error('舊費用資料格式無效');return v;}
export const feeOverrides = signal<Record<string, number>>({});
export function setFeeOverride(id: string, value: number | null) {
  return mutate(() => {
    const next = { ...feeOverrides.value };
    if (value === null || !Number.isFinite(value)) delete next[id];
    else
      next[id] = Math.min(
        Number.MAX_SAFE_INTEGER,
        Math.max(0, Math.round(value)),
      );
    feeOverrides.value = next;
  });
}

/** 待辦進度（cookie）與待辦欄開關 */
export const todo = signal<Record<string, number>>({});
export const todoOn = signal(true);
export function setTodoStep(id: string, step: number) {
  return mutate(() => {
    const next = { ...todo.value };
    if (step > 0) next[id] = step;
    else delete next[id];
    todo.value = next;
  });
}

// 舊版備審連結由此讀取，再遷移到完整設定。每個系最多 5 個。
const PORTFOLIO_KEY = 'sap_portfolio_116';
export const PORTFOLIO_MAX = 5;
function loadPortfolio():Record<string,string[]>{
  const raw=localStorage.getItem(PORTFOLIO_KEY);if(!raw)return {};
  const v=parseJson(raw);if(!v||typeof v!=='object'||Array.isArray(v))throw Error('舊連結資料格式無效');
  return Object.fromEntries(Object.entries(v).map(([id,value])=>[id,typeof value==='string'?[value]:value])) as Record<string,string[]>;
}
export const portfolio = signal<Record<string, string[]>>({});
export const portfolioId = signal<string | null>(null);
export function setPortfolio(id: string, urls: string[]) {
  return mutate(() => {
    const next = { ...portfolio.value };
    if (urls.length) next[id] = urls;
    else delete next[id];
    portfolio.value = next;
  });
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

/** 主畫面放哪一頁 */
export const page = signal<'schedule' | 'todos' | 'help'>('schedule');
/** 左側欄目前是選單還是篩選條件 */
export const filtersOpen = signal(false);
export function openPage(to: 'schedule' | 'todos' | 'help') {
  page.value = to;
  filtersOpen.value = false;
  if (narrow()) sidebarOpen.value = false;
}
export function openFilters() {
  page.value = 'schedule';
  filtersOpen.value = true;
  setSidebar(true);
}

export const detailId = signal<string | null>(null);
export const linksId = signal<string | null>(null);
export const modal = signal<null | 'calendar' | 'settings' | 'fees' | 'clash'>(
  null,
);
interface ToastAction {
  label: string;
  run: () => void;
}
export const toast = signal<{
  text: string;
  tone?: 'error' | 'ok';
  action?: ToastAction;
} | null>(null);
export const cookieWarning = signal(false);

let toastTimer: ReturnType<typeof setTimeout> | undefined;
export function showToast(
  text: string,
  tone?: 'error' | 'ok',
  ms = 3500,
  action?: ToastAction,
) {
  toast.value = { text, tone, action };
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (toast.value = null), ms);
}

export function setSidebar(open: boolean) {
  sidebarOpen.value = open;
  if (!narrow()) sidebarPref.value = open;
}

/** 濃縮模式簡稱（全體資料一起算，確保不重名） */
export const abbrs = computed(() => buildAbbrs(data.value?.programs ?? []));

export const byId = computed(
  () => new Map((data.value?.programs ?? []).map((p) => [p.id, p])),
);
export const watchSet = computed(() => new Set(watchlist.value));

/** 同時套用側欄條件與頂端搜尋，供預覽及批次操作共用 */
export const filtered = computed(() =>
  data.value
    ? applyFilters(data.value.programs, filters.value, query.value)
    : [],
);
export const statuses = computed(() => {
  const t = today.value;
  return new Map(
    (data.value?.programs ?? []).map((p) => [p.id, computeStatus(p, t)]),
  );
});

/** 觀察清單內的系所（不受篩選條件影響） */
export const watched = computed(() =>
  watchlist.value
    .map((id) => byId.value.get(id))
    .filter((p): p is Program => !!p),
);

/** 觀察清單內考試日期重疊的系所 */
export const clashes = computed(() => findClashes(watched.value, today.value));

/** 撞期視窗：all = 全部（每日提醒或手動開啟），否則只列這些系所在的組 */
export const clashView = signal<{ focus: string[] | null; daily: boolean }>({
  focus: null,
  daily: false,
});
export const clashDaily = signal(true);

export function openClash(focus: string[] | null = null, daily = false) {
  clashView.value = { focus, daily };
  if (
    plannerView.peek() ||
    portfolioId.peek() ||
    detailId.peek() ||
    linksId.peek() ||
    (modal.peek() && modal.peek() !== 'clash')
  )
    return;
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
const CLASH_SEEN_KEY = 'sap_clash_seen_116';
let sessionClashSeen = '';
export function markClashSeen() {
  if (!clashView.peek().daily) return;
  sessionClashSeen = today.peek();
  try {
    localStorage.setItem(CLASH_SEEN_KEY, sessionClashSeen);
  } catch {
    /* session marker remains available */
  }
}
function dailyClashCheck() {
  if (
    !clashDaily.value ||
    recovery.peek() ||
    !clashes.value.list.length ||
    modal.peek() ||
    plannerView.peek() ||
    portfolioId.peek() ||
    detailId.peek() ||
    linksId.peek()
  )
    return;
  let seen: string | null = null;
  try {
    seen = localStorage.getItem(CLASH_SEEN_KEY);
  } catch {
    /* 無法讀取時照樣提醒 */
  }
  if (seen === today.value || sessionClashSeen === today.value) return;
  openClash(null, true);
}

const cmpName = (a: Program, b: Program) =>
  a.school.localeCompare(b.school, 'zh-Hant') ||
  a.deptDisplay.localeCompare(b.deptDisplay, 'zh-Hant');

const searchHit = (list: Program[], q: string) => {
  if (!q) return list;
  const hit = new Set(
    applyFilters(list, { sel: emptySelection(), showNotOffered: true }, q).map(
      (p) => p.id,
    ),
  );
  return list.filter((p) => hit.has(p.id));
};
const byUrgency = (list: Program[]) => {
  const st = statuses.value;
  return [...list].sort(
    (a, b) => st.get(a.id)!.key - st.get(b.id)!.key || cmpName(a, b),
  );
};

/** 甘特圖的列：觀察清單（正常）在上，篩選或搜尋到但未加入的（半透明預覽）在下 */
export const rows = computed(() => {
  const q = query.value.trim();
  const ws = watchSet.value;
  const watchedRows = byUrgency(searchHit(watched.value, q));
  const filtering = hasAnyFilter(filters.value) || !!q;
  const preview = filtering
    ? byUrgency(filtered.value.filter((p) => !ws.has(p.id)))
    : [];
  return { watched: watchedRows, preview };
});

export const visible = computed(() => [
  ...rows.value.watched,
  ...rows.value.preview,
]);

/** 沒進入複試（或未錄取）而移出觀察清單的系：報名費計算仍列入，只算第一階段 */
export const dropped = signal<string[]>([]);
export const droppedPrograms = computed(() =>
  dropped.value
    .map((id) => byId.value.get(id))
    .filter((p): p is Program => !!p),
);
export function dropFromWatch(id: string) {
  return mutate(() => {
    watchlist.value = watchlist.value.filter((x) => x !== id);
    const progress = { ...todo.value };
    delete progress[id];
    todo.value = progress;
    if (!dropped.value.includes(id)) dropped.value = [...dropped.value, id];
  });
}
export function undrop(id: string) {
  return mutate(() => {
    dropped.value = dropped.value.filter((x) => x !== id);
  });
}

export function toggleWatch(id: string) {
  return mutate(() => {
    if (!byId.value.has(id)) return;
    if (watchSet.value.has(id)) {
      watchlist.value = watchlist.value.filter((x) => x !== id);
      return;
    }
    if (watchlist.value.length >= WATCH_MAX) {
      showToast(`觀察清單最多 ${WATCH_MAX} 個`, 'error');
      return;
    }
    notifyClash([id]);
    dropped.value = dropped.value.filter((x) => x !== id);
    watchlist.value = [...watchlist.value, id];
  });
}

/** 把多個系所一次移出觀察清單，回傳實際移除數 */
export function removeFromWatch(ids: string[]): number {
  let count = 0;
  const ok = mutate(() => {
    const drop = new Set(ids);
    const before = watchlist.value.length;
    watchlist.value = watchlist.value.filter((id) => !drop.has(id));
    count = before - watchlist.value.length;
  });
  return ok ? count : 0;
}

/** 把多個系所一次加入觀察清單，回傳實際新增數 */
export function addToWatch(ids: string[]): number {
  let count = 0;
  const ok = mutate(() => {
    const set = new Set(watchlist.value);
    const add = [...new Set(ids)].filter(
      (id) => byId.value.has(id) && !set.has(id),
    );
    const room = WATCH_MAX - set.size;
    const taken = add.slice(0, Math.max(0, room));
    if (taken.length) notifyClash(taken);
    if (taken.some((id) => dropped.value.includes(id)))
      dropped.value = dropped.value.filter((id) => !taken.includes(id));
    watchlist.value = [...watchlist.value, ...taken];
    if (taken.length < add.length)
      showToast(
        `觀察清單最多 ${WATCH_MAX} 個，已加入 ${taken.length} 個`,
        'error',
      );
    count = taken.length;
  });
  return ok ? count : 0;
}

// ── 主題 ───────────────────────────────────────────
const THEME_COLOR: Record<Exclude<Theme, 'system'>, string> = {
  light: '#ffffff',
  dark: '#141416',
  tea: '#ffffff',
  'lemon-tea': '#ffffff',
};
effect(() => {
  const t = theme.value;
  const root = document.documentElement;
  if (t === 'system') delete root.dataset.theme;
  else root.dataset.theme = t;
  const dark = window.matchMedia('(prefers-color-scheme: dark)').matches;
  const color =
    t === 'system'
      ? dark
        ? THEME_COLOR.dark
        : THEME_COLOR.light
      : THEME_COLOR[t];
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute('content', color);
});

// ── 設定持久化 ─────────────────────────────────────
export const preparation = signal<Preparation>(emptyPreparation());
export const recovery = signal(false);
export const storageError = signal('');
export const externalUpdate = signal(false);
export const legacyUnresolved = signal<Profile['legacyUnresolved']>([]);
let profileRevision = 0;
let hydrated = false;
let applying = false;
let lastCommitted: Profile | null = null;
/** 最近一次保存或套用的內容，供 sync.ts 追蹤 */
export const committed = signal<Profile | null>(null);
/** 資料表單有未儲存的草稿 */
export const editing = signal(false);
let recoveryRaw = '';
let pendingProfile: Profile | null = null;
function snapshot(): Profile {
  return {
    ...emptyProfile(),
    revision: profileRevision,
    settings: currentSettings(),
    portfolio: portfolio.peek(),
    feeOverrides: feeOverrides.peek(),
    preparation: preparation.peek(),
    legacyUnresolved: legacyUnresolved.peek(),
    legacyBaseline: lastCommitted?.legacyBaseline ?? null,
  };
}
function applyProfile(p: Profile) {
  applying = true;
  try {
    batch(() => {
      applySettings(p.settings, null);
      portfolio.value = p.portfolio;
      feeOverrides.value = p.feeOverrides;
      preparation.value = p.preparation;
      legacyUnresolved.value = p.legacyUnresolved;
    });
    profileRevision = p.revision;
    lastCommitted = structuredClone(p);
    committed.value = lastCommitted;
  } finally {
    applying = false;
  }
}
function canonical(p: Profile) {
  return migrateAliases(
    validateProfile(p),
    new Set(byId.peek().keys()),
    meta.peek()?.idAliases ?? {},
    byId.peek(),
  );
}
function commitProfile(candidate: Profile, restore = false) {
  clearTimeout(saveTimer);
  if (import.meta.env.VITE_READ_ONLY === '1')
    throw Error('唯讀恢復版本，請匯出私人備份');
  if (recovery.peek() && !restore)
    throw Error('請先匯出原始資料並恢復有效備份');
  const raw = localStorage.getItem(PROFILE_KEY);
  if (lastCommitted && !raw && !restore)
    throw Error('其他分頁已清除資料，請重新載入');
  if (raw && raw !== recoveryRaw) {
    let latest: Profile;
    try {
      latest = validateProfile(parseJson(raw));
    } catch {
      recoveryRaw = raw;
      recovery.value = true;
      throw Error('保存資料版本或格式已變更，請先匯出原始資料');
    }
    if (latest.revision !== profileRevision)
      throw Error('其他分頁已更新，請重新載入後再編輯');
  }
  const next = canonical({
    ...candidate,
    revision: profileRevision + 1,
    updatedAt: new Date().toISOString(),
  });
  if (lastCommitted && !restore) {
    const business = (p: Profile) =>
      JSON.stringify({ ...p, revision: 0, updatedAt: '' });
    if (business(next) === business(lastCommitted)) {
      pendingProfile = null;
      applyProfile(lastCommitted);
      writeUiCookie();
      return;
    }
  }
  pendingProfile = next;
  try {
    localStorage.setItem(PROFILE_KEY, JSON.stringify(next));
  } catch (e) {
    storageError.value = '保存失敗，請重試或下載待保存備份';
    cookieWarning.value = true;
    throw e;
  }
  recoveryRaw = '';
  recovery.value = false;
  pendingProfile = null;
  storageError.value = '';
  cookieWarning.value = false;
  applyProfile(next);
  writeUiCookie();
}
export async function withProfileLock<T>(fn: () => T): Promise<T> {
  try {
    return typeof navigator !== 'undefined' && navigator.locks
      ? await navigator.locks.request('special-admission-planner:116', fn)
      : fn();
  } catch (e) {
    storageError.value = (e as Error).message;
    throw e;
  }
}
export function commitPreparation(next: Preparation) {
  commitProfile({ ...snapshot(), preparation: next });
}
/** 把還在等待保存的修改寫入，供同步前比對 */
export const flushProfile = () => saveSettingsNow();
/** 套用雲端內容，篩選與版面保留這台的 */
export function applyRemote(p: Profile): Profile {
  if (recovery.peek()) throw Error('請先恢復有效備份');
  commitProfile(
    {
      ...p,
      settings: { ...p.settings, ...deviceSettings(currentSettings()) },
      legacyBaseline: lastCommitted?.legacyBaseline ?? null,
    },
    true,
  );
  return lastCommitted!;
}
/** 最近一次套用計畫前的內容 */
export const undoPoint = signal<{ before: Profile; digest: string } | null>(
  null,
);
/** 一次套用整批修改，留下前一版供復原 */
export function applyPlan(build: (current: Profile) => Profile) {
  commitProfile(snapshot());
  const before = lastCommitted!;
  commitProfile(build(before));
  undoPoint.value = { before, digest: contentDigest(lastCommitted!) };
  const added = watchlist
    .peek()
    .filter((id) => !before.settings.watchlist.includes(id));
  if (added.length) notifyClash(added);
}
/** 套用後又改過內容就不復原，免得把後來的修改蓋掉 */
export function undoPlan(): boolean {
  const point = undoPoint.peek();
  if (!point) return false;
  commitProfile(snapshot());
  const untouched = contentDigest(lastCommitted!) === point.digest;
  if (untouched) applyRemote(point.before);
  undoPoint.value = null;
  return untouched;
}
/** 同一瀏覽器的其他分頁已保存，這頁沒有未存修改時直接跟上 */
export function adoptStored() {
  const raw = localStorage.getItem(PROFILE_KEY);
  if (!raw || !lastCommitted || recovery.peek() || editing.peek()) return;
  if (contentDigest(snapshot()) !== contentDigest(lastCommitted)) return;
  const view = deviceSettings(currentSettings());
  const p = canonical(validateProfile(parseJson(raw)));
  applyProfile({ ...p, settings: { ...p.settings, ...view } });
  externalUpdate.value = false;
  storageError.value = '';
}
export function exportPlanner() {
  if (recovery.peek()) return recoveryRaw;
  return JSON.stringify({
    kind: 'private-backup',
    version: 3,
    exportedAt: new Date().toISOString(),
    profile: validateProfile(snapshot()),
  });
}
export function exportPending() {
  if (!pendingProfile) return exportPlanner();
  return JSON.stringify({
    kind: 'private-backup',
    version: 3,
    exportedAt: new Date().toISOString(),
    profile: pendingProfile,
  });
}
export function previewPlanner(raw: string) {
  const p = canonical(migrateProfile(raw));
  return {
    profile: p,
    watched: p.settings.watchlist.length,
    materials: Object.keys(p.preparation.materials).length,
    items: Object.values(p.preparation.applications).reduce(
      (n, v) => n + Object.keys(v).length,
      0,
    ),
    unresolved: p.legacyUnresolved.length,
  };
}
export function importPlanner(raw: string) {
  const p = previewPlanner(raw).profile;
  p.settings.calendarId = null;
  commitProfile(p, true);
}

export function applySettings(s: Settings, _m: Meta | null) {
  const sel = data.value ? sanitizeSelection(s.sel, data.value.options) : s.sel;
  filters.value = { sel, showNotOffered: s.showNotOffered };
  watchlist.value = [...s.watchlist];
  todo.value = { ...s.todo };
  todoOn.value = s.todoOn;
  dropped.value = [...s.dropped];
  theme.value = s.theme;
  scale.value = s.scale ?? (isPhone() ? 'month' : 'week');
  calendarId.value = s.calendarId;
  compact.value = s.compact ?? isPhone();
  compactExplicit.value = s.compact !== null;
  identity.value = s.identity;
  clashDaily.value = s.clashDaily;
  sidebarPref.value = s.sidebar ?? true;
  // 每次存檔都會走到這裡，手機上正在用的側欄不能跟著關掉
  if (!narrow()) sidebarOpen.value = sidebarPref.value;
}

export function hydrate(m: Meta | null) {
  if (typeof navigator !== 'undefined' && navigator.locks)
    return navigator.locks.request('special-admission-planner:116', () =>
      hydrateUnlocked(m),
    );
  return hydrateUnlocked(m);
}
function writeUiCookie() {
  writeCookie(
    serialize({
      ...defaultSettings(),
      theme: theme.peek(),
      scale: scale.peek(),
      sidebar: sidebarPref.peek(),
      compact: compact.peek(),
    }),
  );
}
function hydrateUnlocked(m: Meta | null) {
  clearTimeout(saveTimer);
  hydrated = false;
  applying = true;
  lastCommitted = null;
  profileRevision = 0;
  recoveryRaw = '';
  recovery.value = false;
  storageError.value = '';
  externalUpdate.value = false;
  try {
    const raw = localStorage.getItem(PROFILE_KEY),
      old = localStorage.getItem(OLD_PROFILE_KEY);
    let p: Profile;
    if (raw) p = migrateProfile(raw);
    else if (old) p = migrateProfile(old);
    else {
      p = emptyProfile();
      const saved = localStorage.getItem(SETTINGS_KEY);
      const transfer = saved
        ? parseTransfer(saved)
        : {
            settings: readCookie()
              ? deserialize(readCookie()!)
              : defaultSettings(),
            personal: {
              portfolio: loadPortfolio(),
              feeOverrides: loadOverrides(),
            },
          };
      p.settings = transfer.settings;
      Object.assign(
        p,
        transfer.personal ?? {
          portfolio: loadPortfolio(),
          feeOverrides: loadOverrides(),
        },
      );
    }
    p = migrateAliases(
      p, new Set(byId.peek().keys()), m?.idAliases ?? {}, byId.peek(),
    );
    if (
      raw &&
      p.legacyBaseline &&
      old &&
      businessDigest(old) !== p.legacyBaseline
    ) {
      externalUpdate.value = true;
      storageError.value = '舊版分頁另有修改，請下載舊版資料並重新核對';
    }
    // Complete migration on disk before applying state or minimizing the old cookie.
    if (
      import.meta.env.VITE_READ_ONLY !== '1' &&
      (!raw || JSON.stringify(p) !== raw)
    )
      localStorage.setItem(PROFILE_KEY, JSON.stringify(p));
    applyProfile(p);
    if (import.meta.env.VITE_READ_ONLY === '1') {
      recoveryRaw = raw ?? old ?? JSON.stringify(p);
      recovery.value = true;
      storageError.value = '唯讀恢復版本，請匯出私人備份';
    } else writeUiCookie();
  } catch (e) {
    try {
      recoveryRaw =
        localStorage.getItem(PROFILE_KEY) ??
        localStorage.getItem(OLD_PROFILE_KEY) ??
        localStorage.getItem(SETTINGS_KEY) ?? JSON.stringify({kind:'legacy-storage-recovery',portfolioRaw:localStorage.getItem(PORTFOLIO_KEY),feeRaw:localStorage.getItem(FEE_KEY),cookieRaw:readCookie()});
    } catch {
      recoveryRaw = '';
    }
    recovery.value = true;
    storageError.value = (e as Error).message;
  } finally {
    applying = false;
    hydrated = true;
  }
  if (!recovery.peek()) dailyClashCheck();
}
export const exportSettings = () =>
  serializeTransfer(currentSettings(), {
    portfolio: portfolio.value,
    feeOverrides: feeOverrides.value,
  });
export function importSettings(input: string) {
  if (recovery.peek()) throw Error('恢復模式中，請使用完整備份還原');
  const t = parseTransfer(input);
  t.settings.calendarId = null;
  const p = snapshot();
  p.settings = t.settings;
  if (t.personal) {
    if(t.provided?.portfolio!==false)p.portfolio = t.personal.portfolio;
    if(t.provided?.feeOverrides!==false)p.feeOverrides = t.personal.feeOverrides;
  }
  p.preparation = structuredClone(p.preparation);
  p.preparation.compareSelection = p.preparation.compareSelection.filter((id) =>
    p.settings.watchlist.includes(id),
  );
  commitProfile(p);
  query.value = '';
}
export function resetSettings(): boolean {
  try {
    commitProfile(emptyProfile(), true);
  } catch {
    return false;
  }
  let ok = true;
  for (const k of [
    OLD_PROFILE_KEY,
    SETTINGS_KEY,
    FEE_KEY,
    PORTFOLIO_KEY,
    CLASH_SEEN_KEY,
  ]) {
    try {
      localStorage.removeItem(k);
    } catch {
      ok = false;
    }
  }
  writeUiCookie();
  query.value = '';
  detailId.value = null;
  portfolioId.value = null;
  linksId.value = null;
  return ok;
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
function saveSettingsNow(): boolean {
  clearTimeout(saveTimer);
  if (applying || !hydrated || recovery.peek()) return false;
  try {
    commitProfile(snapshot());
    return true;
  } catch (e) {
    storageError.value = (e as Error).message;
    cookieWarning.value = true;
    return false;
  }
}
effect(() => {
  exportSettings();
  preparation.value;
  if (!hydrated || applying || recovery.peek()) return;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    void withProfileLock(() => {
      if (!saveSettingsNow())
        showToast('保存失敗，請下載待保存備份。', 'error');
    }).catch(() => {});
  }, 300);
});
window.addEventListener('pagehide', () => {
  if (hydrated && !applying)
    void withProfileLock(saveSettingsNow).catch(() => {});
});
window.addEventListener('storage', (event: StorageEvent) => {
  if (event.key === PROFILE_KEY) {
    externalUpdate.value = true;
    storageError.value = '其他分頁已更新，請先下載草稿，再重新載入';
  }
  if (
    event.key === OLD_PROFILE_KEY &&
    event.newValue &&
    lastCommitted?.legacyBaseline
  ) {
    try {
      if (businessDigest(event.newValue) !== lastCommitted.legacyBaseline) {
        externalUpdate.value = true;
        storageError.value = '舊版分頁另有修改，請下載舊版資料並重新核對';
      }
    } catch {
      externalUpdate.value = true;
      storageError.value = '舊版資料格式已變，請下載原始資料';
    }
  }
});
export function downloadLegacyRaw() {
  return localStorage.getItem(OLD_PROFILE_KEY) ?? '';
}
// Legacy synchronous commands are transactionally persisted before returning.
function mutate(fn: () => void): boolean {
  if (!hydrated) return false;
  if (recovery.peek()) {
    showToast('請先恢復有效備份', 'error');
    return false;
  }
  const before = snapshot();
  applying = true;
  try {
    batch(fn);
    const candidate = snapshot();
    candidate.preparation = structuredClone(candidate.preparation);
    candidate.preparation.compareSelection =
      candidate.preparation.compareSelection.filter((id) =>
        candidate.settings.watchlist.includes(id),
      );
    commitProfile(candidate);
    return true;
  } catch (e) {
    applyProfile(before);
    storageError.value = (e as Error).message;
    showToast(storageError.value, 'error');
    return false;
  } finally {
    applying = false;
  }
}
/** 跨午夜時更新今天 */
function tick() {
  const t = todayTaipei();
  if (t !== today.value) {
    today.value = t;
    dailyClashCheck();
  }
}
setInterval(tick, 60_000);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') tick();
  else if (hydrated) void withProfileLock(saveSettingsNow).catch(() => {});
});

export async function perform<T>(fn: () => T): Promise<T | undefined> {
  try {
    return await withProfileLock(fn);
  } catch (e) {
    showToast((e as Error).message, 'error');
    return undefined;
  }
}
export function setCalendarId(id: string) {
  return mutate(() => (calendarId.value = id));
}
effect(() => {
  modal.value;
  plannerView.value;
  portfolioId.value;
  detailId.value;
  linksId.value;
  if (hydrated) queueMicrotask(() => dailyClashCheck());
});

export function setIdentity(value: Identity) {
  return mutate(() => (identity.value = value));
}
export function setClashDaily(value: boolean) {
  return mutate(() => (clashDaily.value = value));
}

export function previewSettings(input:string){const t=parseTransfer(input);return `116學年度，${t.settings.watchlist.length}個觀察校系、${Object.keys(t.settings.todo).length}筆待辦；${t.personal&&t.provided?.portfolio!==false?'取代舊連結':'保留舊連結'}、${t.personal&&t.provided?.feeOverrides!==false?'取代自填費用':'保留自填費用'}；保留新資料，日曆連線清空。`;}
