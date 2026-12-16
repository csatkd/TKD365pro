'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import Link from '@/lib/next-compat/link';
import {
  Trophy, Users, CreditCard, FileText, CheckCircle2, Clock, AlertCircle,
  XCircle, Send, RefreshCw, ChevronRight, TrendingUp, BarChart2,
  UserCheck, Award, Shield, ArrowUpRight, Calendar, MapPin,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useClubGuard } from '@/hooks/useClubGuard';
import { ToastContainer, useToast } from '@/components/ui/Toast';

// ─── Types ────────────────────────────────────────────────────────────────────

type DossierStatus = 'brouillon' | 'soumis' | 'validé' | 'rejeté' | 'annulé';
type PaymentStatus = 'en_attente' | 'payé' | 'exonéré' | 'annulé';

interface CompetitionOverview {
  competition_id: string;
  competition_name: string;
  comp_type: string;
  date_start: string;
  date_end: string | null;
  location: string | null;
  registration_deadline: string | null;
  dossier_id: string | null;
  dossier_status: DossierStatus | null;
  payment_status: PaymentStatus | null;
  total_fee: number;
  amount_paid: number;
  total_registrants: number;
  competitors_count: number;
  coaches_count: number;
  chefs_count: number;
  docs_total: number;
  docs_validated: number;
  docs_required: number;
  docs_required_validated: number;
}

interface SummaryStats {
  total_competitions: number;
  active_dossiers: number;
  total_registrants: number;
  total_fees: number;
  total_paid: number;
  avg_doc_completion: number;
}

// ─── Config ───────────────────────────────────────────────────────────────────

const dossierStatusConfig: Record<DossierStatus, { label: string; color: string; bg: string; border: string; icon: React.ElementType }> = {
  brouillon: { label: 'Brouillon',  color: 'text-slate-600',  bg: 'bg-slate-100',  border: 'border-slate-200', icon: Clock },
  soumis:    { label: 'Soumis',     color: 'text-blue-700',   bg: 'bg-blue-50',    border: 'border-blue-200',  icon: Send },
  validé:    { label: 'Validé',     color: 'text-emerald-700',bg: 'bg-emerald-50', border: 'border-emerald-200',icon: CheckCircle2 },
  rejeté:    { label: 'Rejeté',     color: 'text-red-700',    bg: 'bg-red-50',     border: 'border-red-200',   icon: XCircle },
  annulé:    { label: 'Annulé',     color: 'text-gray-500',   bg: 'bg-gray-50',    border: 'border-gray-200',  icon: XCircle },
};

const paymentStatusConfig: Record<PaymentStatus, { label: string; color: string; bg: string }> = {
  en_attente: { label: 'En attente', color: 'text-amber-700', bg: 'bg-amber-50' },
  payé:       { label: 'Payé',       color: 'text-emerald-700', bg: 'bg-emerald-50' },
  exonéré:    { label: 'Exonéré',    color: 'text-blue-700',  bg: 'bg-blue-50' },
  annulé:     { label: 'Annulé',     color: 'text-gray-500',  bg: 'bg-gray-50' },
};

function DocProgressBar({ pct, validated, total }: { pct: number; validated: number; total: number }) {
  const color = pct >= 100 ? 'bg-emerald-500' : pct >= 60 ? 'bg-amber-400' : 'bg-red-400';
  return (
    <div className="flex items-center gap-2">
      <div className="flex-1 h-2 bg-gray-100 rounded-full overflow-hidden">
        <div className={`h-full rounded-full transition-all duration-500 ${color}`} style={{ width: `${Math.min(pct, 100)}%` }} />
      </div>
      <span className="text-xs font-semibold text-gray-600 w-10 text-right">{Math.round(pct)}%</span>
      <span className="text-xs text-gray-400">({validated}/{total})</span>
    </div>
  );
}

