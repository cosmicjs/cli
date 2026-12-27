/**
 * Team Commands
 * Manage project team members
 */

import { Command } from 'commander';
import chalk from 'chalk';
import { requireAuth } from '../config/context.js';
import { getCurrentBucketSlug, getCurrentProjectId } from '../config/store.js';
import * as display from '../utils/display.js';
import * as spinner from '../utils/spinner.js';
import * as prompts from '../utils/prompts.js';
import { getBucket } from '../api/dashboard/core.js';
import {
  listProjectTeam,
  addProjectTeamMember,
  updateProjectTeamMember,
  removeProjectTeamMember,
  type BucketRole,
  type BucketRoleName,
  type ProjectRole,
} from '../api/dashboard/team.js';
import {
  assertRoleFlags,
  buildBucketRoles,
  isBucketId,
  parseBucketRole,
  parseObjectTypes,
  parseProjectRole,
  requireUserInviteFlags,
  type TeamInviteFlags,
} from './teamInvite.js';

/**
 * Require a project to be selected
 */
function requireProject(): string {
  const projectId = getCurrentProjectId();
  if (!projectId) {
    throw new Error(
      'No project selected. Run `cosmic use` to set your workspace, then `cosmic cd` to navigate to a project.'
    );
  }
  return projectId;
}

function finishSpinner(json: boolean | undefined, message?: string): void {
  if (json) {
    spinner.stop();
    return;
  }
  if (message) spinner.succeed(message);
  else spinner.stop();
}

async function resolveBucketId(bucketRef?: string): Promise<string> {
  const ref = bucketRef || getCurrentBucketSlug();
  if (!ref) {
    throw new Error(
      'No bucket selected. Pass --bucket <slug> or run `cosmic use` to select a bucket.'
    );
  }
  if (isBucketId(ref)) return ref;

  const bucket = await getBucket(ref);
  if (!bucket?.id) {
    throw new Error(`Bucket not found: ${ref}`);
  }
  return bucket.id;
}

async function promptProjectRole(message: string): Promise<ProjectRole> {
  return prompts.select({
    message,
    choices: [
      { name: 'admin' as const, message: 'Admin - Full access' },
      { name: 'manager' as const, message: 'Manager - Manage content and settings' },
      { name: 'user' as const, message: 'User - Content access based on bucket roles' },
    ],
  });
}

async function promptBucketRole(): Promise<BucketRoleName> {
  return prompts.select({
    message: 'Bucket role:',
    choices: [
      { name: 'admin' as const, message: 'Admin - Full bucket access' },
      { name: 'developer' as const, message: 'Developer - Content and schema' },
      { name: 'editor' as const, message: 'Editor - Create and publish content' },
      { name: 'contributor' as const, message: 'Contributor - Drafts for selected types' },
    ],
  });
}

async function resolveUserBucketRoles(flags: TeamInviteFlags): Promise<BucketRole[]> {
  let bucketRoleValue = flags.bucketRole;
  if (!bucketRoleValue) {
    if (flags.json) {
      requireUserInviteFlags(flags);
    }
    bucketRoleValue = await promptBucketRole();
  }

  const bucketRole = parseBucketRole(bucketRoleValue);
  let objectTypes = parseObjectTypes(flags.objectTypes);
  if (bucketRole === 'contributor' && objectTypes.length === 0) {
    if (flags.json) {
      throw new Error('Contributor invites need --object-types, for example posts,pages.');
    }
    const typed = await prompts.text({
      message: 'Object type slugs (comma-separated):',
      required: true,
    });
    objectTypes = parseObjectTypes(typed);
  }

  const bucketId = await resolveBucketId(flags.bucket);
  return buildBucketRoles({
    bucketId,
    bucketRole,
    draftOnly: flags.draftOnly,
    objectTypes,
  });
}

async function resolveInviteAccess(
  flags: TeamInviteFlags,
  rolePrompt: string
): Promise<{ role: ProjectRole; bucket_roles?: BucketRole[] }> {
  const role = flags.role ? parseProjectRole(flags.role) : await promptProjectRole(rolePrompt);
  assertRoleFlags(role, flags);

  if (role !== 'user') {
    return { role };
  }

  return {
    role,
    bucket_roles: await resolveUserBucketRoles(flags),
  };
}

/**
 * List team members
 */
