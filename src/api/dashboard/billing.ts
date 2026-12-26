/**
 * Dashboard API - Billing
 * Plan, addon, and usage management for projects and workspaces
 */

import { get, post, del } from '../client.js';

// ============================================================================
// Types
// ============================================================================

/** What is billed: a project, or a workspace. */
export interface BillingTarget {
  type: 'project' | 'workspace';
  id: string;
}

export interface PlanPricing {
  id: string;
  amount: number;
  is_subscribed: boolean;
}

export interface Plan {
  id: string;
  name: string;
  description?: string;
  pricing: Record<string, PlanPricing>; // keyed by interval: "month", "year"
  order?: string;
  buckets?: string;
  team?: string;
  object_types?: string;
  objects?: string;
  api_non_cached?: string;
  api_cached?: string;
  api_bandwidth?: string;
  media_files?: string;
  media_storage?: string;
  media_requests?: string;
  media_bandwidth?: string;
  ai_input_tokens?: string;
  ai_output_tokens?: string;
  agents?: string;
  is_subscribed: boolean;
}

export interface AddonPricing {
  id: string;
  amount: number;
  is_subscribed: boolean;
}

export interface Addon {
  id: string;
  name: string;
  description?: string;
  pricing: Record<string, AddonPricing>; // keyed by interval
  is_subscribed?: boolean;
  is_additional?: boolean; // true for quantity-based addons (additional_buckets, additional_team, etc.)
  extra_info?: string;
  best_value?: boolean;
  order?: string;
}

export interface ProjectUsageResponse {
  usage: {
    total_objects?: number;
    total_object_types?: number;
    api_requests?: {
      non_cached?: number;
      cached?: number;
      bandwidth?: number;
    };
    media?: {
      files?: number;
      storage?: number;
      requests?: number;
      bandwidth?: number;
    };
    ai?: {
      input_tokens?: number;
      output_tokens?: number;
    };
    agents?: {
      total_agents?: number;
    };
  };
  plan_info: {
    max_objects?: string;
    max_object_types?: string;
    api_requests?: {
      max_non_cached?: string;
      max_cached?: string;
      max_bandwidth?: string;
    };
    media?: {
      max_files?: string;
      max_storage?: string;
      max_requests?: string;
      max_bandwidth?: string;
    };
    ai_tokens?: {
      max_input?: string;
      max_output?: string;
    };
    max_agents?: number;
  };
}

/**
 * The result of a plan or add-on change. With `requires_action`, nothing has
 * changed yet: the bank wants the cardholder to confirm on Stripe's page, and
 * the change applies once they do.
 */
export interface BillingChangeResult {
  message: string;
  requires_action?: boolean;
  hosted_invoice_url?: string;
}

export type AdditionalItem = 'additional_user' | 'additional_bucket' | 'additional_project';

export type ChargePreviewRequest =
  | { type: 'plan'; price_id: string }
  | { type: 'addon'; addon_id: string; price_id: string }
  | { type: 'additional'; key: AdditionalItem; quantity: number }
  | { type: 'ai_tokens'; input_tokens: number; output_tokens: number }
  | { type: 'objects'; packs: number };

export interface ChargePreview {
  mode: string;
  currency?: string;
  due_today: number;
  credit: number;
  recurring_amount: number;
  interval: string | null;
  next_charge_date: string | null;
  next_charge_amount: number | null;
  trial_days: number | null;
}

export interface TokenPack {
  id: string;
  name: string;
  tokens: number;
  price: { id: string; amount: number; currency: string };
}

export type PaymentLinkRequest = ChargePreviewRequest | { type: 'token_pack'; package_id: string };

export type PaymentLinkStatus =
  | 'open'
  | 'processing'
  | 'applied'
  | 'expired'
  | 'refunded'
  | 'canceled';

/** A Stripe page where someone can pay for one plan, token pack, or add-on. */
export interface PaymentLink {
  id: string;
  type: PaymentLinkRequest['type'];
  /** Null once the link is paid or expired. */
  url: string | null;
  expires_at: string;
  status: PaymentLinkStatus;
}

// ============================================================================
// Billing API Functions
// ============================================================================

const billingRoute = ({ type }: BillingTarget, route: string): string =>
  `${type === 'workspace' ? '/workspaceBillings' : '/projects'}/${route}`;

const targetId = ({ type, id }: BillingTarget): Record<string, string> => ({
  [`${type}_id`]: id,
});

