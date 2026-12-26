import { describe, expect, it } from 'vitest';
import { apiErrorMessage } from '../src/utils/apiError.js';

describe('apiErrorMessage', () => {
  it('adds the command that lifts a plan limit', () => {
    expect(
      apiErrorMessage(
        { message: 'Object limit reached (1/1).', upgrade_command: 'cosmic upgrade --workspace' },
        'fallback'
      )
    ).toBe('Object limit reached (1/1).\nTo lift this limit, run: cosmic upgrade --workspace');
  });

  it('uses the message, then the error, then the fallback', () => {
    expect(apiErrorMessage({ message: 'm', error: 'e' }, 'f')).toBe('m');
    expect(apiErrorMessage({ error: 'e' }, 'f')).toBe('e');
    expect(apiErrorMessage(undefined, 'f')).toBe('f');
    expect(apiErrorMessage('<html>', 'f')).toBe('f');
  });
});
