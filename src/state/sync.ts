import { effect, signal } from '@preact/signals';
import type { RealtimeChannel, SupabaseClient } from '@supabase/supabase-js';
import { downloadJson } from '../lib/download';
import { emptyProfile, validateProfile, type Profile } from './profile';
import {
  contentDigest,
  nextStep,
  type Remote,
  type Step,
  type SyncBase,
} from './reconcile';
import {
  adoptStored,
  applyRemote,
  committed,
  editing,
  externalUpdate,
  flushProfile,
  recovery,
  showToast,
  withProfileLock,
} from './store';

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
export const AUTH_KEY = 'sap_auth_116';
export const SYNC_KEY = 'sap_sync_116';
const LOGIN_KEY = 'sap_login_116';
export const syncEnabled =
  !!url && !!key && import.meta.env.VITE_READ_ONLY !== '1';

/** 要放金鑰的雲端函式：語音、整理簡章、說明問答、Google 日曆 */
export const functionsOn = syncEnabled && import.meta.env.VITE_FUNCTIONS !== '0';

export const account = signal<{ id: string; name: string; email?: string } | null>(null);
export const syncError = signal('');
/** 登入後第一次比對完成，才知道是不是新用戶 */
export const synced = signal(false);
export const conflict = signal<{ local: Profile; remote: Remote | null } | null>(
  null,
);

let client: Promise<SupabaseClient> | undefined;
let channel: RealtimeChannel | undefined;
let timer: ReturnType<typeof setTimeout> | undefined;
let running = false;
let again = false;
let pullDeferred = false;
const RETRY_MIN = 1000;
let retryIn = RETRY_MIN;
let request = new AbortController();

/** 送到一半斷網，連線可能一直沒有回應，會卡住之後的同步 */
function timeLimit() {
  const current = (request = new AbortController());
  setTimeout(() => current.abort(), 15_000);
  return current.signal;
}

function readBase(): SyncBase | null {
  try {
    const v = JSON.parse(localStorage.getItem(SYNC_KEY) ?? 'null');
    return typeof v?.userId === 'string' &&
      Number.isSafeInteger(v.revision) &&
      typeof v.digest === 'string'
      ? v
      : null;
  } catch {
    return null;
  }
}
const writeBase = (userId: string, revision: number, p: Profile) =>
  localStorage.setItem(
    SYNC_KEY,
    JSON.stringify({ userId, revision, digest: contentDigest(p) }),
  );

function connect() {
  client ??= import('@supabase/supabase-js').then(({ createClient }) => {
    const c = createClient(url!, key!, {
      auth: { storageKey: AUTH_KEY, flowType: 'pkce' },
    });
    // 這個 callback 裡不能 await 其他 Supabase 呼叫，會互鎖
    c.auth.onAuthStateChange((_event, session) => {
      const user = session?.user;
      if (user?.id === account.peek()?.id) return;
      account.value = user ? { id: user.id, name: user.user_metadata.user_name ?? user.email ?? '', email: user.email } : null;
      conflict.value = null;
      synced.value = false;
      syncError.value = '';
      setTimeout(() => void follow(c), 0);
    });
    return c;
  });
  return client;
}

async function follow(c: SupabaseClient) {
  if (channel) void c.removeChannel(channel);
  channel = undefined;
  const user = account.peek();
  if (!user) return;
  channel = c
    .channel(`profile:${user.id}`)
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'profiles',
        filter: `user_id=eq.${user.id}`,
      },
      () => schedule(0),
    )
    // 斷線重連後也會走到這裡，補抓離線期間的修改
    .subscribe((status) => {
      if (status === 'SUBSCRIBED') schedule(0);
    });
  schedule(0);
}

function schedule(delay: number) {
  clearTimeout(timer);
  timer = setTimeout(() => void sync(), delay);
}

async function fetchRemote(c: SupabaseClient): Promise<Remote | null> {
  const { data, error } = await c
    .from('profiles')
    .select('data, revision')
    .abortSignal(timeLimit())
    .maybeSingle();
  if (error) throw Error(error.message);
  return data && { profile: validateProfile(data.data), revision: data.revision };
}

