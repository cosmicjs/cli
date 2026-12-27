/**
 * Dashboard API - Team
 * Project team member management
 */

import { get, post, patch, del } from '../client.js';

// ============================================================================
// Types
// ============================================================================

export type ProjectRole = 'admin' | 'manager' | 'user';
export type BucketRoleName = 'admin' | 'developer' | 'editor' | 'contributor';

export interface BucketRole {
  bucket_id: string;
  role: BucketRoleName;
  publishing_restrictions?: 'draft_only';
  additional_permissions?: string[];
  object_types?: string[];
  bucket_slug?: string;
}

export interface TeamMember {
  id: string;
  user_id?: string;
  email: string;
  first_name?: string;
  last_name?: string;
  avatar_url?: string;
  project_role: ProjectRole;
  bucket_roles?: BucketRole[];
  status?: string;
  created_at?: string;
}

export interface AddTeamMemberUser {
  email: string;
  project_role: ProjectRole;
  bucket_roles?: BucketRole[];
}

export interface AddTeamMemberData {
  users: AddTeamMemberUser[];
}

export interface UpdateTeamMemberData {
  project_role: ProjectRole;
  bucket_roles?: BucketRole[];
}

export interface AddTeamMemberResult {
  users: TeamMember[];
  errors: Array<{ email?: string; statusCode?: number; message: string }>;
}

export interface UpdateTeamMemberResult {
  user: TeamMember;
}

type RawProjectRole = ProjectRole | { id?: string; role?: string; status?: string };

type RawBucketRole = {
  bucket_id?: string;
  role?: string;
  publishing_restrictions?: 'draft_only';
  additional_permissions?: string[];
  object_types?: string[];
  bucket?: { id?: string; slug?: string };
};

type RawTeamMember = {
  id?: string;
  user_id?: string;
  email?: string;
  first_name?: string;
  last_name?: string;
  avatar_url?: string;
  project_role?: RawProjectRole;
  bucket_roles?: RawBucketRole[];
  status?: string;
  created_at?: string;
};

type TeamListResponse = {
  users?: RawTeamMember[];
  team?: RawTeamMember[];
};

const PROJECT_ROLES = new Set<string>(['admin', 'manager', 'user']);
const BUCKET_ROLES = new Set<string>(['admin', 'developer', 'editor', 'contributor']);

function asProjectRole(value: string | undefined): ProjectRole | undefined {
  if (value && PROJECT_ROLES.has(value)) return value as ProjectRole;
  return undefined;
}

function asBucketRoleName(value: string | undefined): BucketRoleName | undefined {
  if (value && BUCKET_ROLES.has(value)) return value as BucketRoleName;
  return undefined;
}

function normalizeBucketRole(raw: RawBucketRole): BucketRole | null {
  const role = asBucketRoleName(raw.role);
  const bucketId = raw.bucket_id || raw.bucket?.id;
  if (!role || !bucketId) return null;

  const normalized: BucketRole = {
    bucket_id: bucketId,
    role,
  };
  if (raw.bucket?.slug) normalized.bucket_slug = raw.bucket.slug;
  if (raw.publishing_restrictions) {
    normalized.publishing_restrictions = raw.publishing_restrictions;
  }
  if (raw.additional_permissions?.length) {
    normalized.additional_permissions = raw.additional_permissions;
  }
  if (raw.object_types?.length) normalized.object_types = raw.object_types;
  return normalized;
}

/**
 * Flatten the listTeam user shape. The API returns nested project_role
 * objects and bucket_roles with nested bucket documents.
 */
export function normalizeTeamMember(raw: RawTeamMember): TeamMember {
  const nestedRole =
    raw.project_role && typeof raw.project_role === 'object' ? raw.project_role : undefined;
  const projectRole =
    asProjectRole(typeof raw.project_role === 'string' ? raw.project_role : nestedRole?.role) ||
    'user';

  const member: TeamMember = {
    id: raw.id || raw.user_id || '',
    email: raw.email || '',
    project_role: projectRole,
  };

  if (raw.user_id) member.user_id = raw.user_id;
  if (raw.first_name) member.first_name = raw.first_name;
  if (raw.last_name) member.last_name = raw.last_name;
  if (raw.avatar_url) member.avatar_url = raw.avatar_url;
  if (raw.created_at) member.created_at = raw.created_at;

  const status = raw.status || nestedRole?.status;
  if (status) member.status = status;

  const bucketRoles = (raw.bucket_roles || [])
    .map(normalizeBucketRole)
    .filter((role): role is BucketRole => role !== null);
  if (bucketRoles.length) member.bucket_roles = bucketRoles;

  return member;
}

/**
 * listTeam returns `{ users, total }`. Older CLI code expected `{ team }`.
 */
export function parseTeamListResponse(
  response: TeamListResponse | RawTeamMember[] | null | undefined
): TeamMember[] {
  if (!response) return [];
  if (Array.isArray(response)) return response.map(normalizeTeamMember);
  const raw = response.users || response.team || [];
  return raw.map(normalizeTeamMember);
}

// ============================================================================
// API Functions
// ============================================================================

export async function listProjectTeam(projectId: string): Promise<TeamMember[]> {
  const response = await get<TeamListResponse>('/projects/listTeam', {
    params: { project_id: projectId },
  });
  return parseTeamListResponse(response);
}

export async function addProjectTeamMember(
  projectId: string,
  data: AddTeamMemberData
): Promise<AddTeamMemberResult> {
  const response = await post<AddTeamMemberResult>('/projects/addTeamMember', {
    project_id: projectId,
    data,
  });
  return {
    users: (response.users || []).map((user) =>
      normalizeTeamMember(user as unknown as RawTeamMember)
    ),
    errors: response.errors || [],
  };
}

export async function updateProjectTeamMember(
  projectId: string,
  userId: string,
  data: UpdateTeamMemberData
): Promise<UpdateTeamMemberResult> {
  const response = await patch<UpdateTeamMemberResult>('/projects/updateTeamMember', {
    project_id: projectId,
    user_id: userId,
    data,
  });
  return {
    user: normalizeTeamMember((response.user || {}) as unknown as RawTeamMember),
  };
}

export async function removeProjectTeamMember(projectId: string, userId: string): Promise<void> {
  await del('/projects/deleteTeamMember', {
    params: { project_id: projectId, user_id: userId },
  });
}

export async function searchProjectTeamMember(
  projectId: string,
  email: string
): Promise<TeamMember | null> {
  const response = await post<{ user: RawTeamMember | null }>('/projects/searchTeamMember', {
    project_id: projectId,
    email,
  });
  return response.user ? normalizeTeamMember(response.user) : null;
}
