import { calendarDateAt, calendarDay } from './calendar-date';

export type DateRangePreset =
  | 'today'
  | 'last-7-days'
  | 'last-30-days'
  | 'this-week'
  | 'this-month'
  | 'year-to-date'
  | 'this-year'
  | 'last-week'
  | 'last-month'
  | 'last-year'
  | `quarter-${number}`
  | `month-${number}`;

export function resolveDateRangePreset(preset: DateRangePreset, now = new Date()) {
  const today = calendarDay.format(now);
  const date = new Date(today + 'T12:00:00Z');
  const year = date.getUTCFullYear();
  const month = date.getUTCMonth();
  const day = date.getUTCDate();
  const mondayOffset = (date.getUTCDay() + 6) % 7;
  const iso = (y: number, m: number, d: number) => calendarDay.format(calendarDateAt(y, m, d));
  const offset = (days: number) => iso(year, month, day + days);
  const months = (first: number, count: number) => ({
    start: iso(year, first, 1),
    end: iso(year, first + count, 0),
  });

  switch (preset) {
    case 'today': return { start: today, end: today };
    case 'last-7-days': return { start: offset(-6), end: today };
    case 'last-30-days': return { start: offset(-29), end: today };
    case 'this-week': return { start: offset(-mondayOffset), end: offset(6 - mondayOffset) };
    case 'last-week': return { start: offset(-mondayOffset - 7), end: offset(-mondayOffset - 1) };
    case 'this-month': return months(month, 1);
    case 'last-month': return months(month - 1, 1);
    case 'year-to-date': return { start: iso(year, 0, 1), end: today };
    case 'this-year': return months(0, 12);
    case 'last-year': return months(-12, 12);
  }

  const index = Number(preset.split('-')[1]) - 1;
  return preset.startsWith('quarter-') ? months(index * 3, 3) : months(index, 1);
}
