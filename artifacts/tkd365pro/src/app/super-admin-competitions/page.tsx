'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useSuperAdminGuard } from '@/hooks/useSuperAdminGuard';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { Trophy, Plus, Edit2, Trash2, Eye, Save, X, RefreshCw, Lock, Crown, Calendar, MapPin, Users, Tag, DollarSign, Layers, Search, CheckCircle2, Clock, AlertCircle, Globe, EyeOff, Swords, Star, FileText, Send } from 'lucide-react';

// ─── Types ────────────────────────────────────────────────────────────────────

type CompType = 'Kyorugi' | 'Poomsae' | 'Casse';
type CompStatus = 'brouillon' | 'publié' | 'en_cours' | 'terminée' | 'annulée';
type BracketType = 'élimination_directe' | 'double_élimination' | 'round_robin' | 'poules';

interface CompetitionCategory {
  id: string;
  name: string;
  ageGroup: string;
  weightClass: string;
  gender: 'M' | 'F' | 'Mixte';
  maxParticipants: number;
  fee: number;
}

interface CompetitionForm {
  name: string;
  type: CompType;
  status: CompStatus;
  dateStart: string;
  dateEnd: string;
  registrationDeadline: string;
  venue: string;
  city: string;
  level: string;
  organizer: string;
  bracketType: BracketType;
  categories: CompetitionCategory[];
  entryFee: number;
  description: string;
  maxParticipants: number;
}

interface Competition extends CompetitionForm {
  id: string;
  createdAt: string;
  updatedAt: string;
  participantsCount: number;
}

// ─── Constants ────────────────────────────────────────────────────────────────

const COMP_TYPES: CompType[] = ['Kyorugi', 'Poomsae', 'Casse'];
const COMP_STATUSES: { value: CompStatus; label: string; color: string; icon: React.ElementType }[] = [
  { value: 'brouillon', label: 'Brouillon', color: 'bg-gray-100 text-gray-600 border-gray-200', icon: FileText },
  { value: 'publié', label: 'Publié', color: 'bg-green-100 text-green-700 border-green-200', icon: Globe },
  { value: 'en_cours', label: 'En cours', color: 'bg-blue-100 text-blue-700 border-blue-200', icon: AlertCircle },
  { value: 'terminée', label: 'Terminée', color: 'bg-navy-100 text-navy-600 border-navy-200', icon: CheckCircle2 },
  { value: 'annulée', label: 'Annulée', color: 'bg-red-100 text-red-600 border-red-200', icon: X },
];
const BRACKET_TYPES: { value: BracketType; label: string }[] = [
  { value: 'élimination_directe', label: 'Élimination directe' },
  { value: 'double_élimination', label: 'Double élimination' },
  { value: 'round_robin', label: 'Round Robin' },
  { value: 'poules', label: 'Poules' },
];
const LEVELS = ['Local', 'Régional', 'National', 'International'];
const AGE_GROUPS = ['U8', 'U10', 'U12', 'U14', 'U16', 'U18', 'Junior', 'Senior', 'Vétéran'];
const WEIGHT_CLASSES_KYORUGI = ['-30kg', '-33kg', '-37kg', '-41kg', '-45kg', '-49kg', '-53kg', '-57kg', '-63kg', '-68kg', '-73kg', '-78kg', '+78kg'];
const WEIGHT_CLASSES_OTHER = ['Individuel', 'Paire', 'Équipe', 'Mixte', 'Vitesse', 'Puissance', 'Technique'];

const TYPE_CONFIG: Record<CompType, { icon: React.ElementType; color: string; bg: string; border: string }> = {
  Kyorugi: { icon: Swords, color: 'text-primary-700', bg: 'bg-primary-50', border: 'border-primary-200' },
  Poomsae: { icon: Star, color: 'text-purple-700', bg: 'bg-purple-50', border: 'border-purple-200' },
  Casse: { icon: Layers, color: 'text-secondary-700', bg: 'bg-secondary-50', border: 'border-secondary-200' },
};

const emptyForm = (): CompetitionForm => ({
  name: '',
  type: 'Kyorugi',
  status: 'brouillon',
  dateStart: '',
  dateEnd: '',
  registrationDeadline: '',
  venue: '',
  city: '',
  level: 'National',
  organizer: 'Fédération Nationale',
  bracketType: 'élimination_directe',
  categories: [],
  entryFee: 0,
  description: '',
  maxParticipants: 0,
});

const emptyCategory = (): CompetitionCategory => ({
  id: Math.random().toString(36).slice(2),
  name: '',
  ageGroup: 'Senior',
  weightClass: '-68kg',
  gender: 'M',
  maxParticipants: 32,
  fee: 0,
});

