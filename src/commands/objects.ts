/**
 * Objects Commands
 * CRUD operations for content objects using Cosmic SDK
 */

import { Command } from 'commander';
import chalk from 'chalk';
import { requireBucket } from '../config/context.js';
import * as display from '../utils/display.js';
import * as spinner from '../utils/spinner.js';
import * as prompts from '../utils/prompts.js';
import { getSDKClient, hasSDKClient } from '../api/sdk.js';
import * as api from '../api/dashboard.js';
import { warnDeprecated } from '../utils/deprecated.js';

/**
 * Generate a slug from a title
 */
function generateSlug(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .substring(0, 50);
}

const LIST_STATUSES = ['published', 'draft', 'any'];

/**
 * List objects using SDK
 */
async function listObjects(options: {
  type?: string;
  status?: string;
  limit?: string;
  skip?: string;
  props?: string;
  depth?: string;
  json?: boolean;
}): Promise<void> {
  requireBucket();
  const status = options.status || 'any';
  if (!LIST_STATUSES.includes(status)) {
    throw new Error(`Invalid status "${status}". Use ${LIST_STATUSES.join(', ')}.`);
  }
  const skip = options.skip ? parseInt(options.skip, 10) : 0;
  const sdk = getSDKClient();

  if (!sdk) {
    display.error('SDK not available. Configure bucket keys first.');
    process.exit(1);
  }

  try {
    spinner.start('Loading objects...');

    // Build query for SDK - SDK uses chaining: find(query).status('any').limit(n)
    const query: Record<string, unknown> = {};
    if (options.type) query.type = options.type;
    // The API's status parameter has no draft filter, so drafts go in the query.
    if (status === 'draft') query.status = 'draft';

    const limit = options.limit ? parseInt(options.limit, 10) : 10;

    // Build the query chain
    let chain = sdk.objects.find(query).status(status).limit(limit);
    if (skip) chain = chain.skip(skip);

    // Add props if specified
    if (options.props) {
      const propsArray = options.props.split(',').map(p => p.trim());
      chain = chain.props(propsArray);
    }

    // Add depth if specified
    if (options.depth) {
      chain = chain.depth(parseInt(options.depth, 10));
    }

    // The API answers 404 when nothing matches, and also when the bucket is missing.
    const result = await Promise.resolve(chain).catch(
      (error: { status?: number; message?: string }) => {
        if (error?.status === 404 && error.message?.startsWith('No objects found')) {
          return { objects: [], total: 0 };
        }
        throw error;
      }
    );

    const objects = result.objects || [];
    const total = result.total || objects.length;
    spinner.succeed(`Found ${total} object(s)`);

    if (options.json) {
      display.json(objects);
      return;
    }

    if (objects.length === 0) {
      display.info('No objects found');
      return;
    }

    const table = display.createTable({
      head: ['Title', 'ID', 'Status', 'Type', 'Modified'],
      colWidths: [40, 28, 16, 16, 14],
    });

    for (const obj of objects) {
      table.push([
        chalk.cyan(display.truncate(obj.title, 36) || chalk.dim('-')),
        chalk.dim(obj.id || '-'),
        display.formatStatus(obj.status),
        obj.type || chalk.dim('-'),
        display.formatDate(obj.modified_at || obj.created_at),
      ]);
    }

    console.log(table.toString());

    if (total > objects.length) {
      display.dim(`Showing ${objects.length} of ${total} objects`);
    }
  } catch (error) {
    spinner.fail('Failed to load objects');
    display.error((error as Error).message);
    process.exit(1);
  }
}

/**
 * Get object details using SDK
 */
