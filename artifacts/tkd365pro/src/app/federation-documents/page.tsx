'use client';
import React, { useState, useMemo, useRef } from 'react';
import TopBar from '@/components/TopBar';
import { Upload, FolderOpen, FileText, File, Search, Download, Share2, Trash2, Eye, Plus, Filter, ChevronDown, X, Shield, BookOpen, Users, Award, AlertCircle, MoreVertical, Tag, Calendar, User, Lock, Globe, Copy, Link2, CheckCircle2,  } from 'lucide-react';
import Icon from '@/components/ui/AppIcon';


// ─── Types ────────────────────────────────────────────────────────────────────

type DocCategory = 'competition_rules' | 'athlete_contracts' | 'training_guidelines' | 'official_documents' | 'circulars' | 'forms';
type DocStatus = 'published' | 'draft' | 'archived' | 'under_review';
type DocAccess = 'public' | 'federation_only' | 'clubs' | 'athletes';

interface FedDocument {
  id: string;
  title: string;
  description: string;
  category: DocCategory;
  status: DocStatus;
  access: DocAccess;
  file_type: 'pdf' | 'docx' | 'xlsx' | 'pptx' | 'jpg';
  file_size: string;
  version: string;
  uploaded_by: string;
  uploaded_at: string;
  updated_at: string;
  downloads: number;
  tags: string[];
  shared_with: string[];
}

// ─── Mock Data ────────────────────────────────────────────────────────────────

