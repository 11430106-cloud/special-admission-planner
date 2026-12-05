import {isCalendarDate} from '../lib/dates';
import type { CalEvent } from './events';

const esc = (s: string) =>
  s
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r\n|\r|\n/g, '\\n');

/** RFC 5545：每行最多 75 octets，續行以空白開頭 */
export function fold(line: string): string {
  const enc = new TextEncoder();
  const out: string[] = [];
  let cur = '';
  let bytes = 0;
  for (const ch of line) {
    const b = enc.encode(ch).length;
    const limit = out.length === 0 ? 75 : 74;
    if (bytes + b > limit) {
      out.push(cur);
      cur = '';
      bytes = 0;
    }
    cur += ch;
    bytes += b;
  }
  out.push(cur);
  return out.join('\r\n ');
}

const d = (iso: string) => iso.replace(/-/g, '');

export function buildIcs(events: CalEvent[], now = new Date()): string {
  const stamp = now.toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//special-admission-planner//ZH-TW',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'X-WR-CALNAME:特殊選才申請規劃 116',
    'X-WR-TIMEZONE:Asia/Taipei',
  ];
  for (const e of events) {
    if (
      !isCalendarDate(e.start) ||
      !isCalendarDate(e.endExclusive) ||
      e.endExclusive <= e.start ||
      e.reminderDays.some((n) => !Number.isInteger(n) || n < 0 || n > 365)
    )
      throw Error('日曆日期或提醒無效');
    lines.push(
      'BEGIN:VEVENT',
      `UID:${encodeURIComponent(e.pid)}-${encodeURIComponent(e.phase)}@special-admission-planner-116`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${d(e.start)}`,
      `DTEND;VALUE=DATE:${d(e.endExclusive)}`,
      `SUMMARY:${esc(e.summary)}`,
      `DESCRIPTION:${esc(e.description)}`,
      'TRANSP:TRANSPARENT',
    );
    for (const n of e.reminderDays) {
      lines.push(
        'BEGIN:VALARM',
        'ACTION:DISPLAY',
        `DESCRIPTION:${esc(e.summary)}`,
        `TRIGGER:-P${n}D`,
        'END:VALARM',
      );
    }
    lines.push('END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return lines.map(fold).join('\r\n') + '\r\n';
}

export function downloadIcs(events: CalEvent[]) {
  const blob = new Blob([buildIcs(events)], {
    type: 'text/calendar;charset=utf-8',
  });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  const t = new Date();
  a.download = `特殊選才時程-${t.getFullYear()}${String(t.getMonth() + 1).padStart(2, '0')}${String(t.getDate()).padStart(2, '0')}.ics`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
