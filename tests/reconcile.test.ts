import { describe, expect, it } from 'vitest';
import { emptyProfile, type Profile } from '../src/state/profile';
import { contentDigest, nextStep, type SyncBase } from '../src/state/reconcile';

const make = (fee?: number): Profile => ({
  ...emptyProfile(),
  feeOverrides: fee === undefined ? {} : { a: fee },
});
const remote = (p: Profile, revision = 1) => ({ profile: p, revision });
const base = (p: Profile, revision = 1, userId = 'u'): SyncBase => ({
  userId,
  revision,
  digest: contentDigest(p),
});

describe('第一次登入', () => {
  it.each([
    ['兩邊都沒有', make(), null, 'none'],
    ['只有本機有', make(1), null, 'push'],
    ['只有雲端有', make(), remote(make(1)), 'pull'],
    ['雲端是空的', make(1), remote(make()), 'push'],
    ['兩邊相同', make(1), remote(make(1), 7), 'none'],
    ['兩邊不同', make(1), remote(make(2)), 'conflict'],
  ])('%s', (_name, local, r, step) =>
    expect(nextStep('u', local, r, null)).toBe(step),
  );
});

describe('同步過之後', () => {
  it.each([
    ['只有本機改', make(2), remote(make(1), 1), 'push'],
    ['只有雲端改', make(1), remote(make(2), 2), 'pull'],
    ['兩邊都改', make(3), remote(make(2), 2), 'conflict'],
    ['兩邊改成一樣', make(2), remote(make(2), 2), 'none'],
    ['本機清空', make(), remote(make(1), 1), 'push'],
    ['雲端清空', make(1), remote(make(), 2), 'pull'],
  ])('%s', (_name, local, r, step) =>
    expect(nextStep('u', local, r, base(make(1)))).toBe(step),
  );
});

it('這台留著另一個帳號的紀錄時不會自動上傳', () => {
  const other = base(make(1), 1, 'someone-else');
  expect(nextStep('u', make(1), null, other)).toBe('conflict');
  expect(nextStep('u', make(1), remote(make(2)), other)).toBe('conflict');
  expect(nextStep('u', make(), remote(make(2)), other)).toBe('pull');
});

describe('內容摘要', () => {
  it('不受鍵的順序、版本、時間與裝置版面影響', () => {
    const a = { ...make(), feeOverrides: { a: 1, b: 2 } };
    const b = {
      ...make(),
      feeOverrides: { b: 2, a: 1 },
      revision: 9,
      updatedAt: '2020-01-01T00:00:00Z',
      settings: { ...make().settings, scale: 'month' as const, compact: true },
    };
    expect(contentDigest(a)).toBe(contentDigest(b));
  });
  it('連結與自訂報名費有變就不同', () => {
    expect(contentDigest(make(1))).not.toBe(contentDigest(make(2)));
    expect(
      contentDigest({ ...make(), portfolio: { a: ['https://example.com'] } }),
    ).not.toBe(contentDigest(make()));
  });
});
