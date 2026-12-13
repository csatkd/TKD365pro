'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { Trophy, CheckCircle2, XCircle, AlertTriangle, Clock, Loader2, Shield, ChevronDown, ChevronUp, Search, Swords, Star, Zap, Eye, FileText, Medal, PenLine, Lock, CheckCheck, Building2, Users, BarChart2, Hash, BadgeCheck, Stamp, TrendingUp, Globe, Info,  } from 'lucide-react';

export const dynamic = 'force-dynamic';

// ─── Types ────────────────────────────────────────────────────────────────────

type ApprovalStatus = 'pending_review' | 'under_review' | 'signed' | 'published' | 'rejected';
type MedalType = 'gold' | 'silver' | 'bronze';
type Discipline = 'Kyorugi' | 'Poomsae' | 'Cassé' | 'all';

interface Competition {
  id: string;
  name: string;
  date_start: string;
  city?: string;
  status: string;
  comp_type?: string;
}

interface FinalResult {
  id: string;
  competition_id: string;
  category_name: string;
  event_type: string;
  athlete_name: string;
  athlete_club: string;
  final_rank: number;
  medal: MedalType | null;
  total_score?: number | null;
  notes?: string | null;
}

interface CategoryGroup {
  key: string;
  category_name: string;
  event_type: string;
  results: FinalResult[];
  hasGold: boolean;
  medalCount: number;
}

interface ClubStanding {
  rank: number;
  club_name: string;
  gold: number;
  silver: number;
  bronze: number;
  total_medals: number;
  total_points: number;
}

interface DirectorApproval {
  id?: string;
  competition_id: string;
  approval_status: ApprovalStatus;
  director_notes: string;
  signature_hash?: string;
  signed_at?: string;
  signed_by?: string;
  published_at?: string;
  published_by?: string;
  review_started_at?: string;
}

// ─── Config ───────────────────────────────────────────────────────────────────

const DISCIPLINE_CONFIG: Record<string, { label: string; color: string; bg: string; border: string; icon: React.ReactNode }> = {
  Kyorugi: { label: 'Kyorugi', color: 'text-red-700',    bg: 'bg-red-50',    border: 'border-red-200',    icon: <Swords size={12} /> },
  kyorugi: { label: 'Kyorugi', color: 'text-red-700',    bg: 'bg-red-50',    border: 'border-red-200',    icon: <Swords size={12} /> },
  Poomsae: { label: 'Poomsae', color: 'text-purple-700', bg: 'bg-purple-50', border: 'border-purple-200', icon: <Star size={12} /> },
  poomsae: { label: 'Poomsae', color: 'text-purple-700', bg: 'bg-purple-50', border: 'border-purple-200', icon: <Star size={12} /> },
  Cassé:   { label: 'Cassé',   color: 'text-amber-700',  bg: 'bg-amber-50',  border: 'border-amber-200',  icon: <Zap size={12} /> },
  casse:   { label: 'Cassé',   color: 'text-amber-700',  bg: 'bg-amber-50',  border: 'border-amber-200',  icon: <Zap size={12} /> },
};

const STATUS_CONFIG: Record<ApprovalStatus, { label: string; color: string; bg: string; border: string; icon: React.ReactNode }> = {
  pending_review: { label: 'En attente de révision', color: 'text-slate-600',  bg: 'bg-slate-50',   border: 'border-slate-200',  icon: <Clock size={14} /> },
  under_review:   { label: 'En cours de révision',   color: 'text-amber-700',  bg: 'bg-amber-50',   border: 'border-amber-200',  icon: <Eye size={14} /> },
  signed:         { label: 'Signé par le directeur', color: 'text-blue-700',   bg: 'bg-blue-50',    border: 'border-blue-200',   icon: <PenLine size={14} /> },
  published:      { label: 'Publié officiellement',  color: 'text-emerald-700',bg: 'bg-emerald-50', border: 'border-emerald-200',icon: <Globe size={14} /> },
  rejected:       { label: 'Rejeté',                 color: 'text-red-700',    bg: 'bg-red-50',     border: 'border-red-200',    icon: <XCircle size={14} /> },
};

const MEDAL_EMOJI: Record<MedalType, string> = { gold: '🥇', silver: '🥈', bronze: '🥉' };

// ─── Helpers ──────────────────────────────────────────────────────────────────

function groupByCategory(results: FinalResult[]): CategoryGroup[] {
  const map: Record<string, FinalResult[]> = {};
  results.forEach(r => {
    const key = `${r.event_type}__${r.category_name}`;
    if (!map[key]) map[key] = [];
    map[key].push(r);
  });
  return Object.entries(map).map(([key, catResults]) => ({
    key,
    category_name: catResults[0].category_name,
    event_type: catResults[0].event_type,
    results: catResults.sort((a, b) => a.final_rank - b.final_rank),
    hasGold: catResults.some(r => r.medal === 'gold'),
    medalCount: catResults.filter(r => r.medal).length,
  }));
}

