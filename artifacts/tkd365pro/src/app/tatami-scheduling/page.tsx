'use client';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import TopBar from '@/components/TopBar';
import { ToastContainer, useToast } from '@/components/ui/Toast';
import CompetitionWorkflowBanner from '@/components/CompetitionWorkflowBanner';
import { useAuth } from '@/contexts/AuthContext';
import { createClient } from '@/lib/supabase/client';
import { useStaffGuard } from '@/hooks/useStaffGuard';
import { useWorkflowGuard } from '@/hooks/useWorkflowGuard';
import WorkflowBlockedBanner from '@/components/WorkflowBlockedBanner';
import { Calendar, Clock, CheckCircle2, AlertTriangle, Loader2, Plus, Trash2, Edit3, Save, X, RefreshCw, Search, Grid3X3, List, Shield, Play, Check,  } from 'lucide-react';
import Link from '@/lib/next-compat/link';
import { buildTatamiQueues } from '@/lib/tatamiQueue';

// ─── Types ────────────────────────────────────────────────────────────────────

interface Competition {
  id: string;
  name: string;
  comp_type: string;
  status: string;
  date_start: string | null;
  city: string | null;
}

interface BracketMatch {
  match_id: string;
  position: number;
  red: string;
  blue: string;
  winner?: string;
}

interface Round {
  round_number: number;
  round_name: string;
  matches: BracketMatch[];
}

interface BracketData {
  rounds: Round[];
  participants: { id: string; name: string; club: string }[];
  pools?: { pool_name: string; participants: string[]; matches: BracketMatch[] }[];
}

interface CompetitionBracket {
  id: string;
  competition_id: string;
  category_name: string;
  bracket_type: string;
  bracket_data: BracketData | null;
  participants_count: number;
  is_generated: boolean;
  source?: 'published_session';
}

interface PublishedBracketSession {
  id: string;
  competition_id: string;
  category_name: string;
  total_athletes: number | null;
}

interface BracketSeedRecord {
  id: string;
  session_id: string | null;
  athlete_id: string | null;
  athlete_name: string;
  athlete_club: string | null;
  seed_number: number;
  matchup_slot: number | null;
  is_bye: boolean;
}

interface MatchSlot {
  id: string;
  competition_id: string;
  bracket_id: string | null;
  category_name: string;
  match_id: string;
  red_athlete: string;
  blue_athlete: string;
  round_name: string;
  tatami_number: number;
  scheduled_time: string;
  duration_minutes: number;
  slot_status: 'scheduled' | 'in_progress' | 'completed' | 'cancelled';
  called_at?: string | null;
  notes: string | null;
  created_at: string;
}

interface TatamiConfig {
  number: number;
  name: string;
  color: string;
  bgColor: string;
  borderColor: string;
}

// ─── Constants ────────────────────────────────────────────────────────────────

const TATAMI_CONFIGS: TatamiConfig[] = [
  { number: 1, name: 'Tatami 1', color: 'text-red-700', bgColor: 'bg-red-50', borderColor: 'border-red-300' },
  { number: 2, name: 'Tatami 2', color: 'text-blue-700', bgColor: 'bg-blue-50', borderColor: 'border-blue-300' },
  { number: 3, name: 'Tatami 3', color: 'text-emerald-700', bgColor: 'bg-emerald-50', borderColor: 'border-emerald-300' },
  { number: 4, name: 'Tatami 4', color: 'text-purple-700', bgColor: 'bg-purple-50', borderColor: 'border-purple-300' },
  { number: 5, name: 'Tatami 5', color: 'text-amber-700', bgColor: 'bg-amber-50', borderColor: 'border-amber-300' },
  { number: 6, name: 'Tatami 6', color: 'text-cyan-700', bgColor: 'bg-cyan-50', borderColor: 'border-cyan-300' },
];

const STATUS_CONFIG = {
  scheduled: { label: 'Planifié', color: 'text-blue-700', bg: 'bg-blue-100', icon: Clock },
  in_progress: { label: 'En cours', color: 'text-amber-700', bg: 'bg-amber-100', icon: Play },
  completed: { label: 'Terminé', color: 'text-emerald-700', bg: 'bg-emerald-100', icon: CheckCircle2 },
  cancelled: { label: 'Annulé', color: 'text-red-700', bg: 'bg-red-100', icon: X },
};

function getSlotStatusConfig(slot: MatchSlot) {
  if (slot.slot_status === 'cancelled' && slot.notes?.startsWith('Double élimination —')) {
    if (slot.notes.includes('non requise')) {
      return { label: 'Finale non requise', color: 'text-slate-600', bg: 'bg-slate-100', icon: X };
    }
    return { label: 'En attente des résultats', color: 'text-amber-800', bg: 'bg-amber-100', icon: Clock };
  }
  return STATUS_CONFIG[slot.slot_status as keyof typeof STATUS_CONFIG] ?? STATUS_CONFIG.scheduled;
}

const TIME_SLOTS = Array.from({ length: 24 }, (_, h) =>
  Array.from({ length: 4 }, (_, q) => {
    const hour = String(h).padStart(2, '0');
    const min = String(q * 15).padStart(2, '0');
    return `${hour}:${min}`;
  })
).flat();

// ─── Component ────────────────────────────────────────────────────────────────

