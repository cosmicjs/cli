/**
 * AI Error Handling Utilities
 * Centralized detection and handling of AI token limit / payment errors
 */

import chalk from 'chalk';

const BILLING_URL = 'https://app.cosmicjs.com/account/billing';

/**
 * Error patterns that indicate an AI token limit or payment-required issue.
 * The backend returns 402 PaymentRequired with these message patterns.
 */
const TOKEN_LIMIT_PATTERNS = ['token usage limit', 'insufficient_credits'];

const PAYMENT_PATTERNS = [...TOKEN_LIMIT_PATTERNS, 'payment required'];

/** True when the message says tokens ran out, not some other plan limit */
function isOutOfTokens(message: string): boolean {
  const text = message.toLowerCase();
  return TOKEN_LIMIT_PATTERNS.some((pattern) => text.includes(pattern));
}

/** True when a free project asked for a model that needs a paid plan. */
export function isPremiumModelError(error: unknown): boolean {
  if (!isAIPaymentError(error)) return false;
  return /needs a paid plan/i.test(getErrorMessage(error));
}

/**
 * Check if an error is a payment-required (402) error from an AI request. Being
 * out of tokens is one cause. A premium model on a free plan and an unclaimed
 * project are others.
 */
export function isAIPaymentError(error: unknown): boolean {
  if (!error) return false;

  const message = getErrorMessage(error);

  // Check message patterns
  for (const pattern of PAYMENT_PATTERNS) {
    if (message.toLowerCase().includes(pattern)) {
      return true;
    }
  }

  // Check for HTTP 402 status in the error
  if (typeof error === 'object' && error !== null) {
    const errObj = error as {
      status?: number;
      statusCode?: number;
      response?: { status?: number };
    };
    if (
      errObj.status === 402 ||
      errObj.statusCode === 402 ||
      errObj.response?.status === 402
    ) {
      return true;
    }
  }

  // Check for "HTTP error: 402" in the message (from our streaming API)
  if (message.includes('HTTP error: 402')) {
    return true;
  }

  return false;
}

/**
 * Extract the error message from various error types.
 */
function getErrorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === 'string') return error;
  if (typeof error === 'object' && error !== null) {
    const obj = error as Record<string, unknown>;
    const body = (obj.response as { data?: { message?: string } } | undefined)?.data;
    return (
      body?.message ||
      (obj.message as string) ||
      (obj.error as string) ||
      ''
    );
  }
  return String(error);
}

/**
 * Explain a payment-required error: upgrade options when tokens ran out, or
 * the API's own reason for anything else.
 * Used across all CLI commands and the chat REPL.
 *
 * @param error - The original error (used to extract details)
 * @param context - Optional context like { model } for richer messaging
 */
export function showAIPaymentError(
  error?: unknown,
  context?: { model?: string }
): void {
  const message = error ? getErrorMessage(error) : '';

  if (message && !isOutOfTokens(message)) {
    console.log();
    console.log(chalk.red(`✗ ${message}`));
    if (/\bpaid plan\b/i.test(message)) {
      console.log();
      console.log(chalk.dim('  Upgrade:              ') + chalk.cyan('cosmic upgrade'));
      console.log(chalk.dim('  Use another model:    ') + chalk.cyan('--model <model>'));
    }
    console.log();
    return;
  }

  console.log();
  console.log(chalk.red('✗ AI Token Limit Reached'));
  console.log();
  console.log(chalk.dim('  Your AI token usage limit has been exceeded.'));

  // If the backend included model/tier info, show it
  const tierMatch = message.match(/Model\s+(\S+)\s+\((\w+)\s+tier,\s+(\d+)x\s+cost\)/i);
  if (tierMatch) {
    console.log(chalk.dim(`  Model "${tierMatch[1]}" is ${tierMatch[2]} tier (${tierMatch[3]}x token cost).`));
  } else if (context?.model) {
    console.log(chalk.dim(`  Current model: "${context.model}"`));
  }

  // The API adds this when the limit belongs to a workspace.
  const target = message.includes('--workspace') ? ' --workspace' : '';

  console.log();
  console.log(chalk.yellow('  Upgrade options:'));
  console.log(chalk.dim('  1. Add more AI tokens:          ') + chalk.cyan(`cosmic billing buy-tokens${target}`));
  console.log(chalk.dim('  2. Upgrade your plan:            ') + chalk.cyan(`cosmic upgrade${target}`));
  console.log(chalk.dim('  3. Use a lighter model:          ') + chalk.cyan('cosmic config set defaultModel <model>'));
  console.log(chalk.dim('  4. View current usage:           ') + chalk.cyan('cosmic billing usage'));
  console.log(chalk.dim('  5. Open billing in browser:      ') + chalk.cyan(BILLING_URL));
  console.log();
}

/**
 * Open the billing page in the system browser.
 */
export async function openBillingPage(): Promise<void> {
  try {
    const { exec } = await import('child_process');
    const platform = process.platform;
    const cmd =
      platform === 'darwin' ? 'open' : platform === 'win32' ? 'start' : 'xdg-open';
    exec(`${cmd} "${BILLING_URL}"`);
  } catch {
    // Silently fail if can't open browser
  }
}

export default { isAIPaymentError, showAIPaymentError, openBillingPage };
