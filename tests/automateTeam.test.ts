import { describe, it, expect } from 'vitest';
import { teamCapabilitiesFor, workflowStepProblem } from '../src/chat/actions.js';
import { getAgentModeSystemPrompt } from '../src/chat/prompts.js';

describe('automate creates team agents', () => {
  it('uses the capabilities the model asked for', () => {
    const caps = teamCapabilitiesFor({ capabilities: ['cms_read', 'cms_write', 'made_up'] });
    expect(caps.cms_read).toBe(true);
    expect(caps.cms_write).toBe(true);
    expect(caps.code_write).toBe(false);
    expect('made_up' in caps).toBe(false);
  });

  it('maps an older type to matching capabilities', () => {
    expect(teamCapabilitiesFor({ type: 'repository' }).code_write).toBe(true);
    expect(teamCapabilitiesFor({ type: 'computer_use' }).computer_use).toBe(true);
  });

  it('defaults to reading content', () => {
    const caps = teamCapabilitiesFor({});
    expect(caps.cms_read).toBe(true);
    expect(Object.values(caps).filter(Boolean)).toHaveLength(1);
  });

  it('rejects a workflow step with no saved agent', () => {
    expect(
      workflowStepProblem([
        { step_number: 1, name: 'Write', type: 'agent', agent_type: 'content', config: { prompt: 'x' } },
      ])
    ).toMatch(/agent_id/);
    expect(
      workflowStepProblem([
        { step_number: 1, name: 'Write', type: 'agent', config: { agent_id: '<agent-id>' } },
      ])
    ).toMatch(/agent_id/);
  });

  it('accepts steps that name a saved agent or are not agent runs', () => {
    expect(
      workflowStepProblem([
        { step_number: 1, name: 'Write', type: 'agent', config: { agent_id: 'abc123' } },
        { step_number: 2, name: 'Approve', type: 'approval_gate' },
      ])
    ).toBeNull();
  });

  it('the automate prompt no longer offers retired types', () => {
    const prompt = getAgentModeSystemPrompt('test-bucket');
    expect(prompt).not.toMatch(/agent_type: "content"/);
    expect(prompt).toMatch(/config\.agent_id/);
  });
});
