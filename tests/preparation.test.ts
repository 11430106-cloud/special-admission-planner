import { isCalendarDate } from '../src/lib/dates';
import { describe,it,expect } from 'vitest';
import { emptyPreparation,validatePreparation,validDate,validUrl,taskRows,applicationKey } from '../src/preparation/model';
describe('私人材料資料',()=>{
 it('拒絕非HTTPS、帳密及程式連結',()=>{for(const u of ['javascript:alert(1)','http://example.com','https://user:pass@example.com','data:text/html,a'])expect(validUrl(u)).toBe(false);expect(validUrl('https://example.com/file')).toBe(true);});
 it('拒絕不存在的日期',()=>{expect(validDate('2026-02-29')).toBe(false);expect(validDate('2028-02-29')).toBe(true);expect(validDate('2026-02-30')).toBe(false);});
 it('驗證後保留共用材料的不同校別狀態',()=>{const p=emptyPreparation();p.materials.m={id:'m',title:'作品',urls:[]};p.applications['116:a']={a:{id:'a',title:'作品',materialId:'m',status:'submitted',plannedDate:'',note:''}};p.applications['116:b']={b:{...p.applications['116:a'].a,id:'b',status:'preparing'}};const validated=validatePreparation(p);expect(validated.applications['116:a'].a.status).toBe('submitted');expect(validated.applications['116:b'].b.status).toBe('preparing');});
 it('拒絕失效材料引用且不改輸入',()=>{const p=emptyPreparation();p.applications['116:a']={a:{id:'a',title:'作品',materialId:'missing',status:'todo',plannedDate:'',note:''}};expect(()=>validatePreparation(p)).toThrow();expect(p.applications['116:a'].a.materialId).toBe('missing');});
 it('只彙整觀察校系並依台灣七曆日分組',()=>{const p=emptyPreparation();for(const [id,date]of [['a','2026-12-02'],['b','2026-12-03'],['c','2026-12-09'],['d','2026-12-10'],['e','']])p.applications[applicationKey(id)]={[id]:{id,title:id,materialId:null,status:'todo',plannedDate:date,note:''}};expect(taskRows(p,['a','b','c','d','e'],new Date('2026-12-03T12:00:00+08:00')).map(t=>t.group)).toEqual([0,1,1,2,3]);expect(taskRows(p,['b'],new Date('2026-12-03T12:00:00+08:00'))).toHaveLength(1);});
 it('限制比較三校且不得重複',()=>{const p=emptyPreparation();p.compareSelection=['a','a'];expect(()=>validatePreparation(p)).toThrow();p.compareSelection=['a','b','c','d'];expect(()=>validatePreparation(p)).toThrow();});

 it('材料日期允許空白，日曆日期必須是有效日期',()=>{
  expect(validDate('')).toBe(true);
  expect(isCalendarDate('')).toBe(false);
  for(const [date,expected] of [['2026-02-29',false],['2028-02-29',true],['2026-02-30',false],['2026-13-01',false],['2026-1-01',false],['invalid',false]] as const){
   expect(validDate(date),date).toBe(expected);
   expect(isCalendarDate(date),date).toBe(expected);
  }
 });
 it('近期任務在台灣跨年午夜更新逾期與第七曆日邊界',()=>{
  const p=emptyPreparation();
  for(const [id,date] of [['a','2026-12-31'],['b','2027-01-06'],['c','2027-01-07']])p.applications[applicationKey(id)]={[id]:{id,title:id,materialId:null,status:'todo',plannedDate:date,note:''}};
  const groups=(now:string)=>Object.fromEntries(taskRows(p,['a','b','c'],new Date(now)).map(t=>[t.item.id,t.group]));
  expect(groups('2026-12-31T15:59:59Z')).toEqual({a:1,b:1,c:2});
  expect(groups('2026-12-31T16:00:00Z')).toEqual({a:0,b:1,c:1});
 });
});
