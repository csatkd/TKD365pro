'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { ToastContainer, useToast } from '@/components/ui/Toast';
import { useAuth } from '@/contexts/AuthContext';
import { createClient } from '@/lib/supabase/client';
import { Medal, Swords, Plus, Save, Search, X, RefreshCw, Shield, ChevronRight, CheckCircle2, Clock, Target, Crown, BarChart2, Edit2, Loader2, GitBranch, Award, ArrowRight } from 'lucide-react';

export const dynamic = 'force-dynamic';

// ─── Types ────────────────────────────────────────────────────────────────────

type Discipline = 'kyorugi' | 'poomsae' | 'casse';
type BracketStage = 'poules' | 'quarts' | 'demis' | 'petite_finale' | 'finale';
type BoutStatus = 'pending' | 'in_progress' | 'completed' | 'cancelled';
type WinnerSide = 'red' | 'blue' | 'draw';
type MedalType = 'gold' | 'silver' | 'bronze' | null;
type ActiveTab = 'bout-entry' | 'bracket-tracking' | 'medals' | 'summary';

interface Competition {
  id: string;
  name: string;
  date_start: string | null;
  city: string | null;
}

interface BoutRecord {
  id: string;
  competition_id: string;
  discipline: Discipline;
  category: string;
  stage: BracketStage;
  match_number: number;
  tatami_number: number;
  red_athlete: string;
  red_club: string;
  blue_athlete: string;
  blue_club: string;
  red_score: number;
  blue_score: number;
  red_penalties: number;
  blue_penalties: number;
  winner_side: WinnerSide | null;
  winner_name: string;
  decision_type: string;
  referee_name: string;
  bout_status: BoutStatus;
  notes: string;
  is_final: boolean;
  created_at: string;
}

interface MedalAssignment {
  id: string;
  competition_id: string;
  discipline: Discipline;
  category: string;
  athlete_name: string;
  club_name: string;
  medal_type: MedalType;
  final_score: number;
  rank: number;
  assigned_by: string;
  assigned_at: string;
}

interface BracketNode {
  id: string;
  competition_id: string;
  discipline: Discipline;
  category: string;
  stage: BracketStage;
  match_number: number;
  athlete_a: string;
  athlete_b: string;
  winner: string;
  is_bye: boolean;
  next_match_id: string | null;
}

// ─── Constants ────────────────────────────────────────────────────────────────

const DISCIPLINE_LABELS: Record<Discipline, string> = {
  kyorugi: 'Kyorugi',
  poomsae: 'Poomsae',
  casse: 'Cassé',
};

const DISCIPLINE_COLORS: Record<Discipline, string> = {
  kyorugi: 'bg-red-100 text-red-700 border-red-200',
  poomsae: 'bg-blue-100 text-blue-700 border-blue-200',
  casse: 'bg-amber-100 text-amber-700 border-amber-200',
};

const STAGE_LABELS: Record<BracketStage, string> = {
  poules: 'Poules',
  quarts: 'Quarts de finale',
  demis: 'Demi-finales',
  petite_finale: 'Petite finale',
  finale: 'Finale',
};

const STAGE_ORDER: BracketStage[] = ['poules', 'quarts', 'demis', 'petite_finale', 'finale'];

const MEDAL_COLORS: Record<NonNullable<MedalType>, string> = {
  gold: 'bg-yellow-100 text-yellow-700 border-yellow-300',
  silver: 'bg-slate-100 text-slate-600 border-slate-300',
  bronze: 'bg-orange-100 text-orange-700 border-orange-300',
};

const MEDAL_ICONS: Record<NonNullable<MedalType>, string> = {
  gold: '🥇',
  silver: '🥈',
  bronze: '🥉',
};

// ─── Mock data helpers ────────────────────────────────────────────────────────

function emptyBout(competitionId: string): Omit<BoutRecord, 'id' | 'created_at'> {
  return {
    competition_id: competitionId,
    discipline: 'kyorugi',
    category: '',
    stage: 'poules',
    match_number: 1,
    tatami_number: 1,
    red_athlete: '',
    red_club: '',
    blue_athlete: '',
    blue_club: '',
    red_score: 0,
    blue_score: 0,
    red_penalties: 0,
    blue_penalties: 0,
    winner_side: null,
    winner_name: '',
    decision_type: 'points',
    referee_name: '',
    bout_status: 'pending',
    notes: '',
    is_final: false,
  };
}

// ─── Sub-components ───────────────────────────────────────────────────────────

function StatCard({ label, value, icon, color }: { label: string; value: string | number; icon: React.ReactNode; color: string }) {
  return (
    <div className={`rounded-2xl border p-4 flex items-center gap-3 ${color}`}>
      <div className="shrink-0">{icon}</div>
      <div>
        <p className="text-xs font-500 opacity-70">{label}</p>
        <p className="text-xl font-700">{value}</p>
      </div>
    </div>
  );
}

