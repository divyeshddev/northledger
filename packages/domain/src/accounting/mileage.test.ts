import { describe, expect, it } from 'vitest';
import { buildMileageAllowance, mileageAllowance } from './mileage';

const rates = { firstKmLimit: 5000, rateFirst: '0.73', rateAfter: '0.67' };
describe('mileageAllowance (ALLOWANCE, tiered by calendar-year km)', () => {
  it('under the limit: every km at the first rate', () => {
    expect(mileageAllowance({ km: '1000', kmBefore: '0', ...rates }).amount).toBe('730.00');
  });
  it('crossing the limit splits the km', () => {
    const r = mileageAllowance({ km: '1000', kmBefore: '4500', ...rates });
    expect(r.amount).toBe('700.00'); // 500 x 0.73 + 500 x 0.67
  });
  it('past the limit: every km at the second rate; rounds half up at the cent', () => {
    expect(mileageAllowance({ km: '10', kmBefore: '6000', ...rates }).amount).toBe('6.70');
    expect(
      mileageAllowance({
        km: '0.5',
        kmBefore: '0',
        firstKmLimit: 5000,
        rateFirst: '0.73',
        rateAfter: '0.67',
      }).amount,
    ).toBe('0.37'); // 0.365
  });
  it('R10 lines balance and name the shareholder', () => {
    expect(buildMileageAllowance({ amount: '700.00', shareholderId: 's' })).toEqual([
      { systemKey: 'vehicle_allowance', debit: '700.00' },
      { systemKey: 'shareholder_loan:s', credit: '700.00', shareholderId: 's' },
    ]);
  });
});