const DOCUMENTS: FedDocument[] = [
  {
    id: 'doc-001',
    title: 'Règlement Général des Compétitions 2026',
    description: 'Règlement officiel régissant toutes les compétitions nationales de Taekwondo pour la saison 2026.',
    category: 'competition_rules',
    status: 'published',
    access: 'public',
    file_type: 'pdf',
    file_size: '2.4 MB',
    version: 'v3.1',
    uploaded_by: 'Direction Technique',
    uploaded_at: '2026-01-15',
    updated_at: '2026-03-10',
    downloads: 847,
    tags: ['règlement', 'compétition', '2026', 'officiel'],
    shared_with: ['Tous les clubs', 'Arbitres', 'Coachs'],
  },
  {
    id: 'doc-002',
    title: 'Règlement Kyorugi — Catégories & Poids',
    description: 'Définition des catégories de poids, règles de combat et système de points pour le Kyorugi.',
    category: 'competition_rules',
    status: 'published',
    access: 'public',
    file_type: 'pdf',
    file_size: '1.8 MB',
    version: 'v2.4',
    uploaded_by: 'Commission Kyorugi',
    uploaded_at: '2026-01-20',
    updated_at: '2026-02-14',
    downloads: 612,
    tags: ['kyorugi', 'poids', 'catégories'],
    shared_with: ['Tous les clubs', 'Arbitres'],
  },
  {
    id: 'doc-003',
    title: 'Règlement Poomsae — Critères de Notation',
    description: 'Grille d\'évaluation officielle pour les compétitions de Poomsae, incluant les critères de précision et de présentation.',
    category: 'competition_rules',
    status: 'published',
    access: 'clubs',
    file_type: 'pdf',
    file_size: '3.1 MB',
    version: 'v1.9',
    uploaded_by: 'Commission Poomsae',
    uploaded_at: '2026-01-22',
    updated_at: '2026-01-22',
    downloads: 389,
    tags: ['poomsae', 'notation', 'juges'],
    shared_with: ['Clubs affiliés', 'Juges certifiés'],
  },
  {
    id: 'doc-004',
    title: 'Contrat Standard Athlète — Saison 2026',
    description: 'Modèle de contrat officiel pour les athlètes licenciés, incluant droits, obligations et conditions de participation.',
    category: 'athlete_contracts',
    status: 'published',
    access: 'federation_only',
    file_type: 'docx',
    file_size: '456 KB',
    version: 'v1.2',
    uploaded_by: 'Service Juridique',
    uploaded_at: '2026-01-10',
    updated_at: '2026-02-01',
    downloads: 124,
    tags: ['contrat', 'athlète', 'licence', 'juridique'],
    shared_with: ['Staff fédération', 'Responsables clubs'],
  },
  {
    id: 'doc-005',
    title: 'Contrat Entraîneur National',
    description: 'Contrat type pour les entraîneurs nationaux et régionaux, définissant les missions et rémunérations.',
    category: 'athlete_contracts',
    status: 'draft',
    access: 'federation_only',
    file_type: 'docx',
    file_size: '312 KB',
    version: 'v0.8',
    uploaded_by: 'Direction Administrative',
    uploaded_at: '2026-03-05',
    updated_at: '2026-04-10',
    downloads: 18,
    tags: ['contrat', 'entraîneur', 'national'],
    shared_with: ['Direction fédérale'],
  },
  {
    id: 'doc-006',
    title: 'Programme de Formation Technique — Ceintures Noires',
    description: 'Guide complet du programme de formation pour les passages de grade ceinture noire 1er à 4ème dan.',
    category: 'training_guidelines',
    status: 'published',
    access: 'clubs',
    file_type: 'pdf',
    file_size: '5.7 MB',
    version: 'v4.0',
    uploaded_by: 'Direction Technique',
    uploaded_at: '2025-09-01',
    updated_at: '2026-01-08',
    downloads: 1243,
    tags: ['formation', 'ceinture noire', 'dan', 'programme'],
    shared_with: ['Maîtres certifiés', 'Clubs affiliés'],
  },
  {
    id: 'doc-007',
    title: 'Directives Entraînement Haute Performance',
    description: 'Protocoles d\'entraînement pour les athlètes de l\'équipe nationale et les centres d\'excellence.',
    category: 'training_guidelines',
    status: 'published',
    access: 'federation_only',
    file_type: 'pdf',
    file_size: '4.2 MB',
    version: 'v2.1',
    uploaded_by: 'Cellule Haute Performance',
    uploaded_at: '2026-02-15',
    updated_at: '2026-03-20',
    downloads: 87,
    tags: ['haute performance', 'entraînement', 'équipe nationale'],
    shared_with: ['Entraîneurs nationaux', 'Staff médical'],
  },
  {
    id: 'doc-008',
    title: 'Charte de la Fédération Ivoirienne de Taekwondo (modèle)',
    description: 'Emplacement réservé pour les statuts et la charte officiels de la FITKD (document à importer).',
    category: 'official_documents',
    status: 'published',
    access: 'public',
    file_type: 'pdf',
    file_size: '1.1 MB',
    version: 'v5.0',
    uploaded_by: 'Secrétariat Général',
    uploaded_at: '2024-06-01',
    updated_at: '2025-01-15',
    downloads: 2341,
    tags: ['charte', 'statuts', 'officiel', 'fédération'],
    shared_with: ['Public'],
  },
  {
    id: 'doc-009',
    title: 'Procès-Verbal AG Ordinaire 2025',
    description: 'Compte-rendu officiel de l\'Assemblée Générale Ordinaire du 15 novembre 2025.',
    category: 'official_documents',
    status: 'published',
    access: 'federation_only',
    file_type: 'pdf',
    file_size: '890 KB',
    version: 'v1.0',
    uploaded_by: 'Secrétariat Général',
    uploaded_at: '2025-11-20',
    updated_at: '2025-11-20',
    downloads: 156,
    tags: ['AG', 'procès-verbal', '2025'],
    shared_with: ['Membres bureau fédéral'],
  },
  {
    id: 'doc-010',
    title: 'Circulaire N°12 — Calendrier Compétitions 2026',
    description: 'Calendrier officiel de toutes les compétitions nationales et régionales pour la saison 2026.',
    category: 'circulars',
    status: 'published',
    access: 'public',
    file_type: 'pdf',
    file_size: '678 KB',
    version: 'v1.0',
    uploaded_by: 'Direction Compétitions',
    uploaded_at: '2026-01-05',
    updated_at: '2026-01-05',
    downloads: 3124,
    tags: ['circulaire', 'calendrier', '2026', 'compétitions'],
    shared_with: ['Tous les clubs', 'Public'],
  },
  {
    id: 'doc-011',
    title: 'Circulaire N°15 — Procédures Licences 2026',
    description: 'Instructions détaillées pour le renouvellement et la délivrance des licences sportives 2026.',
    category: 'circulars',
    status: 'published',
    access: 'clubs',
    file_type: 'pdf',
    file_size: '542 KB',
    version: 'v1.0',
    uploaded_by: 'Service des Licences',
    uploaded_at: '2026-01-08',
    updated_at: '2026-01-08',
    downloads: 1876,
    tags: ['circulaire', 'licences', 'procédures'],
    shared_with: ['Responsables clubs'],
  },
  {
    id: 'doc-012',
    title: 'Formulaire Demande de Licence — Athlète',
    description: 'Formulaire officiel de demande de licence sportive pour les athlètes, à compléter et soumettre au club.',
    category: 'forms',
    status: 'published',
    access: 'public',
    file_type: 'docx',
    file_size: '124 KB',
    version: 'v2.3',
    uploaded_by: 'Service des Licences',
    uploaded_at: '2026-01-03',
    updated_at: '2026-01-03',
    downloads: 4512,
    tags: ['formulaire', 'licence', 'athlète'],
    shared_with: ['Public'],
  },
  {
    id: 'doc-013',
    title: 'Formulaire Inscription Compétition — Club',
    description: 'Fiche d\'inscription officielle pour les clubs souhaitant engager leurs athlètes en compétition.',
    category: 'forms',
    status: 'published',
    access: 'clubs',
    file_type: 'xlsx',
    file_size: '98 KB',
    version: 'v1.7',
    uploaded_by: 'Direction Compétitions',
    uploaded_at: '2026-01-12',
    updated_at: '2026-02-20',
    downloads: 2187,
    tags: ['formulaire', 'inscription', 'club', 'compétition'],
    shared_with: ['Responsables clubs'],
  },
  {
    id: 'doc-014',
    title: 'Plan Stratégique Fédération 2025–2028 (modèle)',
    description: 'Emplacement réservé pour le plan stratégique officiel du Taekwondo ivoirien (document à importer).',
    category: 'official_documents',
    status: 'under_review',
    access: 'federation_only',
    file_type: 'pptx',
    file_size: '8.3 MB',
    version: 'v0.9',
    uploaded_by: 'Présidence',
    uploaded_at: '2026-04-01',
    updated_at: '2026-04-14',
    downloads: 23,
    tags: ['stratégie', 'plan', '2025-2028'],
    shared_with: ['Bureau fédéral'],
  },
  {
    id: 'doc-015',
    title: 'Guide Anti-Dopage — Athlètes',
    description: 'Guide complet sur les règles anti-dopage, substances interdites et procédures de contrôle.',
    category: 'training_guidelines',
    status: 'published',
    access: 'athletes',
    file_type: 'pdf',
    file_size: '2.9 MB',
    version: 'v3.2',
    uploaded_by: 'Commission Médicale',
    uploaded_at: '2026-01-18',
    updated_at: '2026-01-18',
    downloads: 934,
    tags: ['anti-dopage', 'santé', 'athlètes'],
    shared_with: ['Tous les athlètes', 'Coachs'],
  },
];

