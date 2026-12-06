import { readItemFields, type Item, type Preparation } from './model';

export interface EditorDraft {
  kind: 'editor-draft';
  version: 1;
  programId: string;
  draft: Item;
  urls: string;
  material: string;
  sharedName: string;
  sharedNote: string;
}

const record = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value);
const text = (value: unknown, max: number): value is string =>
  typeof value === 'string' && value.length <= max;

export function readEditorDraft(
  value: unknown,
  programIds: ReadonlySet<string>,
  materials: Preparation['materials'],
): EditorDraft {
  if (!record(value) || value.kind !== 'editor-draft' || value.version !== 1 ||
      typeof value.programId !== 'string' || !programIds.has(value.programId) ||
      !record(value.draft) || !text(value.urls, 21000) ||
      typeof value.material !== 'string' || !text(value.sharedName, 120) ||
      !text(value.sharedNote, 2000)) throw Error('草稿格式無效');
  const material = Object.hasOwn(materials, value.material) ? value.material : '';
  // 草稿保留未完成的標題、日期與連結；正式保存才檢查可提交條件。
  const draft = readItemFields({ ...value.draft, materialId: material || null });
  return {
    kind: 'editor-draft', version: 1, programId: value.programId,
    draft, urls: value.urls, material,
    sharedName: value.sharedName, sharedNote: value.sharedNote,
  };
}
