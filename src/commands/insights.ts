/**
 * Insights Commands
 * Read Cosmic Insights website analytics for a project.
 */

import { Command } from 'commander';
import chalk from 'chalk';
import { requireAuth } from '../config/context.js';
import { getCurrentProjectId } from '../config/store.js';
import * as display from '../utils/display.js';
import * as spinner from '../utils/spinner.js';
import * as prompts from '../utils/prompts.js';
import { getBucket, getProject, listProjects, listWorkspaces } from '../api/dashboard/core.js';
import {
  getInsightsBounceRate,
  getInsightsEvents,
  getInsightsOverview,
  getInsightsPaths,
  getInsightsSources,
  type InsightsQuery,
} from '../api/dashboard/insights.js';
import type { Project } from '../types.js';

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const OBJECT_ID = /^[a-f0-9]{24}$/i;
const DEFAULT_DAYS = 7;
const TOP_ROWS = 5;

export interface RangeFlags {
  today?: boolean;
  days?: string;
  start?: string;
  end?: string;
}

export interface InsightsFlags extends RangeFlags {
  project?: string;
  bucket?: string;
  limit?: string;
  json?: boolean;
}

interface InsightsProject {
  id: string;
  title: string;
}

const utcDate = (daysAgo = 0, from: Date = new Date()): string => {
  const date = new Date(from);
  date.setUTCDate(date.getUTCDate() - daysAgo);
  return date.toISOString().slice(0, 10);
};

const checkDate = (value: string | undefined, flag: string): void => {
  if (value !== undefined && !DATE.test(value)) {
    throw new Error(`${flag} must be a date like 2026-12-28.`);
  }
};

/**
 * The UTC date range to query. The default is the last 7 days, including today.
 */
export function resolveRange(flags: RangeFlags): { start: string; end: string } {
  checkDate(flags.start, '--start');
  checkDate(flags.end, '--end');

  if (flags.today && (flags.days || flags.start || flags.end)) {
    throw new Error('Use --today on its own, or --days, or --start and --end.');
  }
  if (flags.days && (flags.start || flags.end)) {
    throw new Error('Use --days, or --start and --end.');
  }

  let range: { start: string; end: string };
  if (flags.today) {
    range = { start: utcDate(), end: utcDate() };
  } else if (flags.days !== undefined) {
    const days = Number(flags.days);
    if (!Number.isInteger(days) || days < 1) {
      throw new Error('--days must be a whole number of days, 1 or more.');
    }
    range = { start: utcDate(days - 1), end: utcDate() };
  } else {
    // With only --end, the range is the 7 days up to that day.
    const end = flags.end ?? utcDate();
    range = {
      start: flags.start ?? utcDate(DEFAULT_DAYS - 1, new Date(`${end}T00:00:00Z`)),
      end,
    };
  }

  if (range.start > range.end) {
    throw new Error('--start must be on or before --end.');
  }
  return range;
}

export function parseLimit(value: string | undefined): number | undefined {
  if (value === undefined) return undefined;
  const limit = Number(value);
  if (!Number.isInteger(limit) || limit < 1) {
    throw new Error('--limit must be a whole number, 1 or more.');
  }
  return limit;
}

/** Every project the login can see, including projects in each workspace. */
async function listAllProjects(): Promise<Project[]> {
  const workspaces = await listWorkspaces();
  const lists = await Promise.all([
    listProjects(),
    ...workspaces.map((workspace) => listProjects(workspace.id)),
  ]);
  const seen = new Set<string>();
  return lists.flat().filter((project) => {
    if (seen.has(project.id)) return false;
    seen.add(project.id);
    return true;
  });
}

const describeProjects = (projects: Project[]): string =>
  projects.map((project) => `  ${project.id}  ${project.title}`).join('\n');

async function findProject(ref: string): Promise<InsightsProject> {
  if (OBJECT_ID.test(ref)) {
    const project = await getProject(ref);
    return { id: project.id, title: project.title };
  }

  const matches = (await listAllProjects()).filter(
    (project) => project.title.toLowerCase() === ref.toLowerCase()
  );
  if (matches.length === 1) return { id: matches[0].id, title: matches[0].title };
  if (matches.length > 1) {
    throw new Error(
      `More than one project is named "${ref}". Pass the project ID:\n${describeProjects(matches)}`
    );
  }
  const titles = await listAllProjects();
  throw new Error(
    `No project is titled "${ref}". Pass a project ID or an exact title. Your projects:\n${describeProjects(titles)}`
  );
}

