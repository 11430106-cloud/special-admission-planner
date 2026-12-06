import { describe, it, expect } from 'vitest';
import { readEditorDraft } from '../src/preparation/draft';
import { emptyPreparation, validatePreparation } from '../src/preparation/model';

const fixture = () => ({
  kind: 'editor-draft', version: 1, programId: 'target',
  draft: { id: 'custom:item', title: '', note: '未完成內容', plannedDate: '2026-02-30',
    materialId: null, status: 'preparing', category: 'other',
    requirementId: null, acknowledgedRequirement: null, applicabilityOverride: null },
  urls: '尚未貼完的連結', material: '', sharedName: '', sharedNote: '',
});
const ids = new Set(['target']);
describe('編輯草稿契約', () => {
  it('未完成內容可往返，但仍不能當作正式資料保存', () => {
    const input=fixture(), before=JSON.stringify(input);
    const out=readEditorDraft(JSON.parse(before),ids,{});
    expect(out.draft).toMatchObject(input.draft);expect(out.urls).toBe(input.urls);
    expect(JSON.stringify(input)).toBe(before);
    const p=emptyPreparation();p.applications['116:target']={ [out.draft.id]:out.draft };
    expect(()=>validatePreparation(p)).toThrow();
  });
  it('只保留白名單欄位與要求快照', () => {
    const input={...fixture(),token:'secret',draft:{...fixture().draft,token:'secret',requirementId:'portfolio',acknowledgedRequirement:{revision:'r1',applicability:'required',specification:'PDF',deadline:null}}};
    const out=readEditorDraft(input,ids,{});expect(out).not.toHaveProperty('token');expect(out.draft).not.toHaveProperty('token');expect(out.draft.acknowledgedRequirement).toEqual(input.draft.acknowledgedRequirement);
  });
  it('存在的共用資料保留引用，失效引用清空且不丟失草稿文字', () => {
    const input={...fixture(),material:'m'};
    expect(readEditorDraft(input,ids,{m:{id:'m',title:'共用作品',urls:[]}}).draft.materialId).toBe('m');
    const out=readEditorDraft(input,ids,{});expect(out.material).toBe('');expect(out.draft.materialId).toBeNull();expect(out.draft.note).toBe('未完成內容');
  });
  it.each([
    {version:2},{programId:'missing'},{urls:'a'.repeat(21001)},
    {sharedName:'a'.repeat(121)},{sharedNote:'a'.repeat(2001)},
  ])('拒絕格式或長度不符的草稿 %j',(change)=>expect(()=>readEditorDraft({...fixture(),...change},ids,{})).toThrow());
  it.each(['id','status','category','requirementId','acknowledgedRequirement','updatedAt'])(
    '拒絕不合法項目欄位 %s',(field)=>{
      const draft={...fixture().draft,[field]:{invalid:true}};
      expect(()=>readEditorDraft({...fixture(),draft},ids,{})).toThrow();
    });
});
