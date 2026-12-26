import { toEvents } from '../calendar/events';
import { syncBusy, syncProgress } from '../calendar/gcal';
import { downloadIcs } from '../calendar/ics';
import {
  calendarError,
  googleClientId,
  linked,
  linking,
  MAX_PROGRAMS,
  startLink,
  syncCalendar,
  unlink,
} from '../calendar/link';
import { filtered, modal, showToast, watched } from '../state/store';
import { account, functionsOn } from '../state/sync';
import { Icon } from './Icon';
import { Modal } from './Modal';
import { SignInButton } from './SignInButton';

function GoogleCalendar() {
  const fail = (e: unknown) => showToast((e as Error).message, 'error');
  if (!account.value) return <SignInButton />;
  if (linking.value) return <p>連結中</p>;
  if (linked.value === undefined) return calendarError.value ? <p role="alert">{calendarError.value}</p> : null;
  if (!linked.value)
    return (
      <>
        {calendarError.value && <p role="alert">{calendarError.value}</p>}
        <button type="button" class="btn primary" onClick={() => void startLink().catch(fail)}>
          <Icon name="calendar" />
          連結 Google 日曆
        </button>
      </>
    );
  const progress = syncProgress.value;
  return (
    <>
      <div class="account-row">
        <span>{linked.value.email}</span>
        <button type="button" class="btn" disabled={syncBusy.value} onClick={() => void unlink().catch(fail)}>
          解除連結
        </button>
      </div>
      {syncBusy.value ? (
        <p>更新中{progress && progress[1] > 0 && ` ${progress[0]}/${progress[1]}`}</p>
      ) : calendarError.value ? (
        <p role="alert">
          {calendarError.value}
          <button type="button" class="link-like" onClick={() => void syncCalendar()}>
            再試一次
          </button>
        </p>
      ) : (
        <a href="https://calendar.google.com/" target="_blank" rel="noopener noreferrer">
          開啟 Google 日曆
        </a>
      )}
    </>
  );
}

export function CalendarModal() {
  const list = watched.value.length ? watched.value : filtered.value;
  const events = list.flatMap(toEvents);
  const tooMany = list.length > MAX_PROGRAMS;
  return (
    <Modal title="同步到行事曆" onClose={() => (modal.value = null)}>
      <div class="cal">
        <p>
          {list.length} 個系所・{events.length} 個事件
        </p>
        {tooMany && <p class="notice">超過 {MAX_PROGRAMS} 個系所</p>}

        {functionsOn && googleClientId && (
          <section class="cal-opt" aria-label="Google 日曆">
            <GoogleCalendar />
          </section>
        )}

        <section class="cal-opt" aria-label="下載行事曆檔案">
          <button type="button" class="btn" disabled={!events.length || tooMany} onClick={() => downloadIcs(events)}>
            <Icon name="download" /> 下載 .ics
          </button>
        </section>
      </div>
    </Modal>
  );
}
