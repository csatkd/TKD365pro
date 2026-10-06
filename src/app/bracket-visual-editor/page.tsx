'use client';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import TopBar from '@/components/TopBar';
import { ToastContainer, useToast } from '@/components/ui/Toast';
import { useAuth } from '@/contexts/AuthContext';
import { createClient } from '@/lib/supabase/client';
import { useStaffGuard } from '@/hooks/useStaffGuard';
import { GripVertical, Plus, Trash2, Loader2, CheckCircle2, AlertTriangle, Zap, LayoutGrid, ArrowRight, Users, Swords, ChevronDown, ChevronUp, Save, Monitor, Shield, Trophy, Clock } from 'lucide-react';
import ExportShareButtons from '@/components/ExportShareButtons';

// ─── Types ────────────────────────────────────────────────────────────────────

interface Competition {
  id: string;
  name: string;
  comp_type: string;
  status: string;
  date_start: string | null;
  city: string | null;
}

interface Category {
  id: string;
  competition_id: string;
  name: string;
  comp_type: string;
  gender: string;
  age_group: string;
  weight_label: string;
  current_participants: number;
}

interface Competitor {
  id: string;
  athlete_name: string;
  athlete_club: string;
  athlete_id: string | null;
  seed_position: number;
  bracket_slot: number | null;
  ring_number: number | null;
  is_bye: boolean;
  placement_order: number;
}

interface RingAssignment {
  id: string;
  ring_number: number;
  ring_name: string;
  category_id: string | null;
  category_name: string;
  discipline: string;
  assignment_status: 'pending' | 'assigned' | 'confirmed' | 'conflict';
  conflict_reason: string | null;
}

interface MatchOrder {
  id: string;
  ring_number: number;
  match_sequence: number;
  round_name: string;
  red_athlete: string;
  red_club: string;
  blue_athlete: string;
  blue_club: string;
  estimated_start_time: string;
  match_duration_mins: number;
  is_locked: boolean;
  synced_to_tatami: boolean;
}

interface EditorSession {
  id: string;
  competition_id: string;
  category_id: string | null;
  editor_status: 'draft' | 'in_review' | 'validated' | 'synced';
  total_rings: number;
  total_matches: number;
  synced_to_scoreboard: boolean;
  synced_at: string | null;
}

type DragItem = { type: 'competitor'; data: Competitor } | { type: 'match'; data: MatchOrder };

// ─── Constants ────────────────────────────────────────────────────────────────

const STATUS_CONFIG = {
  draft:      { label: 'Brouillon',    bg: 'bg-slate-100',   text: 'text-slate-700',   dot: 'bg-slate-400' },
  in_review:  { label: 'En révision',  bg: 'bg-amber-100',   text: 'text-amber-700',   dot: 'bg-amber-500' },
  validated:  { label: 'Validé',       bg: 'bg-blue-100',    text: 'text-blue-700',    dot: 'bg-blue-500' },
  synced:     { label: 'Synchronisé',  bg: 'bg-emerald-100', text: 'text-emerald-700', dot: 'bg-emerald-500' },
};

const RING_STATUS_CONFIG = {
  pending:   { label: 'En attente', bg: 'bg-slate-100',  text: 'text-slate-600',  border: 'border-slate-200' },
  assigned:  { label: 'Assigné',    bg: 'bg-blue-100',   text: 'text-blue-700',   border: 'border-blue-200' },
  confirmed: { label: 'Confirmé',   bg: 'bg-green-100',  text: 'text-green-700',  border: 'border-green-200' },
  conflict:  { label: 'Conflit',    bg: 'bg-red-100',    text: 'text-red-700',    border: 'border-red-200' },
};

const MOCK_COMPETITORS: Omit<Competitor, 'id'>[] = [
  { athlete_name: 'Ali Hassan', athlete_club: 'Club Olympique', athlete_id: null, seed_position: 1, bracket_slot: 1, ring_number: null, is_bye: false, placement_order: 1 },
  { athlete_name: 'Kim Min-jun', athlete_club: 'TKD Elite', athlete_id: null, seed_position: 2, bracket_slot: 2, ring_number: null, is_bye: false, placement_order: 2 },
  { athlete_name: 'Carlos Ruiz', athlete_club: 'Dragon Rouge', athlete_id: null, seed_position: 3, bracket_slot: 3, ring_number: null, is_bye: false, placement_order: 3 },
  { athlete_name: 'Ahmed Benali', athlete_club: 'Tigre Blanc', athlete_id: null, seed_position: 4, bracket_slot: 4, ring_number: null, is_bye: false, placement_order: 4 },
  { athlete_name: 'Yuki Tanaka', athlete_club: 'Phoenix TKD', athlete_id: null, seed_position: 5, bracket_slot: 5, ring_number: null, is_bye: false, placement_order: 5 },
  { athlete_name: 'Pierre Martin', athlete_club: 'Étoile Dorée', athlete_id: null, seed_position: 6, bracket_slot: 6, ring_number: null, is_bye: false, placement_order: 6 },
  { athlete_name: 'Luca Rossi', athlete_club: 'Cobra Club', athlete_id: null, seed_position: 7, bracket_slot: 7, ring_number: null, is_bye: false, placement_order: 7 },
  { athlete_name: 'Omar Diallo', athlete_club: 'Panthère Noire', athlete_id: null, seed_position: 8, bracket_slot: 8, ring_number: null, is_bye: false, placement_order: 8 },
];

// ─── Drag helpers (no external lib) ──────────────────────────────────────────

function useDragList<T extends { id: string }>(
  items: T[],
  onReorder: (items: T[]) => void
) {
  const dragItem = useRef<number | null>(null);
  const dragOver = useRef<number | null>(null);

  const handleDragStart = (index: number) => { dragItem.current = index; };
  const handleDragEnter = (index: number) => { dragOver.current = index; };
  const handleDragEnd = () => {
    if (dragItem.current === null || dragOver.current === null) return;
    if (dragItem.current === dragOver.current) { dragItem.current = null; dragOver.current = null; return; }
    const copy = [...items];
    const dragged = copy.splice(dragItem.current, 1)[0];
    copy.splice(dragOver.current, 0, dragged);
    dragItem.current = null;
    dragOver.current = null;
    onReorder(copy);
  };

  return { handleDragStart, handleDragEnter, handleDragEnd };
}

