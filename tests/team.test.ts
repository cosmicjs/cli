/**
 * Team list parsing and invite payload construction.
 */

import { describe, it, expect } from 'vitest';
import { createProgram } from '../src/program.js';
import { normalizeTeamMember, parseTeamListResponse } from '../src/api/dashboard/team.js';
import {
  assertRoleFlags,
  buildBucketRoles,
  isBucketId,
  parseBucketRole,
  parseObjectTypes,
  parseProjectRole,
  requireUserInviteFlags,
} from '../src/commands/teamInvite.js';

function command(path: string[]) {
  let current = createProgram();
  for (const name of path) {
    const next = current.commands.find((child) => child.name() === name);
    if (!next) throw new Error(`Missing command: ${path.join(' ')}`);
    current = next;
  }
  return current;
}

describe('team list parsing', () => {
  it('reads users from the listTeam response', () => {
    const team = parseTeamListResponse({
      users: [
        {
          id: 'user-1',
          email: 'owner@example.com',
          first_name: 'Ada',
          project_role: { id: 'role-1', role: 'admin', status: 'confirmed' },
        },
      ],
      total: 1,
    } as { users: Array<Record<string, unknown>>; total: number });

    expect(team).toHaveLength(1);
    expect(team[0]).toMatchObject({
      id: 'user-1',
      email: 'owner@example.com',
      first_name: 'Ada',
      project_role: 'admin',
      status: 'confirmed',
    });
  });

  it('still accepts a legacy team array', () => {
    const team = parseTeamListResponse({
      team: [{ id: 'user-2', email: 'legacy@example.com', project_role: 'manager' }],
    });
    expect(team[0]?.project_role).toBe('manager');
  });

  it('normalizes nested bucket roles', () => {
    const member = normalizeTeamMember({
      id: 'user-3',
      email: 'editor@example.com',
      project_role: { role: 'user', status: 'pending' },
      bucket_roles: [
        {
          role: 'editor',
          publishing_restrictions: 'draft_only',
          bucket: { id: 'bucket-1', slug: 'blog' },
        },
      ],
    });

    expect(member.project_role).toBe('user');
    expect(member.status).toBe('pending');
    expect(member.bucket_roles).toEqual([
      {
        bucket_id: 'bucket-1',
        bucket_slug: 'blog',
        role: 'editor',
        publishing_restrictions: 'draft_only',
      },
    ]);
  });

  it('returns an empty list when the response has no members', () => {
    expect(parseTeamListResponse({ users: [], total: 0 } as never)).toEqual([]);
    expect(parseTeamListResponse(undefined)).toEqual([]);
  });
});

describe('team invite payload', () => {
  it('requires a bucket role for user invites', () => {
    expect(() => requireUserInviteFlags({})).toThrow(/--bucket-role/);
  });

  it('rejects bucket flags on admin invites', () => {
    expect(() => assertRoleFlags('admin', { bucketRole: 'editor' })).toThrow(
      /only when --role is user/
    );
  });

  it('builds a user invite with draft-only access', () => {
    expect(
      buildBucketRoles({
        bucketId: '507f1f77bcf86cd799439011',
        bucketRole: 'editor',
        draftOnly: true,
      })
    ).toEqual([
      {
        bucket_id: '507f1f77bcf86cd799439011',
        role: 'editor',
        publishing_restrictions: 'draft_only',
      },
    ]);
  });

  it('requires object types for contributors', () => {
    expect(() =>
      buildBucketRoles({
        bucketId: '507f1f77bcf86cd799439011',
        bucketRole: 'contributor',
      })
    ).toThrow(/--object-types/);

    expect(
      buildBucketRoles({
        bucketId: '507f1f77bcf86cd799439011',
        bucketRole: 'contributor',
        objectTypes: ['posts', 'pages'],
      })
    ).toEqual([
      {
        bucket_id: '507f1f77bcf86cd799439011',
        role: 'contributor',
        object_types: ['posts', 'pages'],
      },
    ]);
  });

  it('parses roles and object type lists', () => {
    expect(parseProjectRole('User')).toBe('user');
    expect(parseBucketRole('Editor')).toBe('editor');
    expect(parseObjectTypes('posts, pages')).toEqual(['posts', 'pages']);
    expect(isBucketId('507f1f77bcf86cd799439011')).toBe(true);
    expect(isBucketId('blog')).toBe(false);
  });
});

describe('team command flags', () => {
  it('exposes bucket role flags on add and update', () => {
    for (const path of [
      ['team', 'add'],
      ['team', 'update'],
    ]) {
      const flags = command(path).options.map((option) => option.long);
      expect(flags).toEqual(
        expect.arrayContaining([
          '--role',
          '--bucket-role',
          '--bucket',
          '--draft-only',
          '--object-types',
          '--json',
        ])
      );
    }
  });
});
