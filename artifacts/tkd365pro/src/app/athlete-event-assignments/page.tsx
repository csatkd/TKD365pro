'use client';
import React, { useEffect, useState, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useAthleteGuard } from '@/hooks/useAthleteGuard';
import { Calendar, MapPin, Clock, CheckCircle2, AlertCircle, XCircle, Loader2, RefreshCw, User, Swords, Star, Shield, Activity, ChevronDown, ChevronUp, Info, Trophy, Flag,  } from 'lucide-react';

// ─── Types ────────────────────────────────────────────────────────────────────

interface AthleteProfile {
  id: string;
  name: string;
  license_no: string | null;
  club: string | null;
  belt: string | null;
}

interface EventAssignment {
  id: string;
  event_id: string;
  athlete_id: string;
  category: string | null;
  notes: string | null;
  assigned_at: string;
  tkd_events: {
    id: string;
    title: string;
    event_type: string;
    event_status: string;
    event_level: string;
    date_start: string;
    date_end: string | null;
    time_start: string | null;
    venue: string | null;
    city: string | null;
    organizer: string | null;
    participant_limit: number | null;
    participants_count: number | null;
    description: string | null;
    registration_deadline: string | null;
  } | null;
}

type FilterStatus = 'all' | 'upcoming' | 'ongoing' | 'completed';

// ─── Helpers ──────────────────────────────────────────────────────────────────

