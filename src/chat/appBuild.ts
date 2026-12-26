/**
 * App build helpers: checks that run before any AI tokens are spent, and
 * saving the generated files locally.
 */

import { existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'fs';
import { dirname, isAbsolute, join, relative, resolve } from 'path';
import { getApiUrl } from '../config/store.js';
import type { BuildOptions } from './types.js';
import type { GithubConnection, RepoAvailabilityResponse } from '../api/dashboard/deployments.js';

/** Turn an app name into a valid repository name */
export function toRepoSlug(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

/** Dashboard page that starts the GitHub connection */
export function githubConnectUrl(): string {
  const host = getApiUrl().includes('cosmic-staging.com')
    ? 'https://app.cosmic-staging.com'
    : 'https://app.cosmicjs.com';
  return `${host}/auth/github`;
}

function isNonEmpty(path: string): boolean {
  return existsSync(path) && (!statSync(path).isDirectory() || readdirSync(path).length > 0);
}

/**
 * Pick the folder for the generated files. A folder the user named must be
 * empty. A default folder gets a number when the name is taken.
 */
export function resolveOutputDir(output: string | undefined, appName: string): string {
  if (output) {
    const dir = resolve(output);
    if (isNonEmpty(dir)) {
      throw new Error(`Output directory is not empty: ${dir}`);
    }
    return dir;
  }

  const base = resolve(toRepoSlug(appName) || 'cosmic-app');
  let dir = base;
  for (let n = 2; isNonEmpty(dir); n++) dir = `${base}-${n}`;
  return dir;
}

/**
 * Write generated files under `dir`. File paths come from the model, so one
 * that points outside the folder is rejected before anything is written.
 */
export function writeAppFiles(files: Record<string, string>, dir: string): number {
  const targets = Object.entries(files).map(([path, content]) => {
    const target = resolve(join(dir, path));
    const fromDir = relative(dir, target);
    if (!fromDir || fromDir.startsWith('..') || isAbsolute(fromDir)) {
      throw new Error(`Generated file path is outside the output directory: ${path}`);
    }
    return { target, content };
  });

  for (const { target, content } of targets) {
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, content.endsWith('\n') ? content : `${content}\n`);
  }
  return targets.length;
}

export interface BuildApi {
  getGithubConnection: () => Promise<GithubConnection>;
  checkRepoAvailability: (name: string) => Promise<RepoAvailabilityResponse>;
}

/**
 * Check what the build needs before generating, so a long generation does not
 * end in a repository that cannot be created. Returns a note to show the user.
 */
export async function checkBuildRequirements(
  build: BuildOptions,
  { unattended, approved }: { unattended: boolean; approved: boolean },
  api: BuildApi
): Promise<string | undefined> {
  if (build.output) resolveOutputDir(build.output, '');
  if (build.repo === false) return undefined;

  if (unattended && !approved) {
    throw new Error(
      'Creating a repository needs approval. Re-run with --yes, or use --no-repo to only save the files locally.'
    );
  }

  if (build.repoName !== undefined && !toRepoSlug(build.repoName)) {
    throw new Error(`Invalid repository name: "${build.repoName}"`);
  }

  // A failed lookup is not a reason to stop. The deploy reports its own errors.
  const connection = await api.getGithubConnection().catch(() => undefined);
  if (connection && !connection.connected && build.private) {
    throw new Error(
      `A private repository needs your own GitHub account. Connect it at ${githubConnectUrl()}, then re-run.`
    );
  }

  if (build.repoName) {
    const name = toRepoSlug(build.repoName);
    const result = await api.checkRepoAvailability(name).catch(() => undefined);
    if (result?.github_repository && !result.github_repository.available) {
      const suggestions = result.github_repository.suggestions;
      throw new Error(
        `${result.github_repository.message || `Repository name "${name}" is not available`}` +
          (suggestions?.length ? ` Try: ${suggestions.join(', ')}` : '')
      );
    }
  }

  if (connection && !connection.connected) {
    return `GitHub is not connected, so the repository will be public under Cosmic's GitHub organization. To use your own account, connect it at ${githubConnectUrl()}`;
  }
  return undefined;
}

/** Find a free repository name without asking */
export async function pickRepoName(appName: string, api: Pick<BuildApi, 'checkRepoAvailability'>): Promise<string> {
  const name = toRepoSlug(appName) || 'cosmic-app';
  const result = await api.checkRepoAvailability(name).catch(() => undefined);
  if (!result?.github_repository || result.github_repository.available) return name;
  return (
    result.github_repository.suggestions?.[0] ||
    `${name}-${Math.random().toString(36).slice(2, 6)}`
  );
}
