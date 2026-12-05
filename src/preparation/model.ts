import {
  categories,
  type Category,
  type Snapshot,
  type Requirement,
  type ProgramRequirements,
  type RequirementsFile,
  type Deadline,
} from './types';
export type Status = 'todo' | 'preparing' | 'ready' | 'submitted';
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
  try {
    return (
      !s ||
      (/^\d{4}-\d{2}-\d{2}$/.test(s) &&
        new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s)
    );
  } catch {
    return false;
  }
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
    throw Error('材料備份格式無效');
  if (
    Object.keys(v.materials).length > 500 ||
    Object.keys(v.applications).length > 800
  )
    throw Error('材料或校系數量超過上限');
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
      throw Error('材料名稱或連結無效');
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
  let total = 0;
  for (const [app, items] of Object.entries(v.applications)) {
    if (
      !/^116:[a-z0-9-]{1,200}$/.test(app) ||
      !record(items) ||
      Object.keys(items).length > 100 ||
      (total += Object.keys(items).length) > 10000
    )
      throw Error('校系材料格式或數量無效');
    out.applications[app] = {};
    for (const [id, i] of Object.entries(items)) {
      if (
        !key(id) ||
        !record(i) ||
        i.id !== id ||
        !text(i.title, 120) ||
        !i.title.trim() ||
        !['todo', 'preparing', 'ready', 'submitted'].includes(i.status) ||
        !text(i.plannedDate, 10) ||
        !validDate(i.plannedDate) ||
        !text(i.note, 2000) ||
        !(
          i.materialId === null ||
          (typeof i.materialId === 'string' &&
            Object.hasOwn(out.materials, i.materialId))
        ) ||
        (i.category !== undefined && !Object.hasOwn(categories, i.category)) ||
        (i.updatedAt !== undefined &&
          (typeof i.updatedAt !== 'string' ||
            !Number.isFinite(Date.parse(i.updatedAt))))
      )
        throw Error('材料進度、日期或引用無效');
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
      out.applications[app][id] = {
        id,
        title: i.title,
        materialId: i.materialId,
        status: i.status,
        plannedDate: i.plannedDate,
        note: i.note,
        category: i.category ?? 'other',
        requirementId: i.requirementId ?? null,
        acknowledgedRequirement: ack,
        applicabilityOverride: i.applicabilityOverride ?? null,
        updatedAt: i.updatedAt ?? '1970-01-01T00:00:00.000Z',
      };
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
export function initializeRequirements(
  prep: Preparation,
  p: ProgramRequirements,
) {
  const out = structuredClone(prep);
  const items = (out.applications[applicationKey(p.programId)] ??= {});
  for (const r of p.requirements) {
    const id = `requirement:${r.id}`;
    if (!items[id])
      items[id] = {
        id,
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
      };
  }
  return out;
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
  const fmt = (d: Date) =>
      new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Taipei',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).format(d),
    today = fmt(now),
    end = new Date(`${today}T00:00:00+08:00`);
  end.setUTCDate(end.getUTCDate() + 6);
  const last = fmt(end);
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
