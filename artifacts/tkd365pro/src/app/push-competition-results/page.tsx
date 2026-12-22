'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { createClient } from '@/lib/supabase/client';
import { getSeasonYearForDate } from '@/lib/annualSeason';
import { Trophy, Upload, CheckCircle, XCircle, Clock, RefreshCw, TrendingUp, TrendingDown, Minus, Medal, Users, BarChart2, ChevronDown, ChevronUp, AlertTriangle, Filter, Building2, Star, Swords, Loader2 } from 'lucide-react';

// ─── Types ────────────────────────────────────────────────────────────────────
interface Competition {
  id: string;
  name: string;
  comp_type: string;
  date_start: string;
  date_end: string | null;
  city: string | null;
  status: string;
}

interface FinalResult {
  id: string;
  competition_id: string;
  category_name: string;
  event_type: string;
  athlete_name: string;
  athlete_club: string | null;
  final_rank: number;
  medal: 'gold' | 'silver' | 'bronze' | null;
  total_score: number | null;
  ranking_points_awarded: number;
  ranking_delta: number;
  previous_rank: number | null;
  new_rank: number | null;
}

interface PushRecord {
  id: string;
  competition_id: string;
  competition_name: string;
  pushed_by: string | null;
  pushed_at: string;
  status: 'pending' | 'processing' | 'completed' | 'failed';
  categories_pushed: number;
  athletes_updated: number;
  rank_changes: number;
  medals_awarded: number;
  clubs_updated: number;
  error_message: string | null;
  notes: string | null;
}

interface ClubStanding {
  club_name: string;
  gold_medals: number;
  silver_medals: number;
  bronze_medals: number;
  total_medals: number;
  total_points: number;
  athletes_count: number;
}

interface PreviewData {
  categories: string[];
  totalAthletes: number;
  medals: { gold: number; silver: number; bronze: number };
  rankChanges: number;
  clubs: ClubStanding[];
  results: FinalResult[];
}

// ─── Helpers ──────────────────────────────────────────────────────────────────
function RankDelta({ delta }: { delta: number }) {
  if (delta === 0) return <span className="flex items-center gap-0.5 text-slate-400 text-xs"><Minus className="w-3 h-3" />—</span>;
  if (delta > 0) return <span className="flex items-center gap-0.5 text-emerald-600 text-xs font-semibold"><TrendingUp className="w-3 h-3" />+{delta}</span>;
  return <span className="flex items-center gap-0.5 text-red-500 text-xs font-semibold"><TrendingDown className="w-3 h-3" />{delta}</span>;
}

function StatusBadge({ status }: { status: PushRecord['status'] }) {
  const map: Record<string, { bg: string; text: string; icon: React.ReactNode; label: string }> = {
    pending:    { bg: 'bg-slate-100',   text: 'text-slate-600',   icon: <Clock className="w-3 h-3" />,       label: 'En attente' },
    processing: { bg: 'bg-blue-100',    text: 'text-blue-700',    icon: <Loader2 className="w-3 h-3 animate-spin" />, label: 'En cours' },
    completed:  { bg: 'bg-emerald-100', text: 'text-emerald-700', icon: <CheckCircle className="w-3 h-3" />, label: 'Terminé' },
    failed:     { bg: 'bg-red-100',     text: 'text-red-700',     icon: <XCircle className="w-3 h-3" />,     label: 'Échoué' },
  };
  const s = map[status] ?? map.pending;
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold ${s.bg} ${s.text}`}>
      {s.icon}{s.label}
    </span>
  );
}

function MedalPill({ medal }: { medal: 'gold' | 'silver' | 'bronze' | null }) {
  if (!medal) return null;
  const map = { gold: '🥇 Or', silver: '🥈 Argent', bronze: '🥉 Bronze' };
  const cls = { gold: 'bg-amber-50 text-amber-700 border-amber-200', silver: 'bg-slate-50 text-slate-600 border-slate-200', bronze: 'bg-orange-50 text-orange-700 border-orange-200' };
  return <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold border ${cls[medal]}`}>{map[medal]}</span>;
}

