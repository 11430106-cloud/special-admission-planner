import { UserError } from '../_shared/error.ts';
import { serve } from '../_shared/openrouter.ts';
import { planBody, readPlan, type PlanRequest } from './prompt.ts';

const MAX_CHARS = 60_000;

const strings = (v: unknown, keys: string[]): boolean =>
  Array.isArray(v) &&
  v.every((x) => keys.every((k) => typeof x?.[k] === 'string'));

function read(raw: string): PlanRequest {
  if (raw.length > MAX_CHARS) throw new UserError('內容太多');
  const v = JSON.parse(raw);
  if (v?.text?.length > 3000) throw new UserError('太長了，分幾次送出');
  if (
    typeof v?.text !== 'string' ||
    !v.text.trim() ||
    !Array.isArray(v.schools) ||
    !v.schools.every((s: unknown) => typeof s === 'string') ||
    !strings(v.known, ['ref', 'name', 'progress']) ||
    !strings(v.pending, ['ref', 'text'])
  )
    throw new UserError('內容格式不對');
  return v;
}

// 最多約 6 萬字輸入、8000 token 輸出
serve('plan', 0.03, async (req, call) => {
  const body = planBody(read(await req.text()));
  const plan =
    readPlan(await call('/chat/completions', body)) ??
    readPlan(await call('/chat/completions', body));
  if (!plan) throw new UserError('整理不出來，分幾次說');
  return plan;
});
