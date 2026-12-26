/**
 * Authentication Manager
 * Handles user authentication, token storage, and refresh
 */

import {
  getCredentials,
  setCredentials,
  clearCredentials,
  clearContext,
  isAuthenticated,
  getApiUrl,
} from '../config/store.js';
import { createHash } from 'crypto';
import { hostname } from 'os';
import type { CosmicUser, CosmicCredentials } from '../types.js';
import { CLI_VERSION } from '../version.js';
import { personalTokenFromEnv } from './projectToken.js';

// Token expiration buffer (refresh 5 minutes before expiry)
const TOKEN_EXPIRY_BUFFER = 5 * 60 * 1000;

// Common headers for Dashboard API requests
const getCommonHeaders = (): Record<string, string> => ({
  'Content-Type': 'application/json',
  'Origin': 'https://app.cosmicjs.com',
  'User-Agent': `CosmicCLI/${CLI_VERSION}`,
});

/**
 * Account Tokens and project tokens share the `cos_` prefix, and the
 * SDKs and MCP server read a project token from COSMIC_TOKEN. When COSMIC_TOKEN
 * holds a `cos_` token and COSMIC_PROJECT_TOKEN is unset, ask the dashboard
 * API which kind it is: it answers a project token with 403. A project token
 * is copied into COSMIC_PROJECT_TOKEN for this process. The answer is cached
 * by hash, so each token costs one request.
 */
export async function resolveEnvTokenKind(): Promise<void> {
  const token = process.env.COSMIC_TOKEN?.trim();
  if (!token?.startsWith('cos_') || process.env.COSMIC_PROJECT_TOKEN) return;

  const key = createHash('sha256').update(token).digest('hex').slice(0, 32);
  const cached = getCredentials().envTokenKinds?.[key];
  let kind = cached;

  if (!kind) {
    try {
      const response = await fetch(`${getApiUrl()}/users/get`, {
        headers: { ...getCommonHeaders(), Authorization: `Bearer ${token}` },
      });
      if (response.ok) kind = 'personal';
      else if (response.status === 403) kind = 'project';
    } catch {
      return;
    }
    if (!kind) return;
    setCredentials({
      envTokenKinds: { ...getCredentials().envTokenKinds, [key]: kind },
    });
  }

  if (kind === 'project') process.env.COSMIC_PROJECT_TOKEN = token;
}

/**
 * Verify email with verification code
 */
export async function verifyEmail(
  verificationCode: string
): Promise<{ user: CosmicUser; accessToken: string }> {
  const response = await fetch(`${getApiUrl()}/users/verifyEmail`, {
    method: 'POST',
    headers: getCommonHeaders(),
    body: JSON.stringify({ verification_code: verificationCode }),
  });

  const data = await response.json().catch(() => null);

  if (!response.ok) {
    if (process.env.DEBUG) {
      console.error('Verify email response status:', response.status);
      console.error('Verify email response data:', JSON.stringify(data, null, 2));
    }
    const message = data?.message || data?.error || `Email verification failed (${response.status})`;
    throw new Error(message);
  }

  if (!data || !data.user || !data.token) {
    throw new Error('Invalid verification response');
  }

  // Store credentials after successful verification
  const expiresAt = Date.now() + 7 * 24 * 60 * 60 * 1000;
  setCredentials({
    accessToken: data.token,
    expiresAt,
    user: data.user,
  });

  return {
    user: data.user,
    accessToken: data.token,
  };
}

/**
 * Resend verification email
 */
export async function resendVerificationEmail(email: string): Promise<void> {
  const response = await fetch(`${getApiUrl()}/users/resendVerificationEmail`, {
    method: 'POST',
    headers: getCommonHeaders(),
    body: JSON.stringify({ email }),
  });

  const data = await response.json().catch(() => null);

  if (!response.ok) {
    if (process.env.DEBUG) {
      console.error('Resend verification response status:', response.status);
      console.error('Resend verification response data:', JSON.stringify(data, null, 2));
    }
    const message = data?.message || data?.error || `Failed to resend verification email (${response.status})`;
    throw new Error(message);
  }
}

/**
 * Authenticate with email and password
 */
