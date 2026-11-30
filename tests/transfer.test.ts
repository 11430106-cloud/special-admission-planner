import { describe, expect, it } from 'vitest';
import { defaultSettings, deserialize, serialize } from '../src/state/persist';
import { parseTransfer, serializeTransfer } from '../src/state/transfer';

describe('設定連結格式與舊版相容', () => {
  it('完整備份往返，保留含百分比及小數點的日曆 ID', () => {
    const settings = defaultSettings();
    settings.watchlist = ['abc123-2'];
    settings.todo = { 'abc123-2': 14 };
    settings.calendarId = 'user%name@group.calendar.google.com';
    const personal = { portfolio: { 'abc123-2': ['https://example.com/work?q=1#s=page'] }, feeOverrides: { 'abc123-2': 850 } };
    const backup = serializeTransfer(settings, personal);
    expect(parseTransfer(backup)).toEqual({ settings, personal });
    expect(parseTransfer(`https://example.com/#s=${encodeURIComponent(backup)}`)).toEqual({ settings, personal });
    expect(deserialize(serialize(settings)).todo).toEqual(settings.todo);
  });

  it('舊版連結與整段經過編碼的設定都保留日曆 ID', () => {
    const settings = defaultSettings();
    settings.calendarId = 'user%name@group.calendar.google.com';
    const raw = serialize(settings);
    expect(parseTransfer(`https://example.com/#s=${raw}`).settings).toEqual(settings);
    expect(parseTransfer(encodeURIComponent(raw)).settings).toEqual(settings);
    expect(parseTransfer(raw).personal).toBeUndefined();
  });

  it.each(['', 'garbage', '%broken', 'https://example.com/', 't:l.b:garbage', 'q:abc-99', 'g:broken%ZZ'])('拒絕無效設定 %s', (raw) => {
    expect(() => parseTransfer(raw)).toThrow();
  });

  it.each([
    { version: 2 },
    { portfolio: ['https://example.com/'] },
    { portfolio: { abc: ['javascript:alert(1)'] } },
    { portfolio: { abc: Array(6).fill('https://example.com/') } },
    { feeOverrides: { abc: -1 } },
    { feeOverrides: { abc: '850' } },
    { feeOverrides: { abc: 1.5 } },
  ])('整份拒絕內容不完整或格式錯誤的備份', (change) => {
    const backup = { version: 1, settings: serialize(defaultSettings()), portfolio: {}, feeOverrides: {}, ...change };
    expect(() => parseTransfer(JSON.stringify(backup))).toThrow();
  });
});
