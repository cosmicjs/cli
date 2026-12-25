/**
 * Raw dashboard API requests, like `gh api`.
 * Calls any dashboard route with the current login or account token.
 */

import { Command } from 'commander';
import { readFileSync } from 'fs';
import axios, { AxiosError } from 'axios';
import { getApiUrl } from '../config/store.js';
import { getAuthHeaders } from '../auth/manager.js';
import { isProjectTokenMode, personalTokenFromEnv } from '../auth/projectToken.js';
import { CLI_VERSION } from '../version.js';
import * as display from '../utils/display.js';

const METHODS = new Set(['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD']);

export interface ApiFlags {
  field?: string[];
  rawField?: string[];
  query?: string[];
  header?: string[];
  input?: string;
  include?: boolean;
}

export function collect(value: string, previous: string[] = []): string[] {
  return previous.concat([value]);
}

export function normalizeApiPath(path: string): string {
  const trimmed = path.trim();
  if (!trimmed) {
    throw new Error('Pass a dashboard API path, for example /users/get');
  }
  if (/^https?:\/\//i.test(trimmed)) {
    throw new Error('Pass a path on the dashboard API, not a full URL.');
  }
  if (trimmed.includes('..')) {
    throw new Error('The path cannot contain ..');
  }

  let normalized = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
  if (normalized === '/v3' || normalized.startsWith('/v3/')) {
    normalized = normalized.slice(3) || '/';
  }
  return normalized;
}

export function parsePair(pair: string, label: string): [string, string] {
  const index = pair.indexOf('=');
  if (index <= 0) {
    throw new Error(`${label} must look like key=value`);
  }
  return [pair.slice(0, index), pair.slice(index + 1)];
}

export function parseTypedValue(value: string): unknown {
  if (value === 'true') return true;
  if (value === 'false') return false;
  if (value === 'null') return null;
  if (value !== '' && !Number.isNaN(Number(value)) && /^-?\d+(\.\d+)?$/.test(value)) {
    return Number(value);
  }
  if (
    (value.startsWith('{') && value.endsWith('}')) ||
    (value.startsWith('[') && value.endsWith(']'))
  ) {
    return JSON.parse(value);
  }
  return value;
}

export function parseHeader(header: string): [string, string] {
  const index = header.indexOf(':');
  if (index <= 0) {
    throw new Error('Headers must look like Name: value');
  }
  return [header.slice(0, index).trim(), header.slice(index + 1).trim()];
}

function readInput(source: string): unknown {
  const raw = source === '-' ? readFileSync(0, 'utf8') : readFileSync(source, 'utf8');
  if (!raw.trim()) return undefined;
  return JSON.parse(raw);
}

export function buildRequestBody(options: ApiFlags): unknown {
  const fields = options.field || [];
  const rawFields = options.rawField || [];
  const hasFields = fields.length > 0 || rawFields.length > 0;

  if (options.input && hasFields) {
    throw new Error('Use --input or --field/--raw-field, not both.');
  }

  if (options.input) {
    return readInput(options.input);
  }

  if (!hasFields) return undefined;

  const body: Record<string, unknown> = {};
  for (const pair of fields) {
    const [key, value] = parsePair(pair, '--field');
    body[key] = parseTypedValue(value);
  }
  for (const pair of rawFields) {
    const [key, value] = parsePair(pair, '--raw-field');
    body[key] = value;
  }
  return body;
}

export function buildQuery(options: ApiFlags): Record<string, string> {
  const query: Record<string, string> = {};
  for (const pair of options.query || []) {
    const [key, value] = parsePair(pair, '--query');
    query[key] = value;
  }
  return query;
}

export function requireAccountAuth(): void {
  // Bucket keys are sent without Bearer, and account routes reject them.
  const hasAccount = Boolean(getAuthHeaders().Authorization?.startsWith('Bearer '));
  // COSMIC_PROJECT_TOKEN limits this process, for example under `cosmic run`,
  // so it must not fall back to the stored login.
  const limitedByEnv = Boolean(process.env.COSMIC_PROJECT_TOKEN) && !personalTokenFromEnv();

  if (limitedByEnv || (!hasAccount && isProjectTokenMode())) {
    throw new Error(
      'cosmic api needs a Cosmic login or account token. A project token only covers content commands. Run `cosmic login`.'
    );
  }
  if (!hasAccount) {
    throw new Error(
      'Not authenticated. Run `cosmic login` or set COSMIC_TOKEN to an account token.'
    );
  }
}

async function runApi(methodArg: string, pathArg: string, options: ApiFlags): Promise<void> {
  const method = methodArg.toUpperCase();
  if (!METHODS.has(method)) {
    throw new Error(`Unsupported method ${methodArg}. Use GET, POST, PUT, PATCH, DELETE, or HEAD.`);
  }

  requireAccountAuth();

  const path = normalizeApiPath(pathArg);
  const headers: Record<string, string> = {
    Accept: 'application/json',
    Origin: 'https://app.cosmicjs.com',
    'User-Agent': `CosmicCLI/${CLI_VERSION}`,
    'X-Cosmic-Client': 'cli',
    ...getAuthHeaders(),
  };
  for (const header of options.header || []) {
    const [name, value] = parseHeader(header);
    headers[name] = value;
  }

  const data = buildRequestBody(options);
  if (data !== undefined && !headers['Content-Type'] && !headers['content-type']) {
    headers['Content-Type'] = 'application/json';
  }

  try {
    const response = await axios.request({
      baseURL: getApiUrl(),
      url: path,
      method,
      params: buildQuery(options),
      data,
      headers,
      timeout: 60000,
      validateStatus: () => true,
      transformResponse: [(body) => body],
    });

    if (options.include) {
      console.log(`HTTP ${response.status}`);
    }

    const raw = typeof response.data === 'string' ? response.data : '';
    if (raw) {
      try {
        display.json(JSON.parse(raw));
      } catch {
        process.stdout.write(raw.endsWith('\n') ? raw : `${raw}\n`);
      }
    }

    if (response.status >= 400) {
      process.exit(1);
    }
  } catch (error) {
    const axiosError = error as AxiosError;
    throw new Error(axiosError.message || 'Request failed');
  }
}

export function createApiCommands(program: Command): void {
  program
    .command('api')
    .description('Call any dashboard API route with the current login')
    .argument('<method>', 'HTTP method: GET, POST, PUT, PATCH, DELETE, or HEAD')
    .argument('<path>', 'Dashboard API path, for example /users/get')
    .option('-f, --field <pair>', 'Add a typed JSON body field (key=value)', collect, [])
    .option('--raw-field <pair>', 'Add a string JSON body field (key=value)', collect, [])
    .option('-q, --query <pair>', 'Add a query parameter (key=value)', collect, [])
    .option('-H, --header <header>', 'Add a request header (Name: value)', collect, [])
    .option('--input <file>', 'Read the JSON body from a file, or - for stdin')
    .option('-i, --include', 'Print the HTTP status before the body')
    .action(runApi);
}

export default { createApiCommands };