async function push(c: SupabaseClient, userId: string, p: Profile, expected: number) {
  const { data, error } = await c
    .rpc('save_profile', { data: p, expected_revision: expected })
    .abortSignal(timeLimit());
  if (error) throw Error(error.message);
  const row = data[0] as { saved: boolean; revision: number };
  if (row.saved) writeBase(userId, row.revision, p);
  // 剛好有別台先存，用新的雲端內容重新判斷
  else again = true;
}

const ready = () =>
  !!account.peek() &&
  !conflict.peek() &&
  !recovery.peek() &&
  !externalUpdate.peek();

async function sync() {
  if (!ready()) return;
  if (running) {
    again = true;
    return;
  }
  running = true;
  again = false;
  try {
    const user = account.peek()!;
    const c = await connect();
    const remote = await fetchRemote(c);
    if (account.peek()?.id !== user.id) return;
    let step = 'none' as Step;
    let local!: Profile;
    await withProfileLock(() => {
      if (!flushProfile()) return;
      local = committed.peek()!;
      step = nextStep(user.id, local, remote, readBase());
      // 編輯到一半先不換內容，存檔後再比對
      if (step === 'pull' && editing.peek()) {
        step = 'none';
        pullDeferred = true;
      } else if (step === 'pull')
        writeBase(user.id, remote!.revision, applyRemote(remote!.profile));
      else if (
        step === 'none' &&
        remote &&
        contentDigest(remote.profile) === contentDigest(local)
      )
        writeBase(user.id, remote.revision, local);
      // 換成新帳號、兩邊都是空的：之後加的就是這個帳號的，不用再問要留哪一份
      else if (step === 'none' && !remote) localStorage.removeItem(SYNC_KEY);
    });
    if (step === 'push') await push(c, user.id, local, remote?.revision ?? 0);
    if (step === 'conflict') conflict.value = { local, remote };
    synced.value = true;
    syncError.value = '';
    retryIn = RETRY_MIN;
  } catch (e) {
    // 離線時本機照常保存，連線後會再推
    syncError.value = navigator.onLine ? (e as Error).message : '';
    if (navigator.onLine) {
      schedule(retryIn);
      retryIn = Math.min(retryIn * 2, 60_000);
    }
  } finally {
    running = false;
    if (again) schedule(0);
  }
}

const backup = (p: Profile, name: string) =>
  downloadJson(
    JSON.stringify({
      kind: 'private-backup',
      version: 3,
      exportedAt: new Date().toISOString(),
      profile: p,
    }),
    name,
  );

/** 沒選的那份先下載成備份，再套用選的那份 */
export async function resolveConflict(keep: 'cloud' | 'device') {
  const c = conflict.peek();
  const user = account.peek();
  if (!c || !user) return;
  try {
    if (keep === 'cloud') {
      await withProfileLock(() => {
        // 對話框開著時別的分頁可能又存了新內容，備份以當下為準
        flushProfile();
        backup(committed.peek()!, 'planner-device');
        writeBase(
          user.id,
          c.remote?.revision ?? 0,
          applyRemote(c.remote?.profile ?? emptyProfile()),
        );
      });
    } else {
      if (c.remote) backup(c.remote.profile, 'planner-cloud');
      await push(
        await connect(),
        user.id,
        committed.peek()!,
        c.remote?.revision ?? 0,
      );
    }
    conflict.value = null;
    schedule(0);
  } catch (e) {
    syncError.value = (e as Error).message;
  }
}

