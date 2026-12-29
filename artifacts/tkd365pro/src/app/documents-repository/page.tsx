'use client';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { Search, Plus, Trash2, Eye, Download, Archive, ArchiveRestore, FileText, Award, CalendarCheck, Building2, X, Upload, ChevronDown, Calendar, Clock, CheckCircle2, FolderOpen, File } from 'lucide-react';
import Icon from '@/components/ui/AppIcon';


// ─── Types ────────────────────────────────────────────────────────────────────

type DocCategory = 'certificat_athlete' | 'permis_evenement' | 'resultat_competition' | 'document_federation';
type DocStatus = 'actif' | 'archivé';

interface FederationDocument {
  id: string;
  title: string;
  description?: string;
  category: DocCategory;
  doc_status: DocStatus;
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
  created_at: string;
  updated_at: string;
}

interface UploadForm {
  title: string;
  description: string;
  category: DocCategory;
  tags: string;
  related_entity: string;
  issued_date: string;
  expiry_date: string;
  file: File | null;
}

// ─── Config ───────────────────────────────────────────────────────────────────

const categoryConfig: Record<DocCategory, { label: string; icon: React.ElementType; color: string; bg: string; border: string }> = {
  certificat_athlete:    { label: 'Certificat Athlète',     icon: Award,          color: 'text-primary-700',   bg: 'bg-primary-50',   border: 'border-primary-200' },
  permis_evenement:      { label: 'Permis Événement',       icon: CalendarCheck,  color: 'text-blue-700',      bg: 'bg-blue-50',      border: 'border-blue-200' },
  resultat_competition:  { label: 'Résultat Compétition',   icon: CheckCircle2,   color: 'text-secondary-700', bg: 'bg-secondary-50', border: 'border-secondary-200' },
  document_federation:   { label: 'Document Fédération',    icon: Building2,      color: 'text-purple-700',    bg: 'bg-purple-50',    border: 'border-purple-200' },
};

const ALL_CATEGORIES: DocCategory[] = ['certificat_athlete', 'permis_evenement', 'resultat_competition', 'document_federation'];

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

