'use client';
import React, { useEffect, useState, useCallback, useMemo } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useClubGuard } from '@/hooks/useClubGuard';
import type { FederationRole } from '@/contexts/AuthContext';
import { Users, Trophy, CreditCard, Search, Filter, RefreshCw, CheckCircle2, AlertCircle, XCircle, Clock, ChevronDown, ChevronUp, Building2, User, Calendar, MapPin, Loader2, CheckSquare, Square, Send, X, Edit3, TrendingUp, Award,  } from 'lucide-react';

// ─── Types ────────────────────────────────────────────────────────────────────

interface Athlete {
  id: string;
  name: string;
  license_no: string | null;
  belt: string | null;
  gender: string | null;
  age: number | null;
  weight: string | null;
  category: string | null;
  status: string | null;
  license_status: string | null;
  license_expiry_date: string | null;
  phone: string | null;
  email: string | null;
  club: string | null;
  created_at: string | null;
}

interface Registrant {
  id: string;
  athlete_id: string | null;
  competition_id: string | null;
  full_name: string;
  license_no: string | null;
  belt_grade: string | null;
  gender: string | null;
  category_name: string | null;
  age_group: string | null;
  reg_status: 'brouillon' | 'soumis' | 'validé' | 'rejeté' | 'annulé';
  fee_amount: number | null;
  notes: string | null;
  created_at: string | null;
  competition?: { id: string; name: string; date_start: string | null; date_end: string | null; city: string | null; status: string | null } | null;
}

interface Competition {
  id: string;
  name: string;
  date_start: string | null;
  date_end: string | null;
  city: string | null;
  location: string | null;
  status: string | null;
  comp_type: string | null;
}

type TabKey = 'athletes' | 'registrations' | 'payments';

// ─── Helpers ──────────────────────────────────────────────────────────────────

