'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { GraduationCap, Plus, Search, Calendar, MapPin, X, Users, Award, CheckCircle2, XCircle, Clock, RefreshCw, CheckCheck, Ban, Pencil, Trash2, Filter, List, LayoutGrid, UserCheck, BookOpen, DollarSign,  } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { createClient } from '@/lib/supabase/client';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { formatCurrencyXOF } from '@/lib/countryProfile';

// ─── Types ────────────────────────────────────────────────────────────────────

type StageStatus = 'planifié' | 'en cours' | 'terminé' | 'annulé';
type StageType = 'Kyorugi' | 'Poomsae' | 'Casse' | 'Arbitrage' | 'Coaching' | 'Multidiscipline';
type StageLevel = 'Club' | 'Régional' | 'National' | 'International';
type RegStatus = 'en attente' | 'confirmé' | 'présent' | 'absent' | 'annulé';

interface TechnicalStage {
  id: string;
  title: string;
  stage_type: StageType;
  level: StageLevel;
  status: StageStatus;
  start_date: string;
  end_date: string;
  location: string;
  organizer: string;
  instructor: string;
  max_participants: number;
  description: string;
  certification_level?: string;
  price?: number;
  target_audience?: string;
  created_by?: string;
  created_at?: string;
  registrationCount?: number;
}

interface StageRegistration {
  id: string;
  stage_id: string;
  user_id?: string;
  participant_name: string;
  participant_email?: string;
  club_name?: string;
  belt_level?: string;
  role_label?: string;
  status: RegStatus;
  notes?: string;
  registered_at?: string;
  confirmed_at?: string;
}

// ─── Config ───────────────────────────────────────────────────────────────────

const STATUS_CFG: Record<StageStatus, { label: string; color: string; bg: string; icon: React.ReactNode }> = {
  'planifié':  { label: 'Planifié',  color: 'text-blue-700',    bg: 'bg-blue-50 border-blue-200',    icon: <Clock size={11} /> },
  'en cours':  { label: 'En cours',  color: 'text-emerald-700', bg: 'bg-emerald-50 border-emerald-200', icon: <RefreshCw size={11} /> },
  'terminé':   { label: 'Terminé',   color: 'text-slate-600',   bg: 'bg-slate-50 border-slate-200',  icon: <CheckCheck size={11} /> },
  'annulé':    { label: 'Annulé',    color: 'text-red-700',     bg: 'bg-red-50 border-red-200',      icon: <Ban size={11} /> },
};

const REG_STATUS_CFG: Record<RegStatus, { label: string; color: string; bg: string }> = {
  'en attente': { label: 'En attente', color: 'text-amber-700',   bg: 'bg-amber-50' },
  'confirmé':   { label: 'Confirmé',   color: 'text-emerald-700', bg: 'bg-emerald-50' },
  'présent':    { label: 'Présent',    color: 'text-teal-700',    bg: 'bg-teal-50' },
  'absent':     { label: 'Absent',     color: 'text-red-700',     bg: 'bg-red-50' },
  'annulé':     { label: 'Annulé',     color: 'text-slate-600',   bg: 'bg-slate-100' },
};

const TYPE_COLORS: Record<StageType, string> = {
  Kyorugi:       'bg-red-100 text-red-700',
  Poomsae:       'bg-blue-100 text-blue-700',
  Casse:         'bg-yellow-100 text-yellow-700',
  Arbitrage:     'bg-purple-100 text-purple-700',
  Coaching:      'bg-orange-100 text-orange-700',
  Multidiscipline: 'bg-teal-100 text-teal-700',
};

const LEVEL_COLORS: Record<StageLevel, string> = {
  Club:          'bg-slate-50 text-slate-700 border-slate-200',
  Régional:      'bg-sky-50 text-sky-700 border-sky-200',
  National:      'bg-indigo-50 text-indigo-700 border-indigo-200',
  International: 'bg-amber-50 text-amber-700 border-amber-200',
};

const STAGE_TYPES: StageType[] = ['Kyorugi', 'Poomsae', 'Casse', 'Arbitrage', 'Coaching', 'Multidiscipline'];
const STAGE_LEVELS: StageLevel[] = ['Club', 'Régional', 'National', 'International'];
const STAGE_STATUSES: StageStatus[] = ['planifié', 'en cours', 'terminé', 'annulé'];

// ─── Helpers ──────────────────────────────────────────────────────────────────

function isSchemaError(error: any): boolean {
  if (!error) return false;
  if (error.code && typeof error.code === 'string') {
    const cls = error.code.substring(0, 2);
    if (cls === '42' || cls === '08') return true;
    if (cls === '23') return false;
  }
  if (error.message) {
    return /relation.*does not exist|column.*does not exist|function.*does not exist|syntax error/i.test(error.message);
  }
  return false;
}

// ─── Stage Form Modal ─────────────────────────────────────────────────────────

interface StageFormProps {
  stage?: TechnicalStage | null;
  onClose: () => void;
  onSaved: () => void;
}

