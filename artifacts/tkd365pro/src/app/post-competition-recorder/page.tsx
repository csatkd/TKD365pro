'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { useAuth } from '@/contexts/AuthContext';
import {
  TaekwondoBoardBreakIcon,
  TaekwondoKickIcon,
  TaekwondoPoomsaeIcon,
} from '@/components/TaekwondoIcons';
import { Trophy, Plus, Save, Trash2, RefreshCw, Search, ChevronDown, CheckCircle2, X, Swords, Star, Zap, ArrowUp, ArrowDown, Minus, Crown, Users, Target, Award } from 'lucide-react';

// ─── Types ────────────────────────────────────────────────────────────────────
type Discipline = 'Kyorugi' | 'Poomsae' | 'Casse';
type MedalType = 'gold' | 'silver' | 'bronze' | null;

interface Competition {
  id: string;
  name: string;
  date_start: string;
  city: string | null;
  status: string;
}

interface KyorugiResult {
  id: string;
  competition_id: string;
  competition_name?: string;
  category: string;
  stage: string;
  match_number: number;
  athlete_red_name: string;
  athlete_blue_name: string;
  athlete_red_club: string;
  athlete_blue_club: string;
  score_red: number;
  score_blue: number;
  penalties_red: number;
  penalties_blue: number;
  winner_side: 'red' | 'blue' | 'draw' | null;
  notes: string;
  created_at: string;
}

interface PoomsaeResult {
  id: string;
  competition_id: string;
  competition_name?: string;
  category: string;
  stage: string;
  athlete_name: string;
  athlete_club: string;
  presentation_score: number;
  accuracy_score: number;
  total_score: number;
  final_rank: number | null;
  medal: MedalType;
  notes: string;
  created_at: string;
}

interface CasseResult {
  id: string;
  competition_id: string;
  competition_name?: string;
  category: string;
  stage: string;
  match_number: number;
  athlete_name: string;
  athlete_club: string;
  board_breaks: number;
  technique_score: number;
  difficulty_score: number;
  total_score: number;
  final_rank: number | null;
  medal: MedalType;
  notes: string;
  created_at: string;
}

