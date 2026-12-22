'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { Trophy, Plus, Swords, Star, ChevronDown, X, Save, CheckCircle2, Clock, AlertCircle, Medal, BarChart2, Shield, Crown, RefreshCw, Pencil, Trash2 } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { alertMatchAssignment } from '@/lib/emailAlerts';
import ExportShareButtons from '@/components/ExportShareButtons';

// ─── Types ────────────────────────────────────────────────────────────────────
type EventType = 'Kyorugi' | 'Poomsae';
type BracketStage = 'poules' | 'quarts' | 'demis' | 'finale' | 'petite_finale';
type RoundStatus = 'pending' | 'in_progress' | 'completed';

interface Competition {
  id: string;
  name: string;
  type: string;
  status: string;
  date_start: string;
  city: string;
}

interface MatchRound {
  id: string;
  competition_id: string;
  event_type: EventType;
  category: string;
  stage: BracketStage;
  round_number: number;
  status: RoundStatus;
  notes?: string;
  created_at: string;
}

interface MatchScore {
  id: string;
  round_id: string;
  match_number: number;
  athlete_red_id?: string;
  athlete_blue_id?: string;
  athlete_red_name: string;
  athlete_blue_name: string;
  athlete_red_club?: string;
  athlete_blue_club?: string;
  score_red: number;
  score_blue: number;
  penalties_red: number;
  penalties_blue: number;
  winner_side?: '' | 'red' | 'blue' | 'draw';
  winner_athlete_id?: string;
  notes?: string;
  created_at: string;
}

interface PoomsaeRanking {
  id: string;
  round_id: string;
  athlete_id?: string;
  athlete_name: string;
  athlete_club?: string;
  poomsae_name: string;
  score_accuracy: number;
  score_presentation: number;
  score_total: number;
  deductions: number;
  final_score?: number;
  rank_position?: number;
  notes?: string;
  created_at: string;
}

interface BracketEntry {
  id: string;
  competition_id: string;
  event_type: EventType;
  category: string;
  stage: BracketStage;
  position: number;
  athlete_id?: string;
  athlete_name?: string;
  athlete_club?: string;
  is_winner: boolean;
  match_score_id?: string;
}

