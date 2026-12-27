/**
 * When content commands should talk to the content API.
 *
 * A login still uses the dashboard API, which is the current path and returns
 * uncached reads. Bucket keys alone, or a project token, use the content API.
 * If a stored login is rejected and bucket keys are present, the caller can
 * retry on the content API. An explicit COSMIC_TOKEN never falls back.
 */

import { getCredentials } from '../config/store.js';
import { hasSDKClient } from '../api/sdk.js';
import { isProjectTokenMode, personalTokenFromEnv } from './projectToken.js';

export function hasDashboardLogin(): boolean {
  if (personalTokenFromEnv()) return true;
  return Boolean(getCredentials().accessToken);
}

/**
 * Workers dashboard upload only accepts a user JWT. Account Tokens work on
 * the dashboard API, so media upload with those tokens uses the content API.
 */
export function hasJwtDashboardLogin(): boolean {
  const envToken = personalTokenFromEnv();
  if (envToken) return !envToken.startsWith('cos_');
  const token = getCredentials().accessToken;
  return Boolean(token) && !token.startsWith('cos_');
}

export function shouldUseContentApi(): boolean {
  if (isProjectTokenMode()) return true;
  return !hasDashboardLogin() && hasSDKClient();
}

export function isDashboardAuthError(error: unknown): boolean {
  const err = error as { httpStatus?: number; status?: number };
  if (err?.httpStatus === 401 || err?.status === 401) return true;
  const message = error instanceof Error ? error.message : String(error);
  return /failed to authenticate token|invalid api token/i.test(message);
}

let warnedStoredLoginFallback = false;

export function resetStoredLoginFallbackWarning(): void {
  warnedStoredLoginFallback = false;
}

export async function withDashboardOrContentApi<T>(
  dashboard: () => Promise<T>,
  content: () => Promise<T>,
): Promise<T> {
  if (shouldUseContentApi()) return content();
  try {
    return await dashboard();
  } catch (error) {
    const storedLogin = Boolean(getCredentials().accessToken) && !personalTokenFromEnv();
    if (storedLogin && hasSDKClient() && isDashboardAuthError(error)) {
      if (!warnedStoredLoginFallback) {
        warnedStoredLoginFallback = true;
        console.error('Stored login was rejected. Retrying with bucket keys.');
      }
      return content();
    }
    throw error;
  }
}
