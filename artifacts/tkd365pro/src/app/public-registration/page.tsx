'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { COUNTRY_PROFILE, formatDateCI } from '@/lib/countryProfile';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { alertEventRegistrationConfirmation } from '@/lib/emailAlerts';
import { User, Mail, Phone, Building2, Award, Calendar, MapPin, CheckCircle2, AlertCircle, X, Search, UserPlus, Swords, Star, Layers, Shield, ChevronDown, ChevronUp, Loader2 } from 'lucide-react';
import Icon from '@/components/ui/AppIcon';


// ─── Types ────────────────────────────────────────────────────────────────────

type PortalTab = 'signup' | 'competitions' | 'clubs';
type UserRole = 'athlete' | 'coach';
type CompStatus = 'à venir' | 'en cours' | 'terminée';
type CompType = 'Kyorugi' | 'Poomsae' | 'Casse';

interface Competition {
  id: string;
  name: string;
  comp_type: CompType;
  status: CompStatus;
  date_start: string;
  date_end?: string;
  location?: string;
  city?: string;
  level?: string;
  capacity: number;
  participants: number;
  registration_deadline?: string;
  categories?: string[];
  organizer?: string;
}

interface Club {
  id: string;
  name: string;
  code: string;
  ligue_name: string;
  city?: string;
  address?: string;
  email?: string;
  phone?: string;
  president?: string;
  members_count: number;
  athletes_count: number;
  coaches_count: number;
  disciplines?: string[];
  status: string;
}

interface SignupForm {
  role: UserRole;
  full_name: string;
  email: string;
  phone: string;
  date_of_birth: string;
  gender: string;
  belt_grade: string;
  club_id: string;
  club_name_manual: string;
  license_no: string;
  notes: string;
}

interface ClubJoinRequest {
  club_id: string;
  full_name: string;
  email: string;
  phone: string;
  role: UserRole;
  belt_grade: string;
  message: string;
}

// ─── Constants ────────────────────────────────────────────────────────────────

const BELT_GRADES = [
  'Ceinture Blanche', 'Ceinture Jaune', 'Ceinture Orange', 'Ceinture Verte',
  'Ceinture Bleue', 'Ceinture Rouge', 'Ceinture Noire 1er Dan',
  'Ceinture Noire 2ème Dan', 'Ceinture Noire 3ème Dan', 'Ceinture Noire 4ème Dan+',
];

const COMP_TYPE_CONFIG: Record<CompType, { icon: React.ElementType; color: string; bg: string; label: string }> = {
  Kyorugi: { icon: Swords, color: 'text-primary-700', bg: 'bg-primary-50 border-primary-200', label: 'Kyorugi' },
  Poomsae: { icon: Star, color: 'text-purple-700', bg: 'bg-purple-50 border-purple-200', label: 'Poomsae' },
  Casse: { icon: Layers, color: 'text-secondary-700', bg: 'bg-secondary-50 border-secondary-200', label: 'Casse' },
};

const STATUS_CONFIG: Record<CompStatus, { color: string; bg: string; label: string }> = {
  'à venir': { color: 'text-blue-700', bg: 'bg-blue-50 border border-blue-200', label: 'À venir' },
  'en cours': { color: 'text-secondary-700', bg: 'bg-secondary-50 border border-secondary-200', label: 'En cours' },
  'terminée': { color: 'text-navy-500', bg: 'bg-navy-50 border border-navy-200', label: 'Terminée' },
};

const EMPTY_SIGNUP: SignupForm = {
  role: 'athlete',
  full_name: '',
  email: '',
  phone: '',
  date_of_birth: '',
  gender: '',
  belt_grade: '',
  club_id: '',
  club_name_manual: '',
  license_no: '',
  notes: '',
};

// ─── Helpers ──────────────────────────────────────────────────────────────────

function formatDate(d: string) {
  if (!d) return '—';
  return formatDateCI(d, { day: '2-digit', month: 'long', year: 'numeric' });
}

function isDeadlinePassed(deadline?: string) {
  if (!deadline) return false;
  return new Date(deadline) < new Date();
}

function daysUntil(date: string) {
  const diff = new Date(date).getTime() - Date.now();
  return Math.ceil(diff / (1000 * 60 * 60 * 24));
}

// ─── Toast ────────────────────────────────────────────────────────────────────

