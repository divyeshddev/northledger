'use client';

import * as React from 'react';
import { apiFetch, ApiRequestError } from './api-fetch';

export interface ApiState<T> {
  data: T | undefined;
  error: string | null;
  /** True until the first response for the CURRENT path arrives (stale data stays visible while a reload runs). */
  loading: boolean;
  reload: () => void;
}

/**
 * GET a /api/v1 path. Data is kept while a new path or a reload is in flight so lists do not flash empty; `loading` says a
 * response for the current request has not arrived yet. The effect only subscribes: state is set from the response callback.
 */
export function useApi<T>(path: string | null): ApiState<T> {
  const [version, setVersion] = React.useState(0);
  const [res, setRes] = React.useState<{ key: string; data?: T; error?: string } | null>(null);
  const key = `${path}#${version}`;
  React.useEffect(() => {
    if (!path) return;
    let cancelled = false;
    apiFetch<T>('GET', path)
      .then((data) => {
        if (!cancelled) setRes({ key, data });
      })
      .catch((e: unknown) => {
        if (!cancelled)
          setRes({
            key,
            error:
              e instanceof ApiRequestError ? e.message : 'Could not load this. Please try again.',
          });
      });
    return () => {
      cancelled = true;
    };
  }, [key, path]);
  const current = res?.key === key;
  return {
    data: res?.data,
    error: current ? (res?.error ?? null) : null,
    loading: path !== null && !current,
    reload: React.useCallback(() => setVersion((v) => v + 1), []),
  };
}

export interface ActionState {
  busy: boolean;
  error: string | null;
  fields: Record<string, string>;
  run: <R>(fn: () => Promise<R>) => Promise<R | undefined>;
  reset: () => void;
}

/** Runs a mutation, tracking busy, a plain-language error and field errors from the server. */
export function useAction(): ActionState {
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [fields, setFields] = React.useState<Record<string, string>>({});
  const run = React.useCallback(async <R>(fn: () => Promise<R>) => {
    setBusy(true);
    setError(null);
    setFields({});
    try {
      return await fn();
    } catch (e) {
      if (e instanceof ApiRequestError) {
        setError(e.message);
        setFields(e.fields);
      } else setError('Something went wrong. Please try again.');
      return undefined;
    } finally {
      setBusy(false);
    }
  }, []);
  const reset = React.useCallback(() => {
    setError(null);
    setFields({});
  }, []);
  return { busy, error, fields, run, reset };
}
