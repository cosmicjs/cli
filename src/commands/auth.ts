/**
 * Auth Commands
 * Login, logout, and user management
 */

import { Command } from 'commander';
import chalk from 'chalk';
import open from 'open';
import {
  verifyEmail as authVerifyEmail,
  resendVerificationEmail as authResendVerification,
  authenticateWithPassword,
  authenticateWithToken,
  startBrowserLogin,
  pollBrowserLogin,
  authenticateWithBucketKeys,
  clearOtherAccountState,
  logout as authLogout,
  getCurrentUser,
  getAuthType,
  validateAuth,
  checkLogin,
} from '../auth/manager.js';
import { isAuthenticated, getCredentials, getCurrentBucketSlug } from '../config/store.js';
import { saveProjectToken } from '../auth/projectToken.js';
import { clearSDKClient } from '../api/sdk.js';
import { formatContext } from '../config/context.js';
import * as display from '../utils/display.js';
import * as prompts from '../utils/prompts.js';
import * as spinner from '../utils/spinner.js';

const SIGNUP_URL = 'https://app.cosmicjs.com/signup';

/**
 * Signup command - opens browser to signup page
 */
async function signup(): Promise<void> {
  // Check if already logged in
  if (isAuthenticated()) {
    const user = getCurrentUser();
    if (user) {
      display.info(`Already logged in as ${chalk.cyan(user.email)}`);
      return;
    }
  }

  display.info(`Opening ${chalk.cyan(SIGNUP_URL)} in your browser...`);
  display.newline();
  display.info(`After signing up, run ${chalk.cyan('cosmic login')} to authenticate.`);

  await open(SIGNUP_URL);
}

/**
 * Verify email command
 */
async function verify(verificationCode?: string): Promise<void> {
  // Get verification code if not provided
  const code =
    verificationCode ||
    (await prompts.text({
      message: 'Enter verification code from email:',
      required: true,
    }));

  try {
    spinner.start('Verifying email...');
    const result = await authVerifyEmail(code);
    spinner.succeed(`Logged in as ${chalk.cyan(result.user.email)}`);

    display.newline();
    display.info(
      `You are in the default workspace. Use ${chalk.cyan('cosmic ls')} to see what's here.`
    );
    display.info(
      `Run ${chalk.cyan('cosmic use')} to switch workspaces, then ${chalk.cyan('cosmic cd')} to navigate.`
    );
  } catch (error) {
    spinner.fail('Email verification failed');
    display.error((error as Error).message);
    process.exit(1);
  }
}

/**
 * Resend verification email command
 */
async function resendVerification(options: { email?: string }): Promise<void> {
  // Get email if not provided
  const email =
    options.email ||
    (await prompts.text({
      message: 'Email:',
      required: true,
    }));

  try {
    spinner.start('Sending verification email...');
    await authResendVerification(email);
    spinner.succeed('Verification email sent!');

    display.newline();
    display.info(`Check your inbox at ${chalk.cyan(email)} for the verification link.`);
    display.info(
      `Run ${chalk.cyan('cosmic verify <verification-code>')} to verify your email.`
    );
  } catch (error) {
    spinner.fail('Failed to send verification email');
    display.error((error as Error).message);
    process.exit(1);
  }
}

/**
 * Login command
 */
