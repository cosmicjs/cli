import { describe, it, expect } from 'vitest';
import type { ChargePreview } from '../src/api/dashboard/billing.js';
import { describeCharge, parseQuantity, quantityAddon } from '../src/utils/charge.js';

const preview = (fields: Partial<ChargePreview>): ChargePreview => ({
  mode: 'new_immediate',
  currency: 'usd',
  due_today: 0,
  credit: 0,
  recurring_amount: 49,
  interval: 'month',
  next_charge_date: '2027-01-08T00:00:00.000Z',
  next_charge_amount: 49,
  trial_days: null,
  ...fields,
});

describe('describeCharge', () => {
  it('names the amount due today and the rate after it', () => {
    expect(describeCharge(preview({ due_today: 49 }))).toBe(
      '$49 due today, then $49/mo from Jan 8, 2027.'
    );
  });

  it('says when nothing is due today', () => {
    expect(describeCharge(preview({ mode: 'trial', trial_days: 14 }))).toBe(
      'Nothing due today, then $49/mo from Jan 8, 2027.'
    );
  });

  it('names the next invoice when it includes a proration', () => {
    expect(
      describeCharge(preview({ mode: 'edit_deferred', next_charge_amount: 71.5 }))
    ).toBe('Nothing due today. Next invoice: $71.50 on Jan 8, 2027, then $49/mo.');
  });

  it('includes a credit for unused time', () => {
    expect(describeCharge(preview({ credit: 12.25, interval: 'year' }))).toBe(
      'Nothing due today, $12.25 credit, then $49/yr from Jan 8, 2027.'
    );
  });

  it('describes a cancellation', () => {
    expect(describeCharge(preview({ mode: 'cancel' }))).toBe(
      'This cancels the add-on. Nothing is due today.'
    );
  });
});

describe('quantityAddon', () => {
  it.each([
    ['Additional Team Members', 'users'],
    ['Additional Users', 'users'],
    ['Additional Buckets', 'buckets'],
    ['Additional Objects', 'objects'],
    ['Additional AI Input Tokens', 'ai_input'],
    ['Additional AI Output Tokens', 'ai_output'],
    ['Additional Widgets', 'unknown'],
  ])('%s is %s', (name, kind) => {
    expect(quantityAddon({ name, is_additional: true })).toBe(kind);
  });

  it('is null for a regular add-on', () => {
    expect(quantityAddon({ name: 'Webhooks', is_additional: false })).toBeNull();
  });
});

describe('parseQuantity', () => {
  it('accepts whole numbers, including 0', () => {
    expect(parseQuantity('0')).toBe(0);
    expect(parseQuantity('12')).toBe(12);
  });

  it.each(['-1', '1.5', '5x', ''])('rejects "%s"', (value) => {
    expect(() => parseQuantity(value)).toThrow('not a valid quantity');
  });
});
