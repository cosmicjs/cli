/**
 * Configuration Store
 * Manages persistent configuration stored in ~/.cosmic/
 */

import Conf from 'conf';
import { homedir } from 'os';
import { join } from 'path';
import { readFileSync, existsSync } from 'fs';
import type { CosmicConfig, CosmicCredentials } from '../types.js';

const CONFIG_DIR = join(homedir(), '.cosmic');

// Configuration store for app settings
const configStore = new Conf<CosmicConfig>({
  projectName: 'cosmic-cli',
  cwd: CONFIG_DIR,
  configName: 'config',
  defaults: {
    apiUrl: 'https://dapi.cosmicjs.com/v3',
    defaultModel: 'claude-opus-5-6',
  },
});

// Credentials store for auth tokens (separate file for security)
const credentialsStore = new Conf<CosmicCredentials>({
  projectName: 'cosmic-cli',
  cwd: CONFIG_DIR,
  configName: 'credentials',
  defaults: {},
});

/**
 * Get the full configuration
 */
export function getConfig(): CosmicConfig {
  return configStore.store;
}

/**
 * Get a specific config value
 */
export function getConfigValue<K extends keyof CosmicConfig>(key: K): CosmicConfig[K] {
  return configStore.get(key);
}

/**
 * Set a config value
 */
export function setConfigValue<K extends keyof CosmicConfig>(
  key: K,
  value: CosmicConfig[K]
): void {
  configStore.set(key, value);
}

/**
 * Set multiple config values
 */
export function setConfig(config: Partial<CosmicConfig>): void {
  for (const [key, value] of Object.entries(config)) {
    if (value !== undefined) {
      configStore.set(key as keyof CosmicConfig, value);
    }
  }
}

/**
 * Clear a config value
 */
export function clearConfigValue(key: keyof CosmicConfig): void {
  configStore.delete(key);
}

/**
 * Reset config to defaults
 */
export function resetConfig(): void {
  configStore.clear();
}

/**
 * Read fresh context values directly from config file (bypasses cache)
 * Used by shell to get updated context after subprocess commands
 */
export function getFreshContext(): {
  workspace?: string;
  project?: string;
  bucket?: string;
} {
  const configPath = join(CONFIG_DIR, 'config.json');
  try {
    if (existsSync(configPath)) {
      const data = JSON.parse(readFileSync(configPath, 'utf-8'));
      return {
        workspace: data.currentWorkspace,
        project: data.currentProject,
        bucket: data.currentBucket,
      };
    }
  } catch {
    // Fall back to cached values on error
  }
  return {
    workspace: configStore.get('currentWorkspace'),
    project: configStore.get('currentProject'),
    bucket: configStore.get('currentBucket'),
  };
}

/**
 * Get credentials
 */
export function getCredentials(): CosmicCredentials {
  return credentialsStore.store;
}

/**
 * Get a specific credential value
 */
export function getCredentialValue<K extends keyof CosmicCredentials>(
  key: K
): CosmicCredentials[K] {
  return credentialsStore.get(key);
}

/**
 * Set credentials
 */
export function setCredentials(credentials: Partial<CosmicCredentials>): void {
  for (const [key, value] of Object.entries(credentials)) {
    if (value !== undefined) {
      credentialsStore.set(key as keyof CosmicCredentials, value);
    }
  }
}

/**
 * Clear all credentials (logout)
 */
export function clearCredentials(): void {
  credentialsStore.clear();
}

export function clearCredentialValue(key: keyof CosmicCredentials): void {
  credentialsStore.delete(key);
}

/**
 * Clear the saved login. Bucket keys and the agent project are kept.
 */
export function clearLogin(): void {
  credentialsStore.delete('accessToken');
  credentialsStore.delete('expiresAt');
  credentialsStore.delete('user');
}

/**
 * Clear bucket-specific credentials (bucketSlug, readKey, writeKey)
 * Preserves user auth (accessToken, refreshToken, etc.)
 */
export function clearBucketCredentials(): void {
  credentialsStore.delete('bucketSlug');
  credentialsStore.delete('readKey');
  credentialsStore.delete('writeKey');
}

/**
 * Check if user is authenticated
 */
export function isAuthenticated(): boolean {
  if (process.env.COSMIC_TOKEN || process.env.COSMIC_PROJECT_TOKEN) {
    return true;
  }

  const creds = getCredentials();

  if (creds.accessToken) {
    // PATs don't expire locally (server-side expiration only)
    if (creds.accessToken.startsWith('cos_')) {
      return true;
    }
    // Check if JWT token is expired
    if (creds.expiresAt && Date.now() >= creds.expiresAt) {
      return false;
    }
    return true;
  }

  if (creds.bucketSlug && creds.readKey) {
    return true;
  }

  if (creds.projectToken) {
    return true;
  }

  if (creds.agent?.agentKey) {
    return true;
  }

  return false;
}

/**
 * Get the Dashboard API base URL
 * Priority: COSMIC_DAPI_URL env var > COSMIC_API_ENV env var > config apiUrl > default production URL
 */
