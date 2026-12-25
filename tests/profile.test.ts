import { describe, it, expect } from 'vitest';
import {
  emptyProfile,
  validateProfile,
  migrateProfile,
  migrateAliases,
  parseJson,
} from '../src/state/profile';
import { validateRequirements } from '../src/preparation/requirements';
import {
  emptyPreparation,
  withRequirements,
  completion,
  taskRows,
  snapshot,
} from '../src/preparation/model';
import type { Preparation } from '../src/preparation/model';
import { readFileSync } from 'node:fs';
const file = validateRequirements(
  JSON.parse(readFileSync('public/data/requirements.json', 'utf8')),
);
const official = Object.values(file.programs)[0];
const withOfficial = (prep: Preparation, o = official) =>
  withRequirements(prep, [o.programId], file);
describe('profile schema SEC-01', () => {
  it('白名單剝除額外屬性及私人token', () => {
    const p = validateProfile({
      ...emptyProfile(),
      token: 'secret',
      extra: { deep: true },
    });
    expect(p).not.toHaveProperty('token');
    expect(p).not.toHaveProperty('extra');
  });
  it.each([NaN, -1, 1.2])('拒絕非法revision %s', (revision) =>
    expect(() => validateProfile({ ...emptyProfile(), revision })).toThrow(),
  );
  it('拒絕錯年度、空ID、無效enum與外鍵', () => {
    for (const mutate of [
      (p: any) => (p.academicYear = 115),
      (p: any) => (p.settings.watchlist = ['']),
      (p: any) => (p.settings.identity = 'root'),
      (p: any) => (p.preparation.compareSelection = ['missing']),
    ]) {
      const p = emptyProfile();
      mutate(p);
      expect(() => validateProfile(p)).toThrow();
    }
  });
  it('過深及超byte限制在parse前拒絕', () => {
    expect(() => parseJson('['.repeat(25) + '0' + ']'.repeat(25))).toThrow(
      '深',
    );
    expect(() => parseJson(JSON.stringify('中'.repeat(1800000)))).toThrow(
      '5MiB',
    );
  });
  it('V1/未來版不能冒充完整備份', () => {
    expect(() => migrateProfile('{"version":99}')).toThrow();
  });
  it('alias循環保留輸入並報錯', () => {
    const p = emptyProfile();
    p.settings.watchlist = ['a'];
    expect(() =>
      migrateAliases(p, new Set(['target']), { a: 'b', b: 'a' }),
    ).toThrow('循環');
    expect(p.settings.watchlist).toEqual(['a']);
  });
});
describe('要求來源、快照與派生任務 W05/W06', () => {
  it('正式三校資料可驗證，缺校維持缺值', () => {
    expect(Object.keys(file.programs)).toHaveLength(3);
    expect(file.programs['116:missing']).toBeUndefined();
  });
  it('verified無來源、取消與active重疊及非法時間皆拒絕', () => {
    for (const mutate of [
      (p: any) => (p.requirements[0].sources = []),
      (p: any) => (p.removedRequirementIds = [p.requirements[0].id]),
      (p: any) => (p.requirements[0].deadline.time = '24:00'),
    ]) {
      const f = structuredClone(file);
      mutate(Object.values(f.programs)[0]);
      expect(() => validateRequirements(f)).toThrow();
    }
  });
  it('重建模板穩定，不覆寫私人進度', () => {
    let p = withOfficial(emptyPreparation(), official);
    const item = Object.values(p.applications[`116:${official.programId}`])[0];
    item.status = 'submitted';
    item.note = 'private';
    p = withOfficial(p, official);
    expect(
      Object.values(p.applications[`116:${official.programId}`]),
    ).toHaveLength(official.requirements.length);
    expect(p.applications[`116:${official.programId}`][item.id]).toMatchObject({
      status: 'submitted',
      note: 'private',
    });
  });
  it('刪私人項目不會減少現行必繳分母', () => {
    const p = withOfficial(emptyPreparation(), official),
      before = completion(p, official);
    delete p.applications[`116:${official.programId}`][
      'requirement:autobiography'
    ];
    expect(completion(p, official).total).toBe(before.total);
  });
  it('ready但要求異動回待處理；checkedAt異動不改快照', () => {
    const p = withOfficial(emptyPreparation(), official),
      i =
        p.applications[`116:${official.programId}`][
          'requirement:autobiography'
        ];
    i.status = 'ready';
    const f = structuredClone(file);
    const r = f.programs[`116:${official.programId}`].requirements.find(
      (r) => r.id === 'autobiography',
    )!;
    r.revision = 'changed';
    expect(
      taskRows(
        p,
        [official.programId],
        new Date('2026-12-05T12:00:00+08:00'),
        f,
      ).find((t) => t.item.id === i.id)?.changed,
    ).toBe(true);
    r.revision = i.acknowledgedRequirement!.revision;
    r.sources[0].checkedAt = '2026-12-06T00:00:00+08:00';
    expect(snapshot(r)).toEqual(i.acknowledgedRequirement);
  });
  it('conflict官方日期不當權威；個人日期可繼續排序', () => {
    const p = withOfficial(emptyPreparation(), official),
      f = structuredClone(file),
      r = f.programs[`116:${official.programId}`].requirements[0],
      i = p.applications[`116:${official.programId}`][`requirement:${r.id}`];
    r.review = 'conflict';
    r.sources.push({ ...r.sources[0] });
    i.plannedDate = '2026-12-11';
    const row = taskRows(
      p,
      [official.programId],
      new Date('2026-12-05T12:00:00+08:00'),
      f,
    ).find((t) => t.item.id === i.id)!;
    expect(row.deadlineKind).toBe('personal');
    expect(row.effectiveDeadline).toBe('2026-12-11');
    expect(row.group).toBe(1);
  });
  it('台灣日期、+6/+7與已備妥分組', () => {
    const p = emptyPreparation();
    p.applications['116:a'] = {};
    for (const [id, date] of [
      ['past', '2026-12-04'],
      ['today', '2026-12-05'],
      ['six', '2026-12-11'],
      ['seven', '2026-12-12'],
      ['unknown', ''],
    ])
      p.applications['116:a'][id] = {
        id,
        title: id,
        materialId: null,
        status: 'todo',
        plannedDate: date,
        note: '',
      };
    const rows = taskRows(p, ['a'], new Date('2026-12-05T12:00:00+08:00'));
    expect(Object.fromEntries(rows.map((t) => [t.item.id, t.group]))).toEqual({
      past: 0,
      today: 1,
      six: 1,
      seven: 2,
      unknown: 3,
    });
  });
});

