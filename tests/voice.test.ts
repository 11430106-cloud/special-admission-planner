import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { emptyProfile, validateProfile, type Profile } from '../src/state/profile';
import { mergeRequirements } from '../src/preparation/requirements';
import type { Program } from '../src/types';
import { applyEntries, type Entry, type PlanContext } from '../src/voice/changes';
import { readPlan, type PlanAction, type PlanResult } from '../supabase/functions/plan/prompt';
import { speechGate } from '../src/voice/level';
import { spoken, VOCABULARY } from '../supabase/functions/transcribe/prompt';
import { findMentions } from '../src/voice/mentions';
import { mergePlan, planRequest } from '../src/voice/plan';
import { act, item, step } from './voice-actions';

const json = (f: string) =>
  JSON.parse(readFileSync(`public/data/${f}.json`, 'utf8'));
const programs = new Map<string, Program>(
  json('programs').programs.map((p: Program) => [p.id, p]),
);
const requirements = mergeRequirements(json('requirements'), json('brochure'), programs);
const context = (today: string): PlanContext => ({
  programs,
  requirements,
  today,
  watchMax: 400,
});
const OPEN = context('2026-10-10'); // 清大、陽明交大報名中，成大還沒開始
const NOW = context('2026-12-22');

const 清大物光 = '1yft1ip';
const 清大資工 = '1qwop6g';
const 清大電機 = '1j1r8xv';
const 陽交資工 = '0zsmbmx';
const 陽交電機 = '064dhsy';
const 成大電機 = '08ngg6w';
const 臺大資安 = '10ldb84';

const profile = (watchlist: string[] = [], todo: Record<string, number> = {}): Profile => {
  const p = emptyProfile();
  p.settings.watchlist = watchlist;
  p.settings.todo = todo;
  return p;
};
const merge = (result: PlanResult, p: Profile, ctx = OPEN, pending: Entry[] = []) => {
  const { ids } = planRequest('', pending, p, ctx);
  const entries = mergePlan(result, pending, ids, p, ctx);
  return { entries, ...applyEntries(p, entries, ctx) };
};
const plan = (actions: PlanAction[], p: Profile, ctx = OPEN, pending: Entry[] = []) =>
  merge({ remove: [], actions }, p, ctx, pending);
const items = (p: Profile, id: string) =>
  Object.values(p.preparation.applications[`116:${id}`] ?? {}).map(
    (i) => [i.title, i.status] as const,
  );

describe('對校系', () => {
  const ids = (text: string) =>
    findMentions(text, [...programs.values()]).map((m) => m.ids);
  it.each([
    ['清大物光報名好了', [[清大物光]]],
    ['國立清華大學資訊工程學系', [[清大資工]]],
    ['清大資工系繳費了', [[清大資工]]],
    ['清大 資工', [[清大資工]]],
    ['台大資工', [[臺大資安]]],
    ['清大資工和電機都報名了', [[清大資工], [清大電機]]],
    ['陽明交大資工跟成大電機', [[陽交資工], [成大電機]]],
    ['交大的電機', [[陽交電機]]],
    ['我完成大部分了', []],
    ['今天沒做什麼', []],
  ])('%s', (text, expected) => expect(ids(text)).toEqual(expected));

  it('高師大、師大不會混在一起', () => {
    const school = (text: string) => [
      ...new Set(ids(text).flat().map((id) => programs.get(id)!.school)),
    ];
    expect(school('高師大')).toEqual(['國立高雄師範大學']);
    expect(school('師大')).toEqual(['國立臺灣師範大學']);
  });
  it('每個簡稱唯一的校系，講完整名稱都包含正確答案', () => {
    for (const p of programs.values()) {
      if (p.plan === '116未招生') continue;
      const [m] = findMentions(`${p.school}${p.deptDisplay}`, [...programs.values()]);
      expect(m?.ids, `${p.school}${p.deptDisplay}`).toContain(p.id);
    }
  });
  it('只講校名時，清單裡剛好一個就用那個，否則讓使用者選', () => {
    const said = [item('陽明交大', '備審資料', 'preparing')];
    expect(plan(said, profile([陽交資工])).entries[0].programId).toBe(陽交資工);
    const two = plan(said, profile([陽交資工, 陽交電機]));
    expect(two.entries[0]).toMatchObject({ programId: null, heard: '陽明交大' });
    expect(two.entries[0].candidates.slice(0, 2)).toEqual([陽交資工, 陽交電機]);
    expect(two.changed.size).toBe(0);
    // 要新增的不能猜清單裡那一個
    expect(plan([act({ heard: '清大', action: 'watch' })], profile([清大物光])).entries[0].programId).toBeNull();
  });
  it('模型選的和原話不同，以原話為準', () => {
    const [e] = plan(
      [step('清大資工', ['報名'], { known: 'p1', school: '國立清華大學', dept: '物理' })],
      profile([清大物光]),
    ).entries;
    expect(e.programId).toBe(清大資工);
  });
  it('聽錯字時用模型還原的校系', () => {
    const [e] = plan(
      [step('陈大电机', ['繳費'], { school: '國立成功大學', dept: '電機' })],
      profile([成大電機]),
    ).entries;
    expect(e.programId).toBe(成大電機);
  });
  it.each([
    ['成大航太', '國立成功大學', '航太'],
    ['北大法律', '國立臺北大學', '法律'],
  ])('%s 沒有招生，不能對到別的系', (heard, school, dept) => {
    const [e] = plan([step(heard, ['報名'], { school, dept })], profile([成大電機])).entries;
    expect(e.programId).toBeNull();
  });
  it('名單裡沒有的學校沒有選項', () => {
    const { entries } = plan([act({ heard: '北科資工', dept: '資工', action: 'watch' })], profile([成大電機]));
    expect(entries[0]).toMatchObject({ heard: '北科資工', programId: null, candidates: [] });
  });
});

