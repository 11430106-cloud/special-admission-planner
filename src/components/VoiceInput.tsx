import { useLayoutEffect, useRef } from 'preact/hooks';
import { cancelInput, draft, live, phase, submitDraft } from '../voice/flow';
import { GrowingInput } from './GrowingInput';
import { Icon } from './Icon';
import { LiveText, RecordButton, RecordTime, VoiceProblem } from './RecordButton';

/** 錄音或打字；主頁下方、核對畫面和首次設定共用 */
export function VoiceInput({
  hint,
  autoFocus,
}: {
  hint: string;
  autoFocus?: boolean;
}) {
  const input = useRef<HTMLTextAreaElement>(null);
  const typed = !!draft.value.trim();
  const recording = phase.value === 'recording';
  const working = phase.value === 'working';
  const heard = recording || (working && !!live.value);
  const focusEnd = () => {
    input.current?.focus();
    input.current?.setSelectionRange(draft.peek().length, draft.peek().length);
  };
  useLayoutEffect(() => {
    if (autoFocus) focusEnd();
  }, []);
  // 錄完接著就能改
  const recorded = useRef(false);
  useLayoutEffect(() => {
    if (recording) recorded.current = true;
    else if (phase.value === 'idle' && recorded.current) {
      recorded.current = false;
      if (draft.peek()) focusEnd();
    }
  }, [phase.value]);

  return (
    <form
      class="voice-input"
      onSubmit={(e) => {
        e.preventDefault();
        void submitDraft();
      }}
    >
      <VoiceProblem />
      {heard ? (
        <>
          <button type="button" class="icon-btn" aria-label="取消錄音" title="取消" onClick={cancelInput}>
            <Icon name="close" />
          </button>
          <LiveText />
          {recording && <RecordTime />}
        </>
      ) : (
        <GrowingInput
          inputRef={input}
          text={draft}
          hint={hint}
          placeholder={working ? '整理中' : hint}
          readOnly={working}
          maxLength={2000}
          onSend={() => void submitDraft()}
        />
      )}
      <RecordButton icon={22} quiet={typed && !heard} onDenied={() => input.current?.focus()} />
      {typed && !heard && (
        <button type="submit" class="btn primary voice-btn" aria-label="送出" title="送出" aria-disabled={working}>
          <Icon name="send" size={22} />
        </button>
      )}
    </form>
  );
}
