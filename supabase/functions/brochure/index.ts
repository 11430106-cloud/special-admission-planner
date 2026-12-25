import { UserError } from '../_shared/error.ts';
import { type Call, serve } from '../_shared/openrouter.ts';
import {
  type BrochureRequest,
  checkBody,
  extractBody,
  finish,
  keepQuoted,
} from './prompt.ts';

const MAX_CHARS = 120_000;

function read(raw: string): BrochureRequest {
  if (raw.length > MAX_CHARS) throw new UserError('簡章內容太多');
  const v = JSON.parse(raw);
  if (
    typeof v?.school !== 'string' ||
    typeof v.plan !== 'string' ||
    !(v.dept === null || typeof v.dept === 'string') ||
    !Array.isArray(v.pages) ||
    !v.pages.length ||
    !v.pages.every((p: any) => Number.isInteger(p?.n) && typeof p.text === 'string' && typeof p.raw === 'string')
  )
    throw new UserError('內容格式不對');
  return v;
}

/** 模型偶爾會寫到一半停住，再送一次 */
async function ask(call: Call, body: object) {
  for (let tries = 0; tries < 2; tries++)
    try {
      return JSON.parse((await call('/chat/completions', body)).choices[0].message.content);
    } catch (e) {
      if (e instanceof UserError) throw e;
    }
  throw new UserError('整理不出來，再試一次', 502);
}

serve('brochure', 0.03, async (req, call) => {
  const r = read(await req.text());
  const out = keepQuoted(r, await ask(call, extractBody(r)));
  const checked = out.items.length ? await ask(call, checkBody(r, out.items)) : { checks: [], missing: [] };
  return finish(r, out, checked);
});
