export const calendarDay = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' });

export function calendarMonth(day: string) {
  return new Date(day.slice(0, 7) + '-01T12:00:00Z');
}

export function calendarDateAt(year: number, month: number, day = 1) {
  const date = new Date('2000-01-01T12:00:00Z');
  date.setUTCFullYear(year, month, day);
  return date;
}