const EMPTY_FORM: UploadForm = {
  title: '', description: '', category: 'document_federation',
  tags: '', related_entity: '', issued_date: '', expiry_date: '', file: null,
};

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function DocumentsRepositoryPage() {
  const supabase = createClient();
  const { user } = useAuth();
  const { toasts, addToast, removeToast } = useToast();

  const [docs, setDocs] = useState<FederationDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filterCategory, setFilterCategory] = useState<DocCategory | 'all'>('all');
  const [filterStatus, setFilterStatus] = useState<DocStatus | 'all'>('all');
  const [showUploadModal, setShowUploadModal] = useState(false);
  const [viewDoc, setViewDoc] = useState<FederationDocument | null>(null);
  const [deleteDoc, setDeleteDoc] = useState<FederationDocument | null>(null);
  const [form, setForm] = useState<UploadForm>(EMPTY_FORM);
  const [uploading, setUploading] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // ─── Fetch ──────────────────────────────────────────────────────────────────

  const fetchDocs = useCallback(async () => {
    setLoading(true);
    try {
      let query = supabase
        .from('federation_documents')
        .select('*')
        .order('created_at', { ascending: false });

      if (filterCategory !== 'all') query = query.eq('category', filterCategory);
      if (filterStatus !== 'all') query = query.eq('doc_status', filterStatus);

      const { data, error } = await query;
      if (error) throw error;
      setDocs(data || []);
    } catch (err: any) {
      addToast('Erreur lors du chargement des documents', 'error');
    } finally {
      setLoading(false);
    }
  }, [filterCategory, filterStatus]);

  useEffect(() => { fetchDocs(); }, [fetchDocs]);

  // ─── Filtered list ──────────────────────────────────────────────────────────

  const filtered = docs.filter((d) => {
    if (!search) return true;
    const q = search.toLowerCase();
    return (
      d.title?.toLowerCase().includes(q) ||
      d.description?.toLowerCase().includes(q) ||
      d.file_name?.toLowerCase().includes(q) ||
      d.related_entity?.toLowerCase().includes(q) ||
      d.tags?.some((t) => t.toLowerCase().includes(q))
    );
  });

  // ─── Stats ──────────────────────────────────────────────────────────────────

  const stats = {
    total: docs.length,
    actif: docs.filter((d) => d.doc_status === 'actif').length,
    archivé: docs.filter((d) => d.doc_status === 'archivé').length,
    byCategory: ALL_CATEGORIES.map((c) => ({ cat: c, count: docs.filter((d) => d.category === c).length })),
  };

  // ─── Upload ─────────────────────────────────────────────────────────────────

  const handleUpload = async () => {
    if (!form.title.trim()) { addToast('Le titre est obligatoire', 'error'); return; }
    if (!user) { addToast('Vous devez être connecté', 'error'); return; }

    setUploading(true);
    try {
      let filePath: string | undefined;
      let fileName: string | undefined;
      let fileSize: number | undefined;
      let fileType: string | undefined;

      if (form.file) {
        const ext = form.file.name.split('.').pop()?.toLowerCase() || '';
        if (!/^[a-z0-9]{1,8}$/.test(ext)) throw Error('Extension de fichier invalide');
        const path = `${user.id}/${crypto.randomUUID()}.${ext}`;
        const { error: storageErr } = await supabase.storage
          .from('federation-documents')
          .upload(path, form.file, { upsert: false });
        if (storageErr) throw storageErr;
        filePath = path;
        fileName = form.file.name;
        fileSize = form.file.size;
        fileType = form.file.type;
      }

      const tagsArr = form.tags ? form.tags.split(',').map((t) => t.trim()).filter(Boolean) : [];

      const { error } = await supabase.from('federation_documents').insert({
        title: form.title.trim(),
        description: form.description.trim() || null,
        category: form.category,
        doc_status: 'actif',
        file_path: filePath || null,
        file_name: fileName || null,
        file_size: fileSize || null,
        file_type: fileType || null,
        tags: tagsArr,
        related_entity: form.related_entity.trim() || null,
        issued_date: form.issued_date || null,
        expiry_date: form.expiry_date || null,
        uploaded_by: user.id,
      });
      if (error) throw error;

      addToast('Document ajouté avec succès', 'success');
      setShowUploadModal(false);
      setForm(EMPTY_FORM);
      fetchDocs();
    } catch (err: any) {
      addToast(err?.message || 'Erreur lors de l\'ajout', 'error');
    } finally {
      setUploading(false);
    }
  };

  // ─── Archive / Restore ──────────────────────────────────────────────────────

  const handleToggleArchive = async (doc: FederationDocument) => {
    const newStatus: DocStatus = doc.doc_status === 'actif' ? 'archivé' : 'actif';
    try {
      const { data, error } = await supabase
        .from('federation_documents')
        .update({ doc_status: newStatus })
        .eq('id', doc.id).select('id');
      if (error || !data?.length) throw Error('Modification non autorisée');
      addToast(newStatus === 'archivé' ? 'Document archivé' : 'Document restauré', 'success');
      fetchDocs();
    } catch {
      addToast('Erreur lors de la mise à jour', 'error');
    }
  };

  // ─── Delete ─────────────────────────────────────────────────────────────────

  const handleDelete = async () => {
    if (!deleteDoc) return;
    setDeleting(true);
    try {
      const { data: removed, error } = await supabase.from('federation_documents').delete().eq('id', deleteDoc.id).select('id');
      if (error || removed?.length !== 1) throw Error('Suppression non autorisée');
      if (deleteDoc.file_path) {
        const { error: cleanup } = await supabase.storage.from('federation-documents').remove([deleteDoc.file_path]);
        if (cleanup) addToast('Métadonnées supprimées ; fichier à réconcilier par un administrateur', 'error');
      }
      addToast('Document supprimé', 'success');
      setDeleteDoc(null);
      fetchDocs();
    } catch {
      addToast('Erreur lors de la suppression', 'error');
    } finally {
      setDeleting(false);
    }
  };

  // ─── Download ───────────────────────────────────────────────────────────────

  const handleDownload = async (doc: FederationDocument) => {
    if (!doc.file_path) { addToast('Aucun fichier attaché', 'error'); return; }
    try {
      const { data, error } = await supabase.storage
        .from('federation-documents')
        .createSignedUrl(doc.file_path, 60);
      if (error) throw error;
      window.open(data.signedUrl, '_blank', 'noopener,noreferrer');
    } catch {
      addToast('Erreur lors du téléchargement', 'error');
    }
  };

  // ─── Render ─────────────────────────────────────────────────────────────────

  return (
    <div className="min-h-screen bg-navy-25">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <main className="max-w-screen-2xl mx-auto px-4 lg:px-8 xl:px-10 2xl:px-16 py-8">
        <a className="block mb-4 text-orange-700 underline" href="/institutional-registry">Registre institutionnel et vérification QR</a>

        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-8">
          <div>
            <h1 className="text-2xl font-800 text-navy-900">Référentiel Documentaire</h1>
            <p className="text-sm text-navy-500 mt-1">Certificats, permis, résultats et documents fédéraux centralisés</p>
          </div>
          <button
            onClick={() => setShowUploadModal(true)}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl gradient-orange text-white text-sm font-600 hover:opacity-90 transition-all active:scale-95 shrink-0"
          >
            <Plus size={16} />
            Ajouter un document
          </button>
        </div>

        {/* Stats */}
        <div className="grid grid-cols-2 lg:grid-cols-6 gap-3 mb-6">
          <div className="col-span-2 lg:col-span-2 bg-white rounded-xl border border-navy-200 p-4 card-shadow-sm">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg gradient-orange flex items-center justify-center shrink-0">
                <FolderOpen size={18} className="text-white" />
              </div>
              <div>
                <p className="text-2xl font-800 text-navy-900">{stats.total}</p>
                <p className="text-xs text-navy-500">Total documents</p>
              </div>
            </div>
          </div>
          <div className="bg-white rounded-xl border border-navy-200 p-4 card-shadow-sm">
            <p className="text-xl font-800 text-green-700">{stats.actif}</p>
            <p className="text-xs text-navy-500">Actifs</p>
          </div>
          <div className="bg-white rounded-xl border border-navy-200 p-4 card-shadow-sm">
            <p className="text-xl font-800 text-navy-500">{stats.archivé}</p>
            <p className="text-xs text-navy-500">Archivés</p>
          </div>
          {stats.byCategory.slice(0, 2).map(({ cat, count }) => {
            const cfg = categoryConfig[cat];
            return (
              <div key={cat} className="bg-white rounded-xl border border-navy-200 p-4 card-shadow-sm">
                <p className={`text-xl font-800 ${cfg.color}`}>{count}</p>
                <p className="text-xs text-navy-500 leading-tight">{cfg.label}</p>
              </div>
            );
          })}
        </div>

        {/* Filters */}
        <div className="bg-white rounded-xl border border-navy-200 p-4 mb-6 card-shadow-sm">
          <div className="flex flex-col md:flex-row gap-3">
            {/* Search */}
            <div className="relative flex-1">
              <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
              <input
                type="text"
                placeholder="Rechercher par titre, description, tags..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full pl-9 pr-4 py-2.5 rounded-lg border border-navy-200 text-sm text-navy-800 placeholder-navy-400 focus:outline-none focus:ring-2 focus:ring-primary-300 focus:border-primary-400 transition-all"
              />
            </div>
            {/* Category filter */}
            <div className="relative">
              <select
                value={filterCategory}
                onChange={(e) => setFilterCategory(e.target.value as DocCategory | 'all')}
                className="appearance-none pl-3 pr-8 py-2.5 rounded-lg border border-navy-200 text-sm text-navy-700 bg-white focus:outline-none focus:ring-2 focus:ring-primary-300 cursor-pointer"
              >
                <option value="all">Toutes catégories</option>
                {ALL_CATEGORIES.map((c) => (
                  <option key={c} value={c}>{categoryConfig[c].label}</option>
                ))}
              </select>
              <ChevronDown size={14} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-navy-400 pointer-events-none" />
            </div>
            {/* Status filter */}
            <div className="relative">
              <select
                value={filterStatus}
                onChange={(e) => setFilterStatus(e.target.value as DocStatus | 'all')}
                className="appearance-none pl-3 pr-8 py-2.5 rounded-lg border border-navy-200 text-sm text-navy-700 bg-white focus:outline-none focus:ring-2 focus:ring-primary-300 cursor-pointer"
              >
                <option value="all">Tous statuts</option>
                <option value="actif">Actifs</option>
                <option value="archivé">Archivés</option>
              </select>
              <ChevronDown size={14} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-navy-400 pointer-events-none" />
            </div>
          </div>
        </div>

        {/* Documents Grid */}
        {loading ? (
          <div className="flex items-center justify-center py-20">
            <div className="w-8 h-8 border-2 border-primary-500 border-t-transparent rounded-full animate-spin" />
          </div>
        ) : filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20 text-center">
            <div className="w-16 h-16 rounded-2xl bg-navy-50 flex items-center justify-center mb-4">
              <FileText size={28} className="text-navy-300" />
            </div>
            <p className="text-navy-600 font-600">Aucun document trouvé</p>
            <p className="text-sm text-navy-400 mt-1">Modifiez vos filtres ou ajoutez un nouveau document</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {filtered.map((doc) => {
              const cfg = categoryConfig[doc.category];
              const CatIcon = cfg.icon;
              const isArchived = doc.doc_status === 'archivé';
              return (
                <div
                  key={doc.id}
                  className={`bg-white rounded-xl border card-shadow-sm transition-all hover:card-shadow-md ${isArchived ? 'border-navy-200 opacity-70' : `${cfg.border}`}`}
                >
                  {/* Card header */}
                  <div className={`flex items-start gap-3 p-4 border-b ${isArchived ? 'border-navy-100' : 'border-navy-100'}`}>
                    <div className={`w-10 h-10 rounded-lg ${cfg.bg} flex items-center justify-center shrink-0`}>
                      <CatIcon size={18} className={cfg.color} />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-700 text-navy-900 leading-tight truncate">{doc.title}</p>
                      <span className={`inline-flex items-center gap-1 mt-1 text-xs font-600 px-2 py-0.5 rounded-full ${cfg.bg} ${cfg.color}`}>
                        {cfg.label}
                      </span>
                    </div>
                    {isArchived && (
                      <span className="shrink-0 text-xs font-600 px-2 py-0.5 rounded-full bg-navy-100 text-navy-500">
                        Archivé
                      </span>
                    )}
                  </div>

                  {/* Card body */}
                  <div className="p-4 space-y-2.5">
                    {doc.description && (
                      <p className="text-xs text-navy-500 line-clamp-2">{doc.description}</p>
                    )}

                    <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-navy-500">
                      {doc.file_name && (
                        <span className="flex items-center gap-1">
                          <File size={12} className="text-navy-400" />
                          <span className="truncate max-w-[120px]">{doc.file_name}</span>
                          <span className="text-navy-400">({formatBytes(doc.file_size)})</span>
                        </span>
                      )}
                      {doc.issued_date && (
                        <span className="flex items-center gap-1">
                          <Calendar size={12} className="text-navy-400" />
                          {formatDate(doc.issued_date)}
                        </span>
                      )}
                      {doc.expiry_date && (
                        <span className="flex items-center gap-1">
                          <Clock size={12} className="text-navy-400" />
                          Exp. {formatDate(doc.expiry_date)}
                        </span>
                      )}
                    </div>

                    {doc.tags?.length > 0 && (
                      <div className="flex flex-wrap gap-1">
                        {doc.tags.slice(0, 4).map((tag) => (
                          <span key={tag} className="text-xs px-2 py-0.5 rounded-full bg-navy-50 text-navy-600 border border-navy-100">
                            {tag}
                          </span>
                        ))}
                        {doc.tags.length > 4 && (
                          <span className="text-xs px-2 py-0.5 rounded-full bg-navy-50 text-navy-400">+{doc.tags.length - 4}</span>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Card actions */}
                  <div className="flex items-center gap-1 px-4 pb-4">
                    <button
                      onClick={() => setViewDoc(doc)}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-600 text-navy-600 hover:bg-navy-50 transition-colors"
                    >
                      <Eye size={13} />
                      Voir
                    </button>
                    {doc.file_path && (
                      <button
                        onClick={() => handleDownload(doc)}
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-600 text-blue-600 hover:bg-blue-50 transition-colors"
                      >
                        <Download size={13} />
                        Télécharger
                      </button>
                    )}
                    <div className="flex-1" />
                    <button
                      onClick={() => handleToggleArchive(doc)}
                      className={`p-1.5 rounded-lg transition-colors ${isArchived ? 'text-green-600 hover:bg-green-50' : 'text-navy-400 hover:bg-navy-50'}`}
                      title={isArchived ? 'Restaurer' : 'Archiver'}
                    >
                      {isArchived ? <ArchiveRestore size={14} /> : <Archive size={14} />}
                    </button>
                    <button
                      onClick={() => setDeleteDoc(doc)}
                      className="p-1.5 rounded-lg text-red-400 hover:bg-red-50 transition-colors"
                      title="Supprimer"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </main>

      {/* ─── Upload Modal ─────────────────────────────────────────────────────── */}
      {showUploadModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-navy-900/50 backdrop-blur-sm animate-fade-in">
          <div className="bg-white rounded-2xl w-full max-w-lg card-shadow-lg max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between p-6 border-b border-navy-100">
              <h2 className="text-lg font-700 text-navy-900">Ajouter un document</h2>
              <button onClick={() => { setShowUploadModal(false); setForm(EMPTY_FORM); }} className="p-2 rounded-lg hover:bg-navy-50 text-navy-400 transition-colors">
                <X size={18} />
              </button>
            </div>
            <div className="p-6 space-y-4">
              {/* Title */}
              <div>
                <label className="block text-xs font-600 text-navy-700 mb-1.5">Titre <span className="text-red-500">*</span></label>
                <input
                  type="text"
                  value={form.title}
                  onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
                  placeholder="Titre du document"
                  className="w-full px-3 py-2.5 rounded-lg border border-navy-200 text-sm text-navy-800 placeholder-navy-400 focus:outline-none focus:ring-2 focus:ring-primary-300 focus:border-primary-400"
                />
              </div>
              {/* Category */}
              <div>
                <label className="block text-xs font-600 text-navy-700 mb-1.5">Catégorie</label>
                <div className="relative">
                  <select
                    value={form.category}
                    onChange={(e) => setForm((f) => ({ ...f, category: e.target.value as DocCategory }))}
                    className="w-full appearance-none pl-3 pr-8 py-2.5 rounded-lg border border-navy-200 text-sm text-navy-700 bg-white focus:outline-none focus:ring-2 focus:ring-primary-300 cursor-pointer"
                  >
                    {ALL_CATEGORIES.map((c) => (
                      <option key={c} value={c}>{categoryConfig[c].label}</option>
                    ))}
                  </select>
                  <ChevronDown size={14} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-navy-400 pointer-events-none" />
                </div>
              </div>
              {/* Description */}
              <div>
                <label className="block text-xs font-600 text-navy-700 mb-1.5">Description</label>
                <textarea
                  value={form.description}
                  onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
                  placeholder="Description optionnelle"
                  rows={2}
                  className="w-full px-3 py-2.5 rounded-lg border border-navy-200 text-sm text-navy-800 placeholder-navy-400 focus:outline-none focus:ring-2 focus:ring-primary-300 focus:border-primary-400 resize-none"
                />
              </div>
              {/* Dates */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-600 text-navy-700 mb-1.5">Date d'émission</label>
                  <input
                    type="date"
                    value={form.issued_date}
                    onChange={(e) => setForm((f) => ({ ...f, issued_date: e.target.value }))}
                    className="w-full px-3 py-2.5 rounded-lg border border-navy-200 text-sm text-navy-700 focus:outline-none focus:ring-2 focus:ring-primary-300"
                  />
                </div>
                <div>
                  <label className="block text-xs font-600 text-navy-700 mb-1.5">Date d'expiration</label>
                  <input
                    type="date"
                    value={form.expiry_date}
                    onChange={(e) => setForm((f) => ({ ...f, expiry_date: e.target.value }))}
                    className="w-full px-3 py-2.5 rounded-lg border border-navy-200 text-sm text-navy-700 focus:outline-none focus:ring-2 focus:ring-primary-300"
                  />
                </div>
              </div>
              {/* Tags */}
              <div>
                <label className="block text-xs font-600 text-navy-700 mb-1.5">Tags (séparés par virgule)</label>
                <input
                  type="text"
                  value={form.tags}
                  onChange={(e) => setForm((f) => ({ ...f, tags: e.target.value }))}
                  placeholder="ex: national, 2025, kyorugi"
                  className="w-full px-3 py-2.5 rounded-lg border border-navy-200 text-sm text-navy-800 placeholder-navy-400 focus:outline-none focus:ring-2 focus:ring-primary-300"
                />
              </div>
              {/* Related entity */}
              <div>
                <label className="block text-xs font-600 text-navy-700 mb-1.5">Entité liée</label>
                <input
                  type="text"
                  value={form.related_entity}
                  onChange={(e) => setForm((f) => ({ ...f, related_entity: e.target.value }))}
                  placeholder="ex: Athlète, Club, Compétition..."
                  className="w-full px-3 py-2.5 rounded-lg border border-navy-200 text-sm text-navy-800 placeholder-navy-400 focus:outline-none focus:ring-2 focus:ring-primary-300"
                />
              </div>
              {/* File upload */}
              <div>
                <label className="block text-xs font-600 text-navy-700 mb-1.5">Fichier (PDF, image, Word, Excel — max 50 MB)</label>
                <div
                  onClick={() => fileInputRef.current?.click()}
                  className="flex flex-col items-center justify-center gap-2 p-4 rounded-lg border-2 border-dashed border-navy-200 hover:border-primary-400 cursor-pointer transition-colors bg-navy-25"
                >
                  <Upload size={20} className="text-navy-400" />
                  {form.file ? (
                    <p className="text-sm text-navy-700 font-600">{form.file.name} ({formatBytes(form.file.size)})</p>
                  ) : (
                    <p className="text-sm text-navy-400">Cliquez pour sélectionner un fichier</p>
                  )}
                </div>
                <input
                  ref={fileInputRef}
                  type="file"
                  className="hidden"
                  accept=".pdf,.jpg,.jpeg,.png,.webp,.doc,.docx,.xls,.xlsx"
                  onChange={(e) => setForm((f) => ({ ...f, file: e.target.files?.[0] || null }))}
                />
              </div>
            </div>
            <div className="flex items-center justify-end gap-3 px-6 pb-6">
              <button
                onClick={() => { setShowUploadModal(false); setForm(EMPTY_FORM); }}
                className="px-4 py-2.5 rounded-xl border border-navy-200 text-sm font-600 text-navy-600 hover:bg-navy-50 transition-colors"
              >
                Annuler
              </button>
              <button
                onClick={handleUpload}
                disabled={uploading}
                className="flex items-center gap-2 px-5 py-2.5 rounded-xl gradient-orange text-white text-sm font-600 hover:opacity-90 transition-all disabled:opacity-60"
              >
                {uploading ? (
                  <><div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />Envoi...</>
                ) : (
                  <><Plus size={15} />Ajouter</>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ─── View Modal ───────────────────────────────────────────────────────── */}
      {viewDoc && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-navy-900/50 backdrop-blur-sm animate-fade-in">
          <div className="bg-white rounded-2xl w-full max-w-lg card-shadow-lg max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between p-6 border-b border-navy-100">
              <div className="flex items-center gap-3">
                {(() => {
                  const cfg = categoryConfig[viewDoc.category];
                  const Icon = cfg.icon;
                  return (
                    <div className={`w-10 h-10 rounded-lg ${cfg.bg} flex items-center justify-center`}>
                      <Icon size={18} className={cfg.color} />
                    </div>
                  );
                })()}
                <div>
                  <h2 className="text-base font-700 text-navy-900 leading-tight">{viewDoc.title}</h2>
                  <span className={`text-xs font-600 ${categoryConfig[viewDoc.category].color}`}>
                    {categoryConfig[viewDoc.category].label}
                  </span>
                </div>
              </div>
              <button onClick={() => setViewDoc(null)} className="p-2 rounded-lg hover:bg-navy-50 text-navy-400 transition-colors">
                <X size={18} />
              </button>
            </div>
            <div className="p-6 space-y-4">
              {viewDoc.description && (
                <div>
                  <p className="text-xs font-600 text-navy-500 uppercase tracking-wide mb-1">Description</p>
                  <p className="text-sm text-navy-700">{viewDoc.description}</p>
                </div>
              )}
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <p className="text-xs font-600 text-navy-500 uppercase tracking-wide mb-1">Statut</p>
                  <span className={`inline-flex items-center gap-1 text-xs font-600 px-2.5 py-1 rounded-full ${viewDoc.doc_status === 'actif' ? 'bg-green-50 text-green-700' : 'bg-navy-100 text-navy-500'}`}>
                    {viewDoc.doc_status === 'actif' ? <CheckCircle2 size={11} /> : <Archive size={11} />}
                    {viewDoc.doc_status === 'actif' ? 'Actif' : 'Archivé'}
                  </span>
                </div>
                {viewDoc.related_entity && (
                  <div>
                    <p className="text-xs font-600 text-navy-500 uppercase tracking-wide mb-1">Entité liée</p>
                    <p className="text-sm text-navy-700">{viewDoc.related_entity}</p>
                  </div>
                )}
                {viewDoc.issued_date && (
                  <div>
                    <p className="text-xs font-600 text-navy-500 uppercase tracking-wide mb-1">Date d'émission</p>
                    <p className="text-sm text-navy-700">{formatDate(viewDoc.issued_date)}</p>
                  </div>
                )}
                {viewDoc.expiry_date && (
                  <div>
                    <p className="text-xs font-600 text-navy-500 uppercase tracking-wide mb-1">Expiration</p>
                    <p className="text-sm text-navy-700">{formatDate(viewDoc.expiry_date)}</p>
                  </div>
                )}
                {viewDoc.file_name && (
                  <div>
                    <p className="text-xs font-600 text-navy-500 uppercase tracking-wide mb-1">Fichier</p>
                    <p className="text-sm text-navy-700">{viewDoc.file_name} ({formatBytes(viewDoc.file_size)})</p>
                  </div>
                )}
                <div>
                  <p className="text-xs font-600 text-navy-500 uppercase tracking-wide mb-1">Ajouté le</p>
                  <p className="text-sm text-navy-700">{formatDate(viewDoc.created_at)}</p>
                </div>
              </div>
              {viewDoc.tags?.length > 0 && (
                <div>
                  <p className="text-xs font-600 text-navy-500 uppercase tracking-wide mb-2">Tags</p>
                  <div className="flex flex-wrap gap-1.5">
                    {viewDoc.tags.map((tag) => (
                      <span key={tag} className="text-xs px-2.5 py-1 rounded-full bg-navy-50 text-navy-600 border border-navy-100">
                        {tag}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
            <div className="flex items-center justify-end gap-3 px-6 pb-6">
              {viewDoc.file_path && (
                <button
                  onClick={() => handleDownload(viewDoc)}
                  className="flex items-center gap-2 px-4 py-2.5 rounded-xl border border-blue-200 text-blue-700 text-sm font-600 hover:bg-blue-50 transition-colors"
                >
                  <Download size={14} />
                  Télécharger
                </button>
              )}
              <button
                onClick={() => setViewDoc(null)}
                className="px-4 py-2.5 rounded-xl border border-navy-200 text-sm font-600 text-navy-600 hover:bg-navy-50 transition-colors"
              >
                Fermer
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ─── Delete Confirm Modal ─────────────────────────────────────────────── */}
      {deleteDoc && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-navy-900/50 backdrop-blur-sm animate-fade-in">
          <div className="bg-white rounded-2xl w-full max-w-sm card-shadow-lg p-6">
            <div className="flex items-center gap-3 mb-4">
              <div className="w-10 h-10 rounded-xl bg-red-50 flex items-center justify-center">
                <Trash2 size={18} className="text-red-600" />
              </div>
              <div>
                <h3 className="text-base font-700 text-navy-900">Supprimer le document</h3>
                <p className="text-xs text-navy-500">Cette action est irréversible</p>
              </div>
            </div>
            <p className="text-sm text-navy-600 mb-6">
              Voulez-vous supprimer <span className="font-700 text-navy-800">«{deleteDoc.title}»</span> ?
              {deleteDoc.file_path && ' Le fichier associé sera également supprimé.'}
            </p>
            <div className="flex items-center gap-3">
              <button
                onClick={() => setDeleteDoc(null)}
                className="flex-1 px-4 py-2.5 rounded-xl border border-navy-200 text-sm font-600 text-navy-600 hover:bg-navy-50 transition-colors"
              >
                Annuler
              </button>
              <button
                onClick={handleDelete}
                disabled={deleting}
                className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-red-600 text-white text-sm font-600 hover:bg-red-700 transition-colors disabled:opacity-60"
              >
                {deleting ? <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" /> : <Trash2 size={14} />}
                Supprimer
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
