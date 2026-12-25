/**
 * Dashboard API - Objects
 * Objects and Object Types
 */

import { get, post, patch, del } from '../client.js';
import { getSDKClient } from '../sdk.js';
import { getBucket } from './core.js';
import { isProjectTokenMode } from '../../auth/projectToken.js';
import type { CosmicObject, ObjectType } from '../../types.js';

function requireSDK(bucketSlug: string) {
  const sdk = getSDKClient(bucketSlug);
  if (!sdk) {
    throw new Error('SDK client not available');
  }
  return sdk;
}

// ============================================================================
// Objects
// ============================================================================

export interface ListObjectsOptions {
  type?: string;
  status?: 'published' | 'draft' | 'any';
  limit?: number;
  skip?: number;
  sort?: string;
  query?: Record<string, unknown>;
  props?: string[];
}

export async function listObjects(
  bucketSlug: string,
  options: ListObjectsOptions = {}
): Promise<{ objects: CosmicObject[]; total: number }> {
  if (isProjectTokenMode()) {
    const query: Record<string, unknown> = { ...(options.query || {}) };
    if (options.type) query.type = options.type;
    let chain = requireSDK(bucketSlug).objects.find(query);
    if (options.status) chain = chain.status(options.status);
    if (options.limit) chain = chain.limit(options.limit);
    if (options.skip) chain = chain.skip(options.skip);
    if (options.sort) chain = chain.sort(options.sort);
    if (options.props) chain = chain.props(options.props);
    const result = await chain;
    return { objects: result.objects || [], total: result.total || 0 };
  }

  const params: Record<string, unknown> = {};

  const queryObj: Record<string, unknown> = options.query || {};
  if (options.type) queryObj.type = options.type;
  if (options.status) queryObj.status = options.status;
  if (options.limit) queryObj.limit = options.limit;
  if (options.skip) queryObj.skip = options.skip;
  if (options.sort) queryObj.sort = options.sort;

  if (Object.keys(queryObj).length > 0) {
    params.query = JSON.stringify(queryObj);
  }
  if (options.props) params.props = options.props.join(',');

  const response = await get<{ objects: CosmicObject[]; total: number }>(
    '/objects/list',
    { bucketSlug, params }
  );

  return {
    objects: response.objects || [],
    total: response.total || 0,
  };
}

export async function getObject(
  bucketSlug: string,
  objectId: string,
  options: { status?: 'published' | 'draft' | 'any' } = {}
): Promise<CosmicObject> {
  if (isProjectTokenMode()) {
    const result = await requireSDK(bucketSlug)
      .objects.find({ id: objectId })
      .status(options.status || 'any')
      .limit(1);
    const object = result.objects?.[0];
    if (!object) throw new Error('Object not found');
    return object;
  }
  const params: Record<string, unknown> = { id: objectId };
  const queryObj: Record<string, unknown> = { status: options.status || 'any' };
  params.query = JSON.stringify(queryObj);

  const response = await get<{ object: CosmicObject }>('/objects/get', {
    bucketSlug,
    params,
  });
  return response.object;
}

export interface CreateObjectData {
  title: string;
  type: string;
  slug?: string;
  content?: string;
  status?: 'published' | 'draft';
  metadata?: Record<string, unknown>;
  locale?: string;
}

export async function createObject(
  bucketSlug: string,
  objectData: CreateObjectData
): Promise<CosmicObject> {
  if (isProjectTokenMode()) {
    const result = await requireSDK(bucketSlug).objects.insertOne({
      title: objectData.title,
      slug: objectData.slug,
      type: objectData.type,
      content: objectData.content || '',
      status: objectData.status || 'draft',
      metadata: objectData.metadata,
      locale: objectData.locale,
    });
    return result.object;
  }
  const body = {
    slug: bucketSlug,
    data: {
      title: objectData.title,
      slug: objectData.slug,
      type: objectData.type,
      content: objectData.content || '',
      status: objectData.status || 'draft',
      metafields: objectData.metadata ? Object.entries(objectData.metadata).map(([key, value]) => ({
        key,
        value,
      })) : [],
    },
  };

  const response = await post<{ object: CosmicObject }>('/objects/add', body, {});
  return response.object;
}

export interface UpdateObjectData {
  title?: string;
  slug?: string;
  content?: string;
  status?: 'published' | 'draft';
  metadata?: Record<string, unknown>;
}

export async function updateObject(
  bucketSlug: string,
  objectId: string,
  data: UpdateObjectData
): Promise<CosmicObject> {
  if (isProjectTokenMode()) {
    const result = await requireSDK(bucketSlug).objects.updateOne(objectId, data);
    return result.object;
  }
  const response = await patch<{ object: CosmicObject }>(
    '/objects/update',
    { id: objectId, ...data },
    { bucketSlug }
  );
  return response.object;
}

