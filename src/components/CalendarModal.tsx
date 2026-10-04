import { useSignal } from '@preact/signals';
import { toEvents } from '../calendar/events';
import { CALENDAR_NAME, clientId, syncToGoogle, type SyncResult } from '../calendar/gcal';
import { downloadIcs } from '../calendar/ics';
import { byId, calendarId, favorites, filtered, modal, showToast } from '../state/store';
import type { Program } from '../types';
import { Icon } from './Icon';
import { Modal } from './Modal';

const LIMIT = 100;

function targetPrograms(): { list: Program[]; source: 'favorites' | 'filtered' } {
  if (favorites.value.length) {
    return {
      list: favorites.value.map((id) => byId.value.get(id)).filter((p): p is Program => !!p),
      source: 'favorites',
    };
  }
  return { list: filtered.value, source: 'filtered' };
}

export function CalendarModal() {
  const busy = useSignal(false);
  const progress = useSignal<[number, number] | null>(null);
  const result = useSignal<SyncResult | null>(null);
  const error = useSignal<string | null>(null);

  const { list, source } = targetPrograms();
  const events = list.flatMap(toEvents);
  const tooMany = list.length > LIMIT;
  const hasClient = !!clientId();

  const run = async () => {
    busy.value = true;
    error.value = null;
    result.value = null;
    try {
      const r = await syncToGoogle(events, calendarId.value, (d, t) => (progress.value = [d, t]));
      calendarId.value = r.calendarId;
      result.value = r;
      showToast(r.failed.length ? `同步完成，但有 ${r.failed.length} 筆失敗` : '已同步到 Google 日曆', r.failed.length ? 'error' : 'ok');
    } catch (e) {
      error.value = (e as Error).message;
    } finally {
      busy.value = false;
      progress.value = null;
    }
  };

  return (
    <Modal title="同步到行事曆" onClose={() => (modal.value = null)}>
      <div class="cal">
        <p>
          將{source === 'favorites' ? '「我的關注」' : '目前篩選結果'}的 <strong>{list.length}</strong> 個系所，共{' '}
          <strong>{events.length}</strong> 個事件（簡章公告、報名期間、報名截止、考試、放榜）加入行事曆。
        </p>
        {source === 'filtered' && (
          <p class="muted small">提示：先用星號加入關注，就只會同步關注的系所。</p>
        )}
        {tooMany && (
          <p class="notice">超過 {LIMIT} 個系所，請先縮小篩選範圍或改用關注清單。</p>
        )}

        <section class="cal-opt">
          <h3>Google 日曆（一鍵同步）</h3>
          <p class="small muted">
            會在你的 Google 帳號建立專用日曆「{CALENDAR_NAME}」，不影響主日曆。重複同步會更新既有事件，取消關注的系所會從該日曆移除。
          </p>
          {hasClient ? (
            <button type="button" class="btn primary" disabled={busy.value || tooMany || !events.length} onClick={run}>
              <Icon name="calendar" />
              {busy.value
                ? progress.value
                  ? `同步中 ${progress.value[0]}/${progress.value[1]}`
                  : '連線中…'
                : '同步到 Google 日曆'}
            </button>
          ) : (
            <p class="notice small">網站管理者尚未設定 Google OAuth，暫時請用下方的 .ics 檔匯入。</p>
          )}
          {result.value && (
            <p class="small">
              新增 {result.value.added}、更新 {result.value.updated}、移除 {result.value.removed}
              {result.value.failed.length > 0 && `、失敗 ${result.value.failed.length}`}。
              <a href="https://calendar.google.com/" target="_blank" rel="noopener noreferrer">
                開啟 Google 日曆
              </a>
            </p>
          )}
          {error.value && <p class="notice error small">同步失敗：{error.value}</p>}
        </section>

        <section class="cal-opt">
          <h3>下載 .ics 檔</h3>
          <p class="small muted">可匯入 Google 日曆、Apple 行事曆、Outlook。不需授權。</p>
          <button type="button" class="btn" disabled={!events.length || tooMany} onClick={() => downloadIcs(events)}>
            <Icon name="download" /> 下載 .ics
          </button>
        </section>
      </div>
    </Modal>
  );
}