function FeeBar({ paid, total }: { paid: number; total: number }) {
  const pct = total > 0 ? (paid / total) * 100 : 0;
  const color = pct >= 100 ? 'bg-emerald-500' : pct > 0 ? 'bg-amber-400' : 'bg-gray-200';
  return (
    <div className="flex items-center gap-2">
      <div className="flex-1 h-2 bg-gray-100 rounded-full overflow-hidden">
        <div className={`h-full rounded-full transition-all duration-500 ${color}`} style={{ width: `${Math.min(pct, 100)}%` }} />
      </div>
      <span className="text-xs font-semibold text-gray-600 w-10 text-right">{Math.round(pct)}%</span>
    </div>
  );
}

// ─── Main Component ───────────────────────────────────────────────────────────

export default function ClubOverviewPage() {
  const { user, profile, loading: authLoading, isSuperAdmin } = useAuth();
  const { isAuthorized, isLoading: guardLoading } = useClubGuard();
  const supabase = createClient();
  const { toasts, removeToast, error: toastError } = useToast();

  const [overviews, setOverviews] = useState<CompetitionOverview[]>([]);
  const [summary, setSummary] = useState<SummaryStats>({
    total_competitions: 0, active_dossiers: 0, total_registrants: 0,
    total_fees: 0, total_paid: 0, avg_doc_completion: 0,
  });
  const [loading, setLoading] = useState(true);
  const [filterStatus, setFilterStatus] = useState<DossierStatus | 'all'>('all');

  const ALLOWED_ROLES = ['club', 'federation', 'ligue'];

  const fetchData = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      // Fetch active competitions
      const { data: competitions, error: compErr } = await supabase
        .from('competitions')
        .select('id, name, comp_type, date_start, date_end, location, registration_deadline')
        .gte('date_start', new Date(Date.now() - 90 * 24 * 60 * 60 * 1000).toISOString().split('T')[0])
        .order('date_start', { ascending: true });

      if (compErr) throw compErr;
      if (!competitions || competitions.length === 0) {
        setOverviews([]);
        setLoading(false);
        return;
      }

      const compIds = competitions.map((c: { id: string }) => c.id);

      // Fetch dossiers for this user's club
      const { data: dossiers, error: dossErr } = await supabase
        .from('club_competition_dossiers')
        .select('id, competition_id, dossier_status, payment_status, total_fee, amount_paid')
        .in('competition_id', compIds);

      if (dossErr) throw dossErr;

      const dossierMap: Record<string, typeof dossiers[0]> = {};
      (dossiers || []).forEach((d: typeof dossiers[0]) => {
        if (d.competition_id) dossierMap[d.competition_id] = d;
      });

      const dossierIds = (dossiers || []).map((d: { id: string }) => d.id);

      // Fetch registrants
      let registrantsByDossier: Record<string, { total: number; competitors: number; coaches: number; chefs: number }> = {};
      if (dossierIds.length > 0) {
        const { data: registrants } = await supabase
          .from('club_competition_registrants')
          .select('dossier_id, registrant_role')
          .in('dossier_id', dossierIds);

        (registrants || []).forEach((r: { dossier_id: string; registrant_role: string }) => {
          if (!registrantsByDossier[r.dossier_id]) {
            registrantsByDossier[r.dossier_id] = { total: 0, competitors: 0, coaches: 0, chefs: 0 };
          }
          registrantsByDossier[r.dossier_id].total++;
          if (r.registrant_role === 'compétiteur') registrantsByDossier[r.dossier_id].competitors++;
          else if (r.registrant_role === 'coach') registrantsByDossier[r.dossier_id].coaches++;
          else if (r.registrant_role === 'chef_équipe') registrantsByDossier[r.dossier_id].chefs++;
        });
      }

      // Fetch documents
      let docsByDossier: Record<string, { total: number; validated: number; required: number; required_validated: number }> = {};
      if (dossierIds.length > 0) {
        const { data: docs } = await supabase
          .from('club_registration_documents')
          .select('dossier_id, is_validated, is_required, is_latest')
          .in('dossier_id', dossierIds)
          .eq('is_latest', true);

        (docs || []).forEach((doc: { dossier_id: string; is_validated: boolean; is_required: boolean }) => {
          if (!docsByDossier[doc.dossier_id]) {
            docsByDossier[doc.dossier_id] = { total: 0, validated: 0, required: 0, required_validated: 0 };
          }
          docsByDossier[doc.dossier_id].total++;
          if (doc.is_validated) docsByDossier[doc.dossier_id].validated++;
          if (doc.is_required) {
            docsByDossier[doc.dossier_id].required++;
            if (doc.is_validated) docsByDossier[doc.dossier_id].required_validated++;
          }
        });
      }

      // Build overview rows
      const rows: CompetitionOverview[] = competitions.map((comp: {
        id: string; name: string; comp_type: string; date_start: string;
        date_end: string | null; location: string | null; registration_deadline: string | null;
      }) => {
        const dossier = dossierMap[comp.id] || null;
        const dossierId = dossier?.id || null;
        const regs = dossierId ? (registrantsByDossier[dossierId] || { total: 0, competitors: 0, coaches: 0, chefs: 0 }) : { total: 0, competitors: 0, coaches: 0, chefs: 0 };
        const docs = dossierId ? (docsByDossier[dossierId] || { total: 0, validated: 0, required: 0, required_validated: 0 }) : { total: 0, validated: 0, required: 0, required_validated: 0 };

        return {
          competition_id: comp.id,
          competition_name: comp.name,
          comp_type: comp.comp_type,
          date_start: comp.date_start,
          date_end: comp.date_end,
          location: comp.location,
          registration_deadline: comp.registration_deadline,
          dossier_id: dossierId,
          dossier_status: dossier?.dossier_status || null,
          payment_status: dossier?.payment_status || null,
          total_fee: dossier?.total_fee || 0,
          amount_paid: dossier?.amount_paid || 0,
          total_registrants: regs.total,
          competitors_count: regs.competitors,
          coaches_count: regs.coaches,
          chefs_count: regs.chefs,
          docs_total: docs.total,
          docs_validated: docs.validated,
          docs_required: docs.required,
          docs_required_validated: docs.required_validated,
        };
      });

      setOverviews(rows);

      // Compute summary
      const activeDossiers = rows.filter(r => r.dossier_id !== null);
      const totalFees = activeDossiers.reduce((s, r) => s + r.total_fee, 0);
      const totalPaid = activeDossiers.reduce((s, r) => s + r.amount_paid, 0);
      const totalRegistrants = activeDossiers.reduce((s, r) => s + r.total_registrants, 0);
      const docCompletions = activeDossiers
        .filter(r => r.docs_required > 0)
        .map(r => (r.docs_required_validated / r.docs_required) * 100);
      const avgDocCompletion = docCompletions.length > 0
        ? docCompletions.reduce((a, b) => a + b, 0) / docCompletions.length
        : 0;

      setSummary({
        total_competitions: rows.length,
        active_dossiers: activeDossiers.length,
        total_registrants: totalRegistrants,
        total_fees: totalFees,
        total_paid: totalPaid,
        avg_doc_completion: avgDocCompletion,
      });
    } catch (err: unknown) {
      toastError('Erreur lors du chargement des données');
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, [user, supabase, toastError]);

  useEffect(() => {
    if (!authLoading && user) fetchData();
  }, [authLoading, user, fetchData]);

  const isAllowed = isSuperAdmin || ALLOWED_ROLES.includes(profile?.role || '');

  const filtered = filterStatus === 'all'
    ? overviews
    : overviews.filter(o => o.dossier_status === filterStatus);

  const formatDate = (d: string | null) => {
    if (!d) return '—';
    return new Date(d).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' });
  };

  const formatCurrency = (n: number) =>
    `${n.toLocaleString('fr-FR', { minimumFractionDigits: 0 })} FCFA`;

  const docPct = (o: CompetitionOverview) =>
    o.docs_required > 0 ? (o.docs_required_validated / o.docs_required) * 100 : o.docs_total > 0 ? (o.docs_validated / o.docs_total) * 100 : 0;

  if (!authLoading && !isAllowed) {
    return (
      <div className="min-h-screen bg-gray-50">
        <TopBar />
        <div className="flex items-center justify-center h-[60vh]">
          <div className="text-center">
            <Shield className="w-12 h-12 text-gray-300 mx-auto mb-3" />
            <p className="text-gray-500 font-medium">Accès réservé aux clubs, ligues et fédérations.</p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">

        {/* ── Header ── */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-8">
          <div>
            <h1 className="text-2xl font-bold text-gray-900 tracking-tight">Vue d'ensemble — Club</h1>
            <p className="text-sm text-gray-500 mt-1">Statut des inscriptions, participants, frais et documents pour toutes les compétitions actives</p>
          </div>
          <div className="flex items-center gap-3">
            <button
              onClick={fetchData}
              disabled={loading}
              className="flex items-center gap-2 px-4 py-2 text-sm font-medium text-gray-600 bg-white border border-gray-200 rounded-lg hover:bg-gray-50 transition-colors disabled:opacity-50"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
              Actualiser
            </button>
            <Link
              href="/club-competition-registration"
              className="flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-primary-600 rounded-lg hover:bg-primary-700 transition-colors"
            >
              Gérer les inscriptions
              <ArrowUpRight className="w-4 h-4" />
            </Link>
          </div>
        </div>

        {/* ── Summary KPI Cards ── */}
        <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4 mb-8">
          {[
            { label: 'Compétitions', value: summary.total_competitions, icon: Trophy, color: 'text-primary-600', bg: 'bg-primary-50' },
            { label: 'Dossiers actifs', value: summary.active_dossiers, icon: FileText, color: 'text-blue-600', bg: 'bg-blue-50' },
            { label: 'Participants', value: summary.total_registrants, icon: Users, color: 'text-purple-600', bg: 'bg-purple-50' },
            { label: 'Total frais', value: formatCurrency(summary.total_fees), icon: CreditCard, color: 'text-amber-600', bg: 'bg-amber-50' },
            { label: 'Montant payé', value: formatCurrency(summary.total_paid), icon: TrendingUp, color: 'text-emerald-600', bg: 'bg-emerald-50' },
            { label: 'Docs complétés', value: `${Math.round(summary.avg_doc_completion)}%`, icon: BarChart2, color: 'text-rose-600', bg: 'bg-rose-50' },
          ].map((kpi) => (
            <div key={kpi.label} className="bg-white rounded-xl border border-gray-100 p-4 shadow-sm">
              <div className={`inline-flex p-2 rounded-lg ${kpi.bg} mb-3`}>
                <kpi.icon className={`w-4 h-4 ${kpi.color}`} />
              </div>
              <div className="text-xl font-bold text-gray-900">{loading ? '—' : kpi.value}</div>
              <div className="text-xs text-gray-500 mt-0.5">{kpi.label}</div>
            </div>
          ))}
        </div>

        {/* ── Filter Bar ── */}
        <div className="flex items-center gap-2 mb-6 flex-wrap">
          <span className="text-xs font-medium text-gray-500 mr-1">Filtrer :</span>
          {(['all', 'brouillon', 'soumis', 'validé', 'rejeté', 'annulé'] as const).map((s) => (
            <button
              key={s}
              onClick={() => setFilterStatus(s)}
              className={`px-3 py-1.5 rounded-full text-xs font-medium transition-colors border ${
                filterStatus === s
                  ? 'bg-primary-600 text-white border-primary-600' :'bg-white text-gray-600 border-gray-200 hover:border-gray-300'
              }`}
            >
              {s === 'all' ? 'Tous' : dossierStatusConfig[s].label}
            </button>
          ))}
        </div>

        {/* ── Competition Cards ── */}
        {loading ? (
          <div className="grid gap-4">
            {[1, 2, 3].map((i) => (
              <div key={i} className="bg-white rounded-xl border border-gray-100 p-6 animate-pulse">
                <div className="h-5 bg-gray-100 rounded w-1/3 mb-4" />
                <div className="grid grid-cols-4 gap-4">
                  {[1,2,3,4].map(j => <div key={j} className="h-16 bg-gray-100 rounded-lg" />)}
                </div>
              </div>
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="bg-white rounded-xl border border-gray-100 p-16 text-center">
            <Trophy className="w-12 h-12 text-gray-200 mx-auto mb-4" />
            <p className="text-gray-500 font-medium">Aucune compétition active trouvée</p>
            <p className="text-sm text-gray-400 mt-1">Les compétitions des 90 derniers jours et à venir apparaîtront ici.</p>
          </div>
        ) : (
          <div className="grid gap-4">
            {filtered.map((o) => {
              const statusCfg = o.dossier_status ? dossierStatusConfig[o.dossier_status] : null;
              const paymentCfg = o.payment_status ? paymentStatusConfig[o.payment_status] : null;
              const docCompletion = docPct(o);
              const docTotal = o.docs_required > 0 ? o.docs_required : o.docs_total;
              const docValidated = o.docs_required > 0 ? o.docs_required_validated : o.docs_validated;
              const feePct = o.total_fee > 0 ? (o.amount_paid / o.total_fee) * 100 : 0;

              return (
                <div key={o.competition_id} className="bg-white rounded-xl border border-gray-100 shadow-sm hover:shadow-md transition-shadow overflow-hidden">
                  {/* Card Header */}
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 px-6 py-4 border-b border-gray-50">
                    <div className="flex items-start gap-3">
                      <div className="p-2 bg-primary-50 rounded-lg mt-0.5">
                        <Trophy className="w-4 h-4 text-primary-600" />
                      </div>
                      <div>
                        <h2 className="font-semibold text-gray-900 text-base leading-tight">{o.competition_name}</h2>
                        <div className="flex items-center gap-3 mt-1 flex-wrap">
                          <span className="text-xs text-gray-400 flex items-center gap-1">
                            <Calendar className="w-3 h-3" />
                            {formatDate(o.date_start)}{o.date_end ? ` → ${formatDate(o.date_end)}` : ''}
                          </span>
                          {o.location && (
                            <span className="text-xs text-gray-400 flex items-center gap-1">
                              <MapPin className="w-3 h-3" />
                              {o.location}
                            </span>
                          )}
                          <span className="text-xs bg-gray-100 text-gray-600 px-2 py-0.5 rounded-full font-medium">{o.comp_type}</span>
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 flex-shrink-0">
                      {statusCfg ? (
                        <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold border ${statusCfg.color} ${statusCfg.bg} ${statusCfg.border}`}>
                          <statusCfg.icon className="w-3 h-3" />
                          {statusCfg.label}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold border border-gray-200 bg-gray-50 text-gray-500">
                          <AlertCircle className="w-3 h-3" />
                          Non inscrit
                        </span>
                      )}
                      {paymentCfg && (
                        <span className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium ${paymentCfg.color} ${paymentCfg.bg}`}>
                          {paymentCfg.label}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Card Body — 4 metric blocks */}
                  <div className="grid grid-cols-2 lg:grid-cols-4 divide-x divide-y lg:divide-y-0 divide-gray-50">

                    {/* Registration Status */}
                    <div className="px-5 py-4">
                      <div className="flex items-center gap-2 mb-3">
                        <FileText className="w-3.5 h-3.5 text-gray-400" />
                        <span className="text-xs font-semibold text-gray-500 uppercase tracking-wide">Inscription</span>
                      </div>
                      {o.dossier_id ? (
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between">
                            <span className="text-xs text-gray-500">Dossier</span>
                            <span className={`text-xs font-medium ${statusCfg?.color || 'text-gray-500'}`}>{statusCfg?.label || '—'}</span>
                          </div>
                          {o.registration_deadline && (
                            <div className="flex items-center justify-between">
                              <span className="text-xs text-gray-500">Limite</span>
                              <span className="text-xs text-gray-700">{formatDate(o.registration_deadline)}</span>
                            </div>
                          )}
                        </div>
                      ) : (
                        <p className="text-xs text-gray-400 italic">Aucun dossier créé</p>
                      )}
                    </div>

                    {/* Participant Roster */}
                    <div className="px-5 py-4">
                      <div className="flex items-center gap-2 mb-3">
                        <Users className="w-3.5 h-3.5 text-gray-400" />
                        <span className="text-xs font-semibold text-gray-500 uppercase tracking-wide">Participants</span>
                      </div>
                      <div className="text-2xl font-bold text-gray-900 mb-2">{o.total_registrants}</div>
                      <div className="flex items-center gap-3 flex-wrap">
                        <span className="inline-flex items-center gap-1 text-xs text-primary-600 bg-primary-50 px-2 py-0.5 rounded-full">
                          <Award className="w-3 h-3" />
                          {o.competitors_count} compét.
                        </span>
                        {o.coaches_count > 0 && (
                          <span className="inline-flex items-center gap-1 text-xs text-blue-600 bg-blue-50 px-2 py-0.5 rounded-full">
                            <UserCheck className="w-3 h-3" />
                            {o.coaches_count} coach
                          </span>
                        )}
                        {o.chefs_count > 0 && (
                          <span className="inline-flex items-center gap-1 text-xs text-purple-600 bg-purple-50 px-2 py-0.5 rounded-full">
                            <Shield className="w-3 h-3" />
                            {o.chefs_count} chef
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Fee Totals */}
                    <div className="px-5 py-4">
                      <div className="flex items-center gap-2 mb-3">
                        <CreditCard className="w-3.5 h-3.5 text-gray-400" />
                        <span className="text-xs font-semibold text-gray-500 uppercase tracking-wide">Frais</span>
                      </div>
                      {o.total_fee > 0 ? (
                        <div className="space-y-2">
                          <div className="flex items-baseline justify-between">
                            <span className="text-2xl font-bold text-gray-900">{formatCurrency(o.amount_paid)}</span>
                            <span className="text-xs text-gray-400">/ {formatCurrency(o.total_fee)}</span>
                          </div>
                          <FeeBar paid={o.amount_paid} total={o.total_fee} />
                          <div className="flex items-center justify-between">
                            <span className="text-xs text-gray-500">Restant</span>
                            <span className={`text-xs font-semibold ${o.total_fee - o.amount_paid > 0 ? 'text-amber-600' : 'text-emerald-600'}`}>
                              {formatCurrency(Math.max(0, o.total_fee - o.amount_paid))}
                            </span>
                          </div>
                        </div>
                      ) : (
                        <p className="text-xs text-gray-400 italic">Aucun frais enregistré</p>
                      )}
                    </div>

                    {/* Document Completion */}
                    <div className="px-5 py-4">
                      <div className="flex items-center gap-2 mb-3">
                        <FileText className="w-3.5 h-3.5 text-gray-400" />
                        <span className="text-xs font-semibold text-gray-500 uppercase tracking-wide">Documents</span>
                      </div>
                      {docTotal > 0 ? (
                        <div className="space-y-2">
                          <div className="text-2xl font-bold text-gray-900">{Math.round(docCompletion)}<span className="text-sm font-medium text-gray-400">%</span></div>
                          <DocProgressBar pct={docCompletion} validated={docValidated} total={docTotal} />
                          {o.docs_required > 0 && (
                            <p className="text-xs text-gray-400">{o.docs_required_validated}/{o.docs_required} docs obligatoires validés</p>
                          )}
                        </div>
                      ) : (
                        <p className="text-xs text-gray-400 italic">Aucun document déposé</p>
                      )}
                    </div>
                  </div>

                  {/* Card Footer */}
                  {o.dossier_id && (
                    <div className="px-6 py-3 bg-gray-50 border-t border-gray-100 flex justify-end">
                      <Link
                        href="/club-competition-registration"
                        className="inline-flex items-center gap-1.5 text-xs font-medium text-primary-600 hover:text-primary-700 transition-colors"
                      >
                        Gérer ce dossier
                        <ChevronRight className="w-3.5 h-3.5" />
                      </Link>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
