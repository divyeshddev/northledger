import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import Home from '../app/(tabs)/index';
import Queue from '../app/(tabs)/queue';
import SignIn from '../app/sign-in';
import type { QueueItem } from '../src/queue/types';
import { auth, dashboard, queued, resetQueue, seedQueue, session } from './support';

jest.mock('../src/lib/queue-instance', () => ({ queue: require('./support').testQueue }));
jest.mock('../src/lib/session-store', () => ({ useSession: () => require('./support').session }));
jest.mock('../src/lib/session', () => ({ auth: require('./support').auth }));
jest.mock('../src/lib/use-dashboard', () => ({
  useDashboard: () => require('./support').dashboard,
}));
jest.mock('../src/lib/encrypted-store', () => ({
  encryptedStore: { wipe: jest.fn(async () => undefined) },
}));
jest.mock('expo-network', () => ({ addNetworkStateListener: () => ({ remove: () => undefined }) }));

const press = (name: string) => fireEvent.press(screen.getByRole('button', { name }));
const item = (id: string, status: QueueItem['status'], message?: string): QueueItem => ({
  id,
  corporationId: 'corp-1',
  work: {
    kind: 'time_entry',
    body: { contractId: 'k', date: '2026-11-02', quantity: '2', unit: 'hours', billable: true },
  },
  status,
  attempts: status === 'pending' ? 0 : 1,
  createdAt: '2026-11-28T10:00:00.000Z',
  done: {},
  ...(message ? { message } : {}),
});

beforeEach(() => {
  resetQueue();
  dashboard.data = null;
  dashboard.offline = false;
  jest.clearAllMocks();
});

describe('Sign in screen', () => {
  it('keeps the button off until both fields are filled, then signs in with the trimmed email', async () => {
    auth.auth.signInWithPassword.mockResolvedValue({ error: null });
    await render(<SignIn />);
    expect(screen.getByRole('button', { name: 'Sign in' }).props.accessibilityState.disabled).toBe(
      true,
    );
    await fireEvent.changeText(screen.getByLabelText('Email'), '  dana@example.com ');
    await fireEvent.changeText(screen.getByLabelText('Password'), 'correct horse');
    await press('Sign in');
    expect(auth.auth.signInWithPassword).toHaveBeenCalledWith({
      email: 'dana@example.com',
      password: 'correct horse',
    });
  });

  it('gives one message for every failure, without saying which part was wrong', async () => {
    auth.auth.signInWithPassword.mockResolvedValue({
      error: { message: 'Invalid login credentials' },
    });
    await render(<SignIn />);
    await fireEvent.changeText(screen.getByLabelText('Email'), 'dana@example.com');
    await fireEvent.changeText(screen.getByLabelText('Password'), 'wrong');
    await press('Sign in');
    expect(await screen.findByText(/did not work/)).toBeTruthy();
    expect(screen.queryByText(/Invalid login credentials/)).toBeNull();
  });
});

describe('Home screen', () => {
  it('shows the server-computed figures and says they are not a bank statement or a tax figure', async () => {
    dashboard.data = {
      revenue: '12000.00',
      expenses: '3000.00',
      netIncome: '9000.00',
      receivables: '500.00',
      overdueReceivables: '100.00',
      insights: [{ key: 'k', severity: 'info', message: 'Two invoices are overdue.' }],
    };
    await render(<Home />);
    expect(await screen.findByText('Revenue: $12000.00')).toBeTruthy();
    expect(screen.getByText('Net income: $9000.00')).toBeTruthy();
    expect(screen.getByText('Two invoices are overdue.')).toBeTruthy();
    expect(screen.getByText(/Not a bank statement, not a tax figure/)).toBeTruthy();
    expect(screen.getByText('Everything you captured has been sent.')).toBeTruthy();
  });

  it('shows no invented numbers while offline', async () => {
    dashboard.offline = true;
    await render(<Home />);
    expect(await screen.findByText('Connect to the internet to see your numbers.')).toBeTruthy();
    expect(screen.queryByText(/Revenue:/)).toBeNull();
  });

  it('counts waiting items and items that need attention', async () => {
    seedQueue([item('a', 'pending'), item('b', 'conflict', 'The period is locked.')]);
    await render(<Home />);
    expect(await screen.findByText('1 waiting to send, 1 need your attention.')).toBeTruthy();
  });

  it('signs out by clearing the queue, signing out and wiping local data', async () => {
    seedQueue([item('a', 'pending')]);
    await render(<Home />);
    await press('Sign out');
    await waitFor(() => expect(auth.auth.signOut).toHaveBeenCalled());
    expect(queued()).toHaveLength(0);
    expect(session.corporations).toHaveLength(2);
  });
});

describe('Queue screen ("To send")', () => {
  it('says so when nothing is waiting', async () => {
    await render(<Queue />);
    expect(await screen.findByText('Nothing is waiting.')).toBeTruthy();
  });

  it('shows pending, not accepted and needs-a-fix items, and offers Try again only when it can help', async () => {
    seedQueue([
      item('a', 'pending'),
      item('b', 'conflict', 'That period is locked.'),
      item('c', 'failed', 'The amount is not valid.'),
    ]);
    await render(<Queue />);
    expect(await screen.findByText(/waiting to send/)).toBeTruthy();
    expect(screen.getByText(/not accepted/)).toBeTruthy();
    expect(screen.getByText(/needs a fix/)).toBeTruthy();
    expect(screen.getByText('That period is locked.')).toBeTruthy();
    expect(screen.getAllByRole('button', { name: 'Try again' })).toHaveLength(2);
    expect(screen.getAllByRole('button', { name: 'Discard' })).toHaveLength(3);
  });

  it('discards an item only when the person chooses to', async () => {
    seedQueue([item('a', 'conflict', 'Locked.')]);
    await render(<Queue />);
    await screen.findByText(/not accepted/);
    expect(queued()).toHaveLength(1);
    await press('Discard');
    await waitFor(() => expect(queued()).toHaveLength(0));
  });
});
