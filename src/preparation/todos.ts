import { encodeTodo, decodeTodo, todoView } from '../lib/todo';
import type { Profile } from '../state/profile';
import type { Program } from '../types';
import {
  applicationKey,
  snapshot,
  taskRows,
  withRequirements,
  type Item,
  type Status,
} from './model';
import type { Applicability, RequirementsFile } from './types';

/** 備審完成看各項資料，不另外列 */
const STEPS = ['報名', '繳費', '上傳資料'];

/** 名稱、期限、狀態都一樣的，好幾間學校寫在同一項 */
export interface Todo {
  key: string;
  title: string;
  /** 報名步驟的日期照招生資料，不能改 */
  step: boolean;
  /** 還沒開放報名 */
  locked: boolean;
  due: string;
  time: string;
  tentative: boolean;
  /** 自己訂的日期比簡章晚時，簡章的截止日 */
  official: string;
  applicability: Applicability;
  status: Status;
  changed: boolean;
  note: string;
  done: boolean;
  /** 簡章的截止時間過了，來不及交 */
  closed: boolean;
  overdue: boolean;
  members: { programId: string; item: Item | null }[];
}
export interface TodoInput {
  title: string;
  due: string;
  note: string;
  programs: string[];
}
export interface TodoContext {
  programs: ReadonlyMap<string, Program>;
  requirements: RequirementsFile | null;
  now: Date;
  today: string;
}

const finished = (s: Status) => s === 'ready' || s === 'submitted';

function stepTodos(p: Profile, ctx: TodoContext): Todo[] {
  return p.settings.watchlist.flatMap((id) => {
    const program = ctx.programs.get(id);
    if (!program) return [];
    const raw = p.settings.todo[id] ?? 0;
    const view = todoView(program, raw, ctx.today);
    if (view.mode !== 'steps') return [];
    const { step } = decodeTodo(raw);
    const register = program.phases.register;
    const { start = '', end = '', tentative = false } = register.kind === 'date' ? register : {};
    return STEPS.map((title) => {
      const at = view.steps.indexOf(title);
      const locked = at >= view.max;
      const due = locked ? start : end;
      return {
        key: '',
        title,
        step: true,
        locked,
        due,
        time: '',
        tentative,
        official: '',
        applicability: 'required' as const,
        status: at < step ? ('ready' as const) : ('todo' as const),
        changed: false,
        note: '',
        done: at < step,
        closed: false,
        overdue: !!due && due < ctx.today,
        members: [{ programId: id, item: null }],
      };
    });
  });
}

function itemTodos(p: Profile, ctx: TodoContext): Todo[] {
  const ids = p.settings.watchlist.filter((id) => ctx.programs.has(id));
  const prep = withRequirements(p.preparation, ids, ctx.requirements);
  return taskRows(prep, ids, ctx.now, ctx.requirements)
    .filter(({ item, requirement }) =>
      !item.hidden &&
      !(requirement?.applicability === 'conditional' && item.applicabilityOverride === 'does-not-apply'),
    )
    .map(({ programId, item, requirement, officialDeadline, changed }) => {
      const due = item.plannedDate || officialDeadline?.date || '';
      const own = !!item.plannedDate && item.plannedDate !== officialDeadline?.date;
      const time = own ? '' : (officialDeadline?.time ?? '');
      const late = own && !!officialDeadline && due > officialDeadline.date;
      const end = officialDeadline &&
        new Date(`${officialDeadline.date}T${officialDeadline.time ?? '23:59'}:59+08:00`);
      const done = finished(item.status) && !changed;
      return {
        key: '',
        title: item.title,
        step: false,
        locked: false,
        due,
        time,
        tentative: !own && !!officialDeadline?.tentative,
        official: late ? officialDeadline.date : '',
        applicability: requirement?.applicability ?? 'required',
        status: item.status,
        changed,
        note: item.note,
        done,
        closed: !done && !late && !!end && ctx.now > end,
        overdue: !!due && due < ctx.today,
        members: [{ programId, item }],
      };
    });
}

