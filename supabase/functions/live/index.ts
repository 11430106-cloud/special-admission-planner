import { readAudio } from '../_shared/audio.ts';
import { serve } from '../_shared/openrouter.ts';
import { spoken, VOCABULARY } from '../transcribe/prompt.ts';

// 只給使用者看聽到哪裡，一次最多一句
serve('live', 0.02, async (req, call) => {
  const { text } = await call('/audio/transcriptions', {
    model: 'openai/gpt-4o-mini-transcribe',
    language: 'zh',
    prompt: VOCABULARY,
    input_audio: await readAudio(req, 600 * 1024),
  });
  return { text: spoken(text) };
});
