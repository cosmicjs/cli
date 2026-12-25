/**
 * Dashboard API - Billing
 * Plan, addon, and usage management for projects
 */

import { get, post, del } from '../client.js';

// ============================================================================
// Types
// ============================================================================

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

export type ChargePreviewRequest =
  | { type: 'plan'; price_id: string }
  | { type: 'addon'; addon_id: string; price_id: string }
  | { type: 'additional'; key: 'additional_user' | 'additional_bucket'; quantity: number }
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

export type PaymentLinkRequest =
  | { type: 'plan'; price_id: string }
  | { type: 'token_pack'; package_id: string };

export type PaymentLinkStatus =
  | 'open'
  | 'processing'
  | 'applied'
  | 'expired'
  | 'refunded'
  | 'canceled';

/** A Stripe page where someone can pay for one plan or token pack. */
export interface PaymentLink {
  id: string;
  type: PaymentLinkRequest['type'];
  /** Null once the link is paid or expired. */
  url: string | null;
  expires_at: string;
  status: PaymentLinkStatus;
}

// ============================================================================
// Project Billing API Functions
// ============================================================================

/**
 * What a change will charge. Null when there is no billing account yet, so
 * there is no card to charge.
 */
export async function previewProjectCharge(
  projectId: string,
  change: ChargePreviewRequest
): Promise<ChargePreview | null> {
  const response = await post<{ preview: ChargePreview | null }>('/projects/previewCharge', {
    project_id: projectId,
    ...change,
  });
  return response.preview;
}

export async function listProjectPlans(
  projectId: string
): Promise<Plan[]> {
  const response = await get<{ plans: Plan[] }>(
    '/projects/listPlans',
    { params: { project_id: projectId } }
  );
  return response.plans || [];
}

export async function addProjectPlanSubscription(
  projectId: string,
  priceId: string
): Promise<BillingChangeResult> {
  const response = await post<BillingChangeResult>('/projects/addPlanSubscription', {
    project_id: projectId,
    price_id: priceId,
  });
  return response;
}

export async function cancelProjectPlanSubscription(
  projectId: string
): Promise<{ message: string }> {
  const response = await del<{ message: string }>('/projects/cancelPlanSubscription', {
    params: { project_id: projectId },
  });
  return response;
}

export async function listProjectAddons(
  projectId: string
): Promise<Addon[]> {
  const response = await get<{ addons: Addon[] }>(
    '/projects/listAddons',
    { params: { project_id: projectId } }
  );
  return response.addons || [];
}

export async function addProjectAddonSubscription(
  projectId: string,
  addonId: string,
  priceId: string
): Promise<BillingChangeResult> {
  const response = await post<BillingChangeResult>('/projects/addAddonSubscription', {
    project_id: projectId,
    addon_id: addonId,
    price_id: priceId,
  });
  return response;
}

export async function cancelProjectAddonSubscription(
  projectId: string,
  addonId: string
): Promise<{ message: string }> {
  const response = await del<{ message: string }>('/projects/cancelAddonSubscription', {
    params: { project_id: projectId, addon_id: addonId },
  });
  return response;
}

export async function addProjectUserAddon(
  projectId: string,
  quantity: number
): Promise<BillingChangeResult> {
  const response = await post<BillingChangeResult>('/projects/addUserAddon', {
    project_id: projectId,
    quantity,
  });
  return response;
}

export async function addProjectBucketAddon(
  projectId: string,
  quantity: number
): Promise<BillingChangeResult> {
  const response = await post<BillingChangeResult>('/projects/addBucketAddon', {
    project_id: projectId,
    quantity,
  });
  return response;
}

export async function addProjectAITokensAddon(
  projectId: string,
  inputTokens: number,
  outputTokens: number
): Promise<BillingChangeResult> {
  const response = await post<BillingChangeResult>('/projects/addAITokensAddon', {
    project_id: projectId,
    input_tokens: inputTokens,
    output_tokens: outputTokens,
  });
  return response;
}

export async function addProjectObjectsAddon(
  projectId: string,
  packs: number
): Promise<BillingChangeResult> {
  const response = await post<BillingChangeResult>('/projects/addObjectsAddon', {
    project_id: projectId,
    packs,
  });
  return response;
}

export async function listTokenPacks(): Promise<TokenPack[]> {
  const response = await get<{ token_packs: TokenPack[] }>('/projects/token-packs');
  return response.token_packs || [];
}

/** Buy a token pack with the card on file. */
export async function purchaseProjectTokenPack(
  projectId: string,
  packageId: string
): Promise<BillingChangeResult> {
  return post<BillingChangeResult>('/projects/purchase-token-pack', {
    project_id: projectId,
    package_id: packageId,
  });
}

/** Creates a link and charges nothing. Replaces an unpaid link of the same type. */
export async function createPaymentLink(
  projectId: string,
  request: PaymentLinkRequest
): Promise<PaymentLink & { url: string; charge: ChargePreview }> {
  return post('/projects/paymentLink', { project_id: projectId, ...request });
}

export async function getPaymentLink(projectId: string, id: string): Promise<PaymentLink> {
  return get('/projects/paymentLink', { params: { project_id: projectId, id } });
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