export async function deleteObjects(
  bucketSlug: string,
  objectIds: string[]
): Promise<void> {
  if (isProjectTokenMode()) {
    const sdk = requireSDK(bucketSlug);
    for (const id of objectIds) {
      await sdk.objects.deleteOne(id);
    }
    return;
  }
  await post('/objects/deleteByIds', { ids: objectIds }, { bucketSlug });
}

export async function publishObjects(
  bucketSlug: string,
  objectIds: string[]
): Promise<void> {
  if (isProjectTokenMode()) {
    // The dashboard API doesn't accept project tokens. The content API does,
    // and enforces the token's scopes (a drafts-only token gets a 403 here).
    const sdk = requireSDK(bucketSlug);
    for (const id of objectIds) {
      await sdk.objects.updateOne(id, { status: 'published' });
    }
    return;
  }
  await post('/objects/publishByIds', { slug: bucketSlug, object_ids: objectIds }, { bucketSlug });
}

export async function unpublishObjects(
  bucketSlug: string,
  objectIds: string[]
): Promise<void> {
  if (isProjectTokenMode()) {
    const sdk = requireSDK(bucketSlug);
    for (const id of objectIds) {
      await sdk.objects.updateOne(id, { status: 'draft' });
    }
    return;
  }
  await post('/objects/unpublishByIds', { slug: bucketSlug, object_ids: objectIds }, { bucketSlug });
}

// ============================================================================
// Object Types
// ============================================================================

export async function listObjectTypes(bucketSlug: string): Promise<ObjectType[]> {
  const sdk = getSDKClient(bucketSlug);
  if (!sdk) {
    throw new Error('SDK client not available');
  }
  const response = await sdk.objectTypes.find();
  return response.object_types || [];
}

export async function getObjectType(
  bucketSlug: string,
  typeSlug: string
): Promise<ObjectType> {
  const sdk = getSDKClient(bucketSlug);
  if (!sdk) {
    throw new Error('SDK client not available');
  }
  const response = await sdk.objectTypes.findOne(typeSlug);
  return response.object_type;
}

/**
 * Get an object type to change and send back. The content API can serve a
 * cached copy, so with a login this reads from the dashboard API instead.
 */
export async function getObjectTypeForEdit(
  bucketSlug: string,
  typeSlug: string
): Promise<ObjectType> {
  if (isProjectTokenMode()) return getObjectType(bucketSlug, typeSlug);
  const response = await get<{ object_type: ObjectType }>('/objectTypes/get', {
    bucketSlug,
    params: { type_slug: typeSlug },
  });
  return response.object_type;
}

export interface CreateObjectTypeData {
  title: string;
  slug?: string;
  singular?: string;
  emoji?: string;
  metafields?: Array<{
    title: string;
    key: string;
    type: string;
    required?: boolean;
    options?: unknown;
  }>;
  options?: {
    slug_field?: boolean;
    content_editor?: boolean;
  };
  singleton?: boolean;
}

export async function createObjectType(
  bucketSlug: string,
  objectType: CreateObjectTypeData
): Promise<ObjectType> {
  if (isProjectTokenMode()) {
    const response = await requireSDK(bucketSlug).objectTypes.insertOne(objectType);
    return response.object_type;
  }
  const response = await post<{ object_type: ObjectType }>('/objectTypes/add', {
    slug: bucketSlug,
    data: objectType,
  });
  return response.object_type;
}

export interface UpdateObjectTypeData {
  title?: string;
  slug?: string;
  singular?: string;
  emoji?: string;
  metafields?: Array<{
    title?: string;
    key: string;
    type: string;
    required?: boolean;
    options?: unknown;
  }>;
  options?: {
    slug_field?: boolean;
    content_editor?: boolean;
  };
  singleton?: boolean;
  localization?: boolean;
  locales?: string[];
  priority_locale?: string;
  preview_link?: string;
  folder?: string;
}

export async function updateObjectType(
  bucketSlug: string,
  typeSlug: string,
  data: UpdateObjectTypeData
): Promise<ObjectType> {
  if (isProjectTokenMode()) {
    const response = await requireSDK(bucketSlug).objectTypes.updateOne(typeSlug, data);
    return response.object_type;
  }
  const response = await patch<{ object_type: ObjectType }>('/objectTypes/update', {
    slug: bucketSlug,
    type_slug: typeSlug,
    data,
  });
  return response.object_type;
}

