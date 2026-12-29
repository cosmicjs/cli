/**
 * Agent Signup Commands
 *
 * `cosmic agent-signup`  : provision an unclaimed Cosmic project + bucket
 *                          tied to a human's email.
 * `cosmic agent-verify`  : submit the 6-digit OTP from the claim email.
 * `cosmic agent-status`  : show current auth_type, plan, claim status.
 * `cosmic agent-use`     : promote the stored agent bucket to the active CLI
 *                          context so `cosmic ls`, `cosmic content`, etc.
 *                          operate on it.
 * `cosmic agent-keys`    : reveal the full bucket read/write keys stored
 *                          during signup.
 *
 * Credentials persist to ~/.cosmic/credentials.json under the `agent` slot
 * so subsequent verify/status/use/keys calls don't need the agent_key on
 * the CLI.
 */

import { Command } from 'commander';
import chalk from 'chalk';
import {
  signupAgent,
  verifyAgent,
  getAgentStatus,
  isSignupHeld,
} from '../api/dashboard/agent.js';
import {
  getCredentials,
  setCredentials,
  clearCredentialValue,
  setContext,
  clearConfigValue,
  clearLogin,
} from '../config/store.js';
import { clearSDKClient } from '../api/sdk.js';
import { formatContext } from '../config/context.js';
import * as display from '../utils/display.js';
import * as prompts from '../utils/prompts.js';
import * as spinner from '../utils/spinner.js';

const UNCLAIMED_TOKEN_TTL_MS = 14 * 24 * 60 * 60 * 1000;
const VERIFIED_TOKEN_TTL_MS = 90 * 24 * 60 * 60 * 1000;

function truncateKey(key: string | undefined): string {
  if (!key) return chalk.dim('(none)');
  if (key.length <= 12) return key;
  return `${key.substring(0, 8)}...${key.substring(key.length - 4)}`;
}

interface ActivateInput {
  accessToken: string;
  authType: 'unclaimed' | 'verified';
  humanEmail: string;
  bucketSlug?: string;
  readKey?: string;
  writeKey?: string;
  projectName?: string;
  projectId?: string;
}

/**
 * Promote a fresh agent session to the active CLI session: store the user
 * JWT and bucket keys at the top level and switch context. This makes
 * `cosmic ls`, `cosmic types create`, `cosmic objects`, etc. operate on the
 * new bucket immediately without an explicit `cosmic agent-use` step.
 */
function activateAgentSession(input: ActivateInput): void {
  const ttlMs =
    input.authType === 'verified' ? VERIFIED_TOKEN_TTL_MS : UNCLAIMED_TOKEN_TTL_MS;
  setCredentials({
    accessToken: input.accessToken,
    expiresAt: Date.now() + ttlMs,
    user: {
      id: '',
      email: input.humanEmail,
      first_name: 'Agent',
      last_name: input.projectName ?? '',
    },
    ...(input.bucketSlug && { bucketSlug: input.bucketSlug }),
    ...(input.readKey && { readKey: input.readKey }),
    ...(input.writeKey && { writeKey: input.writeKey }),
  });

  clearConfigValue('currentWorkspace');
  clearConfigValue('currentWorkspaceId');
  setContext(
    undefined,
    input.projectName,
    input.bucketSlug,
    undefined,
    input.projectId,
  );

  clearSDKClient();
}

/**
 * True when a person's login is saved: an account token, or an email login.
 * Agent sessions are marked with first_name 'Agent' by activateAgentSession.
 * Matching on email isn't enough, because the person who takes over an agent's
 * account signs in with the same email.
 */
export function hasPersonalLogin(): boolean {
  const { accessToken, user } = getCredentials();
  if (!accessToken) return false;
  return accessToken.startsWith('cos_') || user?.first_name !== 'Agent';
}

const SESSION_ENDED_MESSAGE = `The agent session has ended because a person now controls this account. Bucket keys still work. For account commands, run ${chalk.cyan('cosmic login')}.`;

const DEFAULT_AGENT_ID = 'cosmic-cli';

interface AgentSignupOptions {
  email?: string;
  project?: string;
  agentId?: string;
  client?: string;
  promptHint?: string;
  json?: boolean;
}

interface JsonOption {
  json?: boolean;
}

/**
 * Report a failure as JSON on stdout, so a script can read the error code.
 */
