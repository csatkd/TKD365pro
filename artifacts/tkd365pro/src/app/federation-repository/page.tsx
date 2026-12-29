'use client';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { Search, Plus, X, Upload, Download, Trash2, History, FileText, ChevronDown, ChevronUp, RefreshCw, BookOpen, ScrollText, FileCheck, Building2, Tag, Clock, CheckCircle2, AlertCircle, ArrowUpCircle, FolderOpen } from 'lucide-react';
import Icon from '@/components/ui/AppIcon';


// ─── Types ────────────────────────────────────────────────────────────────────

type DocCategory =
  | 'circulaire_officielle' |'reglement' |'certificat_athlete' |'permis_evenement' |'resultat_competition' |'document_federation';

interface FederationDocument {
  id: string;
  title: string;
  description?: string;
  category: DocCategory;
  doc_status: 'actif' | 'archivé';
  file_path?: string;
  file_name?: string;
  file_size?: number;
  file_type?: string;
  tags: string[];
  related_entity?: string;
  related_id?: string;
  issued_date?: string;
  expiry_date?: string;
  uploaded_by?: string;
  version_number: number;
  is_latest: boolean;
  parent_doc_id?: string;
  change_summary?: string;
  created_at: string;
  updated_at: string;
}

interface DocumentVersion {
  id: string;
  document_id: string;
  version_number: number;
  file_path?: string;
  file_name?: string;
  file_size?: number;
  file_type?: string;
  change_summary?: string;
  uploaded_by?: string;
  created_at: string;
}

interface UploadForm {
  title: string;
  description: string;
  category: DocCategory;
  tags: string;
  related_entity: string;
  related_id: string;
  issued_date: string;
  expiry_date: string;
  change_summary: string;
  file: File | null;
}

// ─── Config ───────────────────────────────────────────────────────────────────

const CATEGORY_CONFIG: Record<DocCategory, { label: string; icon: React.ElementType; color: string; bg: string; border: string }> = {
  circulaire_officielle: { label: 'Circulaire Officielle', icon: ScrollText,   color: 'text-red-700',     bg: 'bg-red-50',     border: 'border-red-200' },
  reglement:             { label: 'Règlement',             icon: BookOpen,     color: 'text-amber-700',   bg: 'bg-amber-50',   border: 'border-amber-200' },
  certificat_athlete:    { label: 'Certificat Athlète',    icon: FileCheck,    color: 'text-primary-700', bg: 'bg-primary-50', border: 'border-primary-200' },
  permis_evenement:      { label: 'Permis Événement',      icon: FileText,     color: 'text-blue-700',    bg: 'bg-blue-50',    border: 'border-blue-200' },
  resultat_competition:  { label: 'Résultat Compétition',  icon: CheckCircle2, color: 'text-green-700',   bg: 'bg-green-50',   border: 'border-green-200' },
  document_federation:   { label: 'Document Fédération',   icon: Building2,    color: 'text-purple-700',  bg: 'bg-purple-50',  border: 'border-purple-200' },
};

const ALL_CATEGORIES: DocCategory[] = [
  'circulaire_officielle', 'reglement', 'certificat_athlete',
  'permis_evenement', 'resultat_competition', 'document_federation',
];

const EMPTY_FORM: UploadForm = {
  title: '', description: '', category: 'circulaire_officielle',
  tags: '', related_entity: '', related_id: '', issued_date: '', expiry_date: '',
  change_summary: '', file: null,
};

