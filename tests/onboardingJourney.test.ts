/**
 * Fixes from a full signup-to-deploy run by an agent. No network or login needed.
 */

import { mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const http = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), put: vi.fn(), del: vi.fn(), patch: vi.fn() }));
vi.mock('../src/api/client.js', () => http);

import { executeOperations, getPendingOperations } from '../src/api/dashboard/agents.js';
import { cancelExecution, listExecutions } from '../src/api/dashboard/workflows.js';
import { agentToWorkflowStep, parseScheduleType } from '../src/commands/workflows.js';
import {
  checkBuildRequirements,
  pickRepoName,
  resolveOutputDir,
  toRepoSlug,
  writeAppFiles,
} from '../src/chat/appBuild.js';
import { isAIPaymentError, isPremiumModelError, showAIPaymentError } from '../src/utils/aiErrors.js';
import { resolveDefaultModel } from '../src/config/store.js';
import type { Agent } from '../src/types.js';

beforeEach(() => vi.resetAllMocks());
afterEach(() => vi.restoreAllMocks());

describe('approving agent operations', () => {
  it('reads the nested pending operations', async () => {
    const pending = { object_types: [], objects: [{ type: 'create' }], env_vars: [] };
    http.get.mockResolvedValue({ success: true, data: { pending_operations: pending } });
    expect(await getPendingOperations('blog', 'a1', 'e1')).toEqual(pending);
  });

  it('does not treat an unexpected response as nothing to approve', async () => {
    http.get.mockResolvedValue({ success: true });
    await expect(getPendingOperations('blog', 'a1', 'e1')).rejects.toThrow('did not return');
  });

  it('sends the lists at the top level and returns what ran', async () => {
    http.post.mockResolvedValue({ success: true, data: { objects: [{}], errors: [{ error: 'Slug taken' }] } });
    const result = await executeOperations('blog', 'a1', 'e1', { objects: [0, 1] });
    expect(http.post.mock.calls[0][1]).toEqual({ objects: [0, 1] });
    expect(result.objects).toHaveLength(1);
    expect(result.errors[0].error).toBe('Slug taken');
  });
});

describe('workflows', () => {
  it('reads nested executions', async () => {
    http.get.mockResolvedValue({ success: true, data: { executions: [{ id: 'x1' }], total: 7 } });
    expect(await listExecutions('blog')).toEqual({ executions: [{ id: 'x1' }], total: 7 });
    http.post.mockResolvedValue({ success: true, data: { execution: { id: 'x1', status: 'cancelled' } } });
    expect((await cancelExecution('blog', 'x1')).status).toBe('cancelled');
  });

  it('points a step at the team agent by ID', () => {
    const agent = { id: 'a1', agent_name: 'Editor', agent_type: 'team', prompt: 'Edit' } as unknown as Agent;
    expect(agentToWorkflowStep(agent, 2)).toMatchObject({
      step_number: 2,
      agent_type: 'team',
      config: { agent_id: 'a1', prompt: 'Edit' },
    });
    expect(() => agentToWorkflowStep({ ...agent, agent_type: 'content' } as Agent, 1)).toThrow('content agent');
  });

  it('accepts the API schedule types and the earlier names', () => {
    expect(['manual', 'scheduled', 'event', 'cron', 'event_triggered'].map(parseScheduleType)).toEqual([
      'manual', 'scheduled', 'event', 'scheduled', 'event',
    ]);
    expect(() => parseScheduleType('daily')).toThrow('Invalid schedule type');
  });
});

