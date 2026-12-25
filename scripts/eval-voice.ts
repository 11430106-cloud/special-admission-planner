/** 用真的模型跑一遍口語句子：npm run eval:voice，多跑幾輪加 -- 5。會花 OpenRouter 額度，一輪約 0.01 美元 */
import { readFileSync } from 'node:fs';
import { planBody, readPlan, type PlanResult } from '../supabase/functions/plan/prompt';
import { mergeRequirements } from '../src/preparation/requirements';
import { emptyProfile } from '../src/state/profile';
import type { Program } from '../src/types';
import type { Change, Entry, PlanContext } from '../src/voice/changes';
import { mergePlan, planRequest } from '../src/voice/plan';
import { CASES, IDS } from '../tests/voice-cases';

const json = (f: string) => JSON.parse(readFileSync(`public/data/${f}.json`, 'utf8'));
const programs = new Map<string, Program>(
  json('programs').programs.map((p: Program) => [p.id, p]),
);
const requirements = mergeRequirements(json('requirements'), json('brochure'), programs);
const key = /^OPENROUTER_API_KEY=(.+)$/m
  .exec(readFileSync('supabase/functions/.env', 'utf8'))![1]
  .trim();
const nameOf = new Map(Object.entries(IDS).map(([name, id]) => [id, name]));

const detail = (c: Change) => {
  switch (c.type) {
    case 'setTodo':
      return [...c.done, ...c.undone.map((s) => `沒${s}`)].sort().join('');
    case 'setItemStatus':
      return `${c.item}=${c.status}`;
    case 'addNote':
      return 'note';
    case 'setFee':
      return `fee=${c.amount}`;
    default:
      return c.type;
  }
};
const show = (e: Entry) =>
  `${e.programId ? (nameOf.get(e.programId) ?? e.programId) : '?'} ${detail(e.change)}`;

async function ask(body: object) {
  const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const out = await res.json();
  if (!res.ok || out.error) throw Error(out.error?.message ?? res.status);
  cost += out.usage.cost;
  return { provider: out.provider as string, result: readPlan(out) };
}

async function plan(text: string, pending: Entry[], list: string[], ctx: PlanContext) {
  const profile = emptyProfile();
  profile.settings.watchlist = list;
  const { body, ids } = planRequest(text, pending, profile, ctx);
  const started = Date.now();
  let { provider, result } = await ask(planBody(body));
  if (!result) {
    retried++;
    ({ provider, result } = await ask(planBody(body)));
  }
  if (!result) throw Error('兩次都讀不出來');
  return {
    entries: mergePlan(result, pending, ids, profile, ctx),
    result,
    provider,
    ms: Date.now() - started,
  };
}

const rounds = Number(process.argv.find((a) => /^\d+$/.test(a)) ?? 1);
let cost = 0;
let retried = 0;
let slowest = 0;
const outcome = await Promise.all(
  Array.from({ length: rounds }, () => CASES).flat().map(async (c) => {
    const list = (c.list ?? []).map((n) => IDS[n]);
    const ctx: PlanContext = {
      programs,
      requirements,
      today: c.today ?? '2026-10-10',
      watchMax: 400,
    };
    try {
      let entries: Entry[] = [];
      let result: PlanResult | undefined;
      let provider = '';
      for (const text of [c.say].flat()) {
        const r = await plan(text, entries, list, ctx);
        ({ entries, result, provider } = r);
        slowest = Math.max(slowest, r.ms);
      }
      const got = entries.map(show).filter((x) => !c.also?.includes(x)).sort();
      const want = [...c.want].sort();
      const wrongSchool = entries.some(
        (e) => e.programId && ![...c.want, ...(c.also ?? [])].some((w) => w.startsWith(`${nameOf.get(e.programId!)} `)),
      );
      return { c, got, want, result, provider, ok: got.join() === want.join(), wrongSchool };
    } catch (e) {
      return { c, got: [(e as Error).message], want: c.want, ok: false, wrongSchool: false };
    }
  }),
);
for (const r of outcome.filter((x) => !x.ok)) {
  console.log(`\n✗ ${[r.c.say].flat().join(' ／ ')}\n  要 ${r.want.join('，') || '沒有'}\n  得 ${r.got.join('，') || '沒有'}`);
  if (process.argv.includes('--raw')) console.log(r.provider, JSON.stringify(r.result));
}
console.log(
  `\n${outcome.filter((r) => r.ok).length}/${outcome.length} 全對，校系對錯 ${outcome.filter((r) => r.wrongSchool).length} 句，花費 ${cost.toFixed(4)} 美元，重送 ${retried} 次，最慢 ${slowest} ms`,
);
