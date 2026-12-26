/**
 * Help, hidden commands, and the flags that let scripts skip prompts.
 */

import { describe, it, expect } from 'vitest';
import { createProgram } from '../src/program.js';

function command(path: string[]) {
  let current = createProgram();
  for (const name of path) {
    const next = current.commands.find((child) => child.name() === name);
    if (!next) throw new Error(`Missing command: ${path.join(' ')}`);
    current = next;
  }
  return current;
}

describe('command cleanup', () => {
  it('lets projects create run from flags', () => {
    const create = command(['projects', 'create']);
    const flags = create.options.map((option) => option.long);
    expect(flags).toEqual(expect.arrayContaining(['--title', '--description', '--prompt', '--json']));
  });

  it('accepts team agents and the current default models', () => {
    const create = command(['agents', 'create']);
    const help = create.helpInformation();
    expect(help).toContain('team');
    expect(help).toContain('--capabilities');
    expect(help).toContain('haiku-5.5');
    expect(help).not.toContain('haiku-4.5');
  });

  it('hides duplicate commands and still registers them', () => {
    expect(command(['objects']).helpInformation()).not.toContain('types');
    expect(command(['billing', 'plans']).helpInformation()).not.toContain('subscribe');
    expect(command(['ai']).helpInformation()).not.toMatch(/\bchat\b/);
    expect(command(['objects', 'types']).name()).toBe('types');
    expect(command(['billing', 'plans', 'subscribe']).name()).toBe('subscribe');
    expect(command(['ai', 'chat']).name()).toBe('chat');
    expect(command(['ai', 'generate']).options.some((option) => option.long === '--system')).toBe(true);
  });

  it('hides chat mode flags that have shortcut commands', () => {
    const chat = command(['chat']);
    for (const flag of ['--content', '--build', '--automate', '--repo']) {
      expect(chat.options.find((option) => option.long === flag)?.hidden).toBe(true);
    }
    expect(chat.helpInformation()).not.toContain('--content');
  });

  it('labels agent signup and agent management separately', () => {
    expect(command(['agent-signup']).description()).toMatch(/Sign up as an agent/);
    expect(command(['agents']).description()).toMatch(/Manage AI agents/);
  });

  it('calls account tokens by that name', () => {
    expect(command(['login']).helpInformation()).toContain('Account Token');
    expect(command(['login']).helpInformation()).not.toContain('Personal Access Token');
  });
});