describe('整理與套用', () => {
  it('說明裡的例子', () => {
    const r = plan(
      [step('清大物光', ['報名']), item('陽明交大', '備審資料', 'preparing')],
      profile([清大物光, 陽交資工]),
    );
    expect(r.profile.settings.todo).toEqual({ [清大物光]: 1 });
    expect(items(r.profile, 陽交資工)).toEqual([['個人與審查資料上傳', 'preparing']]);
    expect(r.rows.map((x) => x.text)).toEqual([
      '未開始 → 報名',
      '個人與審查資料上傳 未開始 → 準備中',
    ]);
    expect(() => validateProfile(r.profile)).not.toThrow();
  });
  it('繳費代表報過名', () => {
    const r = plan([step('清大物光', ['繳費'])], profile([清大物光]));
    expect(r.profile.settings.todo).toEqual({ [清大物光]: 2 });
  });
  it('同一個校系分兩句講，兩句都留著', () => {
    const r = plan(
      [step('清大資工', ['報名']), step('清大資工', [], { undone: ['繳費'] })],
      profile([清大資工]),
    );
    expect(r.entries).toHaveLength(1);
    expect(r.profile.settings.todo).toEqual({ [清大資工]: 1 });
  });
  it('沒指明校系的資料進度，清單和這次要加的都算', () => {
    const r = plan(
      [
        act({ heard: '清大資工', action: 'watch' }),
        act({ heard: '清大物光', action: 'unwatch' }),
        item('', '自傳', 'ready', { all: true }),
      ],
      profile([清大物光, 成大電機]),
    );
    expect(items(r.profile, 清大資工)).toEqual([['自傳', 'ready']]);
    expect(items(r.profile, 成大電機)).toEqual([['自傳', 'ready']]);
    expect(items(r.profile, 清大物光)).toEqual([]);
    expect(r.profile.settings.watchlist).toEqual([成大電機, 清大資工]);
  });
  it('改回未完成', () => {
    const r = plan([step('清大物光', [], { undone: ['繳費'] })], profile([清大物光], { [清大物光]: 3 }));
    expect(r.profile.settings.todo).toEqual({ [清大物光]: 1 });
  });
  it('備審寫好不會把報名繳費一起算完成', () => {
    const r = plan([item('清大電機', '備審資料', 'ready')], profile([清大電機]));
    expect(r.profile.settings.todo).toEqual({});
    expect(items(r.profile, 清大電機)).toEqual([['備審資料', 'ready']]);
    expect(r.rows).toHaveLength(1);
  });
  it('報名開始前只能先完成備審', () => {
    const p = profile([成大電機]);
    expect(plan([item('成大電機', '備審資料', 'ready')], p).profile.settings.todo).toEqual({ [成大電機]: 11 });
    expect(plan([step('成大電機', ['報名'])], p).rows[0].blocked).toBe('報名還沒開始');
  });
  it('進複試、沒進、報名截止', () => {
    const p = profile([清大物光, 清大資工]);
    const r = plan([step('清大物光', ['通過']), act({ heard: '清大資工', action: 'drop' })], p, NOW);
    expect(r.profile.settings.todo).toEqual({ [清大物光]: 5 });
    expect(r.profile.settings.watchlist).toEqual([清大物光]);
    expect(r.profile.settings.dropped).toEqual([清大資工]);
    expect(plan([step('清大物光', ['報名'])], p, NOW).rows[0].blocked).toBe('報名已截止');
    expect(plan([step('清大物光', ['通過'])], p, OPEN).rows[0].blocked).toBe('名單還沒公布');
  });
  it('報名費、兩則備註都留著', () => {
    const note = (text: string) => act({ heard: '清大資工', action: 'addNote', item: '自傳', note: text });
    const r = plan(
      [act({ heard: '清大資工', action: 'setFee', amount: 1200 }), note('改第二段'), note('補上科展')],
      profile([清大資工]),
    );
    expect(r.profile.feeOverrides).toEqual({ [清大資工]: 1200 });
    expect(Object.values(r.profile.preparation.applications[`116:${清大資工}`])[0]).toMatchObject({ title: '自傳', note: '改第二段\n補上科展' });
  });
  it('缺欄位或金額不合理的不採用', () => {
    const r = plan(
      [step('清大資工', []), item('清大資工', '自傳', null), act({ heard: '清大資工', action: 'setFee', amount: -5 }), act({ heard: '清大資工', action: 'addNote', note: ' ' })],
      profile([清大資工]),
    );
    expect(r.entries).toEqual([]);
  });
  it('更新沒加入過的校系會一起加入，並寫在清單上', () => {
    const r = plan([step('清大物光', ['報名'])], profile());
    expect(r.profile.settings.watchlist).toEqual([清大物光]);
    expect(r.rows[0].text).toBe('加入觀察清單，未開始 → 報名');
  });
  it('取消勾選就不套用，不改到原本的資料', () => {
    const p = profile([清大物光]);
    const { entries } = plan([step('清大物光', ['報名'])], p);
    const r = applyEntries(p, entries.map((e) => ({ ...e, on: false })), OPEN);
    expect(r.profile).toEqual(p);
    expect(r.rows[0].text).toBe('未開始 → 報名');
    expect(p.settings.todo).toEqual({});
  });
  it('不存在的校系不會套用', () => {
    const p = profile();
    const r = applyEntries(p, [{ id: 'x', heard: '', programId: 'nope', candidates: [], change: { type: 'watch' }, on: true }], OPEN);
    expect(r.profile).toEqual(p);
    expect(r.changed.size).toBe(0);
  });
});

