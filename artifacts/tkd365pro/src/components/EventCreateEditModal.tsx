'use client';
import React, { useState, useEffect } from 'react';
import { X, Save, Loader2, Calendar, MapPin, Users, Trophy, Swords, Star, Zap, AlertCircle } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';

type CompType = 'Kyorugi' | 'Poomsae' | 'Casse';
type CompStatus = 'à venir' | 'en cours' | 'terminée';

export interface EventFormData {
  name: string;
  comp_type: CompType;
  status: CompStatus;
  date_start: string;
  date_end: string;
  location: string;
  city: string;
  capacity: number;
  athlete_limit: number | '';
  registration_deadline: string;
  organizer: string;
  organizer_level: string;
  level: string;
  entry_fee: number;
}

export interface EventModalProps {
  /** null = create mode, object = edit mode */
  event?: ({ id: string; comp_type?: string; status?: string } & Omit<Partial<EventFormData>, 'comp_type' | 'status'>) | null;
  /** Lock the comp_type when opened from a specific competition page */
  lockedType?: CompType;
  onClose: () => void;
  onSaved: () => void;
  addToast: (opts: { type: 'success' | 'error' | 'warning'; message: string }) => void;
}

const COMP_TYPES: CompType[] = ['Kyorugi', 'Poomsae', 'Casse'];
const COMP_STATUSES: CompStatus[] = ['à venir', 'en cours', 'terminée'];
const LEVELS = ['Régional', 'National', 'International'];
const ORGANIZER_LEVELS = ['Fédération', 'Ligue', 'Club'];

const COMP_TYPE_CONFIG: Record<CompType, { label: string; color: string; icon: React.ElementType }> = {
  Kyorugi: { label: 'Kyorugi', color: 'text-red-600', icon: Swords },
  Poomsae: { label: 'Poomsae', color: 'text-violet-600', icon: Star },
  Casse:   { label: 'Casse',   color: 'text-amber-600', icon: Zap },
};

const STATUS_LABELS: Record<CompStatus, string> = {
  'à venir': 'À venir',
  'en cours': 'En cours',
  'terminée': 'Terminée',
};

function buildEmpty(lockedType?: CompType): EventFormData {
  return {
    name: '',
    comp_type: lockedType ?? 'Kyorugi',
    status: 'à venir',
    date_start: '',
    date_end: '',
    location: '',
    city: '',
    capacity: 0,
    athlete_limit: '',
    registration_deadline: '',
    organizer: '',
    organizer_level: 'Fédération',
    level: 'National',
    entry_fee: 0,
  };
}

interface FieldError {
  name?: string;
  date_start?: string;
  date_end?: string;
  registration_deadline?: string;
}

