'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useStaffGuard } from '@/hooks/useStaffGuard';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { Trophy, Plus, Search, X, Save, Pencil, Trash2, RefreshCw, Medal, Swords, ArrowRight, Shield,  } from 'lucide-react';

// ─── Types ────────────────────────────────────────────────────────────────────
type WinnerSide = 'red' | 'blue' | 'draw';
type EventType = 'Kyorugi' | 'Poomsae';
type BracketStage = 'poules' | 'quarts' | 'demis' | 'finale' | 'petite_finale';

interface Competition {
  id: string;
  name: string;
  type: string;
  status: string;
  date_start: string;
}

interface CompetitionOutcome {
  id: string;
  competitionId: string;
  competitionName?: string;
  eventType: EventType;
  category: string;
  stage: BracketStage;
  matchNumber: number;
  athleteRedName: string;
  athleteBlueName: string;
  athleteRedClub: string;
  athleteBlueClub: string;
  scoreRed: number;
  scoreBlue: number;
  penaltiesRed: number;
  penaltiesBlue: number;
  winnerSide: WinnerSide | null;
  winnerName: string;
  winnerClub: string;
  notes: string;
  isFinal: boolean;
  submittedBy: string | null;
  submittedRole: string | null;
  createdAt: string;
}

interface BracketProgression {
  id: string;
  competitionId: string;
  category: string;
  fromStage: string;
  toStage: string;
  athleteName: string;
  athleteClub: string;
  isChampion: boolean;
  advancedAt: string;
}

const stageLabels: Record<string, string> = {
  poules: 'Poules',
  quarts: 'Quarts de finale',
  demis: 'Demi-finales',
  finale: 'Finale',
  petite_finale: 'Petite finale',
};

const stageOrder: BracketStage[] = ['poules', 'quarts', 'demis', 'petite_finale', 'finale'];

const nextStage: Record<BracketStage, BracketStage | null> = {
  poules: 'quarts',
  quarts: 'demis',
  demis: 'finale',
  petite_finale: null,
  finale: null,
};

const winnerColors: Record<string, string> = {
  red: 'bg-red-100 text-red-700 border-red-200',
  blue: 'bg-blue-100 text-blue-700 border-blue-200',
  draw: 'bg-gray-100 text-gray-600 border-gray-200',
};

const winnerLabels: Record<string, string> = {
  red: 'Rouge gagne',
  blue: 'Bleu gagne',
  draw: 'Match nul',
};

function mapOutcome(row: any): CompetitionOutcome {
  return {
    id: row.id,
    competitionId: row.competition_id,
    competitionName: row.competitions?.name,
    eventType: row.event_type as EventType,
    category: row.category,
    stage: row.stage as BracketStage,
    matchNumber: row.match_number,
    athleteRedName: row.athlete_red_name,
    athleteBlueName: row.athlete_blue_name || '',
    athleteRedClub: row.athlete_red_club || '',
    athleteBlueClub: row.athlete_blue_club || '',
    scoreRed: row.score_red,
    scoreBlue: row.score_blue,
    penaltiesRed: row.penalties_red,
    penaltiesBlue: row.penalties_blue,
    winnerSide: row.winner_side || null,
    winnerName: row.winner_name || '',
    winnerClub: row.winner_club || '',
    notes: row.notes || '',
    isFinal: row.is_final,
    submittedBy: row.submitted_by,
    submittedRole: row.submitted_role,
    createdAt: row.created_at,
  };
}

function mapProgression(row: any): BracketProgression {
  return {
    id: row.id,
    competitionId: row.competition_id,
    category: row.category,
    fromStage: row.from_stage,
    toStage: row.to_stage,
    athleteName: row.athlete_name,
    athleteClub: row.athlete_club || '',
    isChampion: row.is_champion,
    advancedAt: row.advanced_at,
  };
}

