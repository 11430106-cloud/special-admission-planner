import { describe, expect, it } from 'vitest';
import { canMoveTo, normalizeUrl } from '../src/lib/todo';

describe('待辦進度', () => {
  it('往前一次一格，往回可跳多格', () => {
    expect(canMoveTo(0, 1)).toBe(true);
    expect(canMoveTo(0, 2)).toBe(false);
    expect(canMoveTo(2, 3)).toBe(true);
    expect(canMoveTo(2, 4)).toBe(false);
    expect(canMoveTo(4, 0)).toBe(true);
    expect(canMoveTo(4, 1)).toBe(true);
    expect(canMoveTo(3, 3)).toBe(false);
    expect(canMoveTo(4, 5)).toBe(false);
  });

  it('備審連結只接受 http(s)，沒寫協定時補 https', () => {
    expect(normalizeUrl(' drive.google.com/file/d/abc ')).toBe('https://drive.google.com/file/d/abc');
    expect(normalizeUrl('http://a.tw/x')).toBe('http://a.tw/x');
    expect(normalizeUrl('javascript:alert(1)')).toBeNull();
    expect(normalizeUrl('')).toBeNull();
  });
});
