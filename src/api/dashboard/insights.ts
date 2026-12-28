/**
 * Dashboard API - Cosmic Insights
 * Read-only website analytics for a project.
 */

import { get } from '../client.js';

export interface InsightsQuery {
  start?: string;
  end?: string;
  bucket_slug?: string;
  limit?: number;
}

export interface InsightsRange {
  start: string;
  end: string;
}

export interface OverviewRow {
  day: string;
  events: number;
  visitors: number;
  sessions: number;
  revenue_cents: number;
}

export interface PathRow {
  path: string;
  host?: string;
  events: number;
  visitors: number;
  sessions: number;
  bounce_rate?: number;
  top_source?: string;
}

export interface SourceRow {
  source: string;
  medium: string;
  campaign: string;
  events: number;
  visitors: number;
  sessions: number;
}

export interface CustomEventRow {
  event_name: string;
  last_event_type: string;
  events: number;
  visitors: number;
  revenue_cents: number;
}

export interface BounceRate extends InsightsRange {
  sessions: number;
  bounced_sessions: number;
  bounce_rate: number;
}

type Rows<T> = InsightsRange & { rows: T[] };

const insightsGet = async <T>(
  projectId: string,
  route: string,
  params: Record<string, unknown>
): Promise<T> => {
  const response = await get<{ data: T }>(`/insights/projects/${projectId}/${route}`, {
    params,
  });
  return response.data;
};

export const getInsightsOverview = (
  projectId: string,
  query: InsightsQuery
): Promise<Rows<OverviewRow> & { granularity: 'day' | 'hour' }> =>
  insightsGet(projectId, 'overview', { ...query });

export const getInsightsPaths = (projectId: string, query: InsightsQuery): Promise<Rows<PathRow>> =>
  insightsGet(projectId, 'paths', { ...query });

export const getInsightsSources = (
  projectId: string,
  query: InsightsQuery
): Promise<Rows<SourceRow>> => insightsGet(projectId, 'sources', { ...query });

export const getInsightsEvents = (
  projectId: string,
  query: InsightsQuery
): Promise<Rows<CustomEventRow>> => insightsGet(projectId, 'custom-events', { ...query });

export const getInsightsBounceRate = (
  projectId: string,
  query: InsightsQuery
): Promise<BounceRate> => insightsGet(projectId, 'bounce-rate', { ...query });