const change = (
  target: BillingTarget,
  route: string,
  fields: Record<string, unknown>
): Promise<BillingChangeResult> =>
  post<BillingChangeResult>(billingRoute(target, route), { ...targetId(target), ...fields });

/**
 * What a change will charge. Null when there is no billing account yet, so
 * there is no card to charge.
 */
export async function previewCharge(
  target: BillingTarget,
  request: ChargePreviewRequest
): Promise<ChargePreview | null> {
  const response = await post<{ preview: ChargePreview | null }>(
    billingRoute(target, 'previewCharge'),
    { ...targetId(target), ...request }
  );
  return response.preview;
}

/** Workspace plans don't say which one is current. `paidPlanPrices` takes that. */
export async function listPlans(target: BillingTarget): Promise<Plan[]> {
  const response = await get<{ plans: Plan[] }>(billingRoute(target, 'listPlans'), {
    params: targetId(target),
  });
  return response.plans || [];
}

export async function addPlanSubscription(
  target: BillingTarget,
  priceId: string
): Promise<BillingChangeResult> {
  return change(target, 'addPlanSubscription', { price_id: priceId });
}

export async function cancelProjectPlanSubscription(
  projectId: string
): Promise<{ message: string }> {
  const response = await del<{ message: string }>('/projects/cancelPlanSubscription', {
    params: { project_id: projectId },
  });
  return response;
}

export async function listAddons(target: BillingTarget): Promise<Addon[]> {
  const response = await get<{ addons: Addon[] }>(billingRoute(target, 'listAddons'), {
    params: targetId(target),
  });
  return response.addons || [];
}

export async function addAddonSubscription(
  target: BillingTarget,
  addonId: string,
  priceId: string
): Promise<BillingChangeResult> {
  return change(target, 'addAddonSubscription', { addon_id: addonId, price_id: priceId });
}

export async function cancelAddonSubscription(
  target: BillingTarget,
  addonId: string
): Promise<{ message: string }> {
  return del<{ message: string }>(billingRoute(target, 'cancelAddonSubscription'), {
    params: { ...targetId(target), addon_id: addonId },
  });
}

const ADDITIONAL_ROUTES: Record<AdditionalItem, string> = {
  additional_user: 'addUserAddon',
  additional_bucket: 'addBucketAddon',
  additional_project: 'addProjectAddon',
};

export async function setAdditionalAddon(
  target: BillingTarget,
  key: AdditionalItem,
  quantity: number
): Promise<BillingChangeResult> {
  return change(target, ADDITIONAL_ROUTES[key], { quantity });
}

export async function setAITokensAddon(
  target: BillingTarget,
  inputTokens: number,
  outputTokens: number
): Promise<BillingChangeResult> {
  return change(target, 'addAITokensAddon', {
    input_tokens: inputTokens,
    output_tokens: outputTokens,
  });
}

export async function setObjectsAddon(
  target: BillingTarget,
  packs: number
): Promise<BillingChangeResult> {
  return change(target, 'addObjectsAddon', { packs });
}

export async function listTokenPacks(): Promise<TokenPack[]> {
  const response = await get<{ token_packs: TokenPack[] }>('/projects/token-packs');
  return response.token_packs || [];
}

/** Buy a token pack with the card on file. */
export async function purchaseTokenPack(
  target: BillingTarget,
  packageId: string
): Promise<BillingChangeResult> {
  return change(target, 'purchase-token-pack', { package_id: packageId });
}

/** Creates a link and charges nothing. Replaces an unpaid link for the same thing. */
export async function createPaymentLink(
  target: BillingTarget,
  request: PaymentLinkRequest
): Promise<PaymentLink & { url: string; charge: ChargePreview }> {
  return post(billingRoute(target, 'paymentLink'), { ...targetId(target), ...request });
}

export async function getPaymentLink(target: BillingTarget, id: string): Promise<PaymentLink> {
  return get(billingRoute(target, 'paymentLink'), { params: { ...targetId(target), id } });
}

export async function getProjectBillingPortalUrl(
  projectId: string
): Promise<{ url: string }> {
  const response = await post<{ url: string }>('/projects/billing-portal', {
    project_id: projectId,
  });
  return response;
}

export async function getProjectUsage(
  projectId: string
): Promise<ProjectUsageResponse> {
  const response = await get<ProjectUsageResponse>(
    '/projects/usage',
    { params: { project_id: projectId } }
  );
  return response;
}