function BracketStageChip({ stage, active, onClick }: { stage: BracketStage; active: boolean; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className={`px-3 py-1.5 rounded-lg text-xs font-600 border transition-all ${
        active
          ? 'bg-primary-600 text-white border-primary-600 shadow-sm'
          : 'bg-white text-slate-600 border-slate-200 hover:border-primary-300 hover:text-primary-600'
      }`}
    >
      {STAGE_LABELS[stage]}
    </button>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function BoutScoresRecorderPage() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const supabase = createClient();

  const [activeTab, setActiveTab] = useState<ActiveTab>('bout-entry');
  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [selectedCompId, setSelectedCompId] = useState<string>('');
  const [bouts, setBouts] = useState<BoutRecord[]>([]);
  const [medals, setMedals] = useState<MedalAssignment[]>([]);
  const [bracketNodes, setBracketNodes] = useState<BracketNode[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  // Filters
  const [filterDiscipline, setFilterDiscipline] = useState<Discipline | 'all'>('all');
  const [filterStage, setFilterStage] = useState<BracketStage | 'all'>('all');
  const [filterStatus, setFilterStatus] = useState<BoutStatus | 'all'>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Bracket tracking
  const [bracketDiscipline, setBracketDiscipline] = useState<Discipline>('kyorugi');
  const [bracketCategory, setBracketCategory] = useState('');
  const [bracketStage, setBracketStage] = useState<BracketStage>('poules');

  // Bout entry form
  const [showBoutForm, setShowBoutForm] = useState(false);
  const [editingBout, setEditingBout] = useState<BoutRecord | null>(null);
  const [boutForm, setBoutForm] = useState<Omit<BoutRecord, 'id' | 'created_at'> | null>(null);

  // Medal form
  const [showMedalForm, setShowMedalForm] = useState(false);
  const [medalForm, setMedalForm] = useState<Omit<MedalAssignment, 'id' | 'assigned_at'>>({
    competition_id: '',
    discipline: 'kyorugi',
    category: '',
    athlete_name: '',
    club_name: '',
    medal_type: 'gold',
    final_score: 0,
    rank: 1,
    assigned_by: '',
  });

  // ─── Load competitions ───────────────────────────────────────────────────

  const loadCompetitions = useCallback(async () => {
    try {
      const { data } = await supabase
        .from('competitions')
        .select('id, name, date_start, city')
        .order('date_start', { ascending: false })
        .limit(50);
      if (data && data.length > 0) {
        setCompetitions(data);
        if (!selectedCompId) setSelectedCompId(data[0].id);
      } else {
        // Fallback mock competitions
        const mock: Competition[] = [
          { id: 'mock-1', name: 'Championnat National 2026', date_start: '2026-09-15', city: 'Alger' },
          { id: 'mock-2', name: 'Coupe de la Ligue Est', date_start: '2026-08-20', city: 'Constantine' },
          { id: 'mock-3', name: 'Open International TKD', date_start: '2026-07-10', city: 'Oran' },
        ];
        setCompetitions(mock);
        if (!selectedCompId) setSelectedCompId(mock[0].id);
      }
    } catch {
      const mock: Competition[] = [
        { id: 'mock-1', name: 'Championnat National 2026', date_start: '2026-09-15', city: 'Alger' },
        { id: 'mock-2', name: 'Coupe de la Ligue Est', date_start: '2026-08-20', city: 'Constantine' },
      ];
      setCompetitions(mock);
      if (!selectedCompId) setSelectedCompId(mock[0].id);
    }
  }, [supabase, selectedCompId]);

  // ─── Load bouts ──────────────────────────────────────────────────────────

  const loadBouts = useCallback(async () => {
    if (!selectedCompId) return;
    setLoading(true);
    try {
      const { data } = await supabase
        .from('competition_outcomes')
        .select('*')
        .eq('competition_id', selectedCompId)
        .order('created_at', { ascending: false });

      if (data && data.length > 0) {
        const mapped: BoutRecord[] = data.map((r: Record<string, unknown>) => ({
          id: r.id as string,
          competition_id: r.competition_id as string,
          discipline: (r.event_type === 'Poomsae' ? 'poomsae' : r.event_type === 'Cassé' ? 'casse' : 'kyorugi') as Discipline,
          category: (r.category as string) || '',
          stage: (r.stage as BracketStage) || 'poules',
          match_number: (r.match_number as number) || 1,
          tatami_number: (r.tatami_number as number) || 1,
          red_athlete: (r.athlete_red_name as string) || '',
          red_club: (r.athlete_red_club as string) || '',
          blue_athlete: (r.athlete_blue_name as string) || '',
          blue_club: (r.athlete_blue_club as string) || '',
          red_score: (r.score_red as number) || 0,
          blue_score: (r.score_blue as number) || 0,
          red_penalties: (r.penalties_red as number) || 0,
          blue_penalties: (r.penalties_blue as number) || 0,
          winner_side: (r.winner_side as WinnerSide) || null,
          winner_name: (r.winner_name as string) || '',
          decision_type: (r.decision_type as string) || 'points',
          referee_name: (r.submitted_by as string) || '',
          bout_status: (r.bout_status as BoutStatus) || 'completed',
          notes: (r.notes as string) || '',
          is_final: (r.is_final as boolean) || false,
          created_at: (r.created_at as string) || new Date().toISOString(),
        }));
        setBouts(mapped);
      } else {
        // Mock bouts
        const mockBouts: BoutRecord[] = [
          { id: 'b1', competition_id: selectedCompId, discipline: 'kyorugi', category: '-58kg Seniors H', stage: 'quarts', match_number: 1, tatami_number: 1, red_athlete: 'Karim Benali', red_club: 'Club Alger', blue_athlete: 'Yacine Hamdi', blue_club: 'Club Oran', red_score: 12, blue_score: 8, red_penalties: 1, blue_penalties: 2, winner_side: 'red', winner_name: 'Karim Benali', decision_type: 'points', referee_name: 'Arbitre Meziane', bout_status: 'completed', notes: '', is_final: false, created_at: new Date().toISOString() },
          { id: 'b2', competition_id: selectedCompId, discipline: 'kyorugi', category: '-58kg Seniors H', stage: 'demis', match_number: 2, tatami_number: 1, red_athlete: 'Karim Benali', red_club: 'Club Alger', blue_athlete: 'Sofiane Kaci', blue_club: 'Club Constantine', red_score: 15, blue_score: 15, red_penalties: 0, blue_penalties: 3, winner_side: 'red', winner_name: 'Karim Benali', decision_type: 'gam_jeom', referee_name: 'Arbitre Meziane', bout_status: 'completed', notes: 'Victoire aux pénalités', is_final: false, created_at: new Date().toISOString() },
          { id: 'b3', competition_id: selectedCompId, discipline: 'poomsae', category: 'Seniors Hommes', stage: 'finale', match_number: 1, tatami_number: 2, red_athlete: 'Amine Touati', red_club: 'Club Blida', blue_athlete: 'Riad Saidi', blue_club: 'Club Annaba', red_score: 8, blue_score: 7, red_penalties: 0, blue_penalties: 0, winner_side: 'red', winner_name: 'Amine Touati', decision_type: 'points', referee_name: 'Arbitre Bensalem', bout_status: 'completed', notes: '', is_final: true, created_at: new Date().toISOString() },
          { id: 'b4', competition_id: selectedCompId, discipline: 'casse', category: 'Juniors Mixte', stage: 'finale', match_number: 1, tatami_number: 3, red_athlete: 'Lina Cherif', red_club: 'Club Sétif', blue_athlete: 'Nour Belaid', blue_club: 'Club Tizi Ouzou', red_score: 9, blue_score: 8, red_penalties: 0, blue_penalties: 0, winner_side: 'red', winner_name: 'Lina Cherif', decision_type: 'points', referee_name: 'Arbitre Hadj', bout_status: 'completed', notes: '', is_final: true, created_at: new Date().toISOString() },
          { id: 'b5', competition_id: selectedCompId, discipline: 'kyorugi', category: '-58kg Seniors H', stage: 'finale', match_number: 3, tatami_number: 1, red_athlete: 'Karim Benali', red_club: 'Club Alger', blue_athlete: 'Omar Bouzid', blue_club: 'Club Batna', red_score: 0, blue_score: 0, red_penalties: 0, blue_penalties: 0, winner_side: null, winner_name: '', decision_type: 'points', referee_name: '', bout_status: 'pending', notes: '', is_final: true, created_at: new Date().toISOString() },
        ];
        setBouts(mockBouts);
      }
    } catch {
      setBouts([]);
    } finally {
      setLoading(false);
    }
  }, [supabase, selectedCompId]);

  // ─── Load medals ─────────────────────────────────────────────────────────

  const loadMedals = useCallback(async () => {
    if (!selectedCompId) return;
    try {
      const { data } = await supabase
        .from('competition_final_results')
        .select('*')
        .eq('competition_id', selectedCompId)
        .order('final_rank', { ascending: true });

      if (data && data.length > 0) {
        const mapped: MedalAssignment[] = data.map((r: Record<string, unknown>) => ({
          id: r.id as string,
          competition_id: r.competition_id as string,
          discipline: (r.discipline as Discipline) || 'kyorugi',
          category: (r.category as string) || '',
          athlete_name: (r.athlete_name as string) || '',
          club_name: (r.club_name as string) || '',
          medal_type: (r.rank === 1 ? 'gold' : r.rank === 2 ? 'silver' : r.rank === 3 ? 'bronze' : null) as MedalType,
          final_score: (r.final_score as number) || 0,
          rank: (r.rank as number) || 0,
          assigned_by: (r.published_by as string) || '',
          assigned_at: (r.published_at as string) || new Date().toISOString(),
        }));
        setMedals(mapped);
      } else {
        const mockMedals: MedalAssignment[] = [
          { id: 'm1', competition_id: selectedCompId, discipline: 'poomsae', category: 'Seniors Hommes', athlete_name: 'Amine Touati', club_name: 'Club Blida', medal_type: 'gold', final_score: 8.2, rank: 1, assigned_by: 'Staff Fédéral', assigned_at: new Date().toISOString() },
          { id: 'm2', competition_id: selectedCompId, discipline: 'poomsae', category: 'Seniors Hommes', athlete_name: 'Riad Saidi', club_name: 'Club Annaba', medal_type: 'silver', final_score: 7.9, rank: 2, assigned_by: 'Staff Fédéral', assigned_at: new Date().toISOString() },
          { id: 'm3', competition_id: selectedCompId, discipline: 'casse', category: 'Juniors Mixte', athlete_name: 'Lina Cherif', club_name: 'Club Sétif', medal_type: 'gold', final_score: 9.1, rank: 1, assigned_by: 'Staff Fédéral', assigned_at: new Date().toISOString() },
          { id: 'm4', competition_id: selectedCompId, discipline: 'casse', category: 'Juniors Mixte', athlete_name: 'Nour Belaid', club_name: 'Club Tizi Ouzou', medal_type: 'silver', final_score: 8.7, rank: 2, assigned_by: 'Staff Fédéral', assigned_at: new Date().toISOString() },
        ];
        setMedals(mockMedals);
      }
    } catch {
      setMedals([]);
    }
  }, [supabase, selectedCompId]);

  useEffect(() => { loadCompetitions(); }, [loadCompetitions]);
  useEffect(() => { if (selectedCompId) { loadBouts(); loadMedals(); } }, [selectedCompId, loadBouts, loadMedals]);

  // ─── Derived data ─────────────────────────────────────────────────────────

  const filteredBouts = bouts.filter(b => {
    if (filterDiscipline !== 'all' && b.discipline !== filterDiscipline) return false;
    if (filterStage !== 'all' && b.stage !== filterStage) return false;
    if (filterStatus !== 'all' && b.bout_status !== filterStatus) return false;
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      if (!b.red_athlete.toLowerCase().includes(q) && !b.blue_athlete.toLowerCase().includes(q) && !b.category.toLowerCase().includes(q)) return false;
    }
    return true;
  });

  const categories = [...new Set(bouts.filter(b => b.discipline === bracketDiscipline).map(b => b.category))];

  const bracketBouts = bouts.filter(b =>
    b.discipline === bracketDiscipline &&
    (bracketCategory === '' || b.category === bracketCategory) &&
    b.stage === bracketStage
  );

  const summaryStats = {
    total: bouts.length,
    completed: bouts.filter(b => b.bout_status === 'completed').length,
    pending: bouts.filter(b => b.bout_status === 'pending').length,
    medals: medals.length,
    gold: medals.filter(m => m.medal_type === 'gold').length,
    silver: medals.filter(m => m.medal_type === 'silver').length,
    bronze: medals.filter(m => m.medal_type === 'bronze').length,
  };

  // ─── Save bout ────────────────────────────────────────────────────────────

  const saveBout = async () => {
    if (!boutForm) return;
    if (!boutForm.red_athlete || !boutForm.blue_athlete || !boutForm.category) {
      showToast('Veuillez remplir les champs obligatoires.', 'error');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        competition_id: boutForm.competition_id,
        event_type: boutForm.discipline === 'poomsae' ? 'Poomsae' : boutForm.discipline === 'casse' ? 'Cassé' : 'Kyorugi',
        category: boutForm.category,
        stage: boutForm.stage,
        match_number: boutForm.match_number,
        tatami_number: boutForm.tatami_number,
        athlete_red_name: boutForm.red_athlete,
        athlete_red_club: boutForm.red_club,
        athlete_blue_name: boutForm.blue_athlete,
        athlete_blue_club: boutForm.blue_club,
        score_red: boutForm.red_score,
        score_blue: boutForm.blue_score,
        penalties_red: boutForm.red_penalties,
        penalties_blue: boutForm.blue_penalties,
        winner_side: boutForm.winner_side,
        winner_name: boutForm.winner_name,
        decision_type: boutForm.decision_type,
        submitted_by: boutForm.referee_name || user?.email || 'Arbitre',
        bout_status: boutForm.bout_status,
        notes: boutForm.notes,
        is_final: boutForm.is_final,
      };

      if (editingBout) {
        const { error } = await supabase.from('competition_outcomes').update(payload).eq('id', editingBout.id);
        if (error) throw error;
        showToast('Combat mis à jour avec succès.', 'success');
      } else {
        const { error } = await supabase.from('competition_outcomes').insert(payload);
        if (error) throw error;
        showToast('Combat enregistré avec succès.', 'success');
      }
      setShowBoutForm(false);
      setEditingBout(null);
      setBoutForm(null);
      loadBouts();
    } catch {
      // Optimistic local update for demo
      const newBout: BoutRecord = {
        ...boutForm,
        id: `local-${Date.now()}`,
        created_at: new Date().toISOString(),
      };
      if (editingBout) {
        setBouts(prev => prev.map(b => b.id === editingBout.id ? { ...newBout, id: editingBout.id } : b));
        showToast('Combat mis à jour (mode local).', 'success');
      } else {
        setBouts(prev => [newBout, ...prev]);
        showToast('Combat enregistré (mode local).', 'success');
      }
      setShowBoutForm(false);
      setEditingBout(null);
      setBoutForm(null);
    } finally {
      setSaving(false);
    }
  };

  // ─── Save medal ───────────────────────────────────────────────────────────

  const saveMedal = async () => {
    if (!medalForm.athlete_name || !medalForm.category) {
      showToast('Veuillez remplir les champs obligatoires.', 'error');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        competition_id: selectedCompId,
        discipline: medalForm.discipline,
        category: medalForm.category,
        athlete_name: medalForm.athlete_name,
        club_name: medalForm.club_name,
        rank: medalForm.rank,
        final_score: medalForm.final_score,
        published_by: medalForm.assigned_by || user?.email || 'Staff',
        published_at: new Date().toISOString(),
      };
      const { error } = await supabase.from('competition_final_results').insert(payload);
      if (error) throw error;
      showToast('Médaille attribuée avec succès.', 'success');
      setShowMedalForm(false);
      loadMedals();
    } catch {
      const newMedal: MedalAssignment = {
        ...medalForm,
        id: `local-${Date.now()}`,
        competition_id: selectedCompId,
        assigned_at: new Date().toISOString(),
      };
      setMedals(prev => [...prev, newMedal]);
      showToast('Médaille attribuée (mode local).', 'success');
      setShowMedalForm(false);
    } finally {
      setSaving(false);
    }
  };

  const openNewBout = () => {
    setEditingBout(null);
    setBoutForm(emptyBout(selectedCompId));
    setShowBoutForm(true);
  };

  const openEditBout = (bout: BoutRecord) => {
    setEditingBout(bout);
    setBoutForm({ ...bout });
    setShowBoutForm(true);
  };

  const determineWinner = (form: typeof boutForm) => {
    if (!form) return form;
    const redNet = form.red_score - form.blue_penalties;
    const blueNet = form.blue_score - form.red_penalties;
    let winner_side: WinnerSide | null = null;
    let winner_name = '';
    if (redNet > blueNet) { winner_side = 'red'; winner_name = form.red_athlete; }
    else if (blueNet > redNet) { winner_side = 'blue'; winner_name = form.blue_athlete; }
    else { winner_side = 'draw'; winner_name = 'Égalité'; }
    return { ...form, winner_side, winner_name };
  };

  // ─── Render ───────────────────────────────────────────────────────────────

  const selectedComp = competitions.find(c => c.id === selectedCompId);

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <ToastContainer />

      {/* ── Header ── */}
      <div className="bg-white border-b border-slate-200 sticky top-0 z-10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-4">
          <div className="flex flex-col sm:flex-row sm:items-center gap-3">
            <div className="flex items-center gap-3 flex-1 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-primary-600 flex items-center justify-center shrink-0">
                <Swords size={20} className="text-white" />
              </div>
              <div className="min-w-0">
                <h1 className="text-lg font-700 text-slate-900 truncate">Enregistrement Scores & Résultats</h1>
                <p className="text-xs text-slate-500">Saisie arbitres · Médailles · Brackets tournoi</p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <select
                value={selectedCompId}
                onChange={e => setSelectedCompId(e.target.value)}
                className="text-sm border border-slate-200 rounded-lg px-3 py-2 bg-white text-slate-700 font-500 focus:outline-none focus:ring-2 focus:ring-primary-300 max-w-[220px]"
              >
                {competitions.map(c => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
              <button
                onClick={() => { loadBouts(); loadMedals(); }}
                className="p-2 rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-50 transition-colors"
              >
                <RefreshCw size={16} />
              </button>
            </div>
          </div>

          {/* Tabs */}
          <div className="flex gap-1 mt-4 overflow-x-auto pb-1">
            {([
              { key: 'bout-entry', label: 'Saisie Combats', icon: <Swords size={14} /> },
              { key: 'bracket-tracking', label: 'Brackets', icon: <GitBranch size={14} /> },
              { key: 'medals', label: 'Médailles', icon: <Medal size={14} /> },
              { key: 'summary', label: 'Résumé', icon: <BarChart2 size={14} /> },
            ] as { key: ActiveTab; label: string; icon: React.ReactNode }[]).map(tab => (
              <button
                key={tab.key}
                onClick={() => setActiveTab(tab.key)}
                className={`flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-600 whitespace-nowrap transition-all ${
                  activeTab === tab.key
                    ? 'bg-primary-600 text-white shadow-sm'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                {tab.icon}
                {tab.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6">

        {/* ── KPI Strip ── */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <StatCard label="Combats Total" value={summaryStats.total} icon={<Swords size={18} className="text-slate-600" />} color="bg-white border-slate-200 text-slate-800" />
          <StatCard label="Terminés" value={summaryStats.completed} icon={<CheckCircle2 size={18} className="text-green-600" />} color="bg-green-50 border-green-200 text-green-800" />
          <StatCard label="En attente" value={summaryStats.pending} icon={<Clock size={18} className="text-amber-600" />} color="bg-amber-50 border-amber-200 text-amber-800" />
          <StatCard label="Médailles" value={summaryStats.medals} icon={<Medal size={18} className="text-yellow-600" />} color="bg-yellow-50 border-yellow-200 text-yellow-800" />
        </div>

        {/* ── TAB: Bout Entry ── */}
        {activeTab === 'bout-entry' && (
          <div className="space-y-4">
            {/* Filters + Add */}
            <div className="bg-white rounded-2xl border border-slate-200 p-4">
              <div className="flex flex-col sm:flex-row gap-3">
                <div className="relative flex-1">
                  <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    value={searchQuery}
                    onChange={e => setSearchQuery(e.target.value)}
                    placeholder="Rechercher athlète, catégorie..."
                    className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-300"
                  />
                </div>
                <select value={filterDiscipline} onChange={e => setFilterDiscipline(e.target.value as Discipline | 'all')} className="text-sm border border-slate-200 rounded-lg px-3 py-2 bg-white focus:outline-none focus:ring-2 focus:ring-primary-300">
                  <option value="all">Toutes disciplines</option>
                  <option value="kyorugi">Kyorugi</option>
                  <option value="poomsae">Poomsae</option>
                  <option value="casse">Cassé</option>
                </select>
                <select value={filterStage} onChange={e => setFilterStage(e.target.value as BracketStage | 'all')} className="text-sm border border-slate-200 rounded-lg px-3 py-2 bg-white focus:outline-none focus:ring-2 focus:ring-primary-300">
                  <option value="all">Tous les tours</option>
                  {STAGE_ORDER.map(s => <option key={s} value={s}>{STAGE_LABELS[s]}</option>)}
                </select>
                <select value={filterStatus} onChange={e => setFilterStatus(e.target.value as BoutStatus | 'all')} className="text-sm border border-slate-200 rounded-lg px-3 py-2 bg-white focus:outline-none focus:ring-2 focus:ring-primary-300">
                  <option value="all">Tous statuts</option>
                  <option value="pending">En attente</option>
                  <option value="in_progress">En cours</option>
                  <option value="completed">Terminé</option>
                </select>
                <button
                  onClick={openNewBout}
                  className="flex items-center gap-2 px-4 py-2 bg-primary-600 text-white rounded-lg text-sm font-600 hover:bg-primary-700 transition-colors shrink-0"
                >
                  <Plus size={14} />
                  Nouveau combat
                </button>
              </div>
            </div>

            {/* Bouts list */}
            {loading ? (
              <div className="flex items-center justify-center py-16">
                <Loader2 size={28} className="animate-spin text-primary-500" />
              </div>
            ) : filteredBouts.length === 0 ? (
              <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center">
                <Swords size={40} className="mx-auto text-slate-300 mb-3" />
                <p className="text-slate-500 font-500">Aucun combat trouvé</p>
                <p className="text-slate-400 text-sm mt-1">Ajoutez un nouveau combat pour commencer la saisie.</p>
              </div>
            ) : (
              <div className="space-y-3">
                {filteredBouts.map(bout => (
                  <div key={bout.id} className="bg-white rounded-2xl border border-slate-200 p-4 hover:border-primary-200 transition-colors">
                    <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                      {/* Discipline + Stage */}
                      <div className="flex items-center gap-2 shrink-0">
                        <span className={`px-2 py-0.5 rounded-md text-xs font-600 border ${DISCIPLINE_COLORS[bout.discipline]}`}>
                          {DISCIPLINE_LABELS[bout.discipline]}
                        </span>
                        <span className="px-2 py-0.5 rounded-md text-xs font-500 bg-slate-100 text-slate-600 border border-slate-200">
                          {STAGE_LABELS[bout.stage]}
                        </span>
                        <span className="text-xs text-slate-400">T{bout.tatami_number} · M{bout.match_number}</span>
                      </div>

                      {/* Athletes vs */}
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <div className="flex items-center gap-1.5">
                            <span className="w-4 h-4 rounded-full bg-red-500 shrink-0" />
                            <span className="text-sm font-600 text-slate-800">{bout.red_athlete || '—'}</span>
                            <span className="text-xs text-slate-400">{bout.red_club}</span>
                          </div>
                          <span className="text-slate-300 font-700">vs</span>
                          <div className="flex items-center gap-1.5">
                            <span className="w-4 h-4 rounded-full bg-blue-500 shrink-0" />
                            <span className="text-sm font-600 text-slate-800">{bout.blue_athlete || '—'}</span>
                            <span className="text-xs text-slate-400">{bout.blue_club}</span>
                          </div>
                        </div>
                        <p className="text-xs text-slate-500 mt-0.5">{bout.category} · Arbitre: {bout.referee_name || '—'}</p>
                      </div>

                      {/* Score */}
                      <div className="flex items-center gap-3 shrink-0">
                        {bout.bout_status === 'completed' ? (
                          <div className="flex items-center gap-2">
                            <span className={`text-lg font-800 ${bout.winner_side === 'red' ? 'text-red-600' : 'text-slate-400'}`}>{bout.red_score}</span>
                            <span className="text-slate-300">—</span>
                            <span className={`text-lg font-800 ${bout.winner_side === 'blue' ? 'text-blue-600' : 'text-slate-400'}`}>{bout.blue_score}</span>
                            {bout.winner_side && bout.winner_side !== 'draw' && (
                              <Crown size={14} className={bout.winner_side === 'red' ? 'text-red-500' : 'text-blue-500'} />
                            )}
                          </div>
                        ) : (
                          <span className={`px-2 py-1 rounded-lg text-xs font-600 ${
                            bout.bout_status === 'pending' ? 'bg-amber-100 text-amber-700' :
                            bout.bout_status === 'in_progress'? 'bg-green-100 text-green-700' : 'bg-slate-100 text-slate-500'
                          }`}>
                            {bout.bout_status === 'pending' ? 'En attente' : bout.bout_status === 'in_progress' ? 'En cours' : 'Annulé'}
                          </span>
                        )}
                        <button
                          onClick={() => openEditBout(bout)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-primary-600 hover:bg-primary-50 transition-colors"
                        >
                          <Edit2 size={14} />
                        </button>
                      </div>
                    </div>
                    {bout.notes && (
                      <p className="text-xs text-slate-500 mt-2 pl-2 border-l-2 border-slate-200">{bout.notes}</p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ── TAB: Bracket Tracking ── */}
        {activeTab === 'bracket-tracking' && (
          <div className="space-y-4">
            {/* Controls */}
            <div className="bg-white rounded-2xl border border-slate-200 p-4">
              <div className="flex flex-col sm:flex-row gap-3 items-start sm:items-center">
                <div className="flex gap-2">
                  {(['kyorugi', 'poomsae', 'casse'] as Discipline[]).map(d => (
                    <button
                      key={d}
                      onClick={() => { setBracketDiscipline(d); setBracketCategory(''); }}
                      className={`px-3 py-1.5 rounded-lg text-sm font-600 border transition-all ${
                        bracketDiscipline === d
                          ? 'bg-primary-600 text-white border-primary-600' :'bg-white text-slate-600 border-slate-200 hover:border-primary-300'
                      }`}
                    >
                      {DISCIPLINE_LABELS[d]}
                    </button>
                  ))}
                </div>
                <select
                  value={bracketCategory}
                  onChange={e => setBracketCategory(e.target.value)}
                  className="text-sm border border-slate-200 rounded-lg px-3 py-2 bg-white focus:outline-none focus:ring-2 focus:ring-primary-300"
                >
                  <option value="">Toutes catégories</option>
                  {categories.map(c => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
              <div className="flex gap-2 mt-3 flex-wrap">
                {STAGE_ORDER.map(s => (
                  <BracketStageChip key={s} stage={s} active={bracketStage === s} onClick={() => setBracketStage(s)} />
                ))}
              </div>
            </div>

            {/* Bracket visual */}
            <div className="bg-white rounded-2xl border border-slate-200 p-6">
              <div className="flex items-center gap-2 mb-5">
                <GitBranch size={18} className="text-primary-600" />
                <h2 className="text-base font-700 text-slate-800">
                  {DISCIPLINE_LABELS[bracketDiscipline]} — {STAGE_LABELS[bracketStage]}
                  {bracketCategory && ` · ${bracketCategory}`}
                </h2>
                <span className="ml-auto text-xs text-slate-400">{bracketBouts.length} combat(s)</span>
              </div>

              {bracketBouts.length === 0 ? (
                <div className="text-center py-12">
                  <GitBranch size={36} className="mx-auto text-slate-300 mb-3" />
                  <p className="text-slate-500 font-500">Aucun combat pour ce tour</p>
                  <p className="text-slate-400 text-sm mt-1">Sélectionnez un autre tour ou ajoutez des combats.</p>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {bracketBouts.map((bout, idx) => (
                    <div key={bout.id} className={`rounded-xl border-2 p-4 ${
                      bout.bout_status === 'completed' ? 'border-green-200 bg-green-50' :
                      bout.bout_status === 'in_progress'? 'border-amber-200 bg-amber-50' : 'border-slate-200 bg-slate-50'
                    }`}>
                      <div className="flex items-center justify-between mb-3">
                        <span className="text-xs font-700 text-slate-500">Match #{bout.match_number}</span>
                        <span className={`text-xs font-600 px-2 py-0.5 rounded-full ${
                          bout.bout_status === 'completed' ? 'bg-green-100 text-green-700' :
                          bout.bout_status === 'in_progress'? 'bg-amber-100 text-amber-700' : 'bg-slate-100 text-slate-500'
                        }`}>
                          {bout.bout_status === 'completed' ? '✓ Terminé' : bout.bout_status === 'in_progress' ? '▶ En cours' : '○ En attente'}
                        </span>
                      </div>

                      {/* Red corner */}
                      <div className={`flex items-center justify-between p-2.5 rounded-lg mb-1.5 ${
                        bout.winner_side === 'red' ? 'bg-red-100 border border-red-300' : 'bg-white border border-slate-200'
                      }`}>
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="w-3 h-3 rounded-full bg-red-500 shrink-0" />
                          <div className="min-w-0">
                            <p className="text-sm font-600 text-slate-800 truncate">{bout.red_athlete || 'TBD'}</p>
                            <p className="text-xs text-slate-400 truncate">{bout.red_club}</p>
                          </div>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          {bout.winner_side === 'red' && <Crown size={12} className="text-red-500" />}
                          <span className="text-lg font-800 text-slate-800">{bout.red_score}</span>
                        </div>
                      </div>

                      {/* Blue corner */}
                      <div className={`flex items-center justify-between p-2.5 rounded-lg ${
                        bout.winner_side === 'blue' ? 'bg-blue-100 border border-blue-300' : 'bg-white border border-slate-200'
                      }`}>
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="w-3 h-3 rounded-full bg-blue-500 shrink-0" />
                          <div className="min-w-0">
                            <p className="text-sm font-600 text-slate-800 truncate">{bout.blue_athlete || 'TBD'}</p>
                            <p className="text-xs text-slate-400 truncate">{bout.blue_club}</p>
                          </div>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          {bout.winner_side === 'blue' && <Crown size={12} className="text-blue-500" />}
                          <span className="text-lg font-800 text-slate-800">{bout.blue_score}</span>
                        </div>
                      </div>

                      {bout.referee_name && (
                        <p className="text-xs text-slate-400 mt-2 flex items-center gap-1">
                          <Shield size={10} />
                          {bout.referee_name}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Progression summary */}
            <div className="bg-white rounded-2xl border border-slate-200 p-5">
              <h3 className="text-sm font-700 text-slate-700 mb-4 flex items-center gap-2">
                <ArrowRight size={16} className="text-primary-500" />
                Progression du tournoi — {DISCIPLINE_LABELS[bracketDiscipline]}
              </h3>
              <div className="flex items-center gap-2 overflow-x-auto pb-2">
                {STAGE_ORDER.map((stage, idx) => {
                  const stageBouts = bouts.filter(b => b.discipline === bracketDiscipline && b.stage === stage);
                  const completed = stageBouts.filter(b => b.bout_status === 'completed').length;
                  const total = stageBouts.length;
                  const pct = total > 0 ? Math.round((completed / total) * 100) : 0;
                  return (
                    <React.Fragment key={stage}>
                      <div className={`shrink-0 rounded-xl border p-3 text-center min-w-[100px] ${
                        pct === 100 && total > 0 ? 'bg-green-50 border-green-200' :
                        pct > 0 ? 'bg-amber-50 border-amber-200': 'bg-slate-50 border-slate-200'
                      }`}>
                        <p className="text-xs font-600 text-slate-600">{STAGE_LABELS[stage]}</p>
                        <p className="text-lg font-800 text-slate-800 mt-1">{completed}/{total}</p>
                        <div className="w-full bg-slate-200 rounded-full h-1 mt-1.5">
                          <div className={`h-1 rounded-full transition-all ${pct === 100 ? 'bg-green-500' : 'bg-primary-500'}`} style={{ width: `${pct}%` }} />
                        </div>
                      </div>
                      {idx < STAGE_ORDER.length - 1 && (
                        <ChevronRight size={16} className="text-slate-300 shrink-0" />
                      )}
                    </React.Fragment>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* ── TAB: Medals ── */}
        {activeTab === 'medals' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex gap-3">
                {(['gold', 'silver', 'bronze'] as NonNullable<MedalType>[]).map(m => (
                  <div key={m} className={`flex items-center gap-2 px-3 py-2 rounded-xl border ${MEDAL_COLORS[m]}`}>
                    <span className="text-lg">{MEDAL_ICONS[m]}</span>
                    <div>
                      <p className="text-xs font-500 opacity-70 capitalize">{m === 'gold' ? 'Or' : m === 'silver' ? 'Argent' : 'Bronze'}</p>
                      <p className="text-base font-700">{medals.filter(x => x.medal_type === m).length}</p>
                    </div>
                  </div>
                ))}
              </div>
              <button
                onClick={() => {
                  setMedalForm({ competition_id: selectedCompId, discipline: 'kyorugi', category: '', athlete_name: '', club_name: '', medal_type: 'gold', final_score: 0, rank: 1, assigned_by: user?.email || '' });
                  setShowMedalForm(true);
                }}
                className="flex items-center gap-2 px-4 py-2 bg-primary-600 text-white rounded-lg text-sm font-600 hover:bg-primary-700 transition-colors"
              >
                <Plus size={14} />
                Attribuer médaille
              </button>
            </div>

            {medals.length === 0 ? (
              <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center">
                <Medal size={40} className="mx-auto text-slate-300 mb-3" />
                <p className="text-slate-500 font-500">Aucune médaille attribuée</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {medals.map(medal => (
                  <div key={medal.id} className={`rounded-2xl border-2 p-5 ${medal.medal_type ? MEDAL_COLORS[medal.medal_type] : 'bg-white border-slate-200'}`}>
                    <div className="flex items-start justify-between mb-3">
                      <span className="text-3xl">{medal.medal_type ? MEDAL_ICONS[medal.medal_type] : '—'}</span>
                      <span className={`px-2 py-0.5 rounded-md text-xs font-600 border ${DISCIPLINE_COLORS[medal.discipline]}`}>
                        {DISCIPLINE_LABELS[medal.discipline]}
                      </span>
                    </div>
                    <p className="text-base font-700 text-slate-900">{medal.athlete_name}</p>
                    <p className="text-sm text-slate-600">{medal.club_name}</p>
                    <p className="text-xs text-slate-500 mt-1">{medal.category}</p>
                    <div className="flex items-center justify-between mt-3 pt-3 border-t border-current border-opacity-20">
                      <span className="text-xs font-500 opacity-70">Rang #{medal.rank}</span>
                      {medal.final_score > 0 && <span className="text-sm font-700">{medal.final_score} pts</span>}
                    </div>
                    <p className="text-xs opacity-60 mt-1">Par: {medal.assigned_by}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ── TAB: Summary ── */}
        {activeTab === 'summary' && (
          <div className="space-y-5">
            <div className="bg-white rounded-2xl border border-slate-200 p-5">
              <h2 className="text-base font-700 text-slate-800 mb-4 flex items-center gap-2">
                <BarChart2 size={18} className="text-primary-600" />
                Résumé — {selectedComp?.name}
              </h2>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-5">
                <div className="text-center p-3 bg-slate-50 rounded-xl">
                  <p className="text-2xl font-800 text-slate-800">{summaryStats.total}</p>
                  <p className="text-xs text-slate-500 mt-1">Combats total</p>
                </div>
                <div className="text-center p-3 bg-green-50 rounded-xl">
                  <p className="text-2xl font-800 text-green-700">{summaryStats.completed}</p>
                  <p className="text-xs text-green-600 mt-1">Terminés</p>
                </div>
                <div className="text-center p-3 bg-amber-50 rounded-xl">
                  <p className="text-2xl font-800 text-amber-700">{summaryStats.pending}</p>
                  <p className="text-xs text-amber-600 mt-1">En attente</p>
                </div>
                <div className="text-center p-3 bg-yellow-50 rounded-xl">
                  <p className="text-2xl font-800 text-yellow-700">{summaryStats.medals}</p>
                  <p className="text-xs text-yellow-600 mt-1">Médailles</p>
                </div>
              </div>

              {/* Per discipline breakdown */}
              <div className="space-y-3">
                {(['kyorugi', 'poomsae', 'casse'] as Discipline[]).map(d => {
                  const db = bouts.filter(b => b.discipline === d);
                  const dm = medals.filter(m => m.discipline === d);
                  const pct = db.length > 0 ? Math.round((db.filter(b => b.bout_status === 'completed').length / db.length) * 100) : 0;
                  return (
                    <div key={d} className="flex items-center gap-4 p-3 rounded-xl bg-slate-50">
                      <span className={`px-2 py-0.5 rounded-md text-xs font-600 border shrink-0 ${DISCIPLINE_COLORS[d]}`}>
                        {DISCIPLINE_LABELS[d]}
                      </span>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between text-xs text-slate-600 mb-1">
                          <span>{db.filter(b => b.bout_status === 'completed').length}/{db.length} combats</span>
                          <span>{pct}%</span>
                        </div>
                        <div className="w-full bg-slate-200 rounded-full h-1.5">
                          <div className="h-1.5 rounded-full bg-primary-500 transition-all" style={{ width: `${pct}%` }} />
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0 text-xs text-slate-500">
                        <Medal size={12} className="text-yellow-500" />
                        {dm.length} médaille(s)
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Champions */}
            {medals.filter(m => m.medal_type === 'gold').length > 0 && (
              <div className="bg-white rounded-2xl border border-slate-200 p-5">
                <h3 className="text-sm font-700 text-slate-700 mb-4 flex items-center gap-2">
                  <Crown size={16} className="text-yellow-500" />
                  Champions par discipline & catégorie
                </h3>
                <div className="space-y-2">
                  {medals.filter(m => m.medal_type === 'gold').map(m => (
                    <div key={m.id} className="flex items-center gap-3 p-3 bg-yellow-50 rounded-xl border border-yellow-200">
                      <span className="text-xl">🥇</span>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-700 text-slate-800">{m.athlete_name}</p>
                        <p className="text-xs text-slate-500">{m.club_name} · {m.category}</p>
                      </div>
                      <span className={`px-2 py-0.5 rounded-md text-xs font-600 border ${DISCIPLINE_COLORS[m.discipline]}`}>
                        {DISCIPLINE_LABELS[m.discipline]}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* ── Bout Entry Modal ── */}
      {showBoutForm && boutForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between p-5 border-b border-slate-200">
              <h2 className="text-base font-700 text-slate-800">
                {editingBout ? 'Modifier le combat' : 'Nouveau combat'}
              </h2>
              <button onClick={() => { setShowBoutForm(false); setEditingBout(null); setBoutForm(null); }} className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100">
                <X size={18} />
              </button>
            </div>
            <div className="p-5 space-y-4">
              {/* Row 1: Discipline, Stage, Tatami, Match# */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="text-xs font-600 text-slate-600 mb-1 block">Discipline *</label>
                  <select value={boutForm.discipline} onChange={e => setBoutForm({ ...boutForm, discipline: e.target.value as Discipline })} className="w-full text-sm border border-slate-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-primary-300">
                    <option value="kyorugi">Kyorugi</option>
                    <option value="poomsae">Poomsae</option>
                    <option value="casse">Cassé</option>
                  </select>
                </div>
                <div>
                  <label className="text-xs font-600 text-slate-600 mb-1 block">Tour *</label>
                  <select value={boutForm.stage} onChange={e => setBoutForm({ ...boutForm, stage: e.target.value as BracketStage })} className="w-full text-sm border border-slate-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-primary-300">
                    {STAGE_ORDER.map(s => <option key={s} value={s}>{STAGE_LABELS[s]}</option>)}
                  </select>
                </div>
                <div>
                  <label className="text-xs font-600 text-slate-600 mb-1 block">Tatami</label>
                  <input type="number" min={1} value={boutForm.tatami_number} onChange={e => setBoutForm({ ...boutForm, tatami_number: parseInt(e.target.value) || 1 })} className="w-full text-sm border border-slate-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-primary-300" />
                </div>
                <div>
                  <label className="text-xs font-600 text-slate-600 mb-1 block">N° Match</label>
                  <input type="number" min={1} value={boutForm.match_number} onChange={e => setBoutForm({ ...boutForm, match_number: parseInt(e.target.value) || 1 })} className="w-full text-sm border border-slate-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-primary-300" />
                </div>
              </div>

              {/* Category */}
              <div>
                <label className="text-xs font-600 text-slate-600 mb-1 block">Catégorie *</label>
                <input value={boutForm.category} onChange={e => setBoutForm({ ...boutForm, category: e.target.value })} placeholder="ex: -58kg Seniors H, Poomsae Juniors..." className="w-full text-sm border border-slate-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-primary-300" />
              </div>

              {/* Red corner */}
              <div className="p-4 rounded-xl bg-red-50 border border-red-200 space-y-3">
                <p className="text-sm font-700 text-red-700 flex items-center gap-2"><span className="w-3 h-3 rounded-full bg-red-500" />Coin Rouge</p>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-600 text-slate-600 mb-1 block">Athlète *</label>
                    <input value={boutForm.red_athlete} onChange={e => setBoutForm({ ...boutForm, red_athlete: e.target.value })} placeholder="Nom de l'athlète" className="w-full text-sm border border-red-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-red-300 bg-white" />
                  </div>
                  <div>
                    <label className="text-xs font-600 text-slate-600 mb-1 block">Club</label>
                    <input value={boutForm.red_club} onChange={e => setBoutForm({ ...boutForm, red_club: e.target.value })} placeholder="Club" className="w-full text-sm border border-red-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-red-300 bg-white" />
                  </div>
                  <div>
                    <label className="text-xs font-600 text-slate-600 mb-1 block">Score</label>
                    <input type="number" min={0} value={boutForm.red_score} onChange={e => setBoutForm({ ...boutForm, red_score: parseInt(e.target.value) || 0 })} className="w-full text-sm border border-red-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-red-300 bg-white" />
                  </div>
                  <div>
                    <label className="text-xs font-600 text-slate-600 mb-1 block">Pénalités (Gam-Jeom)</label>
                    <input type="number" min={0} value={boutForm.red_penalties} onChange={e => setBoutForm({ ...boutForm, red_penalties: parseInt(e.target.value) || 0 })} className="w-full text-sm border border-red-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-red-300 bg-white" />
                  </div>
                </div>
              </div>

              {/* Blue corner */}
              <div className="p-4 rounded-xl bg-blue-50 border border-blue-200 space-y-3">
                <p className="text-sm font-700 text-blue-700 flex items-center gap-2"><span className="w-3 h-3 rounded-full bg-blue-500" />Coin Bleu</p>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-600 text-slate-600 mb-1 block">Athlète *</label>
                    <input value={boutForm.blue_athlete} onChange={e => setBoutForm({ ...boutForm, blue_athlete: e.target.value })} placeholder="Nom de l'athlète" className="w-full text-sm border border-blue-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-300 bg-white" />
                  </div>
                  <div>
                    <label className="text-xs font-600 text-slate-600 mb-1 block">Club</label>
                    <input value={boutForm.blue_club} onChange={e => setBoutForm({ ...boutForm, blue_club: e.target.value })} placeholder="Club" className="w-full text-sm border border-blue-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-300 bg-white" />
                  </div>
                  <div>
                    <label className="text-xs font-600 text-slate-600 mb-1 block">Score</label>
                    <input type="number" min={0} value={boutForm.blue_score} onChange={e => setBoutForm({ ...boutForm, blue_score: parseInt(e.target.value) || 0 })} className="w-full text-sm border border-blue-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-300 bg-white" />
                  </div>
                  <div>
                    <label className="text-xs font-600 text-slate-600 mb-1 block">Pénalités (Gam-Jeom)</label>
                    <input type="number" min={0} value={boutForm.blue_penalties} onChange={e => setBoutForm({ ...boutForm, blue_penalties: parseInt(e.target.value) || 0 })} className="w-full text-sm border border-blue-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-300 bg-white" />
                  </div>
                </div>
              </div>

              {/* Referee + Decision + Status */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="text-xs font-600 text-slate-600 mb-1 block">Arbitre</label>
                  <input value={boutForm.referee_name} onChange={e => setBoutForm({ ...boutForm, referee_name: e.target.value })} placeholder="Nom de l'arbitre" className="w-full text-sm border border-slate-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-primary-300" />
                </div>
                <div>
                  <label className="text-xs font-600 text-slate-600 mb-1 block">Type de décision</label>
                  <select value={boutForm.decision_type} onChange={e => setBoutForm({ ...boutForm, decision_type: e.target.value })} className="w-full text-sm border border-slate-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-primary-300">
                    <option value="points">Points</option>
                    <option value="gam_jeom">Gam-Jeom</option>
                    <option value="superiority">Supériorité</option>
                    <option value="knockout">KO / Arrêt médical</option>
                    <option value="withdrawal">Forfait</option>
                    <option value="disqualification">Disqualification</option>
                  </select>
                </div>
                <div>
                  <label className="text-xs font-600 text-slate-600 mb-1 block">Statut</label>
                  <select value={boutForm.bout_status} onChange={e => setBoutForm({ ...boutForm, bout_status: e.target.value as BoutStatus })} className="w-full text-sm border border-slate-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-primary-300">
                    <option value="pending">En attente</option>
                    <option value="in_progress">En cours</option>
                    <option value="completed">Terminé</option>
                    <option value="cancelled">Annulé</option>
                  </select>
                </div>
              </div>

              {/* Auto-determine winner */}
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setBoutForm(determineWinner(boutForm))}
                  className="flex items-center gap-2 px-3 py-2 bg-slate-100 text-slate-700 rounded-lg text-sm font-600 hover:bg-slate-200 transition-colors"
                >
                  <Target size={14} />
                  Calculer vainqueur auto
                </button>
                {boutForm.winner_side && (
                  <span className="text-sm font-600 text-slate-700">
                    Vainqueur: <span className={boutForm.winner_side === 'red' ? 'text-red-600' : boutForm.winner_side === 'blue' ? 'text-blue-600' : 'text-slate-500'}>{boutForm.winner_name}</span>
                  </span>
                )}
                <label className="flex items-center gap-2 text-sm text-slate-600 ml-auto">
                  <input type="checkbox" checked={boutForm.is_final} onChange={e => setBoutForm({ ...boutForm, is_final: e.target.checked })} className="rounded" />
                  Match final
                </label>
              </div>

              {/* Notes */}
              <div>
                <label className="text-xs font-600 text-slate-600 mb-1 block">Notes</label>
                <textarea value={boutForm.notes} onChange={e => setBoutForm({ ...boutForm, notes: e.target.value })} rows={2} placeholder="Observations, incidents, remarques..." className="w-full text-sm border border-slate-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-primary-300 resize-none" />
              </div>
            </div>
            <div className="flex items-center justify-end gap-3 p-5 border-t border-slate-200">
              <button onClick={() => { setShowBoutForm(false); setEditingBout(null); setBoutForm(null); }} className="px-4 py-2 text-sm font-600 text-slate-600 hover:bg-slate-100 rounded-lg transition-colors">
                Annuler
              </button>
              <button onClick={saveBout} disabled={saving} className="flex items-center gap-2 px-5 py-2 bg-primary-600 text-white rounded-lg text-sm font-600 hover:bg-primary-700 transition-colors disabled:opacity-60">
                {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                {editingBout ? 'Mettre à jour' : 'Enregistrer'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Medal Assignment Modal ── */}
      {showMedalForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md">
            <div className="flex items-center justify-between p-5 border-b border-slate-200">
              <h2 className="text-base font-700 text-slate-800">Attribuer une médaille</h2>
              <button onClick={() => setShowMedalForm(false)} className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100">
                <X size={18} />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-600 text-slate-600 mb-1 block">Discipline</label>
                  <select value={medalForm.discipline} onChange={e => setMedalForm({ ...medalForm, discipline: e.target.value as Discipline })} className="w-full text-sm border border-slate-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-primary-300">
                    <option value="kyorugi">Kyorugi</option>
                    <option value="poomsae">Poomsae</option>
                    <option value="casse">Cassé</option>
                  </select>
                </div>
                <div>
                  <label className="text-xs font-600 text-slate-600 mb-1 block">Médaille</label>
                  <select value={medalForm.medal_type || 'gold'} onChange={e => setMedalForm({ ...medalForm, medal_type: e.target.value as MedalType, rank: e.target.value === 'gold' ? 1 : e.target.value === 'silver' ? 2 : 3 })} className="w-full text-sm border border-slate-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-primary-300">
                    <option value="gold">🥇 Or</option>
                    <option value="silver">🥈 Argent</option>
                    <option value="bronze">🥉 Bronze</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="text-xs font-600 text-slate-600 mb-1 block">Catégorie *</label>
                <input value={medalForm.category} onChange={e => setMedalForm({ ...medalForm, category: e.target.value })} placeholder="ex: -58kg Seniors H" className="w-full text-sm border border-slate-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-primary-300" />
              </div>
              <div>
                <label className="text-xs font-600 text-slate-600 mb-1 block">Athlète *</label>
                <input value={medalForm.athlete_name} onChange={e => setMedalForm({ ...medalForm, athlete_name: e.target.value })} placeholder="Nom de l'athlète" className="w-full text-sm border border-slate-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-primary-300" />
              </div>
              <div>
                <label className="text-xs font-600 text-slate-600 mb-1 block">Club</label>
                <input value={medalForm.club_name} onChange={e => setMedalForm({ ...medalForm, club_name: e.target.value })} placeholder="Club" className="w-full text-sm border border-slate-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-primary-300" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-600 text-slate-600 mb-1 block">Score final</label>
                  <input type="number" step="0.1" min={0} value={medalForm.final_score} onChange={e => setMedalForm({ ...medalForm, final_score: parseFloat(e.target.value) || 0 })} className="w-full text-sm border border-slate-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-primary-300" />
                </div>
                <div>
                  <label className="text-xs font-600 text-slate-600 mb-1 block">Attribué par</label>
                  <input value={medalForm.assigned_by} onChange={e => setMedalForm({ ...medalForm, assigned_by: e.target.value })} placeholder="Nom du staff" className="w-full text-sm border border-slate-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-primary-300" />
                </div>
              </div>
            </div>
            <div className="flex items-center justify-end gap-3 p-5 border-t border-slate-200">
              <button onClick={() => setShowMedalForm(false)} className="px-4 py-2 text-sm font-600 text-slate-600 hover:bg-slate-100 rounded-lg transition-colors">Annuler</button>
              <button onClick={saveMedal} disabled={saving} className="flex items-center gap-2 px-5 py-2 bg-primary-600 text-white rounded-lg text-sm font-600 hover:bg-primary-700 transition-colors disabled:opacity-60">
                {saving ? <Loader2 size={14} className="animate-spin" /> : <Award size={14} />}
                Attribuer
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
