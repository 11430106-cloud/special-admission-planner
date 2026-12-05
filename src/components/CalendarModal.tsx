import {setCalendarId,withProfileLock} from '../state/store';
import { toEvents } from '../calendar/events';
import { clientId, syncToGoogle, syncBusy, syncProgress, syncResult, syncError } from '../calendar/gcal';
import { downloadIcs } from '../calendar/ics';
import { calendarId, filtered, modal, showToast, watched } from '../state/store';
import { Icon } from './Icon';
import { Modal } from './Modal';

const LIMIT = 150;

export function CalendarModal() {
  const busy = syncBusy;
  const progress = syncProgress;
  const result = syncResult;
  const error = syncError;

  const list = watched.value.length ? watched.value : filtered.value;
  const events = list.flatMap(toEvents);
  const tooMany = list.length > LIMIT;
  const hasClient = !!clientId();

  const run = async () => {
    busy.value = true;
    error.value = null;
    result.value = null;
    try {
      const r = await syncToGoogle(events, calendarId.value, (d, t) => (progress.value = [d, t]));
      await withProfileLock(()=>{if(!setCalendarId(r.calendarId))throw Error('日曆已同步，連線識別尚未保存');});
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
          {list.length} 個系所・{events.length} 個事件
        </p>
        {tooMany && <p class="notice">超過 {LIMIT} 個系所</p>}

        <section class="cal-opt" aria-label="Google 日曆">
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
            <p class="muted small">Google日曆尚未啟用</p>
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

        <section class="cal-opt" aria-label="下載行事曆檔案">
          <button type="button" class="btn" disabled={!events.length || tooMany} onClick={() => downloadIcs(events)}>
            <Icon name="download" /> 下載 .ics
          </button>
        </section>
      </div>
    </Modal>
  );
}