describe('再講一次修正', () => {
  const p = profile([清大物光, 陽交資工, 陽交電機]);
  const first = plan([step('清大物光', ['報名'])], p).entries;
  it('換校系時留在原來的位置，同時列在 remove 也一樣', () => {
    for (const remove of [[], ['e1']]) {
      const r = merge({ remove, actions: [step('清大資工', ['報名'], { replaces: 'e1' })] }, p, OPEN, first);
      expect(r.entries).toHaveLength(1);
      expect(r.entries[0]).toMatchObject({ id: first[0].id, programId: 清大資工 });
    }
  });
  it('換校系時，那個校系的其他筆也跟著換', () => {
    const pending = plan(
      [act({ heard: '成大電機', action: 'watch' }), item('成大電機', '自傳', 'ready'), step('清大物光', ['報名'])],
      p,
    ).entries;
    for (const [remove, replaces] of [[[], 'e1'], [['e1', 'e2'], 'e1'], [['e1', 'e2'], null]] as const) {
      const { entries } = merge(
        { remove: [...remove], actions: [act({ heard: '成大', school: '國立成功大學', dept: '資工', action: 'watch', replaces })] },
        p,
        OPEN,
        pending,
      );
      expect(entries.map((e) => [e.programId, e.change.type])).toEqual([
        ['1gwttuz', 'watch'],
        ['1gwttuz', 'setItemStatus'],
        [清大物光, 'setTodo'],
      ]);
    }
  });
  it('沒講校系就接著核對中的那一個', () => {
    const r = plan([step('', ['繳費'])], p, OPEN, first);
    expect(r.entries).toHaveLength(1);
    expect(r.profile.settings.todo).toEqual({ [清大物光]: 2 });
  });
  it('後半句沒講校系就是前面剛講的那個', () => {
    const r = plan([step('陽明交大資工', ['報名']), act({ action: 'addNote', note: '帶學生證' })], p);
    expect(r.entries.map((e) => e.programId)).toEqual([陽交資工, 陽交資工]);
  });
  it('剛說要報的學校，後面只講校名也對得到', () => {
    const r = plan([act({ heard: '元智資工', action: 'watch' }), act({ heard: '元智', action: 'setFee', amount: 800 })], profile());
    expect(r.entries[1].programId).toBe(r.entries[0].programId);
  });
  it('加入時一起寫了報名，兩件都留', () => {
    const r = plan([act({ heard: '清大電機', action: 'watch', done: ['報名'] })], profile());
    expect(r.entries.map((e) => e.change.type)).toEqual(['watch', 'setTodo']);
  });
  it('清單和核對中的代號不重複', () => {
    const { body } = planRequest('', first, p, OPEN);
    expect([...body.pending, ...body.known].map((x) => x.ref)).toEqual(['e1', 'p2', 'p3', 'p4']);
    const r = plan([step('', ['報名'], { known: 'p3' })], p, OPEN, first);
    expect(r.entries.at(-1)!.programId).toBe(陽交資工);
  });
  it('拿掉一筆；代號不存在不會出錯', () => {
    expect(merge({ remove: ['e1'], actions: [] }, p, OPEN, first).entries).toEqual([]);
    expect(merge({ remove: ['e9', 'x'], actions: [] }, p, OPEN, first).entries).toEqual(first);
  });
  it('剛說要加又說不要，兩筆都不見', () => {
    const pending = plan([act({ heard: '成大電機', action: 'watch' })], p).entries;
    expect(plan([act({ heard: '成大', action: 'unwatch' })], p, OPEN, pending).entries).toEqual([]);
  });
});

