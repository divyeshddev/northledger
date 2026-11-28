import { describe, expect, it } from 'vitest';
import { createTaskSchema, taskListQuery, updateTaskSchema } from './tasks';

describe('task schemas', () => {
  it('accepts a minimal task and clears blank optional text', () => {
    const r = createTaskSchema.parse({ title: '  Chase invoice 12  ', description: '' });
    expect(r.title).toBe('Chase invoice 12');
    expect(r.description).toBeNull();
  });
  it('rejects a reminder without a due date, an unknown type and unknown keys', () => {
    expect(createTaskSchema.safeParse({ title: 'x', remindDaysBefore: 3 }).success).toBe(false);
    expect(
      createTaskSchema.safeParse({ title: 'x', dueDate: '2026-12-01', remindDaysBefore: 3 })
        .success,
    ).toBe(true);
    expect(createTaskSchema.safeParse({ title: 'x', taskType: 'nope' }).success).toBe(false);
    expect(createTaskSchema.safeParse({ title: 'x', source: 'system' }).success).toBe(false);
    expect(createTaskSchema.safeParse({ title: 'x', status: 'archived' }).success).toBe(false);
  });
  it('rejects impossible dates and out-of-range reminders', () => {
    expect(createTaskSchema.safeParse({ title: 'x', dueDate: '2026-02-30' }).success).toBe(false);
    expect(
      createTaskSchema.safeParse({ title: 'x', dueDate: '2026-12-01', remindDaysBefore: 400 })
        .success,
    ).toBe(false);
  });
  it('an update must change something and cannot set a reminder without a date', () => {
    expect(updateTaskSchema.safeParse({}).success).toBe(false);
    expect(updateTaskSchema.safeParse({ status: 'done' }).success).toBe(true);
    expect(updateTaskSchema.safeParse({ remindDaysBefore: 2, dueDate: null }).success).toBe(false);
  });
  it('the list query defaults to active tasks', () => {
    expect(taskListQuery.parse({}).status).toBe('active');
    expect(taskListQuery.safeParse({ status: 'bogus' }).success).toBe(false);
  });
});