/**
 * The project to report on: --project, then the selected project. With neither,
 * a terminal asks, and --json or a script gets an error that lists the projects.
 */
async function resolveProject(flags: InsightsFlags): Promise<InsightsProject> {
  if (flags.project) return findProject(flags.project);

  const currentId = getCurrentProjectId();
  if (currentId) {
    const project = await getProject(currentId);
    return { id: project.id, title: project.title };
  }

  const projects = await listAllProjects();
  if (projects.length === 0) {
    throw new Error('You have no projects yet.');
  }

  const canAsk = Boolean(process.stdin.isTTY && process.stdout.isTTY) && !flags.json;
  if (!canAsk) {
    throw new Error(
      `No project selected. Pass --project <id>, or run \`cosmic cd\` to select one. Your projects:\n${describeProjects(projects)}`
    );
  }

  const id = await prompts.select({
    message: 'Which project?',
    choices: projects.map((project) => ({ name: project.id, message: project.title })),
  });
  const chosen = projects.find((project) => project.id === id) as Project;
  return { id: chosen.id, title: chosen.title };
}

/** A bucket filter only works for a bucket in the project, so check it first. */
async function checkBucket(project: InsightsProject, bucketSlug?: string): Promise<void> {
  if (!bucketSlug) return;
  const bucket = await getBucket(bucketSlug);
  const bucketProjectId = bucket.project_id || bucket.project;
  if (bucketProjectId && bucketProjectId !== project.id) {
    throw new Error(`Bucket "${bucketSlug}" is not in ${project.title}.`);
  }
}

const sum = <K extends string>(rows: Array<Partial<Record<K, number>>>, key: K): number =>
  rows.reduce((total, row) => total + (Number(row[key]) || 0), 0);

const count = (value: number): string => value.toLocaleString('en-US');

const percent = (rate: number | undefined): string =>
  rate === undefined ? '-' : `${(rate * 100).toFixed(1)}%`;

const money = (cents: number): string => `$${(cents / 100).toFixed(2)}`;

function printTable(head: string[], rows: string[][]): void {
  const table = display.createTable({ head });
  for (const row of rows) table.push(row);
  console.log(table.toString());
}

function rangeLabel(range: { start: string; end: string }): string {
  return range.start === range.end ? range.start : `${range.start} to ${range.end}`;
}

type Report = 'overview' | 'pages' | 'sources' | 'events';

