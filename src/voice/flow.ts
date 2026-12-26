import { computed, signal } from '@preact/signals';
import { allRequirements } from '../preparation/upload';
import type { PlanResult } from '../../supabase/functions/plan/prompt';
import { isBlank } from '../state/reconcile';
import {
  applyPlan,
  byId,
  committed,
  perform,
  showToast,
  today,
  undoPlan,
  WATCH_MAX,
} from '../state/store';
import { account, callFunction, functionsOn, RetryableError, synced } from '../state/sync';
import { applyEntries, type Entry, type PlanContext } from './changes';
import { listen, openMic, release, type Listening } from './listen';
import { mergePlan, planRequest } from './plan';

export const MAX_SECONDS = 120;
const SKIP_KEY = 'sap_setup_116';

const skipped = signal(localStorage.getItem(SKIP_KEY));
/** 登入了但什麼都還沒有，先用講的建立計畫 */
export const needsSetup = computed(
  () =>
    functionsOn &&
    !!account.value &&
    synced.value &&
    skipped.value !== account.value.id &&
    !!committed.value &&
    isBlank(committed.value),
);
export function skipSetup() {
  cancelInput();
  draft.value = '';
  skipped.value = account.peek()!.id;
  localStorage.setItem(SKIP_KEY, skipped.value);
}

export const phase = signal<'idle' | 'recording' | 'working'>('idle');
export const seconds = signal(0);
/** 邊講邊轉的文字，停止後改放進 draft */
export const live = signal('');
/** 訊息框裡的字，錄音和打字共用，送出整理成功才清掉 */
export const draft = signal('');
/** 顯示在麥克風旁邊；對話框開著時 toast 會被蓋住 */
export const problem = signal<{
  text: string;
  retry?: () => void;
  /** 沒有出錯，只是這句不能用來更新 */
  hint?: true;
} | null>(null);
/** 等使用者核對的修改；null 表示沒有開啟核對 */
export const entries = signal<Entry[] | null>(null);

const context = computed<PlanContext>(() => ({
  programs: byId.value,
  requirements: allRequirements.value,
  today: today.value,
  watchMax: WATCH_MAX,
}));
/** 依目前資料即時算，其他裝置剛同步進來的修改也會算進去 */
export const review = computed(() =>
  entries.value && committed.value
    ? applyEntries(committed.value, entries.value, context.value)
    : null,
);

let listening: Listening | null = null;
let clock: ReturnType<typeof setInterval> | undefined;
let run = 0;
let request = new AbortController();

/** 回傳 false 表示不能錄音，改用打字 */
export async function startRecording(): Promise<boolean> {
  if (phase.peek() !== 'idle') return true;
  const mine = ++run;
  problem.value = null;
  phase.value = 'working';
  live.value = '';
  let ctx: AudioContext | undefined;
  let stream: MediaStream | undefined;
  const close = () => void ctx?.close();
  try {
    ctx = new AudioContext();
    await ctx.resume();
    const mic = await openMic(ctx);
    stream = mic.stream;
    if (mine !== run) {
      release(stream);
      close();
      return true;
    }
    const current = listen(mic, (text) => (live.value = text), stopRecording);
    listening = {
      stop: () => current.stop().finally(close),
    };
  } catch {
    if (stream) release(stream);
    close();
    if (mine === run) {
      phase.value = 'idle';
      problem.value = { text: '無法使用麥克風，可以改用打字' };
    }
    return false;
  }
  seconds.value = 0;
  phase.value = 'recording';
  clock = setInterval(() => {
    if (++seconds.value >= MAX_SECONDS) stopRecording();
  }, 1000);
  return true;
}
function stopListening() {
  clearInterval(clock);
  const stopped = listening?.stop();
  listening = null;
  return stopped;
}
export async function stopRecording() {
  const mine = run;
  const stopped = stopListening();
  if (!stopped) return;
  phase.value = 'working';
  const audio = await stopped;
  if (mine !== run) return;
  if (audio) return void transcribe(audio);
  phase.value = 'idle';
  problem.value = { text: '麥克風沒有聲音，換一支再試' };
}
/** 丟掉這次錄音或還沒整理完的結果，訊息框和核對中的修改留著 */
export function cancelInput() {
  run++;
  request.abort();
  void stopListening();
  phase.value = 'idle';
  live.value = '';
  problem.value = null;
}
export function closeReview() {
  cancelInput();
  draft.value = '';
  entries.value = null;
  // 核對時底部的麥克風會收起來，畫回來後焦點才放得上去
  requestAnimationFrame(() =>
    document.querySelector<HTMLElement>('.voice-bar .voice-btn')?.focus(),
  );
}

