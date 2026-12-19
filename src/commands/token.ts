/**
 * Token Commands
 * Mint short-lived tokens from a project token, and run a command with one
 */

import { Command } from 'commander';
import { spawn } from 'child_process';
import * as display from '../utils/display.js';
import { getCurrentBucketSlug } from '../config/store.js';
import {
  exchangeProjectToken,
  getProjectToken,
  parseDuration,
  splitList,
} from '../auth/projectToken.js';

interface ExchangeFlags {
  bucket?: string;
  actions?: string;
  types?: string;
  expires?: string;
  json?: boolean;
}

function requireProjectToken(): string {
  const token = getProjectToken();
  if (!token) {
    display.error(
      'No project token. Set COSMIC_PROJECT_TOKEN or run `cosmic login --project-token <token>`.'
    );
    process.exit(1);
  }
  return token;
}

/**
 * Exchange the project token for a short-lived one
 */
async function exchange(options: ExchangeFlags): Promise<void> {
  const parent = requireProjectToken();
  // Only send a grant when the user asked to narrow. Passing the current
  // Bucket with no actions makes the API reject the exchange.
  const narrowing = Boolean(options.bucket || options.actions || options.types);
  const bucket = options.bucket || (narrowing ? getCurrentBucketSlug() : undefined);

  if (narrowing && !options.actions) {
    display.error('Narrowing a token needs --actions. Omit --bucket and --types to keep the parent token\'s scopes.');
    process.exit(1);
  }

  if ((options.actions || options.types) && !bucket) {
    display.error('--actions and --types need a Bucket. Pass --bucket <slug>.');
    process.exit(1);
  }

  try {
    const result = await exchangeProjectToken(parent, {
      bucket,
      actions: splitList(options.actions),
      objectTypes: splitList(options.types),
      expiresIn: parseDuration(options.expires || '1h'),
    });

    if (options.json) {
      display.json(result);
      return;
    }
    // Plain output so scripts can capture it: TOKEN=$(cosmic token exchange ...)
    console.log(result.token);
    display.dim(`Expires ${result.expires_at}`);
  } catch (error) {
    display.error((error as Error).message);
    process.exit(1);
  }
}

/**
 * Build the child environment: the parent's variables, minus every Cosmic
 * credential, plus only the short-lived token and the Bucket slug.
 *
 * The token goes in both COSMIC_TOKEN (read by the SDKs and the MCP server)
 * and COSMIC_PROJECT_TOKEN (read by the CLI), so a nested `cosmic` command
 * uses the short-lived token too.
 */
export function childEnvironment(
  parentEnv: NodeJS.ProcessEnv,
  token: string,
  bucketSlug?: string
): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(parentEnv)) {
    if (key.startsWith('COSMIC_')) continue;
    env[key] = value;
  }
  env.COSMIC_TOKEN = token;
  env.COSMIC_PROJECT_TOKEN = token;
  if (bucketSlug) env.COSMIC_BUCKET_SLUG = bucketSlug;
  return env;
}

/**
 * Run a command with a fresh short-lived token
 */
async function run(
  command: string[],
  options: ExchangeFlags & { bucket?: string }
): Promise<void> {
  const parent = requireProjectToken();
  const narrowing = Boolean(options.bucket || options.actions || options.types);
  const bucket = options.bucket || getCurrentBucketSlug();

  if (command.length === 0) {
    display.error('Provide a command to run, for example: cosmic run -- node agent.js');
    process.exit(1);
  }

  if (narrowing && !options.actions) {
    display.error('Narrowing a token needs --actions. Omit --bucket and --types to keep the parent token\'s scopes.');
    process.exit(1);
  }

  if ((options.actions || options.types) && !bucket) {
    display.error('--actions and --types need a Bucket. Pass --bucket <slug>.');
    process.exit(1);
  }

  let token: string;
  try {
    const result = await exchangeProjectToken(parent, {
      bucket: narrowing ? bucket : undefined,
      actions: splitList(options.actions),
      objectTypes: splitList(options.types),
      expiresIn: parseDuration(options.expires || '30m'),
    });
    token = result.token;
  } catch (error) {
    display.error((error as Error).message);
    process.exit(1);
  }

  const child = spawn(command[0], command.slice(1), {
    stdio: 'inherit',
    env: childEnvironment(process.env, token, bucket),
  });

  child.on('error', (error) => {
    display.error(`Failed to start ${command[0]}: ${error.message}`);
    process.exit(1);
  });
  child.on('exit', (code, signal) => {
    process.exit(signal ? 1 : (code ?? 0));
  });
}

export function createTokenCommands(program: Command): void {
  const tokenCmd = program
    .command('token')
    .description('Work with project API tokens');

  tokenCmd
    .command('exchange')
    .description('Mint a short-lived token from your project token')
    .option('-b, --bucket <slug>', 'Limit the token to this Bucket (default: current Bucket)')
    .option('-a, --actions <list>', 'Comma-separated actions, for example objects:read,drafts:write')
    .option('-t, --types <list>', 'Comma-separated Object Type slugs')
    .option('-e, --expires <duration>', 'Lifetime: 60s to 24h, for example 15m or 2h', '1h')
    .option('--json', 'Print the token, expiry, and scopes as JSON')
    .action(exchange);

  program
    .command('run')
    .description('Run a command with a fresh short-lived token in COSMIC_TOKEN and COSMIC_PROJECT_TOKEN')
    .option('-b, --bucket <slug>', 'Limit the token to this Bucket (default: current Bucket)')
    .option('-a, --actions <list>', 'Comma-separated actions, for example objects:read,drafts:write')
    .option('-t, --types <list>', 'Comma-separated Object Type slugs')
    .option('-e, --expires <duration>', 'Lifetime: 60s to 24h, for example 15m or 2h', '30m')
    .argument('<command...>', 'Command to run, after --')
    .action((command: string[], options: ExchangeFlags) => run(command, options));
}

export default { createTokenCommands };