/** 換回雲端紀錄的前一版，再按一次就會換回來 */
export async function restorePrevious() {
  await sync();
  const base = readBase();
  const local = committed.peek();
  const { data, error } = await (await connect())
    .from('change_log')
    .select('before_revision, before_data')
    .order('id', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw Error(error.message);
  if (!data?.before_data) throw Error('沒有前一版');
  if (
    !base ||
    !local ||
    contentDigest(local) !== base.digest ||
    data.before_revision !== base.revision - 1
  )
    throw Error('還沒同步完，請再試一次');
  await withProfileLock(() => {
    if (contentDigest(committed.peek()!) !== base.digest)
      throw Error('還沒同步完，請再試一次');
    applyRemote(validateProfile(data.before_data));
  });
}

/** 再送一次同樣的內容可能會成功 */
export class RetryableError extends Error {}

/** 呼叫 supabase/functions，錯誤訊息由函式決定 */
export async function callFunction<T>(
  name: string,
  body: Blob | object,
  signal: AbortSignal,
  // 函式每次呼叫模型最多等 60 秒
  timeout = 75_000,
): Promise<T> {
  const c = await connect();
  const { data, error, response } = await c.functions.invoke(name, {
    body: body instanceof Blob ? body : JSON.stringify(body),
    headers: {
      'Content-Type': body instanceof Blob ? body.type : 'application/json',
    },
    signal,
    timeout,
  });
  if (!error) return data as T;
  const said = await response?.json().catch(() => null);
  const message = said?.error ?? '現在連不上，請再試一次';
  throw !response || response.status >= 500
    ? new RetryableError(message)
    : Error(message);
}

/** 每人最多一筆的資料表 */
export async function readTable<T>(table: string, columns: string): Promise<T | null> {
  const { data, error } = await (await connect()).from(table).select(columns).maybeSingle();
  if (error) throw Error(error.message);
  return data as T | null;
}

const siteRoot = () => new URL(import.meta.env.BASE_URL, location.origin).href;

export async function signInGithub() {
  const c = await connect();
  const { error } = await c.auth.signInWithOAuth({
    provider: 'github',
    options: { redirectTo: siteRoot() },
  });
  if (error) throw Error(error.message);
}

/** 直接跟 Google 拿登入憑證再交給 Supabase 驗證，不用在雲端放用戶端密鑰 */
export async function signInGoogle(clientId: string) {
  const nonce = crypto.randomUUID();
  const state = crypto.randomUUID();
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(nonce));
  sessionStorage.setItem(LOGIN_KEY, JSON.stringify({ nonce, state }));
  const q = new URLSearchParams({
    client_id: clientId,
    redirect_uri: siteRoot(),
    response_type: 'id_token',
    scope: 'openid email profile',
    prompt: 'select_account',
    nonce: [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, '0')).join(''),
    state,
  });
  location.assign(`https://accounts.google.com/o/oauth2/v2/auth?${q}`);
}

/** Google 把登入憑證放在網址 # 後面帶回來 */
async function finishGoogle() {
  const back = new URLSearchParams(location.hash.slice(1));
  const pending = JSON.parse(sessionStorage.getItem(LOGIN_KEY) ?? 'null');
  if (!pending || back.get('state') !== pending.state) return;
  sessionStorage.removeItem(LOGIN_KEY);
  history.replaceState(null, '', location.pathname);
  const token = back.get('id_token');
  if (!token) return showToast('沒有登入', 'error');
  try {
    const { error } = await (await connect()).auth.signInWithIdToken({
      provider: 'google',
      token,
      nonce: pending.nonce,
    });
    if (error) throw error;
  } catch {
    showToast('登入失敗，請再試一次', 'error');
  }
}
export async function signOut() {
  const { error } = await (await connect()).auth.signOut({ scope: 'local' });
  if (error) throw Error(error.message);
}

export function startSync() {
  if (!syncEnabled) return;
  // 每次保存都會換新物件，內容真的變了才同步；關掉草稿時補上剛才略過的更新
  let seen = '';
  effect(() => {
    if (!committed.value || editing.value) return;
    const digest = contentDigest(committed.value);
    if (digest === seen && !pullDeferred) return;
    seen = digest;
    pullDeferred = false;
    schedule(800);
  });
  window.addEventListener('online', () => {
    request.abort();
    schedule(0);
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') schedule(0);
  });
  window.addEventListener('storage', (e) => {
    if (account.peek() && e.key === 'sap_profile_v3_116')
      void withProfileLock(adoptStored).catch(() => {});
  });
  void finishGoogle();
  // 沒登入過就不載入 Supabase
  if (
    localStorage.getItem(AUTH_KEY) ||
    new URLSearchParams(location.search).has('code')
  )
    void connect().catch((e) => (syncError.value = (e as Error).message));
}