async function getObject(
  objectId: string,
  options: { props?: string; depth?: string; json?: boolean }
): Promise<void> {
  requireBucket();
  const sdk = getSDKClient();

  if (!sdk) {
    display.error('SDK not available. Configure bucket keys first.');
    process.exit(1);
  }

  try {
    spinner.start('Loading object...');
    // Use find().status('any').limit(1) because findOne doesn't support .status() chaining
    let chain = sdk.objects.find({ id: objectId }).status('any').limit(1);

    // Add props if specified
    if (options.props) {
      const propsArray = options.props.split(',').map(p => p.trim());
      chain = chain.props(propsArray);
    }

    // Add depth if specified
    if (options.depth) {
      chain = chain.depth(parseInt(options.depth, 10));
    }

    const findResult = await chain;
    const obj = findResult.objects?.[0];

    if (!obj) {
      spinner.fail('Object not found');
      return;
    }

    spinner.succeed();

    if (options.json) {
      display.json(obj);
      return;
    }

    display.header(obj.title);
    display.keyValue('ID', obj.id);
    display.keyValue('Slug', obj.slug);
    display.keyValue('Type', obj.type);
    display.keyValue('Status', display.formatStatus(obj.status));
    display.keyValue('Created', display.formatDate(obj.created_at));
    display.keyValue('Modified', display.formatDate(obj.modified_at));

    if (obj.content) {
      display.subheader('Content');
      console.log(obj.content);
    }

    if (obj.metadata && Object.keys(obj.metadata).length > 0) {
      display.subheader('Metadata');
      display.json(obj.metadata);
    }
  } catch (error) {
    spinner.fail('Failed to load object');
    display.error((error as Error).message);
    process.exit(1);
  }
}

/**
 * Create object using SDK
 */
async function createObject(options: {
  type: string;
  title?: string;
  slug?: string;
  content?: string;
  status?: string;
  metadata?: string;
  thumbnail?: string;
  triggerWebhook?: boolean;
  json?: boolean;
}): Promise<void> {
  requireBucket();
  const sdk = getSDKClient();

  if (!sdk) {
    display.error('SDK not available. Configure bucket keys first.');
    process.exit(1);
  }

  // Get title if not provided
  const title =
    options.title ||
    (await prompts.text({
      message: 'Title:',
      required: true,
    }));

  try {
    spinner.start('Creating object...');

    // Auto-generate slug from title if not provided
    const slug = options.slug || generateSlug(title);

    // Build object data for SDK
    const objectData: Record<string, unknown> = {
      title,
      type: options.type,
      slug,
      content: options.content || '',
      status: options.status || 'draft',
    };

    if (options.metadata) {
      try {
        objectData.metadata = JSON.parse(options.metadata);
      } catch {
        spinner.fail('Invalid metadata JSON');
        process.exit(1);
      }
    }

    if (options.thumbnail) objectData.thumbnail = options.thumbnail;
    if (options.triggerWebhook) objectData.trigger_webhook = true;

    const result = await sdk.objects.insertOne(objectData);
    const obj = result.object;
    spinner.succeed(`Created object: ${chalk.cyan(obj.title)}`);

    if (options.json) {
      display.json(obj);
    } else {
      display.keyValue('ID', obj.id);
      display.keyValue('Slug', obj.slug);
      display.keyValue('Status', obj.status || options.status || 'draft');
      if ((obj.status || options.status || 'draft') === 'draft') {
        display.info(
          `Saved as a draft. The public API will not return it until you publish it: cosmic objects publish ${obj.id}`,
        );
      }
    }
  } catch (error) {
    spinner.fail('Failed to create object');
    display.error((error as Error).message);
    process.exit(1);
  }
}

/**
 * Update object using SDK
 */
async function updateObject(
  objectId: string,
  options: {
    title?: string;
    slug?: string;
    content?: string;
    status?: string;
    metadata?: string;
    thumbnail?: string;
    triggerWebhook?: boolean;
    json?: boolean;
  }
): Promise<void> {
  requireBucket();
  const sdk = getSDKClient();

  if (!sdk) {
    display.error('SDK not available. Configure bucket keys first.');
    process.exit(1);
  }

  try {
    spinner.start('Updating object...');

    const data: Record<string, unknown> = {};

    if (options.title) data.title = options.title;
    if (options.slug) data.slug = options.slug;
    if (options.content) data.content = options.content;
    if (options.status) data.status = options.status;
    if (options.thumbnail) data.thumbnail = options.thumbnail;

    if (options.metadata) {
      try {
        data.metadata = JSON.parse(options.metadata);
      } catch {
        spinner.fail('Invalid metadata JSON');
        process.exit(1);
      }
    }

    if (options.triggerWebhook) data.trigger_webhook = true;

    const result = await sdk.objects.updateOne(objectId, data);
    const obj = result.object;
    spinner.succeed(`Updated object: ${chalk.cyan(obj.title)}`);

    if (options.json) {
      display.json(obj);
    }
  } catch (error) {
    spinner.fail('Failed to update object');
    display.error((error as Error).message);
    process.exit(1);
  }
}