function formatBytes(bytes?: number): string {
  if (!bytes) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1048576) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1048576).toFixed(1)} MB`;
}

function formatDate(d?: string): string {
  if (!d) return '—';
  return new Date(d).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' });
}

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function FederationRepositoryPage() {
  const supabase = createClient();
  const { user } = useAuth();
  const { toasts, addToast, removeToast } = useToast();

  const [docs, setDocs] = useState<FederationDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<DocCategory | 'all'>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'actif' | 'archivé'>('all');
  const [showUploadModal, setShowUploadModal] = useState(false);
  const [uploadForm, setUploadForm] = useState<UploadForm>(EMPTY_FORM);
  const [uploading, setUploading] = useState(false);
  const [selectedDoc, setSelectedDoc] = useState<FederationDocument | null>(null);
  const [versions, setVersions] = useState<DocumentVersion[]>([]);
  const [loadingVersions, setLoadingVersions] = useState(false);
  const [showVersionModal, setShowVersionModal] = useState(false);
  const [newVersionDoc, setNewVersionDoc] = useState<FederationDocument | null>(null);
  const [newVersionForm, setNewVersionForm] = useState<{ file: File | null; change_summary: string }>({ file: null, change_summary: '' });
  const [uploadingVersion, setUploadingVersion] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const versionFileInputRef = useRef<HTMLInputElement>(null);

  // ─── Fetch ────────────────────────────────────────────────────────────────

  const fetchDocs = useCallback(async () => {
    setLoading(true);
    try {
      let query = supabase
        .from('federation_documents')
        .select('*')
        .eq('is_latest', true)
        .order('created_at', { ascending: false });

      if (selectedCategory !== 'all') query = query.eq('category', selectedCategory);
      if (statusFilter !== 'all') query = query.eq('doc_status', statusFilter);

      const { data, error } = await query;
      if (error) throw error;
      setDocs(data || []);
    } catch (err: unknown) {
      addToast((err as Error).message || 'Erreur lors du chargement', 'error');
    } finally {
      setLoading(false);
    }
  }, [selectedCategory, statusFilter]);

  useEffect(() => { fetchDocs(); }, [fetchDocs]);

  const fetchVersions = async (docId: string) => {
    setLoadingVersions(true);
    try {
      const { data, error } = await supabase
        .from('document_versions')
        .select('*')
        .eq('document_id', docId)
        .order('version_number', { ascending: false });
      if (error) throw error;
      setVersions(data || []);
    } catch (err: unknown) {
      addToast((err as Error).message || 'Erreur versions', 'error');
    } finally {
      setLoadingVersions(false);
    }
  };

  // ─── Upload ───────────────────────────────────────────────────────────────

  const handleUpload = async () => {
    if (uploadForm.related_id.trim() && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(uploadForm.related_id.trim())) { addToast('UUID lié invalide','error'); return; }
    if (!uploadForm.title.trim()) { addToast('Le titre est requis', 'error'); return; }
    if (!user) { addToast('Vous devez être connecté', 'error'); return; }
    setUploading(true);
    try {
      let filePath: string | undefined;
      let fileName: string | undefined;
      let fileSize: number | undefined;
      let fileType: string | undefined;

      if (uploadForm.file) {
        const ext = uploadForm.file.name.split('.').pop()?.toLowerCase() || '';
        if (!/^[a-z0-9]{1,8}$/.test(ext)) throw Error('Extension de fichier invalide');
        const path = `${user.id}/${crypto.randomUUID()}.${ext}`;
        const { error: storageErr } = await supabase.storage
          .from('federation-documents')
          .upload(path, uploadForm.file);
        if (storageErr) throw storageErr;
        filePath = path;
        fileName = uploadForm.file.name;
        fileSize = uploadForm.file.size;
        fileType = uploadForm.file.type;
      }

      const tags = uploadForm.tags.split(',').map(t => t.trim()).filter(Boolean);
      const { error } = await supabase
        .from('federation_documents')
        .insert({
          title: uploadForm.title.trim(),
          description: uploadForm.description.trim() || null,
          category: uploadForm.category,
          doc_status: 'actif',
          file_path: filePath,
          file_name: fileName,
          file_size: fileSize,
          file_type: fileType,
          tags,
          related_entity: uploadForm.related_entity.trim() || null,
          related_id: uploadForm.related_id.trim() || null,
          issued_date: uploadForm.issued_date || null,
          expiry_date: uploadForm.expiry_date || null,
          uploaded_by: user.id,
          version_number: 1,
          is_latest: true,
          change_summary: uploadForm.change_summary.trim() || null,
        })
        .select()
        .single();
      if (error) throw error;


      addToast('Document ajouté avec succès', 'success');
      setShowUploadModal(false);
      setUploadForm(EMPTY_FORM);
      fetchDocs();
    } catch (err: unknown) {
      addToast((err as Error).message || 'Erreur lors de l\'upload', 'error');
    } finally {
      setUploading(false);
    }
  };

  // ─── New Version ──────────────────────────────────────────────────────────

  const handleNewVersion = async () => {
    if (!newVersionDoc || !user) return;
    if (!newVersionForm.file) { addToast('Sélectionnez un fichier pour la nouvelle version', 'error'); return; }
    setUploadingVersion(true);
    try {
      const ext = newVersionForm.file.name.split('.').pop()?.toLowerCase() || '';
        if (!/^[a-z0-9]{1,8}$/.test(ext)) throw Error('Extension de fichier invalide');
        const path = `${user.id}/${crypto.randomUUID()}.${ext}`;
      const { error: storageErr } = await supabase.storage
        .from('federation-documents')
        .upload(path, newVersionForm.file);
      if (storageErr) throw storageErr;

      const nextVersion = newVersionDoc.version_number + 1;


      // Create new document record as latest version
      const { error: insertErr } = await supabase
        .from('federation_documents')
        .insert({
          title: newVersionDoc.title,
          description: newVersionDoc.description,
          category: newVersionDoc.category,
          doc_status: 'actif',
          file_path: path,
          file_name: newVersionForm.file.name,
          file_size: newVersionForm.file.size,
          file_type: newVersionForm.file.type,
          tags: newVersionDoc.tags,
          related_entity: newVersionDoc.related_entity,
          related_id: newVersionDoc.related_id || null,
          issued_date: newVersionDoc.issued_date,
          expiry_date: newVersionDoc.expiry_date,
          uploaded_by: user.id,
          version_number: nextVersion,
          is_latest: true,
          parent_doc_id: newVersionDoc.parent_doc_id || newVersionDoc.id,
          change_summary: newVersionForm.change_summary.trim() || null,
        })
        .select()
        .single();
      if (insertErr) throw insertErr;


      addToast(`Version ${nextVersion} publiée`, 'success');
      setShowVersionModal(false);
      setNewVersionDoc(null);
      setNewVersionForm({ file: null, change_summary: '' });
      fetchDocs();
    } catch (err: unknown) {
      addToast((err as Error).message || 'Erreur lors de la mise à jour', 'error');
    } finally {
      setUploadingVersion(false);
    }
  };

  // ─── Download ─────────────────────────────────────────────────────────────

  const handleDownload = async (doc: FederationDocument) => {
    if (!doc.file_path) { addToast('Aucun fichier attaché', 'error'); return; }
    try {
      const { data, error } = await supabase.storage
        .from('federation-documents')
        .createSignedUrl(doc.file_path, 60);
      if (error) throw error;
      window.open(data.signedUrl, '_blank', 'noopener,noreferrer');
    } catch (err: unknown) {
      addToast((err as Error).message || 'Erreur téléchargement', 'error');
    }
  };

  // ─── Archive ──────────────────────────────────────────────────────────────

  const handleArchive = async (doc: FederationDocument) => {
    try {
      const newStatus = doc.doc_status === 'actif' ? 'archivé' : 'actif';
      const { data, error } = await supabase
        .from('federation_documents')
        .update({ doc_status: newStatus })
        .eq('id', doc.id).select('id');
      if (error || !data?.length) throw Error('Modification non autorisée');
      addToast(`Document ${newStatus === 'archivé' ? 'archivé' : 'restauré'}`, 'success');
      fetchDocs();
    } catch (err: unknown) {
      addToast((err as Error).message || 'Erreur', 'error');
    }
  };

  // ─── Delete ───────────────────────────────────────────────────────────────

  const handleDelete = async (doc: FederationDocument) => {
    if (!confirm(`Supprimer "${doc.title}" ?`)) return;
    try {
      const { data: removed, error } = await supabase.from('federation_documents').delete().eq('id', doc.id).select('id');
      if (error || removed?.length !== 1) throw Error('Suppression non autorisée');
      if (doc.file_path) {
        const { error: cleanup } = await supabase.storage.from('federation-documents').remove([doc.file_path]);
        if (cleanup) addToast('Métadonnées supprimées ; fichier à réconcilier par un administrateur', 'error');
      }
      addToast('Document supprimé', 'success');
      fetchDocs();
    } catch (err: unknown) {
      addToast((err as Error).message || 'Erreur suppression', 'error');
    }
  };

  // ─── Filtered docs ────────────────────────────────────────────────────────

  const filteredDocs = docs.filter(doc => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      doc.title.toLowerCase().includes(q) ||
      doc.description?.toLowerCase().includes(q) ||
      doc.tags?.some(t => t.toLowerCase().includes(q)) ||
      doc.related_entity?.toLowerCase().includes(q)
    );
  });

  // ─── Stats ────────────────────────────────────────────────────────────────

  const stats = ALL_CATEGORIES.map(cat => ({
    cat,
    count: docs.filter(d => d.category === cat).length,
  }));

  // ─── Render ───────────────────────────────────────────────────────────────

  return (
    <div className="min-h-screen bg-gray-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <a className="block mb-4 text-orange-700 underline" href="/institutional-registry">Registre institutionnel et vérification QR</a>

        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-8">
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Référentiel Fédéral</h1>
            <p className="text-sm text-gray-500 mt-1">Circulaires, règlements et documents officiels avec gestion des versions</p>
          </div>
          <button
            onClick={() => setShowUploadModal(true)}
            className="inline-flex items-center gap-2 px-4 py-2 bg-primary-600 text-white rounded-lg text-sm font-medium hover:bg-primary-700 transition-colors"
          >
            <Plus className="w-4 h-4" />
            Ajouter un document
          </button>
        </div>

        {/* Category Stats */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 mb-6">
          {stats.map(({ cat, count }) => {
            const cfg = CATEGORY_CONFIG[cat];
            const Icon = cfg.icon;
            return (
              <button
                key={cat}
                onClick={() => setSelectedCategory(selectedCategory === cat ? 'all' : cat)}
                className={`flex flex-col items-center gap-1 p-3 rounded-xl border transition-all text-center ${
                  selectedCategory === cat
                    ? `${cfg.bg} ${cfg.border} ring-2 ring-offset-1 ring-current ${cfg.color}`
                    : 'bg-white border-gray-200 hover:border-gray-300'
                }`}
              >
                <Icon className={`w-5 h-5 ${selectedCategory === cat ? cfg.color : 'text-gray-400'}`} />
                <span className={`text-xs font-medium leading-tight ${selectedCategory === cat ? cfg.color : 'text-gray-600'}`}>
                  {cfg.label}
                </span>
                <span className={`text-lg font-bold ${selectedCategory === cat ? cfg.color : 'text-gray-800'}`}>{count}</span>
              </button>
            );
          })}
        </div>

        {/* Search & Filters */}
        <div className="flex flex-col sm:flex-row gap-3 mb-6">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
            <input
              type="text"
              placeholder="Rechercher par titre, description, tags..."
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-4 py-2.5 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500 bg-white"
            />
          </div>
          <div className="flex gap-2">
            <select
              value={statusFilter}
              onChange={e => setStatusFilter(e.target.value as typeof statusFilter)}
              className="px-3 py-2.5 border border-gray-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-primary-500"
            >
              <option value="all">Tous statuts</option>
              <option value="actif">Actif</option>
              <option value="archivé">Archivé</option>
            </select>
            <button
              onClick={fetchDocs}
              className="p-2.5 border border-gray-200 rounded-lg bg-white hover:bg-gray-50 transition-colors"
              title="Actualiser"
            >
              <RefreshCw className="w-4 h-4 text-gray-500" />
            </button>
          </div>
        </div>

        {/* Documents List */}
        {loading ? (
          <div className="flex items-center justify-center py-20">
            <div className="w-8 h-8 border-4 border-primary-200 border-t-primary-600 rounded-full animate-spin" />
          </div>
        ) : filteredDocs.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20 text-center">
            <FolderOpen className="w-12 h-12 text-gray-300 mb-3" />
            <p className="text-gray-500 font-medium">Aucun document trouvé</p>
            <p className="text-gray-400 text-sm mt-1">Ajoutez votre premier document via le bouton ci-dessus</p>
          </div>
        ) : (
          <div className="space-y-3">
            {filteredDocs.map(doc => {
              const cfg = CATEGORY_CONFIG[doc.category] || CATEGORY_CONFIG['document_federation'];
              const CatIcon = cfg.icon;
              return (
                <div
                  key={doc.id}
                  className={`bg-white rounded-xl border ${doc.doc_status === 'archivé' ? 'border-gray-200 opacity-70' : 'border-gray-200'} hover:border-gray-300 transition-all`}
                >
                  <div className="p-4">
                    <div className="flex items-start gap-4">
                      {/* Category Icon */}
                      <div className={`flex-shrink-0 w-10 h-10 rounded-lg ${cfg.bg} flex items-center justify-center`}>
                        <CatIcon className={`w-5 h-5 ${cfg.color}`} />
                      </div>

                      {/* Content */}
                      <div className="flex-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2 mb-1">
                          <h3 className="text-sm font-semibold text-gray-900 truncate">{doc.title}</h3>
                          <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${cfg.bg} ${cfg.color} border ${cfg.border}`}>
                            {cfg.label}
                          </span>
                          <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${
                            doc.doc_status === 'actif' ? 'bg-green-50 text-green-700 border border-green-200' : 'bg-gray-100 text-gray-500 border border-gray-200'
                          }`}>
                            {doc.doc_status === 'actif' ? 'Actif' : 'Archivé'}
                          </span>
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-blue-50 text-blue-700 border border-blue-200">
                            <ArrowUpCircle className="w-3 h-3" />
                            v{doc.version_number}
                          </span>
                        </div>

                        {doc.description && (
                          <p className="text-xs text-gray-500 mb-2 line-clamp-2">{doc.description}</p>
                        )}

                        <div className="flex flex-wrap items-center gap-3 text-xs text-gray-400">
                          {doc.file_name && (
                            <span className="flex items-center gap-1">
                              <FileText className="w-3 h-3" />
                              {doc.file_name} ({formatBytes(doc.file_size)})
                            </span>
                          )}
                          {doc.issued_date && (
                            <span className="flex items-center gap-1">
                              <Clock className="w-3 h-3" />
                              Émis le {formatDate(doc.issued_date)}
                            </span>
                          )}
                          {doc.expiry_date && (
                            <span className="flex items-center gap-1 text-amber-500">
                              <AlertCircle className="w-3 h-3" />
                              Expire le {formatDate(doc.expiry_date)}
                            </span>
                          )}
                          <span className="flex items-center gap-1">
                            <Clock className="w-3 h-3" />
                            {formatDate(doc.created_at)}
                          </span>
                        </div>

                        {doc.tags?.length > 0 && (
                          <div className="flex flex-wrap gap-1 mt-2">
                            {doc.tags.map(tag => (
                              <span key={tag} className="inline-flex items-center gap-0.5 px-2 py-0.5 bg-gray-100 text-gray-600 rounded text-xs">
                                <Tag className="w-2.5 h-2.5" />
                                {tag}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>

                      {/* Actions */}
                      <div className="flex-shrink-0 flex items-center gap-1">
                        {doc.file_path && (
                          <button
                            onClick={() => handleDownload(doc)}
                            className="p-1.5 text-gray-400 hover:text-primary-600 hover:bg-primary-50 rounded-lg transition-colors"
                            title="Télécharger"
                          >
                            <Download className="w-4 h-4" />
                          </button>
                        )}
                        <button
                          onClick={() => {
                            setSelectedDoc(doc);
                            fetchVersions(doc.id);
                          }}
                          className="p-1.5 text-gray-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
                          title="Historique des versions"
                        >
                          <History className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => {
                            setNewVersionDoc(doc);
                            setShowVersionModal(true);
                          }}
                          className="p-1.5 text-gray-400 hover:text-green-600 hover:bg-green-50 rounded-lg transition-colors"
                          title="Nouvelle version"
                        >
                          <ArrowUpCircle className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => handleArchive(doc)}
                          className="p-1.5 text-gray-400 hover:text-amber-600 hover:bg-amber-50 rounded-lg transition-colors"
                          title={doc.doc_status === 'actif' ? 'Archiver' : 'Restaurer'}
                        >
                          {doc.doc_status === 'actif' ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
                        </button>
                        <button
                          onClick={() => handleDelete(doc)}
                          className="p-1.5 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                          title="Supprimer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* ─── Upload Modal ──────────────────────────────────────────────────────── */}
      {showUploadModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between p-6 border-b border-gray-100">
              <h2 className="text-lg font-semibold text-gray-900">Ajouter un document</h2>
              <button onClick={() => { setShowUploadModal(false); setUploadForm(EMPTY_FORM); }} className="p-1.5 hover:bg-gray-100 rounded-lg">
                <X className="w-5 h-5 text-gray-500" />
              </button>
            </div>
            <div className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">Titre *</label>
                <input
                  type="text"
                  value={uploadForm.title}
                  onChange={e => setUploadForm(f => ({ ...f, title: e.target.value }))}
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
                  placeholder="Titre du document"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">Catégorie *</label>
                <select
                  value={uploadForm.category}
                  onChange={e => setUploadForm(f => ({ ...f, category: e.target.value as DocCategory }))}
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
                >
                  {ALL_CATEGORIES.map(cat => (
                    <option key={cat} value={cat}>{CATEGORY_CONFIG[cat].label}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">Description</label>
                <textarea
                  value={uploadForm.description}
                  onChange={e => setUploadForm(f => ({ ...f, description: e.target.value }))}
                  rows={3}
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500 resize-none"
                  placeholder="Description du document..."
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">Date d'émission</label>
                  <input
                    type="date"
                    value={uploadForm.issued_date}
                    onChange={e => setUploadForm(f => ({ ...f, issued_date: e.target.value }))}
                    className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">Date d'expiration</label>
                  <input
                    type="date"
                    value={uploadForm.expiry_date}
                    onChange={e => setUploadForm(f => ({ ...f, expiry_date: e.target.value }))}
                    className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">Tags (séparés par virgule)</label>
                <input
                  type="text"
                  value={uploadForm.tags}
                  onChange={e => setUploadForm(f => ({ ...f, tags: e.target.value }))}
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
                  placeholder="ex: 2025, kyorugi, national"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">Entité liée</label>
                <input
                  type="text"
                  value={uploadForm.related_entity}
                  onChange={e => setUploadForm(f => ({ ...f, related_entity: e.target.value }))}
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
                  placeholder="ex: guardian_authority (mandat contrôlé)"
                />
              </div>
              <div><label className="block text-xs font-medium text-gray-700 mb-1">UUID de l’entité liée (justificatif de représentation)</label><input className="w-full px-3 py-2 border rounded-lg text-sm" value={uploadForm.related_id} onChange={e=>setUploadForm(f=>({...f,related_id:e.target.value}))}/></div>
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">Fichier (PDF, Word, Excel, Image)</label>
                <div
                  onClick={() => fileInputRef.current?.click()}
                  className="border-2 border-dashed border-gray-200 rounded-lg p-4 text-center cursor-pointer hover:border-primary-400 hover:bg-primary-50 transition-colors"
                >
                  {uploadForm.file ? (
                    <div className="flex items-center justify-center gap-2 text-sm text-primary-600">
                      <FileText className="w-4 h-4" />
                      <span>{uploadForm.file.name}</span>
                      <span className="text-gray-400">({formatBytes(uploadForm.file.size)})</span>
                    </div>
                  ) : (
                    <div className="text-gray-400">
                      <Upload className="w-6 h-6 mx-auto mb-1" />
                      <p className="text-xs">Cliquez pour sélectionner un fichier</p>
                    </div>
                  )}
                </div>
                <input
                  ref={fileInputRef}
                  type="file"
                  className="hidden"
                  accept=".pdf,.doc,.docx,.xls,.xlsx,.jpg,.jpeg,.png,.webp"
                  onChange={e => setUploadForm(f => ({ ...f, file: e.target.files?.[0] || null }))}
                />
              </div>
            </div>
            <div className="flex gap-3 p-6 border-t border-gray-100">
              <button
                onClick={() => { setShowUploadModal(false); setUploadForm(EMPTY_FORM); }}
                className="flex-1 px-4 py-2 border border-gray-200 text-gray-700 rounded-lg text-sm hover:bg-gray-50 transition-colors"
              >
                Annuler
              </button>
              <button
                onClick={handleUpload}
                disabled={uploading}
                className="flex-1 px-4 py-2 bg-primary-600 text-white rounded-lg text-sm font-medium hover:bg-primary-700 disabled:opacity-50 transition-colors flex items-center justify-center gap-2"
              >
                {uploading ? <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" /> : <Upload className="w-4 h-4" />}
                {uploading ? 'Upload...' : 'Ajouter'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ─── Version History Modal ─────────────────────────────────────────────── */}
      {selectedDoc && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg max-h-[80vh] overflow-y-auto">
            <div className="flex items-center justify-between p-6 border-b border-gray-100">
              <div>
                <h2 className="text-lg font-semibold text-gray-900">Historique des versions</h2>
                <p className="text-xs text-gray-500 mt-0.5 truncate max-w-xs">{selectedDoc.title}</p>
              </div>
              <button onClick={() => setSelectedDoc(null)} className="p-1.5 hover:bg-gray-100 rounded-lg">
                <X className="w-5 h-5 text-gray-500" />
              </button>
            </div>
            <div className="p-6">
              {loadingVersions ? (
                <div className="flex justify-center py-8">
                  <div className="w-6 h-6 border-4 border-primary-200 border-t-primary-600 rounded-full animate-spin" />
                </div>
              ) : versions.length === 0 ? (
                <p className="text-center text-gray-400 py-8 text-sm">Aucun historique de version disponible</p>
              ) : (
                <div className="space-y-3">
                  {versions.map((v, idx) => (
                    <div key={v.id} className={`flex items-start gap-3 p-3 rounded-lg ${idx === 0 ? 'bg-blue-50 border border-blue-200' : 'bg-gray-50 border border-gray-200'}`}>
                      <div className={`flex-shrink-0 w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold ${idx === 0 ? 'bg-blue-600 text-white' : 'bg-gray-300 text-gray-700'}`}>
                        v{v.version_number}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-medium text-gray-800">Version {v.version_number}</span>
                          {idx === 0 && <span className="text-xs bg-blue-600 text-white px-2 py-0.5 rounded-full">Actuelle</span>}
                        </div>
                        {v.change_summary && <p className="text-xs text-gray-500 mt-0.5">{v.change_summary}</p>}
                        {v.file_name && (
                          <p className="text-xs text-gray-400 mt-0.5 flex items-center gap-1">
                            <FileText className="w-3 h-3" />
                            {v.file_name} ({formatBytes(v.file_size)})
                          </p>
                        )}
                        <p className="text-xs text-gray-400 mt-0.5 flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          {formatDate(v.created_at)}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ─── New Version Modal ─────────────────────────────────────────────────── */}
      {showVersionModal && newVersionDoc && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md">
            <div className="flex items-center justify-between p-6 border-b border-gray-100">
              <div>
                <h2 className="text-lg font-semibold text-gray-900">Nouvelle version</h2>
                <p className="text-xs text-gray-500 mt-0.5 truncate max-w-xs">{newVersionDoc.title} — v{newVersionDoc.version_number + 1}</p>
              </div>
              <button onClick={() => { setShowVersionModal(false); setNewVersionDoc(null); setNewVersionForm({ file: null, change_summary: '' }); }} className="p-1.5 hover:bg-gray-100 rounded-lg">
                <X className="w-5 h-5 text-gray-500" />
              </button>
            </div>
            <div className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">Résumé des modifications</label>
                <textarea
                  value={newVersionForm.change_summary}
                  onChange={e => setNewVersionForm(f => ({ ...f, change_summary: e.target.value }))}
                  rows={3}
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500 resize-none"
                  placeholder="Décrivez les changements apportés..."
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">Nouveau fichier *</label>
                <div
                  onClick={() => versionFileInputRef.current?.click()}
                  className="border-2 border-dashed border-gray-200 rounded-lg p-4 text-center cursor-pointer hover:border-primary-400 hover:bg-primary-50 transition-colors"
                >
                  {newVersionForm.file ? (
                    <div className="flex items-center justify-center gap-2 text-sm text-primary-600">
                      <FileText className="w-4 h-4" />
                      <span>{newVersionForm.file.name}</span>
                    </div>
                  ) : (
                    <div className="text-gray-400">
                      <Upload className="w-6 h-6 mx-auto mb-1" />
                      <p className="text-xs">Sélectionner le fichier mis à jour</p>
                    </div>
                  )}
                </div>
                <input
                  ref={versionFileInputRef}
                  type="file"
                  className="hidden"
                  accept=".pdf,.doc,.docx,.xls,.xlsx,.jpg,.jpeg,.png,.webp"
                  onChange={e => setNewVersionForm(f => ({ ...f, file: e.target.files?.[0] || null }))}
                />
              </div>
            </div>
            <div className="flex gap-3 p-6 border-t border-gray-100">
              <button
                onClick={() => { setShowVersionModal(false); setNewVersionDoc(null); setNewVersionForm({ file: null, change_summary: '' }); }}
                className="flex-1 px-4 py-2 border border-gray-200 text-gray-700 rounded-lg text-sm hover:bg-gray-50 transition-colors"
              >
                Annuler
              </button>
              <button
                onClick={handleNewVersion}
                disabled={uploadingVersion}
                className="flex-1 px-4 py-2 bg-green-600 text-white rounded-lg text-sm font-medium hover:bg-green-700 disabled:opacity-50 transition-colors flex items-center justify-center gap-2"
              >
                {uploadingVersion ? <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" /> : <ArrowUpCircle className="w-4 h-4" />}
                {uploadingVersion ? 'Publication...' : 'Publier v' + (newVersionDoc.version_number + 1)}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