function printJsonError(error: unknown): void {
  const { message, status, code } = error as Error & { status?: number; code?: string };
  display.json({
    error: {
      message,
      ...(code && { code }),
      ...(status && { status }),
      ...errorGuidance(error),
    },
  });
}

/** What the API says to do next, when it says. */
function errorGuidance(error: unknown): Record<string, unknown> {
  const body = (error as { body?: unknown }).body;
  if (typeof body !== 'object' || body === null) return {};
  const fields = body as Record<string, unknown>;
  return Object.fromEntries(
    ['next_step', 'claim_existing_url', 'retry_after_seconds']
      .filter((key) => fields[key] !== undefined)
      .map((key) => [key, fields[key]]),
  );
}

async function agentSignupCommand(options: AgentSignupOptions): Promise<void> {
  const humanEmail =
    options.email ||
    (await prompts.text({
      message: "Human's email address (required):",
      required: true,
    }));

  const projectName =
    options.project ||
    (await prompts.text({
      message: 'Project name:',
      required: true,
    }));

  const agentId = options.agentId || DEFAULT_AGENT_ID;

  try {
    spinner.start('Creating agent project...');
    const saved = getCredentials();
    const pickup =
      saved.agentSignupPickup?.humanEmail === humanEmail
        ? saved.agentSignupPickup.token
        : undefined;
    const savedKey =
      saved.agent?.humanEmail === humanEmail ? saved.agent.agentKey : undefined;
    const result = await signupAgent(
      {
        human_email: humanEmail,
        project_name: projectName,
        agent_id: agentId,
        ...(options.client && { client: options.client }),
        ...(options.promptHint && { prompt_hint: options.promptHint }),
        ...(pickup && { pickup_token: pickup }),
      },
      savedKey,
    );
    if (isSignupHeld(result)) {
      spinner.stop();
      if (result.pickup_token) {
        setCredentials({
          agentSignupPickup: { humanEmail, token: result.pickup_token },
        });
      }
      // Exit non-zero: no project exists yet, so chained commands must not run.
      process.exitCode = 1;
      if (options.json) {
        display.json(result);
        return;
      }
      display.info(result.message);
      display.info(
        `Ask ${chalk.cyan(humanEmail)} to open the confirmation email from Cosmic, then run the same ${chalk.cyan('cosmic agent-signup')} command again.`,
      );
      return;
    }
    spinner.succeed('Agent project created.');
    clearCredentialValue('agentSignupPickup');

    const previousCreds = getCredentials();
    const previousEmail = previousCreds.user?.email;
    const previousIsAgent =
      previousCreds.user?.first_name === 'Agent' || !previousCreds.user;

    setCredentials({
      agent: {
        agentKey: result.agent_key,
        bucketSlug: result.bucket?.slug,
        readKey: result.bucket?.read_key,
        writeKey: result.bucket?.write_key,
        humanEmail,
        projectId: result.project?.id,
        projectName: result.project?.name,
        authType: result.auth_type,
      },
    });

    if (result.access_token) {
      activateAgentSession({
        accessToken: result.access_token,
        authType: result.auth_type,
        humanEmail,
        bucketSlug: result.bucket?.slug,
        readKey: result.bucket?.read_key,
        writeKey: result.bucket?.write_key,
        projectName: result.project?.name,
        projectId: result.project?.id,
      });
    }

    if (options.json) {
      display.json({
        auth_type: result.auth_type,
        agent_key: result.agent_key,
        project: result.project,
        bucket: result.bucket,
        claim_url: result.claim_url,
        limits: result.limits,
        auto_delete_after_days: result.auto_delete_after_days,
        ...(previousEmail && !previousIsAgent && { replaced_login: previousEmail }),
      });
      return;
    }

    display.newline();
    display.header('Agent Project');
    display.keyValue('Project', result.project?.name ?? '(unknown)');
    display.keyValue('Bucket', result.bucket?.slug ?? '(unknown)');
    display.keyValue('Auth type', result.auth_type);
    display.keyValue(
      'Limits',
      `${result.limits.ai_credits_remaining} AI credits, ${result.limits.objects_max} objects, ${result.limits.media_mb_total} MB media`,
    );
    display.keyValue(
      'Auto-delete in',
      `${result.auto_delete_after_days} days (unless claimed)`,
    );
    display.keyValue('Read key', truncateKey(result.bucket?.read_key));
    display.keyValue('Write key', truncateKey(result.bucket?.write_key));

    display.newline();
    if (result.access_token) {
      display.success(
        `Switched to ${chalk.cyan(result.bucket?.slug ?? 'new bucket')}. Run ${chalk.cyan('cosmic ls')}, ${chalk.cyan('cosmic types create')}, etc.`,
      );
      if (previousEmail && !previousIsAgent) {
        display.info(
          `Previous login as ${chalk.cyan(previousEmail)} was replaced. Run ${chalk.cyan('cosmic login')} to switch back.`,
        );
      }
    } else {
      display.info(`To start using this bucket now, run ${chalk.cyan('cosmic agent-use')}.`);
    }

    display.newline();
    display.info(
      `An email with a 6-digit claim code was sent to ${chalk.cyan(humanEmail)}.`,
    );
    display.info(
      `When the human gives you the code, run ${chalk.cyan('cosmic agent-verify <code>')}.`,
    );
    display.info(
      `The same email has a button that opens the dashboard. If it never arrives, the human can sign up at ${chalk.cyan(result.claim_url)}.`,
    );
  } catch (error) {
    spinner.fail('Agent signup failed');
    if (options.json) {
      printJsonError(error);
      process.exit(1);
    }
    const err = error as Error & { status?: number; code?: string };
    if (err.code === 'user_already_exists' || err.code === 'agent_signup_pending') {
      display.error(err.message);
      const { next_step: nextStep } = errorGuidance(error);
      display.info(
        typeof nextStep === 'string'
          ? nextStep
          : `Ask the human to log in at ${chalk.cyan('https://app.cosmicjs.com')} and grant the agent a bucket key instead.`,
      );
    } else {
      display.error(err.message);
    }
    process.exit(1);
  }
}

