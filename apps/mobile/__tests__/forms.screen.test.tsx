import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { fireEvent, render, screen } from '@testing-library/react-native';
import Expense from '../app/(tabs)/expense';
import Time from '../app/(tabs)/time';
import Trip from '../app/(tabs)/trip';
import { queued, resetQueue } from './support';

jest.mock('../src/lib/queue-instance', () => ({ queue: require('./support').testQueue }));
jest.mock('../src/lib/session-store', () => ({ useSession: () => require('./support').session }));
jest.mock('../src/lib/refdata', () => ({ loadRefData: async () => require('./support').ref }));
jest.mock('expo-image-picker', () => ({
  requestCameraPermissionsAsync: jest.fn(),
  launchCameraAsync: jest.fn(),
  launchImageLibraryAsync: jest.fn(),
}));

const press = (name: string) => fireEvent.press(screen.getByRole('button', { name }));
const radio = async (name: string) => fireEvent.press(await screen.findByRole('radio', { name }));
const type = (label: string, text: string) =>
  fireEvent.changeText(screen.getByLabelText(label), text);

beforeEach(() => {
  resetQueue();
  jest.clearAllMocks();
});

describe('Add time screen', () => {
  it('queues a draft time entry for the chosen contract', async () => {
    await render(<Time />);
    await radio('Acme hourly');
    await type('Hours', '7.5');
    await press('Save');
    expect(await screen.findByText(/Saved\. It will send/)).toBeTruthy();
    expect(queued()).toHaveLength(1);
    expect(queued()[0]).toMatchObject({
      corporationId: 'corp-1',
      status: 'pending',
      work: {
        kind: 'time_entry',
        body: {
          contractId: '00000000-0000-4000-8000-000000000003',
          quantity: '7.5',
          unit: 'hours',
        },
      },
    });
  });

  it('shows one plain message and queues nothing when the hours are not a number', async () => {
    await render(<Time />);
    await radio('Acme hourly');
    await type('Hours', 'lots');
    await press('Save');
    expect(screen.getByText('Enter a number such as 7.5.')).toBeTruthy();
    expect(queued()).toHaveLength(0);
    expect(screen.queryByText(/Saved\./)).toBeNull();
  });
});

describe('Trip screen', () => {
  it('queues a manual trip with the typed distances kept as text', async () => {
    await render(<Trip />);
    await radio('Civic');
    await type('Odometer at start (km)', '1000');
    await type('Odometer at end (km)', '1042');
    await type('Business kilometres', '40');
    await type('Business purpose', 'Client site visit');
    await press('Save trip');
    expect(await screen.findByText(/Saved\. It will send/)).toBeTruthy();
    expect(queued()[0]?.work).toMatchObject({
      kind: 'mileage',
      body: {
        vehicleId: '00000000-0000-4000-8000-000000000004',
        odometerStart: '1000',
        businessKm: '40',
        source: 'manual',
      },
    });
  });

  it('does not save a trip without a vehicle', async () => {
    await render(<Trip />);
    await press('Save trip');
    expect(queued()).toHaveLength(0);
  });
});

describe('Expense screen', () => {
  type Async = jest.Mock<() => Promise<unknown>>;
  const ImagePicker = jest.requireMock('expo-image-picker') as {
    requestCameraPermissionsAsync: Async;
    launchCameraAsync: Async;
  };

  async function fillExpense() {
    await radio('Office supplies');
    await radio('Chequing');
    await type('Description', 'Paper');
    await type('Amount before tax', '100.00');
    await type('GST/HST', '13.00');
  }

  it('saves a draft expense with the photographed receipt attached', async () => {
    ImagePicker.requestCameraPermissionsAsync.mockResolvedValue({ granted: true });
    ImagePicker.launchCameraAsync.mockResolvedValue({
      canceled: false,
      assets: [{ uri: 'file:///r.jpg', fileName: 'r.jpg', mimeType: 'image/jpeg', fileSize: 2048 }],
    });
    await render(<Expense />);
    await press('Photograph receipt');
    expect(await screen.findByText(/Receipt attached: r\.jpg/)).toBeTruthy();
    await fillExpense();
    await press('Save as draft');
    expect(await screen.findByText(/Saved as a draft/)).toBeTruthy();
    expect(queued()[0]?.work).toMatchObject({
      kind: 'expense',
      body: {
        amountBeforeTax: '100.00',
        taxAmount: '13.00',
        taxCode: 'gst_hst',
        paidByBankAccountId: '00000000-0000-4000-8000-000000000002',
      },
      receipt: { uri: 'file:///r.jpg', contentType: 'image/jpeg', fileSize: 2048 },
    });
  });

  it('explains how to continue when camera access is refused, and still lets the person save without a photo', async () => {
    ImagePicker.requestCameraPermissionsAsync.mockResolvedValue({ granted: false });
    await render(<Expense />);
    await press('Photograph receipt');
    expect(await screen.findByText(/Camera access is off/)).toBeTruthy();
    expect(ImagePicker.launchCameraAsync).not.toHaveBeenCalled();
    await fillExpense();
    await press('Save as draft');
    expect(await screen.findByText(/Saved as a draft/)).toBeTruthy();
    expect(queued()[0]?.work).not.toHaveProperty('receipt.uri');
  });

  it('claims no GST/HST when no tax was entered', async () => {
    await render(<Expense />);
    await fillExpense();
    await type('GST/HST', '0.00');
    await press('Save as draft');
    expect(await screen.findByText(/Saved as a draft/)).toBeTruthy();
    expect(queued()[0]?.work).toMatchObject({ body: { taxCode: 'none' } });
  });
});