export default function EventCreateEditModal({
  event,
  lockedType,
  onClose,
  onSaved,
  addToast,
}: EventModalProps) {
  const supabase = createClient();
  const isEdit = !!event?.id;

  const [form, setForm] = useState<EventFormData>(() => {
    if (event) {
      const compType: CompType =
        event.comp_type && COMP_TYPES.includes(event.comp_type as CompType)
          ? (event.comp_type as CompType)
          : lockedType ?? 'Kyorugi';
      const status: CompStatus =
        event.status && COMP_STATUSES.includes(event.status as CompStatus)
          ? (event.status as CompStatus)
          : 'à venir';
      return {
        name: event.name ?? '',
        comp_type: compType,
        status,
        date_start: event.date_start ?? '',
        date_end: event.date_end ?? '',
        location: event.location ?? '',
        city: event.city ?? '',
        capacity: event.capacity ?? 0,
        athlete_limit: event.athlete_limit ?? '',
        registration_deadline: event.registration_deadline ?? '',
        organizer: event.organizer ?? '',
        organizer_level: event.organizer_level ?? 'Fédération',
        level: event.level ?? 'National',
        entry_fee: event.entry_fee ?? 0,
      };
    }
    return buildEmpty(lockedType);
  });

  const [errors, setErrors] = useState<FieldError>({});
  const [saving, setSaving] = useState(false);

  // Trap focus inside modal
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  function set<K extends keyof EventFormData>(key: K, value: EventFormData[K]) {
    setForm(prev => ({ ...prev, [key]: value }));
    if (errors[key as keyof FieldError]) {
      setErrors(prev => ({ ...prev, [key]: undefined }));
    }
  }

  function validate(): boolean {
    const errs: FieldError = {};
    if (!form.name.trim()) errs.name = 'Le nom de la compétition est requis';
    if (!form.date_start) errs.date_start = 'La date de début est requise';
    if (form.date_end && form.date_start && form.date_end < form.date_start) {
      errs.date_end = 'La date de fin doit être après la date de début';
    }
    if (form.registration_deadline && form.date_start && form.registration_deadline > form.date_start) {
      errs.registration_deadline = 'La date limite doit être avant la date de début';
    }
    setErrors(errs);
    return Object.keys(errs).length === 0;
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!validate()) return;

    setSaving(true);
    const payload = {
      name: form.name.trim(),
      comp_type: form.comp_type,
      status: form.status,
      date_start: form.date_start,
      date_end: form.date_end || null,
      location: form.location.trim(),
      city: form.city.trim(),
      capacity: form.capacity,
      athlete_limit: form.athlete_limit === '' ? null : Number(form.athlete_limit),
      registration_deadline: form.registration_deadline || null,
      organizer: form.organizer.trim(),
      organizer_level: form.organizer_level,
      level: form.level,
      entry_fee: form.entry_fee,
    };

    let error: Error | null = null;
    if (isEdit) {
      ({ error } = await supabase.from('competitions').update(payload).eq('id', event!.id));
    } else {
      ({ error } = await supabase.from('competitions').insert(payload));
    }

    setSaving(false);
    if (error) {
      addToast({ type: 'error', message: (error as any).message });
    } else {
      addToast({
        type: 'success',
        message: isEdit
          ? `Compétition « ${form.name} » mise à jour avec succès`
          : `Compétition « ${form.name} » créée avec succès`,
      });
      onSaved();
      onClose();
    }
  }

  const inputCls = (err?: string) =>
    `w-full px-3 py-2.5 rounded-xl border text-sm focus:outline-none focus:ring-2 transition-all bg-white ${
      err
        ? 'border-red-300 focus:ring-red-200 focus:border-red-400' :'border-slate-200 focus:ring-primary-200 focus:border-primary-400'
    }`;

  const TypeIcon = COMP_TYPE_CONFIG[form.comp_type]?.icon ?? Trophy;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4"
      onClick={e => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 shrink-0">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl bg-primary-50">
              <TypeIcon size={18} className={COMP_TYPE_CONFIG[form.comp_type]?.color ?? 'text-primary-600'} />
            </div>
            <div>
              <h2 className="text-base font-700 text-navy-900">
                {isEdit ? 'Modifier la compétition' : 'Nouvelle compétition'}
              </h2>
              <p className="text-xs text-navy-400">
                {isEdit ? `Modification de « ${event?.name ?? ''} »` : 'Remplissez les informations ci-dessous'}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-xl hover:bg-slate-100 text-slate-400 hover:text-slate-600 transition-colors"
          >
            <X size={18} />
          </button>
        </div>

        {/* Scrollable body */}
        <form onSubmit={handleSave} className="flex-1 overflow-y-auto px-6 py-5 space-y-5">

          {/* Section: Informations générales */}
          <div className="space-y-4">
            <h3 className="text-xs font-700 text-navy-500 uppercase tracking-wider flex items-center gap-2">
              <Trophy size={13} /> Informations générales
            </h3>

            {/* Name */}
            <div>
              <label className="block text-sm font-600 text-navy-700 mb-1.5">
                Nom de la compétition <span className="text-red-500">*</span>
              </label>
              <input
                value={form.name}
                onChange={e => set('name', e.target.value)}
                placeholder="Ex: Championnat National Kyorugi 2026"
                className={inputCls(errors.name)}
              />
              {errors.name && (
                <p className="mt-1 text-xs text-red-500 flex items-center gap-1">
                  <AlertCircle size={11} /> {errors.name}
                </p>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              {/* Type */}
              <div>
                <label className="block text-sm font-600 text-navy-700 mb-1.5">Type <span className="text-red-500">*</span></label>
                <select
                  value={form.comp_type}
                  onChange={e => set('comp_type', e.target.value as CompType)}
                  disabled={!!lockedType}
                  className={`${inputCls()} ${lockedType ? 'opacity-60 cursor-not-allowed' : ''}`}
                >
                  {COMP_TYPES.map(t => (
                    <option key={t} value={t}>{COMP_TYPE_CONFIG[t].label}</option>
                  ))}
                </select>
              </div>

              {/* Status */}
              <div>
                <label className="block text-sm font-600 text-navy-700 mb-1.5">Statut</label>
                <select
                  value={form.status}
                  onChange={e => set('status', e.target.value as CompStatus)}
                  className={inputCls()}
                >
                  {COMP_STATUSES.map(s => (
                    <option key={s} value={s}>{STATUS_LABELS[s]}</option>
                  ))}
                </select>
              </div>

              {/* Level */}
              <div>
                <label className="block text-sm font-600 text-navy-700 mb-1.5">Niveau</label>
                <select
                  value={form.level}
                  onChange={e => set('level', e.target.value)}
                  className={inputCls()}
                >
                  {LEVELS.map(l => <option key={l} value={l}>{l}</option>)}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {/* Organizer */}
              <div>
                <label className="block text-sm font-600 text-navy-700 mb-1.5">Organisateur</label>
                <input
                  value={form.organizer}
                  onChange={e => set('organizer', e.target.value)}
                  placeholder="Ex: Fédération Ivoirienne de Taekwondo (FITKD)"
                  className={inputCls()}
                />
              </div>

              {/* Organizer level */}
              <div>
                <label className="block text-sm font-600 text-navy-700 mb-1.5">Niveau organisateur</label>
                <select
                  value={form.organizer_level}
                  onChange={e => set('organizer_level', e.target.value)}
                  className={inputCls()}
                >
                  {ORGANIZER_LEVELS.map(o => <option key={o} value={o}>{o}</option>)}
                </select>
              </div>
            </div>
          </div>

          {/* Section: Dates & Lieu */}
          <div className="space-y-4 pt-1">
            <h3 className="text-xs font-700 text-navy-500 uppercase tracking-wider flex items-center gap-2">
              <Calendar size={13} /> Dates &amp; Lieu
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-sm font-600 text-navy-700 mb-1.5">
                  Date de début <span className="text-red-500">*</span>
                </label>
                <input
                  type="date"
                  value={form.date_start}
                  onChange={e => set('date_start', e.target.value)}
                  className={inputCls(errors.date_start)}
                />
                {errors.date_start && (
                  <p className="mt-1 text-xs text-red-500 flex items-center gap-1">
                    <AlertCircle size={11} /> {errors.date_start}
                  </p>
                )}
              </div>

              <div>
                <label className="block text-sm font-600 text-navy-700 mb-1.5">Date de fin</label>
                <input
                  type="date"
                  value={form.date_end}
                  onChange={e => set('date_end', e.target.value)}
                  className={inputCls(errors.date_end)}
                />
                {errors.date_end && (
                  <p className="mt-1 text-xs text-red-500 flex items-center gap-1">
                    <AlertCircle size={11} /> {errors.date_end}
                  </p>
                )}
              </div>

              <div>
                <label className="block text-sm font-600 text-navy-700 mb-1.5">Date limite d'inscription</label>
                <input
                  type="date"
                  value={form.registration_deadline}
                  onChange={e => set('registration_deadline', e.target.value)}
                  className={inputCls(errors.registration_deadline)}
                />
                {errors.registration_deadline && (
                  <p className="mt-1 text-xs text-red-500 flex items-center gap-1">
                    <AlertCircle size={11} /> {errors.registration_deadline}
                  </p>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-600 text-navy-700 mb-1.5">
                  <MapPin size={12} className="inline mr-1" />Ville
                </label>
                <input
                  value={form.city}
                  onChange={e => set('city', e.target.value)}
                  placeholder="Ex: Casablanca"
                  className={inputCls()}
                />
              </div>

              <div>
                <label className="block text-sm font-600 text-navy-700 mb-1.5">Lieu / Salle</label>
                <input
                  value={form.location}
                  onChange={e => set('location', e.target.value)}
                  placeholder="Ex: Complexe Sportif Mohammed V"
                  className={inputCls()}
                />
              </div>
            </div>
          </div>

          {/* Section: Inscriptions & Limites */}
          <div className="space-y-4 pt-1">
            <h3 className="text-xs font-700 text-navy-500 uppercase tracking-wider flex items-center gap-2">
              <Users size={13} /> Inscriptions &amp; Limites
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-sm font-600 text-navy-700 mb-1.5">Capacité totale</label>
                <input
                  type="number"
                  min={0}
                  value={form.capacity}
                  onChange={e => set('capacity', parseInt(e.target.value) || 0)}
                  className={inputCls()}
                />
              </div>

              <div>
                <label className="block text-sm font-600 text-navy-700 mb-1.5">
                  Limite d'athlètes
                  <span className="ml-1 text-xs text-navy-400">(optionnel)</span>
                </label>
                <input
                  type="number"
                  min={0}
                  value={form.athlete_limit}
                  onChange={e => set('athlete_limit', e.target.value === '' ? '' : parseInt(e.target.value) || 0)}
                  placeholder="Illimité"
                  className={inputCls()}
                />
              </div>

              <div>
                <label className="block text-sm font-600 text-navy-700 mb-1.5">Frais d'inscription (MAD)</label>
                <input
                  type="number"
                  min={0}
                  step={0.01}
                  value={form.entry_fee}
                  onChange={e => set('entry_fee', parseFloat(e.target.value) || 0)}
                  className={inputCls()}
                />
              </div>
            </div>
          </div>
        </form>

        {/* Footer */}
        <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-slate-100 shrink-0 bg-slate-50/50">
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="px-5 py-2.5 rounded-xl border border-slate-200 text-sm font-600 text-navy-600 hover:bg-slate-100 transition-colors disabled:opacity-50"
          >
            Annuler
          </button>
          <button
            type="submit"
            form=""
            onClick={handleSave}
            disabled={saving}
            className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-primary-600 text-white text-sm font-600 hover:bg-primary-700 disabled:opacity-60 transition-colors shadow-sm"
          >
            {saving ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}
            {isEdit ? 'Enregistrer les modifications' : 'Créer la compétition'}
          </button>
        </div>
      </div>
    </div>
  );
}
