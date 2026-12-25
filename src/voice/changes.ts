import { encodeTodo, decodeTodo, TODO_MAX, TODO_PASSED, todoView } from '../lib/todo';
import {
  applicationKey,
  requirementItem,
  statusLabel,
  type Item,
  type Status,
} from '../preparation/model';
import type { Category, RequirementsFile } from '../preparation/types';
import type { Profile } from '../state/profile';
import type { Program } from '../types';

export type TodoStep = '報名' | '繳費' | '備審完成' | '上傳資料' | '通過';
/** 語音只能做這些修改，日期與繳交要求一律取自招生資料 */
export type Change =
  | { type: 'watch' }
  | { type: 'unwatch' }
  | { type: 'drop' }
  | { type: 'undrop' }
  | { type: 'setTodo'; done: TodoStep[]; undone: TodoStep[] }
  | { type: 'setItemStatus'; item: string; status: Status }
  | { type: 'addNote'; item: string; text: string }
  | { type: 'setFee'; amount: number };

export interface Entry {
  id: string;
  /** 原話裡的校系，對不到時顯示給使用者選 */
  heard: string;
  programId: string | null;
  candidates: string[];
  /** 校系是使用者剛選的，再講一次之前還能改 */
  chosen?: boolean;
  change: Change;
  on: boolean;
}
export interface Row {
  entry: Entry;
  text: string;
  /** 不能套用的原因 */
  blocked: string;
}
export interface PlanContext {
  programs: ReadonlyMap<string, Program>;
  requirements: RequirementsFile | null;
  today: string;
  watchMax: number;
}

/** 口語名稱對到的項目 */
export const ITEMS: Record<string, { match: RegExp; category: Category }> = {
  // 整份備審，不能算到「其他有利審查資料」那一項
  備審資料: { match: /備審|^(?!其他).*審查資料/, category: 'other' },
  自傳: { match: /自傳|自述/, category: 'autobiography' },
  讀書計畫: { match: /讀書計畫|學習計畫/, category: 'study-plan' },
  推薦函: { match: /推薦[函信]/, category: 'recommendation' },
  作品集: { match: /作品/, category: 'portfolio' },
  面試準備: { match: /面試|口試/, category: 'interview' },
};

type Outcome = Pick<Row, 'text' | 'blocked'>;
const ok = (text: string): Outcome => ({ text, blocked: '' });
const no = (text: string, blocked: string): Outcome => ({ text, blocked });

function watch(p: Profile, id: string, max: number): boolean {
  const s = p.settings;
  if (s.watchlist.includes(id)) return true;
  if (s.watchlist.length >= max) return false;
  s.watchlist.push(id);
  s.dropped = s.dropped.filter((x) => x !== id);
  return true;
}
function unwatch(p: Profile, id: string) {
  p.settings.watchlist = p.settings.watchlist.filter((x) => x !== id);
  p.preparation.compareSelection = p.preparation.compareSelection.filter(
    (x) => x !== id,
  );
}

function setTodo(
  p: Profile,
  program: Program,
  change: Extract<Change, { type: 'setTodo' }>,
  today: string,
): Outcome {
  const raw = p.settings.todo[program.id] ?? 0;
  const { step } = decodeTodo(raw);
  const view = todoView(program, raw, today);
  if (change.done.includes('通過')) {
    if (view.mode !== 'result') return no('通過', '名單還沒公布');
    if (step === TODO_PASSED) return no(view.passed!, '已經是了');
    p.settings.todo[program.id] = encodeTodo(TODO_PASSED, view.early);
    return ok(view.passed!);
  }
  const said = [...change.done, ...change.undone].join('、');
  if (view.mode !== 'steps') return no(said, '報名已截止');

  const from = Math.min(step, TODO_MAX);
  const name = (n: number) => (n ? view.steps[n - 1] : '未開始');
  const undone = change.undone
    .map((s) => view.steps.indexOf(s))
    .filter((i) => i >= 0 && i < from);
  let to = undone.length ? Math.min(...undone) : from;
  // 能繳費一定報過名，能上傳代表前面都做完；備審寫好不代表報名了
  const done = new Set<string>(change.done);
  if (done.has('上傳資料')) view.steps.forEach((s) => done.add(s));
  if (done.has('繳費')) done.add('報名');
  if (!undone.length)
    while (to < view.max && done.has(view.steps[to])) to++;
  if (to === from) {
    const missing = change.done.some((s) => view.steps.indexOf(s) >= from);
    if (!missing) return no(said, '已經是了');
    const early = view.max < TODO_MAX && change.done.some((s) => s !== '備審完成');
    return no(
      said,
      early ? '報名還沒開始' : `${view.steps[from].replace('完成', '')}還沒好`,
    );
  }
  if (to) p.settings.todo[program.id] = encodeTodo(to, view.early);
  else delete p.settings.todo[program.id];
  return ok(`${name(from)} → ${name(to)}`);
}

