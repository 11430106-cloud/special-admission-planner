import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildPrograms, computeAliases, diffPrograms, parseSheetCsv, toFile } from '../scripts/build';
import { parseMoeHtml } from '../scripts/moe';

const fixture = (f: string) => readFileSync(resolve(__dirname, 'fixtures', f), 'utf8');
const rows = parseSheetCsv(fixture('sheet.csv'));
const moe = parseMoeHtml(fixture('moe.html'));

describe('教育部網站解析', () => {
  it('解析出各筆資料與日期、連結、聯絡人', () => {
    expect(moe.length).toBeGreaterThan(20);
    const first = moe[0];
    expect(first.school).toBe('國立臺灣大學');
    expect(first.phases.register).toMatchObject({ kind: 'date', start: '2026-11-11', end: '2026-11-20' });
    expect(first.links[0]).toMatchObject({ label: '簡章網址', source: 'moe' });
    expect(first.contact).toContain('聯絡人');
  });

  it('同一系所的多個計畫（特殊選才 + 資安外加）都能解析', () => {
    const ntnu = moe.filter((m) => m.school === '國立臺灣師範大學' && m.dept === '資訊工程學系');
    expect(ntnu.map((m) => m.plan).sort()).toEqual(['特殊選才', '資安外加']);
  });
});

describe('buildPrograms', () => {
  const { programs, warnings } = buildPrograms(rows, moe);

  it('列數與 ID 唯一（完全相同的列合併）', () => {
    expect(programs.length).toBe(rows.length - warnings.filter((w) => w.field === '整列').length);
    expect(programs.length).toBeLessThan(rows.length);
    expect(new Set(programs.map((p) => p.id)).size).toBe(programs.length);
  });

  it('同校系同計畫但內容不同的列加尾碼', () => {
    const dup = [rows[0], { ...rows[0], 備註: '不同內容' }];
    const ids = buildPrograms(dup, null).programs.map((p) => p.id);
    expect(ids[1]).toBe(`${ids[0]}-2`);
  });

  it('ID 穩定', () => {
    const again = buildPrograms(rows, null).programs;
    expect(again.map((p) => p.id)).toEqual(programs.map((p) => p.id));
  });

  it('資安外加列有獨立顯示名稱', () => {
    const p = programs.find((x) => x.school === '國立臺灣大學' && x.plan === '資安外加');
    expect(p?.deptDisplay).toBe('資訊工程學系資安外加');
    expect(p?.security).toBe(true);
  });

  it('合併教育部連結與聯絡資訊', () => {
    const p = programs.find((x) => x.school === '國立臺灣大學' && x.dept === '大氣科學系')!;
    expect(p.moe?.contact).toContain('聯絡人');
    expect(p.links.length).toBeGreaterThan(0);
  });

  it('交大百川額外歸入不分系學群，保留試算表原學群', () => {
    const p = programs.find((x) => x.school === '國立陽明交通大學' && x.dept === '百川學士學位學程')!;
    expect(p.clusters).toContain('不分系學群');
    expect(p.clusters).toContain('工程學群');
  });

  it('改名：舊名的未公布佔位列併入新名，並保留 ID 對應', () => {
    const base = rows.find((r) => r['學校'] === '國立中正大學')!;
    const sample = [
      { ...base, 系所: '紫荊不分系學士學位學程', 計畫類別: '未公布', 學群: '不分系學群' },
      { ...base, 系所: '紫荊科際整合學士學位學程', 計畫類別: '特殊選才', 學群: '待查' },
    ];
    const r = buildPrograms(sample, null);
    expect(r.programs).toHaveLength(1);
    expect(r.programs[0].dept).toBe('紫荊科際整合學士學位學程');
    expect(r.programs[0].clusters).toEqual(['不分系學群']);
    expect(Object.values(r.aliases)).toContain(r.programs[0].id);
  });

  it('「詳見簡章」佔位列在同系已有正式資料時併入', () => {
    const base = rows.find((r) => r['學校'] === '長庚大學')!;
    const sample = [
      { ...base, 系所: '資訊管理學系', 計畫類別: '特殊選才' },
      { ...base, 系所: '資訊管理學系', 計畫類別: '詳見簡章' },
      { ...base, 系所: '某獨立學系', 計畫類別: '詳見簡章' },
    ];
    const r = buildPrograms(sample, null);
    expect(r.programs.map((p) => `${p.dept}|${p.plan}`)).toEqual(['資訊管理學系|特殊選才', '某獨立學系|詳見簡章']);
  });

  it('警告數量在容忍範圍內', () => {
    expect(warnings.length).toBeLessThan(rows.length * 0.05);
  });

  it('options 含所有維度', () => {
    const file = toFile(programs);
    expect(file.options.region.map((o) => o.label)).toEqual(['北區', '中區', '南區', '東區']);
    const cl = file.options.cluster.map((o) => o.label);
    expect(cl.slice(0, 2)).toEqual(['資訊學群', '工程學群']);
    expect(cl).toContain('不分系學群');
    expect(cl.indexOf('不分系學群')).toBeLessThan(cl.indexOf('待查'));
    expect(file.options.dept.some((o) => o.label === '資安外加')).toBe(true);
    expect(file.options.dept.some((o) => o.label.endsWith('資安外加') && o.label !== '資安外加')).toBe(false);
  });
});