/**
 * Save changes as a draft revision. The published version stays live until
 * someone publishes the draft.
 */
async function saveDraft(
  objectId: string,
  options: {
    title?: string;
    slug?: string;
    content?: string;
    metadata?: string;
    json?: boolean;
  }
): Promise<void> {
  requireBucket();
  const sdk = getSDKClient();

  if (!sdk) {
    display.error('SDK not available. Configure bucket keys first.');
    process.exit(1);
  }

  const changes: {
    title?: string;
    slug?: string;
    content?: string;
    metadata?: Record<string, unknown>;
  } = {};
  if (options.title) changes.title = options.title;
  if (options.slug) changes.slug = options.slug;
  if (options.content) changes.content = options.content;
  if (options.metadata) {
    try {
      changes.metadata = JSON.parse(options.metadata);
    } catch {
      throw new Error('Invalid metadata JSON');
    }
  }

  if (Object.keys(changes).length === 0) {
    throw new Error('No changes provided. Use --title, --slug, --content, or --metadata.');
  }

  try {
    spinner.start('Saving draft...');
    const result = await sdk.objectRevisions.insertOne(objectId, changes);
    spinner.succeed('Draft saved. The published version is unchanged.');

    if (options.json) {
      display.json(result.revision);
    }
  } catch (error) {
    spinner.fail('Failed to save draft');
    display.error((error as Error).message);
    process.exit(1);
  }
}

/**
 * Delete objects using SDK
 */
async function deleteObjects(
  objectIds: string[],
  options: { force?: boolean; json?: boolean }
): Promise<void> {
  requireBucket();
  const sdk = getSDKClient();

  if (!sdk) {
    display.error('SDK not available. Configure bucket keys first.');
    process.exit(1);
  }

  if (objectIds.length === 0) {
    display.error('No object IDs provided');
    process.exit(1);
  }

  // Confirm deletion
  if (!options.force) {
    const confirmed = await prompts.confirm({
      message: `Delete ${objectIds.length} object(s)? This cannot be undone.`,
    });

    if (!confirmed) {
      display.info('Cancelled');
      return;
    }
  }

  try {
    spinner.start(`Deleting ${objectIds.length} object(s)...`);
    // Delete each object (SDK deletes one at a time)
    for (const id of objectIds) {
      await sdk.objects.deleteOne(id);
    }
    spinner.succeed(`Deleted ${objectIds.length} object(s)`);
    if (options.json) {
      display.json({ deleted: true, ids: objectIds });
    }
  } catch (error) {
    spinner.fail('Failed to delete objects');
    display.error((error as Error).message);
    process.exit(1);
  }
}

/**
 * Batch operations on objects via v3 API
 */
