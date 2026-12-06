import ICAL from 'ical.js';
import { describe, it, expect, vi } from 'vitest';
import {
  ensureCalendar,
  syncWithApi,
  same,
  CALENDAR_NAME,
  type GEvent,
} from '../src/calendar/gcal';
import { buildIcs, fold } from '../src/calendar/ics';
import type { CalEvent } from '../src/calendar/events';
const event: CalEvent = {
  key: 'p:register',
  pid: 'p',
  phase: 'register',
  summary: '報名',
  description: '來源',
  start: '2026-12-05',
  endExclusive: '2026-12-06',
  reminderDays: [1],
};
const remote = (id = 'a'): GEvent => ({
  id,
  summary: event.summary,
  description: event.description,
  start: { date: event.start },
  end: { date: event.endExclusive },
  transparency: 'transparent',
  colorId: '9',
  reminders: {
    useDefault: false,
    overrides: [{ method: 'popup', minutes: 900 }],
  },
  extendedProperties: {
    private: { app: 'special-admission-planner', pid: 'p', phase: 'register' },
  },
});
describe('Google API mock CAL-01/02/03', () => {
  it('第二頁找到原日曆，不建新日曆', async () => {
    const request = vi.fn(async (_method: string, path: string) => {
      if (path.includes('pageToken=two'))
        return {
          items: [
            {
              id: 'found',
              summary: CALENDAR_NAME,
              description: 'special-admission-planner:116',
            },
          ],
        };
      if (path.startsWith('/users/me/calendarList'))
        return { items: [], nextPageToken: 'two' };
      throw Error('unexpected ' + path);
    });
    expect(await ensureCalendar(null, request as any)).toBe('found');
    expect(request).toHaveBeenCalledTimes(2);
  });
  it.each([403, 429, 500])('查找錯誤%s不POST', async (status) => {
    const request = vi.fn(async () => {
      throw Error(String(status));
    });
    await expect(ensureCalendar(null, request as any)).rejects.toThrow(
      String(status),
    );
    expect(request).toHaveBeenCalledTimes(1);
  });
  it('只改提醒會更新，變更後再次同步零更新', async () => {
    let saved = remote();
    saved.reminders = { useDefault: true };
    const request = vi.fn(async (method: string, path: string, body: any) => {
      if (path === '/calendars/known')
        return {
          summary: CALENDAR_NAME,
          description: 'special-admission-planner:116',
        };
      if (method === 'GET' && path.includes('/events?'))
        return { items: [saved] };
      if (method === 'PUT') {
        saved = { ...body, id: 'a' };
        return saved;
      }
      throw Error('unexpected ' + method + ' ' + path);
    });
    const first = await syncWithApi(
      [event],
      'known',
      undefined,
      request as any,
    );
    expect(first.updated).toBe(1);
    const second = await syncWithApi(
      [event],
      'known',
      undefined,
      request as any,
    );
    expect(second.updated).toBe(0);
    expect(same(saved, event)).toBe(true);
  });
  it('重複事件收斂，非本站標記事件不動', async () => {
    const removed: string[] = [];
    const request = vi.fn(async (method: string, path: string) => {
      if (path === '/calendars/known')
        return {
          summary: CALENDAR_NAME,
          description: 'special-admission-planner:116',
        };
      if (method === 'GET')
        return {
          items: [
            remote('b'),
            remote('a'),
            {
              ...remote('foreign'),
              extendedProperties: {
                private: { app: 'other', pid: 'p', phase: 'register' },
              },
            },
          ],
        };
      if (method === 'DELETE') {
        removed.push(path);
        return undefined;
      }
      if (method === 'PUT') return {};
      throw Error('unexpected');
    });
    const r = await syncWithApi([event], 'known', undefined, request as any,()=>true);
    expect(r.removed).toBe(1);
    expect(removed).toEqual(['/calendars/known/events/b']);
  });
});
describe('ICS CAL-05', () => {
  it('CR/LF及UID控制字元不產生新屬性', () => {
    const raw = buildIcs(
      [
        {
          ...event,
          pid: 'p\r\nATTACK:1',
          summary: 'A\rB\nC\r\nD',
          description: 'x,y;z\\',
        },
      ],
      new Date('2026-12-05T00:00:00Z'),
    );
    const unfolded = raw.replace(/\r\n /g, '');
    expect(unfolded).toContain('SUMMARY:A\\nB\\nC\\nD\r\n');
    expect(unfolded).not.toContain('\r\nATTACK:');
    expect(unfolded).toContain('p%0D%0AATTACK%3A1');
    expect(unfolded).toContain('DTEND;VALUE=DATE:20261206');
    expect(raw.match(/BEGIN:VALARM/g) || []).toHaveLength(1);
  });
  it('中文折行不超過75bytes，可完整還原', () => {
    const line = 'SUMMARY:' + '中文'.repeat(70);
    const folded = fold(line);
    expect(folded.replace(/\r\n /g, '')).toBe(line);
    for (const row of folded.split('\r\n'))
      expect(new TextEncoder().encode(row).length).toBeLessThanOrEqual(75);
  });
  it('拒絕倒置日期與非法提醒', () => {
    expect(() => buildIcs([{ ...event, endExclusive: event.start }])).toThrow();
    expect(() => buildIcs([{ ...event, reminderDays: [-1] }])).toThrow();
  });
});