/** 共用的等待、取消和錯誤提示 */
async function work(job: (signal: AbortSignal, stale: () => boolean) => Promise<void>) {
  const mine = run;
  phase.value = 'working';
  problem.value = null;
  request = new AbortController();
  try {
    await job(request.signal, () => mine !== run);
  } catch (e) {
    if (mine === run)
      problem.value = {
        text: (e as Error).message,
        retry:
          e instanceof RetryableError
            ? () => {
                run++;
                void work(job);
              }
            : undefined,
      };
  } finally {
    if (mine === run) phase.value = 'idle';
  }
}

/** 放進訊息框給使用者改，不直接送出 */
const transcribe = (audio: Blob) =>
  work(async (signal, stale) => {
    // 整段重聽沒聽出來或連不上，就用剛剛邊講邊出現的
    const seen = live.peek();
    const text = await callFunction<{ text: string }>('transcribe', audio, signal).then(
      (r) => r.text.trim() || seen,
      (e) => {
        if (seen) return seen;
        throw e;
      },
    );
    if (stale()) return;
    live.value = '';
    if (text) draft.value += text;
    else problem.value = { text: '沒聽清楚，再說一次' };
  });

export async function submitDraft() {
  if (phase.peek() !== 'idle' || !draft.peek().trim()) return;
  run++;
  await work(async (signal, stale) => {
    const pending = entries.peek() ?? [];
    const { body, ids } = planRequest(
      draft.peek(),
      pending,
      committed.peek()!,
      context.peek(),
    );
    const result = await callFunction<PlanResult>('plan', body, signal);
    if (stale()) return;
    if (!result.actions.length && !result.remove.length) {
      problem.value = { text: '這裡用來更新進度，像「清大資工報名好了」', hint: true };
      return;
    }
    // 等待時勾選或選過的校系要留著
    const latest = new Map(entries.peek()?.map((e) => [e.id, e]));
    const merged = mergePlan(
      result,
      // 選好的校系併回同一校
      pending.map((e) => ({ ...(latest.get(e.id) ?? e), chosen: false })),
      ids,
      committed.peek()!,
      context.peek(),
    );
    // 清單是空的，「自傳寫好了」套不到任何校系
    if (!merged.length && !pending.length) {
      problem.value = {
        text: ids.length ? '這句沒有要改的進度' : '清單裡還沒有校系，先說想報哪幾間',
        hint: true,
      };
      return;
    }
    draft.value = '';
    entries.value = merged.length ? merged : null;
  });
}

const patch = (id: string, change: Partial<Entry>) =>
  (entries.value = entries
    .peek()!
    .map((e) => (e.id === id ? { ...e, ...change } : e)));
export const toggleEntry = (id: string, on: boolean) => patch(id, { on });
/** 同一句裡聽到的同一個校系一起選 */
export function chooseProgram(entry: Entry, programId: string) {
  entries.value = entries
    .peek()!
    .map((e) =>
      e.id === entry.id ||
      ((!e.programId || e.chosen) && e.heard === entry.heard)
        ? { ...e, programId, chosen: true }
        : e,
    );
}

export async function confirmReview() {
  const list = entries.peek();
  if (!list) return;
  const done = await perform(() => {
    applyPlan((p) => applyEntries(p, list, context.peek()).profile);
    return true;
  });
  if (!done) return;
  closeReview();
  showToast('已更新', 'ok', 10_000, {
    label: '復原',
    run: () =>
      void perform(() => {
        if (undoPlan()) showToast('已復原', 'ok');
        else showToast('之後又改過內容，沒有復原', 'error');
      }),
  });
}
