'use client';

import * as React from 'react';
import { Car, Plus } from 'lucide-react';
import { FormDialog } from '@/components/data/form-dialog';
import {
  AreaField,
  FormActions,
  FormError,
  SelectField,
  TextField,
  formValues,
} from '@/components/data/forms';
import { LoadState, PageIntro } from '@/components/data/state';
import { newId, todayIn } from '@/components/finance/status';
import { Money } from '@/components/financial/money';
import { Alert } from '@/components/ui/alert';
import { StatusBadge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { apiFetch } from '@/lib/api-fetch';
import { useAction, useApi } from '@/lib/use-api';
import { useCorporation } from '../use-corporation';

interface Vehicle {
  id: string;
  name: string;
  make: string | null;
  model: string | null;
  modelYear: number | null;
  ownership: string;
  ownerShareholderId: string | null;
  status: string;
}
interface Annual {
  vehicleId: string;
  year: number;
  totalKm: string;
  businessKm: string;
  personalKm: string;
  businessUsePercent: string;
}
interface Trip {
  id: string;
  vehicleId: string;
  logDate: string;
  startLocation: string | null;
  destination: string | null;
  purpose: string | null;
  odometerStart: string;
  odometerEnd: string;
  distanceKm: string;
  businessKm: string;
  reimbursementId: string | null;
}
const OWNERSHIP = [
  { value: 'personal', label: 'Personally owned (by a shareholder)' },
  { value: 'corporation', label: 'Owned by the corporation' },
  { value: 'leased', label: 'Leased' },
  { value: 'other', label: 'Other' },
];

export function MileageManager() {
  const corp = useCorporation();
  const vehicles = useApi<{ items: Vehicle[]; annual: Annual[] }>(
    corp ? corp.path('/vehicles') : null,
  );
  const trips = useApi<{ items: Trip[] }>(corp ? corp.path('/mileage') : null);
  const holders = useApi<{ items: { id: string; name: string; status: string }[] }>(
    corp ? corp.path('/shareholders') : null,
  );
  const [dialog, setDialog] = React.useState<'vehicle' | 'trip' | 'reimburse' | null>(null);
  const [ownership, setOwnership] = React.useState('personal');
  const [result, setResult] = React.useState<{
    amount: string;
    km: string;
    warning: string | null;
    notice: string;
  } | null>(null);
  const action = useAction();
  if (!corp) return null;
  const canWrite = corp.can('mileage.write');
  const vOptions = (vehicles.data?.items ?? [])
    .filter((v) => v.status === 'active')
    .map((v) => ({ value: v.id, label: v.name }));
  const name = (id: string) => vehicles.data?.items.find((v) => v.id === id)?.name ?? '';

  async function saveVehicle(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const v = formValues(e.currentTarget);
    const ok = await action.run(() =>
      apiFetch('POST', corp!.path('/vehicles'), {
        name: v.name,
        make: v.make ?? '',
        model: v.model ?? '',
        modelYear: v.modelYear ? Number(v.modelYear) : null,
        ownership: v.ownership,
        ownerShareholderId: v.ownerShareholderId ?? '',
        notes: v.notes ?? '',
      }),
    );
    if (ok) {
      setDialog(null);
      vehicles.reload();
    }
  }
  async function saveTrip(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const v = formValues(e.currentTarget);
    const ok = await action.run(() =>
      apiFetch('POST', corp!.path('/mileage'), {
        vehicleId: v.vehicleId,
        logDate: v.logDate,
        startLocation: v.startLocation ?? '',
        destination: v.destination ?? '',
        purpose: v.purpose ?? '',
        odometerStart: v.odometerStart,
        odometerEnd: v.odometerEnd,
        businessKm: v.businessKm,
        clientRequestId: newId(),
      }),
    );
    if (ok) {
      setDialog(null);
      trips.reload();
      vehicles.reload();
    }
  }
  async function reimburse(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const v = formValues(e.currentTarget);
    const res = await action.run(() =>
      apiFetch<{ amount: string; km: string; warning: string | null; notice: string }>(
        'POST',
        corp!.path('/mileage/reimburse'),
        {
          vehicleId: v.vehicleId,
          periodStart: v.periodStart,
          periodEnd: v.periodEnd,
          clientRequestId: newId(),
        },
      ),
    );
    if (res) {
      setResult(res);
      setDialog(null);
      trips.reload();
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <PageIntro
        title="Mileage"
        lead="Vehicles and the mileage log. For a vehicle a shareholder owns personally, a per-kilometre allowance can be recorded: it is calculated from the recorded rate and credited to their shareholder loan. It is an estimate: confirm it with your accountant."
        actions={
          canWrite ? (
            <>
              <Button
                variant="outline"
                onClick={() => {
                  action.reset();
                  setOwnership('personal');
                  setDialog('vehicle');
                }}
              >
                <Plus aria-hidden /> New vehicle
              </Button>
              <Button
                onClick={() => {
                  action.reset();
                  setDialog('trip');
                }}
              >
                <Plus aria-hidden /> Log a trip
              </Button>
              <Button
                variant="outline"
                onClick={() => {
                  action.reset();
                  setDialog('reimburse');
                }}
              >
                Reimburse kilometres
              </Button>
            </>
          ) : null
        }
      />
      {result ? (
        <Alert tone="info" role="status">
          Recorded an allowance of{' '}
          <strong>
            <Money value={result.amount} />
          </strong>{' '}
          for {result.km} km. {result.notice}
          {result.warning ? <span className="block font-medium">{result.warning}</span> : null}
        </Alert>
      ) : null}
      <LoadState
        loading={vehicles.loading}
        error={vehicles.error}
        hasData={!!vehicles.data}
        onRetry={vehicles.reload}
      >
        {vehicles.data && vehicles.data.items.length === 0 ? (
          <EmptyState
            icon={<Car aria-hidden />}
            title="No vehicles yet"
            description="Add the vehicle you drive for business, then log trips with the odometer readings."
          />
        ) : vehicles.data ? (
          <Table label="Vehicles">
            <TableHeader>
              <TableRow>
                <TableHead>Vehicle</TableHead>
                <TableHead>Ownership</TableHead>
                <TableHead className="text-right">Total km</TableHead>
                <TableHead className="text-right">Business km</TableHead>
                <TableHead className="text-right">Business use</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {vehicles.data.items.map((v) => {
                const a = vehicles
                  .data!.annual.filter((x) => x.vehicleId === v.id)
                  .sort((p, q) => q.year - p.year)[0];
                return (
                  <TableRow key={v.id}>
                    <TableCell className="font-medium">
                      {v.name}{' '}
                      {v.status === 'archived' ? <StatusBadge>Archived</StatusBadge> : null}
                    </TableCell>
                    <TableCell>{OWNERSHIP.find((o) => o.value === v.ownership)?.label}</TableCell>
                    <TableCell className="num text-right">
                      {a ? `${a.totalKm} (${a.year})` : '—'}
                    </TableCell>
                    <TableCell className="num text-right">{a?.businessKm ?? '—'}</TableCell>
                    <TableCell className="num text-right">
                      {a ? `${a.businessUsePercent}%` : '—'}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        ) : null}
      </LoadState>
      <LoadState
        loading={trips.loading}
        error={trips.error}
        hasData={!!trips.data}
        onRetry={trips.reload}
      >
        {trips.data && trips.data.items.length > 0 ? (
          <Table label="Trips">
            <TableHeader>
              <TableRow>
                <TableHead>Date</TableHead>
                <TableHead>Vehicle</TableHead>
                <TableHead>Trip</TableHead>
                <TableHead className="text-right">Odometer</TableHead>
                <TableHead className="text-right">Distance</TableHead>
                <TableHead className="text-right">Business</TableHead>
                <TableHead>Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {trips.data.items.map((t) => (
                <TableRow key={t.id}>
                  <TableCell className="num">{t.logDate}</TableCell>
                  <TableCell>{name(t.vehicleId)}</TableCell>
                  <TableCell>
                    {[t.startLocation, t.destination].filter(Boolean).join(' to ') ||
                      t.purpose ||
                      ''}
                  </TableCell>
                  <TableCell className="num text-right">
                    {t.odometerStart} to {t.odometerEnd}
                  </TableCell>
                  <TableCell className="num text-right">{t.distanceKm}</TableCell>
                  <TableCell className="num text-right">{t.businessKm}</TableCell>
                  <TableCell>
                    {t.reimbursementId ? (
                      <StatusBadge tone="positive">Reimbursed</StatusBadge>
                    ) : null}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        ) : null}
      </LoadState>

      <FormDialog
        open={dialog === 'vehicle'}
        onOpenChange={(o) => !o && setDialog(null)}
        title="New vehicle"
      >
        <form onSubmit={saveVehicle} className="flex flex-col gap-4">
          <FormError message={action.error} />
          <TextField name="name" label="Name *" required />
          <div className="grid gap-4 sm:grid-cols-3">
            <TextField name="make" label="Make" />
            <TextField name="model" label="Model" />
            <TextField name="modelYear" label="Year" inputMode="numeric" />
          </div>
          <SelectField
            name="ownership"
            label="Ownership *"
            required
            options={OWNERSHIP}
            value={ownership}
            onChange={(e) => setOwnership(e.target.value)}
          />
          {ownership === 'personal' ? (
            <SelectField
              name="ownerShareholderId"
              label="Owner *"
              required
              placeholder="Choose a shareholder"
              options={(holders.data?.items ?? [])
                .filter((h) => h.status === 'active')
                .map((h) => ({ value: h.id, label: h.name }))}
            />
          ) : null}
          <AreaField name="notes" label="Notes" />
          <FormActions
            busy={action.busy}
            submitLabel="Save vehicle"
            onCancel={() => setDialog(null)}
          />
        </form>
      </FormDialog>
      <FormDialog
        open={dialog === 'trip'}
        onOpenChange={(o) => !o && setDialog(null)}
        title="Log a trip"
        description="The odometer readings must run forward and not overlap another trip."
      >
        <form onSubmit={saveTrip} className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <FormError message={action.error} />
          </div>
          <SelectField
            name="vehicleId"
            label="Vehicle *"
            required
            placeholder="Choose a vehicle"
            options={vOptions}
          />
          <TextField
            name="logDate"
            label="Date *"
            type="date"
            required
            defaultValue={todayIn(corp.timezone)}
          />
          <TextField name="startLocation" label="From" />
          <TextField name="destination" label="To" />
          <TextField name="odometerStart" label="Odometer start *" required inputMode="decimal" />
          <TextField name="odometerEnd" label="Odometer end *" required inputMode="decimal" />
          <TextField
            name="businessKm"
            label="Business kilometres *"
            required
            inputMode="decimal"
            hint="Distance is calculated from the odometer."
          />
          <TextField name="purpose" label="Business purpose" />
          <div className="sm:col-span-2">
            <FormActions
              busy={action.busy}
              submitLabel="Save trip"
              onCancel={() => setDialog(null)}
            />
          </div>
        </form>
      </FormDialog>
      <FormDialog
        open={dialog === 'reimburse'}
        onOpenChange={(o) => !o && setDialog(null)}
        title="Reimburse kilometres"
        description="Every unreimbursed business trip of a personally owned vehicle in the period is paid at the recorded rate, credited to the owner's shareholder loan."
      >
        <form onSubmit={reimburse} className="flex flex-col gap-4">
          <FormError message={action.error} />
          <SelectField
            name="vehicleId"
            label="Vehicle *"
            required
            placeholder="Choose a vehicle"
            options={(vehicles.data?.items ?? [])
              .filter((v) => v.status === 'active' && v.ownership === 'personal')
              .map((v) => ({ value: v.id, label: v.name }))}
          />
          <TextField
            name="periodStart"
            label="From *"
            type="date"
            required
            defaultValue={`${todayIn(corp.timezone).slice(0, 4)}-01-01`}
          />
          <TextField
            name="periodEnd"
            label="To *"
            type="date"
            required
            defaultValue={todayIn(corp.timezone)}
          />
          <FormActions
            busy={action.busy}
            submitLabel="Record allowance"
            onCancel={() => setDialog(null)}
          />
        </form>
      </FormDialog>
    </div>
  );
}
