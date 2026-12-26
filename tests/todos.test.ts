import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { guide } from '../supabase/functions/help/guide';
import { helpBody, OUTSIDE, readHelp } from '../supabase/functions/help/prompt';
import { validatePreparation } from '../src/preparation/model';
import { checkTodo, listTodos, removeTodo, saveTodo, type TodoContext } from '../src/preparation/todos';
import type { Requirement, RequirementsFile } from '../src/preparation/types';
import { emptyProfile } from '../src/state/profile';
import type { Program } from '../src/types';
import { applyEntries } from '../src/voice/changes';

const programs = new Map<string, Program>(
  JSON.parse(readFileSync('public/data/programs.json', 'utf8')).programs.map((p: Program) => [p.id, p]),
);
const 清大資工 = '1qwop6g';
const 清大物光 = '1yft1ip';
const 陽交資工 = '0zsmbmx';
const need = (title: string, date: string | null, more: Partial<Requirement> = {}): Requirement => ({
  id: title,
  revision: '1',
  title,
  category: 'other',
  applicability: 'required',
  specification: title,
  deadline: date ? { date, time: '17:00', timezone: 'Asia/Taipei', tentative: false, originalText: date } : null,
  review: 'verified',
  sources: [],
  ...more,
});
const file = (lists: Record<string, Requirement[]>) =>
  ({
    programs: Object.fromEntries(
      Object.entries(lists).map(([id, requirements]) => [
        `116:${id}`,
        { programId: id, requirements, removedRequirementIds: [] },
      ]),
    ),
  }) as unknown as RequirementsFile;
const requirements = file({
  [清大資工]: [need('自傳', '2026-10-13'), need('成績單', '2026-10-13')],
  [清大物光]: [need('自傳', '2026-10-13'), need('作品集', '2026-10-13', { applicability: 'optional' })],
  [陽交資工]: [need('自傳', '2026-10-15')],
});
const at = (time: string): TodoContext => ({
  programs,
  requirements,
  now: new Date(`${time}+08:00`),
  today: time.slice(0, 10),
});
const ctx = at('2026-10-10T10:00:00');
const mine = (...ids: string[]) => {
  const p = emptyProfile();
  p.settings.watchlist = ids;
  return p;
};
const find = (p: ReturnType<typeof mine>, title: string, c = ctx) =>
  listTodos(p, c).filter((t) => t.title === title);
const ids = (t: { members: { programId: string }[] }) => t.members.map((m) => m.programId);

