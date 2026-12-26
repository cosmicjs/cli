/**
 * Logging in again keeps the same person's bucket keys. No network needed.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CosmicCredentials, CosmicUser } from '../src/types.js';

let stored: CosmicCredentials = {};
const clearContext = vi.fn();

vi.mock('../src/config/store.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/config/store.js')>()),
  getCredentials: () => stored,
  setCredentials: (update: Partial<CosmicCredentials>) => {
    stored = { ...stored, ...update };
  },
  clearCredentials: () => {
    stored = {};
  },
  clearContext,
}));

const { clearOtherAccountState } = await import('../src/auth/manager.js');

describe('clearOtherAccountState', () => {
  beforeEach(() => {
    clearContext.mockReset();
    stored = {
      accessToken: 'new',
      user: { email: 'me@example.com' } as CosmicUser,
      bucketSlug: 'blog',
      readKey: 'r',
      writeKey: 'w',
    };
  });

  it('keeps bucket keys and context for the same account', () => {
    clearOtherAccountState('Me@example.com');
    expect(stored).toMatchObject({ accessToken: 'new', readKey: 'r', writeKey: 'w' });
    expect(clearContext).not.toHaveBeenCalled();
  });

  it('clears them when the account changed', () => {
    clearOtherAccountState('other@example.com');
    expect(stored.accessToken).toBe('new');
    expect(stored.readKey).toBeUndefined();
    expect(clearContext).toHaveBeenCalled();
  });
});
