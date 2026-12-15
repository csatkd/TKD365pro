'use client';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import TopBar from '@/components/TopBar';
import { GitBranch, X, Users, Shuffle, CheckCircle2, Clock, Zap, ChevronDown, ChevronUp, WifiOff, Wifi, AlertTriangle, ChevronLeft, ChevronRight } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useBracketWriteGuard } from '@/hooks/useBracketWriteGuard';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { validateBracketForm } from '@/lib/validation';
import AIMatchingPanel from '@/components/AIMatchingPanel';
import { useDebouncedRealtimeSync, getCachedTable, setCachedTable } from '@/hooks/useRealtimeSync';
import WorkflowBlockedBanner from '@/components/WorkflowBlockedBanner';
import { useWorkflowGuard } from '@/hooks/useWorkflowGuard';

type BracketType = 'single_elimination' | 'double_elimination' | 'repechage' | 'round_robin' | 'pool_play';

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

interface BracketData {
  rounds: Round[];
  participants: Participant[];
}

interface Round {
  round_number: number;
  round_name: string;
  matches: BracketMatch[];
}

interface BracketMatch {
  match_id: string;
  position: number;
  red: string;
  blue: string;
  winner?: string;
}

interface Participant {
  id: string;
  name: string;
  club: string;
  seed?: number;
}

interface Competition {
  id: string;
  name: string;
  comp_type: string;
}

const bracketTypeConfig: Record<BracketType, { label: string; color: string; bg: string; description: string }> = {
  single_elimination: { label: 'Élimination directe', color: 'text-primary-700', bg: 'bg-primary-50', description: 'Un seul match perdu = éliminé' },
  double_elimination: { label: 'Double élimination', color: 'text-purple-700', bg: 'bg-purple-50', description: 'Deux défaites pour être éliminé' },
  repechage:          { label: 'Repêchage',           color: 'text-secondary-700', bg: 'bg-secondary-50', description: 'Les perdants des demi-finales sont repêchés' },
  round_robin:        { label: 'Round Robin',         color: 'text-blue-700', bg: 'bg-blue-50', description: 'Chaque participant affronte tous les autres' },
  pool_play:          { label: 'Poules',              color: 'text-amber-700', bg: 'bg-amber-50', description: 'Phase de poules puis élimination directe' },
};

const OFFLINE_KEY = 'tkd365_offline_brackets';
const BRACKETS_CACHE_KEY = 'bracket_generator_brackets';

function loadOfflineQueue(): Partial<Bracket>[] {
  if (typeof window === 'undefined') return [];
  try { return JSON.parse(localStorage.getItem(OFFLINE_KEY) || '[]'); } catch { return []; }
}
function saveOfflineQueue(items: Partial<Bracket>[]) {
  if (typeof window === 'undefined') return;
  localStorage.setItem(OFFLINE_KEY, JSON.stringify(items));
}

function generateBracket(participants: Participant[], type: BracketType): BracketData {
  const shuffled = [...participants].sort(() => Math.random() - 0.5);
  const rounds: Round[] = [];

  if (type === 'round_robin') {
    const matches: BracketMatch[] = [];
    let pos = 1;
    for (let i = 0; i < shuffled.length; i++) {
      for (let j = i + 1; j < shuffled.length; j++) {
        matches.push({ match_id: `m${pos}`, position: pos, red: shuffled[i].name, blue: shuffled[j].name });
        pos++;
      }
    }
    rounds.push({ round_number: 1, round_name: 'Round Robin', matches });
  } else {
    let current = shuffled;
    let roundNum = 1;
    while (current.length > 1) {
      const matches: BracketMatch[] = [];
      let next: Participant[] = [];
      for (let i = 0; i < current.length; i += 2) {
        if (i + 1 < current.length) {
          matches.push({ match_id: `r${roundNum}m${i / 2 + 1}`, position: i / 2 + 1, red: current[i].name, blue: current[i + 1].name });
        } else {
          next.push(current[i]);
        }
      }
      const rName = current.length === 2 ? 'Finale' : current.length === 4 ? 'Demi-finales' : current.length === 8 ? 'Quarts de finale' : `Tour ${roundNum}`;
      rounds.push({ round_number: roundNum, round_name: rName, matches });
      current = next.concat(matches.map((_, idx) => ({ id: `winner_r${roundNum}_${idx}`, name: 'TBD', club: '' })));
      roundNum++;
      if (roundNum > 6) break;
    }
  }

  return { rounds, participants: shuffled };
}