async function agentVerifyCommand(
  otpArg?: string,
  options: JsonOption = {},
): Promise<void> {
  const creds = getCredentials();
  if (!creds.agent?.agentKey) {
    display.error(
      `No agent_key found. Run ${chalk.cyan('cosmic agent-signup')} first.`,
    );
    process.exit(1);
  }

  const otp =
    otpArg ||
    (await prompts.text({
      message: 'Enter the 6-digit OTP from the claim email:',
      required: true,
    }));

  try {
    spinner.start('Verifying agent project...');
    const result = await verifyAgent(creds.agent.agentKey, otp);
    spinner.succeed(
      result.limits ? 'Verified. Starter limits raised.' : 'Verified. Restricted-mode limits lifted.',
    );

    setCredentials({
      agent: {
        ...creds.agent,
        authType: result.auth_type,
      },
    });

    if (result.access_token && !hasPersonalLogin()) {
      activateAgentSession({
        accessToken: result.access_token,
        authType: result.auth_type,
        humanEmail: creds.agent.humanEmail,
        bucketSlug: creds.agent.bucketSlug,
        readKey: creds.agent.readKey,
        writeKey: creds.agent.writeKey,
        projectName: creds.agent.projectName,
        projectId: creds.agent.projectId,
      });
    }

    if (options.json) {
      display.json({
        auth_type: result.auth_type,
        claim_status: result.claim_status,
        limits: result.limits,
        ...(result.dashboard_url && {
          dashboard_url: result.dashboard_url,
          dashboard_url_expires_at: result.dashboard_url_expires_at,
        }),
        ...(result.next_step && { next_step: result.next_step }),
      });
      return;
    }

    display.newline();
    display.info(
      result.limits
        ? `Limits are now ${result.limits.ai_credits_remaining} AI generations, ${result.limits.objects_max} objects, and ${result.limits.media_mb_total} MB media. Full free-tier limits start when the human claims the project.`
        : 'The bucket is now on standard free-tier limits.',
    );
    if (result.dashboard_url) {
      display.newline();
      display.header('Open your dashboard');
      // Printed raw on its own line so it stays clickable and easy to copy.
      console.log(result.dashboard_url);
      display.newline();
      display.info(
        'Set a name and password there to go straight to your project. The link works once and expires in 24 hours.',
      );
      display.info(
        `Setting a password ends this CLI session. Run ${chalk.cyan('cosmic login')} afterwards for account commands. The bucket keys keep working.`,
      );
      display.newline();
    }
    display.info(
      `Run ${chalk.cyan('cosmic agent-status')} to see current plan and quotas.`,
    );
  } catch (error) {
    spinner.fail('Verification failed');
    if (options.json) {
      printJsonError(error);
      process.exit(1);
    }
    display.error((error as Error).message);
    process.exit(1);
  }
}