function formatDate(d?: string | null) {
  if (!d) return '—';
  return new Intl.DateTimeFormat('fr-CI', { timeZone: 'Africa/Abidjan', day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date(d));
}

function formatAmount(n: number) {
  return `${new Intl.NumberFormat('fr-FR').format(n)} FCFA`;
}

// ─── Live Preview Component ───────────────────────────────────────────────────

function CompetitionPreview({ form }: { form: CompetitionForm }) {
  const typeConf = TYPE_CONFIG[form.type];
  const TypeIcon = typeConf.icon;
  const statusConf = COMP_STATUSES.find((s) => s.value === form.status) || COMP_STATUSES[0];
  const StatusIcon = statusConf.icon;

  return (
    <div className="bg-white rounded-2xl border border-navy-100 card-shadow overflow-hidden">
      {/* Header band */}
      <div className={`px-5 py-3 flex items-center justify-between ${typeConf.bg} border-b ${typeConf.border}`}>
        <div className="flex items-center gap-2">
          <TypeIcon size={16} className={typeConf.color} />
          <span className={`text-xs font-700 ${typeConf.color}`}>{form.type}</span>
        </div>
        <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-600 border ${statusConf.color}`}>
          <StatusIcon size={11} />
          {statusConf.label}
        </span>
      </div>

      <div className="p-5">
        <h3 className="text-lg font-800 text-navy-900 mb-1 leading-tight">
          {form.name || <span className="text-navy-300 italic">Nom de la compétition</span>}
        </h3>
        {form.description && (
          <p className="text-xs text-navy-500 mb-3 line-clamp-2">{form.description}</p>
        )}

        <div className="grid grid-cols-2 gap-2.5 mb-4">
          <div className="flex items-start gap-2">
            <Calendar size={13} className="text-navy-400 mt-0.5 flex-shrink-0" />
            <div>
              <p className="text-[10px] text-navy-400 font-500">Dates</p>
              <p className="text-xs font-600 text-navy-700">
                {form.dateStart ? formatDate(form.dateStart) : '—'}
                {form.dateEnd && form.dateEnd !== form.dateStart ? ` → ${formatDate(form.dateEnd)}` : ''}
              </p>
            </div>
          </div>
          <div className="flex items-start gap-2">
            <MapPin size={13} className="text-navy-400 mt-0.5 flex-shrink-0" />
            <div>
              <p className="text-[10px] text-navy-400 font-500">Lieu</p>
              <p className="text-xs font-600 text-navy-700">{form.city || '—'}{form.venue ? `, ${form.venue}` : ''}</p>
            </div>
          </div>
          <div className="flex items-start gap-2">
            <Users size={13} className="text-navy-400 mt-0.5 flex-shrink-0" />
            <div>
              <p className="text-[10px] text-navy-400 font-500">Capacité</p>
              <p className="text-xs font-600 text-navy-700">{form.maxParticipants > 0 ? `${form.maxParticipants} participants` : '—'}</p>
            </div>
          </div>
          <div className="flex items-start gap-2">
            <DollarSign size={13} className="text-navy-400 mt-0.5 flex-shrink-0" />
            <div>
              <p className="text-[10px] text-navy-400 font-500">Frais d'entrée</p>
              <p className="text-xs font-600 text-navy-700">{form.entryFee > 0 ? formatAmount(form.entryFee) : 'Gratuit'}</p>
            </div>
          </div>
          <div className="flex items-start gap-2">
            <Layers size={13} className="text-navy-400 mt-0.5 flex-shrink-0" />
            <div>
              <p className="text-[10px] text-navy-400 font-500">Tableau</p>
              <p className="text-xs font-600 text-navy-700">{BRACKET_TYPES.find(b => b.value === form.bracketType)?.label || '—'}</p>
            </div>
          </div>
          <div className="flex items-start gap-2">
            <Tag size={13} className="text-navy-400 mt-0.5 flex-shrink-0" />
            <div>
              <p className="text-[10px] text-navy-400 font-500">Niveau</p>
              <p className="text-xs font-600 text-navy-700">{form.level || '—'}</p>
            </div>
          </div>
        </div>

        {/* Clôture inscriptions */}
        {form.registrationDeadline && (
          <div className="flex items-center gap-2 px-3 py-2 bg-amber-50 border border-amber-200 rounded-xl mb-4">
            <Clock size={12} className="text-amber-600 flex-shrink-0" />
            <p className="text-xs text-amber-700 font-500">
              Clôture des inscriptions : <span className="font-700">{formatDate(form.registrationDeadline)}</span>
            </p>
          </div>
        )}

        {/* Categories */}
        {form.categories.length > 0 && (
          <div>
            <p className="text-xs font-700 text-navy-600 uppercase tracking-wide mb-2">
              Catégories ({form.categories.length})
            </p>
            <div className="flex flex-wrap gap-1.5">
              {form.categories.map((cat) => (
                <span key={cat.id} className={`px-2 py-1 rounded-lg text-xs font-600 border ${typeConf.bg} ${typeConf.color} ${typeConf.border}`}>
                  {cat.name || `${cat.ageGroup} ${cat.weightClass} ${cat.gender}`}
                </span>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// ─── Category Row ─────────────────────────────────────────────────────────────

function CategoryRow({
  cat, index, compType, onChange, onRemove,
}: {
  cat: CompetitionCategory; index: number; compType: CompType;
  onChange: (cat: CompetitionCategory) => void; onRemove: () => void;
}) {
  const weightOptions = compType === 'Kyorugi' ? WEIGHT_CLASSES_KYORUGI : WEIGHT_CLASSES_OTHER;
  return (
    <div className="grid grid-cols-[auto_1fr_1fr_1fr_80px_80px_80px_32px] gap-2 items-center py-2.5 border-b border-navy-50 last:border-0">
      <span className="w-6 h-6 rounded-full bg-navy-100 text-navy-500 text-xs font-700 flex items-center justify-center flex-shrink-0">{index + 1}</span>
      <input
        value={cat.name}
        onChange={(e) => onChange({ ...cat, name: e.target.value })}
        placeholder="Nom catégorie"
        className="px-2.5 py-1.5 rounded-lg border border-navy-200 text-xs focus:outline-none focus:ring-2 focus:ring-primary-300"
      />
      <select
        value={cat.ageGroup}
        onChange={(e) => onChange({ ...cat, ageGroup: e.target.value })}
        className="px-2.5 py-1.5 rounded-lg border border-navy-200 text-xs focus:outline-none focus:ring-2 focus:ring-primary-300"
      >
        {AGE_GROUPS.map((g) => <option key={g} value={g}>{g}</option>)}
      </select>
      <select
        value={cat.weightClass}
        onChange={(e) => onChange({ ...cat, weightClass: e.target.value })}
        className="px-2.5 py-1.5 rounded-lg border border-navy-200 text-xs focus:outline-none focus:ring-2 focus:ring-primary-300"
      >
        {weightOptions.map((w) => <option key={w} value={w}>{w}</option>)}
      </select>
      <select
        value={cat.gender}
        onChange={(e) => onChange({ ...cat, gender: e.target.value as 'M' | 'F' | 'Mixte' })}
        className="px-2.5 py-1.5 rounded-lg border border-navy-200 text-xs focus:outline-none focus:ring-2 focus:ring-primary-300"
      >
        <option value="M">Hommes</option>
        <option value="F">Femmes</option>
        <option value="Mixte">Mixte</option>
      </select>
      <input
        type="number"
        value={cat.maxParticipants}
        onChange={(e) => onChange({ ...cat, maxParticipants: parseInt(e.target.value) || 0 })}
        placeholder="Max"
        className="px-2.5 py-1.5 rounded-lg border border-navy-200 text-xs focus:outline-none focus:ring-2 focus:ring-primary-300"
      />
      <input
        type="number"
        value={cat.fee}
        onChange={(e) => onChange({ ...cat, fee: parseFloat(e.target.value) || 0 })}
        placeholder="Frais"
        className="px-2.5 py-1.5 rounded-lg border border-navy-200 text-xs focus:outline-none focus:ring-2 focus:ring-primary-300"
      />
      <button onClick={onRemove} className="p-1.5 rounded-lg hover:bg-red-50 text-navy-300 hover:text-red-500 transition-colors">
        <X size={13} />
      </button>
    </div>
  );
}

// ─── Competition Row (list) ───────────────────────────────────────────────────

function CompetitionListRow({
  comp, onEdit, onDelete, onView,
}: {
  comp: Competition; onEdit: () => void; onDelete: () => void; onView: () => void;
}) {
  const typeConf = TYPE_CONFIG[comp.type];
  const TypeIcon = typeConf.icon;
  const statusConf = COMP_STATUSES.find((s) => s.value === comp.status) || COMP_STATUSES[0];
  const StatusIcon = statusConf.icon;

  return (
    <div className="flex items-center gap-4 px-5 py-3.5 border-b border-navy-50 hover:bg-navy-50/30 transition-colors group">
      <div className={`w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0 ${typeConf.bg} border ${typeConf.border}`}>
        <TypeIcon size={16} className={typeConf.color} />
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-sm font-700 text-navy-800 truncate">{comp.name}</p>
        <div className="flex items-center gap-3 mt-0.5">
          <span className="text-xs text-navy-400">{formatDate(comp.dateStart)}</span>
          <span className="text-xs text-navy-400">{comp.city}</span>
          <span className="text-xs text-navy-400">{comp.level}</span>
        </div>
      </div>
      <div className="flex items-center gap-2 flex-shrink-0">
        <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-600 border ${statusConf.color}`}>
          <StatusIcon size={10} />
          {statusConf.label}
        </span>
        <span className="text-xs text-navy-400">{comp.categories?.length || 0} cat.</span>
      </div>
      <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
        <button onClick={onView} className="p-1.5 rounded-lg hover:bg-blue-50 text-navy-400 hover:text-blue-600 transition-colors" title="Aperçu">
          <Eye size={14} />
        </button>
        <button onClick={onEdit} className="p-1.5 rounded-lg hover:bg-amber-50 text-navy-400 hover:text-amber-600 transition-colors" title="Modifier">
          <Edit2 size={14} />
        </button>
        <button onClick={onDelete} className="p-1.5 rounded-lg hover:bg-red-50 text-navy-400 hover:text-red-500 transition-colors" title="Supprimer">
          <Trash2 size={14} />
        </button>
      </div>
    </div>
  );
}

