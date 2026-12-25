'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { BookOpen, Plus, Pencil, CheckCircle2, XCircle, Clock, Search, Calendar, MapPin, X, Users, Award, UserCheck, Send, RefreshCw, CheckCheck, Ban, Building2, GraduationCap, Shield, List, LayoutGrid, Trash2, Filter, ChevronDown, AlertCircle } from 'lucide-react';
import { useAuth, FederationRole } from '@/contexts/AuthContext';
import { useStaffGuard } from '@/hooks/useStaffGuard';
import { alertFormationRegistration, alertTrainingReminder } from '@/lib/emailAlerts';
import { createClient } from '@/lib/supabase/client';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { useRealtimeSync } from '@/hooks/useRealtimeSync';
import EventFilesSection from '@/components/EventFilesSection';

// ─── Types ────────────────────────────────────────────────────────────────────

type RoleKey = 'Fédération' | 'Ligue' | 'Club' | 'Coach' | 'Arbitre' | 'Maître';
type FormationStatus = 'planifiée' | 'en cours' | 'terminée' | 'annulée';
type FormationType = 'Arbitrage' | 'Coaching' | 'Poomsae' | 'Kyorugi' | 'Casse' | 'Maître';
type FormationDiscipline = 'Kyorugi' | 'Poomsae' | 'Casse' | 'Toutes';
type FormationLevel = 'Régional' | 'National' | 'International' | 'Tous';
type AttendeeStatus = 'inscrit' | 'confirmé' | 'présent' | 'absent' | 'en attente';

interface Attendee {
  id: string;
  name: string;
  club: string;
  ligue: string;
  beltLevel: string;
  role: string;
  status: AttendeeStatus;
  confirmedAt?: string;
  notes?: string;
}

interface Formation {
  id: string;
  title: string;
  type: FormationType;
  discipline: FormationDiscipline;
  level: FormationLevel;
  status: FormationStatus;
  startDate: string;
  endDate: string;
  location: string;
  ligue: string;
  organizer: string;
  maxAttendees: number;
  attendees: Attendee[];
  description: string;
  instructor: string;
  certificationLevel?: string;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

const STATUS_CONFIG: Record<FormationStatus, { label: string; color: string; bg: string; icon: React.ReactNode }> = {
  planifiée: { label: 'Planifiée', color: 'text-blue-700', bg: 'bg-blue-50 border-blue-200', icon: <Clock size={12} /> },
  'en cours': { label: 'En cours', color: 'text-emerald-700', bg: 'bg-emerald-50 border-emerald-200', icon: <RefreshCw size={12} /> },
  terminée: { label: 'Terminée', color: 'text-navy-600', bg: 'bg-navy-50 border-navy-200', icon: <CheckCheck size={12} /> },
  annulée: { label: 'Annulée', color: 'text-red-700', bg: 'bg-red-50 border-red-200', icon: <Ban size={12} /> },
};

const ATTENDEE_STATUS_CONFIG: Record<AttendeeStatus, { label: string; color: string; bg: string }> = {
  'en attente': { label: 'En attente', color: 'text-amber-700', bg: 'bg-amber-50' },
  inscrit: { label: 'Inscrit', color: 'text-blue-700', bg: 'bg-blue-50' },
  confirmé: { label: 'Confirmé', color: 'text-emerald-700', bg: 'bg-emerald-50' },
  présent: { label: 'Présent', color: 'text-teal-700', bg: 'bg-teal-50' },
  absent: { label: 'Absent', color: 'text-red-700', bg: 'bg-red-50' },
};

const TYPE_COLORS: Record<FormationType, string> = {
  Arbitrage: 'bg-purple-100 text-purple-700',
  Coaching: 'bg-orange-100 text-orange-700',
  Poomsae: 'bg-blue-100 text-blue-700',
  Kyorugi: 'bg-red-100 text-red-700',
  Casse: 'bg-yellow-100 text-yellow-700',
  Maître: 'bg-teal-100 text-teal-700',
};

const LEVEL_COLORS: Record<FormationLevel, string> = {
  Régional: 'bg-sky-50 text-sky-700 border-sky-200',
  National: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  International: 'bg-amber-50 text-amber-700 border-amber-200',
  Tous: 'bg-navy-50 text-navy-600 border-navy-200',
};

const DISCIPLINE_COLORS: Record<FormationDiscipline, string> = {
  Kyorugi: 'bg-red-50 text-red-700',
  Poomsae: 'bg-blue-50 text-blue-700',
  Casse: 'bg-yellow-50 text-yellow-700',
  Toutes: 'bg-navy-50 text-navy-600',
};

const ROLE_PERMS: Record<RoleKey, { canCreate: boolean; canEdit: boolean; canDelete: boolean; canApprove: boolean; canRegister: boolean }> = {
  Fédération: { canCreate: true, canEdit: true, canDelete: true, canApprove: true, canRegister: false },
  Ligue: { canCreate: true, canEdit: true, canDelete: true, canApprove: false, canRegister: false },
  Club: { canCreate: false, canEdit: false, canDelete: false, canApprove: false, canRegister: true },
  Coach: { canCreate: false, canEdit: false, canDelete: false, canApprove: false, canRegister: true },
  Arbitre: { canCreate: false, canEdit: false, canDelete: false, canApprove: false, canRegister: true },
  Maître: { canCreate: false, canEdit: false, canDelete: false, canApprove: false, canRegister: true },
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
    athlete:    'Club',
    organisateur: 'Arbitre',
  };
  return authRole ? map[authRole] : 'Arbitre';
}

function getBeltColor(belt: string): string {
  if (belt.includes('Dan') || belt.includes('Noire')) return 'bg-gray-900 text-white';
  if (belt.includes('Rouge')) return 'bg-red-600 text-white';
  if (belt.includes('Bleue')) return 'bg-blue-600 text-white';
  if (belt.includes('Verte')) return 'bg-green-600 text-white';
  if (belt.includes('Jaune')) return 'bg-yellow-400 text-gray-900';
  if (belt.includes('Blanche')) return 'bg-gray-100 text-gray-700 border border-gray-300';
  return 'bg-gray-200 text-gray-700';
}

function getAttendeeStats(attendees: Attendee[]) {
  return {
    total: attendees.length,
    confirmed: attendees.filter(a => a.status === 'confirmé' || a.status === 'présent').length,
    pending: attendees.filter(a => a.status === 'en attente' || a.status === 'inscrit').length,
    absent: attendees.filter(a => a.status === 'absent').length,
  };
}

// ─── Register Modal ───────────────────────────────────────────────────────────

