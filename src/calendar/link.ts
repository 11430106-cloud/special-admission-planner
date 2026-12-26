import { effect, signal } from '@preact/signals';
import { CALENDAR_SCOPES } from '../../supabase/functions/calendar/google';
import { digest } from '../state/reconcile';
import {
  calendarId,
  committed,
  data,
  externalUpdate,
  setCalendarId,
  showToast,
  watched,
  withProfileLock,
} from '../state/store';
import { account, callFunction, conflict, functionsOn, readTable, synced } from '../state/sync';
import { siteUrl, toEvents } from './events';
import { forgetToken, syncToGoogle } from './gcal';

export const googleClientId = import.meta.env.VITE_GOOGLE_CLIENT_ID || undefined;
export const MAX_PROGRAMS = 150;
const PENDING_KEY = 'sap_gcal_link_116';
/** 上次同步的內容，一樣就不用再連 Google */
const DONE_KEY = 'sap_gcal_done_116';

/** undefined：還沒查到 */
export const linked = signal<{ email: string } | null | undefined>(undefined);
export const linking = signal(false);
export const calendarError = signal('');

const call = <T>(body: object) =>
  callFunction<T>('calendar', body, new AbortController().signal);
const base64url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');
const random = () => base64url(crypto.getRandomValues(new Uint8Array(32)));

/** 到 Google 選帳號、同意，再回到這個網站 */
export async function startLink() {
  const state = random();
  const verifier = random();
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  sessionStorage.setItem(PENDING_KEY, JSON.stringify({ state, verifier, user: account.peek()!.id }));
  const q = new URLSearchParams({
    client_id: googleClientId!,
    redirect_uri: siteUrl(),
    response_type: 'code',
    scope: ['openid', 'email', ...CALENDAR_SCOPES].join(' '),
    access_type: 'offline',
    // 沒有 consent，第二次連結時 Google 不會再給 refresh token
    prompt: 'consent',
    state,
    code_challenge: base64url(new Uint8Array(hash)),
    code_challenge_method: 'S256',
  });
  const { email } = account.peek()!;
  if (email) q.set('login_hint', email);
  location.assign(`https://accounts.google.com/o/oauth2/v2/auth?${q}`);
}

/** Google 帶回來的 code 要先拿走，不然會被當成登入用的 */
function takeReturn() {
  const q = new URLSearchParams(location.search);
  const pending = JSON.parse(sessionStorage.getItem(PENDING_KEY) ?? 'null');
  if (!pending || q.get('state') !== pending.state) return null;
  sessionStorage.removeItem(PENDING_KEY);
  history.replaceState(null, '', location.pathname);
  const code = q.get('code');
  if (!code) {
    showToast('沒有連結 Google 日曆', 'error');
    return null;
  }
  return { code, verifier: pending.verifier as string, user: pending.user as string };
}

export async function unlink() {
  await call({ action: 'unlink' });
  linked.value = null;
  localStorage.removeItem(DONE_KEY);
}

const events = () => watched.value.flatMap(toEvents);

export async function syncCalendar() {
  const user = account.peek()!.id;
  // 同時開好幾個分頁時一次只跑一個，才不會建出兩個日曆
  await navigator.locks.request('sap-gcal-116', async () => {
    const wanted = events();
    const mark = () => digest(JSON.stringify([user, linked.peek()?.email, calendarId.peek(), wanted]));
    if (account.peek()?.id !== user || localStorage.getItem(DONE_KEY) === mark()) return;
    try {
      const r = await syncToGoogle(wanted, calendarId.peek());
      if (account.peek()?.id !== user) return;
      if (r.calendarId !== calendarId.peek())
        await withProfileLock(() => {
          if (!setCalendarId(r.calendarId)) throw Error('日曆已更新，但紀錄沒有存到');
        });
      if (r.failed.length) throw Error(`有 ${r.failed.length} 筆沒有更新到`);
      localStorage.setItem(DONE_KEY, mark());
      calendarError.value = '';
    } catch (e) {
      calendarError.value = (e as Error).message;
      // 授權可能失效了
      await findLink(user);
    }
  });
}

async function findLink(user: string) {
  try {
    const row = await readTable<{ email: string }>('google_calendar', 'email');
    if (account.peek()?.id !== user) return;
    if (linked.peek() === undefined || !row) linked.value = row;
  } catch (e) {
    calendarError.value = (e as Error).message;
  }
}

/** 連結之後，觀察清單或日期一改就更新日曆 */
export function startCalendar() {
  if (!functionsOn || !googleClientId) return;
  const back = takeReturn();
  effect(() => {
    const user = account.value?.id;
    forgetToken();
    linked.value = undefined;
    calendarError.value = '';
    if (!user) return;
    if (back?.user !== user) return void findLink(user);
    back.user = '';
    linking.value = true;
    call<{ email: string }>({ action: 'link', code: back.code, verifier: back.verifier, redirect: siteUrl() })
      .then(
        (r) => {
          linked.value = r;
          showToast('已連結 Google 日曆', 'ok');
        },
        (e) => {
          showToast((e as Error).message, 'error');
          return findLink(user);
        },
      )
      .finally(() => (linking.value = false));
  });
  const online = signal(0);
  window.addEventListener('online', () => online.value++);
  let timer: ReturnType<typeof setTimeout>;
  effect(() => {
    clearTimeout(timer);
    online.value;
    // 雲端比對完才知道清單是不是最新的
    if (!linked.value || !synced.value || conflict.value || externalUpdate.value) return;
    if (!data.value || !committed.value || watched.value.length > MAX_PROGRAMS) return;
    timer = setTimeout(() => void syncCalendar(), 3000);
  });
}