async function listTeam(options: { json?: boolean }): Promise<void> {
  requireAuth();
  const projectId = requireProject();

  try {
    if (!options.json) spinner.start('Loading team members...');
    const team = await listProjectTeam(projectId);
    finishSpinner(options.json, `Found ${team.length} team member(s)`);

    if (options.json) {
      display.json(team);
      return;
    }

    if (team.length === 0) {
      display.info('No team members found');
      return;
    }

    const table = display.createTable({
      head: ['Email', 'Name', 'Role', 'Status'],
    });

    for (const member of team) {
      const name = [member.first_name, member.last_name].filter(Boolean).join(' ') || '-';
      table.push([
        chalk.cyan(member.email),
        name,
        formatRole(member.project_role),
        member.status || '-',
      ]);
    }

    console.log(table.toString());
  } catch (error) {
    spinner.fail('Failed to load team members');
    display.error((error as Error).message);
    process.exit(1);
  }
}

/**
 * Add team member
 */
async function addTeamMember(email: string, options: TeamInviteFlags): Promise<void> {
  requireAuth();
  const projectId = requireProject();

  try {
    const access = await resolveInviteAccess(options, 'Project role:');

    if (!options.json) spinner.start('Adding team member...');
    const result = await addProjectTeamMember(projectId, {
      users: [
        {
          email,
          project_role: access.role,
          ...(access.bucket_roles ? { bucket_roles: access.bucket_roles } : {}),
        },
      ],
    });

    if (result.errors.length) {
      throw new Error(result.errors[0]?.message || 'Failed to add team member');
    }

    finishSpinner(options.json, `Added ${chalk.cyan(email)} as ${formatRole(access.role)}`);
    if (options.json) {
      display.json(result);
    }
  } catch (error) {
    spinner.fail('Failed to add team member');
    display.error((error as Error).message);
    process.exit(1);
  }
}

/**
 * Update team member
 */
async function updateTeamMemberCmd(userId: string, options: TeamInviteFlags): Promise<void> {
  requireAuth();
  const projectId = requireProject();

  try {
    const access = await resolveInviteAccess(options, 'New project role:');

    if (!options.json) spinner.start('Updating team member...');
    const result = await updateProjectTeamMember(projectId, userId, {
      project_role: access.role,
      ...(access.bucket_roles ? { bucket_roles: access.bucket_roles } : {}),
    });
    finishSpinner(options.json, `Updated team member role to ${formatRole(access.role)}`);
    if (options.json) {
      display.json(result);
    }
  } catch (error) {
    spinner.fail('Failed to update team member');
    display.error((error as Error).message);
    process.exit(1);
  }
}

/**
 * Remove team member
 */
async function removeTeamMember(
  userId: string,
  options: { force?: boolean; json?: boolean }
): Promise<void> {
  requireAuth();
  const projectId = requireProject();

  if (!options.force) {
    const confirmed = await prompts.confirm({
      message: `Remove team member "${userId}" from this project?`,
    });

    if (!confirmed) {
      display.info('Cancelled');
      return;
    }
  }

  try {
    if (!options.json) spinner.start('Removing team member...');
    await removeProjectTeamMember(projectId, userId);
    finishSpinner(options.json, 'Removed team member');
    if (options.json) {
      display.json({ removed: true, user_id: userId });
    }
  } catch (error) {
    spinner.fail('Failed to remove team member');
    display.error((error as Error).message);
    process.exit(1);
  }
}

/**
 * Format role for display
 */
function formatRole(role: string): string {
  switch (role) {
    case 'admin':
      return chalk.red('admin');
    case 'manager':
      return chalk.yellow('manager');
    case 'user':
      return chalk.blue('user');
    default:
      return role;
  }
}

function addInviteOptions(command: Command): Command {
  return command
    .option('-r, --role <role>', 'Project role (admin, manager, user)')
    .option(
      '--bucket-role <role>',
      'Bucket role for --role user (admin, developer, editor, contributor)'
    )
    .option('--bucket <slug>', 'Bucket slug or id for --role user. Defaults to the current bucket')
    .option('--draft-only', 'Restrict a user to drafts')
    .option('--object-types <types>', 'Object type slugs for a contributor, comma-separated')
    .option('--json', 'Output as JSON');
}

/**
 * Create team commands
 */
export function createTeamCommands(program: Command): void {
  const teamCmd = program.command('team').description('Manage project team members');

  teamCmd
    .command('list')
    .alias('ls')
    .description('List team members')
    .option('--json', 'Output as JSON')
    .action(listTeam);

  addInviteOptions(teamCmd.command('add <email>').description('Add a team member')).action(
    addTeamMember
  );

  addInviteOptions(
    teamCmd.command('update <userId>').alias('edit').description('Update a team member role')
  ).action(updateTeamMemberCmd);

  teamCmd
    .command('remove <userId>')
    .alias('rm')
    .description('Remove a team member')
    .option('-f, --force', 'Skip confirmation')
    .option('--json', 'Output as JSON')
    .action(removeTeamMember);
}

export default { createTeamCommands };