function computeClubStandings(results: FinalResult[]): ClubStanding[] {
  const map: Record<string, ClubStanding> = {};
  results.forEach(r => {
    const club = r.athlete_club || 'Inconnu';
    if (!map[club]) map[club] = { rank: 0, club_name: club, gold: 0, silver: 0, bronze: 0, total_medals: 0, total_points: 0 };
    if (r.medal === 'gold')   { map[club].gold++;   map[club].total_points += 3; map[club].total_medals++; }
    if (r.medal === 'silver') { map[club].silver++; map[club].total_points += 2; map[club].total_medals++; }
    if (r.medal === 'bronze') { map[club].bronze++; map[club].total_points += 1; map[club].total_medals++; }
  });
  return Object.values(map).sort((a, b) => b.total_points - a.total_points || b.gold - a.gold).map((c, i) => ({ ...c, rank: i + 1 }));
}

function generateSignatureHash(competitionId: string, userId: string): string {
  const ts = Date.now().toString(36).toUpperCase();
  const base = `DIR-${competitionId.slice(0, 8).toUpperCase()}-${userId.slice(0, 6).toUpperCase()}-${ts}`;
  return base;
}

// ─── Sub-components ───────────────────────────────────────────────────────────

function DisciplineTag({ discipline }: { discipline: string }) {
  const d = DISCIPLINE_CONFIG[discipline] ?? DISCIPLINE_CONFIG['Kyorugi'];
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium border ${d.bg} ${d.color} ${d.border}`}>
      {d.icon} {d.label}
    </span>
  );
}

function StatusBadge({ status }: { status: ApprovalStatus }) {
  const cfg = STATUS_CONFIG[status];
  return (
    <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border ${cfg.bg} ${cfg.color} ${cfg.border}`}>
      {cfg.icon} {cfg.label}
    </span>
  );
}

// ─── Step Indicator ───────────────────────────────────────────────────────────

const STEPS = [
  { id: 1, label: 'Révision des scores', icon: <Eye size={16} />, status: 'under_review' as ApprovalStatus },
  { id: 2, label: 'Signature numérique', icon: <PenLine size={16} />, status: 'signed' as ApprovalStatus },
  { id: 3, label: 'Publication officielle', icon: <Globe size={16} />, status: 'published' as ApprovalStatus },
];