async function runReport(report: Report, flags: InsightsFlags): Promise<void> {
  requireAuth();
  const range = resolveRange(flags);
  const limit = parseLimit(flags.limit);

  try {
    if (!flags.json) spinner.start('Loading Insights');
    const project = await resolveProject(flags);
    await checkBucket(project, flags.bucket);
    const query: InsightsQuery = { ...range, bucket_slug: flags.bucket, limit };
    const header = {
      project,
      ...(flags.bucket ? { bucket: flags.bucket } : {}),
    };

    if (report === 'overview') {
      const [overview, bounce, pages, sources] = await Promise.all([
        getInsightsOverview(project.id, query),
        getInsightsBounceRate(project.id, query),
        getInsightsPaths(project.id, { ...query, limit: limit ?? TOP_ROWS }),
        getInsightsSources(project.id, { ...query, limit: limit ?? TOP_ROWS }),
      ]);
      const totals = {
        pageviews: sum(overview.rows, 'events'),
        visitors: sum(overview.rows, 'visitors'),
        sessions: sum(overview.rows, 'sessions'),
        bounce_rate: bounce.bounce_rate,
        revenue_cents: sum(overview.rows, 'revenue_cents'),
      };
      spinner.clear();

      if (flags.json) {
        display.json({
          ...header,
          start: overview.start,
          end: overview.end,
          totals,
          pages: pages.rows,
          sources: sources.rows,
          days: overview.rows,
        });
        return;
      }

      display.header(`${project.title}: ${rangeLabel(overview)}`);
      if (flags.bucket) display.dim(`Bucket: ${flags.bucket}`);
      display.keyValue('Pageviews', count(totals.pageviews));
      display.keyValue('Visitors', count(totals.visitors));
      display.keyValue('Sessions', count(totals.sessions));
      display.keyValue('Bounce rate', percent(totals.bounce_rate));
      if (totals.revenue_cents > 0) display.keyValue('Revenue', money(totals.revenue_cents));

      if (pages.rows.length > 0) {
        display.subheader('Top pages');
        printTable(
          ['Path', 'Pageviews', 'Visitors'],
          pages.rows.map((row) => [row.path, count(row.events), count(row.visitors)])
        );
      }
      if (sources.rows.length > 0) {
        display.subheader('Top sources');
        printTable(
          ['Source', 'Pageviews', 'Visitors'],
          sources.rows.map((row) => [row.source || 'Direct', count(row.events), count(row.visitors)])
        );
      }
      if (overview.rows.length === 0) {
        display.info('No traffic recorded in this range. Is the Insights script on the site?');
      }
      display.dim('Visitors are counted once per day, in UTC.');
      return;
    }

    if (report === 'pages') {
      const data = await getInsightsPaths(project.id, query);
      spinner.clear();
      if (flags.json) return display.json({ ...header, ...data });
      display.header(`${project.title} pages: ${rangeLabel(data)}`);
      if (data.rows.length === 0) return display.info('No pageviews in this range.');
      printTable(
        ['Path', 'Pageviews', 'Visitors', 'Bounce'],
        data.rows.map((row) => [
          row.path,
          count(row.events),
          count(row.visitors),
          percent(row.bounce_rate),
        ])
      );
      return;
    }

    if (report === 'sources') {
      const data = await getInsightsSources(project.id, query);
      spinner.clear();
      if (flags.json) return display.json({ ...header, ...data });
      display.header(`${project.title} sources: ${rangeLabel(data)}`);
      if (data.rows.length === 0) return display.info('No traffic in this range.');
      printTable(
        ['Source', 'Medium', 'Campaign', 'Pageviews', 'Visitors'],
        data.rows.map((row) => [
          row.source || 'Direct',
          row.medium || '-',
          row.campaign || '-',
          count(row.events),
          count(row.visitors),
        ])
      );
      return;
    }

    const data = await getInsightsEvents(project.id, query);
    spinner.clear();
    if (flags.json) return display.json({ ...header, ...data });
    display.header(`${project.title} events: ${rangeLabel(data)}`);
    if (data.rows.length === 0) return display.info('No custom events in this range.');
    printTable(
      ['Event', 'Type', 'Count', 'Visitors', 'Revenue'],
      data.rows.map((row) => [
        chalk.cyan(row.event_name),
        row.last_event_type || '-',
        count(row.events),
        count(row.visitors),
        row.revenue_cents ? money(row.revenue_cents) : '-',
      ])
    );
  } catch (error) {
    spinner.clear();
    const status = (error as { httpStatus?: number }).httpStatus;
    const message = (error as Error).message;
    const code = (error as { apiCode?: string }).apiCode;
    if (status === 403 && code?.startsWith('token_')) {
      throw new Error(
        `${message} Insights needs analytics read access on the account token. Project tokens and bucket keys cannot read it.`
      );
    }
    throw error;
  }
}

function withInsightsOptions(command: Command): Command {
  return command
    .option('--project <id|title>', 'Project to report on (default: the selected project)')
    .option('--bucket <slug>', 'Only traffic tagged with this bucket')
    .option('--today', 'Today only (UTC)')
    .option('--days <n>', `The last n days, including today (default: ${DEFAULT_DAYS})`)
    .option('--start <date>', 'First day, YYYY-MM-DD (UTC)')
    .option('--end <date>', 'Last day, YYYY-MM-DD (UTC)')
    .option('--limit <n>', 'Maximum rows')
    .option('--json', 'Output as JSON');
}

export function createInsightsCommands(program: Command): void {
  const insights = program
    .command('insights')
    .description('Show website traffic from Cosmic Insights');

  withInsightsOptions(insights).action((flags: InsightsFlags) => runReport('overview', flags));

  // `cosmic insights pages` reads the same flags as `cosmic insights --report pages`
  // would, so options written before the subcommand still count.
  const reportFlags = (flags: InsightsFlags, command: Command): InsightsFlags => ({
    ...command.parent?.opts(),
    ...flags,
  });

  withInsightsOptions(
    insights.command('pages').description('Top pages by pageviews')
  ).action((flags: InsightsFlags, command: Command) =>
      runReport('pages', reportFlags(flags, command))
    );

  withInsightsOptions(
    insights.command('sources').description('Traffic sources, mediums, and campaigns')
  ).action((flags: InsightsFlags, command: Command) =>
      runReport('sources', reportFlags(flags, command))
    );

  withInsightsOptions(
    insights.command('events').description('Custom events, conversions, and revenue')
  ).action((flags: InsightsFlags, command: Command) =>
      runReport('events', reportFlags(flags, command))
    );
}
