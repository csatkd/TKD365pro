'use client';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import TopBar from '@/components/TopBar';
import { GitBranch, X, Users, Shuffle, CheckCircle2, Clock, Zap, ChevronDown, ChevronUp, WifiOff, Wifi, AlertTriangle, ChevronLeft, ChevronRight } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useBracketWriteGuard } from '@/hooks/useBracketWriteGuard';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { validateBracketForm } from '@/lib/validation';
import { useDebouncedRealtimeSync } from '@/hooks/useRealtimeSync';
import WorkflowBlockedBanner from '@/components/WorkflowBlockedBanner';
import { useWorkflowGuard } from '@/hooks/useWorkflowGuard';
import { getLastCompetitionForUser, readCompetitionSnapshot, setLastCompetitionForUser, writeCompetitionSnapshot } from '@/lib/competitionOfflineStore';
import {
  generateBracketData as generateEngineBracket,
  resolveBracketProgression,
  type BracketData,
  type BracketMatch,
  type BracketType,
  type MatchOutcomeRecord,
  type Participant,
  type Round,
} from '@workspace/api-zod';

interface Bracket {
  id: string;
  competition_id: string;
  category_name: string;
  bracket_type: BracketType;
  bracket_data: BracketData | null;
  participants_count: number;
  is_generated: boolean;
  generated_at: string | null;
  notes: string;
  created_at: string;
}

interface Competition {
  id: string;
  name: string;
  comp_type: string;
}

const bracketTypeConfig: Record<BracketType, { label: string; color: string; bg: string; description: string; supported: boolean }> = {
  single_elimination: { label: 'Élimination directe', color: 'text-primary-700', bg: 'bg-primary-50', description: 'Un seul match perdu = éliminé', supported: true },
  double_elimination: { label: 'Double élimination', color: 'text-purple-700', bg: 'bg-purple-50', description: 'Tableaux gagnants et perdants avec finale de remise conditionnelle', supported: true },
  repechage:          { label: 'Repêchage',           color: 'text-secondary-700', bg: 'bg-secondary-50', description: 'Les perdants des demi-finales sont repêchés', supported: false },
  round_robin:        { label: 'Round Robin',         color: 'text-blue-700', bg: 'bg-blue-50', description: 'Chaque participant affronte tous les autres', supported: true },
  pool_play:          { label: 'Poules',              color: 'text-amber-700', bg: 'bg-amber-50', description: 'Phase de poules puis élimination directe', supported: false },
};

const LEGACY_OFFLINE_KEY = 'tkd365_offline_brackets';

function generateBracket(participants: Participant[], type: BracketType): BracketData {
  if (!bracketTypeConfig[type]?.supported) {
    throw new Error('Ce format n’est pas encore pris en charge par le générateur.');
  }
  return generateEngineBracket(participants, type);
}

