/**
 * Prompts without a terminal: piped answers, input that ends early, and --yes.
 * Each case runs in its own process, because prompts read the real stdin.
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { spawn } from 'child_process';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { join, resolve } from 'path';
import { pathToFileURL } from 'url';
import ts from 'typescript';

// Inside node_modules so the compiled module can import enquirer.
const cache = resolve(__dirname, '../node_modules/.cache');
let dir = '';
let moduleUrl = '';

beforeAll(() => {
  mkdirSync(cache, { recursive: true });
  dir = mkdtempSync(join(cache, 'prompts-'));
  const source = readFileSync(resolve(__dirname, '../src/utils/prompts.ts'), 'utf8');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  });
  const file = join(dir, 'prompts.mjs');
  writeFileSync(file, outputText);
  moduleUrl = pathToFileURL(file).href;
});

afterAll(() => rmSync(dir, { recursive: true, force: true }));

interface Input {
  /** Written to stdin in order, with the delay before each one. */
  writes?: Array<{ text: string; after?: number }>;
  env?: Record<string, string>;
}

async function run(code: string, { writes = [], env = {} }: Input = {}) {
  const script = `
    const p = await import(${JSON.stringify(moduleUrl)});
    try {
      const value = await (async () => { ${code} })();
      console.log('\\nVALUE ' + JSON.stringify(value));
    } catch (error) {
      console.log('\\nERROR ' + error.message);
    }`;
  const child = spawn(process.execPath, ['--input-type=module', '-e', script], {
    env: { ...process.env, COSMIC_YES: '', ...env },
  });
  let output = '';
  child.stdout.on('data', (chunk) => (output += chunk));
  child.stderr.on('data', (chunk) => (output += chunk));
  child.stdin.on('error', () => {});
  const closed = new Promise<void>((done) => child.on('close', () => done()));

  for (const { text, after = 0 } of writes) {
    await new Promise((done) => setTimeout(done, after));
    child.stdin.write(text);
  }
  child.stdin.end();
  await closed;

  const value = output.match(/^VALUE (.*)$/m);
  const error = output.match(/^ERROR (.*)$/m);
  if (!value && !error) throw new Error(`The prompt never settled:\n${output}`);
  return { value: value ? JSON.parse(value[1]) : undefined, error: error?.[1] };
}

const CONFIRM = `return p.confirm({ message: 'Delete it?' });`;
const OFFER = `return p.offer({ message: 'Run it now?', initial: true });`;

describe('piped answers', () => {
  it('reads a piped yes or no', async () => {
    expect((await run(CONFIRM, { writes: [{ text: 'y\n' }] })).value).toBe(true);
    expect((await run(CONFIRM, { writes: [{ text: 'n\n' }] })).value).toBe(false);
  });

  it('reads a piped answer to an offer and a selection', async () => {
    expect((await run(OFFER, { writes: [{ text: 'y\n' }] })).value).toBe(true);
    const select = `return p.select({ message: 'Pick', choices: ['a', 'b'] });`;
    expect((await run(select, { writes: [{ text: '\n' }] })).value).toBe('a');
  });

  it('reads answers that arrive one after another', async () => {
    const code = `
      const name = await p.text({ message: 'Name', required: true });
      return [name, await p.confirm({ message: 'Sure?' })];`;
    const writes = [
      { text: 'blog\n', after: 1000 },
      { text: 'y\n', after: 1000 },
    ];
    expect((await run(code, { writes })).value).toEqual(['blog', true]);
  });
});

describe('input that ends without an answer', () => {
  it('fails a required question and names it', async () => {
    expect((await run(CONFIRM)).error).toMatch(/Delete it\?.*--yes/);
    const text = await run(`return p.text({ message: 'Name', required: true });`);
    expect(text.error).toMatch(/No answer for "Name"/);
    const select = await run(`return p.select({ message: 'Pick', choices: ['a'] });`);
    expect(select.error).toMatch(/No answer for "Pick"/);
  });

  it('skips optional text and declines offers', async () => {
    const code = `
      return [
        await p.text({ message: 'Singular (optional)' }),
        await p.text({ message: 'Emoji (optional)', initial: 'x' }),
        await p.offer({ message: 'Run it now?', initial: true }),
      ];`;
    expect((await run(code)).value).toEqual(['', 'x', false]);
  });
});

describe('--yes', () => {
  it('approves the requested action and declines offers', async () => {
    const code = `
      p.setAssumeYes(true);
      return [
        await p.confirm({ message: 'Delete it?' }),
        await p.offer({ message: 'Run it now?', initial: true }),
      ];`;
    expect((await run(code)).value).toEqual([true, false]);
  });

  it('can be set with COSMIC_YES', async () => {
    expect((await run(CONFIRM, { env: { COSMIC_YES: '1' } })).value).toBe(true);
  });
});
