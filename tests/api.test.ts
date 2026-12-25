/**
 * Unit tests for `cosmic api` path, field, and header parsing.
 * No network or login needed.
 */

import { describe, it, expect } from 'vitest';
import {
  buildQuery,
  buildRequestBody,
  normalizeApiPath,
  parseHeader,
  parsePair,
  parseTypedValue,
} from '../src/commands/api.js';

describe('normalizeApiPath', () => {
  it('adds a leading slash and strips a /v3 prefix', () => {
    expect(normalizeApiPath('users/get')).toBe('/users/get');
    expect(normalizeApiPath('/v3/users/get')).toBe('/users/get');
    expect(normalizeApiPath('/users/get')).toBe('/users/get');
  });

  it('rejects full URLs and parent segments', () => {
    expect(() => normalizeApiPath('https://dapi.cosmicjs.com/v3/users/get')).toThrow(
      /not a full URL/
    );
    expect(() => normalizeApiPath('/users/../secrets')).toThrow(/\.\./);
  });
});

describe('request fields', () => {
  it('parses typed and raw body fields', () => {
    expect(parseTypedValue('true')).toBe(true);
    expect(parseTypedValue('12')).toBe(12);
    expect(parseTypedValue('{"a":1}')).toEqual({ a: 1 });
    expect(
      buildRequestBody({
        field: ['published=true', 'count=2'],
        rawField: ['title=Hello'],
      })
    ).toEqual({ published: true, count: 2, title: 'Hello' });
  });

  it('parses query pairs and headers', () => {
    expect(parsePair('limit=10', '--query')).toEqual(['limit', '10']);
    expect(buildQuery({ query: ['limit=10', 'slug=blog'] })).toEqual({
      limit: '10',
      slug: 'blog',
    });
    expect(parseHeader('X-Test: yes')).toEqual(['X-Test', 'yes']);
  });
});