export async function deleteObjectType(
  bucketSlug: string,
  typeSlug: string
): Promise<void> {
  if (isProjectTokenMode()) {
    await requireSDK(bucketSlug).objectTypes.deleteOne(typeSlug);
    return;
  }
  await del('/objectTypes/delete', {
    bucketSlug,
    params: { type_slug: typeSlug },
  });
}

export async function duplicateObjectType(
  bucketSlug: string,
  typeSlug: string
): Promise<ObjectType> {
  if (isProjectTokenMode()) {
    throw new Error('Duplicating an Object Type needs a Cosmic login. Run `cosmic login`.');
  }
  const response = await post<{ object_type: ObjectType }>('/objectTypes/duplicate', {
    slug: bucketSlug,
    type_slug: typeSlug,
  });
  return response.object_type;
}

export async function createObjectWithMetafields(
  bucketSlug: string,
  object: {
    title: string;
    slug?: string;
    type: string;
    content?: string;
    status?: string;
    thumbnail?: string;
    locale?: string;
    metafields?: Array<{
      id?: string;
      title?: string;
      key: string;
      type: string;
      value?: unknown;
      required?: boolean;
    }>;
  }
): Promise<CosmicObject> {
  if (isProjectTokenMode()) {
    const metadata: Record<string, unknown> = {};
    for (const metafield of object.metafields || []) {
      if (metafield.key) metadata[metafield.key] = metafield.value;
    }
    const result = await requireSDK(bucketSlug).objects.insertOne({
      title: object.title,
      slug: object.slug,
      type: object.type,
      content: object.content || '',
      status: object.status || 'draft',
      thumbnail: object.thumbnail,
      locale: object.locale,
      metadata,
    });
    return result.object;
  }
  const response = await post<{ object: CosmicObject }>('/objects/add', {
    slug: bucketSlug,
    data: object,
  });
  return response.object;
}

export async function updateObjectWithMetafields(
  bucketSlug: string,
  objectId: string,
  object: {
    title?: string;
    slug?: string;
    content?: string;
    status?: string;
    thumbnail?: string;
    metafields?: Array<{
      id?: string;
      title?: string;
      key: string;
      type: string;
      value?: unknown;
      required?: boolean;
      options?: unknown;
      object_type?: string;
    }>;
  }
): Promise<CosmicObject> {
  if (isProjectTokenMode()) {
    const updates: Record<string, unknown> = {};
    if (object.title !== undefined) updates.title = object.title;
    if (object.slug !== undefined) updates.slug = object.slug;
    if (object.content !== undefined) updates.content = object.content;
    if (object.status !== undefined) updates.status = object.status;
    if (object.thumbnail !== undefined) updates.thumbnail = object.thumbnail;
    if (object.metafields) {
      const metadata: Record<string, unknown> = {};
      for (const metafield of object.metafields) {
        if (metafield.key) metadata[metafield.key] = metafield.value;
      }
      updates.metadata = metadata;
    }
    const result = await requireSDK(bucketSlug).objects.updateOne(objectId, updates);
    return result.object;
  }
  const response = await patch<{ object: CosmicObject }>(
    '/objects/update',
    {
      slug: bucketSlug,
      object_id: objectId,
      data: object,
    }
  );
  return response.object;
}

export async function getObjectTypesWithMetafields(bucketSlug: string): Promise<ObjectType[]> {
  if (isProjectTokenMode()) {
    return listObjectTypes(bucketSlug);
  }
  const bucket = await getBucket(bucketSlug) as unknown as { object_types?: ObjectType[]; objectTypes?: ObjectType[] };
  return bucket.object_types || bucket.objectTypes || [];
}

export async function searchObjects(
  bucketSlug: string,
  query: Record<string, unknown>,
  options: { limit?: number; props?: string[] } = {}
): Promise<{ objects: CosmicObject[]; total: number }> {
  if (isProjectTokenMode()) {
    let chain = requireSDK(bucketSlug)
      .objects.find({ type: { $exists: true }, ...query })
      .status('any');
    if (options.limit) chain = chain.limit(options.limit);
    if (options.props) chain = chain.props(options.props);
    const result = await chain;
    return { objects: result.objects || [], total: result.total || 0 };
  }

  const fullQuery = {
    type: { $exists: true },
    ...query,
  };

  const params: Record<string, unknown> = {
    query: JSON.stringify(fullQuery),
  };
  if (options.limit) params.limit = options.limit;
  if (options.props) params.props = options.props.join(',');

  const response = await get<{
    objects: Array<{ main_object_status?: string; object: CosmicObject }>;
    total: number
  }>(
    '/objects/list',
    { bucketSlug, params }
  );

  const objects = (response.objects || []).map(item => item.object);

  return {
    objects,
    total: response.total || 0,
  };
}
