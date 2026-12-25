import { PGlite } from '@electric-sql/pglite';
import { readdirSync, readFileSync } from 'node:fs';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { emptyProfile, MAX_BYTES } from '../src/state/profile';

const A = '00000000-0000-4000-8000-00000000000a';
const B = '00000000-0000-4000-8000-00000000000b';
let db: PGlite;

// migration 用到、平常由 Supabase 提供的部分
const platform = `
  create role anon;
  create role authenticated;
  create role service_role bypassrls;
  create schema auth;
  create table auth.users (id uuid primary key);
  create function auth.uid() returns uuid language sql stable
    as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  grant usage on schema auth, public to anon, authenticated, service_role;
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
  create publication supabase_realtime;
`;

async function as(user: string | null) {
  await db.exec('reset role');
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [
    user ?? '',
  ]);
  await db.exec(`set role ${user ? 'authenticated' : 'anon'}`);
}
const profile = (fee: number) => ({
  ...emptyProfile(),
  feeOverrides: { '10ldb84': fee },
});
const save = async (data: unknown, expected: number) =>
  (
    await db.query<{ saved: boolean; profile: any; revision: number }>(
      'select * from public.save_profile($1, $2)',
      [JSON.stringify(data), expected],
    )
  ).rows[0];

beforeAll(async () => {
  db = new PGlite();
  await db.exec(platform);
  for (const f of readdirSync('supabase/migrations').sort())
    await db.exec(readFileSync(`supabase/migrations/${f}`, 'utf8'));
}, 60_000);
beforeEach(async () => {
  await db.exec('reset role; delete from auth.users;');
  await db.query('insert into auth.users values ($1), ($2)', [A, B]);
});
afterAll(() => db.close());

describe('save_profile', () => {
  it('第一次上傳後依版本遞增', async () => {
    await as(A);
    expect(await save(profile(1), 0)).toMatchObject({ saved: true, revision: 1 });
    expect(await save(profile(2), 1)).toMatchObject({ saved: true, revision: 2 });
  });

  it('版本不符時不寫入，回傳雲端最新內容', async () => {
    await as(A);
    await save(profile(1), 0);
    await save(profile(2), 1);
    for (const stale of [0, 1, 9]) {
      const r = await save(profile(3), stale);
      expect(r).toMatchObject({ saved: false, revision: 2 });
      expect(r.profile.feeOverrides).toEqual({ '10ldb84': 2 });
    }
  });

  it('雲端沒有資料但帶了版本時不寫入', async () => {
    await as(A);
    expect(await save(profile(1), 3)).toMatchObject({
      saved: false,
      profile: null,
      revision: 0,
    });
  });

  it('拒絕格式不符與超過 5 MiB 的內容', async () => {
    await as(A);
    await expect(save([], 0)).rejects.toThrow();
    await expect(save({ app: 'other', version: 3 }, 0)).rejects.toThrow();
    await expect(
      save({ ...profile(1), legacyBaseline: 'x'.repeat(MAX_BYTES) }, 0),
    ).rejects.toThrow();
  });

  it('change_log 留著可復原的前一版，每人最多 10 筆', async () => {
    await as(B);
    await save(profile(99), 0);
    await as(A);
    for (let i = 0; i < 13; i++) await save(profile(i), i);
    const { rows } = await db.query<any>(
      'select * from public.change_log order by id desc',
    );
    expect(rows).toHaveLength(10);
    expect(rows[0]).toMatchObject({ source: 'manual', before_revision: 12 });
    expect(rows[0].before_data.feeOverrides).toEqual({ '10ldb84': 11 });
    await as(B);
    expect(
      (await db.query('select * from public.change_log')).rows,
    ).toHaveLength(1);
  });
});

describe('權限', () => {
  it('只讀得到自己的資料', async () => {
    await as(A);
    await save(profile(1), 0);
    await as(B);
    expect((await db.query('select * from public.profiles')).rows).toEqual([]);
    expect((await db.query('select * from public.change_log')).rows).toEqual([]);
    expect(await save(profile(2), 1)).toMatchObject({ saved: false, revision: 0 });
  });

  it('登入後也不能繞過 save_profile 直接寫', async () => {
    await as(A);
    await save(profile(1), 0);
    for (const sql of [
      'update public.profiles set revision = 50',
      'delete from public.profiles',
      'delete from public.change_log',
      `insert into public.change_log (user_id, source, before_revision) values ('${A}', 'manual', 0)`,
    ])
      await expect(db.query(sql)).rejects.toThrow(/permission denied/);
  });

  it('未登入不能讀也不能存', async () => {
    await as(null);
    await expect(db.query('select * from public.profiles')).rejects.toThrow(
      /permission denied/,
    );
    await expect(save(profile(1), 0)).rejects.toThrow(/permission denied/);
  });

  it('刪除帳號時一併刪掉資料', async () => {
    await as(A);
    await save(profile(1), 0);
    await db.exec('reset role');
    await db.query('delete from auth.users where id = $1', [A]);
    expect((await db.query('select * from public.profiles')).rows).toEqual([]);
    expect((await db.query('select * from public.change_log')).rows).toEqual([]);
  });
});

describe('reserve_voice', () => {
  const reserve = async (user: string, cost = 0.5, day = 60) =>
    (
      await db.query<{ id: number | null; refused: string | null }>(
        "select * from public.reserve_voice($1, 'plan', $2, 3, $3)",
        [user, cost, day],
      )
    ).rows[0];

  it('整個網站每月加起來不超過上限，扣回實際花費後可以再用', async () => {
    await db.exec('set role service_role');
    for (let i = 0; i < 6; i++)
      expect((await reserve(i % 2 ? A : B)).refused).toBeNull();
    expect((await reserve(A, 0.01)).refused).toBe('month');
    await db.exec('update public.voice_usage set cost_usd = 0.001');
    expect((await reserve(A)).refused).toBeNull();
  });
  it('上個月的花費不算', async () => {
    await db.exec('set role service_role');
    await reserve(A, 3);
    expect((await reserve(A)).refused).toBe('month');
    await db.exec("update public.voice_usage set created_at = now() - interval '32 days'");
    expect((await reserve(A)).refused).toBeNull();
  });
  it('每人每天有次數上限，不影響別人', async () => {
    await db.exec('set role service_role');
    await reserve(A, 0, 1);
    expect((await reserve(A, 0, 1)).refused).toBe('day');
    expect((await reserve(B, 0, 1)).refused).toBeNull();
  });
  it('使用者碰不到用量和額度', async () => {
    await as(A);
    await expect(reserve(A)).rejects.toThrow(/permission denied/);
    await expect(db.query('select * from public.voice_usage')).rejects.toThrow(/permission denied/);
  });
});

describe('google_calendar', () => {
  it('只看得到自己連結的帳號，讀不到憑證，也不能改', async () => {
    await db.exec('set role service_role');
    await db.query("insert into public.google_calendar values ($1, 'a@example.com', 'ra'), ($2, 'b@example.com', 'rb')", [A, B]);
    await as(A);
    expect((await db.query('select email from public.google_calendar')).rows).toEqual([{ email: 'a@example.com' }]);
    for (const sql of [
      'select refresh_token from public.google_calendar',
      'select * from public.google_calendar',
      'delete from public.google_calendar',
      "update public.google_calendar set email = 'x'",
      `insert into public.google_calendar values ('${A}', 'x', 'y')`,
    ])
      await expect(db.query(sql)).rejects.toThrow(/permission denied/);
    await as(null);
    await expect(db.query('select email from public.google_calendar')).rejects.toThrow(/permission denied/);
  });
});