// ─── Main Component ───────────────────────────────────────────────────────────

export default function BracketVisualEditorPage() {
  const supabase = createClient();
  const { user } = useAuth();
  const { addToast } = useToast();
  const { loading: guardLoading } = useStaffGuard();

  // ── State ──────────────────────────────────────────────────────────────────
  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [selectedComp, setSelectedComp] = useState<string>('');
  const [selectedCat, setSelectedCat] = useState<string>('');
  const [session, setSession] = useState<EditorSession | null>(null);
  const [competitors, setCompetitors] = useState<Competitor[]>([]);
  const [ringAssignments, setRingAssignments] = useState<RingAssignment[]>([]);
  const [matchOrders, setMatchOrders] = useState<MatchOrder[]>([]);
  const [activeTab, setActiveTab] = useState<'placement' | 'rings' | 'matches'>('placement');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [totalRings, setTotalRings] = useState(2);
  const [dragOverRing, setDragOverRing] = useState<number | null>(null);
  const [draggedCompetitor, setDraggedCompetitor] = useState<Competitor | null>(null);
  const [expandedRings, setExpandedRings] = useState<Set<number>>(new Set([1, 2, 3, 4]));
  const [syncLog, setSyncLog] = useState<{ time: string; message: string; type: 'success' | 'error' | 'info' }[]>([]);

  // ── Realtime subscription ──────────────────────────────────────────────────
  useEffect(() => {
    if (!session) return;
    const channel = supabase
      .channel(`bracket_editor_${session.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'bracket_match_order', filter: `session_id=eq.${session.id}` },
        (payload) => {
          if (payload.eventType === 'UPDATE') {
            setMatchOrders(prev => prev.map(m => m.id === (payload.new as MatchOrder).id ? { ...m, ...(payload.new as MatchOrder) } : m));
          }
        })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'bracket_ring_assignments', filter: `session_id=eq.${session.id}` },
        (payload) => {
          if (payload.eventType === 'UPDATE') {
            setRingAssignments(prev => prev.map(r => r.id === (payload.new as RingAssignment).id ? { ...r, ...(payload.new as RingAssignment) } : r));
          }
        })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'bracket_scoreboard_sync_log' },
        (payload) => {
          if (payload.new && (payload.new as { session_id: string }).session_id === session.id) {
            const log = payload.new as { synced_at: string; sync_status: string; matches_synced: number };
            addSyncLog(`Sync reçu: ${log.matches_synced} matchs — ${log.sync_status}`, log.sync_status === 'success' ? 'success' : 'error');
          }
        })
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [session]);

  // ── Load competitions ──────────────────────────────────────────────────────
  useEffect(() => {
    loadCompetitions();
  }, []);

  const loadCompetitions = async () => {
    setLoading(true);
    const { data } = await supabase
      .from('competitions')
      .select('id, name, comp_type, status, date_start, city')
      .order('date_start', { ascending: false })
      .limit(20);
    if (data) setCompetitions(data as Competition[]);
    setLoading(false);
  };

  const loadCategories = async (compId: string) => {
    const { data } = await supabase
      .from('competition_categories')
      .select('id, competition_id, name, comp_type, gender, age_group, weight_label, current_participants')
      .eq('competition_id', compId)
      .eq('is_active', true)
      .order('name');
    if (data) setCategories(data as Category[]);
  };

  const loadOrCreateSession = async (compId: string, catId: string) => {
    setLoading(true);
    // Try to find existing session
    const { data: existing } = await supabase
      .from('bracket_editor_sessions')
      .select('*')
      .eq('competition_id', compId)
      .eq('category_id', catId)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (existing) {
      setSession(existing as EditorSession);
      setTotalRings(existing.total_rings || 2);
      await loadSessionData(existing.id, compId, catId);
    } else {
      // Create new session
      const { data: newSession } = await supabase
        .from('bracket_editor_sessions')
        .insert({ competition_id: compId, category_id: catId, total_rings: 2, created_by: user?.id })
        .select()
        .single();
      if (newSession) {
        setSession(newSession as EditorSession);
        await initializeMockData(newSession.id, compId, catId);
      }
    }
    setLoading(false);
  };

  const initializeMockData = async (sessionId: string, compId: string, catId: string) => {
    const cat = categories.find(c => c.id === catId);
    // Create mock competitors
    const placements = MOCK_COMPETITORS.map((c, i) => ({
      session_id: sessionId,
      competition_id: compId,
      category_id: catId,
      ...c,
      id: undefined,
    }));
    const { data: placementsData } = await supabase.from('bracket_editor_placements').insert(placements).select();
    if (placementsData) setCompetitors(placementsData as Competitor[]);

    // Create 2 default rings
    const rings = [1, 2].map(n => ({
      session_id: sessionId,
      competition_id: compId,
      ring_number: n,
      ring_name: `Tatami ${n}`,
      category_id: catId,
      category_name: cat?.name || 'Catégorie',
      discipline: cat?.comp_type || 'kyorugi',
      assignment_status: 'pending' as const,
    }));
    const { data: ringsData } = await supabase.from('bracket_ring_assignments').insert(rings).select();
    if (ringsData) setRingAssignments(ringsData as RingAssignment[]);

    // Generate initial matches from competitors
    generateMatchesFromCompetitors(sessionId, compId, placementsData as Competitor[], ringsData as RingAssignment[]);
  };

  const generateMatchesFromCompetitors = async (
    sessionId: string, compId: string,
    comps: Competitor[], rings: RingAssignment[]
  ) => {
    if (!comps || comps.length < 2) return;
    const matches: Omit<MatchOrder, 'id'>[] = [];
    const pairs = Math.floor(comps.length / 2);
    const ringNum = rings[0]?.ring_number || 1;
    const roundNames = ['Quarts de finale', 'Demi-finales', 'Finale'];

    for (let i = 0; i < pairs; i++) {
      const red = comps[i * 2];
      const blue = comps[i * 2 + 1];
      if (!red || !blue) continue;
      matches.push({
        session_id: sessionId,
        ring_assignment_id: rings[0]?.id || '',
        competition_id: compId,
        ring_number: ringNum,
        match_sequence: i + 1,
        round_name: pairs <= 1 ? 'Finale' : pairs <= 2 ? roundNames[1] : roundNames[0],
        red_athlete: red.athlete_name,
        red_club: red.athlete_club,
        blue_athlete: blue.athlete_name,
        blue_club: blue.athlete_club,
        estimated_start_time: `${9 + i}:00`,
        match_duration_mins: 3,
        is_locked: false,
        synced_to_tatami: false,
      } as Omit<MatchOrder, 'id'>);
    }
    const { data } = await supabase.from('bracket_match_order').insert(matches).select();
    if (data) setMatchOrders(data as MatchOrder[]);
  };

  const loadSessionData = async (sessionId: string, compId: string, catId: string) => {
    const [{ data: placements }, { data: rings }, { data: matches }] = await Promise.all([
      supabase.from('bracket_editor_placements').select('*').eq('session_id', sessionId).order('placement_order'),
      supabase.from('bracket_ring_assignments').select('*').eq('session_id', sessionId).order('ring_number'),
      supabase.from('bracket_match_order').select('*').eq('session_id', sessionId).order('ring_number').order('match_sequence'),
    ]);
    if (placements) setCompetitors(placements as Competitor[]);
    if (rings) setRingAssignments(rings as RingAssignment[]);
    if (matches) setMatchOrders(matches as MatchOrder[]);
  };

  // ── Handlers ───────────────────────────────────────────────────────────────

  const handleCompChange = async (compId: string) => {
    setSelectedComp(compId);
    setSelectedCat('');
    setSession(null);
    setCompetitors([]);
    setRingAssignments([]);
    setMatchOrders([]);
    if (compId) await loadCategories(compId);
  };

  const handleCatChange = async (catId: string) => {
    setSelectedCat(catId);
    if (catId && selectedComp) await loadOrCreateSession(selectedComp, catId);
  };

  const addSyncLog = (message: string, type: 'success' | 'error' | 'info') => {
    const now = new Date();
    const time = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}:${now.getSeconds().toString().padStart(2, '0')}`;
    setSyncLog(prev => [{ time, message, type }, ...prev].slice(0, 20));
  };

  // ── Drag-drop competitor to ring ───────────────────────────────────────────

  const handleCompetitorDragStart = (comp: Competitor) => {
    setDraggedCompetitor(comp);
  };

  const handleRingDrop = async (ringNumber: number) => {
    if (!draggedCompetitor || !session) return;
    setDragOverRing(null);
    const updated = { ...draggedCompetitor, ring_number: ringNumber };
    setCompetitors(prev => prev.map(c => c.id === draggedCompetitor.id ? updated : c));
    await supabase.from('bracket_editor_placements').update({ ring_number: ringNumber }).eq('id', draggedCompetitor.id);
    setDraggedCompetitor(null);
    addSyncLog(`${draggedCompetitor.athlete_name} → Tatami ${ringNumber}`, 'info');
  };

  // ── Reorder matches ────────────────────────────────────────────────────────

  const reorderMatches = async (ringNum: number, reordered: MatchOrder[]) => {
    const updated = reordered.map((m, i) => ({ ...m, match_sequence: i + 1 }));
    setMatchOrders(prev => {
      const others = prev.filter(m => m.ring_number !== ringNum);
      return [...others, ...updated].sort((a, b) => a.ring_number - b.ring_number || a.match_sequence - b.match_sequence);
    });
    // Persist
    await Promise.all(updated.map(m =>
      supabase.from('bracket_match_order').update({ match_sequence: m.match_sequence }).eq('id', m.id)
    ));
  };

  // ── Save session ───────────────────────────────────────────────────────────

  const handleSave = async () => {
    if (!session) return;
    setSaving(true);
    const { error } = await supabase
      .from('bracket_editor_sessions')
      .update({ editor_status: 'validated', total_rings: totalRings, total_matches: matchOrders.length, updated_at: new Date().toISOString() })
      .eq('id', session.id);
    if (!error) {
      setSession(prev => prev ? { ...prev, editor_status: 'validated' } : prev);
      addToast('Éditeur sauvegardé et validé', 'success');
      addSyncLog('Session validée', 'success');
    } else {
      addToast('Erreur lors de la sauvegarde', 'error');
    }
    setSaving(false);
  };

  // ── Sync to scoreboard ─────────────────────────────────────────────────────

  const handleSyncToScoreboard = async () => {
    if (!session) return;
    setSyncing(true);
    addSyncLog('Synchronisation vers le tableau de scores...', 'info');

    try {
      // Create tatami_sessions for each match
      const syncedMatches: string[] = [];
      for (const match of matchOrders) {
        const { data: tatamiSession } = await supabase
          .from('tatami_sessions')
          .upsert({
            tatami_number: match.ring_number,
            tatami_name: `Tatami ${match.ring_number}`,
            tatami_status: 'scheduled',
            red_athlete: match.red_athlete,
            red_club: match.red_club,
            red_score: 0,
            red_gam_jeom: 0,
            blue_athlete: match.blue_athlete,
            blue_club: match.blue_club,
            blue_score: 0,
            blue_gam_jeom: 0,
            time_remaining_secs: match.match_duration_mins * 60,
            is_running: false,
            category_name: categories.find(c => c.id === selectedCat)?.name || '',
            round_name: match.round_name,
            referee_name: '',
          }, { onConflict: 'tatami_number' })
          .select()
          .single();

        if (tatamiSession) {
          await supabase.from('bracket_match_order').update({ synced_to_tatami: true, tatami_session_id: tatamiSession.id }).eq('id', match.id);
          syncedMatches.push(match.id);
        }
      }

      // Log sync
      await supabase.from('bracket_scoreboard_sync_log').insert({
        session_id: session.id,
        competition_id: selectedComp,
        synced_by: user?.id,
        matches_synced: syncedMatches.length,
        rings_synced: ringAssignments.length,
        sync_status: 'success',
      });

      // Update session status
      await supabase.from('bracket_editor_sessions').update({ synced_to_scoreboard: true, editor_status: 'synced', synced_at: new Date().toISOString() }).eq('id', session.id);
      setSession(prev => prev ? { ...prev, synced_to_scoreboard: true, editor_status: 'synced' } : prev);
      setMatchOrders(prev => prev.map(m => syncedMatches.includes(m.id) ? { ...m, synced_to_tatami: true } : m));

      addToast(`${syncedMatches.length} match(s) synchronisé(s) vers le tableau de scores`, 'success');
      addSyncLog(`✓ ${syncedMatches.length} matchs synchronisés vers ${ringAssignments.length} tatamis`, 'success');
    } catch {
      addToast('Erreur lors de la synchronisation', 'error');
      addSyncLog('Erreur de synchronisation', 'error');
    }
    setSyncing(false);
  };

  // ── Add ring ───────────────────────────────────────────────────────────────

  const handleAddRing = async () => {
    if (!session) return;
    const newNum = (ringAssignments.length > 0 ? Math.max(...ringAssignments.map(r => r.ring_number)) : 0) + 1;
    const cat = categories.find(c => c.id === selectedCat);
    const { data } = await supabase.from('bracket_ring_assignments').insert({
      session_id: session.id,
      competition_id: selectedComp,
      ring_number: newNum,
      ring_name: `Tatami ${newNum}`,
      category_id: selectedCat || null,
      category_name: cat?.name || '',
      discipline: cat?.comp_type || 'kyorugi',
      assignment_status: 'pending',
    }).select().single();
    if (data) {
      setRingAssignments(prev => [...prev, data as RingAssignment]);
      setTotalRings(newNum);
      setExpandedRings(prev => new Set([...prev, newNum]));
    }
  };

  const handleRemoveRing = async (ringId: string, ringNum: number) => {
    await supabase.from('bracket_ring_assignments').delete().eq('id', ringId);
    setRingAssignments(prev => prev.filter(r => r.id !== ringId));
    setMatchOrders(prev => prev.filter(m => m.ring_number !== ringNum));
  };

  const handleConfirmRing = async (ring: RingAssignment) => {
    const newStatus = ring.assignment_status === 'confirmed' ? 'assigned' : 'confirmed';
    await supabase.from('bracket_ring_assignments').update({ assignment_status: newStatus }).eq('id', ring.id);
    setRingAssignments(prev => prev.map(r => r.id === ring.id ? { ...r, assignment_status: newStatus as RingAssignment['assignment_status'] } : r));
  };

  const handleLockMatch = async (match: MatchOrder) => {
    await supabase.from('bracket_match_order').update({ is_locked: !match.is_locked }).eq('id', match.id);
    setMatchOrders(prev => prev.map(m => m.id === match.id ? { ...m, is_locked: !m.is_locked } : m));
  };

  const toggleRing = (n: number) => {
    setExpandedRings(prev => {
      const next = new Set(prev);
      if (next.has(n)) next.delete(n); else next.add(n);
      return next;
    });
  };

  // ── Drag list for matches ──────────────────────────────────────────────────

  function MatchDragList({ ringNum }: { ringNum: number }) {
    const ringMatches = matchOrders.filter(m => m.ring_number === ringNum).sort((a, b) => a.match_sequence - b.match_sequence);
    const { handleDragStart, handleDragEnter, handleDragEnd } = useDragList(ringMatches, (reordered) => reorderMatches(ringNum, reordered));

    return (
      <div className="space-y-2">
        {ringMatches.length === 0 && (
          <div className="text-center py-6 text-slate-400 text-sm border-2 border-dashed border-slate-200 rounded-lg">
            Aucun match assigné à ce tatami
          </div>
        )}
        {ringMatches.map((match, idx) => (
          <div
            key={match.id}
            draggable={!match.is_locked}
            onDragStart={() => handleDragStart(idx)}
            onDragEnter={() => handleDragEnter(idx)}
            onDragEnd={handleDragEnd}
            className={`flex items-center gap-3 p-3 rounded-lg border transition-all ${match.is_locked ? 'bg-slate-50 border-slate-200 opacity-75' : 'bg-white border-slate-200 hover:border-blue-300 cursor-grab active:cursor-grabbing hover:shadow-sm'} ${match.synced_to_tatami ? 'border-l-4 border-l-emerald-400' : ''}`}
          >
            {!match.is_locked && (
              <GripVertical size={16} className="text-slate-300 flex-shrink-0" />
            )}
            {match.is_locked && (
              <Shield size={14} className="text-slate-400 flex-shrink-0" />
            )}
            <div className="flex items-center gap-1.5 flex-shrink-0">
              <span className="w-6 h-6 rounded-full bg-slate-100 text-slate-600 text-xs font-bold flex items-center justify-center">{match.match_sequence}</span>
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 text-sm">
                <span className="font-medium text-red-700 truncate max-w-[120px]">{match.red_athlete}</span>
                <span className="text-slate-400 text-xs">vs</span>
                <span className="font-medium text-blue-700 truncate max-w-[120px]">{match.blue_athlete}</span>
              </div>
              <div className="flex items-center gap-3 mt-0.5">
                <span className="text-xs text-slate-400">{match.round_name}</span>
                <span className="text-xs text-slate-400 flex items-center gap-1"><Clock size={10} />{match.estimated_start_time}</span>
              </div>
            </div>
            <div className="flex items-center gap-1.5 flex-shrink-0">
              {match.synced_to_tatami && <span className="text-xs bg-emerald-100 text-emerald-700 px-1.5 py-0.5 rounded-full font-medium">Sync</span>}
              <button
                onClick={() => handleLockMatch(match)}
                className={`p-1 rounded transition-colors ${match.is_locked ? 'text-amber-600 hover:text-amber-700' : 'text-slate-400 hover:text-slate-600'}`}
                title={match.is_locked ? 'Déverrouiller' : 'Verrouiller'}
              >
                <Shield size={13} />
              </button>
            </div>
          </div>
        ))}
      </div>
    );
  }

  if (guardLoading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <Loader2 className="animate-spin text-blue-600" size={32} />
      </div>
    );
  }

  const selectedCompData = competitions.find(c => c.id === selectedComp);
  const selectedCatData = categories.find(c => c.id === selectedCat);
  const syncedCount = matchOrders.filter(m => m.synced_to_tatami).length;
  const confirmedRings = ringAssignments.filter(r => r.assignment_status === 'confirmed').length;

  // ─── Export data ─────────────────────────────────────────────────────────────
  const matchOrderExportRows = matchOrders
    .sort((a, b) => a.ring_number - b.ring_number || a.match_sequence - b.match_sequence)
    .map(m => ({
      tatami: `Tatami ${m.ring_number}`,
      sequence: m.match_sequence,
      round: m.round_name,
      rouge: m.red_athlete,
      club_rouge: m.red_club,
      bleu: m.blue_athlete,
      club_bleu: m.blue_club,
      heure: m.estimated_start_time,
      duree: `${m.match_duration_mins} min`,
      statut: m.is_locked ? 'Verrouillé' : m.synced_to_tatami ? 'Synchronisé' : 'En attente',
    }));

  const matchOrderColumns = [
    { header: 'Tatami', key: 'tatami', width: 20 },
    { header: '#', key: 'sequence', width: 10 },
    { header: 'Round', key: 'round', width: 24 },
    { header: 'Athlète Rouge', key: 'rouge', width: 30 },
    { header: 'Club Rouge', key: 'club_rouge', width: 26 },
    { header: 'Athlète Bleu', key: 'bleu', width: 30 },
    { header: 'Club Bleu', key: 'club_bleu', width: 26 },
    { header: 'Heure', key: 'heure', width: 18 },
    { header: 'Durée', key: 'duree', width: 14 },
    { header: 'Statut', key: 'statut', width: 20 },
  ];

  const ringExportRows = ringAssignments.map(r => ({
    tatami: r.ring_name,
    categorie: r.category_name,
    discipline: r.discipline,
    statut: r.assignment_status === 'confirmed' ? 'Confirmé' : r.assignment_status === 'assigned' ? 'Assigné' : r.assignment_status === 'conflict' ? 'Conflit' : 'En attente',
    competiteurs: competitors.filter(c => c.ring_number === r.ring_number).length,
    matchs: matchOrders.filter(m => m.ring_number === r.ring_number).length,
    synchronises: matchOrders.filter(m => m.ring_number === r.ring_number && m.synced_to_tatami).length,
  }));

  const ringColumns = [
    { header: 'Tatami', key: 'tatami', width: 22 },
    { header: 'Catégorie', key: 'categorie', width: 30 },
    { header: 'Discipline', key: 'discipline', width: 22 },
    { header: 'Statut', key: 'statut', width: 20 },
    { header: 'Compétiteurs', key: 'competiteurs', width: 22 },
    { header: 'Matchs', key: 'matchs', width: 16 },
    { header: 'Synchronisés', key: 'synchronises', width: 22 },
  ];

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <ToastContainer />

      <div className="max-w-[1600px] mx-auto px-4 py-6">
        {/* ── Header ── */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-6">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-violet-600 to-blue-600 flex items-center justify-center">
                <LayoutGrid size={16} className="text-white" />
              </div>
              <h1 className="text-xl font-bold text-slate-900" style={{ fontFamily: 'DM Sans, sans-serif' }}>
                Éditeur Visuel de Brackets
              </h1>
            </div>
            <p className="text-sm text-slate-500 ml-10">Tirages → Tatami : placement, rings, ordre des matchs & sync tableau de scores</p>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            {session && (
              <ExportShareButtons
                title={`Brackets — ${selectedCompData?.name ?? ''}`}
                subtitle={selectedCatData ? `Catégorie : ${selectedCatData.name}` : undefined}
                columns={activeTab === 'matches' ? matchOrderColumns : ringColumns}
                rows={activeTab === 'matches' ? matchOrderExportRows : ringExportRows}
                filename={`brackets-${selectedCompData?.name?.toLowerCase().replace(/\s+/g, '-') ?? 'export'}`}
                size="sm"
              />
            )}
            {session && (
              <span className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold ${STATUS_CONFIG[session.editor_status].bg} ${STATUS_CONFIG[session.editor_status].text}`}>
                <span className={`w-1.5 h-1.5 rounded-full ${STATUS_CONFIG[session.editor_status].dot}`} />
                {STATUS_CONFIG[session.editor_status].label}
              </span>
            )}
            {session && (
              <>
                <button
                  onClick={handleSave}
                  disabled={saving}
                  className="flex items-center gap-1.5 px-3 py-1.5 bg-white border border-slate-200 text-slate-700 rounded-lg text-sm font-medium hover:bg-slate-50 transition-colors disabled:opacity-50"
                >
                  {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                  Sauvegarder
                </button>
                <button
                  onClick={handleSyncToScoreboard}
                  disabled={syncing || matchOrders.length === 0}
                  className="flex items-center gap-1.5 px-4 py-1.5 bg-gradient-to-r from-violet-600 to-blue-600 text-white rounded-lg text-sm font-semibold hover:from-violet-700 hover:to-blue-700 transition-all disabled:opacity-50 shadow-sm"
                >
                  {syncing ? <Loader2 size={14} className="animate-spin" /> : <Monitor size={14} />}
                  Sync Tableau de Scores
                </button>
              </>
            )}
          </div>
        </div>

        {/* ── Competition / Category Selector ── */}
        <div className="bg-white rounded-xl border border-slate-200 p-4 mb-5 shadow-sm">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5">Compétition</label>
              <select
                value={selectedComp}
                onChange={e => handleCompChange(e.target.value)}
                className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm text-slate-800 bg-white focus:outline-none focus:ring-2 focus:ring-violet-500 focus:border-transparent"
              >
                <option value="">— Sélectionner une compétition —</option>
                {competitions.map(c => (
                  <option key={c.id} value={c.id}>{c.name} {c.date_start ? `(${c.date_start.slice(0, 10)})` : ''}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5">Catégorie</label>
              <select
                value={selectedCat}
                onChange={e => handleCatChange(e.target.value)}
                disabled={!selectedComp}
                className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm text-slate-800 bg-white focus:outline-none focus:ring-2 focus:ring-violet-500 focus:border-transparent disabled:bg-slate-50 disabled:text-slate-400"
              >
                <option value="">— Sélectionner une catégorie —</option>
                {categories.map(c => (
                  <option key={c.id} value={c.id}>{c.name} ({c.current_participants} athlètes)</option>
                ))}
              </select>
            </div>
          </div>
          {selectedCompData && selectedCatData && (
            <div className="mt-3 flex flex-wrap items-center gap-3 pt-3 border-t border-slate-100">
              <span className="text-xs text-slate-500">
                <span className="font-semibold text-slate-700">{selectedCompData.name}</span> — {selectedCatData.name}
              </span>
              <span className="text-xs bg-slate-100 text-slate-600 px-2 py-0.5 rounded-full">{selectedCatData.current_participants} compétiteurs</span>
              <span className="text-xs bg-violet-100 text-violet-700 px-2 py-0.5 rounded-full">{ringAssignments.length} tatamis</span>
              <span className="text-xs bg-blue-100 text-blue-700 px-2 py-0.5 rounded-full">{matchOrders.length} matchs</span>
              {syncedCount > 0 && <span className="text-xs bg-emerald-100 text-emerald-700 px-2 py-0.5 rounded-full">{syncedCount} synchronisés</span>}
            </div>
          )}
        </div>

        {loading && (
          <div className="flex items-center justify-center py-16">
            <Loader2 className="animate-spin text-violet-600" size={28} />
            <span className="ml-3 text-slate-500">Chargement de l&apos;éditeur...</span>
          </div>
        )}

        {!loading && !session && (
          <div className="bg-white rounded-xl border border-dashed border-slate-300 p-12 text-center">
            <LayoutGrid size={40} className="mx-auto text-slate-300 mb-3" />
            <p className="text-slate-500 font-medium">Sélectionnez une compétition et une catégorie pour ouvrir l&apos;éditeur</p>
            <p className="text-slate-400 text-sm mt-1">Les tirages au sort seront chargés automatiquement</p>
          </div>
        )}

        {!loading && session && (
          <div className="grid grid-cols-1 xl:grid-cols-[1fr_340px] gap-5">
            {/* ── Main Editor ── */}
            <div className="space-y-5">
              {/* Tabs */}
              <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
                <div className="flex border-b border-slate-200">
                  {(['placement', 'rings', 'matches'] as const).map(tab => (
                    <button
                      key={tab}
                      onClick={() => setActiveTab(tab)}
                      className={`flex-1 py-3 text-sm font-semibold transition-colors ${activeTab === tab ? 'text-violet-700 border-b-2 border-violet-600 bg-violet-50' : 'text-slate-500 hover:text-slate-700 hover:bg-slate-50'}`}
                    >
                      {tab === 'placement' && <><Users size={14} className="inline mr-1.5" />Placement</>}
                      {tab === 'rings' && <><LayoutGrid size={14} className="inline mr-1.5" />Rings / Tatamis</>}
                      {tab === 'matches' && <><Swords size={14} className="inline mr-1.5" />Ordre des Matchs</>}
                    </button>
                  ))}
                </div>

                {/* ── Tab: Competitor Placement ── */}
                {activeTab === 'placement' && (
                  <div className="p-5">
                    <div className="flex items-center justify-between mb-4">
                      <h2 className="text-sm font-bold text-slate-800">Compétiteurs — Drag vers un Tatami</h2>
                      <span className="text-xs text-slate-400">{competitors.filter(c => c.ring_number).length}/{competitors.length} assignés</span>
                    </div>

                    {/* Competitor pool */}
                    <div className="mb-5">
                      <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-2">Pool de compétiteurs</h3>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {competitors.map(comp => (
                          <div
                            key={comp.id}
                            draggable
                            onDragStart={() => handleCompetitorDragStart(comp)}
                            className={`flex items-center gap-3 p-3 rounded-lg border cursor-grab active:cursor-grabbing transition-all hover:shadow-sm ${comp.ring_number ? 'bg-emerald-50 border-emerald-200' : 'bg-white border-slate-200 hover:border-violet-300'}`}
                          >
                            <GripVertical size={14} className="text-slate-300 flex-shrink-0" />
                            <div className="w-7 h-7 rounded-full bg-gradient-to-br from-violet-500 to-blue-500 flex items-center justify-center text-white text-xs font-bold flex-shrink-0">
                              {comp.seed_position}
                            </div>
                            <div className="flex-1 min-w-0">
                              <p className="text-sm font-semibold text-slate-800 truncate">{comp.athlete_name}</p>
                              <p className="text-xs text-slate-400 truncate">{comp.athlete_club}</p>
                            </div>
                            {comp.ring_number ? (
                              <span className="text-xs bg-emerald-100 text-emerald-700 px-2 py-0.5 rounded-full font-medium flex-shrink-0">T{comp.ring_number}</span>
                            ) : (
                              <span className="text-xs bg-slate-100 text-slate-400 px-2 py-0.5 rounded-full flex-shrink-0">Non assigné</span>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Drop zones per ring */}
                    <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-2">Zones de dépôt — Tatamis</h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {ringAssignments.map(ring => {
                        const ringComps = competitors.filter(c => c.ring_number === ring.ring_number);
                        const isOver = dragOverRing === ring.ring_number;
                        return (
                          <div
                            key={ring.id}
                            onDragOver={e => { e.preventDefault(); setDragOverRing(ring.ring_number); }}
                            onDragLeave={() => setDragOverRing(null)}
                            onDrop={() => handleRingDrop(ring.ring_number)}
                            className={`rounded-xl border-2 p-3 transition-all min-h-[100px] ${isOver ? 'border-violet-400 bg-violet-50 scale-[1.01]' : 'border-dashed border-slate-200 bg-slate-50'}`}
                          >
                            <div className="flex items-center gap-2 mb-2">
                              <div className="w-6 h-6 rounded-full bg-violet-600 text-white text-xs font-bold flex items-center justify-center">{ring.ring_number}</div>
                              <span className="text-sm font-semibold text-slate-700">{ring.ring_name}</span>
                              <span className={`ml-auto text-xs px-2 py-0.5 rounded-full font-medium ${RING_STATUS_CONFIG[ring.assignment_status].bg} ${RING_STATUS_CONFIG[ring.assignment_status].text}`}>
                                {RING_STATUS_CONFIG[ring.assignment_status].label}
                              </span>
                            </div>
                            {ringComps.length === 0 ? (
                              <p className="text-xs text-slate-400 text-center py-3">Déposez des compétiteurs ici</p>
                            ) : (
                              <div className="space-y-1">
                                {ringComps.map(c => (
                                  <div key={c.id} className="flex items-center gap-2 text-xs bg-white rounded-lg px-2 py-1.5 border border-slate-100">
                                    <span className="w-4 h-4 rounded-full bg-violet-100 text-violet-700 font-bold flex items-center justify-center text-[10px]">{c.seed_position}</span>
                                    <span className="font-medium text-slate-700 truncate">{c.athlete_name}</span>
                                    <span className="text-slate-400 truncate">{c.athlete_club}</span>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* ── Tab: Ring Assignments ── */}
                {activeTab === 'rings' && (
                  <div className="p-5">
                    <div className="flex items-center justify-between mb-4">
                      <h2 className="text-sm font-bold text-slate-800">Assignation des Rings / Tatamis</h2>
                      <button
                        onClick={handleAddRing}
                        className="flex items-center gap-1.5 px-3 py-1.5 bg-violet-600 text-white rounded-lg text-xs font-semibold hover:bg-violet-700 transition-colors"
                      >
                        <Plus size={13} /> Ajouter Tatami
                      </button>
                    </div>
                    <div className="space-y-3">
                      {ringAssignments.map(ring => (
                        <div key={ring.id} className={`rounded-xl border p-4 transition-all ${RING_STATUS_CONFIG[ring.assignment_status].border} bg-white`}>
                          <div className="flex items-center gap-3">
                            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-violet-500 to-blue-500 flex items-center justify-center text-white font-bold text-sm flex-shrink-0">
                              {ring.ring_number}
                            </div>
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-2">
                                <span className="font-semibold text-slate-800">{ring.ring_name}</span>
                                <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${RING_STATUS_CONFIG[ring.assignment_status].bg} ${RING_STATUS_CONFIG[ring.assignment_status].text}`}>
                                  {RING_STATUS_CONFIG[ring.assignment_status].label}
                                </span>
                              </div>
                              <p className="text-xs text-slate-400 mt-0.5">{ring.category_name} — {ring.discipline}</p>
                            </div>
                            <div className="flex items-center gap-2 flex-shrink-0">
                              <button
                                onClick={() => handleConfirmRing(ring)}
                                className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium transition-colors ${ring.assignment_status === 'confirmed' ? 'bg-green-100 text-green-700 hover:bg-green-200' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}
                              >
                                <CheckCircle2 size={12} />
                                {ring.assignment_status === 'confirmed' ? 'Confirmé' : 'Confirmer'}
                              </button>
                              <button
                                onClick={() => handleRemoveRing(ring.id, ring.ring_number)}
                                className="p-1.5 text-slate-400 hover:text-red-500 hover:bg-red-50 rounded-lg transition-colors"
                              >
                                <Trash2 size={13} />
                              </button>
                            </div>
                          </div>
                          {ring.conflict_reason && (
                            <div className="mt-2 flex items-center gap-1.5 text-xs text-red-600 bg-red-50 rounded-lg px-3 py-2">
                              <AlertTriangle size={12} /> {ring.conflict_reason}
                            </div>
                          )}
                          <div className="mt-3 flex items-center gap-4 text-xs text-slate-400">
                            <span>{competitors.filter(c => c.ring_number === ring.ring_number).length} compétiteurs</span>
                            <span>{matchOrders.filter(m => m.ring_number === ring.ring_number).length} matchs</span>
                            <span>{matchOrders.filter(m => m.ring_number === ring.ring_number && m.synced_to_tatami).length} synchronisés</span>
                          </div>
                        </div>
                      ))}
                      {ringAssignments.length === 0 && (
                        <div className="text-center py-10 text-slate-400">
                          <LayoutGrid size={32} className="mx-auto mb-2 opacity-40" />
                          <p className="text-sm">Aucun tatami configuré</p>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* ── Tab: Match Order ── */}
                {activeTab === 'matches' && (
                  <div className="p-5">
                    <div className="flex items-center justify-between mb-4">
                      <h2 className="text-sm font-bold text-slate-800">Ordre des Matchs par Tatami</h2>
                      <span className="text-xs text-slate-400 flex items-center gap-1"><GripVertical size={12} />Glisser pour réordonner</span>
                    </div>
                    <div className="space-y-4">
                      {ringAssignments.map(ring => (
                        <div key={ring.id} className="border border-slate-200 rounded-xl overflow-hidden">
                          <button
                            onClick={() => toggleRing(ring.ring_number)}
                            className="w-full flex items-center gap-3 px-4 py-3 bg-slate-50 hover:bg-slate-100 transition-colors"
                          >
                            <div className="w-7 h-7 rounded-full bg-violet-600 text-white text-xs font-bold flex items-center justify-center">{ring.ring_number}</div>
                            <span className="font-semibold text-slate-700 text-sm">{ring.ring_name}</span>
                            <span className="text-xs text-slate-400">{matchOrders.filter(m => m.ring_number === ring.ring_number).length} matchs</span>
                            <span className={`ml-auto text-xs px-2 py-0.5 rounded-full font-medium ${RING_STATUS_CONFIG[ring.assignment_status].bg} ${RING_STATUS_CONFIG[ring.assignment_status].text}`}>
                              {RING_STATUS_CONFIG[ring.assignment_status].label}
                            </span>
                            {expandedRings.has(ring.ring_number) ? <ChevronUp size={14} className="text-slate-400 ml-1" /> : <ChevronDown size={14} className="text-slate-400 ml-1" />}
                          </button>
                          {expandedRings.has(ring.ring_number) && (
                            <div className="p-4">
                              <MatchDragList ringNum={ring.ring_number} />
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* ── Right Sidebar: Sync Log + Stats ── */}
            <div className="space-y-4">
              {/* Stats */}
              <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
                <h3 className="text-xs font-bold text-slate-500 uppercase tracking-wide mb-3">Résumé</h3>
                <div className="grid grid-cols-2 gap-3">
                  <div className="bg-violet-50 rounded-lg p-3 text-center">
                    <p className="text-2xl font-bold text-violet-700">{ringAssignments.length}</p>
                    <p className="text-xs text-violet-500 mt-0.5">Tatamis</p>
                  </div>
                  <div className="bg-blue-50 rounded-lg p-3 text-center">
                    <p className="text-2xl font-bold text-blue-700">{competitors.length}</p>
                    <p className="text-xs text-blue-500 mt-0.5">Compétiteurs</p>
                  </div>
                  <div className="bg-slate-50 rounded-lg p-3 text-center">
                    <p className="text-2xl font-bold text-slate-700">{matchOrders.length}</p>
                    <p className="text-xs text-slate-500 mt-0.5">Matchs</p>
                  </div>
                  <div className="bg-emerald-50 rounded-lg p-3 text-center">
                    <p className="text-2xl font-bold text-emerald-700">{syncedCount}</p>
                    <p className="text-xs text-emerald-500 mt-0.5">Synchronisés</p>
                  </div>
                </div>
                <div className="mt-3 pt-3 border-t border-slate-100 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-500">Rings confirmés</span>
                    <span className="font-semibold text-slate-700">{confirmedRings}/{ringAssignments.length}</span>
                  </div>
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-500">Compétiteurs assignés</span>
                    <span className="font-semibold text-slate-700">{competitors.filter(c => c.ring_number).length}/{competitors.length}</span>
                  </div>
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-500">Matchs verrouillés</span>
                    <span className="font-semibold text-slate-700">{matchOrders.filter(m => m.is_locked).length}/{matchOrders.length}</span>
                  </div>
                </div>
              </div>

              {/* Sync to scoreboard CTA */}
              <div className="bg-gradient-to-br from-violet-600 to-blue-600 rounded-xl p-4 text-white shadow-sm">
                <div className="flex items-center gap-2 mb-2">
                  <Monitor size={16} />
                  <span className="font-bold text-sm">Tableau de Scores</span>
                </div>
                <p className="text-xs text-violet-200 mb-3">Synchronisez les matchs en direct vers le tableau de scores pour les arbitres et spectateurs.</p>
                <button
                  onClick={handleSyncToScoreboard}
                  disabled={syncing || matchOrders.length === 0}
                  className="w-full flex items-center justify-center gap-2 py-2 bg-white text-violet-700 rounded-lg text-sm font-bold hover:bg-violet-50 transition-colors disabled:opacity-50"
                >
                  {syncing ? <Loader2 size={14} className="animate-spin" /> : <Zap size={14} />}
                  {syncing ? 'Synchronisation...' : 'Sync Maintenant'}
                </button>
                {session.synced_at && (
                  <p className="text-xs text-violet-200 mt-2 text-center">
                    Dernière sync: {new Date(session.synced_at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}
                  </p>
                )}
              </div>

              {/* Sync Log */}
              <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
                <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100">
                  <h3 className="text-xs font-bold text-slate-500 uppercase tracking-wide">Journal de Sync</h3>
                  <button onClick={() => setSyncLog([])} className="text-xs text-slate-400 hover:text-slate-600">Effacer</button>
                </div>
                <div className="max-h-64 overflow-y-auto">
                  {syncLog.length === 0 ? (
                    <p className="text-xs text-slate-400 text-center py-6">Aucune activité</p>
                  ) : (
                    <div className="divide-y divide-slate-50">
                      {syncLog.map((log, i) => (
                        <div key={i} className="flex items-start gap-2 px-4 py-2">
                          <span className="text-[10px] text-slate-400 font-mono mt-0.5 flex-shrink-0">{log.time}</span>
                          <div className={`w-1.5 h-1.5 rounded-full mt-1.5 flex-shrink-0 ${log.type === 'success' ? 'bg-emerald-500' : log.type === 'error' ? 'bg-red-500' : 'bg-blue-400'}`} />
                          <span className="text-xs text-slate-600">{log.message}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Quick actions */}
              <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
                <h3 className="text-xs font-bold text-slate-500 uppercase tracking-wide mb-3">Actions Rapides</h3>
                <div className="space-y-2">
                  <button
                    onClick={() => window.open('/scoreboard', '_blank')}
                    className="w-full flex items-center gap-2 px-3 py-2 bg-slate-50 hover:bg-slate-100 rounded-lg text-xs font-medium text-slate-700 transition-colors"
                  >
                    <Monitor size={13} className="text-slate-400" />
                    Ouvrir Tableau de Scores
                    <ArrowRight size={11} className="ml-auto text-slate-400" />
                  </button>
                  <button
                    onClick={() => window.open('/tirages-au-sort', '_blank')}
                    className="w-full flex items-center gap-2 px-3 py-2 bg-slate-50 hover:bg-slate-100 rounded-lg text-xs font-medium text-slate-700 transition-colors"
                  >
                    <Trophy size={13} className="text-slate-400" />
                    Voir Tirages au Sort
                    <ArrowRight size={11} className="ml-auto text-slate-400" />
                  </button>
                  <button
                    onClick={() => window.open('/staff-tatami-dashboard', '_blank')}
                    className="w-full flex items-center gap-2 px-3 py-2 bg-slate-50 hover:bg-slate-100 rounded-lg text-xs font-medium text-slate-700 transition-colors"
                  >
                    <LayoutGrid size={13} className="text-slate-400" />
                    Dashboard Tatami Staff
                    <ArrowRight size={11} className="ml-auto text-slate-400" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
