/**
 * Project API tokens
 *
 * A project token (`cos_...`, created under Project settings > API tokens) is
 * limited to the Buckets, actions, and Object Types you choose. With one set,
 * the CLI talks to the content API with that token instead of Bucket keys, so
 * an agent or CI job only gets the access the token grants.
 *
 * Priority: COSMIC_PROJECT_TOKEN env var > stored token. A project token in
 * COSMIC_TOKEN, as the SDKs and MCP server expect, is copied into
 * COSMIC_PROJECT_TOKEN at startup by `resolveEnvTokenKind`.
 */

import { getCredentialValue, setCredentials } from '../config/store.js';

const API_URLS = {
  production: 'https://api.cosmicjs.com/v3',
  staging: 'https://api.cosmic-staging.com/v3',
};

export const MIN_EXCHANGE_SECONDS = 60;
export const MAX_EXCHANGE_SECONDS = 24 * 60 * 60;

/**
 * The project token in use, if any
 */
export function getProjectToken(): string | undefined {
  const fromEnv = process.env.COSMIC_PROJECT_TOKEN?.trim();
  if (fromEnv) return fromEnv;
  return getCredentialValue('projectToken') || undefined;
}

/**
 * The Personal Access Token from COSMIC_TOKEN, if any.
 *
 * `cosmic run` sets COSMIC_TOKEN and COSMIC_PROJECT_TOKEN to the same
 * short-lived project token, so the SDKs and the CLI both pick it up. A
 * COSMIC_TOKEN equal to the project token is that project token, not a
 * Personal Access Token.
 */
export function personalTokenFromEnv(): string | undefined {
  const token = process.env.COSMIC_TOKEN;
  if (!token) return undefined;
  if (token === process.env.COSMIC_PROJECT_TOKEN) return undefined;
  return token;
}

/**
 * Whether content commands should use a project token
 */
export function isProjectTokenMode(): boolean {
  return Boolean(getProjectToken());
}

/**
 * Store a project token for content commands
 */
export function saveProjectToken(token: string, bucketSlug?: string): void {
  if (!token.startsWith('cos_')) {
    throw new Error('Invalid token format. Project tokens start with cos_');
  }
  setCredentials({
    projectToken: token,
    ...(bucketSlug ? { bucketSlug } : {}),
  });
}

/**
 * Content API base URL for the current environment
 */
export function getContentApiUrl(): string {
  if (process.env.COSMIC_CONTENT_API_URL) {
    return process.env.COSMIC_CONTENT_API_URL;
  }
  return process.env.COSMIC_API_ENV?.toLowerCase() === 'staging'
    ? API_URLS.staging
    : API_URLS.production;
}

/**
 * Parse a lifetime like "90s", "15m", "2h", or a plain number of seconds
 */
export function parseDuration(value: string): number {
  const match = /^(\d+)\s*(s|m|h)?$/.exec(value.trim());
  if (!match) {
    throw new Error(`Invalid duration "${value}". Use values like 90s, 15m, or 2h.`);
  }
  const amount = parseInt(match[1], 10);
  const unit = match[2] || 's';
  const seconds = unit === 'h' ? amount * 3600 : unit === 'm' ? amount * 60 : amount;
  if (seconds < MIN_EXCHANGE_SECONDS || seconds > MAX_EXCHANGE_SECONDS) {
    throw new Error('Lifetime must be between 60 seconds and 24 hours.');
  }
  return seconds;
}

export interface ExchangeOptions {
  bucket?: string;
  actions?: string[];
  objectTypes?: string[];
  expiresIn: number;
}

export interface ExchangedToken {
  token: string;
  expires_at: string;
  scopes: unknown;
}

/**
 * Mint a short-lived token from the project token. The new token can only
 * narrow the parent's access and lasts from one minute to one day.
 */
export async function exchangeProjectToken(
  parentToken: string,
  options: ExchangeOptions
): Promise<ExchangedToken> {
  const body: Record<string, unknown> = { expires_in: options.expiresIn };
  if (options.bucket) {
    const grant: Record<string, unknown> = { bucket: options.bucket };
    if (options.actions?.length) grant.actions = options.actions;
    if (options.objectTypes?.length) grant.object_types = options.objectTypes;
    body.scopes = [grant];
  }

  const response = await fetch(`${getContentApiUrl()}/tokens/exchange`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${parentToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });

  const data = (await response.json().catch(() => null)) as
    | (ExchangedToken & { message?: string })
    | null;

  if (!response.ok || !data?.token) {
    throw new Error(data?.message || `Token exchange failed (${response.status})`);
  }

  return data;
}

/**
 * Split a comma-separated option into trimmed values
 */
export function splitList(value?: string): string[] | undefined {
  if (!value) return undefined;
  const items = value
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
  return items.length ? items : undefined;
}
