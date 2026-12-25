'use client';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useSearchParams } from '@/lib/next-compat/navigation';
import PublicClubActivities from '@/components/PublicClubActivities';
import { PublicEventSponsors } from '@/components/EventSponsorsPanel';
import { Calendar, MapPin, Users, Search, X, Swords, Star, Layers, Clock, CheckCircle2, AlertCircle, ChevronDown, ChevronUp, Send, User, Phone, Mail, Building2, Award, Filter, Eye, ArrowRight, CalendarDays, Info, GraduationCap, Tv, Trophy } from 'lucide-react';

// ─── Types ────────────────────────────────────────────────────────────────────

type EventType = 'Kyorugi' | 'Poomsae' | 'Casse' | 'Formation' | 'Démonstration' | 'Passage de Grade';
type EventStatus = 'brouillon' | 'publié' | 'en cours' | 'terminé' | 'annulé';
type EventLevel = 'Local' | 'Régional' | 'National' | 'International';
type RegistrantType = 'athlete' | 'club';

interface TkdEvent {
  id: string;
  title: string;
  event_type: EventType;
  event_status: EventStatus;
  event_level: EventLevel;
  description?: string;
  date_start: string;
  date_end?: string;
  time_start?: string;
  registration_deadline?: string;
  venue?: string;
  city?: string;
  organizer?: string;
  participant_limit: number;
  participants_count: number;
  categories: string[];
  contact_email?: string;
  contact_phone?: string;
}

interface RegistrationForm {
  registrant_type: RegistrantType;
  full_name: string;
  email: string;
  phone: string;
  club_name: string;
  license_number: string;
  belt_grade: string;
  weight_category: string;
  age_category: string;
  gender: string;
  club_representative: string;
  num_athletes: number;
  athlete_names: string;
  notes: string;
}

const EMPTY_FORM: RegistrationForm = {
  registrant_type: 'athlete',
  full_name: '',
  email: '',
  phone: '',
  club_name: '',
  license_number: '',
  belt_grade: '',
  weight_category: '',
  age_category: '',
  gender: '',
  club_representative: '',
  num_athletes: 1,
  athlete_names: '',
  notes: ''
};

// ─── Config ───────────────────────────────────────────────────────────────────

const typeConfig: Record<EventType, {icon: React.ElementType;color: string;bg: string;border: string;}> = {
  Kyorugi: { icon: Swords, color: 'text-primary-700', bg: 'bg-primary-50', border: 'border-primary-200' },
  Poomsae: { icon: Star, color: 'text-purple-700', bg: 'bg-purple-50', border: 'border-purple-200' },
  Casse: { icon: Layers, color: 'text-secondary-700', bg: 'bg-secondary-50', border: 'border-secondary-200' },
  Formation: { icon: GraduationCap, color: 'text-teal-700', bg: 'bg-teal-50', border: 'border-teal-200' },
  'Démonstration': { icon: Tv, color: 'text-blue-700', bg: 'bg-blue-50', border: 'border-blue-200' },
  'Passage de Grade': { icon: Trophy, color: 'text-amber-700', bg: 'bg-amber-50', border: 'border-amber-200' }
};

const statusConfig: Record<EventStatus, {color: string;bg: string;label: string;}> = {
  brouillon: { color: 'text-navy-500', bg: 'bg-navy-50 border border-navy-200', label: 'Brouillon' },
  'publié': { color: 'text-blue-700', bg: 'bg-blue-50 border border-blue-200', label: 'Publié' },
  'en cours': { color: 'text-secondary-700', bg: 'bg-secondary-50 border border-secondary-200', label: 'En cours' },
  'terminé': { color: 'text-green-700', bg: 'bg-green-50 border border-green-200', label: 'Terminé' },
  'annulé': { color: 'text-red-700', bg: 'bg-red-50 border border-red-200', label: 'Annulé' }
};

const levelColors: Record<EventLevel, string> = {
  Local: 'bg-navy-100 text-navy-700',
  Régional: 'bg-blue-100 text-blue-700',
  National: 'bg-primary-100 text-primary-700',
  International: 'bg-purple-100 text-purple-700'
};

const BELT_GRADES = [
'Ceinture Blanche', 'Ceinture Jaune', 'Ceinture Verte', 'Ceinture Bleue',
'Ceinture Rouge', 'Ceinture Noire 1er Dan', 'Ceinture Noire 2ème Dan',
'Ceinture Noire 3ème Dan', 'Ceinture Noire 4ème Dan+'];


const WEIGHT_CATEGORIES = [
'-45kg', '-48kg', '-51kg', '-55kg', '-59kg', '-63kg', '-68kg',
'-73kg', '-78kg', '-80kg', '+80kg', 'Toutes catégories'];


const AGE_CATEGORIES = ['Poussin', 'Benjamin', 'Minime', 'Cadet', 'Junior', 'Senior', 'Vétéran'];

// ─── Helpers ──────────────────────────────────────────────────────────────────