async function login(options: {
  email?: string;
  password?: string;
  token?: string;
  projectToken?: string;
  bucket?: string;
  passwordLogin?: boolean;
}): Promise<void> {
  // Project token login: content commands only
  if (options.projectToken) {
    try {
      saveProjectToken(options.projectToken, options.bucket);
      clearSDKClient();
      display.success('Saved project token for content commands');
      display.info(
        `Objects, media, Object Types, and AI now use this token's scopes. Account commands still need ${chalk.cyan('cosmic login')}.`
      );
      if (!options.bucket && !getCurrentBucketSlug()) {
        display.info(`Pick a Bucket with ${chalk.cyan('cosmic use')}, or set COSMIC_BUCKET_SLUG.`);
      }
    } catch (error) {
      display.error((error as Error).message);
      process.exit(1);
    }
    return;
  }

  const previousEmail = getCurrentUser()?.email;

  // Token-based login
  if (options.token) {
    try {
      spinner.start('Authenticating with token...');
      const result = await authenticateWithToken(options.token);
      clearOtherAccountState(previousEmail);
      spinner.succeed(`Logged in as ${chalk.cyan(result.user.email)} (Account Token)`);

      display.newline();
      display.info(
        `You are in the default workspace. Use ${chalk.cyan('cosmic ls')} to see what's here.`
      );
    } catch (error) {
      spinner.fail('Token authentication failed');
      display.error((error as Error).message);
      process.exit(1);
    }
    return;
  }

  const usePassword = Boolean(
    options.passwordLogin || options.email || options.password
  );

  if (isAuthenticated() && !(options.email && options.password)) {
    const user = getCurrentUser();
    if (user) {
      display.warning(`Already logged in as ${user.email}`);
      const shouldLogout = await prompts.offer({
        message: 'Log in again, or with a different account?',
        initial: true,
      });
      if (!shouldLogout) {
        return;
      }
    }
  }

  if (!usePassword) {
    try {
      spinner.start('Starting browser login...');
      const device = await startBrowserLogin();
      spinner.stop();
      display.newline();
      display.info(`Your code is ${chalk.cyan(device.user_code)}`);
      display.info(`Open ${chalk.cyan(device.verification_uri_complete)}`);
      display.info('Approve the login in the browser. Waiting...');
      await open(device.verification_uri_complete);
      spinner.start('Waiting for approval...');
      const result = await pollBrowserLogin(device);
      clearOtherAccountState(previousEmail);
      spinner.succeed(`Logged in as ${chalk.cyan(result.user.email)}`);
      display.newline();
      display.info(
        `You are in the default workspace. Use ${chalk.cyan('cosmic ls')} to see what's here.`
      );
    } catch (error) {
      spinner.fail('Browser login failed');
      display.error((error as Error).message);
      process.exit(1);
    }
    return;
  }

  display.warning(
    'Password login is deprecated. Use cosmic login to sign in with the browser.'
  );

  // Get email
  const email =
    options.email ||
    (await prompts.text({
      message: 'Email:',
      required: true,
    }));

  // Get password
  const password =
    options.password ||
    (await prompts.password({
      message: 'Password:',
      required: true,
    }));

  try {
    spinner.start('Authenticating...');
    let result = await authenticateWithPassword(email, password);

    // Handle 2FA if required
    if (result.requires2FA) {
      spinner.stop();
      display.info('Two-factor authentication required');

      const otp = await prompts.text({
        message: 'Enter your 2FA code:',
        required: true,
      });

      spinner.start('Verifying 2FA...');
      result = await authenticateWithPassword(email, password, otp);
    }
    clearOtherAccountState(previousEmail);

    spinner.succeed(`Logged in as ${chalk.cyan(result.user.email)}`);

    display.newline();
    display.info(
      `You are in the default workspace. Use ${chalk.cyan('cosmic ls')} to see what's here.`
    );
    display.info(
      `Run ${chalk.cyan('cosmic use')} to switch workspaces, then ${chalk.cyan('cosmic cd')} to navigate.`
    );
  } catch (error) {
    spinner.fail('Authentication failed');
    display.error((error as Error).message);
    process.exit(1);
  }
}

/**
 * Logout command
 */
function logout(): void {
  const user = getCurrentUser();

  if (!isAuthenticated()) {
    display.info('Not logged in');
    return;
  }

  authLogout();

  if (user) {
    display.success(`Logged out from ${user.email}`);
  } else {
    display.success('Logged out');
  }
}

/**
 * Display the agent project section (used both as primary auth and as a
 * supplementary block when another session is active).
 */
function displayAgentInfo(): void {
  const creds = getCredentials();
  const agent = creds.agent;
  if (!agent) return;
  display.header('Agent Project');
  display.keyValue('Human email', agent.humanEmail);
  display.keyValue('Project', agent.projectName ?? chalk.dim('(unknown)'));
  display.keyValue('Bucket', agent.bucketSlug ?? chalk.dim('(unknown)'));
  display.keyValue('Auth type', agent.authType ?? chalk.dim('(unknown)'));
}

/**
 * Whoami command - show current user info
 */