export async function authenticateWithPassword(
  email: string,
  password: string,
  otp?: string
): Promise<{ user: CosmicUser; accessToken: string; requires2FA?: boolean }> {
  const headers: Record<string, string> = getCommonHeaders();

  // Add OTP header if provided (for 2FA)
  if (otp) {
    headers['x-cosmic-otp'] = otp;
  }

  const response = await fetch(`${getApiUrl()}/users/authenticate`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ email, password }),
  });

  const data = await response.json().catch(() => null);

  // Check for 2FA requirement - API returns 206 with X-Cosmic-OTP header
  if (response.status === 206) {
    return {
      user: {} as CosmicUser,
      accessToken: '',
      requires2FA: true,
    };
  }

  if (!response.ok) {
    // Debug: show what we got back
    if (process.env.DEBUG) {
      console.error('Auth response status:', response.status);
      console.error('Auth response data:', JSON.stringify(data, null, 2));
    }
    const message = data?.message || data?.error || `Authentication failed (${response.status})`;
    throw new Error(message);
  }

  if (!data || !data.user || !data.token) {
    console.error('Unexpected response:', JSON.stringify(data, null, 2));
    throw new Error('Invalid authentication response');
  }

  // Store credentials
  const expiresAt = Date.now() + 7 * 24 * 60 * 60 * 1000; // 7 days default

  setCredentials({
    accessToken: data.token,
    expiresAt,
    user: data.user,
  });

  return {
    user: data.user,
    accessToken: data.token,
  };
}

/**
 * Authenticate with bucket keys (alternative to user auth)
 */
export function authenticateWithBucketKeys(
  bucketSlug: string,
  readKey: string,
  writeKey?: string
): void {
  setCredentials({
    bucketSlug,
    readKey,
    writeKey,
    // Clear user auth when using bucket keys
    accessToken: undefined,
    user: undefined,
    expiresAt: undefined,
  });
}

const DEVICE_GRANT = 'urn:ietf:params:oauth:grant-type:device_code';

type DeviceStart = {
  device_code: string;
  user_code: string;
  verification_uri: string;
  verification_uri_complete: string;
  expires_in: number;
  interval: number;
};

/**
 * Start a browser login. The CLI shows the code and polls until the person
 * approves it in the dashboard.
 */
export async function startBrowserLogin(): Promise<DeviceStart> {
  const response = await fetch(`${getApiUrl()}/cli/oauth/device`, {
    method: 'POST',
    headers: getCommonHeaders(),
    body: JSON.stringify({
      client_id: 'cosmic-cli',
      client_name: hostname() || 'Cosmic CLI',
    }),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data?.device_code || !data?.user_code) {
    throw new Error(data?.error_description || 'Could not start browser login.');
  }
  return data as DeviceStart;
}

export async function pollBrowserLogin(
  device: DeviceStart,
  { signal }: { signal?: AbortSignal } = {}
): Promise<{ user: CosmicUser; accessToken: string }> {
  const deadline = Date.now() + device.expires_in * 1000;
  let waitMs = Math.max(device.interval, 1) * 1000;
  while (Date.now() < deadline) {
    if (signal?.aborted) throw new Error('Login cancelled.');
    await new Promise((resolve) => setTimeout(resolve, waitMs));
    const response = await fetch(`${getApiUrl()}/cli/oauth/token`, {
      method: 'POST',
      headers: getCommonHeaders(),
      body: JSON.stringify({
        grant_type: DEVICE_GRANT,
        device_code: device.device_code,
        client_id: 'cosmic-cli',
      }),
    });
    const data = await response.json().catch(() => null);
    if (response.ok && data?.access_token) {
      return authenticateWithToken(data.access_token);
    }
    if (data?.error === 'authorization_pending') continue;
    if (data?.error === 'slow_down') {
      waitMs += 1000;
      continue;
    }
    throw new Error(data?.error_description || 'Browser login failed.');
  }
  throw new Error('The login expired. Run cosmic login again.');
}

/**
 * Authenticate with an Account Token (cos_ prefix).
 * Validates the token against the API, stores it, and fetches user info.
 */
export async function authenticateWithToken(
  token: string
): Promise<{ user: CosmicUser; accessToken: string }> {
  if (!token.startsWith('cos_')) {
    throw new Error('Invalid token format. Account Tokens start with cos_');
  }

  const response = await fetch(`${getApiUrl()}/users/get`, {
    headers: {
      ...getCommonHeaders(),
      Authorization: `Bearer ${token}`,
    },
  });

  const data = await response.json().catch(() => null);

  if (!response.ok) {
    const message = data?.message || data?.error || `Token authentication failed (${response.status})`;
    throw new Error(message);
  }

  if (!data?.user) {
    throw new Error('Invalid token or token has been revoked');
  }

  setCredentials({
    accessToken: token,
    expiresAt: undefined,
    user: data.user,
  });

  return {
    user: data.user,
    accessToken: token,
  };
}

/**
 * Get the current access token, refreshing if needed.
 * Priority: COSMIC_TOKEN env var > stored credentials.
 */
export async function getAccessToken(): Promise<string | undefined> {
  const personalToken = personalTokenFromEnv();
  if (personalToken) {
    return personalToken;
  }

  const creds = getCredentials();

  if (!creds.accessToken) {
    return undefined;
  }

  if (creds.accessToken.startsWith('cos_')) {
    return creds.accessToken;
  }

  // Check if JWT token needs refresh
  if (creds.expiresAt && Date.now() >= creds.expiresAt - TOKEN_EXPIRY_BUFFER) {
    return undefined;
  }

  return creds.accessToken;
}

/**
 * Get the current user
 */
export function getCurrentUser(): CosmicUser | undefined {
  return getCredentials().user;
}

/**
 * Get bucket keys for API access
 */
export function getBucketKeys(): { readKey?: string; writeKey?: string } {
  const creds = getCredentials();
  return {
    readKey: creds.readKey,
    writeKey: creds.writeKey,
  };
}

/**
 * After a login replaces another one: keep the bucket keys and context for the
 * same person, and clear them when the account changed.
 */
export function clearOtherAccountState(previousEmail: string | undefined): void {
  const { accessToken, expiresAt, user } = getCredentials();
  if (!previousEmail || !user || previousEmail.toLowerCase() === user.email.toLowerCase()) return;
  logout();
  setCredentials({ accessToken, expiresAt, user });
}

/**
 * Logout - clear all credentials and context
 */
export function logout(): void {
  clearCredentials();
  clearContext();
}

/**
 * Check if the current auth is user-based (JWT), token-based (account token), bucket-key
 * based, or agent-signup based.
 */
export function getAuthType(): 'user' | 'token' | 'bucket' | 'project' | 'agent' | 'none' {
  if (personalTokenFromEnv()) {
    return 'token';
  }

  const creds = getCredentials();

  if (creds.accessToken?.startsWith('cos_')) {
    return 'token';
  }

  if (creds.accessToken) {
    return 'user';
  }

  if (creds.bucketSlug && creds.readKey) {
    return 'bucket';
  }

  if (process.env.COSMIC_PROJECT_TOKEN || creds.projectToken) {
    return 'project';
  }

  if (creds.agent?.agentKey) {
    return 'agent';
  }

  return 'none';
}

/**
 * Validate the current authentication by making a test API call
 */
export async function validateAuth(): Promise<boolean> {
  const token = personalTokenFromEnv();
  const creds = getCredentials();
  const accessToken = token || creds.accessToken;

  if (accessToken) {
    try {
      const response = await fetch(`${getApiUrl()}/users/get`, {
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Origin': 'https://app.cosmicjs.com',
          'User-Agent': `CosmicCLI/${CLI_VERSION}`,
        },
      });

      if (response.ok) {
        const data = await response.json();
        if (data.user) {
          if (!token) {
            setCredentials({ user: data.user });
          }
          return true;
        }
      }
      return false;
    } catch {
      return false;
    }
  }

  if (creds.bucketSlug && creds.readKey) {
    return true;
  }

  if (process.env.COSMIC_PROJECT_TOKEN || creds.projectToken) {
    return true;
  }

  return false;
}

