/**
 * Billing Commands
 * Plan, addon, usage, and billing portal management
 */

import { Command } from 'commander';
import chalk from 'chalk';
import open from 'open';
import { requireAuth } from '../config/context.js';
import { getCurrentProjectId } from '../config/store.js';
import * as display from '../utils/display.js';
import * as spinner from '../utils/spinner.js';
import * as prompts from '../utils/prompts.js';
import {
  listProjectPlans,
  addProjectPlanSubscription,
  cancelProjectPlanSubscription,
  listProjectAddons,
  addProjectAddonSubscription,
  cancelProjectAddonSubscription,
  addProjectUserAddon,
  addProjectBucketAddon,
  addProjectAITokensAddon,
  addProjectObjectsAddon,
  previewProjectCharge,
  listTokenPacks,
  purchaseProjectTokenPack,
  createPaymentLink,
  getPaymentLink,
  getProjectBillingPortalUrl,
  getProjectUsage,
  type Addon,
  type BillingChangeResult,
  type ChargePreview,
  type ChargePreviewRequest,
  type PaymentLink,
  type PaymentLinkRequest,
} from '../api/dashboard/billing.js';
import { getProject } from '../api/dashboard/core.js';
import type { Project } from '../types.js';
import {
  describeCharge,
  findPlanPrice,
  paidPlanPrices,
  parseQuantity,
  quantityAddon,
  tokenPackCharge,
  type PlanPrice,
} from '../utils/charge.js';

/**
 * Require a project to be selected
 */
function requireProject(): string {
  const projectId = getCurrentProjectId();
  if (!projectId) {
    throw new Error(
      'No project selected. Run `cosmic use` to set your workspace, then `cosmic cd` to navigate to a project.'
    );
  }
  return projectId;
}

/**
 * Format a price with commas: 1069.2 -> "$1,069.20/yr"
 */
