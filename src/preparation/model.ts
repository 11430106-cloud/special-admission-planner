export type Status = 'todo' | 'preparing' | 'ready' | 'submitted';
export interface Material { id: string; title: string; urls: string[] }
export interface Item { id: string; title: string; materialId: string | null; status: Status; plannedDate: string; note: string }
export interface Preparation { version: 1; materials: Record<string, Material>; applications: Record<string, Record<string, Item>>; compareSelection: string[] }
export const emptyPreparation = (): Preparation => ({ version: 1, materials: {}, applications: {}, compareSelection: [] });
export const applicationKey = (id: string) => `116:${id}`;
export function validDate(s: string) { try { return !s || /^\d{4}-\d{2}-\d{2}$/.test(s) && new Date(`${s}T00:00:00Z`).toISOString().slice(0,10) === s; } catch { return false; } }
export function validUrl(s: string) { try { const u = new URL(s); return u.protocol === 'https:' && !!u.hostname && !u.username && !u.password && s.length <= 4096; } catch { return false; } }
const record = (v: unknown): v is Record<string, any> => !!v && typeof v === 'object' && !Array.isArray(v);
const text = (v: unknown, n: number): v is string => typeof v === 'string' && v.length <= n;
export function validatePreparation(v: unknown): Preparation {
  if (!record(v) || v.version !== 1 || !record(v.materials) || !record(v.applications) || !Array.isArray(v.compareSelection) || v.compareSelection.length > 3 || !v.compareSelection.every((x:unknown)=>text(x,200)) || new Set(v.compareSelection).size !== v.compareSelection.length) throw Error('材料備份格式無效');
  if (Object.keys(v.materials).length > 500) throw Error('材料最多500份');
  for (const [id,m] of Object.entries(v.materials)) {
    if (!record(m) || m.id !== id || !text(m.title,120) || !m.title.trim() || !Array.isArray(m.urls) || m.urls.length > 5 || !m.urls.every((u:unknown)=>typeof u === 'string' && validUrl(u))) throw Error('材料名稱或HTTPS連結無效');
  }
  for (const [key,items] of Object.entries(v.applications)) {
    if (!/^116:[0-9a-z-]+$/.test(key) || !record(items) || Object.keys(items).length > 100) throw Error('校系材料格式無效');
    for (const [id,i] of Object.entries(items)) {
      if (!record(i) || i.id !== id || !text(i.title,120) || !i.title.trim() || !['todo','preparing','ready','submitted'].includes(i.status) || !text(i.plannedDate,10) || !validDate(i.plannedDate) || !text(i.note,2000) || !(i.materialId === null || typeof i.materialId === 'string' && Object.hasOwn(v.materials,i.materialId))) throw Error('材料進度、日期或引用無效');
    }
  }
  return v as Preparation;
}
export function taskRows(preparation: Preparation, ids: string[], now: Date) {
  const today = new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit'}).format(now);
  const end = new Date(`${today}T00:00:00+08:00`); end.setUTCDate(end.getUTCDate()+6);
  const last = new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit'}).format(end);
  return ids.flatMap(programId=>Object.values(preparation.applications[applicationKey(programId)] ?? {}).map(item=>({ programId,item,group: ['ready','submitted'].includes(item.status) ? 4 : !item.plannedDate ? 3 : item.plannedDate < today ? 0 : item.plannedDate <= last ? 1 : 2 }))).sort((a,b)=>a.group-b.group || a.item.plannedDate.localeCompare(b.item.plannedDate) || a.programId.localeCompare(b.programId) || a.item.id.localeCompare(b.item.id));
}
