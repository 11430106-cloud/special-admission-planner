import { useSignal, useSignalEffect } from '@preact/signals';
import { draft, phase, problem, skipSetup } from '../voice/flow';
import { LiveText, RecordButton, RecordTime, VoiceProblem } from './RecordButton';
import { VoiceInput } from './VoiceInput';

const HINT = '自然說明，就像聊天一樣';

/** 新用戶登入後的第一個畫面 */
export function VoiceSetup() {
  const typing = useSignal(false);
  // 錄完換成訊息框，改好再送出
  useSignalEffect(() => {
    if (draft.value) typing.value = true;
  });
  return (
    <main class="voice-setup">
      <button type="button" class="btn" onClick={skipSetup}>
        跳過
      </button>
      {typing.value ? (
        <VoiceInput hint={HINT} autoFocus />
      ) : (
        <>
          <RecordButton icon={56} onDenied={() => (typing.value = true)} />
          <VoiceProblem />
          <LiveText />
          {phase.value === 'recording' ? (
            <RecordTime />
          ) : problem.value ? null : (
            <p>{phase.value === 'working' ? '整理中' : HINT}</p>
          )}
        </>
      )}
    </main>
  );
}
