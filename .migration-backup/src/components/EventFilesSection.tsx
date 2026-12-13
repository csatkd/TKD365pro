'use client';
import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Upload, Download, Trash2, FileText, Image, File, X, Plus, Eye } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/components/ui/Toast';

// ─── Types ────────────────────────────────────────────────────────────────────

type EventType = 'competition' | 'formation' | 'grade';
type FileCategory = 'poster' | 'fiche_technique' | 'programme' | 'resultats' | 'autre';

interface EventFile {
  id: string;
  event_type: EventType;
  event_id: string;
  file_name: string;
  file_path: string;
  file_size?: number;
  mime_type?: string;
  file_category: FileCategory;
  uploaded_by?: string;
  created_at: string;
  publicUrl?: string;
}

interface EventFilesSectionProps {
  eventType: EventType;
  eventId: string;
  eventName: string;
  canUpload?: boolean;
}

// ─── Constants ────────────────────────────────────────────────────────────────

const BUCKET_NAME = 'event-files';

const categoryConfig: Record<FileCategory, { label: string; color: string; bg: string; border: string }> = {
  poster:         { label: 'Affiche',          color: 'text-purple-700',   bg: 'bg-purple-50',   border: 'border-purple-200' },
  fiche_technique:{ label: 'Fiche technique',  color: 'text-primary-700',  bg: 'bg-primary-50',  border: 'border-primary-200' },
  programme:      { label: 'Programme',        color: 'text-blue-700',     bg: 'bg-blue-50',     border: 'border-blue-200' },
  resultats:      { label: 'Résultats',        color: 'text-green-700',    bg: 'bg-green-50',    border: 'border-green-200' },
  autre:          { label: 'Autre',            color: 'text-navy-600',     bg: 'bg-navy-50',     border: 'border-navy-200' },
};

const CATEGORY_OPTIONS: { value: FileCategory; label: string }[] = [
  { value: 'poster',          label: 'Affiche / Poster' },
  { value: 'fiche_technique', label: 'Fiche technique' },
  { value: 'programme',       label: 'Programme' },
  { value: 'resultats',       label: 'Résultats' },
  { value: 'autre',           label: 'Autre document' },
];

function formatFileSize(bytes?: number): string {
  if (!bytes) return '';
  if (bytes < 1024) return `${bytes} o`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} Ko`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} Mo`;
}

function getFileIcon(mimeType?: string) {
  if (!mimeType) return File;
  if (mimeType.startsWith('image/')) return Image;
  if (mimeType === 'application/pdf' || mimeType.includes('document') || mimeType.includes('word')) return FileText;
  return File;
}

// ─── Component ────────────────────────────────────────────────────────────────

