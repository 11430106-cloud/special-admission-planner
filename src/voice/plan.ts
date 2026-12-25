import type {
  PlanAction,
  PlanRequest,
  PlanResult,
} from '../../supabase/functions/plan/prompt';
import { deptAbbr, schoolAbbr } from '../lib/abbr';
import { decodeTodo, todoView } from '../lib/todo';
import { applicationKey, statusLabel } from '../preparation/model';
import type { Profile } from '../state/profile';
import {
  applyEntries,
  describe,
  type Change,
  type Entry,
  type PlanContext,
  type TodoStep,
} from './changes';
import { findMentions } from './mentions';

const FEE_MAX = 100_000;

function progress(p: Profile, id: string, ctx: PlanContext): string {
  const program = ctx.programs.get(id)!;
  const raw = p.settings.todo[id] ?? 0;
  const view = todoView(program, raw, ctx.today);
  const { step } = decodeTodo(raw);
  const items = Object.values(p.preparation.applications[applicationKey(id)] ?? {});
  return [
    ...(view.mode === 'steps' ? view.steps.slice(0, step) : []),
    ...items.map((i) => `${i.title}${statusLabel[i.status]}`),
  ].join('、');
}

/** 清單和核對中的校系用代號，模型不會看到也編不出校系 ID */
export function planRequest(
  text: string,
  pending: Entry[],
  profile: Profile,
  ctx: PlanContext,
) {
  const ids = [
    ...new Set([
      ...profile.settings.watchlist,
      ...pending.flatMap((e) => e.programId ?? []),
    ]),
  ].filter((id) => ctx.programs.has(id));
  const full = (id: string) => {
    const p = ctx.programs.get(id)!;
    return `${p.school}${p.deptDisplay}（${schoolAbbr(p.school)}${deptAbbr(p.dept, p.plan)}）`;
  };
  const schools = [...new Set([...ctx.programs.values()].map((p) => p.school))];
  const body: PlanRequest = {
    text,
    schools: schools.map((s) => `${s}（${schoolAbbr(s)}）`),
    // 接在 e 後面編號，模型把 p2 寫成 e2 時才不會刪錯
    known: ids.map((id, i) => ({
      ref: `p${pending.length + i + 1}`,
      name: full(id),
      progress: progress(profile, id, ctx),
    })),
    pending: pending.map((e, i) => ({
      ref: `e${i + 1}`,
      text: `${e.programId ? full(e.programId) : e.heard || '沒講校系'}：${describe(e.change)}`,
    })),
  };
  return { body, ids };
}

function readChange(a: PlanAction): Change | null {
  const item = a.item?.trim().slice(0, 40) || '備審資料';
  switch (a.action) {
    case 'watch':
    case 'unwatch':
    case 'drop':
    case 'undrop':
      return { type: a.action };
    case 'setTodo':
      return a.done.length || a.undone.length
        ? { type: 'setTodo', done: a.done, undone: a.undone }
        : null;
    case 'setItemStatus':
      return a.status && { type: 'setItemStatus', item, status: a.status };
    case 'addNote': {
      const text = a.note?.trim().slice(0, 500);
      return text ? { type: 'addNote', item, text } : null;
    }
    case 'setFee':
      return a.amount !== null && a.amount >= 0 && a.amount <= FEE_MAX
        ? { type: 'setFee', amount: a.amount }
        : null;
  }
}

/** 原話對得到校系就以原話為準，對不到（同音錯字、只講「那間」）才用模型的判斷 */
function resolve(
  a: PlanAction,
  change: Change,
  ids: string[],
  known: string | undefined,
  current: string | null,
  ctx: PlanContext,
): Pick<Entry, 'heard' | 'programId' | 'candidates'> {
  const programs = [...ctx.programs.values()];
  const only = (text: string) => {
    const found = findMentions(text, programs);
    return found.length === 1 ? found[0] : null;
  };
  const said = only(a.heard);
  const mention =
    said && (said.dept || !a.dept)
      ? said
      : (a.school && only(`${a.school}${a.dept ?? ''}`)) || said;
  if (!mention) {
    const heard = a.school || a.dept ? a.heard : '';
    const programId = known ?? (heard ? null : current);
    if (programId) return { heard, programId, candidates: [programId] };
    const unnamed = !heard && change.type !== 'watch';
    return { heard: heard || a.heard, programId: null, candidates: unnamed ? ids : [] };
  }
  const { heard } = mention;

  // ids 含清單和核對中的校系
  const mine = mention.ids.filter((id) => ids.includes(id));
  const others = mention.ids.filter((id) => !ids.includes(id));
  const candidates = change.type === 'watch' ? others : [...mine, ...others];
  // 講了系名但這間學校沒有，不能猜成別的系
  if (a.dept && !mention.dept) return { heard, programId: null, candidates };
  const programId =
    mention.ids.length === 1
      ? mention.ids[0]
      : change.type !== 'watch' && mine.length === 1
        ? mine[0]
        : null;
  return { heard, programId, candidates };
}

/** 同一個校系，還沒選校系時用原話分 */
export const place = (e: Entry) => e.programId ?? `?${e.heard}`;

/** 同一校系的同一件事 */
const subject = (e: Entry) => {
  const { change } = e;
  return [
    place(e),
    change.type,
    'item' in change ? change.item : '',
    change.type === 'addNote' ? change.text : '',
  ].join('|');
};

