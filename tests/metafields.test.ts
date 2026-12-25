/**
 * Unit tests for metafield input. No network or login needed.
 */

import { describe, it, expect } from 'vitest';
import { mkdtempSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { appendMetafields, parseMetafields } from '../src/utils/metafields.js';

const name = { key: 'name', title: 'Name', type: 'text' };
const photo = { key: 'photo', title: 'Photo', type: 'file' };

describe('parseMetafields', () => {
  it('reads an inline array and keeps extra properties', () => {
    expect(parseMetafields(JSON.stringify([{ ...name, required: true }]))).toEqual([
      { ...name, required: true },
    ]);
  });

  it('reads a file, including the output of `types get --json`', () => {
    const file = join(mkdtempSync(join(tmpdir(), 'cosmic-')), 'type.json');
    writeFileSync(file, JSON.stringify({ slug: 'posts', metafields: [name, photo] }));
    expect(parseMetafields(`@${file}`)).toEqual([name, photo]);
  });

  it('names what is wrong', () => {
    expect(() => parseMetafields('[{')).toThrow(/--metafields is not valid JSON/);
    expect(() => parseMetafields('{}')).toThrow(/must be a JSON array/);
    expect(() => parseMetafields('@/no/such/file.json')).toThrow(/Could not read/);
    expect(() => parseMetafields('[{"key":"a","type":"text"}]')).toThrow(/\[0\] needs a "title"/);
    expect(() => parseMetafields(JSON.stringify([name, name]))).toThrow(/more than one field/);
  });

  it('checks nested fields', () => {
    const parent = { key: 'seo', title: 'SEO', type: 'parent', children: [{ key: 'x' }] };
    expect(() => parseMetafields(JSON.stringify([parent]))).toThrow(
      /\[0\]\.children\[0\] needs a "title"/
    );
  });
});

describe('appendMetafields', () => {
  it('keeps existing fields unchanged and in order', () => {
    const existing = { ...name, id: 'field-1', helptext: 'Full name' };
    expect(appendMetafields([existing], [photo])).toEqual([existing, photo]);
  });

  it('refuses a key that already exists', () => {
    expect(() => appendMetafields([name], [name])).toThrow(/"name" already exists/);
  });
});
