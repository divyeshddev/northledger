import { z } from 'zod';
import { pageQuery } from './business';
import { uuid } from './tenancy';

/**
 * Tasks and reminders (spec Part 17). Shared by the web forms, the /api/v1 handlers and the mobile app. The database repeats
 * every rule as a constraint (pgTAP 120-tasks).
 */
export const TASK_TYPES = [
  'general',
  'invoice_follow_up',
  'contract_renewal',
  'client_meeting',
  'gst_hst_deadline',
  'payroll_remittance',
  'corporate_filing',
  'insurance_renewal',
  'accountant_meeting',
  'document_request',
] as const;
export const TASK_PRIORITIES = ['low', 'normal', 'high'] as const;
export const TASK_STATUSES = ['open', 'in_progress', 'done', 'cancelled'] as const;

const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use the format YYYY-MM-DD.')
  .refine((v) => {
    const [y, m, d] = v.split('-').map(Number) as [number, number, number];
    const dt = new Date(Date.UTC(y, m - 1, d));
    return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
  }, 'That is not a real date.');

const optText = (what: string, max: number) =>
  z
    .string()
    .trim()
    .max(max, `The ${what} must be at most ${max} characters.`)
    .transform((v) => (v === '' ? null : v))
    .nullable();

const optDate = z
  .union([isoDate, z.literal('')])
  .transform((v) => (v === '' ? null : v))
  .nullable();

const taskShape = {
  title: z
    .string()
    .trim()
    .min(1, 'Enter a title for the task.')
    .max(200, 'The title must be at most 200 characters.'),
  description: optText('description', 4000),
  taskType: z.enum(TASK_TYPES),
  assignedTo: uuid.nullable(),
  dueDate: optDate,
  priority: z.enum(TASK_PRIORITIES),
  status: z.enum(TASK_STATUSES),
  clientId: uuid.nullable(),
  contractId: uuid.nullable(),
  remindDaysBefore: z.number().int().min(0).max(365).nullable(),
};

/** A reminder needs a due date to count back from. */
const reminderNeedsDueDate = (v: { dueDate?: string | null; remindDaysBefore?: number | null }) =>
  v.remindDaysBefore === undefined ||
  v.remindDaysBefore === null ||
  (v.dueDate !== undefined && v.dueDate !== null);

export const createTaskSchema = z
  .strictObject({
    title: taskShape.title,
    description: taskShape.description.optional(),
    taskType: taskShape.taskType.optional(),
    assignedTo: taskShape.assignedTo.optional(),
    dueDate: taskShape.dueDate.optional(),
    priority: taskShape.priority.optional(),
    status: taskShape.status.optional(),
    clientId: taskShape.clientId.optional(),
    contractId: taskShape.contractId.optional(),
    remindDaysBefore: taskShape.remindDaysBefore.optional(),
  })
  .refine(reminderNeedsDueDate, {
    message: 'Set a due date to get a reminder.',
    path: ['remindDaysBefore'],
  });

export const updateTaskSchema = z
  .object(taskShape)
  .partial()
  .strict()
  .refine((v) => Object.keys(v).length > 0, { message: 'Nothing to change.' })
  .refine(reminderNeedsDueDate, {
    message: 'Set a due date to get a reminder.',
    path: ['remindDaysBefore'],
  });

export const taskListQuery = pageQuery.extend({
  /** `active` = open and in progress. */
  status: z.enum([...TASK_STATUSES, 'active', 'all']).default('active'),
  assignedTo: uuid.optional(),
  clientId: uuid.optional(),
  contractId: uuid.optional(),
  from: isoDate.optional(),
  to: isoDate.optional(),
});

export type CreateTaskInput = z.infer<typeof createTaskSchema>;
export type UpdateTaskInput = z.infer<typeof updateTaskSchema>;
