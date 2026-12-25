import { useLayoutEffect, useRef } from 'preact/hooks';
import { openPage, page } from '../state/store';
import { draft, entries, live, needsSetup, phase, problem, seconds, startRecording, stopRecording } from '../voice/flow';
import { Icon } from './Icon';

export function RecordTime() {
  const s = seconds.value;
  return (
    <span class="voice-time" role="timer">
      {Math.floor(s / 60)}:{String(s % 60).padStart(2, '0')}
    </span>
  );
}

/** 錄音時邊講邊出現的文字，太長就停在最後一句 */
export function LiveText() {
  const box = useRef<HTMLParagraphElement>(null);
  useLayoutEffect(() => {
    if (box.current) box.current.scrollTop = box.current.scrollHeight;
  }, [live.value]);
  const text = draft.value + live.value;
  return text ? (
    <p ref={box} class="voice-live">
      {text}
    </p>
  ) : null;
}

/** 整理中只給螢幕報讀，畫面上寫在輸入框 */
export function VoiceProblem() {
  const p = problem.value;
  return (
    <>
      <span class="voice-status" role="status">
        {phase.value === 'working' && '整理中'}
      </span>
      {p && (
        <p class={`voice-problem${p.hint ? ' hint' : ''}`} role="alert">
          <span>{p.text}</span>
          {/* 核對中和首次設定沒有側欄，不能切頁 */}
          {p.hint && !entries.value && !needsSetup.value && (
            <>
              {page.value !== 'todos' && (
                <button type="button" class="btn" onClick={() => openPage('todos')}>
                  待辦清單
                </button>
              )}
              <button type="button" class="btn" onClick={() => openPage('help')}>
                使用說明
              </button>
            </>
          )}
          {p.retry && (
            <button type="button" class="btn" onClick={p.retry}>
              重試
            </button>
          )}
        </p>
      )}
    </>
  );
}

export function RecordButton({
  icon,
  quiet,
  onDenied,
}: {
  icon: number;
  /** 旁邊有送出時，送出才是主要的 */
  quiet?: boolean;
  onDenied: () => void;
}) {
  const recording = phase.value === 'recording';
  const record = async () => {
    if (!(await startRecording())) onDenied();
  };
  return (
    <button
      type="button"
      class={`btn voice-btn${quiet ? '' : ' primary'}${recording ? ' recording' : ''}`}
      aria-label={recording ? '停止錄音' : '開始錄音'}
      title={recording ? '停止' : '錄音'}
      aria-disabled={phase.value === 'working'}
      onClick={() => (recording ? stopRecording() : void record())}
    >
      <Icon name={recording ? 'stop-fill' : 'mic'} size={icon} />
    </button>
  );
}
