'use client';
import React, { useEffect, useState, useCallback } from 'react';
import { formatCurrencyXOF } from '@/lib/countryProfile';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useClubGuard } from '@/hooks/useClubGuard';
import type { FederationRole } from '@/contexts/AuthContext';
import { Users, Trophy, CreditCard, ClipboardList, Loader2, RefreshCw, CheckCircle2, AlertCircle, XCircle, Clock, Shield, ChevronDown, ChevronUp, Search, Filter, Building2, Scale, User, Calendar, MapPin, Info, UserCheck, AlertTriangle,  } from 'lucide-react';

// ─── Types ────────────────────────────────────────────────────────────────────

interface AthleteRosterEntry {
  id: string;
  name: string;
  license_no: string | null;
  belt: string | null;
  gender: string | null;
  weight_category?: string | null;
  age_category?: string | null;
  club: string | null;
  // derived from registrations
  registrationCount: number;
  approvedCount: number;
  pendingPayments: number;
  totalDue: number;
  totalPaid: number;
}

interface ClubRegistration {
  id: string;
  competition_id: string;
  athlete_id: string | null;
  athlete_name: string;
  athlete_license: string | null;
  weight_category: string | null;
  age_category: string | null;
  belt_grade: string | null;
  registration_status: 'pending' | 'approved' | 'rejected' | 'waitlisted';
  payment_status: 'en_attente' | 'payé' | 'exonéré';
  created_at: string;
  competitions?: { name: string; date_start: string | null; date_end: string | null; location: string | null; city: string | null; status: string | null } | null;
}

interface CompetitionEntry {
  id: string;
  competition_id: string;
  competition_name: string;
  date_start: string | null;
  date_end: string | null;
  location: string | null;
  city: string | null;
  status: string | null;
  athleteCount: number;
  approvedCount: number;
  pendingCount: number;
  rejectedCount: number;
  totalDue: number;
  totalPaid: number;
  paymentPending: number;
}

interface PaymentSummary {
  id: string;
  label: string;
  amount_due: number;
  amount_paid: number;
  payment_status: 'en_attente' | 'payé' | 'exonéré' | 'annulé';
  due_date: string | null;
  paid_date: string | null;
  payment_method: string | null;
  receipt_number: string | null;
  fee_type: string;
  athlete_name?: string | null;
}

type TabKey = 'roster' | 'registrations' | 'entries' | 'payments';

// ─── Helpers ──────────────────────────────────────────────────────────────────

