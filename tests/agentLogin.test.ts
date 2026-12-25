/**
 * Agent commands must not replace a person's login. No network or login needed.
 */

import { Command } from 'commander';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import type { CosmicCredentials } from '../src/types.js';

let stored: CosmicCredentials = {};
const getAgentStatus = vi.fn();

vi.mock('../src/config/store.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/config/store.js')>();
  return {
    ...actual,
    getCredentials: () => stored,
    setCredentials: (update: Partial<CosmicCredentials>) => {
      stored = { ...stored, ...update };
    },
    clearLogin: () => {
      const { accessToken: _t, expiresAt: _e, user: _u, ...rest } = stored;
      stored = rest;
    },
    setContext: vi.fn(),
    clearConfigValue: vi.fn(),
  };
});

vi.mock('../src/api/dashboard/agent.js', () => ({
  getAgentStatus,
  signupAgent: vi.fn(),
  verifyAgent: vi.fn(),
}));

const { createAgentCommands } = await import('../src/commands/agent.js');
const { checkLogin } = await import('../src/auth/manager.js');

const EMAIL = 'human@example.com';
const agent = {
  agentKey: 'agk_test',
  bucketSlug: 'agent-bucket',
  readKey: 'read',
  writeKey: 'write',
  humanEmail: EMAIL,
  authType: 'verified' as const,
};
const status = {
  auth_type: 'verified',
  claim_status: 'verified',
  plan_id: 'free',
  human_email: EMAIL,
  bucket: { slug: 'agent-bucket' },
};

async function run(command: string): Promise<void> {
  const program = new Command();
  createAgentCommands(program);
  await program.parseAsync(['node', 'cosmic', command]);
}

function login(accessToken: string, firstName: string): void {
  stored = {
    agent,
    accessToken,
    user: { id: '1', email: EMAIL, first_name: firstName, last_name: '' },
  } as CosmicCredentials;
}

beforeEach(() => {
  getAgentStatus.mockReset();
  vi.spyOn(console, 'log').mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe.each(['agent-status', 'agent-use'])('%s', (command) => {
  it('keeps an account token that has the same email as the agent', async () => {
    login('cos_account', 'Agent');
    getAgentStatus.mockResolvedValue({ ...status, access_token: 'jwt-new' });
    await run(command);
    expect(stored.accessToken).toBe('cos_account');
  });

  it('keeps an email login that has the same email as the agent', async () => {
    login('jwt-person', 'Tony');
    getAgentStatus.mockResolvedValue({ ...status, access_token: 'jwt-new' });
    await run(command);
    expect(stored.accessToken).toBe('jwt-person');
  });

  it('refreshes an agent session', async () => {
    login('jwt-old', 'Agent');
    getAgentStatus.mockResolvedValue({ ...status, access_token: 'jwt-new' });
    await run(command);
    expect(stored.accessToken).toBe('jwt-new');
  });

  it('drops the agent session once the server stops issuing one', async () => {
    login('jwt-old', 'Agent');
    getAgentStatus.mockResolvedValue(status);
    await run(command);
    expect(stored.accessToken).toBeUndefined();
    expect(stored.agent).toEqual(agent);
  });
});

it('agent-use switches the bucket while keeping an account token', async () => {
  login('cos_account', 'Tony');
  await run('agent-use');
  expect(stored).toMatchObject({ accessToken: 'cos_account', bucketSlug: 'agent-bucket' });
  expect(getAgentStatus).not.toHaveBeenCalled();
});

describe('a login for a different account', () => {
  beforeEach(() => {
    login('cos_other', 'Sam');
    stored.user!.email = 'sam@example.com';
  });

  it('is kept by agent-status', async () => {
    getAgentStatus.mockResolvedValue({ ...status, access_token: 'jwt-new' });
    await run('agent-status');
    expect(stored.accessToken).toBe('cos_other');
  });

  it('is replaced by agent-use, which switches accounts', async () => {
    getAgentStatus.mockResolvedValue({ ...status, access_token: 'jwt-new' });
    await run('agent-use');
    expect(stored.accessToken).toBe('jwt-new');
  });

  it('is kept by agent-use when the agent session has ended', async () => {
    getAgentStatus.mockResolvedValue(status);
    await run('agent-use');
    expect(stored).toMatchObject({ accessToken: 'cos_other', bucketSlug: 'agent-bucket' });
  });
});

describe('checkLogin', () => {
  const savedToken = process.env.COSMIC_TOKEN;
  beforeEach(() => {
    delete process.env.COSMIC_TOKEN;
    login('cos_account', 'Tony');
  });
  afterEach(() => {
    if (savedToken !== undefined) process.env.COSMIC_TOKEN = savedToken;
  });

  it.each([
    [200, 'valid'],
    [401, 'rejected'],
    [500, 'unknown'],
  ])('reports %i as %s', async (code, expected) => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: code })));
    expect(await checkLogin()).toBe(expected);
  });

  it('does not call a network failure a rejected login', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('offline'); }));
    expect(await checkLogin()).toBe('unknown');
  });
});