export default function BracketGeneratorPage() {
  const supabase = createClient();
  const { user } = useAuth();
  const { isAuthorized, isLoading: guardLoading } = useBracketWriteGuard();
  const { toasts, addToast, removeToast } = useToast();

  const [brackets, setBrackets] = useState<Bracket[]>([]);
  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [selectedComp, setSelectedComp] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [showModal, setShowModal] = useState(false);
  const [editingBracket, setEditingBracket] = useState<Partial<Bracket> | null>(null);
  const [participantsText, setParticipantsText] = useState('');
  const [viewBracket, setViewBracket] = useState<Bracket | null>(null);
  const [collapsedBrackets, setCollapsedBrackets] = useState<Record<string, boolean>>({});
  const [activeRoundIndex, setActiveRoundIndex] = useState<Record<string, number>>({});
  const [isOnline, setIsOnline] = useState(true);
  const [offlineQueue, setOfflineQueue] = useState<Partial<Bracket>[]>([]);
  const [snapshotInfo, setSnapshotInfo] = useState<{ savedAt: string; stale: boolean } | null>(null);
  const [offlineWarning, setOfflineWarning] = useState('');
  const touchStartX = useRef<number | null>(null);

  const workflowGuard = useWorkflowGuard(selectedComp, ['enrollment', 'validation']);

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    setIsOnline(navigator.onLine);
    try {
      const legacy = JSON.parse(localStorage.getItem(LEGACY_OFFLINE_KEY) || '[]');
      setOfflineQueue(Array.isArray(legacy) ? legacy : []);
    } catch {
      setOfflineWarning('Une ancienne file de tableaux est illisible; elle est conservée sur cet appareil.');
    }
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  const fetchData = useCallback(async () => {
    if (!user?.id) return;
    setLoading(true);
    const query = supabase.from('competition_brackets').select('*').order('created_at', { ascending: false });
    if (selectedComp) query.eq('competition_id', selectedComp);
    const { data, error } = await query;
    if (error) {
      const cached = selectedComp
        ? readCompetitionSnapshot<Bracket[]>(user.id, 'bracket-generator', selectedComp)
        : null;
      if (cached) {
        setBrackets(cached.data);
        setSnapshotInfo({ savedAt: cached.savedAt, stale: cached.stale });
        setOfflineWarning(`Tableaux en cache${cached.stale ? ' anciens de plus de 24 h' : ''}; le serveur n’a pas confirmé l’actualisation.`);
      } else {
        setBrackets([]);
        setSnapshotInfo(null);
        setOfflineWarning('Aucune copie locale des tableaux pour cette compétition.');
        addToast({ type: 'error', message: error.message });
      }
    } else {
      let typed = (data as Bracket[]) || [];
      let liveResultsWarning = '';
      const doubleBrackets = typed.filter(bracket =>
        bracket.bracket_type === 'double_elimination' && bracket.bracket_data?.rounds?.length,
      );
      if (doubleBrackets.length && selectedComp) {
        const ids = doubleBrackets.map(bracket => bracket.id);
        const { data: slots, error: slotsError } = await supabase
          .from('tatami_match_slots')
          .select('id, bracket_id, match_id, red_athlete, blue_athlete, slot_status')
          .eq('competition_id', selectedComp)
          .in('bracket_id', ids);
        if (slotsError) {
          liveResultsWarning = 'Les résultats en direct n’ont pas pu être chargés.';
        } else if (slots?.length) {
          const { data: scores, error: scoreError } = await supabase
            .from('match_scores')
            .select('id, winner_side')
            .in('id', slots.map(slot => slot.id));
          if (scoreError) {
            liveResultsWarning = 'Les résultats en direct n’ont pas pu être chargés.';
          } else {
            const winnerBySlot = new Map<string, 'red' | 'blue'>(
              (scores ?? [])
                .filter(score => score.winner_side === 'red' || score.winner_side === 'blue')
                .map(score => [score.id, score.winner_side as 'red' | 'blue']),
            );
            const progressionByBracket = new Map<string, Map<string, {
              red: string | null;
              blue: string | null;
              winner?: 'red' | 'blue';
            }>>();
            for (const bracket of doubleBrackets) {
              if (!bracket.bracket_data) continue;
              const outcomes: Record<string, MatchOutcomeRecord> = {};
              const bracketSlots = slots.filter(slot => slot.bracket_id === bracket.id);
              const winnerByMatch = new Map<string, 'red' | 'blue'>();
              for (const slot of bracketSlots) {
                if (slot.slot_status !== 'completed') continue;
                const winner = winnerBySlot.get(slot.id);
                if (!winner || !slot.match_id) continue;
                outcomes[slot.match_id] = {
                  winner_side: winner,
                  red_name: slot.red_athlete,
                  blue_name: slot.blue_athlete,
                };
                winnerByMatch.set(slot.match_id, winner);
              }
              const resolved = resolveBracketProgression(bracket.bracket_data, outcomes);
              progressionByBracket.set(bracket.id, new Map(resolved.map(item => [
                item.match.match_id,
                {
                  red: item.red?.name ?? null,
                  blue: item.blue?.name ?? null,
                  winner: winnerByMatch.get(item.match.match_id),
                },
              ])));
            }
            typed = typed.map(bracket => {
              const progression = progressionByBracket.get(bracket.id);
              if (!progression || !bracket.bracket_data) return bracket;
              return {
                ...bracket,
                bracket_data: {
                  ...bracket.bracket_data,
                  rounds: bracket.bracket_data.rounds.map(round => ({
                    ...round,
                    matches: round.matches.map(match => {
                      const result = progression.get(match.match_id);
                      return result ? {
                        ...match,
                        red: result.red ?? match.red,
                        blue: result.blue ?? match.blue,
                        ...(result.winner ? { winner: result.winner } : {}),
                      } : match;
                    }),
                  })),
                },
              };
            });
          }
        }
      }
      setBrackets(typed);
      setOfflineWarning(liveResultsWarning);
      if (selectedComp) {
        try {
          const savedAt = writeCompetitionSnapshot(user.id, 'bracket-generator', selectedComp, typed);
          setSnapshotInfo({ savedAt, stale: false });
        } catch (cacheError) {
          setSnapshotInfo(null);
          setOfflineWarning(cacheError instanceof Error ? cacheError.message : 'Les tableaux ne seront pas disponibles hors ligne.');
        }
      } else {
        setSnapshotInfo(null);
      }
    }
    setLoading(false);
  }, [selectedComp, user?.id, supabase]);

  // Debounced realtime: bracket INSERT/UPDATE/DELETE — 400 ms window to batch
  // concurrent bracket generation events (e.g. bulk seeding)
  useDebouncedRealtimeSync('competition_brackets', (payloads) => {
    setBrackets(prev => {
      let next = [...prev];
      payloads.forEach((p: unknown) => {
        const payload = p as { eventType: string; new: Bracket; old: { id: string } };
        if (payload.eventType === 'DELETE') {
          next = next.filter(b => b.id !== payload.old?.id);
        } else if (payload.eventType === 'INSERT') {
          // Only add if not already present (avoid duplicates from own saves)
          if (!next.find(b => b.id === payload.new.id)) {
            next = [payload.new, ...next];
          }
        } else if (payload.eventType === 'UPDATE') {
          next = next.map(b => b.id === payload.new.id ? { ...b, ...payload.new } : b);
        }
      });
      // Filter by selected competition if active
      const filtered = selectedComp ? next.filter(b => b.competition_id === selectedComp) : next;
      if (selectedComp && user?.id) {
        try { writeCompetitionSnapshot(user.id, 'bracket-generator', selectedComp, filtered); } catch {}
      }
      return filtered;
    });
  }, 400);

  useEffect(() => {
    const fetchComps = async () => {
      if (!user?.id) return;
      const { data, error } = await supabase.from('competitions').select('id, name, comp_type').order('date_start', { ascending: false });
      if (!error && data) {
        const list = data as Competition[];
        setCompetitions(list);
        try { writeCompetitionSnapshot(user.id, 'bracket-generator-competitions', 'all', list); } catch {}
        const saved = getLastCompetitionForUser(user.id);
        const next = list.find(comp => comp.id === saved) ?? list[0];
        if (next) setSelectedComp(prev => prev || next.id);
      } else {
        const cached = readCompetitionSnapshot<Competition[]>(user.id, 'bracket-generator-competitions', 'all')
          ?? readCompetitionSnapshot<Competition[]>(user.id, 'competition-day-list', 'all');
        if (cached?.data) {
          setCompetitions(cached.data);
          const saved = getLastCompetitionForUser(user.id);
          const next = cached.data.find(comp => comp.id === saved) ?? cached.data[0];
          if (next) setSelectedComp(prev => prev || next.id);
          setOfflineWarning(`Liste des compétitions en cache${cached.stale ? ' ancienne de plus de 24 h' : ''}.`);
        } else {
          setCompetitions([]);
          setOfflineWarning('Aucune copie locale des compétitions.');
        }
      }
    };
    void fetchComps();
  }, [user?.id]);

  useEffect(() => { fetchData(); }, [fetchData]);

  const generateAndSave = async () => {
    if (!editingBracket) return;

    // ── Client-side validation ──────────────────────────────────────────────
    const participantLines = participantsText.split('\n').filter(l => l.trim());
    const { valid, errors } = validateBracketForm({
      competition_id: editingBracket.competition_id || selectedComp,
      category_name: editingBracket.category_name,
      bracket_type: editingBracket.bracket_type,
      participants_count: participantLines.length > 0 ? participantLines.length : editingBracket.participants_count,
    });
    if (!valid) {
      const firstError = Object.values(errors)[0];
      addToast({ type: 'error', message: firstError || 'Veuillez corriger les erreurs' });
      return;
    }
    if (!bracketTypeConfig[editingBracket.bracket_type || 'single_elimination']?.supported) {
      addToast({ type: 'error', message: 'Choisissez un format pris en charge : élimination directe ou round robin.' });
      return;
    }
    const selectedCompetition = competitions.find(c => c.id === (editingBracket.competition_id || selectedComp));
    if (
      editingBracket.bracket_type === 'double_elimination' &&
      !selectedCompetition?.comp_type?.toLowerCase().includes('kyorugi')
    ) {
      addToast({ type: 'error', message: 'La double élimination avec progression automatique est réservée aux compétitions Kyorugi.' });
      return;
    }

    setSaving(true);
    const participants: Participant[] = participantLines.map((line, idx) => {
      const parts = line.split(',');
      return { id: `p${idx}`, name: parts[0]?.trim() || `Athlète ${idx + 1}`, club: parts[1]?.trim() || '' };
    });
    const bracketData = participants.length > 0 ? generateBracket(participants, editingBracket.bracket_type || 'single_elimination') : null;
    const payload = {
      competition_id: editingBracket.competition_id || selectedComp || null,
      category_name: editingBracket.category_name || '',
      bracket_type: editingBracket.bracket_type || 'single_elimination',
      bracket_data: bracketData,
      participants_count: participants.length,
      is_generated: participants.length > 0,
      generated_at: participants.length > 0 ? new Date().toISOString() : null,
      generated_by: user?.id || null,
      notes: editingBracket.notes || '',
    };

    if (!isOnline) {
      setSaving(false);
      addToast({ type: 'error', message: 'La création de tableaux est désactivée hors ligne pour éviter les doublons et les conflits. Les tableaux déjà chargés restent consultables.' });
      return;
    }

    let error: any = undefined;
    if (editingBracket.id && !String(editingBracket.id).startsWith('offline_')) {
      ({ error } = await supabase.from('competition_brackets').update(payload).eq('id', editingBracket.id));
    } else {
      ({ error } = await supabase.from('competition_brackets').insert(payload));
    }
    setSaving(false);
    if (error) addToast({ type: 'error', message: error.message });
    else { addToast({ type: 'success', message: 'Tableau généré et sauvegardé' }); setShowModal(false); setEditingBracket(null); setParticipantsText(''); fetchData(); }
  };

  const toggleBracket = (id: string) => {
    setCollapsedBrackets(prev => ({ ...prev, [id]: !prev[id] }));
  };

  const handleTouchStart = (e: React.TouchEvent, bracketId: string) => {
    touchStartX.current = e.touches[0].clientX;
  };

  const handleTouchEnd = (e: React.TouchEvent, bracketId: string, totalRounds: number) => {
    if (touchStartX.current === null) return;
    const diff = touchStartX.current - e.changedTouches[0].clientX;
    const currentIdx = activeRoundIndex[bracketId] || 0;
    if (Math.abs(diff) > 50) {
      if (diff > 0 && currentIdx < totalRounds - 1) {
        setActiveRoundIndex(prev => ({ ...prev, [bracketId]: currentIdx + 1 }));
      } else if (diff < 0 && currentIdx > 0) {
        setActiveRoundIndex(prev => ({ ...prev, [bracketId]: currentIdx - 1 }));
      }
    }
    touchStartX.current = null;
  };

  const inputClass = 'w-full px-3.5 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 placeholder-navy-300 focus:outline-none focus:ring-2 focus:ring-primary-300 focus:border-primary-400 transition-all bg-white';
  const selectedBracketCompetition = competitions.find(
    c => c.id === (editingBracket?.competition_id || selectedComp),
  );
  const doubleEliminationAvailable = selectedBracketCompetition?.comp_type?.toLowerCase().includes('kyorugi') === true;

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <div className="gradient-navy relative overflow-hidden">
        <div className="absolute inset-0 opacity-10">
          <div className="absolute bottom-0 right-0 w-96 h-96 bg-purple-500 rounded-full blur-3xl" />
        </div>
        <div className="relative max-w-screen-2xl mx-auto px-4 lg:px-8 xl:px-10 2xl:px-16 py-8">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <div className="flex items-center gap-3 mb-2">
                <div className="p-2 rounded-xl bg-purple-500/20 border border-purple-500/30">
                  <GitBranch size={20} className="text-purple-300" />
                </div>
                <h1 className="text-2xl lg:text-3xl font-800 text-white">Création des Tableaux de Compétition</h1>
              </div>
              <p className="text-navy-300 text-sm">Tirages au sort automatiques — élimination directe, double, repêchage, Round Robin, poules</p>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-600 ${isOnline ? 'bg-green-500/20 text-green-300 border border-green-500/30' : 'bg-red-500/20 text-red-300 border border-red-500/30'}`}>
                {isOnline ? <Wifi size={12} /> : <WifiOff size={12} />}
                {isOnline ? 'En ligne' : 'Hors-ligne'}
              </span>
              <select value={selectedComp} onChange={e => {
                setSelectedComp(e.target.value);
                if (user?.id && e.target.value) {
                  try { setLastCompetitionForUser(user.id, e.target.value); } catch {}
                }
              }}
                className="px-3 py-2 rounded-xl border border-white/20 bg-white/10 text-white text-sm focus:outline-none min-w-[180px] sm:min-w-[200px]">
                <option value="">Toutes les compétitions</option>
                {competitions.map(c => <option key={c.id} value={c.id} className="text-navy-800 bg-white">{c.name}</option>)}
              </select>
              <button onClick={() => { setEditingBracket({}); setParticipantsText(''); setShowModal(true); }} disabled={!isOnline}
                title={!isOnline ? 'La création de tableaux nécessite une connexion' : 'Créer un tableau'}
                className="flex items-center gap-2 px-4 py-2 rounded-xl bg-purple-500 text-white text-sm font-600 hover:bg-purple-600 transition-all min-h-[40px] disabled:opacity-50 disabled:cursor-not-allowed">
                <Shuffle size={14} /><span className="hidden sm:inline">Nouveau tableau</span><span className="sm:hidden">Nouveau</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Workflow guard — requires enrollment + validation to be completed */}
      {selectedComp && !workflowGuard.loading && !workflowGuard.isUnlocked && (
        <WorkflowBlockedBanner
          missingSteps={workflowGuard.missingSteps}
          missingStepLabels={workflowGuard.missingStepLabels}
          onRefresh={workflowGuard.refresh}
          refreshing={workflowGuard.loading}
        />
      )}

      <div className="max-w-screen-2xl mx-auto px-4 lg:px-8 xl:px-10 2xl:px-16 py-6 space-y-4">
        {(snapshotInfo || offlineWarning || !isOnline) && (
          <div className={`rounded-xl border p-3.5 ${offlineWarning || snapshotInfo?.stale || !isOnline ? 'border-amber-300 bg-amber-50 text-amber-900' : 'border-blue-200 bg-blue-50 text-blue-900'}`}>
            <p className="text-sm font-bold">{!isOnline ? 'Consultation hors ligne' : snapshotInfo?.stale ? 'Copie de tableaux ancienne' : 'Copie locale disponible'}</p>
            {snapshotInfo && <p className="mt-0.5 text-xs">Dernière copie : {new Date(snapshotInfo.savedAt).toLocaleString('fr-FR')}{snapshotInfo.stale ? ' — plus de 24 h' : ''}.</p>}
            {offlineWarning && <p className="mt-0.5 text-xs">{offlineWarning}</p>}
            {!isOnline && <p className="mt-0.5 text-xs">Les nouveaux tableaux et modifications de compétition nécessitent une connexion; les données déjà chargées restent consultables.</p>}
          </div>
        )}
        {/* Bracket type reference — collapsible on mobile */}
        <details className="bg-white rounded-2xl border border-navy-100 overflow-hidden group">
          <summary className="px-5 py-4 cursor-pointer flex items-center justify-between font-700 text-navy-800 text-sm list-none min-h-[52px] hover:bg-navy-50 transition-colors">
            <span className="flex items-center gap-2"><GitBranch size={15} className="text-purple-500" />Types de tableaux</span>
            <ChevronDown size={16} className="text-navy-400 group-open:rotate-180 transition-transform" />
          </summary>
          <div className="px-5 pb-5 grid grid-cols-2 sm:grid-cols-5 gap-3">
            {Object.entries(bracketTypeConfig).map(([key, cfg]) => (
              <div key={key} className={`${cfg.bg} rounded-xl border border-navy-100 p-3`}>
                <div className={`text-xs font-700 ${cfg.color} mb-1`}>{cfg.label}</div>
                <div className="text-xs text-navy-500">{cfg.description}</div>
              </div>
            ))}
          </div>
        </details>

        {/* Legacy queue: unscoped, not replayed automatically */}
        {offlineQueue.length > 0 && (
          <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 flex items-center gap-3">
            <div className="flex items-center gap-2">
              <AlertTriangle size={16} className="text-amber-600 flex-shrink-0" />
              <p className="text-sm text-amber-700 font-600">{offlineQueue.length} ancienne(s) préparation(s) de tableau non rattachée(s) à un compte. Non synchronisée(s) pour éviter les doublons; vérifiez-les avant toute recréation.</p>
            </div>
          </div>
        )}

        {/* Brackets list */}
        {loading ? (
          <div className="bg-white rounded-2xl border border-navy-100 p-12 text-center text-navy-400">Chargement...</div>
        ) : brackets.length === 0 ? (
          <div className="bg-white rounded-2xl border border-navy-100 p-12 text-center">
            <GitBranch size={40} className="text-navy-200 mx-auto mb-3" />
            <p className="text-navy-500 font-600">Aucun tableau généré</p>
            <p className="text-navy-400 text-sm mt-1">Créez votre premier tableau de compétition</p>
          </div>
        ) : (
          <div className="space-y-3">
            {brackets.map(b => {
              const cfg = bracketTypeConfig[b.bracket_type];
              const isCollapsed = collapsedBrackets[b.id];
              const rounds = b.bracket_data?.rounds || [];
              const currentRoundIdx = activeRoundIndex[b.id] || 0;
              const currentRound = rounds[currentRoundIdx];

              return (
                <div key={b.id} className="bg-white rounded-2xl border border-navy-100 overflow-hidden">
                  {/* Collapsible Header */}
                  <button onClick={() => toggleBracket(b.id)}
                    className="w-full px-5 py-4 flex items-center justify-between hover:bg-navy-50 transition-colors active:bg-navy-50 min-h-[64px]">
                    <div className="flex items-start gap-3 text-left">
                      <div className="flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h3 className="font-700 text-navy-800">{b.category_name}</h3>
                          <span className={`px-2 py-0.5 rounded-lg text-xs font-600 ${cfg.bg} ${cfg.color}`}>{cfg.label}</span>
                          {b.is_generated
                            ? <span className="flex items-center gap-1 text-green-600 text-xs"><CheckCircle2 size={11} />Généré</span>
                            : <span className="flex items-center gap-1 text-amber-600 text-xs"><Clock size={11} />En attente</span>}
                        </div>
                        <div className="flex items-center gap-3 text-xs text-navy-500 mt-1">
                          <span className="flex items-center gap-1"><Users size={10} />{b.participants_count} participants</span>
                          {rounds.length > 0 && <span className="flex items-center gap-1"><GitBranch size={10} />{rounds.length} tours</span>}
                        </div>
                      </div>
                    </div>
                    {isCollapsed ? <ChevronDown size={18} className="text-navy-400 flex-shrink-0" /> : <ChevronUp size={18} className="text-navy-400 flex-shrink-0" />}
                  </button>

                  {!isCollapsed && (
                    <div className="border-t border-navy-100">
                      {/* Action buttons */}
                      <div className="flex gap-2 p-4 border-b border-navy-50">
                        <button onClick={() => setViewBracket(b)}
                          className="flex-1 py-2.5 rounded-xl bg-navy-50 text-navy-600 text-xs font-600 hover:bg-navy-100 transition-all min-h-[40px]">
                          Voir le tableau
                        </button>
                        <button onClick={() => { setEditingBracket(b); setParticipantsText(b.bracket_data?.participants?.map(p => `${p.name},${p.club}`).join('\n') || ''); setShowModal(true); }}
                          className="flex-1 py-2.5 rounded-xl bg-purple-50 text-purple-600 text-xs font-600 hover:bg-purple-100 transition-all min-h-[40px]">
                          Régénérer
                        </button>
                      </div>

                      {/* Swipe-navigable rounds */}
                      {rounds.length > 0 && (
                        <div className="p-4">
                          {/* Round navigation */}
                          <div className="flex items-center justify-between mb-3">
                            <button onClick={() => setActiveRoundIndex(prev => ({ ...prev, [b.id]: Math.max(0, (prev[b.id] || 0) - 1) }))}
                              disabled={currentRoundIdx === 0}
                              className="p-2 rounded-xl bg-navy-50 text-navy-600 hover:bg-navy-100 disabled:opacity-30 min-h-[36px] min-w-[36px] flex items-center justify-center">
                              <ChevronLeft size={16} />
                            </button>
                            <div className="flex items-center gap-2">
                              <span className="text-sm font-700 text-navy-800">{currentRound?.round_name || `Tour ${currentRoundIdx + 1}`}</span>
                              {currentRound?.bracket_side && (
                                <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                                  currentRound.bracket_side === 'winners'
                                    ? 'bg-green-100 text-green-800'
                                    : currentRound.bracket_side === 'losers'
                                      ? 'bg-amber-100 text-amber-800'
                                      : 'bg-purple-100 text-purple-800'
                                }`}>
                                  {currentRound.bracket_side === 'winners'
                                    ? 'Gagnants'
                                    : currentRound.bracket_side === 'losers'
                                      ? 'Perdants'
                                      : 'Finale'}
                                </span>
                              )}
                              <span className="text-xs text-navy-400">{currentRoundIdx + 1}/{rounds.length}</span>
                            </div>
                            <button onClick={() => setActiveRoundIndex(prev => ({ ...prev, [b.id]: Math.min(rounds.length - 1, (prev[b.id] || 0) + 1) }))}
                              disabled={currentRoundIdx >= rounds.length - 1}
                              className="p-2 rounded-xl bg-navy-50 text-navy-600 hover:bg-navy-100 disabled:opacity-30 min-h-[36px] min-w-[36px] flex items-center justify-center">
                              <ChevronRight size={16} />
                            </button>
                          </div>

                          {/* Round dots indicator */}
                          <div className="flex justify-center gap-1.5 mb-4">
                            {rounds.map((_, idx) => (
                              <button key={idx} onClick={() => setActiveRoundIndex(prev => ({ ...prev, [b.id]: idx }))}
                                className={`w-2 h-2 rounded-full transition-all ${idx === currentRoundIdx ? 'bg-purple-500 w-4' : 'bg-navy-200'}`} />
                            ))}
                          </div>

                          {/* Swipeable match list */}
                          <div
                            onTouchStart={e => handleTouchStart(e, b.id)}
                            onTouchEnd={e => handleTouchEnd(e, b.id, rounds.length)}
                            className="space-y-2">
                            {currentRound?.matches?.map(match => (
                              <div key={match.match_id} className="flex items-center gap-2 bg-navy-50 rounded-xl p-3">
                                <span className="text-xs text-navy-400 w-6 text-center font-600">{match.position}</span>
                                <div className="flex-1 grid grid-cols-[1fr_auto_1fr] gap-2 items-center">
                                  <div className={`rounded-lg px-3 py-2 text-center ${match.winner === 'red' ? 'bg-red-100 ring-1 ring-red-300' : 'bg-red-50'}`}>
                                    <span className="text-xs font-600 text-red-700 truncate block">{match.red}</span>
                                    {match.winner === 'red' && <span className="text-[10px] font-semibold text-red-600">Vainqueur</span>}
                                  </div>
                                  <span className="text-xs font-800 text-navy-400">VS</span>
                                  <div className={`rounded-lg px-3 py-2 text-center ${match.winner === 'blue' ? 'bg-blue-100 ring-1 ring-blue-300' : 'bg-blue-50'}`}>
                                    <span className="text-xs font-600 text-blue-700 truncate block">{match.blue}</span>
                                    {match.winner === 'blue' && <span className="text-[10px] font-semibold text-blue-600">Vainqueur</span>}
                                  </div>
                                </div>
                              </div>
                            ))}
                            {currentRound?.matches?.some(match => match.conditional_on_match_id) && (
                              <p className="text-xs text-purple-700">
                                Finale de remise jouée uniquement si le tableau perdants gagne la grande finale.
                              </p>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}

          </div>
        )}
      </div>

      {/* Create/Edit Modal — slides up from bottom on mobile */}
      {showModal && editingBracket !== null && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white rounded-t-2xl sm:rounded-2xl shadow-2xl w-full sm:max-w-lg max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between p-5 border-b border-navy-100">
              <h2 className="text-lg font-700 text-navy-800">{editingBracket.id ? 'Régénérer le tableau' : 'Nouveau tableau'}</h2>
              <button onClick={() => { setShowModal(false); setEditingBracket(null); setParticipantsText(''); }} className="p-2 rounded-xl hover:bg-navy-50 min-h-[40px] min-w-[40px] flex items-center justify-center">
                <X size={18} className="text-navy-500" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5">Compétition</label>
                <select value={editingBracket.competition_id || selectedComp || ''} onChange={e => setEditingBracket(p => ({ ...p, competition_id: e.target.value }))} className={inputClass}>
                  <option value="">Sélectionner...</option>
                  {competitions.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5">Catégorie *</label>
                <input value={editingBracket.category_name || ''} onChange={e => setEditingBracket(p => ({ ...p, category_name: e.target.value }))} className={inputClass} placeholder="Ex: Senior H -80kg" />
              </div>
              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5">Type de tableau</label>
                <select value={editingBracket.bracket_type || 'single_elimination'} onChange={e => setEditingBracket(p => ({ ...p, bracket_type: e.target.value as BracketType }))} className={inputClass}>
                  {Object.entries(bracketTypeConfig).map(([key, cfg]) => {
                    const restrictedDouble = key === 'double_elimination' && !doubleEliminationAvailable;
                    return (
                      <option key={key} value={key} disabled={!cfg.supported || restrictedDouble}>
                        {cfg.label}{restrictedDouble ? ' — Kyorugi seulement' : cfg.supported ? '' : ' — bientôt disponible'}
                      </option>
                    );
                  })}
                </select>
                {!doubleEliminationAvailable && (
                  <p className="mt-1 text-xs text-navy-500">
                    La double élimination avec progression automatique est réservée aux compétitions Kyorugi.
                  </p>
                )}
              </div>
              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5">
                  Participants <span className="text-navy-400 font-400">(un par ligne: Nom, Club)</span>
                </label>
                <textarea value={participantsText} onChange={e => setParticipantsText(e.target.value)}
                  className={inputClass + ' resize-none font-mono text-xs'}
                  rows={8} placeholder="Prénom Nom, Nom du Club&#10;Prénom Nom 2, Nom du Club&#10;..." />
                <p className="text-xs text-navy-400 mt-1">{participantsText.split('\n').filter(l => l.trim()).length} participant(s)</p>
              </div>
              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5">Notes</label>
                <textarea value={editingBracket.notes || ''} onChange={e => setEditingBracket(p => ({ ...p, notes: e.target.value }))} className={inputClass + ' resize-none'} rows={2} />
              </div>
            </div>
            <div className="flex justify-end gap-3 p-5 border-t border-navy-100">
              <button onClick={() => { setShowModal(false); setEditingBracket(null); setParticipantsText(''); }} className="px-4 py-3 rounded-xl border border-navy-200 text-sm text-navy-600 hover:bg-navy-50 min-h-[44px]">Annuler</button>
              <button onClick={generateAndSave} disabled={saving}
                className="flex items-center gap-2 px-5 py-3 rounded-xl bg-purple-500 text-white text-sm font-600 hover:bg-purple-600 disabled:opacity-60 min-h-[44px]">
                <Zap size={14} />{saving ? 'Génération...' : 'Générer & Sauvegarder'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* View Bracket Modal */}
      {viewBracket && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white rounded-t-2xl sm:rounded-2xl shadow-2xl w-full sm:max-w-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between p-5 border-b border-navy-100">
              <div>
                <h2 className="text-lg font-700 text-navy-800">{viewBracket.category_name}</h2>
                <p className="text-xs text-navy-500">{bracketTypeConfig[viewBracket.bracket_type]?.label} · {viewBracket.participants_count} participants</p>
              </div>
              <button onClick={() => setViewBracket(null)} className="p-2 rounded-xl hover:bg-navy-50 min-h-[40px] min-w-[40px] flex items-center justify-center">
                <X size={18} className="text-navy-500" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              {viewBracket.bracket_data?.rounds?.map(round => (
                <div key={round.round_number}>
                  <h3 className="text-sm font-700 text-navy-700 mb-2 flex items-center gap-2">
                    <GitBranch size={13} className="text-purple-500" />{round.round_name}
                    <span className="text-xs text-navy-400 font-400">({round.matches.length} match{round.matches.length > 1 ? 's' : ''})</span>
                  </h3>
                  <div className="space-y-2">
                    {round.matches.map(match => (
                      <div key={match.match_id} className="flex items-center gap-2 bg-navy-50 rounded-xl p-3">
                        <span className="text-xs text-navy-400 w-6 text-center font-600">{match.position}</span>
                        <div className="flex-1 grid grid-cols-[1fr_auto_1fr] gap-2 items-center">
                          <div className={`rounded-lg px-3 py-2 text-center ${match.winner === match.red ? 'bg-red-500 text-white' : 'bg-red-50'}`}>
                            <span className={`text-xs font-600 truncate block ${match.winner === match.red ? 'text-white' : 'text-red-700'}`}>{match.red}</span>
                          </div>
                          <span className="text-xs font-800 text-navy-400">VS</span>
                          <div className={`rounded-lg px-3 py-2 text-center ${match.winner === match.blue ? 'bg-blue-500 text-white' : 'bg-blue-50'}`}>
                            <span className={`text-xs font-600 truncate block ${match.winner === match.blue ? 'text-white' : 'text-blue-700'}`}>{match.blue}</span>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
