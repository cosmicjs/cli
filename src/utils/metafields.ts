/**
 * Metafield input
 * Reads and checks the field definitions passed to `cosmic types`
 */

import { readFileSync } from 'fs';

export interface MetafieldInput {
  key: string;
  title: string;
  type: string;
  [property: string]: unknown;
}

// Where nested fields live for the types that have them.
const NESTED_KEYS = ['children', 'repeater_fields'] as const;

function checkFields(fields: unknown, path: string): MetafieldInput[] {
  if (!Array.isArray(fields)) {
    throw new Error(`${path} must be a JSON array of fields.`);
  }

  const seen = new Set<string>();
  return fields.map((field, index) => {
    const at = `${path}[${index}]`;
    if (typeof field !== 'object' || field === null || Array.isArray(field)) {
      throw new Error(`${at} must be an object with key, title, and type.`);
    }

    const record = field as Record<string, unknown>;
    for (const name of ['key', 'title', 'type']) {
      if (typeof record[name] !== 'string' || !(record[name] as string).trim()) {
        throw new Error(`${at} needs a "${name}".`);
      }
    }

    const key = record.key as string;
    if (seen.has(key)) {
      throw new Error(`${path} has more than one field with the key "${key}".`);
    }
    seen.add(key);

    for (const nested of NESTED_KEYS) {
      if (record[nested] !== undefined && record[nested] !== null) {
        checkFields(record[nested], `${at}.${nested}`);
      }
    }

    return record as MetafieldInput;
  });
}

/**
 * Parse a fields option: inline JSON, `@file.json`, or `@-` for stdin. Accepts
 * an array, or an object with a `metafields` array such as the output of
 * `cosmic types get <slug> --json`.
 */
export function parseMetafields(value: string, flag = '--metafields'): MetafieldInput[] {
  let raw = value;
  if (value.startsWith('@')) {
    const source = value.slice(1);
    try {
      raw = readFileSync(source === '-' ? 0 : source, 'utf8');
    } catch (error) {
      throw new Error(`Could not read ${flag} file: ${(error as Error).message}`);
    }
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error(`${flag} is not valid JSON. Pass a JSON array, or @file.json.`);
  }

  const fields =
    typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)
      ? (parsed as { metafields?: unknown }).metafields
      : parsed;

  return checkFields(fields, flag);
}

/**
 * Append fields to an object type's current ones. Existing fields are passed
 * through untouched, because an update replaces the whole list.
 */
export function appendMetafields<T extends { key: string }>(
  current: T[],
  added: MetafieldInput[]
): Array<T | MetafieldInput> {
  const existing = new Set(current.map((field) => field.key));
  const clash = added.find((field) => existing.has(field.key));
  if (clash) {
    throw new Error(
      `A field with the key "${clash.key}" already exists. To change it, pass the full list with --metafields.`
    );
  }
  return [...current, ...added];
}
