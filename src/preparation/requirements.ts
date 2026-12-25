import { signal } from '@preact/signals';
import { categories, type RequirementsFile, type Source } from './types';
import type { Program } from '../types';
import { expandBrochure, type BrochureFile } from './brochure';
import { readDeadline, validDate, validUrl } from './model';
export const requirements = signal<RequirementsFile | null>(null);
/** 要輸入驗證碼才能下載簡章的學校和下載網址 */
export const captcha = signal<Record<string, string>>({});
export const requirementsError = signal<Error | null>(null);
export const requirementsStatus = signal<'loading' | 'ready' | 'error'>(
  'loading',
);
const rec = (v: unknown): v is Record<string, any> =>
  !!v && typeof v === 'object' && !Array.isArray(v);
const str = (v: unknown, n = 6000): v is string =>
  typeof v === 'string' && v.length <= n;
function sources(v: unknown, review: string): Source[] {
  if (
    !Array.isArray(v) ||
    v.length > 20 ||
    v.length <
      (review === 'verified' || review === 'not-applicable'
        ? 1
        : review === 'conflict'
          ? 2
          : 0)
  )
    throw Error('要求來源數量無效');
  return v.map((s) => {
    if (
      !rec(s) ||
      !validUrl(s.url) ||
      !str(s.title, 300) ||
      !str(s.pageOrSection, 300) ||
      !str(s.quote, 1000) ||
      !str(s.checkedAt, 40) ||
      !Number.isFinite(Date.parse(s.checkedAt)) ||
      (s.publishedAt !== null &&
        (!str(s.publishedAt, 10) || !validDate(s.publishedAt)))
    )
      throw Error('要求來源格式無效');
    return {
      url: s.url,
      title: s.title,
      pageOrSection: s.pageOrSection,
      quote: s.quote,
      checkedAt: s.checkedAt,
      publishedAt: s.publishedAt,
    };
  });
}
export function validateRequirements(
  v: unknown,
  ids?: Set<string>,
): RequirementsFile {
  if (
    !rec(v) ||
    v.schemaVersion !== 1 ||
    v.academicYear !== 116 ||
    !str(v.dataVersion, 100) ||
    !str(v.updatedAt, 40) ||
    !Number.isFinite(Date.parse(v.updatedAt)) ||
    !rec(v.programs) ||
    Object.keys(v.programs).length > 2000
  )
    throw Error('要求資料版本無效');
  const programs: RequirementsFile['programs'] = {};
  for (const [key, p] of Object.entries(v.programs)) {
    if (
      !rec(p) ||
      p.academicYear !== 116 ||
      key !== `116:${p.programId}` ||
      !str(p.programId, 200) ||
      (ids && !ids.has(p.programId)) ||
      !str(p.school, 200) ||
      !str(p.deptDisplay, 300) ||
      !str(p.plan, 200) ||
      !['partial', 'complete'].includes(p.coverage) ||
      !rec(p.fields) ||
      !Array.isArray(p.requirements) ||
      p.requirements.length > 100 ||
      !Array.isArray(p.removedRequirementIds) ||
      p.removedRequirementIds.length > 100 ||
      !p.removedRequirementIds.every((x: unknown) => str(x, 120)) ||
      new Set(p.removedRequirementIds).size !== p.removedRequirementIds.length
    )
      throw Error(`要求校系無效：${key}`);
    const fields = {} as RequirementsFile['programs'][string]['fields'];
    for (const k of ['autobiography', 'portfolio', 'recommendation'] as const) {
      const f = p.fields[k];
      if (
        !rec(f) ||
        !['verified', 'pending', 'conflict', 'not-applicable'].includes(
          f.review,
        ) ||
        !(f.value === null || str(f.value))
      )
        throw Error('比較摘要無效');
      fields[k] = {
        value: f.value,
        review: f.review,
        sources: sources(f.sources, f.review),
      };
    }
    const seen = new Set<string>();
    const list = p.requirements.map((r: unknown) => {
      if (
        !rec(r) ||
        !str(r.id, 120) ||
        !r.id ||
        !str(r.title, 120) ||
        !r.title ||
        !str(r.revision, 120) ||
        !Object.hasOwn(categories, r.category) ||
        !['required', 'optional', 'conditional', 'unknown'].includes(
          r.applicability,
        ) ||
        !['verified', 'pending', 'conflict', 'not-applicable'].includes(
          r.review,
        ) ||
        !str(r.specification) ||
        seen.has(r.id) ||
        p.removedRequirementIds.includes(r.id)
      )
        throw Error('要求項目無效');
      seen.add(r.id);
      return {
        id: r.id,
        title: r.title,
        revision: r.revision,
        category: r.category,
        applicability: r.applicability,
        review: r.review,
        specification: r.specification,
        deadline: readDeadline(r.deadline),
        sources: sources(r.sources, r.review),
      };
    });
    programs[key] = {
      academicYear: 116,
      programId: p.programId,
      school: p.school,
      deptDisplay: p.deptDisplay,
      plan: p.plan,
      coverage: p.coverage,
      removedRequirementIds: [...p.removedRequirementIds],
      fields,
      requirements: list,
    };
  }
  return {
    schemaVersion: 1,
    academicYear: 116,
    dataVersion: v.dataVersion,
    updatedAt: v.updatedAt,
    programs,
  };
}
/** 人工逐項核對過的校系優先，其他用簡章整理的 */
export function mergeRequirements(
  reviewed: unknown,
  brochure: BrochureFile,
  programs: ReadonlyMap<string, Program>,
): RequirementsFile {
  const file = validateRequirements(reviewed);
  return validateRequirements({
    ...file,
    programs: { ...expandBrochure(brochure, programs), ...file.programs },
  });
}
async function read(name: string) {
  const r = await fetch(`${import.meta.env.BASE_URL}data/${name}`, {
    cache: 'no-cache',
  });
  if (!r.ok) throw Error(`要求資料 HTTP ${r.status}`);
  return r.json();
}
export async function loadRequirements(programs: ReadonlyMap<string, Program>) {
  requirementsStatus.value = 'loading';
  requirementsError.value = null;
  try {
    const [reviewed, brochure] = await Promise.all([
      read('requirements.json'),
      read('brochure.json'),
    ]);
    captcha.value = brochure.captcha ?? {};
    requirements.value = mergeRequirements(reviewed, brochure, programs);
    requirementsStatus.value = 'ready';
  } catch (error) {
    requirementsError.value = error instanceof Error
      ? error
      : new Error(String(error), { cause: error });
    requirements.value = null;
    requirementsStatus.value = 'error';
  }
}
