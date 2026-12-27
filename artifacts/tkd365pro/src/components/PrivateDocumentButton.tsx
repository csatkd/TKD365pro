import { useState, type ReactNode } from 'react';
import { downloadDocument } from '@/lib/privateDocuments';
import type { PrivateBucket } from '@/lib/privateDocumentReference';

export default function PrivateDocumentButton({ value, buckets, name, className, children }: {
  value: string; buckets: readonly PrivateBucket[]; name: string; className?: string; children: ReactNode;
}) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(false);
  async function download() {
    if (pending) return;
    setPending(true);
    setError(false);
    try { await downloadDocument(value, buckets, name); }
    catch { setError(true); }
    finally { setPending(false); }
  }
  return <span className="inline-flex flex-col items-end gap-1">
    <button type="button" className={className} title="Télécharger le fichier" aria-label="Télécharger le fichier" disabled={pending} aria-busy={pending} onClick={() => void download()}>
      {children}
    </button>
    {error && <span role="alert" className="text-xs text-red-600">Document indisponible. Vérifiez votre connexion et vos droits.</span>}
  </span>;
}
