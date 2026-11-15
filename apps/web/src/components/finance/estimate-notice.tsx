'use client';

import { StatusBadge } from '@/components/ui/badge';
import type { EstimateInfo } from '@northledger/domain/tax';

/**
 * The transparency block every estimated figure carries (CLAUDE.md §7): what it is, which jurisdiction and tax year, the rule
 * versions behind it and whether a person has verified them, when it was calculated, the assumptions, and the plain statement
 * that it is an estimate that no CPA has validated. A screen shows this next to any figure that is not a recorded fact.
 */
export function EstimateNotice({
  estimate,
  label = 'Estimate',
  defaultOpen = false,
}: {
  estimate: EstimateInfo;
  label?: string;
  defaultOpen?: boolean;
}) {
  const unverified = estimate.ruleVersions.filter(
    (r) => r.verificationStatus !== 'verified',
  ).length;
  const calculated = estimate.calculatedAt.slice(0, 10);
  return (
    <section
      aria-label="About this estimate"
      className="rounded-md border border-border bg-card px-4 py-3 text-sm"
    >
      <div className="flex flex-wrap items-center gap-2">
        <StatusBadge tone="warning">{label}</StatusBadge>
        <span>
          {estimate.jurisdiction} · tax year {estimate.taxYear} · calculated {calculated}
        </span>
        <span className="text-muted-foreground">
          · {estimate.ruleVersions.length} rule{estimate.ruleVersions.length === 1 ? '' : 's'}
          {unverified > 0 ? `, ${unverified} not verified by a person` : ''} · not validated by a
          CPA
        </span>
      </div>
      <p className="mt-2">{estimate.statement}</p>
      <details className="mt-2" open={defaultOpen}>
        <summary className="cursor-pointer text-muted-foreground">Rules and assumptions</summary>
        <div className="mt-2 grid gap-3 md:grid-cols-2">
          <div>
            <h3 className="font-medium">Assumptions</h3>
            <ul className="mt-1 list-disc pl-5 text-muted-foreground">
              {estimate.assumptions.map((a) => (
                <li key={a}>{a}</li>
              ))}
            </ul>
          </div>
          <div>
            <h3 className="font-medium">Rule versions</h3>
            {estimate.ruleVersions.length === 0 ? (
              <p className="mt-1 text-muted-foreground">
                No versioned rule was needed for this figure.
              </p>
            ) : (
              <ul className="mt-1 list-disc pl-5 text-muted-foreground">
                {estimate.ruleVersions.map((r, i) => (
                  <li key={`${r.rule}-${i}`}>
                    {r.rule.replace(/_/g, ' ')} —{' '}
                    {r.verificationStatus === 'verified'
                      ? 'verified'
                      : r.verificationStatus === 'model_extracted'
                        ? 'read from the source by a tool, not yet checked by a person'
                        : 'unverified'}
                    {r.effectiveFrom ? ` · in force from ${r.effectiveFrom}` : ''}
                    {r.id ? ` · version ${r.id.slice(0, 8)}` : ''}
                    {r.verifiedAt ? ` · checked ${r.verifiedAt}` : ''}
                    {' · '}
                    <a
                      className="underline"
                      href={r.sourceUrl}
                      target="_blank"
                      rel="noreferrer noopener"
                    >
                      source
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </details>
    </section>
  );
}