export default function EventFilesSection({ eventType, eventId, eventName, canUpload = false }: EventFilesSectionProps) {
  const { user } = useAuth();
  const { showToast } = useToast();
  const supabase = createClient();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [files, setFiles] = useState<EventFile[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [showUploadModal, setShowUploadModal] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState<FileCategory>('autre');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewFile, setPreviewFile] = useState<EventFile | null>(null);
  const [bucketReady, setBucketReady] = useState(false);

  // ─── Ensure bucket exists ──────────────────────────────────────────────────

  const ensureBucket = useCallback(async () => {
    try {
      const { data: buckets } = await supabase.storage.listBuckets();
      const exists = buckets?.some((b) => b.name === BUCKET_NAME);
      if (!exists) {
        await supabase.storage.createBucket(BUCKET_NAME, { public: true, fileSizeLimit: 20971520 });
      }
      setBucketReady(true);
    } catch {
      setBucketReady(true); // proceed anyway, bucket may already exist
    }
  }, [supabase]);

  // ─── Load files ────────────────────────────────────────────────────────────

  const loadFiles = useCallback(async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('event_files')
        .select('*')
        .eq('event_type', eventType)
        .eq('event_id', eventId)
        .order('created_at', { ascending: false });

      if (error) throw error;

      const filesWithUrls: EventFile[] = (data || []).map((f) => {
        const { data: urlData } = supabase.storage.from(BUCKET_NAME).getPublicUrl(f.file_path);
        return { ...f, publicUrl: urlData?.publicUrl };
      });

      setFiles(filesWithUrls);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erreur de chargement';
      showToast(msg, 'error');
    } finally {
      setLoading(false);
    }
  }, [supabase, eventType, eventId, showToast]);

  useEffect(() => {
    ensureBucket().then(() => loadFiles());
  }, [ensureBucket, loadFiles]);

  // ─── Upload ────────────────────────────────────────────────────────────────

  const handleUpload = async () => {
    if (!selectedFile || !user) return;
    setUploading(true);
    try {
      const ext = selectedFile.name.split('.').pop();
      const safeName = selectedFile.name.replace(/[^a-zA-Z0-9._-]/g, '_');
      const filePath = `${eventType}/${eventId}/${Date.now()}_${safeName}`;

      const { error: uploadError } = await supabase.storage
        .from(BUCKET_NAME)
        .upload(filePath, selectedFile, { upsert: false });

      if (uploadError) throw uploadError;

      const { error: dbError } = await supabase.from('event_files').insert({
        event_type: eventType,
        event_id: eventId,
        file_name: selectedFile.name,
        file_path: filePath,
        file_size: selectedFile.size,
        mime_type: selectedFile.type,
        file_category: selectedCategory,
        uploaded_by: user.id,
      });

      if (dbError) throw dbError;

      showToast('Fichier uploadé avec succès', 'success');
      setShowUploadModal(false);
      setSelectedFile(null);
      setSelectedCategory('autre');
      await loadFiles();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Erreur lors de l'upload";
      showToast(msg, 'error');
    } finally {
      setUploading(false);
    }
  };

  // ─── Download ──────────────────────────────────────────────────────────────

  const handleDownload = async (file: EventFile) => {
    try {
      const { data, error } = await supabase.storage.from(BUCKET_NAME).download(file.file_path);
      if (error) throw error;
      const url = URL.createObjectURL(data);
      const a = document.createElement('a');
      a.href = url;
      a.download = file.file_name;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erreur de téléchargement';
      showToast(msg, 'error');
    }
  };

  // ─── Delete ────────────────────────────────────────────────────────────────

  const handleDelete = async (file: EventFile) => {
    if (!confirm(`Supprimer "${file.file_name}" ?`)) return;
    try {
      await supabase.storage.from(BUCKET_NAME).remove([file.file_path]);
      await supabase.from('event_files').delete().eq('id', file.id);
      showToast('Fichier supprimé', 'success');
      await loadFiles();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erreur de suppression';
      showToast(msg, 'error');
    }
  };

  // ─── Poster files ──────────────────────────────────────────────────────────

  const posters = files.filter((f) => f.file_category === 'poster');
  const otherFiles = files.filter((f) => f.file_category !== 'poster');

  // ─── Render ────────────────────────────────────────────────────────────────

  return (
    <div className="space-y-4">
      {/* Section header */}
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-700 text-navy-700 flex items-center gap-2">
          <FileText size={15} className="text-primary-500" />
          Documents &amp; Affiches
          {files.length > 0 && (
            <span className="px-2 py-0.5 rounded-full bg-primary-100 text-primary-700 text-xs font-600">
              {files.length}
            </span>
          )}
        </h3>
        {canUpload && (
          <button
            onClick={() => setShowUploadModal(true)}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-primary-600 hover:bg-primary-700 text-white text-xs font-600 transition-colors"
          >
            <Plus size={13} />
            Ajouter
          </button>
        )}
      </div>

      {/* Poster display area */}
      {posters.length > 0 && (
        <div>
          <p className="text-xs font-600 text-navy-500 mb-2 uppercase tracking-wide">Affiches</p>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {posters.map((poster) => (
              <div key={poster.id} className="relative group rounded-xl overflow-hidden border border-navy-100 bg-navy-50 aspect-[3/4]">
                {poster.mime_type?.startsWith('image/') && poster.publicUrl ? (
                  <img
                    src={poster.publicUrl}
                    alt={`Affiche — ${eventName}`}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center gap-2 text-navy-400">
                    <Image size={32} />
                    <span className="text-xs text-center px-2 line-clamp-2">{poster.file_name}</span>
                  </div>
                )}
                {/* Overlay actions */}
                <div className="absolute inset-0 bg-navy-900/60 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-2">
                  {poster.publicUrl && (
                    <button
                      onClick={() => setPreviewFile(poster)}
                      className="p-2 rounded-lg bg-white/20 hover:bg-white/30 text-white transition-colors"
                      title="Aperçu"
                    >
                      <Eye size={14} />
                    </button>
                  )}
                  <button
                    onClick={() => handleDownload(poster)}
                    className="p-2 rounded-lg bg-white/20 hover:bg-white/30 text-white transition-colors"
                    title="Télécharger"
                  >
                    <Download size={14} />
                  </button>
                  {canUpload && (
                    <button
                      onClick={() => handleDelete(poster)}
                      className="p-2 rounded-lg bg-red-500/70 hover:bg-red-500 text-white transition-colors"
                      title="Supprimer"
                    >
                      <Trash2 size={14} />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Other files list */}
      {otherFiles.length > 0 && (
        <div>
          <p className="text-xs font-600 text-navy-500 mb-2 uppercase tracking-wide">Fichiers</p>
          <div className="space-y-2">
            {otherFiles.map((file) => {
              const FileIcon = getFileIcon(file.mime_type);
              const cat = categoryConfig[file.file_category];
              return (
                <div
                  key={file.id}
                  className="flex items-center gap-3 p-3 rounded-xl border border-navy-100 bg-white hover:bg-navy-50 transition-colors"
                >
                  <div className="p-2 rounded-lg bg-navy-100 flex-shrink-0">
                    <FileIcon size={16} className="text-navy-600" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-600 text-navy-800 truncate">{file.file_name}</p>
                    <div className="flex items-center gap-2 mt-0.5">
                      <span className={`text-xs px-1.5 py-0.5 rounded-full border font-500 ${cat.color} ${cat.bg} ${cat.border}`}>
                        {cat.label}
                      </span>
                      {file.file_size && (
                        <span className="text-xs text-navy-400">{formatFileSize(file.file_size)}</span>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 flex-shrink-0">
                    <button
                      onClick={() => handleDownload(file)}
                      className="p-1.5 rounded-lg hover:bg-primary-100 text-navy-500 hover:text-primary-600 transition-colors"
                      title="Télécharger"
                    >
                      <Download size={15} />
                    </button>
                    {canUpload && (
                      <button
                        onClick={() => handleDelete(file)}
                        className="p-1.5 rounded-lg hover:bg-red-100 text-navy-400 hover:text-red-600 transition-colors"
                        title="Supprimer"
                      >
                        <Trash2 size={15} />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Empty state */}
      {!loading && files.length === 0 && (
        <div className="flex flex-col items-center justify-center py-8 text-center border border-dashed border-navy-200 rounded-xl bg-navy-50/50">
          <FileText size={28} className="text-navy-300 mb-2" />
          <p className="text-sm text-navy-400 font-500">Aucun document disponible</p>
          {canUpload && (
            <p className="text-xs text-navy-300 mt-1">Cliquez sur &quot;Ajouter&quot; pour uploader un fichier</p>
          )}
        </div>
      )}

      {/* Loading state */}
      {loading && (
        <div className="flex items-center justify-center py-6">
          <div className="w-5 h-5 border-2 border-primary-300 border-t-primary-600 rounded-full animate-spin" />
        </div>
      )}

      {/* ─── Upload Modal ─────────────────────────────────────────────────── */}
      {showUploadModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-navy-900/60 backdrop-blur-sm">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md overflow-hidden">
            <div className="px-6 py-4 flex items-center justify-between border-b border-navy-100">
              <div className="flex items-center gap-3">
                <div className="p-2 rounded-xl bg-primary-100">
                  <Upload size={16} className="text-primary-600" />
                </div>
                <div>
                  <h3 className="text-sm font-700 text-navy-800">Ajouter un fichier</h3>
                  <p className="text-xs text-navy-400 truncate max-w-[200px]">{eventName}</p>
                </div>
              </div>
              <button
                onClick={() => { setShowUploadModal(false); setSelectedFile(null); }}
                className="p-1.5 rounded-lg hover:bg-navy-100 text-navy-400 transition-colors"
              >
                <X size={16} />
              </button>
            </div>

            <div className="px-6 py-5 space-y-4">
              {/* Category */}
              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5">Type de document</label>
                <select
                  value={selectedCategory}
                  onChange={(e) => setSelectedCategory(e.target.value as FileCategory)}
                  className="w-full px-3 py-2 rounded-xl border border-navy-200 text-sm text-navy-800 bg-white focus:outline-none focus:ring-2 focus:ring-primary-300"
                >
                  {CATEGORY_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>{opt.label}</option>
                  ))}
                </select>
              </div>

              {/* File picker */}
              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5">Fichier</label>
                <div
                  onClick={() => fileInputRef.current?.click()}
                  className="border-2 border-dashed border-navy-200 rounded-xl p-6 text-center cursor-pointer hover:border-primary-400 hover:bg-primary-50/30 transition-colors"
                >
                  {selectedFile ? (
                    <div className="flex flex-col items-center gap-1">
                      <FileText size={24} className="text-primary-500" />
                      <p className="text-sm font-600 text-navy-700 truncate max-w-full">{selectedFile.name}</p>
                      <p className="text-xs text-navy-400">{formatFileSize(selectedFile.size)}</p>
                    </div>
                  ) : (
                    <div className="flex flex-col items-center gap-2 text-navy-400">
                      <Upload size={24} />
                      <p className="text-sm font-500">Cliquez pour sélectionner un fichier</p>
                      <p className="text-xs">PDF, images, Word — max 20 Mo</p>
                    </div>
                  )}
                </div>
                <input
                  ref={fileInputRef}
                  type="file"
                  className="hidden"
                  accept=".pdf,.doc,.docx,.xls,.xlsx,.png,.jpg,.jpeg,.gif,.webp"
                  onChange={(e) => setSelectedFile(e.target.files?.[0] ?? null)}
                />
              </div>
            </div>

            <div className="px-6 py-4 flex justify-end gap-3 border-t border-navy-100 bg-navy-50/50">
              <button
                onClick={() => { setShowUploadModal(false); setSelectedFile(null); }}
                className="px-4 py-2 rounded-xl border border-navy-200 text-sm font-600 text-navy-600 hover:bg-navy-100 transition-colors"
              >
                Annuler
              </button>
              <button
                onClick={handleUpload}
                disabled={!selectedFile || uploading}
                className="px-4 py-2 rounded-xl bg-primary-600 hover:bg-primary-700 text-white text-sm font-600 transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
              >
                {uploading ? (
                  <>
                    <div className="w-3.5 h-3.5 border-2 border-white/40 border-t-white rounded-full animate-spin" />
                    Upload...
                  </>
                ) : (
                  <>
                    <Upload size={14} />
                    Uploader
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ─── Image Preview Modal ──────────────────────────────────────────── */}
      {previewFile && previewFile.publicUrl && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-navy-900/80 backdrop-blur-sm"
          onClick={() => setPreviewFile(null)}
        >
          <div className="relative max-w-2xl w-full" onClick={(e) => e.stopPropagation()}>
            <button
              onClick={() => setPreviewFile(null)}
              className="absolute -top-10 right-0 p-2 rounded-lg bg-white/20 hover:bg-white/30 text-white transition-colors"
            >
              <X size={18} />
            </button>
            <img
              src={previewFile.publicUrl}
              alt={previewFile.file_name}
              className="w-full rounded-2xl shadow-2xl max-h-[80vh] object-contain"
            />
            <div className="mt-3 flex items-center justify-between">
              <p className="text-white text-sm font-500">{previewFile.file_name}</p>
              <button
                onClick={() => handleDownload(previewFile)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/20 hover:bg-white/30 text-white text-xs font-600 transition-colors"
              >
                <Download size={13} />
                Télécharger
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
