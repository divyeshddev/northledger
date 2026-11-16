'use client';

import { Alert } from '@/components/ui/alert';
import { useApi } from '@/lib/use-api';
import { useCorporation } from '../use-corporation';

interface Advisory {
  id: 'personal_services_business' | 'shareholder_loan';
  title: string;
  body: string;
  facts: string[];
}

/** Advisories from simple facts, worded as "discuss with your accountant" and never as a determination (spec 13.6). */
export function Advisories({ only }: { only?: Advisory['id'] }) {
  const corp = useCorporation();
  const data = useApi<{ items: Advisory[] }>(corp ? corp.path('/advisories') : null);
  const items = (data.data?.items ?? []).filter((a) => !only || a.id === only);
  if (items.length === 0) return null;
  return (
    <section aria-label="Things to discuss with your accountant" className="flex flex-col gap-3">
      {items.map((a) => (
        <Alert key={a.id} tone="info" role="status">
          <div>
            <p className="font-medium">{a.title}</p>
            <p className="mt-1">{a.body}</p>
            <ul className="mt-2 list-disc pl-5 text-muted-foreground">
              {a.facts.map((f) => (
                <li key={f}>{f}</li>
              ))}
            </ul>
          </div>
        </Alert>
      ))}
    </section>
  );
}
