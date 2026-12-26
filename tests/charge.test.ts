import { describe, it, expect } from 'vitest';
import type { ChargePreview, Plan } from '../src/api/dashboard/billing.js';
import {
  describeCharge,
  findPlanPrice,
  paidPlanPrices,
  parseQuantity,
  quantityAddon,
  tokenPackCharge,
} from '../src/utils/charge.js';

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

describe('token packs', () => {
  it('describes a one-time charge without a renewal', () => {
    const charge = tokenPackCharge({
      id: 'prod_1',
      name: 'Starter',
      tokens: 1000000,
      price: { id: 'price_1', amount: 10, currency: 'usd' },
    });
    expect(describeCharge(charge)).toBe('$10 due today, one time.');
  });
});

describe('plan prices', () => {
  const plans = [
    {
      id: 'prod_free',
      name: 'Free',
      is_subscribed: true,
      pricing: { month: { id: 'price_free', amount: 0, is_subscribed: true } },
    },
    {
      id: 'prod_team',
      name: 'Team',
      is_subscribed: false,
      pricing: {
        month: { id: 'price_m', amount: 299, is_subscribed: false },
        year: { id: 'price_y', amount: 2990, is_subscribed: false },
      },
    },
  ] as Plan[];

  it('leaves out Free, so a Free project counts as having no plan', () => {
    const prices = paidPlanPrices(plans);
    expect(prices.map(({ id }) => id)).toEqual(['price_m', 'price_y']);
    expect(prices.some(({ current }) => current)).toBe(false);
  });

  it('finds a plan by name and interval', () => {
    const prices = paidPlanPrices(plans);
    expect(findPlanPrice(prices, 'team', 'month')?.id).toBe('price_m');
    expect(findPlanPrice(prices, ' TEAM ', 'year')?.id).toBe('price_y');
    expect(findPlanPrice(prices, 'free', 'month')).toBeUndefined();
  });

  it('finds a workspace plan by its short name and marks the current price', () => {
    const [team] = plans.slice(1);
    const pricing = { month: { ...team.pricing.month }, year: { ...team.pricing.year } };
    const prices = paidPlanPrices([{ ...team, name: 'Small Workspace', pricing }], 'price_y');
    expect(findPlanPrice(prices, 'small', 'month')?.id).toBe('price_m');
    expect(findPlanPrice(prices, 'Small Workspace', 'year')?.current).toBe(true);
    expect(findPlanPrice(prices, 'small', 'month')?.current).toBe(false);
  });
});

describe('quantityAddon', () => {
  it.each([
    ['Additional Team Members', 'users'],
    ['Additional Users', 'users'],
    ['Additional Buckets', 'buckets'],
    ['Additional Projects', 'projects'],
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
