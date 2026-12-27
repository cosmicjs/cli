/**
 * Bucket-key content commands use the content API. A working login still
 * uses the dashboard API. No network needed.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CosmicCredentials } from '../src/types.js';

let stored: CosmicCredentials = {};
let sdkAvailable = false;

vi.mock('../src/config/store.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/config/store.js')>()),
  getCredentials: () => stored,
  getCredentialValue: (key: keyof CosmicCredentials) => stored[key],
}));

vi.mock('../src/api/sdk.js', () => ({
  hasSDKClient: () => sdkAvailable,
}));

const {
  hasDashboardLogin,
  hasJwtDashboardLogin,
  shouldUseContentApi,
  isDashboardAuthError,
  withDashboardOrContentApi,
  resetStoredLoginFallbackWarning,
} = await import('../src/auth/contentApi.js');

describe('content API routing', () => {
  const saved = {
    token: process.env.COSMIC_TOKEN,
    project: process.env.COSMIC_PROJECT_TOKEN,
  };

  beforeEach(() => {
    stored = {};
    sdkAvailable = false;
    delete process.env.COSMIC_TOKEN;
    delete process.env.COSMIC_PROJECT_TOKEN;
    resetStoredLoginFallbackWarning();
  });

  afterEach(() => {
    if (saved.token === undefined) delete process.env.COSMIC_TOKEN;
    else process.env.COSMIC_TOKEN = saved.token;
    if (saved.project === undefined) delete process.env.COSMIC_PROJECT_TOKEN;
    else process.env.COSMIC_PROJECT_TOKEN = saved.project;
  });

  it('uses the dashboard API when a login is present', () => {
    stored = { accessToken: 'jwt', bucketSlug: 'blog', readKey: 'r', writeKey: 'w' };
    sdkAvailable = true;
    expect(hasDashboardLogin()).toBe(true);
    expect(shouldUseContentApi()).toBe(false);
  });

  it('treats an Account Token as a dashboard login without a JWT', () => {
    stored = { accessToken: 'cos_account', bucketSlug: 'blog', readKey: 'r', writeKey: 'w' };
    expect(hasDashboardLogin()).toBe(true);
    expect(hasJwtDashboardLogin()).toBe(false);
    expect(shouldUseContentApi()).toBe(false);
  });

  it('treats a stored JWT as a dashboard login', () => {
    stored = { accessToken: 'jwt', bucketSlug: 'blog', readKey: 'r', writeKey: 'w' };
    expect(hasJwtDashboardLogin()).toBe(true);
  });

  it('uses the content API with bucket keys and no login', () => {
    stored = { bucketSlug: 'blog', readKey: 'r', writeKey: 'w' };
    sdkAvailable = true;
    expect(hasDashboardLogin()).toBe(false);
    expect(shouldUseContentApi()).toBe(true);
  });

  it('uses the content API with a project token', () => {
    process.env.COSMIC_PROJECT_TOKEN = 'cos_project';
    stored = { accessToken: 'jwt' };
    expect(shouldUseContentApi()).toBe(true);
  });

  it('detects the dashboard auth error', () => {
    expect(isDashboardAuthError(new Error('Failed to authenticate token.'))).toBe(true);
    expect(isDashboardAuthError(new Error('Invalid API token.'))).toBe(true);
    expect(isDashboardAuthError(Object.assign(new Error('nope'), { httpStatus: 401 }))).toBe(true);
    expect(isDashboardAuthError(new Error('Object type not found'))).toBe(false);
  });

  it('retries on the content API when a stored login is rejected', async () => {
    stored = { accessToken: 'revoked', bucketSlug: 'blog', readKey: 'r', writeKey: 'w' };
    sdkAvailable = true;
    const dashboard = vi.fn(async () => {
      throw Object.assign(new Error('Invalid API token.'), { httpStatus: 401 });
    });
    const content = vi.fn(async () => 'from-keys');
    const warn = vi.spyOn(console, 'error').mockImplementation(() => {});

    await expect(withDashboardOrContentApi(dashboard, content)).resolves.toBe('from-keys');
    expect(dashboard).toHaveBeenCalledOnce();
    expect(content).toHaveBeenCalledOnce();
    expect(warn).toHaveBeenCalledWith('Stored login was rejected. Retrying with bucket keys.');
    warn.mockRestore();
  });

  it('does not fall back when COSMIC_TOKEN is rejected', async () => {
    process.env.COSMIC_TOKEN = 'cos_revoked';
    stored = { accessToken: 'jwt', bucketSlug: 'blog', readKey: 'r', writeKey: 'w' };
    sdkAvailable = true;
    const dashboard = vi.fn(async () => {
      throw Object.assign(new Error('Invalid API token.'), { httpStatus: 401 });
    });
    const content = vi.fn(async () => 'from-keys');

    await expect(withDashboardOrContentApi(dashboard, content)).rejects.toThrow(
      'Invalid API token.',
    );
    expect(content).not.toHaveBeenCalled();
  });

  it('does not hide a non-auth dashboard error', async () => {
    stored = { accessToken: 'jwt', bucketSlug: 'blog', readKey: 'r', writeKey: 'w' };
    sdkAvailable = true;
    const dashboard = vi.fn(async () => {
      throw new Error('Object type already exists');
    });
    const content = vi.fn(async () => 'from-keys');

    await expect(withDashboardOrContentApi(dashboard, content)).rejects.toThrow(
      'Object type already exists',
    );
    expect(content).not.toHaveBeenCalled();
  });
});
