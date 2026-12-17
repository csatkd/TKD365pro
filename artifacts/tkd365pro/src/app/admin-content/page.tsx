'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { createClient } from '@/lib/supabase/client';
import { logContentPublished } from '@/lib/auditLogger';
import { getSiteUrl } from '@/lib/siteUrl';
import { FileText, Image, Calendar, Film, Eye, Save, Upload, Plus, Trash2, Globe, Lock, Clock, Edit3, X, Monitor, Smartphone, LayoutGrid, Link2, Building2, Users, Layers, MessageSquare, UserCheck, CheckCircle, Send } from 'lucide-react';

import { useSuperAdminGuard } from '@/hooks/useSuperAdminGuard';

// ─── Types ────────────────────────────────────────────────────────────────────

type ContentSection = 'federation-profile' | 'club-profiles' | 'events' | 'media';
type WorkflowStatus = 'draft' | 'pending' | 'approved' | 'published' | 'scheduled' | 'archived' | 'rejected';
type PreviewDevice = 'desktop' | 'mobile';

interface ContentItem {
  id: string;
  section: ContentSection;
  title: string;
  subtitle?: string;
  body: string;
  image_url?: string;
  image_alt?: string;
  tags: string[];
  workflow_status: WorkflowStatus;
  reviewer_id?: string | null;
  reviewer_name?: string | null;
  reviewed_at?: string | null;
  review_note?: string | null;
  scheduled_at?: string | null;
  published_at?: string | null;
  author_id?: string | null;
  author_name: string;
  views: number;
  updated_at: string;
  created_at: string;
}

interface ContentComment {
  id: string;
  content_item_id: string;
  author_name: string;
  author_role: string;
  body: string;
  comment_type: 'comment' | 'review' | 'approval' | 'rejection' | 'system';
  created_at: string;
}

interface MediaAsset {
  id: string;
  name: string;
  type: 'image' | 'video' | 'document';
  url: string;
  size: string;
  uploaded_at: string;
  used_in: string[];
}

// ─── Constants ────────────────────────────────────────────────────────────────

const SECTIONS: {value: ContentSection;label: string;icon: React.ReactNode;color: string;}[] = [
{ value: 'federation-profile', label: 'Profil Fédération', icon: <Building2 size={15} />, color: 'bg-primary-100 text-primary-700 border-primary-200' },
{ value: 'club-profiles', label: 'Profils Clubs', icon: <Users size={15} />, color: 'bg-blue-100 text-blue-700 border-blue-200' },
{ value: 'events', label: 'Événements', icon: <Calendar size={15} />, color: 'bg-amber-100 text-amber-700 border-amber-200' },
{ value: 'media', label: 'Médias & Galerie', icon: <Film size={15} />, color: 'bg-purple-100 text-purple-700 border-purple-200' }];


const WORKFLOW_CONFIG: Record<WorkflowStatus, {label: string;color: string;icon: React.ReactNode;description: string;}> = {
  draft: { label: 'Brouillon', color: 'bg-gray-100 text-gray-600 border-gray-200', icon: <Edit3 size={11} />, description: 'En cours de rédaction' },
  pending: { label: 'En attente', color: 'bg-amber-100 text-amber-700 border-amber-200', icon: <Clock size={11} />, description: 'Soumis pour révision' },
  approved: { label: 'Approuvé', color: 'bg-teal-100 text-teal-700 border-teal-200', icon: <CheckCircle size={11} />, description: 'Approuvé, prêt à publier' },
  published: { label: 'Publié', color: 'bg-green-100 text-green-700 border-green-200', icon: <Globe size={11} />, description: 'Visible publiquement' },
  scheduled: { label: 'Planifié', color: 'bg-blue-100 text-blue-700 border-blue-200', icon: <Calendar size={11} />, description: 'Publication programmée' },
  archived: { label: 'Archivé', color: 'bg-red-100 text-red-600 border-red-200', icon: <Lock size={11} />, description: 'Archivé' },
  rejected: { label: 'Rejeté', color: 'bg-rose-100 text-rose-700 border-rose-200', icon: <X size={11} />, description: 'Rejeté par le réviseur' }
};

// ─── Live Preview ─────────────────────────────────────────────────────────────

