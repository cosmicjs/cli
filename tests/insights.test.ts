/**
 * Insights date ranges, limits, and command registration.
 */

import { describe, it, expect, vi, afterEach } from 'vitest';
import { createProgram } from '../src/program.js';
import { parseLimit, resolveRange } from '../src/commands/insights.js';

afterEach(() => {
  vi.useRealTimers();
});

describe('insights date range', () => {
  it('defaults to the last 7 days, including today, in UTC', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-28T23:30:00Z'));
    expect(resolveRange({})).toEqual({ start: '2026-12-22', end: '2026-12-28' });
  });

  it('supports --today and --days', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-28T01:00:00Z'));
    expect(resolveRange({ today: true })).toEqual({ start: '2026-12-28', end: '2026-12-28' });
    expect(resolveRange({ days: '30' })).toEqual({ start: '2026-11-29', end: '2026-12-28' });
  });

  it('fills in a missing --start or --end', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-28T01:00:00Z'));
    expect(resolveRange({ start: '2026-12-01' })).toEqual({ start: '2026-12-01', end: '2026-12-28' });
    expect(resolveRange({ end: '2026-12-10' })).toEqual({ start: '2026-12-04', end: '2026-12-10' });
  });

  it('rejects mixed or malformed ranges', () => {
    expect(() => resolveRange({ today: true, days: '3' })).toThrow(/--today/);
    expect(() => resolveRange({ days: '3', start: '2026-12-01' })).toThrow(/--days/);
    expect(() => resolveRange({ days: '0' })).toThrow(/--days/);
    expect(() => resolveRange({ start: 'yesterday' })).toThrow(/--start/);
    expect(() => resolveRange({ start: '2026-12-10', end: '2026-12-01' })).toThrow(/--start/);
  });
});

describe('insights limit', () => {
  it('accepts whole numbers and rejects the rest', () => {
    expect(parseLimit(undefined)).toBeUndefined();
    expect(parseLimit('25')).toBe(25);
    expect(() => parseLimit('2.5')).toThrow(/--limit/);
    expect(() => parseLimit('0')).toThrow(/--limit/);
  });
});

describe('insights commands', () => {
  it('registers the overview and each report with --json and --project', () => {
    const insights = createProgram().commands.find((command) => command.name() === 'insights');
    expect(insights).toBeDefined();
    const commands = [insights!, ...(insights?.commands ?? [])];
    expect(commands.map((command) => command.name())).toEqual([
      'insights',
      'pages',
      'sources',
      'events',
    ]);
    for (const command of commands) {
      const flags = command.options.map((option) => option.long);
      expect(flags).toContain('--json');
      expect(flags).toContain('--project');
      expect(flags).toContain('--bucket');
    }
  });
});