function StageFormModal({ stage, onClose, onSaved }: StageFormProps) {
  const { user } = useAuth();
  const { addToast } = useToast();
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    title: stage?.title ?? '',
    stage_type: stage?.stage_type ?? 'Kyorugi' as StageType,
    level: stage?.level ?? 'Régional' as StageLevel,
    status: stage?.status ?? 'planifié' as StageStatus,
    start_date: stage?.start_date ?? '',
    end_date: stage?.end_date ?? '',
    location: stage?.location ?? '',
    organizer: stage?.organizer ?? '',
    instructor: stage?.instructor ?? '',
    max_participants: stage?.max_participants ?? 30,
    description: stage?.description ?? '',
    certification_level: stage?.certification_level ?? '',
    price: stage?.price ?? 0,
    target_audience: stage?.target_audience ?? '',
  });

  function setField(key: string, value: any) {
    setForm(prev => ({ ...prev, [key]: value }));
  }

  async function handleSave() {
    if (!form.title.trim() || !form.start_date || !form.location.trim()) {
      addToast('Veuillez remplir les champs obligatoires (titre, date, lieu).', 'error');
      return;
    }
    setSaving(true);
    try {
      const supabase = createClient();
      const payload = { ...form, created_by: user?.id };
      if (stage?.id) {
        const { error } = await supabase.from('technical_stages').update(payload).eq('id', stage.id);
        if (error) {
          if (isSchemaError(error)) throw error;
          addToast(error.message, 'error');
          return;
        }
      } else {
        const { error } = await supabase.from('technical_stages').insert(payload);
        if (error) {
          if (isSchemaError(error)) throw error;
          addToast(error.message, 'error');
          return;
        }
      }
      addToast(stage?.id ? 'Stage modifié avec succès.' : 'Stage créé avec succès.', 'success');
      onSaved();
      onClose();
    } catch (err: any) {
      addToast(err.message ?? 'Erreur inattendue.', 'error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-navy-900/50 backdrop-blur-sm">
      <div className="bg-white rounded-t-2xl sm:rounded-2xl w-full sm:max-w-2xl max-h-[90vh] flex flex-col shadow-2xl">
        <div className="flex items-center justify-between p-6 border-b border-navy-100">
          <div>
            <h2 className="text-lg font-700 text-navy-900">{stage?.id ? 'Modifier le stage' : 'Créer un stage technique'}</h2>
            <p className="text-xs text-navy-500 mt-0.5">Renseignez les informations du stage</p>
          </div>
          <button onClick={onClose} className="p-2 rounded-lg hover:bg-navy-100 text-navy-500 transition-colors"><X size={18} /></button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {/* Title */}
          <div>
            <label className="block text-xs font-600 text-navy-600 mb-1.5">Titre du stage <span className="text-red-500">*</span></label>
            <input
              value={form.title}
              onChange={e => setField('title', e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300"
              placeholder="Ex: Stage Kyorugi — Techniques Avancées"
            />
          </div>

          {/* Type + Level */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-600 text-navy-600 mb-1.5">Type</label>
              <select value={form.stage_type} onChange={e => setField('stage_type', e.target.value)} className="w-full px-3 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white">
                {STAGE_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-600 text-navy-600 mb-1.5">Niveau</label>
              <select value={form.level} onChange={e => setField('level', e.target.value)} className="w-full px-3 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white">
                {STAGE_LEVELS.map(l => <option key={l} value={l}>{l}</option>)}
              </select>
            </div>
          </div>

          {/* Status */}
          <div>
            <label className="block text-xs font-600 text-navy-600 mb-1.5">Statut</label>
            <select value={form.status} onChange={e => setField('status', e.target.value)} className="w-full px-3 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white">
              {STAGE_STATUSES.map(s => <option key={s} value={s}>{STATUS_CFG[s].label}</option>)}
            </select>
          </div>

          {/* Dates */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-600 text-navy-600 mb-1.5">Date de début <span className="text-red-500">*</span></label>
              <input type="date" value={form.start_date} onChange={e => setField('start_date', e.target.value)} className="w-full px-3 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300" />
            </div>
            <div>
              <label className="block text-xs font-600 text-navy-600 mb-1.5">Date de fin</label>
              <input type="date" value={form.end_date} onChange={e => setField('end_date', e.target.value)} className="w-full px-3 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300" />
            </div>
          </div>

          {/* Location */}
          <div>
            <label className="block text-xs font-600 text-navy-600 mb-1.5">Lieu <span className="text-red-500">*</span></label>
            <input value={form.location} onChange={e => setField('location', e.target.value)} className="w-full px-3 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300" placeholder="Salle, ville..." />
          </div>

          {/* Organizer + Instructor */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-600 text-navy-600 mb-1.5">Organisateur</label>
              <input value={form.organizer} onChange={e => setField('organizer', e.target.value)} className="w-full px-3 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300" placeholder="Fédération, Ligue..." />
            </div>
            <div>
              <label className="block text-xs font-600 text-navy-600 mb-1.5">Formateur</label>
              <input value={form.instructor} onChange={e => setField('instructor', e.target.value)} className="w-full px-3 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300" placeholder="Nom du formateur..." />
            </div>
          </div>

          {/* Max participants + Price */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-600 text-navy-600 mb-1.5">Places max</label>
              <input type="number" min={1} value={form.max_participants} onChange={e => setField('max_participants', parseInt(e.target.value) || 30)} className="w-full px-3 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300" />
            </div>
            <div>
              <label className="block text-xs font-600 text-navy-600 mb-1.5">Frais d'inscription (FCFA)</label>
              <input type="number" min={0} value={form.price} onChange={e => setField('price', parseFloat(e.target.value) || 0)} className="w-full px-3 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300" />
            </div>
          </div>

          {/* Certification */}
          <div>
            <label className="block text-xs font-600 text-navy-600 mb-1.5">Certification délivrée</label>
            <input value={form.certification_level} onChange={e => setField('certification_level', e.target.value)} className="w-full px-3 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300" placeholder="Ex: Certificat National Kyorugi..." />
          </div>

          {/* Target audience */}
          <div>
            <label className="block text-xs font-600 text-navy-600 mb-1.5">Public cible</label>
            <input value={form.target_audience} onChange={e => setField('target_audience', e.target.value)} className="w-full px-3 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300" placeholder="Ex: Ceintures noires 1er Dan et plus..." />
          </div>

          {/* Description */}
          <div>
            <label className="block text-xs font-600 text-navy-600 mb-1.5">Description</label>
            <textarea rows={3} value={form.description} onChange={e => setField('description', e.target.value)} className="w-full px-3 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300 resize-none" placeholder="Décrivez le contenu et les objectifs du stage..." />
          </div>
        </div>

        <div className="p-4 border-t border-navy-100 flex justify-end gap-3">
          <button onClick={onClose} className="px-4 py-2 rounded-lg bg-navy-100 text-navy-700 text-sm font-500 hover:bg-navy-200 transition-colors">Annuler</button>
          <button onClick={handleSave} disabled={saving} className="flex items-center gap-2 px-5 py-2 rounded-lg gradient-orange text-white text-sm font-600 hover:opacity-90 transition-all disabled:opacity-60">
            {saving ? <RefreshCw size={14} className="animate-spin" /> : <CheckCircle2 size={14} />}
            {stage?.id ? 'Enregistrer' : 'Créer le stage'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Registration Modal ───────────────────────────────────────────────────────

function RegisterModal({ stage, onClose, onSaved }: { stage: TechnicalStage; onClose: () => void; onSaved: () => void }) {
  const { user, profile } = useAuth();
  const { addToast } = useToast();
  const [saving, setSaving] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [form, setForm] = useState({
    participant_name: profile?.fullName ?? '',
    participant_email: profile?.email ?? '',
    club_name: '',
    belt_level: '',
    role_label: '',
    notes: '',
  });

  async function handleSubmit() {
    if (!form.participant_name.trim()) {
      addToast('Veuillez saisir votre nom.', 'error');
      return;
    }
    setSaving(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.from('stage_registrations').insert({
        stage_id: stage.id,
        user_id: user?.id,
        ...form,
        status: 'en attente',
      });
      if (error) {
        if (isSchemaError(error)) throw error;
        addToast(error.message, 'error');
        return;
      }
      setSubmitted(true);
      onSaved();
    } catch (err: any) {
      addToast(err.message ?? 'Erreur inattendue.', 'error');
    } finally {
      setSaving(false);
    }
  }

  if (submitted) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-navy-900/50 backdrop-blur-sm">
        <div className="bg-white rounded-2xl w-full max-w-md shadow-2xl p-8 text-center">
          <div className="w-16 h-16 rounded-full bg-emerald-100 flex items-center justify-center mx-auto mb-4">
            <CheckCircle2 size={32} className="text-emerald-600" />
          </div>
          <h3 className="text-lg font-700 text-navy-900 mb-2">Inscription envoyée !</h3>
          <p className="text-sm text-navy-500 mb-4">Votre demande d'inscription à <span className="font-600 text-navy-800">«{stage.title}»</span> a été soumise.</p>
          <p className="text-xs text-navy-400 mb-6">Vous serez notifié dès validation par l'organisateur.</p>
          <button onClick={onClose} className="px-6 py-2.5 rounded-xl gradient-orange text-white text-sm font-600 hover:opacity-90 transition-all">Fermer</button>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-navy-900/50 backdrop-blur-sm">
      <div className="bg-white rounded-t-2xl sm:rounded-2xl w-full sm:max-w-md shadow-2xl">
        <div className="flex items-center justify-between p-6 border-b border-navy-100">
          <div>
            <h2 className="text-lg font-700 text-navy-900">S'inscrire au stage</h2>
            <p className="text-xs text-navy-500 mt-0.5 truncate max-w-xs">{stage.title}</p>
          </div>
          <button onClick={onClose} className="p-2 rounded-lg hover:bg-navy-100 text-navy-500 transition-colors"><X size={18} /></button>
        </div>
        <div className="p-6 space-y-4 max-h-[65vh] overflow-y-auto">
          <div className="p-3 bg-navy-50 rounded-xl border border-navy-200 space-y-1.5">
            <div className="flex items-center gap-2 text-xs text-navy-600"><Calendar size={11} className="text-primary-400" /><span>{stage.start_date}{stage.end_date && stage.end_date !== stage.start_date ? ` → ${stage.end_date}` : ''}</span></div>
            <div className="flex items-center gap-2 text-xs text-navy-600"><MapPin size={11} className="text-primary-400" /><span>{stage.location}</span></div>
            <div className="flex items-center gap-2 text-xs text-navy-600"><Users size={11} className="text-primary-400" /><span>{stage.registrationCount ?? 0}/{stage.max_participants} places</span></div>
            {stage.price && stage.price > 0 && <div className="flex items-center gap-2 text-xs text-navy-600"><DollarSign size={11} className="text-primary-400" /><span>{formatCurrencyXOF(stage.price)}</span></div>}
          </div>
          <div>
            <label className="block text-xs font-600 text-navy-600 mb-1.5">Nom complet <span className="text-red-500">*</span></label>
            <input value={form.participant_name} onChange={e => setForm(p => ({ ...p, participant_name: e.target.value }))} className="w-full px-3 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300" placeholder="Votre nom complet" />
          </div>
          <div>
            <label className="block text-xs font-600 text-navy-600 mb-1.5">Email</label>
            <input type="email" value={form.participant_email} onChange={e => setForm(p => ({ ...p, participant_email: e.target.value }))} className="w-full px-3 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300" placeholder="votre@email.com" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-600 text-navy-600 mb-1.5">Club</label>
              <input value={form.club_name} onChange={e => setForm(p => ({ ...p, club_name: e.target.value }))} className="w-full px-3 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300" placeholder="Nom du club" />
            </div>
            <div>
              <label className="block text-xs font-600 text-navy-600 mb-1.5">Grade / Ceinture</label>
              <input value={form.belt_level} onChange={e => setForm(p => ({ ...p, belt_level: e.target.value }))} className="w-full px-3 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300" placeholder="Ex: 1er Dan" />
            </div>
          </div>
          <div>
            <label className="block text-xs font-600 text-navy-600 mb-1.5">Rôle / Fonction</label>
            <input value={form.role_label} onChange={e => setForm(p => ({ ...p, role_label: e.target.value }))} className="w-full px-3 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300" placeholder="Athlète, Coach, Arbitre..." />
          </div>
          <div>
            <label className="block text-xs font-600 text-navy-600 mb-1.5">Notes (optionnel)</label>
            <textarea rows={2} value={form.notes} onChange={e => setForm(p => ({ ...p, notes: e.target.value }))} className="w-full px-3 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300 resize-none" placeholder="Informations complémentaires..." />
          </div>
        </div>
        <div className="p-4 border-t border-navy-100 flex justify-end gap-3">
          <button onClick={onClose} className="px-4 py-2 rounded-lg bg-navy-100 text-navy-700 text-sm font-500 hover:bg-navy-200 transition-colors">Annuler</button>
          <button onClick={handleSubmit} disabled={saving} className="flex items-center gap-2 px-4 py-2 rounded-lg gradient-orange text-white text-sm font-600 hover:opacity-90 transition-all disabled:opacity-60">
            {saving ? <RefreshCw size={14} className="animate-spin" /> : <UserCheck size={14} />}
            Envoyer ma demande
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Participants Panel ───────────────────────────────────────────────────────

function ParticipantsPanel({ stage, onClose }: { stage: TechnicalStage; onClose: () => void }) {
  const { addToast } = useToast();
  const [registrations, setRegistrations] = useState<StageRegistration[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<RegStatus | 'tous'>('tous');

  const loadRegistrations = useCallback(async () => {
    setLoading(true);
    try {
      const supabase = createClient();
      const { data, error } = await supabase
        .from('stage_registrations')
        .select('*')
        .eq('stage_id', stage.id)
        .order('registered_at', { ascending: false });
      if (error) {
        if (isSchemaError(error)) throw error;
        addToast(error.message, 'error');
        return;
      }
      setRegistrations(data ?? []);
    } catch (err: any) {
      addToast(err.message ?? 'Erreur de chargement.', 'error');
    } finally {
      setLoading(false);
    }
  }, [stage.id, addToast]);

  useEffect(() => { loadRegistrations(); }, [loadRegistrations]);

  async function updateStatus(regId: string, newStatus: RegStatus) {
    try {
      const supabase = createClient();
      const update: any = { status: newStatus };
      if (newStatus === 'confirmé') update.confirmed_at = new Date().toISOString();
      const { error } = await supabase.from('stage_registrations').update(update).eq('id', regId);
      if (error) {
        if (isSchemaError(error)) throw error;
        addToast(error.message, 'error');
        return;
      }
      setRegistrations(prev => prev.map(r => r.id === regId ? { ...r, status: newStatus } : r));
      addToast('Statut mis à jour.', 'success');
    } catch (err: any) {
      addToast(err.message ?? 'Erreur.', 'error');
    }
  }

  const filtered = filter === 'tous' ? registrations : registrations.filter(r => r.status === filter);
  const stats = {
    total: registrations.length,
    confirmed: registrations.filter(r => r.status === 'confirmé' || r.status === 'présent').length,
    pending: registrations.filter(r => r.status === 'en attente').length,
    absent: registrations.filter(r => r.status === 'absent').length,
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-navy-900/50 backdrop-blur-sm">
      <div className="bg-white rounded-t-2xl sm:rounded-2xl w-full sm:max-w-2xl max-h-[90vh] flex flex-col shadow-2xl">
        <div className="flex items-start justify-between p-6 border-b border-navy-100">
          <div>
            <h2 className="text-lg font-700 text-navy-900">Liste des participants</h2>
            <p className="text-sm text-navy-500 mt-0.5 truncate max-w-sm">{stage.title}</p>
          </div>
          <button onClick={onClose} className="p-2 rounded-lg hover:bg-navy-100 text-navy-500 transition-colors"><X size={18} /></button>
        </div>

        {/* Stats */}
        <div className="grid grid-cols-4 gap-3 p-4 border-b border-navy-100">
          {[
            { label: 'Total', value: stats.total, color: 'text-navy-700', bg: 'bg-navy-50' },
            { label: 'Confirmés', value: stats.confirmed, color: 'text-emerald-700', bg: 'bg-emerald-50' },
            { label: 'En attente', value: stats.pending, color: 'text-amber-700', bg: 'bg-amber-50' },
            { label: 'Absents', value: stats.absent, color: 'text-red-700', bg: 'bg-red-50' },
          ].map(s => (
            <div key={s.label} className={`${s.bg} rounded-xl p-3 text-center`}>
              <p className={`text-xl font-800 ${s.color}`}>{s.value}</p>
              <p className="text-xs text-navy-500 mt-0.5">{s.label}</p>
            </div>
          ))}
        </div>

        {/* Filter tabs */}
        <div className="flex gap-2 px-4 py-3 border-b border-navy-100 overflow-x-auto">
          {(['tous', 'en attente', 'confirmé', 'présent', 'absent', 'annulé'] as const).map(s => (
            <button
              key={s}
              onClick={() => setFilter(s)}
              className={`text-xs px-3 py-1.5 rounded-full font-500 transition-colors whitespace-nowrap ${filter === s ? 'bg-primary-500 text-white' : 'bg-navy-100 text-navy-600 hover:bg-navy-200'}`}
            >
              {s === 'tous' ? `Tous (${registrations.length})` : `${REG_STATUS_CFG[s].label} (${registrations.filter(r => r.status === s).length})`}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto">
          {loading ? (
            <div className="flex items-center justify-center py-16">
              <RefreshCw size={20} className="animate-spin text-primary-400" />
            </div>
          ) : filtered.length === 0 ? (
            <div className="py-12 text-center">
              <Users size={32} className="mx-auto text-navy-300 mb-3" />
              <p className="text-sm text-navy-400">Aucun participant dans cette catégorie</p>
            </div>
          ) : (
            filtered.map(reg => {
              const cfg = REG_STATUS_CFG[reg.status];
              return (
                <div key={reg.id} className="flex items-center gap-3 px-4 py-3 hover:bg-navy-50/50 border-b border-navy-100 last:border-0 transition-colors">
                  <div className="w-9 h-9 rounded-full bg-gradient-to-br from-primary-400 to-primary-600 flex items-center justify-center text-white text-xs font-700 shrink-0">
                    {reg.participant_name?.split(' ').map((n: string) => n[0]).join('').slice(0, 2).toUpperCase()}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-600 text-navy-800 truncate">{reg.participant_name}</p>
                    <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                      {reg.club_name && <span className="text-xs text-navy-500">{reg.club_name}</span>}
                      {reg.belt_level && <><span className="text-navy-300">·</span><span className="text-xs text-navy-500">{reg.belt_level}</span></>}
                      {reg.role_label && <><span className="text-navy-300">·</span><span className="text-xs text-navy-500">{reg.role_label}</span></>}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className={`text-xs px-2 py-0.5 rounded-full font-500 ${cfg.bg} ${cfg.color}`}>{cfg.label}</span>
                    {reg.status === 'en attente' && (
                      <div className="flex gap-1">
                        <button onClick={() => updateStatus(reg.id, 'confirmé')} className="p-1 rounded hover:bg-emerald-100 text-emerald-600 transition-colors" title="Confirmer"><CheckCircle2 size={15} /></button>
                        <button onClick={() => updateStatus(reg.id, 'absent')} className="p-1 rounded hover:bg-red-100 text-red-500 transition-colors" title="Refuser"><XCircle size={15} /></button>
                      </div>
                    )}
                    {reg.status === 'confirmé' && (
                      <button onClick={() => updateStatus(reg.id, 'présent')} className="p-1 rounded hover:bg-teal-100 text-teal-600 transition-colors" title="Marquer présent"><UserCheck size={15} /></button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>

        <div className="p-4 border-t border-navy-100 flex justify-between items-center">
          <p className="text-xs text-navy-400">{stats.total}/{stage.max_participants} places utilisées</p>
          <button onClick={onClose} className="px-4 py-2 rounded-lg bg-navy-100 text-navy-700 text-sm font-500 hover:bg-navy-200 transition-colors">Fermer</button>
        </div>
      </div>
    </div>
  );
}

// ─── Stage Card ───────────────────────────────────────────────────────────────

function StageCard({ stage, onEdit, onDelete, onViewParticipants, onRegister }: {
  stage: TechnicalStage;
  onEdit: () => void;
  onDelete: () => void;
  onViewParticipants: () => void;
  onRegister: () => void;
}) {
  const statusCfg = STATUS_CFG[stage.status];
  const fillPct = stage.max_participants > 0 ? Math.min(100, ((stage.registrationCount ?? 0) / stage.max_participants) * 100) : 0;

  return (
    <div className="bg-white rounded-2xl border border-navy-100 shadow-sm hover:shadow-md transition-all overflow-hidden">
      {/* Header strip */}
      <div className={`h-1.5 w-full ${stage.stage_type === 'Kyorugi' ? 'bg-red-400' : stage.stage_type === 'Poomsae' ? 'bg-blue-400' : stage.stage_type === 'Arbitrage' ? 'bg-purple-400' : stage.stage_type === 'Coaching' ? 'bg-orange-400' : stage.stage_type === 'Casse' ? 'bg-yellow-400' : 'bg-teal-400'}`} />
      <div className="p-5">
        {/* Badges */}
        <div className="flex items-center gap-2 mb-3 flex-wrap">
          <span className={`text-xs px-2 py-0.5 rounded-full font-500 ${TYPE_COLORS[stage.stage_type]}`}>{stage.stage_type}</span>
          <span className={`text-xs px-2 py-0.5 rounded-full border font-500 ${LEVEL_COLORS[stage.level]}`}>{stage.level}</span>
          <span className={`text-xs px-2 py-0.5 rounded-full border font-500 flex items-center gap-1 ${statusCfg.bg} ${statusCfg.color}`}>{statusCfg.icon}{statusCfg.label}</span>
        </div>

        <h3 className="text-base font-700 text-navy-900 leading-snug mb-1">{stage.title}</h3>
        <p className="text-xs text-navy-500 mb-3 line-clamp-2">{stage.description}</p>

        <div className="space-y-1.5 mb-4">
          <div className="flex items-center gap-2 text-xs text-navy-600"><Calendar size={11} className="text-primary-400 shrink-0" /><span>{stage.start_date}{stage.end_date && stage.end_date !== stage.start_date ? ` → ${stage.end_date}` : ''}</span></div>
          <div className="flex items-center gap-2 text-xs text-navy-600"><MapPin size={11} className="text-primary-400 shrink-0" /><span className="truncate">{stage.location}</span></div>
          <div className="flex items-center gap-2 text-xs text-navy-600"><GraduationCap size={11} className="text-primary-400 shrink-0" /><span className="truncate">{stage.instructor}</span></div>
          {stage.price && stage.price > 0 && <div className="flex items-center gap-2 text-xs text-navy-600"><DollarSign size={11} className="text-primary-400 shrink-0" /><span>{formatCurrencyXOF(stage.price)}</span></div>}
        </div>

        {/* Certification badge */}
        {stage.certification_level && (
          <div className="flex items-center gap-1.5 mb-3 p-2 bg-amber-50 rounded-lg border border-amber-200">
            <Award size={12} className="text-amber-600 shrink-0" />
            <span className="text-xs text-amber-700 font-500 truncate">{stage.certification_level}</span>
          </div>
        )}

        {/* Participants progress */}
        <div className="mb-4">
          <div className="flex items-center justify-between mb-1">
            <span className="text-xs text-navy-500">Participants</span>
            <span className="text-xs font-600 text-navy-700">{stage.registrationCount ?? 0}/{stage.max_participants}</span>
          </div>
          <div className="h-1.5 bg-navy-100 rounded-full overflow-hidden">
            <div className={`h-full rounded-full transition-all ${fillPct >= 90 ? 'bg-red-400' : fillPct >= 70 ? 'bg-amber-400' : 'bg-emerald-400'}`} style={{ width: `${fillPct}%` }} />
          </div>
        </div>

        {/* Actions */}
        <div className="flex gap-2 flex-wrap">
          <button onClick={onViewParticipants} className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-navy-50 text-navy-700 text-xs font-500 hover:bg-navy-100 transition-colors">
            <Users size={12} /> Participants
          </button>
          {stage.status === 'planifié' && (
            <button onClick={onRegister} className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg gradient-orange text-white text-xs font-600 hover:opacity-90 transition-all">
              <UserCheck size={12} /> S'inscrire
            </button>
          )}
          <button onClick={onEdit} className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-navy-50 text-navy-700 text-xs font-500 hover:bg-navy-100 transition-colors ml-auto">
            <Pencil size={12} />
          </button>
          <button onClick={onDelete} className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-50 text-red-600 text-xs font-500 hover:bg-red-100 transition-colors">
            <Trash2 size={12} />
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function StagesPage() {
  const { addToast, toasts, removeToast } = useToast();
  const [stages, setStages] = useState<TechnicalStage[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filterType, setFilterType] = useState<StageType | 'Tous'>('Tous');
  const [filterStatus, setFilterStatus] = useState<StageStatus | 'Tous'>('Tous');
  const [filterLevel, setFilterLevel] = useState<StageLevel | 'Tous'>('Tous');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [showForm, setShowForm] = useState(false);
  const [editStage, setEditStage] = useState<TechnicalStage | null>(null);
  const [participantsStage, setParticipantsStage] = useState<TechnicalStage | null>(null);
  const [registerStage, setRegisterStage] = useState<TechnicalStage | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<TechnicalStage | null>(null);

  const loadStages = useCallback(async () => {
    setLoading(true);
    try {
      const supabase = createClient();
      const { data, error } = await supabase
        .from('technical_stages')
        .select('*')
        .order('created_at', { ascending: false });
      if (error) {
        if (isSchemaError(error)) throw error;
        addToast(error.message, 'error');
        return;
      }
      // Load registration counts
      const stagesWithCounts = await Promise.all((data ?? []).map(async (s: any) => {
        const { count } = await supabase
          .from('stage_registrations')
          .select('*', { count: 'exact', head: true })
          .eq('stage_id', s.id);
        return { ...s, registrationCount: count ?? 0 };
      }));
      setStages(stagesWithCounts);
    } catch (err: any) {
      addToast(err.message ?? 'Erreur de chargement.', 'error');
    } finally {
      setLoading(false);
    }
  }, [addToast]);

  useEffect(() => { loadStages(); }, [loadStages]);

  async function handleDelete(stage: TechnicalStage) {
    try {
      const supabase = createClient();
      const { error } = await supabase.from('technical_stages').delete().eq('id', stage.id);
      if (error) {
        if (isSchemaError(error)) throw error;
        addToast(error.message, 'error');
        return;
      }
      addToast('Stage supprimé.', 'success');
      setDeleteTarget(null);
      loadStages();
    } catch (err: any) {
      addToast(err.message ?? 'Erreur.', 'error');
    }
  }

  const filtered = stages.filter(s => {
    const matchSearch = !search || s.title.toLowerCase().includes(search.toLowerCase()) || s.location.toLowerCase().includes(search.toLowerCase()) || s.instructor.toLowerCase().includes(search.toLowerCase());
    const matchType = filterType === 'Tous' || s.stage_type === filterType;
    const matchStatus = filterStatus === 'Tous' || s.status === filterStatus;
    const matchLevel = filterLevel === 'Tous' || s.level === filterLevel;
    return matchSearch && matchType && matchStatus && matchLevel;
  });

  const stats = {
    total: stages.length,
    planifie: stages.filter(s => s.status === 'planifié').length,
    enCours: stages.filter(s => s.status === 'en cours').length,
    totalParticipants: stages.reduce((acc, s) => acc + (s.registrationCount ?? 0), 0),
  };

  return (
    <div className="min-h-screen bg-navy-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Header */}
        <div className="flex items-start justify-between mb-8 gap-4">
          <div>
            <div className="flex items-center gap-3 mb-1">
              <div className="w-10 h-10 rounded-xl gradient-orange flex items-center justify-center">
                <BookOpen size={20} className="text-white" />
              </div>
              <div>
                <h1 className="text-2xl font-800 text-navy-900">Stages Techniques</h1>
                <p className="text-sm text-navy-500">Création, inscriptions et gestion des participants</p>
              </div>
            </div>
          </div>
          <button
            onClick={() => { setEditStage(null); setShowForm(true); }}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl gradient-orange text-white text-sm font-600 hover:opacity-90 transition-all shadow-sm"
          >
            <Plus size={16} /> Nouveau stage
          </button>
        </div>

        {/* KPI Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-8">
          {[
            { label: 'Total stages', value: stats.total, icon: <BookOpen size={18} />, color: 'text-navy-700', bg: 'bg-white', border: 'border-navy-100' },
            { label: 'Planifiés', value: stats.planifie, icon: <Clock size={18} />, color: 'text-blue-700', bg: 'bg-blue-50', border: 'border-blue-100' },
            { label: 'En cours', value: stats.enCours, icon: <RefreshCw size={18} />, color: 'text-emerald-700', bg: 'bg-emerald-50', border: 'border-emerald-100' },
            { label: 'Participants', value: stats.totalParticipants, icon: <Users size={18} />, color: 'text-primary-700', bg: 'bg-primary-50', border: 'border-primary-100' },
          ].map(k => (
            <div key={k.label} className={`${k.bg} rounded-2xl border ${k.border} p-4 flex items-center gap-3`}>
              <div className={`${k.color} opacity-70`}>{k.icon}</div>
              <div>
                <p className={`text-2xl font-800 ${k.color}`}>{k.value}</p>
                <p className="text-xs text-navy-500">{k.label}</p>
              </div>
            </div>
          ))}
        </div>

        {/* Filters */}
        <div className="bg-white rounded-2xl border border-navy-100 p-4 mb-6 flex flex-wrap gap-3 items-center">
          <div className="flex-1 min-w-48 relative">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
            <input
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Rechercher un stage..."
              className="w-full pl-9 pr-3 py-2 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300"
            />
          </div>
          <select value={filterType} onChange={e => setFilterType(e.target.value as any)} className="px-3 py-2 rounded-xl border border-navy-200 text-sm text-navy-700 focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white">
            <option value="Tous">Tous types</option>
            {STAGE_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
          </select>
          <select value={filterStatus} onChange={e => setFilterStatus(e.target.value as any)} className="px-3 py-2 rounded-xl border border-navy-200 text-sm text-navy-700 focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white">
            <option value="Tous">Tous statuts</option>
            {STAGE_STATUSES.map(s => <option key={s} value={s}>{STATUS_CFG[s].label}</option>)}
          </select>
          <select value={filterLevel} onChange={e => setFilterLevel(e.target.value as any)} className="px-3 py-2 rounded-xl border border-navy-200 text-sm text-navy-700 focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white">
            <option value="Tous">Tous niveaux</option>
            {STAGE_LEVELS.map(l => <option key={l} value={l}>{l}</option>)}
          </select>
          <div className="flex gap-1 ml-auto">
            <button onClick={() => setViewMode('grid')} className={`p-2 rounded-lg transition-colors ${viewMode === 'grid' ? 'bg-primary-100 text-primary-600' : 'bg-navy-100 text-navy-500 hover:bg-navy-200'}`}><LayoutGrid size={16} /></button>
            <button onClick={() => setViewMode('list')} className={`p-2 rounded-lg transition-colors ${viewMode === 'list' ? 'bg-primary-100 text-primary-600' : 'bg-navy-100 text-navy-500 hover:bg-navy-200'}`}><List size={16} /></button>
          </div>
        </div>

        {/* Content */}
        {loading ? (
          <div className="flex items-center justify-center py-24">
            <RefreshCw size={24} className="animate-spin text-primary-400" />
          </div>
        ) : filtered.length === 0 ? (
          <div className="bg-white rounded-2xl border border-navy-100 py-20 text-center">
            <BookOpen size={40} className="mx-auto text-navy-300 mb-4" />
            <p className="text-navy-500 font-500 mb-1">Aucun stage trouvé</p>
            <p className="text-sm text-navy-400 mb-6">Modifiez vos filtres ou créez un nouveau stage.</p>
            <button onClick={() => { setEditStage(null); setShowForm(true); }} className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl gradient-orange text-white text-sm font-600 hover:opacity-90 transition-all">
              <Plus size={16} /> Créer un stage
            </button>
          </div>
        ) : viewMode === 'grid' ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {filtered.map(stage => (
              <StageCard
                key={stage.id}
                stage={stage}
                onEdit={() => { setEditStage(stage); setShowForm(true); }}
                onDelete={() => setDeleteTarget(stage)}
                onViewParticipants={() => setParticipantsStage(stage)}
                onRegister={() => setRegisterStage(stage)}
              />
            ))}
          </div>
        ) : (
          <div className="bg-white rounded-2xl border border-navy-100 overflow-hidden">
            <table className="w-full">
              <thead>
                <tr className="border-b border-navy-100 bg-navy-50">
                  <th className="text-left text-xs font-600 text-navy-500 px-4 py-3">Stage</th>
                  <th className="text-left text-xs font-600 text-navy-500 px-4 py-3 hidden sm:table-cell">Type / Niveau</th>
                  <th className="text-left text-xs font-600 text-navy-500 px-4 py-3 hidden md:table-cell">Dates</th>
                  <th className="text-left text-xs font-600 text-navy-500 px-4 py-3 hidden lg:table-cell">Lieu</th>
                  <th className="text-left text-xs font-600 text-navy-500 px-4 py-3">Statut</th>
                  <th className="text-left text-xs font-600 text-navy-500 px-4 py-3">Participants</th>
                  <th className="text-right text-xs font-600 text-navy-500 px-4 py-3">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map(stage => {
                  const statusCfg = STATUS_CFG[stage.status];
                  return (
                    <tr key={stage.id} className="border-b border-navy-100 last:border-0 hover:bg-navy-50/50 transition-colors">
                      <td className="px-4 py-3">
                        <p className="text-sm font-600 text-navy-800 truncate max-w-xs">{stage.title}</p>
                        <p className="text-xs text-navy-500 truncate">{stage.instructor}</p>
                      </td>
                      <td className="px-4 py-3 hidden sm:table-cell">
                        <div className="flex flex-col gap-1">
                          <span className={`text-xs px-2 py-0.5 rounded-full font-500 w-fit ${TYPE_COLORS[stage.stage_type]}`}>{stage.stage_type}</span>
                          <span className={`text-xs px-2 py-0.5 rounded-full border font-500 w-fit ${LEVEL_COLORS[stage.level]}`}>{stage.level}</span>
                        </div>
                      </td>
                      <td className="px-4 py-3 hidden md:table-cell">
                        <p className="text-xs text-navy-700">{stage.start_date}</p>
                        {stage.end_date && stage.end_date !== stage.start_date && <p className="text-xs text-navy-400">→ {stage.end_date}</p>}
                      </td>
                      <td className="px-4 py-3 hidden lg:table-cell">
                        <p className="text-xs text-navy-600 truncate max-w-32">{stage.location}</p>
                      </td>
                      <td className="px-4 py-3">
                        <span className={`text-xs px-2 py-0.5 rounded-full border font-500 flex items-center gap-1 w-fit ${statusCfg.bg} ${statusCfg.color}`}>{statusCfg.icon}{statusCfg.label}</span>
                      </td>
                      <td className="px-4 py-3">
                        <span className="text-sm font-600 text-navy-700">{stage.registrationCount ?? 0}</span>
                        <span className="text-xs text-navy-400">/{stage.max_participants}</span>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1 justify-end">
                          <button onClick={() => setParticipantsStage(stage)} className="p-1.5 rounded-lg hover:bg-navy-100 text-navy-500 transition-colors" title="Participants"><Users size={14} /></button>
                          {stage.status === 'planifié' && <button onClick={() => setRegisterStage(stage)} className="p-1.5 rounded-lg hover:bg-primary-100 text-primary-600 transition-colors" title="S'inscrire"><UserCheck size={14} /></button>}
                          <button onClick={() => { setEditStage(stage); setShowForm(true); }} className="p-1.5 rounded-lg hover:bg-navy-100 text-navy-500 transition-colors" title="Modifier"><Pencil size={14} /></button>
                          <button onClick={() => setDeleteTarget(stage)} className="p-1.5 rounded-lg hover:bg-red-100 text-red-500 transition-colors" title="Supprimer"><Trash2 size={14} /></button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modals */}
      {showForm && (
        <StageFormModal
          stage={editStage}
          onClose={() => { setShowForm(false); setEditStage(null); }}
          onSaved={loadStages}
        />
      )}
      {participantsStage && (
        <ParticipantsPanel
          stage={participantsStage}
          onClose={() => setParticipantsStage(null)}
        />
      )}
      {registerStage && (
        <RegisterModal
          stage={registerStage}
          onClose={() => setRegisterStage(null)}
          onSaved={loadStages}
        />
      )}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-navy-900/50 backdrop-blur-sm">
          <div className="bg-white rounded-2xl w-full max-w-sm shadow-2xl p-6">
            <div className="w-12 h-12 rounded-full bg-red-100 flex items-center justify-center mx-auto mb-4">
              <Trash2 size={22} className="text-red-600" />
            </div>
            <h3 className="text-base font-700 text-navy-900 text-center mb-2">Supprimer le stage ?</h3>
            <p className="text-sm text-navy-500 text-center mb-1">Cette action est irréversible.</p>
            <p className="text-sm font-600 text-navy-800 text-center mb-6">«{deleteTarget.title}»</p>
            <div className="flex gap-3">
              <button onClick={() => setDeleteTarget(null)} className="flex-1 px-4 py-2.5 rounded-xl bg-navy-100 text-navy-700 text-sm font-500 hover:bg-navy-200 transition-colors">Annuler</button>
              <button onClick={() => handleDelete(deleteTarget)} className="flex-1 px-4 py-2.5 rounded-xl bg-red-500 text-white text-sm font-600 hover:bg-red-600 transition-colors">Supprimer</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
