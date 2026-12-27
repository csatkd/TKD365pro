'use client';
import React, { useCallback, useEffect, useState } from 'react';
import { Image as ImageIcon, X } from 'lucide-react';
import MediaImage from '@/components/media/MediaImage';
import { listMediaFiles, MEDIA_FOLDER, parseMediaRef, toDurableImageRef, toMediaRef } from '@/lib/mediaLibrary';

function MediaPicker({ onSelect, onClose }: { onSelect: (ref: string) => void; onClose: () => void }) {
  const [names, setNames] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const files = await listMediaFiles();
      setNames(files
        .filter((file) => String(file.metadata?.mimetype ?? '').startsWith('image/'))
        .map((file) => file.name));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erreur inconnue lors du chargement des médias.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const filtered = names.filter((name) => name.toLowerCase().includes(search.toLowerCase()));

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/70 p-4" role="dialog" aria-modal="true" aria-label="Choisir une image de la médiathèque">
      <div className="flex max-h-[80vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-gray-200 px-4 py-3">
          <p className="text-sm font-semibold text-gray-900">Choisir une image de la médiathèque</p>
          <button type="button" onClick={onClose} aria-label="Fermer la médiathèque" className="rounded-lg p-2 text-gray-500 hover:bg-gray-100">
            <X size={17} />
          </button>
        </div>
        <div className="overflow-y-auto p-4">
          <input type="text" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Rechercher une image..." className="mb-4 w-full rounded-lg border border-gray-200 px-3 py-1.5 text-xs focus:ring-1 focus:ring-purple-400" />
          {loading ? (
            <p className="py-8 text-center text-sm text-gray-500">Chargement des images…</p>
          ) : error ? (
            <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
              <p className="font-semibold">Impossible de charger la médiathèque.</p>
              <p className="mt-1 text-xs">{error}</p>
              <button type="button" onClick={load} className="mt-3 rounded-lg border border-red-300 bg-white px-3 py-1.5 text-xs font-semibold hover:bg-red-100">Réessayer</button>
            </div>
          ) : filtered.length === 0 ? (
            <p className="py-8 text-center text-sm text-gray-500">Aucune image disponible. Importez-en une depuis la Médiathèque de la gestion de contenu.</p>
          ) : (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
              {filtered.map((name) => (
                <button key={name} type="button" onClick={() => onSelect(toMediaRef(`${MEDIA_FOLDER}/${name}`))} className="overflow-hidden rounded-xl border border-gray-200 text-left hover:border-purple-400 focus:ring-2 focus:ring-purple-500">
                  <span className="block aspect-square">
                    <MediaImage value={toMediaRef(`${MEDIA_FOLDER}/${name}`)} alt="" className="h-full w-full object-cover" />
                  </span>
                  <span className="block truncate p-2 text-[10px] font-semibold text-gray-700">{name}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/** Image input: pick a media library file, or enter an external URL. */
export default function MediaImageField({
  label,
  value,
  onChange
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const [picking, setPicking] = useState(false);
  const path = parseMediaRef(value);

  return (
    <div>
      <label className="mb-1 block text-xs font-semibold text-gray-700">{label}</label>
      <div className="flex gap-2">
        {path ? (
          <div className="flex min-w-0 flex-1 items-center gap-2 rounded-lg border border-gray-200 bg-gray-50 px-2 py-1">
            <span className="h-8 w-8 flex-shrink-0 overflow-hidden rounded">
              <MediaImage value={value} alt="" className="h-full w-full object-cover" />
            </span>
            <span className="min-w-0 flex-1 truncate text-xs text-gray-700">{path.slice(MEDIA_FOLDER.length + 1)}</span>
            <button type="button" onClick={() => onChange('')} aria-label="Retirer l’image" className="p-1 text-gray-400 hover:text-red-500">
              <X size={14} />
            </button>
          </div>
        ) : (
          <input type="url" aria-label={label} value={value} onChange={(e) => onChange(toDurableImageRef(e.target.value))} placeholder="https://..." className="min-w-0 flex-1 rounded-lg border border-gray-200 px-3 py-2 text-sm focus:ring-2 focus:ring-primary-500" />
        )}
        <button type="button" onClick={() => setPicking(true)} className="flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-gray-200 px-3 py-2 text-xs font-medium text-gray-600 hover:bg-gray-50">
          <ImageIcon size={13} /> Médiathèque
        </button>
      </div>
      {picking && (
        <MediaPicker
          onClose={() => setPicking(false)}
          onSelect={(ref) => {
            onChange(ref);
            setPicking(false);
          }}
        />
      )}
    </div>
  );
}