export default function TatamiSchedulingPage() {
  const supabase = createClient();
  const { user } = useAuth();
  const { isAuthorized, isLoading: guardLoading } = useStaffGuard();
  const { toasts, addToast, removeToast } = useToast();

  // State
  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [selectedCompId, setSelectedCompId] = useState('');
  const [brackets, setBrackets] = useState<CompetitionBracket[]>([]);
  const [matchSlots, setMatchSlots] = useState<MatchSlot[]>([]);
  const [loadingComps, setLoadingComps] = useState(true);
  const [loadingBrackets, setLoadingBrackets] = useState(false);
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [savingSlot, setSavingSlot] = useState(false);
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [filterTatami, setFilterTatami] = useState<number | 'all'>('all');
  const [filterStatus, setFilterStatus] = useState<string>('all');
  const [searchText, setSearchText] = useState('');
  const [numTatamis, setNumTatamis] = useState(4);
  const [selectedDate, setSelectedDate] = useState(() => new Date().toISOString().split('T')[0]);

  const workflowGuard = useWorkflowGuard(selectedCompId, ['enrollment', 'validation', 'draws']);

  // Modal state
  const [showAssignModal, setShowAssignModal] = useState(false);
  const [editingSlot, setEditingSlot] = useState<MatchSlot | null>(null);
  const [assignForm, setAssignForm] = useState({
    bracketId: '',
    categoryName: '',
    matchId: '',
    redAthlete: '',
    blueAthlete: '',
    roundName: '',
    tatamiNumber: 1,
    scheduledTime: '09:00',
    durationMinutes: 10,
    notes: '',
  });
  const [conflictWarning, setConflictWarning] = useState<string | null>(null);

  // Realtime ref
  const channelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);

  // ── Fetch competitions ──
  const fetchCompetitions = useCallback(async () => {
    setLoadingComps(true);
    const { data, error } = await supabase
      .from('competitions')
      .select('id, name, comp_type, status, date_start, city')
      .eq('comp_type', 'Kyorugi')
      .order('date_start', { ascending: false });
    if (error) addToast({ type: 'error', message: error.message });
    else setCompetitions((data as Competition[]) || []);
    setLoadingComps(false);
  }, []);

  // ── Fetch brackets ──
  const fetchBrackets = useCallback(async (compId: string) => {
    if (!compId) return;
    setLoadingBrackets(true);
    const { data: legacyData, error: legacyError } = await supabase
      .from('competition_brackets')
      .select('id, competition_id, category_name, bracket_type, bracket_data, participants_count, is_generated')
      .eq('competition_id', compId)
      .eq('is_generated', true)
      .order('category_name');
    if (legacyError) {
      addToast({ type: 'error', message: `Erreur chargement des tableaux : ${legacyError.message}` });
      setLoadingBrackets(false);
      return;
    }

    const { data: sessions, error: sessionsError } = await supabase
      .from('bracket_generation_sessions')
      .select('id, competition_id, category_name, discipline, total_athletes')
      .eq('competition_id', compId)
      .eq('discipline', 'kyorugi')
      .eq('status', 'published');
    if (sessionsError) {
      addToast({ type: 'error', message: `Erreur chargement des tableaux publiés : ${sessionsError.message}` });
      setBrackets((legacyData as CompetitionBracket[]) || []);
      setLoadingBrackets(false);
      return;
    }

    const publishedSessions = (sessions || []) as PublishedBracketSession[];
    let sessionBrackets: CompetitionBracket[] = [];
    if (publishedSessions.length > 0) {
      const { data: seeds, error: seedsError } = await supabase
        .from('bracket_athlete_seeds')
        .select('id, session_id, athlete_id, athlete_name, athlete_club, seed_number, matchup_slot, is_bye')
        .in('session_id', publishedSessions.map(session => session.id))
        .order('matchup_slot', { ascending: true })
        .order('seed_number', { ascending: true });

      if (seedsError) {
        addToast({ type: 'error', message: `Erreur chargement des athlètes des tableaux : ${seedsError.message}` });
        setBrackets((legacyData as CompetitionBracket[]) || []);
        setLoadingBrackets(false);
        return;
      }

      const seedsBySession = new Map<string, BracketSeedRecord[]>();
      for (const seed of (seeds || []) as BracketSeedRecord[]) {
        if (!seed.session_id) continue;
        const sessionSeeds = seedsBySession.get(seed.session_id) || [];
        sessionSeeds.push(seed);
        seedsBySession.set(seed.session_id, sessionSeeds);
      }

      sessionBrackets = publishedSessions.map(session => {
        const sessionSeeds = seedsBySession.get(session.id) || [];
        const matchupGroups = new Map<number, BracketSeedRecord[]>();
        for (const seed of sessionSeeds) {
          if (seed.matchup_slot == null || seed.is_bye || !seed.athlete_name?.trim()) continue;
          const group = matchupGroups.get(seed.matchup_slot) || [];
          group.push(seed);
          matchupGroups.set(seed.matchup_slot, group);
        }

        const matches = [...matchupGroups.entries()]
          .sort(([slotA], [slotB]) => slotA - slotB)
          .flatMap(([slot, athletes]) => athletes.length === 2 ? [{
            match_id: `session:${session.id}:match:${slot}:${athletes[0].athlete_id || encodeURIComponent(athletes[0].athlete_name.trim().toLocaleLowerCase())}:${athletes[1].athlete_id || encodeURIComponent(athletes[1].athlete_name.trim().toLocaleLowerCase())}`,
            position: slot,
            red: athletes[0].athlete_name,
            blue: athletes[1].athlete_name,
          }] : []);
        const participants = sessionSeeds
          .filter(seed => !seed.is_bye && seed.athlete_name?.trim())
          .map(seed => ({
            id: seed.athlete_id || seed.id,
            name: seed.athlete_name,
            club: seed.athlete_club || '',
          }));

        return {
          id: `session:${session.id}`,
          competition_id: session.competition_id,
          category_name: session.category_name,
          bracket_type: 'single_elimination',
          bracket_data: {
            rounds: matches.length > 0 ? [{ round_number: 1, round_name: 'Premier tour', matches }] : [],
            participants,
          },
          participants_count: session.total_athletes || participants.length,
          is_generated: true,
          source: 'published_session',
        };
      });
    }

    const sessionCategories = new Set(sessionBrackets.map(bracket => bracket.category_name.trim().toLocaleLowerCase()));
    const legacyBrackets = ((legacyData as CompetitionBracket[]) || [])
      .filter(bracket => !sessionCategories.has(bracket.category_name.trim().toLocaleLowerCase()));
    setBrackets([...legacyBrackets, ...sessionBrackets]);
    setLoadingBrackets(false);
  }, []);

  // ── Fetch match slots ──
  const fetchMatchSlots = useCallback(async (compId: string) => {
    if (!compId) return;
    setLoadingSlots(true);
    const { data, error } = await supabase
      .from('tatami_match_slots')
      .select('*')
      .eq('competition_id', compId)
      .order('scheduled_time', { ascending: true });
    if (error) addToast({ type: 'error', message: error.message });
    else setMatchSlots((data as MatchSlot[]) || []);
    setLoadingSlots(false);
  }, []);

  // ── Realtime subscription ──
  const subscribeRealtime = useCallback((compId: string) => {
    if (channelRef.current) {
      supabase.removeChannel(channelRef.current);
    }
    const channel = supabase
      .channel(`tatami_slots_${compId}`)
      .on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: 'tatami_match_slots',
        filter: `competition_id=eq.${compId}`,
      }, () => {
        fetchMatchSlots(compId);
      })
      .on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: 'bracket_generation_sessions',
        filter: `competition_id=eq.${compId}`,
      }, () => {
        fetchBrackets(compId);
      })
      .subscribe();
    channelRef.current = channel;
  }, [fetchBrackets, fetchMatchSlots]);

  useEffect(() => {
    fetchCompetitions();
    return () => {
      if (channelRef.current) supabase.removeChannel(channelRef.current);
    };
  }, []);

  useEffect(() => {
    if (selectedCompId) {
      fetchBrackets(selectedCompId);
      fetchMatchSlots(selectedCompId);
      subscribeRealtime(selectedCompId);
    } else {
      setBrackets([]);
      setMatchSlots([]);
    }
  }, [selectedCompId]);

  // ── Check for conflicts ──
  const checkConflict = useCallback((tatamiNumber: number, scheduledTime: string, durationMinutes: number, excludeId?: string) => {
    const newStart = new Date(`${selectedDate}T${scheduledTime}`).getTime();
    const newEnd = newStart + durationMinutes * 60000;

    const conflict = matchSlots.find(slot => {
      if (excludeId && slot.id === excludeId) return false;
      if (slot.tatami_number !== tatamiNumber) return false;
      if (slot.slot_status === 'cancelled') return false;
      const slotDate = slot.scheduled_time.split('T')[0];
      if (slotDate !== selectedDate) return false;
      const slotStart = new Date(slot.scheduled_time).getTime();
      const slotEnd = slotStart + slot.duration_minutes * 60000;
      return newStart < slotEnd && newEnd > slotStart;
    });

    return conflict ? `Conflit avec "${conflict.red_athlete} vs ${conflict.blue_athlete}" (${conflict.round_name}) sur ce tatami` : null;
  }, [matchSlots, selectedDate]);

  // ── Watch form for conflicts ──
  useEffect(() => {
    if (!showAssignModal) return;
    const warning = checkConflict(
      assignForm.tatamiNumber,
      assignForm.scheduledTime,
      assignForm.durationMinutes,
      editingSlot?.id
    );
    setConflictWarning(warning);
  }, [assignForm.tatamiNumber, assignForm.scheduledTime, assignForm.durationMinutes, showAssignModal]);

  // ── Open assign modal ──
  const openAssignModal = (bracket?: CompetitionBracket, match?: BracketMatch, roundName?: string) => {
    setEditingSlot(null);
    setAssignForm({
      bracketId: bracket?.source === 'published_session' ? '' : bracket?.id || '',
      categoryName: bracket?.category_name || '',
      matchId: match?.match_id || '',
      redAthlete: match?.red || '',
      blueAthlete: match?.blue || '',
      roundName: roundName || '',
      tatamiNumber: 1,
      scheduledTime: '09:00',
      durationMinutes: 10,
      notes: '',
    });
    setConflictWarning(null);
    setShowAssignModal(true);
  };

  const openEditModal = (slot: MatchSlot) => {
    setEditingSlot(slot);
    const timeStr = new Date(slot.scheduled_time).toTimeString().slice(0, 5);
    setAssignForm({
      bracketId: slot.bracket_id || '',
      categoryName: slot.category_name,
      matchId: slot.match_id,
      redAthlete: slot.red_athlete,
      blueAthlete: slot.blue_athlete,
      roundName: slot.round_name,
      tatamiNumber: slot.tatami_number,
      scheduledTime: timeStr,
      durationMinutes: slot.duration_minutes,
      notes: slot.notes || '',
    });
    setConflictWarning(null);
    setShowAssignModal(true);
  };

  // ── Save slot ──
  const saveSlot = async () => {
    if (!selectedCompId) return;
    if (conflictWarning) {
      addToast({ type: 'error', message: 'Résolvez le conflit avant de sauvegarder.' });
      return;
    }
    if (!assignForm.redAthlete || !assignForm.blueAthlete) {
      addToast({ type: 'error', message: 'Les deux athlètes sont requis.' });
      return;
    }
    setSavingSlot(true);
    const scheduledDatetime = `${selectedDate}T${assignForm.scheduledTime}:00`;

    if (editingSlot) {
      const { error } = await supabase
        .from('tatami_match_slots')
        .update({
          tatami_number: assignForm.tatamiNumber,
          scheduled_time: scheduledDatetime,
          duration_minutes: assignForm.durationMinutes,
          notes: assignForm.notes || null,
          updated_at: new Date().toISOString(),
        })
        .eq('id', editingSlot.id);
      if (error) addToast({ type: 'error', message: error.message });
      else {
        addToast({ type: 'success', message: 'Créneau mis à jour.' });
        setShowAssignModal(false);
        fetchMatchSlots(selectedCompId);
      }
    } else {
      const { error } = await supabase
        .from('tatami_match_slots')
        .insert({
          competition_id: selectedCompId,
          bracket_id: assignForm.bracketId || null,
          category_name: assignForm.categoryName,
          match_id: assignForm.matchId,
          red_athlete: assignForm.redAthlete,
          blue_athlete: assignForm.blueAthlete,
          round_name: assignForm.roundName,
          tatami_number: assignForm.tatamiNumber,
          scheduled_time: scheduledDatetime,
          duration_minutes: assignForm.durationMinutes,
          slot_status: 'scheduled',
          notes: assignForm.notes || null,
        });
      if (error) addToast({ type: 'error', message: error.message });
      else {
        addToast({ type: 'success', message: 'Match planifié avec succès.' });
        setShowAssignModal(false);
        fetchMatchSlots(selectedCompId);
      }
    }
    setSavingSlot(false);
  };

  // ── Delete slot ──
  const deleteSlot = async (slotId: string) => {
    const slot = matchSlots.find(item => item.id === slotId);
    if (slot?.slot_status === 'in_progress') {
      addToast({ type: 'error', message: 'Un combat en cours ne peut pas être supprimé. Clôturez d’abord son résultat.' });
      return;
    }
    const { error } = await supabase
      .from('tatami_match_slots')
      .delete()
      .eq('id', slotId);
    if (error) addToast({ type: 'error', message: error.message });
    else {
      addToast({ type: 'success', message: 'Créneau supprimé.' });
      fetchMatchSlots(selectedCompId);
    }
  };

  // ── Filtered slots ──
  const filteredSlots = matchSlots.filter(slot => {
    if (filterTatami !== 'all' && slot.tatami_number !== filterTatami) return false;
    if (filterStatus !== 'all' && slot.slot_status !== filterStatus) return false;
    if (searchText) {
      const q = searchText.toLowerCase();
      if (!slot.red_athlete.toLowerCase().includes(q) &&
          !slot.blue_athlete.toLowerCase().includes(q) &&
          !slot.category_name.toLowerCase().includes(q)) return false;
    }
    return true;
  });

  // ── Slots by tatami ──
  const slotsByTatami = (tatamiNum: number) =>
    filteredSlots.filter(s => s.tatami_number === tatamiNum).sort(
      (a, b) => new Date(a.scheduled_time).getTime() - new Date(b.scheduled_time).getTime()
    );

  // ── All matches from brackets ──
  const allBracketMatches = brackets.flatMap(bracket => {
    if (!bracket.bracket_data) return [];
    const rounds = bracket.bracket_data.rounds || [];
    const pools = bracket.bracket_data.pools || [];
    const fromRounds = rounds.flatMap(r =>
      r.matches.map(m => ({ bracket, match: m, roundName: r.round_name }))
    );
    const fromPools = pools.flatMap(p =>
      p.matches.map(m => ({ bracket, match: m, roundName: p.pool_name }))
    );
    return [...fromRounds, ...fromPools];
  });

  const publishedSessionMatchIds = new Set(
    allBracketMatches
      .filter(({ bracket }) => bracket.source === 'published_session')
      .map(({ match }) => match.match_id)
  );
  const staleSessionSlotIds = new Set(matchSlots
    .filter(slot =>
      !slot.bracket_id &&
      slot.match_id.startsWith('session:') &&
      slot.slot_status !== 'completed' &&
      slot.slot_status !== 'cancelled' &&
      !publishedSessionMatchIds.has(slot.match_id)
    )
    .map(slot => slot.id));

  const scheduledMatchIds = new Set(matchSlots.map(s =>
    s.bracket_id ? `${s.bracket_id}_${s.match_id}` : `session_${s.match_id}`
  ));
  const unscheduledMatches = allBracketMatches.filter(
    ({ bracket, match }) => !scheduledMatchIds.has(
      bracket.source === 'published_session' ? `session_${match.match_id}` : `${bracket.id}_${match.match_id}`
    )
  );

  // ── Stats ──
  const stats = {
    total: matchSlots.length,
    scheduled: matchSlots.filter(s => s.slot_status === 'scheduled').length,
    inProgress: matchSlots.filter(s => s.slot_status === 'in_progress').length,
    completed: matchSlots.filter(s => s.slot_status === 'completed').length,
    unscheduled: unscheduledMatches.length,
  };
  const tatamiQueues = buildTatamiQueues(matchSlots);

  const formatTime = (iso: string) => {
    try { return new Date(iso).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }); }
    catch { return '--:--'; }
  };

  if (guardLoading) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <Loader2 className="w-8 h-8 text-blue-600 animate-spin" />
      </div>
    );
  }
  if (!isAuthorized) return null;

  return (
    <div className="min-h-screen bg-gray-50">
      <TopBar />
      <CompetitionWorkflowBanner
        currentStep="tatami"
        completedSteps={['enrollment', 'validation', 'draws']}
        showNextStep={stats.completed > 0}
        nextStepHref="/judge-scoring"
        nextStepLabel="Étape suivante : Saisie des Scores"
      />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <div className="max-w-screen-2xl mx-auto px-4 py-6 space-y-6">

        {/* ── Header ── */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
              <Grid3X3 className="w-7 h-7 text-blue-600" />
              Planification des Tatamis
            </h1>
            <p className="text-sm text-gray-500 mt-1">
              Affectez les matchs des brackets aux tatamis et créneaux horaires — prévention des doubles réservations et suivi en temps réel
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => { if (selectedCompId) { fetchBrackets(selectedCompId); fetchMatchSlots(selectedCompId); } }}
              className="flex items-center gap-1.5 px-3 py-2 text-sm text-gray-600 bg-white border border-gray-200 rounded-lg hover:bg-gray-50"
            >
              <RefreshCw className="w-4 h-4" />
              Actualiser
            </button>
            <button
              onClick={() => openAssignModal()}
              disabled={!selectedCompId}
              className="flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <Plus className="w-4 h-4" />
              Nouveau créneau
            </button>
            {stats.completed > 0 && (
              <Link
                href="/judge-scoring"
                className="flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-emerald-600 rounded-lg hover:bg-emerald-700 transition-colors shadow-sm"
              >
                <Check className="w-4 h-4" />
                Saisie des scores →
              </Link>
            )}
          </div>
        </div>

        {/* ── Competition + Date Selector ── */}
        <div className="bg-white rounded-xl border border-gray-200 p-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-gray-500 mb-1">Compétition Kyorugi</label>
              {loadingComps ? (
                <div className="flex items-center gap-2 text-sm text-gray-400"><Loader2 className="w-4 h-4 animate-spin" /> Chargement…</div>
              ) : (
                <select
                  value={selectedCompId}
                  onChange={e => setSelectedCompId(e.target.value)}
                  className="w-full text-sm border border-gray-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <option value="">— Sélectionner une compétition —</option>
                  {competitions.map(c => (
                    <option key={c.id} value={c.id}>{c.name} {c.date_start ? `(${c.date_start.split('T')[0]})` : ''}</option>
                  ))}
                </select>
              )}
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-500 mb-1">Date de planification</label>
              <input
                type="date"
                value={selectedDate}
                onChange={e => setSelectedDate(e.target.value)}
                className="w-full text-sm border border-gray-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-500 mb-1">Nombre de tatamis actifs</label>
              <select
                value={numTatamis}
                onChange={e => setNumTatamis(Number(e.target.value))}
                className="w-full text-sm border border-gray-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                {[1, 2, 3, 4, 5, 6].map(n => <option key={n} value={n}>{n} tatami{n > 1 ? 's' : ''}</option>)}
              </select>
            </div>
          </div>
        </div>

        {selectedCompId && tatamiQueues.length > 0 && (
          <section className="rounded-xl border border-slate-200 bg-white p-4" aria-live="polite">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-slate-900">Files de passage par tatami</h2>
                <p className="text-xs text-slate-500">Le prochain combat suit l’horaire et les temps de récupération prévus.</p>
              </div>
              <span className="rounded-full bg-blue-50 px-2.5 py-1 text-xs font-semibold text-blue-700">
                {tatamiQueues.reduce((count, queue) => count + queue.waiting.length + Number(Boolean(queue.next)), 0)} combats en attente
              </span>
            </div>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
              {tatamiQueues.map(queue => (
                <article key={queue.tatamiNumber} className={`rounded-lg border p-3 ${queue.conflict ? 'border-red-300 bg-red-50' : 'border-slate-200 bg-slate-50'}`}>
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <h3 className="font-bold text-slate-800">Tatami {queue.tatamiNumber}</h3>
                    {queue.conflict ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-red-100 px-2 py-0.5 text-xs font-semibold text-red-700">
                        <AlertTriangle className="h-3.5 w-3.5" /> Conflit
                      </span>
                    ) : (
                      <span className="text-xs text-slate-500">{queue.waiting.length + Number(Boolean(queue.next))} à venir</span>
                    )}
                  </div>
                  {queue.conflict && (
                    <p className="mb-2 text-xs font-medium text-red-700">Plusieurs combats actifs ou appels simultanés sont détectés. Vérifiez le tatami avant de poursuivre.</p>
                  )}
                  <div className="space-y-2">
                    <div className="rounded-md border border-emerald-200 bg-emerald-50 p-2">
                      <div className="text-[11px] font-bold uppercase tracking-wide text-emerald-700">En cours</div>
                      {queue.active ? (
                        <div className="mt-1 text-sm font-semibold text-slate-800">
                          {queue.active.red_athlete} <span className="text-slate-400">—</span> {queue.active.blue_athlete}
                          <div className="text-xs font-normal text-slate-600">{queue.active.category_name} · {queue.active.round_name}</div>
                        </div>
                      ) : <p className="mt-1 text-sm text-slate-500">Tatami libre</p>}
                    </div>
                    <div className={`rounded-md border p-2 ${queue.called ? 'border-amber-200 bg-amber-50' : 'border-blue-200 bg-blue-50'}`}>
                      <div className={`text-[11px] font-bold uppercase tracking-wide ${queue.called ? 'text-amber-700' : 'text-blue-700'}`}>
                        {queue.called ? 'Appel à confirmer' : 'Prochain planifié'}
                      </div>
                      {queue.next ? (
                        <div className="mt-1 text-sm font-semibold text-slate-800">
                          {queue.next.red_athlete} <span className="text-slate-400">—</span> {queue.next.blue_athlete}
                          <div className="text-xs font-normal text-slate-600">
                            {queue.next.category_name} · {queue.next.round_name} · {formatTime(queue.next.scheduled_time)}
                          </div>
                          {queue.called && (
                            <div className="mt-1 text-xs font-semibold text-amber-700">En attente de confirmation par l’arbitre</div>
                          )}
                        </div>
                      ) : <p className="mt-1 text-sm text-slate-500">Aucun combat restant</p>}
                    </div>
                    {queue.waiting.length > 0 && (
                      <p className="text-xs text-slate-500">
                        Puis {queue.waiting.length} combat{queue.waiting.length > 1 ? 's' : ''} dans la file
                      </p>
                    )}
                  </div>
                </article>
              ))}
            </div>
          </section>
        )}

        {/* ── Workflow guard: block if enrollment/validation/draws not done ── */}
        {selectedCompId && workflowGuard.loading && (
          <div className="flex items-center justify-center py-12">
            <Loader2 className="w-6 h-6 animate-spin text-slate-400" />
          </div>
        )}

        {selectedCompId && !workflowGuard.loading && !workflowGuard.isUnlocked && (
          <WorkflowBlockedBanner
            missingSteps={workflowGuard.missingSteps}
            missingStepLabels={workflowGuard.missingStepLabels}
            onRefresh={workflowGuard.refresh}
            refreshing={workflowGuard.loading}
          />
        )}

        {selectedCompId && !workflowGuard.loading && workflowGuard.isUnlocked && (
          <>
            {staleSessionSlotIds.size > 0 && (
              <div role="alert" className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
                <AlertTriangle className="mt-0.5 h-4 w-4 flex-shrink-0" />
                <span>
                  {staleSessionSlotIds.size} créneau{staleSessionSlotIds.size !== 1 ? 'x' : ''} actif{staleSessionSlotIds.size !== 1 ? 's' : ''} correspond{staleSessionSlotIds.size !== 1 ? 'ent' : ''} à un tableau modifié ou non publié. Vérifiez-les avant le jour J.
                </span>
              </div>
            )}

            {/* ── Stats ── */}
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
              {[
                { label: 'Total planifiés', value: stats.total, icon: Calendar, color: 'text-blue-600', bg: 'bg-blue-50' },
                { label: 'À venir', value: stats.scheduled, icon: Clock, color: 'text-indigo-600', bg: 'bg-indigo-50' },
                { label: 'En cours', value: stats.inProgress, icon: Play, color: 'text-amber-600', bg: 'bg-amber-50' },
                { label: 'Terminés', value: stats.completed, icon: CheckCircle2, color: 'text-emerald-600', bg: 'bg-emerald-50' },
                { label: 'Non planifiés', value: stats.unscheduled, icon: AlertTriangle, color: 'text-red-600', bg: 'bg-red-50' },
              ].map(stat => (
                <div key={stat.label} className="bg-white rounded-xl border border-gray-200 p-3 flex items-center gap-3">
                  <div className={`w-9 h-9 rounded-lg ${stat.bg} flex items-center justify-center flex-shrink-0`}>
                    <stat.icon className={`w-5 h-5 ${stat.color}`} />
                  </div>
                  <div>
                    <div className="text-xl font-bold text-gray-900">{stat.value}</div>
                    <div className="text-xs text-gray-500">{stat.label}</div>
                  </div>
                </div>
              ))}
            </div>

            {/* ── Filters + View Toggle ── */}
            <div className="bg-white rounded-xl border border-gray-200 p-3 flex flex-wrap items-center gap-3">
              <div className="relative flex-1 min-w-[180px]">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                <input
                  type="text"
                  placeholder="Rechercher athlète, catégorie…"
                  value={searchText}
                  onChange={e => setSearchText(e.target.value)}
                  className="w-full pl-9 pr-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <select
                value={filterTatami}
                onChange={e => setFilterTatami(e.target.value === 'all' ? 'all' : Number(e.target.value))}
                className="text-sm border border-gray-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="all">Tous les tatamis</option>
                {TATAMI_CONFIGS.slice(0, numTatamis).map(t => (
                  <option key={t.number} value={t.number}>{t.name}</option>
                ))}
              </select>
              <select
                value={filterStatus}
                onChange={e => setFilterStatus(e.target.value)}
                className="text-sm border border-gray-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="all">Tous les statuts</option>
                {Object.entries(STATUS_CONFIG).map(([k, v]) => (
                  <option key={k} value={k}>{v.label}</option>
                ))}
              </select>
              <div className="flex items-center gap-1 bg-gray-100 rounded-lg p-1">
                <button
                  onClick={() => setViewMode('grid')}
                  className={`p-1.5 rounded-md transition-colors ${viewMode === 'grid' ? 'bg-white shadow text-blue-600' : 'text-gray-500 hover:text-gray-700'}`}
                >
                  <Grid3X3 className="w-4 h-4" />
                </button>
                <button
                  onClick={() => setViewMode('list')}
                  className={`p-1.5 rounded-md transition-colors ${viewMode === 'list' ? 'bg-white shadow text-blue-600' : 'text-gray-500 hover:text-gray-700'}`}
                >
                  <List className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* ── Main Content ── */}
            <div className="grid grid-cols-1 xl:grid-cols-4 gap-6">

              {/* Left: Unscheduled Matches */}
              <div className="xl:col-span-1">
                <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
                  <div className="px-4 py-3 border-b border-gray-100 flex items-center justify-between">
                    <h2 className="font-semibold text-gray-800 text-sm flex items-center gap-2">
                      <AlertTriangle className="w-4 h-4 text-amber-500" />
                      Matchs non planifiés
                    </h2>
                    <span className="text-xs bg-amber-100 text-amber-700 px-2 py-0.5 rounded-full font-medium">
                      {unscheduledMatches.length}
                    </span>
                  </div>
                  {loadingBrackets ? (
                    <div className="p-6 flex justify-center"><Loader2 className="w-5 h-5 animate-spin text-gray-400" /></div>
                  ) : unscheduledMatches.length === 0 ? (
                    <div className="p-6 text-center text-sm text-gray-400">
                      <CheckCircle2 className="w-8 h-8 text-emerald-400 mx-auto mb-2" />
                      Tous les matchs sont planifiés
                    </div>
                  ) : (
                    <div className="divide-y divide-gray-50 max-h-[600px] overflow-y-auto">
                      {unscheduledMatches.map(({ bracket, match, roundName }) => (
                        <div key={`${bracket.id}_${match.match_id}`} className="p-3 hover:bg-gray-50 group">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="text-xs font-medium text-blue-600 truncate">{bracket.category_name}</div>
                              <div className="text-xs text-gray-500">{roundName}</div>
                              <div className="mt-1 space-y-0.5">
                                <div className="flex items-center gap-1.5">
                                  <span className="w-2 h-2 rounded-full bg-red-500 flex-shrink-0" />
                                  <span className="text-xs text-gray-700 truncate">{match.red}</span>
                                </div>
                                <div className="flex items-center gap-1.5">
                                  <span className="w-2 h-2 rounded-full bg-blue-500 flex-shrink-0" />
                                  <span className="text-xs text-gray-700 truncate">{match.blue}</span>
                                </div>
                              </div>
                            </div>
                            <button
                              onClick={() => openAssignModal(bracket, match, roundName)}
                              className="flex-shrink-0 p-1.5 text-blue-600 hover:bg-blue-50 rounded-lg opacity-0 group-hover:opacity-100 transition-opacity"
                              title="Planifier ce match"
                            >
                              <Plus className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Right: Tatami Grid or List */}
              <div className="xl:col-span-3">
                {loadingSlots ? (
                  <div className="bg-white rounded-xl border border-gray-200 p-12 flex justify-center">
                    <Loader2 className="w-6 h-6 animate-spin text-blue-500" />
                  </div>
                ) : viewMode === 'grid' ? (
                  <div className={`grid gap-4 ${numTatamis <= 2 ? 'grid-cols-1 sm:grid-cols-2' : numTatamis <= 4 ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-2' : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3'}`}>
                    {TATAMI_CONFIGS.slice(0, numTatamis).map(tatami => {
                      const slots = slotsByTatami(tatami.number);
                      const activeSlot = slots.find(s => s.slot_status === 'in_progress');
                      return (
                        <div key={tatami.number} className={`bg-white rounded-xl border-2 ${tatami.borderColor} overflow-hidden`}>
                          {/* Tatami Header */}
                          <div className={`px-4 py-3 ${tatami.bgColor} flex items-center justify-between`}>
                            <div className="flex items-center gap-2">
                              <div className={`w-7 h-7 rounded-lg bg-white flex items-center justify-center font-bold text-sm ${tatami.color}`}>
                                {tatami.number}
                              </div>
                              <span className={`font-semibold text-sm ${tatami.color}`}>{tatami.name}</span>
                              {activeSlot && (
                                <span className="flex items-center gap-1 text-xs bg-amber-100 text-amber-700 px-2 py-0.5 rounded-full font-medium">
                                  <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse" />
                                  En cours
                                </span>
                              )}
                            </div>
                            <span className="text-xs text-gray-500">{slots.length} match{slots.length !== 1 ? 's' : ''}</span>
                          </div>

                          {/* Slots */}
                          <div className="divide-y divide-gray-50 max-h-72 overflow-y-auto">
                            {slots.length === 0 ? (
                              <div className="p-4 text-center text-xs text-gray-400">Aucun match planifié</div>
                            ) : (
                              slots.map(slot => {
                                const sc = getSlotStatusConfig(slot);
                                return (
                                  <div key={slot.id} className={`p-3 ${slot.slot_status === 'in_progress' ? 'bg-amber-50' : ''}`}>
                                    <div className="flex items-start justify-between gap-2">
                                      <div className="min-w-0 flex-1">
                                        <div className="flex items-center gap-2 mb-1">
                                          <span className="text-xs font-medium text-gray-500">{formatTime(slot.scheduled_time)}</span>
                                          <span className={`text-xs px-1.5 py-0.5 rounded-full font-medium ${sc.bg} ${sc.color}`}>
                                            {sc.label}
                                          </span>
                                        </div>
                                        <div className="text-xs font-medium text-blue-600 truncate">{slot.category_name}</div>
                                        <div className="text-xs text-gray-400">{slot.round_name}</div>
                                        {staleSessionSlotIds.has(slot.id) && <div className="mt-1 text-xs font-semibold text-amber-700">Tableau modifié ou non publié — à vérifier</div>}
                                        <div className="mt-1 space-y-0.5">
                                          <div className="flex items-center gap-1.5">
                                            <span className="w-2 h-2 rounded-full bg-red-500 flex-shrink-0" />
                                            <span className="text-xs text-gray-700 truncate">{slot.red_athlete}</span>
                                          </div>
                                          <div className="flex items-center gap-1.5">
                                            <span className="w-2 h-2 rounded-full bg-blue-500 flex-shrink-0" />
                                            <span className="text-xs text-gray-700 truncate">{slot.blue_athlete}</span>
                                          </div>
                                        </div>
                                        <div className="text-xs text-gray-400 mt-1">{slot.duration_minutes} min</div>
                                      </div>
                                      <div className="flex flex-col gap-1 flex-shrink-0">
                                        <button onClick={() => openEditModal(slot)} className="p-1 text-gray-500 hover:bg-gray-100 rounded" title="Modifier">
                                          <Edit3 className="w-3.5 h-3.5" />
                                        </button>
                                        <button onClick={() => deleteSlot(slot.id)} className="p-1 text-red-500 hover:bg-red-50 rounded" title="Supprimer">
                                          <Trash2 className="w-3.5 h-3.5" />
                                        </button>
                                      </div>
                                    </div>
                                  </div>
                                );
                              })
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  /* List View */
                  <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
                    <div className="px-4 py-3 border-b border-gray-100">
                      <h2 className="font-semibold text-gray-800 text-sm">Tous les créneaux planifiés</h2>
                    </div>
                    {filteredSlots.length === 0 ? (
                      <div className="p-12 text-center text-sm text-gray-400">
                        <Calendar className="w-10 h-10 text-gray-300 mx-auto mb-3" />
                        Aucun créneau planifié
                      </div>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-sm">
                          <thead className="bg-gray-50 border-b border-gray-100">
                            <tr>
                              <th className="text-left px-4 py-3 text-xs font-medium text-gray-500">Heure</th>
                              <th className="text-left px-4 py-3 text-xs font-medium text-gray-500">Tatami</th>
                              <th className="text-left px-4 py-3 text-xs font-medium text-gray-500">Catégorie / Tour</th>
                              <th className="text-left px-4 py-3 text-xs font-medium text-gray-500">Rouge</th>
                              <th className="text-left px-4 py-3 text-xs font-medium text-gray-500">Bleu</th>
                              <th className="text-left px-4 py-3 text-xs font-medium text-gray-500">Durée</th>
                              <th className="text-left px-4 py-3 text-xs font-medium text-gray-500">Statut</th>
                              <th className="text-right px-4 py-3 text-xs font-medium text-gray-500">Actions</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-gray-50">
                            {filteredSlots.map(slot => {
                              const sc = getSlotStatusConfig(slot);
                              const tc = TATAMI_CONFIGS.find(t => t.number === slot.tatami_number);
                              return (
                                <tr key={slot.id} className="hover:bg-gray-50">
                                  <td className="px-4 py-3 font-medium text-gray-900">{formatTime(slot.scheduled_time)}</td>
                                  <td className="px-4 py-3">
                                    <span className={`text-xs font-medium px-2 py-1 rounded-full ${tc?.bgColor || 'bg-gray-100'} ${tc?.color || 'text-gray-700'}`}>
                                      T{slot.tatami_number}
                                    </span>
                                  </td>
                                  <td className="px-4 py-3">
                                    <div className="text-xs font-medium text-blue-600">{slot.category_name}</div>
                                    <div className="text-xs text-gray-400">{slot.round_name}</div>
                                    {staleSessionSlotIds.has(slot.id) && <div className="mt-1 text-xs font-semibold text-amber-700">Tableau modifié ou non publié — à vérifier</div>}
                                  </td>
                                  <td className="px-4 py-3">
                                    <div className="flex items-center gap-1.5">
                                      <span className="w-2 h-2 rounded-full bg-red-500" />
                                      <span className="text-xs text-gray-700">{slot.red_athlete}</span>
                                    </div>
                                  </td>
                                  <td className="px-4 py-3">
                                    <div className="flex items-center gap-1.5">
                                      <span className="w-2 h-2 rounded-full bg-blue-500" />
                                      <span className="text-xs text-gray-700">{slot.blue_athlete}</span>
                                    </div>
                                  </td>
                                  <td className="px-4 py-3 text-xs text-gray-500">{slot.duration_minutes} min</td>
                                  <td className="px-4 py-3">
                                    <span className={`text-xs px-2 py-1 rounded-full font-medium ${sc.bg} ${sc.color}`}>{sc.label}</span>
                                  </td>
                                  <td className="px-4 py-3">
                                    <div className="flex items-center justify-end gap-1">
                                      <button onClick={() => openEditModal(slot)} className="p-1.5 text-gray-500 hover:bg-gray-100 rounded-lg" title="Modifier">
                                        <Edit3 className="w-3.5 h-3.5" />
                                      </button>
                                      <button onClick={() => deleteSlot(slot.id)} className="p-1.5 text-red-500 hover:bg-red-50 rounded-lg" title="Supprimer">
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                    </div>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          </>
        )}
      </div>

      {/* ── Assign / Edit Modal ── */}
      {showAssignModal && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto">
            <div className="px-6 py-4 border-b border-gray-100 flex items-center justify-between">
              <h3 className="font-semibold text-gray-900 flex items-center gap-2">
                <Calendar className="w-5 h-5 text-blue-600" />
                {editingSlot ? 'Modifier le créneau' : 'Planifier un match'}
              </h3>
              <button onClick={() => setShowAssignModal(false)} className="p-1.5 text-gray-400 hover:text-gray-600 hover:bg-gray-100 rounded-lg">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-4">
              {/* Match info (read-only if from bracket) */}
              <div className="bg-gray-50 rounded-xl p-4 space-y-3">
                <div>
                  <label className="block text-xs font-medium text-gray-500 mb-1">Catégorie</label>
                  <input
                    type="text"
                    value={assignForm.categoryName}
                    onChange={e => setAssignForm(f => ({ ...f, categoryName: e.target.value }))}
                    placeholder="ex: Senior Hommes -80kg"
                    className="w-full text-sm border border-gray-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-500 mb-1">Tour / Phase</label>
                  <input
                    type="text"
                    value={assignForm.roundName}
                    onChange={e => setAssignForm(f => ({ ...f, roundName: e.target.value }))}
                    placeholder="ex: Quarts de finale"
                    className="w-full text-sm border border-gray-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-gray-500 mb-1">
                      <span className="inline-block w-2 h-2 rounded-full bg-red-500 mr-1" />
                      Athlète Rouge
                    </label>
                    <input
                      type="text"
                      value={assignForm.redAthlete}
                      onChange={e => setAssignForm(f => ({ ...f, redAthlete: e.target.value }))}
                      placeholder="Nom athlète rouge"
                      className="w-full text-sm border border-gray-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-gray-500 mb-1">
                      <span className="inline-block w-2 h-2 rounded-full bg-blue-500 mr-1" />
                      Athlète Bleu
                    </label>
                    <input
                      type="text"
                      value={assignForm.blueAthlete}
                      onChange={e => setAssignForm(f => ({ ...f, blueAthlete: e.target.value }))}
                      placeholder="Nom athlète bleu"
                      className="w-full text-sm border border-gray-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                </div>
              </div>

              {/* Tatami + Time */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-gray-500 mb-1">Tatami</label>
                  <select
                    value={assignForm.tatamiNumber}
                    onChange={e => setAssignForm(f => ({ ...f, tatamiNumber: Number(e.target.value) }))}
                    className="w-full text-sm border border-gray-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    {TATAMI_CONFIGS.slice(0, numTatamis).map(t => (
                      <option key={t.number} value={t.number}>{t.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-500 mb-1">Durée (min)</label>
                  <input
                    type="number"
                    min={5}
                    max={60}
                    value={assignForm.durationMinutes}
                    onChange={e => setAssignForm(f => ({ ...f, durationMinutes: Number(e.target.value) }))}
                    className="w-full text-sm border border-gray-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-gray-500 mb-1">Heure de début</label>
                <select
                  value={assignForm.scheduledTime}
                  onChange={e => setAssignForm(f => ({ ...f, scheduledTime: e.target.value }))}
                  className="w-full text-sm border border-gray-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  {TIME_SLOTS.filter(t => t >= '07:00' && t <= '21:00').map(t => (
                    <option key={t} value={t}>{t}</option>
                  ))}
                </select>
              </div>

              {/* Conflict Warning */}
              {conflictWarning && (
                <div className="flex items-start gap-2 bg-red-50 border border-red-200 rounded-xl p-3">
                  <AlertTriangle className="w-4 h-4 text-red-500 flex-shrink-0 mt-0.5" />
                  <div>
                    <div className="text-xs font-semibold text-red-700">Double réservation détectée</div>
                    <div className="text-xs text-red-600 mt-0.5">{conflictWarning}</div>
                  </div>
                </div>
              )}

              {!conflictWarning && assignForm.tatamiNumber && assignForm.scheduledTime && (
                <div className="flex items-center gap-2 bg-emerald-50 border border-emerald-200 rounded-xl p-3">
                  <Shield className="w-4 h-4 text-emerald-500" />
                  <span className="text-xs text-emerald-700 font-medium">Créneau disponible — aucun conflit détecté</span>
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-gray-500 mb-1">Notes (optionnel)</label>
                <textarea
                  value={assignForm.notes}
                  onChange={e => setAssignForm(f => ({ ...f, notes: e.target.value }))}
                  rows={2}
                  placeholder="Remarques, arbitre assigné…"
                  className="w-full text-sm border border-gray-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none"
                />
              </div>
            </div>

            <div className="px-6 py-4 border-t border-gray-100 flex justify-end gap-3">
              <button
                onClick={() => setShowAssignModal(false)}
                className="px-4 py-2 text-sm text-gray-600 bg-gray-100 rounded-lg hover:bg-gray-200"
              >
                Annuler
              </button>
              <button
                onClick={saveSlot}
                disabled={savingSlot || !!conflictWarning}
                className="flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {savingSlot ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                {editingSlot ? 'Mettre à jour' : 'Planifier'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
