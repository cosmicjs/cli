/**
 * Team invite helpers
 * Build the add/update payload the dashboard API expects.
 */

import type { BucketRole, BucketRoleName, ProjectRole } from '../api/dashboard/team.js';

export const PROJECT_ROLES: ProjectRole[] = ['admin', 'manager', 'user'];
export const BUCKET_ROLES: BucketRoleName[] = ['admin', 'developer', 'editor', 'contributor'];

export interface TeamInviteFlags {
  role?: string;
  bucketRole?: string;
  bucket?: string;
  draftOnly?: boolean;
  objectTypes?: string;
  json?: boolean;
}

export function parseProjectRole(value: string): ProjectRole {
  const role = value.trim().toLowerCase();
  if (!PROJECT_ROLES.includes(role as ProjectRole)) {
    throw new Error(`Invalid project role "${value}". Use admin, manager, or user.`);
  }
  return role as ProjectRole;
}

export function parseBucketRole(value: string): BucketRoleName {
  const role = value.trim().toLowerCase();
  if (!BUCKET_ROLES.includes(role as BucketRoleName)) {
    throw new Error(
      `Invalid bucket role "${value}". Use admin, developer, editor, or contributor.`
    );
  }
  return role as BucketRoleName;
}

export function parseObjectTypes(value?: string): string[] {
  if (!value) return [];
  return value
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}

export function isBucketId(value: string): boolean {
  return /^[a-fA-F0-9]{24}$/.test(value);
}

export function assertRoleFlags(projectRole: ProjectRole, flags: TeamInviteFlags): void {
  if (projectRole === 'user') return;

  if (flags.bucketRole || flags.bucket || flags.draftOnly || flags.objectTypes) {
    throw new Error(
      '--bucket-role, --bucket, --draft-only, and --object-types apply only when --role is user.'
    );
  }
}

export function requireUserInviteFlags(flags: TeamInviteFlags): void {
  if (!flags.bucketRole) {
    throw new Error('User invites need --bucket-role (admin, developer, editor, or contributor).');
  }
}

export function buildBucketRoles(input: {
  bucketId: string;
  bucketRole: BucketRoleName;
  draftOnly?: boolean;
  objectTypes?: string[];
}): BucketRole[] {
  if (
    input.bucketRole === 'contributor' &&
    (!input.objectTypes || input.objectTypes.length === 0)
  ) {
    throw new Error('Contributor invites need --object-types, for example posts,pages.');
  }

  const role: BucketRole = {
    bucket_id: input.bucketId,
    role: input.bucketRole,
  };
  if (input.draftOnly) role.publishing_restrictions = 'draft_only';
  if (input.objectTypes?.length) role.object_types = input.objectTypes;
  return [role];
}
