'use client';

import Link from 'next/link';
import type { onboardingProgress } from '@northledger/domain/business';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useApi } from '@/lib/use-api';
import { useCorporation } from '../use-corporation';

const STEP_FOR: Record<string, number> = {
  profile: 2,
  shareholders: 2,
  tax: 3,
  banks: 3,
  first_client: 4,
  first_contract: 4,
  opening_balances: 4,
};

/** "Finish setting up": real progress from the records and the steps the person skipped. Shown to Owners and Admins until nothing is open. */
export function SetupCard() {
  const corp = useCorporation();
  const api = useApi<ReturnType<typeof onboardingProgress>>(
    corp && corp.can('corporation.operational_settings') ? corp.path('/onboarding') : null,
  );
  const p = api.data;
  if (!corp || !p || p.complete) return null;
  const next = p.steps.find((s) => s.key === p.nextKey);
  return (
    <Card>
      <CardHeader>
        <CardTitle>Finish setting up</CardTitle>
        <CardDescription>
          {p.doneCount} of {p.total} setup items done. Items you skipped are not listed here; open
          Guided setup in the menu to return to them.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div
          role="progressbar"
          aria-label="Setup progress"
          aria-valuemin={0}
          aria-valuemax={p.total}
          aria-valuenow={p.doneCount}
          className="h-2 w-full overflow-hidden rounded-pill bg-muted"
        >
          <div
            className="h-full bg-foreground"
            style={{ width: `${(p.doneCount / p.total) * 100}%` }}
          />
        </div>
        <ul className="flex flex-col gap-1 text-sm">
          {p.steps
            .filter((s) => s.status !== 'done')
            .map((s) => (
              <li key={s.key} className="flex flex-wrap items-center justify-between gap-2">
                <span>
                  {s.title}
                  {s.status === 'skipped' ? (
                    <span className="text-muted-foreground"> (skipped)</span>
                  ) : null}
                </span>
                <Link
                  href={`/setup?step=${STEP_FOR[s.key]}`}
                  className="underline underline-offset-4"
                >
                  Open
                </Link>
              </li>
            ))}
        </ul>
        {next ? (
          <div>
            <Button asChild>
              <Link href={`/setup?step=${STEP_FOR[next.key]}`}>Continue setup</Link>
            </Button>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