function Toast({ message, type, onClose }: { message: string; type: 'success' | 'error'; onClose: () => void }) {
  useEffect(() => {
    const t = setTimeout(onClose, 4500);
    return () => clearTimeout(t);
  }, [onClose]);
  return (
    <div className={`fixed bottom-6 right-6 z-50 flex items-center gap-3 px-5 py-3.5 rounded-xl shadow-lg animate-fade-in ${type === 'success' ? 'bg-green-600' : 'bg-red-600'} text-white max-w-sm`}>
      {type === 'success' ? <CheckCircle2 size={18} className="shrink-0" /> : <AlertCircle size={18} className="shrink-0" />}
      <span className="text-sm font-medium">{message}</span>
      <button onClick={onClose} className="ml-2 opacity-70 hover:opacity-100 shrink-0"><X size={14} /></button>
    </div>
  );
}

// ─── Join Club Modal ──────────────────────────────────────────────────────────

function JoinClubModal({ club, onClose, onSuccess }: { club: Club; onClose: () => void; onSuccess: () => void }) {
  const { user, profile } = useAuth();
  const [form, setForm] = useState<ClubJoinRequest>({
    club_id: club.id,
    full_name: profile?.fullName || '',
    email: user?.email || '',
    phone: '',
    role: 'athlete',
    belt_grade: '',
    message: '',
  });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const set = (field: keyof ClubJoinRequest, value: string) =>
    setForm(f => ({ ...f, [field]: value }));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.full_name.trim() || !form.email.trim()) {
      setError('Veuillez remplir les champs obligatoires.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const supabase = createClient();
      const { error: dbErr } = await supabase.from('public_club_join_requests').insert({
        club_id: form.club_id,
        full_name: form.full_name.trim(),
        email: form.email.trim(),
        phone: form.phone.trim() || null,
        role: form.role,
        belt_grade: form.belt_grade || null,
        message: form.message.trim() || null,
        request_status: 'pending',
        user_id: user?.id || null,
      });
      if (dbErr) throw dbErr;
      onSuccess();
    } catch (err: any) {
      setError(err?.message || 'Erreur lors de la soumission.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between p-6 border-b border-navy-100">
          <div>
            <h2 className="text-lg font-semibold text-navy-900">Rejoindre le club</h2>
            <p className="text-sm text-navy-500 mt-0.5">{club.name}</p>
          </div>
          <button onClick={onClose} className="p-2 rounded-lg hover:bg-navy-50 text-navy-400 hover:text-navy-700 transition-colors">
            <X size={18} />
          </button>
        </div>
        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {error && (
            <div className="flex items-center gap-2 p-3 bg-red-50 border border-red-200 rounded-lg text-red-700 text-sm">
              <AlertCircle size={15} className="shrink-0" />
              {error}
            </div>
          )}
          <div className="grid grid-cols-2 gap-3">
            <button type="button" onClick={() => set('role', 'athlete')}
              className={`flex items-center justify-center gap-2 py-2.5 rounded-lg border text-sm font-medium transition-all ${form.role === 'athlete' ? 'bg-primary-600 border-primary-600 text-white' : 'border-navy-200 text-navy-600 hover:border-primary-300'}`}>
              <User size={15} /> Athlète
            </button>
            <button type="button" onClick={() => set('role', 'coach')}
              className={`flex items-center justify-center gap-2 py-2.5 rounded-lg border text-sm font-medium transition-all ${form.role === 'coach' ? 'bg-primary-600 border-primary-600 text-white' : 'border-navy-200 text-navy-600 hover:border-primary-300'}`}>
              <Shield size={15} /> Coach
            </button>
          </div>
          <div>
            <label className="block text-xs font-medium text-navy-600 mb-1.5">Nom complet <span className="text-red-500">*</span></label>
            <input value={form.full_name} onChange={e => set('full_name', e.target.value)} required
              className="w-full px-3 py-2.5 border border-navy-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-300 focus:border-primary-400"
              placeholder="Votre nom complet" />
          </div>
          <div>
            <label className="block text-xs font-medium text-navy-600 mb-1.5">Email <span className="text-red-500">*</span></label>
            <input type="email" value={form.email} onChange={e => set('email', e.target.value)} required
              className="w-full px-3 py-2.5 border border-navy-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-300 focus:border-primary-400"
              placeholder="votre@email.com" />
          </div>
          <div>
            <label className="block text-xs font-medium text-navy-600 mb-1.5">Téléphone</label>
            <input value={form.phone} onChange={e => set('phone', e.target.value)}
              className="w-full px-3 py-2.5 border border-navy-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-300 focus:border-primary-400"
              placeholder="+225 XX XX XX XX XX" />
          </div>
          <div>
            <label className="block text-xs font-medium text-navy-600 mb-1.5">Grade de ceinture</label>
            <select value={form.belt_grade} onChange={e => set('belt_grade', e.target.value)}
              className="w-full px-3 py-2.5 border border-navy-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-300 focus:border-primary-400 bg-white">
              <option value="">Sélectionner un grade</option>
              {BELT_GRADES.map(g => <option key={g} value={g}>{g}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-navy-600 mb-1.5">Message (optionnel)</label>
            <textarea value={form.message} onChange={e => set('message', e.target.value)} rows={3}
              className="w-full px-3 py-2.5 border border-navy-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-300 focus:border-primary-400 resize-none"
              placeholder="Présentez-vous brièvement..." />
          </div>
          <div className="flex gap-3 pt-2">
            <button type="button" onClick={onClose}
              className="flex-1 py-2.5 border border-navy-200 rounded-lg text-sm font-medium text-navy-600 hover:bg-navy-50 transition-colors">
              Annuler
            </button>
            <button type="submit" disabled={submitting}
              className="flex-1 py-2.5 bg-primary-600 hover:bg-primary-700 text-white rounded-lg text-sm font-medium transition-colors flex items-center justify-center gap-2 disabled:opacity-60">
              {submitting ? <Loader2 size={15} className="animate-spin" /> : <UserPlus size={15} />}
              Envoyer la demande
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ─── Signup Form ──────────────────────────────────────────────────────────────

function SignupSection({ clubs }: { clubs: Club[] }) {
  const [form, setForm] = useState<SignupForm>(EMPTY_SIGNUP);
  const [submitting, setSubmitting] = useState(false);
  const [success, setSuccess] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const set = (field: keyof SignupForm, value: string) =>
    setForm(f => ({ ...f, [field]: value }));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.full_name.trim() || !form.email.trim()) {
      setError('Veuillez remplir les champs obligatoires.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const supabase = createClient();
      const { error: dbErr } = await supabase.from('public_registrations').insert({
        role: form.role,
        full_name: form.full_name.trim(),
        email: form.email.trim(),
        phone: form.phone.trim() || null,
        date_of_birth: form.date_of_birth || null,
        gender: form.gender || null,
        belt_grade: form.belt_grade || null,
        club_id: form.club_id || null,
        club_name_manual: form.club_name_manual.trim() || null,
        license_no: form.license_no.trim() || null,
        notes: form.notes.trim() || null,
        registration_status: 'pending',
      });
      if (dbErr) throw dbErr;

      // Send confirmation email to the registrant
      const roleLabel = form.role === 'athlete' ? 'Athlète' : 'Coach';
      alertEventRegistrationConfirmation({
        registrantName: form.full_name.trim(),
        registrantEmail: form.email.trim(),
        eventName: `Inscription Fédération TKD365 pro — ${roleLabel}`,
        eventType: roleLabel,
        eventDate: 'À confirmer par l\'administration',
        eventLocation: COUNTRY_PROFILE.name,
        registrantType: 'athlete',
        licenseNumber: form.license_no.trim() || undefined,
      });

      setSuccess(true);
      setForm(EMPTY_SIGNUP);
    } catch (err: any) {
      setError(err?.message || 'Erreur lors de l\'inscription.');
    } finally {
      setSubmitting(false);
    }
  };

  if (success) {
    return (
      <div className="max-w-lg mx-auto text-center py-16 px-6">
        <div className="w-16 h-16 bg-green-100 rounded-full flex items-center justify-center mx-auto mb-4">
          <CheckCircle2 size={32} className="text-green-600" />
        </div>
        <h3 className="text-xl font-semibold text-navy-900 mb-2">Inscription envoyée !</h3>
        <p className="text-navy-500 text-sm mb-6">Votre demande d'inscription a été reçue. Un responsable de la fédération vous contactera prochainement pour finaliser votre dossier.</p>
        <button onClick={() => setSuccess(false)}
          className="px-6 py-2.5 bg-primary-600 hover:bg-primary-700 text-white rounded-lg text-sm font-medium transition-colors">
          Nouvelle inscription
        </button>
      </div>
    );
  }

  return (
    <div className="max-w-2xl mx-auto">
      <div className="bg-white rounded-2xl border border-navy-100 shadow-sm overflow-hidden">
        <div className="bg-gradient-to-r from-primary-600 to-primary-700 px-6 py-5">
          <h2 className="text-lg font-semibold text-white">Formulaire d'inscription</h2>
          <p className="text-primary-100 text-sm mt-0.5">Rejoignez la communauté TKD365 pro — sans accès fédération requis</p>
        </div>
        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          {error && (
            <div className="flex items-center gap-2 p-3 bg-red-50 border border-red-200 rounded-lg text-red-700 text-sm">
              <AlertCircle size={15} className="shrink-0" />
              {error}
            </div>
          )}

          {/* Role */}
          <div>
            <label className="block text-xs font-semibold text-navy-700 mb-2 uppercase tracking-wide">Je suis</label>
            <div className="grid grid-cols-2 gap-3">
              <button type="button" onClick={() => set('role', 'athlete')}
                className={`flex items-center justify-center gap-2 py-3 rounded-xl border-2 text-sm font-medium transition-all ${form.role === 'athlete' ? 'bg-primary-50 border-primary-500 text-primary-700' : 'border-navy-200 text-navy-500 hover:border-navy-300'}`}>
                <User size={16} /> Athlète
              </button>
              <button type="button" onClick={() => set('role', 'coach')}
                className={`flex items-center justify-center gap-2 py-3 rounded-xl border-2 text-sm font-medium transition-all ${form.role === 'coach' ? 'bg-primary-50 border-primary-500 text-primary-700' : 'border-navy-200 text-navy-500 hover:border-navy-300'}`}>
                <Shield size={16} /> Coach
              </button>
            </div>
          </div>

          {/* Personal Info */}
          <div>
            <label className="block text-xs font-semibold text-navy-700 mb-2 uppercase tracking-wide">Informations personnelles</label>
            <div className="space-y-3">
              <div>
                <label className="block text-xs text-navy-500 mb-1">Nom complet <span className="text-red-500">*</span></label>
                <div className="relative">
                  <User size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
                  <input value={form.full_name} onChange={e => set('full_name', e.target.value)} required
                    className="w-full pl-9 pr-3 py-2.5 border border-navy-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-300 focus:border-primary-400"
                    placeholder="Prénom Nom" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-navy-500 mb-1">Email <span className="text-red-500">*</span></label>
                  <div className="relative">
                    <Mail size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
                    <input type="email" value={form.email} onChange={e => set('email', e.target.value)} required
                      className="w-full pl-9 pr-3 py-2.5 border border-navy-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-300 focus:border-primary-400"
                      placeholder="email@exemple.com" />
                  </div>
                </div>
                <div>
                  <label className="block text-xs text-navy-500 mb-1">Téléphone</label>
                  <div className="relative">
                    <Phone size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
                    <input value={form.phone} onChange={e => set('phone', e.target.value)}
                      className="w-full pl-9 pr-3 py-2.5 border border-navy-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-300 focus:border-primary-400"
                      placeholder="+225 XX XX XX XX XX" />
                  </div>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-navy-500 mb-1">Date de naissance</label>
                  <input type="date" value={form.date_of_birth} onChange={e => set('date_of_birth', e.target.value)}
                    className="w-full px-3 py-2.5 border border-navy-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-300 focus:border-primary-400" />
                </div>
                <div>
                  <label className="block text-xs text-navy-500 mb-1">Genre</label>
                  <select value={form.gender} onChange={e => set('gender', e.target.value)}
                    className="w-full px-3 py-2.5 border border-navy-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-300 focus:border-primary-400 bg-white">
                    <option value="">Sélectionner</option>
                    <option value="H">Homme</option>
                    <option value="F">Femme</option>
                  </select>
                </div>
              </div>
            </div>
          </div>

          {/* TKD Info */}
          <div>
            <label className="block text-xs font-semibold text-navy-700 mb-2 uppercase tracking-wide">Informations Taekwondo</label>
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-navy-500 mb-1">Grade de ceinture</label>
                  <div className="relative">
                    <Award size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
                    <select value={form.belt_grade} onChange={e => set('belt_grade', e.target.value)}
                      className="w-full pl-9 pr-3 py-2.5 border border-navy-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-300 focus:border-primary-400 bg-white">
                      <option value="">Sélectionner</option>
                      {BELT_GRADES.map(g => <option key={g} value={g}>{g}</option>)}
                    </select>
                  </div>
                </div>
                <div>
                  <label className="block text-xs text-navy-500 mb-1">N° de licence (si existant)</label>
                  <input value={form.license_no} onChange={e => set('license_no', e.target.value)}
                    className="w-full px-3 py-2.5 border border-navy-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-300 focus:border-primary-400"
                    placeholder="TKD-XXXXX" />
                </div>
              </div>
              <div>
                <label className="block text-xs text-navy-500 mb-1">Club d'appartenance</label>
                <div className="relative">
                  <Building2 size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
                  <select value={form.club_id} onChange={e => set('club_id', e.target.value)}
                    className="w-full pl-9 pr-3 py-2.5 border border-navy-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-300 focus:border-primary-400 bg-white">
                    <option value="">Sélectionner un club</option>
                    {clubs.map(c => <option key={c.id} value={c.id}>{c.name} — {c.ligue_name}</option>)}
                    <option value="__other__">Autre / Non listé</option>
                  </select>
                </div>
              </div>
              {form.club_id === '__other__' && (
                <div>
                  <label className="block text-xs text-navy-500 mb-1">Nom du club (si non listé)</label>
                  <input value={form.club_name_manual} onChange={e => set('club_name_manual', e.target.value)}
                    className="w-full px-3 py-2.5 border border-navy-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-300 focus:border-primary-400"
                    placeholder="Nom de votre club" />
                </div>
              )}
            </div>
          </div>

          {/* Notes */}
          <div>
            <label className="block text-xs text-navy-500 mb-1">Message / Remarques (optionnel)</label>
            <textarea value={form.notes} onChange={e => set('notes', e.target.value)} rows={3}
              className="w-full px-3 py-2.5 border border-navy-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-300 focus:border-primary-400 resize-none"
              placeholder="Informations complémentaires..." />
          </div>

          <button type="submit" disabled={submitting}
            className="w-full py-3 bg-primary-600 hover:bg-primary-700 text-white rounded-xl text-sm font-semibold transition-colors flex items-center justify-center gap-2 disabled:opacity-60 shadow-sm">
            {submitting ? <Loader2 size={16} className="animate-spin" /> : <UserPlus size={16} />}
            Soumettre ma demande d'inscription
          </button>

          <p className="text-xs text-navy-400 text-center">
            Votre demande sera examinée par un responsable de club ou de la fédération. Aucun accès fédération requis.
          </p>
        </form>
      </div>
    </div>
  );
}

// ─── Competitions Section ─────────────────────────────────────────────────────

function CompetitionsSection() {
  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<CompType | ''>('');
  const [statusFilter, setStatusFilter] = useState<CompStatus | ''>('');
  const [expandedId, setExpandedId] = useState<string | null>(null);

  useEffect(() => {
    const fetchCompetitions = async () => {
      try {
        const supabase = createClient();
        const { data } = await supabase
          .from('competitions')
          .select('id, name, comp_type, status, date_start, date_end, location, city, level, capacity, participants, registration_deadline, categories, organizer')
          .order('date_start', { ascending: true });
        setCompetitions(data || []);
      } catch {
        setCompetitions([]);
      } finally {
        setLoading(false);
      }
    };
    fetchCompetitions();
  }, []);

  const filtered = competitions.filter(c => {
    const matchSearch = !search || c.name.toLowerCase().includes(search.toLowerCase()) || (c.city || '').toLowerCase().includes(search.toLowerCase());
    const matchType = !typeFilter || c.comp_type === typeFilter;
    const matchStatus = !statusFilter || c.status === statusFilter;
    return matchSearch && matchType && matchStatus;
  });

  return (
    <div className="space-y-5">
      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
          <input value={search} onChange={e => setSearch(e.target.value)}
            className="w-full pl-9 pr-3 py-2.5 border border-navy-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-300 focus:border-primary-400"
            placeholder="Rechercher une compétition..." />
        </div>
        <select value={typeFilter} onChange={e => setTypeFilter(e.target.value as CompType | '')}
          className="px-3 py-2.5 border border-navy-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white text-navy-700">
          <option value="">Tous les types</option>
          <option value="Kyorugi">Kyorugi</option>
          <option value="Poomsae">Poomsae</option>
          <option value="Casse">Casse</option>
        </select>
        <select value={statusFilter} onChange={e => setStatusFilter(e.target.value as CompStatus | '')}
          className="px-3 py-2.5 border border-navy-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white text-navy-700">
          <option value="">Tous les statuts</option>
          <option value="à venir">À venir</option>
          <option value="en cours">En cours</option>
          <option value="terminée">Terminée</option>
        </select>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-16">
          <Loader2 size={24} className="animate-spin text-primary-500" />
        </div>
      ) : filtered.length === 0 ? (
        <div className="text-center py-16 text-navy-400">
          <Calendar size={40} className="mx-auto mb-3 opacity-40" />
          <p className="text-sm">Aucune compétition trouvée</p>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map(comp => {
            const cfg = COMP_TYPE_CONFIG[comp.comp_type];
            const sCfg = STATUS_CONFIG[comp.status];
            const Icon = cfg.icon;
            const isExpanded = expandedId === comp.id;
            const deadlinePassed = isDeadlinePassed(comp.registration_deadline);
            const days = comp.date_start ? daysUntil(comp.date_start) : null;

            return (
              <div key={comp.id} className="bg-white rounded-xl border border-navy-100 shadow-sm overflow-hidden">
                <div className="p-4">
                  <div className="flex items-start gap-3">
                    <div className={`w-10 h-10 rounded-xl flex items-center justify-center border ${cfg.bg} shrink-0`}>
                      <Icon size={18} className={cfg.color} />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="font-semibold text-navy-900 text-sm leading-tight">{comp.name}</h3>
                        <span className={`text-xs px-2 py-0.5 rounded-full font-medium shrink-0 ${sCfg.bg} ${sCfg.color}`}>{sCfg.label}</span>
                      </div>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-1.5">
                        {comp.date_start && (
                          <span className="flex items-center gap-1 text-xs text-navy-500">
                            <Calendar size={12} /> {formatDate(comp.date_start)}
                          </span>
                        )}
                        {(comp.city || comp.location) && (
                          <span className="flex items-center gap-1 text-xs text-navy-500">
                            <MapPin size={12} /> {comp.city || comp.location}
                          </span>
                        )}
                        {comp.level && (
                          <span className="text-xs px-1.5 py-0.5 bg-navy-50 text-navy-600 rounded font-medium">{comp.level}</span>
                        )}
                      </div>
                      {comp.status === 'à venir' && days !== null && days > 0 && (
                        <div className="mt-2">
                          <div className="flex items-center justify-between text-xs text-navy-500 mb-1">
                            <span>Participants</span>
                            <span>{comp.participants}/{comp.capacity > 0 ? comp.capacity : '∞'}</span>
                          </div>
                          {comp.capacity > 0 && (
                            <div className="h-1.5 bg-navy-100 rounded-full overflow-hidden">
                              <div className="h-full bg-primary-500 rounded-full transition-all"
                                style={{ width: `${Math.min(100, (comp.participants / comp.capacity) * 100)}%` }} />
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                    <button onClick={() => setExpandedId(isExpanded ? null : comp.id)}
                      className="p-1.5 rounded-lg hover:bg-navy-50 text-navy-400 transition-colors shrink-0">
                      {isExpanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                    </button>
                  </div>
                </div>

                {isExpanded && (
                  <div className="border-t border-navy-50 px-4 py-4 bg-navy-50/30 space-y-3">
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
                      {comp.registration_deadline && (
                        <div>
                          <p className="text-navy-400 mb-0.5">Clôture inscriptions</p>
                          <p className={`font-medium ${deadlinePassed ? 'text-red-600' : 'text-navy-700'}`}>
                            {deadlinePassed ? '⚠ Clôturée' : formatDate(comp.registration_deadline)}
                          </p>
                        </div>
                      )}
                      {comp.organizer && (
                        <div>
                          <p className="text-navy-400 mb-0.5">Organisateur</p>
                          <p className="font-medium text-navy-700">{comp.organizer}</p>
                        </div>
                      )}
                      {comp.date_end && (
                        <div>
                          <p className="text-navy-400 mb-0.5">Date de fin</p>
                          <p className="font-medium text-navy-700">{formatDate(comp.date_end)}</p>
                        </div>
                      )}
                    </div>
                    {comp.categories && comp.categories.length > 0 && (
                      <div>
                        <p className="text-xs text-navy-400 mb-1.5">Catégories</p>
                        <div className="flex flex-wrap gap-1.5">
                          {comp.categories.map(cat => (
                            <span key={cat} className="text-xs px-2 py-0.5 bg-white border border-navy-200 rounded-full text-navy-600">{cat}</span>
                          ))}
                        </div>
                      </div>
                    )}
                    {comp.status === 'à venir' && !deadlinePassed && (
                      <div className="flex items-center gap-2 pt-1">
                        <div className="flex items-center gap-1.5 text-xs text-green-700 bg-green-50 border border-green-200 px-3 py-1.5 rounded-lg">
                          <CheckCircle2 size={13} />
                          Inscriptions ouvertes — Contactez votre club pour vous inscrire
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ─── Clubs Section ────────────────────────────────────────────────────────────

function ClubsSection() {
  const [clubs, setClubs] = useState<Club[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [selectedClub, setSelectedClub] = useState<Club | null>(null);
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null);

  useEffect(() => {
    const fetchClubs = async () => {
      try {
        const supabase = createClient();
        const { data } = await supabase
          .from('clubs')
          .select('id, name, code, ligue_name, address, email, phone, president, members_count, athletes_count, coaches_count, disciplines, status')
          .eq('status', 'actif')
          .order('name', { ascending: true });
        setClubs(data || []);
      } catch {
        setClubs([]);
      } finally {
        setLoading(false);
      }
    };
    fetchClubs();
  }, []);

  const filtered = clubs.filter(c =>
    !search || c.name.toLowerCase().includes(search.toLowerCase()) ||
    c.ligue_name.toLowerCase().includes(search.toLowerCase()) ||
    (c.address || '').toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="space-y-5">
      {toast && <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />}
      {selectedClub && (
        <JoinClubModal
          club={selectedClub}
          onClose={() => setSelectedClub(null)}
          onSuccess={() => {
            setSelectedClub(null);
            setToast({ message: 'Demande envoyée ! Le club vous contactera prochainement.', type: 'success' });
          }}
        />
      )}

      <div className="relative">
        <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
        <input value={search} onChange={e => setSearch(e.target.value)}
          className="w-full pl-9 pr-3 py-2.5 border border-navy-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-300 focus:border-primary-400"
          placeholder="Rechercher un club par nom, ligue ou ville..." />
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-16">
          <Loader2 size={24} className="animate-spin text-primary-500" />
        </div>
      ) : filtered.length === 0 ? (
        <div className="text-center py-16 text-navy-400">
          <Building2 size={40} className="mx-auto mb-3 opacity-40" />
          <p className="text-sm">Aucun club trouvé</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map(club => (
            <div key={club.id} className="bg-white rounded-xl border border-navy-100 shadow-sm hover:shadow-md hover:border-primary-200 transition-all group">
              <div className="p-4">
                <div className="flex items-start justify-between gap-2 mb-3">
                  <div className="w-10 h-10 bg-primary-50 border border-primary-100 rounded-xl flex items-center justify-center shrink-0">
                    <Building2 size={18} className="text-primary-600" />
                  </div>
                  <span className="text-xs px-2 py-0.5 bg-navy-50 text-navy-500 rounded-full font-mono">{club.code}</span>
                </div>
                <h3 className="font-semibold text-navy-900 text-sm leading-tight mb-1">{club.name}</h3>
                <p className="text-xs text-navy-500 mb-3">{club.ligue_name}</p>

                <div className="grid grid-cols-3 gap-2 mb-3">
                  <div className="text-center p-2 bg-navy-50 rounded-lg">
                    <p className="text-base font-bold text-navy-800">{club.members_count}</p>
                    <p className="text-xs text-navy-400">Membres</p>
                  </div>
                  <div className="text-center p-2 bg-primary-50 rounded-lg">
                    <p className="text-base font-bold text-primary-700">{club.athletes_count}</p>
                    <p className="text-xs text-primary-500">Athlètes</p>
                  </div>
                  <div className="text-center p-2 bg-secondary-50 rounded-lg">
                    <p className="text-base font-bold text-secondary-700">{club.coaches_count}</p>
                    <p className="text-xs text-secondary-500">Coachs</p>
                  </div>
                </div>

                {club.disciplines && club.disciplines.length > 0 && (
                  <div className="flex flex-wrap gap-1 mb-3">
                    {club.disciplines.slice(0, 3).map(d => (
                      <span key={d} className="text-xs px-1.5 py-0.5 bg-navy-100 text-navy-600 rounded">{d}</span>
                    ))}
                  </div>
                )}

                {(club.address || club.email) && (
                  <div className="space-y-1 mb-3">
                    {club.address && (
                      <div className="flex items-center gap-1.5 text-xs text-navy-500">
                        <MapPin size={11} className="shrink-0" /> {club.address}
                      </div>
                    )}
                    {club.email && (
                      <div className="flex items-center gap-1.5 text-xs text-navy-500">
                        <Mail size={11} className="shrink-0" /> {club.email}
                      </div>
                    )}
                  </div>
                )}

                <button onClick={() => setSelectedClub(club)}
                  className="w-full py-2 bg-primary-600 hover:bg-primary-700 text-white rounded-lg text-xs font-semibold transition-colors flex items-center justify-center gap-1.5">
                  <UserPlus size={13} /> Rejoindre ce club
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function PublicRegistrationPortal() {
  const [activeTab, setActiveTab] = useState<PortalTab>('signup');
  const [clubs, setClubs] = useState<Club[]>([]);
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null);

  useEffect(() => {
    const fetchClubs = async () => {
      try {
        const supabase = createClient();
        const { data } = await supabase
          .from('clubs')
          .select('id, name, code, ligue_name, status')
          .eq('status', 'actif')
          .order('name', { ascending: true });
        setClubs((data || []) as unknown as Club[]);
      } catch {
        setClubs([]);
      }
    };
    fetchClubs();
  }, []);

  const tabs: { key: PortalTab; label: string; icon: React.ElementType; desc: string }[] = [
    { key: 'signup', label: 'Inscription', icon: UserPlus, desc: 'Créer votre profil athlète ou coach' },
    { key: 'competitions', label: 'Compétitions', icon: Calendar, desc: 'Consulter le calendrier des compétitions' },
    { key: 'clubs', label: 'Clubs', icon: Building2, desc: 'Trouver et rejoindre un club' },
  ];

  return (
    <div className="min-h-screen bg-navy-50/40">
      <TopBar />
      {toast && <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />}

      {/* Hero */}
      <div className="bg-gradient-to-br from-navy-900 via-navy-800 to-primary-900 text-white">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 py-12 sm:py-16">
          <div className="flex items-center gap-2 mb-4">
            <span className="text-xs px-2.5 py-1 bg-white/10 border border-white/20 rounded-full font-medium text-white/80">
              Portail Public — Aucun accès fédération requis
            </span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold mb-3 leading-tight">
            Portail d'Inscription TKD365 pro
          </h1>
          <p className="text-white/70 text-sm sm:text-base max-w-xl leading-relaxed">
            Inscrivez-vous en tant qu'athlète ou coach, consultez les compétitions à venir, et rejoignez le roster d'un club — sans compte fédération.
          </p>
          <div className="flex flex-wrap gap-4 mt-6">
            {[
              { icon: UserPlus, label: 'Inscription libre' },
              { icon: Calendar, label: 'Compétitions publiques' },
              { icon: Building2, label: 'Annuaire des clubs' },
            ].map(({ icon: Icon, label }) => (
              <div key={label} className="flex items-center gap-2 text-sm text-white/80">
                <Icon size={15} className="text-primary-300" /> {label}
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Tab Navigation */}
      <div className="bg-white border-b border-navy-100 sticky top-0 z-10 shadow-sm">
        <div className="max-w-5xl mx-auto px-4 sm:px-6">
          <div className="flex gap-0">
            {tabs.map(tab => {
              const Icon = tab.icon;
              return (
                <button key={tab.key} onClick={() => setActiveTab(tab.key)}
                  className={`flex items-center gap-2 px-4 sm:px-6 py-4 text-sm font-medium border-b-2 transition-all ${activeTab === tab.key ? 'border-primary-600 text-primary-700' : 'border-transparent text-navy-500 hover:text-navy-700 hover:border-navy-200'}`}>
                  <Icon size={16} />
                  <span className="hidden sm:inline">{tab.label}</span>
                  <span className="sm:hidden">{tab.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Content */}
      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8">
        {activeTab === 'signup' && <SignupSection clubs={clubs} />}
        {activeTab === 'competitions' && <CompetitionsSection />}
        {activeTab === 'clubs' && <ClubsSection />}
      </div>
    </div>
  );
}
