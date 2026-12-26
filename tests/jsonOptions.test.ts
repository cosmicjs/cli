/**
 * Every command that returns data or changes something must accept --json.
 * Interactive and browser-only commands are listed as exemptions.
 */

import { describe, it, expect } from 'vitest';
import type { Command } from 'commander';
import { createProgram } from '../src/program.js';

const EXEMPT = new Set([
  'chat',
  'content',
  'build',
  'automate',
  'update',
  'shell',
  'login',
  'logout',
  'signup',
  'verify',
  'resend-verification',
  'cd',
  'use',
  'billing open',
  'billing portal',
  'api',
  'run',
]);

function commandPath(command: Command): string {
  const names: string[] = [];
  let current: Command | null = command;
  while (current && current.parent) {
    names.unshift(current.name());
    current = current.parent;
  }
  return names.join(' ');
}

function walk(command: Command, missing: string[]): void {
  const children = command.commands.filter((child) => child.name() !== 'help');
  if (children.length === 0) {
    const path = commandPath(command);
    if (!path || EXEMPT.has(path)) return;
    const hasJson = command.options.some((option) => option.long === '--json');
    if (!hasJson) missing.push(path);
    return;
  }
  for (const child of children) walk(child, missing);
}

describe('--json coverage', () => {
  it('is present on every data or mutation command', () => {
    const missing: string[] = [];
    walk(createProgram(), missing);
    expect(missing, `Add --json to: ${missing.join(', ')}`).toEqual([]);
  });
});
