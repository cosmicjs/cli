/**
 * Commit code changes that the backend prepared but did not commit.
 *
 * Interactive repository updates always come back this way, so nothing reaches
 * GitHub until the CLI asks for the commit.
 */

import chalk from 'chalk';
import { commitPendingOperations, getLatestDeploymentStatus } from '../api/dashboard.js';
import type { RepositoryPendingOperations } from '../api/dashboard/ai.js';

export interface PendingCommitRepo {
  id: string;
  vercelProjectId?: string;
}

export interface PendingCommitResult {
  committed: boolean;
  /** The deployment that was live before the commit, so polling can skip it. */
  previousDeploymentId?: string;
}

export async function commitPendingChanges(
  bucketSlug: string,
  repo: PendingCommitRepo,
  pending: RepositoryPendingOperations
): Promise<PendingCommitResult> {
  const count = pending.operations.length;
  console.log();
  console.log(chalk.cyan(`  📤 Committing ${count} file(s) to ${pending.repo_full_name} (${pending.branch})...`));

  const previous = await getLatestDeploymentStatus(bucketSlug, repo.vercelProjectId).catch(() => null);
  const result = await commitPendingOperations({
    bucketSlug,
    operations: pending.operations,
    commitMessage: pending.commit_message,
    branch: pending.branch,
    repoFullName: pending.repo_full_name,
    repositoryId: repo.id,
  });

  if (!result.success) {
    console.log(chalk.red(`  ✗ Failed to commit changes: ${result.message || result.error}`));
    console.log(chalk.dim('  Nothing was changed in the repository. Run "cosmic update" again to retry.'));
    return { committed: false };
  }

  console.log(chalk.green('  ✓ Changes committed'));
  for (const { path } of pending.operations) {
    console.log(chalk.dim(`    ${path}`));
  }
  return { committed: true, previousDeploymentId: previous?.deployment?.deploymentId };
}
