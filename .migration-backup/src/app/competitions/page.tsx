'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { Trophy, Plus, Pencil, Trash2, Eye, Search, Calendar, MapPin, Users, ChevronDown, X, Shield, Flag, Swords, Star, Layers, CheckCircle2, Clock, AlertCircle, LayoutGrid, List, CalendarDays, Building2, Hash, Download, FileText } from 'lucide-react';

import { useAuth, FederationRole } from '@/contexts/AuthContext';
import { alertFederationEvent, alertScheduleChange } from '@/lib/emailAlerts';
import { createClient } from '@/lib/supabase/client';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { useRealtimeSync } from '@/hooks/useRealtimeSync';
import EventFilesSection from '@/components/EventFilesSection';


// ─── Types ───────────────────────────────────────────────────────────────────

type CompType = 'Kyorugi' | 'Poomsae' | 'Casse';
type CompStatus = 'à venir' | 'en cours' | 'terminée';
type RoleKey = 'Fédération' | 'Ligue' | 'Club' | 'Coach' | 'Arbitre' | 'Maître';
type ViewMode = 'grid' | 'list' | 'schedule';

interface Competition {
  id: string;
  name: string;
  type: CompType;
  status: CompStatus;
  dateStart: string;
  dateEnd: string;
  dateDisplay: string;
  location: string;
  venue: string;
  city: string;
  capacity: number;
  participants: number;
  organizer: string;
  organizerLevel: 'Fédération' | 'Ligue' | 'Club';
  level: string;
  categories: string[];
  registrationDeadline: string;
}

// ─── Mock Data ────────────────────────────────────────────────────────────────

const mockCompetitions: Competition[] = [
  {
    id: 'c1', name: 'Championnat National Kyorugi U18', type: 'Kyorugi', status: 'en cours',
    dateStart: '2026-04-12', dateEnd: '2026-04-14', dateDisplay: '12–14 Avr 2026',
    location: 'Tunis — Salle Omnisports', venue: 'Salle Omnisports El Menzah', city: 'Tunis',
    capacity: 500, participants: 312, organizer: 'Fédération Nationale', organizerLevel: 'Fédération',
    level: 'National', categories: ['U18 -45kg', 'U18 -55kg', 'U18 -63kg', 'U18 +73kg'],
    registrationDeadline: '2026-04-05'
  },
  {
    id: 'c2', name: 'Open Poomsae Ligue Nord', type: 'Poomsae', status: 'à venir',
    dateStart: '2026-04-20', dateEnd: '2026-04-20', dateDisplay: '20 Avr 2026',
    location: 'Bizerte — Complexe Sportif', venue: 'Complexe Sportif de Bizerte', city: 'Bizerte',
    capacity: 300, participants: 148, organizer: 'Ligue Nord', organizerLevel: 'Ligue',
    level: 'Régional', categories: ['Individuel', 'Paire', 'Équipe'],
    registrationDeadline: '2026-04-13'
  },
  {
    id: 'c3', name: 'Coupe de Casse Interclubs', type: 'Casse', status: 'à venir',
    dateStart: '2026-04-27', dateEnd: '2026-04-27', dateDisplay: '27 Avr 2026',
    location: 'Sfax — Dojo Central', venue: 'Dojo Central de Sfax', city: 'Sfax',
    capacity: 200, participants: 96, organizer: 'Ligue Sud', organizerLevel: 'Ligue',
    level: 'Régional', categories: ['Vitesse', 'Puissance', 'Technique'],
    registrationDeadline: '2026-04-20'
  },
  {
    id: 'c4', name: 'Grand Prix Kyorugi Senior', type: 'Kyorugi', status: 'à venir',
    dateStart: '2026-05-03', dateEnd: '2026-05-04', dateDisplay: '3–4 Mai 2026',
    location: 'Sousse — Palais des Sports', venue: 'Palais des Sports de Sousse', city: 'Sousse',
    capacity: 600, participants: 224, organizer: 'Fédération Nationale', organizerLevel: 'Fédération',
    level: 'National', categories: ['Senior -58kg', 'Senior -68kg', 'Senior -80kg', 'Senior +80kg'],
    registrationDeadline: '2026-04-25'
  },
  {
    id: 'c5', name: 'Championnat Régional Poomsae', type: 'Poomsae', status: 'terminée',
    dateStart: '2026-03-08', dateEnd: '2026-03-08', dateDisplay: '8 Mar 2026',
    location: 'Nabeul — Salle Municipale', venue: 'Salle Municipale de Nabeul', city: 'Nabeul',
    capacity: 250, participants: 187, organizer: 'Ligue Cap Bon', organizerLevel: 'Ligue',
    level: 'Régional', categories: ['Individuel', 'Paire'],
    registrationDeadline: '2026-03-01'
  },
  {
    id: 'c6', name: 'Tournoi Kyorugi Cadet', type: 'Kyorugi', status: 'terminée',
    dateStart: '2026-03-15', dateEnd: '2026-03-15', dateDisplay: '15 Mar 2026',
    location: 'Gabès — Complexe Sportif', venue: 'Complexe Sportif de Gabès', city: 'Gabès',
    capacity: 350, participants: 264, organizer: 'Ligue Sud-Est', organizerLevel: 'Ligue',
    level: 'Régional', categories: ['Cadet -37kg', 'Cadet -45kg', 'Cadet -55kg'],
    registrationDeadline: '2026-03-08'
  },
  {
    id: 'c7', name: 'Démonstration Casse Nationale', type: 'Casse', status: 'terminée',
    dateStart: '2026-03-22', dateEnd: '2026-03-22', dateDisplay: '22 Mar 2026',
    location: 'Tunis — Palais des Congrès', venue: 'Palais des Congrès de Tunis', city: 'Tunis',
    capacity: 150, participants: 72, organizer: 'Fédération Nationale', organizerLevel: 'Fédération',
    level: 'National', categories: ['Vitesse', 'Puissance'],
    registrationDeadline: '2026-03-15'
  },
  {
    id: 'c8', name: 'Interligues Poomsae 2026', type: 'Poomsae', status: 'en cours',
    dateStart: '2026-04-10', dateEnd: '2026-04-11', dateDisplay: '10–11 Avr 2026',
    location: 'Monastir — Salle Omnisports', venue: 'Salle Omnisports de Monastir', city: 'Monastir',
    capacity: 400, participants: 203, organizer: 'Fédération Nationale', organizerLevel: 'Fédération',
    level: 'National', categories: ['Individuel', 'Équipe', 'Mixte'],
    registrationDeadline: '2026-04-03'
  },
  {
    id: 'c9', name: 'Tournoi Club Étoile Kyorugi', type: 'Kyorugi', status: 'à venir',
    dateStart: '2026-05-10', dateEnd: '2026-05-10', dateDisplay: '10 Mai 2026',
    location: 'Tunis — Dojo Étoile', venue: 'Dojo Club Étoile de Tunis', city: 'Tunis',
    capacity: 120, participants: 64, organizer: 'Club Étoile de Tunis', organizerLevel: 'Club',
    level: 'Local', categories: ['Junior -45kg', 'Junior -55kg'],
    registrationDeadline: '2026-05-03'
  },
  {
    id: 'c10', name: 'Coupe Poomsae Jeunes Sfax', type: 'Poomsae', status: 'à venir',
    dateStart: '2026-05-17', dateEnd: '2026-05-17', dateDisplay: '17 Mai 2026',
    location: 'Sfax — Salle Club Avenir', venue: 'Salle Club Avenir Sportif', city: 'Sfax',
    capacity: 100, participants: 52, organizer: 'Club Avenir Sportif Sfax', organizerLevel: 'Club',
    level: 'Local', categories: ['Individuel', 'Paire'],
    registrationDeadline: '2026-05-10'
  },
];

