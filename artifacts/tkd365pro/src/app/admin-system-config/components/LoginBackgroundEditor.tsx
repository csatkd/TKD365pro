import React, { useEffect, useRef, useState } from 'react';
import { Image, Loader2, Trash2, Upload } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { getLoginBackgroundUrl, removeLoginBackground, saveLoginBackground } from '@/lib/loginBackground';

export default function LoginBackgroundEditor() {
  const { profile, isSuperAdmin } = useAuth();
  const inputRef = useRef<HTMLInputElement>(null);
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const canManage = isSuperAdmin || profile?.role === 'federation';

  useEffect(() => {
    if (!canManage) return;
    let active = true;
    getLoginBackgroundUrl()
      .then(url => { if (active) setImageUrl(url); })
      .catch(() => { if (active) setError('Impossible de charger l’image actuelle.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [canManage]);

  const handleFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    if (!canManage) return;
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    setSaving(true);
    setError('');
    setMessage('');
    try {
      const result = await saveLoginBackground(file);
      setImageUrl(result.url);
      setMessage('L’image de fond est maintenant visible par tous les visiteurs.');
    } catch (cause: any) {
      setError(cause?.message || 'Impossible d’enregistrer cette image.');
    } finally {
      setSaving(false);
    }
  };

  const handleRemove = async () => {
    if (!canManage) return;
    setSaving(true);
    setError('');
    setMessage('');
    try {
      await removeLoginBackground();
      setImageUrl(null);
      setMessage('L’image a été retirée. Le fond par défaut est rétabli.');
    } catch (cause: any) {
      setError(cause?.message || 'Impossible de retirer cette image.');
    } finally {
      setSaving(false);
    }
  };

  if (!canManage) return null;

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5">
      <div className="flex items-start gap-3">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-blue-50">
          <Image size={18} className="text-blue-600" aria-hidden="true" />
        </div>
        <div className="min-w-0 flex-1">
          <h3 className="text-sm font-semibold text-slate-800">Filigrane de la page de connexion</h3>
          <p className="mt-1 text-xs leading-relaxed text-slate-500">
            Ajoutez une image JPG, PNG ou WebP (5 Mo maximum). Elle apparaîtra en arrière-plan, avec une opacité réduite, pour tous les visiteurs.
          </p>

          <div className="mt-4 flex flex-wrap items-center gap-3">
            <div className="flex h-20 w-32 items-center justify-center overflow-hidden rounded-lg border border-dashed border-slate-300 bg-slate-50">
              {loading ? (
                <Loader2 size={18} className="animate-spin text-slate-400" aria-label="Chargement de l’aperçu" />
              ) : imageUrl ? (
                <img src={imageUrl} alt="Aperçu du filigrane de connexion" className="h-full w-full object-cover opacity-70" />
              ) : (
                <Image size={22} className="text-slate-300" aria-hidden="true" />
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => inputRef.current?.click()}
                disabled={saving}
                className="inline-flex items-center gap-2 rounded-lg bg-[#1e3a5f] px-3 py-2 text-xs font-medium text-white transition-colors hover:bg-[#0f2340] disabled:opacity-60"
              >
                {saving ? <Loader2 size={13} className="animate-spin" /> : <Upload size={13} />}
                {imageUrl ? 'Changer l’image' : 'Ajouter une image'}
              </button>
              {imageUrl && (
                <button
                  type="button"
                  onClick={handleRemove}
                  disabled={saving}
                  className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-50 disabled:opacity-60"
                >
                  <Trash2 size={13} /> Retirer
                </button>
              )}
              <input
                ref={inputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="sr-only"
                onChange={handleFileChange}
                aria-label="Choisir l’image de fond de la page de connexion"
              />
            </div>
          </div>

          {error && <p role="alert" className="mt-3 text-xs text-red-700">{error}</p>}
          {message && <p role="status" className="mt-3 text-xs text-emerald-700">{message}</p>}
        </div>
      </div>
    </section>
  );
}
