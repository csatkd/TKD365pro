import { Readable } from 'node:stream';
import {
  RemoveClubLogoParams,
  UploadClubLogoParams,
  UploadClubLogoResponse,
} from '@workspace/api-zod';
import { raw, Router, type ErrorRequestHandler, type Request, type Response } from 'express';
import { logger } from '../lib/logger';
import {
  ObjectNotFoundError,
  ObjectStorageService,
} from '../lib/objectStorage';
import { ObjectPermission } from '../lib/objectAcl';
import { requestContext } from '../legacy/requestContext';
import { createClient } from '../legacy/supabaseServer';

const router = Router();
const objectStorage = new ObjectStorageService();
const MAX_LOGO_BYTES = 3 * 1024 * 1024;
const ALLOWED_IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);
const parseLogoBody = raw({
  type: (req) => ALLOWED_IMAGE_TYPES.has((req.headers['content-type'] ?? '').split(';')[0].trim().toLowerCase()),
  limit: MAX_LOGO_BYTES,
});

type AuthenticatedAction = (input: {
  supabase: Awaited<ReturnType<typeof createClient>>;
  user: { id: string };
}) => Promise<void>;

class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

function requestOrigin(req: Request): string {
  const protocol =
    (req.headers['x-forwarded-proto'] as string | undefined)?.split(',')[0] ??
    req.protocol;
  const host =
    (req.headers['x-forwarded-host'] as string | undefined) ??
    req.headers.host ??
    'localhost';
  return `${protocol}://${host}`;
}

function requestCookies(header: string | undefined): { name: string; value: string }[] {
  if (!header) return [];
  return header.split(';').flatMap((part) => {
    const separator = part.indexOf('=');
    if (separator < 0) return [];
    const name = part.slice(0, separator).trim();
    let value = part.slice(separator + 1).trim();
    try {
      value = decodeURIComponent(value);
    } catch {
      // Keep the raw cookie value if it is not URI-encoded.
    }
    return name ? [{ name, value }] : [];
  });
}

async function withAuthenticatedUser(
  req: Request,
  res: Response,
  action: AuthenticatedAction,
): Promise<void> {
  const authorization = req.headers.authorization ?? '';
  const bearerToken = authorization.match(/^Bearer\s+(.+)$/i)?.[1]?.trim() ?? null;

  try {
    await requestContext.run(
      {
        cookies: requestCookies(req.headers.cookie),
        sbToken: (req.headers['x-sb-token'] as string | undefined) ?? null,
        bearerToken,
        origin: requestOrigin(req),
      },
      async () => {
        const supabase = await createClient(bearerToken);
        const { data, error } = await supabase.auth.getUser();
        if (error || !data.user) {
          res.status(401).json({ error: 'Connexion requise.' });
          return;
        }
        await action({ supabase, user: { id: data.user.id } });
      },
    );
  } catch (error) {
    if (res.headersSent) return;
    if (error instanceof HttpError) {
      res.status(error.status).json({ error: error.message });
      return;
    }
    logger.error(
      { error: error instanceof Error ? error.message : String(error) },
      'Club logo storage request failed',
    );
    res.status(500).json({ error: 'Le traitement du logo a échoué.' });
  }
}

async function canManageClub(
  supabase: Awaited<ReturnType<typeof createClient>>,
  userId: string,
  clubId: string,
): Promise<boolean> {
  const { data: club, error: clubError } = await supabase
    .from('clubs')
    .select('id, ligue_id')
    .eq('id', clubId)
    .maybeSingle();
  if (clubError || !club) return false;

  const { data: profile, error: profileError } = await supabase
    .from('user_profiles')
    .select('id, role, club_id, ligue_id, is_active, is_admin, is_super_admin')
    .eq('id', userId)
    .maybeSingle();
  if (profileError || !profile || profile.is_active !== true) return false;

  const role = String(profile.role ?? '').toLowerCase();
  if (profile.is_super_admin === true || profile.is_admin === true || role === 'federation') {
    return true;
  }
  if (role === 'ligue' && profile.ligue_id && profile.ligue_id === club.ligue_id) {
    return true;
  }
  if (role !== 'club' || profile.club_id !== clubId) return false;
  return true;
}

async function makeObjectPrivateAndDelete(objectPath: string, owner: string): Promise<void> {
  if (!objectPath.startsWith('/objects/uploads/')) return;
  try {
    await objectStorage.trySetObjectEntityAclPolicy(objectPath, {
      owner,
      visibility: 'private',
    });
  } catch {
    // The object may already be unavailable; still attempt deletion.
  }
  try {
    await objectStorage.deleteObjectEntity(objectPath);
  } catch (error) {
    logger.warn(
      { error: error instanceof Error ? error.message : String(error) },
      'Could not remove an unlinked club logo upload',
    );
  }
}

async function retirePreviousLogo(objectPath: string | null, owner: string): Promise<void> {
  if (!objectPath?.startsWith('/objects/uploads/')) return;
  await makeObjectPrivateAndDelete(objectPath, owner);
}