describe('S/M/D規格邊界', () => {
  it('S12/S15 不同年度資料、外鍵和比較重複拒絕', () => {
    const p = emptyProfile();
    p.preparation.materials.m = {
      id: 'm',
      title: 'm',
      urls: [],
      academicYear: 117 as any,
    };
    expect(() => validateProfile(p)).toThrow();
    p.preparation.materials.m.academicYear = 116;
    p.preparation.compareSelection = ['a', 'a'];
    expect(() => validateProfile(p)).toThrow();
  });
  it('M05/M07/M08/M09 模板補回穩定、初始快照正確、更新保留私人資料', () => {
    let p = withOfficial(emptyPreparation(), official);
    const key = `116:${official.programId}`,
      i = p.applications[key]['requirement:autobiography'];
    expect(i.acknowledgedRequirement).toEqual(
      snapshot(official.requirements.find((r) => r.id === 'autobiography')!),
    );
    i.status = 'ready';
    i.note = 'my note';
    const copy = structuredClone(i);
    delete p.applications[key]['requirement:recommendation'];
    p = withOfficial(withOfficial(p, official), official);
    expect(p.applications[key][i.id]).toEqual(copy);
    expect(Object.keys(p.applications[key])).toHaveLength(
      official.requirements.length,
    );
  });
  it('M11 partial缺項待核對，明確取消才從近期排除', () => {
    const p = withOfficial(emptyPreparation(), official),
      f = structuredClone(file),
      current = f.programs[`116:${official.programId}`];
    current.requirements = [];
    const rows = taskRows(
      p,
      [official.programId],
      new Date('2026-12-05T12:00:00+08:00'),
      f,
    );
    expect(rows.length).toBe(official.requirements.length);
    expect(rows.every((r) => r.group === 3)).toBe(true);
    current.removedRequirementIds = ['autobiography'];
    expect(
      taskRows(p, [official.programId], new Date(), f).some(
        (t) => t.item.requirementId === 'autobiography',
      ),
    ).toBe(false);
    expect(
      p.applications[`116:${official.programId}`]['requirement:autobiography'],
    ).toBeTruthy();
  });
  it('M12/M13 conditional排除轉required，舊排除失效並計入分母', () => {
    const p = withOfficial(emptyPreparation(), official),
      r = official.requirements.find((r) => r.applicability === 'conditional')!,
      i = p.applications[`116:${official.programId}`][`requirement:${r.id}`];
    i.applicabilityOverride = 'does-not-apply';
    const before = completion(p, official).total,
      updated = structuredClone(official);
    updated.requirements.find((x) => x.id === r.id)!.applicability = 'required';
    expect(completion(p, updated).total).toBe(before + 1);
  });
  it('M14 零分母維持數量，不計算假100%或NaN', () => {
    const p = structuredClone(official);
    p.requirements = [];
    expect(completion(emptyPreparation(), p)).toEqual({
      done: 0,
      total: 0,
      pending: 0,
    });
  });
  it('D02/D03/D04 日期only當日及個人早晚官方的期限來源', () => {
    const p = withOfficial(emptyPreparation(), official),
      f = structuredClone(file),
      r = f.programs[`116:${official.programId}`].requirements[0],
      i = p.applications[`116:${official.programId}`][`requirement:${r.id}`];
    r.deadline = {
      date: '2026-12-05',
      time: null,
      timezone: 'Asia/Taipei',
      tentative: false,
      originalText: '12/5',
    };
    i.acknowledgedRequirement = snapshot(r);
    let row = taskRows(
      p,
      [official.programId],
      new Date('2026-12-05T12:00:00+08:00'),
      f,
    ).find((t) => t.item.id === i.id)!;
    expect(row.group).toBe(1);
    row = taskRows(
      p,
      [official.programId],
      new Date('2026-12-06T00:00:00+08:00'),
      f,
    ).find((t) => t.item.id === i.id)!;
    expect(row.group).toBe(0);
    i.plannedDate = '2026-12-02';
    row = taskRows(
      p,
      [official.programId],
      new Date('2026-12-03T12:00:00+08:00'),
      f,
    ).find((t) => t.item.id === i.id)!;
    expect(row.deadlineKind).toBe('personal');
    expect(row.officialDeadline?.date).toBe('2026-12-05');
    i.plannedDate = '2026-12-06';
    r.deadline.time = '17:00';
    row = taskRows(
      p,
      [official.programId],
      new Date('2026-12-05T18:00:00+08:00'),
      f,
    ).find((t) => t.item.id === i.id)!;
    expect(row.deadlineKind).toBe('official');
    expect(row.group).toBe(0);
    expect(i.plannedDate).toBe('2026-12-06');
  });
});
it('S14 alias合併超一百項時拒絕，原兩校全部項目保留',()=>{const p=emptyProfile();p.settings.watchlist=['a','b'];for(const [id,start]of [['a',0],['b',60]] as const){p.preparation.applications[`116:${id}`]={};for(let n=start;n<start+60;n++)p.preparation.applications[`116:${id}`][`i${n}`]={id:`i${n}`,title:`項目${n}`,materialId:null,status:'todo',plannedDate:'',note:''};}const before=JSON.stringify(p);expect(()=>migrateAliases(p,new Set(['target']),{a:'target',b:'target'})).toThrow('數量');expect(JSON.stringify(p)).toBe(before);});
it('S12 完整117年度備份不能匯入116',()=>expect(()=>migrateProfile(JSON.stringify({...emptyProfile(),academicYear:117}))).toThrow('年度'));
it('S15 key與內部id不符拒絕；501資料拒絕',()=>{const p=emptyProfile();p.preparation.materials.m={id:'wrong',title:'m',urls:[]};expect(()=>validateProfile(p)).toThrow();p.preparation.materials={};for(let n=0;n<501;n++)p.preparation.materials[`m${n}`]={id:`m${n}`,title:'m',urls:[]};expect(()=>validateProfile(p)).toThrow('數量');});

 it('alias轉換與校系快照在同一次最終驗證中完成，輸入保持不變',()=>{
  const p=emptyProfile();p.settings.watchlist=['old'];const before=JSON.stringify(p);
  const catalog=new Map([['target',{school:'目標大學',deptDisplay:'目標學系',plan:'特殊選才'}]]);
  const out=migrateAliases(p,new Set(['target']),{old:'target'},catalog);
  expect(out.settings.watchlist).toEqual(['target']);
  expect(out.preparation.programSnapshots?.['116:target']).toEqual(catalog.get('target'));
  expect(JSON.stringify(p)).toBe(before);
 });
 it('補入快照後仍驗證快照欄位限制',()=>{
  const p=emptyProfile();p.settings.watchlist=['target'];
  expect(()=>migrateAliases(p,new Set(['target']),{},new Map([['target',{school:'a'.repeat(201),deptDisplay:'系',plan:'特殊選才'}]]))).toThrow('校系快照無效');
 });
