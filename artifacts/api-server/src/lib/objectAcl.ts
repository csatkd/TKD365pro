import type { Readable } from 'node:stream';

const ACL_METADATA_KEY = 'custom:aclPolicy';

export interface StorageObjectMetadata {
  contentType?: string;
  size?: number;
  metadata?: Record<string, string>;
}

export interface StorageObject {
  readonly bucketName: string;
  readonly name: string;
  exists(): Promise<boolean>;
  getMetadata(): Promise<StorageObjectMetadata>;
  setMetadata(metadata: Record<string, string>): Promise<void>;
  createReadStream(): Readable;
  delete(): Promise<void>;
}

export type ObjectAclPolicy = {
  owner: string;
  visibility: 'public' | 'private';
};

export enum ObjectPermission {
  READ = 'read',
  WRITE = 'write',
}

export async function setObjectAclPolicy(
  objectFile: StorageObject,
  aclPolicy: ObjectAclPolicy,
): Promise<void> {
  if (!(await objectFile.exists())) {
    throw new Error('Object not found');
  }
  await objectFile.setMetadata({
    [ACL_METADATA_KEY]: JSON.stringify(aclPolicy),
  });
}

export async function getObjectAclPolicy(
  objectFile: StorageObject,
): Promise<ObjectAclPolicy | null> {
  const metadata = await objectFile.getMetadata();
  const raw = metadata.metadata?.[ACL_METADATA_KEY];
  if (!raw) return null;

  try {
    const parsed = JSON.parse(raw) as Partial<ObjectAclPolicy>;
    if (
      typeof parsed.owner === 'string' &&
      (parsed.visibility === 'public' || parsed.visibility === 'private')
    ) {
      return { owner: parsed.owner, visibility: parsed.visibility };
    }
  } catch {
    return null;
  }

  return null;
}

export async function canAccessObject({
  userId,
  objectFile,
  requestedPermission,
}: {
  userId?: string;
  objectFile: StorageObject;
  requestedPermission: ObjectPermission;
}): Promise<boolean> {
  const policy = await getObjectAclPolicy(objectFile);
  if (!policy) return false;
  if (policy.visibility === 'public' && requestedPermission === ObjectPermission.READ) {
    return true;
  }
  return Boolean(userId && policy.owner === userId);
}
