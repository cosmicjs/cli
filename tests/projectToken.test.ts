/**
 * Unit tests for project token helpers. No network or login needed.
 */

import { describe, it, expect, afterEach, vi } from 'vitest';
import {
  parseDuration,
  splitList,
  exchangeProjectToken,
  personalTokenFromEnv,
} from '../src/auth/projectToken.js';
import { childEnvironment } from '../src/commands/token.js';

describe('parseDuration', () => {
  it('parses seconds, minutes, and hours', () => {
    expect(parseDuration('90s')).toBe(90);
    expect(parseDuration('15m')).toBe(900);
    expect(parseDuration('2h')).toBe(7200);
    expect(parseDuration('120')).toBe(120);
  });

  it('rejects lifetimes outside one minute to one day', () => {
    expect(() => parseDuration('30s')).toThrow(/between 60 seconds and 24 hours/);
    expect(() => parseDuration('25h')).toThrow(/between 60 seconds and 24 hours/);
  });

  it('rejects unparseable values', () => {
    expect(() => parseDuration('soon')).toThrow(/Invalid duration/);
    expect(() => parseDuration('1d')).toThrow(/Invalid duration/);
  });
});

describe('personalTokenFromEnv', () => {
  const saved = { token: process.env.COSMIC_TOKEN, project: process.env.COSMIC_PROJECT_TOKEN };

  afterEach(() => {
    if (saved.token === undefined) delete process.env.COSMIC_TOKEN;
    else process.env.COSMIC_TOKEN = saved.token;
    if (saved.project === undefined) delete process.env.COSMIC_PROJECT_TOKEN;
    else process.env.COSMIC_PROJECT_TOKEN = saved.project;
  });

  it('returns a Personal Access Token', () => {
    process.env.COSMIC_TOKEN = 'cos_personal';
    delete process.env.COSMIC_PROJECT_TOKEN;
    expect(personalTokenFromEnv()).toBe('cos_personal');
  });

  it('ignores COSMIC_TOKEN when it is the project token cosmic run passed down', () => {
    process.env.COSMIC_TOKEN = 'cos_child';
    process.env.COSMIC_PROJECT_TOKEN = 'cos_child';
    expect(personalTokenFromEnv()).toBeUndefined();
  });
});

describe('splitList', () => {
  it('splits and trims comma-separated values', () => {
    expect(splitList('objects:read, drafts:write')).toEqual(['objects:read', 'drafts:write']);
  });

  it('returns undefined for empty input', () => {
    expect(splitList(undefined)).toBeUndefined();
    expect(splitList(' , ')).toBeUndefined();
  });
});

describe('childEnvironment', () => {
  it('removes every Cosmic credential and passes only the short-lived token', () => {
    const env = childEnvironment(
      {
        PATH: '/usr/bin',
        HOME: '/Users/me',
        COSMIC_PROJECT_TOKEN: 'cos_parent',
        COSMIC_TOKEN: 'cos_personal',
        COSMIC_WRITE_KEY: 'write-key',
        COSMIC_READ_KEY: 'read-key',
      },
      'cos_child',
      'my-blog'
    );

    expect(env).toEqual({
      PATH: '/usr/bin',
      HOME: '/Users/me',
      COSMIC_TOKEN: 'cos_child',
      COSMIC_PROJECT_TOKEN: 'cos_child',
      COSMIC_BUCKET_SLUG: 'my-blog',
    });
  });
});

describe('exchangeProjectToken', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('sends a narrowed grant and returns the new token', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ token: 'cos_child', expires_at: '2026-12-19T00:00:00Z', scopes: [] }),
    });
    vi.stubGlobal('fetch', fetchMock);

    const result = await exchangeProjectToken('cos_parent', {
      bucket: 'my-blog',
      actions: ['objects:read', 'drafts:write'],
      objectTypes: ['posts'],
      expiresIn: 900,
    });

    expect(result.token).toBe('cos_child');
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toMatch(/\/tokens\/exchange$/);
    expect(init.headers.Authorization).toBe('Bearer cos_parent');
    expect(JSON.parse(init.body)).toEqual({
      expires_in: 900,
      scopes: [
        { bucket: 'my-blog', actions: ['objects:read', 'drafts:write'], object_types: ['posts'] },
      ],
    });
  });

  it('copies the parent scopes when no Bucket is given', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ token: 'cos_child', expires_at: 'x', scopes: [] }),
    });
    vi.stubGlobal('fetch', fetchMock);

    await exchangeProjectToken('cos_parent', { expiresIn: 3600 });

    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ expires_in: 3600 });
  });

  it('surfaces the API error message', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 403,
        json: async () => ({ message: 'Requested scopes exceed the parent token.' }),
      })
    );

    await expect(
      exchangeProjectToken('cos_parent', { bucket: 'my-blog', actions: ['objects:write'], expiresIn: 900 })
    ).rejects.toThrow('Requested scopes exceed the parent token.');
  });
});
