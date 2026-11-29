'use client';

import { LoadState } from '@/components/data/state';
import { StatusBadge } from '@/components/ui/badge';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { useApi } from '@/lib/use-api';

interface JobRun {
  id: number;
  jobName: string;
  startedAt: string;
  finishedAt: string | null;
  ok: boolean | null;
  affected: number | null;
  error: string | null;
}

function outcome(r: JobRun) {
  if (r.ok === null) return <StatusBadge tone="warning">Running or interrupted</StatusBadge>;
  return r.ok ? (
    <StatusBadge tone="positive">OK</StatusBadge>
  ) : (
    <StatusBadge tone="negative">Failed</StatusBadge>
  );
}

export function JobRuns() {
  const api = useApi<{ items: JobRun[] }>('/admin/job-runs');
  const failed = (api.data?.items ?? []).filter((r) => r.ok === false);
  return (
    <LoadState loading={api.loading} error={api.error} hasData={!!api.data} onRetry={api.reload}>
      <div className="flex flex-col gap-3">
        <p role="status" className="text-sm">
          {failed.length === 0
            ? 'No failed runs in the last 50.'
            : `${failed.length} failed run${failed.length === 1 ? '' : 's'} in the last 50.`}
        </p>
        {(api.data?.items ?? []).length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No scheduled job has run yet. Runs appear here once the database scheduler is enabled.
          </p>
        ) : (
          <Table label="Scheduled job runs">
            <TableHeader>
              <TableRow>
                <TableHead>Job</TableHead>
                <TableHead>Started (UTC)</TableHead>
                <TableHead>Result</TableHead>
                <TableHead numeric>Rows affected</TableHead>
                <TableHead>Error</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {(api.data?.items ?? []).map((r) => (
                <TableRow key={r.id}>
                  <TableCell>{r.jobName}</TableCell>
                  <TableCell>{r.startedAt.slice(0, 16).replace('T', ' ')}</TableCell>
                  <TableCell>{outcome(r)}</TableCell>
                  <TableCell numeric>{r.affected ?? ''}</TableCell>
                  <TableCell>{r.error ?? ''}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </div>
    </LoadState>
  );
}
