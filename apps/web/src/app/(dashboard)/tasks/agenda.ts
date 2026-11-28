/** Agenda grouping, by the corporation's day (pure, so it is unit-tested). */
export interface AgendaTask {
  id: string;
  dueDate: string | null;
  status: string;
}
export type AgendaGroupKey = 'overdue' | 'today' | 'week' | 'later' | 'none';
export const AGENDA_LABELS: Record<AgendaGroupKey, string> = {
  overdue: 'Overdue',
  today: 'Today',
  week: 'Next 7 days',
  later: 'Later',
  none: 'No due date',
};
const ORDER: AgendaGroupKey[] = ['overdue', 'today', 'week', 'later', 'none'];

function addDays(iso: string, days: number): string {
  const [y, m, d] = iso.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

export function agendaGroupOf(dueDate: string | null, today: string): AgendaGroupKey {
  if (dueDate === null) return 'none';
  if (dueDate < today) return 'overdue';
  if (dueDate === today) return 'today';
  return dueDate <= addDays(today, 7) ? 'week' : 'later';
}

export function groupAgenda<T extends AgendaTask>(
  tasks: readonly T[],
  today: string,
): { key: AgendaGroupKey; label: string; tasks: T[] }[] {
  return ORDER.map((key) => ({
    key,
    label: AGENDA_LABELS[key],
    tasks: tasks.filter((t) => agendaGroupOf(t.dueDate, today) === key),
  })).filter((g) => g.tasks.length > 0);
}