/** 找這個校系的項目；校方要求裡有就帶進來，都沒有才新增 */
function findItem(
  p: Profile,
  programId: string,
  name: string,
  newId: string,
  requirements: RequirementsFile | null,
): Item {
  const key = applicationKey(programId);
  const items = (p.preparation.applications[key] ??= {});
  const rule = ITEMS[name];
  const pick = <T extends { title: string }>(list: T[]) =>
    list.find((i) => i.title === name) ??
    list.find((i) => (rule ? rule.match.test(i.title) : i.title.includes(name)));
  const existing = pick(Object.values(items));
  if (existing) {
    delete existing.hidden;
    return existing;
  }
  const official = pick(requirements?.programs[key]?.requirements ?? []);
  const item: Item = official
    ? requirementItem(official)
    : {
        id: `custom:${newId}`,
        title: name,
        category: rule?.category ?? 'other',
        materialId: null,
        status: 'todo',
        plannedDate: '',
        note: '',
        requirementId: null,
        acknowledgedRequirement: null,
        applicabilityOverride: null,
      };
  return (items[item.id] = item);
}

function applyChange(p: Profile, entry: Entry, ctx: PlanContext): Outcome {
  const { change } = entry;
  const program = entry.programId ? ctx.programs.get(entry.programId) : null;
  if (!program)
    return no(
      describe(change),
      entry.programId || (entry.heard && !entry.candidates.length)
        ? '名單裡沒有這個校系'
        : '',
    );
  const id = program.id;
  const watched = p.settings.watchlist.includes(id);
  switch (change.type) {
    case 'watch':
      if (watched) return no(describe(change), '已經有了');
      break;
    case 'unwatch':
    case 'drop':
      if (!watched) return no(describe(change), '不在清單裡');
      unwatch(p, id);
      if (change.type === 'drop') {
        delete p.settings.todo[id];
        if (!p.settings.dropped.includes(id)) p.settings.dropped.push(id);
      }
      return ok(describe(change));
    case 'undrop':
      if (!p.settings.dropped.includes(id))
        return no(describe(change), '沒有這筆');
      p.settings.dropped = p.settings.dropped.filter((x) => x !== id);
      return ok(describe(change));
  }
  if (!watch(p, id, ctx.watchMax))
    return no(describe(change), `最多 ${ctx.watchMax} 個`);
  switch (change.type) {
    case 'watch':
      return ok(describe(change));
    case 'setTodo':
      return setTodo(p, program, change, ctx.today);
    case 'setFee':
      if (p.feeOverrides[id] === change.amount)
        return no(describe(change), '已經是了');
      p.feeOverrides[id] = change.amount;
      return ok(describe(change));
    case 'setItemStatus': {
      const item = findItem(p, id, change.item, entry.id, ctx.requirements);
      const to = statusLabel[change.status];
      if (item.status === change.status)
        return no(`${item.title} ${to}`, '已經是了');
      const text = `${item.title} ${statusLabel[item.status]} → ${to}`;
      item.status = change.status;
      item.updatedAt = new Date().toISOString();
      return ok(text);
    }
    case 'addNote': {
      const item = findItem(p, id, change.item, entry.id, ctx.requirements);
      const note = [item.note, change.text].filter(Boolean).join('\n');
      const text = `${item.title}備註「${change.text}」`;
      if (note.length > 2000) return no(text, '備註太長');
      item.note = note;
      item.updatedAt = new Date().toISOString();
      return ok(text);
    }
  }
}

/** 還沒選校系時也要看得懂這項是什麼 */
export function describe(c: Change): string {
  switch (c.type) {
    case 'watch':
      return '加入觀察清單';
    case 'unwatch':
      return '移出觀察清單';
    case 'drop':
      return '沒通過，移出觀察清單';
    case 'undrop':
      return '取消沒通過';
    case 'setTodo':
      return [...c.done, ...c.undone.map((s) => `${s}未完成`)].join('、');
    case 'setItemStatus':
      return `${c.item} ${statusLabel[c.status]}`;
    case 'addNote':
      return `${c.item}備註「${c.text}」`;
    case 'setFee':
      return `報名費 ${c.amount.toLocaleString('en-US')} 元`;
  }
}

/** 依序套用勾選的修改；預覽和確認共用，兩邊結果才會一樣 */
export function applyEntries(
  base: Profile,
  entries: Entry[],
  ctx: PlanContext,
): { profile: Profile; rows: Row[]; changed: Set<string> } {
  let profile = structuredClone(base);
  const changed = new Set<string>();
  const rows = entries.map((entry) => {
    const next = structuredClone(profile);
    const outcome = applyChange(next, entry, ctx);
    const id = entry.programId;
    if (
      id &&
      !outcome.blocked &&
      entry.change.type !== 'watch' &&
      !profile.settings.watchlist.includes(id) &&
      next.settings.watchlist.includes(id)
    )
      outcome.text = `加入觀察清單，${outcome.text}`;
    if (entry.on && id && !outcome.blocked) {
      profile = next;
      changed.add(id);
    }
    return { entry, ...outcome };
  });
  return { profile, rows, changed };
}
