import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildPrograms,
  type BrochureFile,
  computeAliases,
  diffPrograms,
  parseSheetCsv,
  toFile,
} from './build';
import { fetchMoe, fetchWithRetry, type MoeRecord } from './moe';
import { isoUtc8 } from '../src/lib/dates';
import type { Meta, ProgramsFile } from '../src/types';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OUT_DIR = resolve(ROOT, 'public/data');
const PROGRAMS = resolve(OUT_DIR, 'programs.json');
const META = resolve(OUT_DIR, 'meta.json');
const BROCHURE = resolve(ROOT, 'data/brochure-exam.json');
const MOE_CACHE = resolve(ROOT, 'data/moe-cache.json');

const SHEET_ID = process.env.SHEET_ID || '1PXb2RoX7flnx85wMASmkSIuaDM67hLGgQRcNvSv98W4';
const SHEET_GID = process.env.SHEET_GID || '118750433';
const FORCE = process.env.FORCE === '1';
const CHANGELOG_DAYS = 30;

const readJson = <T>(p: string): T | null => (existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : null);
const writeJson = (p: string, v: unknown, indent = 1) => {
  mkdirSync(dirname(p), { recursive: true });
  writeFileSync(p, JSON.stringify(v, null, indent) + '\n');
};

async function main() {
  const now = isoUtc8();
  const url = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/export?format=csv&gid=${SHEET_GID}`;
  console.log('下載試算表', url);
  const csv = await (await fetchWithRetry(url)).text();
  const rows = parseSheetCsv(csv);
  console.log(`試算表 ${rows.length} 列`);

  let moe: MoeRecord[] | null = null;
  let moeFetchedAt: string | null = null;
  const prevMeta = readJson<Meta>(META);
  try {
    moe = await fetchMoe();
    moeFetchedAt = now;
    writeJson(MOE_CACHE, { fetchedAt: now, records: moe }, 0);
    console.log(`教育部特殊選才網站 ${moe.length} 筆`);
  } catch (e) {
    console.warn('教育部網站抓取失敗，改用快取：', (e as Error).message);
    const cache = readJson<{ fetchedAt: string; records: MoeRecord[] }>(MOE_CACHE);
    moe = cache?.records ?? null;
    moeFetchedAt = cache?.fetchedAt ?? prevMeta?.moeFetchedAt ?? null;
  }

  const brochure = readJson<BrochureFile>(BROCHURE) ?? {};
  const { programs, warnings, moeMatched, aliases } = buildPrograms(rows, moe, brochure);
  const used = new Set(programs.filter((p) => p.examSource).map((p) => `${p.school}|${p.dept}|${p.plan}`));
  for (const [school, b] of Object.entries(brochure))
    for (const k of Object.keys(b.depts)) if (!used.has(`${school}|${k}`)) console.warn(`簡章核對資料對不到校系：${school}|${k}`);
  console.log(`對應到教育部資料 ${moeMatched} 筆；警告 ${warnings.length} 筆`);
  if (warnings.length > rows.length * 0.05) {
    console.error(warnings.slice(0, 20));
    throw new Error(`無法解析的欄位過多（${warnings.length}），疑似試算表格式變更`);
  }

  const prev = readJson<ProgramsFile>(PROGRAMS);
  if (prev && !FORCE && programs.length < prev.programs.length * 0.8) {
    throw new Error(`列數由 ${prev.programs.length} 驟降為 ${programs.length}，中止（FORCE=1 可略過）`);
  }

  const file = toFile(programs);
  const changed = !prev || prev.contentHash !== file.contentHash;
  const cutoff = Date.now() - CHANGELOG_DAYS * 864e5;
  const changes = prev && changed ? diffPrograms(prev.programs, programs, now, aliases) : [];

  const meta: Meta = {
    checkedAt: now,
    changedAt: changed ? now : (prevMeta?.changedAt ?? now),
    rowCount: programs.length,
    moeCount: moe?.length ?? 0,
    moeFetchedAt,
    warnings,
    idAliases: {
      ...Object.fromEntries(
        Object.entries(prevMeta?.idAliases ?? {}).filter(([, v]) => programs.some((p) => p.id === v)),
      ),
      ...(prev ? computeAliases(prev.programs, programs) : {}),
      ...aliases,
    },
    changelog: [...changes, ...(prevMeta?.changelog ?? [])].filter((c) => Date.parse(c.at) >= cutoff).slice(0, 500),
  };

  if (changed) {
    // 每筆一行：檔案小、git diff 仍可逐筆閱讀
    const { programs: list, ...head } = file;
    const body = list.map((p) => '  ' + JSON.stringify(p)).join(',\n');
    const json = JSON.stringify(head).replace(/}$/, `,"programs":[\n${body}\n]}\n`);
    mkdirSync(OUT_DIR, { recursive: true });
    writeFileSync(PROGRAMS, json);
    console.log(`資料已更新（${changes.length} 筆異動）`);
  } else {
    console.log('資料無變更');
  }
  writeJson(META, meta);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