async function agentStatusCommand(options: JsonOption = {}): Promise<void> {
  const creds = getCredentials();
  if (!creds.agent?.agentKey) {
    display.error(
      `No agent_key found. Run ${chalk.cyan('cosmic agent-signup')} first.`,
    );
    process.exit(1);
  }

  try {
    spinner.start('Fetching agent status...');
    const result = await getAgentStatus(creds.agent.agentKey);
    spinner.stop();

    // Refresh the agent session so it doesn't expire silently. A person's login
    // is never replaced.
    const personalLogin = hasPersonalLogin();
    const sessionEnded = !result.access_token;
    if (!personalLogin) {
      if (result.access_token) {
        activateAgentSession({
          accessToken: result.access_token,
          authType: result.auth_type,
          humanEmail: result.human_email,
          bucketSlug: result.bucket?.slug,
          readKey: creds.agent.readKey,
          writeKey: creds.agent.writeKey,
          projectName: result.project?.name,
          projectId: result.project?.id ?? creds.agent.projectId,
        });
      } else {
        clearLogin();
      }
    }

    if (options.json) {
      const { access_token: _accessToken, ...status } = result;
      display.json(status);
      return;
    }

    display.header('Agent Status');
    display.keyValue('Human email', result.human_email);
    display.keyValue('Agent ID', result.agent_id ?? '(none)');
    display.keyValue('Client', result.client ?? '(none)');
    display.keyValue('Project', result.project?.name ?? '(none)');
    display.keyValue('Bucket', result.bucket?.slug ?? '(none)');
    display.keyValue('Plan', result.plan_id);
    display.keyValue('Auth type', result.auth_type);
    display.keyValue('Claim status', result.claim_status);
    if (result.limits) {
      display.keyValue(
        'Limits',
        `${result.limits.ai_credits_remaining} AI credits, ${result.limits.objects_max} objects, ${result.limits.media_mb_total} MB media`,
      );
    }
    if (result.auto_delete_after_days) {
      display.keyValue(
        'Auto-delete in',
        `${result.auto_delete_after_days} days (unless claimed)`,
      );
    }
    if (sessionEnded && !personalLogin) {
      display.newline();
      display.info(SESSION_ENDED_MESSAGE);
    }
  } catch (error) {
    spinner.fail('Failed to fetch agent status');
    if (options.json) {
      printJsonError(error);
      process.exit(1);
    }
    display.error((error as Error).message);
    process.exit(1);
  }
}