function fmtDate(d: string | null | undefined): string {
  if (!d) return '—';
  try { return new Date(d).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' }); }
  catch { return d; }
}

function fmtAmount(n: number): string {
  return formatCurrencyXOF(n);
}

const REG_STATUS: Record<string, { label: string; color: string; icon: React.ReactNode }> = {
  pending:    { label: 'En attente',       color: 'text-amber-700 bg-amber-50 border-amber-200',    icon: <Clock size={11} /> },
  approved:   { label: 'Approuvée',        color: 'text-green-700 bg-green-50 border-green-200',    icon: <CheckCircle2 size={11} /> },
  rejected:   { label: 'Rejetée',          color: 'text-red-700 bg-red-50 border-red-200',          icon: <XCircle size={11} /> },
  waitlisted: { label: "Liste d'attente",  color: 'text-blue-700 bg-blue-50 border-blue-200',       icon: <Info size={11} /> },
};

const PAY_STATUS: Record<string, { label: string; color: string; icon: React.ReactNode }> = {
  en_attente: { label: 'En attente', color: 'text-amber-700 bg-amber-50 border-amber-200',    icon: <AlertCircle size={11} /> },
  'payé':     { label: 'Payé',       color: 'text-green-700 bg-green-50 border-green-200',    icon: <CheckCircle2 size={11} /> },
  exonéré:    { label: 'Exonéré',    color: 'text-violet-700 bg-violet-50 border-violet-200', icon: <Shield size={11} /> },
  annulé:     { label: 'Annulé',     color: 'text-slate-600 bg-slate-50 border-slate-200',    icon: <XCircle size={11} /> },
};

const COMP_STATUS: Record<string, { label: string; color: string }> = {
  draft:       { label: 'Brouillon',   color: 'text-slate-600 bg-slate-50 border-slate-200' },
  published:   { label: 'Publiée',     color: 'text-blue-700 bg-blue-50 border-blue-200' },
  open:        { label: 'Ouverte',     color: 'text-green-700 bg-green-50 border-green-200' },
  in_progress: { label: 'En cours',   color: 'text-orange-700 bg-orange-50 border-orange-200' },
  completed:   { label: 'Terminée',   color: 'text-slate-700 bg-slate-100 border-slate-300' },
  cancelled:   { label: 'Annulée',    color: 'text-red-700 bg-red-50 border-red-200' },
};

function Badge({ label, color, icon }: { label: string; color: string; icon?: React.ReactNode }) {
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold border ${color}`}>
      {icon}{label}
    </span>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

const CLUB_ONLY: FederationRole[] = ['club', 'coach', 'federation', 'ligue'];

export default function ClubCompetitionHubPage() {
  const { isAuthorized, isLoading: guardLoading } = useClubGuard(CLUB_ONLY);
  const { profile } = useAuth();
  const supabase = createClient();

  const [clubName, setClubName] = useState<string>('');
  const [roster, setRoster] = useState<AthleteRosterEntry[]>([]);
  const [registrations, setRegistrations] = useState<ClubRegistration[]>([]);
  const [entries, setEntries] = useState<CompetitionEntry[]>([]);
  const [payments, setPayments] = useState<PaymentSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<TabKey>('roster');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [expandedAthlete, setExpandedAthlete] = useState<string | null>(null);

  const fetchData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      // Determine club name from profile
      const clubId = profile?.clubId;
      if (!clubId) {
        setError('Aucun club n’est associé à ce compte.');
        return;
      }
      const { data: clubData } = await supabase
        .from('clubs')
        .select('id, name')
        .eq('id', clubId)
        .maybeSingle();
      const resolvedClub = clubData?.name ?? '';
      setClubName(resolvedClub);

      if (!resolvedClub) {
        setError('Le club associé à ce compte est introuvable.');
        return;
      }

      // Fetch athletes belonging to this club
      const { data: athletesData } = await supabase
        .from('athletes')
        .select('id,name,license_no,belt,gender,club')
        .ilike('club', `%${resolvedClub}%`)
        .order('name', { ascending: true });

      const athletes = (athletesData ?? []) as { id: string; name: string; license_no: string | null; belt: string | null; gender: string | null; club: string | null }[];

      // Fetch all kyorugi registrations for these athletes
      let allRegs: ClubRegistration[] = [];
      if (athletes.length > 0) {
        const athleteIds = athletes.map((a) => a.id);
        const { data: regsData } = await supabase
          .from('kyorugi_registrations')
          .select('id,competition_id,athlete_id,athlete_name,athlete_license,weight_category,age_category,belt_grade,registration_status,payment_status,created_at,competitions(name,date_start,date_end,location,city,status)')
          .in('athlete_id', athleteIds)
          .order('created_at', { ascending: false });
        allRegs = (regsData as unknown as ClubRegistration[]) ?? [];
      }
      setRegistrations(allRegs);

      // Build roster with aggregated stats
      const rosterEntries: AthleteRosterEntry[] = athletes.map((a) => {
        const athleteRegs = allRegs.filter((r) => r.athlete_id === a.id);
        const approvedCount = athleteRegs.filter((r) => r.registration_status === 'approved').length;
        const pendingPayments = athleteRegs.filter((r) => r.payment_status === 'en_attente').length;
        return {
          ...a,
          registrationCount: athleteRegs.length,
          approvedCount,
          pendingPayments,
          totalDue: 0,
          totalPaid: 0,
        };
      });
      setRoster(rosterEntries);

      // Build competition entries summary
      const compMap = new Map<string, CompetitionEntry>();
      allRegs.forEach((r) => {
        if (!r.competitions) return;
        const existing = compMap.get(r.competition_id);
        const isApproved = r.registration_status === 'approved';
        const isPending = r.registration_status === 'pending';
        const isRejected = r.registration_status === 'rejected';
        const isPaid = r.payment_status === 'payé' || r.payment_status === 'exonéré';
        if (existing) {
          existing.athleteCount += 1;
          if (isApproved) existing.approvedCount += 1;
          if (isPending) existing.pendingCount += 1;
          if (isRejected) existing.rejectedCount += 1;
          if (!isPaid) existing.paymentPending += 1;
        } else {
          compMap.set(r.competition_id, {
            id: r.competition_id,
            competition_id: r.competition_id,
            competition_name: r.competitions.name,
            date_start: r.competitions.date_start,
            date_end: r.competitions.date_end,
            location: r.competitions.location,
            city: r.competitions.city,
            status: r.competitions.status,
            athleteCount: 1,
            approvedCount: isApproved ? 1 : 0,
            pendingCount: isPending ? 1 : 0,
            rejectedCount: isRejected ? 1 : 0,
            totalDue: 0,
            totalPaid: 0,
            paymentPending: !isPaid ? 1 : 0,
          });
        }
      });
      setEntries(Array.from(compMap.values()));

      // Fetch participation fees for club athletes
      if (athletes.length > 0) {
        const athleteIds = athletes.map((a) => a.id);
        const { data: feesData } = await supabase
          .from('participation_fees')
          .select('id,label,amount_due,amount_paid,payment_status,due_date,paid_date,payment_method,receipt_number,fee_type,athlete_id')
          .in('athlete_id', athleteIds)
          .order('created_at', { ascending: false });

        const feesWithNames = ((feesData ?? []) as (PaymentSummary & { athlete_id: string })[]).map((f) => {
          const athlete = athletes.find((a) => a.id === f.athlete_id);
          return { ...f, athlete_name: athlete?.name ?? null };
        });
        setPayments(feesWithNames);
      }
    } catch (err: any) {
      setError(err?.message ?? 'Erreur lors du chargement des données');
    } finally {
      setLoading(false);
    }
  }, [profile]);

  useEffect(() => {
    if (!guardLoading && isAuthorized) fetchData();
  }, [guardLoading, isAuthorized, fetchData]);

  if (guardLoading || loading) {
    return (
      <div className="min-h-screen bg-navy-50 flex flex-col">
        <TopBar />
        <div className="flex-1 flex items-center justify-center">
          <div className="flex flex-col items-center gap-3 text-navy-400">
            <Loader2 className="w-8 h-8 animate-spin text-primary-500" />
            <span className="text-sm font-medium">Chargement de l'espace club…</span>
          </div>
        </div>
      </div>
    );
  }

  if (!isAuthorized) return null;

  // ─── KPIs ─────────────────────────────────────────────────────────────────
  const totalAthletes = roster.length;
  const totalRegs = registrations.length;
  const approvedRegs = registrations.filter((r) => r.registration_status === 'approved').length;
  const pendingPaymentsCount = payments.filter((p) => p.payment_status === 'en_attente').length;
  const totalAmountDue = payments.reduce((s, p) => s + (p.amount_due - p.amount_paid), 0);
  const totalCompetitions = entries.length;

  // ─── Filtered data ────────────────────────────────────────────────────────
  const filteredRoster = roster.filter((a) =>
    !searchQuery || a.name.toLowerCase().includes(searchQuery.toLowerCase()) || (a.license_no ?? '').toLowerCase().includes(searchQuery.toLowerCase())
  );

  const filteredRegs = registrations.filter((r) => {
    const matchSearch = !searchQuery || r.athlete_name.toLowerCase().includes(searchQuery.toLowerCase());
    const matchStatus = statusFilter === 'all' || r.registration_status === statusFilter;
    return matchSearch && matchStatus;
  });

  const filteredPayments = payments.filter((p) => {
    const matchSearch = !searchQuery || (p.athlete_name ?? '').toLowerCase().includes(searchQuery.toLowerCase()) || p.label.toLowerCase().includes(searchQuery.toLowerCase());
    const matchStatus = statusFilter === 'all' || p.payment_status === statusFilter;
    return matchSearch && matchStatus;
  });

  const tabs: { key: TabKey; label: string; icon: React.ReactNode; count: number }[] = [
    { key: 'roster',         label: 'Effectif',     icon: <Users size={15} />,       count: totalAthletes },
    { key: 'registrations',  label: 'Inscriptions', icon: <ClipboardList size={15} />, count: totalRegs },
    { key: 'entries',        label: 'Compétitions', icon: <Trophy size={15} />,       count: totalCompetitions },
    { key: 'payments',       label: 'Paiements',    icon: <CreditCard size={15} />,   count: payments.length },
  ];

  return (
    <div className="min-h-screen bg-navy-50 flex flex-col">
      <TopBar />
      <div className="flex-1 max-w-6xl mx-auto w-full px-4 py-6 space-y-6">

        {/* ── Header ── */}
        <div className="flex items-start justify-between gap-4 flex-wrap">
          <div>
            <h1 className="text-2xl font-bold text-navy-900 flex items-center gap-2">
              <Building2 className="w-6 h-6 text-primary-600" />
              Espace Club — Compétitions
            </h1>
            {clubName && (
              <p className="text-sm text-navy-500 mt-1">
                Club : <span className="font-semibold text-navy-700">{clubName}</span>
              </p>
            )}
          </div>
          <button
            onClick={fetchData}
            className="flex items-center gap-2 px-3 py-2 text-sm font-medium text-navy-600 bg-white border border-navy-200 rounded-lg hover:bg-navy-50 transition-colors"
          >
            <RefreshCw size={14} />
            Actualiser
          </button>
        </div>

        {error && (
          <div className="flex items-center gap-2 px-4 py-3 bg-red-50 border border-red-200 rounded-lg text-red-700 text-sm">
            <AlertTriangle size={16} />
            {error}
          </div>
        )}

        {/* ── KPI Strip ── */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {[
            { label: 'Athlètes', value: totalAthletes, icon: <Users size={18} />, color: 'text-blue-600 bg-blue-50 border-blue-100' },
            { label: 'Inscriptions', value: `${approvedRegs}/${totalRegs}`, icon: <ClipboardList size={18} />, color: 'text-green-600 bg-green-50 border-green-100' },
            { label: 'Compétitions', value: totalCompetitions, icon: <Trophy size={18} />, color: 'text-orange-600 bg-orange-50 border-orange-100' },
            { label: 'Paiements en attente', value: pendingPaymentsCount, icon: <AlertCircle size={18} />, color: pendingPaymentsCount > 0 ? 'text-red-600 bg-red-50 border-red-100' : 'text-slate-500 bg-slate-50 border-slate-100' },
          ].map((kpi) => (
            <div key={kpi.label} className={`flex items-center gap-3 p-3 rounded-xl border ${kpi.color}`}>
              <div className="shrink-0">{kpi.icon}</div>
              <div>
                <div className="text-lg font-bold leading-tight">{kpi.value}</div>
                <div className="text-xs opacity-75">{kpi.label}</div>
              </div>
            </div>
          ))}
        </div>

        {/* ── Tabs ── */}
        <div className="bg-white rounded-2xl border border-navy-100 shadow-sm overflow-hidden">
          <div className="flex border-b border-navy-100 overflow-x-auto">
            {tabs.map((tab) => (
              <button
                key={tab.key}
                onClick={() => { setActiveTab(tab.key); setSearchQuery(''); setStatusFilter('all'); }}
                className={`flex items-center gap-2 px-5 py-3.5 text-sm font-medium whitespace-nowrap transition-colors border-b-2 ${
                  activeTab === tab.key
                    ? 'border-primary-500 text-primary-700 bg-primary-50' :'border-transparent text-navy-500 hover:text-navy-700 hover:bg-navy-50'
                }`}
              >
                {tab.icon}
                {tab.label}
                <span className={`text-xs px-1.5 py-0.5 rounded-full font-semibold ${
                  activeTab === tab.key ? 'bg-primary-100 text-primary-700' : 'bg-navy-100 text-navy-500'
                }`}>
                  {tab.count}
                </span>
              </button>
            ))}
          </div>

          {/* ── Search / Filter bar ── */}
          {(activeTab === 'roster' || activeTab === 'registrations' || activeTab === 'payments') && (
            <div className="flex flex-wrap gap-3 px-5 py-3 border-b border-navy-50 bg-navy-50/40">
              <div className="relative flex-1 min-w-[180px]">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
                <input
                  type="text"
                  placeholder="Rechercher un athlète…"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full pl-8 pr-3 py-2 text-sm bg-white border border-navy-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-300"
                />
              </div>
              {(activeTab === 'registrations' || activeTab === 'payments') && (
                <div className="relative">
                  <Filter size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
                  <select
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value)}
                    className="pl-8 pr-8 py-2 text-sm bg-white border border-navy-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-300 appearance-none"
                  >
                    <option value="all">Tous les statuts</option>
                    {activeTab === 'registrations' ? (
                      <>
                        <option value="pending">En attente</option>
                        <option value="approved">Approuvées</option>
                        <option value="rejected">Rejetées</option>
                        <option value="waitlisted">Liste d'attente</option>
                      </>
                    ) : (
                      <>
                        <option value="en_attente">En attente</option>
                        <option value="payé">Payé</option>
                        <option value="exonéré">Exonéré</option>
                        <option value="annulé">Annulé</option>
                      </>
                    )}
                  </select>
                </div>
              )}
            </div>
          )}

          <div className="p-5">

            {/* ══ ROSTER TAB ══ */}
            {activeTab === 'roster' && (
              <div className="space-y-3">
                {filteredRoster.length === 0 ? (
                  <EmptyState icon={<Users size={32} />} message="Aucun athlète trouvé dans ce club." />
                ) : (
                  filteredRoster.map((athlete) => (
                    <div key={athlete.id} className="border border-navy-100 rounded-xl overflow-hidden">
                      <button
                        className="w-full flex items-center justify-between gap-3 px-4 py-3 hover:bg-navy-50 transition-colors text-left"
                        onClick={() => setExpandedAthlete(expandedAthlete === athlete.id ? null : athlete.id)}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-9 h-9 rounded-full bg-primary-100 flex items-center justify-center shrink-0">
                            <User size={16} className="text-primary-600" />
                          </div>
                          <div className="min-w-0">
                            <div className="font-semibold text-navy-800 text-sm truncate">{athlete.name}</div>
                            <div className="text-xs text-navy-400 flex items-center gap-2 flex-wrap">
                              {athlete.license_no && <span>Lic. {athlete.license_no}</span>}
                              {athlete.belt && <span className="capitalize">{athlete.belt}</span>}
                              {athlete.gender && <span className="capitalize">{athlete.gender}</span>}
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-3 shrink-0">
                          <div className="hidden sm:flex items-center gap-2 text-xs">
                            <span className="px-2 py-0.5 bg-blue-50 text-blue-700 rounded-full border border-blue-100 font-medium">
                              {athlete.registrationCount} inscription{athlete.registrationCount !== 1 ? 's' : ''}
                            </span>
                            {athlete.approvedCount > 0 && (
                              <span className="px-2 py-0.5 bg-green-50 text-green-700 rounded-full border border-green-100 font-medium">
                                {athlete.approvedCount} approuvée{athlete.approvedCount !== 1 ? 's' : ''}
                              </span>
                            )}
                            {athlete.pendingPayments > 0 && (
                              <span className="px-2 py-0.5 bg-amber-50 text-amber-700 rounded-full border border-amber-100 font-medium">
                                {athlete.pendingPayments} paiement{athlete.pendingPayments !== 1 ? 's' : ''} en attente
                              </span>
                            )}
                          </div>
                          {expandedAthlete === athlete.id ? <ChevronUp size={16} className="text-navy-400" /> : <ChevronDown size={16} className="text-navy-400" />}
                        </div>
                      </button>

                      {expandedAthlete === athlete.id && (
                        <div className="border-t border-navy-100 bg-navy-50/30 px-4 py-3">
                          {(() => {
                            const athleteRegs = registrations.filter((r) => r.athlete_id === athlete.id);
                            if (athleteRegs.length === 0) {
                              return <p className="text-xs text-navy-400 italic">Aucune inscription pour cet athlète.</p>;
                            }
                            return (
                              <div className="space-y-2">
                                {athleteRegs.map((reg) => (
                                  <div key={reg.id} className="flex flex-wrap items-center justify-between gap-2 bg-white rounded-lg px-3 py-2 border border-navy-100 text-xs">
                                    <div>
                                      <div className="font-semibold text-navy-700">{reg.competitions?.name ?? 'Compétition inconnue'}</div>
                                      <div className="text-navy-400 mt-0.5 flex items-center gap-2 flex-wrap">
                                        {reg.weight_category && <span><Scale size={10} className="inline mr-0.5" />{reg.weight_category}</span>}
                                        {reg.age_category && <span>{reg.age_category}</span>}
                                        {reg.competitions?.date_start && <span><Calendar size={10} className="inline mr-0.5" />{fmtDate(reg.competitions.date_start)}</span>}
                                      </div>
                                    </div>
                                    <div className="flex items-center gap-2">
                                      <Badge {...(REG_STATUS[reg.registration_status] ?? { label: reg.registration_status, color: 'text-slate-600 bg-slate-50 border-slate-200' })} />
                                      <Badge {...(PAY_STATUS[reg.payment_status] ?? { label: reg.payment_status, color: 'text-slate-600 bg-slate-50 border-slate-200' })} />
                                    </div>
                                  </div>
                                ))}
                              </div>
                            );
                          })()}
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>
            )}

            {/* ══ REGISTRATIONS TAB ══ */}
            {activeTab === 'registrations' && (
              <div className="space-y-2">
                {filteredRegs.length === 0 ? (
                  <EmptyState icon={<ClipboardList size={32} />} message="Aucune inscription trouvée." />
                ) : (
                  filteredRegs.map((reg) => (
                    <div key={reg.id} className="flex flex-wrap items-center justify-between gap-3 bg-navy-50/40 border border-navy-100 rounded-xl px-4 py-3">
                      <div className="min-w-0">
                        <div className="font-semibold text-navy-800 text-sm">{reg.athlete_name}</div>
                        <div className="text-xs text-navy-500 mt-0.5 flex items-center gap-2 flex-wrap">
                          <span className="font-medium text-navy-700">{reg.competitions?.name ?? '—'}</span>
                          {reg.weight_category && <span><Scale size={10} className="inline mr-0.5" />{reg.weight_category}</span>}
                          {reg.age_category && <span>{reg.age_category}</span>}
                          {reg.competitions?.date_start && <span><Calendar size={10} className="inline mr-0.5" />{fmtDate(reg.competitions.date_start)}</span>}
                          {reg.competitions?.city && <span><MapPin size={10} className="inline mr-0.5" />{reg.competitions.city}</span>}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <Badge {...(REG_STATUS[reg.registration_status] ?? { label: reg.registration_status, color: 'text-slate-600 bg-slate-50 border-slate-200' })} />
                        <Badge {...(PAY_STATUS[reg.payment_status] ?? { label: reg.payment_status, color: 'text-slate-600 bg-slate-50 border-slate-200' })} />
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}

            {/* ══ COMPETITION ENTRIES TAB ══ */}
            {activeTab === 'entries' && (
              <div className="space-y-4">
                {entries.length === 0 ? (
                  <EmptyState icon={<Trophy size={32} />} message="Aucune compétition avec des inscriptions de club." />
                ) : (
                  entries.map((entry) => {
                    const statusCfg = COMP_STATUS[entry.status ?? ''] ?? { label: entry.status ?? '—', color: 'text-slate-600 bg-slate-50 border-slate-200' };
                    return (
                      <div key={entry.id} className="border border-navy-100 rounded-xl overflow-hidden">
                        <div className="px-4 py-3 bg-white">
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div>
                              <div className="font-bold text-navy-800">{entry.competition_name}</div>
                              <div className="text-xs text-navy-400 mt-0.5 flex items-center gap-3 flex-wrap">
                                {entry.date_start && <span><Calendar size={10} className="inline mr-0.5" />{fmtDate(entry.date_start)}{entry.date_end ? ` → ${fmtDate(entry.date_end)}` : ''}</span>}
                                {(entry.city || entry.location) && <span><MapPin size={10} className="inline mr-0.5" />{entry.city ?? entry.location}</span>}
                              </div>
                            </div>
                            <Badge label={statusCfg.label} color={statusCfg.color} />
                          </div>
                        </div>
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-px bg-navy-100">
                          {[
                            { label: 'Athlètes inscrits', value: entry.athleteCount, icon: <Users size={14} />, color: 'text-blue-600' },
                            { label: 'Approuvés', value: entry.approvedCount, icon: <UserCheck size={14} />, color: 'text-green-600' },
                            { label: 'En attente', value: entry.pendingCount, icon: <Clock size={14} />, color: 'text-amber-600' },
                            { label: 'Paiements dus', value: entry.paymentPending, icon: <AlertCircle size={14} />, color: entry.paymentPending > 0 ? 'text-red-600' : 'text-slate-400' },
                          ].map((stat) => (
                            <div key={stat.label} className="bg-navy-50/60 px-3 py-2.5 flex items-center gap-2">
                              <span className={stat.color}>{stat.icon}</span>
                              <div>
                                <div className={`text-base font-bold ${stat.color}`}>{stat.value}</div>
                                <div className="text-xs text-navy-400">{stat.label}</div>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            )}

            {/* ══ PAYMENTS TAB ══ */}
            {activeTab === 'payments' && (
              <div className="space-y-3">
                {/* Summary bar */}
                {payments.length > 0 && (
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 mb-4">
                    {[
                      { label: 'Total dû', value: fmtAmount(payments.reduce((s, p) => s + p.amount_due, 0)), color: 'text-navy-700' },
                      { label: 'Total payé', value: fmtAmount(payments.reduce((s, p) => s + p.amount_paid, 0)), color: 'text-green-700' },
                      { label: 'Solde restant', value: fmtAmount(totalAmountDue), color: totalAmountDue > 0 ? 'text-red-700' : 'text-green-700' },
                    ].map((s) => (
                      <div key={s.label} className="bg-navy-50 border border-navy-100 rounded-xl px-4 py-3">
                        <div className={`text-base font-bold ${s.color}`}>{s.value}</div>
                        <div className="text-xs text-navy-400">{s.label}</div>
                      </div>
                    ))}
                  </div>
                )}

                {filteredPayments.length === 0 ? (
                  <EmptyState icon={<CreditCard size={32} />} message="Aucun paiement trouvé." />
                ) : (
                  filteredPayments.map((fee) => (
                    <div key={fee.id} className="flex flex-wrap items-center justify-between gap-3 bg-white border border-navy-100 rounded-xl px-4 py-3">
                      <div className="min-w-0">
                        <div className="font-semibold text-navy-800 text-sm">{fee.label}</div>
                        <div className="text-xs text-navy-400 mt-0.5 flex items-center gap-2 flex-wrap">
                          {fee.athlete_name && <span><User size={10} className="inline mr-0.5" />{fee.athlete_name}</span>}
                          {fee.due_date && <span>Échéance : {fmtDate(fee.due_date)}</span>}
                          {fee.receipt_number && <span>Reçu #{fee.receipt_number}</span>}
                          {fee.payment_method && <span className="capitalize">{fee.payment_method}</span>}
                        </div>
                      </div>
                      <div className="flex items-center gap-3 shrink-0">
                        <div className="text-right">
                          <div className="text-sm font-bold text-navy-800">{fmtAmount(fee.amount_due)}</div>
                          {fee.amount_paid > 0 && (
                            <div className="text-xs text-green-600">Payé : {fmtAmount(fee.amount_paid)}</div>
                          )}
                        </div>
                        <Badge {...(PAY_STATUS[fee.payment_status] ?? { label: fee.payment_status, color: 'text-slate-600 bg-slate-50 border-slate-200' })} />
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}

          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Empty State ──────────────────────────────────────────────────────────────

function EmptyState({ icon, message }: { icon: React.ReactNode; message: string }) {
  return (
    <div className="flex flex-col items-center gap-3 py-12 text-navy-300">
      {icon}
      <p className="text-sm text-navy-400">{message}</p>
    </div>
  );
}