function fmtDate(d: string | null | undefined): string {
  if (!d) return '—';
  try {
    return new Intl.DateTimeFormat('fr-CI', { timeZone: 'Africa/Abidjan', day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date(d));
  } catch {
    return d;
  }
}

function fmtTime(t: string | null | undefined): string {
  if (!t) return '';
  return t.slice(0, 5);
}

const EVENT_TYPE_CONFIG: Record<string, { label: string; color: string; bg: string; icon: React.ReactNode }> = {
  Kyorugi:          { label: 'Kyorugi',          color: 'text-red-700',    bg: 'bg-red-50 border-red-200',    icon: <Swords size={13} /> },
  Poomsae:          { label: 'Poomsae',           color: 'text-violet-700', bg: 'bg-violet-50 border-violet-200', icon: <Star size={13} /> },
  Casse:            { label: 'Casse',             color: 'text-orange-700', bg: 'bg-orange-50 border-orange-200', icon: <Shield size={13} /> },
  Formation:        { label: 'Formation',         color: 'text-blue-700',   bg: 'bg-blue-50 border-blue-200',  icon: <Activity size={13} /> },
  Démonstration:    { label: 'Démonstration',     color: 'text-teal-700',   bg: 'bg-teal-50 border-teal-200',  icon: <Flag size={13} /> },
  'Passage de Grade': { label: 'Passage de Grade', color: 'text-amber-700', bg: 'bg-amber-50 border-amber-200', icon: <Trophy size={13} /> },
};

const EVENT_STATUS_CONFIG: Record<string, { label: string; color: string; icon: React.ReactNode }> = {
  brouillon:  { label: 'Brouillon',   color: 'text-slate-600 bg-slate-50 border-slate-200',   icon: <Info size={12} /> },
  publié:     { label: 'À venir',     color: 'text-blue-700 bg-blue-50 border-blue-200',       icon: <Clock size={12} /> },
  'en cours': { label: 'En cours',    color: 'text-orange-700 bg-orange-50 border-orange-200', icon: <Activity size={12} /> },
  terminé:    { label: 'Terminé',     color: 'text-green-700 bg-green-50 border-green-200',    icon: <CheckCircle2 size={12} /> },
  annulé:     { label: 'Annulé',      color: 'text-red-700 bg-red-50 border-red-200',          icon: <XCircle size={12} /> },
};

const LEVEL_CONFIG: Record<string, { label: string; color: string }> = {
  Local:         { label: 'Local',         color: 'text-slate-600 bg-slate-50 border-slate-200' },
  Régional:      { label: 'Régional',      color: 'text-blue-600 bg-blue-50 border-blue-200' },
  National:      { label: 'National',      color: 'text-violet-600 bg-violet-50 border-violet-200' },
  International: { label: 'International', color: 'text-amber-700 bg-amber-50 border-amber-200' },
};

function StatusBadge({ config }: { config: { label: string; color: string; icon?: React.ReactNode } }) {
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold border ${config.color}`}>
      {config.icon}
      {config.label}
    </span>
  );
}

function EmptyState({ icon, title, desc }: { icon: React.ReactNode; title: string; desc: string }) {
  return (
    <div className="flex flex-col items-center justify-center py-16 text-center">
      <div className="w-14 h-14 rounded-2xl bg-navy-100 flex items-center justify-center text-navy-300 mb-4">
        {icon}
      </div>
      <p className="font-semibold text-navy-700 text-base">{title}</p>
      <p className="text-sm text-navy-400 mt-1 max-w-xs">{desc}</p>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function AthleteEventAssignmentsPage() {
  const { isAuthorized, isLoading: guardLoading } = useAthleteGuard(['athlete', 'coach', 'federation', 'ligue', 'club']);
  const { profile } = useAuth();
  const supabase = createClient();

  const [athlete, setAthlete] = useState<AthleteProfile | null>(null);
  const [assignments, setAssignments] = useState<EventAssignment[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<FilterStatus>('upcoming');
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const fetchData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      // Resolve athlete profile
      let athleteData: AthleteProfile | null = null;
      if (profile?.tkdCode) {
        const { data } = await supabase
          .from('athletes')
          .select('id,name,license_no,club,belt')
          .eq('license_no', profile.tkdCode)
          .maybeSingle();
        if (data) athleteData = data;
      }
      if (!athleteData && profile?.fullName) {
        const { data } = await supabase
          .from('athletes')
          .select('id,name,license_no,club,belt')
          .ilike('name', `%${profile.fullName}%`)
          .limit(1)
          .maybeSingle();
        if (data) athleteData = data;
      }
      setAthlete(athleteData);

      if (!athleteData) {
        setLoading(false);
        return;
      }

      const { data: assignData, error: assignErr } = await supabase
        .from('event_athlete_assignments')
        .select(`
          id, event_id, athlete_id, category, notes, assigned_at,
          tkd_events (
            id, title, event_type, event_status, event_level,
            date_start, date_end, time_start, venue, city, organizer,
            participant_limit, participants_count, description, registration_deadline
          )`)
        .eq('athlete_id', athleteData.id)
        .order('assigned_at', { ascending: false });

      if (assignErr) throw assignErr;
      setAssignments((assignData as unknown as EventAssignment[]) ?? []);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erreur lors du chargement';
      setError(msg);
    } finally {
      setLoading(false);
    }
  }, [profile]);

  useEffect(() => {
    if (!guardLoading && isAuthorized) {
      fetchData();
    }
  }, [guardLoading, isAuthorized, fetchData]);

  if (guardLoading || loading) {
    return (
      <div className="min-h-screen bg-navy-50 flex flex-col">
        <TopBar />
        <div className="flex-1 flex items-center justify-center">
          <div className="flex flex-col items-center gap-3 text-navy-400">
            <Loader2 className="w-8 h-8 animate-spin text-primary-500" />
            <span className="text-sm font-medium">Chargement de vos assignations…</span>
          </div>
        </div>
      </div>
    );
  }

  if (!isAuthorized) return null;

  // ── Filtering ──
  const filtered = assignments.filter((a) => {
    const status = a.tkd_events?.event_status ?? '';
    if (filter === 'upcoming') return status === 'publié' || status === 'brouillon';
    if (filter === 'ongoing')  return status === 'en cours';
    if (filter === 'completed') return status === 'terminé' || status === 'annulé';
    return true;
  });

  // ── KPIs ──
  const totalAssigned   = assignments.length;
  const upcomingCount   = assignments.filter((a) => a.tkd_events?.event_status === 'publié' || a.tkd_events?.event_status === 'brouillon').length;
  const ongoingCount    = assignments.filter((a) => a.tkd_events?.event_status === 'en cours').length;
  const completedCount  = assignments.filter((a) => a.tkd_events?.event_status === 'terminé').length;

  const disciplines = [...new Set(assignments.map((a) => a.tkd_events?.event_type).filter(Boolean))];

  const FILTERS: { key: FilterStatus; label: string; count: number }[] = [
    { key: 'all',       label: 'Tous',      count: totalAssigned },
    { key: 'upcoming',  label: 'À venir',   count: upcomingCount },
    { key: 'ongoing',   label: 'En cours',  count: ongoingCount },
    { key: 'completed', label: 'Terminés',  count: completedCount },
  ];

  return (
    <div className="min-h-screen bg-navy-50 flex flex-col">
      <TopBar />
      <div className="flex-1 max-w-4xl mx-auto w-full px-4 py-6 space-y-6">

        {/* ── Header ── */}
        <div className="flex items-start justify-between gap-4 flex-wrap">
          <div>
            <h1 className="text-2xl font-bold text-navy-900 flex items-center gap-2">
              <Calendar className="w-6 h-6 text-primary-600" />
              Mes Assignations d'Événements
            </h1>
            {athlete ? (
              <p className="text-sm text-navy-500 mt-1 flex items-center gap-2 flex-wrap">
                <User size={13} />
                <span className="font-medium text-navy-700">{athlete.name}</span>
                {athlete.license_no && <span className="text-navy-400">· Licence {athlete.license_no}</span>}
                {athlete.club && <span className="text-navy-400">· {athlete.club}</span>}
                {athlete.belt && <span className="text-navy-400">· {athlete.belt}</span>}
              </p>
            ) : (
              <p className="text-sm text-amber-600 mt-1 flex items-center gap-1.5">
                <AlertCircle size={13} />
                Profil athlète non trouvé — vérifiez votre licence
              </p>
            )}
          </div>
          <button
            onClick={fetchData}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium text-navy-600 bg-white border border-navy-200 hover:bg-navy-50 transition-colors"
          >
            <RefreshCw size={14} />
            Actualiser
          </button>
        </div>

        {error && (
          <div className="flex items-center gap-2 p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm">
            <AlertCircle size={15} />
            {error}
          </div>
        )}

        {/* ── KPI Strip ── */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {[
            { label: 'Total assignations', value: totalAssigned, icon: <Calendar size={18} className="text-primary-500" />, bg: 'bg-primary-50', border: 'border-primary-100' },
            { label: 'À venir',            value: upcomingCount, icon: <Clock size={18} className="text-blue-500" />,    bg: 'bg-blue-50',    border: 'border-blue-100' },
            { label: 'En cours',           value: ongoingCount,  icon: <Activity size={18} className="text-orange-500" />, bg: 'bg-orange-50', border: 'border-orange-100' },
            { label: 'Terminés',           value: completedCount, icon: <CheckCircle2 size={18} className="text-green-500" />, bg: 'bg-green-50', border: 'border-green-100' },
          ].map((kpi) => (
            <div key={kpi.label} className={`rounded-xl border p-4 ${kpi.bg} ${kpi.border} flex flex-col gap-1`}>
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-navy-500">{kpi.label}</span>
                {kpi.icon}
              </div>
              <span className="text-2xl font-bold text-navy-900">{kpi.value}</span>
            </div>
          ))}
        </div>

        {/* ── Disciplines summary ── */}
        {disciplines.length > 0 && (
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-xs font-medium text-navy-500">Disciplines :</span>
            {disciplines.map((d) => {
              const cfg = EVENT_TYPE_CONFIG[d ?? ''] ?? { label: d ?? '', color: 'text-navy-600', bg: 'bg-navy-50 border-navy-200', icon: null };
              return (
                <span key={d} className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold border ${cfg.bg} ${cfg.color}`}>
                  {cfg.icon}
                  {cfg.label}
                </span>
              );
            })}
          </div>
        )}

        {/* ── Filter Tabs ── */}
        <div className="bg-white rounded-2xl border border-navy-100 shadow-sm overflow-hidden">
          <div className="flex border-b border-navy-100 overflow-x-auto">
            {FILTERS.map((f) => (
              <button
                key={f.key}
                onClick={() => setFilter(f.key)}
                className={`flex items-center gap-2 px-5 py-3.5 text-sm font-semibold whitespace-nowrap transition-colors border-b-2 ${
                  filter === f.key
                    ? 'border-primary-600 text-primary-700 bg-primary-50/50' :'border-transparent text-navy-500 hover:text-navy-700 hover:bg-navy-50'
                }`}
              >
                {f.label}
                <span className={`text-xs px-1.5 py-0.5 rounded-full font-bold ${filter === f.key ? 'bg-primary-100 text-primary-700' : 'bg-navy-100 text-navy-500'}`}>
                  {f.count}
                </span>
              </button>
            ))}
          </div>

          <div className="p-5">
            {!athlete ? (
              <EmptyState
                icon={<User size={32} />}
                title="Profil athlète introuvable"
                desc="Votre profil athlète n'a pas pu être trouvé. Contactez votre fédération."
              />
            ) : filtered.length === 0 ? (
              <EmptyState
                icon={<Calendar size={32} />}
                title="Aucune assignation"
                desc={filter === 'upcoming' ? "Vous n'avez pas d'événements à venir assignés." : "Aucun événement dans cette catégorie."}
              />
            ) : (
              <div className="space-y-3">
                {filtered.map((assignment) => {
                  const ev = assignment.tkd_events;
                  if (!ev) return null;
                  const typeCfg   = EVENT_TYPE_CONFIG[ev.event_type] ?? { label: ev.event_type, color: 'text-navy-600', bg: 'bg-navy-50 border-navy-200', icon: null };
                  const statusCfg = EVENT_STATUS_CONFIG[ev.event_status] ?? EVENT_STATUS_CONFIG['brouillon'];
                  const levelCfg  = LEVEL_CONFIG[ev.event_level] ?? LEVEL_CONFIG['Régional'];
                  const isOpen    = expandedId === assignment.id;
                  const isOngoing = ev.event_status === 'en cours';
                  const isUpcoming = ev.event_status === 'publié';

                  return (
                    <div
                      key={assignment.id}
                      className={`border rounded-xl overflow-hidden transition-all ${
                        isOngoing  ? 'border-orange-300 bg-orange-50/20' : isUpcoming ?'border-primary-200 bg-white': 'border-navy-100 bg-white'
                      }`}
                    >
                      {/* Card Header */}
                      <button
                        className="w-full flex items-center justify-between gap-3 p-4 hover:bg-navy-50/50 transition-colors text-left"
                        onClick={() => setExpandedId(isOpen ? null : assignment.id)}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          {/* Discipline icon */}
                          <div className={`w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 border ${typeCfg.bg} ${typeCfg.color}`}>
                            {typeCfg.icon ?? <Calendar size={16} />}
                          </div>
                          <div className="min-w-0">
                            <p className="font-semibold text-navy-900 text-sm truncate">{ev.title}</p>
                            <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                              <span className="text-xs text-navy-400 flex items-center gap-1">
                                <Calendar size={11} />
                                {fmtDate(ev.date_start)}
                                {ev.date_end && ev.date_end !== ev.date_start && ` → ${fmtDate(ev.date_end)}`}
                              </span>
                              {(ev.city || ev.venue) && (
                                <span className="text-xs text-navy-400 flex items-center gap-1">
                                  <MapPin size={11} />
                                  {ev.city ?? ev.venue}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-2 flex-shrink-0">
                          <StatusBadge config={statusCfg} />
                          <span className={`hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold border ${typeCfg.bg} ${typeCfg.color}`}>
                            {typeCfg.icon}
                            {typeCfg.label}
                          </span>
                          {isOpen ? <ChevronUp size={15} className="text-navy-400" /> : <ChevronDown size={15} className="text-navy-400" />}
                        </div>
                      </button>

                      {/* Expanded Details */}
                      {isOpen && (
                        <div className="border-t border-navy-100 bg-navy-50/40 px-4 py-4 space-y-4">
                          {/* Info grid */}
                          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
                            <InfoCell label="Discipline" value={typeCfg.label} />
                            <InfoCell label="Niveau" value={
                              <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold border ${levelCfg.color}`}>
                                {levelCfg.label}
                              </span>
                            } />
                            <InfoCell label="Statut" value={<StatusBadge config={statusCfg} />} />
                            {ev.time_start && <InfoCell label="Heure de début" value={fmtTime(ev.time_start)} />}
                            {ev.venue && <InfoCell label="Salle / Lieu" value={ev.venue} />}
                            {ev.city && <InfoCell label="Ville" value={ev.city} />}
                            {ev.organizer && <InfoCell label="Organisateur" value={ev.organizer} />}
                            {ev.registration_deadline && <InfoCell label="Clôture inscriptions" value={fmtDate(ev.registration_deadline)} />}
                            {ev.participant_limit != null && ev.participant_limit > 0 && (
                              <InfoCell label="Participants" value={`${ev.participants_count ?? 0} / ${ev.participant_limit}`} />
                            )}
                            {assignment.category && <InfoCell label="Ma catégorie" value={assignment.category} />}
                            <InfoCell label="Assigné le" value={fmtDate(assignment.assigned_at)} />
                          </div>

                          {/* Description */}
                          {ev.description && (
                            <div className="rounded-lg bg-white border border-navy-100 p-3">
                              <p className="text-xs font-semibold text-navy-500 mb-1">Description</p>
                              <p className="text-xs text-navy-700 leading-relaxed">{ev.description}</p>
                            </div>
                          )}

                          {/* Notes from staff */}
                          {assignment.notes && (
                            <div className="rounded-lg bg-amber-50 border border-amber-200 p-3 flex gap-2">
                              <Info size={14} className="text-amber-600 flex-shrink-0 mt-0.5" />
                              <div>
                                <p className="text-xs font-semibold text-amber-700 mb-0.5">Note du staff</p>
                                <p className="text-xs text-amber-800">{assignment.notes}</p>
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
        </div>
      </div>
    </div>
  );
}

// ─── InfoCell ─────────────────────────────────────────────────────────────────

function InfoCell({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5">
      <span className="text-navy-400 font-medium uppercase tracking-wide" style={{ fontSize: '10px' }}>{label}</span>
      <span className="text-navy-800 font-semibold text-xs">{value ?? '—'}</span>
    </div>
  );
}
