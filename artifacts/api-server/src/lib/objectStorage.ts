import { randomUUID } from 'node:crypto';
import { Readable } from 'node:stream';
import { Storage, type File } from '@google-cloud/storage';
import {
  canAccessObject,
  getObjectAclPolicy,
  ObjectPermission,
  setObjectAclPolicy,
  type ObjectAclPolicy,
  type StorageObject,
  type StorageObjectMetadata,
} from './objectAcl';

export type { StorageObject, StorageObjectMetadata };

const SIDECAR = 'http://127.0.0.1:1106';

export const objectStorageClient = new Storage({
  credentials: {
    audience: 'replit',
    subject_token_type: 'access_token',
    token_url: `${SIDECAR}/token`,
    type: 'external_account',
    credential_source: {
      url: `${SIDECAR}/credential`,
      format: { type: 'json', subject_token_field_name: 'access_token' },
    },
    universe_domain: 'googleapis.com',
  },
  projectId: '',
});

export class ObjectNotFoundError extends Error {
  constructor() {
    super('Object not found');
    this.name = 'ObjectNotFoundError';
  }
}

export class ObjectStorageService {
  getPrivateObjectDir(): string {
    const dir = process.env.PRIVATE_OBJECT_DIR?.trim();
    if (!dir) throw new Error('PRIVATE_OBJECT_DIR is not configured');
    return dir;
  }

  getPublicObjectSearchPaths(): string[] {
    const paths = (process.env.PUBLIC_OBJECT_SEARCH_PATHS ?? '')
      .split(',')
      .map((path) => path.trim())
      .filter(Boolean);
    if (paths.length === 0) {
      throw new Error('PUBLIC_OBJECT_SEARCH_PATHS is not configured');
    }
    return [...new Set(paths)];
  }

  async saveObjectEntity(contents: Buffer, contentType: string): Promise<string> {
    const objectId = randomUUID();
    const { bucketName, objectName } = parseObjectPath(
      `${this.getPrivateObjectDir().replace(/\/$/, '')}/uploads/${objectId}`,
    );
    const file = objectStorageClient.bucket(bucketName).file(objectName);
    await file.save(contents, {
      resumable: false,
      metadata: { contentType },
    });
    return `/objects/uploads/${objectId}`;
  }

  async getObjectEntityFile(objectPath: string): Promise<StorageObject> {
    if (!objectPath.startsWith('/objects/')) throw new ObjectNotFoundError();
    const entityId = objectPath.slice('/objects/'.length);
    if (!entityId || entityId.split('/').some((part) => part === '..' || !part)) {
      throw new ObjectNotFoundError();
    }
    const { bucketName, objectName } = parseObjectPath(
      `${this.getPrivateObjectDir().replace(/\/$/, '')}/${entityId}`,
    );
    const file = wrapGcsFile(bucketName, objectStorageClient.bucket(bucketName).file(objectName));
    if (!(await file.exists())) throw new ObjectNotFoundError();
    return file;
  }

  async searchPublicObject(filePath: string): Promise<StorageObject | null> {
    const safePath = filePath.replace(/^\/+/, '');
    if (!safePath || safePath.split('/').some((part) => part === '..' || !part)) {
      return null;
    }
    for (const searchPath of this.getPublicObjectSearchPaths()) {
      const { bucketName, objectName } = parseObjectPath(`${searchPath}/${safePath}`);
      const file = wrapGcsFile(bucketName, objectStorageClient.bucket(bucketName).file(objectName));
      if (await file.exists()) return file;
    }
    return null;
  }

  async downloadObject(
    file: StorageObject,
    cacheTtlSec = 3600,
    forcePublic = false,
  ): Promise<Response> {
    const metadata = await file.getMetadata();
    const acl = await getObjectAclPolicy(file);
    const isPublic = forcePublic || acl?.visibility === 'public';
    return new Response(
      Readable.toWeb(file.createReadStream()) as ReadableStream,
      {
        headers: {
          'Content-Type': metadata.contentType || 'application/octet-stream',
          'Cache-Control': `${isPublic ? 'public' : 'private'}, max-age=${cacheTtlSec}`,
          ...(metadata.size !== undefined ? { 'Content-Length': String(metadata.size) } : {}),
          'X-Content-Type-Options': 'nosniff',
        },
      },
    );
  }

  async trySetObjectEntityAclPolicy(
    rawPath: string,
    policy: ObjectAclPolicy,
  ): Promise<string> {
    if (!rawPath.startsWith('/objects/')) throw new ObjectNotFoundError();
    const path = rawPath;
    const file = await this.getObjectEntityFile(path);
    await setObjectAclPolicy(file, policy);
    return path;
  }

  async canAccessObjectEntity({
    userId,
    objectFile,
    requestedPermission = ObjectPermission.READ,
  }: {
    userId?: string;
    objectFile: StorageObject;
    requestedPermission?: ObjectPermission;
  }): Promise<boolean> {
    return canAccessObject({ userId, objectFile, requestedPermission });
  }

  async deleteObjectEntity(objectPath: string): Promise<void> {
    if (!objectPath.startsWith('/objects/uploads/')) {
      throw new Error('Only uploaded objects can be deleted through this endpoint');
    }
    const file = await this.getObjectEntityFile(objectPath);
    await file.delete();
  }
}

function wrapGcsFile(bucketName: string, file: File): StorageObject {
  return {
    bucketName,
    name: file.name,
    async exists() {
      const [exists] = await file.exists();
      return exists;
    },
    async getMetadata() {
      const [raw] = await file.getMetadata();
      const metadata: Record<string, string> = {};
      for (const [key, value] of Object.entries(raw.metadata ?? {})) {
        if (value !== null && value !== undefined) metadata[key] = String(value);
      }
      const size = raw.size === undefined ? undefined : Number(raw.size);
      return {
        contentType: typeof raw.contentType === 'string' ? raw.contentType : undefined,
        size: size !== undefined && Number.isFinite(size) ? size : undefined,
        metadata,
      };
    },
    async setMetadata(metadata) {
      await file.setMetadata({ metadata });
    },
    createReadStream() {
      return file.createReadStream();
    },
    async delete() {
      await file.delete({ ignoreNotFound: true });
    },
  };
}

function parseObjectPath(path: string): { bucketName: string; objectName: string } {
  const normalized = path.startsWith('/') ? path : `/${path}`;
  const [, bucketName, ...objectParts] = normalized.split('/');
  const objectName = objectParts.join('/');
  if (!bucketName || !objectName) throw new Error('Invalid object path');
  return { bucketName, objectName };
}