function LivePreview({ content, device }: {content: ContentItem;device: PreviewDevice;}) {
  const isMobile = device === 'mobile';
  return (
    <div className={`mx-auto bg-white rounded-2xl border-2 border-gray-200 overflow-hidden shadow-xl transition-all duration-300 ${isMobile ? 'max-w-[375px]' : 'max-w-full'}`}>
      <div className="bg-gray-100 border-b border-gray-200 px-3 py-2 flex items-center gap-2">
        <div className="flex gap-1.5">
          <div className="w-3 h-3 rounded-full bg-red-400" />
          <div className="w-3 h-3 rounded-full bg-yellow-400" />
          <div className="w-3 h-3 rounded-full bg-green-400" />
        </div>
        <div className="flex-1 bg-white rounded-md px-3 py-1 text-xs text-gray-400 border border-gray-200 truncate">
          {getSiteUrl('/federation-profile').replace(/^https?:\/\//, '')}
        </div>
      </div>
      <div className={`p-4 ${isMobile ? 'text-sm' : ''}`}>
        {content.image_url &&
        <div className="relative rounded-xl overflow-hidden mb-4" style={{ height: isMobile ? '160px' : '220px' }}>
            <img src={content.image_url} alt={content.image_alt || content.title} className="w-full h-full object-cover" />
            <div className="absolute inset-0 bg-gradient-to-t from-black/40 to-transparent" />
          </div>
        }
        <div className="space-y-2">
          <h2 className={`font-bold text-gray-900 leading-tight ${isMobile ? 'text-base' : 'text-xl'}`}>{content.title}</h2>
          {content.subtitle && <p className={`text-primary-600 font-medium ${isMobile ? 'text-xs' : 'text-sm'}`}>{content.subtitle}</p>}
          <p className={`text-gray-600 leading-relaxed ${isMobile ? 'text-xs' : 'text-sm'}`}>{content.body}</p>
        </div>
      </div>
    </div>);

}

// ─── Comments Panel ───────────────────────────────────────────────────────────

function CommentsPanel({ itemId, onClose }: {itemId: string;onClose: () => void;}) {
  const [comments, setComments] = useState<ContentComment[]>([]);
  const [loading, setLoading] = useState(true);
  const [newComment, setNewComment] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const fetchComments = useCallback(async () => {
    const supabase = createClient();
    const { data } = await supabase.
    from('content_comments').
    select('*').
    eq('content_item_id', itemId).
    order('created_at', { ascending: true });
    setComments((data || []) as ContentComment[]);
    setLoading(false);
  }, [itemId]);

  useEffect(() => {fetchComments();}, [fetchComments]);

  async function submitComment() {
    if (!newComment.trim()) return;
    setSubmitting(true);
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    await supabase.from('content_comments').insert({
      content_item_id: itemId,
      author_id: user?.id ?? null,
      author_name: user?.email?.split('@')[0] || 'Admin',
      author_role: 'Admin',
      body: newComment.trim(),
      comment_type: 'comment'
    });
    setNewComment('');
    setSubmitting(false);
    fetchComments();
  }

  const commentTypeColor: Record<string, string> = {
    comment: 'bg-gray-100 text-gray-700',
    review: 'bg-blue-100 text-blue-700',
    approval: 'bg-green-100 text-green-700',
    rejection: 'bg-red-100 text-red-700',
    system: 'bg-amber-100 text-amber-700'
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div className="absolute inset-0 bg-black/30 backdrop-blur-sm" onClick={onClose} />
      <div className="relative w-full max-w-md bg-white h-full shadow-2xl flex flex-col">
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-200 bg-gray-50">
          <div className="flex items-center gap-2">
            <MessageSquare size={16} className="text-primary-600" />
            <p className="text-sm font-bold text-gray-900">Commentaires & Révision</p>
          </div>
          <button onClick={onClose} className="w-8 h-8 rounded-lg bg-white border border-gray-200 flex items-center justify-center hover:bg-gray-100 transition-colors">
            <X size={15} className="text-gray-500" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {loading ?
          <div className="text-center py-8 text-sm text-gray-400">Chargement…</div> :
          comments.length === 0 ?
          <div className="text-center py-8">
              <MessageSquare size={32} className="text-gray-300 mx-auto mb-2" />
              <p className="text-sm text-gray-400">Aucun commentaire pour l'instant</p>
            </div> :

          comments.map((c) =>
          <div key={c.id} className="bg-white rounded-xl border border-gray-200 p-3">
                <div className="flex items-center justify-between mb-1.5">
                  <div className="flex items-center gap-2">
                    <div className="w-6 h-6 rounded-full bg-primary-100 flex items-center justify-center text-primary-700 text-[10px] font-bold">
                      {c.author_name.charAt(0).toUpperCase()}
                    </div>
                    <span className="text-xs font-semibold text-gray-800">{c.author_name}</span>
                    <span className="text-[10px] text-gray-400">{c.author_role}</span>
                  </div>
                  <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-medium ${commentTypeColor[c.comment_type] || 'bg-gray-100 text-gray-600'}`}>
                    {c.comment_type}
                  </span>
                </div>
                <p className="text-xs text-gray-700 leading-relaxed">{c.body}</p>
                <p className="text-[10px] text-gray-400 mt-1.5">{new Date(c.created_at).toLocaleString('fr-FR')}</p>
              </div>
          )
          }
        </div>

        <div className="p-4 border-t border-gray-100">
          <div className="flex gap-2">
            <textarea
              value={newComment}
              onChange={(e) => setNewComment(e.target.value)}
              placeholder="Ajouter un commentaire…"
              rows={2}
              className="flex-1 px-3 py-2 rounded-xl border border-gray-200 text-sm focus:ring-2 focus:ring-primary-500 focus:border-primary-500 resize-none" />
            
            <button
              onClick={submitComment}
              disabled={submitting || !newComment.trim()}
              className="px-3 py-2 rounded-xl bg-primary-600 text-white hover:bg-primary-700 disabled:opacity-50 transition-colors">
              
              <Send size={14} />
            </button>
          </div>
        </div>
      </div>
    </div>);

}

// ─── Content Editor Modal ─────────────────────────────────────────────────────

function ContentEditorModal({
  content,
  onClose,
  onSave




}: {content: ContentItem | null;onClose: () => void;onSave: (data: Partial<ContentItem>) => void;}) {
  const [form, setForm] = useState<Partial<ContentItem>>(
    content || {
      section: 'federation-profile',
      title: '',
      subtitle: '',
      body: '',
      image_url: '',
      image_alt: '',
      tags: [],
      workflow_status: 'draft'
    }
  );
  const [previewDevice, setPreviewDevice] = useState<PreviewDevice>('desktop');
  const [showPreview, setShowPreview] = useState(false);
  const [tagInput, setTagInput] = useState('');

  function addTag() {
    const t = tagInput.trim().toLowerCase();
    if (t && !form.tags?.includes(t)) setForm((f) => ({ ...f, tags: [...(f.tags || []), t] }));
    setTagInput('');
  }

  function removeTag(tag: string) {
    setForm((f) => ({ ...f, tags: (f.tags || []).filter((t) => t !== tag) }));
  }

  const previewData: ContentItem = {
    id: content?.id || 'preview',
    section: form.section as ContentSection || 'federation-profile',
    title: form.title || 'Titre du contenu',
    subtitle: form.subtitle,
    body: form.body || 'Corps du contenu…',
    image_url: form.image_url,
    image_alt: form.image_alt,
    tags: form.tags || [],
    workflow_status: form.workflow_status as WorkflowStatus || 'draft',
    author_name: 'Admin',
    views: content?.views || 0,
    updated_at: new Date().toISOString(),
    created_at: new Date().toISOString()
  };

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/50 backdrop-blur-sm overflow-y-auto py-6 px-4">
      <div className="w-full max-w-5xl bg-white rounded-2xl shadow-2xl border border-gray-200 overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100 bg-gradient-to-r from-primary-50 to-blue-50">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-primary-600 to-blue-600 flex items-center justify-center shadow">
              <Edit3 size={17} className="text-white" />
            </div>
            <div>
              <h2 className="text-base font-bold text-gray-900">{content ? 'Modifier le contenu' : 'Nouveau contenu'}</h2>
              <p className="text-xs text-gray-500">Éditeur avec aperçu en temps réel</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setShowPreview(!showPreview)}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-all ${showPreview ? 'bg-primary-600 text-white border-primary-600' : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'}`}>
              
              <Eye size={13} /> Aperçu {showPreview ? 'activé' : 'désactivé'}
            </button>
            <button onClick={onClose} className="p-2 rounded-lg hover:bg-gray-100 text-gray-500 transition-colors">
              <X size={18} />
            </button>
          </div>
        </div>

        <div className={`grid ${showPreview ? 'grid-cols-1 lg:grid-cols-2' : 'grid-cols-1'} divide-x divide-gray-100`}>
          <div className="p-6 space-y-4 overflow-y-auto max-h-[70vh]">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">Section *</label>
                <select value={form.section} onChange={(e) => setForm((f) => ({ ...f, section: e.target.value as ContentSection }))} className="w-full px-3 py-2 rounded-lg border border-gray-200 text-sm focus:ring-2 focus:ring-primary-500 bg-white">
                  {SECTIONS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">Statut workflow</label>
                <select value={form.workflow_status} onChange={(e) => setForm((f) => ({ ...f, workflow_status: e.target.value as WorkflowStatus }))} className="w-full px-3 py-2 rounded-lg border border-gray-200 text-sm focus:ring-2 focus:ring-primary-500 bg-white">
                  {(Object.keys(WORKFLOW_CONFIG) as WorkflowStatus[]).map((k) =>
                  <option key={k} value={k}>{WORKFLOW_CONFIG[k].label}</option>
                  )}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">Titre *</label>
              <input type="text" value={form.title || ''} onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))} placeholder="Titre du contenu..." className="w-full px-3 py-2 rounded-lg border border-gray-200 text-sm focus:ring-2 focus:ring-primary-500" />
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">Sous-titre</label>
              <input type="text" value={form.subtitle || ''} onChange={(e) => setForm((f) => ({ ...f, subtitle: e.target.value }))} placeholder="Sous-titre optionnel..." className="w-full px-3 py-2 rounded-lg border border-gray-200 text-sm focus:ring-2 focus:ring-primary-500" />
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">Corps du texte *</label>
              <textarea value={form.body || ''} onChange={(e) => setForm((f) => ({ ...f, body: e.target.value }))} rows={6} placeholder="Rédigez votre contenu ici..." className="w-full px-3 py-2 rounded-lg border border-gray-200 text-sm focus:ring-2 focus:ring-primary-500 resize-none" />
              <p className="text-[10px] text-gray-400 mt-1">{(form.body || '').length} caractères</p>
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">URL de l'image</label>
              <div className="flex gap-2">
                <input type="text" value={form.image_url || ''} onChange={(e) => setForm((f) => ({ ...f, image_url: e.target.value }))} placeholder="https://..." className="flex-1 px-3 py-2 rounded-lg border border-gray-200 text-sm focus:ring-2 focus:ring-primary-500" />
                <button className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-gray-200 text-xs font-medium text-gray-600 hover:bg-gray-50 transition-all whitespace-nowrap">
                  <Upload size={13} /> Importer
                </button>
              </div>
              {form.image_url &&
              <input type="text" value={form.image_alt || ''} onChange={(e) => setForm((f) => ({ ...f, image_alt: e.target.value }))} placeholder="Texte alternatif de l'image..." className="w-full mt-2 px-3 py-1.5 rounded-lg border border-gray-200 text-xs focus:ring-1 focus:ring-primary-400" />
              }
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">Tags</label>
              <div className="flex gap-2 mb-2">
                <input type="text" value={tagInput} onChange={(e) => setTagInput(e.target.value)} onKeyDown={(e) => {if (e.key === 'Enter') {e.preventDefault();addTag();}}} placeholder="Ajouter un tag..." className="flex-1 px-3 py-1.5 rounded-lg border border-gray-200 text-xs focus:ring-1 focus:ring-primary-400" />
                <button onClick={addTag} className="px-3 py-1.5 rounded-lg bg-primary-600 text-white text-xs font-medium hover:bg-primary-700 transition-all"><Plus size={13} /></button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {(form.tags || []).map((tag) =>
                <span key={tag} className="flex items-center gap-1 px-2 py-0.5 rounded-full bg-primary-100 text-primary-700 text-xs font-medium border border-primary-200">
                    #{tag}
                    <button onClick={() => removeTag(tag)} className="hover:text-red-500 transition-colors"><X size={10} /></button>
                  </span>
                )}
              </div>
            </div>

            {/* Reviewer assignment */}
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">Réviseur assigné</label>
              <input type="text" value={form.reviewer_name || ''} onChange={(e) => setForm((f) => ({ ...f, reviewer_name: e.target.value }))} placeholder="Nom du réviseur..." className="w-full px-3 py-2 rounded-lg border border-gray-200 text-sm focus:ring-2 focus:ring-primary-500" />
            </div>

            {/* Review note */}
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">Note de révision</label>
              <textarea value={form.review_note || ''} onChange={(e) => setForm((f) => ({ ...f, review_note: e.target.value }))} rows={2} placeholder="Instructions pour le réviseur..." className="w-full px-3 py-2 rounded-lg border border-gray-200 text-sm focus:ring-2 focus:ring-primary-500 resize-none" />
            </div>

            {form.workflow_status === 'scheduled' &&
            <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">Date de publication planifiée</label>
                <input type="datetime-local" value={form.scheduled_at || ''} onChange={(e) => setForm((f) => ({ ...f, scheduled_at: e.target.value }))} className="w-full px-3 py-2 rounded-lg border border-gray-200 text-sm focus:ring-2 focus:ring-primary-500" />
              </div>
            }
          </div>

          {showPreview &&
          <div className="p-6 bg-gray-50 overflow-y-auto max-h-[70vh]">
              <div className="flex items-center justify-between mb-4">
                <p className="text-sm font-semibold text-gray-700">Aperçu en direct</p>
                <div className="flex items-center gap-1 bg-white rounded-lg border border-gray-200 p-0.5">
                  {(['desktop', 'mobile'] as PreviewDevice[]).map((d) =>
                <button key={d} onClick={() => setPreviewDevice(d)} className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium transition-all ${previewDevice === d ? 'bg-primary-600 text-white shadow-sm' : 'text-gray-500 hover:text-gray-700'}`}>
                      {d === 'desktop' ? <Monitor size={12} /> : <Smartphone size={12} />}
                      {d === 'desktop' ? 'Bureau' : 'Mobile'}
                    </button>
                )}
                </div>
              </div>
              <LivePreview content={previewData} device={previewDevice} />
            </div>
          }
        </div>

        <div className="flex items-center justify-between px-6 py-4 border-t border-gray-100 bg-gray-50">
          <button onClick={onClose} className="px-4 py-2 rounded-lg border border-gray-200 text-sm font-medium text-gray-600 hover:bg-gray-100 transition-all">Annuler</button>
          <div className="flex items-center gap-2">
            <button onClick={() => onSave({ ...form, workflow_status: 'draft' })} className="flex items-center gap-1.5 px-4 py-2 rounded-lg border border-gray-200 text-sm font-medium text-gray-700 bg-white hover:bg-gray-50 transition-all">
              <Save size={14} /> Enregistrer brouillon
            </button>
            <button onClick={() => onSave({ ...form, workflow_status: 'pending' })} className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-amber-500 text-white text-sm font-bold hover:bg-amber-600 transition-all shadow-sm">
              <Send size={14} /> Soumettre pour révision
            </button>
            <button onClick={() => onSave({ ...form, workflow_status: 'published' })} className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-gradient-to-r from-primary-600 to-blue-600 text-white text-sm font-bold hover:from-primary-700 hover:to-blue-700 transition-all shadow-sm">
              <Globe size={14} /> Publier
            </button>
          </div>
        </div>
      </div>
    </div>);

}

// ─── Media Library ────────────────────────────────────────────────────────────

const MEDIA_BUCKET = 'federation-documents';
const MEDIA_FOLDER = 'media-library';
const MEDIA_PAGE_SIZE = 100;

function formatMediaSize(bytes?: number): string {
  if (typeof bytes !== 'number' || !Number.isFinite(bytes)) return '—';
  if (bytes < 1024) return `${bytes} o`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} Ko`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} Mo`;
}

function MediaLibrary({
  onSuccess,
  onError
}: {
  onSuccess: (message: string) => void;
  onError: (message: string) => void;
}) {
  const supabase = React.useMemo(() => createClient(), []);
  const fileInputRef = React.useRef<HTMLInputElement>(null);
  const [assets, setAssets] = useState<MediaAsset[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [previewAsset, setPreviewAsset] = useState<MediaAsset | null>(null);
  const [filter, setFilter] = useState<'all' | 'image' | 'video' | 'document'>('all');
  const [search, setSearch] = useState('');

  const loadAssets = useCallback(async () => {
    setLoading(true);
    setLoadError(null);

    try {
      const files: Array<{ name: string; metadata?: Record<string, unknown> | null; created_at?: string | null; updated_at?: string | null }> = [];
      let offset = 0;

      while (true) {
        const { data, error } = await supabase.storage
          .from(MEDIA_BUCKET)
          .list(MEDIA_FOLDER, {
            limit: MEDIA_PAGE_SIZE,
            offset,
            sortBy: { column: 'created_at', order: 'desc' }
          });
        if (error) throw error;

        const storageEntries = data || [];
        const page = storageEntries.filter((entry) => entry.id);
        files.push(...page);
        if (storageEntries.length < MEDIA_PAGE_SIZE) break;
        offset += MEDIA_PAGE_SIZE;
      }

      const loadedAssets = await Promise.all(files.map(async (file) => {
        const path = `${MEDIA_FOLDER}/${file.name}`;
        const { data, error } = await supabase.storage
          .from(MEDIA_BUCKET)
          .createSignedUrl(path, 3600);
        if (error) throw error;

        const mimeType = typeof file.metadata?.mimetype === 'string' ? file.metadata.mimetype : '';
        const type: MediaAsset['type'] = mimeType.startsWith('image/')
          ? 'image'
          : mimeType.startsWith('video/')
            ? 'video'
            : 'document';

        return {
          id: path,
          name: file.name,
          type,
          url: data.signedUrl,
          size: formatMediaSize(typeof file.metadata?.size === 'number' ? file.metadata.size : undefined),
          uploaded_at: file.updated_at || file.created_at || '',
          used_in: []
        };
      }));
      setAssets(loadedAssets);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Erreur inconnue lors du chargement des médias.';
      setAssets([]);
      setLoadError(message);
    } finally {
      setLoading(false);
    }
  }, [supabase]);

  useEffect(() => {
    loadAssets();
  }, [loadAssets]);

  async function handleUpload(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    setUploading(true);
    try {
      const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_') || 'media-file';
      const path = `${MEDIA_FOLDER}/${Date.now()}-${crypto.randomUUID()}-${safeName}`;
      const { error } = await supabase.storage
        .from(MEDIA_BUCKET)
        .upload(path, file, {
          upsert: false,
          contentType: file.type || 'application/octet-stream',
          cacheControl: '3600'
        });
      if (error) throw error;

      await loadAssets();
      onSuccess('Fichier ajouté à la médiathèque.');
    } catch (error) {
      const message = error instanceof Error ? error.message : "Erreur lors de l'importation du fichier.";
      onError(message);
    } finally {
      setUploading(false);
    }
  }

  async function handleDelete(asset: MediaAsset) {
    if (!window.confirm(`Supprimer définitivement « ${asset.name} » de la médiathèque ?`)) return;

    setDeletingId(asset.id);
    try {
      const { error } = await supabase.storage.from(MEDIA_BUCKET).remove([asset.id]);
      if (error) throw error;
      setAssets((current) => current.filter((item) => item.id !== asset.id));
      if (previewAsset?.id === asset.id) setPreviewAsset(null);
      onSuccess('Fichier supprimé de la médiathèque.');
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Erreur lors de la suppression du fichier.';
      onError(message);
    } finally {
      setDeletingId(null);
    }
  }

  const filtered = assets.filter((a) => {
    const matchType = filter === 'all' || a.type === filter;
    const matchSearch = a.name.toLowerCase().includes(search.toLowerCase());
    return matchType && matchSearch;
  });

  const typeIcon = (type: string) => {
    if (type === 'image') return <Image size={14} className="text-blue-500" />;
    if (type === 'video') return <Film size={14} className="text-purple-500" />;
    return <FileText size={14} className="text-amber-500" />;
  };

  return (
    <div className="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden">
      <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100 bg-gradient-to-r from-purple-50 to-pink-50">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-purple-600 to-pink-600 flex items-center justify-center shadow">
            <Layers size={17} className="text-white" />
          </div>
          <div>
            <h2 className="text-base font-bold text-gray-900">Médiathèque</h2>
            <p className="text-xs text-gray-500">{loading ? 'Chargement des fichiers…' : `${assets.length} fichier(s) disponible(s)`}</p>
          </div>
        </div>
        <input
          ref={fileInputRef}
          type="file"
          className="hidden"
          onChange={handleUpload}
          aria-label="Choisir un fichier à importer"
        />
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          disabled={uploading}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-purple-600 text-white text-xs font-bold hover:bg-purple-700 disabled:opacity-50 transition-all shadow-sm"
        >
          <Upload size={13} /> {uploading ? 'Importation…' : 'Importer'}
        </button>
      </div>
      <div className="p-4">
        <div className="flex items-center gap-2 mb-4">
          <input type="text" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Rechercher un fichier..." className="flex-1 px-3 py-1.5 rounded-lg border border-gray-200 text-xs focus:ring-1 focus:ring-purple-400" />
          <div className="flex items-center gap-1 bg-gray-100 rounded-lg p-0.5">
            {(['all', 'image', 'video', 'document'] as const).map((t) =>
            <button key={t} onClick={() => setFilter(t)} className={`px-2.5 py-1 rounded-md text-xs font-medium transition-all ${filter === t ? 'bg-white text-gray-800 shadow-sm' : 'text-gray-500 hover:text-gray-700'}`}>
                {t === 'all' ? 'Tout' : t === 'image' ? 'Images' : t === 'video' ? 'Vidéos' : 'Docs'}
              </button>
            )}
          </div>
        </div>
        {loadError && (
          <div role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
            <p className="font-semibold">Impossible de charger la médiathèque.</p>
            <p className="mt-1 text-xs">{loadError}</p>
            <button
              type="button"
              onClick={loadAssets}
              className="mt-3 rounded-lg border border-red-300 bg-white px-3 py-1.5 text-xs font-semibold hover:bg-red-100"
            >
              Réessayer
            </button>
          </div>
        )}
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3">
          {loading && !loadError && (
            <p className="col-span-full py-8 text-center text-sm text-gray-500">Chargement des fichiers…</p>
          )}
          {!loading && !loadError && filtered.length === 0 && (
            <p className="col-span-full py-8 text-center text-sm text-gray-500">Aucun média disponible.</p>
          )}
          {!loadError && filtered.map((asset) =>
          <div key={asset.id} className="group relative bg-gray-50 rounded-xl border border-gray-200 overflow-hidden hover:border-purple-300 hover:shadow-md transition-all">
              {asset.type === 'image' ?
            <div className="aspect-square overflow-hidden">
                  <img src={asset.url} alt={asset.name} className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300" />
                </div> :

            <div className="aspect-square flex items-center justify-center bg-gradient-to-br from-gray-100 to-gray-200">
                  <div className="text-center">{typeIcon(asset.type)}<p className="text-[9px] text-gray-500 mt-1 uppercase font-bold">{asset.type}</p></div>
                </div>
            }
              <div className="p-2">
                <p className="text-[10px] font-semibold text-gray-700 truncate">{asset.name}</p>
                <p className="text-[9px] text-gray-400">{asset.size}</p>
                {asset.used_in.length > 0 &&
              <p className="text-[9px] text-purple-600 mt-0.5 flex items-center gap-0.5"><Link2 size={8} /> {asset.used_in.length} utilisation(s)</p>
              }
              </div>
              <div className="absolute inset-0 bg-black/0 group-hover:bg-black/10 transition-all flex items-center justify-center opacity-0 group-hover:opacity-100">
                <div className="flex gap-1">
                  <button
                    type="button"
                    onClick={() => setPreviewAsset(asset)}
                    aria-label={`Aperçu de ${asset.name}`}
                    className="p-1.5 rounded-lg bg-white/90 text-gray-700 hover:bg-white shadow-sm transition-all"
                  ><Eye size={12} /></button>
                  <button
                    type="button"
                    onClick={() => handleDelete(asset)}
                    disabled={deletingId === asset.id}
                    aria-label={`Supprimer ${asset.name}`}
                    className="p-1.5 rounded-lg bg-white/90 text-red-500 hover:bg-white disabled:opacity-50 shadow-sm transition-all"
                  ><Trash2 size={12} /></button>
                </div>
              </div>
            </div>
          )}
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={uploading}
            className="aspect-square rounded-xl border-2 border-dashed border-gray-300 flex flex-col items-center justify-center gap-2 cursor-pointer hover:border-purple-400 hover:bg-purple-50 disabled:opacity-50 transition-all"
          >
            <Upload size={20} className="text-gray-400" />
            <p className="text-[10px] text-gray-400 font-medium text-center">Importer<br />un fichier</p>
          </button>
        </div>
      </div>
      {previewAsset && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/70 p-4" role="dialog" aria-modal="true" aria-label={`Aperçu de ${previewAsset.name}`}>
          <div className="w-full max-w-4xl overflow-hidden rounded-2xl bg-white shadow-2xl">
            <div className="flex items-center justify-between gap-3 border-b border-gray-200 px-4 py-3">
              <p className="truncate text-sm font-semibold text-gray-900">{previewAsset.name}</p>
              <button type="button" onClick={() => setPreviewAsset(null)} aria-label="Fermer l’aperçu" className="rounded-lg p-2 text-gray-500 hover:bg-gray-100">
                <X size={17} />
              </button>
            </div>
            <div className="flex max-h-[75vh] min-h-48 items-center justify-center overflow-auto bg-gray-100 p-3">
              {previewAsset.type === 'image' ? (
                <img src={previewAsset.url} alt={previewAsset.name} className="max-h-[70vh] max-w-full object-contain" />
              ) : previewAsset.type === 'video' ? (
                <video src={previewAsset.url} controls className="max-h-[70vh] max-w-full" />
              ) : (
                <iframe src={previewAsset.url} title={previewAsset.name} className="h-[70vh] w-full bg-white" />
              )}
            </div>
            <div className="flex justify-end border-t border-gray-200 px-4 py-3">
              <a href={previewAsset.url} target="_blank" rel="noreferrer" className="rounded-lg bg-purple-600 px-3 py-2 text-xs font-semibold text-white hover:bg-purple-700">
                Ouvrir le fichier
              </a>
            </div>
          </div>
        </div>
      )}
    </div>);

}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function AdminContentPage() {
  const { isAuthorized, isLoading: guardLoading } = useSuperAdminGuard();
  const { toasts, removeToast, success: toastSuccess, error: toastError } = useToast();

  const [items, setItems] = useState<ContentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeSection, setActiveSection] = useState<ContentSection | 'all'>('all');
  const [activeTab, setActiveTab] = useState<'content' | 'media'>('content');
  const [editingContent, setEditingContent] = useState<ContentItem | null | undefined>(undefined);
  const [previewContent, setPreviewContent] = useState<ContentItem | null>(null);
  const [previewDevice, setPreviewDevice] = useState<PreviewDevice>('desktop');
  const [statusFilter, setStatusFilter] = useState<WorkflowStatus | 'all'>('all');
  const [search, setSearch] = useState('');
  const [commentsItemId, setCommentsItemId] = useState<string | null>(null);

  const fetchItems = useCallback(async () => {
    setLoading(true);
    const supabase = createClient();
    const { data, error } = await supabase.
    from('content_items').
    select('*').
    order('created_at', { ascending: false });

    if (error) {
      toastError('Erreur de chargement: ' + error.message);
    } else {
      setItems((data || []) as ContentItem[]);
    }
    setLoading(false);
  }, []);

  useEffect(() => {fetchItems();}, [fetchItems]);

  const filteredContent = items.filter((c) => {
    const matchSection = activeSection === 'all' || c.section === activeSection;
    const matchStatus = statusFilter === 'all' || c.workflow_status === statusFilter;
    const matchSearch = !search || c.title.toLowerCase().includes(search.toLowerCase()) || c.body.toLowerCase().includes(search.toLowerCase());
    return matchSection && matchStatus && matchSearch;
  });

  async function handleSave(data: Partial<ContentItem>) {
    if (!data.title?.trim()) {toastError('Le titre est requis');return;}

    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();

    if (editingContent?.id) {
      const { error } = await supabase.
      from('content_items').
      update({
        section: data.section,
        title: data.title,
        subtitle: data.subtitle || null,
        body: data.body,
        image_url: data.image_url || null,
        image_alt: data.image_alt || null,
        tags: data.tags || [],
        workflow_status: data.workflow_status,
        reviewer_name: data.reviewer_name || null,
        review_note: data.review_note || null,
        scheduled_at: data.scheduled_at || null,
        ...(data.workflow_status === 'published' && !editingContent.published_at ? { published_at: new Date().toISOString() } : {})
      }).
      eq('id', editingContent.id);

      if (error) {toastError('Erreur: ' + error.message);return;}

      // Log content_published event
      if (data.workflow_status === 'published') {
        logContentPublished(
          { name: user?.email?.split('@')[0] || 'Admin', email: user?.email || '', role: 'Admin Contenu' },
          `Contenu: ${data.title}`,
          `Publication du contenu "${data.title}" — section ${data.section}`,
          { section: data.section || '', status: 'Publié' }
        );
      }

      toastSuccess('Contenu mis à jour');
    } else {
      const { data: inserted, error } = await supabase.
      from('content_items').
      insert({
        section: data.section || 'federation-profile',
        title: data.title || '',
        subtitle: data.subtitle || null,
        body: data.body || '',
        image_url: data.image_url || null,
        image_alt: data.image_alt || null,
        tags: data.tags || [],
        workflow_status: data.workflow_status || 'draft',
        reviewer_name: data.reviewer_name || null,
        review_note: data.review_note || null,
        scheduled_at: data.scheduled_at || null,
        author_id: user?.id ?? null,
        author_name: user?.email?.split('@')[0] || 'Admin',
        views: 0,
        ...(data.workflow_status === 'published' ? { published_at: new Date().toISOString() } : {})
      }).
      select().
      single();

      if (error) {toastError('Erreur: ' + error.message);return;}

      if (data.workflow_status === 'published') {
        logContentPublished(
          { name: user?.email?.split('@')[0] || 'Admin', email: user?.email || '', role: 'Admin Contenu' },
          `Contenu: ${data.title}`,
          `Création et publication du contenu "${data.title}"`,
          { section: data.section || '' }
        );
      }

      toastSuccess('Contenu créé');
    }

    setEditingContent(undefined);
    fetchItems();
  }

  async function handleWorkflowAction(id: string, newStatus: WorkflowStatus) {
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    const item = items.find((c) => c.id === id);

    const updateData: any = { workflow_status: newStatus };
    if (newStatus === 'published') updateData.published_at = new Date().toISOString();
    if (newStatus === 'approved' || newStatus === 'rejected') updateData.reviewed_at = new Date().toISOString();

    const { error } = await supabase.from('content_items').update(updateData).eq('id', id);
    if (error) {toastError('Erreur: ' + error.message);return;}

    // Add system comment for workflow transitions
    if (['approved', 'rejected', 'published'].includes(newStatus)) {
      const commentBody = newStatus === 'approved' ? 'Contenu approuvé par le réviseur.' :
      newStatus === 'rejected' ? 'Contenu rejeté — révision requise.' : 'Contenu publié et visible publiquement.';

      await supabase.from('content_comments').insert({
        content_item_id: id,
        author_id: user?.id ?? null,
        author_name: user?.email?.split('@')[0] || 'Admin',
        author_role: 'Admin',
        body: commentBody,
        comment_type: newStatus === 'rejected' ? 'rejection' : newStatus === 'approved' ? 'approval' : 'system'
      });

      if (newStatus === 'published' && item) {
        logContentPublished(
          { name: user?.email?.split('@')[0] || 'Admin', email: user?.email || '', role: 'Admin Contenu' },
          `Contenu: ${item.title}`,
          `Publication du contenu "${item.title}"`,
          { section: item.section }
        );
      }
    }

    const labels: Record<string, string> = {
      pending: 'Soumis pour révision',
      approved: 'Contenu approuvé',
      rejected: 'Contenu rejeté',
      published: 'Contenu publié',
      archived: 'Contenu archivé',
      draft: 'Remis en brouillon'
    };
    toastSuccess(labels[newStatus] || 'Statut mis à jour');
    fetchItems();
  }

  async function handleDelete(id: string) {
    const supabase = createClient();
    const { error } = await supabase.from('content_items').delete().eq('id', id);
    if (error) {toastError('Erreur: ' + error.message);return;}
    if (previewContent?.id === id) setPreviewContent(null);
    toastSuccess('Contenu supprimé');
    fetchItems();
  }

  const stats = {
    total: items.length,
    published: items.filter((c) => c.workflow_status === 'published').length,
    pending: items.filter((c) => c.workflow_status === 'pending').length,
    draft: items.filter((c) => c.workflow_status === 'draft').length,
    approved: items.filter((c) => c.workflow_status === 'approved').length
  };

  return (
    <div className="min-h-screen bg-gray-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <main className="max-w-screen-2xl mx-auto px-4 lg:px-8 xl:px-10 2xl:px-16 py-8">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-8">
          <div>
            <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
              <LayoutGrid size={24} className="text-primary-600" />
              Gestion du Contenu
            </h1>
            <p className="text-sm text-gray-500 mt-1">Gérez les textes, images et médias avec workflow de validation</p>
          </div>
          <button
            onClick={() => setEditingContent(null)}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-primary-600 to-blue-600 text-white text-sm font-bold hover:from-primary-700 hover:to-blue-700 transition-all shadow-sm">
            
            <Plus size={16} /> Nouveau contenu
          </button>
        </div>

        {/* Stats Row */}
        <div className="grid grid-cols-2 md:grid-cols-5 gap-4 mb-6">
          {[
          { label: 'Total', value: stats.total, color: 'bg-gray-100 text-gray-700', icon: <FileText size={16} /> },
          { label: 'Publiés', value: stats.published, color: 'bg-green-100 text-green-700', icon: <Globe size={16} /> },
          { label: 'En attente', value: stats.pending, color: 'bg-amber-100 text-amber-700', icon: <Clock size={16} /> },
          { label: 'Approuvés', value: stats.approved, color: 'bg-teal-100 text-teal-700', icon: <CheckCircle size={16} /> },
          { label: 'Brouillons', value: stats.draft, color: 'bg-gray-100 text-gray-600', icon: <Edit3 size={16} /> }].
          map((stat) =>
          <div key={stat.label} className="flex items-center gap-3 p-4 rounded-xl border border-gray-200 bg-white shadow-sm">
              <div className={`w-9 h-9 rounded-xl flex items-center justify-center ${stat.color}`}>{stat.icon}</div>
              <div>
                <p className="text-xl font-bold text-gray-900">{loading ? '—' : stat.value}</p>
                <p className="text-xs text-gray-500">{stat.label}</p>
              </div>
            </div>
          )}
        </div>

        {/* Tabs */}
        <div className="flex items-center gap-1 bg-white rounded-xl border border-gray-200 p-1 mb-6 w-fit shadow-sm">
          {[
          { value: 'content', label: 'Contenu', icon: <FileText size={14} /> },
          { value: 'media', label: 'Médiathèque', icon: <Layers size={14} /> }].
          map((tab) =>
          <button key={tab.value} onClick={() => setActiveTab(tab.value as any)} className={`flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-medium transition-all ${activeTab === tab.value ? 'bg-primary-600 text-white shadow-sm' : 'text-gray-600 hover:text-gray-800 hover:bg-gray-50'}`}>
              {tab.icon} {tab.label}
            </button>
          )}
        </div>

        {activeTab === 'content' &&
        <div className={`grid ${previewContent ? 'grid-cols-1 xl:grid-cols-5' : 'grid-cols-1'} gap-6`}>
            <div className={previewContent ? 'xl:col-span-3' : ''}>
              {/* Filters */}
              <div className="bg-white rounded-2xl border border-gray-200 shadow-sm p-4 mb-4">
                <div className="flex flex-col sm:flex-row gap-3">
                  <input type="text" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Rechercher dans le contenu..." className="flex-1 px-3 py-2 rounded-lg border border-gray-200 text-sm focus:ring-2 focus:ring-primary-500" />
                  <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as any)} className="px-3 py-2 rounded-lg border border-gray-200 text-sm focus:ring-2 focus:ring-primary-500 bg-white">
                    <option value="all">Tous les statuts</option>
                    {(Object.keys(WORKFLOW_CONFIG) as WorkflowStatus[]).map((k) =>
                  <option key={k} value={k}>{WORKFLOW_CONFIG[k].label}</option>
                  )}
                  </select>
                </div>
                <div className="flex flex-wrap gap-2 mt-3">
                  <button onClick={() => setActiveSection('all')} className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-all ${activeSection === 'all' ? 'bg-primary-600 text-white border-primary-600' : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'}`}>
                    Toutes sections
                  </button>
                  {SECTIONS.map((s) =>
                <button key={s.value} onClick={() => setActiveSection(s.value)} className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-all ${activeSection === s.value ? `${s.color} border-current` : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'}`}>
                      {s.icon} {s.label}
                    </button>
                )}
                </div>
              </div>

              {/* Content Cards */}
              <div className="space-y-3">
                {loading ?
              <div className="bg-white rounded-2xl border border-gray-200 p-12 text-center">
                    <div className="w-8 h-8 border-2 border-primary-600 border-t-transparent rounded-full animate-spin mx-auto mb-3" />
                    <p className="text-sm text-gray-400">Chargement…</p>
                  </div> :
              filteredContent.length === 0 ?
              <div className="bg-white rounded-2xl border border-gray-200 p-12 text-center">
                    <FileText size={40} className="text-gray-300 mx-auto mb-3" />
                    <p className="text-gray-500 font-medium">Aucun contenu trouvé</p>
                    <p className="text-sm text-gray-400 mt-1">Modifiez vos filtres ou créez un nouveau contenu</p>
                  </div> :

              filteredContent.map((item) => {
                const section = SECTIONS.find((s) => s.value === item.section);
                const wfCfg = WORKFLOW_CONFIG[item.workflow_status];
                const isSelected = previewContent?.id === item.id;

                return (
                  <div key={item.id} className={`bg-white rounded-2xl border-2 shadow-sm hover:shadow-md transition-all ${isSelected ? 'border-primary-400 ring-2 ring-primary-100' : 'border-gray-200 hover:border-gray-300'}`}>
                        <div className="p-4">
                          <div className="flex items-start gap-3">
                            {item.image_url &&
                        <div className="w-16 h-16 rounded-xl overflow-hidden flex-shrink-0 border border-gray-100">
                                <img src={item.image_url} alt={item.image_alt || item.title} className="w-full h-full object-cover" />
                              </div>
                        }
                            <div className="flex-1 min-w-0">
                              <div className="flex items-start justify-between gap-2 mb-1">
                                <h3 className="text-sm font-bold text-gray-900 leading-tight line-clamp-2">{item.title}</h3>
                                <div className="flex items-center gap-1 flex-shrink-0">
                                  <span className={`flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border ${wfCfg.color}`}>
                                    {wfCfg.icon} {wfCfg.label}
                                  </span>
                                </div>
                              </div>
                              {item.subtitle && <p className="text-xs text-primary-600 font-medium mb-1">{item.subtitle}</p>}
                              <p className="text-xs text-gray-500 line-clamp-2 mb-2">{item.body}</p>

                              {/* Reviewer info */}
                              {item.reviewer_name &&
                          <div className="flex items-center gap-1.5 mb-2">
                                  <UserCheck size={11} className="text-teal-600" />
                                  <span className="text-[10px] text-teal-700 font-medium">Réviseur: {item.reviewer_name}</span>
                                  {item.reviewed_at && <span className="text-[10px] text-gray-400">· {new Date(item.reviewed_at).toLocaleDateString('fr-FR')}</span>}
                                </div>
                          }

                              {/* Scheduled info */}
                              {item.workflow_status === 'scheduled' && item.scheduled_at &&
                          <div className="flex items-center gap-1.5 mb-2">
                                  <Calendar size={11} className="text-blue-600" />
                                  <span className="text-[10px] text-blue-700 font-medium">Planifié: {new Date(item.scheduled_at).toLocaleString('fr-FR')}</span>
                                </div>
                          }

                              <div className="flex items-center gap-2 flex-wrap">
                                {section &&
                            <span className={`flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium border ${section.color}`}>
                                    {section.icon} {section.label}
                                  </span>
                            }
                                {item.tags.slice(0, 3).map((tag) =>
                            <span key={tag} className="px-1.5 py-0.5 rounded-full bg-gray-100 text-gray-500 text-[10px]">#{tag}</span>
                            )}
                                {item.views > 0 &&
                            <span className="text-[10px] text-gray-400 flex items-center gap-0.5 ml-auto"><Eye size={9} /> {item.views}</span>
                            }
                              </div>
                            </div>
                          </div>

                          {/* Actions */}
                          <div className="flex items-center gap-2 mt-3 pt-3 border-t border-gray-100 flex-wrap">
                            <span className="text-[10px] text-gray-400 flex-1">
                              {item.author_name} · {new Date(item.updated_at).toLocaleDateString('fr-FR')}
                            </span>

                            <button onClick={() => setPreviewContent(isSelected ? null : item)} className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-all ${isSelected ? 'bg-primary-100 text-primary-700 border-primary-200' : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'}`}>
                              <Eye size={12} /> Aperçu
                            </button>

                            <button onClick={() => setCommentsItemId(item.id)} className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-gray-50 text-gray-700 border border-gray-200 hover:bg-gray-100 transition-all">
                              <MessageSquare size={12} /> Commentaires
                            </button>

                            {/* Workflow action buttons */}
                            {item.workflow_status === 'draft' &&
                        <button onClick={() => handleWorkflowAction(item.id, 'pending')} className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-amber-50 text-amber-700 border border-amber-200 hover:bg-amber-100 transition-all">
                                <Send size={12} /> Soumettre
                              </button>
                        }
                            {item.workflow_status === 'pending' &&
                        <>
                                <button onClick={() => handleWorkflowAction(item.id, 'approved')} className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-teal-50 text-teal-700 border border-teal-200 hover:bg-teal-100 transition-all">
                                  <CheckCircle size={12} /> Approuver
                                </button>
                                <button onClick={() => handleWorkflowAction(item.id, 'rejected')} className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100 transition-all">
                                  <X size={12} /> Rejeter
                                </button>
                              </>
                        }
                            {item.workflow_status === 'approved' &&
                        <button onClick={() => handleWorkflowAction(item.id, 'published')} className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-green-50 text-green-700 border border-green-200 hover:bg-green-100 transition-all">
                                <Globe size={12} /> Publier
                              </button>
                        }
                            {item.workflow_status === 'published' &&
                        <button onClick={() => handleWorkflowAction(item.id, 'archived')} className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-gray-50 text-gray-600 border border-gray-200 hover:bg-gray-100 transition-all">
                                <Lock size={12} /> Archiver
                              </button>
                        }

                            <button onClick={() => setEditingContent(item)} className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-blue-50 text-blue-700 border border-blue-200 hover:bg-blue-100 transition-all">
                              <Edit3 size={12} /> Modifier
                            </button>
                            <button onClick={() => handleDelete(item.id)} className="p-1.5 rounded-lg hover:bg-gray-100 text-gray-400 transition-colors">
                              <Trash2 size={13} />
                            </button>
                          </div>
                        </div>
                      </div>);

              })
              }
              </div>
            </div>

            {/* Live Preview Panel */}
            {previewContent &&
          <div className="xl:col-span-2">
                <div className="sticky top-24">
                  <div className="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden">
                    <div className="flex items-center justify-between px-4 py-3 border-b border-gray-100 bg-gradient-to-r from-primary-50 to-blue-50">
                      <div className="flex items-center gap-2">
                        <Eye size={15} className="text-primary-600" />
                        <p className="text-sm font-bold text-gray-900">Aperçu en direct</p>
                      </div>
                      <div className="flex items-center gap-1">
                        <div className="flex items-center gap-0.5 bg-white rounded-lg border border-gray-200 p-0.5">
                          {(['desktop', 'mobile'] as PreviewDevice[]).map((d) =>
                      <button key={d} onClick={() => setPreviewDevice(d)} className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium transition-all ${previewDevice === d ? 'bg-primary-600 text-white shadow-sm' : 'text-gray-500 hover:text-gray-700'}`}>
                              {d === 'desktop' ? <Monitor size={12} /> : <Smartphone size={12} />}
                              {d === 'desktop' ? 'Bureau' : 'Mobile'}
                            </button>
                      )}
                        </div>
                        <button onClick={() => setPreviewContent(null)} className="p-1.5 rounded-lg hover:bg-gray-100 text-gray-400 transition-colors">
                          <X size={14} />
                        </button>
                      </div>
                    </div>
                    <div className="p-4 bg-gray-50 overflow-y-auto max-h-[calc(100vh-280px)]">
                      <LivePreview content={previewContent} device={previewDevice} />
                    </div>
                  </div>
                </div>
              </div>
          }
          </div>
        }

        {activeTab === 'media' && <MediaLibrary onSuccess={toastSuccess} onError={toastError} />}
      </main>

      {editingContent !== undefined &&
      <ContentEditorModal content={editingContent} onClose={() => setEditingContent(undefined)} onSave={handleSave} />
      }

      {commentsItemId &&
      <CommentsPanel itemId={commentsItemId} onClose={() => setCommentsItemId(null)} />
      }
    </div>);

}