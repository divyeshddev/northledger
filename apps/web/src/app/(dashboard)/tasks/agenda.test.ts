import { describe, expect, it } from 'vitest';
import { agendaGroupOf, groupAgenda } from './agenda';

describe('agenda grouping', () => {
  const today = '2026-12-30';
  it('puts dates into overdue, today, the next 7 days and later (across a year end)', () => {
    expect(agendaGroupOf('2026-12-29', today)).toBe('overdue');
    expect(agendaGroupOf('2026-12-30', today)).toBe('today');
    expect(agendaGroupOf('2027-01-06', today)).toBe('week');
    expect(agendaGroupOf('2027-01-07', today)).toBe('later');
    expect(agendaGroupOf(null, today)).toBe('none');
  });
  it('lists only groups that have tasks, in order', () => {
    const rows = [
      { id: 'a', dueDate: null, status: 'open' },
      { id: 'b', dueDate: '2026-12-01', status: 'open' },
      { id: 'c', dueDate: '2026-12-31', status: 'open' },
    ];
    expect(groupAgenda(rows, today).map((g) => g.key)).toEqual(['overdue', 'week', 'none']);
  });
});
