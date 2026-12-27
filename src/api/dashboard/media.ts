/**
 * Dashboard API - Media
 * Media file operations
 */

import { get, post, patch, del } from '../client.js';
import { getBucket } from './core.js';
import { getSDKClient, hasSDKClient } from '../sdk.js';
import { isProjectTokenMode } from '../../auth/projectToken.js';
import { hasDashboardLogin, hasJwtDashboardLogin, withDashboardOrContentApi } from '../../auth/contentApi.js';
import { CLI_VERSION } from '../../version.js';
import type { Media } from '../../types.js';

function requireSDK(bucketSlug: string) {
  const sdk = getSDKClient(bucketSlug);
  if (!sdk) {
    throw new Error('SDK client not available');
  }
  return sdk;
}

const FOLDERS_NEED_LOGIN =
  'Media folders need a Cosmic login. Run `cosmic login`, or upload with `--folder` to place files in a folder.';

export interface ListMediaOptions {
  folder?: string;
  limit?: number;
  skip?: number;
}

async function listMediaWithSDK(
  bucketSlug: string,
  options: ListMediaOptions = {}
): Promise<{ media: Media[]; total: number }> {
  let chain = requireSDK(bucketSlug).media.find(options.folder ? { folder: options.folder } : {});
  if (options.limit) chain = chain.limit(options.limit);
  if (options.skip) chain = chain.skip(options.skip);
  try {
    const result = await chain;
    return { media: result.media || [], total: result.total || 0 };
  } catch (error) {
    // The content API returns 404 when a folder (or the library) has no files.
    const status = (error as { status?: number }).status;
    const message = (error as { message?: string }).message || '';
    if (status === 404 || /no media found/i.test(message)) {
      return { media: [], total: 0 };
    }
    throw error;
  }
}

async function uploadMediaWithSDK(
  bucketSlug: string,
  params: {
    buffer: Buffer;
    filename: string;
    contentType: string;
    folder?: string;
    metadata?: Record<string, unknown>;
    altText?: string;
  }
): Promise<Media> {
  const sdk = requireSDK(bucketSlug);
  const result = await sdk.media.insertOne({
    media: {
      buffer: params.buffer,
      originalname: params.filename,
      type: params.contentType,
    },
    folder: params.folder,
    metadata: params.metadata,
  });
  let media = result.media;
  if (params.altText && media?.id) {
    const updated = await sdk.media.updateOne(media.id, { alt_text: params.altText });
    media = updated.media || media;
  }
  return media;
}

export async function listMedia(
  bucketSlug: string,
  options: ListMediaOptions = {}
): Promise<{ media: Media[]; total: number }> {
  return withDashboardOrContentApi(
    async () => {
      const params: Record<string, unknown> = {};

      if (options.folder) params.folder = options.folder;
      if (options.limit) params.limit = options.limit;
      if (options.skip) params.skip = options.skip;

      const response = await get<{ media: Media[]; total: number }>('/media/list', {
        bucketSlug,
        params,
      });

      return {
        media: response.media || [],
        total: response.total || 0,
      };
    },
    () => listMediaWithSDK(bucketSlug, options),
  );
}

export async function getMedia(bucketSlug: string, mediaId: string): Promise<Media> {
  return withDashboardOrContentApi(
    async () => {
      const response = await get<{ media: Media }>('/media/get', {
        bucketSlug,
        params: { media_id: mediaId },
      });
      return response.media;
    },
    async () => {
      const result = await requireSDK(bucketSlug).media.findOne({ id: mediaId });
      if (!result.media) throw new Error('Media not found');
      return result.media;
    },
  );
}

export async function deleteMedia(bucketSlug: string, mediaIds: string[]): Promise<void> {
  await withDashboardOrContentApi(
    async () => {
      await post('/media/deleteByIds', { slug: bucketSlug, media_ids: mediaIds });
    },
    async () => {
      const sdk = requireSDK(bucketSlug);
      for (const id of mediaIds) {
        await sdk.media.deleteOne(id);
      }
    },
  );
}