describe('build checks', () => {
  const api = (connected: boolean, available = true) => ({
    getGithubConnection: vi.fn(async () => ({ connected })),
    checkRepoAvailability: vi.fn(async () => ({
      success: true,
      github_repository: { available, message: 'Name taken', suggestions: ['blog-2'] },
    })),
  });
  const approved = { unattended: true, approved: true };

  it('needs approval to create a repository, but not to save files', async () => {
    const waiting = { unattended: true, approved: false };
    await expect(checkBuildRequirements({}, waiting, api(true))).rejects.toThrow('--yes');
    await expect(checkBuildRequirements({ repo: false }, waiting, api(true))).resolves.toBeUndefined();
  });

  it('stops before generating when the repository cannot be created as asked', async () => {
    await expect(checkBuildRequirements({ private: true }, approved, api(false))).rejects.toThrow('/auth/github');
    await expect(checkBuildRequirements({ repoName: 'blog' }, approved, api(true, false))).rejects.toThrow(
      'Name taken Try: blog-2'
    );
  });

  it('says where the repository goes when GitHub is not connected', async () => {
    expect(await checkBuildRequirements({}, approved, api(false))).toContain('public');
    expect(await checkBuildRequirements({}, approved, api(true))).toBeUndefined();
  });

  it('picks a free name without asking', async () => {
    expect(await pickRepoName('My Blog!', api(true))).toBe('my-blog');
    expect(await pickRepoName('My Blog!', api(true, false))).toBe('blog-2');
    expect(toRepoSlug('  A & B  ')).toBe('a-b');
  });
});

describe('saving generated files', () => {
  let dir = '';
  beforeEach(() => (dir = mkdtempSync(join(tmpdir(), 'cosmic-build-'))));
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('writes nested files', () => {
    expect(writeAppFiles({ 'package.json': '{}', 'src/a.ts': 'a' }, join(dir, 'app'))).toBe(2);
    expect(readFileSync(join(dir, 'app/src/a.ts'), 'utf8')).toBe('a\n');
  });

  it('writes nothing when a path leaves the folder', () => {
    const out = join(dir, 'app');
    expect(() => writeAppFiles({ 'ok.ts': 'a', '../evil.ts': 'b' }, out)).toThrow('outside');
    expect(existsSync(out)).toBe(false);
  });

  it('does not write into a folder that has files', () => {
    writeFileSync(join(dir, 'mine.txt'), 'x');
    expect(() => resolveOutputDir(dir, 'app')).toThrow('not empty');
  });
});

describe('AI payment errors', () => {
  const shown = (error: unknown) => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    showAIPaymentError(error);
    return log.mock.calls.flat().join('\n');
  };

  it('shows the reason when tokens are not the problem', () => {
    const premium = { status: 402, message: 'claude-opus-5-6 needs a paid plan, an add-on, or AI tokens.' };
    expect(isAIPaymentError(premium)).toBe(true);
    expect(shown(premium)).toContain('needs a paid plan');
    const unclaimed = shown({ status: 402, message: 'AI generation is disabled on unclaimed agent buckets.' });
    expect(unclaimed).toContain('unclaimed');
    expect(unclaimed).not.toContain('Token Limit');
  });

  it('keeps the token advice when tokens ran out', () => {
    expect(shown({ status: 402, message: 'AI token usage limit reached' })).toContain('buy-tokens');
  });

  it('recognizes a premium model rejection', () => {
    expect(
      isPremiumModelError({
        status: 402,
        message: 'claude-opus-5-6 needs a paid plan, an add-on, or AI tokens.',
      }),
    ).toBe(true);
    expect(isPremiumModelError({ status: 402, message: 'AI token usage limit reached' })).toBe(false);
  });
});

describe('default model for agent sessions', () => {
  it('uses a free-plan model until the human claims the project', () => {
    expect(resolveDefaultModel('claude-opus-5-6', 'verified')).toBe('claude-sonnet-5-6');
    expect(resolveDefaultModel('claude-opus-5-6', 'unclaimed')).toBe('claude-sonnet-5-6');
    expect(resolveDefaultModel('claude-opus-5-6')).toBe('claude-opus-5-6');
    expect(resolveDefaultModel('claude-haiku-5-5', 'verified')).toBe('claude-haiku-5-5');
  });
});
