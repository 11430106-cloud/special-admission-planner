import { signal } from '@preact/signals';
import { callFunction } from '../state/sync';
import { COLOR_ID, type CalEvent } from './events';

export const CALENDAR_NAME = '特殊選才申請規劃 116';
const API = 'https://www.googleapis.com/calendar/v3';

let accessToken: string | null = null;
export const forgetToken = () => (accessToken = null);

async function getToken(): Promise<string> {
  accessToken ??= (
    await callFunction<{ token: string }>('calendar', { action: 'token' }, new AbortController().signal)
  ).token;
  return accessToken;
}

class HttpError extends Error {
  constructor(
    public status: number,
    msg: string,
  ) {
    super(msg);
  }
}

async function api<T>(
  method: string,
  path: string,
  body?: unknown,
  retry = 0,
): Promise<T> {
  const token = await getToken();
  const res = await fetch(API + path, {
    method,
    headers: {
      authorization: `Bearer ${token}`,
      'content-type': 'application/json',
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (res.status === 401 && retry === 0) {
    accessToken = null;
    return api(method, path, body, retry + 1);
  }
  if (
    (res.status === 429 || res.status === 403 || res.status >= 500) &&
    retry < 5
  ) {
    const text = await res.clone().text();
    if (res.status !== 403 || /rate|quota/i.test(text)) {
      await new Promise((r) =>
        setTimeout(r, 500 * 2 ** retry + Math.random() * 300),
      );
      return api(method, path, body, retry + 1);
    }
  }
  if (!res.ok) {
    console.error('Google 日曆', method, path, await res.text());
    throw new HttpError(res.status, `Google 日曆沒有回應（${res.status}）`);
  }
  return (res.status === 204 ? undefined : await res.json()) as T;
}

export async function ensureCalendar(
  knownId: string | null,
  request: typeof api = api,
): Promise<string> {
  if (knownId) {
    try {
      const c = await request<{ summary: string; description?: string }>(
        'GET',
        `/calendars/${encodeURIComponent(knownId)}`,
      );
      if (
        c.summary === CALENDAR_NAME &&
        c.description === 'special-admission-planner:116'
      )
        return knownId;
    } catch (e) {
      if (!(e instanceof HttpError) || (e.status !== 404 && e.status !== 403))
        throw e;
    }
  }
  let pageToken = '';
  do {
    const q = new URLSearchParams({ maxResults: '250' });
    if (pageToken) q.set('pageToken', pageToken);
    const list = await request<{
      items?: { id: string; summary: string; description?: string }[];
      nextPageToken?: string;
    }>('GET', `/users/me/calendarList?${q}`);
    const found = list.items?.find(
      (c) =>
        c.summary === CALENDAR_NAME &&
        c.description === 'special-admission-planner:116',
    );
    if (found) return found.id;
    pageToken = list.nextPageToken ?? '';
  } while (pageToken);
  const cal = await request<{ id: string }>('POST', '/calendars', {
    summary: CALENDAR_NAME,
    description: 'special-admission-planner:116',
    timeZone: 'Asia/Taipei',
  });
  return cal.id;
}

export interface GEvent {
  colorId?: string;
  transparency?: string;
  reminders?: {
    useDefault?: boolean;
    overrides?: { method: string; minutes: number }[];
  };
  id: string;
  summary?: string;
  description?: string;
  start?: { date?: string };
  end?: { date?: string };
  extendedProperties?: { private?: Record<string, string> };
}

const body = (e: CalEvent) => ({
  summary: e.summary,
  description: e.description,
  start: { date: e.start },
  end: { date: e.endExclusive },
  transparency: 'transparent',
  colorId: COLOR_ID[e.phase],
  reminders: e.reminderDays.length
    ? {
        useDefault: false,
        overrides: e.reminderDays.map((d) => ({
          method: 'popup',
          minutes: Math.max(0,d * 1440 - 9 * 60),
        })),
      }
    : { useDefault: false, overrides: [] },
  extendedProperties: {
    private: { app: 'special-admission-planner', pid: e.pid, phase: e.phase },
  },
});

const reminders = (r: GEvent['reminders']) =>
  JSON.stringify({
    useDefault: r?.useDefault ?? false,
    overrides: [...(r?.overrides ?? [])].sort(
      (a, b) => a.minutes - b.minutes || a.method.localeCompare(b.method),
    ),
  });
export const same = (g: GEvent, e: CalEvent) =>
  g.summary === e.summary &&
  g.description === e.description &&
  g.start?.date === e.start &&
  g.end?.date === e.endExclusive &&
  g.transparency === 'transparent' &&
  g.colorId === COLOR_ID[e.phase] &&
  reminders(g.reminders) === reminders(body(e).reminders);
export interface SyncResult {
  calendarId: string;
  added: number;
  updated: number;
  removed: number;
  failed: string[];
}

async function pool<T>(items: T[], n: number, fn: (x: T) => Promise<void>) {
  let i = 0;
  await Promise.all(
    Array.from({ length: Math.min(n, items.length) }, async () => {
      while (i < items.length) await fn(items[i++]);
    }),
  );
}

export async function syncWithApi(
  events: CalEvent[],
  knownCalendarId: string | null,
  onProgress?: (done: number, total: number) => void,
  request: typeof api = api,
): Promise<SyncResult> {
  const calendarId = await ensureCalendar(knownCalendarId, request);
  const base = `/calendars/${encodeURIComponent(calendarId)}/events`;

  const existing = new Map<string, GEvent[]>();
  let pageToken = '';
  do {
    const q = new URLSearchParams({
      privateExtendedProperty: 'app=special-admission-planner',
      maxResults: '2500',
      showDeleted: 'false',
    });
    if (pageToken) q.set('pageToken', pageToken);
    const r = await request<{ items: GEvent[]; nextPageToken?: string }>(
      'GET',
      `${base}?${q}`,
    );
    for (const g of r.items ?? []) {
      const pr = g.extendedProperties?.private;
      if (pr?.app === 'special-admission-planner' && pr.pid && pr.phase) {
        const key = `${pr.pid}:${pr.phase}`;
        existing.set(key, [...(existing.get(key) ?? []), g]);
      }
    }
    pageToken = r.nextPageToken ?? '';
  } while (pageToken);

  type Op = {
    kind: 'add' | 'update' | 'remove';
    e?: CalEvent;
    g?: GEvent;
    label: string;
  };
  const ops: Op[] = [];
  const wanted = new Set(events.map((e) => e.key));
  for (const e of events) {
    const list = [...(existing.get(e.key) ?? [])].sort((a, b) =>
      a.id.localeCompare(b.id),
    );
    const g = list[0];
    for (const duplicate of list.slice(1))
      ops.push({ kind: 'remove', g: duplicate, label: e.summary });
    if (!g) ops.push({ kind: 'add', e, label: e.summary });
    else if (!same(g, e)) ops.push({ kind: 'update', e, g, label: e.summary });
  }
  for (const [k, list] of existing)
    if (!wanted.has(k))
      for (const g of list)
        ops.push({ kind: 'remove', g, label: g.summary ?? k });

  const result: SyncResult = {
    calendarId,
    added: 0,
    updated: 0,
    removed: 0,
    failed: [],
  };
  let done = 0;
  onProgress?.(0, ops.length);
  await pool(ops, 4, async (op) => {
    try {
      if (op.kind === 'add') {
        await request('POST', base, body(op.e!));
        result.added++;
      } else if (op.kind === 'update') {
        await request(
          'PUT',
          `${base}/${encodeURIComponent(op.g!.id)}`,
          body(op.e!),
        );
        result.updated++;
      } else {
        await request('DELETE', `${base}/${encodeURIComponent(op.g!.id)}`);
        result.removed++;
      }
    } catch {
      result.failed.push(op.label);
    }
    onProgress?.(++done, ops.length);
  });
  return result;
}

export const syncBusy = signal(false);
export const syncProgress = signal<[number, number] | null>(null);
let running: Promise<SyncResult> | null = null;
export function syncToGoogle(events: CalEvent[], known: string | null): Promise<SyncResult> {
  if (running) return running;
  syncBusy.value = true;
  running = syncWithApi(events, known, (d, t) => (syncProgress.value = [d, t])).finally(() => {
    syncBusy.value = false;
    syncProgress.value = null;
    running = null;
  });
  return running;
}