export function listTodos(p: Profile, ctx: TodoContext): Todo[] {
  const merged = new Map<string, Todo>();
  for (const t of [...stepTodos(p, ctx), ...itemTodos(p, ctx)]) {
    const { members, key: _, ...same } = t;
    const key = JSON.stringify(same);
    const old = merged.get(key);
    // 同一校可能有兩項同名的，分開列才能各自打勾
    if (old && !old.members.some((m) => m.programId === members[0].programId))
      old.members.push(...members);
    else {
      const unique = old ? `${key}${members[0].item?.id}` : key;
      merged.set(unique, { ...t, key: unique });
    }
  }
  const order = (m: Todo['members'][number]) => p.settings.watchlist.indexOf(m.programId);
  for (const t of merged.values()) t.members.sort((a, b) => order(a) - order(b));
  // 沒有日期的排最後，同一天照報名、繳費、資料的順序
  return [...merged.values()].sort((a, b) =>
    (a.due || '9').localeCompare(b.due || '9') || (a.time || '99').localeCompare(b.time || '99'),
  );
}

/** 校方要求沒動過就不在個人資料裡，要改時才放進去 */
function own(p: Profile, programId: string, item: Item): Item {
  const items = (p.preparation.applications[applicationKey(programId)] ??= {});
  const mine = (items[item.id] ??= structuredClone(item));
  mine.updatedAt = new Date().toISOString();
  return mine;
}

export function checkTodo(base: Profile, todo: Todo, done: boolean, ctx: TodoContext): Profile {
  const p = structuredClone(base);
  for (const { programId, item } of todo.members) {
    if (item) {
      const mine = own(p, programId, item);
      mine.status = done ? 'ready' : 'todo';
      const r = ctx.requirements?.programs[applicationKey(programId)]?.requirements.find(
        (r) => r.id === mine.requirementId,
      );
      if (done && r) mine.acknowledgedRequirement = snapshot(r);
      continue;
    }
    const raw = p.settings.todo[programId] ?? 0;
    const view = todoView(ctx.programs.get(programId)!, raw, ctx.today);
    const at = view.steps.indexOf(todo.title);
    const { step } = decodeTodo(raw);
    // 能繳費一定報過名，取消報名時後面的也一起退回
    const to = done ? Math.max(step, at + 1) : Math.min(step, at);
    if (to) p.settings.todo[programId] = encodeTodo(to, view.early);
    else delete p.settings.todo[programId];
  }
  return p;
}

/** todo 是 null 時新增 */
export function saveTodo(base: Profile, todo: Todo | null, input: TodoInput, ctx: TodoContext): Profile {
  const p = structuredClone(base);
  const gone = todo?.members.filter((m) => !input.programs.includes(m.programId)) ?? [];
  drop(p, gone);
  for (const id of input.programs) {
    const key = applicationKey(id);
    const known = todo?.members.find((m) => m.programId === id)?.item;
    // 新加的學校本來就要交同一項時，改那一項，不另外多一筆
    const same =
      known ??
      Object.values(withRequirements(p.preparation, [id], ctx.requirements).applications[key] ?? {}).find(
        (i) => i.title === input.title,
      ) ?? {
        id: `custom:${crypto.randomUUID()}`,
        title: input.title,
        materialId: null,
        status: todo?.status ?? 'todo',
        plannedDate: '',
        note: '',
        category: todo?.members[0].item?.category ?? 'other',
        requirementId: null,
        acknowledgedRequirement: null,
        applicabilityOverride: null,
      };
    const mine = own(p, id, same);
    const official = ctx.requirements?.programs[key]?.requirements.find((r) => r.id === mine.requirementId);
    mine.title = input.title;
    mine.note = input.note;
    mine.plannedDate = input.due === official?.deadline?.date ? '' : input.due;
    delete mine.hidden;
  }
  return p;
}

function drop(p: Profile, members: Todo['members']) {
  for (const { programId, item } of members) {
    if (!item) continue;
    // 校方要求刪掉會再帶出來，只能記成不列
    if (item.requirementId) own(p, programId, item).hidden = true;
    else delete p.preparation.applications[applicationKey(programId)]?.[item.id];
  }
}

export function removeTodo(base: Profile, todo: Todo): Profile {
  const p = structuredClone(base);
  drop(p, todo.members);
  return p;
}