// ─── Config ───────────────────────────────────────────────────────────────────

const CATEGORIES: { key: DocCategory | 'all'; label: string; icon: React.ElementType; color: string; bg: string }[] = [
  { key: 'all', label: 'Tous les documents', icon: FolderOpen, color: 'text-slate-600', bg: 'bg-slate-100' },
  { key: 'competition_rules', label: 'Règlements Compétitions', icon: Shield, color: 'text-amber-600', bg: 'bg-amber-50' },
  { key: 'athlete_contracts', label: 'Contrats Athlètes', icon: FileText, color: 'text-blue-600', bg: 'bg-blue-50' },
  { key: 'training_guidelines', label: 'Directives Formation', icon: BookOpen, color: 'text-emerald-600', bg: 'bg-emerald-50' },
  { key: 'official_documents', label: 'Documents Officiels', icon: Award, color: 'text-violet-600', bg: 'bg-violet-50' },
  { key: 'circulars', label: 'Circulaires', icon: AlertCircle, color: 'text-rose-600', bg: 'bg-rose-50' },
  { key: 'forms', label: 'Formulaires', icon: File, color: 'text-cyan-600', bg: 'bg-cyan-50' },
];

const STATUS_CONFIG: Record<DocStatus, { label: string; color: string; dot: string }> = {
  published: { label: 'Publié', color: 'text-emerald-700 bg-emerald-50 border-emerald-200', dot: 'bg-emerald-500' },
  draft: { label: 'Brouillon', color: 'text-amber-700 bg-amber-50 border-amber-200', dot: 'bg-amber-500' },
  archived: { label: 'Archivé', color: 'text-slate-600 bg-slate-100 border-slate-200', dot: 'bg-slate-400' },
  under_review: { label: 'En révision', color: 'text-blue-700 bg-blue-50 border-blue-200', dot: 'bg-blue-500' },
};

const ACCESS_CONFIG: Record<DocAccess, { label: string; icon: React.ElementType; color: string }> = {
  public: { label: 'Public', icon: Globe, color: 'text-emerald-600' },
  federation_only: { label: 'Fédération', icon: Lock, color: 'text-rose-600' },
  clubs: { label: 'Clubs', icon: Users, color: 'text-blue-600' },
  athletes: { label: 'Athlètes', icon: User, color: 'text-violet-600' },
};

const FILE_TYPE_COLORS: Record<string, string> = {
  pdf: 'bg-rose-100 text-rose-700',
  docx: 'bg-blue-100 text-blue-700',
  xlsx: 'bg-emerald-100 text-emerald-700',
  pptx: 'bg-amber-100 text-amber-700',
  jpg: 'bg-violet-100 text-violet-700',
};