router.put('/storage/club-logos/:clubId', parseLogoBody, async (req, res) => {
  const parsed = UploadClubLogoParams.safeParse(req.params);
  const contentType = (req.headers['content-type'] ?? '')
    .split(';')[0]
    .trim()
    .toLowerCase();
  const contents = Buffer.isBuffer(req.body) ? req.body : null;
  if (
    !parsed.success ||
    !contents ||
    contents.length === 0 ||
    !ALLOWED_IMAGE_TYPES.has(contentType) ||
    !hasValidImageSignature(contents, contentType)
  ) {
    res.status(400).json({ error: 'Choisissez une vraie image PNG, JPEG ou WebP de 3 Mo maximum.' });
    return;
  }

  await withAuthenticatedUser(req, res, async ({ supabase, user }) => {
    const { clubId } = parsed.data;
    if (!(await canManageClub(supabase, user.id, clubId))) {
      throw new HttpError(403, 'Vous ne pouvez pas modifier le logo de ce club.');
    }

    const { data: club, error: clubError } = await supabase
      .from('clubs')
      .select('id, logo_url')
      .eq('id', clubId)
      .maybeSingle();
    if (clubError || !club) throw new HttpError(404, 'Club introuvable ou profil non modifiable.');

    const objectPath = await objectStorage.saveObjectEntity(contents, contentType);
    try {
      await objectStorage.trySetObjectEntityAclPolicy(objectPath, {
        owner: user.id,
        visibility: 'public',
      });
    } catch (error) {
      await makeObjectPrivateAndDelete(objectPath, user.id);
      throw error;
    }

    const { data: updated, error: updateError } = await supabase
      .from('clubs')
      .update({ logo_url: objectPath })
      .eq('id', clubId)
      .select('id')
      .maybeSingle();
    if (updateError || !updated) {
      await makeObjectPrivateAndDelete(objectPath, user.id);
      throw new HttpError(403, 'Le profil du club n’a pas pu être mis à jour.');
    }

    if (club.logo_url && club.logo_url !== objectPath) {
      await retirePreviousLogo(String(club.logo_url), user.id);
    }
    res.json(UploadClubLogoResponse.parse({ objectPath }));
  });
});

router.delete('/storage/club-logos/:clubId', async (req, res) => {
  const parsed = RemoveClubLogoParams.safeParse(req.params);
  if (!parsed.success) {
    res.status(400).json({ error: 'Identifiant de club invalide.' });
    return;
  }

  await withAuthenticatedUser(req, res, async ({ supabase, user }) => {
    const { clubId } = parsed.data;
    if (!(await canManageClub(supabase, user.id, clubId))) {
      throw new HttpError(403, 'Vous ne pouvez pas modifier le logo de ce club.');
    }
    const { data: club, error: clubError } = await supabase
      .from('clubs')
      .select('id, logo_url')
      .eq('id', clubId)
      .maybeSingle();
    if (clubError || !club) throw new HttpError(404, 'Club introuvable.');

    const { data: updated, error: updateError } = await supabase
      .from('clubs')
      .update({ logo_url: null })
      .eq('id', clubId)
      .select('id')
      .maybeSingle();
    if (updateError || !updated) {
      throw new HttpError(403, 'Le logo du club n’a pas pu être retiré.');
    }

    await retirePreviousLogo(
      typeof club.logo_url === 'string' ? club.logo_url : null,
      user.id,
    );
    res.status(204).end();
  });
});

router.get('/storage/public-objects/*filePath', async (req, res) => {
  try {
    const raw = req.params.filePath;
    const filePath = Array.isArray(raw) ? raw.join('/') : raw;
    const file = await objectStorage.searchPublicObject(filePath);
    if (!file) {
      res.status(404).json({ error: 'Fichier introuvable.' });
      return;
    }
    await streamObject(await objectStorage.downloadObject(file, 3600, true), res);
  } catch (error) {
    logger.error(
      { error: error instanceof Error ? error.message : String(error) },
      'Could not serve a public storage object',
    );
    if (!res.headersSent) res.status(500).json({ error: 'Fichier indisponible.' });
  }
});

router.get('/storage/objects/*path', async (req, res) => {
  try {
    const raw = req.params.path;
    const objectPath = `/objects/${Array.isArray(raw) ? raw.join('/') : raw}`;
    const objectFile = await objectStorage.getObjectEntityFile(objectPath);
    const publicReadAllowed = await objectStorage.canAccessObjectEntity({
      objectFile,
      requestedPermission: ObjectPermission.READ,
    });
    if (!publicReadAllowed) {
      res.status(403).json({ error: 'Cet objet n’est pas public.' });
      return;
    }
    await streamObject(await objectStorage.downloadObject(objectFile), res);
  } catch (error) {
    if (error instanceof ObjectNotFoundError) {
      res.status(404).json({ error: 'Objet introuvable.' });
      return;
    }
    logger.error(
      { error: error instanceof Error ? error.message : String(error) },
      'Could not serve a storage object',
    );
    if (!res.headersSent) res.status(500).json({ error: 'Objet indisponible.' });
  }
});

const handleStorageBodyError: ErrorRequestHandler = (error, _req, res, next) => {
  if ((error as { status?: number })?.status === 413) {
    res.status(413).json({ error: 'Le logo dépasse la limite de 3 Mo.' });
    return;
  }
  next(error);
};
router.use(handleStorageBodyError);

function hasValidImageSignature(contents: Buffer, contentType: string): boolean {
  if (contentType === 'image/png') {
    return contents.length >= 8 && contents.subarray(0, 8).equals(
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    );
  }
  if (contentType === 'image/jpeg') {
    return contents.length >= 3 &&
      contents[0] === 0xff &&
      contents[1] === 0xd8 &&
      contents[2] === 0xff;
  }
  if (contentType === 'image/webp') {
    return contents.length >= 12 &&
      contents.toString('ascii', 0, 4) === 'RIFF' &&
      contents.toString('ascii', 8, 12) === 'WEBP';
  }
  return false;
}

async function streamObject(webResponse: globalThis.Response, res: Response): Promise<void> {
  res.status(webResponse.status);
  webResponse.headers.forEach((value, key) => res.setHeader(key, value));
  if (!webResponse.body) {
    res.end();
    return;
  }
  Readable.fromWeb(webResponse.body as ReadableStream<Uint8Array>).pipe(res);
}

export default router;