export function getApiUrl(): string {
  // Check explicit DAPI URL env var first (highest priority)
  if (process.env.COSMIC_DAPI_URL) {
    return process.env.COSMIC_DAPI_URL;
  }

  // Check API environment env var (overrides stored config)
  const apiEnv = process.env.COSMIC_API_ENV?.toLowerCase();
  if (apiEnv === 'staging') {
    return 'https://dapi.cosmic-staging.com/v3';
  }

  // Check stored config
  const configUrl = getConfigValue('apiUrl');
  if (configUrl) {
    return configUrl;
  }

  // Default to production
  return 'https://dapi.cosmicjs.com/v3';
}

/**
 * Get the Workers API base URL (for media upload, import/export, etc.)
 * Matches the dashboard's WORKERS_BASE_URL - uses same host pattern as DAPI but workers subdomain
 * Priority: COSMIC_WORKERS_URL env var > derived from getApiUrl() > default production
 */
export function getWorkersUrl(): string {
  if (process.env.COSMIC_WORKERS_URL) {
    return process.env.COSMIC_WORKERS_URL;
  }
  const apiUrl = getApiUrl();
  // Derive workers URL from DAPI: dapi.cosmicjs.com -> workers.cosmicjs.com, dapi.cosmic-staging.com -> workers.cosmic-staging.com
  const workersUrl = apiUrl.replace(/dapi\./, 'workers.');
  return workersUrl;
}

/**
 * Get the current bucket slug from context or credentials
 */
export function getCurrentBucketSlug(): string | undefined {
  return (
    getConfigValue('currentBucket') ||
    getCredentialValue('bucketSlug') ||
    // Project-token mode in CI: no stored context, just the env
    (process.env.COSMIC_PROJECT_TOKEN ? process.env.COSMIC_BUCKET_SLUG : undefined)
  );
}

/**
 * Get the current workspace slug
 */
export function getCurrentWorkspaceSlug(): string | undefined {
  return getConfigValue('currentWorkspace');
}

/**
 * Get the current workspace ID (MongoDB ObjectId)
 */
export function getCurrentWorkspaceId(): string | undefined {
  return getConfigValue('currentWorkspaceId');
}

/**
 * Get the current project slug
 */
export function getCurrentProjectSlug(): string | undefined {
  return getConfigValue('currentProject');
}

/**
 * Get the current project ID (MongoDB ObjectId)
 */
export function getCurrentProjectId(): string | undefined {
  return getConfigValue('currentProjectId');
}

const PAID_DEFAULT_MODEL = 'claude-opus-5-6';
const FREE_DEFAULT_MODEL = 'claude-sonnet-5-6';

/** Agent projects stay on the free plan until claimed, and that plan cannot run Opus. */
export function resolveDefaultModel(
  configured: string | undefined,
  agentAuthType?: string,
): string {
  const model = configured || PAID_DEFAULT_MODEL;
  if (
    (agentAuthType === 'unclaimed' || agentAuthType === 'verified') &&
    model === PAID_DEFAULT_MODEL
  ) {
    return FREE_DEFAULT_MODEL;
  }
  return model;
}

/**
 * Get the default AI model. Agent projects stay on the free plan until the
 * human claims them, and that plan cannot run Opus.
 */
export function getDefaultModel(): string {
  return resolveDefaultModel(
    getConfigValue('defaultModel'),
    getCredentials().agent?.authType,
  );
}

export { FREE_DEFAULT_MODEL };

/**
 * Clear the current context (workspace/project/bucket)
 * Called on logout to prevent context from persisting across different accounts
 */
export function clearContext(): void {
  clearConfigValue('currentWorkspace');
  clearConfigValue('currentWorkspaceId');
  clearConfigValue('currentProject');
  clearConfigValue('currentProjectId');
  clearConfigValue('currentBucket');
}

/**
 * Set the current context (workspace/project/bucket)
 */
export function setContext(
  workspace?: string,
  project?: string,
  bucket?: string,
  workspaceId?: string,
  projectId?: string
): void {
  if (workspace !== undefined) {
    if (workspace) {
      setConfigValue('currentWorkspace', workspace);
    } else {
      clearConfigValue('currentWorkspace');
    }
  }
  if (workspaceId !== undefined) {
    if (workspaceId) {
      setConfigValue('currentWorkspaceId', workspaceId);
    } else {
      clearConfigValue('currentWorkspaceId');
    }
  }
  if (project !== undefined) {
    if (project) {
      setConfigValue('currentProject', project);
    } else {
      clearConfigValue('currentProject');
    }
  }
  if (projectId !== undefined) {
    if (projectId) {
      setConfigValue('currentProjectId', projectId);
    } else {
      clearConfigValue('currentProjectId');
    }
  }
  if (bucket !== undefined) {
    if (bucket) {
      setConfigValue('currentBucket', bucket);
    } else {
      clearConfigValue('currentBucket');
    }
  }
}

/**
 * Get the config directory path
 */
export function getConfigDir(): string {
  return CONFIG_DIR;
}

export default {
  getConfig,
  getConfigValue,
  setConfigValue,
  setConfig,
  clearConfigValue,
  resetConfig,
  getFreshContext,
  getCredentials,
  getCredentialValue,
  setCredentials,
  clearCredentials,
  clearBucketCredentials,
  isAuthenticated,
  getApiUrl,
  getCurrentBucketSlug,
  getCurrentWorkspaceSlug,
  getCurrentWorkspaceId,
  getCurrentProjectSlug,
  getCurrentProjectId,
  getDefaultModel,
  setContext,
  clearContext,
  getConfigDir,
};
