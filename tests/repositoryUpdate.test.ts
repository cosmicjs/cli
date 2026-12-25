/**
 * `cosmic update` must commit prepared changes and show server errors. No network needed.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { streamingRepositoryUpdate } from '../src/api/dashboard/ai.js';
import { commitPendingChanges } from '../src/chat/pendingCommit.js';

const pending = {
  operations: [{ path: 'src/pages/a.astro', operation: 'create', content: 'a' }],
  commit_message: 'Add page',
  branch: 'main',
  repo_full_name: 'org/site',
};

const stream = (...events: unknown[]) =>
  new Response(events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join(''));

const update = () =>
  streamingRepositoryUpdate({
    repositoryOwner: 'org',
    repositoryName: 'site',
    bucketSlug: 'blog',
    messages: [{ role: 'user', content: 'Add a page' }],
  });

beforeEach(() => {
  vi.spyOn(console, 'log').mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('streamingRepositoryUpdate', () => {
  it('returns changes the server prepared without committing', async () => {
    vi.stubGlobal('fetch', vi.fn(async () =>
      stream({ stage: 'complete', message: 'ready', details: { commit_pending: true, pending_operations: pending } })
    ));
    const result = await update();
    expect(result.pendingOperations).toEqual(pending);
    expect(result.contentPending).toBe(false);
  });

  it('throws when the server reports an error in the stream', async () => {
    vi.stubGlobal('fetch', vi.fn(async () =>
      stream({ stage: 'error', message: 'Token usage limit reached' })
    ));
    await expect(update()).rejects.toThrow('Token usage limit reached');
  });
});

describe('commitPendingChanges', () => {
  it('sends the prepared files to the commit endpoint', async () => {
    const fetchMock = vi.fn(async () => Response.json({ success: true, data: { commit_sha: 'abc' } }));
    vi.stubGlobal('fetch', fetchMock);
    const result = await commitPendingChanges('blog', { id: 'repo1', vercelProjectId: 'prj_1' }, pending);
    expect(result.committed).toBe(true);
    const call = (fetchMock.mock.calls as unknown as [string, RequestInit][]).find(([url]) =>
      String(url).includes('/commit-pending')
    )!;
    expect(JSON.parse(call[1].body as string)).toMatchObject({
      operations: pending.operations,
      branch: 'main',
      repo_full_name: 'org/site',
      repository_id: 'repo1',
    });
  });

  it('reports a failed commit', async () => {
    vi.stubGlobal('fetch', vi.fn(async () =>
      Response.json({ success: false, message: 'No GitHub access' }, { status: 400 })
    ));
    expect((await commitPendingChanges('blog', { id: 'repo1' }, pending)).committed).toBe(false);
  });
});
