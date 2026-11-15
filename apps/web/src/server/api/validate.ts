import type { z } from 'zod';
import { uuid } from '@northledger/validation';
import { problems } from './problem';

const MAX_BODY_BYTES = 64 * 1024;

export async function parseJson<S extends z.ZodType>(
  request: Request,
  schema: S,
): Promise<z.infer<S>> {
  const text = await request.text();
  if (text.length > MAX_BODY_BYTES) throw problems.invalid('The request is too large.');
  let raw: unknown;
  try {
    raw = text === '' ? {} : JSON.parse(text);
  } catch {
    throw problems.invalid('The request body is not valid JSON.');
  }
  return parseValue(raw, schema);
}

export function parseQuery<S extends z.ZodType>(request: Request, schema: S): z.infer<S> {
  const url = new URL(request.url);
  return parseValue(Object.fromEntries(url.searchParams.entries()), schema);
}

export function parseValue<S extends z.ZodType>(raw: unknown, schema: S): z.infer<S> {
  const result = schema.safeParse(raw);
  if (result.success) return result.data;
  const fields: Record<string, string> = {};
  for (const issue of result.error.issues) fields[issue.path.join('.') || '_'] ??= issue.message;
  throw problems.invalid(Object.values(fields)[0] ?? 'Some of the values are not allowed.', {
    fields,
  });
}

/** A UUID path parameter; anything else is a 404 (an id that cannot exist must not be distinguishable from one you cannot see). */
export function idParam(params: Record<string, string>, name: string): string {
  const parsed = uuid.safeParse(params[name]);
  if (!parsed.success) throw problems.notFound();
  return parsed.data;
}
