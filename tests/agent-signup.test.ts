import { afterEach, describe, expect, it, vi } from 'vitest';
import { isSignupHeld, signupAgent } from '../src/api/dashboard/agent.js';

const request = {
  human_email: 'tony@example.com',
  project_name: 'Recipe Blog',
  agent_id: 'my-agent',
};

const respond = (status: number, body: unknown) =>
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(JSON.stringify(body), { status })),
  );

describe('signupAgent', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('recognizes a signup that a person has to confirm', async () => {
    respond(202, {
      status: 'human_confirmation_required',
      code: 'human_confirmation_required',
      message: 'A person must confirm this signup.',
    });
    expect(isSignupHeld(await signupAgent(request))).toBe(true);
  });

  it('does not treat a created project as held', async () => {
    respond(200, { auth_type: 'unclaimed', agent_key: 'agk_test' });
    expect(isSignupHeld(await signupAgent(request))).toBe(false);
  });

  it('keeps the API guidance on an error', async () => {
    respond(409, {
      message: 'A Cosmic account already exists for this email.',
      code: 'user_already_exists',
      next_step: 'Ask the human to log in.',
    });
    await expect(signupAgent(request)).rejects.toMatchObject({
      status: 409,
      code: 'user_already_exists',
      body: { next_step: 'Ask the human to log in.' },
    });
  });
});