function fmtDate(d: string | null | undefined): string {
  if (!d) return '—';
  try { return new Date(d).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' }); }
  catch { return d; }
}

function fmtAmount(n: number | null | undefined): string {
  if (!n) return '0 FCFA';
  return n.toLocaleString('fr-FR') + ' FCFA';
}

const BELT_COLORS: Record<string, string> = {
  blanche: 'bg-white border border-slate-300 text-slate-700',
  jaune: 'bg-yellow-100 text-yellow-800 border border-yellow-300',
  orange: 'bg-orange-100 text-orange-800 border border-orange-300',
  verte: 'bg-green-100 text-green-800 border border-green-300',
  bleue: 'bg-blue-100 text-blue-800 border border-blue-300',
  rouge: 'bg-red-100 text-red-800 border border-red-300',
  '1dan': 'bg-slate-900 text-white border border-slate-700',
  '2dan': 'bg-slate-900 text-white border border-slate-700',
  '3dan': 'bg-slate-900 text-white border border-slate-700',
  '4dan': 'bg-slate-900 text-white border border-slate-700',
  '5dan': 'bg-slate-900 text-white border border-slate-700',
  '6dan': 'bg-slate-900 text-white border border-slate-700',
};

const REG_STATUS: Record<string, { label: string; color: string; icon: React.ReactNode }> = {
  brouillon: { label: 'Brouillon',  color: 'text-slate-600 bg-slate-50 border-slate-200',   icon: <Edit3 size={11} /> },
  soumis:    { label: 'Soumis',     color: 'text-blue-700 bg-blue-50 border-blue-200',       icon: <Send size={11} /> },
  validé:    { label: 'Validé',     color: 'text-green-700 bg-green-50 border-green-200',    icon: <CheckCircle2 size={11} /> },
  rejeté:    { label: 'Rejeté',     color: 'text-red-700 bg-red-50 border-red-200',          icon: <XCircle size={11} /> },
  annulé:    { label: 'Annulé',     color: 'text-slate-500 bg-slate-50 border-slate-200',    icon: <X size={11} /> },
};

const ATHLETE_STATUS: Record<string, { label: string; color: string }> = {
  actif:     { label: 'Actif',     color: 'text-green-700 bg-green-50 border-green-200' },
  inactif:   { label: 'Inactif',   color: 'text-slate-600 bg-slate-50 border-slate-200' },
  suspendu:  { label: 'Suspendu',  color: 'text-red-700 bg-red-50 border-red-200' },
};

const LICENSE_STATUS: Record<string, { label: string; color: string }> = {
  active:    { label: 'Active',    color: 'text-green-700 bg-green-50 border-green-200' },
  expired:   { label: 'Expirée',   color: 'text-red-700 bg-red-50 border-red-200' },
  suspended: { label: 'Suspendue', color: 'text-amber-700 bg-amber-50 border-amber-200' },
  pending:   { label: 'En attente',color: 'text-blue-700 bg-blue-50 border-blue-200' },
};

function Badge({ label, color, icon }: { label: string; color: string; icon?: React.ReactNode }) {
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold border ${color}`}>
      {icon}{label}
    </span>
  );
}

// ─── Bulk Assign Modal ────────────────────────────────────────────────────────

interface BulkAssignModalProps {
  selectedAthletes: Athlete[];
  competitions: Competition[];
  clubId: string | null;
  onClose: () => void;
  onSuccess: () => void;
}

function BulkAssignModal({ selectedAthletes, competitions, clubId, onClose, onSuccess }: BulkAssignModalProps) {
  const supabase = createClient();
  const [selectedCompetition, setSelectedCompetition] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const openComps = competitions.filter(c => c.status === 'à venir' || c.status === 'en cours');

  const handleAssign = async () => {
    if (!selectedCompetition || !clubId) return;
    setSubmitting(true);
    setError(null);
    try {
      const rows = selectedAthletes.map(a => ({
        club_id: clubId,
        competition_id: selectedCompetition,
        athlete_id: a.id,
        full_name: a.name,
        license_no: a.license_no,
        gender: a.gender ?? 'H',
        belt_grade: a.belt ?? null,
        reg_status: 'soumis' as const,
        fee_amount: 0,
      }));
      const { error: insertErr } = await supabase
        .from('club_competition_registrants')
        .insert(rows);
      if (insertErr) throw insertErr;
      onSuccess();
      onClose();
    } catch (e: any) {
      setError(e.message ?? 'Erreur lors de l\'assignation');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
          <div>
            <h2 className="text-base font-700 text-navy-900">Assigner à une compétition</h2>
            <p className="text-xs text-slate-500 mt-0.5">{selectedAthletes.length} athlète(s) sélectionné(s)</p>
          </div>
          <button onClick={onClose} className="p-2 rounded-lg hover:bg-slate-100 transition-colors">
            <X size={18} className="text-slate-500" />
          </button>
        </div>
        <div className="p-6 space-y-4">
          {/* Athletes list */}
          <div>
            <p className="text-xs font-600 text-slate-500 uppercase tracking-wide mb-2">Athlètes sélectionnés</p>
            <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto">
              {selectedAthletes.map(a => (
                <span key={a.id} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-primary-50 text-primary-700 text-xs font-500 border border-primary-200">
                  <User size={10} />{a.name}
                </span>
              ))}
            </div>
          </div>
          {/* Competition selector */}
          <div>
            <label className="block text-xs font-600 text-slate-700 mb-1.5">Compétition cible</label>
            {openComps.length === 0 ? (
              <p className="text-sm text-slate-500 italic">Aucune compétition ouverte disponible.</p>
            ) : (
              <select
                value={selectedCompetition}
                onChange={e => setSelectedCompetition(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm text-navy-800 bg-white focus:outline-none focus:ring-2 focus:ring-primary-300"
              >
                <option value="">— Sélectionner une compétition —</option>
                {openComps.map(c => (
                  <option key={c.id} value={c.id}>
                    {c.name} {c.date_start ? `— ${fmtDate(c.date_start)}` : ''} {c.city ? `(${c.city})` : ''}
                  </option>
                ))}
              </select>
            )}
          </div>
          {error && (
            <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm">
              <AlertCircle size={14} />{error}
            </div>
          )}
        </div>
        <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-slate-100">
          <button onClick={onClose} className="px-4 py-2 rounded-xl text-sm font-500 text-slate-600 hover:bg-slate-100 transition-colors">
            Annuler
          </button>
          <button
            onClick={handleAssign}
            disabled={!selectedCompetition || submitting}
            className="flex items-center gap-2 px-5 py-2 rounded-xl text-sm font-600 bg-primary-600 text-white hover:bg-primary-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
          >
            {submitting ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
            Assigner
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

const ALLOWED_ROLES: FederationRole[] = ['club', 'coach', 'federation', 'ligue'];

export default function ClubStaffAthletesPage() {
  const { isAuthorized, isLoading: guardLoading } = useClubGuard(ALLOWED_ROLES);
  const { profile } = useAuth();
  const supabase = createClient();

  const [clubId, setClubId] = useState<string | null>(null);
  const [clubName, setClubName] = useState<string>('');
  const [athletes, setAthletes] = useState<Athlete[]>([]);
  const [registrants, setRegistrants] = useState<Registrant[]>([]);
  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<TabKey>('athletes');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [selectedAthletes, setSelectedAthletes] = useState<Set<string>>(new Set());
  const [expandedAthlete, setExpandedAthlete] = useState<string | null>(null);
  const [showBulkModal, setShowBulkModal] = useState(false);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const fetchData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      // Resolve club
      let resolvedClubId: string | null = profile?.clubId ?? null;
      let resolvedClubName = '';

      if (resolvedClubId) {
        const { data: clubData } = await supabase
          .from('clubs')
          .select('id,name')
          .eq('id', resolvedClubId)
          .single();
        resolvedClubName = clubData?.name ?? '';
      } else if (profile?.club) {
        const { data: clubData } = await supabase
          .from('clubs')
          .select('id,name')
          .ilike('name', `%${profile.club}%`)
          .limit(1)
          .single();
        resolvedClubId = clubData?.id ?? null;
        resolvedClubName = clubData?.name ?? profile.club;
      }

      setClubId(resolvedClubId);
      setClubName(resolvedClubName || profile?.club || profile?.fullName || '');

      // Fetch athletes for this club
      let athleteQuery = supabase
        .from('athletes')
        .select('id,name,license_no,belt,gender,age,weight,category,status,license_status,license_expiry_date,phone,email,club,created_at')
        .order('name', { ascending: true });

      if (resolvedClubId) {
        // Try by club_id if column exists, fallback to name match
        const { data: athletesById } = await supabase
          .from('athletes')
          .select('id,name,license_no,belt,gender,age,weight,category,status,license_status,license_expiry_date,phone,email,club,created_at')
          .eq('club', resolvedClubName)
          .order('name', { ascending: true });
        setAthletes((athletesById ?? []) as Athlete[]);
      } else {
        const { data: athletesData } = await athleteQuery;
        setAthletes((athletesData ?? []) as Athlete[]);
      }

      // Fetch competitions
      const { data: compsData } = await supabase
        .from('competitions')
        .select('id,name,date_start,date_end,city,location,status,comp_type')
        .order('date_start', { ascending: false })
        .limit(50);
      setCompetitions((compsData ?? []) as Competition[]);

      // Fetch registrants for this club
      if (resolvedClubId) {
        const { data: regData } = await supabase
          .from('club_competition_registrants')
          .select('id,athlete_id,competition_id,full_name,license_no,belt_grade,gender,category_name,age_group,reg_status,fee_amount,notes,created_at,competitions(id,name,date_start,date_end,city,status)')
          .eq('club_id', resolvedClubId)
          .order('created_at', { ascending: false });
        setRegistrants((regData as Registrant[]) ?? []);
      } else {
        setRegistrants([]);
      }
    } catch (e: any) {
      setError(e.message ?? 'Erreur de chargement');
    } finally {
      setLoading(false);
    }
  }, [profile, supabase]);

  useEffect(() => {
    if (isAuthorized) fetchData();
  }, [isAuthorized, fetchData]);

  // ─── Derived stats ──────────────────────────────────────────────────────────

  const stats = useMemo(() => {
    const totalAthletes = athletes.length;
    const activeAthletes = athletes.filter(a => a.status === 'actif').length;
    const totalRegistrations = registrants.length;
    const validatedRegs = registrants.filter(r => r.reg_status === 'validé').length;
    const pendingRegs = registrants.filter(r => r.reg_status === 'soumis' || r.reg_status === 'brouillon').length;
    const totalFees = registrants.reduce((sum, r) => sum + (r.fee_amount ?? 0), 0);
    return { totalAthletes, activeAthletes, totalRegistrations, validatedRegs, pendingRegs, totalFees };
  }, [athletes, registrants]);

  // ─── Filtered lists ─────────────────────────────────────────────────────────

  const filteredAthletes = useMemo(() => {
    return athletes.filter(a => {
      const q = searchQuery.toLowerCase();
      const matchSearch = !q || a.name.toLowerCase().includes(q) || (a.license_no ?? '').toLowerCase().includes(q);
      const matchStatus = statusFilter === 'all' || a.status === statusFilter;
      return matchSearch && matchStatus;
    });
  }, [athletes, searchQuery, statusFilter]);

  const filteredRegistrants = useMemo(() => {
    return registrants.filter(r => {
      const q = searchQuery.toLowerCase();
      const matchSearch = !q || r.full_name.toLowerCase().includes(q) || (r.competition?.name ?? '').toLowerCase().includes(q);
      const matchStatus = statusFilter === 'all' || r.reg_status === statusFilter;
      return matchSearch && matchStatus;
    });
  }, [registrants, searchQuery, statusFilter]);

  // ─── Selection helpers ──────────────────────────────────────────────────────

  const toggleAthlete = (id: string) => {
    setSelectedAthletes(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  const toggleAll = () => {
    if (selectedAthletes.size === filteredAthletes.length) {
      setSelectedAthletes(new Set());
    } else {
      setSelectedAthletes(new Set(filteredAthletes.map(a => a.id)));
    }
  };

  const selectedAthleteObjects = athletes.filter(a => selectedAthletes.has(a.id));

  // ─── Update reg status ──────────────────────────────────────────────────────

  const updateRegStatus = async (regId: string, newStatus: string) => {
    const { error: updateErr } = await supabase
      .from('club_competition_registrants')
      .update({ reg_status: newStatus })
      .eq('id', regId);
    if (!updateErr) {
      setRegistrants(prev => prev.map(r => r.id === regId ? { ...r, reg_status: newStatus as Registrant['reg_status'] } : r));
      setSuccessMsg('Statut mis à jour');
      setTimeout(() => setSuccessMsg(null), 3000);
    }
  };

  // ─── Loading / Auth guard ───────────────────────────────────────────────────

  if (guardLoading || loading) {
    return (
      <div className="min-h-screen bg-slate-50">
        <TopBar />
        <div className="flex items-center justify-center min-h-[60vh]">
          <div className="flex flex-col items-center gap-3">
            <Loader2 size={32} className="animate-spin text-primary-500" />
            <p className="text-sm text-slate-500">Chargement des données du club…</p>
          </div>
        </div>
      </div>
    );
  }

  if (!isAuthorized) return null;

  // ─── Render ─────────────────────────────────────────────────────────────────

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">

        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <Building2 size={18} className="text-primary-500" />
              <span className="text-xs font-600 text-primary-600 uppercase tracking-wide">Espace Club Staff</span>
            </div>
            <h1 className="text-2xl font-800 text-navy-900">Gestion des Athlètes</h1>
            {clubName && <p className="text-sm text-slate-500 mt-0.5">{clubName}</p>}
          </div>
          <div className="flex items-center gap-2">
            {selectedAthletes.size > 0 && (
              <button
                onClick={() => setShowBulkModal(true)}
                className="flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-600 bg-primary-600 text-white hover:bg-primary-700 transition-colors shadow-sm"
              >
                <Trophy size={15} />
                Assigner ({selectedAthletes.size})
              </button>
            )}
            <button
              onClick={fetchData}
              className="flex items-center gap-2 px-3 py-2 rounded-xl text-sm font-500 text-slate-600 bg-white border border-slate-200 hover:bg-slate-50 transition-colors"
            >
              <RefreshCw size={14} />
              Actualiser
            </button>
          </div>
        </div>

        {/* Success message */}
        {successMsg && (
          <div className="flex items-center gap-2 px-4 py-3 rounded-xl bg-green-50 border border-green-200 text-green-700 text-sm font-500">
            <CheckCircle2 size={16} />{successMsg}
          </div>
        )}

        {/* Error */}
        {error && (
          <div className="flex items-center gap-2 px-4 py-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm">
            <AlertCircle size={16} />{error}
          </div>
        )}

        {/* KPI Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          {[
            { label: 'Athlètes total', value: stats.totalAthletes, icon: <Users size={16} />, color: 'text-blue-600 bg-blue-50' },
            { label: 'Actifs', value: stats.activeAthletes, icon: <TrendingUp size={16} />, color: 'text-green-600 bg-green-50' },
            { label: 'Inscriptions', value: stats.totalRegistrations, icon: <Trophy size={16} />, color: 'text-violet-600 bg-violet-50' },
            { label: 'Validées', value: stats.validatedRegs, icon: <Award size={16} />, color: 'text-emerald-600 bg-emerald-50' },
            { label: 'En attente', value: stats.pendingRegs, icon: <Clock size={16} />, color: 'text-amber-600 bg-amber-50' },
          ].map(kpi => (
            <div key={kpi.label} className="bg-white rounded-2xl border border-slate-100 p-4 shadow-sm">
              <div className={`inline-flex p-2 rounded-xl mb-2 ${kpi.color}`}>{kpi.icon}</div>
              <p className="text-2xl font-800 text-navy-900">{kpi.value}</p>
              <p className="text-xs text-slate-500 mt-0.5">{kpi.label}</p>
            </div>
          ))}
        </div>

        {/* Tabs */}
        <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
          <div className="flex border-b border-slate-100">
            {([
              { key: 'athletes', label: 'Athlètes', icon: <Users size={15} />, count: athletes.length },
              { key: 'registrations', label: 'Inscriptions', icon: <Trophy size={15} />, count: registrants.length },
              { key: 'payments', label: 'Paiements', icon: <CreditCard size={15} />, count: registrants.filter(r => r.fee_amount && r.fee_amount > 0).length },
            ] as { key: TabKey; label: string; icon: React.ReactNode; count: number }[]).map(tab => (
              <button
                key={tab.key}
                onClick={() => { setActiveTab(tab.key); setSearchQuery(''); setStatusFilter('all'); }}
                className={`flex items-center gap-2 px-5 py-3.5 text-sm font-600 border-b-2 transition-colors ${
                  activeTab === tab.key
                    ? 'border-primary-500 text-primary-600 bg-primary-50/50' :'border-transparent text-slate-500 hover:text-navy-700 hover:bg-slate-50'
                }`}
              >
                {tab.icon}{tab.label}
                <span className={`px-1.5 py-0.5 rounded-full text-xs font-700 ${activeTab === tab.key ? 'bg-primary-100 text-primary-700' : 'bg-slate-100 text-slate-500'}`}>
                  {tab.count}
                </span>
              </button>
            ))}
          </div>

          {/* Search & Filter bar */}
          <div className="flex flex-col sm:flex-row gap-3 p-4 border-b border-slate-50">
            <div className="relative flex-1">
              <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                placeholder={activeTab === 'athletes' ? 'Rechercher un athlète, licence…' : 'Rechercher une inscription, compétition…'}
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                className="w-full pl-9 pr-4 py-2.5 rounded-xl border border-slate-200 text-sm text-navy-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-primary-300 bg-slate-50"
              />
            </div>
            <div className="flex items-center gap-2">
              <Filter size={14} className="text-slate-400 shrink-0" />
              <select
                value={statusFilter}
                onChange={e => setStatusFilter(e.target.value)}
                className="px-3 py-2.5 rounded-xl border border-slate-200 text-sm text-navy-700 bg-white focus:outline-none focus:ring-2 focus:ring-primary-300"
              >
                <option value="all">Tous les statuts</option>
                {activeTab === 'athletes' ? (
                  <>
                    <option value="actif">Actif</option>
                    <option value="inactif">Inactif</option>
                    <option value="suspendu">Suspendu</option>
                  </>
                ) : (
                  <>
                    <option value="brouillon">Brouillon</option>
                    <option value="soumis">Soumis</option>
                    <option value="validé">Validé</option>
                    <option value="rejeté">Rejeté</option>
                    <option value="annulé">Annulé</option>
                  </>
                )}
              </select>
            </div>
          </div>

          {/* ── Athletes Tab ── */}
          {activeTab === 'athletes' && (
            <div>
              {filteredAthletes.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-16 text-slate-400">
                  <Users size={40} className="mb-3 opacity-30" />
                  <p className="text-sm font-500">Aucun athlète trouvé</p>
                  <p className="text-xs mt-1">Vérifiez le nom du club ou les filtres appliqués</p>
                </div>
              ) : (
                <>
                  {/* Select all bar */}
                  <div className="flex items-center gap-3 px-4 py-2.5 bg-slate-50 border-b border-slate-100">
                    <button onClick={toggleAll} className="flex items-center gap-2 text-xs font-600 text-slate-600 hover:text-navy-800 transition-colors">
                      {selectedAthletes.size === filteredAthletes.length && filteredAthletes.length > 0
                        ? <CheckSquare size={15} className="text-primary-500" />
                        : <Square size={15} />}
                      {selectedAthletes.size > 0 ? `${selectedAthletes.size} sélectionné(s)` : 'Tout sélectionner'}
                    </button>
                    {selectedAthletes.size > 0 && (
                      <button
                        onClick={() => setShowBulkModal(true)}
                        className="flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-600 bg-primary-600 text-white hover:bg-primary-700 transition-colors"
                      >
                        <Trophy size={12} />Assigner à une compétition
                      </button>
                    )}
                  </div>

                  {/* Athletes list */}
                  <div className="divide-y divide-slate-50">
                    {filteredAthletes.map(athlete => {
                      const isSelected = selectedAthletes.has(athlete.id);
                      const isExpanded = expandedAthlete === athlete.id;
                      const athleteRegs = registrants.filter(r => r.athlete_id === athlete.id);
                      const beltColor = BELT_COLORS[athlete.belt ?? ''] ?? 'bg-slate-100 text-slate-700 border border-slate-200';
                      const statusInfo = ATHLETE_STATUS[athlete.status ?? 'actif'] ?? ATHLETE_STATUS.actif;
                      const licenseInfo = LICENSE_STATUS[athlete.license_status ?? 'active'] ?? LICENSE_STATUS.active;

                      return (
                        <div key={athlete.id} className={`transition-colors ${isSelected ? 'bg-primary-50/40' : 'hover:bg-slate-50/60'}`}>
                          <div className="flex items-center gap-3 px-4 py-3.5">
                            {/* Checkbox */}
                            <button onClick={() => toggleAthlete(athlete.id)} className="shrink-0">
                              {isSelected
                                ? <CheckSquare size={18} className="text-primary-500" />
                                : <Square size={18} className="text-slate-300 hover:text-slate-500" />}
                            </button>

                            {/* Avatar */}
                            <div className="shrink-0 w-9 h-9 rounded-full bg-gradient-to-br from-primary-400 to-primary-600 flex items-center justify-center text-white text-sm font-700">
                              {athlete.name.charAt(0).toUpperCase()}
                            </div>

                            {/* Info */}
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="text-sm font-700 text-navy-900 truncate">{athlete.name}</span>
                                {athlete.belt && (
                                  <span className={`px-2 py-0.5 rounded-full text-xs font-600 border ${beltColor}`}>
                                    {athlete.belt}
                                  </span>
                                )}
                                <Badge label={statusInfo.label} color={statusInfo.color} />
                              </div>
                              <div className="flex items-center gap-3 mt-0.5 flex-wrap">
                                {athlete.license_no && (
                                  <span className="text-xs text-slate-500">Lic. {athlete.license_no}</span>
                                )}
                                {athlete.gender && (
                                  <span className="text-xs text-slate-400">{athlete.gender === 'H' ? 'Homme' : 'Femme'}</span>
                                )}
                                {athlete.age && (
                                  <span className="text-xs text-slate-400">{athlete.age} ans</span>
                                )}
                                {athlete.category && (
                                  <span className="text-xs text-slate-400">{athlete.category}</span>
                                )}
                              </div>
                            </div>

                            {/* Right side */}
                            <div className="shrink-0 flex items-center gap-3">
                              <div className="hidden sm:flex flex-col items-end gap-1">
                                <Badge label={licenseInfo.label} color={licenseInfo.color} />
                                {athleteRegs.length > 0 && (
                                  <span className="text-xs text-slate-500">{athleteRegs.length} inscription(s)</span>
                                )}
                              </div>
                              <button
                                onClick={() => setExpandedAthlete(isExpanded ? null : athlete.id)}
                                className="p-1.5 rounded-lg hover:bg-slate-200 transition-colors"
                              >
                                {isExpanded ? <ChevronUp size={16} className="text-slate-500" /> : <ChevronDown size={16} className="text-slate-500" />}
                              </button>
                            </div>
                          </div>

                          {/* Expanded detail */}
                          {isExpanded && (
                            <div className="px-4 pb-4 ml-10 space-y-3">
                              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-3 rounded-xl bg-slate-50 border border-slate-100">
                                {[
                                  { label: 'Email', value: athlete.email || '—' },
                                  { label: 'Téléphone', value: athlete.phone || '—' },
                                  { label: 'Poids', value: athlete.weight || '—' },
                                  { label: 'Expiry licence', value: fmtDate(athlete.license_expiry_date) },
                                ].map(item => (
                                  <div key={item.label}>
                                    <p className="text-xs text-slate-400 font-500">{item.label}</p>
                                    <p className="text-sm text-navy-800 font-600 truncate">{item.value}</p>
                                  </div>
                                ))}
                              </div>
                              {athleteRegs.length > 0 && (
                                <div>
                                  <p className="text-xs font-600 text-slate-500 uppercase tracking-wide mb-2">Inscriptions compétitions</p>
                                  <div className="space-y-1.5">
                                    {athleteRegs.map(reg => {
                                      const regInfo = REG_STATUS[reg.reg_status] ?? REG_STATUS.brouillon;
                                      return (
                                        <div key={reg.id} className="flex items-center justify-between px-3 py-2 rounded-lg bg-white border border-slate-100">
                                          <div>
                                            <p className="text-xs font-600 text-navy-800">{reg.competition?.name ?? '—'}</p>
                                            <p className="text-xs text-slate-400">{fmtDate(reg.competition?.date_start)} {reg.category_name ? `· ${reg.category_name}` : ''}</p>
                                          </div>
                                          <div className="flex items-center gap-2">
                                            {reg.fee_amount ? <span className="text-xs font-600 text-slate-600">{fmtAmount(reg.fee_amount)}</span> : null}
                                            <Badge label={regInfo.label} color={regInfo.color} icon={regInfo.icon} />
                                          </div>
                                        </div>
                                      );
                                    })}
                                  </div>
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </>
              )}
            </div>
          )}

          {/* ── Registrations Tab ── */}
          {activeTab === 'registrations' && (
            <div>
              {filteredRegistrants.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-16 text-slate-400">
                  <Trophy size={40} className="mb-3 opacity-30" />
                  <p className="text-sm font-500">Aucune inscription trouvée</p>
                </div>
              ) : (
                <div className="divide-y divide-slate-50">
                  {filteredRegistrants.map(reg => {
                    const regInfo = REG_STATUS[reg.reg_status] ?? REG_STATUS.brouillon;
                    return (
                      <div key={reg.id} className="flex items-start gap-4 px-4 py-4 hover:bg-slate-50/60 transition-colors">
                        {/* Athlete avatar */}
                        <div className="shrink-0 w-9 h-9 rounded-full bg-gradient-to-br from-violet-400 to-violet-600 flex items-center justify-center text-white text-sm font-700 mt-0.5">
                          {reg.full_name.charAt(0).toUpperCase()}
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-sm font-700 text-navy-900">{reg.full_name}</span>
                            {reg.license_no && <span className="text-xs text-slate-400">Lic. {reg.license_no}</span>}
                          </div>
                          <div className="flex items-center gap-2 mt-1 flex-wrap">
                            <div className="flex items-center gap-1 text-xs text-slate-500">
                              <Trophy size={11} />
                              <span className="font-500">{reg.competition?.name ?? '—'}</span>
                            </div>
                            {reg.competition?.date_start && (
                              <div className="flex items-center gap-1 text-xs text-slate-400">
                                <Calendar size={11} />
                                {fmtDate(reg.competition.date_start)}
                              </div>
                            )}
                            {reg.competition?.city && (
                              <div className="flex items-center gap-1 text-xs text-slate-400">
                                <MapPin size={11} />
                                {reg.competition.city}
                              </div>
                            )}
                          </div>
                          {(reg.category_name || reg.age_group || reg.belt_grade) && (
                            <div className="flex items-center gap-2 mt-1 flex-wrap">
                              {reg.category_name && <span className="text-xs text-slate-500 bg-slate-100 px-2 py-0.5 rounded-full">{reg.category_name}</span>}
                              {reg.age_group && <span className="text-xs text-slate-500 bg-slate-100 px-2 py-0.5 rounded-full">{reg.age_group}</span>}
                              {reg.belt_grade && <span className="text-xs text-slate-500 bg-slate-100 px-2 py-0.5 rounded-full">{reg.belt_grade}</span>}
                            </div>
                          )}
                        </div>
                        <div className="shrink-0 flex flex-col items-end gap-2">
                          <Badge label={regInfo.label} color={regInfo.color} icon={regInfo.icon} />
                          {reg.fee_amount ? (
                            <span className="text-xs font-700 text-slate-700">{fmtAmount(reg.fee_amount)}</span>
                          ) : null}
                          {/* Quick status change */}
                          <select
                            value={reg.reg_status}
                            onChange={e => updateRegStatus(reg.id, e.target.value)}
                            className="text-xs px-2 py-1 rounded-lg border border-slate-200 text-slate-600 bg-white focus:outline-none focus:ring-1 focus:ring-primary-300"
                          >
                            <option value="brouillon">Brouillon</option>
                            <option value="soumis">Soumis</option>
                            <option value="validé">Validé</option>
                            <option value="rejeté">Rejeté</option>
                            <option value="annulé">Annulé</option>
                          </select>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* ── Payments Tab ── */}
          {activeTab === 'payments' && (
            <div>
              {/* Payment summary */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 p-4 border-b border-slate-100">
                {[
                  {
                    label: 'Total frais',
                    value: fmtAmount(registrants.reduce((s, r) => s + (r.fee_amount ?? 0), 0)),
                    color: 'text-navy-900',
                    bg: 'bg-slate-50',
                  },
                  {
                    label: 'Inscriptions avec frais',
                    value: registrants.filter(r => r.fee_amount && r.fee_amount > 0).length.toString(),
                    color: 'text-blue-700',
                    bg: 'bg-blue-50',
                  },
                  {
                    label: 'Inscriptions validées',
                    value: registrants.filter(r => r.reg_status === 'validé').length.toString(),
                    color: 'text-green-700',
                    bg: 'bg-green-50',
                  },
                ].map(item => (
                  <div key={item.label} className={`${item.bg} rounded-xl p-4`}>
                    <p className="text-xs text-slate-500 font-500">{item.label}</p>
                    <p className={`text-xl font-800 mt-1 ${item.color}`}>{item.value}</p>
                  </div>
                ))}
              </div>

              {/* Payment rows */}
              {registrants.filter(r => r.fee_amount && r.fee_amount > 0).length === 0 ? (
                <div className="flex flex-col items-center justify-center py-16 text-slate-400">
                  <CreditCard size={40} className="mb-3 opacity-30" />
                  <p className="text-sm font-500">Aucun frais enregistré</p>
                </div>
              ) : (
                <div className="divide-y divide-slate-50">
                  {registrants
                    .filter(r => r.fee_amount && r.fee_amount > 0)
                    .map(reg => {
                      const regInfo = REG_STATUS[reg.reg_status] ?? REG_STATUS.brouillon;
                      return (
                        <div key={reg.id} className="flex items-center gap-4 px-4 py-3.5 hover:bg-slate-50/60 transition-colors">
                          <div className="shrink-0 w-8 h-8 rounded-full bg-gradient-to-br from-emerald-400 to-emerald-600 flex items-center justify-center text-white text-xs font-700">
                            {reg.full_name.charAt(0).toUpperCase()}
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="text-sm font-700 text-navy-900 truncate">{reg.full_name}</p>
                            <p className="text-xs text-slate-500 truncate">{reg.competition?.name ?? '—'} · {fmtDate(reg.competition?.date_start)}</p>
                          </div>
                          <div className="shrink-0 flex items-center gap-3">
                            <span className="text-sm font-800 text-navy-900">{fmtAmount(reg.fee_amount)}</span>
                            <Badge label={regInfo.label} color={regInfo.color} icon={regInfo.icon} />
                          </div>
                        </div>
                      );
                    })}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer note */}
        <p className="text-xs text-slate-400 text-center pb-4">
          Données en temps réel · Club: {clubName || '—'} · {athletes.length} athlète(s) enregistré(s)
        </p>
      </div>

      {/* Bulk Assign Modal */}
      {showBulkModal && (
        <BulkAssignModal
          selectedAthletes={selectedAthleteObjects}
          competitions={competitions}
          clubId={clubId}
          onClose={() => setShowBulkModal(false)}
          onSuccess={() => {
            setSelectedAthletes(new Set());
            setSuccessMsg(`${selectedAthletes.size} athlète(s) assigné(s) avec succès`);
            fetchData();
          }}
        />
      )}
    </div>
  );
}
