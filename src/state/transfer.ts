import { isTodoValue } from '../lib/todo';
import { deserialize, serialize, type Settings } from './persist';

export interface PersonalData {
  portfolio: Record<string, string[]>;
  feeOverrides: Record<string, number>;
}

export interface SettingsTransfer {
  settings: Settings;
  personal?: PersonalData;
  provided?: {portfolio:boolean;feeOverrides:boolean};
}

const ID = /^[0-9a-z-]+$/;
const SETTING_PART =
  /^(?:[rosdcpfv]:[0-9a-z,-]*|t:[sldby]|[bknxu]:[01]|i:[lm]|z:[wm]|q:[0-9a-z,-]+|g:[^.\s]+)$/;
const invalid = () => new Error('設定內容無效，請貼上完整的設定連結。');
const isRecord = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value);

function readSettings(raw: string): Settings {
  if (!raw || !raw.split('.').every((part) => SETTING_PART.test(part)))
    throw invalid();
  for (const part of raw.split('.')) {
    if (part.startsWith('g:')) decodeURIComponent(part.slice(2));
    if (
      part.startsWith('q:') &&
      !part
        .slice(2)
        .split(',')
        .every((item) => {
          const match = /^([0-9a-z-]+)-(\d{1,2})$/.exec(item);
          return match && isTodoValue(Number(match[2]));
        })
    )
      throw invalid();
  }
  const settings = deserialize(raw);
  if (settings.watchlist.length > 400)
    throw new Error('觀察清單最多 400 個校系。');
  return settings;
}

export function serializeTransfer(
  settings: Settings,
  personal: PersonalData,
): string {
  return JSON.stringify({
    version: 1,
    settings: serialize(settings),
    ...personal,
  });
}

/** 接受現行完整備份與舊版精簡設定，保留日曆 ID 內原有的百分比編碼。 */
export function parseTransfer(input: string): SettingsTransfer {
  if (
    typeof input !== 'string' ||
    new TextEncoder().encode(input).length > 5 * 1024 * 1024
  )
    throw Error('設定超過5MiB');
  const value = input.trim();
  const marker =
    value.startsWith('#s=') || /^https?:\/\//i.test(value)
      ? value.indexOf('#s=')
      : -1;
  const raw = marker >= 0 ? value.slice(marker + 3) : value;
  const decoded =
    raw.startsWith('{') || /^[a-z]:/.test(raw) ? raw : decodeURIComponent(raw);
  if (!decoded.startsWith('{')) return { settings: readSettings(decoded) };

  const backup: unknown = JSON.parse(decoded);
  if (
    !isRecord(backup) ||
    backup.version !== 1 ||
    typeof backup.settings !== 'string'
  )
    throw invalid();
  if (backup.portfolio!==undefined&&!isRecord(backup.portfolio)||backup.feeOverrides!==undefined&&!isRecord(backup.feeOverrides))throw invalid();

  const portfolio: Record<string, string[]> = {};
  for (const [id, urls] of Object.entries(backup.portfolio??{})) {
    if (!ID.test(id) || !Array.isArray(urls) || urls.length > 5)
      throw invalid();
    const normalized = urls.map((url) =>
      typeof url === 'string' && url.length <= 4096 && /^https?:\/\//i.test(url)
        ? url
        : null,
    );
    if (normalized.some((url) => !url)) throw invalid();
    if (normalized.length) portfolio[id] = [...new Set(normalized as string[])];
  }
  const feeOverrides: Record<string, number> = {};
  for (const [id, fee] of Object.entries(backup.feeOverrides??{})) {
    if (
      !ID.test(id) ||
      typeof fee !== 'number' ||
      !Number.isSafeInteger(fee) ||
      fee < 0
    )
      throw invalid();
    feeOverrides[id] = fee;
  }
  return {
    settings: readSettings(backup.settings),
    personal: { portfolio, feeOverrides },
    ...(backup.portfolio===undefined||backup.feeOverrides===undefined?{provided:{portfolio:backup.portfolio!==undefined,feeOverrides:backup.feeOverrides!==undefined}}:{}),
  };
}
