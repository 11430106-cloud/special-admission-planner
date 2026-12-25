import { UserError } from './error.ts';
import { admin, handle } from './http.ts';

const MONTH_LIMIT_USD = 3;
/** 每人每天的呼叫次數 */
const DAY_LIMITS = {
  // 這兩種合起來算，用講的一次算兩次（轉文字、整理）
  transcribe: 90,
  plan: 90,
  // 邊講邊轉每 1.5 秒左右一次
  live: 900,
  // 一份簡章：全校共同的和每個校系各兩次
  brochure: 120,
  help: 60,
};
type Kind = keyof typeof DAY_LIMITS;

async function reserve(user: string, kind: Kind, maxCost: number) {
  const { data, error } = await admin
    .rpc('reserve_voice', {
      for_user: user,
      for_kind: kind,
      max_cost: maxCost,
      month_limit: MONTH_LIMIT_USD,
      day_limit: DAY_LIMITS[kind],
    })
    .single<{ id: number | null; refused: string | null }>();
  if (error) throw error;
  if (data.refused)
    throw new UserError(
      data.refused === 'day' ? '今天的次數用完了' : '這個月的額度用完了',
      429,
    );
  return data.id!;
}

export type Call = (path: string, body: object) => Promise<any>;

/** 驗登入、扣額度，呼叫完把花費改成實際金額 */
export function serve(
  kind: Kind,
  maxCost: number,
  handler: (req: Request, call: Call) => Promise<object>,
) {
  handle(kind, (req, user) =>
    handler(req, async (path, body) => {
      const id = await reserve(user, kind, maxCost);
      const res = await fetch(`https://openrouter.ai/api/v1${path}`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${Deno.env.get('OPENROUTER_API_KEY')}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(60_000),
      });
      const result = await res.json().catch(() => null);
      const cost = res.ok ? result?.usage?.cost : 0;
      if (typeof cost === 'number')
        await admin.from('voice_usage').update({ cost_usd: cost }).eq('id', id);
      if (!res.ok || !result || result.error) {
        console.error(kind, res.status, result?.error?.message);
        throw new UserError('現在連不上，請再試一次', 502);
      }
      return result;
    }),
  );
}