function formatPrice(amount: number, interval: string): string {
  const formatted = amount % 1 === 0
    ? `$${amount.toLocaleString()}`
    : `$${amount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  return `${formatted}/${interval}`;
}

const BILLING_URL = 'https://app.cosmicjs.com/account/billing';

/**
 * Open a URL in the system browser
 */
async function openInBrowser(url: string): Promise<void> {
  try {
    await open(url);
  } catch {
    // The URL is always printed too
  }
}

/**
 * Show billing URL with option to open in browser.
 * For info contexts: show URL + hint. For error contexts: prompt to open.
 */
async function showBillingLink(context: 'manage' | 'setup'): Promise<void> {
  if (context === 'manage') {
    display.dim(`Manage billing at: ${chalk.cyan(BILLING_URL)} (run ${chalk.bold('billing open')} to open)`);
  } else {
    display.info(`Set up billing at: ${chalk.cyan(BILLING_URL)}`);
    try {
      const shouldOpen = await prompts.offer({
        message: 'Open billing page in browser?',
        initial: true,
      });
      if (shouldOpen) {
        await openInBrowser(BILLING_URL);
      }
    } catch {
      // User cancelled prompt
    }
  }
}

// ============================================================================
// Purchases
// ============================================================================

interface Purchase {
  projectId: string;
  /** What is being bought, such as "Team plan (monthly)". */
  label: string;
  /** What to price, or the charge itself when it is already known. */
  change: ChargePreviewRequest | { charge: ChargePreview };
  /** Offered instead when the card on file can't be charged. */
  link?: PaymentLinkRequest;
  apply: () => Promise<BillingChangeResult>;
  json?: boolean;
}

const projectBillingUrl = (projectId: string): string =>
  `https://app.cosmicjs.com/projects/${projectId}/billing/overview`;

/**
 * Report a failed purchase and exit. `billingUrl` is where to fix it.
 */
function failPurchase(
  message: string,
  options: { json?: boolean; code?: string; billingUrl?: string; charge?: ChargePreview }
): never {
  const { json, code, billingUrl, charge } = options;
  spinner.clear();
  if (json) {
    display.json({
      error: { message, ...(code && { code }) },
      ...(billingUrl && { billing_url: billingUrl }),
      ...(charge && { charge }),
    });
  } else {
    display.error(message);
    if (billingUrl) display.info(`Continue on the billing page: ${chalk.cyan(billingUrl)}`);
  }
  process.exit(1);
}

const NO_CARD_MESSAGE = 'There is no card on file for this project.';

/** A 402, or no billing account at all: only a card fixes these. */
const needsCard = (error: unknown): boolean =>
  (error as { httpStatus?: number }).httpStatus === 402 ||
  (error as Error).message.includes('not setup');

/** A token that may not charge the card. It can still create a payment link. */
const cannotCharge = (error: unknown): boolean =>
  (error as { apiCode?: string }).apiCode === 'token_blocked';

const LINK_POLL_MS = 3000;
const LINK_WAIT_MS = 15 * 60 * 1000;

const LINK_STATUS_MESSAGES: Record<PaymentLink['status'], string> = {
  open: 'Not paid yet.',
  processing: 'Paid. It has not been applied to the project yet, so check again in a minute.',
  applied: 'Paid and applied to the project.',
  expired: 'This link expired without being paid. Create a new one.',
  refunded: 'Paid, but the project could not use it, so the payment was refunded.',
  canceled: 'Paid, and the plan has since been cancelled.',
};

function showLinkStatus(link: PaymentLink): void {
  const message = LINK_STATUS_MESSAGES[link.status] ?? `Status: ${link.status}`;
  if (link.status === 'applied') display.success(message);
  else if (link.status === 'open' || link.status === 'processing') display.info(message);
  else display.warning(message);
  if (link.url) console.log(`\n  ${chalk.cyan(link.url)}\n`);
}

/** Wait until a link is applied or can no longer be paid. */
async function waitForPayment(projectId: string, id: string): Promise<PaymentLink> {
  const deadline = Date.now() + LINK_WAIT_MS;
  for (;;) {
    const link = await getPaymentLink(projectId, id);
    const settled = link.status !== 'open' && link.status !== 'processing';
    if (settled || Date.now() > deadline) return link;
    await new Promise((resolve) => setTimeout(resolve, LINK_POLL_MS));
  }
}

/**
 * Create a link for someone to pay on Stripe's page. Charges nothing. In a
 * terminal this waits for the payment. Elsewhere it prints how to check.
 */
async function sendPaymentLink(
  { projectId, label, json }: Pick<Purchase, 'projectId' | 'label' | 'json'>,
  request: PaymentLinkRequest
): Promise<void> {
  let link;
  try {
    spinner.start('Creating a payment link...');
    link = await createPaymentLink(projectId, request);
    spinner.clear();
  } catch (error) {
    failPurchase((error as Error).message, { json });
  }

  const checkCommand = `cosmic billing payment ${link.id}`;
  if (json) {
    display.json({
      status: 'payment_required',
      id: link.id,
      payment_url: link.url,
      expires_at: link.expires_at,
      charge: link.charge,
      check_command: `${checkCommand} --json`,
    });
    return;
  }

  console.log(`${chalk.cyan(label)}: ${describeCharge(link.charge)}`);
  console.log(`\nPay here. Nothing is charged until you do:\n\n  ${chalk.cyan(link.url)}\n`);
  display.dim(`Check on it any time: ${checkCommand}`);

  if (!process.stdin.isTTY || !process.stdout.isTTY || prompts.isAssumeYes()) return;
  if (await prompts.offer({ message: 'Open it in your browser?', initial: true })) {
    await openInBrowser(link.url);
  }
  try {
    spinner.start('Waiting for the payment. Press Ctrl+C to stop waiting; the link keeps working.');
    const result = await waitForPayment(projectId, link.id);
    spinner.clear();
    showLinkStatus(result);
  } catch (error) {
    spinner.clear();
    display.warning(`Could not check the payment: ${(error as Error).message}`);
  }
}

/**
 * Show what a change costs, confirm it, and apply it. Stops if the charge
 * can't be worked out, so nothing is bought at an unknown price.
 */
async function purchase({ projectId, label, change, link, apply, json }: Purchase): Promise<void> {
  const billingUrl = projectBillingUrl(projectId);

  let charge: ChargePreview | null;
  try {
    spinner.start('Checking the charge...');
    charge = 'charge' in change ? change.charge : await previewProjectCharge(projectId, change);
    spinner.clear();
  } catch (error) {
    failPurchase(
      `Could not work out what this costs, so nothing was changed: ${(error as Error).message}`,
      { json }
    );
  }
  if (!charge && link) return sendPaymentLink({ projectId, label, json }, link);
  if (!charge) failPurchase(NO_CARD_MESSAGE, { json, code: 'card_required', billingUrl });

  const summary = describeCharge(charge);
  if (json) {
    if (!prompts.isAssumeYes()) {
      failPurchase(`${label}: ${summary} Re-run with --yes to approve it.`, {
        json,
        code: 'confirmation_required',
        charge,
      });
    }
  } else {
    console.log(`${chalk.cyan(label)}: ${summary}`);
    if (!(await prompts.confirm({ message: 'Go ahead?', initial: true }))) {
      display.info('Cancelled');
      return;
    }
  }

  let result: BillingChangeResult;
  try {
    spinner.start('Applying the change...');
    result = await apply();
    spinner.clear();
  } catch (error) {
    if (link && (needsCard(error) || cannotCharge(error))) {
      spinner.clear();
      if (!json) display.info((error as Error).message);
      return sendPaymentLink({ projectId, label, json }, link);
    }
    failPurchase((error as Error).message, {
      json,
      ...(needsCard(error) && { code: 'card_required', billingUrl }),
    });
  }

  if (result.requires_action && result.hosted_invoice_url) {
    const paymentUrl = result.hosted_invoice_url;
    if (json) {
      display.json({
        status: 'payment_required',
        message: result.message,
        payment_url: paymentUrl,
        charge,
      });
      return;
    }
    display.warning(`Not applied yet. ${result.message}`);
    console.log(`\n  ${chalk.cyan(paymentUrl)}\n`);
    if (await prompts.offer({ message: 'Open it in your browser?', initial: true })) {
      await openInBrowser(paymentUrl);
    }
    return;
  }

  if (json) display.json({ status: 'applied', message: result.message, charge });
  else display.success(result.message);
}

// ============================================================================
// Plans
// ============================================================================

/**
 * List available plans
 */
async function listPlans(options: { json?: boolean }): Promise<void> {
  requireAuth();
  const projectId = requireProject();

  try {
    spinner.start('Loading plans...');
    const plans = await listProjectPlans(projectId);
    spinner.succeed(`Found ${plans.length} plan(s)`);

    if (plans.length === 0) {
      display.info('No plans available');
      return;
    }

    if (options.json) {
      display.json(plans);
      return;
    }

    const table = display.createTable({
      head: ['Name', 'ID', 'Monthly', 'Yearly', 'Subscribed'],
    });

    for (const plan of plans) {
      const monthly = plan.pricing?.month;
      const yearly = plan.pricing?.year;

      table.push([
        chalk.cyan(plan.name),
        chalk.dim(plan.id),
        monthly ? formatPrice(monthly.amount, 'mo') : '-',
        yearly ? formatPrice(yearly.amount, 'yr') : '-',
        plan.is_subscribed ? chalk.green('Yes') : chalk.dim('No'),
      ]);
    }

    console.log(table.toString());

    console.log();
    await showBillingLink('manage');
  } catch (error) {
    spinner.fail('Failed to load plans');
    display.error((error as Error).message);
    process.exit(1);
  }
}

/**
 * Subscribe to a plan
 */
async function subscribePlan(options: {
  priceId?: string;
  json?: boolean;
}): Promise<void> {
  requireAuth();
  const projectId = requireProject();
  const { json } = options;

  let prices: { id: string; label: string; message: string }[];
  try {
    spinner.start('Loading plans...');
    const plans = await listProjectPlans(projectId);
    spinner.clear();
    prices = plans.flatMap((plan) =>
      Object.entries(plan.pricing || {}).map(([interval, price]) => ({
        id: price.id,
        label: `${plan.name} plan (${interval}ly)`,
        message: `${plan.name} - ${price.amount ? formatPrice(price.amount, interval) : 'Free'}${price.is_subscribed ? ' (current)' : ''}`,
      }))
    );
  } catch (error) {
    failPurchase(`Failed to load plans: ${(error as Error).message}`, { json });
  }

  let { priceId } = options;
  if (!priceId) {
    if (json) {
      failPurchase('Pass --price-id with --json. `cosmic billing plans list --json` shows them.', { json });
    }
    if (prices.length === 0) failPurchase('No plans available', { json });
    priceId = await prompts.select({
      message: 'Select a plan:',
      choices: prices.map(({ id, message }) => ({ name: id, message })),
    });
  }

  const selected = prices.find(({ id }) => id === priceId);
  if (!selected) {
    failPurchase(`No plan has the price ID "${priceId}". \`cosmic billing plans list --json\` shows them.`, { json });
  }

  const chosen = selected.id;
  await purchase({
    projectId,
    label: selected.label,
    change: { type: 'plan', price_id: chosen },
    apply: () => addProjectPlanSubscription(projectId, chosen),
    json,
  });
}

interface LinkOptions {
  link?: boolean;
  json?: boolean;
}

/**
 * Whether to create a link without trying the card: when asked to, or when a
 * script or agent hasn't approved a charge with --yes.
 */
const wantsLink = ({ link, json }: LinkOptions): boolean =>
  Boolean(link) || (!prompts.isAssumeYes() && (Boolean(json) || !process.stdin.isTTY));

const planLabel = ({ planName, interval }: PlanPrice): string => `${planName} plan (${interval}ly)`;

/**
 * Upgrade the project's plan, with the card on file or a payment link
 */
async function upgradePlan(
  planName: string | undefined,
  options: LinkOptions & { yearly?: boolean; priceId?: string }
): Promise<void> {
  requireAuth();
  const projectId = requireProject();
  const { json, priceId } = options;

  let prices: PlanPrice[];
  try {
    spinner.start('Loading plans...');
    prices = paidPlanPrices(await listProjectPlans(projectId));
    spinner.clear();
  } catch (error) {
    failPurchase(`Failed to load plans: ${(error as Error).message}`, { json });
  }
  if (prices.length === 0) failPurchase('No plans available', { json });

  let selected: PlanPrice | undefined;
  if (priceId) {
    selected = prices.find(({ id }) => id === priceId);
  } else if (planName) {
    selected = findPlanPrice(prices, planName, options.yearly ? 'year' : 'month');
  } else {
    if (json || !process.stdin.isTTY) {
      const names = [...new Set(prices.map((price) => price.planName))].join(', ');
      failPurchase(`Name a plan, such as \`cosmic upgrade ${prices[0].planName.toLowerCase()}\`. Plans: ${names}.`, { json });
    }
    const chosen = await prompts.select({
      message: 'Select a plan:',
      choices: prices.map((price) => ({
        name: price.id,
        message: `${price.planName} - ${formatPrice(price.amount, price.interval)}${price.current ? ' (current)' : ''}`,
      })),
    });
    selected = prices.find(({ id }) => id === chosen);
  }
  if (!selected) {
    failPurchase(`No plan matches "${priceId || planName}". \`cosmic billing plans list\` shows them.`, { json });
  }
  if (selected.current) failPurchase('The project is already on this plan.', { json });

  const { id } = selected;
  const label = planLabel(selected);
  const link = { type: 'plan' as const, price_id: id };
  // A link can only start a plan. Changing one uses the card it is billed to.
  const hasPlan = prices.some(({ current }) => current);
  if (options.link || (!hasPlan && wantsLink(options))) {
    return sendPaymentLink({ projectId, label, json }, link);
  }

  await purchase({
    projectId,
    label,
    change: link,
    link: hasPlan ? undefined : link,
    apply: () => addProjectPlanSubscription(projectId, id),
    json,
  });
}

/**
 * Buy a pack of AI tokens, with the card on file or a payment link
 */
async function buyTokens(options: LinkOptions & { pack?: string }): Promise<void> {
  requireAuth();
  const projectId = requireProject();
  const { json } = options;

  let packs;
  try {
    spinner.start('Loading token packs...');
    packs = await listTokenPacks();
    spinner.clear();
  } catch (error) {
    failPurchase(`Failed to load token packs: ${(error as Error).message}`, { json });
  }
  if (packs.length === 0) failPurchase('No token packs available', { json });

  let wanted = options.pack;
  if (!wanted) {
    if (json || !process.stdin.isTTY) {
      const names = packs.map(({ id, name }) => `${name} (${id})`).join(', ');
      failPurchase(`Pass --pack with a name or ID. Packs: ${names}.`, { json });
    }
    wanted = await prompts.select({
      message: 'Select a token pack:',
      choices: packs.map(({ id, name, tokens, price }) => ({
        name: id,
        message: `${name} - ${tokens.toLocaleString('en-US')} tokens, $${price.amount.toLocaleString('en-US')}`,
      })),
    });
  }
  const pack = packs.find(
    ({ id, name }) => id === wanted || name.toLowerCase() === wanted.trim().toLowerCase()
  );
  if (!pack) {
    failPurchase(`No token pack matches "${wanted}". Run \`cosmic billing buy-tokens\` to see them.`, { json });
  }

  const label = `${pack.name} (${pack.tokens.toLocaleString('en-US')} AI tokens)`;
  const link: PaymentLinkRequest = { type: 'token_pack', package_id: pack.id };
  if (wantsLink(options)) return sendPaymentLink({ projectId, label, json }, link);

  await purchase({
    projectId,
    label,
    change: { charge: tokenPackCharge(pack) },
    link,
    apply: () => purchaseProjectTokenPack(projectId, pack.id),
    json,
  });
}

/**
 * Show whether a payment link has been paid and applied
 */
async function checkPayment(
  id: string,
  options: { wait?: boolean; json?: boolean }
): Promise<void> {
  requireAuth();
  const projectId = requireProject();
  try {
    spinner.start(options.wait ? 'Waiting for the payment...' : 'Checking the payment...');
    const link = options.wait
      ? await waitForPayment(projectId, id)
      : await getPaymentLink(projectId, id);
    spinner.clear();
    if (options.json) display.json(link);
    else showLinkStatus(link);
  } catch (error) {
    failPurchase((error as Error).message, { json: options.json });
  }
}

/**
 * Cancel plan subscription
 */
async function cancelPlan(options: { force?: boolean }): Promise<void> {
  requireAuth();
  const projectId = requireProject();

  if (!options.force) {
    const confirmed = await prompts.confirm({
      message: 'Cancel your current plan subscription? This will downgrade your project.',
    });

    if (!confirmed) {
      display.info('Cancelled');
      return;
    }
  }

  try {
    spinner.start('Cancelling plan...');
    const result = await cancelProjectPlanSubscription(projectId);
    spinner.succeed(result.message || 'Successfully cancelled plan');
  } catch (error) {
    spinner.fail('Failed to cancel plan');
    display.error((error as Error).message);
    process.exit(1);
  }
}

// ============================================================================
// Addons
// ============================================================================

/**
 * List available addons
 */
async function listAddons(options: { json?: boolean }): Promise<void> {
  requireAuth();
  const projectId = requireProject();

  try {
    spinner.start('Loading addons...');
    const [addons, project] = await Promise.all([
      listProjectAddons(projectId),
      getProject(projectId),
    ]);
    spinner.succeed(`Found ${addons.length} addon(s)`);

    if (addons.length === 0) {
      display.info('No addons available');
      return;
    }

    if (options.json) {
      display.json(addons);
      return;
    }

    const table = display.createTable({
      head: ['Name', 'ID', 'Monthly', 'Yearly', 'Subscribed'],
    });

    for (const addon of addons) {
      const monthly = addon.pricing?.month;
      const yearly = addon.pricing?.year;

      // For quantity-based addons, show "per unit" in the price
      const suffix = addon.is_additional ? ' ea' : '';

      // Determine subscription status with actual quantities
      let subscribed: string;
      if (addon.is_additional) {
        const qty = currentQuantity(addon, project);
        subscribed = qty > 0 ? chalk.green(`${qty}`) : chalk.dim('0');
      } else {
        subscribed = addon.is_subscribed ? chalk.green('Yes') : chalk.dim('No');
      }

      table.push([
        chalk.cyan(addon.name),
        chalk.dim(addon.id),
        monthly ? formatPrice(monthly.amount, 'mo') + suffix : '-',
        yearly ? formatPrice(yearly.amount, 'yr') + suffix : '-',
        subscribed,
      ]);
    }

    console.log(table.toString());

    console.log();
    await showBillingLink('manage');
  } catch (error) {
    spinner.fail('Failed to load addons');
    display.error((error as Error).message);
    process.exit(1);
  }
}

/**
 * How many of a quantity addon the project has now
 */
function currentQuantity(addon: Addon, project: Project): number {
  switch (quantityAddon(addon)) {
    case 'users':
      return project.additional_users || 0;
    case 'buckets':
      return project.additional_buckets || 0;
    case 'objects':
      return project.additional_objects?.packs || 0;
    case 'ai_input':
      return project.additional_ai_tokens?.input_tokens || 0;
    case 'ai_output':
      return project.additional_ai_tokens?.output_tokens || 0;
    default:
      return 0;
  }
}

/**
 * The purchase that sets a quantity addon to `quantity`
 */
function quantityPurchase(
  projectId: string,
  addon: Addon,
  project: Project,
  quantity: number
): Purchase | null {
  const kind = quantityAddon(addon);
  const label = `${addon.name}: ${quantity}`;
  switch (kind) {
    case 'users':
      return {
        projectId,
        label,
        change: { type: 'additional', key: 'additional_user', quantity },
        apply: () => addProjectUserAddon(projectId, quantity),
      };
    case 'buckets':
      return {
        projectId,
        label,
        change: { type: 'additional', key: 'additional_bucket', quantity },
        apply: () => addProjectBucketAddon(projectId, quantity),
      };
    case 'objects':
      return {
        projectId,
        label,
        change: { type: 'objects', packs: quantity },
        apply: () => addProjectObjectsAddon(projectId, quantity),
      };
    case 'ai_input':
    case 'ai_output': {
      // The API replaces both token amounts, so the other one is sent as it is.
      const current = project.additional_ai_tokens;
      return aiTokensPurchase(
        projectId,
        kind === 'ai_input' ? quantity : current?.input_tokens || 0,
        kind === 'ai_output' ? quantity : current?.output_tokens || 0
      );
    }
    default:
      return null;
  }
}

function aiTokensPurchase(projectId: string, input: number, output: number): Purchase {
  return {
    projectId,
    label: `AI tokens: ${input}M input, ${output}M output`,
    change: { type: 'ai_tokens', input_tokens: input, output_tokens: output },
    apply: () => addProjectAITokensAddon(projectId, input, output),
  };
}

const AI_TOKENS_CHOICE = 'ai_tokens';

/**
 * Pick an addon and, for AI tokens, both amounts. Resolves to a purchase, or
 * to the addon and price when a quantity or confirmation is still needed.
 */
async function pickAddon(
  projectId: string,
  addons: Addon[],
  project: Project
): Promise<{ purchase: Purchase } | { addon: Addon; priceId?: string }> {
  const choices: { name: string; message: string }[] = [];
  const picks = new Map<string, { addon: Addon; priceId?: string }>();

  for (const addon of addons) {
    if (addon.is_additional) {
      const kind = quantityAddon(addon);
      // AI input and output tokens are one choice, because they are set together
      if (kind === 'ai_input' || kind === 'ai_output') {
        if (choices.some(({ name }) => name === AI_TOKENS_CHOICE)) continue;
        const { input_tokens: input = 0, output_tokens: output = 0 } =
          project.additional_ai_tokens || {};
        choices.push({
          name: AI_TOKENS_CHOICE,
          message: `Additional AI tokens${input || output ? ` (current: ${input}M input, ${output}M output)` : ''}`,
        });
        continue;
      }
      const monthly = addon.pricing?.month;
      const current = currentQuantity(addon, project);
      choices.push({
        name: addon.id,
        message: `${addon.name}${monthly ? ` - ${formatPrice(monthly.amount, 'mo')} ea` : ''}${current ? ` (current: ${current})` : ''}`,
      });
      picks.set(addon.id, { addon });
      continue;
    }

    for (const [interval, price] of Object.entries(addon.pricing || {})) {
      choices.push({
        name: price.id,
        message: `${addon.name} - ${price.amount ? formatPrice(price.amount, interval) : 'Free'}${price.is_subscribed ? ' (subscribed)' : ''}`,
      });
      picks.set(price.id, { addon, priceId: price.id });
    }
  }

  if (choices.length === 0) failPurchase('No addons available', {});
  const selected = await prompts.select({ message: 'Select an addon:', choices });

  if (selected === AI_TOKENS_CHOICE) {
    const current = project.additional_ai_tokens;
    const values = await prompts.form<{ input_tokens: string; output_tokens: string }>({
      message: 'Set AI token quantities (in millions, 0 to cancel):',
      choices: [
        { name: 'input_tokens', message: 'Input tokens', initial: String(current?.input_tokens || 0) },
        { name: 'output_tokens', message: 'Output tokens', initial: String(current?.output_tokens || 0) },
      ],
    });
    return {
      purchase: aiTokensPurchase(
        projectId,
        parseQuantity(values.input_tokens),
        parseQuantity(values.output_tokens)
      ),
    };
  }
  return picks.get(selected)!;
}

/**
 * Subscribe to an addon
 */
async function subscribeAddon(options: {
  addonId?: string;
  priceId?: string;
  quantity?: string;
  json?: boolean;
}): Promise<void> {
  requireAuth();
  const projectId = requireProject();
  const { json } = options;
  let quantityOption: number | undefined;
  try {
    if (options.quantity !== undefined) quantityOption = parseQuantity(options.quantity);
  } catch (error) {
    failPurchase((error as Error).message, { json });
  }

  let addons: Addon[];
  let project: Project;
  try {
    spinner.start('Loading addons...');
    [addons, project] = await Promise.all([
      listProjectAddons(projectId),
      getProject(projectId),
    ]);
    spinner.clear();
  } catch (error) {
    failPurchase(`Failed to load addons: ${(error as Error).message}`, { json });
  }

  let addon: Addon;
  let { priceId } = options;
  if (options.addonId) {
    const match = addons.find(({ id }) => id === options.addonId);
    if (!match) {
      failPurchase(`No addon has the ID "${options.addonId}". \`cosmic billing addons list --json\` shows them.`, { json });
    }
    addon = match;
  } else if (json) {
    failPurchase('Pass --addon-id with --json. `cosmic billing addons list --json` shows them.', { json });
  } else {
    const picked = await pickAddon(projectId, addons, project);
    if ('purchase' in picked) {
      await purchase(picked.purchase);
      return;
    }
    addon = picked.addon;
    priceId = picked.priceId;
  }

  if (addon.is_additional) {
    if (json && quantityOption === undefined) {
      failPurchase(`Pass --quantity to set ${addon.name}. It has ${currentQuantity(addon, project)} now.`, { json });
    }
    const quantity =
      quantityOption ??
      (await prompts.number({
        message: 'Quantity (0 to cancel):',
        initial: currentQuantity(addon, project) || 1,
        min: 0,
      }));
    const change = quantityPurchase(projectId, addon, project, quantity);
    if (!change) {
      failPurchase(`${addon.name} can't be changed from the CLI yet.`, {
        json,
        billingUrl: projectBillingUrl(projectId),
      });
    }
    await purchase({ ...change, json });
    return;
  }

  if (quantityOption !== undefined) {
    failPurchase(`${addon.name} doesn't take a quantity.`, { json });
  }

  const prices = Object.entries(addon.pricing || {});
  // With one price there is nothing to choose
  const price = priceId
    ? prices.find(([, { id }]) => id === priceId)
    : prices.length === 1
      ? prices[0]
      : undefined;
  if (!price) {
    const available = prices.map(([interval, { id }]) => `${id} (${interval}ly)`).join(', ');
    failPurchase(`Pass --price-id for ${addon.name}: ${available || 'it has no prices'}.`, { json });
  }

  const [interval, { id: chosen }] = price;
  await purchase({
    projectId,
    label: `${addon.name} (${interval}ly)`,
    change: { type: 'addon', addon_id: addon.id, price_id: chosen },
    apply: () => addProjectAddonSubscription(projectId, addon.id, chosen),
    json,
  });
}

/**
 * Cancel an addon subscription
 */
async function cancelAddon(
  addonId: string,
  options: { force?: boolean }
): Promise<void> {
  requireAuth();
  const projectId = requireProject();

  if (!options.force) {
    const confirmed = await prompts.confirm({
      message: `Cancel addon subscription "${addonId}"?`,
    });

    if (!confirmed) {
      display.info('Cancelled');
      return;
    }
  }

  try {
    spinner.start('Cancelling addon...');
    const result = await cancelProjectAddonSubscription(projectId, addonId);
    spinner.succeed(result.message || 'Successfully cancelled addon');
  } catch (error) {
    spinner.fail('Failed to cancel addon');
    display.error((error as Error).message);
    process.exit(1);
  }
}

// ============================================================================
// Usage & Portal
// ============================================================================

/**
 * Parse a human-readable limit string like "1k", "10k", "1GB", "1M", "300k" into a number.
 * Returns the numeric value (bytes for storage, count for everything else).
 */
function parseLimit(value: string | number | undefined): number {
  if (value === undefined || value === null) return 0;
  if (typeof value === 'number') return value;

  const str = value.trim().toLowerCase();

  // Storage units
  if (str.endsWith('gb')) return parseFloat(str) * 1_000_000_000;
  if (str.endsWith('mb')) return parseFloat(str) * 1_000_000;
  if (str.endsWith('kb')) return parseFloat(str) * 1_000;
  if (str.endsWith('tb')) return parseFloat(str) * 1_000_000_000_000;

  // Count multipliers
  if (str.endsWith('m')) return parseFloat(str) * 1_000_000;
  if (str.endsWith('k')) return parseFloat(str) * 1_000;

  return parseFloat(str) || 0;
}

/**
 * Format a usage bar like: 41 / 10k (0.4%)
 */
function formatUsageLine(used: number | undefined, limit: string | number | undefined, opts?: { bytes?: boolean }): string {
  const usedVal = used ?? 0;
  const limitVal = parseLimit(limit);
  const limitStr = typeof limit === 'string' ? limit : (limit ?? 0).toLocaleString();

  const usedStr = opts?.bytes ? display.formatBytes(usedVal) : usedVal.toLocaleString();
  const limitDisplay = opts?.bytes && typeof limit === 'string' ? limit : limitStr;

  if (limitVal > 0) {
    const pct = ((usedVal / limitVal) * 100).toFixed(1);
    return `${usedStr} / ${limitDisplay} (${pct}%)`;
  }
  return usedStr;
}

/**
 * Show project usage
 */
async function showUsage(options: { json?: boolean }): Promise<void> {
  requireAuth();
  const projectId = requireProject();

  try {
    spinner.start('Loading usage...');
    const data = await getProjectUsage(projectId);
    spinner.succeed('Usage loaded');

    if (options.json) {
      display.json(data);
      return;
    }

    const { usage, plan_info } = data;

    // Objects & Types
    display.header('Objects');
    display.keyValue('Objects', formatUsageLine(usage.total_objects, plan_info.max_objects));
    display.keyValue('Object Types', formatUsageLine(usage.total_object_types, plan_info.max_object_types));

    // API Requests
    console.log();
    display.header('API Requests');
    display.keyValue('Non-Cached', formatUsageLine(usage.api_requests?.non_cached, plan_info.api_requests?.max_non_cached));
    display.keyValue('Cached', formatUsageLine(usage.api_requests?.cached, plan_info.api_requests?.max_cached));
    display.keyValue('Bandwidth', formatUsageLine(usage.api_requests?.bandwidth, plan_info.api_requests?.max_bandwidth, { bytes: true }));

    // Media
    console.log();
    display.header('Media');
    display.keyValue('Files', formatUsageLine(usage.media?.files, plan_info.media?.max_files));
    display.keyValue('Storage', formatUsageLine(usage.media?.storage, plan_info.media?.max_storage, { bytes: true }));
    display.keyValue('Requests', formatUsageLine(usage.media?.requests, plan_info.media?.max_requests));
    display.keyValue('Bandwidth', formatUsageLine(usage.media?.bandwidth, plan_info.media?.max_bandwidth, { bytes: true }));

    // AI
    console.log();
    display.header('AI Tokens');
    display.keyValue('Input Tokens', formatUsageLine(usage.ai?.input_tokens, plan_info.ai_tokens?.max_input));
    display.keyValue('Output Tokens', formatUsageLine(usage.ai?.output_tokens, plan_info.ai_tokens?.max_output));

    // Agents
    console.log();
    display.header('Agents');
    display.keyValue('Agents', formatUsageLine(usage.agents?.total_agents, plan_info.max_agents));
  } catch (error) {
    spinner.fail('Failed to load usage');
    display.error((error as Error).message);
    process.exit(1);
  }
}

/**
 * Open billing portal
 */
async function openPortal(): Promise<void> {
  requireAuth();
  const projectId = requireProject();

  try {
    spinner.start('Getting billing portal URL...');
    const { url } = await getProjectBillingPortalUrl(projectId);
    spinner.succeed('Billing portal URL ready');

    console.log();
    console.log(`  ${chalk.cyan(url)}`);
    console.log();
    display.info('Open this URL in your browser to manage payment methods, view invoices, and more.');

    await openInBrowser(url);
  } catch (error) {
    spinner.fail('Failed to get billing portal URL');
    const msg = (error as Error).message;
    display.error(msg);
    if (msg.includes('not setup')) {
      console.log();
      await showBillingLink('setup');
    }
    process.exit(1);
  }
}

/**
 * Open billing page directly in browser
 */
async function openBillingPage(): Promise<void> {
  display.info(`Opening ${chalk.cyan(BILLING_URL)}`);
  await openInBrowser(BILLING_URL);
}

// ============================================================================
// Command Registration
// ============================================================================

/**
 * Create billing commands
 */
export function createBillingCommands(program: Command): void {
  program
    .command('upgrade [plan]')
    .description('Upgrade the project plan with the card on file or a payment link')
    .option('--yearly', 'Pay yearly instead of monthly')
    .option('--price-id <priceId>', 'Stripe price ID, instead of a plan name')
    .option('--link', 'Create a payment link instead of charging the card on file')
    .option('--json', 'Output as JSON')
    .action(upgradePlan);

  const billingCmd = program
    .command('billing')
    .description('Manage billing, plans, and addons');

  // Usage
  billingCmd
    .command('usage')
    .description('Show project usage statistics')
    .option('--json', 'Output as JSON')
    .action(showUsage);

  // Open billing page in browser
  billingCmd
    .command('open')
    .description('Open billing page in browser')
    .action(openBillingPage);

  // Portal
  billingCmd
    .command('portal')
    .description('Open Stripe billing portal in browser')
    .action(openPortal);

  billingCmd
    .command('buy-tokens')
    .description('Buy AI tokens with the card on file or a payment link')
    .option('--pack <pack>', 'Token pack name or ID')
    .option('--link', 'Create a payment link instead of charging the card on file')
    .option('--json', 'Output as JSON')
    .action(buyTokens);

  billingCmd
    .command('payment <id>')
    .description('Check whether a payment link has been paid')
    .option('--wait', 'Wait up to 15 minutes for the payment')
    .option('--json', 'Output as JSON')
    .action(checkPayment);

  // Plans
  const plansCmd = billingCmd
    .command('plans')
    .description('Manage plan subscriptions');

  plansCmd
    .command('list')
    .alias('ls')
    .description('List available plans')
    .option('--json', 'Output as JSON')
    .action(listPlans);

  plansCmd
    .command('subscribe')
    .alias('upgrade')
    .description('Subscribe to a plan')
    .option('--price-id <priceId>', 'Stripe price ID')
    .option('--json', 'Output as JSON')
    .action(subscribePlan);

  plansCmd
    .command('cancel')
    .description('Cancel current plan subscription')
    .option('-f, --force', 'Skip confirmation')
    .action(cancelPlan);

  // Addons
  const addonsCmd = billingCmd
    .command('addons')
    .description('Manage addon subscriptions');

  addonsCmd
    .command('list')
    .alias('ls')
    .description('List available addons')
    .option('--json', 'Output as JSON')
    .action(listAddons);

  addonsCmd
    .command('subscribe')
    .alias('add')
    .description('Subscribe to an addon')
    .option('--addon-id <addonId>', 'Stripe addon/product ID')
    .option('--price-id <priceId>', 'Stripe price ID')
    .option('-q, --quantity <number>', 'Total quantity for per-unit addons (0 to cancel)')
    .option('--json', 'Output as JSON')
    .action(subscribeAddon);

  addonsCmd
    .command('cancel <addonId>')
    .alias('rm')
    .description('Cancel an addon subscription')
    .option('-f, --force', 'Skip confirmation')
    .action(cancelAddon);
}

export default { createBillingCommands };
