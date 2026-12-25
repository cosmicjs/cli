/**
 * Which credentials `cosmic api` accepts. No network or login needed.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import type { CosmicCredentials } from '../src/types.js';

let stored: CosmicCredentials = {};

vi.mock('../src/config/store.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/config/store.js')>();
  return {
    ...actual,
    getCredentials: () => stored,
    getCredentialValue: (key: keyof CosmicCredentials) => stored[key],
  };
});

const { requireAccountAuth } = await import('../src/commands/api.js');

describe('requireAccountAuth', () => {
  beforeEach(() => {
    stored = {};
    vi.stubEnv('COSMIC_TOKEN', '');
    vi.stubEnv('COSMIC_PROJECT_TOKEN', '');
  });

  afterEach(() => vi.unstubAllEnvs());

  it('accepts a login, with or without a saved project token', () => {
    stored = { accessToken: 'jwt' };
    expect(() => requireAccountAuth()).not.toThrow();
    stored = { accessToken: 'jwt', projectToken: 'cos_project' };
    expect(() => requireAccountAuth()).not.toThrow();
  });

  it('accepts an account token from the environment', () => {
    vi.stubEnv('COSMIC_TOKEN', 'cos_account');
    vi.stubEnv('COSMIC_PROJECT_TOKEN', 'cos_project');
    expect(() => requireAccountAuth()).not.toThrow();
  });

  it('refuses a project token on its own', () => {
    stored = { projectToken: 'cos_project' };
    expect(() => requireAccountAuth()).toThrow(/project token/);
  });

  it('does not fall back to the login under a project token from the environment', () => {
    stored = { accessToken: 'jwt' };
    vi.stubEnv('COSMIC_TOKEN', 'cos_project');
    vi.stubEnv('COSMIC_PROJECT_TOKEN', 'cos_project');
    expect(() => requireAccountAuth()).toThrow(/project token/);
  });

  it('refuses bucket keys and no login', () => {
    stored = { bucketSlug: 'blog', readKey: 'read', writeKey: 'write' };
    expect(() => requireAccountAuth()).toThrow(/Not authenticated/);
    stored = {};
    expect(() => requireAccountAuth()).toThrow(/Not authenticated/);
  });
});