async function batchObjects(options: {
  file?: string;
  data?: string;
  json?: boolean;
}): Promise<void> {
  requireBucket();
  const sdk = getSDKClient();

  if (!sdk) {
    display.error('SDK not available. Configure bucket keys first.');
    process.exit(1);
  }

  let operations: Array<Record<string, unknown>>;

  if (options.file) {
    try {
      const fs = await import('fs');
      const raw = fs.readFileSync(options.file, 'utf-8');
      const parsed = JSON.parse(raw);
      operations = Array.isArray(parsed) ? parsed : parsed.operations;
    } catch (err) {
      display.error(`Failed to read file: ${(err as Error).message}`);
      process.exit(1);
    }
  } else if (options.data) {
    try {
      const parsed = JSON.parse(options.data);
      operations = Array.isArray(parsed) ? parsed : parsed.operations;
    } catch {
      display.error('Invalid JSON data. Provide a valid JSON array of operations.');
      process.exit(1);
    }
  } else {
    display.error('Provide operations via --file or --data');
    process.exit(1);
  }

  if (!operations || operations.length === 0) {
    display.error('No operations provided.');
    process.exit(1);
  }

  if (operations.length > 25) {
    display.error('Maximum 25 operations per batch call.');
    process.exit(1);
  }

  try {
    spinner.start(`Running batch (${operations.length} operation${operations.length > 1 ? 's' : ''})...`);

    const result = await (sdk.objects as any).batch(operations);

    const results: Array<{ method: string; status: string; message?: string; object?: Record<string, unknown> }> =
      result.operations || [];

    const succeeded = results.filter(r => r.status === 'success').length;
    const failed = results.filter(r => r.status === 'error').length;

    if (failed === 0) {
      spinner.succeed(`Batch complete: ${succeeded} succeeded`);
    } else {
      spinner.warn(`Batch complete: ${succeeded} succeeded, ${failed} failed`);
    }

    if (options.json) {
      display.json(results);
      return;
    }

    const table = display.createTable({
      head: ['#', 'Method', 'Status', 'Details'],
      colWidths: [5, 10, 10, 50],
    });

    results.forEach((r, i) => {
      const status = r.status === 'success'
        ? chalk.green('OK')
        : chalk.red('FAIL');
      const details = r.status === 'success'
        ? (r.object as any)?.title || r.message || '-'
        : r.message || 'Unknown error';
      table.push([String(i + 1), r.method, status, display.truncate(details, 46)]);
    });

    console.log(table.toString());
  } catch (error) {
    spinner.fail('Batch operation failed');
    display.error((error as Error).message);
    process.exit(1);
  }
}

/**
 * Publish objects
 */
async function publishObjects(
  objectIds: string[],
  options: { json?: boolean } = {},
): Promise<void> {
  const bucketSlug = requireBucket();

  if (objectIds.length === 0) {
    display.error('No object IDs provided');
    process.exit(1);
  }

  try {
    spinner.start(`Publishing ${objectIds.length} object(s)...`);
    await api.publishObjects(bucketSlug, objectIds);
    spinner.succeed(`Published ${objectIds.length} object(s)`);
    if (options.json) {
      display.json({ published: true, ids: objectIds });
    }
  } catch (error) {
    spinner.fail('Failed to publish objects');
    display.error((error as Error).message);
    process.exit(1);
  }
}

/**
 * Unpublish objects
 */
async function unpublishObjects(
  objectIds: string[],
  options: { json?: boolean } = {},
): Promise<void> {
  const bucketSlug = requireBucket();

  if (objectIds.length === 0) {
    display.error('No object IDs provided');
    process.exit(1);
  }

  try {
    spinner.start(`Unpublishing ${objectIds.length} object(s)...`);
    await api.unpublishObjects(bucketSlug, objectIds);
    spinner.succeed(`Unpublished ${objectIds.length} object(s)`);
    if (options.json) {
      display.json({ unpublished: true, ids: objectIds });
    }
  } catch (error) {
    spinner.fail('Failed to unpublish objects');
    display.error((error as Error).message);
    process.exit(1);
  }
}

/**
 * List object types
 */
async function listObjectTypes(options: { json?: boolean }): Promise<void> {
  warnDeprecated('cosmic objects types', 'cosmic types list');
  const bucketSlug = requireBucket();

  try {
    spinner.start('Loading object types...');
    const types = await api.listObjectTypes(bucketSlug);
    spinner.succeed(`Found ${types.length} object type(s)`);

    if (types.length === 0) {
      display.info('No object types found');
      return;
    }

    if (options.json) {
      display.json(types);
      return;
    }

    const table = display.createTable({
      head: ['Slug', 'Title', 'Singular', 'Emoji'],
    });

    for (const type of types) {
      table.push([
        chalk.cyan(type.slug),
        type.title,
        type.singular || '-',
        type.emoji || '-',
      ]);
    }

    console.log(table.toString());
  } catch (error) {
    spinner.fail('Failed to load object types');
    display.error((error as Error).message);
    process.exit(1);
  }
}