// ─── Main Component ───────────────────────────────────────────────────────────
export default function CompetitionOutcomesPage() {
  const supabase = createClient();
  const { user, profile, role, isSuperAdmin } = useAuth();
  const { isAuthorized, isLoading: guardLoading } = useStaffGuard();
  const { toasts, addToast, removeToast } = useToast();

  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [outcomes, setOutcomes] = useState<CompetitionOutcome[]>([]);
  const [progressions, setProgressions] = useState<BracketProgression[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [activeTab, setActiveTab] = useState<'outcomes' | 'bracket'>('outcomes');

  // Filters
  const [filterCompetition, setFilterCompetition] = useState('');
  const [filterStage, setFilterStage] = useState('');
  const [filterEventType, setFilterEventType] = useState<EventType | ''>('');
  const [searchQuery, setSearchQuery] = useState('');

  // Modal
  const [showModal, setShowModal] = useState(false);
  const [editingOutcome, setEditingOutcome] = useState<CompetitionOutcome | null>(null);
  const [showProgressionModal, setShowProgressionModal] = useState(false);

  // Form state
  const emptyForm = {
    competition_id: '',
    event_type: 'Kyorugi' as EventType,
    category: '',
    stage: 'poules' as BracketStage,
    match_number: 1,
    athlete_red_name: '',
    athlete_blue_name: '',
    athlete_red_club: '',
    athlete_blue_club: '',
    score_red: 0,
    score_blue: 0,
    penalties_red: 0,
    penalties_blue: 0,
    winner_side: '' as WinnerSide | '',
    winner_name: '',
    winner_club: '',
    notes: '',
    is_final: false,
  };
  const [form, setForm] = useState(emptyForm);

  // Progression form
  const emptyProgForm = {
    competition_id: '',
    outcome_id: '',
    event_type: 'Kyorugi' as EventType,
    category: '',
    from_stage: 'poules' as BracketStage,
    to_stage: 'quarts' as BracketStage,
    athlete_name: '',
    athlete_club: '',
    position: 1,
    is_champion: false,
  };
  const [progForm, setProgForm] = useState(emptyProgForm);

  // ─── Fetch ──────────────────────────────────────────────────────────────────
  const fetchCompetitions = useCallback(async () => {
    const { data } = await supabase
      .from('competitions')
      .select('id, name, type:comp_type, status, date_start')
      .order('date_start', { ascending: false });
    if (data) setCompetitions(data);
  }, [supabase]);

  const fetchOutcomes = useCallback(async () => {
    setLoading(true);
    const { data, error } = await supabase
      .from('competition_outcomes')
      .select('*, competitions(name)')
      .order('created_at', { ascending: false });
    if (!error && data) setOutcomes(data.map(mapOutcome));
    setLoading(false);
  }, [supabase]);

  const fetchProgressions = useCallback(async () => {
    const { data, error } = await supabase
      .from('bracket_progressions')
      .select('*')
      .order('advanced_at', { ascending: false });
    if (!error && data) setProgressions(data.map(mapProgression));
  }, [supabase]);

  useEffect(() => {
    fetchCompetitions();
    fetchOutcomes();
    fetchProgressions();
  }, [fetchCompetitions, fetchOutcomes, fetchProgressions]);

  // ─── Real-time sync ─────────────────────────────────────────────────────────
  useEffect(() => {
    const channel = supabase
      .channel('competition_outcomes_realtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'competition_outcomes' }, () => {
        fetchOutcomes();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'bracket_progressions' }, () => {
        fetchProgressions();
      })
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [supabase, fetchOutcomes, fetchProgressions]);

  // ─── Auto-fill winner ───────────────────────────────────────────────────────
  useEffect(() => {
    if (form.winner_side === 'red') {
      setForm((f) => ({ ...f, winner_name: f.athlete_red_name, winner_club: f.athlete_red_club }));
    } else if (form.winner_side === 'blue') {
      setForm((f) => ({ ...f, winner_name: f.athlete_blue_name, winner_club: f.athlete_blue_club }));
    } else if (form.winner_side === 'draw') {
      setForm((f) => ({ ...f, winner_name: '', winner_club: '' }));
    }
  }, [form.winner_side, form.athlete_red_name, form.athlete_blue_name, form.athlete_red_club, form.athlete_blue_club]);

  // ─── Filtered outcomes ──────────────────────────────────────────────────────
  const filtered = outcomes.filter((o) => {
    if (filterCompetition && o.competitionId !== filterCompetition) return false;
    if (filterStage && o.stage !== filterStage) return false;
    if (filterEventType && o.eventType !== filterEventType) return false;
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      if (
        !o.athleteRedName.toLowerCase().includes(q) &&
        !o.athleteBlueName.toLowerCase().includes(q) &&
        !(o.competitionName || '').toLowerCase().includes(q) &&
        !o.category.toLowerCase().includes(q)
      ) return false;
    }
    return true;
  });

  const filteredProgressions = progressions.filter((p) => {
    if (filterCompetition && p.competitionId !== filterCompetition) return false;
    return true;
  });

  // ─── Save outcome ───────────────────────────────────────────────────────────
  const handleSave = async () => {
    if (!form.competition_id) { addToast('Veuillez sélectionner une compétition', 'error'); return; }
    if (!form.category.trim()) { addToast('Veuillez saisir la catégorie', 'error'); return; }
    if (!form.athlete_red_name.trim()) { addToast('Veuillez saisir le nom de l\'athlète rouge', 'error'); return; }
    if (form.event_type === 'Kyorugi' && !form.athlete_blue_name.trim()) {
      addToast('Veuillez saisir le nom de l\'athlète bleu', 'error'); return;
    }
    setSaving(true);
    const payload = {
      competition_id: form.competition_id,
      event_type: form.event_type,
      category: form.category.trim(),
      stage: form.stage,
      match_number: Number(form.match_number),
      athlete_red_name: form.athlete_red_name.trim(),
      athlete_blue_name: form.athlete_blue_name.trim() || null,
      athlete_red_club: form.athlete_red_club.trim() || null,
      athlete_blue_club: form.athlete_blue_club.trim() || null,
      score_red: Number(form.score_red),
      score_blue: Number(form.score_blue),
      penalties_red: Number(form.penalties_red),
      penalties_blue: Number(form.penalties_blue),
      winner_side: form.winner_side || null,
      winner_name: form.winner_name.trim() || null,
      winner_club: form.winner_club.trim() || null,
      notes: form.notes.trim() || null,
      is_final: form.is_final,
      submitted_by: user?.id || null,
      submitted_role: role || null,
    };

    let saveError: any;
    if (editingOutcome) {
      const { error } = await supabase.from('competition_outcomes').update(payload).eq('id', editingOutcome.id);
      saveError = error;
    } else {
      const { error } = await supabase.from('competition_outcomes').insert(payload);
      saveError = error;
    }

    if (!saveError && form.winner_name && form.is_final) {
      // Insert notification for result update
      await supabase.from('notifications').insert({
        user_id: user?.id,
        type: 'match_result',
        priority: 'high',
        title: `Résultat final — ${form.category}`,
        message: `Vainqueur: ${form.winner_name} (${stageLabels[form.stage]})`,
        source_type: 'competition_outcome',
        role_target: null,
      });
    }

    setSaving(false);
    if (saveError) { addToast('Erreur lors de la sauvegarde: ' + saveError.message, 'error'); return; }
    addToast(editingOutcome ? 'Résultat mis à jour' : 'Résultat enregistré avec succès', 'success');
    setShowModal(false);
    setEditingOutcome(null);
    setForm(emptyForm);
  };

  const handleEdit = (outcome: CompetitionOutcome) => {
    setEditingOutcome(outcome);
    setForm({
      competition_id: outcome.competitionId,
      event_type: outcome.eventType,
      category: outcome.category,
      stage: outcome.stage,
      match_number: outcome.matchNumber,
      athlete_red_name: outcome.athleteRedName,
      athlete_blue_name: outcome.athleteBlueName,
      athlete_red_club: outcome.athleteRedClub,
      athlete_blue_club: outcome.athleteBlueClub,
      score_red: outcome.scoreRed,
      score_blue: outcome.scoreBlue,
      penalties_red: outcome.penaltiesRed,
      penalties_blue: outcome.penaltiesBlue,
      winner_side: outcome.winnerSide || '',
      winner_name: outcome.winnerName,
      winner_club: outcome.winnerClub,
      notes: outcome.notes,
      is_final: outcome.isFinal,
    });
    setShowModal(true);
  };

  const handleDelete = async (id: string) => {
    if (!confirm('Supprimer ce résultat ?')) return;
    const { error } = await supabase.from('competition_outcomes').delete().eq('id', id);
    if (error) { addToast('Erreur lors de la suppression', 'error'); return; }
    addToast('Résultat supprimé', 'success');
  };

  // ─── Save progression ───────────────────────────────────────────────────────
  const handleSaveProgression = async () => {
    if (!progForm.competition_id || !progForm.athlete_name.trim() || !progForm.category.trim()) {
      addToast('Veuillez remplir tous les champs obligatoires', 'error'); return;
    }
    setSaving(true);
    const payload = {
      competition_id: progForm.competition_id,
      event_type: progForm.event_type,
      category: progForm.category.trim(),
      from_stage: progForm.from_stage,
      to_stage: progForm.to_stage,
      athlete_name: progForm.athlete_name.trim(),
      athlete_club: progForm.athlete_club.trim() || null,
      position: Number(progForm.position),
      is_champion: progForm.is_champion,
      recorded_by: user?.id || null,
    };
    const { error } = await supabase.from('bracket_progressions').insert(payload);

    if (!error && progForm.is_champion) {
      await supabase.from('notifications').insert({
        user_id: user?.id,
        type: 'competition',
        priority: 'high',
        title: `Champion — ${progForm.category}`,
        message: `${progForm.athlete_name} est champion(ne) de la catégorie ${progForm.category}`,
        source_type: 'bracket_progression',
        role_target: null,
      });
    }

    setSaving(false);
    if (error) { addToast('Erreur: ' + error.message, 'error'); return; }
    addToast('Progression enregistrée', 'success');
    setShowProgressionModal(false);
    setProgForm(emptyProgForm);
  };

  const canSubmit = isSuperAdmin || role === 'arbitre' || role === 'coach' || role === 'federation' || profile?.isSuperAdmin;

  return (
    <div className="min-h-screen bg-gray-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-8">
          <div>
            <h1 className="text-2xl font-bold text-navy-900 flex items-center gap-2">
              <Trophy className="text-primary-600" size={28} />
              Résultats & Progressions
            </h1>
            <p className="text-gray-500 mt-1 text-sm">
              Soumission des résultats de compétition et progression dans les tableaux
            </p>
          </div>
          {canSubmit && (
            <div className="flex gap-2">
              <button
                onClick={() => { setProgForm(emptyProgForm); setShowProgressionModal(true); }}
                className="flex items-center gap-2 px-4 py-2 bg-white border border-gray-200 text-navy-700 rounded-lg hover:bg-gray-50 transition-colors text-sm font-medium"
              >
                <ArrowRight size={16} />
                Progression
              </button>
              <button
                onClick={() => { setEditingOutcome(null); setForm(emptyForm); setShowModal(true); }}
                className="flex items-center gap-2 px-4 py-2 bg-primary-600 text-white rounded-lg hover:bg-primary-700 transition-colors text-sm font-medium"
              >
                <Plus size={16} />
                Nouveau résultat
              </button>
            </div>
          )}
        </div>

        {/* Role badge */}
        {role && (
          <div className="mb-6 flex items-center gap-2">
            <Shield size={14} className="text-navy-500" />
            <span className="text-xs text-navy-600 font-medium capitalize bg-navy-50 px-2 py-1 rounded-full border border-navy-100">
              Connecté en tant que : {role}
            </span>
            {!canSubmit && (
              <span className="text-xs text-amber-600 bg-amber-50 px-2 py-1 rounded-full border border-amber-100">
                Lecture seule — soumission réservée aux arbitres et coaches
              </span>
            )}
          </div>
        )}

        {/* Tabs */}
        <div className="flex gap-1 bg-white border border-gray-200 rounded-xl p-1 mb-6 w-fit">
          {(['outcomes', 'bracket'] as const).map((tab) => (
            <button
              key={tab}
              onClick={() => setActiveTab(tab)}
              className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
                activeTab === tab
                  ? 'bg-primary-600 text-white shadow-sm'
                  : 'text-gray-600 hover:text-gray-900 hover:bg-gray-50'
              }`}
            >
              {tab === 'outcomes' ? (
                <span className="flex items-center gap-2"><Swords size={14} /> Résultats ({outcomes.length})</span>
              ) : (
                <span className="flex items-center gap-2"><ArrowRight size={14} /> Progressions ({progressions.length})</span>
              )}
            </button>
          ))}
        </div>

        {/* Filters */}
        <div className="bg-white rounded-xl border border-gray-200 p-4 mb-6">
          <div className="flex flex-wrap gap-3 items-center">
            <div className="relative flex-1 min-w-[200px]">
              <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
              <input
                type="text"
                placeholder="Rechercher athlète, compétition..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-9 pr-4 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-300"
              />
            </div>
            <select
              value={filterCompetition}
              onChange={(e) => setFilterCompetition(e.target.value)}
              className="px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white"
            >
              <option value="">Toutes les compétitions</option>
              {competitions.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
            {activeTab === 'outcomes' && (
              <>
                <select
                  value={filterStage}
                  onChange={(e) => setFilterStage(e.target.value)}
                  className="px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white"
                >
                  <option value="">Tous les stades</option>
                  {stageOrder.map((s) => (
                    <option key={s} value={s}>{stageLabels[s]}</option>
                  ))}
                </select>
                <select
                  value={filterEventType}
                  onChange={(e) => setFilterEventType(e.target.value as EventType | '')}
                  className="px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white"
                >
                  <option value="">Tous les types</option>
                  <option value="Kyorugi">Kyorugi</option>
                  <option value="Poomsae">Poomsae</option>
                </select>
              </>
            )}
            <button
              onClick={() => { setFilterCompetition(''); setFilterStage(''); setFilterEventType(''); setSearchQuery(''); }}
              className="flex items-center gap-1 px-3 py-2 text-gray-500 hover:text-gray-700 text-sm"
            >
              <X size={14} /> Réinitialiser
            </button>
          </div>
        </div>

        {/* Outcomes Tab */}
        {activeTab === 'outcomes' && (
          <div className="space-y-3">
            {loading ? (
              <div className="flex items-center justify-center py-16">
                <RefreshCw size={24} className="animate-spin text-primary-500" />
              </div>
            ) : filtered.length === 0 ? (
              <div className="bg-white rounded-xl border border-gray-200 p-12 text-center">
                <Trophy size={40} className="mx-auto text-gray-300 mb-3" />
                <p className="text-gray-500 font-medium">Aucun résultat trouvé</p>
                <p className="text-gray-400 text-sm mt-1">
                  {canSubmit ? 'Cliquez sur "Nouveau résultat" pour commencer' : 'Aucun résultat disponible pour le moment'}
                </p>
              </div>
            ) : (
              filtered.map((outcome) => (
                <div key={outcome.id} className="bg-white rounded-xl border border-gray-200 p-5 hover:shadow-sm transition-shadow">
                  <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
                    <div className="flex-1">
                      <div className="flex flex-wrap items-center gap-2 mb-2">
                        <span className="text-xs font-medium bg-navy-50 text-navy-700 px-2 py-0.5 rounded-full border border-navy-100">
                          {outcome.eventType}
                        </span>
                        <span className="text-xs font-medium bg-gray-100 text-gray-600 px-2 py-0.5 rounded-full">
                          {stageLabels[outcome.stage]}
                        </span>
                        <span className="text-xs text-gray-500">{outcome.category}</span>
                        {outcome.isFinal && (
                          <span className="text-xs font-medium bg-amber-100 text-amber-700 px-2 py-0.5 rounded-full border border-amber-200">
                            <Medal size={10} className="inline mr-1" />Final
                          </span>
                        )}
                        {outcome.competitionName && (
                          <span className="text-xs text-gray-400">— {outcome.competitionName}</span>
                        )}
                      </div>

                      {/* Score display */}
                      <div className="flex items-center gap-4 mt-3">
                        <div className={`flex-1 text-center p-3 rounded-lg border ${outcome.winnerSide === 'red' ? 'bg-red-50 border-red-200' : 'bg-gray-50 border-gray-200'}`}>
                          <p className="text-xs text-gray-500 mb-1">Rouge</p>
                          <p className="font-semibold text-gray-900 text-sm">{outcome.athleteRedName}</p>
                          {outcome.athleteRedClub && <p className="text-xs text-gray-400">{outcome.athleteRedClub}</p>}
                          <p className="text-2xl font-bold text-red-600 mt-1">{outcome.scoreRed}</p>
                          {outcome.penaltiesRed > 0 && <p className="text-xs text-red-400">-{outcome.penaltiesRed} pén.</p>}
                        </div>
                        <div className="text-center">
                          <p className="text-xs text-gray-400 mb-1">Match {outcome.matchNumber}</p>
                          <span className="text-lg font-bold text-gray-400">VS</span>
                          {outcome.winnerSide && (
                            <div className={`mt-2 text-xs font-medium px-2 py-1 rounded-full border ${winnerColors[outcome.winnerSide]}`}>
                              {winnerLabels[outcome.winnerSide]}
                            </div>
                          )}
                        </div>
                        <div className={`flex-1 text-center p-3 rounded-lg border ${outcome.winnerSide === 'blue' ? 'bg-blue-50 border-blue-200' : 'bg-gray-50 border-gray-200'}`}>
                          <p className="text-xs text-gray-500 mb-1">Bleu</p>
                          <p className="font-semibold text-gray-900 text-sm">{outcome.athleteBlueName || '—'}</p>
                          {outcome.athleteBlueClub && <p className="text-xs text-gray-400">{outcome.athleteBlueClub}</p>}
                          <p className="text-2xl font-bold text-blue-600 mt-1">{outcome.scoreBlue}</p>
                          {outcome.penaltiesBlue > 0 && <p className="text-xs text-blue-400">-{outcome.penaltiesBlue} pén.</p>}
                        </div>
                      </div>

                      {outcome.winnerName && (
                        <div className="mt-3 flex items-center gap-2 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                          <Trophy size={14} className="text-amber-600" />
                          <span className="text-sm font-medium text-amber-800">
                            Vainqueur: {outcome.winnerName}
                            {outcome.winnerClub && ` (${outcome.winnerClub})`}
                          </span>
                        </div>
                      )}

                      {outcome.notes && (
                        <p className="text-xs text-gray-500 mt-2 italic">{outcome.notes}</p>
                      )}
                    </div>

                    {canSubmit && (
                      <div className="flex gap-2 shrink-0">
                        <button
                          onClick={() => handleEdit(outcome)}
                          className="p-2 text-gray-400 hover:text-primary-600 hover:bg-primary-50 rounded-lg transition-colors"
                          title="Modifier"
                        >
                          <Pencil size={16} />
                        </button>
                        <button
                          onClick={() => handleDelete(outcome.id)}
                          className="p-2 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                          title="Supprimer"
                        >
                          <Trash2 size={16} />
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {/* Bracket Progressions Tab */}
        {activeTab === 'bracket' && (
          <div className="space-y-3">
            {filteredProgressions.length === 0 ? (
              <div className="bg-white rounded-xl border border-gray-200 p-12 text-center">
                <ArrowRight size={40} className="mx-auto text-gray-300 mb-3" />
                <p className="text-gray-500 font-medium">Aucune progression enregistrée</p>
              </div>
            ) : (
              filteredProgressions.map((prog) => (
                <div key={prog.id} className="bg-white rounded-xl border border-gray-200 p-4 flex items-center gap-4">
                  <div className={`p-2 rounded-lg ${prog.isChampion ? 'bg-amber-100' : 'bg-navy-50'}`}>
                    {prog.isChampion ? <Trophy size={20} className="text-amber-600" /> : <ArrowRight size={20} className="text-navy-600" />}
                  </div>
                  <div className="flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-semibold text-gray-900">{prog.athleteName}</span>
                      {prog.athleteClub && <span className="text-xs text-gray-400">({prog.athleteClub})</span>}
                      {prog.isChampion && (
                        <span className="text-xs font-bold bg-amber-100 text-amber-700 px-2 py-0.5 rounded-full border border-amber-200">
                          🏆 Champion(ne)
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2 mt-1 text-sm text-gray-500">
                      <span className="bg-gray-100 px-2 py-0.5 rounded text-xs">{stageLabels[prog.fromStage] || prog.fromStage}</span>
                      <ArrowRight size={12} />
                      <span className="bg-primary-50 text-primary-700 px-2 py-0.5 rounded text-xs font-medium">{stageLabels[prog.toStage] || prog.toStage}</span>
                      <span className="text-xs text-gray-400 ml-2">— {prog.category}</span>
                    </div>
                  </div>
                  <span className="text-xs text-gray-400">
                    {new Date(prog.advancedAt).toLocaleDateString('fr-FR')}
                  </span>
                </div>
              ))
            )}
          </div>
        )}
      </div>

      {/* Outcome Modal */}
      {showModal && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between p-6 border-b border-gray-100">
              <h2 className="text-lg font-bold text-navy-900">
                {editingOutcome ? 'Modifier le résultat' : 'Nouveau résultat de compétition'}
              </h2>
              <button onClick={() => { setShowModal(false); setEditingOutcome(null); setForm(emptyForm); }} className="p-2 hover:bg-gray-100 rounded-lg">
                <X size={20} />
              </button>
            </div>
            <div className="p-6 space-y-5">
              {/* Competition & Type */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Compétition *</label>
                  <select
                    value={form.competition_id}
                    onChange={(e) => setForm((f) => ({ ...f, competition_id: e.target.value }))}
                    className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-300"
                  >
                    <option value="">Sélectionner...</option>
                    {competitions.map((c) => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Type d'épreuve *</label>
                  <select
                    value={form.event_type}
                    onChange={(e) => setForm((f) => ({ ...f, event_type: e.target.value as EventType }))}
                    className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-300"
                  >
                    <option value="Kyorugi">Kyorugi</option>
                    <option value="Poomsae">Poomsae</option>
                  </select>
                </div>
              </div>

              {/* Category, Stage, Match */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Catégorie *</label>
                  <input
                    type="text"
                    placeholder="ex: -58kg Senior"
                    value={form.category}
                    onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))}
                    className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-300"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Stade</label>
                  <select
                    value={form.stage}
                    onChange={(e) => setForm((f) => ({ ...f, stage: e.target.value as BracketStage }))}
                    className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-300"
                  >
                    {stageOrder.map((s) => (
                      <option key={s} value={s}>{stageLabels[s]}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">N° Match</label>
                  <input
                    type="number"
                    min={1}
                    value={form.match_number}
                    onChange={(e) => setForm((f) => ({ ...f, match_number: Number(e.target.value) }))}
                    className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-300"
                  />
                </div>
              </div>

              {/* Athletes */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-3 p-4 bg-red-50 rounded-xl border border-red-100">
                  <h3 className="text-sm font-semibold text-red-700">Athlète Rouge</h3>
                  <input
                    type="text"
                    placeholder="Nom *"
                    value={form.athlete_red_name}
                    onChange={(e) => setForm((f) => ({ ...f, athlete_red_name: e.target.value }))}
                    className="w-full px-3 py-2 border border-red-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-red-300 bg-white"
                  />
                  <input
                    type="text"
                    placeholder="Club"
                    value={form.athlete_red_club}
                    onChange={(e) => setForm((f) => ({ ...f, athlete_red_club: e.target.value }))}
                    className="w-full px-3 py-2 border border-red-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-red-300 bg-white"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="text-xs text-red-600 mb-1 block">Score</label>
                      <input
                        type="number"
                        min={0}
                        value={form.score_red}
                        onChange={(e) => setForm((f) => ({ ...f, score_red: Number(e.target.value) }))}
                        className="w-full px-3 py-2 border border-red-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-red-300 bg-white"
                      />
                    </div>
                    <div>
                      <label className="text-xs text-red-600 mb-1 block">Pénalités</label>
                      <input
                        type="number"
                        min={0}
                        value={form.penalties_red}
                        onChange={(e) => setForm((f) => ({ ...f, penalties_red: Number(e.target.value) }))}
                        className="w-full px-3 py-2 border border-red-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-red-300 bg-white"
                      />
                    </div>
                  </div>
                </div>
                <div className="space-y-3 p-4 bg-blue-50 rounded-xl border border-blue-100">
                  <h3 className="text-sm font-semibold text-blue-700">Athlète Bleu</h3>
                  <input
                    type="text"
                    placeholder={form.event_type === 'Kyorugi' ? 'Nom *' : 'Nom (optionnel)'}
                    value={form.athlete_blue_name}
                    onChange={(e) => setForm((f) => ({ ...f, athlete_blue_name: e.target.value }))}
                    className="w-full px-3 py-2 border border-blue-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-300 bg-white"
                  />
                  <input
                    type="text"
                    placeholder="Club"
                    value={form.athlete_blue_club}
                    onChange={(e) => setForm((f) => ({ ...f, athlete_blue_club: e.target.value }))}
                    className="w-full px-3 py-2 border border-blue-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-300 bg-white"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="text-xs text-blue-600 mb-1 block">Score</label>
                      <input
                        type="number"
                        min={0}
                        value={form.score_blue}
                        onChange={(e) => setForm((f) => ({ ...f, score_blue: Number(e.target.value) }))}
                        className="w-full px-3 py-2 border border-blue-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-300 bg-white"
                      />
                    </div>
                    <div>
                      <label className="text-xs text-blue-600 mb-1 block">Pénalités</label>
                      <input
                        type="number"
                        min={0}
                        value={form.penalties_blue}
                        onChange={(e) => setForm((f) => ({ ...f, penalties_blue: Number(e.target.value) }))}
                        className="w-full px-3 py-2 border border-blue-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-300 bg-white"
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Winner */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">Résultat du match</label>
                <div className="flex gap-3">
                  {(['red', 'blue', 'draw'] as const).map((side) => (
                    <button
                      key={side}
                      type="button"
                      onClick={() => setForm((f) => ({ ...f, winner_side: f.winner_side === side ? '' : side }))}
                      className={`flex-1 py-2 px-3 rounded-lg border text-sm font-medium transition-colors ${
                        form.winner_side === side
                          ? winnerColors[side] + ' shadow-sm'
                          : 'border-gray-200 text-gray-600 hover:bg-gray-50'
                      }`}
                    >
                      {winnerLabels[side]}
                    </button>
                  ))}
                </div>
              </div>

              {/* Winner details */}
              {form.winner_side && form.winner_side !== 'draw' && (
                <div className="grid grid-cols-2 gap-4 p-4 bg-amber-50 rounded-xl border border-amber-100">
                  <div>
                    <label className="block text-xs font-medium text-amber-700 mb-1">Nom du vainqueur</label>
                    <input
                      type="text"
                      value={form.winner_name}
                      onChange={(e) => setForm((f) => ({ ...f, winner_name: e.target.value }))}
                      className="w-full px-3 py-2 border border-amber-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-amber-300 bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-amber-700 mb-1">Club du vainqueur</label>
                    <input
                      type="text"
                      value={form.winner_club}
                      onChange={(e) => setForm((f) => ({ ...f, winner_club: e.target.value }))}
                      className="w-full px-3 py-2 border border-amber-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-amber-300 bg-white"
                    />
                  </div>
                </div>
              )}

              {/* Notes & Final */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Notes</label>
                  <textarea
                    rows={2}
                    placeholder="Observations, incidents..."
                    value={form.notes}
                    onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
                    className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-300 resize-none"
                  />
                </div>
                <div className="flex items-center gap-3 p-4 bg-gray-50 rounded-xl border border-gray-200">
                  <input
                    type="checkbox"
                    id="is_final"
                    checked={form.is_final}
                    onChange={(e) => setForm((f) => ({ ...f, is_final: e.target.checked }))}
                    className="w-4 h-4 text-primary-600 rounded"
                  />
                  <label htmlFor="is_final" className="text-sm font-medium text-gray-700">
                    Résultat final (décision définitive)
                  </label>
                </div>
              </div>
            </div>
            <div className="flex justify-end gap-3 p-6 border-t border-gray-100">
              <button
                onClick={() => { setShowModal(false); setEditingOutcome(null); setForm(emptyForm); }}
                className="px-4 py-2 text-gray-600 hover:text-gray-900 text-sm font-medium"
              >
                Annuler
              </button>
              <button
                onClick={handleSave}
                disabled={saving}
                className="flex items-center gap-2 px-5 py-2 bg-primary-600 text-white rounded-lg hover:bg-primary-700 disabled:opacity-50 text-sm font-medium"
              >
                {saving ? <RefreshCw size={16} className="animate-spin" /> : <Save size={16} />}
                {editingOutcome ? 'Mettre à jour' : 'Enregistrer'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Progression Modal */}
      {showProgressionModal && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg">
            <div className="flex items-center justify-between p-6 border-b border-gray-100">
              <h2 className="text-lg font-bold text-navy-900">Enregistrer une progression</h2>
              <button onClick={() => { setShowProgressionModal(false); setProgForm(emptyProgForm); }} className="p-2 hover:bg-gray-100 rounded-lg">
                <X size={20} />
              </button>
            </div>
            <div className="p-6 space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Compétition *</label>
                  <select
                    value={progForm.competition_id}
                    onChange={(e) => setProgForm((f) => ({ ...f, competition_id: e.target.value }))}
                    className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-300"
                  >
                    <option value="">Sélectionner...</option>
                    {competitions.map((c) => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Catégorie *</label>
                  <input
                    type="text"
                    placeholder="ex: -58kg Senior"
                    value={progForm.category}
                    onChange={(e) => setProgForm((f) => ({ ...f, category: e.target.value }))}
                    className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-300"
                  />
                </div>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Athlète *</label>
                <input
                  type="text"
                  placeholder="Nom complet"
                  value={progForm.athlete_name}
                  onChange={(e) => setProgForm((f) => ({ ...f, athlete_name: e.target.value }))}
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-300"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Club</label>
                <input
                  type="text"
                  placeholder="Club de l'athlète"
                  value={progForm.athlete_club}
                  onChange={(e) => setProgForm((f) => ({ ...f, athlete_club: e.target.value }))}
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-300"
                />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Stade précédent</label>
                  <select
                    value={progForm.from_stage}
                    onChange={(e) => setProgForm((f) => ({ ...f, from_stage: e.target.value as BracketStage }))}
                    className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-300"
                  >
                    {stageOrder.map((s) => (
                      <option key={s} value={s}>{stageLabels[s]}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Stade suivant</label>
                  <select
                    value={progForm.to_stage}
                    onChange={(e) => setProgForm((f) => ({ ...f, to_stage: e.target.value as BracketStage }))}
                    className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-300"
                  >
                    {stageOrder.map((s) => (
                      <option key={s} value={s}>{stageLabels[s]}</option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="flex items-center gap-3 p-3 bg-amber-50 rounded-xl border border-amber-100">
                <input
                  type="checkbox"
                  id="is_champion"
                  checked={progForm.is_champion}
                  onChange={(e) => setProgForm((f) => ({ ...f, is_champion: e.target.checked }))}
                  className="w-4 h-4 text-amber-600 rounded"
                />
                <label htmlFor="is_champion" className="text-sm font-medium text-amber-700">
                  🏆 Marquer comme champion(ne) de la catégorie
                </label>
              </div>
            </div>
            <div className="flex justify-end gap-3 p-6 border-t border-gray-100">
              <button
                onClick={() => { setShowProgressionModal(false); setProgForm(emptyProgForm); }}
                className="px-4 py-2 text-gray-600 hover:text-gray-900 text-sm font-medium"
              >
                Annuler
              </button>
              <button
                onClick={handleSaveProgression}
                disabled={saving}
                className="flex items-center gap-2 px-5 py-2 bg-primary-600 text-white rounded-lg hover:bg-primary-700 disabled:opacity-50 text-sm font-medium"
              >
                {saving ? <RefreshCw size={16} className="animate-spin" /> : <Save size={16} />}
                Enregistrer
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