function RegisterModal({ formation, onClose }: { formation: Formation; onClose: () => void }) {
  const [submitted, setSubmitted] = useState(false);
  const [notes, setNotes] = useState('');
  const { profile } = useAuth();

  if (submitted) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-navy-900/50 backdrop-blur-sm animate-fade-in">
        <div className="bg-white rounded-2xl w-full max-w-md shadow-2xl p-8 text-center">
          <div className="w-16 h-16 rounded-full bg-emerald-100 flex items-center justify-center mx-auto mb-4">
            <CheckCircle2 size={32} className="text-emerald-600" />
          </div>
          <h3 className="text-lg font-700 text-navy-900 mb-2">Inscription envoyée !</h3>
          <p className="text-sm text-navy-500 mb-1">Votre demande d'inscription à</p>
          <p className="text-sm font-600 text-navy-800 mb-4">«{formation.title}»</p>
          <p className="text-xs text-navy-400 mb-6">Vous recevrez une confirmation dès validation par l'organisateur.</p>
          <button onClick={onClose} className="px-6 py-2.5 rounded-xl gradient-orange text-white text-sm font-600 hover:opacity-90 transition-all">
            Fermer
          </button>
        </div>
      </div>
    );
  }

  const handleSubmitRegistration = async () => {
    setSubmitted(true);
    await alertFormationRegistration({
      formationTitle: formation.title,
      formationType:  formation.type,
      startDate:      formation.startDate,
      endDate:        formation.endDate,
      location:       formation.location,
      registrantName: profile?.fullName ?? 'Participant',
      registrantEmail: profile?.email,
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-navy-900/50 backdrop-blur-sm animate-fade-in">
      <div className="bg-white rounded-t-2xl sm:rounded-2xl w-full sm:max-w-md shadow-2xl">
        <div className="flex items-center justify-between p-6 border-b border-navy-100">
          <div>
            <h2 className="text-lg font-700 text-navy-900">S'inscrire à la formation</h2>
            <p className="text-xs text-navy-500 mt-0.5">Demande d'inscription</p>
          </div>
          <button onClick={onClose} className="p-2 rounded-lg hover:bg-navy-100 text-navy-500 transition-colors">
            <X size={18} />
          </button>
        </div>
        <div className="p-6 space-y-4 max-h-[65vh] sm:max-h-none overflow-y-auto">
          {/* Formation summary */}
          <div className="p-4 bg-navy-50 rounded-xl border border-navy-200">
            <div className="flex items-center gap-2 mb-2 flex-wrap">
              <span className={`text-xs px-2 py-0.5 rounded-full font-500 ${TYPE_COLORS[formation.type]}`}>{formation.type}</span>
              <span className={`text-xs px-2 py-0.5 rounded-full border font-500 ${LEVEL_COLORS[formation.level]}`}>{formation.level}</span>
            </div>
            <p className="text-sm font-700 text-navy-900 mb-2">{formation.title}</p>
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-xs text-navy-600">
                <Calendar size={11} className="text-primary-400" />
                <span>{formation.startDate}{formation.endDate !== formation.startDate ? ` → ${formation.endDate}` : ''}</span>
              </div>
              <div className="flex items-center gap-2 text-xs text-navy-600">
                <MapPin size={11} className="text-primary-400" />
                <span>{formation.location}</span>
              </div>
              <div className="flex items-center gap-2 text-xs text-navy-600">
                <GraduationCap size={11} className="text-primary-400" />
                <span>{formation.instructor}</span>
              </div>
              <div className="flex items-center gap-2 text-xs text-navy-600">
                <Users size={11} className="text-primary-400" />
                <span>{formation.attendees.length}/{formation.maxAttendees} places</span>
              </div>
            </div>
          </div>
          {formation.certificationLevel && (
            <div className="flex items-center gap-2 p-3 bg-amber-50 rounded-xl border border-amber-200">
              <Award size={14} className="text-amber-600 shrink-0" />
              <div>
                <p className="text-xs text-amber-600 font-500">Certification délivrée</p>
                <p className="text-sm text-amber-800 font-600">{formation.certificationLevel}</p>
              </div>
            </div>
          )}
          <div>
            <label className="block text-xs font-600 text-navy-600 mb-1.5">Motivation / Notes (optionnel)</label>
            <textarea
              rows={3}
              value={notes}
              onChange={e => setNotes(e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300 resize-none placeholder-navy-400"
              placeholder="Précisez votre motivation ou toute information utile..."
            />
          </div>
          <p className="text-xs text-navy-400">
            Votre inscription sera soumise à validation par l'organisateur. Vous serez notifié par email.
          </p>
        </div>
        <div className="p-4 border-t border-navy-100 flex justify-end gap-3">
          <button onClick={onClose} className="px-4 py-2 rounded-lg bg-navy-100 text-navy-700 text-sm font-500 hover:bg-navy-200 transition-colors">Annuler</button>
          <button
            onClick={handleSubmitRegistration}
            className="flex items-center gap-2 px-4 py-2 rounded-lg gradient-orange text-white text-sm font-600 hover:opacity-90 transition-all"
          >
            <UserCheck size={14} /> Envoyer ma demande
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Delete Confirm Modal ─────────────────────────────────────────────────────

function DeleteModal({ formation, onClose, onConfirm }: { formation: Formation; onClose: () => void; onConfirm: () => void }) {
  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-navy-900/50 backdrop-blur-sm animate-fade-in">
      <div className="bg-white rounded-t-2xl sm:rounded-2xl w-full sm:max-w-sm shadow-2xl p-6">
        <div className="w-12 h-12 rounded-full bg-red-100 flex items-center justify-center mx-auto mb-4">
          <Trash2 size={22} className="text-red-600" />
        </div>
        <h3 className="text-base font-700 text-navy-900 text-center mb-2">Supprimer la formation ?</h3>
        <p className="text-sm text-navy-500 text-center mb-1">Cette action est irréversible.</p>
        <p className="text-sm font-600 text-navy-800 text-center mb-6">«{formation.title}»</p>
        <div className="flex gap-3">
          <button onClick={onClose} className="flex-1 px-4 py-2.5 rounded-xl bg-navy-100 text-navy-700 text-sm font-500 hover:bg-navy-200 transition-colors">Annuler</button>
          <button onClick={onConfirm} className="flex-1 px-4 py-2.5 rounded-xl bg-red-500 text-white text-sm font-600 hover:bg-red-600 transition-colors">Supprimer</button>
        </div>
      </div>
    </div>
  );
}

// ─── Attendee Row ─────────────────────────────────────────────────────────────

function AttendeeRow({ attendee, canApprove, onStatusChange }: {
  attendee: Attendee;
  canApprove: boolean;
  onStatusChange: (id: string, status: AttendeeStatus) => void;
}) {
  const cfg = ATTENDEE_STATUS_CONFIG[attendee.status];
  return (
    <div className="flex items-center gap-3 px-4 py-3 hover:bg-navy-50/50 border-b border-navy-100 last:border-0 transition-colors">
      <div className="w-8 h-8 rounded-full bg-gradient-to-br from-primary-400 to-primary-600 flex items-center justify-center text-white text-xs font-700 shrink-0">
        {attendee.name.split(' ').map(n => n[0]).join('').slice(0, 2)}
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-sm font-600 text-navy-800 truncate">{attendee.name}</p>
        <div className="flex items-center gap-2 mt-0.5 flex-wrap">
          <span className="text-xs text-navy-500">{attendee.club}</span>
          <span className="text-navy-300">·</span>
          <span className={`text-xs px-1.5 py-0.5 rounded font-500 ${getBeltColor(attendee.beltLevel)}`}>{attendee.beltLevel}</span>
          <span className="text-navy-300">·</span>
          <span className="text-xs text-navy-500">{attendee.role}</span>
        </div>
      </div>
      <div className="flex items-center gap-2 shrink-0">
        <span className={`text-xs px-2 py-0.5 rounded-full font-500 ${cfg.bg} ${cfg.color}`}>{cfg.label}</span>
        {canApprove && attendee.status === 'inscrit' && (
          <div className="flex gap-1">
            <button onClick={() => onStatusChange(attendee.id, 'confirmé')} className="p-1 rounded hover:bg-emerald-100 text-emerald-600 transition-colors" title="Confirmer">
              <CheckCircle2 size={15} />
            </button>
            <button onClick={() => onStatusChange(attendee.id, 'absent')} className="p-1 rounded hover:bg-red-100 text-red-500 transition-colors" title="Refuser">
              <XCircle size={15} />
            </button>
          </div>
        )}
        {canApprove && attendee.status === 'en attente' && (
          <button onClick={() => onStatusChange(attendee.id, 'inscrit')} className="p-1 rounded hover:bg-blue-100 text-blue-600 transition-colors" title="Valider inscription">
            <UserCheck size={15} />
          </button>
        )}
      </div>
    </div>
  );
}

// ─── Detail Modal ─────────────────────────────────────────────────────────────

function DetailModal({ formation, role, onClose, onEdit, onDelete }: {
  formation: Formation;
  role: RoleKey;
  onClose: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const [attendeeFilter, setAttendeeFilter] = useState<AttendeeStatus | 'tous'>('tous');
  const [attendees, setAttendees] = useState<Attendee[]>(formation.attendees);
  const [activeTab, setActiveTab] = useState<'info' | 'attendees' | 'documents'>('info');
  const [showRegister, setShowRegister] = useState(false);
  const { isSuperAdmin } = useAuth();
  const perms = isSuperAdmin
    ? { canCreate: true, canEdit: true, canDelete: true, canApprove: true, canRegister: false }
    : ROLE_PERMS[role];
  const stats = getAttendeeStats(attendees);
  const statusCfg = STATUS_CONFIG[formation.status];

  const filteredAttendees = attendeeFilter === 'tous' ? attendees : attendees.filter(a => a.status === attendeeFilter);

  function handleStatusChange(id: string, status: AttendeeStatus) {
    setAttendees(prev => prev.map(a => a.id === id ? { ...a, status, confirmedAt: status === 'confirmé' ? new Date().toLocaleDateString('fr-FR') : a.confirmedAt } : a));
  }

  return (
    <>
      <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-navy-900/50 backdrop-blur-sm animate-fade-in">
        <div className="bg-white rounded-t-2xl sm:rounded-2xl w-full sm:max-w-2xl max-h-[90vh] flex flex-col shadow-2xl">
          {/* Header */}
          <div className="flex items-start justify-between p-6 border-b border-navy-100">
            <div className="flex-1 min-w-0 pr-4">
              <div className="flex items-center gap-2 mb-1 flex-wrap">
                <span className={`text-xs px-2 py-0.5 rounded-full font-500 ${TYPE_COLORS[formation.type]}`}>{formation.type}</span>
                <span className={`text-xs px-2 py-0.5 rounded-full border font-500 ${LEVEL_COLORS[formation.level]}`}>{formation.level}</span>
                <span className={`text-xs px-2 py-0.5 rounded-full border font-500 flex items-center gap-1 ${statusCfg.bg} ${statusCfg.color}`}>
                  {statusCfg.icon}{statusCfg.label}
                </span>
                {formation.discipline !== 'Toutes' && (
                  <span className={`text-xs px-2 py-0.5 rounded-full font-500 ${DISCIPLINE_COLORS[formation.discipline]}`}>{formation.discipline}</span>
                )}
              </div>
              <h2 className="text-lg font-700 text-navy-900 leading-snug">{formation.title}</h2>
              <p className="text-sm text-navy-500 mt-0.5">{formation.organizer}</p>
            </div>
            <button onClick={onClose} className="p-2 rounded-lg hover:bg-navy-100 text-navy-500 transition-colors shrink-0">
              <X size={18} />
            </button>
          </div>

          {/* Tabs */}
          <div className="flex border-b border-navy-100 px-6">
            {(['info', 'attendees', 'documents'] as const).map(tab => (
              <button
                key={tab}
                onClick={() => setActiveTab(tab)}
                className={`px-4 py-3 text-sm font-500 border-b-2 transition-colors ${activeTab === tab ? 'border-primary-500 text-primary-600' : 'border-transparent text-navy-500 hover:text-navy-700'}`}
              >
                {tab === 'info' ? 'Informations' : tab === 'attendees' ? `Participants (${attendees.length})` : 'Documents'}
              </button>
            ))}
          </div>

          <div className="flex-1 overflow-y-auto">
            {activeTab === 'info' ? (
              <div className="p-6 space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="flex items-start gap-2.5">
                    <Calendar size={16} className="text-primary-500 mt-0.5 shrink-0" />
                    <div>
                      <p className="text-xs text-navy-400 font-500">Dates</p>
                      <p className="text-sm text-navy-800 font-600">{formation.startDate}</p>
                      {formation.endDate !== formation.startDate && <p className="text-xs text-navy-500">→ {formation.endDate}</p>}
                    </div>
                  </div>
                  <div className="flex items-start gap-2.5">
                    <MapPin size={16} className="text-primary-500 mt-0.5 shrink-0" />
                    <div>
                      <p className="text-xs text-navy-400 font-500">Lieu</p>
                      <p className="text-sm text-navy-800 font-600">{formation.location}</p>
                    </div>
                  </div>
                  <div className="flex items-start gap-2.5">
                    <GraduationCap size={16} className="text-primary-500 mt-0.5 shrink-0" />
                    <div>
                      <p className="text-xs text-navy-400 font-500">Formateur</p>
                      <p className="text-sm text-navy-800 font-600">{formation.instructor}</p>
                    </div>
                  </div>
                  <div className="flex items-start gap-2.5">
                    <Building2 size={16} className="text-primary-500 mt-0.5 shrink-0" />
                    <div>
                      <p className="text-xs text-navy-400 font-500">Organisateur</p>
                      <p className="text-sm text-navy-800 font-600">{formation.ligue}</p>
                    </div>
                  </div>
                </div>
                {formation.certificationLevel && (
                  <div className="flex items-center gap-2 p-3 bg-amber-50 rounded-xl border border-amber-200">
                    <Award size={16} className="text-amber-600 shrink-0" />
                    <div>
                      <p className="text-xs text-amber-600 font-500">Certification délivrée</p>
                      <p className="text-sm text-amber-800 font-600">{formation.certificationLevel}</p>
                    </div>
                  </div>
                )}
                <div className="p-3 bg-navy-50 rounded-xl">
                  <p className="text-xs text-navy-500 font-500 mb-1">Description</p>
                  <p className="text-sm text-navy-700 leading-relaxed">{formation.description}</p>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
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
              </div>
            ) : activeTab === 'documents' ? (
              <div className="p-6">
                <EventFilesSection
                  eventType="formation"
                  eventId={formation.id}
                  eventName={formation.title}
                  canUpload={true}
                />
              </div>
            ) : (
              <div>
                <div className="px-4 py-3 border-b border-navy-100 flex gap-2 overflow-x-auto">
                  {(['tous', 'en attente', 'inscrit', 'confirmé', 'présent', 'absent'] as const).map(s => (
                    <button
                      key={s}
                      onClick={() => setAttendeeFilter(s)}
                      className={`text-xs px-3 py-1.5 rounded-full font-500 transition-colors whitespace-nowrap ${attendeeFilter === s ? 'bg-primary-500 text-white' : 'bg-navy-100 text-navy-600 hover:bg-navy-200'}`}
                    >
                      {s === 'tous' ? 'Tous' : ATTENDEE_STATUS_CONFIG[s].label}
                      {s !== 'tous' && <span className="ml-1 opacity-70">({attendees.filter(a => a.status === s).length})</span>}
                    </button>
                  ))}
                </div>
                <div>
                  {filteredAttendees.length === 0 ? (
                    <div className="py-10 text-center text-navy-400 text-sm">Aucun participant dans cette catégorie</div>
                  ) : (
                    filteredAttendees.map(att => (
                      <AttendeeRow key={att.id} attendee={att} canApprove={perms.canApprove} onStatusChange={handleStatusChange} />
                    ))
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Footer actions */}
          <div className="p-4 border-t border-navy-100 flex justify-between items-center gap-3">
            <div className="text-xs text-navy-400">
              {formation.attendees.length}/{formation.maxAttendees} places
            </div>
            <div className="flex gap-2 flex-wrap">
              {perms.canDelete && (
                <button
                  onClick={onDelete}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-red-50 text-red-600 text-sm font-500 hover:bg-red-100 transition-colors"
                >
                  <Trash2 size={13} /> <span className="hidden sm:inline">Supprimer</span>
                </button>
              )}
              {perms.canEdit && formation.status === 'planifiée' && (
                <button
                  onClick={onEdit}
                  className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-navy-100 text-navy-700 text-sm font-500 hover:bg-navy-200 transition-colors"
                >
                  <Pencil size={14} /> <span className="hidden sm:inline">Modifier</span>
                </button>
              )}
              {perms.canApprove && formation.status === 'planifiée' && (
                <button className="flex items-center gap-1.5 px-4 py-2 rounded-lg gradient-orange text-white text-sm font-600 hover:opacity-90 transition-all">
                  <Send size={14} /> <span className="hidden sm:inline">Envoyer convocations</span>
                </button>
              )}
              {perms.canRegister && formation.status === 'planifiée' && (
                <button
                  onClick={() => setShowRegister(true)}
                  className="flex items-center gap-1.5 px-4 py-2 rounded-lg gradient-orange text-white text-sm font-600 hover:opacity-90 transition-all"
                >
                  <UserCheck size={14} /> S'inscrire
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
      {showRegister && <RegisterModal formation={formation} onClose={() => setShowRegister(false)} />}
    </>
  );
}

// ─── Edit Modal ───────────────────────────────────────────────────────────────

function EditModal({ formation, onClose, onSaved }: { formation: Formation; onClose: () => void; onSaved: () => void }) {
  const [form, setForm] = useState({
    title: formation.title,
    type: formation.type,
    discipline: formation.discipline,
    level: formation.level,
    maxAttendees: formation.maxAttendees,
    startDate: formation.startDate,
    endDate: formation.endDate,
    location: formation.location,
    instructor: formation.instructor,
    description: formation.description,
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  function validate(): boolean {
    const errs: Record<string, string> = {};
    if (!form.title.trim()) errs.title = 'Le titre est requis.';
    if (!form.location.trim()) errs.location = 'Le lieu est requis.';
    if (!form.instructor.trim()) errs.instructor = 'Le formateur est requis.';
    setFieldErrors(errs);
    return Object.keys(errs).length === 0;
  }

  async function handleSave() {
    if (!validate()) return;
    setSaving(true);
    setError(null);
    const supabase = createClient();
    const { error: err } = await supabase
      .from('formations')
      .update({
        title: form.title.trim(),
        formation_type: form.type,
        discipline: form.discipline,
        level: form.level,
        max_attendees: form.maxAttendees,
        location: form.location.trim(),
        instructor: form.instructor.trim(),
        description: form.description.trim(),
        start_date: form.startDate,
        end_date: form.endDate,
      })
      .eq('id', formation.id);
    setSaving(false);
    if (err) { setError(err.message); } else { onSaved(); onClose(); }
  }

  const inputClass = (field: string) =>
    `w-full px-3 py-2.5 rounded-xl border text-sm text-navy-800 focus:outline-none focus:ring-2 transition-all ${
      fieldErrors[field]
        ? 'border-red-400 focus:border-red-400 focus:ring-red-100' :'border-navy-200 focus:ring-primary-300 focus:border-primary-400'
    }`;

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-navy-900/50 backdrop-blur-sm animate-fade-in">
      <div className="bg-white rounded-t-2xl sm:rounded-2xl w-full sm:max-w-lg shadow-2xl">
        <div className="flex items-center justify-between p-6 border-b border-navy-100">
          <h2 className="text-lg font-700 text-navy-900">Modifier la formation</h2>
          <button onClick={onClose} className="p-2 rounded-lg hover:bg-navy-100 text-navy-500 transition-colors">
            <X size={18} />
          </button>
        </div>
        <div className="p-6 space-y-4 max-h-[65vh] sm:max-h-none overflow-y-auto">
          {error && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 flex items-start gap-2">
              <AlertCircle size={14} className="text-red-500 mt-0.5 shrink-0" />
              <p className="text-xs text-red-700">{error}</p>
            </div>
          )}
          <div>
            <label className="block text-xs font-600 text-navy-600 mb-1.5">Titre de la formation *</label>
            <input value={form.title} onChange={e => { setForm(f => ({ ...f, title: e.target.value })); setFieldErrors(fe => ({ ...fe, title: '' })); }} className={inputClass('title')} />
            {fieldErrors.title && <p className="text-xs text-red-600 mt-1">{fieldErrors.title}</p>}
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-600 text-navy-600 mb-1.5">Type</label>
              <select value={form.type} onChange={e => setForm(f => ({ ...f, type: e.target.value as FormationType }))} className="w-full px-3 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white">
                {(['Arbitrage', 'Coaching', 'Poomsae', 'Kyorugi', 'Casse', 'Maître'] as FormationType[]).map(t => <option key={t}>{t}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-600 text-navy-600 mb-1.5">Discipline</label>
              <select value={form.discipline} onChange={e => setForm(f => ({ ...f, discipline: e.target.value as FormationDiscipline }))} className="w-full px-3 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white">
                {(['Kyorugi', 'Poomsae', 'Casse', 'Toutes'] as FormationDiscipline[]).map(d => <option key={d}>{d}</option>)}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-600 text-navy-600 mb-1.5">Niveau</label>
              <select value={form.level} onChange={e => setForm(f => ({ ...f, level: e.target.value as FormationLevel }))} className="w-full px-3 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white">
                {(['Régional', 'National', 'International'] as FormationLevel[]).map(l => <option key={l}>{l}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-600 text-navy-600 mb-1.5">Capacité max</label>
              <input type="number" value={form.maxAttendees} onChange={e => setForm(f => ({ ...f, maxAttendees: parseInt(e.target.value) || 0 }))} className={inputClass('maxAttendees')} placeholder="30" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-600 text-navy-600 mb-1.5">Date de début</label>
              <input type="date" value={form.startDate} onChange={e => setForm(f => ({ ...f, startDate: e.target.value }))} className={inputClass('startDate')} />
            </div>
            <div>
              <label className="block text-xs font-600 text-navy-600 mb-1.5">Date de fin</label>
              <input type="date" value={form.endDate} onChange={e => setForm(f => ({ ...f, endDate: e.target.value }))} className={inputClass('endDate')} />
            </div>
          </div>
          <div>
            <label className="block text-xs font-600 text-navy-600 mb-1.5">Lieu *</label>
            <input value={form.location} onChange={e => { setForm(f => ({ ...f, location: e.target.value })); setFieldErrors(fe => ({ ...fe, location: '' })); }} className={inputClass('location')} placeholder="Ville — Salle" />
            {fieldErrors.location && <p className="text-xs text-red-600 mt-1">{fieldErrors.location}</p>}
          </div>
          <div>
            <label className="block text-xs font-600 text-navy-600 mb-1.5">Formateur *</label>
            <input value={form.instructor} onChange={e => { setForm(f => ({ ...f, instructor: e.target.value })); setFieldErrors(fe => ({ ...fe, instructor: '' })); }} className={inputClass('instructor')} placeholder="Nom du formateur" />
            {fieldErrors.instructor && <p className="text-xs text-red-600 mt-1">{fieldErrors.instructor}</p>}
          </div>
          <div>
            <label className="block text-xs font-600 text-navy-600 mb-1.5">Description</label>
            <textarea rows={3} value={form.description} onChange={e => setForm(f => ({ ...f, description: e.target.value }))} className="w-full px-3 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300 resize-none" placeholder="Description de la formation..." />
          </div>
        </div>
        <div className="p-4 border-t border-navy-100 flex justify-end gap-3">
          <button onClick={onClose} disabled={saving} className="px-4 py-2 rounded-lg bg-navy-100 text-navy-700 text-sm font-500 hover:bg-navy-200 transition-colors disabled:opacity-50">Annuler</button>
          <button onClick={handleSave} disabled={saving} className="flex items-center gap-2 px-4 py-2 rounded-lg gradient-orange text-white text-sm font-600 hover:opacity-90 transition-all disabled:opacity-60">
            {saving && <Clock size={13} className="animate-spin" />}
            Enregistrer
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Create Modal ─────────────────────────────────────────────────────────────

function CreateModal({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const [form, setForm] = useState({
    title: '',
    type: 'Arbitrage' as FormationType,
    discipline: 'Toutes' as FormationDiscipline,
    level: 'Régional' as FormationLevel,
    maxAttendees: 30,
    startDate: '',
    endDate: '',
    location: '',
    instructor: '',
    description: '',
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  function validate(): boolean {
    const errs: Record<string, string> = {};
    if (!form.title.trim()) errs.title = 'Le titre est requis.';
    if (!form.startDate) errs.startDate = 'La date de début est requise.';
    if (!form.location.trim()) errs.location = 'Le lieu est requis.';
    if (!form.instructor.trim()) errs.instructor = 'Le formateur est requis.';
    setFieldErrors(errs);
    return Object.keys(errs).length === 0;
  }

  async function handleCreate() {
    if (!validate()) return;
    setSaving(true);
    setError(null);
    const supabase = createClient();
    const { error: err } = await supabase.from('formations').insert({
      title: form.title.trim(),
      formation_type: form.type,
      discipline: form.discipline,
      level: form.level,
      max_attendees: form.maxAttendees,
      start_date: form.startDate,
      end_date: form.endDate,
      location: form.location.trim(),
      instructor: form.instructor.trim(),
      description: form.description.trim(),
      status: 'planifiée',
    });
    setSaving(false);
    if (err) { setError(err.message); } else {
      // Send training reminder to coaches and athletes
      const daysUntilStart = form.startDate
        ? Math.max(0, Math.ceil((new Date(form.startDate).getTime() - Date.now()) / (1000 * 60 * 60 * 24)))
        : 0;
      alertTrainingReminder({
        formationTitle: form.title.trim(),
        formationType:  form.type,
        startDate:      form.startDate
          ? new Date(form.startDate).toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' })
          : form.startDate,
        location:       form.location.trim(),
        instructor:     form.instructor.trim(),
        daysUntil:      daysUntilStart,
      });
      onSaved(); onClose();
    }
  }

  const inputClass = (field: string) =>
    `w-full px-3 py-2.5 rounded-xl border text-sm text-navy-800 focus:outline-none focus:ring-2 transition-all ${
      fieldErrors[field]
        ? 'border-red-400 focus:border-red-400 focus:ring-red-100' :'border-navy-200 focus:ring-primary-300 focus:border-primary-400'
    }`;

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-navy-900/50 backdrop-blur-sm animate-fade-in">
      <div className="bg-white rounded-t-2xl sm:rounded-2xl w-full sm:max-w-lg shadow-2xl">
        <div className="flex items-center justify-between p-6 border-b border-navy-100">
          <h2 className="text-lg font-700 text-navy-900">Nouvelle Formation</h2>
          <button onClick={onClose} className="p-2 rounded-lg hover:bg-navy-100 text-navy-500 transition-colors">
            <X size={18} />
          </button>
        </div>
        <div className="p-6 space-y-4 max-h-[65vh] sm:max-h-none overflow-y-auto">
          {error && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 flex items-start gap-2">
              <AlertCircle size={14} className="text-red-500 mt-0.5 shrink-0" />
              <p className="text-xs text-red-700">{error}</p>
            </div>
          )}
          <div>
            <label className="block text-xs font-600 text-navy-600 mb-1.5">Titre de la formation *</label>
            <input value={form.title} onChange={e => { setForm(f => ({ ...f, title: e.target.value })); setFieldErrors(fe => ({ ...fe, title: '' })); }} className={inputClass('title')} placeholder="Ex: Formation Arbitres Nationaux..." />
            {fieldErrors.title && <p className="text-xs text-red-600 mt-1">{fieldErrors.title}</p>}
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-600 text-navy-600 mb-1.5">Type</label>
              <select value={form.type} onChange={e => setForm(f => ({ ...f, type: e.target.value as FormationType }))} className="w-full px-3 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white">
                {(['Arbitrage', 'Coaching', 'Poomsae', 'Kyorugi', 'Casse', 'Maître'] as FormationType[]).map(t => <option key={t}>{t}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-600 text-navy-600 mb-1.5">Discipline</label>
              <select value={form.discipline} onChange={e => setForm(f => ({ ...f, discipline: e.target.value as FormationDiscipline }))} className="w-full px-3 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white">
                {(['Kyorugi', 'Poomsae', 'Casse', 'Toutes'] as FormationDiscipline[]).map(d => <option key={d}>{d}</option>)}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-600 text-navy-600 mb-1.5">Niveau</label>
              <select value={form.level} onChange={e => setForm(f => ({ ...f, level: e.target.value as FormationLevel }))} className="w-full px-3 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white">
                {(['Régional', 'National', 'International'] as FormationLevel[]).map(l => <option key={l}>{l}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-600 text-navy-600 mb-1.5">Capacité max</label>
              <input type="number" value={form.maxAttendees} onChange={e => setForm(f => ({ ...f, maxAttendees: parseInt(e.target.value) || 0 }))} className={inputClass('maxAttendees')} placeholder="30" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-600 text-navy-600 mb-1.5">Date de début *</label>
              <input type="date" value={form.startDate} onChange={e => { setForm(f => ({ ...f, startDate: e.target.value })); setFieldErrors(fe => ({ ...fe, startDate: '' })); }} className={inputClass('startDate')} />
              {fieldErrors.startDate && <p className="text-xs text-red-600 mt-1">{fieldErrors.startDate}</p>}
            </div>
            <div>
              <label className="block text-xs font-600 text-navy-600 mb-1.5">Date de fin</label>
              <input type="date" value={form.endDate} onChange={e => setForm(f => ({ ...f, endDate: e.target.value }))} className={inputClass('endDate')} />
            </div>
          </div>
          <div>
            <label className="block text-xs font-600 text-navy-600 mb-1.5">Lieu *</label>
            <input value={form.location} onChange={e => { setForm(f => ({ ...f, location: e.target.value })); setFieldErrors(fe => ({ ...fe, location: '' })); }} className={inputClass('location')} placeholder="Ville — Salle" />
            {fieldErrors.location && <p className="text-xs text-red-600 mt-1">{fieldErrors.location}</p>}
          </div>
          <div>
            <label className="block text-xs font-600 text-navy-600 mb-1.5">Formateur *</label>
            <input value={form.instructor} onChange={e => { setForm(f => ({ ...f, instructor: e.target.value })); setFieldErrors(fe => ({ ...fe, instructor: '' })); }} className={inputClass('instructor')} placeholder="Nom du formateur" />
            {fieldErrors.instructor && <p className="text-xs text-red-600 mt-1">{fieldErrors.instructor}</p>}
          </div>
          <div>
            <label className="block text-xs font-600 text-navy-600 mb-1.5">Description</label>
            <textarea rows={3} value={form.description} onChange={e => setForm(f => ({ ...f, description: e.target.value }))} className="w-full px-3 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300 resize-none" placeholder="Description de la formation..." />
          </div>
        </div>
        <div className="p-4 border-t border-navy-100 flex justify-end gap-3">
          <button onClick={onClose} disabled={saving} className="px-4 py-2 rounded-lg bg-navy-100 text-navy-700 text-sm font-500 hover:bg-navy-200 transition-colors disabled:opacity-50">Annuler</button>
          <button onClick={handleCreate} disabled={saving} className="flex items-center gap-2 px-4 py-2 rounded-lg gradient-orange text-white text-sm font-600 hover:opacity-90 transition-all disabled:opacity-60">
            {saving && <Clock size={13} className="animate-spin" />}
            Créer la formation
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Formation Card ───────────────────────────────────────────────────────────

function FormationCard({ formation, role, onView, onRegister, onEdit, onDelete }: {
  formation: Formation;
  role: RoleKey;
  onView: () => void;
  onRegister: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const { isSuperAdmin } = useAuth();
  const perms = isSuperAdmin
    ? { canCreate: true, canEdit: true, canDelete: true, canApprove: true, canRegister: false }
    : ROLE_PERMS[role];
  const statusCfg = STATUS_CONFIG[formation.status];
  const stats = getAttendeeStats(formation.attendees);

  return (
    <div className="bg-white rounded-2xl border border-navy-200/60 card-shadow p-5 flex flex-col gap-3 hover:shadow-md transition-shadow cursor-pointer" onClick={onView}>
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2 flex-wrap">
          <span className={`text-xs px-2 py-0.5 rounded-full font-500 ${TYPE_COLORS[formation.type]}`}>{formation.type}</span>
          <span className={`text-xs px-2 py-0.5 rounded-full border font-500 ${LEVEL_COLORS[formation.level]}`}>{formation.level}</span>
        </div>
        <span className={`text-xs px-2 py-0.5 rounded-full border font-500 flex items-center gap-1 shrink-0 ${statusCfg.bg} ${statusCfg.color}`}>
          {statusCfg.icon}{statusCfg.label}
        </span>
      </div>
      <div>
        <h3 className="text-sm font-700 text-navy-900 leading-snug mb-1">{formation.title}</h3>
        <p className="text-xs text-navy-500 line-clamp-2">{formation.description}</p>
      </div>
      <div className="space-y-1.5">
        <div className="flex items-center gap-2 text-xs text-navy-600">
          <Calendar size={11} className="text-primary-400 shrink-0" />
          <span>{formation.startDate}{formation.endDate !== formation.startDate ? ` → ${formation.endDate}` : ''}</span>
        </div>
        <div className="flex items-center gap-2 text-xs text-navy-600">
          <MapPin size={11} className="text-primary-400 shrink-0" />
          <span className="truncate">{formation.location}</span>
        </div>
        <div className="flex items-center gap-2 text-xs text-navy-600">
          <GraduationCap size={11} className="text-primary-400 shrink-0" />
          <span className="truncate">{formation.instructor}</span>
        </div>
      </div>
      <div className="flex items-center justify-between pt-2 border-t border-navy-100">
        <div className="flex items-center gap-1.5 text-xs text-navy-500">
          <Users size={11} className="text-navy-400" />
          <span>{formation.attendees.length}/{formation.maxAttendees}</span>
          {stats.confirmed > 0 && <span className="text-emerald-600">· {stats.confirmed} confirmés</span>}
        </div>
        <div className="flex gap-1" onClick={e => e.stopPropagation()}>
          {perms.canDelete && (
            <button onClick={onDelete} className="p-1.5 rounded-lg hover:bg-red-50 text-red-400 hover:text-red-600 transition-colors"><Trash2 size={13} /></button>
          )}
          {perms.canEdit && formation.status === 'planifiée' && (
            <button onClick={onEdit} className="p-1.5 rounded-lg hover:bg-navy-100 text-navy-400 hover:text-navy-600 transition-colors"><Pencil size={13} /></button>
          )}
          {perms.canRegister && formation.status === 'planifiée' && (
            <button onClick={onRegister} className="p-1.5 rounded-lg hover:bg-primary-50 text-primary-400 hover:text-primary-600 transition-colors"><UserCheck size={13} /></button>
          )}
        </div>
      </div>
    </div>
  );
}

// ─── Formation Row ────────────────────────────────────────────────────────────

function FormationRow({ formation, role, onView, onRegister, onEdit, onDelete }: {
  formation: Formation;
  role: RoleKey;
  onView: () => void;
  onRegister: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const { isSuperAdmin } = useAuth();
  const perms = isSuperAdmin
    ? { canCreate: true, canEdit: true, canDelete: true, canApprove: true, canRegister: false }
    : ROLE_PERMS[role];
  const statusCfg = STATUS_CONFIG[formation.status];

  return (
    <div className="bg-white rounded-xl border border-navy-200/60 card-shadow px-5 py-3.5 flex items-center gap-4 hover:shadow-md transition-shadow cursor-pointer" onClick={onView}>
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 mb-0.5 flex-wrap">
          <span className={`text-xs px-2 py-0.5 rounded-full font-500 ${TYPE_COLORS[formation.type]}`}>{formation.type}</span>
          <span className={`text-xs px-2 py-0.5 rounded-full border font-500 ${LEVEL_COLORS[formation.level]}`}>{formation.level}</span>
          {formation.discipline !== 'Toutes' && (
            <span className={`text-xs px-2 py-0.5 rounded-full font-500 ${DISCIPLINE_COLORS[formation.discipline]}`}>{formation.discipline}</span>
          )}
        </div>
        <p className="text-sm font-600 text-navy-800 truncate">{formation.title}</p>
        <div className="flex items-center gap-3 mt-0.5 flex-wrap">
          <span className="flex items-center gap-1 text-xs text-navy-500"><Calendar size={10} />{formation.startDate}</span>
          <span className="flex items-center gap-1 text-xs text-navy-500"><MapPin size={10} />{formation.location}</span>
          <span className="flex items-center gap-1 text-xs text-navy-500"><Users size={10} />{formation.attendees.length}/{formation.maxAttendees}</span>
        </div>
      </div>
      <span className={`text-xs px-2 py-0.5 rounded-full border font-500 flex items-center gap-1 shrink-0 ${statusCfg.bg} ${statusCfg.color}`}>
        {statusCfg.icon}{statusCfg.label}
      </span>
      <div className="flex gap-1 shrink-0" onClick={e => e.stopPropagation()}>
        {perms.canDelete && (
          <button onClick={onDelete} className="p-1.5 rounded-lg hover:bg-red-50 text-red-400 hover:text-red-600 transition-colors"><Trash2 size={13} /></button>
        )}
        {perms.canEdit && formation.status === 'planifiée' && (
          <button onClick={onEdit} className="p-1.5 rounded-lg hover:bg-navy-100 text-navy-400 hover:text-navy-600 transition-colors"><Pencil size={13} /></button>
        )}
        {perms.canRegister && formation.status === 'planifiée' && (
          <button onClick={onRegister} className="p-1.5 rounded-lg hover:bg-primary-50 text-primary-400 hover:text-primary-600 transition-colors"><UserCheck size={13} /></button>
        )}
      </div>
    </div>
  );
}

// ─── Status Tabs ──────────────────────────────────────────────────────────────

type StatusTab = 'tous' | 'planifiée' | 'en cours' | 'terminée';

const STATUS_TABS: { key: StatusTab; label: string; icon: React.ReactNode; activeClass: string }[] = [
  { key: 'tous', label: 'Toutes', icon: <BookOpen size={14} />, activeClass: 'border-navy-600 text-navy-700 bg-navy-50' },
  { key: 'planifiée', label: 'Planifiée', icon: <Clock size={14} />, activeClass: 'border-blue-500 text-blue-700 bg-blue-50' },
  { key: 'en cours', label: 'En cours', icon: <RefreshCw size={14} />, activeClass: 'border-emerald-500 text-emerald-700 bg-emerald-50' },
  { key: 'terminée', label: 'Terminée', icon: <CheckCheck size={14} />, activeClass: 'border-navy-400 text-navy-600 bg-navy-50' },
];

// ─── Main Page ────────────────────────────────────────────────────────────────

const ROLES: RoleKey[] = ['Fédération', 'Ligue', 'Club', 'Coach', 'Arbitre', 'Maître'];

export default function FormationsPage() {
  const { role: authRole, isSuperAdmin } = useAuth();
  const { isAuthorized, isLoading: guardLoading } = useStaffGuard(['federation', 'ligue', 'maitre']);
  const activeRole = mapAuthRole(authRole);
  const [search, setSearch] = useState('');
  const [statusTab, setStatusTab] = useState<StatusTab>('tous');
  const [typeFilter, setTypeFilter] = useState<FormationType | 'tous'>('tous');
  const [disciplineFilter, setDisciplineFilter] = useState<FormationDiscipline | 'Toutes'>('Toutes');
  const [levelFilter, setLevelFilter] = useState<FormationLevel | 'Tous'>('Tous');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [selectedFormation, setSelectedFormation] = useState<Formation | null>(null);
  const [editFormation, setEditFormation] = useState<Formation | null>(null);
  const [registerFormation, setRegisterFormation] = useState<Formation | null>(null);
  const [deleteFormation, setDeleteFormation] = useState<Formation | null>(null);
  const [formations, setFormations] = useState<Formation[]>([]);
  const [showCreate, setShowCreate] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const { toasts, removeToast, success: toastSuccess, error: toastError } = useToast();

  const perms = isSuperAdmin
    ? { canCreate: true, canEdit: true, canDelete: true, canApprove: true, canRegister: false }
    : ROLE_PERMS[activeRole];

  const loadFormations = useCallback(async () => {
    const supabase = createClient();
    const { data, error } = await supabase
      .from('formations')
      .select('*')
      .order('created_at', { ascending: false });
    if (!error) {
      setLoadError(false);
      const mapped: Formation[] = (data ?? []).map((r: any) => ({
        id: r.id,
        title: r.title,
        type: r.formation_type as FormationType,
        discipline: r.discipline as FormationDiscipline,
        level: r.level as FormationLevel,
        status: r.status as FormationStatus,
        startDate: r.start_date,
        endDate: r.end_date,
        location: r.location,
        ligue: r.ligue ?? '',
        organizer: r.organizer ?? '',
        maxAttendees: r.max_attendees,
        attendees: [],
        description: r.description,
        instructor: r.instructor,
        certificationLevel: r.certification_level ?? '',
      }));
      setFormations(mapped);
    } else {
      setLoadError(true);
      setFormations([]);
    }
    setLoading(false);
  }, []);

  useEffect(() => { loadFormations(); }, [loadFormations]);

  // Real-time subscription: auto-refresh when any formation row changes
  useRealtimeSync('formations', loadFormations);

  async function handleDelete(id: string) {
    const supabase = createClient();
    const { error: err } = await supabase.from('formations').delete().eq('id', id);
    setDeleteFormation(null);
    setSelectedFormation(null);
    if (err) {
      toastError('Erreur lors de la suppression : ' + err.message);
    } else {
      toastSuccess('Formation supprimée avec succès.');
      loadFormations();
    }
  }

  // Tab counts (excluding annulée from main tabs)
  const tabCounts: Record<StatusTab, number | string> = {
    tous: loadError ? '—' : formations.filter(f => f.status !== 'annulée').length,
    planifiée: loadError ? '—' : formations.filter(f => f.status === 'planifiée').length,
    'en cours': loadError ? '—' : formations.filter(f => f.status === 'en cours').length,
    terminée: loadError ? '—' : formations.filter(f => f.status === 'terminée').length,
  };

  const filtered = formations.filter(f => {
    const matchSearch = search === '' || f.title.toLowerCase().includes(search.toLowerCase()) || f.location.toLowerCase().includes(search.toLowerCase()) || f.instructor.toLowerCase().includes(search.toLowerCase());
    const matchStatus = statusTab === 'tous' ? f.status !== 'annulée' : f.status === statusTab;
    const matchType = typeFilter === 'tous' || f.type === typeFilter;
    const matchDiscipline = disciplineFilter === 'Toutes' || f.discipline === disciplineFilter;
    const matchLevel = levelFilter === 'Tous' || f.level === levelFilter;
    return matchSearch && matchStatus && matchType && matchDiscipline && matchLevel;
  });

  const kpis = [
    { label: 'Total formations', value: loadError ? '—' : formations.length, color: 'text-navy-700', bg: 'bg-navy-50', icon: <BookOpen size={18} className="text-navy-500" /> },
    { label: 'Planifiées', value: loadError ? '—' : formations.filter(f => f.status === 'planifiée').length, color: 'text-blue-700', bg: 'bg-blue-50', icon: <Clock size={18} className="text-blue-500" /> },
    { label: 'En cours', value: loadError ? '—' : formations.filter(f => f.status === 'en cours').length, color: 'text-emerald-700', bg: 'bg-emerald-50', icon: <RefreshCw size={18} className="text-emerald-500" /> },
    { label: 'Participants total', value: loadError ? '—' : formations.reduce((acc, f) => acc + f.attendees.length, 0), color: 'text-primary-700', bg: 'bg-primary-50', icon: <Users size={18} className="text-primary-500" /> },
  ];

  if (guardLoading) {
    return (
      <div className="min-h-screen bg-navy-50/30">
        <TopBar />
        <div className="flex items-center justify-center h-64">
          <RefreshCw size={24} className="animate-spin text-primary-500" />
        </div>
      </div>
    );
  }

  if (!isAuthorized) {
    return (
      <div className="min-h-screen bg-navy-50/30">
        <TopBar />
        <div className="flex items-center justify-center h-64">
          <div className="text-center">
            <Shield size={48} className="text-red-400 mx-auto mb-3" />
            <p className="text-navy-700 font-semibold">Accès réservé aux maîtres et au personnel fédéral</p>
            <p className="text-sm text-navy-400 mt-1">Rôles autorisés : Maître, Fédération, Ligue</p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-navy-50/30">
      <TopBar />
      <ToastContainer toasts={toasts} onRemove={removeToast} />
      <main className="max-w-screen-2xl mx-auto px-4 lg:px-8 xl:px-10 2xl:px-16 py-8">
        {/* Page header */}
        <div className="flex items-start justify-between gap-4 mb-6 flex-wrap">
          <div>
            <h1 className="text-2xl font-800 text-navy-900 tracking-tight">Formations</h1>
            <p className="text-sm text-navy-500 mt-0.5">Gestion des formations, stages et certifications</p>
          </div>
          <div className="flex items-center gap-3 flex-wrap">
            <div className="flex items-center gap-1.5 bg-white border border-navy-200 rounded-xl px-3 py-1.5">
              <Shield size={13} className="text-primary-500" />
              <span className="text-xs font-600 text-navy-700">{activeRole}</span>
            </div>
            {perms.canCreate && (
              <button
                onClick={() => setShowCreate(true)}
                className="flex items-center gap-2 px-4 py-2 rounded-xl gradient-orange text-white text-sm font-600 hover:opacity-90 transition-all active:scale-95"
              >
                <Plus size={16} /> <span className="hidden xs:inline">Nouvelle </span>formation
              </button>
            )}
          </div>
        </div>

        {/* KPIs */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
          {kpis.map(k => (
            <div key={k.label} className={`${k.bg} rounded-2xl p-4 flex items-center gap-3`}>
              <div className="p-2 bg-white/70 rounded-xl">{k.icon}</div>
              <div>
                <p className={`text-2xl font-800 ${k.color}`}>{k.value}</p>
                <p className="text-xs text-navy-500 mt-0.5">{k.label}</p>
              </div>
            </div>
          ))}
        </div>

        {/* Status Tabs + Filters */}
        <div className="bg-white rounded-2xl border border-navy-200/60 card-shadow mb-4 overflow-hidden">
          <div className="flex border-b border-navy-100 overflow-x-auto">
            {STATUS_TABS.map(tab => (
              <button
                key={tab.key}
                onClick={() => setStatusTab(tab.key)}
                className={`flex items-center gap-2 px-5 py-3.5 text-sm font-500 border-b-2 transition-colors ${
                  statusTab === tab.key
                    ? `${tab.activeClass} border-b-2`
                    : 'border-transparent text-navy-500 hover:text-navy-700 hover:bg-navy-50'
                }`}
              >
                {tab.icon}
                {tab.label}
                <span className={`text-xs px-2 py-0.5 rounded-full font-600 ${statusTab === tab.key ? 'bg-white/60' : 'bg-navy-100 text-navy-500'}`}>
                  {tabCounts[tab.key]}
                </span>
              </button>
            ))}
          </div>

          <div className="p-4">
            <div className="flex flex-col sm:flex-row gap-3">
              <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-navy-50 border border-navy-200 flex-1">
                <Search size={14} className="text-navy-400 shrink-0" />
                <input
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                  placeholder="Rechercher une formation..."
                  className="bg-transparent text-sm text-navy-700 placeholder-navy-400 focus:outline-none w-full"
                />
              </div>
              <div className="grid grid-cols-2 sm:flex gap-2">
                <div className="flex items-center gap-1.5 px-3 py-2 rounded-xl border border-navy-200 bg-white text-xs text-navy-700 cursor-pointer">
                  <Filter size={13} className="text-navy-400 shrink-0" />
                  <select value={typeFilter} onChange={e => setTypeFilter(e.target.value as FormationType | 'tous')} className="w-full bg-transparent focus:outline-none cursor-pointer font-500">
                    <option value="tous">Tous types</option>
                    {(['Arbitrage', 'Coaching', 'Poomsae', 'Kyorugi', 'Casse', 'Maître'] as FormationType[]).map(t => <option key={t}>{t}</option>)}
                  </select>
                </div>
                <div className="flex items-center gap-1.5 px-3 py-2 rounded-xl border border-navy-200 bg-white text-xs text-navy-700 cursor-pointer">
                  <ChevronDown size={13} className="text-navy-400 shrink-0" />
                  <select value={disciplineFilter} onChange={e => setDisciplineFilter(e.target.value as FormationDiscipline | 'Toutes')} className="w-full bg-transparent focus:outline-none cursor-pointer font-500">
                    <option value="Toutes">Toutes disciplines</option>
                    {(['Kyorugi', 'Poomsae', 'Casse'] as FormationDiscipline[]).map(d => <option key={d} value={d}>{d}</option>)}
                  </select>
                </div>
                <div className="flex gap-1 bg-navy-50 rounded-lg p-1 col-span-2 sm:col-span-1 w-fit">
                  <button onClick={() => setViewMode('grid')} className={`p-1.5 rounded ${viewMode === 'grid' ? 'bg-white shadow-sm text-navy-700' : 'text-navy-400'}`}><LayoutGrid size={14} /></button>
                  <button onClick={() => setViewMode('list')} className={`p-1.5 rounded ${viewMode === 'list' ? 'bg-white shadow-sm text-navy-700' : 'text-navy-400'}`}><List size={14} /></button>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Formations grid/list */}
        {loading ? (
          <div className="text-center py-16 text-navy-400">
            <Clock size={32} className="mx-auto mb-3 opacity-30 animate-spin" />
            <p className="text-sm">Chargement des formations...</p>
          </div>
        ) : filtered.length === 0 ? (
          <div className="text-center py-16 text-navy-400">
            <BookOpen size={40} className="mx-auto mb-3 opacity-30" />
            <p className="font-500">{loadError ? 'Impossible de charger les formations.' : 'Aucune formation trouvée'}</p>
          </div>
        ) : viewMode === 'grid' ? (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {filtered.map(f => (
              <FormationCard
                key={f.id}
                formation={f}
                role={activeRole}
                onView={() => setSelectedFormation(f)}
                onRegister={() => setRegisterFormation(f)}
                onEdit={() => setEditFormation(f)}
                onDelete={() => setDeleteFormation(f)}
              />
            ))}
          </div>
        ) : (
          <div className="space-y-2">
            {filtered.map(f => (
              <FormationRow
                key={f.id}
                formation={f}
                role={activeRole}
                onView={() => setSelectedFormation(f)}
                onRegister={() => setRegisterFormation(f)}
                onEdit={() => setEditFormation(f)}
                onDelete={() => setDeleteFormation(f)}
              />
            ))}
          </div>
        )}
      </main>

      {selectedFormation && (
        <DetailModal
          formation={selectedFormation}
          role={activeRole}
          onClose={() => setSelectedFormation(null)}
          onEdit={() => { setEditFormation(selectedFormation); setSelectedFormation(null); }}
          onDelete={() => { setDeleteFormation(selectedFormation); setSelectedFormation(null); }}
        />
      )}
      {showCreate && (
        <CreateModal
          onClose={() => setShowCreate(false)}
          onSaved={() => { toastSuccess('Formation créée avec succès.'); loadFormations(); }}
        />
      )}

      {editFormation && (
        <EditModal
          formation={editFormation}
          onClose={() => setEditFormation(null)}
          onSaved={() => { toastSuccess('Formation modifiée avec succès.'); loadFormations(); setEditFormation(null); }}
        />
      )}
      {registerFormation && <RegisterModal formation={registerFormation} onClose={() => setRegisterFormation(null)} />}
      {deleteFormation && (
        <DeleteModal
          formation={deleteFormation}
          onClose={() => setDeleteFormation(null)}
          onConfirm={() => handleDelete(deleteFormation.id)}
        />
      )}
    </div>
  );
}
