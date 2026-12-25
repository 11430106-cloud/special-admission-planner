import type { Profile } from './profile';
import type { Settings } from './persist';

/** 上次同步完成時的雲端版本與內容摘要 */
export interface SyncBase {
  userId: string;
  revision: number;
  digest: string;
}
export interface Remote {
  profile: Profile;
  revision: number;
}
export type Step = 'none' | 'push' | 'pull' | 'conflict';

/** 篩選與版面跟著裝置走，手機和電腦各自保留 */
export const deviceSettings = (s: Settings) => ({
  sel: s.sel,
  showNotOffered: s.showNotOffered,
  scale: s.scale,
  sidebar: s.sidebar,
  compact: s.compact,
});

// jsonb 會重排物件的鍵，比對前先排序
function stable(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(stable);
  if (!v || typeof v !== 'object') return v;
  return Object.fromEntries(
    Object.entries(v)
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([k, x]) => [k, stable(x)]),
  );
}

/** 只看使用者填的內容。businessDigest 不含連結與自訂報名費，不能用在這裡 */
export function contentDigest(p: Profile): string {
  const { sel, showNotOffered, scale, sidebar, compact, ...settings } =
    p.settings;
  const s = JSON.stringify(
    stable({
      settings,
      portfolio: p.portfolio,
      feeOverrides: p.feeOverrides,
      preparation: p.preparation,
      legacyUnresolved: p.legacyUnresolved,
    }),
  );
  return digest(s);
}

export function digest(s: string): string {
  let a = 2166136261,
    b = 5381;
  for (let i = 0; i < s.length; i++) {
    a = Math.imul(a ^ s.charCodeAt(i), 16777619);
    b = Math.imul(b, 33) ^ s.charCodeAt(i);
  }
  return `${s.length}:${(a >>> 0).toString(16)}:${(b >>> 0).toString(16)}`;
}

export function isBlank(p: Profile): boolean {
  const empty = (o: object) => Object.keys(o).length === 0;
  return (
    !p.settings.watchlist.length &&
    !p.settings.dropped.length &&
    empty(p.settings.todo) &&
    empty(p.portfolio) &&
    empty(p.feeOverrides) &&
    empty(p.preparation.materials) &&
    empty(p.preparation.applications) &&
    !p.preparation.brochure &&
    !p.legacyUnresolved.length
  );
}

export function nextStep(
  userId: string,
  local: Profile,
  remote: Remote | null,
  base: SyncBase | null,
): Step {
  const digest = contentDigest(local);
  if (base && base.userId !== userId) {
    // 這台的紀錄屬於另一個帳號，不自動併進來
    if (isBlank(local)) return remote ? 'pull' : 'none';
    return remote && contentDigest(remote.profile) === digest
      ? 'none'
      : 'conflict';
  }
  if (!remote) return isBlank(local) ? 'none' : 'push';
  if (contentDigest(remote.profile) === digest) return 'none';
  if (!base) {
    if (isBlank(local)) return 'pull';
    return isBlank(remote.profile) ? 'push' : 'conflict';
  }
  const changedHere = digest !== base.digest;
  const changedThere = remote.revision !== base.revision;
  if (changedHere) return changedThere ? 'conflict' : 'push';
  return changedThere ? 'pull' : 'none';
}
