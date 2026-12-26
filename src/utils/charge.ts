/**
 * Wording and classification for billing changes. No network or prompts here.
 */

import type { Addon, ChargePreview, Plan, TokenPack } from '../api/dashboard/billing.js';

/** Quantity add-ons each have their own endpoint. */
export type QuantityAddon =
  | 'users'
  | 'buckets'
  | 'projects'
  | 'objects'
  | 'ai_input'
  | 'ai_output'
  | 'unknown';

/**
 * Which quantity add-on this is, or null for a regular one. The API doesn't
 * return a key, so this reads the name.
 */
export function quantityAddon(addon: Pick<Addon, 'name' | 'is_additional'>): QuantityAddon | null {
  if (!addon.is_additional) return null;
  const name = addon.name.toLowerCase();
  if (/\bai\b/.test(name)) {
    if (name.includes('input')) return 'ai_input';
    if (name.includes('output')) return 'ai_output';
  }
  if (name.includes('object')) return 'objects';
  if (name.includes('bucket')) return 'buckets';
  if (name.includes('project')) return 'projects';
  if (name.includes('team') || name.includes('user')) return 'users';
  return 'unknown';
}

export interface PlanPrice {
  id: string;
  planName: string;
  interval: string;
  amount: number;
  current: boolean;
}

/**
 * Every paid price a project or workspace can move to or is on. Workspace
 * plans don't say which is current, so its price ID is passed in.
 */
export function paidPlanPrices(plans: Plan[], currentPriceId?: string): PlanPrice[] {
  return plans.flatMap((plan) =>
    Object.entries(plan.pricing || {})
      .filter(([, price]) => price.amount > 0)
      .map(([interval, price]) => ({
        id: price.id,
        planName: plan.name,
        interval,
        amount: price.amount,
        current: price.is_subscribed || price.id === currentPriceId,
      }))
  );
}

/** The price for a plan name such as "team", or "small" for Small Workspace. */
export function findPlanPrice(
  prices: PlanPrice[],
  planName: string,
  interval: 'month' | 'year'
): PlanPrice | undefined {
  const wanted = planName.trim().toLowerCase();
  return prices.find(
    (price) =>
      price.planName.toLowerCase().replace(/ workspace$/, '') ===
        wanted.replace(/ workspace$/, '') && price.interval === interval
  );
}

/** What a token pack costs, in the shape the other charges use. */
export function tokenPackCharge(pack: TokenPack): ChargePreview {
  return {
    mode: 'one_time',
    currency: pack.price.currency,
    due_today: pack.price.amount,
    credit: 0,
    recurring_amount: 0,
    interval: null,
    next_charge_date: null,
    next_charge_amount: null,
    trial_days: null,
  };
}

/** A whole number, 0 or more. */
export function parseQuantity(value: string): number {
  if (!/^\d+$/.test(value.trim())) {
    throw new Error(`"${value}" is not a valid quantity. Use a whole number, or 0 to cancel.`);
  }
  return parseInt(value, 10);
}

export function formatMoney(amount: number, currency = 'usd'): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: currency.toUpperCase(),
    minimumFractionDigits: amount % 1 === 0 ? 0 : 2,
  }).format(amount);
}

// Stripe's dates are midnight UTC, which is the day before in the Americas.
const formatDay = (iso: string): string =>
  new Date(iso).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  });

/** One sentence saying what is charged now and what is charged later. */
export function describeCharge(preview: ChargePreview): string {
  if (preview.mode === 'cancel') return 'This cancels the add-on. Nothing is due today.';

  const money = (amount: number) => formatMoney(amount, preview.currency);
  const today =
    preview.due_today > 0 ? `${money(preview.due_today)} due today` : 'Nothing due today';
  if (preview.mode === 'one_time') return `${today}, one time.`;

  const credit = preview.credit > 0 ? `, ${money(preview.credit)} credit` : '';
  const rate = `${money(preview.recurring_amount)}/${preview.interval === 'year' ? 'yr' : 'mo'}`;

  if (!preview.next_charge_date) return `${today}${credit}, then ${rate}.`;

  const day = formatDay(preview.next_charge_date);
  // The next invoice can differ from the usual rate when it includes a
  // proration, so it is named separately.
  if (
    preview.next_charge_amount !== null &&
    preview.next_charge_amount !== preview.recurring_amount
  ) {
    return `${today}${credit}. Next invoice: ${money(preview.next_charge_amount)} on ${day}, then ${rate}.`;
  }
  return `${today}${credit}, then ${rate} from ${day}.`;
}