/**
 * Ask the dashboard API whether the current login still works. Unlike
 * validateAuth, this changes nothing and tells a refused login apart from a
 * network failure.
 */
export async function checkLogin(): Promise<'valid' | 'rejected' | 'unknown'> {
  const accessToken = personalTokenFromEnv() || getCredentials().accessToken;
  if (!accessToken) return 'rejected';
  try {
    const response = await fetch(`${getApiUrl()}/users/get`, {
      headers: { ...getCommonHeaders(), Authorization: `Bearer ${accessToken}` },
    });
    if (response.ok) return 'valid';
    return response.status === 401 || response.status === 403 ? 'rejected' : 'unknown';
  } catch {
    return 'unknown';
  }
}

/**
 * Get auth headers for API requests.
 * Priority: COSMIC_TOKEN env var > stored credentials.
 */
export function getAuthHeaders(): Record<string, string> {
  const headers: Record<string, string> = {};

  const personalToken = personalTokenFromEnv();
  if (personalToken) {
    headers['Authorization'] = `Bearer ${personalToken}`;
    return headers;
  }

  const creds = getCredentials();

  if (creds.accessToken) {
    headers['Authorization'] = `Bearer ${creds.accessToken}`;
  } else if (creds.writeKey) {
    headers['Authorization'] = creds.writeKey;
  }

  return headers;
}

/**
 * Get query params for read-only API requests (bucket key auth)
 */
export function getReadQueryParams(): Record<string, string> {
  const creds = getCredentials();
  const params: Record<string, string> = {};

  if (creds.readKey) {
    params['read_key'] = creds.readKey;
  }

  return params;
}

export default {
  verifyEmail,
  resendVerificationEmail,
  authenticateWithPassword,
  authenticateWithToken,
  startBrowserLogin,
  pollBrowserLogin,
  authenticateWithBucketKeys,
  getAccessToken,
  getCurrentUser,
  getBucketKeys,
  logout,
  getAuthType,
  validateAuth,
  getAuthHeaders,
  getReadQueryParams,
  isAuthenticated,
};
