import { readAudio } from '../_shared/audio.ts';
import { serve } from '../_shared/openrouter.ts';
import { spoken, VOCABULARY } from './prompt.ts';

// 模型一次最多收 25 分鐘，約 0.15 美元。使用者會先看過再送出
serve('transcribe', 0.16, async (req, call) => {
  const { text } = await call('/audio/transcriptions', {
    model: 'openai/gpt-4o-transcribe',
    language: 'zh',
    prompt: VOCABULARY,
    input_audio: await readAudio(req, 2.5 * 1024 * 1024),
  });
  return { text: spoken(text) };
});
