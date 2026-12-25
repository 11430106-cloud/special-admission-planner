import { isCalendarDate, todayTaipei } from '../lib/dates';
import {
  categories,
  type Category,
  type Snapshot,
  type Requirement,
  type ProgramRequirements,
  type RequirementsFile,
  type Deadline,
} from './types';
import { readUploaded, type BrochureFile } from './brochure';
export type Status = 'todo' | 'preparing' | 'ready' | 'submitted';
export const statusLabel: Record<Status, string> = {
  todo: '未開始',
  preparing: '準備中',
  ready: '已備妥',
  submitted: '已送出',
};
export interface Material {
  id: string;
  title: string;
  urls: string[];
  academicYear?: 116;
  category?: Category;
  note?: string;
  updatedAt?: string;
}
export interface Item {
  id: string;
  title: string;
  materialId: string | null;
  status: Status;
  plannedDate: string;
  note: string;
  category?: Category;
  requirementId?: string | null;
  acknowledgedRequirement?: Snapshot | null;
  applicabilityOverride?: 'applies' | 'does-not-apply' | null;
  /** 從待辦清單刪掉的校方要求 */
  hidden?: true;
  updatedAt?: string;
}
export interface Preparation {
  version: 1;
  materials: Record<string, Material>;
  applications: Record<string, Record<string, Item>>;
  compareSelection: string[];
  compareInitialized?: boolean;
  programSnapshots?: Record<
    string,
    { school: string; deptDisplay: string; plan: string }
  >;
  /** 自己上傳簡章整理出來的 */
  brochure?: BrochureFile;
}
export const emptyPreparation = (): Preparation => ({
  version: 1,
  materials: {},
  applications: {},
  compareSelection: [],
  compareInitialized: false,
  programSnapshots: {},
});
export const applicationKey = (id: string) => `116:${id}`;
export function validDate(s: string) {
  return !s || isCalendarDate(s);
}
export function validUrl(s: string) {
  try {
    const u = new URL(s);
    return (
      u.protocol === 'https:' &&
      !!u.hostname &&
      !u.username &&
      !u.password &&
      s.length <= 4096 &&
      !/[\s\x00-\x1f]/.test(s)
    );
  } catch {
    return false;
  }
}
const record = (v: unknown): v is Record<string, any> =>
  !!v &&
  typeof v === 'object' &&
  !Array.isArray(v) &&
  Object.getPrototypeOf(v) === Object.prototype;
const text = (v: unknown, n: number): v is string =>
  typeof v === 'string' && v.length <= n;
const key = (s: string) =>
  s.length > 0 &&
  s.length <= 200 &&
  !['__proto__', 'constructor', 'prototype'].includes(s) &&
  !/[\x00-\x1f]/.test(s);
