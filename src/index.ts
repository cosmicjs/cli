/**
 * Cosmic CLI
 * AI-powered command-line interface for Cosmic CMS
 */

// Load environment variables from .env file (optional, for development)
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import { existsSync } from 'fs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// Try to load .env from the CLI package directory (for development)
// This is optional - the CLI works without it
const envPath = join(__dirname, '..', '.env');
if (existsSync(envPath)) {
  // Dynamic import to avoid issues if dotenv isn't available
  try {
    const dotenv = await import('dotenv');
    dotenv.config({ path: envPath });
  } catch {
    // Silently ignore if dotenv fails
  }
}

import chalk from 'chalk';
import { resolveEnvTokenKind } from './auth/manager.js';
import { checkClientVersion } from './api/versionCheck.js';
import { createProgram } from './program.js';

const program = createProgram();
program.exitOverride();

async function main(): Promise<void> {
  try {
    // Non-blocking version check - warns if CLI is outdated but never blocks
    await checkClientVersion();
    await resolveEnvTokenKind();

    await program.parseAsync(process.argv);
  } catch (error) {
    if ((error as Error).name === 'CommanderError') {
      // Commander already handled the error
      return;
    }

    console.error(chalk.red('Error:'), (error as Error).message);
    process.exit(1);
  }
}

main();
