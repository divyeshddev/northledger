'use client';

import * as React from 'react';
import { DayPicker } from 'react-day-picker';
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react';
import { fromYMD, isValidIsoDate, toYMD, type IsoDate } from '@northledger/domain/dates';
import { Popover, PopoverContent, PopoverTrigger } from './popover';
import { Input } from './input';
import { cn } from '@/lib/utils';

interface DatePickerProps {
  id?: string;
  /** "YYYY-MM-DD" or "" . A date-only value: no time, no timezone. */
  value: string;
  onValueChange: (value: string) => void;
  disabled?: boolean;
  'aria-invalid'?: boolean;
  'aria-describedby'?: string;
  className?: string;
}

/** Calendar display needs a Date object; we build it in local time from Y/M/D and read Y/M/D back, so no timezone shift can occur. */
function toCalendarDate(iso: IsoDate): Date {
  const { year, month, day } = toYMD(iso);
  return new Date(year, month - 1, day);
}
function fromCalendarDate(d: Date): IsoDate {
  return fromYMD({ year: d.getFullYear(), month: d.getMonth() + 1, day: d.getDate() });
}

/**
 * A typed YYYY-MM-DD field with a calendar popover. The value is always a date-only string validated by
 * the domain `isValidIsoDate`. Typing an impossible date (e.g. 2025-02-30) leaves the field marked invalid.
 */
export function DatePicker({
  id,
  value,
  onValueChange,
  disabled,
  className,
  ...aria
}: DatePickerProps) {
  const [open, setOpen] = React.useState(false);
  const selected = isValidIsoDate(value) ? toCalendarDate(value) : undefined;

  return (
    <div className={cn('flex gap-2', className)}>
      <Input
        id={id}
        value={value}
        onChange={(e) => onValueChange(e.target.value.trim())}
        placeholder="YYYY-MM-DD"
        inputMode="numeric"
        autoComplete="off"
        disabled={disabled}
        aria-invalid={aria['aria-invalid'] || (value !== '' && !isValidIsoDate(value)) || undefined}
        aria-describedby={aria['aria-describedby']}
        className="num"
      />
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button
            type="button"
            disabled={disabled}
            aria-label="Choose date from calendar"
            className="inline-flex size-10 shrink-0 items-center justify-center rounded-md border border-input bg-card text-foreground hover:bg-muted disabled:opacity-50 pointer-coarse:size-11"
          >
            <CalendarDays aria-hidden className="size-4" />
          </button>
        </PopoverTrigger>
        <PopoverContent>
          <DayPicker
            mode="single"
            selected={selected}
            defaultMonth={selected}
            onSelect={(d) => {
              if (d) {
                onValueChange(fromCalendarDate(d));
                setOpen(false);
              }
            }}
            weekStartsOn={0}
            labels={{
              // Keep the visible day number as its own word in the accessible name (WCAG 2.5.3): "Saturday, February 1, 2025".
              labelDayButton: (date, modifiers) =>
                `${date.toLocaleDateString('en-CA', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}${modifiers.today ? ', today' : ''}`,
            }}
            components={{
              Chevron: ({ orientation }) =>
                orientation === 'left' ? (
                  <ChevronLeft aria-hidden className="size-4" />
                ) : (
                  <ChevronRight aria-hidden className="size-4" />
                ),
            }}
            classNames={{
              root: 'text-sm',
              months: 'relative flex flex-col gap-3',
              month_caption: 'flex h-9 items-center justify-center',
              caption_label: 't-label',
              nav: 'absolute inset-x-0 top-0 flex items-center justify-between',
              button_previous:
                'inline-flex size-9 items-center justify-center rounded-md hover:bg-muted pointer-coarse:size-11',
              button_next:
                'inline-flex size-9 items-center justify-center rounded-md hover:bg-muted pointer-coarse:size-11',
              month_grid: 'w-full border-collapse',
              weekday: 't-meta size-9 text-center font-normal',
              day: 'size-9 p-0 text-center',
              day_button:
                'inline-flex size-9 items-center justify-center rounded-md hover:bg-muted pointer-coarse:size-11',
              selected:
                '[&>button]:bg-primary [&>button]:text-primary-foreground [&>button]:hover:bg-primary',
              today: '[&>button]:font-semibold [&>button]:underline [&>button]:underline-offset-4',
              outside: 'text-muted-foreground opacity-60',
              disabled: 'opacity-40',
            }}
          />
        </PopoverContent>
      </Popover>
    </div>
  );
}