it('獨立ICAL parser回讀中文、UID、全天日期及提醒', () => {
  const raw = buildIcs(
    [{ ...event, summary: '中文;作品,集', description: '第一行\n第二行' }],
    new Date('2026-12-05T00:00:00Z'),
  );
  const component = new ICAL.Component(ICAL.parse(raw));
  const vevent = component.getFirstSubcomponent('vevent')!;
  expect(vevent.getFirstPropertyValue('summary')).toBe('中文;作品,集');
  expect(vevent.getFirstPropertyValue('description')).toBe('第一行\n第二行');
  expect(String(vevent.getFirstPropertyValue('dtstart'))).toBe('2026-12-05');
  expect(vevent.getAllSubcomponents('valarm')).toHaveLength(1);
});
it('不存在的ICS日期與空日期均拒絕',()=>{for(const start of ['2026-02-30','2026-02-29',''])expect(()=>buildIcs([{...event,start,endExclusive:'2026-03-01'}])).toThrow();});
it('取消重複清理時不進行任何事件寫入',async()=>{const writes:string[]=[];const request=async(method:string,path:string)=>{if(path==='/calendars/known')return {summary:CALENDAR_NAME,description:'special-admission-planner:116'};if(method==='GET')return {items:[remote('a'),remote('b')]};writes.push(method);throw Error('unexpected write');};await expect(syncWithApi([event],'known',undefined,request as any,()=>false)).rejects.toThrow('已取消');expect(writes).toEqual([]);});
it('P05 已保存ID屬原版時，只讀該日曆後改用經核對新版日曆',async()=>{const request=vi.fn(async(_method:string,path:string)=>{if(path==='/calendars/original')return {summary:'特殊選才時程 116',description:'sag'};if(path.startsWith('/users/me/calendarList'))return {items:[{id:'new',summary:CALENDAR_NAME,description:'special-admission-planner:116'}]};throw Error('unexpected');});expect(await ensureCalendar('original',request as any)).toBe('new');expect(request.mock.calls.every(([method])=>method==='GET')).toBe(true);});
it('P06 同事件改期UID保持穩定，來源內容沒有私人資料',()=>{const a=buildIcs([event]),b=buildIcs([{...event,start:'2026-12-10',endExclusive:'2026-12-11'}]);expect(a.match(/UID:[^\r]+/)![0]).toBe(b.match(/UID:[^\r]+/)![0]);expect(b).toContain('DTSTART;VALUE=DATE:20261210');expect(a).not.toContain('@special-admission-gantt');});
