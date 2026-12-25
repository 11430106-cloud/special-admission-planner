import type { PlanAction, PlanResult } from '../supabase/functions/plan/prompt';

/** 模型回的一筆，沒寫的欄位補空值 */
export const act = (
  a: Partial<PlanAction> & Pick<PlanAction, 'action'>,
): PlanAction => ({
  heard: '',
  known: null,
  school: null,
  dept: null,
  all: false,
  replaces: null,
  done: [],
  undone: [],
  item: null,
  status: null,
  note: null,
  amount: null,
  ...a,
});
export const step = (
  heard: string,
  done: PlanAction['done'],
  more: Partial<PlanAction> = {},
) => act({ heard, action: 'setTodo', done, ...more });
export const item = (
  heard: string,
  name: string,
  status: PlanAction['status'],
  more: Partial<PlanAction> = {},
) => act({ heard, action: 'setItemStatus', item: name, status, ...more });
export const says = (...actions: PlanAction[]): PlanResult => ({
  remove: [],
  actions,
});
