import * as React from 'react';

export function PageHeader({
  eyebrow,
  title,
  lead,
}: {
  eyebrow?: string;
  title: string;
  lead?: React.ReactNode;
}) {
  return (
    <div className="flex max-w-3xl flex-col gap-4">
      {eyebrow ? <p className="t-table-head">{eyebrow}</p> : null}
      <h1 className="t-page-title md:text-[2.75rem] md:leading-[1.08]">{title}</h1>
      {lead ? <p className="t-lead text-muted-foreground">{lead}</p> : null}
    </div>
  );
}