async function whoami(options: { json?: boolean } = {}): Promise<void> {
  const authType = getAuthType();
  const creds = getCredentials();
  const hasAgentSlot = Boolean(creds.agent?.agentKey);
  // Detect "agent session via user JWT": a user-auth login created by
  // `cosmic agent-signup` looks like a normal user-auth session but the
  // user object is the shadow user and its email matches the agent slot.
  // The synthetic user we install also uses first_name: 'Agent' as a
  // marker so we can spot it without reaching for the JWT payload.
  const isAgentJwtSession =
    authType === 'user' &&
    hasAgentSlot &&
    (creds.user?.first_name === 'Agent' ||
      creds.user?.email === creds.agent?.humanEmail);

  if (authType === 'none') {
    display.error('Not authenticated');
    display.info(`Run ${chalk.cyan('cosmic login')} to authenticate`);
    process.exit(1);
  }

  if (options.json) {
    const user = getCurrentUser();
    display.json({
      auth_type: authType,
      email: user?.email ?? creds.user?.email ?? null,
      context: formatContext(),
      agent: creds.agent?.agentKey
        ? {
            bucket: creds.agent.bucketSlug ?? null,
            auth_type: creds.agent.authType ?? null,
          }
        : null,
    });
    return;
  }

  if (isAgentJwtSession) {
    display.info(
      `${chalk.green('●')} Active session: agent (${creds.agent?.authType ?? 'unclaimed'})`,
    );
    displayAgentInfo();
    display.keyValue('Context', formatContext());
    display.newline();
    await reportLogin(
      `Dashboard API + bucket keys both authorized. Run ${chalk.cyan('cosmic agent-status')} to check claim state and limits.`,
      `This agent session no longer works for account commands. Bucket keys still work. Run ${chalk.cyan('cosmic login')} to log in.`,
    );
    return;
  }

  if (authType === 'token') {
    const user = getCurrentUser();
    if (user) {
      display.info(`Authenticated with Account Token as ${chalk.cyan(user.email)}`);
    } else {
      display.info('Authenticated with Account Token');
    }
    if (process.env.COSMIC_TOKEN) {
      display.info(chalk.dim('(via COSMIC_TOKEN environment variable)'));
    }
    display.keyValue('Context', formatContext());
    if (hasAgentSlot) {
      display.newline();
      displayAgentInfo();
    }
    await reportLogin(
      undefined,
      `This token was rejected. It may be revoked or expired. Create one at ${chalk.cyan('https://app.cosmicjs.com/account/api-tokens')}.`,
    );
    return;
  }

  if (authType === 'project') {
    display.info('Authenticated with a project API token (content commands only)');
    if (process.env.COSMIC_PROJECT_TOKEN) {
      display.info(chalk.dim('(via COSMIC_PROJECT_TOKEN environment variable)'));
    }
    display.keyValue('Context', formatContext());
    return;
  }

  if (authType === 'bucket') {
    display.info('Authenticated with bucket keys');
    display.keyValue('Context', formatContext());
    if (hasAgentSlot) {
      display.newline();
      displayAgentInfo();
    }
    return;
  }

  if (authType === 'agent') {
    displayAgentInfo();
    display.keyValue('Context', formatContext());
    display.newline();
    display.dim(
      `Run ${chalk.cyan('cosmic agent-use')} to activate this bucket, or ${chalk.cyan('cosmic agent-status')} for plan and quotas.`,
    );
    return;
  }

  // User auth
  const user = getCurrentUser();

  if (!user) {
    // Try to fetch user from API
    try {
      spinner.start('Fetching user info...');
      const isValid = await validateAuth();
      spinner.stop();

      if (!isValid) {
        display.error('Session expired. Please log in again.');
        process.exit(1);
      }

      const updatedUser = getCurrentUser();
      if (updatedUser) {
        displayUserInfo(updatedUser);
      }
    } catch (error) {
      spinner.fail('Failed to fetch user info');
      display.error((error as Error).message);
      process.exit(1);
    }
  } else {
    displayUserInfo(user);
  }

  if (hasAgentSlot) {
    display.newline();
    displayAgentInfo();
  }

  await reportLogin(
    undefined,
    `Session expired. Run ${chalk.cyan('cosmic login')} to log in again.`,
  );
}

/**
 * Check the saved login with the server, and exit 1 if it was refused.
 */
async function reportLogin(whenValid: string | undefined, whenRejected: string): Promise<void> {
  const result = await checkLogin();
  if (result === 'valid') {
    if (whenValid) display.dim(whenValid);
    return;
  }
  display.newline();
  if (result === 'unknown') {
    display.dim('Could not reach Cosmic to check this login.');
    return;
  }
  display.error(whenRejected);
  process.exit(1);
}

/**
 * Display user info
 */
function displayUserInfo(user: { email: string; first_name?: string; last_name?: string }): void {
  display.header('Current User');
  display.keyValue('Email', user.email);
  if (user.first_name || user.last_name) {
    display.keyValue('Name', `${user.first_name || ''} ${user.last_name || ''}`.trim());
  }
  display.keyValue('Context', formatContext());
}

/**
 * Create auth commands
 */
export function createAuthCommands(program: Command): void {
  program
    .command('signup')
    .description('Open browser to create a new Cosmic account')
    .action(signup);

  program
    .command('verify [verificationCode]')
    .description('Verify your email address with the code from your email')
    .action(verify);

  program
    .command('resend-verification')
    .description('Resend the email verification link')
    .option('-e, --email <email>', 'Email address')
    .action(resendVerification);

  program
    .command('login')
    .description('Authenticate with Cosmic')
    .option('-e, --email <email>', 'Email address')
    .option('-p, --password <password>', 'Password')
    .option('--password-login', 'Log in with email and password instead of the browser')
    .option('-t, --token <token>', 'Account Token (cos_...)')
    .option(
      '--project-token <token>',
      'Project API token (cos_...) for content commands, limited to its scopes'
    )
    .option('--bucket <slug>', 'Bucket slug to use with --project-token')
    .action(login);

  program
    .command('logout')
    .description('Clear authentication credentials')
    .action(logout);

  program
    .command('whoami')
    .description('Show current user information')
    .option('--json', 'Output as JSON')
    .action(whoami);
}

export default { createAuthCommands };
