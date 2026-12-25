import { UserError } from '../_shared/error.ts';
import { serve } from '../_shared/openrouter.ts';
import { helpBody, readHelp, type HelpRequest } from './prompt.ts';

const text = (v: unknown, max: number) =>
  typeof v === 'string' && !!v.trim() && v.length <= max;

function read(raw: string): HelpRequest {
  const v = JSON.parse(raw);
  if (text(v?.question, 1e6) && v.question.length > 500) throw new UserError('問題太長了，縮短一點');
  if (
    !text(v?.question, 500) ||
    !Array.isArray(v.turns) ||
    v.turns.length > 3 ||
    !v.turns.every((t: any) => text(t?.question, 500) && text(t?.answer, 2000))
  )
    throw new UserError('內容格式不對');
  return v;
}

serve('help', 0.004, async (req, call) => {
  const body = helpBody(read(await req.text()));
  const answer =
    readHelp(await call('/chat/completions', body)) ??
    readHelp(await call('/chat/completions', body));
  if (!answer) throw new UserError('答不出來，換個方式問', 502);
  return { answer };
});
