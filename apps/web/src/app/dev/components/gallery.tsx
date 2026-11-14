'use client';

import * as React from 'react';
import { Inbox } from 'lucide-react';
import { Alert } from '@/components/ui/alert';
import { StatusBadge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { DatePicker } from '@/components/ui/date-picker';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { EmptyState } from '@/components/ui/empty-state';
import { Field } from '@/components/ui/field';
import { Input, Textarea } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { toast } from '@/components/ui/toaster';
import { Money } from '@/components/financial/money';
import {
  MoneyInput,
  moneyInputMessages,
  type MoneyInputError,
} from '@/components/financial/money-input';
import { ThemeToggle } from '@/components/layout/theme';

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section
      className="flex flex-col gap-4 border-t border-border pt-6"
      aria-labelledby={`s-${title}`}
    >
      <h2 id={`s-${title}`} className="t-section">
        {title}
      </h2>
      {children}
    </section>
  );
}

export function Gallery() {
  const [amount, setAmount] = React.useState('');
  const [amountError, setAmountError] = React.useState<MoneyInputError | null>(null);
  const [date, setDate] = React.useState('2025-02-28');
  const [province, setProvince] = React.useState('on');

  return (
    <div className="mx-auto flex w-full max-w-[1100px] flex-col gap-12 px-4 py-10 md:px-8">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="t-page-title">Component gallery</h1>
          <p className="t-meta pt-1">
            Development only. Every figure below is a sample value used to test components, not
            data.
          </p>
        </div>
        <ThemeToggle />
      </header>

      <Section title="Typography">
        <p className="t-hero">Hero 44</p>
        <p className="t-page-title">Page title 32</p>
        <p className="t-section">Section heading 24</p>
        <p className="t-lead">Lead paragraph 18. The quick brown fox jumps over the lazy dog.</p>
        <p>
          Body 16. Tabular figures line up: <span className="num">1,111.11 / 8,888.88</span>
        </p>
        <p className="t-label">Label 14</p>
        <p className="t-table-head">Table heading</p>
        <p className="t-meta">Meta 12 — secondary information</p>
        <p className="t-metric">$1,234,567.89</p>
      </Section>

      <Section title="Buttons">
        <div className="flex flex-wrap items-center gap-3">
          <Button>Primary</Button>
          <Button variant="secondary">Secondary</Button>
          <Button variant="outline">Outline</Button>
          <Button variant="ghost">Ghost</Button>
          <Button variant="destructive">Destructive</Button>
          <Button variant="link">Link</Button>
          <Button disabled>Disabled</Button>
          <Button size="sm">Small</Button>
          <Button size="lg">Large</Button>
        </div>
      </Section>

      <Section title="Form controls">
        <div className="grid gap-5 md:grid-cols-2">
          <Field id="g-name" label="Text input" hint="Helper text sits below the control.">
            {(c) => <Input {...c} placeholder="Placeholder" />}
          </Field>
          <Field id="g-err" label="Input with error" error="Enter a valid email address.">
            {(c) => <Input {...c} defaultValue="not-an-email" />}
          </Field>
          <Field id="g-dis" label="Disabled input">
            {(c) => <Input {...c} disabled defaultValue="Cannot edit" />}
          </Field>
          <Field id="g-sel" label="Select">
            {(c) => (
              <Select value={province} onValueChange={setProvince}>
                <SelectTrigger id={c.id} aria-describedby={c['aria-describedby']}>
                  <SelectValue placeholder="Province" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="on">Ontario</SelectItem>
                  <SelectItem value="bc">British Columbia</SelectItem>
                  <SelectItem value="qc">Québec</SelectItem>
                </SelectContent>
              </Select>
            )}
          </Field>
          <Field id="g-date" label="Date" hint="Date only, YYYY-MM-DD. No time zone involved.">
            {(c) => (
              <DatePicker
                id={c.id}
                value={date}
                onValueChange={setDate}
                aria-describedby={c['aria-describedby']}
              />
            )}
          </Field>
          <Field id="g-date-bad" label="Date (invalid)" error="2025-02-30 is not a real date.">
            {(c) => (
              <DatePicker
                id={c.id}
                value="2025-02-30"
                onValueChange={() => {}}
                aria-invalid
                aria-describedby={c['aria-describedby']}
              />
            )}
          </Field>
          <Field
            id="g-money"
            label="Money input"
            hint="Try 1,234.5 · $12 · (45) · 1.005"
            error={amountError ? moneyInputMessages[amountError] : undefined}
          >
            {(c) => (
              <MoneyInput
                {...c}
                value={amount}
                onValueChange={setAmount}
                onErrorChange={setAmountError}
              />
            )}
          </Field>
          <Field id="g-area" label="Textarea">
            {(c) => <Textarea {...c} />}
          </Field>
        </div>
        <p className="t-meta">
          Parsed value: <span className="num">{amount === '' ? '(empty)' : amount}</span>
        </p>
      </Section>

      <Section title="Money display">
        <Table>
          <TableCaption>Sample values for formatting checks.</TableCaption>
          <TableHeader>
            <TableRow>
              <TableHead>Case</TableHead>
              <TableHead numeric>Value</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            <TableRow>
              <TableCell>Zero</TableCell>
              <TableCell numeric>
                <Money value="0.00" />
              </TableCell>
            </TableRow>
            <TableRow>
              <TableCell>Typical</TableCell>
              <TableCell numeric>
                <Money value="1234.50" />
              </TableCell>
            </TableRow>
            <TableRow>
              <TableCell>Negative (minus, toned)</TableCell>
              <TableCell numeric>
                <Money value="-1234.50" tone="sign" />
              </TableCell>
            </TableRow>
            <TableRow>
              <TableCell>Negative (parentheses)</TableCell>
              <TableCell numeric>
                <Money value="-1234.50" negative="parentheses" />
              </TableCell>
            </TableRow>
            <TableRow>
              <TableCell>Large</TableCell>
              <TableCell numeric>
                <Money value="9007199254740993.01" />
              </TableCell>
            </TableRow>
            <TableRow>
              <TableCell>French (fr-CA)</TableCell>
              <TableCell numeric>
                <Money value="1234567.89" locale="fr-CA" />
              </TableCell>
            </TableRow>
            <TableRow>
              <TableCell>Invalid input is visible</TableCell>
              <TableCell numeric>
                <Money value="12.345" />
              </TableCell>
            </TableRow>
          </TableBody>
        </Table>
      </Section>

      <Section title="Tabs and cards">
        <Tabs defaultValue="one">
          <TabsList>
            <TabsTrigger value="one">Overview</TabsTrigger>
            <TabsTrigger value="two">Activity</TabsTrigger>
            <TabsTrigger value="three">Notes</TabsTrigger>
          </TabsList>
          <TabsContent value="one">
            <Card>
              <CardHeader>
                <CardTitle>Card title</CardTitle>
                <CardDescription>Cards use a hairline border, not a shadow.</CardDescription>
              </CardHeader>
              <CardContent>Content area.</CardContent>
            </Card>
          </TabsContent>
          <TabsContent value="two">Activity content.</TabsContent>
          <TabsContent value="three">Notes content.</TabsContent>
        </Tabs>
      </Section>

      <Section title="Status badges and alerts">
        <div className="flex flex-wrap gap-3">
          <StatusBadge>Draft</StatusBadge>
          <StatusBadge tone="positive">Paid</StatusBadge>
          <StatusBadge tone="warning">Review required</StatusBadge>
          <StatusBadge tone="negative">Overdue</StatusBadge>
          <StatusBadge tone="info">Planned</StatusBadge>
        </div>
        <div className="flex flex-col gap-3">
          <Alert tone="info" role="status">
            Information message.
          </Alert>
          <Alert tone="warning" role="status">
            Attention message.
          </Alert>
          <Alert tone="negative" role="alert">
            Error message.
          </Alert>
        </div>
      </Section>

      <Section title="Dialog and toast">
        <div className="flex flex-wrap gap-3">
          <Dialog>
            <DialogTrigger asChild>
              <Button variant="outline">Open dialog</Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Confirm this action</DialogTitle>
                <DialogDescription>
                  Dialogs state the exact consequence. Focus is trapped here and returns to the
                  button on close.
                </DialogDescription>
              </DialogHeader>
              <DialogFooter>
                <DialogClose asChild>
                  <Button variant="ghost">Cancel</Button>
                </DialogClose>
                <DialogClose asChild>
                  <Button>Confirm</Button>
                </DialogClose>
              </DialogFooter>
            </DialogContent>
          </Dialog>
          <Button
            variant="outline"
            onClick={() =>
              toast('Saved', {
                description: 'A sample toast. It is announced politely to screen readers.',
              })
            }
          >
            Show toast
          </Button>
        </div>
      </Section>

      <Section title="Loading and empty states">
        <div className="grid gap-4 md:grid-cols-2" aria-busy="true">
          <div className="flex flex-col gap-3">
            <Skeleton className="h-6 w-1/3" />
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
          </div>
          <EmptyState
            icon={<Inbox aria-hidden />}
            title="No items yet"
            description="Explains what belongs here and why it is empty. Offers one real action only when one exists."
          />
        </div>
      </Section>
    </div>
  );
}