export function readDeadline(v: unknown): Deadline | null {
  if (v === null) return null;
  if (
    !record(v) ||
    !v.date ||
    !text(v.date, 10) ||
    !validDate(v.date) ||
    !(
      v.time === null ||
      (typeof v.time === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(v.time))
    ) ||
    v.timezone !== 'Asia/Taipei' ||
    typeof v.tentative !== 'boolean' ||
    !text(v.originalText, 2000)
  )
    throw Error('官方期限無效');
  return {
    date: v.date,
    time: v.time,
    timezone: 'Asia/Taipei',
    tentative: v.tentative,
    originalText: v.originalText,
  };
}
export function readItemFields(i: unknown): Item {
  if (
    !record(i) ||
    typeof i.id !== 'string' ||
    !key(i.id) ||
    !text(i.title, 120) ||
    !['todo', 'preparing', 'ready', 'submitted'].includes(i.status) ||
    !text(i.plannedDate, 10) ||
    !text(i.note, 2000) ||
    !(
      i.materialId === null ||
      typeof i.materialId === 'string'
    ) ||
    (i.category !== undefined && !Object.hasOwn(categories, i.category)) ||
    (i.updatedAt !== undefined &&
      (typeof i.updatedAt !== 'string' ||
        !Number.isFinite(Date.parse(i.updatedAt))))
  )
    throw Error('資料進度、日期或引用無效');
  if (
    i.requirementId != null &&
    (!text(i.requirementId, 120) || !key(i.requirementId))
  )
    throw Error('要求識別無效');
  if (
    i.applicabilityOverride != null &&
    !['applies', 'does-not-apply'].includes(i.applicabilityOverride)
  )
    throw Error('條件適用設定無效');
  let ack: Snapshot | null = null;
  if (i.acknowledgedRequirement != null) {
    const a = i.acknowledgedRequirement;
    if (
      !record(a) ||
      !text(a.revision, 120) ||
      !['required', 'optional', 'conditional', 'unknown'].includes(
        a.applicability,
      ) ||
      !text(a.specification, 6000)
    )
      throw Error('要求快照無效');
    ack = {
      revision: a.revision,
      applicability: a.applicability,
      specification: a.specification,
      deadline: readDeadline(a.deadline),
    };
  }
  return {
    id: i.id,
    title: i.title,
    materialId: i.materialId,
    status: i.status,
    plannedDate: i.plannedDate,
    note: i.note,
    category: i.category ?? 'other',
    requirementId: i.requirementId ?? null,
    acknowledgedRequirement: ack,
    applicabilityOverride: i.applicabilityOverride ?? null,
    ...(i.hidden === true && { hidden: true }),
    updatedAt: i.updatedAt ?? '1970-01-01T00:00:00.000Z',
  };
}
export function snapshot(r: Requirement): Snapshot {
  return {
    revision: r.revision,
    applicability: r.applicability,
    specification: r.specification,
    deadline: r.deadline,
  };
}
export function validatePreparation(v: unknown): Preparation {
  if (
    !record(v) ||
    v.version !== 1 ||
    !record(v.materials) ||
    !record(v.applications) ||
    !Array.isArray(v.compareSelection) ||
    v.compareSelection.length > 3 ||
    !v.compareSelection.every(
      (x: unknown) => typeof x === 'string' && /^[a-z0-9-]{1,200}$/.test(x),
    ) ||
    new Set(v.compareSelection).size !== v.compareSelection.length ||
    (v.compareInitialized !== undefined &&
      typeof v.compareInitialized !== 'boolean')
  )
    throw Error('資料備份格式無效');
  if (
    Object.keys(v.materials).length > 500 ||
    Object.keys(v.applications).length > 800
  )
    throw Error('資料或校系數量超過上限');
  const out = emptyPreparation();
  out.compareSelection = [...v.compareSelection];
  out.compareInitialized =
    v.compareInitialized === true || v.compareSelection.length > 0;
  for (const [id, m] of Object.entries(v.materials)) {
    if (
      !key(id) ||
      !record(m) ||
      m.id !== id ||
      !text(m.title, 120) ||
      !m.title.trim() ||
      !Array.isArray(m.urls) ||
      m.urls.length > 5 ||
      !m.urls.every(
        (u: unknown) =>
          typeof u === 'string' && u.length <= 4096 && /^https?:\/\//i.test(u),
      ) ||
      (m.note !== undefined && !text(m.note, 2000)) ||
      (m.category !== undefined && !Object.hasOwn(categories, m.category)) ||
      (m.academicYear !== undefined && m.academicYear !== 116) ||
      (m.updatedAt !== undefined &&
        (typeof m.updatedAt !== 'string' ||
          !Number.isFinite(Date.parse(m.updatedAt))))
    )
      throw Error('資料名稱或連結無效');
    out.materials[id] = {
      id,
      title: m.title,
      urls: [...m.urls],
      academicYear: 116,
      category: m.category ?? 'other',
      note: m.note ?? '',
      updatedAt: m.updatedAt ?? '1970-01-01T00:00:00.000Z',
    };
  }
  if (v.programSnapshots !== undefined) {
    if (
      !record(v.programSnapshots) ||
      Object.keys(v.programSnapshots).length > 800
    )
      throw Error('校系快照無效');
    for (const [k, p] of Object.entries(v.programSnapshots)) {
      if (
        !/^116:[a-z0-9-]{1,200}$/.test(k) ||
        !record(p) ||
        !text(p.school, 200) ||
        !text(p.deptDisplay, 300) ||
        !text(p.plan, 200)
      )
        throw Error('校系快照無效');
      out.programSnapshots![k] = {
        school: p.school,
        deptDisplay: p.deptDisplay,
        plan: p.plan,
      };
    }
  }
  if (v.brochure !== undefined) out.brochure = readUploaded(v.brochure);
  let total = 0;
  for (const [app, items] of Object.entries(v.applications)) {
    if (
      !/^116:[a-z0-9-]{1,200}$/.test(app) ||
      !record(items) ||
      Object.keys(items).length > 100 ||
      (total += Object.keys(items).length) > 10000
    )
      throw Error('校系資料格式或數量無效');
    out.applications[app] = {};
    for (const [id, i] of Object.entries(items)) {
      const item = readItemFields(i);
      if (
        item.id !== id || !item.title.trim() || !validDate(item.plannedDate) ||
        (item.materialId !== null && !Object.hasOwn(out.materials, item.materialId))
      ) throw Error('資料進度、日期或引用無效');
      out.applications[app][id] = item;
    }
  }
  return out;
}
export function requirementChanged(i: Item, r: Requirement) {
  return (
    !!i.requirementId &&
    JSON.stringify(i.acknowledgedRequirement) !== JSON.stringify(snapshot(r))
  );
}
export const requirementItem = (r: Requirement): Item => ({
  id: `requirement:${r.id}`,
  title: r.title,
  category: r.category,
  materialId: null,
  status: 'todo',
  plannedDate: '',
  note: '',
  requirementId: r.id,
  acknowledgedRequirement: snapshot(r),
  applicabilityOverride: null,
  updatedAt: new Date().toISOString(),
});
/** 觀察中的校系直接帶出校方要求，使用者動過才存進個人資料 */
export function withRequirements(
  prep: Preparation,
  ids: string[],
  file: RequirementsFile | null,
): Preparation {
  const applications = { ...prep.applications };
  for (const id of ids) {
    const key = applicationKey(id);
    const official = file?.programs[key]?.requirements.map(requirementItem);
    if (official)
      applications[key] = {
        ...Object.fromEntries(official.map((i) => [i.id, i])),
        ...applications[key],
      };
  }
  return { ...prep, applications };
}
export function completion(prep: Preparation, p: ProgramRequirements) {
  const items = Object.values(
    prep.applications[applicationKey(p.programId)] ?? {},
  );
  const required = p.requirements.filter(
    (r) =>
      r.review === 'verified' &&
      (r.applicability === 'required' ||
        (r.applicability === 'conditional' &&
          items.find((i) => i.requirementId === r.id)?.applicabilityOverride ===
            'applies')),
  );
  return {
    done: required.filter((r) =>
      items.some(
        (i) =>
          i.requirementId === r.id &&
          ['ready', 'submitted'].includes(i.status) &&
          !requirementChanged(i, r),
      ),
    ).length,
    total: required.length,
    pending: p.requirements.filter(
      (r) =>
        r.review !== 'verified' ||
        r.applicability === 'unknown' ||
        (r.applicability === 'conditional' &&
          items.find((i) => i.requirementId === r.id)?.applicabilityOverride ==
            null),
    ).length,
  };
}
export function taskRows(
  prep: Preparation,
  ids: string[],
  now: Date,
  file: RequirementsFile | null = null,
) {
  const today = todayTaipei(now),
    end = new Date(`${today}T00:00:00+08:00`);
  end.setUTCDate(end.getUTCDate() + 6);
  const last = todayTaipei(end);
  return ids
    .flatMap((programId) => {
      const p = file?.programs[applicationKey(programId)];
      return Object.values(prep.applications[applicationKey(programId)] ?? {})
        .filter(
          (i) =>
            !i.requirementId ||
            !p?.removedRequirementIds.includes(i.requirementId),
        )
        .map((item) => {
          const r = p?.requirements.find((r) => r.id === item.requirementId),
            changed = !!r && requirementChanged(item, r),
            official = r?.review === 'verified' ? r.deadline : null,
            personal = item.plannedDate,
            date =
              official && (!personal || official.date < personal)
                ? official.date
                : personal,
            deadlineKind =
              official && date === official.date ? 'official' : 'personal',
            overdue =
              !!date &&
              (date < today ||
                (date === today &&
                  deadlineKind === 'official' &&
                  !!official?.time &&
                  now.getTime() >
                    Date.parse(`${date}T${official.time}:00+08:00`))),
            unresolved =
              !!item.requirementId &&
              (!r ||
                r.review !== 'verified' ||
                r.applicability === 'unknown' ||
                changed ||
                (r.applicability === 'conditional' &&
                  item.applicabilityOverride == null)),
            excluded =
              r?.applicability === 'conditional' &&
              item.applicabilityOverride === 'does-not-apply';
          return {
            programId,
            item,
            requirement: r,
            officialDeadline: official,
            effectiveDeadline: date,
            deadlineKind,
            changed,
            group: excluded
              ? 4
              : unresolved && !personal
                ? 3
                : ['ready', 'submitted'].includes(item.status) && !unresolved
                  ? 4
                  : !date
                    ? 3
                    : overdue
                      ? 0
                      : date <= last
                        ? 1
                        : 2,
          };
        });
    })
    .sort(
      (a, b) =>
        a.group - b.group ||
        a.effectiveDeadline.localeCompare(b.effectiveDeadline) ||
        (a.deadlineKind==='official'?(a.officialDeadline?.time??'99:99'):'99:99').localeCompare(b.deadlineKind==='official'?(b.officialDeadline?.time??'99:99'):'99:99') ||
        a.programId.localeCompare(b.programId) ||
        a.item.id.localeCompare(b.item.id),
    );
}