export default function BracketGeneratorPage() {
  const supabase = createClient();
  const { user } = useAuth();
  const { isAuthorized, isLoading: guardLoading } = useBracketWriteGuard();
  const { toasts, addToast, removeToast } = useToast();

  const [brackets, setBrackets] = useState<Bracket[]>(() => getCachedTable<Bracket>(BRACKETS_CACHE_KEY) ?? []);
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
  const touchStartX = useRef<number | null>(null);

  const workflowGuard = useWorkflowGuard(selectedComp, ['enrollment', 'validation']);

  useEffect(() => {
    const handleOnline = () => { setIsOnline(true); syncOfflineQueue(); };
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    setIsOnline(navigator.onLine);
    setOfflineQueue(loadOfflineQueue());
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  const syncOfflineQueue = useCallback(async () => {
    const queue = loadOfflineQueue();
    if (queue.length === 0) return;
    let synced = 0;
    const remaining: Partial<Bracket>[] = [];
    for (const item of queue) {
      const { error } = await supabase.from('competition_brackets').insert({
        competition_id: item.competition_id || null,
        category_name: item.category_name || '',
        bracket_type: item.bracket_type || 'single_elimination',
        bracket_data: item.bracket_data || null,
        participants_count: item.participants_count || 0,
        is_generated: item.is_generated || false,
        generated_at: item.generated_at || null,
        generated_by: user?.id || null,
        notes: item.notes || '',
      });
      if (!error) synced++;
      else remaining.push(item);
    }
    saveOfflineQueue(remaining);
    setOfflineQueue(remaining);
    if (synced > 0) {
      addToast({ type: 'success', message: `${synced} tableau(x) synchronisé(s)` });
      fetchData();
    }
  }, [user?.id]);

  const fetchData = useCallback(async () => {
    setLoading(true);
    const query = supabase.from('competition_brackets').select('*').order('created_at', { ascending: false });
    if (selectedComp) query.eq('competition_id', selectedComp);
    const { data, error } = await query;
    if (error) addToast({ type: 'error', message: error.message });
    else {
      const typed = (data as Bracket[]) || [];
      setBrackets(typed);
      setCachedTable<Bracket>(BRACKETS_CACHE_KEY, typed);
    }
    setLoading(false);
  }, [selectedComp]);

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
      setCachedTable<Bracket>(BRACKETS_CACHE_KEY, filtered);
      return filtered;
    });
  }, 400);

  useEffect(() => {
    const fetchComps = async () => {
      const { data } = await supabase.from('competitions').select('id, name, comp_type').order('date_start', { ascending: false });
      if (data) setCompetitions(data as Competition[]);
    };
    fetchComps();
  }, []);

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

    setSaving(true);
    const participants: Participant[] = participantLines.map((line, idx) => {
      const parts = line.split(',');
      return { id: `p${idx}`, name: parts[0]?.trim() || `Athlète ${idx + 1}`, club: parts[1]?.trim() || '', seed: idx + 1 };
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

    if (!isOnline && !editingBracket.id) {
      const offlineItem = { ...payload, id: `offline_${Date.now()}`, created_at: new Date().toISOString() };
      const queue = [...loadOfflineQueue(), offlineItem];
      saveOfflineQueue(queue);
      setOfflineQueue(queue);
      setSaving(false);
      addToast({ type: 'warning', message: 'Tableau sauvegardé hors-ligne' });
      setShowModal(false);
      setEditingBracket(null);
      setParticipantsText('');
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
              {offlineQueue.length > 0 && (
                <button onClick={syncOfflineQueue}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-600 bg-amber-500/20 text-amber-300 border border-amber-500/30 hover:bg-amber-500/30">
                  <AlertTriangle size={12} />{offlineQueue.length} en attente
                </button>
              )}
              <select value={selectedComp} onChange={e => setSelectedComp(e.target.value)}
                className="px-3 py-2 rounded-xl border border-white/20 bg-white/10 text-white text-sm focus:outline-none min-w-[180px] sm:min-w-[200px]">
                <option value="">Toutes les compétitions</option>
                {competitions.map(c => <option key={c.id} value={c.id} className="text-navy-800 bg-white">{c.name}</option>)}
              </select>
              <button onClick={() => { setEditingBracket({}); setParticipantsText(''); setShowModal(true); }}
                className="flex items-center gap-2 px-4 py-2 rounded-xl bg-purple-500 text-white text-sm font-600 hover:bg-purple-600 transition-all min-h-[40px]">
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

        {/* Offline Queue Banner */}
        {offlineQueue.length > 0 && (
          <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <AlertTriangle size={16} className="text-amber-600 flex-shrink-0" />
              <p className="text-sm text-amber-700 font-600">{offlineQueue.length} tableau(x) en attente de synchronisation</p>
            </div>
            <button onClick={syncOfflineQueue} disabled={!isOnline}
              className="px-3 py-1.5 rounded-xl bg-amber-500 text-white text-xs font-600 hover:bg-amber-600 disabled:opacity-50 flex-shrink-0">
              Synchroniser
            </button>
          </div>
        )}

        {/* Brackets list */}
        {loading ? (
          <div className="bg-white rounded-2xl border border-navy-100 p-12 text-center text-navy-400">Chargement...</div>
        ) : brackets.length === 0 && offlineQueue.length === 0 ? (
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
                                  <div className="bg-red-50 rounded-lg px-3 py-2 text-center">
                                    <span className="text-xs font-600 text-red-700 truncate block">{match.red}</span>
                                  </div>
                                  <span className="text-xs font-800 text-navy-400">VS</span>
                                  <div className="bg-blue-50 rounded-lg px-3 py-2 text-center">
                                    <span className="text-xs font-600 text-blue-700 truncate block">{match.blue}</span>
                                  </div>
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}

            {/* Offline queue items */}
            {offlineQueue.map((b, idx) => {
              const cfg = bracketTypeConfig[(b.bracket_type as BracketType) || 'single_elimination'];
              return (
                <div key={`offline_${idx}`} className="bg-amber-50 rounded-2xl border border-amber-200 p-4 flex items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <WifiOff size={13} className="text-amber-600" />
                      <p className="font-600 text-navy-800 text-sm">{b.category_name || 'Tableau sans nom'}</p>
                      <span className={`px-2 py-0.5 rounded-lg text-xs font-600 ${cfg.bg} ${cfg.color}`}>{cfg.label}</span>
                    </div>
                    <p className="text-xs text-amber-600 mt-1">En attente de synchronisation</p>
                  </div>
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
                  {Object.entries(bracketTypeConfig).map(([key, cfg]) => <option key={key} value={key}>{cfg.label}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5">
                  Participants <span className="text-navy-400 font-400">(un par ligne: Nom, Club)</span>
                </label>
                <textarea value={participantsText} onChange={e => setParticipantsText(e.target.value)}
                  className={inputClass + ' resize-none font-mono text-xs'}
                  rows={8} placeholder="Ahmed Ben Ali, Club Sfax&#10;Mohamed Trabelsi, Club Tunis&#10;..." />
                <p className="text-xs text-navy-400 mt-1">{participantsText.split('\n').filter(l => l.trim()).length} participant(s)</p>
              </div>
              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5">Notes</label>
                <textarea value={editingBracket.notes || ''} onChange={e => setEditingBracket(p => ({ ...p, notes: e.target.value }))} className={inputClass + ' resize-none'} rows={2} />
              </div>
              <AIMatchingPanel
                context={{
                  mode: 'bracket',
                  competitionName: competitions.find(c => c.id === (editingBracket.competition_id || selectedComp))?.name,
                  discipline: competitions.find(c => c.id === (editingBracket.competition_id || selectedComp))?.comp_type,
                  categoryName: editingBracket.category_name,
                  bracketType: editingBracket.bracket_type,
                }}
              />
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