// ─── Role permissions ─────────────────────────────────────────────────────────

const rolePermissions: Record<RoleKey, { canCreate: boolean; canEdit: boolean; canDelete: boolean; canView: boolean; scope: string }> = {
  Fédération: { canCreate: true, canEdit: true, canDelete: true, canView: true, scope: 'Toutes les compétitions' },
  Ligue:      { canCreate: true, canEdit: true, canDelete: true, canView: true, scope: 'Compétitions de la ligue' },
  Club:       { canCreate: true, canEdit: true, canDelete: false, canView: true, scope: 'Compétitions du club' },
  Coach:      { canCreate: false, canEdit: false, canDelete: false, canView: true, scope: 'Lecture seule' },
  Arbitre:    { canCreate: false, canEdit: false, canDelete: false, canView: true, scope: 'Lecture seule' },
  Maître:     { canCreate: false, canEdit: false, canDelete: false, canView: true, scope: 'Lecture seule' },
};

// ─── Auth Role Mapping ────────────────────────────────────────────────────────

function mapAuthRole(authRole: FederationRole | null): RoleKey {
  const map: Record<FederationRole, RoleKey> = {
    federation: 'Fédération',
    ligue:      'Ligue',
    club:       'Club',
    coach:      'Coach',
    arbitre:    'Arbitre',
    maitre:     'Maître',
    athlete:    'Arbitre',
  };
  return authRole ? map[authRole] : 'Arbitre';
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

const typeConfig: Record<CompType, { icon: React.ElementType; color: string; bg: string; border: string; dot: string; accent: string }> = {
  Kyorugi: { icon: Swords,  color: 'text-primary-700', bg: 'bg-primary-50',   border: 'border-primary-200', dot: 'bg-primary-500', accent: 'bg-primary-500' },
  Poomsae: { icon: Star,    color: 'text-purple-700',  bg: 'bg-purple-50',    border: 'border-purple-200',  dot: 'bg-purple-500',  accent: 'bg-purple-500' },
  Casse:   { icon: Layers,  color: 'text-secondary-700', bg: 'bg-secondary-50', border: 'border-secondary-200', dot: 'bg-secondary-500', accent: 'bg-secondary-500' },
};

const statusConfig: Record<CompStatus, { icon: React.ElementType; color: string; bg: string; label: string; ring: string }> = {
  'à venir':  { icon: Clock,        color: 'text-blue-700',       bg: 'bg-blue-50 border border-blue-200',       label: 'À venir',  ring: 'ring-blue-200' },
  'en cours': { icon: AlertCircle,  color: 'text-secondary-700',  bg: 'bg-secondary-50 border border-secondary-200', label: 'En cours', ring: 'ring-secondary-200' },
  'terminée': { icon: CheckCircle2, color: 'text-navy-500',       bg: 'bg-navy-50 border border-navy-200',       label: 'Terminée', ring: 'ring-navy-200' },
};

const ALL_TYPES: CompType[] = ['Kyorugi', 'Poomsae', 'Casse'];
const ALL_STATUSES: CompStatus[] = ['à venir', 'en cours', 'terminée'];
const ROLES: RoleKey[] = ['Fédération', 'Ligue', 'Club', 'Coach', 'Arbitre', 'Maître'];

// ─── Export Utilities ─────────────────────────────────────────────────────────

function exportCompetitionsCSV(competitions: Competition[]) {
  const headers = ['Nom', 'Type', 'Statut', 'Dates', 'Ville', 'Lieu', 'Niveau', 'Organisateur', 'Participants', 'Capacité', 'Clôture inscriptions'];
  const rows = competitions.map(c => [
    c.name, c.type, c.status, c.dateDisplay, c.city, c.venue,
    c.level, c.organizer, c.participants, c.capacity, c.registrationDeadline,
  ]);
  const csv = [headers, ...rows].map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = 'competitions.csv'; a.click();
  URL.revokeObjectURL(url);
}

function exportCompetitionsPDF(competitions: Competition[]) {
  const rows = competitions.map(c =>
    `<tr><td>${c.name}</td><td>${c.type}</td><td>${c.status}</td><td>${c.dateDisplay}</td><td>${c.city}</td><td>${c.level}</td><td>${c.organizer}</td><td>${c.participants}/${c.capacity}</td></tr>`
  ).join('');
  const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Compétitions</title>
  <style>body{font-family:Arial,sans-serif;font-size:11px;margin:20px}h1{font-size:16px;margin-bottom:12px}
  table{width:100%;border-collapse:collapse}th,td{border:1px solid #ccc;padding:5px 8px;text-align:left}
  th{background:#1e3a5f;color:#fff}tr:nth-child(even){background:#f5f7fa}
  @media print{body{margin:0}}</style></head>
  <body><h1>Liste des Compétitions — ${new Date().toLocaleDateString('fr-FR')}</h1>
  <table><thead><tr><th>Nom</th><th>Type</th><th>Statut</th><th>Dates</th><th>Ville</th><th>Niveau</th><th>Organisateur</th><th>Participants</th></tr></thead>
  <tbody>${rows}</tbody></table></body></html>`;
  const win = window.open('', '_blank');
  if (win) { win.document.write(html); win.document.close(); win.print(); }
}

// ─── Modal ────────────────────────────────────────────────────────────────────

interface ModalProps {
  mode: 'create' | 'edit' | 'delete' | 'view';
  competition?: Competition;
  onClose: () => void;
  onSaved?: (type: 'create' | 'edit' | 'delete') => void;
}

function CompetitionModal({ mode, competition, onClose, onSaved }: ModalProps) {
  const [form, setForm] = useState<Partial<Competition>>(
    competition ?? { type: 'Kyorugi', status: 'à venir', level: 'Régional', organizerLevel: 'Fédération' }
  );
  const { profile } = useAuth();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const isDelete = mode === 'delete';
  const isView   = mode === 'view';
  const isEdit   = mode === 'edit';
  const isCreate = mode === 'create';

  const titles = {
    create: 'Nouvelle compétition',
    edit: 'Modifier la compétition',
    delete: 'Supprimer la compétition',
    view: 'Détails de la compétition'
  };

  function validate(): boolean {
    const errs: Record<string, string> = {};
    if (!isDelete && !isView) {
      if (!form.name?.trim()) errs.name = 'Le nom de la compétition est requis.';
      if (!form.dateStart) errs.dateStart = 'La date de début est requise.';
      if (!form.city?.trim()) errs.city = 'La ville est requise.';
      if (!form.organizer?.trim()) errs.organizer = 'L\'organisateur est requis.';
    }
    setFieldErrors(errs);
    return Object.keys(errs).length === 0;
  }

  async function handleSave() {
    if (!validate()) return;
    setSaving(true);
    setError(null);
    const supabase = createClient();

    const dateDisplay = form.dateStart
      ? (form.dateEnd && form.dateEnd !== form.dateStart
          ? `${form.dateStart} – ${form.dateEnd}`
          : form.dateStart)
      : '';

    const payload = {
      name: form.name?.trim() ?? '',
      comp_type: form.type ?? 'Kyorugi',
      status: form.status ?? 'à venir',
      date_start: form.dateStart ?? '',
      date_end: form.dateEnd ?? '',
      date_display: dateDisplay,
      location: form.location ?? `${form.city ?? ''} — ${form.venue ?? ''}`,
      venue: form.venue ?? '',
      city: form.city ?? '',
      capacity: form.capacity ?? 0,
      participants: form.participants ?? 0,
      organizer: form.organizer ?? '',
      organizer_level: form.organizerLevel ?? 'Fédération',
      level: form.level ?? 'Régional',
      categories: form.categories ?? [],
      registration_deadline: form.registrationDeadline ?? '',
    };

    let err;
    if (isCreate) {
      const { error: insertErr } = await supabase.from('competitions').insert(payload);
      err = insertErr;
      if (!insertErr && form.name) {
        alertFederationEvent({
          eventName: form.name,
          eventType: form.type ?? 'Kyorugi',
          date: payload.date_display,
          location: payload.location,
          organizer: form.organizer ?? profile?.fullName ?? '',
        });
      }
    } else if (isEdit && competition) {
      const { error: updateErr } = await supabase.from('competitions').update(payload).eq('id', competition.id);
      err = updateErr;
      if (!updateErr) {
        const changes: string[] = [];
        if (form.dateStart !== competition.dateStart) changes.push('Date');
        if (form.location !== competition.location) changes.push('Lieu');
        if (form.venue !== competition.venue) changes.push('Salle');
        if (changes.length > 0) {
          alertScheduleChange({
            competitionName: competition.name,
            changeType: changes.join(', '),
            oldValue: `${competition.dateDisplay} — ${competition.location}`,
            newValue: `${payload.date_display} — ${payload.location}`,
            updatedBy: profile?.fullName ?? 'Administrateur',
          });
        }
      }
    } else if (isDelete && competition) {
      const { error: deleteErr } = await supabase.from('competitions').delete().eq('id', competition.id);
      err = deleteErr;
    }

    setSaving(false);
    if (err) {
      setError(err.message);
    } else {
      onSaved?.(mode as 'create' | 'edit' | 'delete');
      onClose();
    }
  }

  const inputClass = (field: string) =>
    `w-full px-3.5 py-2.5 rounded-xl border text-sm text-navy-800 placeholder-navy-300 focus:outline-none focus:ring-2 transition-all min-h-[48px] ${
      fieldErrors[field]
        ? 'border-red-400 focus:border-red-400 focus:ring-red-100' :'border-navy-200 focus:ring-primary-300 focus:border-primary-400'
    }`;

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-navy-900/60 backdrop-blur-sm animate-fade-in">
      <div className="bg-white rounded-t-2xl sm:rounded-2xl card-shadow-lg w-full sm:max-w-2xl overflow-hidden max-h-[95vh] sm:max-h-[90vh] flex flex-col">
        {/* Header */}
        <div className={`px-4 sm:px-6 py-4 flex items-center justify-between border-b border-navy-100 shrink-0 ${isDelete ? 'bg-red-50' : 'bg-white'}`}>
          <div className="flex items-center gap-3">
            <div className={`p-2 rounded-xl ${isDelete ? 'bg-red-100' : 'bg-primary-100'}`}>
              {isDelete ? <Trash2 size={18} className="text-red-600" /> : isView ? <Eye size={18} className="text-primary-600" /> : <Trophy size={18} className="text-primary-600" />}
            </div>
            <h2 className="text-sm sm:text-base font-700 text-navy-800">{titles[mode]}</h2>
          </div>
          <button onClick={onClose} className="p-2 rounded-lg hover:bg-navy-100 text-navy-400 transition-colors min-w-[40px] min-h-[40px] flex items-center justify-center">
            <X size={18} />
          </button>
        </div>

        {/* Body */}
        <div className="px-4 sm:px-6 py-4 sm:py-5 overflow-y-auto flex-1">
          {error && (
            <div className="mb-4 p-3 rounded-xl bg-red-50 border border-red-200 flex items-start gap-2">
              <AlertCircle size={14} className="text-red-500 mt-0.5 shrink-0" />
              <p className="text-xs text-red-700">{error}</p>
            </div>
          )}
          {/* ── DELETE ── */}
          {isDelete && competition && (
            <div className="space-y-4">
              <p className="text-sm text-navy-600">
                Êtes-vous sûr de vouloir supprimer la compétition <span className="font-700 text-navy-800">«&nbsp;{competition.name}&nbsp;»</span> ? Cette action est irréversible.
              </p>
              <div className="p-3 rounded-xl bg-red-50 border border-red-200 flex items-start gap-3">
                <AlertCircle size={16} className="text-red-500 mt-0.5 shrink-0" />
                <p className="text-xs text-red-700">Toutes les inscriptions et résultats associés seront également supprimés.</p>
              </div>
            </div>
          )}

          {/* ── VIEW ── */}
          {isView && competition && (
            <div className="space-y-4 sm:space-y-5">
              {/* Badges */}
              <div className="flex items-center gap-2 flex-wrap">
                {(() => { const tc = typeConfig[competition.type]; const TIcon = tc.icon; return (
                  <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-600 ${tc.bg} ${tc.color} border ${tc.border}`}>
                    <TIcon size={12} /> {competition.type}
                  </span>
                ); })()}
                {(() => { const sc = statusConfig[competition.status]; const SIcon = sc.icon; return (
                  <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-600 ${sc.bg} ${sc.color}`}>
                    <SIcon size={12} /> {sc.label}
                  </span>
                ); })()}
                <span className="px-3 py-1 rounded-full text-xs font-600 bg-navy-50 text-navy-600 border border-navy-200">{competition.level}</span>
              </div>

              {/* Schedule & Location */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
                <div className="p-4 rounded-xl bg-blue-50 border border-blue-100">
                  <div className="flex items-center gap-2 mb-2">
                    <CalendarDays size={15} className="text-blue-600" />
                    <p className="text-xs font-700 text-blue-700">Calendrier</p>
                  </div>
                  <p className="text-sm font-700 text-navy-800">{competition.dateDisplay}</p>
                  <p className="text-xs text-navy-500 mt-1">Clôture inscriptions : <span className="font-600">{competition.registrationDeadline}</span></p>
                </div>
                <div className="p-4 rounded-xl bg-navy-50 border border-navy-100">
                  <div className="flex items-center gap-2 mb-2">
                    <MapPin size={15} className="text-navy-600" />
                    <p className="text-xs font-700 text-navy-700">Lieu</p>
                  </div>
                  <p className="text-sm font-700 text-navy-800">{competition.venue}</p>
                  <p className="text-xs text-navy-500 mt-1">{competition.city}</p>
                </div>
              </div>

              {/* Stats */}
              <div className="grid grid-cols-3 gap-2 sm:gap-3">
                <div className="text-center p-3 rounded-xl bg-navy-50 border border-navy-100">
                  <Users size={16} className="text-navy-400 mx-auto mb-1" />
                  <p className="text-base sm:text-lg font-800 text-navy-800">{competition.participants}</p>
                  <p className="text-xs text-navy-400">Participants</p>
                </div>
                <div className="text-center p-3 rounded-xl bg-navy-50 border border-navy-100">
                  <Building2 size={16} className="text-navy-400 mx-auto mb-1" />
                  <p className="text-base sm:text-lg font-800 text-navy-800">{competition.capacity}</p>
                  <p className="text-xs text-navy-400">Capacité</p>
                </div>
                <div className="text-center p-3 rounded-xl bg-navy-50 border border-navy-100">
                  <Hash size={16} className="text-navy-400 mx-auto mb-1" />
                  <p className="text-base sm:text-lg font-800 text-navy-800">{competition.categories.length}</p>
                  <p className="text-xs text-navy-400">Catégories</p>
                </div>
              </div>

              {/* Organizer */}
              <div className="flex items-center gap-2 flex-wrap">
                <Flag size={13} className="text-navy-400" />
                <span className="text-xs text-navy-500">Organisateur :</span>
                <span className="text-xs font-700 text-navy-700">{competition.organizer}</span>
                <span className="px-2 py-0.5 rounded-full text-xs font-600 bg-navy-100 text-navy-500">{competition.organizerLevel}</span>
              </div>

              {/* Categories */}
              <div>
                <p className="text-xs text-navy-400 mb-2 font-600">Catégories de compétition</p>
                <div className="flex flex-wrap gap-1.5">
                  {competition.categories.map((cat) => (
                    <span key={cat} className="px-2.5 py-1 rounded-lg bg-navy-50 text-navy-600 text-xs font-500 border border-navy-100">{cat}</span>
                  ))}
                </div>
              </div>

              {/* Documents & Affiches */}
              <div className="pt-2 border-t border-navy-100">
                <EventFilesSection
                  eventType="competition"
                  eventId={competition.id}
                  eventName={competition.name}
                  canUpload={true}
                />
              </div>
            </div>
          )}

          {/* ── CREATE / EDIT ── */}
          {(isCreate || isEdit) && (
            <div className="space-y-4">
              {/* Name */}
              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5">Nom de la compétition *</label>
                <input
                  type="text"
                  value={form.name ?? ''}
                  onChange={(e) => { setForm({ ...form, name: e.target.value }); setFieldErrors(fe => ({ ...fe, name: '' })); }}
                  placeholder="Ex: Championnat National Kyorugi U18"
                  className={inputClass('name')}
                />
                {fieldErrors.name && <p className="text-xs text-red-600 mt-1">{fieldErrors.name}</p>}
              </div>

              {/* Type + Level */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-600 text-navy-600 mb-1.5">Discipline *</label>
                  <div className="relative">
                    <select
                      value={form.type ?? 'Kyorugi'}
                      onChange={(e) => setForm({ ...form, type: e.target.value as CompType })}
                      className="w-full appearance-none px-3.5 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300 focus:border-primary-400 bg-white transition-all"
                    >
                      {ALL_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
                    </select>
                    <ChevronDown size={14} className="absolute right-3 top-1/2 -translate-y-1/2 text-navy-400 pointer-events-none" />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-600 text-navy-600 mb-1.5">Niveau *</label>
                  <div className="relative">
                    <select
                      value={form.level ?? 'Régional'}
                      onChange={(e) => setForm({ ...form, level: e.target.value })}
                      className="w-full appearance-none px-3.5 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300 focus:border-primary-400 bg-white transition-all"
                    >
                      {['National', 'Régional', 'Local'].map(l => <option key={l} value={l}>{l}</option>)}
                    </select>
                    <ChevronDown size={14} className="absolute right-3 top-1/2 -translate-y-1/2 text-navy-400 pointer-events-none" />
                  </div>
                </div>
              </div>

              {/* Status + Organizer Level */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-600 text-navy-600 mb-1.5">Statut</label>
                  <div className="relative">
                    <select
                      value={form.status ?? 'à venir'}
                      onChange={(e) => setForm({ ...form, status: e.target.value as CompStatus })}
                      className="w-full appearance-none px-3.5 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300 focus:border-primary-400 bg-white transition-all"
                    >
                      {ALL_STATUSES.map(s => <option key={s} value={s}>{statusConfig[s].label}</option>)}
                    </select>
                    <ChevronDown size={14} className="absolute right-3 top-1/2 -translate-y-1/2 text-navy-400 pointer-events-none" />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-600 text-navy-600 mb-1.5">Niveau organisateur</label>
                  <div className="relative">
                    <select
                      value={form.organizerLevel ?? 'Fédération'}
                      onChange={(e) => setForm({ ...form, organizerLevel: e.target.value as Competition['organizerLevel'] })}
                      className="w-full appearance-none px-3.5 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300 focus:border-primary-400 bg-white transition-all"
                    >
                      {['Fédération', 'Ligue', 'Club'].map(l => <option key={l} value={l}>{l}</option>)}
                    </select>
                    <ChevronDown size={14} className="absolute right-3 top-1/2 -translate-y-1/2 text-navy-400 pointer-events-none" />
                  </div>
                </div>
              </div>

              {/* Organizer name */}
              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5">Organisateur *</label>
                <input
                  type="text"
                  value={form.organizer ?? ''}
                  onChange={(e) => { setForm({ ...form, organizer: e.target.value }); setFieldErrors(fe => ({ ...fe, organizer: '' })); }}
                  placeholder="Ex: Fédération Nationale"
                  className={inputClass('organizer')}
                />
                {fieldErrors.organizer && <p className="text-xs text-red-600 mt-1">{fieldErrors.organizer}</p>}
              </div>

              {/* City + Venue */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-600 text-navy-600 mb-1.5">Ville *</label>
                  <input
                    type="text"
                    value={form.city ?? ''}
                    onChange={(e) => { setForm({ ...form, city: e.target.value }); setFieldErrors(fe => ({ ...fe, city: '' })); }}
                    placeholder="Ex: Tunis"
                    className={inputClass('city')}
                  />
                  {fieldErrors.city && <p className="text-xs text-red-600 mt-1">{fieldErrors.city}</p>}
                </div>
                <div>
                  <label className="block text-xs font-600 text-navy-600 mb-1.5">Salle / Lieu</label>
                  <input
                    type="text"
                    value={form.venue ?? ''}
                    onChange={(e) => setForm({ ...form, venue: e.target.value })}
                    placeholder="Ex: Salle Omnisports"
                    className={inputClass('venue')}
                  />
                </div>
              </div>

              {/* Dates */}
              <div className="p-4 rounded-xl bg-blue-50 border border-blue-100 space-y-3">
                <div className="flex items-center gap-2 mb-1">
                  <CalendarDays size={14} className="text-blue-600" />
                  <p className="text-xs font-700 text-blue-700">Planification des dates</p>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-600 text-navy-600 mb-1.5">Date de début *</label>
                    <input
                      type="date"
                      value={form.dateStart ?? ''}
                      onChange={(e) => { setForm({ ...form, dateStart: e.target.value }); setFieldErrors(fe => ({ ...fe, dateStart: '' })); }}
                      className={inputClass('dateStart')}
                    />
                    {fieldErrors.dateStart && <p className="text-xs text-red-600 mt-1">{fieldErrors.dateStart}</p>}
                  </div>
                  <div>
                    <label className="block text-xs font-600 text-navy-600 mb-1.5">Date de fin</label>
                    <input
                      type="date"
                      value={form.dateEnd ?? ''}
                      onChange={(e) => setForm({ ...form, dateEnd: e.target.value })}
                      className={inputClass('dateEnd')}
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-600 text-navy-600 mb-1.5">Clôture des inscriptions</label>
                  <input
                    type="date"
                    value={form.registrationDeadline ?? ''}
                    onChange={(e) => setForm({ ...form, registrationDeadline: e.target.value })}
                    className={inputClass('registrationDeadline')}
                  />
                </div>
              </div>

              {/* Capacity */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-600 text-navy-600 mb-1.5">Capacité</label>
                  <input
                    type="number"
                    value={form.capacity ?? ''}
                    onChange={(e) => setForm({ ...form, capacity: parseInt(e.target.value) || 0 })}
                    placeholder="500"
                    className={inputClass('capacity')}
                  />
                </div>
                <div>
                  <label className="block text-xs font-600 text-navy-600 mb-1.5">Participants inscrits</label>
                  <input
                    type="number"
                    value={form.participants ?? ''}
                    onChange={(e) => setForm({ ...form, participants: parseInt(e.target.value) || 0 })}
                    placeholder="0"
                    className={inputClass('participants')}
                  />
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-4 sm:px-6 py-4 border-t border-navy-100 flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-3 shrink-0">
          <button onClick={onClose} disabled={saving} className="w-full sm:w-auto px-4 py-3 rounded-xl border border-navy-200 text-navy-600 text-sm font-500 hover:bg-navy-50 transition-all disabled:opacity-50 min-h-[48px]">
            Annuler
          </button>
          {!isView && (
            <button
              onClick={handleSave}
              disabled={saving}
              className={`w-full sm:w-auto flex items-center justify-center gap-2 px-4 py-3 rounded-xl text-sm font-600 text-white transition-all active:scale-95 disabled:opacity-60 min-h-[48px] ${isDelete ? 'bg-red-500 hover:bg-red-600' : 'gradient-orange hover:opacity-90'}`}
            >
              {saving && <Clock size={13} className="animate-spin" />}
              {isDelete ? 'Supprimer' : isCreate ? 'Créer' : 'Enregistrer'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
// ─── Competition Card ─────────────────────────────────────────────────────────

interface CardProps {
  competition: Competition;
  perms: typeof rolePermissions[RoleKey];
  onView: () => void;
  onEdit: () => void;
  onDelete: () => void;
}

function CompetitionCard({ competition, perms, onView, onEdit, onDelete }: CardProps) {
  const tc = typeConfig[competition.type];
  const sc = statusConfig[competition.status];
  const TypeIcon = tc.icon;
  const StatusIcon = sc.icon;

  return (
    <div className="bg-white rounded-2xl border border-navy-100 card-shadow hover:card-shadow-md transition-all duration-200 overflow-hidden group">
      <div className={`h-1 w-full ${tc.accent}`} />
      <div className="p-5">
        <div className="flex items-center gap-2 flex-wrap mb-3">
          <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-600 ${tc.bg} ${tc.color} border ${tc.border}`}>
            <TypeIcon size={11} /> {competition.type}
          </span>
          <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-600 ${sc.bg} ${sc.color}`}>
            <StatusIcon size={11} /> {sc.label}
          </span>
          <span className="ml-auto px-2.5 py-1 rounded-full text-xs font-500 bg-navy-50 text-navy-500 border border-navy-100">{competition.level}</span>
        </div>

        <h3 className="text-sm font-700 text-navy-800 leading-snug mb-3 group-hover:text-primary-700 transition-colors">{competition.name}</h3>

        <div className="space-y-1.5 mb-3">
          <div className="flex items-center gap-2 text-xs text-navy-500">
            <Calendar size={12} className="shrink-0 text-navy-400" />
            <span>{competition.dateDisplay}</span>
          </div>
          <div className="flex items-center gap-2 text-xs text-navy-500">
            <MapPin size={12} className="shrink-0 text-navy-400" />
            <span className="truncate">{competition.venue}</span>
          </div>
          <div className="flex items-center gap-2 text-xs text-navy-500">
            <Building2 size={12} className="shrink-0 text-navy-400" />
            <span>{competition.city}</span>
            <span className="text-navy-300">·</span>
            <span>Cap. {competition.capacity}</span>
          </div>
          <div className="flex items-center gap-2 text-xs text-navy-500">
            <Users size={12} className="shrink-0 text-navy-400" />
            <span>{competition.participants} participants</span>
          </div>
        </div>

        {competition.status === 'à venir' && (
          <div className="flex items-center gap-1.5 mb-3 px-2.5 py-1.5 rounded-lg bg-blue-50 border border-blue-100">
            <Clock size={11} className="text-blue-500 shrink-0" />
            <span className="text-xs text-blue-600 font-500">Inscriptions jusqu&apos;au {competition.registrationDeadline}</span>
          </div>
        )}

        <div className="flex flex-wrap gap-1 mb-3">
          {competition.categories.slice(0, 3).map((cat) => (
            <span key={cat} className="px-2 py-0.5 rounded-md bg-navy-50 text-navy-500 text-xs border border-navy-100">{cat}</span>
          ))}
          {competition.categories.length > 3 && (
            <span className="px-2 py-0.5 rounded-md bg-navy-50 text-navy-400 text-xs border border-navy-100">+{competition.categories.length - 3}</span>
          )}
        </div>

        <div className="flex items-center gap-1.5 mb-4">
          <Flag size={11} className="text-navy-400" />
          <span className="text-xs text-navy-400">{competition.organizer}</span>
          <span className="px-1.5 py-0.5 rounded text-xs font-500 bg-navy-100 text-navy-400">{competition.organizerLevel}</span>
        </div>

        <div className="flex items-center gap-2 pt-3 border-t border-navy-50">
          <button onClick={() => onView(competition)} className="flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-lg bg-navy-50 hover:bg-navy-100 text-navy-600 transition-all border border-navy-100 min-h-[44px] min-w-[44px] flex items-center justify-center" title="Voir">
            <Eye size={14} />
          </button>
          {perms.canEdit && (
            <button onClick={() => onEdit(competition)} className="flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-lg bg-primary-50 hover:bg-primary-100 text-primary-700 transition-all border border-primary-200 min-h-[44px] min-w-[44px] flex items-center justify-center" title="Modifier">
              <Pencil size={14} />
            </button>
          )}
          {perms.canDelete && (
            <button onClick={() => onDelete(competition)} className="flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-lg bg-red-50 hover:bg-red-100 text-red-600 transition-all border border-red-200 min-h-[44px] min-w-[44px] flex items-center justify-center" title="Supprimer">
              <Trash2 size={14} />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

// ─── List Row ─────────────────────────────────────────────────────────────────

function CompetitionRow({ competition, perms, onView, onEdit, onDelete }: CardProps) {
  const tc = typeConfig[competition.type];
  const sc = statusConfig[competition.status];
  const TypeIcon = tc.icon;
  const StatusIcon = sc.icon;

  return (
    <div className="bg-white rounded-xl border border-navy-100 card-shadow hover:card-shadow-md transition-all duration-200 p-4 flex items-center gap-4">
      <div className={`w-1 self-stretch rounded-full ${tc.accent} shrink-0`} />
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 flex-wrap mb-1">
          <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-600 ${tc.bg} ${tc.color} border ${tc.border}`}>
            <TypeIcon size={10} /> {competition.type}
          </span>
          <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-600 ${sc.bg} ${sc.color}`}>
            <StatusIcon size={10} /> {sc.label}
          </span>
          <span className="px-2 py-0.5 rounded-full text-xs font-500 bg-navy-50 text-navy-500 border border-navy-100">{competition.level}</span>
        </div>
        <p className="text-sm font-700 text-navy-800 truncate">{competition.name}</p>
      </div>
      <div className="hidden md:flex items-center gap-1.5 text-xs text-navy-500 shrink-0">
        <Calendar size={12} className="text-navy-400" />
        <span>{competition.dateDisplay}</span>
      </div>
      <div className="hidden lg:flex items-center gap-1.5 text-xs text-navy-500 shrink-0 max-w-[180px]">
        <MapPin size={12} className="text-navy-400 shrink-0" />
        <span className="truncate">{competition.city} — {competition.venue}</span>
      </div>
      <div className="hidden xl:flex items-center gap-1.5 text-xs text-navy-500 shrink-0">
        <Users size={12} className="text-navy-400" />
        <span>{competition.participants}</span>
      </div>
      <div className="flex items-center gap-2 shrink-0">
        <button onClick={() => onView(competition)} className="p-2.5 rounded-lg bg-navy-50 hover:bg-navy-100 text-navy-600 transition-all border border-navy-100 min-h-[44px] min-w-[44px] flex items-center justify-center" title="Voir">
          <Eye size={14} />
        </button>
        {perms.canEdit && (
          <button onClick={() => onEdit(competition)} className="p-2.5 rounded-lg bg-primary-50 hover:bg-primary-100 text-primary-700 transition-all border border-primary-200 min-h-[44px] min-w-[44px] flex items-center justify-center" title="Modifier">
            <Pencil size={14} />
          </button>
        )}
        {perms.canDelete && (
          <button onClick={() => onDelete(competition)} className="p-2.5 rounded-lg bg-red-50 hover:bg-red-100 text-red-600 transition-all border border-red-200 min-h-[44px] min-w-[44px] flex items-center justify-center" title="Supprimer">
            <Trash2 size={14} />
          </button>
        )}
      </div>
    </div>
  );
}

// ─── Schedule View ────────────────────────────────────────────────────────────

interface ScheduleViewProps {
  competitions: Competition[];
  perms: typeof rolePermissions[RoleKey];
  onView: (c: Competition) => void;
  onEdit: (c: Competition) => void;
  onDelete: (c: Competition) => void;
}

function ScheduleView({ competitions, perms, onView, onEdit, onDelete }: ScheduleViewProps) {
  // Group by month
  const grouped: Record<string, Competition[]> = {};
  [...competitions]
    .sort((a, b) => a.dateStart.localeCompare(b.dateStart))
    .forEach((c) => {
      const d = new Date(c.dateStart);
      const key = d.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
      if (!grouped[key]) grouped[key] = [];
      grouped[key].push(c);
    });

  if (Object.keys(grouped).length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-20 text-center">
        <div className="w-16 h-16 rounded-2xl bg-navy-100 flex items-center justify-center mb-4">
          <CalendarDays size={28} className="text-navy-400" />
        </div>
        <p className="text-navy-600 font-600 mb-1">Aucune compétition planifiée</p>
        <p className="text-sm text-navy-400">Essayez de modifier vos filtres.</p>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {Object.entries(grouped).map(([month, comps]) => (
        <div key={month}>
          {/* Month header */}
          <div className="flex items-center gap-3 mb-4">
            <div className="flex items-center gap-2 px-4 py-2 rounded-xl gradient-navy text-white text-sm font-700 capitalize">
              <CalendarDays size={14} />
              {month}
            </div>
            <span className="text-xs text-navy-400 font-500">{comps.length} compétition{comps.length > 1 ? 's' : ''}</span>
            <div className="flex-1 h-px bg-navy-100" />
          </div>

          {/* Timeline */}
          <div className="relative pl-8 space-y-4">
            {/* Vertical line */}
            <div className="absolute left-3 top-2 bottom-2 w-0.5 bg-navy-100 rounded-full" />

            {comps.map((competition) => {
              const tc = typeConfig[competition.type];
              const sc = statusConfig[competition.status];
              const TypeIcon = tc.icon;
              const StatusIcon = sc.icon;
              const d = new Date(competition.dateStart);
              const dayNum = d.getDate();
              const dayName = d.toLocaleDateString('fr-FR', { weekday: 'short' });

              return (
                <div key={competition.id} className="relative flex gap-4">
                  {/* Timeline dot */}
                  <div className={`absolute -left-5 top-4 w-3 h-3 rounded-full border-2 border-white ${tc.accent} shrink-0 z-10`} />

                  {/* Date badge */}
                  <div className="shrink-0 w-12 text-center pt-3">
                    <p className="text-xs text-navy-400 capitalize">{dayName}</p>
                    <p className="text-xl font-800 text-navy-800 leading-none">{dayNum}</p>
                  </div>

                  {/* Card */}
                  <div className="flex-1 bg-white rounded-xl border border-navy-100 card-shadow hover:card-shadow-md transition-all p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap mb-1.5">
                          <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-600 ${tc.bg} ${tc.color} border ${tc.border}`}>
                            <TypeIcon size={10} /> {competition.type}
                          </span>
                          <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-600 ${sc.bg} ${sc.color}`}>
                            <StatusIcon size={10} /> {sc.label}
                          </span>
                          <span className="px-2 py-0.5 rounded-full text-xs font-500 bg-navy-50 text-navy-500 border border-navy-100">{competition.level}</span>
                        </div>
                        <p className="text-sm font-700 text-navy-800 mb-2">{competition.name}</p>
                        <div className="flex flex-wrap gap-x-4 gap-y-1">
                          <span className="flex items-center gap-1.5 text-xs text-navy-500">
                            <Calendar size={11} className="text-navy-400" /> {competition.dateDisplay}
                          </span>
                          <span className="flex items-center gap-1.5 text-xs text-navy-500">
                            <MapPin size={11} className="text-navy-400" /> {competition.venue}, {competition.city}
                          </span>
                          <span className="flex items-center gap-1.5 text-xs text-navy-500">
                            <Users size={11} className="text-navy-400" /> {competition.participants} participants
                          </span>
                          <span className="flex items-center gap-1.5 text-xs text-navy-500">
                            <Building2 size={11} className="text-navy-400" /> Cap. {competition.capacity}
                          </span>
                        </div>
                        {competition.status === 'à venir' && (
                          <p className="text-xs text-blue-600 mt-1.5 font-500">
                            <Clock size={10} className="inline mr-1" />
                            Clôture inscriptions : {competition.registrationDeadline}
                          </p>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button onClick={() => onView(competition)} className="p-2.5 rounded-lg bg-navy-50 hover:bg-navy-100 text-navy-600 transition-all border border-navy-100 min-h-[44px] min-w-[44px] flex items-center justify-center" title="Voir">
                          <Eye size={13} />
                        </button>
                        {perms.canEdit && (
                          <button onClick={() => onEdit(competition)} className="p-2.5 rounded-lg bg-primary-50 hover:bg-primary-100 text-primary-700 transition-all border border-primary-200 min-h-[44px] min-w-[44px] flex items-center justify-center" title="Modifier">
                            <Pencil size={13} />
                          </button>
                        )}
                        {perms.canDelete && (
                          <button onClick={() => onDelete(competition)} className="p-2.5 rounded-lg bg-red-50 hover:bg-red-100 text-red-600 transition-all border border-red-200 min-h-[44px] min-w-[44px] flex items-center justify-center" title="Supprimer">
                            <Trash2 size={13} />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function CompetitionsPage() {
  const { role: authRole, isSuperAdmin } = useAuth();
  const activeRole = mapAuthRole(authRole);
  const [competitions, setCompetitions] = useState<Competition[]>(mockCompetitions);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<CompType | 'all'>('all');
  const [statusFilter, setStatusFilter] = useState<CompStatus | 'all'>('all');
  const [viewMode, setViewMode] = useState<ViewMode>('grid');
  const [modal, setModal] = useState<{ mode: 'create' | 'edit' | 'delete' | 'view'; competition?: Competition } | null>(null);
  const [page, setPage] = useState(1);
  const PAGE_SIZE = 12;
  const { toasts, removeToast, success: toastSuccess, error: toastError } = useToast();

  const perms = isSuperAdmin
    ? { canCreate: true, canEdit: true, canDelete: true, canView: true, scope: 'Toutes les compétitions' }
    : rolePermissions[activeRole];

  const loadCompetitions = useCallback(async () => {
    const supabase = createClient();
    const { data, error } = await supabase
      .from('competitions')
      .select('*')
      .order('created_at', { ascending: false });
    if (!error && data && data.length > 0) {
      const mapped: Competition[] = data.map((r: any) => ({
        id: r.id,
        name: r.name,
        type: r.comp_type as CompType,
        status: r.status as CompStatus,
        dateStart: r.date_start,
        dateEnd: r.date_end,
        dateDisplay: r.date_display,
        location: r.location,
        venue: r.venue,
        city: r.city,
        capacity: r.capacity,
        participants: r.participants,
        organizer: r.organizer,
        organizerLevel: r.organizer_level as Competition['organizerLevel'],
        level: r.level,
        categories: r.categories ?? [],
        registrationDeadline: r.registration_deadline,
      }));
      setCompetitions(mapped);
    } else {
      setCompetitions(mockCompetitions);
    }
    setLoading(false);
  }, []);

  useEffect(() => { loadCompetitions(); }, [loadCompetitions]);

  // Real-time subscription: auto-refresh when any competition row changes
  useRealtimeSync('competitions', loadCompetitions);

  // Reset page on filter change
  useEffect(() => { setPage(1); }, [search, typeFilter, statusFilter]);

  const filtered = competitions.filter((c) => {
    const matchSearch = search === '' ||
      c.name.toLowerCase().includes(search.toLowerCase()) ||
      c.city.toLowerCase().includes(search.toLowerCase()) ||
      c.organizer.toLowerCase().includes(search.toLowerCase());
    const matchType = typeFilter === 'all' || c.type === typeFilter;
    const matchStatus = statusFilter === 'all' || c.status === statusFilter;
    return matchSearch && matchType && matchStatus;
  });

  const totalPages = Math.ceil(filtered.length / PAGE_SIZE);
  const paginated = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  return (
    <div className="min-h-screen bg-navy-25" style={{ background: 'linear-gradient(135deg, #f8fafc 0%, #f1f5f9 100%)' }}>
      {/* Schema markup */}
      <script
        type="application/ld+json"
        id="competitions-schema"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify({
            '@context': 'https://schema.org',
            '@type': 'WebPage',
            name: 'Compétitions de Taekwondo',
            description: 'Calendrier complet des compétitions de taekwondo: Kyorugi, Poomsae, Casse et formations',
            url: `${process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000'}/competitions`,
            publisher: {
              '@type': 'Organization',
              name: 'Fédération Nationale de Taekwondo',
              logo: `${process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000'}/assets/images/app_logo.png`,
            },
          }),
        }}
      />
      <script
        type="application/ld+json"
        id="breadcrumb-competitions"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify({
            '@context': 'https://schema.org',
            '@type': 'BreadcrumbList',
            itemListElement: [
              {
                '@type': 'ListItem',
                position: 1,
                name: 'Accueil',
                item: process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000',
              },
              {
                '@type': 'ListItem',
                position: 2,
                name: 'Compétitions',
                item: `${process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000'}/competitions`,
              },
            ],
          }),
        }}
      />
      <TopBar />
      <ToastContainer toasts={toasts} onRemove={removeToast} />

      <main className="max-w-screen-2xl mx-auto px-4 lg:px-8 xl:px-10 2xl:px-16 py-8 space-y-6">

        {/* ── Page Header ── */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-800 text-navy-900 tracking-tight">Compétitions</h1>
            <p className="text-sm text-navy-500 mt-0.5">
              {loading ? 'Chargement…' : `${filtered.length} compétition${filtered.length !== 1 ? 's' : ''}`}
            </p>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <div className="flex items-center gap-1.5 bg-white border border-navy-200 rounded-xl px-3 py-1.5">
              <Shield size={13} className="text-primary-500" />
              <span className="text-xs font-600 text-navy-700">{activeRole}</span>
            </div>
            <button
              onClick={() => exportCompetitionsCSV(filtered)}
              className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-emerald-300 bg-emerald-50 text-emerald-700 text-sm font-600 hover:bg-emerald-100 transition-all active:scale-95"
            >
              <Download size={14} /> CSV
            </button>
            <button
              onClick={() => exportCompetitionsPDF(filtered)}
              className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-rose-300 bg-rose-50 text-rose-700 text-sm font-600 hover:bg-rose-100 transition-all active:scale-95"
            >
              <FileText size={14} /> PDF
            </button>
            {perms.canCreate && (
              <button
                onClick={() => setModal({ mode: 'create' })}
                className="flex items-center gap-1.5 px-3 sm:px-4 py-2 rounded-lg gradient-orange text-white text-sm font-600 hover:opacity-90 transition-all active:scale-95"
              >
                <Plus size={15} /> <span className="hidden xs:inline">Nouvelle </span>Compétition
              </button>
            )}
          </div>
        </div>

        {/* ── KPI Cards ── */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            { label: 'Total', value: competitions.length, icon: Trophy, color: 'text-primary-600', bg: 'bg-primary-50' },
            { label: 'À venir', value: competitions.filter(c => c.status === 'à venir').length, icon: Clock, color: 'text-blue-600', bg: 'bg-blue-50' },
            { label: 'En cours', value: competitions.filter(c => c.status === 'en cours').length, icon: AlertCircle, color: 'text-amber-600', bg: 'bg-amber-50' },
            { label: 'Terminées', value: competitions.filter(c => c.status === 'terminée').length, icon: CheckCircle2, color: 'text-green-600', bg: 'bg-green-50' },
          ].map((kpi, i) => (
            <div key={`kpi-${i}`} className="bg-white rounded-xl border border-navy-100 p-4 flex items-center gap-3 card-shadow-sm">
              <div className={`w-10 h-10 rounded-lg ${kpi.bg} flex items-center justify-center shrink-0`}>
                <kpi.icon size={18} className={kpi.color} />
              </div>
              <div>
                <p className="text-xl font-800 text-navy-800">{kpi.value}</p>
                <p className="text-xs text-navy-500">{kpi.label}</p>
              </div>
            </div>
          ))}
        </div>

        {/* ── Filters ── */}
        <div className="bg-white rounded-xl border border-navy-100 card-shadow-sm p-4">
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
              <input
                type="text"
                placeholder="Rechercher une compétition..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-9 pr-3 py-2 text-sm border border-navy-200 rounded-lg bg-navy-50 text-navy-700 placeholder-navy-400 focus:outline-none focus:border-primary-400 w-full"
              />
            </div>
            <div className="grid grid-cols-2 sm:flex gap-2">
              <select
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value as CompType | 'all')}
                className="px-3 py-2 text-sm border border-navy-200 rounded-lg bg-navy-50 text-navy-700 focus:outline-none focus:border-primary-400"
              >
                <option value="all">Toutes disciplines</option>
                {ALL_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
              </select>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as CompStatus | 'all')}
                className="px-3 py-2 text-sm border border-navy-200 rounded-lg bg-navy-50 text-navy-700 focus:outline-none focus:border-primary-400"
              >
                <option value="all">Tous statuts</option>
                {ALL_STATUSES.map(s => <option key={s} value={s}>{statusConfig[s].label}</option>)}
              </select>
              <div className="flex gap-1 bg-navy-50 rounded-lg p-1 col-span-2 sm:col-span-1 w-fit">
                <button onClick={() => setViewMode('grid')} className={`p-1.5 rounded ${viewMode === 'grid' ? 'bg-white shadow-sm text-navy-700' : 'text-navy-400'}`}><LayoutGrid size={14} /></button>
                <button onClick={() => setViewMode('list')} className={`p-1.5 rounded ${viewMode === 'list' ? 'bg-white shadow-sm text-navy-700' : 'text-navy-400'}`}><List size={14} /></button>
              </div>
            </div>
          </div>
        </div>

        {/* ── Competitions Grid/List ── */}
        {loading ? (
          <div className="text-center py-16 text-navy-400">
            <Clock size={32} className="mx-auto mb-3 opacity-30 animate-spin" />
            <p className="text-sm">Chargement des compétitions...</p>
          </div>
        ) : filtered.length === 0 ? (
          <div className="text-center py-16 text-navy-400">
            <Trophy size={40} className="mx-auto mb-3 opacity-30" />
            <p className="font-500">Aucune compétition trouvée</p>
          </div>
        ) : viewMode === 'grid' ? (
          <>
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {paginated.map((competition) => (
                <CompetitionCard
                  key={competition.id}
                  competition={competition}
                  perms={perms}
                  onView={() => setModal({ mode: 'view', competition })}
                  onEdit={() => setModal({ mode: 'edit', competition })}
                  onDelete={() => setModal({ mode: 'delete', competition })}
                />
              ))}
            </div>
            {totalPages > 1 && (
              <div className="bg-white rounded-xl border border-navy-100 p-3 flex items-center justify-between">
                <p className="text-xs text-navy-500">Page {page} sur {totalPages} — {filtered.length} compétitions</p>
                <div className="flex items-center gap-1">
                  <button onClick={() => setPage(p => Math.max(1, p - 1))} disabled={page === 1}
                    className="p-1.5 rounded-lg border border-navy-200 text-navy-500 hover:bg-navy-50 disabled:opacity-40">
                    <ChevronDown size={14} className="rotate-90" />
                  </button>
                  {Array.from({ length: Math.min(totalPages, 5) }, (_, i) => {
                    const p = totalPages <= 5 ? i + 1 : page <= 3 ? i + 1 : page >= totalPages - 2 ? totalPages - 4 + i : page - 2 + i;
                    return (
                      <button key={p} onClick={() => setPage(p)}
                        className={`w-8 h-8 rounded-lg text-xs font-600 ${p === page ? 'bg-primary-600 text-white' : 'border border-navy-200 text-navy-600 hover:bg-navy-50'}`}>
                        {p}
                      </button>
                    );
                  })}
                  <button onClick={() => setPage(p => Math.min(totalPages, p + 1))} disabled={page === totalPages}
                    className="p-1.5 rounded-lg border border-navy-200 text-navy-500 hover:bg-navy-50 disabled:opacity-40">
                    <ChevronDown size={14} className="-rotate-90" />
                  </button>
                </div>
              </div>
            )}
          </>
        ) : (
          <>
            <div className="space-y-2">
              {paginated.map((competition) => (
                <CompetitionRow
                  key={competition.id}
                  competition={competition}
                  perms={perms}
                  onView={() => setModal({ mode: 'view', competition })}
                  onEdit={() => setModal({ mode: 'edit', competition })}
                  onDelete={() => setModal({ mode: 'delete', competition })}
                />
              ))}
            </div>
            {totalPages > 1 && (
              <div className="bg-white rounded-xl border border-navy-100 p-3 flex items-center justify-between">
                <p className="text-xs text-navy-500">Page {page} sur {totalPages} — {filtered.length} compétitions</p>
                <div className="flex items-center gap-1">
                  <button onClick={() => setPage(p => Math.max(1, p - 1))} disabled={page === 1}
                    className="p-1.5 rounded-lg border border-navy-200 text-navy-500 hover:bg-navy-50 disabled:opacity-40">
                    <ChevronDown size={14} className="rotate-90" />
                  </button>
                  {Array.from({ length: Math.min(totalPages, 5) }, (_, i) => {
                    const p = totalPages <= 5 ? i + 1 : page <= 3 ? i + 1 : page >= totalPages - 2 ? totalPages - 4 + i : page - 2 + i;
                    return (
                      <button key={p} onClick={() => setPage(p)}
                        className={`w-8 h-8 rounded-lg text-xs font-600 ${p === page ? 'bg-primary-600 text-white' : 'border border-navy-200 text-navy-600 hover:bg-navy-50'}`}>
                        {p}
                      </button>
                    );
                  })}
                  <button onClick={() => setPage(p => Math.min(totalPages, p + 1))} disabled={page === totalPages}
                    className="p-1.5 rounded-lg border border-navy-200 text-navy-500 hover:bg-navy-50 disabled:opacity-40">
                    <ChevronDown size={14} className="-rotate-90" />
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </main>

      {modal && (
        <CompetitionModal
          mode={modal.mode}
          competition={modal.competition}
          onClose={() => setModal(null)}
          onSaved={(type) => {
            const messages = {
              create: 'Compétition créée avec succès.',
              edit: 'Compétition modifiée avec succès.',
              delete: 'Compétition supprimée avec succès.',
            };
            toastSuccess(messages[type]);
            loadCompetitions();
          }}
        />
      )}
    </div>
  );
}