/** 「報名了」之後又說「還沒繳費」，兩句都要留 */
function combine(old: Change, now: Change): Change {
  if (old.type !== 'setTodo' || now.type !== 'setTodo') return now;
  const keep = (steps: TodoStep[], undo: TodoStep[]) =>
    steps.filter((s) => !undo.includes(s));
  return {
    type: 'setTodo',
    done: [...new Set([...keep(old.done, now.undone), ...now.done])],
    undone: [...new Set([...keep(old.undone, now.done), ...now.undone])],
  };
}

export function mergePlan(
  result: PlanResult,
  pending: Entry[],
  ids: string[],
  profile: Profile,
  ctx: PlanContext,
): Entry[] {
  const { watchlist } = profile.settings;
  const at = (ref: string): Entry | undefined => pending[Number(ref.slice(1)) - 1];
  const known = (a: PlanAction): string | undefined =>
    a.known ? ids[Number(a.known.slice(1)) - 1 - pending.length] : undefined;
  const removed = new Set(result.remove.map((r) => at(r)?.id));
  let entries = pending.filter((e) => !removed.has(e.id));

  // 「成大是資工才對」，成大電機的每一筆都跟著換過去
  for (const a of result.actions) {
    const change = readChange(a);
    if (!change) continue;
    const target = resolve(a, change, ids, known(a), null, ctx);
    const school = (id: string | null) => id && ctx.programs.get(id)?.school;
    // 模型有時只把舊的列在 remove，沒寫是哪一筆換的
    const old = a.replaces
      ? at(a.replaces)
      : pending.find(
          (e) =>
            removed.has(e.id) &&
            e.change.type === change.type &&
            school(e.programId) === school(target.programId),
        );
    if (old && target.programId && target.programId !== old.programId)
      entries = pending
        .filter((e) => entries.includes(e) || place(e) === place(old))
        .map((e) => (place(e) === place(old) ? { ...e, ...target } : e));
  }

  const put = (e: Entry, replaces?: Entry) => {
    const old = replaces ?? entries.find((x) => subject(x) === subject(e));
    if (!old) entries = [...entries, e];
    else {
      const change = replaces ? e.change : combine(old.change, e.change);
      // 舊的那筆可能同時列在 remove
      const next = { ...e, id: old.id, change };
      entries = entries.some((x) => x.id === old.id)
        ? entries.map((x) => (x.id === old.id ? next : x))
        : [...entries, next];
    }
  };
  // 核對中只有一個校系時，接著沒講校系的就是它
  const talking = new Set(entries.length ? entries.map((e) => e.programId) : ids);
  let current = talking.size === 1 ? [...talking][0] : null;
  const everywhere: Change[] = [];
  for (const a of result.actions) {
    const change = readChange(a);
    if (!change) continue;
    const changes = [change];
    if (
      change.type === 'setItemStatus' &&
      change.item === '備審資料' &&
      change.status === 'ready'
    )
      changes.push({ type: 'setTodo', done: ['備審完成'], undone: [] });
    // 「我就報了」模型有時寫成 watch 加 done
    if (change.type === 'watch' && a.done.length)
      changes.push({ type: 'setTodo', done: a.done, undone: a.undone });
    if (a.all) {
      everywhere.push(...changes);
      continue;
    }
    changes.forEach((c, i) => {
      // 同一段話剛說要報的也算清單裡的
      const mine = [...new Set([...ids, ...entries.flatMap((e) => e.programId ?? [])])];
      const target = resolve(a, c, mine, known(a), current, ctx);
      put(
        { id: crypto.randomUUID(), ...target, change: c, on: true },
        a.replaces && i === 0 ? at(a.replaces) : undefined,
      );
      // 後半句沒講校系，就是前面剛講的那個
      current = target.programId ?? current;
    });
  }

  // 剛說要加又說不要，等於沒說
  const cancelled = new Set(
    entries
      .filter((e) => e.change.type === 'unwatch' && e.programId && !watchlist.includes(e.programId))
      .map((e) => e.programId),
  );
  entries = entries.filter((e) => !cancelled.has(e.programId));

  const gone = new Set(
    entries
      .filter((e) => ['unwatch', 'drop'].includes(e.change.type))
      .map((e) => e.programId),
  );
  const targets = new Map<string, Pick<Entry, 'heard' | 'programId' | 'candidates'>>();
  for (const id of watchlist)
    if (!gone.has(id)) targets.set(id, { heard: '', programId: id, candidates: [id] });
  for (const { heard, programId, candidates, change } of entries)
    if (change.type === 'watch')
      targets.set(programId ?? heard, { heard, programId, candidates });
  for (const change of everywhere)
    for (const target of targets.values())
      put({ id: crypto.randomUUID(), ...target, change, on: true });

  // 備審寫好了但待辦還輪不到這一步時，只留資料進度
  const early = new Set(
    applyEntries(profile, entries, ctx)
      .rows.filter(
        ({ entry: { change }, blocked }) =>
          blocked &&
          change.type === 'setTodo' &&
          change.done.join() === '備審完成' &&
          !change.undone.length,
      )
      .map((r) => r.entry.id),
  );
  entries = entries.filter((e) => !early.has(e.id));
  const order = [...new Set(entries.map(place))];
  return entries.sort((a, b) => order.indexOf(place(a)) - order.indexOf(place(b)));
}