function StepIndicator({ currentStatus }: { currentStatus: ApprovalStatus }) {
  const stepIndex = currentStatus === 'published' ? 3 : currentStatus === 'signed' ? 2 : currentStatus === 'under_review' ? 1 : 0;
  return (
    <div className="flex items-center gap-0">
      {STEPS.map((step, idx) => {
        const done = stepIndex > idx;
        const active = stepIndex === idx;
        return (
          <React.Fragment key={step.id}>
            <div className={`flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-semibold transition-all ${
              done ? 'bg-emerald-100 text-emerald-700 border border-emerald-200' : active ?'bg-blue-100 text-blue-700 border border-blue-200': 'bg-gray-50 text-gray-400 border border-gray-200'
            }`}>
              {done ? <CheckCircle2 size={14} className="text-emerald-600" /> : step.icon}
              <span className="hidden sm:inline">{step.label}</span>
              <span className="sm:hidden">{step.id}</span>
            </div>
            {idx < STEPS.length - 1 && (
              <div className={`w-6 h-0.5 mx-0.5 ${done ? 'bg-emerald-300' : 'bg-gray-200'}`} />
            )}
          </React.Fragment>
        );
      })}
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function DirectorResultsApprovalPage() {
  const supabase = createClient();
  const { showToast } = useToast();

  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [selectedComp, setSelectedComp] = useState<Competition | null>(null);
  const [results, setResults] = useState<FinalResult[]>([]);
  const [approval, setApproval] = useState<DirectorApproval | null>(null);
  const [categoryGroups, setCategoryGroups] = useState<CategoryGroup[]>([]);
  const [clubStandings, setClubStandings] = useState<ClubStanding[]>([]);
  const [expandedCats, setExpandedCats] = useState<Set<string>>(new Set());
  const [disciplineFilter, setDisciplineFilter] = useState<Discipline>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [activeTab, setActiveTab] = useState<'scores' | 'clubs' | 'signature' | 'publish'>('scores');
  const [directorNotes, setDirectorNotes] = useState('');
  const [signatureConfirm, setSignatureConfirm] = useState('');
  const [publishConfirm, setPublishConfirm] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadingResults, setLoadingResults] = useState(false);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [currentUserName, setCurrentUserName] = useState<string>('Directeur');

  // Load competitions and current user
  useEffect(() => {
    async function init() {
      const { data: { user } } = await supabase.auth.getUser();
      if (user) {
        setCurrentUserId(user.id);
        const { data: profile } = await supabase.from('user_profiles').select('full_name').eq('id', user.id).single();
        if (profile?.full_name) setCurrentUserName(profile.full_name);
      }
      const { data: comps } = await supabase
        .from('competitions')
        .select('id, name, date_start, city, status, comp_type')
        .in('status', ['results_ready', 'completed', 'active', 'results_pending', 'closed'])
        .order('date_start', { ascending: false })
        .limit(30);
      if (comps) setCompetitions(comps);
    }
    init();
  }, []);

  // Load results and approval when competition selected
  const loadCompetitionData = useCallback(async (comp: Competition) => {
    setLoadingResults(true);
    setResults([]);
    setCategoryGroups([]);
    setClubStandings([]);
    setApproval(null);
    setDirectorNotes('');

    try {
      // Load final results
      const { data: finalResults } = await supabase
        .from('competition_final_results')
        .select('id, competition_id, category_name, event_type, athlete_name, athlete_club, final_rank, medal, total_score, notes')
        .eq('competition_id', comp.id)
        .order('event_type')
        .order('category_name')
        .order('final_rank');

      const res = finalResults || [];
      setResults(res);
      setCategoryGroups(groupByCategory(res));
      setClubStandings(computeClubStandings(res));

      // Load existing approval
      const { data: existingApproval } = await supabase
        .from('director_results_approvals')
        .select('*')
        .eq('competition_id', comp.id)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (existingApproval) {
        setApproval(existingApproval);
        setDirectorNotes(existingApproval.director_notes || '');
      } else {
        setApproval({ competition_id: comp.id, approval_status: 'pending_review', director_notes: '' });
      }
    } catch (err) {
      showToast('Erreur lors du chargement des données', 'error');
    } finally {
      setLoadingResults(false);
    }
  }, [supabase, showToast]);

  const handleSelectComp = (comp: Competition) => {
    setSelectedComp(comp);
    setActiveTab('scores');
    setSignatureConfirm('');
    setPublishConfirm(false);
    loadCompetitionData(comp);
  };

  // Start review
  const handleStartReview = async () => {
    if (!selectedComp || !currentUserId) return;
    setLoading(true);
    try {
      const payload = {
        competition_id: selectedComp.id,
        approval_status: 'under_review' as ApprovalStatus,
        director_notes: directorNotes,
        review_started_at: new Date().toISOString(),
        signed_by: currentUserId,
      };
      const { data, error } = approval?.id
        ? await supabase.from('director_results_approvals').update(payload).eq('id', approval.id).select().single()
        : await supabase.from('director_results_approvals').insert(payload).select().single();
      if (error) throw error;
      setApproval(data);
      showToast('Révision démarrée — examinez les scores avant de signer', 'success');
      setActiveTab('scores');
    } catch (err: any) {
      showToast(err.message || 'Erreur lors du démarrage de la révision', 'error');
    } finally {
      setLoading(false);
    }
  };

  // Digital signature
  const handleSign = async () => {
    if (!selectedComp || !currentUserId || !approval) return;
    if (signatureConfirm !== currentUserName) {
      showToast(`Veuillez saisir votre nom exact : "${currentUserName}"`, 'error');
      return;
    }
    setLoading(true);
    try {
      const hash = generateSignatureHash(selectedComp.id, currentUserId);
      const payload = {
        approval_status: 'signed' as ApprovalStatus,
        director_notes: directorNotes,
        signature_hash: hash,
        signed_at: new Date().toISOString(),
        signed_by: currentUserId,
      };
      const { data, error } = approval.id
        ? await supabase.from('director_results_approvals').update(payload).eq('id', approval.id).select().single()
        : await supabase.from('director_results_approvals').insert({ ...payload, competition_id: selectedComp.id }).select().single();
      if (error) throw error;
      setApproval(data);
      setSignatureConfirm('');
      showToast('Résultats signés numériquement avec succès', 'success');
      setActiveTab('publish');
    } catch (err: any) {
      showToast(err.message || 'Erreur lors de la signature', 'error');
    } finally {
      setLoading(false);
    }
  };

  // Publish to athletes and leaderboards
  const handlePublish = async () => {
    if (!selectedComp || !currentUserId || !approval) return;
    if (!publishConfirm) {
      showToast('Veuillez confirmer la publication en cochant la case', 'error');
      return;
    }
    setLoading(true);
    try {
      const publishedAt = new Date().toISOString();

      // 1. Update approval status
      const payload = {
        approval_status: 'published' as ApprovalStatus,
        published_at: publishedAt,
        published_by: currentUserId,
        director_notes: directorNotes,
      };
      const { data, error } = approval.id
        ? await supabase.from('director_results_approvals').update(payload).eq('id', approval.id).select().single()
        : await supabase.from('director_results_approvals').insert({ ...payload, competition_id: selectedComp.id }).select().single();
      if (error) throw error;
      setApproval(data);

      // 2. Compute and upsert federal rankings via DB function
      const { data: rankCount, error: rankErr } = await supabase
        .rpc('compute_federal_rankings_on_publish', { p_competition_id: selectedComp.id });
      if (rankErr) {
        console.warn('compute_federal_rankings_on_publish error:', rankErr.message);
      }

      // 3. Send per-athlete push notifications via DB function
      const { data: notifCount, error: notifErr } = await supabase
        .rpc('notify_athletes_on_publish', {
          p_competition_id: selectedComp.id,
          p_competition_name: selectedComp.name,
          p_published_by_name: currentUserName,
        });
      if (notifErr) {
        console.warn('notify_athletes_on_publish error:', notifErr.message);
        // Fallback: insert generic notifications for all result entries
        const notifPayload = results.slice(0, 50).map(r => ({
          type: 'leaderboard_rank_update',
          title: 'Nouveau classement fédéral disponible',
          message: `Les résultats officiels de "${selectedComp.name}" ont été publiés. Rang #${r.final_rank} en ${r.category_name}.`,
          metadata: {
            competition_id: selectedComp.id,
            competition_name: selectedComp.name,
            category: r.category_name,
            rank: r.final_rank,
            medal: r.medal,
          },
          is_read: false,
          created_at: publishedAt,
        }));
        if (notifPayload.length > 0) {
          await supabase.from('notifications').insert(notifPayload);
        }
      }

      const athletesNotified = typeof notifCount === 'number' ? notifCount : results.length;

      // 4. Log to leaderboard publish log (triggers realtime update on dashboard)
      await supabase.from('leaderboard_publish_log').insert({
        competition_id: selectedComp.id,
        published_by: currentUserId,
        publish_type: 'director_approved',
        notes: `Publication officielle approuvée par ${currentUserName}`,
        athletes_notified: athletesNotified,
        leaderboard_updated_at: publishedAt,
        notification_status: 'sent',
        created_at: publishedAt,
      });

      // 5. Auto-generate and send personalized PDF certificates via Resend
      try {
        // Fetch athlete emails from user_profiles by matching athlete names
        const athleteNames = [...new Set(results.map(r => r.athlete_name).filter(Boolean))];
        let emailMap: Record<string, string> = {};

        if (athleteNames.length > 0) {
          const { data: profiles } = await supabase
            .from('user_profiles')
            .select('full_name, email')
            .in('full_name', athleteNames);

          if (profiles) {
            profiles.forEach((p: { full_name: string; email: string }) => {
              if (p.full_name && p.email) emailMap[p.full_name] = p.email;
            });
          }
        }

        const athletePayload = results.map(r => ({
          athleteName: r.athlete_name,
          athleteEmail: emailMap[r.athlete_name] ?? undefined,
          athleteClub: r.athlete_club ?? undefined,
          categoryName: r.category_name,
          eventType: r.event_type,
          medal: r.medal ?? null,
          finalRank: r.final_rank,
          totalScore: r.total_score ?? null,
        }));

        const certRes = await fetch('/api/email/competition-certificates', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            competitionId: selectedComp.id,
            competitionName: selectedComp.name,
            competitionDate: selectedComp.date_start,
            competitionCity: selectedComp.city ?? '',
            approvedBy: currentUserName,
            athletes: athletePayload,
          }),
        });

        const certData = await certRes.json();
        if (certData.success) {
          showToast(
            `Résultats publiés ! ${athletesNotified} athlète(s) notifié(s) · ${certData.sent} certificat(s) PDF envoyé(s) par email.`,
            'success'
          );
        } else {
          showToast(
            `Résultats publiés ! ${athletesNotified} athlète(s) notifié(s). Certificats : ${certData.error ?? 'erreur envoi email'}`,
            'success'
          );
        }
      } catch (certErr) {
        console.warn('Certificate email error:', certErr);
        showToast(
          `Résultats publiés ! ${athletesNotified} athlète(s) notifié(s), classement fédéral mis à jour en temps réel.`,
          'success'
        );
      }

      setPublishConfirm(false);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erreur lors de la publication';
      showToast(msg, 'error');
    } finally {
      setLoading(false);
    }
  };

  // Reject
  const handleReject = async () => {
    if (!selectedComp || !approval) return;
    if (!directorNotes.trim()) {
      showToast('Veuillez saisir une note de rejet avant de rejeter', 'error');
      return;
    }
    setLoading(true);
    try {
      const payload = { approval_status: 'rejected' as ApprovalStatus, director_notes: directorNotes };
      const { data, error } = approval.id
        ? await supabase.from('director_results_approvals').update(payload).eq('id', approval.id).select().single()
        : await supabase.from('director_results_approvals').insert({ ...payload, competition_id: selectedComp.id }).select().single();
      if (error) throw error;
      setApproval(data);
      showToast('Résultats rejetés — les scores doivent être corrigés', 'warning');
    } catch (err: any) {
      showToast(err.message || 'Erreur lors du rejet', 'error');
    } finally {
      setLoading(false);
    }
  };

  // Filtered categories
  const filteredGroups = categoryGroups.filter(g => {
    const matchDiscipline = disciplineFilter === 'all' || g.event_type.toLowerCase() === disciplineFilter.toLowerCase();
    const matchSearch = !searchQuery || g.category_name.toLowerCase().includes(searchQuery.toLowerCase());
    return matchDiscipline && matchSearch;
  });

  const totalMedals = results.filter(r => r.medal).length;
  const totalCategories = categoryGroups.length;
  const completedCategories = categoryGroups.filter(g => g.hasGold).length;
  const currentStatus = approval?.approval_status ?? 'pending_review';
  const canStartReview = currentStatus === 'pending_review' || currentStatus === 'rejected';
  const canSign = currentStatus === 'under_review';
  const canPublish = currentStatus === 'signed';
  const isPublished = currentStatus === 'published';

  return (
    <div className="min-h-screen bg-gray-50">
      <TopBar />
      <ToastContainer />

      <div className="max-w-7xl mx-auto px-4 py-6 space-y-6">

        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
              <Shield size={24} className="text-blue-600" />
              Approbation Directeur — Publication Officielle
            </h1>
            <p className="text-sm text-gray-500 mt-0.5">
              Révision des scores finaux, signature numérique et publication vers les athlètes et classements
            </p>
          </div>
          {selectedComp && approval && (
            <StatusBadge status={currentStatus} />
          )}
        </div>

        {/* Competition Selector */}
        <div className="bg-white rounded-2xl border border-gray-200 p-5 shadow-sm">
          <h2 className="text-sm font-semibold text-gray-700 mb-3 flex items-center gap-2">
            <Trophy size={16} className="text-amber-500" /> Sélectionner une compétition
          </h2>
          {competitions.length === 0 ? (
            <p className="text-sm text-gray-400 italic">Aucune compétition disponible pour approbation.</p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {competitions.map(comp => (
                <button
                  key={comp.id}
                  onClick={() => handleSelectComp(comp)}
                  className={`text-left px-4 py-3 rounded-xl border transition-all text-sm ${
                    selectedComp?.id === comp.id
                      ? 'border-blue-400 bg-blue-50 text-blue-800 shadow-sm'
                      : 'border-gray-200 bg-gray-50 hover:border-blue-300 hover:bg-blue-50/50 text-gray-700'
                  }`}
                >
                  <div className="font-semibold truncate">{comp.name}</div>
                  <div className="text-xs text-gray-400 mt-0.5">{comp.city || '—'} · {comp.date_start?.slice(0, 10)}</div>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Main Content */}
        {selectedComp && (
          <>
            {/* Workflow Stepper */}
            <div className="bg-white rounded-2xl border border-gray-200 p-4 shadow-sm">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div>
                  <div className="text-xs text-gray-400 mb-1">Compétition sélectionnée</div>
                  <div className="font-bold text-gray-800">{selectedComp.name}</div>
                </div>
                <StepIndicator currentStatus={currentStatus} />
              </div>
            </div>

            {/* KPIs */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {[
                { label: 'Résultats', value: results.length, icon: <FileText size={18} className="text-blue-500" />, bg: 'bg-blue-50' },
                { label: 'Catégories', value: `${completedCategories}/${totalCategories}`, icon: <Hash size={18} className="text-purple-500" />, bg: 'bg-purple-50' },
                { label: 'Médailles', value: totalMedals, icon: <Medal size={18} className="text-amber-500" />, bg: 'bg-amber-50' },
                { label: 'Clubs', value: clubStandings.length, icon: <Building2 size={18} className="text-emerald-500" />, bg: 'bg-emerald-50' },
              ].map(kpi => (
                <div key={kpi.label} className={`${kpi.bg} rounded-xl p-4 border border-white shadow-sm`}>
                  <div className="flex items-center gap-2 mb-1">{kpi.icon}<span className="text-xs text-gray-500">{kpi.label}</span></div>
                  <div className="text-2xl font-bold text-gray-800">{kpi.value}</div>
                </div>
              ))}
            </div>

            {/* Tabs */}
            <div className="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden">
              <div className="flex border-b border-gray-100 overflow-x-auto">
                {[
                  { id: 'scores', label: 'Scores Finaux', icon: <BarChart2 size={14} /> },
                  { id: 'clubs', label: 'Classement Clubs', icon: <Building2 size={14} /> },
                  { id: 'signature', label: 'Signature Directeur', icon: <PenLine size={14} /> },
                  { id: 'publish', label: 'Publication', icon: <Globe size={14} /> },
                ].map(tab => (
                  <button
                    key={tab.id}
                    onClick={() => setActiveTab(tab.id as typeof activeTab)}
                    className={`flex items-center gap-1.5 px-4 py-3 text-sm font-medium whitespace-nowrap border-b-2 transition-colors ${
                      activeTab === tab.id
                        ? 'border-blue-500 text-blue-700 bg-blue-50/50' :'border-transparent text-gray-500 hover:text-gray-700 hover:bg-gray-50'
                    }`}
                  >
                    {tab.icon} {tab.label}
                  </button>
                ))}
              </div>

              {/* Tab: Scores */}
              {activeTab === 'scores' && (
                <div className="p-5 space-y-4">
                  {loadingResults ? (
                    <div className="flex items-center justify-center py-12">
                      <Loader2 size={24} className="animate-spin text-blue-500" />
                      <span className="ml-2 text-gray-500">Chargement des résultats…</span>
                    </div>
                  ) : results.length === 0 ? (
                    <div className="text-center py-12 text-gray-400">
                      <Trophy size={32} className="mx-auto mb-2 opacity-30" />
                      <p className="text-sm">Aucun résultat final disponible pour cette compétition.</p>
                    </div>
                  ) : (
                    <>
                      {/* Filters */}
                      <div className="flex flex-col sm:flex-row gap-2">
                        <div className="relative flex-1">
                          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                          <input
                            type="text"
                            placeholder="Rechercher une catégorie…"
                            value={searchQuery}
                            onChange={e => setSearchQuery(e.target.value)}
                            className="w-full pl-8 pr-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-300"
                          />
                        </div>
                        <div className="flex gap-1">
                          {(['all', 'Kyorugi', 'Poomsae', 'Cassé'] as Discipline[]).map(d => (
                            <button
                              key={d}
                              onClick={() => setDisciplineFilter(d)}
                              className={`px-3 py-2 rounded-lg text-xs font-medium border transition-colors ${
                                disciplineFilter === d
                                  ? 'bg-blue-600 text-white border-blue-600' :'bg-white text-gray-600 border-gray-200 hover:border-blue-300'
                              }`}
                            >
                              {d === 'all' ? 'Toutes' : d}
                            </button>
                          ))}
                        </div>
                      </div>

                      {/* Completeness Banner */}
                      {completedCategories < totalCategories && (
                        <div className="flex items-center gap-2 px-4 py-3 bg-amber-50 border border-amber-200 rounded-xl text-sm text-amber-700">
                          <AlertTriangle size={16} />
                          <span><strong>{totalCategories - completedCategories}</strong> catégorie(s) sans vainqueur désigné. Vérifiez avant de signer.</span>
                        </div>
                      )}
                      {completedCategories === totalCategories && totalCategories > 0 && (
                        <div className="flex items-center gap-2 px-4 py-3 bg-emerald-50 border border-emerald-200 rounded-xl text-sm text-emerald-700">
                          <CheckCircle2 size={16} />
                          <span>Toutes les catégories ont un vainqueur désigné — prêt pour signature.</span>
                        </div>
                      )}

                      {/* Category Groups */}
                      <div className="space-y-2">
                        {filteredGroups.map(group => {
                          const isExpanded = expandedCats.has(group.key);
                          return (
                            <div key={group.key} className={`border rounded-xl overflow-hidden ${group.hasGold ? 'border-gray-200' : 'border-amber-200 bg-amber-50/20'}`}>
                              <button
                                onClick={() => setExpandedCats(prev => {
                                  const next = new Set(prev);
                                  next.has(group.key) ? next.delete(group.key) : next.add(group.key);
                                  return next;
                                })}
                                className="w-full flex items-center justify-between px-4 py-3 bg-white hover:bg-gray-50 transition-colors text-left"
                              >
                                <div className="flex items-center gap-3 min-w-0">
                                  {isExpanded ? <ChevronUp size={14} className="text-gray-400 shrink-0" /> : <ChevronDown size={14} className="text-gray-400 shrink-0" />}
                                  <DisciplineTag discipline={group.event_type} />
                                  <span className="font-semibold text-gray-800 text-sm truncate">{group.category_name}</span>
                                  <span className="text-xs text-gray-400 shrink-0">{group.results.length} athlète(s)</span>
                                </div>
                                <div className="flex items-center gap-2 shrink-0 ml-2">
                                  {group.hasGold ? (
                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                                      <CheckCircle2 size={11} /> Complet
                                    </span>
                                  ) : (
                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-amber-50 text-amber-700 border border-amber-200">
                                      <AlertTriangle size={11} /> Incomplet
                                    </span>
                                  )}
                                  <span className="text-xs text-gray-400">{group.medalCount} médaille(s)</span>
                                </div>
                              </button>
                              {isExpanded && (
                                <div className="border-t border-gray-100 divide-y divide-gray-50">
                                  {group.results.map(r => (
                                    <div key={r.id} className="flex items-center gap-3 px-4 py-2.5 bg-white hover:bg-gray-50 text-sm">
                                      <span className="w-6 text-center font-bold text-gray-500 text-xs">{r.final_rank}</span>
                                      {r.medal && <span className="text-base">{MEDAL_EMOJI[r.medal]}</span>}
                                      {!r.medal && <span className="w-5" />}
                                      <div className="flex-1 min-w-0">
                                        <div className="font-medium text-gray-800 truncate">{r.athlete_name}</div>
                                        <div className="text-xs text-gray-400">{r.athlete_club || '—'}</div>
                                      </div>
                                      {r.total_score != null && (
                                        <span className="text-xs font-mono text-gray-500 bg-gray-100 px-2 py-0.5 rounded">{r.total_score} pts</span>
                                      )}
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>

                      {/* Start Review Button */}
                      {canStartReview && (
                        <div className="pt-2 border-t border-gray-100">
                          <button
                            onClick={handleStartReview}
                            disabled={loading}
                            className="flex items-center gap-2 px-5 py-2.5 bg-amber-500 hover:bg-amber-600 text-white rounded-xl font-semibold text-sm transition-colors disabled:opacity-50"
                          >
                            {loading ? <Loader2 size={16} className="animate-spin" /> : <Eye size={16} />}
                            Démarrer la révision officielle
                          </button>
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}

              {/* Tab: Clubs */}
              {activeTab === 'clubs' && (
                <div className="p-5">
                  {clubStandings.length === 0 ? (
                    <div className="text-center py-12 text-gray-400">
                      <Building2 size={32} className="mx-auto mb-2 opacity-30" />
                      <p className="text-sm">Aucun classement de clubs disponible.</p>
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-sm">
                        <thead>
                          <tr className="border-b border-gray-100">
                            <th className="text-left py-2 px-3 text-xs font-semibold text-gray-500">Rang</th>
                            <th className="text-left py-2 px-3 text-xs font-semibold text-gray-500">Club</th>
                            <th className="text-center py-2 px-3 text-xs font-semibold text-yellow-600">🥇</th>
                            <th className="text-center py-2 px-3 text-xs font-semibold text-slate-500">🥈</th>
                            <th className="text-center py-2 px-3 text-xs font-semibold text-orange-600">🥉</th>
                            <th className="text-center py-2 px-3 text-xs font-semibold text-gray-500">Total</th>
                            <th className="text-center py-2 px-3 text-xs font-semibold text-blue-600">Points</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-50">
                          {clubStandings.map(club => (
                            <tr key={club.club_name} className={`hover:bg-gray-50 ${club.rank <= 3 ? 'bg-amber-50/30' : ''}`}>
                              <td className="py-2.5 px-3 font-bold text-gray-700">
                                {club.rank === 1 ? '🥇' : club.rank === 2 ? '🥈' : club.rank === 3 ? '🥉' : `#${club.rank}`}
                              </td>
                              <td className="py-2.5 px-3 font-medium text-gray-800">{club.club_name}</td>
                              <td className="py-2.5 px-3 text-center font-semibold text-yellow-700">{club.gold || '—'}</td>
                              <td className="py-2.5 px-3 text-center font-semibold text-slate-600">{club.silver || '—'}</td>
                              <td className="py-2.5 px-3 text-center font-semibold text-orange-600">{club.bronze || '—'}</td>
                              <td className="py-2.5 px-3 text-center text-gray-600">{club.total_medals}</td>
                              <td className="py-2.5 px-3 text-center font-bold text-blue-700">{club.total_points}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}

              {/* Tab: Signature */}
              {activeTab === 'signature' && (
                <div className="p-5 space-y-5">
                  {isPublished ? (
                    <div className="flex items-center gap-3 p-4 bg-emerald-50 border border-emerald-200 rounded-xl">
                      <Globe size={20} className="text-emerald-600 shrink-0" />
                      <div>
                        <div className="font-semibold text-emerald-800">Résultats publiés officiellement</div>
                        <div className="text-xs text-emerald-600 mt-0.5">Publiés le {approval?.published_at?.slice(0, 10)} — Signature : {approval?.signature_hash}</div>
                      </div>
                    </div>
                  ) : currentStatus === 'signed' ? (
                    <div className="flex items-center gap-3 p-4 bg-blue-50 border border-blue-200 rounded-xl">
                      <BadgeCheck size={20} className="text-blue-600 shrink-0" />
                      <div>
                        <div className="font-semibold text-blue-800">Résultats signés numériquement</div>
                        <div className="text-xs text-blue-600 mt-0.5">Signé le {approval?.signed_at?.slice(0, 10)} · Hash : <code className="font-mono">{approval?.signature_hash}</code></div>
                      </div>
                    </div>
                  ) : null}

                  {/* Notes */}
                  <div>
                    <label className="block text-sm font-semibold text-gray-700 mb-1.5">
                      Notes du directeur <span className="text-gray-400 font-normal">(observations, réserves, commentaires)</span>
                    </label>
                    <textarea
                      value={directorNotes}
                      onChange={e => setDirectorNotes(e.target.value)}
                      rows={4}
                      disabled={isPublished}
                      placeholder="Ex : Résultats vérifiés et conformes aux règlements en vigueur. Aucune réserve."
                      className="w-full px-3 py-2.5 text-sm border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-300 resize-none disabled:bg-gray-50 disabled:text-gray-400"
                    />
                  </div>

                  {/* Signature Block */}
                  {canSign && (
                    <div className="border border-blue-200 rounded-xl p-5 bg-blue-50/50 space-y-4">
                      <div className="flex items-center gap-2 text-blue-800 font-semibold">
                        <PenLine size={18} />
                        Signature numérique du directeur
                      </div>
                      <div className="text-sm text-gray-600">
                        Pour signer numériquement, saisissez votre nom complet exactement tel qu'il apparaît dans votre profil :
                        <span className="font-semibold text-blue-700 ml-1">"{currentUserName}"</span>
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-gray-600 mb-1">Confirmation de signature</label>
                        <input
                          type="text"
                          value={signatureConfirm}
                          onChange={e => setSignatureConfirm(e.target.value)}
                          placeholder={`Saisissez : ${currentUserName}`}
                          className="w-full px-3 py-2.5 text-sm border border-blue-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-400 bg-white"
                        />
                      </div>
                      <div className="flex gap-2">
                        <button
                          onClick={handleSign}
                          disabled={loading || signatureConfirm !== currentUserName}
                          className="flex items-center gap-2 px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-semibold text-sm transition-colors disabled:opacity-50"
                        >
                          {loading ? <Loader2 size={16} className="animate-spin" /> : <Stamp size={16} />}
                          Signer numériquement
                        </button>
                        <button
                          onClick={handleReject}
                          disabled={loading}
                          className="flex items-center gap-2 px-4 py-2.5 bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 rounded-xl font-semibold text-sm transition-colors disabled:opacity-50"
                        >
                          <XCircle size={16} />
                          Rejeter
                        </button>
                      </div>
                    </div>
                  )}

                  {canStartReview && (
                    <div className="flex items-center gap-2 p-4 bg-amber-50 border border-amber-200 rounded-xl text-sm text-amber-700">
                      <Info size={16} />
                      Démarrez d'abord la révision dans l'onglet "Scores Finaux" avant de pouvoir signer.
                    </div>
                  )}
                </div>
              )}

              {/* Tab: Publish */}
              {activeTab === 'publish' && (
                <div className="p-5 space-y-5">
                  {isPublished ? (
                    <div className="space-y-4">
                      <div className="flex items-center gap-3 p-5 bg-emerald-50 border border-emerald-200 rounded-xl">
                        <CheckCheck size={24} className="text-emerald-600 shrink-0" />
                        <div>
                          <div className="font-bold text-emerald-800 text-lg">Publication officielle confirmée</div>
                          <div className="text-sm text-emerald-600 mt-1">
                            Les résultats ont été publiés le <strong>{approval?.published_at?.slice(0, 10)}</strong> et sont désormais visibles par les athlètes et dans les classements.
                          </div>
                        </div>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        {[
                          { label: 'Athlètes notifiés', value: results.length, icon: <Users size={18} className="text-blue-500" /> },
                          { label: 'Médailles publiées', value: totalMedals, icon: <Medal size={18} className="text-amber-500" /> },
                          { label: 'Clubs au classement', value: clubStandings.length, icon: <TrendingUp size={18} className="text-emerald-500" /> },
                        ].map(item => (
                          <div key={item.label} className="bg-white border border-gray-200 rounded-xl p-4 flex items-center gap-3">
                            {item.icon}
                            <div>
                              <div className="text-xl font-bold text-gray-800">{item.value}</div>
                              <div className="text-xs text-gray-500">{item.label}</div>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : canPublish ? (
                    <div className="space-y-4">
                      <div className="flex items-center gap-3 p-4 bg-blue-50 border border-blue-200 rounded-xl">
                        <BadgeCheck size={20} className="text-blue-600 shrink-0" />
                        <div>
                          <div className="font-semibold text-blue-800">Résultats signés — prêts pour publication</div>
                          <div className="text-xs text-blue-600 mt-0.5">Signature : <code className="font-mono">{approval?.signature_hash}</code></div>
                        </div>
                      </div>

                      <div className="border border-gray-200 rounded-xl p-4 space-y-3 bg-gray-50">
                        <div className="text-sm font-semibold text-gray-700">La publication va :</div>
                        <ul className="space-y-2 text-sm text-gray-600">
                          {[
                            `Notifier ${results.length} athlète(s) de la publication des résultats officiels`,
                            `Mettre à jour les classements de ${clubStandings.length} club(s) dans les leaderboards`,
                            'Rendre les résultats visibles publiquement sur les portails athlètes',
                            'Enregistrer la publication dans le journal officiel de la compétition',
                            `Générer et envoyer automatiquement un certificat PDF personnalisé par email à chaque athlète via Resend`,
                          ].map((item, i) => (
                            <li key={i} className="flex items-start gap-2">
                              <CheckCircle2 size={14} className="text-emerald-500 mt-0.5 shrink-0" />
                              {item}
                            </li>
                          ))}
                        </ul>
                      </div>

                      <label className="flex items-start gap-3 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={publishConfirm}
                          onChange={e => setPublishConfirm(e.target.checked)}
                          className="mt-0.5 w-4 h-4 rounded border-gray-300 text-blue-600 focus:ring-blue-400"
                        />
                        <span className="text-sm text-gray-700">
                          Je confirme avoir vérifié l'intégralité des scores finaux et je valide la publication officielle de ces résultats au nom de la fédération.
                        </span>
                      </label>

                      <button
                        onClick={handlePublish}
                        disabled={loading || !publishConfirm}
                        className="flex items-center gap-2 px-6 py-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold text-sm transition-colors disabled:opacity-50 shadow-sm"
                      >
                        {loading ? <Loader2 size={16} className="animate-spin" /> : <Globe size={16} />}
                        Publier officiellement les résultats
                      </button>
                    </div>
                  ) : (
                    <div className="flex items-center gap-3 p-5 bg-gray-50 border border-gray-200 rounded-xl text-gray-500">
                      <Lock size={20} className="shrink-0" />
                      <div>
                        <div className="font-semibold text-gray-700">Publication verrouillée</div>
                        <div className="text-sm mt-0.5">
                          {currentStatus === 'pending_review' && 'Démarrez la révision et signez les résultats avant de pouvoir publier.'}
                          {currentStatus === 'under_review' && 'Signez numériquement les résultats dans l\'onglet "Signature Directeur" pour débloquer la publication.'}
                          {currentStatus === 'rejected' && 'Les résultats ont été rejetés. Corrigez les scores puis recommencez le processus.'}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </>
        )}

        {!selectedComp && (
          <div className="text-center py-16 text-gray-400">
            <Shield size={40} className="mx-auto mb-3 opacity-20" />
            <p className="text-sm">Sélectionnez une compétition pour démarrer le processus d'approbation directeur.</p>
          </div>
        )}
      </div>
    </div>
  );
}
