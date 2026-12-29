import { useState, type ReactNode } from 'react';
import { createClient } from '@/lib/supabase/client';
import { resolveRegistrationDocument } from '@/lib/registrationDocuments';

export default function SecureDocumentLink({ reference, children, className, title }: {
  reference: string;
  children: ReactNode;
  className?: string;
  title?: string;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const open = async () => {
    setBusy(true); setError(false);
    // Open synchronously to respect popup blockers, then detach the opener.
    const tab = window.open('about:blank', '_blank');
    if (tab) tab.opener = null;
    try {
      if (!tab) throw Error('Popup blocked');
      const url = await resolveRegistrationDocument(createClient(), reference);
      const ext=reference.split('?')[0].split('.').at(-1)?.toLowerCase()??'';
      if (['doc','docx','tif','tiff'].includes(ext) || title==='Télécharger') {
        tab.close();
        const a=document.createElement('a');
        a.href=url; a.download='document.'+(['pdf','jpg','jpeg','png','webp','doc','docx','tif','tiff'].includes(ext)?ext:'bin'); a.click();
      } else if (!tab.closed) tab.location.replace(url);
      // Local URL, never persisted; the already delivered copy cannot be recalled.
      window.setTimeout(()=>URL.revokeObjectURL(url),60_000);
    } catch {
      tab?.close();
      setError(true);
    } finally { setBusy(false); }
  };
  return <span className="inline-flex flex-wrap items-center gap-1">
    <button type="button" onClick={open} disabled={busy} className={className} title={title || 'Ouvrir le document sécurisé'} aria-label={title || 'Ouvrir le document sécurisé'}>{busy ? '…' : children}</button>
    {error && <span role="alert" className="text-xs text-red-600">Accès refusé ou document indisponible.</span>}
  </span>;
}