describe('diff 與 alias', () => {
  const { programs } = buildPrograms(rows.slice(0, 50), null);

  it('偵測日期變更', () => {
    const next = structuredClone(programs);
    next[0].phases.result = { kind: 'date', start: '2026-12-31', end: '2026-12-31', tentative: false };
    const changes = diffPrograms(programs, next, '2026-10-04T00:00:00Z');
    expect(changes).toHaveLength(1);
    expect(changes[0].fields?.[0].field).toBe('放榜日期');
  });

  it('計畫類別改變記為變更，不是一刪一增', () => {
    const next = structuredClone(programs);
    next[0].id = 'newid00';
    next[0].plan = '特殊選才（改）';
    const changes = diffPrograms(programs, next, '2026-10-05T00:00:00+08:00');
    expect(changes.map((c) => c.kind)).toEqual(['changed']);
    expect(changes[0].fields?.some((f) => f.field === '計畫類別')).toBe(true);
  });

  it('計畫類別改變時產生 alias', () => {
    const next = structuredClone(programs);
    next[0].id = 'newid00';
    expect(computeAliases(programs, next)).toEqual({ [programs[0].id]: 'newid00' });
  });
});

describe('簡章核對的考試日期', () => {
  it('優先於試算表，none 表示不面試', () => {
    const p0 = buildPrograms(rows, null).programs[0];
    const brochure = {
      [p0.school]: { source: 'https://example.edu.tw/a.pdf', checkedAt: '2026-10-17', depts: { [`${p0.dept}|${p0.plan}`]: { exam: '2026-12-12' } } },
    };
    const p = buildPrograms(rows, null, brochure).programs[0];
    expect(p.phases.exam).toEqual({ kind: 'date', start: '2026-12-12', end: '2026-12-12', tentative: false });
    expect(p.examSource?.url).toBe('https://example.edu.tw/a.pdf');
    brochure[p0.school].depts[`${p0.dept}|${p0.plan}`] = { exam: 'none' };
    expect(buildPrograms(rows, null, brochure).programs[0].phases.exam.kind).toBe('announced');
  });
});
it('NEW-002 系所更正日期與來源優先於全校舊簡章，sync重建不回退',()=>{const row={...rows[0],學校:'國立清華大學',系所:'物理學系光電物理組',計畫類別:'特殊選才'};const brochure=JSON.parse(readFileSync('data/brochure-exam.json','utf8'));const p=buildPrograms([row],null,brochure).programs[0];expect(p.phases.exam).toMatchObject({start:'2026-12-05',end:'2026-12-05'});expect(p.examSource?.url).toContain('phys.site.nthu.edu.tw');const data=JSON.parse(readFileSync('public/data/programs.json','utf8'));expect(data.programs.find((p:any)=>p.id==='1yft1ip').phases.exam.start).toBe('2026-12-05');});