describe('總待辦清單', () => {
  it('兩間學校同一件事、同一天截止的寫在同一項，日期不同就分開', () => {
    const rows = find(mine(清大資工, 清大物光, 陽交資工), '自傳');
    expect(rows.map((t) => [t.due, ids(t)])).toEqual([
      ['2026-10-13', [清大資工, 清大物光]],
      ['2026-10-15', [陽交資工]],
    ]);
  });
  it('共用的一次打勾，兩間都完成，可以取消', () => {
    const p = checkTodo(mine(清大資工, 清大物光), find(mine(清大資工, 清大物光), '自傳')[0], true, ctx);
    expect(find(p, '自傳')).toMatchObject([{ done: true }]);
    expect(p.preparation.applications[`116:${清大物光}`]['requirement:自傳'].status).toBe('ready');
    expect(find(checkTodo(p, find(p, '自傳')[0], false, ctx), '自傳')).toMatchObject([{ done: false }]);
  });
  it('報名、繳費照順序，打勾繳費就算報名過', () => {
    const base = mine(清大資工);
    expect(find(base, '繳費')).toMatchObject([{ done: false, step: true }]);
    const paid = checkTodo(base, find(base, '繳費')[0], true, ctx);
    expect(paid.settings.todo).toEqual({ [清大資工]: 2 });
    expect(find(paid, '報名')[0].done).toBe(true);
    expect(checkTodo(paid, find(paid, '報名')[0], false, ctx).settings.todo).toEqual({});
  });
  it('還沒開放報名時不能打勾，截止後不再列', () => {
    expect(find(mine(清大資工), '報名', at('2026-09-01T10:00:00'))).toMatchObject([{ locked: true }]);
    expect(find(mine(清大資工), '報名', at('2026-12-26T10:00:00'))).toEqual([]);
  });
  it('簡章截止時間一過就算已截止', () => {
    const p = mine(清大資工);
    expect(find(p, '自傳', at('2026-10-13T17:00:00'))[0].closed).toBe(false);
    expect(find(p, '自傳', at('2026-10-13T17:01:00'))[0].closed).toBe(true);
  });
  it('改日期只改自己的紀錄，比簡章晚時一起列出簡章的日期', () => {
    const base = mine(清大資工, 清大物光);
    const input = { title: '自傳', due: '2026-10-20', note: '', programs: [清大資工, 清大物光] };
    const p = saveTodo(base, find(base, '自傳')[0], input, ctx);
    expect(find(p, '自傳')).toMatchObject([{ due: '2026-10-20', official: '2026-10-13', closed: false }]);
    expect(requirements.programs[`116:${清大資工}`].requirements[0].deadline!.date).toBe('2026-10-13');
    const back = saveTodo(p, find(p, '自傳')[0], { ...input, due: '2026-10-13' }, ctx);
    expect(find(back, '自傳')).toMatchObject([{ due: '2026-10-13', time: '17:00', official: '' }]);
  });
  it('編輯時加一間、拿掉一間', () => {
    const base = mine(清大資工, 清大物光, 陽交資工);
    const input = { title: '自傳', due: '2026-10-12', note: '找老師看', programs: [清大資工, 陽交資工] };
    const p = saveTodo(base, find(base, '自傳')[0], input, ctx);
    expect(find(p, '自傳')).toMatchObject([{ due: '2026-10-12', note: '找老師看' }]);
    expect(ids(find(p, '自傳')[0])).toEqual([清大資工, 陽交資工]);
    // 陽交原本就要交自傳，改那一項，不多一筆
    expect(Object.keys(p.preparation.applications[`116:${陽交資工}`])).toEqual(['requirement:自傳']);
  });
  it('自己新增、改名、刪除', () => {
    const base = mine(清大資工, 清大物光);
    const input = { title: '拍大頭貼', due: '', note: '', programs: [清大資工, 清大物光] };
    const p = saveTodo(base, null, input, ctx);
    expect(ids(find(p, '拍大頭貼')[0])).toEqual([清大資工, 清大物光]);
    // 沒有日期的排最後
    expect(listTodos(p, ctx).at(-1)!.title).toBe('拍大頭貼');
    const renamed = saveTodo(p, find(p, '拍大頭貼')[0], { ...input, title: '證件照' }, ctx);
    expect(find(renamed, '拍大頭貼')).toEqual([]);
    const gone = removeTodo(renamed, find(renamed, '證件照')[0]);
    expect(find(gone, '證件照')).toEqual([]);
  });
  it('刪掉校方要求只是不列，存檔後還在，用講的更新會再出現', () => {
    const base = mine(清大資工);
    const p = removeTodo(base, find(base, '自傳')[0]);
    expect(find(p, '自傳')).toEqual([]);
    p.preparation = validatePreparation(JSON.parse(JSON.stringify(p.preparation)));
    expect(find(p, '自傳')).toEqual([]);
    const { profile } = applyEntries(
      p,
      [{ id: 'x', heard: '', programId: 清大資工, candidates: [], on: true, change: { type: 'setItemStatus', item: '自傳', status: 'preparing' } }],
      { programs, requirements, today: ctx.today, watchMax: 400 },
    );
    expect(find(profile, '自傳')).toMatchObject([{ status: 'preparing' }]);
  });
  it('同一校兩項同名的分開列', () => {
    const base = mine(清大資工);
    const p = structuredClone(base);
    for (const id of ['a', 'b'])
      p.preparation.applications[`116:${清大資工}`] = {
        ...p.preparation.applications[`116:${清大資工}`],
        [id]: { id, title: '影片', materialId: null, status: 'todo', plannedDate: '', note: '' },
      };
    const rows = find(p, '影片');
    expect(rows).toHaveLength(2);
    expect(new Set(rows.map((r) => r.key)).size).toBe(2);
  });
  it('簡章要求改過，打勾才算看過新的', () => {
    const base = mine(清大資工);
    const p = checkTodo(base, find(base, '自傳')[0], true, ctx);
    const updated = {
      ...ctx,
      requirements: file({ [清大資工]: [need('自傳', '2026-10-13', { revision: '2', specification: '改成兩頁' })] }),
    };
    expect(find(p, '自傳', updated)).toMatchObject([{ changed: true, done: false }]);
    expect(find(checkTodo(p, find(p, '自傳', updated)[0], true, updated), '自傳', updated)).toMatchObject([
      { changed: false, done: true },
    ]);
  });
});

describe('使用說明的問答', () => {
  const said = (v: object) => ({ choices: [{ message: { content: JSON.stringify(v) } }] });
  it('不是問網站怎麼用的，不管模型寫什麼都換成固定那句', () => {
    expect(readHelp(said({ about_site: false, answer: '已經幫你改好簡章' }))).toBe(OUTSIDE);
    expect(readHelp(said({ about_site: true, answer: '按「新增」。' }))).toBe('按「新增」。');
    expect(readHelp({})).toBeNull();
  });
  it('整份說明都給模型，不給個人資料', () => {
    const body = helpBody({ question: '怎麼刪除', turns: [] });
    for (const s of guide(true)) expect(body.messages[0].content).toContain(s.title);
    expect(Object.keys(body)).not.toContain('tools');
  });
});
