import { useEffect, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { isPrivateImageReference, PRIVATE_BUCKETS } from '@/lib/privateDocumentReference';
import { readDocumentBlob } from '@/lib/privateDocuments';

// Keep protected images in component memory only; release them on logout,
// account change, offline, source change or unmount. Public logos are unaffected.
export function usePrivateImageUrl(value?: string | null): string | null | undefined {
  const protectedImage = !!value && isPrivateImageReference(value);
  const [state, setState] = useState<{ source: string; url: string } | null>(null);
  useEffect(() => {
    setState(null);
    if (!value || !protectedImage) return;
    let disposed = false;
    let generation = 0;
    let objectUrl: string | null = null;
    let activeUser: string | null | undefined;
    const clear = () => {
      generation++;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
      objectUrl = null;
      if (!disposed) setState(null);
    };
    const load = async () => {
      clear();
      if (!navigator.onLine) return;
      const current = generation;
      try {
        const blob = await readDocumentBlob(value, PRIVATE_BUCKETS);
        if (disposed || current !== generation || !navigator.onLine ||
          !/^image\/(jpeg|png|webp|gif|tiff)$/i.test(blob.type)) return;
        objectUrl = URL.createObjectURL(blob);
        setState({ source: value, url: objectUrl });
      } catch { /* Keep the existing visual fallback; never load a public URL. */ }
    };
    const reconnect = () => { if (activeUser) void load(); };
    const { data: { subscription } } = createClient().auth.onAuthStateChange((_event, session) => {
      const userId = session?.user.id ?? null;
      if (userId === activeUser) return;
      activeUser = userId;
      clear();
      // Supabase auth callbacks must not await another Supabase auth operation.
      if (userId) setTimeout(() => { if (!disposed && activeUser === userId) void load(); }, 0);
    });
    window.addEventListener('offline', clear);
    window.addEventListener('online', reconnect);
    return () => {
      disposed = true;
      clear();
      subscription.unsubscribe();
      window.removeEventListener('offline', clear);
      window.removeEventListener('online', reconnect);
    };
  }, [value, protectedImage]);
  return protectedImage ? (state && state.source === value ? state.url : null) : value;
}