interface Athlete {
  id: string;
  full_name: string;
  club_name?: string;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────
const stageLabels: Record<BracketStage, string> = {
  poules: 'Poules',
  quarts: 'Quarts de finale',
  demis: 'Demi-finales',
  finale: 'Finale',
  petite_finale: 'Petite finale',
};

const statusConfig: Record<RoundStatus, { label: string; color: string; icon: React.ReactNode }> = {
  pending: { label: 'En attente', color: 'bg-navy-100 text-navy-600', icon: <Clock size={12} /> },
  in_progress: { label: 'En cours', color: 'bg-amber-100 text-amber-700', icon: <AlertCircle size={12} /> },
  completed: { label: 'Terminé', color: 'bg-green-100 text-green-700', icon: <CheckCircle2 size={12} /> },
};

// ─── Main Component ───────────────────────────────────────────────────────────
export default function MatchResultsPage() {
  const supabase = createClient();
  const { toasts, addToast, removeToast } = useToast();

  // State
  const [activeTab, setActiveTab] = useState<EventType>('Kyorugi');
  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [selectedCompetition, setSelectedCompetition] = useState<string>('');
  const [rounds, setRounds] = useState<MatchRound[]>([]);
  const [selectedRound, setSelectedRound] = useState<MatchRound | null>(null);
  const [matchScores, setMatchScores] = useState<MatchScore[]>([]);
  const [poomsaeRankings, setPoomsaeRankings] = useState<PoomsaeRanking[]>([]);
  const [bracketEntries, setBracketEntries] = useState<BracketEntry[]>([]);
  const [athletes, setAthletes] = useState<Athlete[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [view, setView] = useState<'rounds' | 'scores' | 'bracket'>('rounds');

  // Modals
  const [showRoundModal, setShowRoundModal] = useState(false);
  const [showScoreModal, setShowScoreModal] = useState(false);
  const [showPoomsaeModal, setShowPoomsaeModal] = useState(false);
  const [editingScore, setEditingScore] = useState<MatchScore | null>(null);
  const [editingRanking, setEditingRanking] = useState<PoomsaeRanking | null>(null);

  // Forms
  const [roundForm, setRoundForm] = useState({
    category: '', stage: 'poules' as BracketStage, round_number: 1, notes: ''
  });
  const [scoreForm, setScoreForm] = useState({
    match_number: 1,
    athlete_red_name: '', athlete_blue_name: '',
    athlete_red_club: '', athlete_blue_club: '',
    score_red: 0, score_blue: 0,
    penalties_red: 0, penalties_blue: 0,
    winner_side: '' as ('' | 'red' | 'blue' | 'draw'),
    notes: ''
  });
  const [poomsaeForm, setPoomsaeForm] = useState({
    athlete_name: '', athlete_club: '', poomsae_name: '',
    score_accuracy: 0, score_presentation: 0, deductions: 0,
    final_score: 0, rank_position: 1, notes: ''
  });

  // ─── Data Fetching ──────────────────────────────────────────────────────────
  const fetchCompetitions = useCallback(async () => {
    const { data, error } = await supabase
      .from('competitions')
      .select('id, name, type:comp_type, status, date_start, city')
      .order('date_start', { ascending: false });
    if (!error && data) {
      setCompetitions(data);
      if (data.length > 0 && !selectedCompetition) {
        setSelectedCompetition(data[0]?.id);
      }
    }
  }, [supabase]);

  const fetchAthletes = useCallback(async () => {
    const { data } = await supabase
      .from('athletes')
      .select('id, full_name:name, club_name:club')
      .order('name');
    if (data) setAthletes(data);
  }, [supabase]);

  const fetchRounds = useCallback(async () => {
    if (!selectedCompetition) return;
    setLoading(true);
    const { data, error } = await supabase
      .from('match_rounds')
      .select('*')
      .eq('competition_id', selectedCompetition)
      .eq('event_type', activeTab)
      .order('created_at', { ascending: false });
    if (!error && data) setRounds(data);
    setLoading(false);
  }, [supabase, selectedCompetition, activeTab]);

  const fetchMatchScores = useCallback(async (roundId: string) => {
    const { data, error } = await supabase
      .from('match_scores')
      .select('*')
      .eq('round_id', roundId)
      .order('match_number');
    if (!error && data) setMatchScores(data);
  }, [supabase]);

  const fetchPoomsaeRankings = useCallback(async (roundId: string) => {
    const { data, error } = await supabase
      .from('poomsae_rankings')
      .select('*')
      .eq('round_id', roundId)
      .order('rank_position');
    if (!error && data) setPoomsaeRankings(data);
  }, [supabase]);

  const fetchBracket = useCallback(async () => {
    if (!selectedCompetition) return;
    const { data, error } = await supabase
      .from('match_brackets')
      .select('*')
      .eq('competition_id', selectedCompetition)
      .eq('event_type', activeTab)
      .order('stage')
      .order('position');
    if (!error && data) setBracketEntries(data);
  }, [supabase, selectedCompetition, activeTab]);

  useEffect(() => { fetchCompetitions(); fetchAthletes(); }, [fetchCompetitions, fetchAthletes]);
  useEffect(() => { fetchRounds(); fetchBracket(); }, [fetchRounds, fetchBracket]);
  useEffect(() => {
    if (selectedRound) {
      if (activeTab === 'Kyorugi') fetchMatchScores(selectedRound.id);
      else fetchPoomsaeRankings(selectedRound.id);
    }
  }, [selectedRound, activeTab, fetchMatchScores, fetchPoomsaeRankings]);

  // ─── Round CRUD ─────────────────────────────────────────────────────────────
  const handleSaveRound = async () => {
    if (!roundForm.category.trim()) { addToast('Veuillez saisir une catégorie', 'error'); return; }
    setSaving(true);
    const { error } = await supabase.from('match_rounds').insert({
      competition_id: selectedCompetition,
      event_type: activeTab,
      category: roundForm.category,
      stage: roundForm.stage,
      round_number: roundForm.round_number,
      notes: roundForm.notes || null,
    });
    setSaving(false);
    if (error) { addToast('Erreur lors de la création du round', 'error'); return; }
    addToast('Round créé avec succès', 'success');
    setShowRoundModal(false);
    setRoundForm({ category: '', stage: 'poules', round_number: 1, notes: '' });
    fetchRounds();
  };

  const handleDeleteRound = async (id: string) => {
    const { error } = await supabase.from('match_rounds').delete().eq('id', id);
    if (error) { addToast('Erreur lors de la suppression', 'error'); return; }
    addToast('Round supprimé', 'success');
    if (selectedRound?.id === id) { setSelectedRound(null); setView('rounds'); }
    fetchRounds();
  };

  const handleUpdateRoundStatus = async (id: string, status: RoundStatus) => {
    const { error } = await supabase.from('match_rounds').update({ status }).eq('id', id);
    if (error) { addToast('Erreur lors de la mise à jour', 'error'); return; }
    fetchRounds();
    if (selectedRound?.id === id) setSelectedRound(prev => prev ? { ...prev, status } : null);
  };

  // ─── Score CRUD ─────────────────────────────────────────────────────────────
  const handleSaveScore = async () => {
    if (!selectedRound) return;
    if (!scoreForm.athlete_red_name.trim() || !scoreForm.athlete_blue_name.trim()) {
      addToast('Veuillez saisir les noms des deux athlètes', 'error'); return;
    }
    setSaving(true);
    const payload = {
      round_id: selectedRound.id,
      match_number: scoreForm.match_number,
      athlete_red_name: scoreForm.athlete_red_name,
      athlete_blue_name: scoreForm.athlete_blue_name,
      athlete_red_club: scoreForm.athlete_red_club || null,
      athlete_blue_club: scoreForm.athlete_blue_club || null,
      score_red: scoreForm.score_red,
      score_blue: scoreForm.score_blue,
      penalties_red: scoreForm.penalties_red,
      penalties_blue: scoreForm.penalties_blue,
      winner_side: scoreForm.winner_side || null,
      notes: scoreForm.notes || null,
    };
    let saveError: unknown = null;
    if (editingScore) {
      const result = await supabase.from('match_scores').update(payload).eq('id', editingScore.id);
      saveError = result.error;
    } else {
      const result = await supabase.from('match_scores').insert(payload);
      saveError = result.error;
    }
    setSaving(false);
    if (saveError) { addToast('Erreur lors de l\'enregistrement', 'error'); return; }
    addToast(editingScore ? 'Score mis à jour' : 'Score enregistré', 'success');

    // Send match result notification when a winner is set
    if (scoreForm.winner_side && !editingScore) {
      const comp = competitions?.find(c => c.id === selectedCompetition);
      const winnerName = scoreForm.winner_side === 'red'
        ? scoreForm.athlete_red_name
        : scoreForm.winner_side === 'blue'
          ? scoreForm.athlete_blue_name
          : undefined;
      alertMatchAssignment({
        competitionName: comp?.name ?? 'Compétition',
        category:        selectedRound.category,
        stage:           selectedRound.stage,
        athleteRedName:  scoreForm.athlete_red_name,
        athleteBlueName: scoreForm.athlete_blue_name,
        scoreRed:        scoreForm.score_red,
        scoreBlue:       scoreForm.score_blue,
        winnerName,
      });
    }

    setShowScoreModal(false);
    setEditingScore(null);
    resetScoreForm();
    fetchMatchScores(selectedRound.id);
  };

  const handleDeleteScore = async (id: string) => {
    const { error } = await supabase.from('match_scores').delete().eq('id', id);
    if (error) { addToast('Erreur lors de la suppression', 'error'); return; }
    addToast('Score supprimé', 'success');
    if (selectedRound) fetchMatchScores(selectedRound.id);
  };

  const handleSetWinner = async (scoreId: string, side: 'red' | 'blue' | 'draw') => {
    const score = matchScores.find(s => s.id === scoreId);
    if (!score) return;
    const winnerId = side === 'red' ? score.athlete_red_id : side === 'blue' ? score.athlete_blue_id : undefined;
    const { error } = await supabase.from('match_scores').update({
      winner_side: side,
      winner_athlete_id: winnerId || null,
    }).eq('id', scoreId);
    if (error) { addToast('Erreur lors de la sélection du gagnant', 'error'); return; }
    addToast('Gagnant enregistré', 'success');
    if (selectedRound) fetchMatchScores(selectedRound.id);
  };

  // ─── Poomsae CRUD ───────────────────────────────────────────────────────────
  const handleSavePoomsae = async () => {
    if (!selectedRound) return;
    if (!poomsaeForm.athlete_name.trim()) { addToast('Veuillez saisir le nom de l\'athlète', 'error'); return; }
    setSaving(true);
    const payload = {
      round_id: selectedRound.id,
      athlete_name: poomsaeForm.athlete_name,
      athlete_club: poomsaeForm.athlete_club || null,
      poomsae_name: poomsaeForm.poomsae_name,
      score_accuracy: poomsaeForm.score_accuracy,
      score_presentation: poomsaeForm.score_presentation,
      deductions: poomsaeForm.deductions,
      final_score: poomsaeForm.final_score || null,
      rank_position: poomsaeForm.rank_position || null,
      notes: poomsaeForm.notes || null,
    };
    let saveError: unknown = null;
    if (editingRanking) {
      const result = await supabase.from('poomsae_rankings').update(payload).eq('id', editingRanking.id);
      saveError = result.error;
    } else {
      const result = await supabase.from('poomsae_rankings').insert(payload);
      saveError = result.error;
    }
    setSaving(false);
    if (saveError) { addToast('Erreur lors de l\'enregistrement', 'error'); return; }
    addToast(editingRanking ? 'Classement mis à jour' : 'Classement enregistré', 'success');
    setShowPoomsaeModal(false);
    setEditingRanking(null);
    resetPoomsaeForm();
    fetchPoomsaeRankings(selectedRound.id);
  };

  const handleDeleteRanking = async (id: string) => {
    const { error } = await supabase.from('poomsae_rankings').delete().eq('id', id);
    if (error) { addToast('Erreur lors de la suppression', 'error'); return; }
    addToast('Classement supprimé', 'success');
    if (selectedRound) fetchPoomsaeRankings(selectedRound.id);
  };

  // ─── Helpers ────────────────────────────────────────────────────────────────
  const resetScoreForm = () => setScoreForm({
    match_number: (matchScores?.length || 0) + 1,
    athlete_red_name: '', athlete_blue_name: '',
    athlete_red_club: '', athlete_blue_club: '',
    score_red: 0, score_blue: 0, penalties_red: 0, penalties_blue: 0,
    winner_side: '', notes: ''
  });

  const resetPoomsaeForm = () => setPoomsaeForm({
    athlete_name: '', athlete_club: '', poomsae_name: '',
    score_accuracy: 0, score_presentation: 0, deductions: 0,
    final_score: 0, rank_position: (poomsaeRankings?.length || 0) + 1, notes: ''
  });

  const openEditScore = (score: MatchScore) => {
    setEditingScore(score);
    setScoreForm({
      match_number: score.match_number,
      athlete_red_name: score.athlete_red_name,
      athlete_blue_name: score.athlete_blue_name,
      athlete_red_club: score.athlete_red_club || '',
      athlete_blue_club: score.athlete_blue_club || '',
      score_red: score.score_red,
      score_blue: score.score_blue,
      penalties_red: score.penalties_red,
      penalties_blue: score.penalties_blue,
      winner_side: score.winner_side || '',
      notes: score.notes || ''
    });
    setShowScoreModal(true);
  };

  const openEditRanking = (ranking: PoomsaeRanking) => {
    setEditingRanking(ranking);
    setPoomsaeForm({
      athlete_name: ranking.athlete_name,
      athlete_club: ranking.athlete_club || '',
      poomsae_name: ranking.poomsae_name,
      score_accuracy: ranking.score_accuracy,
      score_presentation: ranking.score_presentation,
      deductions: ranking.deductions,
      final_score: ranking.final_score || 0,
      rank_position: ranking.rank_position || 1,
      notes: ranking.notes || ''
    });
    setShowPoomsaeModal(true);
  };

  const selectedComp = competitions?.find(c => c.id === selectedCompetition);

  // ─── Bracket grouped by stage ───────────────────────────────────────────────
  const bracketByStage = bracketEntries?.reduce((acc, entry) => {
    if (!acc[entry.stage]) acc[entry.stage] = [];
    acc[entry.stage].push(entry);
    return acc;
  }, {} as Record<BracketStage, BracketEntry[]>);

  const stageOrder: BracketStage[] = ['poules', 'quarts', 'demis', 'petite_finale', 'finale'];

  // ─── Export data helpers ─────────────────────────────────────────────────────
  const matchSummaryExportRows = matchScores?.map(s => ({
    match: `#${s.match_number}`,
    rouge: s.athlete_red_name,
    club_rouge: s.athlete_red_club || '—',
    score_rouge: s.score_red,
    score_bleu: s.score_blue,
    bleu: s.athlete_blue_name,
    club_bleu: s.athlete_blue_club || '—',
    vainqueur: s.winner_side === 'red' ? s.athlete_red_name : s.winner_side === 'blue' ? s.athlete_blue_name : s.winner_side === 'draw' ? 'Nul' : '—',
    penalites_rouge: s.penalties_red,
    penalites_bleu: s.penalties_blue,
  })) ?? [];

  const matchSummaryColumns = [
    { header: 'Match', key: 'match', width: 14 },
    { header: 'Athlète Rouge', key: 'rouge', width: 30 },
    { header: 'Club Rouge', key: 'club_rouge', width: 28 },
    { header: 'Score Rouge', key: 'score_rouge', width: 20 },
    { header: 'Score Bleu', key: 'score_bleu', width: 20 },
    { header: 'Athlète Bleu', key: 'bleu', width: 30 },
    { header: 'Club Bleu', key: 'club_bleu', width: 28 },
    { header: 'Vainqueur', key: 'vainqueur', width: 30 },
    { header: 'Pén. Rouge', key: 'penalites_rouge', width: 18 },
    { header: 'Pén. Bleu', key: 'penalites_bleu', width: 18 },
  ];

  const poomsaeExportRows = poomsaeRankings?.map(r => ({
    rang: r.rank_position || '—',
    athlete: r.athlete_name,
    club: r.athlete_club || '—',
    poomsae: r.poomsae_name,
    precision: r.score_accuracy?.toFixed(2),
    presentation: r.score_presentation?.toFixed(2),
    deductions: `-${r.deductions?.toFixed(2)}`,
    score_final: r.final_score?.toFixed(2) || r.score_total?.toFixed(2),
  })) ?? [];

  const poomsaeColumns = [
    { header: 'Rang', key: 'rang', width: 14 },
    { header: 'Athlète', key: 'athlete', width: 34 },
    { header: 'Club', key: 'club', width: 30 },
    { header: 'Poomsae', key: 'poomsae', width: 28 },
    { header: 'Précision', key: 'precision', width: 20 },
    { header: 'Présentation', key: 'presentation', width: 22 },
    { header: 'Déductions', key: 'deductions', width: 20 },
    { header: 'Score Final', key: 'score_final', width: 20 },
  ];

  const bracketExportRows = stageOrder
    .filter(s => bracketByStage?.[s]?.length > 0)
    .flatMap(s =>
      (bracketByStage?.[s] ?? []).map(e => ({
        phase: stageLabels[s],
        position: e.position,
        athlete: e.athlete_name || '—',
        club: e.athlete_club || '—',
        vainqueur: e.is_winner ? 'Oui' : 'Non',
      }))
    );

  const bracketColumns = [
    { header: 'Phase', key: 'phase', width: 28 },
    { header: 'Position', key: 'position', width: 18 },
    { header: 'Athlète', key: 'athlete', width: 36 },
    { header: 'Club', key: 'club', width: 30 },
    { header: 'Vainqueur', key: 'vainqueur', width: 20 },
  ];

  // ─── Render ──────────────────────────────────────────────────────────────────
  return (
    <div className="min-h-screen bg-navy-50/30">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <main className="max-w-screen-2xl mx-auto px-4 lg:px-8 xl:px-10 2xl:px-16 py-8">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-8">
          <div>
            <h1 className="text-2xl font-800 text-navy-900 flex items-center gap-2">
              <Trophy size={24} className="text-primary-500" />
              Résultats des Matchs
            </h1>
            <p className="text-sm text-navy-500 mt-1">Scores, classements et brackets Kyorugi / Poomsae</p>
          </div>
          {/* Competition selector */}
          <div className="flex items-center gap-3">
            <div className="relative">
              <select
                value={selectedCompetition}
                onChange={e => { setSelectedCompetition(e.target.value); setSelectedRound(null); setView('rounds'); }}
                className="appearance-none pl-3 pr-8 py-2 rounded-lg border border-navy-200 bg-white text-sm text-navy-700 focus:outline-none focus:ring-2 focus:ring-primary-300"
              >
                <option value="">Sélectionner une compétition</option>
                {competitions?.map(c => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
              <ChevronDown size={14} className="absolute right-2 top-1/2 -translate-y-1/2 text-navy-400 pointer-events-none" />
            </div>
          </div>
        </div>

        {!selectedCompetition ? (
          <div className="bg-white rounded-2xl border border-navy-100 p-16 text-center">
            <Trophy size={48} className="text-navy-200 mx-auto mb-4" />
            <p className="text-navy-500 font-500">Sélectionnez une compétition pour gérer les résultats</p>
          </div>
        ) : (
          <>
            {/* Event Type Tabs */}
            <div className="flex items-center gap-1 bg-white rounded-xl border border-navy-100 p-1 w-fit mb-6">
              {(['Kyorugi', 'Poomsae'] as EventType[]).map(tab => (
                <button
                  key={tab}
                  onClick={() => { setActiveTab(tab); setSelectedRound(null); setView('rounds'); }}
                  className={`flex items-center gap-2 px-5 py-2 rounded-lg text-sm font-600 transition-all ${
                    activeTab === tab
                      ? 'gradient-orange text-white shadow-sm'
                      : 'border-navy-200 bg-white text-navy-600 hover:bg-navy-50'
                  }`}
                >
                  {tab === 'Kyorugi' ? <Swords size={15} /> : <Star size={15} />}
                  {tab}
                </button>
              ))}
            </div>

            {/* View Tabs */}
            <div className="flex items-center gap-2 mb-6">
              {[
                { key: 'rounds', label: 'Rounds', icon: <Clock size={14} /> },
                { key: 'scores', label: activeTab === 'Kyorugi' ? 'Scores' : 'Classements', icon: <BarChart2 size={14} /> },
                { key: 'bracket', label: 'Bracket', icon: <Trophy size={14} /> },
              ].map(v => (
                <button
                  key={v.key}
                  onClick={() => setView(v.key as typeof view)}
                  className={`flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-500 border transition-all ${
                    view === v.key
                      ? 'border-primary-300 bg-primary-50 text-primary-700' :'border-navy-200 bg-white text-navy-600 hover:bg-navy-50'
                  }`}
                >
                  {v.icon}{v.label}
                </button>
              ))}
            </div>

            {/* ── ROUNDS VIEW ── */}
            {view === 'rounds' && (
              <div>
                <div className="flex items-center justify-between mb-4">
                  <h2 className="text-base font-700 text-navy-800">
                    Rounds — {activeTab} · {selectedComp?.name}
                  </h2>
                  <button
                    onClick={() => setShowRoundModal(true)}
                    className="flex items-center gap-2 px-4 py-2 rounded-lg gradient-orange text-white text-sm font-600 hover:opacity-90 transition-all"
                  >
                    <Plus size={15} /> Nouveau round
                  </button>
                </div>

                {loading ? (
                  <div className="bg-white rounded-2xl border border-navy-100 p-12 text-center">
                    <RefreshCw size={24} className="text-navy-300 mx-auto mb-2 animate-spin" />
                    <p className="text-navy-400 text-sm">Chargement...</p>
                  </div>
                ) : rounds?.length === 0 ? (
                  <div className="bg-white rounded-2xl border border-navy-100 p-12 text-center">
                    <Clock size={40} className="text-navy-200 mx-auto mb-3" />
                    <p className="text-navy-500 font-500">Aucun round pour cette compétition</p>
                    <p className="text-navy-400 text-sm mt-1">Créez un round pour commencer à enregistrer les résultats</p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                    {rounds?.map(round => {
                      const sc = statusConfig[round.status];
                      return (
                        <div key={round.id} className="bg-white rounded-2xl border border-navy-100 p-5 hover:border-primary-200 transition-all card-shadow">
                          <div className="flex items-start justify-between mb-3">
                            <div>
                              <p className="font-700 text-navy-800 text-sm">{round.category}</p>
                              <p className="text-xs text-navy-400 mt-0.5">{stageLabels[round.stage]} · Round {round.round_number}</p>
                            </div>
                            <span className={`flex items-center gap-1 px-2 py-1 rounded-full text-xs font-600 ${sc.color}`}>
                              {sc.icon}{sc.label}
                            </span>
                          </div>
                          {round.notes && <p className="text-xs text-navy-500 mb-3 italic">{round.notes}</p>}
                          <div className="flex items-center gap-2 flex-wrap">
                            <button
                              onClick={() => { setSelectedRound(round); setView('scores'); }}
                              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-primary-50 text-primary-700 text-xs font-600 hover:bg-primary-100 transition-all"
                            >
                              <BarChart2 size={12} /> Résultats
                            </button>
                            {round.status !== 'completed' && (
                              <button
                                onClick={() => handleUpdateRoundStatus(round.id, round.status === 'pending' ? 'in_progress' : 'completed')}
                                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-green-50 text-green-700 text-xs font-600 hover:bg-green-100 transition-all"
                              >
                                <CheckCircle2 size={12} />
                                {round.status === 'pending' ? 'Démarrer' : 'Terminer'}
                              </button>
                            )}
                            <button
                              onClick={() => handleDeleteRound(round.id)}
                              className="flex items-center gap-1 px-2 py-1.5 rounded-lg bg-red-50 text-red-500 text-xs hover:bg-red-100 transition-all ml-auto"
                            >
                              <Trash2 size={12} />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* ── SCORES VIEW (Kyorugi) ── */}
            {view === 'scores' && activeTab === 'Kyorugi' && (
              <div>
                {/* Round selector */}
                <div className="flex items-center gap-3 mb-4 flex-wrap">
                  <span className="text-sm text-navy-500 font-500">Round :</span>
                  {rounds?.map(r => (
                    <button
                      key={r.id}
                      onClick={() => setSelectedRound(r)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-600 border transition-all ${
                        selectedRound?.id === r.id
                          ? 'border-primary-400 bg-primary-50 text-primary-700' :'border-navy-200 bg-white text-navy-600 hover:bg-navy-50'
                      }`}
                    >
                      {r.category} · {stageLabels[r.stage]}
                    </button>
                  ))}
                </div>

                {!selectedRound ? (
                  <div className="bg-white rounded-2xl border border-navy-100 p-12 text-center">
                    <Swords size={40} className="text-navy-200 mx-auto mb-3" />
                    <p className="text-navy-500">Sélectionnez un round pour voir les scores</p>
                  </div>
                ) : (
                  <>
                    <div className="flex items-center justify-between mb-4 flex-wrap gap-3">
                      <h2 className="text-base font-700 text-navy-800">
                        Scores — {selectedRound.category} · {stageLabels[selectedRound.stage]}
                      </h2>
                      <div className="flex items-center gap-2 flex-wrap">
                        <ExportShareButtons
                          title={`Résumé Matchs — ${selectedRound.category} · ${stageLabels[selectedRound.stage]}`}
                          eventName={selectedComp?.name}
                          subtitle={`Compétition : ${selectedComp?.name ?? ''} · ${activeTab}`}
                          columns={matchSummaryColumns}
                          rows={matchSummaryExportRows}
                          filename={`matchs-kyorugi-${selectedRound.category}`}
                          size="sm"
                        />
                        <button
                          onClick={() => { resetScoreForm(); setShowScoreModal(true); }}
                          className="flex items-center gap-2 px-4 py-2 rounded-lg gradient-orange text-white text-sm font-600 hover:opacity-90 transition-all"
                        >
                          <Plus size={15} /> Ajouter un match
                        </button>
                      </div>
                    </div>

                    {matchScores?.length === 0 ? (
                      <div className="bg-white rounded-2xl border border-navy-100 p-12 text-center">
                        <Swords size={40} className="text-navy-200 mx-auto mb-3" />
                        <p className="text-navy-500">Aucun match enregistré pour ce round</p>
                      </div>
                    ) : (
                      <div className="space-y-4">
                        {matchScores?.map(score => (
                          <div key={score.id} className="bg-white rounded-2xl border border-navy-100 overflow-hidden card-shadow">
                            <div className="px-5 py-3 border-b border-navy-50 flex items-center justify-between">
                              <span className="text-xs font-600 text-navy-500">Match #{score.match_number}</span>
                              <div className="flex items-center gap-2">
                                <button onClick={() => openEditScore(score)} className="p-1.5 rounded-lg hover:bg-navy-50 text-navy-400 transition-all">
                                  <Pencil size={13} />
                                </button>
                                <button onClick={() => handleDeleteScore(score.id)} className="p-1.5 rounded-lg hover:bg-red-50 text-red-400 transition-all">
                                  <Trash2 size={13} />
                                </button>
                              </div>
                            </div>
                            <div className="p-5">
                              <div className="grid grid-cols-3 gap-4 items-center">
                                {/* Red corner */}
                                <div className={`text-center p-4 rounded-xl ${score.winner_side === 'red' ? 'bg-red-50 border-2 border-red-300' : 'bg-red-50/50'}`}>
                                  <div className="w-8 h-8 rounded-full bg-red-500 mx-auto mb-2 flex items-center justify-center">
                                    <Shield size={14} className="text-white" />
                                  </div>
                                  <p className="font-700 text-navy-800 text-sm">{score.athlete_red_name}</p>
                                  {score.athlete_red_club && <p className="text-xs text-navy-400">{score.athlete_red_club}</p>}
                                  <p className="text-3xl font-800 text-red-600 mt-2">{score.score_red}</p>
                                  {score.penalties_red > 0 && (
                                    <p className="text-xs text-orange-500 mt-1">-{score.penalties_red} pén.</p>
                                  )}
                                  {score.winner_side === 'red' && (
                                    <span className="inline-flex items-center gap-1 mt-2 px-2 py-0.5 rounded-full bg-red-100 text-red-700 text-xs font-700">
                                      <Crown size={10} /> Gagnant
                                    </span>
                                  )}
                                </div>

                                {/* VS */}
                                <div className="text-center">
                                  <p className="text-lg font-800 text-navy-300">VS</p>
                                  {!score.winner_side && (
                                    <div className="mt-3 space-y-1">
                                      <p className="text-xs text-navy-400 font-500 mb-2">Désigner gagnant</p>
                                      <button onClick={() => handleSetWinner(score.id, 'red')} className="w-full px-2 py-1 rounded bg-red-100 text-red-700 text-xs font-600 hover:bg-red-200 transition-all">Rouge</button>
                                      <button onClick={() => handleSetWinner(score.id, 'blue')} className="w-full px-2 py-1 rounded bg-blue-100 text-blue-700 text-xs font-600 hover:bg-blue-200 transition-all">Bleu</button>
                                      <button onClick={() => handleSetWinner(score.id, 'draw')} className="w-full px-2 py-1 rounded bg-navy-100 text-navy-600 text-xs font-600 hover:bg-navy-200 transition-all">Nul</button>
                                    </div>
                                  )}
                                  {score.winner_side && (
                                    <button onClick={() => handleSetWinner(score.id, score.winner_side === 'red' ? 'blue' : 'red')} className="mt-2 text-xs text-navy-400 hover:text-navy-600 underline">Modifier</button>
                                  )}
                                </div>

                                {/* Blue corner */}
                                <div className={`text-center p-4 rounded-xl ${score.winner_side === 'blue' ? 'bg-blue-50 border-2 border-blue-300' : 'bg-blue-50/50'}`}>
                                  <div className="w-8 h-8 rounded-full bg-blue-500 mx-auto mb-2 flex items-center justify-center">
                                    <Shield size={14} className="text-white" />
                                  </div>
                                  <p className="font-700 text-navy-800 text-sm">{score.athlete_blue_name}</p>
                                  {score.athlete_blue_club && <p className="text-xs text-navy-400">{score.athlete_blue_club}</p>}
                                  <p className="text-3xl font-800 text-blue-600 mt-2">{score.score_blue}</p>
                                  {score.penalties_blue > 0 && (
                                    <p className="text-xs text-orange-500 mt-1">-{score.penalties_blue} pén.</p>
                                  )}
                                  {score.winner_side === 'blue' && (
                                    <span className="inline-flex items-center gap-1 mt-2 px-2 py-0.5 rounded-full bg-blue-100 text-blue-700 text-xs font-700">
                                      <Crown size={10} /> Gagnant
                                    </span>
                                  )}
                                </div>
                              </div>
                              {score.notes && <p className="text-xs text-navy-400 mt-3 italic text-center">{score.notes}</p>}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </>
                )}
              </div>
            )}

            {/* ── RANKINGS VIEW (Poomsae) ── */}
            {view === 'scores' && activeTab === 'Poomsae' && (
              <div>
                <div className="flex items-center gap-3 mb-4 flex-wrap">
                  <span className="text-sm text-navy-500 font-500">Round :</span>
                  {rounds?.map(r => (
                    <button
                      key={r.id}
                      onClick={() => setSelectedRound(r)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-600 border transition-all ${
                        selectedRound?.id === r.id
                          ? 'border-primary-400 bg-primary-50 text-primary-700' :'border-navy-200 bg-white text-navy-600 hover:bg-navy-50'
                      }`}
                    >
                      {r.category} · {stageLabels[r.stage]}
                    </button>
                  ))}
                </div>

                {!selectedRound ? (
                  <div className="bg-white rounded-2xl border border-navy-100 p-12 text-center">
                    <Star size={40} className="text-navy-200 mx-auto mb-3" />
                    <p className="text-navy-500">Sélectionnez un round pour voir les classements</p>
                  </div>
                ) : (
                  <>
                    <div className="flex items-center justify-between mb-4 flex-wrap gap-3">
                      <h2 className="text-base font-700 text-navy-800">
                        Classement — {selectedRound.category} · {stageLabels[selectedRound.stage]}
                      </h2>
                      <div className="flex items-center gap-2 flex-wrap">
                        <ExportShareButtons
                          title={`Classement Poomsae — ${selectedRound.category} · ${stageLabels[selectedRound.stage]}`}
                          subtitle={`Compétition : ${selectedComp?.name ?? ''} · Poomsae`}
                          columns={poomsaeColumns}
                          rows={poomsaeExportRows}
                          filename={`classement-poomsae-${selectedRound.category}`}
                          size="sm"
                        />
                        <button
                          onClick={() => { resetPoomsaeForm(); setShowPoomsaeModal(true); }}
                          className="flex items-center gap-2 px-4 py-2 rounded-lg gradient-orange text-white text-sm font-600 hover:opacity-90 transition-all"
                        >
                          <Plus size={15} /> Ajouter un athlète
                        </button>
                      </div>
                    </div>

                    {poomsaeRankings?.length === 0 ? (
                      <div className="bg-white rounded-2xl border border-navy-100 p-12 text-center">
                        <Star size={40} className="text-navy-200 mx-auto mb-3" />
                        <p className="text-navy-500">Aucun classement enregistré</p>
                      </div>
                    ) : (
                      <div className="bg-white rounded-2xl border border-navy-100 overflow-hidden card-shadow">
                        <table className="w-full text-sm">
                          <thead>
                            <tr className="border-b border-navy-100 bg-navy-50/50">
                              <th className="text-left px-5 py-3 text-xs font-700 text-navy-500 uppercase tracking-wide">Rang</th>
                              <th className="text-left px-5 py-3 text-xs font-700 text-navy-500 uppercase tracking-wide">Athlète</th>
                              <th className="text-left px-5 py-3 text-xs font-700 text-navy-500 uppercase tracking-wide">Poomsae</th>
                              <th className="text-center px-4 py-3 text-xs font-700 text-navy-500 uppercase tracking-wide">Précision</th>
                              <th className="text-center px-4 py-3 text-xs font-700 text-navy-500 uppercase tracking-wide">Présentation</th>
                              <th className="text-center px-4 py-3 text-xs font-700 text-navy-500 uppercase tracking-wide">Déductions</th>
                              <th className="text-center px-4 py-3 text-xs font-700 text-navy-500 uppercase tracking-wide">Score Final</th>
                              <th className="px-4 py-3"></th>
                            </tr>
                          </thead>
                          <tbody>
                            {poomsaeRankings?.map((r, idx) => (
                              <tr key={r.id} className={`border-b border-navy-50 hover:bg-navy-50/30 transition-colors ${idx === 0 ? 'bg-amber-50/30' : ''}`}>
                                <td className="px-5 py-4">
                                  <div className={`w-7 h-7 rounded-full flex items-center justify-center font-800 text-sm ${
                                    r.rank_position === 1 ? 'bg-amber-100 text-amber-700' :
                                    r.rank_position === 2 ? 'bg-navy-100 text-navy-600' :
                                    r.rank_position === 3 ? 'bg-orange-100 text-orange-600': 'bg-navy-50 text-navy-500'
                                  }`}>
                                    {r.rank_position || idx + 1}
                                  </div>
                                </td>
                                <td className="px-5 py-4">
                                  <p className="font-600 text-navy-800">{r.athlete_name}</p>
                                  {r.athlete_club && <p className="text-xs text-navy-400">{r.athlete_club}</p>}
                                </td>
                                <td className="px-5 py-4 text-navy-600">{r.poomsae_name}</td>
                                <td className="px-4 py-4 text-center font-600 text-navy-700">{r.score_accuracy?.toFixed(2)}</td>
                                <td className="px-4 py-4 text-center font-600 text-navy-700">{r.score_presentation?.toFixed(2)}</td>
                                <td className="px-4 py-4 text-center text-red-500 font-600">-{r.deductions?.toFixed(2)}</td>
                                <td className="px-4 py-4 text-center">
                                  <span className={`font-800 text-base ${r.rank_position === 1 ? 'text-amber-600' : 'text-navy-800'}`}>
                                    {r.final_score?.toFixed(2) || r.score_total?.toFixed(2)}
                                  </span>
                                </td>
                                <td className="px-4 py-4">
                                  <div className="flex items-center gap-1">
                                    <button onClick={() => openEditRanking(r)} className="p-1.5 rounded hover:bg-navy-100 text-navy-400 transition-all">
                                      <Pencil size={12} />
                                    </button>
                                    <button onClick={() => handleDeleteRanking(r.id)} className="p-1.5 rounded hover:bg-red-50 text-red-400 transition-all">
                                      <Trash2 size={12} />
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </>
                )}
              </div>
            )}

            {/* ── BRACKET VIEW ── */}
            {view === 'bracket' && (
              <div>
                <div className="flex items-center justify-between mb-4 flex-wrap gap-3">
                  <h2 className="text-base font-700 text-navy-800">
                    Bracket Final — {activeTab} · {selectedComp?.name}
                  </h2>
                  <ExportShareButtons
                    title={`Bracket Final — ${activeTab}`}
                    subtitle={`Compétition : ${selectedComp?.name ?? ''}`}
                    columns={bracketColumns}
                    rows={bracketExportRows}
                    filename={`bracket-${activeTab.toLowerCase()}`}
                    size="sm"
                  />
                </div>

                {Object.keys(bracketByStage || {}).length === 0 ? (
                  <div className="bg-white rounded-2xl border border-navy-100 p-12 text-center">
                    <Trophy size={40} className="text-navy-200 mx-auto mb-3" />
                    <p className="text-navy-500">Aucune donnée de bracket disponible</p>
                    <p className="text-navy-400 text-sm mt-1">Les brackets se construisent à partir des scores enregistrés</p>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <div className="flex gap-6 min-w-max pb-4">
                      {stageOrder?.filter(s => bracketByStage?.[s]?.length > 0)?.map(stage => (
                        <div key={stage} className="flex flex-col gap-3">
                          <div className="text-center">
                            <span className="px-3 py-1 rounded-full bg-primary-100 text-primary-700 text-xs font-700">
                              {stageLabels[stage]}
                            </span>
                          </div>
                          <div className="flex flex-col gap-3 justify-center flex-1">
                            {bracketByStage?.[stage]?.map(entry => (
                              <div
                                key={entry.id}
                                className={`w-52 p-3 rounded-xl border-2 transition-all ${
                                  entry.is_winner
                                    ? 'border-amber-300 bg-amber-50' :'border-navy-200 bg-white'
                                }`}
                              >
                                <div className="flex items-center gap-2">
                                  {entry.is_winner && <Crown size={14} className="text-amber-500 shrink-0" />}
                                  <div className="min-w-0">
                                    <p className={`font-700 text-sm truncate ${entry.is_winner ? 'text-amber-700' : 'text-navy-800'}`}>
                                      {entry.athlete_name || '—'}
                                    </p>
                                    {entry.athlete_club && (
                                      <p className="text-xs text-navy-400 truncate">{entry.athlete_club}</p>
                                    )}
                                  </div>
                                </div>
                                <div className="mt-2 flex items-center gap-1">
                                  <span className="text-xs text-navy-400">Pos. {entry.position}</span>
                                  {entry.is_winner && (
                                    <span className="ml-auto text-xs font-700 text-amber-600">🥇 Vainqueur</span>
                                  )}
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Winners summary */}
                {bracketEntries?.some(e => e.is_winner && e.stage === 'finale') && (
                  <div className="mt-6 bg-gradient-to-r from-amber-50 to-orange-50 rounded-2xl border border-amber-200 p-6">
                    <h3 className="font-700 text-amber-800 mb-4 flex items-center gap-2">
                      <Medal size={18} className="text-amber-500" /> Podium Final
                    </h3>
                    <div className="flex flex-wrap gap-4">
                      {bracketEntries?.filter(e => e.is_winner)?.map(winner => (
                        <div key={winner.id} className="flex items-center gap-3 bg-white rounded-xl px-4 py-3 border border-amber-200">
                          <Crown size={20} className="text-amber-500" />
                          <div>
                            <p className="font-700 text-navy-800">{winner.athlete_name}</p>
                            <p className="text-xs text-navy-400">{winner.athlete_club} · {stageLabels[winner.stage]}</p>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </main>

      {/* ── ROUND MODAL ── */}
      {showRoundModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
          <div className="bg-white rounded-2xl w-full max-w-md shadow-2xl">
            <div className="flex items-center justify-between px-6 py-4 border-b border-navy-100">
              <h3 className="font-700 text-navy-800">Nouveau Round</h3>
              <button onClick={() => setShowRoundModal(false)} className="p-1.5 rounded-lg hover:bg-navy-50 text-navy-400">
                <X size={18} />
              </button>
            </div>
            <div className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5">Catégorie *</label>
                <input
                  type="text"
                  value={roundForm.category}
                  onChange={e => setRoundForm(f => ({ ...f, category: e.target.value }))}
                  placeholder="ex: U18 -63kg, Individuel Senior..."
                  className="w-full px-3 py-2 rounded-lg border border-navy-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary-300"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-600 text-navy-600 mb-1.5">Phase</label>
                  <select
                    value={roundForm.stage}
                    onChange={e => setRoundForm(f => ({ ...f, stage: e.target.value as BracketStage }))}
                    className="w-full px-3 py-2 rounded-lg border border-navy-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary-300"
                  >
                    {stageOrder?.map(s => <option key={s} value={s}>{stageLabels[s]}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-600 text-navy-600 mb-1.5">N° Round</label>
                  <input
                    type="number" min={1}
                    value={roundForm.round_number}
                    onChange={e => setRoundForm(f => ({ ...f, round_number: parseInt(e.target.value) || 1 }))}
                    className="w-full px-3 py-2 rounded-lg border border-navy-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary-300"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5">Notes</label>
                <textarea
                  value={roundForm.notes}
                  onChange={e => setRoundForm(f => ({ ...f, notes: e.target.value }))}
                  rows={2}
                  className="w-full px-3 py-2 rounded-lg border border-navy-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary-300 resize-none"
                />
              </div>
            </div>
            <div className="flex justify-end gap-3 px-6 py-4 border-t border-navy-100 sticky bottom-0 bg-white">
              <button onClick={() => setShowRoundModal(false)} className="px-4 py-2 rounded-lg border border-navy-200 text-sm text-navy-600 hover:bg-navy-50">Annuler</button>
              <button onClick={handleSaveRound} disabled={saving} className="flex items-center gap-2 px-5 py-2 rounded-lg gradient-orange text-white text-sm font-600 hover:opacity-90 disabled:opacity-60">
                <Save size={14} />{saving ? 'Enregistrement...' : 'Créer'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── SCORE MODAL (Kyorugi) ── */}
      {showScoreModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
          <div className="bg-white rounded-2xl w-full max-w-lg shadow-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between px-6 py-4 border-b border-navy-100 sticky top-0 bg-white">
              <h3 className="font-700 text-navy-800">{editingScore ? 'Modifier le score' : 'Nouveau match'}</h3>
              <button onClick={() => { setShowScoreModal(false); setEditingScore(null); }} className="p-1.5 rounded-lg hover:bg-navy-50 text-navy-400">
                <X size={18} />
              </button>
            </div>
            <div className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5">N° Match</label>
                <input type="number" min={1} value={scoreForm.match_number}
                  onChange={e => setScoreForm(f => ({ ...f, match_number: parseInt(e.target.value) || 1 }))}
                  className="w-24 px-3 py-2 rounded-lg border border-navy-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary-300" />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-3">
                  <p className="text-xs font-700 text-red-600 uppercase tracking-wide flex items-center gap-1"><span className="w-3 h-3 rounded-full bg-red-500 inline-block" /> Coin Rouge</p>
                  <input type="text" placeholder="Nom athlète *" value={scoreForm.athlete_red_name}
                    onChange={e => setScoreForm(f => ({ ...f, athlete_red_name: e.target.value }))}
                    className="w-full px-3 py-2 rounded-lg border border-navy-200 text-sm focus:outline-none focus:ring-2 focus:ring-red-200" />
                  <input type="text" placeholder="Club" value={scoreForm.athlete_red_club}
                    onChange={e => setScoreForm(f => ({ ...f, athlete_red_club: e.target.value }))}
                    className="w-full px-3 py-2 rounded-lg border border-navy-200 text-sm focus:outline-none focus:ring-2 focus:ring-red-200" />
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="text-xs text-navy-500">Score</label>
                      <input type="number" min={0} value={scoreForm.score_red}
                        onChange={e => setScoreForm(f => ({ ...f, score_red: parseInt(e.target.value) || 0 }))}
                        className="w-full px-3 py-2 rounded-lg border border-navy-200 text-sm focus:outline-none focus:ring-2 focus:ring-red-200" />
                    </div>
                    <div>
                      <label className="text-xs text-navy-500">Pénalités</label>
                      <input type="number" min={0} value={scoreForm.penalties_red}
                        onChange={e => setScoreForm(f => ({ ...f, penalties_red: parseInt(e.target.value) || 0 }))}
                        className="w-full px-3 py-2 rounded-lg border border-navy-200 text-sm focus:outline-none focus:ring-2 focus:ring-red-200" />
                    </div>
                  </div>
                </div>
                <div className="space-y-3">
                  <p className="text-xs font-700 text-blue-600 uppercase tracking-wide flex items-center gap-1"><span className="w-3 h-3 rounded-full bg-blue-500 inline-block" /> Coin Bleu</p>
                  <input type="text" placeholder="Nom athlète *" value={scoreForm.athlete_blue_name}
                    onChange={e => setScoreForm(f => ({ ...f, athlete_blue_name: e.target.value }))}
                    className="w-full px-3 py-2 rounded-lg border border-navy-200 text-sm focus:outline-none focus:ring-2 focus:ring-blue-200" />
                  <input type="text" placeholder="Club" value={scoreForm.athlete_blue_club}
                    onChange={e => setScoreForm(f => ({ ...f, athlete_blue_club: e.target.value }))}
                    className="w-full px-3 py-2 rounded-lg border border-navy-200 text-sm focus:outline-none focus:ring-2 focus:ring-blue-200" />
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="text-xs text-navy-500">Score</label>
                      <input type="number" min={0} value={scoreForm.score_blue}
                        onChange={e => setScoreForm(f => ({ ...f, score_blue: parseInt(e.target.value) || 0 }))}
                        className="w-full px-3 py-2 rounded-lg border border-navy-200 text-sm focus:outline-none focus:ring-2 focus:ring-blue-200" />
                    </div>
                    <div>
                      <label className="text-xs text-navy-500">Pénalités</label>
                      <input type="number" min={0} value={scoreForm.penalties_blue}
                        onChange={e => setScoreForm(f => ({ ...f, penalties_blue: parseInt(e.target.value) || 0 }))}
                        className="w-full px-3 py-2 rounded-lg border border-navy-200 text-sm focus:outline-none focus:ring-2 focus:ring-blue-200" />
                    </div>
                  </div>
                </div>
              </div>
              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5">Gagnant</label>
                <div className="flex gap-2">
                  {(['red', 'blue', 'draw'] as const).map(side => (
                    <button key={side} onClick={() => setScoreForm(f => ({ ...f, winner_side: f.winner_side === side ? '' : side }))}
                      className={`flex-1 py-2 rounded-lg text-xs font-600 border transition-all ${
                        scoreForm.winner_side === side
                          ? side === 'red' ? 'bg-red-500 text-white border-red-500'
                            : side === 'blue'? 'bg-blue-500 text-white border-blue-500' :'bg-navy-500 text-white border-navy-500' :'border-navy-200 text-navy-600 hover:bg-navy-50'
                      }`}>
                      {side === 'red' ? 'Rouge' : side === 'blue' ? 'Bleu' : 'Nul'}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5">Notes</label>
                <textarea value={scoreForm.notes} onChange={e => setScoreForm(f => ({ ...f, notes: e.target.value }))}
                  rows={2} className="w-full px-3 py-2 rounded-lg border border-navy-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary-300 resize-none" />
              </div>
            </div>
            <div className="flex justify-end gap-3 px-6 py-4 border-t border-navy-100 sticky bottom-0 bg-white">
              <button onClick={() => { setShowScoreModal(false); setEditingScore(null); }} className="px-4 py-2 rounded-lg border border-navy-200 text-sm text-navy-600 hover:bg-navy-50">Annuler</button>
              <button onClick={handleSaveScore} disabled={saving} className="flex items-center gap-2 px-5 py-2 rounded-lg gradient-orange text-white text-sm font-600 hover:opacity-90 disabled:opacity-60">
                <Save size={14} />{saving ? 'Enregistrement...' : editingScore ? 'Mettre à jour' : 'Enregistrer'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── POOMSAE MODAL ── */}
      {showPoomsaeModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
          <div className="bg-white rounded-2xl w-full max-w-md shadow-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between px-6 py-4 border-b border-navy-100 sticky top-0 bg-white">
              <h3 className="font-700 text-navy-800">{editingRanking ? 'Modifier le classement' : 'Ajouter un athlète'}</h3>
              <button onClick={() => { setShowPoomsaeModal(false); setEditingRanking(null); }} className="p-1.5 rounded-lg hover:bg-navy-50 text-navy-400">
                <X size={18} />
              </button>
            </div>
            <div className="p-6 space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-600 text-navy-600 mb-1.5">Nom athlète *</label>
                  <input type="text" value={poomsaeForm.athlete_name}
                    onChange={e => setPoomsaeForm(f => ({ ...f, athlete_name: e.target.value }))}
                    className="w-full px-3 py-2 rounded-lg border border-navy-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary-300" />
                </div>
                <div>
                  <label className="block text-xs font-600 text-navy-600 mb-1.5">Club</label>
                  <input type="text" value={poomsaeForm.athlete_club}
                    onChange={e => setPoomsaeForm(f => ({ ...f, athlete_club: e.target.value }))}
                    className="w-full px-3 py-2 rounded-lg border border-navy-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary-300" />
                </div>
              </div>
              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5">Poomsae exécuté</label>
                <input type="text" placeholder="ex: Taegeuk 7, Koryo..." value={poomsaeForm.poomsae_name}
                  onChange={e => setPoomsaeForm(f => ({ ...f, poomsae_name: e.target.value }))}
                  className="w-full px-3 py-2 rounded-lg border border-navy-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary-300" />
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-600 text-navy-600 mb-1.5">Précision</label>
                  <input type="number" step="0.01" min={0} max={10} value={poomsaeForm.score_accuracy}
                    onChange={e => setPoomsaeForm(f => ({ ...f, score_accuracy: parseFloat(e.target.value) || 0 }))}
                    className="w-full px-3 py-2 rounded-lg border border-navy-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary-300" />
                </div>
                <div>
                  <label className="block text-xs font-600 text-navy-600 mb-1.5">Présentation</label>
                  <input type="number" step="0.01" min={0} max={10} value={poomsaeForm.score_presentation}
                    onChange={e => setPoomsaeForm(f => ({ ...f, score_presentation: parseFloat(e.target.value) || 0 }))}
                    className="w-full px-3 py-2 rounded-lg border border-navy-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary-300" />
                </div>
                <div>
                  <label className="block text-xs font-600 text-navy-600 mb-1.5">Déductions</label>
                  <input type="number" step="0.01" min={0} value={poomsaeForm.deductions}
                    onChange={e => setPoomsaeForm(f => ({ ...f, deductions: parseFloat(e.target.value) || 0 }))}
                    className="w-full px-3 py-2 rounded-lg border border-navy-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary-300" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-600 text-navy-600 mb-1.5">Score final</label>
                  <input type="number" step="0.01" min={0} value={poomsaeForm.final_score}
                    onChange={e => setPoomsaeForm(f => ({ ...f, final_score: parseFloat(e.target.value) || 0 }))}
                    className="w-full px-3 py-2 rounded-lg border border-navy-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary-300" />
                </div>
                <div>
                  <label className="block text-xs font-600 text-navy-600 mb-1.5">Classement</label>
                  <input type="number" min={1} value={poomsaeForm.rank_position}
                    onChange={e => setPoomsaeForm(f => ({ ...f, rank_position: parseInt(e.target.value) || 1 }))}
                    className="w-full px-3 py-2 rounded-lg border border-navy-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary-300" />
                </div>
              </div>
              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5">Notes</label>
                <textarea value={poomsaeForm.notes} onChange={e => setPoomsaeForm(f => ({ ...f, notes: e.target.value }))}
                  rows={2} className="w-full px-3 py-2 rounded-lg border border-navy-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary-300 resize-none" />
              </div>
            </div>
            <div className="flex justify-end gap-3 px-6 py-4 border-t border-navy-100 sticky bottom-0 bg-white">
              <button onClick={() => { setShowPoomsaeModal(false); setEditingRanking(null); }} className="px-4 py-2 rounded-lg border border-navy-200 text-sm text-navy-600 hover:bg-navy-50">Annuler</button>
              <button onClick={handleSavePoomsae} disabled={saving} className="flex items-center gap-2 px-5 py-2 rounded-lg gradient-orange text-white text-sm font-600 hover:opacity-90 disabled:opacity-60">
                <Save size={14} />{saving ? 'Enregistrement...' : editingRanking ? 'Mettre à jour' : 'Enregistrer'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