// ─── Delete Confirm Modal ─────────────────────────────────────────────────────

function DeleteModal({ comp, onClose, onConfirm }: { comp: Competition; onClose: () => void; onConfirm: () => void }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm p-6">
        <div className="flex items-center gap-3 mb-4">
          <div className="w-10 h-10 rounded-xl bg-red-100 flex items-center justify-center">
            <Trash2 size={18} className="text-red-600" />
          </div>
          <div>
            <h3 className="text-base font-700 text-navy-900">Supprimer la compétition</h3>
            <p className="text-xs text-navy-400">Cette action est irréversible</p>
          </div>
        </div>
        <p className="text-sm text-navy-600 mb-5">
          Êtes-vous sûr de vouloir supprimer <span className="font-700 text-navy-900">«{comp.name}»</span> ?
        </p>
        <div className="flex gap-3">
          <button onClick={onClose} className="flex-1 px-4 py-2.5 rounded-xl border border-navy-200 text-sm font-600 text-navy-600 hover:bg-navy-50 transition-colors">Annuler</button>
          <button onClick={onConfirm} className="flex-1 px-4 py-2.5 rounded-xl bg-red-500 hover:bg-red-600 text-white text-sm font-600 transition-colors">Supprimer</button>
        </div>
      </div>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function SuperAdminCompetitionsPage() {
  const { isSuperAdmin, profile } = useAuth();
  const { isAuthorized, isLoading: guardLoading } = useSuperAdminGuard();
  const { success, error, toasts, removeToast } = useToast();
  const supabase = createClient();

  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterStatus, setFilterStatus] = useState<CompStatus | 'all'>('all');
  const [filterType, setFilterType] = useState<CompType | 'all'>('all');

  // Form state
  const [mode, setMode] = useState<'list' | 'create' | 'edit' | 'view'>('list');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<CompetitionForm>(emptyForm());
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [deleteTarget, setDeleteTarget] = useState<Competition | null>(null);
  const [showPreview, setShowPreview] = useState(true);

  // ── Fetch competitions ──
  const fetchCompetitions = useCallback(async () => {
    setLoading(true);
    try {
      const { data, error: err } = await supabase
        .from('admin_competitions')
        .select('*')
        .order('created_at', { ascending: false });
      if (err) throw err;
      setCompetitions((data || []).map((d: any) => ({
        id: d.id,
        name: d.name,
        type: d.type,
        status: d.status,
        dateStart: d.date_start,
        dateEnd: d.date_end || '',
        registrationDeadline: d.registration_deadline || '',
        venue: d.venue || '',
        city: d.city || '',
        level: d.level || 'National',
        organizer: d.organizer || '',
        bracketType: d.bracket_type || 'élimination_directe',
        categories: d.categories || [],
        entryFee: d.entry_fee || 0,
        description: d.description || '',
        maxParticipants: d.max_participants || 0,
        createdAt: d.created_at,
        updatedAt: d.updated_at,
        participantsCount: d.participants_count || 0,
      })));
    } catch (e: any) {
      error(e?.message || 'Erreur chargement des compétitions');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchCompetitions(); }, []);

  // ── Validate ──
  const validate = (): boolean => {
    const errs: Record<string, string> = {};
    if (!form.name.trim()) errs.name = 'Le nom est requis';
    if (!form.dateStart) errs.dateStart = 'La date de début est requise';
    if (!form.city.trim()) errs.city = 'La ville est requise';
    if (!form.organizer.trim()) errs.organizer = "L'organisateur est requis";
    setFieldErrors(errs);
    return Object.keys(errs).length === 0;
  };

  // ── Save ──
  const handleSave = async (publish = false) => {
    if (!validate()) return;
    setSaving(true);
    try {
      const payload = {
        name: form.name.trim(),
        type: form.type,
        status: publish ? 'publié' : form.status,
        date_start: form.dateStart,
        date_end: form.dateEnd || null,
        registration_deadline: form.registrationDeadline || null,
        venue: form.venue || null,
        city: form.city.trim(),
        level: form.level,
        organizer: form.organizer.trim(),
        bracket_type: form.bracketType,
        categories: form.categories,
        entry_fee: form.entryFee,
        description: form.description || null,
        max_participants: form.maxParticipants,
        updated_at: new Date().toISOString(),
      };

      if (editingId) {
        const { error: err } = await supabase.from('admin_competitions').update(payload).eq('id', editingId);
        if (err) throw err;
        success(publish ? 'Compétition publiée avec succès' : 'Compétition mise à jour');
      } else {
        const { error: err } = await supabase.from('admin_competitions').insert({ ...payload, created_at: new Date().toISOString() });
        if (err) throw err;
        success(publish ? 'Compétition créée et publiée' : 'Compétition créée');
      }
      await fetchCompetitions();
      setMode('list');
      setEditingId(null);
      setForm(emptyForm());
    } catch (e: any) {
      error(e?.message || 'Erreur lors de la sauvegarde');
    } finally {
      setSaving(false);
    }
  };

  // ── Delete ──
  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      const { error: err } = await supabase.from('admin_competitions').delete().eq('id', deleteTarget.id);
      if (err) throw err;
      success(`Compétition «${deleteTarget.name}» supprimée`);
      setDeleteTarget(null);
      await fetchCompetitions();
    } catch (e: any) {
      error(e?.message || 'Erreur lors de la suppression');
    }
  };

  // ── Open edit ──
  const openEdit = (comp: Competition) => {
    setForm({
      name: comp.name, type: comp.type, status: comp.status,
      dateStart: comp.dateStart, dateEnd: comp.dateEnd,
      registrationDeadline: comp.registrationDeadline,
      venue: comp.venue, city: comp.city, level: comp.level,
      organizer: comp.organizer, bracketType: comp.bracketType,
      categories: comp.categories, entryFee: comp.entryFee,
      description: comp.description, maxParticipants: comp.maxParticipants,
    });
    setEditingId(comp.id);
    setMode('edit');
    setFieldErrors({});
  };

  // ── Category helpers ──
  const addCategory = () => setForm((f) => ({ ...f, categories: [...f.categories, emptyCategory()] }));
  const updateCategory = (idx: number, cat: CompetitionCategory) =>
    setForm((f) => ({ ...f, categories: f.categories.map((c, i) => (i === idx ? cat : c)) }));
  const removeCategory = (idx: number) =>
    setForm((f) => ({ ...f, categories: f.categories.filter((_, i) => i !== idx) }));

  // ── Filtered list ──
  const filtered = competitions.filter((c) => {
    const matchSearch = !searchQuery || c.name.toLowerCase().includes(searchQuery.toLowerCase()) || c.city.toLowerCase().includes(searchQuery.toLowerCase());
    const matchStatus = filterStatus === 'all' || c.status === filterStatus;
    const matchType = filterType === 'all' || c.type === filterType;
    return matchSearch && matchStatus && matchType;
  });

  // ── Access guard ──
  if (!isSuperAdmin) {
    return (
      <div className="min-h-screen bg-navy-50/30">
        <TopBar />
        <main className="max-w-screen-xl mx-auto px-4 py-16 flex flex-col items-center justify-center gap-4">
          <div className="w-16 h-16 rounded-2xl bg-red-100 flex items-center justify-center">
            <Lock size={28} className="text-red-500" />
          </div>
          <h1 className="text-xl font-800 text-navy-900">Accès réservé au Super Administrateur</h1>
          <p className="text-sm text-navy-500 text-center max-w-sm">Ce panneau est exclusivement accessible au Super Administrateur (TKD-0001).</p>
        </main>
      </div>
    );
  }

  if (guardLoading) {
    return (
      <div className="min-h-screen bg-navy-50/30">
        <TopBar />
        <main className="max-w-screen-xl mx-auto px-4 py-16 flex flex-col items-center justify-center gap-4">
          <div className="w-16 h-16 rounded-2xl bg-primary-100 flex items-center justify-center">
            <RefreshCw size={28} className="animate-spin text-primary-400" />
          </div>
          <h1 className="text-xl font-800 text-navy-900">Chargement...</h1>
        </main>
      </div>
    );
  }

  if (!isAuthorized) {
    return (
      <div className="min-h-screen bg-navy-50/30">
        <TopBar />
        <main className="max-w-screen-xl mx-auto px-4 py-16 flex flex-col items-center justify-center gap-4">
          <div className="w-16 h-16 rounded-2xl bg-red-100 flex items-center justify-center">
            <Lock size={28} className="text-red-500" />
          </div>
          <h1 className="text-xl font-800 text-navy-900">Accès refusé</h1>
          <p className="text-sm text-navy-500 text-center max-w-sm">Vous n'avez pas accès à cette page.</p>
        </main>
      </div>
    );
  }

  const isFormMode = mode === 'create' || mode === 'edit';

  return (
    <div className="min-h-screen bg-navy-50/30">
      <TopBar />
      <main className="max-w-screen-2xl mx-auto px-4 lg:px-8 xl:px-10 py-8">

        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-8">
          <div>
            <div className="flex items-center gap-2.5 mb-1">
              <div className="w-9 h-9 rounded-xl gradient-orange flex items-center justify-center">
                <Trophy size={18} className="text-white" />
              </div>
              <h1 className="text-2xl font-800 text-navy-900">
                {isFormMode ? (mode === 'create' ? 'Nouvelle compétition' : 'Modifier la compétition') : 'Gestion des Compétitions'}
              </h1>
            </div>
            <p className="text-sm text-navy-500 ml-11.5">
              {isFormMode ? 'Remplissez le formulaire et visualisez l\'aperçu en temps réel' : 'Créez, modifiez et publiez des compétitions avec synchronisation Supabase'}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <div className="flex items-center gap-2 px-3.5 py-2 bg-amber-50 border border-amber-200 rounded-xl text-amber-700 text-xs font-600">
              <Crown size={13} />
              Super Administrateur
            </div>
            {!isFormMode && (
              <button
                onClick={() => { setForm(emptyForm()); setEditingId(null); setMode('create'); setFieldErrors({}); }}
                className="flex items-center gap-2 px-4 py-2 rounded-xl gradient-orange text-white text-sm font-600 hover:opacity-90 transition-all"
              >
                <Plus size={15} />
                Nouvelle compétition
              </button>
            )}
            {isFormMode && (
              <button
                onClick={() => { setMode('list'); setEditingId(null); setForm(emptyForm()); }}
                className="flex items-center gap-2 px-4 py-2 rounded-xl border border-navy-200 text-sm font-600 text-navy-600 hover:bg-navy-50 transition-colors"
              >
                <X size={15} />
                Annuler
              </button>
            )}
          </div>
        </div>

        {/* ── LIST MODE ── */}
        {mode === 'list' && (
          <div className="bg-white rounded-2xl border border-navy-100 card-shadow overflow-hidden">
            {/* Filters */}
            <div className="px-5 py-4 border-b border-navy-100 flex flex-col sm:flex-row gap-3">
              <div className="relative flex-1">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
                <input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Rechercher une compétition..."
                  className="w-full pl-9 pr-4 py-2 rounded-xl border border-navy-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary-300"
                />
              </div>
              <select
                value={filterStatus}
                onChange={(e) => setFilterStatus(e.target.value as CompStatus | 'all')}
                className="px-3 py-2 rounded-xl border border-navy-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary-300"
              >
                <option value="all">Tous les statuts</option>
                {COMP_STATUSES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
              </select>
              <select
                value={filterType}
                onChange={(e) => setFilterType(e.target.value as CompType | 'all')}
                className="px-3 py-2 rounded-xl border border-navy-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary-300"
              >
                <option value="all">Tous les types</option>
                {COMP_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
              </select>
            </div>

            {loading ? (
              <div className="flex items-center justify-center py-16">
                <RefreshCw size={22} className="animate-spin text-primary-400" />
              </div>
            ) : filtered.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-16 gap-3 text-navy-400">
                <Trophy size={32} />
                <p className="text-sm font-500">Aucune compétition trouvée</p>
                <button
                  onClick={() => { setForm(emptyForm()); setEditingId(null); setMode('create'); setFieldErrors({}); }}
                  className="flex items-center gap-2 px-4 py-2 rounded-xl gradient-orange text-white text-sm font-600 hover:opacity-90 transition-all mt-2"
                >
                  <Plus size={14} />
                  Créer la première compétition
                </button>
              </div>
            ) : (
              <div>
                <div className="px-5 py-2.5 bg-navy-50/40 border-b border-navy-100 grid grid-cols-[36px_1fr_auto_auto] gap-4 items-center">
                  <span />
                  <span className="text-xs font-700 text-navy-500 uppercase tracking-wide">Compétition</span>
                  <span className="text-xs font-700 text-navy-500 uppercase tracking-wide">Statut</span>
                  <span className="w-24" />
                </div>
                {filtered.map((comp) => (
                  <CompetitionListRow
                    key={comp.id}
                    comp={comp}
                    onEdit={() => openEdit(comp)}
                    onDelete={() => setDeleteTarget(comp)}
                    onView={() => { openEdit(comp); setMode('view'); }}
                  />
                ))}
              </div>
            )}
          </div>
        )}

        {/* ── FORM MODE ── */}
        {isFormMode && (
          <div className={`grid gap-6 ${showPreview ? 'grid-cols-1 xl:grid-cols-[1fr_380px]' : 'grid-cols-1'}`}>
            {/* Form */}
            <div className="space-y-5">
              {/* Basic Info */}
              <div className="bg-white rounded-2xl border border-navy-100 card-shadow p-6">
                <h2 className="text-sm font-700 text-navy-800 mb-4 flex items-center gap-2">
                  <Trophy size={15} className="text-primary-500" />
                  Informations générales
                </h2>
                <div className="space-y-4">
                  <div>
                    <label className="block text-xs font-600 text-navy-700 mb-1.5">Nom de la compétition <span className="text-red-500">*</span></label>
                    <input
                      value={form.name}
                      onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                      placeholder="ex: Championnat National Kyorugi U18"
                      className={`w-full px-3.5 py-2.5 rounded-xl border text-sm focus:outline-none focus:ring-2 focus:ring-primary-300 transition-all ${fieldErrors.name ? 'border-red-300 bg-red-50' : 'border-navy-200'}`}
                    />
                    {fieldErrors.name && <p className="text-xs text-red-500 mt-1">{fieldErrors.name}</p>}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div>
                      <label className="block text-xs font-600 text-navy-700 mb-1.5">Type</label>
                      <select
                        value={form.type}
                        onChange={(e) => setForm((f) => ({ ...f, type: e.target.value as CompType }))}
                        className="w-full px-3.5 py-2.5 rounded-xl border border-navy-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary-300"
                      >
                        {COMP_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-600 text-navy-700 mb-1.5">Statut</label>
                      <select
                        value={form.status}
                        onChange={(e) => setForm((f) => ({ ...f, status: e.target.value as CompStatus }))}
                        className="w-full px-3.5 py-2.5 rounded-xl border border-navy-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary-300"
                      >
                        {COMP_STATUSES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-600 text-navy-700 mb-1.5">Niveau</label>
                      <select
                        value={form.level}
                        onChange={(e) => setForm((f) => ({ ...f, level: e.target.value }))}
                        className="w-full px-3.5 py-2.5 rounded-xl border border-navy-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary-300"
                      >
                        {LEVELS.map((l) => <option key={l} value={l}>{l}</option>)}
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-600 text-navy-700 mb-1.5">Description</label>
                    <textarea
                      value={form.description}
                      onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
                      rows={2}
                      placeholder="Description optionnelle..."
                      className="w-full px-3.5 py-2.5 rounded-xl border border-navy-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary-300 resize-none"
                    />
                  </div>
                </div>
              </div>

              {/* Dates */}
              <div className="bg-white rounded-2xl border border-navy-100 card-shadow p-6">
                <h2 className="text-sm font-700 text-navy-800 mb-4 flex items-center gap-2">
                  <Calendar size={15} className="text-primary-500" />
                  Dates
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs font-600 text-navy-700 mb-1.5">Date de début <span className="text-red-500">*</span></label>
                    <input
                      type="date"
                      value={form.dateStart}
                      onChange={(e) => setForm((f) => ({ ...f, dateStart: e.target.value }))}
                      className={`w-full px-3.5 py-2.5 rounded-xl border text-sm focus:outline-none focus:ring-2 focus:ring-primary-300 ${fieldErrors.dateStart ? 'border-red-300 bg-red-50' : 'border-navy-200'}`}
                    />
                    {fieldErrors.dateStart && <p className="text-xs text-red-500 mt-1">{fieldErrors.dateStart}</p>}
                  </div>
                  <div>
                    <label className="block text-xs font-600 text-navy-700 mb-1.5">Date de fin</label>
                    <input
                      type="date"
                      value={form.dateEnd}
                      onChange={(e) => setForm((f) => ({ ...f, dateEnd: e.target.value }))}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-navy-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary-300"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-600 text-navy-700 mb-1.5">Clôture inscriptions</label>
                    <input
                      type="date"
                      value={form.registrationDeadline}
                      onChange={(e) => setForm((f) => ({ ...f, registrationDeadline: e.target.value }))}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-navy-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary-300"
                    />
                  </div>
                </div>
              </div>

              {/* Location */}
              <div className="bg-white rounded-2xl border border-navy-100 card-shadow p-6">
                <h2 className="text-sm font-700 text-navy-800 mb-4 flex items-center gap-2">
                  <MapPin size={15} className="text-primary-500" />
                  Lieu & Organisation
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-600 text-navy-700 mb-1.5">Ville <span className="text-red-500">*</span></label>
                    <input
                      value={form.city}
                      onChange={(e) => setForm((f) => ({ ...f, city: e.target.value }))}
                      list="ci-municipalities"
                      placeholder="Commune"
                      className={`w-full px-3.5 py-2.5 rounded-xl border text-sm focus:outline-none focus:ring-2 focus:ring-primary-300 ${fieldErrors.city ? 'border-red-300 bg-red-50' : 'border-navy-200'}`}
                    />
                    {fieldErrors.city && <p className="text-xs text-red-500 mt-1">{fieldErrors.city}</p>}
                  </div>
                  <div>
                    <label className="block text-xs font-600 text-navy-700 mb-1.5">Salle / Complexe</label>
                    <input
                      value={form.venue}
                      onChange={(e) => setForm((f) => ({ ...f, venue: e.target.value }))}
                      placeholder="ex: Salle Omnisports El Menzah"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-navy-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary-300"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-600 text-navy-700 mb-1.5">Organisateur <span className="text-red-500">*</span></label>
                    <input
                      value={form.organizer}
                      onChange={(e) => setForm((f) => ({ ...f, organizer: e.target.value }))}
                      placeholder="ex: Fédération Nationale"
                      className={`w-full px-3.5 py-2.5 rounded-xl border text-sm focus:outline-none focus:ring-2 focus:ring-primary-300 ${fieldErrors.organizer ? 'border-red-300 bg-red-50' : 'border-navy-200'}`}
                    />
                    {fieldErrors.organizer && <p className="text-xs text-red-500 mt-1">{fieldErrors.organizer}</p>}
                  </div>
                  <div>
                    <label className="block text-xs font-600 text-navy-700 mb-1.5">Capacité max</label>
                    <input
                      type="number"
                      value={form.maxParticipants}
                      onChange={(e) => setForm((f) => ({ ...f, maxParticipants: parseInt(e.target.value) || 0 }))}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-navy-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary-300"
                    />
                  </div>
                </div>
              </div>

              {/* Brackets & Fees */}
              <div className="bg-white rounded-2xl border border-navy-100 card-shadow p-6">
                <h2 className="text-sm font-700 text-navy-800 mb-4 flex items-center gap-2">
                  <Layers size={15} className="text-primary-500" />
                  Tableau & Frais
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-600 text-navy-700 mb-1.5">Type de tableau</label>
                    <select
                      value={form.bracketType}
                      onChange={(e) => setForm((f) => ({ ...f, bracketType: e.target.value as BracketType }))}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-navy-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary-300"
                    >
                      {BRACKET_TYPES.map((b) => <option key={b.value} value={b.value}>{b.label}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-600 text-navy-700 mb-1.5">Frais d'entrée (FCFA)</label>
                    <input
                      type="number"
                      step="0.5"
                      value={form.entryFee}
                      onChange={(e) => setForm((f) => ({ ...f, entryFee: parseFloat(e.target.value) || 0 }))}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-navy-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary-300"
                    />
                  </div>
                </div>
              </div>

              {/* Categories */}
              <div className="bg-white rounded-2xl border border-navy-100 card-shadow p-6">
                <div className="flex items-center justify-between mb-4">
                  <h2 className="text-sm font-700 text-navy-800 flex items-center gap-2">
                    <Tag size={15} className="text-primary-500" />
                    Catégories ({form.categories.length})
                  </h2>
                  <button
                    onClick={addCategory}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg gradient-orange text-white text-xs font-600 hover:opacity-90 transition-all"
                  >
                    <Plus size={12} />
                    Ajouter
                  </button>
                </div>

                {form.categories.length === 0 ? (
                  <div className="flex flex-col items-center justify-center py-8 gap-2 text-navy-400 border-2 border-dashed border-navy-200 rounded-xl">
                    <Tag size={20} />
                    <p className="text-sm">Aucune catégorie définie</p>
                    <button onClick={addCategory} className="text-xs text-primary-500 font-600 hover:underline">+ Ajouter une catégorie</button>
                  </div>
                ) : (
                  <div>
                    <div className="grid grid-cols-[auto_1fr_1fr_1fr_80px_80px_80px_32px] gap-2 items-center pb-2 border-b border-navy-100 mb-1">
                      <span />
                      {['Nom', 'Âge', 'Poids/Discipline', 'Genre', 'Max', 'Frais (FCFA)', ''].map((h, i) => (
                        <span key={i} className="text-[10px] font-700 text-navy-400 uppercase tracking-wide">{h}</span>
                      ))}
                    </div>
                    {form.categories.map((cat, idx) => (
                      <CategoryRow
                        key={cat.id}
                        cat={cat}
                        index={idx}
                        compType={form.type}
                        onChange={(c) => updateCategory(idx, c)}
                        onRemove={() => removeCategory(idx)}
                      />
                    ))}
                  </div>
                )}
              </div>

              {/* Action Buttons */}
              <div className="flex flex-col sm:flex-row gap-3">
                <button
                  onClick={() => handleSave(false)}
                  disabled={saving}
                  className="flex-1 flex items-center justify-center gap-2 px-5 py-3 rounded-xl border border-navy-200 text-sm font-600 text-navy-700 hover:bg-navy-50 transition-colors disabled:opacity-60"
                >
                  {saving ? <RefreshCw size={15} className="animate-spin" /> : <Save size={15} />}
                  Enregistrer comme brouillon
                </button>
                <button
                  onClick={() => handleSave(true)}
                  disabled={saving}
                  className="flex-1 flex items-center justify-center gap-2 px-5 py-3 rounded-xl gradient-orange text-white text-sm font-700 hover:opacity-90 transition-all disabled:opacity-60"
                >
                  {saving ? <RefreshCw size={15} className="animate-spin" /> : <Send size={15} />}
                  Publier la compétition
                </button>
              </div>
            </div>

            {/* Live Preview */}
            {showPreview && (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-700 text-navy-700 flex items-center gap-2">
                    <Eye size={14} className="text-navy-400" />
                    Aperçu en direct
                  </h2>
                  <button
                    onClick={() => setShowPreview(false)}
                    className="p-1.5 rounded-lg hover:bg-navy-100 text-navy-400 transition-colors"
                    title="Masquer l'aperçu"
                  >
                    <EyeOff size={14} />
                  </button>
                </div>
                <CompetitionPreview form={form} />
              </div>
            )}
            {!showPreview && isFormMode && (
              <button
                onClick={() => setShowPreview(true)}
                className="fixed bottom-6 right-6 flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white border border-navy-200 shadow-lg text-sm font-600 text-navy-700 hover:bg-navy-50 transition-colors z-30"
              >
                <Eye size={14} />
                Aperçu
              </button>
            )}
          </div>
        )}
      </main>

      {deleteTarget && (
        <DeleteModal comp={deleteTarget} onClose={() => setDeleteTarget(null)} onConfirm={handleDelete} />
      )}

      <ToastContainer toasts={toasts} onRemove={removeToast} />
    </div>
  );
}
