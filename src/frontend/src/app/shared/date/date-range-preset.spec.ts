import { describe, expect, it } from 'vitest';
import { DateRangePreset, resolveDateRangePreset } from './date-range-preset';

describe('report periods in Vietnam', () => {
  const marchFirst = new Date('2024-02-29T17:00:00Z');
  const cases: [DateRangePreset, string, string][] = [
    ['today', '2024-03-01', '2024-03-01'],
    ['last-7-days', '2024-02-24', '2024-03-01'],
    ['last-30-days', '2024-02-01', '2024-03-01'],
    ['this-week', '2024-02-26', '2024-03-03'],
    ['this-month', '2024-03-01', '2024-03-31'],
    ['year-to-date', '2024-01-01', '2024-03-01'],
    ['this-year', '2024-01-01', '2024-12-31'],
    ['last-week', '2024-02-19', '2024-02-25'],
    ['last-month', '2024-02-01', '2024-02-29'],
    ['last-year', '2023-01-01', '2023-12-31'],
    ['quarter-1', '2024-01-01', '2024-03-31'],
    ['quarter-2', '2024-04-01', '2024-06-30'],
    ['quarter-3', '2024-07-01', '2024-09-30'],
    ['quarter-4', '2024-10-01', '2024-12-31'],
    ['month-1', '2024-01-01', '2024-01-31'],
    ['month-2', '2024-02-01', '2024-02-29'],
    ['month-3', '2024-03-01', '2024-03-31'],
    ['month-4', '2024-04-01', '2024-04-30'],
    ['month-5', '2024-05-01', '2024-05-31'],
    ['month-6', '2024-06-01', '2024-06-30'],
    ['month-7', '2024-07-01', '2024-07-31'],
    ['month-8', '2024-08-01', '2024-08-31'],
    ['month-9', '2024-09-01', '2024-09-30'],
    ['month-10', '2024-10-01', '2024-10-31'],
    ['month-11', '2024-11-01', '2024-11-30'],
    ['month-12', '2024-12-01', '2024-12-31'],
  ];

  it.each(cases)('resolves %s', (preset, start, end) => {
    expect(resolveDateRangePreset(preset, marchFirst)).toEqual({ start, end });
  });

  it('keeps the previous day until 00:00 in Vietnam', () => {
    expect(resolveDateRangePreset('today', new Date('2024-02-29T16:59:59.999Z'))).toEqual({
      start: '2024-02-29',
      end: '2024-02-29',
    });
  });

  it('handles completed periods at New Year and February in a common year', () => {
    const newYear = new Date('2025-01-01T03:00:00Z');
    expect(resolveDateRangePreset('this-week', newYear)).toEqual({
      start: '2024-12-30',
      end: '2025-01-05',
    });
    expect(resolveDateRangePreset('last-month', newYear)).toEqual({
      start: '2024-12-01',
      end: '2024-12-31',
    });
    expect(resolveDateRangePreset('month-2', newYear).end).toBe('2025-02-28');
  });
});