interface RankingEntry {
  id: string;
  competition_id: string;
  competition_name?: string;
  discipline: Discipline;
  category: string;
  athlete_name: string;
  athlete_club: string;
  final_rank: number;
  medal: MedalType;
  total_score: number | null;
  ranking_points: number;
  previous_ranking: number | null;
  new_ranking: number | null;
  ranking_delta: number;
  notes: string;
  created_at: string;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────
const MEDAL_CFG: Record<string, { icon: string; bg: string; border: string; text: string; badge: string }> = {
  gold:   { icon: '🥇', bg: 'bg-yellow-50',  border: 'border-yellow-300', text: 'text-yellow-700', badge: 'bg-yellow-100 text-yellow-800' },
  silver: { icon: '🥈', bg: 'bg-slate-50',   border: 'border-slate-300',  text: 'text-slate-600',  badge: 'bg-slate-100 text-slate-700' },
  bronze: { icon: '🥉', bg: 'bg-orange-50',  border: 'border-orange-300', text: 'text-orange-700', badge: 'bg-orange-100 text-orange-800' },
};

const STAGE_LABELS: Record<string, string> = {
  poules: 'Poules', quarts: 'Quarts de finale', demis: 'Demi-finales',
  finale: 'Finale', petite_finale: 'Petite finale',
};

const DISC_CONFIG: Record<Discipline, { color: string; bg: string; icon: React.ReactNode; label: string }> = {
  Kyorugi: { color: 'text-red-600', bg: 'bg-red-50 border-red-200', icon: <TaekwondoKickIcon width={18} height={18} />, label: 'Kyorugi — Combat' },
  Poomsae: { color: 'text-violet-600', bg: 'bg-violet-50 border-violet-200', icon: <TaekwondoPoomsaeIcon width={18} height={18} />, label: 'Poomsae — Formes' },
  Casse:   { color: 'text-amber-600', bg: 'bg-amber-50 border-amber-200', icon: <TaekwondoBoardBreakIcon width={18} height={18} />, label: 'Casse — Destruction' },
};

function RankDelta({ delta }: { delta: number }) {
  if (delta === 0) return <span className="flex items-center gap-1 text-slate-400 text-xs"><Minus className="w-3 h-3" />—</span>;
  if (delta > 0) return <span className="flex items-center gap-1 text-emerald-600 text-xs font-semibold"><ArrowUp className="w-3 h-3" />+{delta}</span>;
  return <span className="flex items-center gap-1 text-red-500 text-xs font-semibold"><ArrowDown className="w-3 h-3" />{delta}</span>;
}

// ─── Main Component ───────────────────────────────────────────────────────────
export default function PostCompetitionRecorderPage() {
  const supabase = createClient();
  const { user } = useAuth();
  const { toasts, addToast, removeToast } = useToast();

  const [activeTab, setActiveTab] = useState<Discipline>('Kyorugi');
  const [activeSection, setActiveSection] = useState<'results' | 'rankings'>('results');
  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [selectedComp, setSelectedComp] = useState('');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  // Results data
  const [kyorugiResults, setKyorugiResults] = useState<KyorugiResult[]>([]);
  const [poomsaeResults, setPoomsaeResults] = useState<PoomsaeResult[]>([]);
  const [casseResults, setCasseResults] = useState<CasseResult[]>([]);
  const [rankings, setRankings] = useState<RankingEntry[]>([]);

  // Modals
  const [showKyorugiModal, setShowKyorugiModal] = useState(false);
  const [showPoomsaeModal, setShowPoomsaeModal] = useState(false);
  const [showCasseModal, setShowCasseModal] = useState(false);
  const [showRankingModal, setShowRankingModal] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  // Forms
  const emptyKyorugi = {
    competition_id: '', category: '', stage: 'finale', match_number: 1,
    athlete_red_name: '', athlete_blue_name: '', athlete_red_club: '', athlete_blue_club: '',
    score_red: 0, score_blue: 0, penalties_red: 0, penalties_blue: 0,
    winner_side: '' as ('red' | 'blue' | 'draw' | ''), notes: '',
  };
  const emptyPoomsae = {
    competition_id: '', category: '', stage: 'finale', athlete_name: '', athlete_club: '',
    presentation_score: 0, accuracy_score: 0, final_rank: '' as number | '',
    medal: '' as MedalType | '', notes: '',
  };
  const emptyCasse = {
    competition_id: '', category: '', stage: 'finale', match_number: 1,
    athlete_name: '', athlete_club: '', board_breaks: 0,
    technique_score: 0, difficulty_score: 0, final_rank: '' as number | '',
    medal: '' as MedalType | '', notes: '',
  };
  const emptyRanking = {
    competition_id: '', discipline: 'Kyorugi' as Discipline, category: '',
    athlete_name: '', athlete_club: '', final_rank: 1,
    medal: '' as MedalType | '', total_score: '' as number | '',
    ranking_points: 0, previous_ranking: '' as number | '',
    new_ranking: '' as number | '', notes: '',
  };

  const [kyorugiForm, setKyorugiForm] = useState(emptyKyorugi);
  const [poomsaeForm, setPoomsaeForm] = useState(emptyPoomsae);
  const [casseForm, setCasseForm] = useState(emptyCasse);
  const [rankingForm, setRankingForm] = useState(emptyRanking);

  // ─── Fetch ──────────────────────────────────────────────────────────────────
  const fetchCompetitions = useCallback(async () => {
    const { data } = await supabase
      .from('competitions')
      .select('id, name, date_start, city, status')
      .order('date_start', { ascending: false })
      .limit(50);
    if (data) setCompetitions(data as Competition[]);
  }, []);

  const fetchKyorugiResults = useCallback(async () => {
    setLoading(true);
    const query = supabase
      .from('match_scores')
      .select(`*, match_rounds!inner(competition_id, event_type, category, stage, competitions!inner(id, name))`)
      .eq('match_rounds.event_type', 'Kyorugi')
      .order('created_at', { ascending: false })
      .limit(100);
    const { data, error } = await query;
    if (!error && data) {
      const mapped: KyorugiResult[] = data.map((r: any) => ({
        id: r.id,
        competition_id: r.match_rounds?.competition_id,
        competition_name: r.match_rounds?.competitions?.name,
        category: r.match_rounds?.category || '',
        stage: r.match_rounds?.stage || '',
        match_number: r.match_number,
        athlete_red_name: r.athlete_red_name,
        athlete_blue_name: r.athlete_blue_name,
        athlete_red_club: r.athlete_red_club || '',
        athlete_blue_club: r.athlete_blue_club || '',
        score_red: r.score_red,
        score_blue: r.score_blue,
        penalties_red: r.penalties_red,
        penalties_blue: r.penalties_blue,
        winner_side: r.winner_side || null,
        notes: r.notes || '',
        created_at: r.created_at,
      }));
      setKyorugiResults(mapped);
    }
    setLoading(false);
  }, []);

  const fetchPoomsaeResults = useCallback(async () => {
    const { data, error } = await supabase
      .from('poomsae_scores')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(100);
    if (!error && data) {
      const mapped: PoomsaeResult[] = data.map((r: any) => ({
        id: r.id,
        competition_id: r.competition_id || '',
        category: r.category || '',
        stage: r.stage || 'finale',
        athlete_name: r.athlete_name || '',
        athlete_club: r.club || '',
        presentation_score: r.presentation_score || 0,
        accuracy_score: r.accuracy_score || 0,
        total_score: (r.presentation_score || 0) + (r.accuracy_score || 0),
        final_rank: r.final_rank || null,
        medal: r.medal || null,
        notes: r.notes || '',
        created_at: r.created_at,
      }));
      setPoomsaeResults(mapped);
    }
  }, []);

  const fetchCasseResults = useCallback(async () => {
    const { data, error } = await supabase
      .from('casse_match_results')
      .select(`*, competitions(name)`)
      .order('created_at', { ascending: false })
      .limit(100);
    if (!error && data) {
      const mapped: CasseResult[] = data.map((r: any) => ({
        id: r.id,
        competition_id: r.competition_id,
        competition_name: r.competitions?.name,
        category: r.category,
        stage: r.stage,
        match_number: r.match_number,
        athlete_name: r.athlete_name,
        athlete_club: r.athlete_club || '',
        board_breaks: r.board_breaks,
        technique_score: r.technique_score,
        difficulty_score: r.difficulty_score,
        total_score: r.total_score || (r.technique_score + r.difficulty_score),
        final_rank: r.final_rank,
        medal: r.medal,
        notes: r.notes || '',
        created_at: r.created_at,
      }));
      setCasseResults(mapped);
    }
  }, []);

  const fetchRankings = useCallback(async () => {
    const { data, error } = await supabase
      .from('post_competition_rankings')
      .select(`*, competitions(name)`)
      .order('created_at', { ascending: false })
      .limit(200);
    if (!error && data) {
      const mapped: RankingEntry[] = data.map((r: any) => ({
        id: r.id,
        competition_id: r.competition_id,
        competition_name: r.competitions?.name,
        discipline: r.discipline,
        category: r.category,
        athlete_name: r.athlete_name,
        athlete_club: r.athlete_club || '',
        final_rank: r.final_rank,
        medal: r.medal,
        total_score: r.total_score,
        ranking_points: r.ranking_points,
        previous_ranking: r.previous_ranking,
        new_ranking: r.new_ranking,
        ranking_delta: r.ranking_delta || 0,
        notes: r.notes || '',
        created_at: r.created_at,
      }));
      setRankings(mapped);
    }
  }, []);

  useEffect(() => {
    fetchCompetitions();
    fetchKyorugiResults();
    fetchPoomsaeResults();
    fetchCasseResults();
    fetchRankings();
  }, [fetchCompetitions, fetchKyorugiResults, fetchPoomsaeResults, fetchCasseResults, fetchRankings]);

  // ─── Save Kyorugi ────────────────────────────────────────────────────────────
  const saveKyorugi = async () => {
    if (!kyorugiForm.competition_id || !kyorugiForm.category || !kyorugiForm.athlete_red_name || !kyorugiForm.athlete_blue_name) {
      addToast('Veuillez remplir les champs obligatoires', 'error'); return;
    }
    setSaving(true);
    // Find or create a match round
    let roundId = '';
    const { data: existingRound } = await supabase
      .from('match_rounds')
      .select('id')
      .eq('competition_id', kyorugiForm.competition_id)
      .eq('event_type', 'Kyorugi')
      .eq('category', kyorugiForm.category)
      .eq('stage', kyorugiForm.stage)
      .maybeSingle();

    if (existingRound) {
      roundId = existingRound.id;
    } else {
      const { data: newRound, error: roundErr } = await supabase
        .from('match_rounds')
        .insert({ competition_id: kyorugiForm.competition_id, event_type: 'Kyorugi', category: kyorugiForm.category, stage: kyorugiForm.stage, round_number: 1, status: 'completed' })
        .select('id').single();
      if (roundErr || !newRound) { addToast('Erreur création round', 'error'); setSaving(false); return; }
      roundId = newRound.id;
    }

    const payload = {
      round_id: roundId,
      match_number: kyorugiForm.match_number,
      athlete_red_name: kyorugiForm.athlete_red_name,
      athlete_blue_name: kyorugiForm.athlete_blue_name,
      athlete_red_club: kyorugiForm.athlete_red_club,
      athlete_blue_club: kyorugiForm.athlete_blue_club,
      score_red: kyorugiForm.score_red,
      score_blue: kyorugiForm.score_blue,
      penalties_red: kyorugiForm.penalties_red,
      penalties_blue: kyorugiForm.penalties_blue,
      winner_side: kyorugiForm.winner_side || null,
      notes: kyorugiForm.notes,
    };

    const { error } = editingId
      ? await supabase.from('match_scores').update(payload).eq('id', editingId)
      : await supabase.from('match_scores').insert(payload);

    if (error) { addToast('Erreur lors de la sauvegarde', 'error'); }
    else { addToast(editingId ? 'Résultat mis à jour' : 'Résultat enregistré', 'success'); setShowKyorugiModal(false); setKyorugiForm(emptyKyorugi); setEditingId(null); fetchKyorugiResults(); }
    setSaving(false);
  };

  // ─── Save Poomsae ────────────────────────────────────────────────────────────
  const savePoomsae = async () => {
    if (!poomsaeForm.competition_id || !poomsaeForm.category || !poomsaeForm.athlete_name) {
      addToast('Veuillez remplir les champs obligatoires', 'error'); return;
    }
    setSaving(true);
    const { data: registration, error: registrationError } = await supabase
      .from('poomsae_registrations')
      .select('id')
      .eq('competition_id', poomsaeForm.competition_id)
      .eq('athlete_name', poomsaeForm.athlete_name)
      .eq('club_name', poomsaeForm.athlete_club)
      .limit(1)
      .maybeSingle();
    if (registrationError || !registration) {
      addToast(registrationError?.message || 'Inscription Poomsae introuvable pour cet athlète et ce club.', 'error');
      setSaving(false);
      return;
    }
    const scoreAccuracy = Number(poomsaeForm.accuracy_score) || 0;
    const scorePresentation = Number(poomsaeForm.presentation_score) || 0;
    const scoreTotal = scoreAccuracy + scorePresentation;
    const payload = {
      registration_id: registration.id,
      competition_id: poomsaeForm.competition_id,
      round_number: 1,
      score_accuracy: scoreAccuracy,
      score_presentation: scorePresentation,
      score_total: scoreTotal,
      deductions: 0,
      final_score: scoreTotal,
      rank_position: poomsaeForm.final_rank || null,
      judge_notes: poomsaeForm.notes,
      recorded_by: user?.id || null,
    };
    const { error } = editingId
      ? await supabase.from('poomsae_scores').update(payload).eq('id', editingId)
      : await supabase.from('poomsae_scores').insert(payload);
    if (error) { addToast('Erreur lors de la sauvegarde', 'error'); }
    else { addToast(editingId ? 'Score mis à jour' : 'Score enregistré', 'success'); setShowPoomsaeModal(false); setPoomsaeForm(emptyPoomsae); setEditingId(null); fetchPoomsaeResults(); }
    setSaving(false);
  };

  // ─── Save Casse ──────────────────────────────────────────────────────────────
  const saveCasse = async () => {
    if (!casseForm.competition_id || !casseForm.category || !casseForm.athlete_name) {
      addToast('Veuillez remplir les champs obligatoires', 'error'); return;
    }
    setSaving(true);
    const payload = {
      competition_id: casseForm.competition_id,
      category: casseForm.category,
      stage: casseForm.stage,
      match_number: casseForm.match_number,
      athlete_name: casseForm.athlete_name,
      athlete_club: casseForm.athlete_club,
      board_breaks: casseForm.board_breaks,
      technique_score: casseForm.technique_score,
      difficulty_score: casseForm.difficulty_score,
      final_rank: casseForm.final_rank || null,
      medal: casseForm.medal || null,
      notes: casseForm.notes,
    };
    const { error } = editingId
      ? await supabase.from('casse_match_results').update(payload).eq('id', editingId)
      : await supabase.from('casse_match_results').insert(payload);
    if (error) { addToast('Erreur lors de la sauvegarde', 'error'); }
    else { addToast(editingId ? 'Résultat mis à jour' : 'Résultat enregistré', 'success'); setShowCasseModal(false); setCasseForm(emptyCasse); setEditingId(null); fetchCasseResults(); }
    setSaving(false);
  };

  // ─── Save Ranking ────────────────────────────────────────────────────────────
  const saveRanking = async () => {
    if (!rankingForm.competition_id || !rankingForm.category || !rankingForm.athlete_name) {
      addToast('Veuillez remplir les champs obligatoires', 'error'); return;
    }
    setSaving(true);
    const payload = {
      competition_id: rankingForm.competition_id,
      discipline: rankingForm.discipline,
      category: rankingForm.category,
      athlete_name: rankingForm.athlete_name,
      athlete_club: rankingForm.athlete_club,
      final_rank: rankingForm.final_rank,
      medal: rankingForm.medal || null,
      total_score: rankingForm.total_score || null,
      ranking_points: rankingForm.ranking_points,
      previous_ranking: rankingForm.previous_ranking || null,
      new_ranking: rankingForm.new_ranking || null,
      notes: rankingForm.notes,
    };
    const { error } = editingId
      ? await supabase.from('post_competition_rankings').update(payload).eq('id', editingId)
      : await supabase.from('post_competition_rankings').insert(payload);
    if (error) { addToast('Erreur lors de la sauvegarde', 'error'); }
    else { addToast(editingId ? 'Classement mis à jour' : 'Classement enregistré', 'success'); setShowRankingModal(false); setRankingForm(emptyRanking); setEditingId(null); fetchRankings(); }
    setSaving(false);
  };

  // ─── Delete ──────────────────────────────────────────────────────────────────
  const deleteRecord = async (table: string, id: string, refetch: () => void) => {
    if (!confirm('Supprimer ce résultat ?')) return;
    const { error } = await supabase.from(table).delete().eq('id', id);
    if (error) addToast('Erreur lors de la suppression', 'error');
    else { addToast('Résultat supprimé', 'success'); refetch(); }
  };

  // ─── Filtered data ───────────────────────────────────────────────────────────
  const filterByComp = (arr: any[]) =>
    arr.filter((r) => {
      const matchComp = !selectedComp || r.competition_id === selectedComp;
      const matchSearch = !searchQuery || JSON.stringify(r).toLowerCase().includes(searchQuery.toLowerCase());
      return matchComp && matchSearch;
    });

  const filteredKyorugi = filterByComp(kyorugiResults);
  const filteredPoomsae = filterByComp(poomsaeResults);
  const filteredCasse = filterByComp(casseResults);
  const filteredRankings = filterByComp(rankings).filter((r) =>
    activeSection === 'rankings' ? true : r.discipline === activeTab
  );

  // ─── KPI summary ─────────────────────────────────────────────────────────────
  const kpis = {
    kyorugi: filteredKyorugi.length,
    poomsae: filteredPoomsae.length,
    casse: filteredCasse.length,
    rankings: filteredRankings.length,
  };

  // ─── Render ──────────────────────────────────────────────────────────────────
  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <div className="max-w-7xl mx-auto px-4 py-8">
        {/* Header */}
        <div className="mb-8">
          <div className="flex items-center gap-3 mb-2">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-indigo-600 to-violet-600 flex items-center justify-center shadow">
              <Trophy className="w-5 h-5 text-white" />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-slate-800">Enregistrement Post-Compétition</h1>
              <p className="text-sm text-slate-500">Résultats, scores, vainqueurs et classements — Kyorugi · Poomsae · Casse</p>
            </div>
          </div>
        </div>

        {/* KPI Row */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
          {[
            { label: 'Matchs Kyorugi', value: kpis.kyorugi, icon: <Swords size={18} />, color: 'text-red-600', bg: 'bg-red-50' },
            { label: 'Scores Poomsae', value: kpis.poomsae, icon: <Star size={18} />, color: 'text-violet-600', bg: 'bg-violet-50' },
            { label: 'Résultats Casse', value: kpis.casse, icon: <Zap size={18} />, color: 'text-amber-600', bg: 'bg-amber-50' },
            { label: 'Classements', value: kpis.rankings, icon: <Crown size={18} />, color: 'text-indigo-600', bg: 'bg-indigo-50' },
          ].map((k) => (
            <div key={k.label} className="bg-white rounded-xl border border-slate-200 p-4 flex items-center gap-3 shadow-sm">
              <div className={`w-10 h-10 rounded-lg ${k.bg} flex items-center justify-center ${k.color}`}>{k.icon}</div>
              <div>
                <div className="text-2xl font-bold text-slate-800">{k.value}</div>
                <div className="text-xs text-slate-500">{k.label}</div>
              </div>
            </div>
          ))}
        </div>

        {/* Filters */}
        <div className="bg-white rounded-xl border border-slate-200 p-4 mb-6 shadow-sm flex flex-wrap gap-3 items-center">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 w-4 h-4" />
            <input
              type="text" placeholder="Rechercher athlète, club…"
              value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-300"
            />
          </div>
          <div className="relative">
            <select
              value={selectedComp} onChange={(e) => setSelectedComp(e.target.value)}
              className="pl-3 pr-8 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-300 appearance-none bg-white"
            >
              <option value="">Toutes les compétitions</option>
              {competitions.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
            <ChevronDown className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 w-4 h-4 pointer-events-none" />
          </div>
          <button onClick={() => { fetchKyorugiResults(); fetchPoomsaeResults(); fetchCasseResults(); fetchRankings(); }}
            className="flex items-center gap-2 px-3 py-2 text-sm text-slate-600 border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors">
            <RefreshCw size={14} /> Actualiser
          </button>
        </div>

        {/* Section Toggle */}
        <div className="flex gap-2 mb-4">
          <button
            onClick={() => setActiveSection('results')}
            className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-colors ${activeSection === 'results' ? 'bg-indigo-600 text-white shadow' : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'}`}
          >
            <Target size={15} /> Résultats de Matchs
          </button>
          <button
            onClick={() => setActiveSection('rankings')}
            className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-colors ${activeSection === 'rankings' ? 'bg-indigo-600 text-white shadow' : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'}`}
          >
            <Award size={15} /> Classements Athlètes
          </button>
        </div>

        {/* ── RESULTS SECTION ── */}
        {activeSection === 'results' && (
          <>
            {/* Discipline Tabs */}
            <div className="flex gap-2 mb-4">
              {(['Kyorugi', 'Poomsae', 'Casse'] as Discipline[]).map((d) => (
                <button key={d} onClick={() => setActiveTab(d)}
                  className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium border transition-colors ${activeTab === d ? `${DISC_CONFIG[d].bg} ${DISC_CONFIG[d].color} border-current` : 'bg-white text-slate-500 border-slate-200 hover:bg-slate-50'}`}>
                  {DISC_CONFIG[d].icon} {d}
                </button>
              ))}
            </div>

            {/* Kyorugi Panel */}
            {activeTab === 'Kyorugi' && (
              <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
                <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
                  <div className="flex items-center gap-2">
                    <Swords className="text-red-500 w-5 h-5" />
                    <h2 className="font-semibold text-slate-800">Résultats Kyorugi</h2>
                    <span className="text-xs bg-red-100 text-red-700 px-2 py-0.5 rounded-full">{filteredKyorugi.length}</span>
                  </div>
                  <button onClick={() => { setKyorugiForm({ ...emptyKyorugi, competition_id: selectedComp }); setEditingId(null); setShowKyorugiModal(true); }}
                    className="flex items-center gap-2 px-3 py-2 bg-red-600 text-white text-sm rounded-lg hover:bg-red-700 transition-colors">
                    <Plus size={14} /> Ajouter
                  </button>
                </div>
                {loading ? (
                  <div className="flex items-center justify-center py-12 text-slate-400"><RefreshCw className="animate-spin mr-2" size={18} /> Chargement…</div>
                ) : filteredKyorugi.length === 0 ? (
                  <div className="flex flex-col items-center justify-center py-12 text-slate-400">
                    <Swords size={32} className="mb-2 opacity-30" />
                    <p className="text-sm">Aucun résultat Kyorugi enregistré</p>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead className="bg-slate-50 text-slate-500 text-xs uppercase">
                        <tr>
                          <th className="px-4 py-3 text-left">Compétition</th>
                          <th className="px-4 py-3 text-left">Catégorie / Phase</th>
                          <th className="px-4 py-3 text-left">Rouge</th>
                          <th className="px-4 py-3 text-left">Bleu</th>
                          <th className="px-4 py-3 text-center">Score</th>
                          <th className="px-4 py-3 text-center">Vainqueur</th>
                          <th className="px-4 py-3 text-center">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {filteredKyorugi.map((r) => (
                          <tr key={r.id} className="hover:bg-slate-50 transition-colors">
                            <td className="px-4 py-3 text-slate-700 font-medium">{r.competition_name || '—'}</td>
                            <td className="px-4 py-3">
                              <div className="text-slate-700">{r.category}</div>
                              <div className="text-xs text-slate-400">{STAGE_LABELS[r.stage] || r.stage}</div>
                            </td>
                            <td className="px-4 py-3">
                              <div className="font-medium text-red-700">{r.athlete_red_name}</div>
                              <div className="text-xs text-slate-400">{r.athlete_red_club}</div>
                            </td>
                            <td className="px-4 py-3">
                              <div className="font-medium text-blue-700">{r.athlete_blue_name}</div>
                              <div className="text-xs text-slate-400">{r.athlete_blue_club}</div>
                            </td>
                            <td className="px-4 py-3 text-center">
                              <span className="font-bold text-red-600">{r.score_red}</span>
                              <span className="text-slate-400 mx-1">–</span>
                              <span className="font-bold text-blue-600">{r.score_blue}</span>
                            </td>
                            <td className="px-4 py-3 text-center">
                              {r.winner_side ? (
                                <span className={`px-2 py-1 rounded-full text-xs font-semibold ${r.winner_side === 'red' ? 'bg-red-100 text-red-700' : r.winner_side === 'blue' ? 'bg-blue-100 text-blue-700' : 'bg-slate-100 text-slate-600'}`}>
                                  {r.winner_side === 'red' ? 'Rouge' : r.winner_side === 'blue' ? 'Bleu' : 'Nul'}
                                </span>
                              ) : <span className="text-slate-300">—</span>}
                            </td>
                            <td className="px-4 py-3 text-center">
                              <div className="flex items-center justify-center gap-1">
                                <button onClick={() => { setKyorugiForm({ competition_id: r.competition_id, category: r.category, stage: r.stage, match_number: r.match_number, athlete_red_name: r.athlete_red_name, athlete_blue_name: r.athlete_blue_name, athlete_red_club: r.athlete_red_club, athlete_blue_club: r.athlete_blue_club, score_red: r.score_red, score_blue: r.score_blue, penalties_red: r.penalties_red, penalties_blue: r.penalties_blue, winner_side: r.winner_side || '', notes: r.notes }); setEditingId(r.id); setShowKyorugiModal(true); }}
                                  className="p-1.5 text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 rounded transition-colors">
                                  <CheckCircle2 size={14} />
                                </button>
                                <button onClick={() => deleteRecord('match_scores', r.id, fetchKyorugiResults)}
                                  className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded transition-colors">
                                  <Trash2 size={14} />
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {/* Poomsae Panel */}
            {activeTab === 'Poomsae' && (
              <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
                <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
                  <div className="flex items-center gap-2">
                    <Star className="text-violet-500 w-5 h-5" />
                    <h2 className="font-semibold text-slate-800">Résultats Poomsae</h2>
                    <span className="text-xs bg-violet-100 text-violet-700 px-2 py-0.5 rounded-full">{filteredPoomsae.length}</span>
                  </div>
                  <button onClick={() => { setPoomsaeForm({ ...emptyPoomsae, competition_id: selectedComp }); setEditingId(null); setShowPoomsaeModal(true); }}
                    className="flex items-center gap-2 px-3 py-2 bg-violet-600 text-white text-sm rounded-lg hover:bg-violet-700 transition-colors">
                    <Plus size={14} /> Ajouter
                  </button>
                </div>
                {filteredPoomsae.length === 0 ? (
                  <div className="flex flex-col items-center justify-center py-12 text-slate-400">
                    <Star size={32} className="mb-2 opacity-30" />
                    <p className="text-sm">Aucun score Poomsae enregistré</p>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead className="bg-slate-50 text-slate-500 text-xs uppercase">
                        <tr>
                          <th className="px-4 py-3 text-left">Athlète</th>
                          <th className="px-4 py-3 text-left">Catégorie</th>
                          <th className="px-4 py-3 text-center">Présentation</th>
                          <th className="px-4 py-3 text-center">Précision</th>
                          <th className="px-4 py-3 text-center">Total</th>
                          <th className="px-4 py-3 text-center">Rang</th>
                          <th className="px-4 py-3 text-center">Médaille</th>
                          <th className="px-4 py-3 text-center">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {filteredPoomsae.map((r) => (
                          <tr key={r.id} className="hover:bg-slate-50 transition-colors">
                            <td className="px-4 py-3">
                              <div className="font-medium text-slate-800">{r.athlete_name}</div>
                              <div className="text-xs text-slate-400">{r.athlete_club}</div>
                            </td>
                            <td className="px-4 py-3 text-slate-600">{r.category}</td>
                            <td className="px-4 py-3 text-center font-mono text-slate-700">{r.presentation_score.toFixed(2)}</td>
                            <td className="px-4 py-3 text-center font-mono text-slate-700">{r.accuracy_score.toFixed(2)}</td>
                            <td className="px-4 py-3 text-center font-bold text-violet-700">{r.total_score.toFixed(2)}</td>
                            <td className="px-4 py-3 text-center text-slate-700">{r.final_rank ?? '—'}</td>
                            <td className="px-4 py-3 text-center">
                              {r.medal ? <span className="text-lg">{MEDAL_CFG[r.medal]?.icon}</span> : <span className="text-slate-300">—</span>}
                            </td>
                            <td className="px-4 py-3 text-center">
                              <div className="flex items-center justify-center gap-1">
                                <button onClick={() => { setPoomsaeForm({ competition_id: r.competition_id, category: r.category, stage: r.stage, athlete_name: r.athlete_name, athlete_club: r.athlete_club, presentation_score: r.presentation_score, accuracy_score: r.accuracy_score, final_rank: r.final_rank ?? '', medal: r.medal ?? '', notes: r.notes }); setEditingId(r.id); setShowPoomsaeModal(true); }}
                                  className="p-1.5 text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 rounded transition-colors">
                                  <CheckCircle2 size={14} />
                                </button>
                                <button onClick={() => deleteRecord('poomsae_scores', r.id, fetchPoomsaeResults)}
                                  className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded transition-colors">
                                  <Trash2 size={14} />
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {/* Casse Panel */}
            {activeTab === 'Casse' && (
              <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
                <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
                  <div className="flex items-center gap-2">
                    <Zap className="text-amber-500 w-5 h-5" />
                    <h2 className="font-semibold text-slate-800">Résultats Casse</h2>
                    <span className="text-xs bg-amber-100 text-amber-700 px-2 py-0.5 rounded-full">{filteredCasse.length}</span>
                  </div>
                  <button onClick={() => { setCasseForm({ ...emptyCasse, competition_id: selectedComp }); setEditingId(null); setShowCasseModal(true); }}
                    className="flex items-center gap-2 px-3 py-2 bg-amber-600 text-white text-sm rounded-lg hover:bg-amber-700 transition-colors">
                    <Plus size={14} /> Ajouter
                  </button>
                </div>
                {filteredCasse.length === 0 ? (
                  <div className="flex flex-col items-center justify-center py-12 text-slate-400">
                    <Zap size={32} className="mb-2 opacity-30" />
                    <p className="text-sm">Aucun résultat Casse enregistré</p>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead className="bg-slate-50 text-slate-500 text-xs uppercase">
                        <tr>
                          <th className="px-4 py-3 text-left">Compétition</th>
                          <th className="px-4 py-3 text-left">Athlète</th>
                          <th className="px-4 py-3 text-left">Catégorie</th>
                          <th className="px-4 py-3 text-center">Planches</th>
                          <th className="px-4 py-3 text-center">Technique</th>
                          <th className="px-4 py-3 text-center">Difficulté</th>
                          <th className="px-4 py-3 text-center">Total</th>
                          <th className="px-4 py-3 text-center">Rang</th>
                          <th className="px-4 py-3 text-center">Médaille</th>
                          <th className="px-4 py-3 text-center">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {filteredCasse.map((r) => (
                          <tr key={r.id} className="hover:bg-slate-50 transition-colors">
                            <td className="px-4 py-3 text-slate-600 text-xs">{r.competition_name || '—'}</td>
                            <td className="px-4 py-3">
                              <div className="font-medium text-slate-800">{r.athlete_name}</div>
                              <div className="text-xs text-slate-400">{r.athlete_club}</div>
                            </td>
                            <td className="px-4 py-3 text-slate-600">{r.category}</td>
                            <td className="px-4 py-3 text-center font-bold text-amber-700">{r.board_breaks}</td>
                            <td className="px-4 py-3 text-center font-mono text-slate-700">{r.technique_score.toFixed(2)}</td>
                            <td className="px-4 py-3 text-center font-mono text-slate-700">{r.difficulty_score.toFixed(2)}</td>
                            <td className="px-4 py-3 text-center font-bold text-amber-700">{r.total_score.toFixed(2)}</td>
                            <td className="px-4 py-3 text-center text-slate-700">{r.final_rank ?? '—'}</td>
                            <td className="px-4 py-3 text-center">
                              {r.medal ? <span className="text-lg">{MEDAL_CFG[r.medal]?.icon}</span> : <span className="text-slate-300">—</span>}
                            </td>
                            <td className="px-4 py-3 text-center">
                              <div className="flex items-center justify-center gap-1">
                                <button onClick={() => { setCasseForm({ competition_id: r.competition_id, category: r.category, stage: r.stage, match_number: r.match_number, athlete_name: r.athlete_name, athlete_club: r.athlete_club, board_breaks: r.board_breaks, technique_score: r.technique_score, difficulty_score: r.difficulty_score, final_rank: r.final_rank ?? '', medal: r.medal ?? '', notes: r.notes }); setEditingId(r.id); setShowCasseModal(true); }}
                                  className="p-1.5 text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 rounded transition-colors">
                                  <CheckCircle2 size={14} />
                                </button>
                                <button onClick={() => deleteRecord('casse_match_results', r.id, fetchCasseResults)}
                                  className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded transition-colors">
                                  <Trash2 size={14} />
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </>
        )}

        {/* ── RANKINGS SECTION ── */}
        {activeSection === 'rankings' && (
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <Crown className="text-indigo-500 w-5 h-5" />
                <h2 className="font-semibold text-slate-800">Classements Athlètes</h2>
                <span className="text-xs bg-indigo-100 text-indigo-700 px-2 py-0.5 rounded-full">{filteredRankings.length}</span>
              </div>
              <button onClick={() => { setRankingForm({ ...emptyRanking, competition_id: selectedComp }); setEditingId(null); setShowRankingModal(true); }}
                className="flex items-center gap-2 px-3 py-2 bg-indigo-600 text-white text-sm rounded-lg hover:bg-indigo-700 transition-colors">
                <Plus size={14} /> Ajouter Classement
              </button>
            </div>
            {filteredRankings.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-12 text-slate-400">
                <Users size={32} className="mb-2 opacity-30" />
                <p className="text-sm">Aucun classement enregistré</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-slate-50 text-slate-500 text-xs uppercase">
                    <tr>
                      <th className="px-4 py-3 text-left">Athlète</th>
                      <th className="px-4 py-3 text-left">Discipline</th>
                      <th className="px-4 py-3 text-left">Catégorie</th>
                      <th className="px-4 py-3 text-center">Rang Final</th>
                      <th className="px-4 py-3 text-center">Médaille</th>
                      <th className="px-4 py-3 text-center">Score</th>
                      <th className="px-4 py-3 text-center">Points</th>
                      <th className="px-4 py-3 text-center">Évolution</th>
                      <th className="px-4 py-3 text-center">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredRankings.map((r: RankingEntry) => (
                      <tr key={r.id} className="hover:bg-slate-50 transition-colors">
                        <td className="px-4 py-3">
                          <div className="font-medium text-slate-800">{r.athlete_name}</div>
                          <div className="text-xs text-slate-400">{r.athlete_club}</div>
                        </td>
                        <td className="px-4 py-3">
                          <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium border ${DISC_CONFIG[r.discipline]?.bg} ${DISC_CONFIG[r.discipline]?.color}`}>
                            {DISC_CONFIG[r.discipline]?.icon} {r.discipline}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-slate-600">{r.category}</td>
                        <td className="px-4 py-3 text-center">
                          <span className="font-bold text-slate-800">{r.final_rank}<sup className="text-xs font-normal">{r.final_rank === 1 ? 'er' : 'ème'}</sup></span>
                        </td>
                        <td className="px-4 py-3 text-center">
                          {r.medal ? <span className="text-xl">{MEDAL_CFG[r.medal]?.icon}</span> : <span className="text-slate-300">—</span>}
                        </td>
                        <td className="px-4 py-3 text-center font-mono text-slate-700">{r.total_score != null ? r.total_score.toFixed(2) : '—'}</td>
                        <td className="px-4 py-3 text-center">
                          <span className="font-bold text-indigo-700">{r.ranking_points}</span>
                        </td>
                        <td className="px-4 py-3 text-center"><RankDelta delta={r.ranking_delta} /></td>
                        <td className="px-4 py-3 text-center">
                          <div className="flex items-center justify-center gap-1">
                            <button onClick={() => { setRankingForm({ competition_id: r.competition_id, discipline: r.discipline, category: r.category, athlete_name: r.athlete_name, athlete_club: r.athlete_club, final_rank: r.final_rank, medal: r.medal ?? '', total_score: r.total_score ?? '', ranking_points: r.ranking_points, previous_ranking: r.previous_ranking ?? '', new_ranking: r.new_ranking ?? '', notes: r.notes }); setEditingId(r.id); setShowRankingModal(true); }}
                              className="p-1.5 text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 rounded transition-colors">
                              <CheckCircle2 size={14} />
                            </button>
                            <button onClick={() => deleteRecord('post_competition_rankings', r.id, fetchRankings)}
                              className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded transition-colors">
                              <Trash2 size={14} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>

      {/* ── KYORUGI MODAL ── */}
      {showKyorugiModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <Swords className="text-red-500 w-5 h-5" />
                <h3 className="font-semibold text-slate-800">{editingId ? 'Modifier' : 'Nouveau'} Résultat Kyorugi</h3>
              </div>
              <button onClick={() => setShowKyorugiModal(false)} className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100 transition-colors"><X size={18} /></button>
            </div>
            <div className="p-6 space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div className="col-span-2">
                  <label className="block text-xs font-medium text-slate-600 mb-1">Compétition *</label>
                  <select value={kyorugiForm.competition_id} onChange={(e) => setKyorugiForm(f => ({ ...f, competition_id: e.target.value }))}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-300">
                    <option value="">Sélectionner…</option>
                    {competitions.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Catégorie *</label>
                  <input type="text" value={kyorugiForm.category} onChange={(e) => setKyorugiForm(f => ({ ...f, category: e.target.value }))}
                    placeholder="-68kg Homme" className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-300" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Phase</label>
                  <select value={kyorugiForm.stage} onChange={(e) => setKyorugiForm(f => ({ ...f, stage: e.target.value }))}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-300">
                    {Object.entries(STAGE_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Athlète Rouge *</label>
                  <input type="text" value={kyorugiForm.athlete_red_name} onChange={(e) => setKyorugiForm(f => ({ ...f, athlete_red_name: e.target.value }))}
                    placeholder="Nom complet" className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-300" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Athlète Bleu *</label>
                  <input type="text" value={kyorugiForm.athlete_blue_name} onChange={(e) => setKyorugiForm(f => ({ ...f, athlete_blue_name: e.target.value }))}
                    placeholder="Nom complet" className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-300" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Club Rouge</label>
                  <input type="text" value={kyorugiForm.athlete_red_club} onChange={(e) => setKyorugiForm(f => ({ ...f, athlete_red_club: e.target.value }))}
                    placeholder="Club" className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-300" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Club Bleu</label>
                  <input type="text" value={kyorugiForm.athlete_blue_club} onChange={(e) => setKyorugiForm(f => ({ ...f, athlete_blue_club: e.target.value }))}
                    placeholder="Club" className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-300" />
                </div>
              </div>
              <div className="grid grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Score Rouge</label>
                  <input type="number" min={0} value={kyorugiForm.score_red} onChange={(e) => setKyorugiForm(f => ({ ...f, score_red: +e.target.value }))}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-300" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Score Bleu</label>
                  <input type="number" min={0} value={kyorugiForm.score_blue} onChange={(e) => setKyorugiForm(f => ({ ...f, score_blue: +e.target.value }))}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-300" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Pénalités R.</label>
                  <input type="number" min={0} value={kyorugiForm.penalties_red} onChange={(e) => setKyorugiForm(f => ({ ...f, penalties_red: +e.target.value }))}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-300" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Pénalités B.</label>
                  <input type="number" min={0} value={kyorugiForm.penalties_blue} onChange={(e) => setKyorugiForm(f => ({ ...f, penalties_blue: +e.target.value }))}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-300" />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Vainqueur</label>
                <div className="flex gap-2">
                  {[{ v: 'red', l: 'Rouge', cls: 'border-red-300 bg-red-50 text-red-700' }, { v: 'blue', l: 'Bleu', cls: 'border-blue-300 bg-blue-50 text-blue-700' }, { v: 'draw', l: 'Nul', cls: 'border-slate-300 bg-slate-50 text-slate-600' }].map((opt) => (
                    <button key={opt.v} type="button"
                      onClick={() => setKyorugiForm(f => ({ ...f, winner_side: f.winner_side === opt.v ? '' : opt.v as any }))}
                      className={`flex-1 py-2 text-sm font-medium rounded-lg border-2 transition-all ${kyorugiForm.winner_side === opt.v ? opt.cls : 'border-slate-200 text-slate-400 hover:border-slate-300'}`}>
                      {opt.l}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Notes</label>
                <textarea value={kyorugiForm.notes} onChange={(e) => setKyorugiForm(f => ({ ...f, notes: e.target.value }))} rows={2}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-300 resize-none" />
              </div>
            </div>
            <div className="flex justify-end gap-3 px-6 py-4 border-t border-slate-100">
              <button onClick={() => setShowKyorugiModal(false)} className="px-4 py-2 text-sm text-slate-600 border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors">Annuler</button>
              <button onClick={saveKyorugi} disabled={saving}
                className="flex items-center gap-2 px-4 py-2 bg-red-600 text-white text-sm rounded-lg hover:bg-red-700 disabled:opacity-50 transition-colors">
                <Save size={14} /> {saving ? 'Sauvegarde…' : 'Enregistrer'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── POOMSAE MODAL ── */}
      {showPoomsaeModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <Star className="text-violet-500 w-5 h-5" />
                <h3 className="font-semibold text-slate-800">{editingId ? 'Modifier' : 'Nouveau'} Score Poomsae</h3>
              </div>
              <button onClick={() => setShowPoomsaeModal(false)} className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100 transition-colors"><X size={18} /></button>
            </div>
            <div className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Compétition *</label>
                <select value={poomsaeForm.competition_id} onChange={(e) => setPoomsaeForm(f => ({ ...f, competition_id: e.target.value }))}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-violet-300">
                  <option value="">Sélectionner…</option>
                  {competitions.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Catégorie *</label>
                  <input type="text" value={poomsaeForm.category} onChange={(e) => setPoomsaeForm(f => ({ ...f, category: e.target.value }))}
                    placeholder="Senior Homme" className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-violet-300" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Phase</label>
                  <select value={poomsaeForm.stage} onChange={(e) => setPoomsaeForm(f => ({ ...f, stage: e.target.value }))}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-violet-300">
                    {Object.entries(STAGE_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Athlète *</label>
                  <input type="text" value={poomsaeForm.athlete_name} onChange={(e) => setPoomsaeForm(f => ({ ...f, athlete_name: e.target.value }))}
                    placeholder="Nom complet" className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-violet-300" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Club</label>
                  <input type="text" value={poomsaeForm.athlete_club} onChange={(e) => setPoomsaeForm(f => ({ ...f, athlete_club: e.target.value }))}
                    placeholder="Club" className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-violet-300" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Score Présentation</label>
                  <input type="number" step="0.01" min={0} max={10} value={poomsaeForm.presentation_score} onChange={(e) => setPoomsaeForm(f => ({ ...f, presentation_score: +e.target.value }))}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-violet-300" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Score Précision</label>
                  <input type="number" step="0.01" min={0} max={10} value={poomsaeForm.accuracy_score} onChange={(e) => setPoomsaeForm(f => ({ ...f, accuracy_score: +e.target.value }))}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-violet-300" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Rang Final</label>
                  <input type="number" min={1} value={poomsaeForm.final_rank} onChange={(e) => setPoomsaeForm(f => ({ ...f, final_rank: e.target.value ? +e.target.value : '' }))}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-violet-300" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Médaille</label>
                  <select value={poomsaeForm.medal ?? ''} onChange={(e) => setPoomsaeForm(f => ({ ...f, medal: e.target.value as any }))}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-violet-300">
                    <option value="">Aucune</option>
                    <option value="gold">🥇 Or</option>
                    <option value="silver">🥈 Argent</option>
                    <option value="bronze">🥉 Bronze</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Notes</label>
                <textarea value={poomsaeForm.notes} onChange={(e) => setPoomsaeForm(f => ({ ...f, notes: e.target.value }))} rows={2}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-violet-300 resize-none" />
              </div>
            </div>
            <div className="flex justify-end gap-3 px-6 py-4 border-t border-slate-100">
              <button onClick={() => setShowPoomsaeModal(false)} className="px-4 py-2 text-sm text-slate-600 border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors">Annuler</button>
              <button onClick={savePoomsae} disabled={saving}
                className="flex items-center gap-2 px-4 py-2 bg-violet-600 text-white text-sm rounded-lg hover:bg-violet-700 disabled:opacity-50 transition-colors">
                <Save size={14} /> {saving ? 'Sauvegarde…' : 'Enregistrer'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── CASSE MODAL ── */}
      {showCasseModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <Zap className="text-amber-500 w-5 h-5" />
                <h3 className="font-semibold text-slate-800">{editingId ? 'Modifier' : 'Nouveau'} Résultat Casse</h3>
              </div>
              <button onClick={() => setShowCasseModal(false)} className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100 transition-colors"><X size={18} /></button>
            </div>
            <div className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Compétition *</label>
                <select value={casseForm.competition_id} onChange={(e) => setCasseForm(f => ({ ...f, competition_id: e.target.value }))}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-300">
                  <option value="">Sélectionner…</option>
                  {competitions.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Catégorie *</label>
                  <input type="text" value={casseForm.category} onChange={(e) => setCasseForm(f => ({ ...f, category: e.target.value }))}
                    placeholder="Senior Homme" className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-300" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Phase</label>
                  <select value={casseForm.stage} onChange={(e) => setCasseForm(f => ({ ...f, stage: e.target.value }))}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-300">
                    {Object.entries(STAGE_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Athlète *</label>
                  <input type="text" value={casseForm.athlete_name} onChange={(e) => setCasseForm(f => ({ ...f, athlete_name: e.target.value }))}
                    placeholder="Nom complet" className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-300" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Club</label>
                  <input type="text" value={casseForm.athlete_club} onChange={(e) => setCasseForm(f => ({ ...f, athlete_club: e.target.value }))}
                    placeholder="Club" className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-300" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Planches Cassées</label>
                  <input type="number" min={0} value={casseForm.board_breaks} onChange={(e) => setCasseForm(f => ({ ...f, board_breaks: +e.target.value }))}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-300" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Score Technique</label>
                  <input type="number" step="0.01" min={0} max={10} value={casseForm.technique_score} onChange={(e) => setCasseForm(f => ({ ...f, technique_score: +e.target.value }))}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-300" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Score Difficulté</label>
                  <input type="number" step="0.01" min={0} max={10} value={casseForm.difficulty_score} onChange={(e) => setCasseForm(f => ({ ...f, difficulty_score: +e.target.value }))}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-300" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Rang Final</label>
                  <input type="number" min={1} value={casseForm.final_rank} onChange={(e) => setCasseForm(f => ({ ...f, final_rank: e.target.value ? +e.target.value : '' }))}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-300" />
                </div>
                <div className="col-span-2">
                  <label className="block text-xs font-medium text-slate-600 mb-1">Médaille</label>
                  <select value={casseForm.medal ?? ''} onChange={(e) => setCasseForm(f => ({ ...f, medal: e.target.value as any }))}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-300">
                    <option value="">Aucune</option>
                    <option value="gold">🥇 Or</option>
                    <option value="silver">🥈 Argent</option>
                    <option value="bronze">🥉 Bronze</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Notes</label>
                <textarea value={casseForm.notes} onChange={(e) => setCasseForm(f => ({ ...f, notes: e.target.value }))} rows={2}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-300 resize-none" />
              </div>
            </div>
            <div className="flex justify-end gap-3 px-6 py-4 border-t border-slate-100">
              <button onClick={() => setShowCasseModal(false)} className="px-4 py-2 text-sm text-slate-600 border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors">Annuler</button>
              <button onClick={saveCasse} disabled={saving}
                className="flex items-center gap-2 px-4 py-2 bg-amber-600 text-white text-sm rounded-lg hover:bg-amber-700 disabled:opacity-50 transition-colors">
                <Save size={14} /> {saving ? 'Sauvegarde…' : 'Enregistrer'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── RANKING MODAL ── */}
      {showRankingModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <Crown className="text-indigo-500 w-5 h-5" />
                <h3 className="font-semibold text-slate-800">{editingId ? 'Modifier' : 'Nouveau'} Classement</h3>
              </div>
              <button onClick={() => setShowRankingModal(false)} className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100 transition-colors"><X size={18} /></button>
            </div>
            <div className="p-6 space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div className="col-span-2">
                  <label className="block text-xs font-medium text-slate-600 mb-1">Compétition *</label>
                  <select value={rankingForm.competition_id} onChange={(e) => setRankingForm(f => ({ ...f, competition_id: e.target.value }))}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-300">
                    <option value="">Sélectionner…</option>
                    {competitions.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Discipline</label>
                  <select value={rankingForm.discipline} onChange={(e) => setRankingForm(f => ({ ...f, discipline: e.target.value as Discipline }))}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-300">
                    <option value="Kyorugi">Kyorugi</option>
                    <option value="Poomsae">Poomsae</option>
                    <option value="Casse">Casse</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Catégorie *</label>
                  <input type="text" value={rankingForm.category} onChange={(e) => setRankingForm(f => ({ ...f, category: e.target.value }))}
                    placeholder="-68kg Homme" className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-300" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Athlète *</label>
                  <input type="text" value={rankingForm.athlete_name} onChange={(e) => setRankingForm(f => ({ ...f, athlete_name: e.target.value }))}
                    placeholder="Nom complet" className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-300" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Club</label>
                  <input type="text" value={rankingForm.athlete_club} onChange={(e) => setRankingForm(f => ({ ...f, athlete_club: e.target.value }))}
                    placeholder="Club" className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-300" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Rang Final *</label>
                  <input type="number" min={1} value={rankingForm.final_rank} onChange={(e) => setRankingForm(f => ({ ...f, final_rank: +e.target.value }))}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-300" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Médaille</label>
                  <select value={rankingForm.medal ?? ''} onChange={(e) => setRankingForm(f => ({ ...f, medal: e.target.value as any }))}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-300">
                    <option value="">Aucune</option>
                    <option value="gold">🥇 Or</option>
                    <option value="silver">🥈 Argent</option>
                    <option value="bronze">🥉 Bronze</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Score Total</label>
                  <input type="number" step="0.01" value={rankingForm.total_score} onChange={(e) => setRankingForm(f => ({ ...f, total_score: e.target.value ? +e.target.value : '' }))}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-300" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Points Classement</label>
                  <input type="number" min={0} value={rankingForm.ranking_points} onChange={(e) => setRankingForm(f => ({ ...f, ranking_points: +e.target.value }))}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-300" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Classement Précédent</label>
                  <input type="number" min={1} value={rankingForm.previous_ranking} onChange={(e) => setRankingForm(f => ({ ...f, previous_ranking: e.target.value ? +e.target.value : '' }))}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-300" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Nouveau Classement</label>
                  <input type="number" min={1} value={rankingForm.new_ranking} onChange={(e) => setRankingForm(f => ({ ...f, new_ranking: e.target.value ? +e.target.value : '' }))}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-300" />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Notes</label>
                <textarea value={rankingForm.notes} onChange={(e) => setRankingForm(f => ({ ...f, notes: e.target.value }))} rows={2}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-300 resize-none" />
              </div>
            </div>
            <div className="flex justify-end gap-3 px-6 py-4 border-t border-slate-100">
              <button onClick={() => setShowRankingModal(false)} className="px-4 py-2 text-sm text-slate-600 border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors">Annuler</button>
              <button onClick={saveRanking} disabled={saving}
                className="flex items-center gap-2 px-4 py-2 bg-indigo-600 text-white text-sm rounded-lg hover:bg-indigo-700 disabled:opacity-50 transition-colors">
                <Save size={14} /> {saving ? 'Sauvegarde…' : 'Enregistrer'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