export async function uploadMedia(
  bucketSlug: string,
  params: {
    buffer: Buffer;
    filename: string;
    contentType: string;
    folder?: string;
    metadata?: Record<string, unknown>;
    altText?: string;
  }
): Promise<Media> {
  if (!hasJwtDashboardLogin() && hasSDKClient()) {
    return uploadMediaWithSDK(bucketSlug, params);
  }
  return withDashboardOrContentApi(
    async () => {
      const { getWorkersUrl } = await import('../../config/store.js');
      const { getAuthHeaders } = await import('../../auth/manager.js');

      const workersUrl = getWorkersUrl();
      const endpoint = `${workersUrl}/buckets/${bucketSlug}/media-upload`;
      const authHeaders = getAuthHeaders();

      const formData = new FormData();
      const blob = new Blob([params.buffer], { type: params.contentType });
      formData.append('files', blob, params.filename);
      if (params.folder) formData.append('folder', params.folder);
      if (params.metadata) formData.append('metadata', JSON.stringify(params.metadata));
      if (params.altText) formData.append('alt_text', params.altText);

      const headers: Record<string, string> = {
        ...authHeaders,
        'Origin': 'https://app.cosmicjs.com',
        'User-Agent': `CosmicCLI/${CLI_VERSION}`,
      };

      const response = await fetch(endpoint, {
        method: 'POST',
        headers,
        body: formData,
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw Object.assign(
          new Error((errorData as { message?: string }).message || `Media upload failed: ${response.status}`),
          { httpStatus: response.status },
        );
      }

      const data = (await response.json()) as { media: Media };
      return data.media;
    },
    () => uploadMediaWithSDK(bucketSlug, params),
  );
}

// ============================================================================
// Media Folders
// ============================================================================

export interface MediaFolder {
  title: string;
  slug: string;
  emoji?: string;
}

export async function listMediaFolders(
  bucketSlug: string
): Promise<MediaFolder[]> {
  if (isProjectTokenMode() || !hasDashboardLogin()) throw new Error(FOLDERS_NEED_LOGIN);
  const bucket = await getBucket(bucketSlug) as unknown as { media_folders?: MediaFolder[] };
  return bucket.media_folders || [];
}

export interface CreateMediaFolderData {
  title: string;
  slug?: string;
  emoji?: string;
}

export async function createMediaFolder(
  bucketSlug: string,
  data: CreateMediaFolderData
): Promise<{ message: string }> {
  if (isProjectTokenMode() || !hasDashboardLogin()) throw new Error(FOLDERS_NEED_LOGIN);
  const response = await post<{ message: string }>('/mediaFolders/add', {
    slug: bucketSlug,
    data,
  });
  return response;
}

export interface UpdateMediaFolderData {
  title?: string;
  slug?: string;
  emoji?: string;
}

export async function updateMediaFolder(
  bucketSlug: string,
  mediaFolderSlug: string,
  data: UpdateMediaFolderData
): Promise<{ message: string }> {
  if (isProjectTokenMode() || !hasDashboardLogin()) throw new Error(FOLDERS_NEED_LOGIN);
  const response = await patch<{ message: string }>('/mediaFolders/update', {
    slug: bucketSlug,
    media_folder_slug: mediaFolderSlug,
    data,
  });
  return response;
}

export async function deleteMediaFolder(
  bucketSlug: string,
  mediaFolderSlug: string
): Promise<void> {
  if (isProjectTokenMode() || !hasDashboardLogin()) throw new Error(FOLDERS_NEED_LOGIN);
  await del('/mediaFolders/delete', {
    bucketSlug,
    params: { media_folder_slug: mediaFolderSlug },
  });
}

export async function addMediaToFolder(
  bucketSlug: string,
  mediaIds: string[],
  folder: string
): Promise<void> {
  if (isProjectTokenMode() || !hasDashboardLogin()) throw new Error(FOLDERS_NEED_LOGIN);
  await post('/media/addFolderByIds', {
    slug: bucketSlug,
    media_ids: mediaIds,
    folder,
  });
}

export async function removeMediaFromFolder(
  bucketSlug: string,
  mediaIds: string[]
): Promise<void> {
  if (isProjectTokenMode() || !hasDashboardLogin()) throw new Error(FOLDERS_NEED_LOGIN);
  await post('/media/removeFolderByIds', {
    slug: bucketSlug,
    media_ids: mediaIds,
  });
}
