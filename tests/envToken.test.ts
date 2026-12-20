/**
 * Unit tests for telling a project token in COSMIC_TOKEN apart from a
 * Personal Access Token. No network or login needed.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import type { CosmicCredentials } from '../src/types.js';

let stored: CosmicCredentials = {};

vi.mock('../src/config/store.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/config/store.js')>();
  return {
    ...actual,
    getCredentials: () => stored,
    setCredentials: (update: Partial<CosmicCredentials>) => {
      stored = { ...stored, ...update };
    },
  };
});

const { resolveEnvTokenKind } = await import('../src/auth/manager.js');

const saved = {
  token: process.env.COSMIC_TOKEN,
  project: process.env.COSMIC_PROJECT_TOKEN,
};

function respondWith(status: number) {
  return vi.fn(async () => new Response('{}', { status }));
}

describe('resolveEnvTokenKind', () => {
  beforeEach(() => {
    stored = {};
    delete process.env.COSMIC_PROJECT_TOKEN;
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    if (saved.token === undefined) delete process.env.COSMIC_TOKEN;
    else process.env.COSMIC_TOKEN = saved.token;
    if (saved.project === undefined) delete process.env.COSMIC_PROJECT_TOKEN;
    else process.env.COSMIC_PROJECT_TOKEN = saved.project;
  });

  it('treats a token the dashboard API refuses with 403 as a project token', async () => {
    process.env.COSMIC_TOKEN = 'cos_project';
    vi.stubGlobal('fetch', respondWith(403));
    await resolveEnvTokenKind();
    expect(process.env.COSMIC_PROJECT_TOKEN).toBe('cos_project');
  });

  it('leaves a Personal Access Token alone', async () => {
    process.env.COSMIC_TOKEN = 'cos_personal';
    vi.stubGlobal('fetch', respondWith(200));
    await resolveEnvTokenKind();
    expect(process.env.COSMIC_PROJECT_TOKEN).toBeUndefined();
  });

  it('caches the answer so each token costs one request', async () => {
    process.env.COSMIC_TOKEN = 'cos_project';
    const fetchMock = respondWith(403);
    vi.stubGlobal('fetch', fetchMock);
    await resolveEnvTokenKind();
    delete process.env.COSMIC_PROJECT_TOKEN;
    await resolveEnvTokenKind();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(process.env.COSMIC_PROJECT_TOKEN).toBe('cos_project');
    expect(JSON.stringify(stored)).not.toContain('cos_project');
  });

  it('does not cache an invalid token or a network failure', async () => {
    process.env.COSMIC_TOKEN = 'cos_expired';
    vi.stubGlobal('fetch', respondWith(401));
    await resolveEnvTokenKind();
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('offline'); }));
    await resolveEnvTokenKind();
    expect(process.env.COSMIC_PROJECT_TOKEN).toBeUndefined();
    expect(stored.envTokenKinds).toBeUndefined();
  });

  it('skips the check for JWTs and when COSMIC_PROJECT_TOKEN is set', async () => {
    const fetchMock = respondWith(403);
    vi.stubGlobal('fetch', fetchMock);
    process.env.COSMIC_TOKEN = 'eyJhbGciOi.jwt';
    await resolveEnvTokenKind();
    process.env.COSMIC_TOKEN = 'cos_personal';
    process.env.COSMIC_PROJECT_TOKEN = 'cos_other';
    await resolveEnvTokenKind();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(process.env.COSMIC_PROJECT_TOKEN).toBe('cos_other');
  });
});