// ─── Main Component ───────────────────────────────────────────────────────────
export default function PushCompetitionResultsPage() {
  const supabase = createClient();
  const { showToast, toasts, removeToast } = useToast();

  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [selectedComp, setSelectedComp] = useState<string>('');
  const [results, setResults] = useState<FinalResult[]>([]);
  const [pushHistory, setPushHistory] = useState<PushRecord[]>([]);
  const [preview, setPreview] = useState<PreviewData | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadingResults, setLoadingResults] = useState(false);
  const [pushing, setPushing] = useState(false);
  const [showPreview, setShowPreview] = useState(false);
  const [expandedPush, setExpandedPush] = useState<string | null>(null);
  const [disciplineFilter, setDisciplineFilter] = useState<'all' | 'Kyorugi' | 'Poomsae'>('all');

  // ─── Load competitions ──────────────────────────────────────────────────────
  const loadCompetitions = useCallback(async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('competitions')
        .select('id, name, comp_type, date_start, date_end, city, status')
        .order('date_start', { ascending: false })
        .limit(50);
      if (error) throw error;
      setCompetitions(data ?? []);
    } catch (err: any) {
      showToast('Erreur chargement compétitions: ' + err.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [supabase, showToast]);

  // ─── Load results for selected competition ──────────────────────────────────
  const loadResults = useCallback(async (compId: string) => {
    if (!compId) { setResults([]); setPreview(null); return; }
    setLoadingResults(true);
    try {
      const { data, error } = await supabase
        .from('competition_final_results')
        .select('*')
        .eq('competition_id', compId)
        .order('category_name')
        .order('final_rank');
      if (error) throw error;
      const rows = data ?? [];
      setResults(rows);
      buildPreview(rows);
    } catch (err: any) {
      showToast('Erreur chargement résultats: ' + err.message, 'error');
    } finally {
      setLoadingResults(false);
    }
  }, [supabase, showToast]);

  // ─── Load push history ──────────────────────────────────────────────────────
  const loadPushHistory = useCallback(async () => {
    try {
      const { data, error } = await supabase
        .from('national_leaderboard_pushes')
        .select('*')
        .order('pushed_at', { ascending: false })
        .limit(20);
      if (error) throw error;
      setPushHistory(data ?? []);
    } catch (err: any) {
      showToast('Erreur historique: ' + err.message, 'error');
    }
  }, [supabase, showToast]);

  // ─── Build preview from results ─────────────────────────────────────────────
  const buildPreview = (rows: FinalResult[]) => {
    const categories = [...new Set(rows.map(r => r.category_name))];
    const medals = { gold: 0, silver: 0, bronze: 0 };
    const clubMap: Record<string, ClubStanding> = {};
    let rankChanges = 0;

    rows.forEach(r => {
      if (r.medal === 'gold') medals.gold++;
      else if (r.medal === 'silver') medals.silver++;
      else if (r.medal === 'bronze') medals.bronze++;
      if (r.ranking_delta !== 0) rankChanges++;

      const club = r.athlete_club ?? 'Club Inconnu';
      if (!clubMap[club]) {
        clubMap[club] = { club_name: club, gold_medals: 0, silver_medals: 0, bronze_medals: 0, total_medals: 0, total_points: 0, athletes_count: 0 };
      }
      if (r.medal === 'gold') { clubMap[club].gold_medals++; clubMap[club].total_points += r.ranking_points_awarded; }
      else if (r.medal === 'silver') { clubMap[club].silver_medals++; clubMap[club].total_points += r.ranking_points_awarded; }
      else if (r.medal === 'bronze') { clubMap[club].bronze_medals++; clubMap[club].total_points += r.ranking_points_awarded; }
      else { clubMap[club].total_points += r.ranking_points_awarded; }
      clubMap[club].total_medals = clubMap[club].gold_medals + clubMap[club].silver_medals + clubMap[club].bronze_medals;
      clubMap[club].athletes_count++;
    });

    const clubs = Object.values(clubMap).sort((a, b) => b.total_points - a.total_points || b.total_medals - a.total_medals);

    setPreview({
      categories,
      totalAthletes: rows.length,
      medals,
      rankChanges,
      clubs,
      results: rows,
    });
  };

  // ─── Push to national leaderboard ───────────────────────────────────────────
  const handlePush = async () => {
    if (!selectedComp || !preview) return;
    const comp = competitions.find(c => c.id === selectedComp);
    if (!comp) return;

    setPushing(true);
    try {
      const { data: { user } } = await supabase.auth.getUser();

      // 1. Create push record
      const { data: pushData, error: pushErr } = await supabase
        .from('national_leaderboard_pushes')
        .insert({
          competition_id: selectedComp,
          competition_name: comp.name,
          pushed_by: user?.id ?? null,
          status: 'processing',
          categories_pushed: preview.categories.length,
          athletes_updated: preview.totalAthletes,
          rank_changes: preview.rankChanges,
          medals_awarded: preview.medals.gold + preview.medals.silver + preview.medals.bronze,
          clubs_updated: preview.clubs.length,
          notes: `Push automatique — ${preview.categories.length} catégories, ${preview.totalAthletes} athlètes`,
        })
        .select()
        .single();
      if (pushErr) throw pushErr;

      const pushId = pushData.id;

      // 2. Upsert historical leaderboard entries from final results
      const leaderboardUpserts = preview.results.map(r => ({
        athlete_name: r.athlete_name,
        club_name: r.athlete_club ?? null,
        category_name: r.category_name,
        competition_type: r.event_type,
        gender: r.category_name.toLowerCase().includes('femme') ? 'Femmes' : r.category_name.toLowerCase().includes('homme') ? 'Hommes' : 'Mixte',
        age_group: r.category_name.toLowerCase().includes('junior') ? 'Junior' : r.category_name.toLowerCase().includes('cadet') ? 'Cadet' : r.category_name.toLowerCase().includes('vétéran') ? 'Vétéran' : 'Senior',
        weight_class: r.category_name.match(/-?\d+kg/i)?.[0] ?? null,
        belt_level: 'Ceinture Noire',
        total_points: r.ranking_points_awarded,
        gold_medals: r.medal === 'gold' ? 1 : 0,
        silver_medals: r.medal === 'silver' ? 1 : 0,
        bronze_medals: r.medal === 'bronze' ? 1 : 0,
        total_competitions: 1,
        wins: r.final_rank === 1 ? 1 : 0,
        losses: r.final_rank > 1 ? 1 : 0,
        win_rate: r.final_rank === 1 ? 100 : 0,
        rank_position: r.new_rank ?? r.final_rank,
        previous_rank: r.previous_rank ?? null,
        rank_delta: r.ranking_delta,
        season: getSeasonYearForDate(comp.date_start),
        last_competition_date: comp.date_end ?? comp.date_start,
      }));

      // Insert in batches of 20
      for (let i = 0; i < leaderboardUpserts.length; i += 20) {
        const batch = leaderboardUpserts.slice(i, i + 20);
        const { error: lbErr } = await supabase
          .from('historical_leaderboard')
          .insert(batch);
        if (lbErr) throw lbErr;
      }

      // 3. Insert club competition standings
      const clubStandingsInserts = preview.clubs.map(c => ({
        competition_id: selectedComp,
        push_id: pushId,
        club_name: c.club_name,
        gold_medals: c.gold_medals,
        silver_medals: c.silver_medals,
        bronze_medals: c.bronze_medals,
        total_medals: c.total_medals,
        total_points: c.total_points,
      }));

      if (clubStandingsInserts.length > 0) {
        const { error: csErr } = await supabase
          .from('club_competition_standings')
          .insert(clubStandingsInserts);
        if (csErr) throw csErr;
      }

      // 4. Mark push as completed
      await supabase
        .from('national_leaderboard_pushes')
        .update({ status: 'completed' })
        .eq('id', pushId);

      // 5. Notify workflow: results step completed
      try {
        await fetch('/api/competition/workflow-step-notify', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            competition_id: selectedComp,
            competition_name: comp.name,
            step: 'results',
            triggered_by: (await supabase.auth.getUser()).data.user?.id ?? undefined,
          }),
        });
      } catch (notifyErr) {
        console.warn('[push-results] workflow-step-notify failed:', notifyErr);
      }

      showToast(`✅ Résultats poussés avec succès — ${preview.totalAthletes} athlètes, ${preview.clubs.length} clubs mis à jour`, 'success');
      await loadPushHistory();
      setShowPreview(false);
    } catch (err: any) {
      showToast('Erreur lors du push: ' + err.message, 'error');
    } finally {
      setPushing(false);
    }
  };

  useEffect(() => { loadCompetitions(); loadPushHistory(); }, [loadCompetitions, loadPushHistory]);
  useEffect(() => { if (selectedComp) loadResults(selectedComp); else { setResults([]); setPreview(null); } }, [selectedComp, loadResults]);

  const filteredResults = disciplineFilter === 'all' ? results : results.filter(r => r.event_type === disciplineFilter);
  const selectedCompObj = competitions.find(c => c.id === selectedComp);

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* ─── Header ─────────────────────────────────────────────────── */}
        <div className="mb-8">
          <div className="flex items-center gap-3 mb-2">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-indigo-600 to-purple-600 flex items-center justify-center shadow-sm">
              <Upload className="w-5 h-5 text-white" />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-slate-900">Publication Classements Nationaux</h1>
              <p className="text-sm text-slate-500">Finaliser et pousser les résultats vers les classements fédéraux</p>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* ─── Left: Competition selector + results ───────────────────── */}
          <div className="lg:col-span-2 space-y-5">

            {/* Competition selector */}
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5">
              <h2 className="text-sm font-semibold text-slate-700 mb-3 flex items-center gap-2">
                <Trophy className="w-4 h-4 text-amber-500" />
                Sélectionner une Compétition
              </h2>
              {loading ? (
                <div className="flex items-center gap-2 text-slate-400 text-sm py-3">
                  <Loader2 className="w-4 h-4 animate-spin" />Chargement...
                </div>
              ) : (
                <select
                  value={selectedComp}
                  onChange={e => setSelectedComp(e.target.value)}
                  className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm text-slate-800 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  <option value="">— Choisir une compétition —</option>
                  {competitions.map(c => (
                    <option key={c.id} value={c.id}>
                      {c.name} — {c.date_start?.slice(0, 10)} {c.city ? `(${c.city})` : ''}
                    </option>
                  ))}
                </select>
              )}

              {selectedCompObj && (
                <div className="mt-3 flex flex-wrap gap-2">
                  <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-slate-100 text-slate-600">{selectedCompObj.comp_type}</span>
                  <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-blue-50 text-blue-700">{selectedCompObj.date_start?.slice(0, 10)}</span>
                  {selectedCompObj.city && <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-purple-50 text-purple-700">{selectedCompObj.city}</span>}
                  <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${selectedCompObj.status === 'completed' ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'}`}>{selectedCompObj.status}</span>
                </div>
              )}
            </div>

            {/* Results preview */}
            {selectedComp && (
              <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-slate-700 flex items-center gap-2">
                    <BarChart2 className="w-4 h-4 text-indigo-500" />
                    Résultats à Publier
                    {loadingResults && <Loader2 className="w-3.5 h-3.5 animate-spin text-slate-400" />}
                  </h2>
                  <div className="flex items-center gap-2">
                    <select
                      value={disciplineFilter}
                      onChange={e => setDisciplineFilter(e.target.value as any)}
                      className="border border-slate-200 rounded-lg px-2 py-1 text-xs text-slate-700 bg-white focus:outline-none"
                    >
                      <option value="all">Toutes disciplines</option>
                      <option value="Kyorugi">Kyorugi</option>
                      <option value="Poomsae">Poomsae</option>
                    </select>
                    <button onClick={() => loadResults(selectedComp)} className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-slate-600 transition-colors">
                      <RefreshCw className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {filteredResults.length === 0 ? (
                  <div className="px-5 py-10 text-center">
                    <AlertTriangle className="w-8 h-8 text-amber-400 mx-auto mb-2" />
                    <p className="text-sm text-slate-500">Aucun résultat final trouvé pour cette compétition.</p>
                    <p className="text-xs text-slate-400 mt-1">Enregistrez d'abord les résultats dans la section Résultats Officiels.</p>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="bg-slate-50 text-slate-500 text-xs uppercase tracking-wide">
                          <th className="px-4 py-2.5 text-left font-semibold">Catégorie</th>
                          <th className="px-4 py-2.5 text-left font-semibold">Athlète</th>
                          <th className="px-4 py-2.5 text-left font-semibold">Club</th>
                          <th className="px-4 py-2.5 text-center font-semibold">Rang</th>
                          <th className="px-4 py-2.5 text-center font-semibold">Médaille</th>
                          <th className="px-4 py-2.5 text-center font-semibold">Points</th>
                          <th className="px-4 py-2.5 text-center font-semibold">Δ Rang</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {filteredResults.map(r => (
                          <tr key={r.id} className="hover:bg-slate-50 transition-colors">
                            <td className="px-4 py-2.5">
                              <div className="flex items-center gap-1.5">
                                {r.event_type === 'Kyorugi'
                                  ? <Swords className="w-3 h-3 text-red-400 shrink-0" />
                                  : <Star className="w-3 h-3 text-blue-400 shrink-0" />}
                                <span className="text-slate-700 font-medium text-xs">{r.category_name}</span>
                              </div>
                            </td>
                            <td className="px-4 py-2.5 font-medium text-slate-800">{r.athlete_name}</td>
                            <td className="px-4 py-2.5 text-slate-500 text-xs">{r.athlete_club ?? '—'}</td>
                            <td className="px-4 py-2.5 text-center">
                              <span className="w-7 h-7 rounded-full bg-slate-100 text-slate-700 font-bold text-xs inline-flex items-center justify-center">{r.final_rank}</span>
                            </td>
                            <td className="px-4 py-2.5 text-center"><MedalPill medal={r.medal} /></td>
                            <td className="px-4 py-2.5 text-center">
                              <span className="font-semibold text-indigo-600 text-xs">{r.ranking_points_awarded}</span>
                            </td>
                            <td className="px-4 py-2.5 text-center"><RankDelta delta={r.ranking_delta} /></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* ─── Right: Summary + Push action + History ─────────────────── */}
          <div className="space-y-5">

            {/* Push summary card */}
            {preview && (
              <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                <div className="px-5 py-4 bg-gradient-to-r from-indigo-600 to-purple-600">
                  <h3 className="text-white font-semibold text-sm flex items-center gap-2">
                    <Upload className="w-4 h-4" />
                    Résumé de Publication
                  </h3>
                </div>
                <div className="p-5 space-y-4">
                  {/* Stats grid */}
                  <div className="grid grid-cols-2 gap-3">
                    <div className="bg-slate-50 rounded-xl p-3 text-center">
                      <p className="text-2xl font-bold text-slate-800">{preview.totalAthletes}</p>
                      <p className="text-xs text-slate-500 mt-0.5">Athlètes</p>
                    </div>
                    <div className="bg-slate-50 rounded-xl p-3 text-center">
                      <p className="text-2xl font-bold text-slate-800">{preview.categories.length}</p>
                      <p className="text-xs text-slate-500 mt-0.5">Catégories</p>
                    </div>
                    <div className="bg-amber-50 rounded-xl p-3 text-center">
                      <p className="text-2xl font-bold text-amber-700">{preview.medals.gold + preview.medals.silver + preview.medals.bronze}</p>
                      <p className="text-xs text-amber-600 mt-0.5">Médailles</p>
                    </div>
                    <div className="bg-emerald-50 rounded-xl p-3 text-center">
                      <p className="text-2xl font-bold text-emerald-700">{preview.rankChanges}</p>
                      <p className="text-xs text-emerald-600 mt-0.5">Δ Rangs</p>
                    </div>
                  </div>

                  {/* Medals breakdown */}
                  <div className="flex items-center justify-between px-1">
                    <span className="text-xs text-slate-500 flex items-center gap-1">🥇 <span className="font-bold text-amber-600">{preview.medals.gold}</span></span>
                    <span className="text-xs text-slate-500 flex items-center gap-1">🥈 <span className="font-bold text-slate-600">{preview.medals.silver}</span></span>
                    <span className="text-xs text-slate-500 flex items-center gap-1">🥉 <span className="font-bold text-orange-600">{preview.medals.bronze}</span></span>
                    <span className="text-xs text-slate-500 flex items-center gap-1"><Building2 className="w-3 h-3" /><span className="font-bold text-slate-700">{preview.clubs.length} clubs</span></span>
                  </div>

                  {/* Club standings preview */}
                  <div>
                    <button
                      onClick={() => setShowPreview(v => !v)}
                      className="w-full flex items-center justify-between text-xs font-semibold text-slate-600 hover:text-slate-800 transition-colors py-1"
                    >
                      <span className="flex items-center gap-1"><Users className="w-3 h-3" />Classement Clubs ({preview.clubs.length})</span>
                      {showPreview ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                    </button>
                    {showPreview && (
                      <div className="mt-2 space-y-1.5 max-h-48 overflow-y-auto">
                        {preview.clubs.slice(0, 10).map((club, idx) => (
                          <div key={club.club_name} className="flex items-center gap-2 py-1.5 px-2 rounded-lg bg-slate-50">
                            <span className="text-xs font-bold text-slate-400 w-5 text-center">{idx + 1}</span>
                            <div className="flex-1 min-w-0">
                              <p className="text-xs font-semibold text-slate-700 truncate">{club.club_name}</p>
                              <p className="text-xs text-slate-400">{club.athletes_count} athlètes</p>
                            </div>
                            <div className="flex items-center gap-1 shrink-0 text-xs">
                              {club.gold_medals > 0 && <span className="text-amber-600 font-bold">🥇{club.gold_medals}</span>}
                              {club.silver_medals > 0 && <span className="text-slate-500 font-bold">🥈{club.silver_medals}</span>}
                              {club.bronze_medals > 0 && <span className="text-orange-600 font-bold">🥉{club.bronze_medals}</span>}
                              <span className="ml-1 text-indigo-600 font-bold">{club.total_points}pts</span>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Push button */}
                  <button
                    onClick={handlePush}
                    disabled={pushing || preview.totalAthletes === 0}
                    className="w-full flex items-center justify-center gap-2 px-4 py-3 bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-700 hover:to-purple-700 disabled:from-slate-300 disabled:to-slate-300 text-white font-semibold text-sm rounded-xl transition-all shadow-sm disabled:cursor-not-allowed"
                  >
                    {pushing ? (
                      <><Loader2 className="w-4 h-4 animate-spin" />Publication en cours...</>
                    ) : (
                      <><Upload className="w-4 h-4" />Publier vers Classements Nationaux</>
                    )}
                  </button>

                  {preview.totalAthletes === 0 && (
                    <p className="text-xs text-amber-600 text-center flex items-center justify-center gap-1">
                      <AlertTriangle className="w-3 h-3" />Aucun résultat à publier
                    </p>
                  )}
                </div>
              </div>
            )}

            {/* No competition selected placeholder */}
            {!selectedComp && (
              <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-8 text-center">
                <Trophy className="w-10 h-10 text-slate-200 mx-auto mb-3" />
                <p className="text-sm text-slate-500 font-medium">Sélectionnez une compétition</p>
                <p className="text-xs text-slate-400 mt-1">pour prévisualiser et publier les résultats</p>
              </div>
            )}

            {/* Push history */}
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
                <h3 className="text-sm font-semibold text-slate-700 flex items-center gap-2">
                  <Clock className="w-4 h-4 text-slate-400" />
                  Historique des Publications
                </h3>
                <button onClick={loadPushHistory} className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-slate-600 transition-colors">
                  <RefreshCw className="w-3.5 h-3.5" />
                </button>
              </div>

              {pushHistory.length === 0 ? (
                <div className="px-5 py-8 text-center">
                  <p className="text-xs text-slate-400">Aucune publication effectuée</p>
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {pushHistory.map(push => (
                    <div key={push.id} className="px-4 py-3">
                      <button
                        onClick={() => setExpandedPush(expandedPush === push.id ? null : push.id)}
                        className="w-full text-left"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-semibold text-slate-800 truncate">{push.competition_name}</p>
                            <p className="text-xs text-slate-400 mt-0.5">{new Date(push.pushed_at).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}</p>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <StatusBadge status={push.status} />
                            {expandedPush === push.id ? <ChevronUp className="w-3.5 h-3.5 text-slate-400" /> : <ChevronDown className="w-3.5 h-3.5 text-slate-400" />}
                          </div>
                        </div>
                      </button>

                      {expandedPush === push.id && (
                        <div className="mt-3 grid grid-cols-2 gap-2">
                          {[
                            { label: 'Catégories', value: push.categories_pushed, icon: <Filter className="w-3 h-3" /> },
                            { label: 'Athlètes', value: push.athletes_updated, icon: <Users className="w-3 h-3" /> },
                            { label: 'Δ Rangs', value: push.rank_changes, icon: <TrendingUp className="w-3 h-3" /> },
                            { label: 'Médailles', value: push.medals_awarded, icon: <Medal className="w-3 h-3" /> },
                            { label: 'Clubs', value: push.clubs_updated, icon: <Building2 className="w-3 h-3" /> },
                          ].map(stat => (
                            <div key={stat.label} className="flex items-center gap-1.5 bg-slate-50 rounded-lg px-2.5 py-1.5">
                              <span className="text-slate-400">{stat.icon}</span>
                              <span className="text-xs text-slate-500">{stat.label}</span>
                              <span className="text-xs font-bold text-slate-700 ml-auto">{stat.value}</span>
                            </div>
                          ))}
                          {push.error_message && (
                            <div className="col-span-2 bg-red-50 rounded-lg px-2.5 py-1.5 flex items-start gap-1.5">
                              <XCircle className="w-3 h-3 text-red-500 shrink-0 mt-0.5" />
                              <p className="text-xs text-red-600">{push.error_message}</p>
                            </div>
                          )}
                          {push.notes && (
                            <div className="col-span-2 bg-blue-50 rounded-lg px-2.5 py-1.5">
                              <p className="text-xs text-blue-600">{push.notes}</p>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
