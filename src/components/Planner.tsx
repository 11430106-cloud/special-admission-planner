import { signal, useSignal } from '@preact/signals';
import { useEffect } from 'preact/hooks';
import { preparation, commitPreparation, watched, portfolio, showToast, fees, identity, feeOverrides, droppedPrograms, recovery } from '../state/store';
import { applicationKey, taskRows, type Item, type Status } from '../preparation/model';
import { computeFees, formatNtd } from '../lib/fees';
import { formatDateValue } from '../lib/parse';
import { Modal } from './Modal';
export const plannerView = signal<'applications'|'compare'|null>(null);
const labels:Record<Status,string>={todo:'未開始',preparing:'準備中',ready:'已準備',submitted:'已送出'};
export function Planner() {
  const selected=useSignal(''); const draft=useSignal<Item|null>(null); const urls=useSignal(''); const material=useSignal(''); const now=useSignal(new Date());
  useEffect(()=>{const refresh=()=>now.value=new Date();const timer=setInterval(refresh,60000);window.addEventListener('focus',refresh);return()=>{clearInterval(timer);window.removeEventListener('focus',refresh);};},[]);
  if(!plannerView.value)return null;
  const programs=watched.value; const p=programs.find(p=>p.id===selected.value);
  const close=()=>{if(draft.value&&!confirm('放棄尚未儲存的內容？'))return;draft.value=null;selected.value='';plannerView.value=null;};
  const save=(fn:(v:typeof preparation.value)=>void)=>{try{const v=structuredClone(preparation.peek());fn(v);commitPreparation(v);return true;}catch(e){showToast(String(e),'error');return false;}};
  const open=(id:string)=>{selected.value=id;draft.value=null;};
  const edit=(i?:Item)=>{draft.value=i?{...i}:{id:crypto.randomUUID(),title:'',materialId:null,status:'todo',plannedDate:'',note:''};material.value=i?.materialId??'';urls.value=i?.materialId?preparation.value.materials[i.materialId]?.urls.join('\n')??'':'';};
  const chosen=preparation.value.compareSelection.filter(id=>programs.some(p=>p.id===id));
  const compare=programs.filter(p=>chosen.includes(p.id));
  const all=[...programs,...droppedPrograms.value.filter(p=>!programs.some(w=>w.id===p.id))];
  const feeMap=new Map(computeFees(all,fees.value,identity.value,feeOverrides.value).map(f=>[f.id,f]));
  return <Modal title={p?`${p.school} ${p.deptDisplay}`:plannerView.value==='compare'?'校系比較':'我的申請'} onClose={close} wide>
    {recovery.value&&<p role="alert">保存資料格式無法辨識，請先從設定匯出原始資料，勿繼續編輯。</p>}
    {p?<>
      <button class="btn" onClick={()=>{if(draft.value&&!confirm('放棄草稿？'))return;selected.value='';draft.value=null;}}>返回</button>
      <p>校方材料要求待核對。以下為個人準備紀錄，預定日由你自行設定。</p>
      {p.links.filter(l=>l.category==='brochure').map(l=><a href={l.url} target="_blank" rel="noopener noreferrer">{l.label || '官方簡章'} </a>)}
      {!!portfolio.value[p.id]?.length&&<section><h3>既有連結</h3>{portfolio.value[p.id].map(u=><p>{u.startsWith('https:')?<a href={u} target="_blank" rel="noopener noreferrer">{u}</a>:<span>{u}（請更新為HTTPS）</span>}</p>)}</section>}
      <section><h3>我的材料</h3>{Object.values(preparation.value.applications[applicationKey(p.id)]??{}).map(i=><article class="prep-row" key={i.id}>
        <strong>{i.title}</strong><span>{labels[i.status]}</span><span>{i.plannedDate?`個人預定 ${i.plannedDate}`:'預定日未設定'}</span>
        {i.materialId&&preparation.value.materials[i.materialId]?.urls.map((u,n)=><a href={u} target="_blank" rel="noopener noreferrer">連結{n+1}</a>)}
        <button class="btn" onClick={()=>edit(i)}>編輯</button><button class="btn" onClick={()=>{if(confirm('刪除此校項目？共用材料仍會保留。'))save(v=>{delete v.applications[applicationKey(p.id)][i.id];});}}>刪除</button>
      </article>)}<button class="btn" onClick={()=>edit()}>新增材料項目</button></section>
      {draft.value&&<form class="prep-form" onSubmit={e=>{e.preventDefault();const i=draft.value!;if(material.value && urls.value.trim() !== (preparation.value.materials[material.value]?.urls.join('\n') ?? '') && !confirm('修改共用材料連結會套用到所有引用校系，繼續？'))return;if(save(v=>{let mid=material.value||null;if(!mid&&urls.value.trim()){mid=crypto.randomUUID();v.materials[mid]={id:mid,title:i.title,urls:urls.value.split('\n').map(u=>u.trim()).filter(Boolean)};}if(mid && material.value){v.materials[mid]={...v.materials[mid],urls:urls.value.split('\n').map(u=>u.trim()).filter(Boolean)};}v.applications[applicationKey(p.id)]??={};v.applications[applicationKey(p.id)][i.id]={...i,materialId:mid};})){draft.value=null;showToast('已儲存','ok');}}}>
        <h3>編輯材料</h3>
        <label>名稱<input required maxLength={120} value={draft.value.title} onInput={e=>draft.value={...draft.value!,title:e.currentTarget.value}}/></label>
        <label>共用材料<select value={material.value} onChange={e=>{material.value=e.currentTarget.value;urls.value=preparation.value.materials[material.value]?.urls.join('\n')??'';}}><option value="">建立新材料／不關聯</option>{Object.values(preparation.value.materials).map(m=><option value={m.id}>{m.title}</option>)}</select></label>
        <label>雲端HTTPS連結，每行一個，最多五個<textarea value={urls.value} onInput={e=>urls.value=e.currentTarget.value}/></label>
        <label>此校進度<select value={draft.value.status} onChange={e=>draft.value={...draft.value!,status:e.currentTarget.value as Status}}>{Object.entries(labels).map(([value,label])=><option value={value}>{label}</option>)}</select></label>
        <label>個人預定完成日<input type="date" value={draft.value.plannedDate} onInput={e=>draft.value={...draft.value!,plannedDate:e.currentTarget.value}}/></label>
        <label>此校備註<textarea maxLength={2000} value={draft.value.note} onInput={e=>draft.value={...draft.value!,note:e.currentTarget.value}}/></label>
        <p class="small">檔案權限由雲端服務設定。已送出表示你的自行記錄。</p><div><button class="btn" type="submit">儲存</button> <button class="btn" type="button" onClick={()=>draft.value=null}>取消</button></div>
      </form>}
    </>:plannerView.value==='compare'?<>
      <fieldset><legend>選擇二至三個觀察校系</legend>{programs.map(p=><label class="prep-choice"><input type="checkbox" checked={compare.some(x=>x.id===p.id)} onChange={e=>{const ids=compare.map(x=>x.id);if(e.currentTarget.checked&&ids.length>=3){showToast('最多比較三校','error');return;}save(v=>{v.compareSelection=e.currentTarget.checked?[...ids,p.id]:ids.filter(id=>id!==p.id);});}}/>{p.school} {p.deptDisplay} {p.plan}</label>)}</fieldset>
      {compare.length<2&&<p>請先加入至少兩個觀察校系。</p>}
      {['報名','考試','名額','費用','材料要求','來源'].map(field=><section class="prep-compare"><h3>{field}</h3>{compare.map(p=><article><strong>{p.school} {p.deptDisplay} {p.plan}</strong><div>{field==='報名'?formatDateValue(p.phases.register):field==='考試'?formatDateValue(p.phases.exam):field==='名額'?p.quotaText:field==='費用'?`${feeMap.get(p.id)?.payable == null ? '待確認' : formatNtd(feeMap.get(p.id)!.payable!)}（依觀察清單及目前身分）`:field==='材料要求'?'要求待核對，可先自行建立材料清單':p.links.map(l=><a href={l.url} target="_blank" rel="noopener noreferrer">{l.label} </a>)}</div><button class="btn" onClick={()=>open(p.id)}>管理材料</button></article>)}</section>)}
    </>:<>
      {!programs.length&&<p>先搜尋校系並加入觀察清單。</p>}
      <div class="prep-schools">{programs.map(p=><button class="btn" onClick={()=>open(p.id)}>{p.school} {p.deptDisplay} {p.plan}</button>)}</div>
      {['預定日已過','今天與未來七天','之後','期限待確認','已備妥'].map((label,group)=><section><h3>{label}</h3>{taskRows(preparation.value,programs.map(p=>p.id),now.value).filter(t=>t.group===group).map(t=><article class="prep-row"><strong>{t.item.title}</strong><span>{programs.find(p=>p.id===t.programId)?.school} {programs.find(p=>p.id===t.programId)?.deptDisplay}</span><span>{t.item.plannedDate||'未設定日期'}</span><span>{labels[t.item.status]}</span><button class="btn" onClick={()=>open(t.programId)}>開啟</button></article>)}</section>)}
    </>}
  </Modal>;
}