async function agentUseCommand(options: JsonOption = {}): Promise<void> {
  const creds = getCredentials();
  if (!creds.agent?.agentKey) {
    display.error(
      `No agent project found. Run ${chalk.cyan('cosmic agent-signup')} first.`,
    );
    process.exit(1);
  }

  const agent = creds.agent;
  if (!agent.bucketSlug || !agent.readKey || !agent.writeKey) {
    display.error(
      `Agent slot is missing bucket keys. Run ${chalk.cyan('cosmic agent-signup')} again.`,
    );
    process.exit(1);
  }

  // A login for the agent's own account already reaches this project, so only
  // the bucket and its keys change. Any other login can't, so switch to the
  // agent session with a fresh access_token.
  const previousLogin = hasPersonalLogin() ? creds.user?.email : undefined;
  const keepLogin = previousLogin !== undefined && previousLogin === agent.humanEmail;
  let accessToken: string | undefined;
  let authType: 'unclaimed' | 'verified' = agent.authType ?? 'unclaimed';
  let sessionEnded = false;
  if (!keepLogin) {
    try {
      spinner.start('Refreshing agent session...');
      const status = await getAgentStatus(agent.agentKey);
      spinner.stop();
      accessToken = status.access_token;
      authType = status.auth_type;
      sessionEnded = !accessToken;
    } catch (error) {
      spinner.stop();
      sessionEnded = (error as { status?: number }).status === 401;
      display.dim(
        `Could not refresh access token (${(error as Error).message}); switching with bucket keys only.`,
      );
    }
  }

  if (accessToken) {
    activateAgentSession({
      accessToken,
      authType,
      humanEmail: agent.humanEmail,
      bucketSlug: agent.bucketSlug,
      readKey: agent.readKey,
      writeKey: agent.writeKey,
      projectName: agent.projectName,
      projectId: agent.projectId,
    });
  } else {
    if (sessionEnded && !hasPersonalLogin()) clearLogin();
    setCredentials({
      bucketSlug: agent.bucketSlug,
      readKey: agent.readKey,
      writeKey: agent.writeKey,
    });
    clearConfigValue('currentWorkspace');
    clearConfigValue('currentWorkspaceId');
    setContext(
      undefined,
      agent.projectName,
      agent.bucketSlug,
      undefined,
      agent.projectId,
    );
    clearSDKClient();
  }

  if (options.json) {
    display.json({
      bucket: agent.bucketSlug,
      auth_type: authType,
      context: formatContext(),
      session_ended: sessionEnded,
    });
    return;
  }

  display.success(`Switched to ${chalk.cyan(agent.bucketSlug)} bucket.`);
  display.keyValue('Context', formatContext());
  display.newline();
  if (accessToken) {
    display.dim(
      `User-level Dashboard API access enabled. ${authType === 'unclaimed' ? 'Unclaimed limits still apply until you run cosmic agent-verify.' : 'Run cosmic agent-status to see current limits.'}`,
    );
    if (previousLogin) {
      display.info(
        `Previous login as ${chalk.cyan(previousLogin)} was replaced. Run ${chalk.cyan('cosmic login')} to switch back.`,
      );
    }
  } else if (keepLogin) {
    display.dim('Your current login was kept for account commands.');
  } else if (sessionEnded) {
    display.info(SESSION_ENDED_MESSAGE);
  } else {
    display.dim(
      `Run ${chalk.cyan('cosmic agent-status')} to check claim state and refresh your session.`,
    );
  }
}

async function agentKeysCommand(options: JsonOption = {}): Promise<void> {
  const creds = getCredentials();
  if (!creds.agent?.agentKey) {
    display.error(
      `No agent project found. Run ${chalk.cyan('cosmic agent-signup')} first.`,
    );
    process.exit(1);
  }

  const agent = creds.agent;
  if (options.json) {
    display.json({
      bucket: agent.bucketSlug ?? null,
      read_key: agent.readKey ?? null,
      write_key: agent.writeKey ?? null,
      agent_key: agent.agentKey,
    });
    return;
  }
  display.header('Agent Bucket Keys');
  display.keyValue('Bucket', agent.bucketSlug ?? chalk.dim('(none)'));
  display.keyValue('Read key', agent.readKey ?? chalk.dim('(none)'));
  display.keyValue('Write key', agent.writeKey ?? chalk.dim('(none)'));
  display.keyValue('Agent key', agent.agentKey);
  display.newline();
  display.dim(
    `Run ${chalk.cyan('cosmic agent-use')} to set these as your active bucket.`,
  );
}

export function createAgentCommands(program: Command): void {
  program
    .command('agent-signup')
    .description(
      'Sign up as an agent: create a project for a human email, with no prior login.',
    )
    .option('-e, --email <email>', "Human's email address")
    .option('-p, --project <name>', 'Project name')
    .option('--agent-id <id>', `Agent platform identifier (default: ${DEFAULT_AGENT_ID})`)
    .option('--client <client>', 'Optional client identifier (e.g. "cursor-1.0.5")')
    .option('--prompt-hint <text>', 'Optional summary of what the human asked for')
    .option('--json', 'Output as JSON, including the full bucket keys')
    .action(agentSignupCommand);

  program
    .command('agent-verify [otp]')
    .description('Submit the 6-digit OTP from the claim email to raise starter limits.')
    .option('--json', 'Output as JSON')
    .action(agentVerifyCommand);

  program
    .command('agent-status')
    .description('Show the current agent project status, plan, and tier limits.')
    .option('--json', 'Output as JSON')
    .action(agentStatusCommand);

  program
    .command('agent-use')
    .description(
      'Switch the active CLI context to the bucket created by the most recent agent-signup.',
    )
    .option('--json', 'Output as JSON')
    .action(agentUseCommand);

  program
    .command('agent-keys')
    .description('Show the full bucket keys stored from the most recent agent-signup.')
    .option('--json', 'Output as JSON')
    .action(agentKeysCommand);
}

export default { createAgentCommands };