/**
 * Create objects commands
 */
export function createObjectsCommands(program: Command): void {
  const objectsCmd = program
    .command('objects')
    .alias('obj')
    .description('Manage content objects');

  objectsCmd
    .command('list')
    .alias('ls')
    .description('List objects')
    .option('-t, --type <type>', 'Filter by object type')
    .option('-s, --status <status>', 'published, draft (never published), or any (latest version of each)', 'any')
    .option('-l, --limit <number>', 'Limit results', '10')
    .option('--skip <number>', 'Skip results', '0')
    .option('-p, --props <props>', 'Properties to return (comma-separated, e.g. "id,title,slug,metadata")')
    .option('-d, --depth <number>', 'Depth for nested object references')
    .option('--json', 'Output as JSON')
    .action(listObjects);

  objectsCmd
    .command('get <id>')
    .description('Get object details')
    .option('-p, --props <props>', 'Properties to return (comma-separated, e.g. "id,title,slug,metadata")')
    .option('-d, --depth <number>', 'Depth for nested object references')
    .option('--json', 'Output as JSON')
    .action(getObject);

  objectsCmd
    .command('create')
    .alias('add')
    .description('Create a new object')
    .requiredOption('-t, --type <type>', 'Object type slug')
    .option('--title <title>', 'Object title')
    .option('--slug <slug>', 'Object slug')
    .option('--content <content>', 'Object content')
    .option('--status <status>', 'Object status (published, draft)', 'draft')
    .option('--metadata <json>', 'Object metadata as JSON')
    .option('--thumbnail <name>', 'Media name for the built-in thumbnail')
    .option('--trigger-webhook', 'Send this change to matching webhooks')
    .option('--json', 'Output as JSON')
    .action(createObject);

  objectsCmd
    .command('update <id>')
    .alias('edit')
    .description('Update an object')
    .option('--title <title>', 'New title')
    .option('--slug <slug>', 'New slug')
    .option('--content <content>', 'New content')
    .option('--status <status>', 'New status')
    .option('--metadata <json>', 'New metadata as JSON')
    .option('--thumbnail <name>', 'Media name for the built-in thumbnail')
    .option('--trigger-webhook', 'Send this change to matching webhooks')
    .option('--json', 'Output as JSON')
    .action(updateObject);

  objectsCmd
    .command('save-draft <id>')
    .description('Save changes as a draft for review, leaving the published version live')
    .option('--title <title>', 'New title')
    .option('--slug <slug>', 'New slug')
    .option('--content <content>', 'New content')
    .option('--metadata <json>', 'Changed metadata as JSON')
    .option('--json', 'Output as JSON')
    .action(saveDraft);

  objectsCmd
    .command('delete <ids...>')
    .alias('rm')
    .description('Delete objects')
    .option('-f, --force', 'Skip confirmation')
    .option('--json', 'Output as JSON')
    .action(deleteObjects);

  objectsCmd
    .command('batch')
    .description('Perform multiple object operations (add, edit, delete) in a single call')
    .option('-f, --file <path>', 'JSON file containing operations array')
    .option('-d, --data <json>', 'Inline JSON operations array')
    .option('--json', 'Output as JSON')
    .action(batchObjects);

  objectsCmd
    .command('publish <ids...>')
    .description('Publish objects')
    .option('--json', 'Output as JSON')
    .action(publishObjects);

  objectsCmd
    .command('unpublish <ids...>')
    .description('Unpublish objects')
    .option('--json', 'Output as JSON')
    .action(unpublishObjects);

  objectsCmd
    .command('types', { hidden: true })
    .description('List object types')
    .option('--json', 'Output as JSON')
    .action(listObjectTypes);
}

export default { createObjectsCommands };
