import { useEffect, useState } from 'react';
import { createClient } from '@/lib/supabase/client';

export const MEDIA_BUCKET = 'federation-documents';
export const MEDIA_FOLDER = 'media-library';
const PAGE_SIZE = 100;

// What content records store for a library file: it never expires, unlike a signed URL.
const REF_PREFIX = `storage://${MEDIA_BUCKET}/`;

export function toMediaRef(path: string): string {
  return REF_PREFIX + path;
}

export function parseMediaRef(value?: string | null): string | null {
  return value?.startsWith(`${REF_PREFIX}${MEDIA_FOLDER}/`) ? value.slice(REF_PREFIX.length) : null;
}

/** Turns a pasted Storage link to a library file into its durable reference; other values are unchanged. */
export function toDurableImageRef(value: string): string {
  const match = value.match(/^https?:\/\/[^/]+\.supabase\.co\/storage\/v1\/object\/(?:sign|public|authenticated)\/([^?#]+)/);
  if (!match) return value;
  const ref = `storage://${decodeURIComponent(match[1])}`;
  return parseMediaRef(ref) ? ref : value;
}

export async function listMediaFiles() {
  const supabase = createClient();
  const files: Array<{ id: string; name: string; metadata?: Record<string, unknown> | null; created_at?: string | null; updated_at?: string | null }> = [];

  for (let offset = 0; ; offset += PAGE_SIZE) {
    const { data, error } = await supabase.storage
      .from(MEDIA_BUCKET)
      .list(MEDIA_FOLDER, { limit: PAGE_SIZE, offset, sortBy: { column: 'created_at', order: 'desc' } });
    if (error) throw error;
    const entries = data || [];
    files.push(...(entries.filter((entry) => entry.id) as typeof files));
    if (entries.length < PAGE_SIZE) return files;
  }
}

/** Resolves a stored image value to a displayable URL. External URLs are returned as they are. */
export function useMediaUrl(value?: string | null): { url: string | null; failed: boolean } {
  const path = parseMediaRef(value);
  const [signed, setSigned] = useState<{ path: string; url: string | null } | null>(null);

  useEffect(() => {
    if (!path) return;
    let cancelled = false;
    createClient()
      .storage.from(MEDIA_BUCKET)
      .createSignedUrl(path, 3600)
      .then(({ data }) => data?.signedUrl ?? null, () => null)
      .then((url) => {
        if (!cancelled) setSigned({ path, url });
      });
    return () => {
      cancelled = true;
    };
  }, [path]);

  if (!path) return { url: value || null, failed: false };
  const current = signed?.path === path ? signed : null;
  return { url: current?.url ?? null, failed: current !== null && current.url === null };
}