describe('對到簡章的項目', () => {
  it('推薦函用簡章那一項，備審不會算到其他有利審查資料', () => {
    const { profile: p } = plan(
      [item('清大資工', '推薦函', 'preparing'), item('清大資工', '備審資料', 'preparing')],
      profile([清大資工]),
    );
    expect(items(p, 清大資工)).toEqual([['推薦函', 'preparing'], ['備審資料', 'preparing']]);
    const [letter, all] = Object.values(p.preparation.applications[`116:${清大資工}`]);
    expect(letter.requirementId).toMatch(/^brochure-/);
    expect(all.requirementId).toBeNull();
  });
});

it('沒人講話時模型照抄的提示詞不算', () => {
  expect(spoken(VOCABULARY)).toBe('');
  expect(spoken('台灣高中生講特殊選才的申請近況。校名簡稱:台大、清大')).toBe('');
  expect(spoken('校名簡稱：臺大、清大、陽明交大、成大、政大')).toBe('');
  expect(spoken('清大、陽明交大、成大我都要報')).toBe('清大、陽明交大、成大我都要報');
  expect(spoken('清大')).toBe('清大');
});

it('模型回的內容讀不出來時是 null', () => {
  const said = (content: string) => ({ choices: [{ message: { content } }] });
  expect(readPlan(said('{"remove":[],"actions":[]}'))).toEqual({ remove: [], actions: [] });
  expect(readPlan(said('{"remove":[],"actions":[{"heard":"清大'))).toBeNull();
});

it('比底噪大聲才算在講話，收音剛開始的全零不當底噪', () => {
  const hear = (levels: number[]) => levels.map(speechGate());
  expect(hear([-100, -100, -60, -58, -30, -60])).toEqual([false, false, false, false, true, false]);
  // 吵的地方，底噪跟著變高
  expect(hear([-40, -38, -41, -25, -39])).toEqual([false, false, false, true, false]);
});