function formatDate(d: string) {
  return new Date(d).toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' });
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

function Toast({ message, type, onClose }: {message: string;type: 'success' | 'error';onClose: () => void;}) {
  useEffect(() => {
    const t = setTimeout(onClose, 4000);
    return () => clearTimeout(t);
  }, [onClose]);
  return (
    <div className={`fixed bottom-6 right-6 z-50 flex items-center gap-3 px-5 py-3.5 rounded-xl card-shadow-md animate-fade-in ${type === 'success' ? 'bg-green-600' : 'bg-red-600'} text-white`}>
      {type === 'success' ? <CheckCircle2 size={18} /> : <AlertCircle size={18} />}
      <span className="text-sm font-500">{message}</span>
      <button onClick={onClose} className="ml-2 opacity-70 hover:opacity-100"><X size={14} /></button>
    </div>);

}

// ─── Registration Modal ───────────────────────────────────────────────────────

async function alertEventRegistrationConfirmation(_params: {
  registrantName: string;
  registrantEmail: string;
  eventName: string;
  eventType: string;
  eventDate: string;
  eventLocation: string;
  registrantType: string;
  licenseNumber?: string;
  clubName?: string;
}): Promise<void> {






  // Placeholder: integrate with your email service here
}function RegistrationModal({ event, onClose, onSuccess



}: {event: TkdEvent;onClose: () => void;onSuccess: () => void;}) {
  const { user, profile } = useAuth();
  const [form, setForm] = useState<RegistrationForm>({
    ...EMPTY_FORM,
    full_name: profile?.fullName || '',
    email: user?.email || ''
  });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const set = (field: keyof RegistrationForm, value: string | number) =>
  setForm((f) => ({ ...f, [field]: value }));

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
      const payload: Record<string, unknown> = {
        event_id: event.id,
        registrant_type: form.registrant_type,
        full_name: form.full_name.trim(),
        email: form.email.trim(),
        phone: form.phone.trim() || null,
        club_name: form.club_name.trim() || null,
        license_number: form.license_number.trim() || null,
        belt_grade: form.belt_grade || null,
        weight_category: form.weight_category || null,
        age_category: form.age_category || null,
        gender: form.gender || null,
        notes: form.notes.trim() || null,
        registration_status: 'pending'
      };
      if (form.registrant_type === 'club') {
        payload.club_representative = form.club_representative.trim() || null;
        payload.num_athletes = form.num_athletes;
        payload.athlete_names = form.athlete_names ?
        form.athlete_names.split('\n').map((s) => s.trim()).filter(Boolean) :
        null;
      }
      if (user?.id) payload.user_id = user.id;

      const { error: dbErr } = await supabase.from('event_registrations').insert(payload);
      if (dbErr) throw dbErr;

      // Send confirmation email to registrant
      await alertEventRegistrationConfirmation({
        registrantName: form.full_name.trim(),
        registrantEmail: form.email.trim(),
        eventName: event.title,
        eventType: event.event_type,
        eventDate: event.date_start ?
        new Date(event.date_start).toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' }) :
        '—',
        eventLocation: [event.venue, event.city].filter(Boolean).join(', ') || '—',
        registrantType: form.registrant_type,
        licenseNumber: form.license_number.trim() || undefined,
        clubName: form.club_name.trim() || undefined
      });

      onSuccess();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erreur lors de la soumission.';
      setError(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const TypeIcon = typeConfig[event.event_type]?.icon || Calendar;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-navy-900/60 backdrop-blur-sm">
      <div className="bg-white rounded-2xl card-shadow-lg w-full max-w-2xl max-h-[90vh] overflow-y-auto animate-fade-in">
        {/* Header */}
        <div className="sticky top-0 bg-white border-b border-navy-100 px-6 py-4 flex items-start justify-between rounded-t-2xl z-10">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <div className={`p-1.5 rounded-lg ${typeConfig[event.event_type]?.bg}`}>
                <TypeIcon size={14} className={typeConfig[event.event_type]?.color} />
              </div>
              <span className={`text-xs font-600 px-2 py-0.5 rounded-full ${levelColors[event.event_level]}`}>
                {event.event_level}
              </span>
            </div>
            <h2 className="text-lg font-700 text-navy-900">{event.title}</h2>
            <p className="text-sm text-navy-500 mt-0.5 flex items-center gap-1.5">
              <CalendarDays size={13} />
              {formatDate(event.date_start)}
              {event.city && <><span className="text-navy-300">·</span><MapPin size={13} />{event.city}</>}
            </p>
          </div>
          <button onClick={onClose} className="p-2 rounded-lg hover:bg-navy-50 text-navy-400 transition-colors">
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-6">
          {/* Registrant Type */}
          <div>
            <label className="block text-sm font-600 text-navy-700 mb-2">Type d'inscription *</label>
            <div className="grid grid-cols-2 gap-3">
              {(['athlete', 'club'] as RegistrantType[]).map((t) =>
              <button
                key={t}
                type="button"
                onClick={() => set('registrant_type', t)}
                className={`flex items-center gap-2.5 px-4 py-3 rounded-xl border-2 text-sm font-600 transition-all ${
                form.registrant_type === t ?
                'border-primary-500 bg-primary-50 text-primary-700' : 'border-navy-200 text-navy-600 hover:border-navy-300'}`
                }>

                  {t === 'athlete' ? <User size={16} /> : <Building2 size={16} />}
                  {t === 'athlete' ? 'Athlète individuel' : 'Club / Équipe'}
                </button>
              )}
            </div>
          </div>

          {/* Personal Info */}
          <div className="space-y-4">
            <h3 className="text-sm font-700 text-navy-800 flex items-center gap-2">
              <User size={14} className="text-primary-500" />
              Informations personnelles
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5">Nom complet *</label>
                <input
                  type="text"
                  value={form.full_name}
                  onChange={(e) => set('full_name', e.target.value)}
                  placeholder="Prénom Nom"
                  required
                  className="w-full px-3.5 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 placeholder-navy-400 focus:outline-none focus:ring-2 focus:ring-primary-300 focus:border-primary-400 transition-all" />

              </div>
              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5">Email *</label>
                <input
                  type="email"
                  value={form.email}
                  onChange={(e) => set('email', e.target.value)}
                  placeholder="email@exemple.com"
                  required
                  className="w-full px-3.5 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 placeholder-navy-400 focus:outline-none focus:ring-2 focus:ring-primary-300 focus:border-primary-400 transition-all" />

              </div>
              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5">Téléphone</label>
                <input
                  type="tel"
                  value={form.phone}
                  onChange={(e) => set('phone', e.target.value)}
                  placeholder="+225 XX XX XX XX XX"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 placeholder-navy-400 focus:outline-none focus:ring-2 focus:ring-primary-300 focus:border-primary-400 transition-all" />

              </div>
              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5">Club d'appartenance</label>
                <input
                  type="text"
                  value={form.club_name}
                  onChange={(e) => set('club_name', e.target.value)}
                  placeholder="Nom du club"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 placeholder-navy-400 focus:outline-none focus:ring-2 focus:ring-primary-300 focus:border-primary-400 transition-all" />

              </div>
            </div>
          </div>

          {/* Athlete-specific fields */}
          {form.registrant_type === 'athlete' &&
          <div className="space-y-4">
              <h3 className="text-sm font-700 text-navy-800 flex items-center gap-2">
                <Award size={14} className="text-primary-500" />
                Informations sportives
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-600 text-navy-600 mb-1.5">N° Licence</label>
                  <input
                  type="text"
                  value={form.license_number}
                  onChange={(e) => set('license_number', e.target.value)}
                  placeholder="TKD-XXXX-XXX"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 placeholder-navy-400 focus:outline-none focus:ring-2 focus:ring-primary-300 focus:border-primary-400 transition-all" />

                </div>
                <div>
                  <label className="block text-xs font-600 text-navy-600 mb-1.5">Genre</label>
                  <select
                  value={form.gender}
                  onChange={(e) => set('gender', e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300 focus:border-primary-400 transition-all bg-white">

                    <option value="">Sélectionner</option>
                    <option value="Masculin">Masculin</option>
                    <option value="Féminin">Féminin</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-600 text-navy-600 mb-1.5">Grade / Ceinture</label>
                  <select
                  value={form.belt_grade}
                  onChange={(e) => set('belt_grade', e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300 focus:border-primary-400 transition-all bg-white">

                    <option value="">Sélectionner</option>
                    {BELT_GRADES.map((g) => <option key={g} value={g}>{g}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-600 text-navy-600 mb-1.5">Catégorie d'âge</label>
                  <select
                  value={form.age_category}
                  onChange={(e) => set('age_category', e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300 focus:border-primary-400 transition-all bg-white">

                    <option value="">Sélectionner</option>
                    {AGE_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-600 text-navy-600 mb-1.5">Catégorie de poids</label>
                  <select
                  value={form.weight_category}
                  onChange={(e) => set('weight_category', e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300 focus:border-primary-400 transition-all bg-white">

                    <option value="">Sélectionner</option>
                    {WEIGHT_CATEGORIES.map((w) => <option key={w} value={w}>{w}</option>)}
                  </select>
                </div>
              </div>
            </div>
          }

          {/* Club-specific fields */}
          {form.registrant_type === 'club' &&
          <div className="space-y-4">
              <h3 className="text-sm font-700 text-navy-800 flex items-center gap-2">
                <Building2 size={14} className="text-primary-500" />
                Informations du club
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-600 text-navy-600 mb-1.5">Représentant du club</label>
                  <input
                  type="text"
                  value={form.club_representative}
                  onChange={(e) => set('club_representative', e.target.value)}
                  placeholder="Nom du responsable"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 placeholder-navy-400 focus:outline-none focus:ring-2 focus:ring-primary-300 focus:border-primary-400 transition-all" />

                </div>
                <div>
                  <label className="block text-xs font-600 text-navy-600 mb-1.5">Nombre d'athlètes</label>
                  <input
                  type="number"
                  min={1}
                  max={50}
                  value={form.num_athletes}
                  onChange={(e) => set('num_athletes', parseInt(e.target.value) || 1)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300 focus:border-primary-400 transition-all" />

                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-600 text-navy-600 mb-1.5">
                    Noms des athlètes <span className="text-navy-400 font-400">(un par ligne)</span>
                  </label>
                  <textarea
                  value={form.athlete_names}
                  onChange={(e) => set('athlete_names', e.target.value)}
                  placeholder="Ahmed Ben Salah&#10;Fatma Trabelsi&#10;..."
                  rows={4}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 placeholder-navy-400 focus:outline-none focus:ring-2 focus:ring-primary-300 focus:border-primary-400 transition-all resize-none" />

                </div>
              </div>
            </div>
          }

          {/* Notes */}
          <div>
            <label className="block text-xs font-600 text-navy-600 mb-1.5">Notes / Remarques</label>
            <textarea
              value={form.notes}
              onChange={(e) => set('notes', e.target.value)}
              placeholder="Informations complémentaires..."
              rows={3}
              className="w-full px-3.5 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 placeholder-navy-400 focus:outline-none focus:ring-2 focus:ring-primary-300 focus:border-primary-400 transition-all resize-none" />

          </div>

          {error &&
          <div className="flex items-center gap-2 px-4 py-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm">
              <AlertCircle size={15} />
              {error}
            </div>
          }

          <div className="flex items-center gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 px-4 py-2.5 rounded-xl border border-navy-200 text-sm font-600 text-navy-600 hover:bg-navy-50 transition-all">

              Annuler
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl gradient-orange text-white text-sm font-700 hover:opacity-90 transition-all disabled:opacity-60 disabled:cursor-not-allowed active:scale-95">

              {submitting ?
              <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" /> :

              <Send size={15} />
              }
              {submitting ? 'Envoi...' : 'Soumettre la demande'}
            </button>
          </div>
        </form>
      </div>
    </div>);

}

// ─── Event Card ───────────────────────────────────────────────────────────────

function EventCard({
  event,
  onRegister,
  onViewDetails




}: {event: TkdEvent;onRegister: (e: TkdEvent) => void;onViewDetails: (e: TkdEvent) => void;}) {
  const TypeIcon = typeConfig[event.event_type]?.icon || Calendar;
  const cfg = typeConfig[event.event_type];
  const statusCfg = statusConfig[event.event_status];
  const deadlinePassed = isDeadlinePassed(event.registration_deadline);
  const canRegister = event.event_status === 'publié' && !deadlinePassed;
  const spotsLeft = event.participant_limit - (event.participants_count || 0);
  const days = daysUntil(event.date_start);

  return (
    <div className="bg-white rounded-2xl border border-navy-100 card-shadow hover:card-shadow-md transition-all duration-200 overflow-hidden group">
      {/* Top accent */}
      <div className={`h-1.5 w-full ${cfg?.bg?.replace('bg-', 'bg-gradient-to-r from-') || 'bg-primary-500'}`} />

      <div className="p-5">
        {/* Badges row */}
        <div className="flex items-center gap-2 flex-wrap mb-3">
          <div className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-600 border ${cfg?.bg} ${cfg?.border} ${cfg?.color}`}>
            <TypeIcon size={11} />
            {event.event_type}
          </div>
          <span className={`px-2.5 py-1 rounded-full text-xs font-600 ${levelColors[event.event_level]}`}>
            {event.event_level}
          </span>
          <span className={`px-2.5 py-1 rounded-full text-xs font-600 ${statusCfg?.bg} ${statusCfg?.color}`}>
            {statusCfg?.label}
          </span>
          {days > 0 && days <= 14 &&
          <span className="px-2.5 py-1 rounded-full text-xs font-600 bg-amber-50 text-amber-700 border border-amber-200">
              Dans {days}j
            </span>
          }
        </div>

        {/* Title */}
        <h3 className="text-base font-700 text-navy-900 leading-snug mb-3 group-hover:text-primary-600 transition-colors">
          {event.title}
        </h3>

        {/* Meta */}
        <div className="space-y-1.5 mb-4">
          <div className="flex items-center gap-2 text-xs text-navy-500">
            <CalendarDays size={13} className="text-navy-400 shrink-0" />
            <span>{formatDate(event.date_start)}{event.date_end && event.date_end !== event.date_start ? ` → ${formatDate(event.date_end)}` : ''}</span>
          </div>
          {(event.venue || event.city) &&
          <div className="flex items-center gap-2 text-xs text-navy-500">
              <MapPin size={13} className="text-navy-400 shrink-0" />
              <span>{[event.venue, event.city].filter(Boolean).join(', ')}</span>
            </div>
          }
          {event.organizer &&
          <div className="flex items-center gap-2 text-xs text-navy-500">
              <Building2 size={13} className="text-navy-400 shrink-0" />
              <span>{event.organizer}</span>
            </div>
          }
          <div className="flex items-center gap-2 text-xs text-navy-500">
            <Users size={13} className="text-navy-400 shrink-0" />
            <span>{event.participants_count || 0} / {event.participant_limit} participants</span>
            {spotsLeft > 0 && spotsLeft <= 10 &&
            <span className="text-amber-600 font-600">({spotsLeft} places restantes)</span>
            }
            {spotsLeft <= 0 && <span className="text-red-600 font-600">(Complet)</span>}
          </div>
          {event.registration_deadline &&
          <div className={`flex items-center gap-2 text-xs ${deadlinePassed ? 'text-red-500' : 'text-navy-500'}`}>
              <Clock size={13} className={deadlinePassed ? 'text-red-400' : 'text-navy-400'} />
              <span>Clôture inscriptions : {formatDate(event.registration_deadline)}</span>
              {deadlinePassed && <span className="font-600">(Expiré)</span>}
            </div>
          }
        </div>

        {/* Categories */}
        {event.categories?.length > 0 &&
        <div className="flex flex-wrap gap-1.5 mb-4">
            {event.categories.slice(0, 4).map((cat, i) =>
          <span key={i} className="px-2 py-0.5 rounded-md bg-navy-50 text-navy-600 text-xs font-500">
                {cat}
              </span>
          )}
            {event.categories.length > 4 &&
          <span className="px-2 py-0.5 rounded-md bg-navy-50 text-navy-400 text-xs">
                +{event.categories.length - 4}
              </span>
          }
          </div>
        }

        {/* Actions */}
        <div className="flex gap-2 pt-1">
          <button
            onClick={() => onViewDetails(event)}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl border border-navy-200 text-xs font-600 text-navy-600 hover:bg-navy-50 transition-all">

            <Eye size={13} />
            Détails
          </button>
          {canRegister && spotsLeft > 0 ?
          <button
            onClick={() => onRegister(event)}
            className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl gradient-orange text-white text-xs font-700 hover:opacity-90 transition-all active:scale-95">

              <ArrowRight size={13} />
              S'inscrire
            </button> :

          <div className={`flex-1 flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-600 ${
          deadlinePassed ? 'bg-navy-100 text-navy-400' : spotsLeft <= 0 ? 'bg-red-50 text-red-400' : 'bg-navy-100 text-navy-400'}`
          }>
              {deadlinePassed ? 'Inscriptions fermées' : spotsLeft <= 0 ? 'Complet' : 'Non disponible'}
            </div>
          }
        </div>
      </div>
    </div>);

}

// ─── Event Detail Panel ───────────────────────────────────────────────────────

function EventDetailPanel({ event, onClose, onRegister }: {event: TkdEvent;onClose: () => void;onRegister: (e: TkdEvent) => void;}) {
  const TypeIcon = typeConfig[event.event_type]?.icon || Calendar;
  const cfg = typeConfig[event.event_type];
  const deadlinePassed = isDeadlinePassed(event.registration_deadline);
  const canRegister = event.event_status === 'publié' && !deadlinePassed;
  const spotsLeft = event.participant_limit - (event.participants_count || 0);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-navy-900/60 backdrop-blur-sm">
      <div className="bg-white rounded-2xl card-shadow-lg w-full max-w-lg max-h-[90vh] overflow-y-auto animate-fade-in">
        <div className="sticky top-0 bg-white border-b border-navy-100 px-6 py-4 flex items-center justify-between rounded-t-2xl z-10">
          <div className={`flex items-center gap-2 px-3 py-1.5 rounded-xl ${cfg?.bg} ${cfg?.border} border`}>
            <TypeIcon size={14} className={cfg?.color} />
            <span className={`text-xs font-700 ${cfg?.color}`}>{event.event_type}</span>
          </div>
          <button onClick={onClose} className="p-2 rounded-lg hover:bg-navy-50 text-navy-400 transition-colors">
            <X size={18} />
          </button>
        </div>
        <div className="p-6 space-y-5">
          <div>
            <div className="flex items-center gap-2 mb-2">
              <span className={`px-2.5 py-1 rounded-full text-xs font-600 ${levelColors[event.event_level]}`}>{event.event_level}</span>
              <span className={`px-2.5 py-1 rounded-full text-xs font-600 ${statusConfig[event.event_status]?.bg} ${statusConfig[event.event_status]?.color}`}>
                {statusConfig[event.event_status]?.label}
              </span>
            </div>
            <h2 className="text-xl font-800 text-navy-900">{event.title}</h2>
            {event.description && <p className="mt-2 text-sm text-navy-600 leading-relaxed">{event.description}</p>}
          </div>

          <div className="grid grid-cols-1 gap-3">
            <div className="flex items-start gap-3 p-3 rounded-xl bg-navy-50">
              <CalendarDays size={16} className="text-primary-500 mt-0.5 shrink-0" />
              <div>
                <p className="text-xs font-600 text-navy-500 mb-0.5">Date</p>
                <p className="text-sm font-600 text-navy-800">
                  {formatDate(event.date_start)}
                  {event.date_end && event.date_end !== event.date_start && ` → ${formatDate(event.date_end)}`}
                </p>
                {event.time_start && <p className="text-xs text-navy-500 mt-0.5">{event.time_start}</p>}
              </div>
            </div>
            {(event.venue || event.city) &&
            <div className="flex items-start gap-3 p-3 rounded-xl bg-navy-50">
                <MapPin size={16} className="text-primary-500 mt-0.5 shrink-0" />
                <div>
                  <p className="text-xs font-600 text-navy-500 mb-0.5">Lieu</p>
                  <p className="text-sm font-600 text-navy-800">{event.venue}</p>
                  {event.city && <p className="text-xs text-navy-500 mt-0.5">{event.city}</p>}
                </div>
              </div>
            }
            <div className="flex items-start gap-3 p-3 rounded-xl bg-navy-50">
              <Users size={16} className="text-primary-500 mt-0.5 shrink-0" />
              <div>
                <p className="text-xs font-600 text-navy-500 mb-0.5">Participants</p>
                <p className="text-sm font-600 text-navy-800">{event.participants_count || 0} inscrits / {event.participant_limit} max</p>
                {spotsLeft > 0 ?
                <p className="text-xs text-green-600 mt-0.5">{spotsLeft} places disponibles</p> :

                <p className="text-xs text-red-600 mt-0.5">Complet</p>
                }
              </div>
            </div>
            {event.registration_deadline &&
            <div className={`flex items-start gap-3 p-3 rounded-xl ${deadlinePassed ? 'bg-red-50' : 'bg-amber-50'}`}>
                <Clock size={16} className={`${deadlinePassed ? 'text-red-500' : 'text-amber-500'} mt-0.5 shrink-0`} />
                <div>
                  <p className={`text-xs font-600 mb-0.5 ${deadlinePassed ? 'text-red-500' : 'text-amber-600'}`}>Clôture des inscriptions</p>
                  <p className={`text-sm font-600 ${deadlinePassed ? 'text-red-700' : 'text-amber-800'}`}>{formatDate(event.registration_deadline)}</p>
                  {deadlinePassed && <p className="text-xs text-red-500 mt-0.5">Délai expiré</p>}
                </div>
              </div>
            }
          </div>

          {event.categories?.length > 0 &&
          <div>
              <p className="text-xs font-700 text-navy-600 mb-2">Catégories</p>
              <div className="flex flex-wrap gap-2">
                {event.categories.map((cat, i) =>
              <span key={i} className="px-2.5 py-1 rounded-lg bg-navy-50 text-navy-700 text-xs font-500 border border-navy-100">{cat}</span>
              )}
              </div>
            </div>
          }

          <PublicEventSponsors eventType="activity" eventId={event.id} />

          {(event.contact_email || event.contact_phone) &&
          <div className="p-4 rounded-xl border border-navy-100 space-y-2">
              <p className="text-xs font-700 text-navy-600">Contact organisateur</p>
              {event.contact_email &&
            <a href={`mailto:${event.contact_email}`} className="flex items-center gap-2 text-sm text-primary-600 hover:underline">
                  <Mail size={13} />{event.contact_email}
                </a>
            }
              {event.contact_phone &&
            <div className="flex items-center gap-2 text-sm text-navy-600">
                  <Phone size={13} />{event.contact_phone}
                </div>
            }
            </div>
          }

          <div className="flex gap-3 pt-2">
            <button onClick={onClose} className="flex-1 px-4 py-2.5 rounded-xl border border-navy-200 text-sm font-600 text-navy-600 hover:bg-navy-50 transition-all">
              Fermer
            </button>
            {canRegister && spotsLeft > 0 &&
            <button
              onClick={() => {onClose();onRegister(event);}}
              className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl gradient-orange text-white text-sm font-700 hover:opacity-90 transition-all active:scale-95">

                <Send size={14} />
                S'inscrire
              </button>
            }
          </div>
        </div>
      </div>
    </div>);

}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function PublicEventsPage() {
  const searchParams = useSearchParams();
  const requestedEventId = searchParams.get('eventId')?.trim() ?? '';
  const [events, setEvents] = useState<TkdEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filterType, setFilterType] = useState<EventType | ''>('');
  const [filterLevel, setFilterLevel] = useState<EventLevel | ''>('');
  const [filterStatus, setFilterStatus] = useState<EventStatus | ''>(requestedEventId ? '' : 'publié');
  const [showFilters, setShowFilters] = useState(false);
  const [selectedEvent, setSelectedEvent] = useState<TkdEvent | null>(null);
  const [detailEvent, setDetailEvent] = useState<TkdEvent | null>(null);
  const [toast, setToast] = useState<{message: string;type: 'success' | 'error';} | null>(null);
  const requestedEventHandled = useRef(false);

  const fetchEvents = useCallback(async () => {
    setLoading(true);
    try {
      const supabase = createClient();
      let query = supabase.
      from('tkd_events').
      select('id,title,event_type,event_status,event_level,description,date_start,date_end,time_start,registration_deadline,venue,city,organizer,participant_limit,participants_count,categories,contact_email,contact_phone').
      neq('event_status', 'brouillon').
      order('date_start', { ascending: true });

      if (filterStatus) query = query.eq('event_status', filterStatus);
      if (filterType) query = query.eq('event_type', filterType);
      if (filterLevel) query = query.eq('event_level', filterLevel);

      const { data, error } = await query;
      if (error) throw error;
      setEvents(data || []);
    } catch {
      setEvents([]);
    } finally {
      setLoading(false);
    }
  }, [filterStatus, filterType, filterLevel]);

  useEffect(() => {fetchEvents();}, [fetchEvents]);

  useEffect(() => {
    if (loading || !requestedEventId || requestedEventHandled.current) return;
    requestedEventHandled.current = true;
    const requestedEvent = events.find((event) => event.id === requestedEventId);
    if (requestedEvent) {
      const spotsLeft = requestedEvent.participant_limit - (requestedEvent.participants_count || 0);
      const canRegister =
        requestedEvent.event_status === 'publié' &&
        !isDeadlinePassed(requestedEvent.registration_deadline) &&
        spotsLeft > 0;
      if (canRegister) setSelectedEvent(requestedEvent);
      else setDetailEvent(requestedEvent);
    } else {
      setToast({ message: 'Cet événement est introuvable ou n’est plus disponible.', type: 'error' });
    }
  }, [events, loading, requestedEventId]);

  const filtered = events.filter((e) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      e.title?.toLowerCase().includes(q) ||
      e.city?.toLowerCase().includes(q) ||
      e.organizer?.toLowerCase().includes(q) ||
      e.venue?.toLowerCase().includes(q));

  });

  const upcoming = filtered.filter((e) => new Date(e.date_start) >= new Date());
  const past = filtered.filter((e) => new Date(e.date_start) < new Date());

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />

      {/* Hero */}
      <div className="gradient-navy relative overflow-hidden">
        <div className="absolute inset-0 opacity-10">
          <div className="absolute top-0 left-1/4 w-96 h-96 bg-primary-500 rounded-full blur-3xl" />
          <div className="absolute bottom-0 right-1/4 w-80 h-80 bg-secondary-600 rounded-full blur-3xl" />
        </div>
        <div className="relative max-w-screen-2xl mx-auto px-4 lg:px-8 xl:px-10 2xl:px-16 py-12 lg:py-16 bg-[rgba(250,250,250,0)]">
          <div className="max-w-2xl">
            <div className="flex items-center gap-2 mb-4">
              <span className="px-3 py-1 rounded-full bg-primary-500/20 text-primary-300 text-xs font-600 border border-primary-500/30">
                Calendrier officiel
              </span>
              <span className="px-3 py-1 rounded-full bg-secondary-600/20 text-xs font-600 border border-secondary-600/30 text-[rgba(252,252,252,1)]">
                Inscriptions ouvertes
              </span>
            </div>
            <h1 className="text-3xl lg:text-4xl font-800 text-white leading-tight">
              Événements & Compétitions
              <span className="block bg-[rgba(252,252,252,0)] text-neutral-50">Taekwondo</span>
            </h1>
            <p className="mt-3 text-navy-300 text-sm lg:text-base max-w-xl">
              Découvrez les prochains événements Kyorugi, Poomsae et Casse. Soumettez votre demande d'inscription directement en ligne.
            </p>
          </div>
        </div>
      </div>

      <div className="max-w-screen-2xl mx-auto px-4 lg:px-8 xl:px-10 2xl:px-16 py-8">
        <PublicClubActivities />

        {/* Search & Filters */}
        <div className="bg-white rounded-2xl border border-navy-100 card-shadow p-4 mb-8">
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-navy-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Rechercher un événement, ville, organisateur..."
                className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 placeholder-navy-400 focus:outline-none focus:ring-2 focus:ring-primary-300 focus:border-primary-400 transition-all" />

            </div>
            <button
              onClick={() => setShowFilters(!showFilters)}
              className={`flex items-center gap-2 px-4 py-2.5 rounded-xl border text-sm font-600 transition-all ${showFilters ? 'border-primary-400 bg-primary-50 text-primary-700' : 'border-navy-200 text-navy-600 hover:bg-navy-50'}`}>

              <Filter size={15} />
              Filtres
              {showFilters ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
            </button>
          </div>

          {showFilters &&
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mt-4 pt-4 border-t border-navy-100">
              <div>
                <label className="block text-xs font-600 text-navy-500 mb-1.5">Statut</label>
                <select
                value={filterStatus}
                onChange={(e) => setFilterStatus(e.target.value as EventStatus | '')}
                className="w-full px-3 py-2 rounded-xl border border-navy-200 text-sm text-navy-700 focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white">

                  <option value="">Tous les statuts</option>
                  <option value="publié">Publié</option>
                  <option value="en cours">En cours</option>
                  <option value="terminé">Terminé</option>
                  <option value="annulé">Annulé</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-600 text-navy-500 mb-1.5">Type</label>
                <select
                value={filterType}
                onChange={(e) => setFilterType(e.target.value as EventType | '')}
                className="w-full px-3 py-2 rounded-xl border border-navy-200 text-sm text-navy-700 focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white">

                  <option value="">Tous les types</option>
                  <option value="Kyorugi">Kyorugi</option>
                  <option value="Poomsae">Poomsae</option>
                  <option value="Casse">Casse</option>
                  <option value="Formation">Formation</option>
                  <option value="Démonstration">Démonstration</option>
                  <option value="Passage de Grade">Passage de Grade</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-600 text-navy-500 mb-1.5">Niveau</label>
                <select
                value={filterLevel}
                onChange={(e) => setFilterLevel(e.target.value as EventLevel | '')}
                className="w-full px-3 py-2 rounded-xl border border-navy-200 text-sm text-navy-700 focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white">

                  <option value="">Tous les niveaux</option>
                  <option value="Local">Local</option>
                  <option value="Régional">Régional</option>
                  <option value="National">National</option>
                  <option value="International">International</option>
                </select>
              </div>
            </div>
          }
        </div>

        {/* Info banner */}
        <div className="flex items-start gap-3 p-4 rounded-xl bg-blue-50 border border-blue-200 mb-8">
          <Info size={16} className="text-blue-500 mt-0.5 shrink-0" />
          <p className="text-sm text-blue-700">
            Les demandes d'inscription sont soumises à validation par les organisateurs. Vous recevrez une confirmation par email une fois votre inscription approuvée.
          </p>
        </div>

        {loading ?
        <div className="flex items-center justify-center py-24">
            <div className="flex flex-col items-center gap-4">
              <div className="w-10 h-10 border-3 border-primary-200 border-t-primary-500 rounded-full animate-spin" />
              <p className="text-sm text-navy-500">Chargement des événements...</p>
            </div>
          </div> :
        filtered.length === 0 ?
        <div className="flex flex-col items-center justify-center py-24 text-center">
            <div className="w-16 h-16 rounded-2xl bg-navy-100 flex items-center justify-center mb-4">
              <Calendar size={28} className="text-navy-400" />
            </div>
            <h3 className="text-lg font-700 text-navy-700 mb-1">Aucun événement trouvé</h3>
            <p className="text-sm text-navy-400 max-w-sm">Modifiez vos filtres ou revenez plus tard pour découvrir les prochains événements.</p>
          </div> :

        <div className="space-y-10">
            {/* Upcoming */}
            {upcoming.length > 0 &&
          <section>
                <div className="flex items-center gap-3 mb-5">
                  <h2 className="text-lg font-800 text-navy-900">Événements à venir</h2>
                  <span className="px-2.5 py-1 rounded-full bg-primary-100 text-primary-700 text-xs font-700">{upcoming.length}</span>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
                  {upcoming.map((ev) =>
              <EventCard key={ev.id} event={ev} onRegister={setSelectedEvent} onViewDetails={setDetailEvent} />
              )}
                </div>
              </section>
          }

            {/* Past */}
            {past.length > 0 &&
          <section>
                <div className="flex items-center gap-3 mb-5">
                  <h2 className="text-lg font-800 text-navy-700">Événements passés</h2>
                  <span className="px-2.5 py-1 rounded-full bg-navy-100 text-navy-500 text-xs font-700">{past.length}</span>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5 opacity-75">
                  {past.map((ev) =>
              <EventCard key={ev.id} event={ev} onRegister={setSelectedEvent} onViewDetails={setDetailEvent} />
              )}
                </div>
              </section>
          }
          </div>
        }
      </div>

      {/* Modals */}
      {detailEvent &&
      <EventDetailPanel
        event={detailEvent}
        onClose={() => setDetailEvent(null)}
        onRegister={(e) => {setDetailEvent(null);setSelectedEvent(e);}} />

      }

      {selectedEvent &&
      <RegistrationModal
        event={selectedEvent}
        onClose={() => setSelectedEvent(null)}
        onSuccess={() => {
          setSelectedEvent(null);
          setToast({ message: 'Demande d\'inscription soumise avec succès ! Vous serez contacté par email.', type: 'success' });
        }} />

      }

      {toast &&
      <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />
      }
    </div>);

}