// ─── Helpers ──────────────────────────────────────────────────────────────────

function fmtDate(d: string) {
  return new Date(d).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

// ─── Upload Modal ─────────────────────────────────────────────────────────────

interface UploadModalProps { onClose: () => void; onUpload: (doc: Partial<FedDocument>) => void; }

function UploadModal({ onClose, onUpload }: UploadModalProps) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [fileName, setFileName] = useState('');
  const [form, setForm] = useState({
    title: '',
    description: '',
    category: 'official_documents' as DocCategory,
    access: 'federation_only' as DocAccess,
    version: 'v1.0',
    tags: '',
  });

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files[0];
    if (file) setFileName(file.name);
  };

  const handleSubmit = () => {
    if (!form.title) return;
    onUpload({
      title: form.title,
      description: form.description,
      category: form.category,
      access: form.access,
      version: form.version,
      tags: form.tags.split(',').map(t => t.trim()).filter(Boolean),
      status: 'draft',
      file_type: 'pdf',
      file_size: '—',
      uploaded_by: 'Staff Fédération',
      uploaded_at: new Date().toISOString().split('T')[0],
      updated_at: new Date().toISOString().split('T')[0],
      downloads: 0,
      shared_with: [],
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between p-6 border-b border-slate-100">
          <div>
            <h2 className="text-lg font-semibold text-slate-800">Téléverser un document</h2>
            <p className="text-sm text-slate-500 mt-0.5">Ajoutez un nouveau document à la bibliothèque fédérale</p>
          </div>
          <button onClick={onClose} className="p-2 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-slate-600 transition-colors">
            <X size={18} />
          </button>
        </div>

        <div className="p-6 space-y-5">
          {/* Drop zone */}
          <div
            onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
            onDragLeave={() => setDragging(false)}
            onDrop={handleDrop}
            onClick={() => fileRef.current?.click()}
            className={`border-2 border-dashed rounded-xl p-8 text-center cursor-pointer transition-all ${dragging ? 'border-amber-400 bg-amber-50' : 'border-slate-200 hover:border-amber-300 hover:bg-amber-50/40'}`}
          >
            <input ref={fileRef} type="file" className="hidden" accept=".pdf,.docx,.xlsx,.pptx,.jpg"
              onChange={(e) => { if (e.target.files?.[0]) setFileName(e.target.files[0].name); }} />
            <Upload size={32} className="mx-auto mb-3 text-slate-400" />
            {fileName ? (
              <p className="text-sm font-medium text-amber-700">{fileName}</p>
            ) : (
              <>
                <p className="text-sm font-medium text-slate-700">Glissez-déposez ou cliquez pour sélectionner</p>
                <p className="text-xs text-slate-400 mt-1">PDF, DOCX, XLSX, PPTX, JPG — max 50 MB</p>
              </>
            )}
          </div>

          {/* Title */}
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">Titre du document <span className="text-rose-500">*</span></label>
            <input
              type="text"
              value={form.title}
              onChange={(e) => setForm(f => ({ ...f, title: e.target.value }))}
              placeholder="Ex: Règlement Général Compétitions 2026"
              className="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-amber-400 focus:border-transparent"
            />
          </div>

          {/* Description */}
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">Description</label>
            <textarea
              value={form.description}
              onChange={(e) => setForm(f => ({ ...f, description: e.target.value }))}
              rows={3}
              placeholder="Décrivez brièvement le contenu de ce document..."
              className="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-amber-400 focus:border-transparent resize-none"
            />
          </div>

          {/* Category + Access */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1.5">Catégorie</label>
              <select
                value={form.category}
                onChange={(e) => setForm(f => ({ ...f, category: e.target.value as DocCategory }))}
                className="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-amber-400 focus:border-transparent bg-white"
              >
                <option value="competition_rules">Règlements Compétitions</option>
                <option value="athlete_contracts">Contrats Athlètes</option>
                <option value="training_guidelines">Directives Formation</option>
                <option value="official_documents">Documents Officiels</option>
                <option value="circulars">Circulaires</option>
                <option value="forms">Formulaires</option>
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1.5">Accès</label>
              <select
                value={form.access}
                onChange={(e) => setForm(f => ({ ...f, access: e.target.value as DocAccess }))}
                className="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-amber-400 focus:border-transparent bg-white"
              >
                <option value="public">Public</option>
                <option value="federation_only">Fédération uniquement</option>
                <option value="clubs">Clubs affiliés</option>
                <option value="athletes">Athlètes</option>
              </select>
            </div>
          </div>

          {/* Version + Tags */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1.5">Version</label>
              <input
                type="text"
                value={form.version}
                onChange={(e) => setForm(f => ({ ...f, version: e.target.value }))}
                placeholder="v1.0"
                className="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-amber-400 focus:border-transparent"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1.5">Tags (séparés par virgule)</label>
              <input
                type="text"
                value={form.tags}
                onChange={(e) => setForm(f => ({ ...f, tags: e.target.value }))}
                placeholder="règlement, officiel, 2026"
                className="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-amber-400 focus:border-transparent"
              />
            </div>
          </div>
        </div>

        <div className="flex items-center justify-end gap-3 p-6 border-t border-slate-100">
          <button onClick={onClose} className="px-4 py-2 text-sm font-medium text-slate-600 hover:text-slate-800 transition-colors">
            Annuler
          </button>
          <button
            onClick={handleSubmit}
            disabled={!form.title}
            className="flex items-center gap-2 px-5 py-2 bg-amber-500 hover:bg-amber-600 disabled:bg-slate-200 disabled:text-slate-400 text-white text-sm font-medium rounded-lg transition-colors"
          >
            <Upload size={15} />
            Téléverser
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Document Detail Modal ────────────────────────────────────────────────────

interface DetailModalProps { doc: FedDocument; onClose: () => void; }

function DetailModal({ doc, onClose }: DetailModalProps) {
  const [copied, setCopied] = useState(false);
  const cat = CATEGORIES.find(c => c.key === doc.category)!;
  const CatIcon = cat.icon;
  const status = STATUS_CONFIG[doc.status];
  const access = ACCESS_CONFIG[doc.access];
  const AccessIcon = access.icon;

  const handleCopyLink = () => {
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto">
        <div className="flex items-start justify-between p-6 border-b border-slate-100">
          <div className="flex items-start gap-4">
            <div className={`p-3 rounded-xl ${cat.bg}`}>
              <CatIcon size={22} className={cat.color} />
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-800 leading-snug">{doc.title}</h2>
              <div className="flex items-center gap-2 mt-1.5 flex-wrap">
                <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium border ${status.color}`}>
                  <span className={`w-1.5 h-1.5 rounded-full ${status.dot}`} />
                  {status.label}
                </span>
                <span className={`inline-flex items-center gap-1 text-xs font-medium ${access.color}`}>
                  <AccessIcon size={11} />
                  {access.label}
                </span>
                <span className={`px-2 py-0.5 rounded text-xs font-bold uppercase ${FILE_TYPE_COLORS[doc.file_type] || 'bg-slate-100 text-slate-600'}`}>
                  {doc.file_type}
                </span>
              </div>
            </div>
          </div>
          <button onClick={onClose} className="p-2 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-slate-600 transition-colors flex-shrink-0">
            <X size={18} />
          </button>
        </div>

        <div className="p-6 space-y-5">
          {doc.description && (
            <p className="text-sm text-slate-600 leading-relaxed">{doc.description}</p>
          )}

          <div className="grid grid-cols-2 gap-4">
            {[
              { label: 'Version', value: doc.version },
              { label: 'Taille', value: doc.file_size },
              { label: 'Téléchargements', value: doc.downloads.toLocaleString('fr-FR') },
              { label: 'Téléversé par', value: doc.uploaded_by },
              { label: 'Date d\'ajout', value: fmtDate(doc.uploaded_at) },
              { label: 'Dernière mise à jour', value: fmtDate(doc.updated_at) },
            ].map(({ label, value }) => (
              <div key={label} className="bg-slate-50 rounded-lg p-3">
                <p className="text-xs text-slate-500 mb-0.5">{label}</p>
                <p className="text-sm font-medium text-slate-800">{value}</p>
              </div>
            ))}
          </div>

          {doc.tags.length > 0 && (
            <div>
              <p className="text-xs font-medium text-slate-500 mb-2 flex items-center gap-1.5"><Tag size={12} />Tags</p>
              <div className="flex flex-wrap gap-1.5">
                {doc.tags.map(tag => (
                  <span key={tag} className="px-2.5 py-1 bg-slate-100 text-slate-600 text-xs rounded-full">{tag}</span>
                ))}
              </div>
            </div>
          )}

          {doc.shared_with.length > 0 && (
            <div>
              <p className="text-xs font-medium text-slate-500 mb-2 flex items-center gap-1.5"><Share2 size={12} />Partagé avec</p>
              <div className="flex flex-wrap gap-1.5">
                {doc.shared_with.map(s => (
                  <span key={s} className="px-2.5 py-1 bg-blue-50 text-blue-700 text-xs rounded-full border border-blue-100">{s}</span>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="flex items-center gap-3 p-6 border-t border-slate-100">
          <button className="flex items-center gap-2 px-4 py-2 bg-amber-500 hover:bg-amber-600 text-white text-sm font-medium rounded-lg transition-colors">
            <Download size={15} />
            Télécharger
          </button>
          <button
            onClick={handleCopyLink}
            className="flex items-center gap-2 px-4 py-2 border border-slate-200 hover:bg-slate-50 text-slate-700 text-sm font-medium rounded-lg transition-colors"
          >
            {copied ? <><CheckCircle2 size={15} className="text-emerald-500" />Lien copié</> : <><Link2 size={15} />Copier le lien</>}
          </button>
          <button className="flex items-center gap-2 px-4 py-2 border border-slate-200 hover:bg-slate-50 text-slate-700 text-sm font-medium rounded-lg transition-colors">
            <Share2 size={15} />
            Partager
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Document Card ────────────────────────────────────────────────────────────

interface DocCardProps { doc: FedDocument; onView: () => void; onDelete: () => void; }

function DocCard({ doc, onView, onDelete }: DocCardProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const cat = CATEGORIES.find(c => c.key === doc.category)!;
  const CatIcon = cat.icon;
  const status = STATUS_CONFIG[doc.status];
  const access = ACCESS_CONFIG[doc.access];
  const AccessIcon = access.icon;

  return (
    <div className="bg-white rounded-xl border border-slate-200 hover:border-amber-300 hover:shadow-md transition-all group">
      <div className="p-4">
        <div className="flex items-start justify-between mb-3">
          <div className={`p-2.5 rounded-lg ${cat.bg}`}>
            <CatIcon size={18} className={cat.color} />
          </div>
          <div className="flex items-center gap-2">
            <span className={`px-2 py-0.5 rounded text-xs font-bold uppercase ${FILE_TYPE_COLORS[doc.file_type] || 'bg-slate-100 text-slate-600'}`}>
              {doc.file_type}
            </span>
            <div className="relative">
              <button
                onClick={() => setMenuOpen(m => !m)}
                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-slate-600 transition-colors"
              >
                <MoreVertical size={15} />
              </button>
              {menuOpen && (
                <div className="absolute right-0 top-8 z-20 bg-white border border-slate-200 rounded-xl shadow-lg py-1 w-44">
                  <button onClick={() => { onView(); setMenuOpen(false); }} className="w-full flex items-center gap-2.5 px-3.5 py-2 text-sm text-slate-700 hover:bg-slate-50">
                    <Eye size={14} />Voir les détails
                  </button>
                  <button className="w-full flex items-center gap-2.5 px-3.5 py-2 text-sm text-slate-700 hover:bg-slate-50">
                    <Download size={14} />Télécharger
                  </button>
                  <button className="w-full flex items-center gap-2.5 px-3.5 py-2 text-sm text-slate-700 hover:bg-slate-50">
                    <Share2 size={14} />Partager
                  </button>
                  <button className="w-full flex items-center gap-2.5 px-3.5 py-2 text-sm text-slate-700 hover:bg-slate-50">
                    <Copy size={14} />Dupliquer
                  </button>
                  <div className="border-t border-slate-100 my-1" />
                  <button onClick={() => { onDelete(); setMenuOpen(false); }} className="w-full flex items-center gap-2.5 px-3.5 py-2 text-sm text-rose-600 hover:bg-rose-50">
                    <Trash2 size={14} />Supprimer
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        <h3 className="text-sm font-semibold text-slate-800 leading-snug mb-1.5 line-clamp-2 group-hover:text-amber-700 transition-colors cursor-pointer" onClick={onView}>
          {doc.title}
        </h3>
        {doc.description && (
          <p className="text-xs text-slate-500 line-clamp-2 mb-3">{doc.description}</p>
        )}

        <div className="flex items-center gap-2 flex-wrap mb-3">
          <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-xs font-medium border ${status.color}`}>
            <span className={`w-1.5 h-1.5 rounded-full ${status.dot}`} />
            {status.label}
          </span>
          <span className={`inline-flex items-center gap-1 text-xs font-medium ${access.color}`}>
            <AccessIcon size={10} />
            {access.label}
          </span>
        </div>

        <div className="flex items-center justify-between text-xs text-slate-400 pt-3 border-t border-slate-100">
          <div className="flex items-center gap-1">
            <Calendar size={11} />
            {fmtDate(doc.updated_at)}
          </div>
          <div className="flex items-center gap-3">
            <span className="font-medium text-slate-500">{doc.version}</span>
            <span className="flex items-center gap-1">
              <Download size={11} />
              {doc.downloads.toLocaleString('fr-FR')}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function FederationDocumentsPage() {
  const [docs, setDocs] = useState<FedDocument[]>(DOCUMENTS);
  const [activeCategory, setActiveCategory] = useState<DocCategory | 'all'>('all');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<DocStatus | 'all'>('all');
  const [accessFilter, setAccessFilter] = useState<DocAccess | 'all'>('all');
  const [showUpload, setShowUpload] = useState(false);
  const [detailDoc, setDetailDoc] = useState<FedDocument | null>(null);
  const [showFilters, setShowFilters] = useState(false);

  const filtered = useMemo(() => {
    return docs.filter(d => {
      if (activeCategory !== 'all' && d.category !== activeCategory) return false;
      if (statusFilter !== 'all' && d.status !== statusFilter) return false;
      if (accessFilter !== 'all' && d.access !== accessFilter) return false;
      if (search) {
        const q = search.toLowerCase();
        return d.title.toLowerCase().includes(q) ||
          d.description.toLowerCase().includes(q) ||
          d.tags.some(t => t.toLowerCase().includes(q)) ||
          d.uploaded_by.toLowerCase().includes(q);
      }
      return true;
    });
  }, [docs, activeCategory, statusFilter, accessFilter, search]);

  const handleUpload = (partial: Partial<FedDocument>) => {
    const newDoc: FedDocument = {
      id: `doc-${Date.now()}`,
      title: partial.title || 'Sans titre',
      description: partial.description || '',
      category: partial.category || 'official_documents',
      status: partial.status || 'draft',
      access: partial.access || 'federation_only',
      file_type: partial.file_type || 'pdf',
      file_size: partial.file_size || '—',
      version: partial.version || 'v1.0',
      uploaded_by: partial.uploaded_by || 'Staff Fédération',
      uploaded_at: partial.uploaded_at || new Date().toISOString().split('T')[0],
      updated_at: partial.updated_at || new Date().toISOString().split('T')[0],
      downloads: 0,
      tags: partial.tags || [],
      shared_with: partial.shared_with || [],
    };
    setDocs(prev => [newDoc, ...prev]);
  };

  const handleDelete = (id: string) => {
    setDocs(prev => prev.filter(d => d.id !== id));
  };

  // KPIs
  const totalDocs = docs.length;
  const publishedDocs = docs.filter(d => d.status === 'published').length;
  const totalDownloads = docs.reduce((s, d) => s + d.downloads, 0);
  const publicDocs = docs.filter(d => d.access === 'public').length;

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <div className="max-w-screen-xl mx-auto px-4 sm:px-6 py-8">

        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-8">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">Documents Fédéraux</h1>
            <p className="text-sm text-slate-500 mt-1">Bibliothèque officielle — règlements, contrats, directives et formulaires</p>
          </div>
          <button
            onClick={() => setShowUpload(true)}
            className="flex items-center gap-2 px-5 py-2.5 bg-amber-500 hover:bg-amber-600 text-white text-sm font-semibold rounded-xl transition-colors shadow-sm"
          >
            <Plus size={16} />
            Téléverser un document
          </button>
        </div>

        {/* KPI Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
          {[
            { label: 'Total documents', value: totalDocs, icon: FileText, color: 'text-slate-600', bg: 'bg-slate-100' },
            { label: 'Publiés', value: publishedDocs, icon: CheckCircle2, color: 'text-emerald-600', bg: 'bg-emerald-50' },
            { label: 'Téléchargements', value: totalDownloads.toLocaleString('fr-FR'), icon: Download, color: 'text-blue-600', bg: 'bg-blue-50' },
            { label: 'Accès public', value: publicDocs, icon: Globe, color: 'text-violet-600', bg: 'bg-violet-50' },
          ].map(({ label, value, icon: Icon, color, bg }) => (
            <div key={label} className="bg-white rounded-xl border border-slate-200 p-4 flex items-center gap-4">
              <div className={`p-2.5 rounded-lg ${bg}`}>
                <Icon size={20} className={color} />
              </div>
              <div>
                <p className="text-2xl font-bold text-slate-800">{value}</p>
                <p className="text-xs text-slate-500">{label}</p>
              </div>
            </div>
          ))}
        </div>

        <div className="flex flex-col lg:flex-row gap-6">
          {/* Sidebar — Categories */}
          <aside className="lg:w-56 flex-shrink-0">
            <div className="bg-white rounded-xl border border-slate-200 p-3">
              <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider px-2 mb-2">Catégories</p>
              <nav className="space-y-0.5">
                {CATEGORIES.map(cat => {
                  const CatIcon = cat.icon;
                  const count = cat.key === 'all' ? docs.length : docs.filter(d => d.category === cat.key).length;
                  const isActive = activeCategory === cat.key;
                  return (
                    <button
                      key={cat.key}
                      onClick={() => setActiveCategory(cat.key as DocCategory | 'all')}
                      className={`w-full flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-lg text-sm transition-colors ${isActive ? 'bg-amber-50 text-amber-700 font-medium' : 'text-slate-600 hover:bg-slate-50'}`}
                    >
                      <span className="flex items-center gap-2.5">
                        <CatIcon size={15} className={isActive ? 'text-amber-600' : cat.color} />
                        <span className="text-left leading-tight">{cat.label}</span>
                      </span>
                      <span className={`text-xs px-1.5 py-0.5 rounded-full font-medium ${isActive ? 'bg-amber-100 text-amber-700' : 'bg-slate-100 text-slate-500'}`}>
                        {count}
                      </span>
                    </button>
                  );
                })}
              </nav>
            </div>
          </aside>

          {/* Main content */}
          <div className="flex-1 min-w-0">
            {/* Search + Filters */}
            <div className="bg-white rounded-xl border border-slate-200 p-4 mb-5">
              <div className="flex flex-col sm:flex-row gap-3">
                <div className="relative flex-1">
                  <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Rechercher par titre, tag, auteur..."
                    className="w-full pl-9 pr-4 py-2.5 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-amber-400 focus:border-transparent"
                  />
                </div>
                <button
                  onClick={() => setShowFilters(f => !f)}
                  className={`flex items-center gap-2 px-4 py-2.5 rounded-lg border text-sm font-medium transition-colors ${showFilters ? 'border-amber-400 bg-amber-50 text-amber-700' : 'border-slate-200 text-slate-600 hover:bg-slate-50'}`}
                >
                  <Filter size={15} />
                  Filtres
                  <ChevronDown size={14} className={`transition-transform ${showFilters ? 'rotate-180' : ''}`} />
                </button>
              </div>

              {showFilters && (
                <div className="flex flex-wrap gap-4 mt-4 pt-4 border-t border-slate-100">
                  <div>
                    <label className="block text-xs font-medium text-slate-500 mb-1.5">Statut</label>
                    <select
                      value={statusFilter}
                      onChange={(e) => setStatusFilter(e.target.value as DocStatus | 'all')}
                      className="px-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-amber-400 bg-white"
                    >
                      <option value="all">Tous les statuts</option>
                      <option value="published">Publié</option>
                      <option value="draft">Brouillon</option>
                      <option value="under_review">En révision</option>
                      <option value="archived">Archivé</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-500 mb-1.5">Accès</label>
                    <select
                      value={accessFilter}
                      onChange={(e) => setAccessFilter(e.target.value as DocAccess | 'all')}
                      className="px-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-amber-400 bg-white"
                    >
                      <option value="all">Tous les accès</option>
                      <option value="public">Public</option>
                      <option value="federation_only">Fédération uniquement</option>
                      <option value="clubs">Clubs</option>
                      <option value="athletes">Athlètes</option>
                    </select>
                  </div>
                  {(statusFilter !== 'all' || accessFilter !== 'all' || search) && (
                    <div className="flex items-end">
                      <button
                        onClick={() => { setStatusFilter('all'); setAccessFilter('all'); setSearch(''); }}
                        className="flex items-center gap-1.5 px-3 py-2 text-sm text-slate-500 hover:text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors"
                      >
                        <X size={13} />
                        Réinitialiser
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Results count */}
            <div className="flex items-center justify-between mb-4">
              <p className="text-sm text-slate-500">
                <span className="font-semibold text-slate-700">{filtered.length}</span> document{filtered.length !== 1 ? 's' : ''} trouvé{filtered.length !== 1 ? 's' : ''}
              </p>
            </div>

            {/* Document Grid */}
            {filtered.length === 0 ? (
              <div className="bg-white rounded-xl border border-slate-200 p-16 text-center">
                <FolderOpen size={40} className="mx-auto mb-4 text-slate-300" />
                <p className="text-slate-500 font-medium">Aucun document trouvé</p>
                <p className="text-sm text-slate-400 mt-1">Modifiez vos filtres ou téléversez un nouveau document</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
                {filtered.map(doc => (
                  <DocCard
                    key={doc.id}
                    doc={doc}
                    onView={() => setDetailDoc(doc)}
                    onDelete={() => handleDelete(doc.id)}
                  />
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {showUpload && <UploadModal onClose={() => setShowUpload(false)} onUpload={handleUpload} />}
      {detailDoc && <DetailModal doc={detailDoc} onClose={() => setDetailDoc(null)} />}
    </div>
  );
}
