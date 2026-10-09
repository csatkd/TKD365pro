'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { ToastContainer, useToast } from '@/components/ui/Toast';
import { useAuth } from '@/contexts/AuthContext';
import { createClient } from '@/lib/supabase/client';
import { GitBranch, Shuffle, Trophy, Users, Zap, Star, Swords, Plus, Trash2, CheckCircle2, Eye, Edit2, Shield, ChevronDown, ChevronUp, Activity, MapPin, Hash, ArrowRight, BarChart2, Loader2, X, Save, Play, RotateCcw } from 'lucide-react';

export const dynamic = 'force-dynamic';

// ─── Types ────────────────────────────────────────────────────────────────────

type Discipline = 'kyorugi' | 'poomsae' | 'casse';
type SeedingMethod = 'belt_and_category' | 'belt_rank' | 'weight_category' | 'random';
type BracketStatus = 'draft' | 'preview' | 'published' | 'archived';
type TatamiStatus = 'available' | 'active' | 'break' | 'closed';

interface Competition {
  id: string;
  name: string;
  date_start: string | null;
  city: string | null;
  comp_type: string | null;
}

interface AthleteSeed {
  id?: string;
  athlete_name: string;
  athlete_club: string;
  belt_rank: string;
  belt_rank_order: number;
  weight_category: string;
  age_category: string;
  seed_number: number;
  matchup_slot: number;
  is_bye: boolean;
}

interface BracketSession {
  id?: string;
  competition_id: string;
  discipline: Discipline;
  category_name: string;
  seeding_method: SeedingMethod;
  status: BracketStatus;
  total_athletes: number;
  total_matchups: number;
  generation_notes: string;
  seeds: AthleteSeed[];
  isExpanded: boolean;
  isSaving: boolean;
}

interface TatamiEntry {
  id?: string;
  competition_id: string;
  tatami_number: number;
  tatami_name: string;
  discipline: Discipline | null;
  category_name: string;
  status: TatamiStatus;
  current_match: string;
  assigned_athletes: number;
  notes: string;
  isEditing: boolean;
}

interface AthleteForm {
  athlete_name: string;
  athlete_club: string;
  belt_rank: string;
  weight_category: string;
  age_category: string;
}

type ActiveTab = 'brackets' | 'tatamis' | 'overview';

// ─── Constants ────────────────────────────────────────────────────────────────

const DISCIPLINES: { value: Discipline; label: string; color: string; bg: string; border: string; icon: React.ReactNode }[] = [
  { value: 'kyorugi', label: 'Kyorugi',  color: 'text-red-700',    bg: 'bg-red-50',    border: 'border-red-200',    icon: <Swords size={14} /> },
  { value: 'poomsae', label: 'Poomsae',  color: 'text-violet-700', bg: 'bg-violet-50', border: 'border-violet-200', icon: <Star size={14} /> },
  { value: 'casse',   label: 'Cassé',    color: 'text-orange-700', bg: 'bg-orange-50', border: 'border-orange-200', icon: <Zap size={14} /> },
];

const SEEDING_METHODS: { value: SeedingMethod; label: string; desc: string }[] = [
  { value: 'belt_and_category', label: 'Ceinture + Catégorie', desc: 'Tri par grade puis catégorie' },
  { value: 'belt_rank',         label: 'Grade de Ceinture',    desc: 'Tri uniquement par grade' },
  { value: 'weight_category',   label: 'Catégorie Poids',      desc: 'Tri par catégorie poids/âge' },
  { value: 'random',            label: 'Aléatoire',            desc: 'Tirage au sort' },
];

const BELT_RANKS: { label: string; order: number }[] = [
  { label: 'Ceinture Noire 4e Dan', order: 1 },
  { label: 'Ceinture Noire 3e Dan', order: 2 },
  { label: 'Ceinture Noire 2e Dan', order: 3 },
  { label: 'Ceinture Noire 1er Dan', order: 4 },
  { label: 'Ceinture Brune',        order: 5 },
  { label: 'Ceinture Rouge',        order: 6 },
  { label: 'Ceinture Bleue',        order: 7 },
  { label: 'Ceinture Verte',        order: 8 },
  { label: 'Ceinture Jaune',        order: 9 },
  { label: 'Ceinture Blanche',      order: 10 },
];

const STATUS_CONFIG: Record<BracketStatus, { label: string; color: string; bg: string; border: string; icon: React.ReactNode }> = {
  draft:     { label: 'Brouillon',       color: 'text-slate-600',   bg: 'bg-slate-100',   border: 'border-slate-200',   icon: <Edit2 size={12} /> },
  preview:   { label: 'Prévisualisation',color: 'text-blue-700',    bg: 'bg-blue-50',     border: 'border-blue-200',    icon: <Eye size={12} /> },
  published: { label: 'Publié',          color: 'text-emerald-700', bg: 'bg-emerald-50',  border: 'border-emerald-200', icon: <CheckCircle2 size={12} /> },
  archived:  { label: 'Archivé',         color: 'text-slate-400',   bg: 'bg-slate-50',    border: 'border-slate-200',   icon: <Shield size={12} /> },
};

const TATAMI_STATUS_CONFIG: Record<TatamiStatus, { label: string; color: string; bg: string; dot: string }> = {
  available: { label: 'Disponible', color: 'text-emerald-700', bg: 'bg-emerald-50', dot: 'bg-emerald-500' },
  active:    { label: 'En cours',   color: 'text-blue-700',    bg: 'bg-blue-50',    dot: 'bg-blue-500' },
  break:     { label: 'Pause',      color: 'text-amber-700',   bg: 'bg-amber-50',   dot: 'bg-amber-500' },
  closed:    { label: 'Fermé',      color: 'text-slate-500',   bg: 'bg-slate-100',  dot: 'bg-slate-400' },
};

const EMPTY_ATHLETE: AthleteForm = {
  athlete_name: '', athlete_club: '', belt_rank: 'Ceinture Noire 1er Dan',
  weight_category: '', age_category: '',
};

const ALLOWED_ROLES = ['coach', 'federation', 'maitre', 'club', 'ligue', 'admin', 'staff'];

// ─── Auto-seeding logic ───────────────────────────────────────────────────────

function autoSeedAthletes(athletes: AthleteForm[], method: SeedingMethod): AthleteSeed[] {
  const withOrder = athletes.map((a) => ({
    ...a,
    belt_rank_order: BELT_RANKS.find(b => b.label === a.belt_rank)?.order ?? 99,
  }));

  let sorted: typeof withOrder;
  if (method === 'belt_rank') {
    sorted = [...withOrder].sort((a, b) => a.belt_rank_order - b.belt_rank_order);
  } else if (method === 'weight_category') {
    sorted = [...withOrder].sort((a, b) =>
      (a.age_category + a.weight_category).localeCompare(b.age_category + b.weight_category)
    );
  } else if (method === 'random') {
    sorted = [...withOrder].sort(() => Math.random() - 0.5);
  } else {
    sorted = [...withOrder].sort((a, b) => {
      if (a.belt_rank_order !== b.belt_rank_order) return a.belt_rank_order - b.belt_rank_order;
      return (a.age_category + a.weight_category).localeCompare(b.age_category + b.weight_category);
    });
  }

  const n = sorted.length;
  return sorted.map((a, i) => {
    const slot = i < Math.ceil(n / 2) ? i + 1 : n - i;
    return {
      athlete_name: a.athlete_name,
      athlete_club: a.athlete_club,
      belt_rank: a.belt_rank,
      belt_rank_order: a.belt_rank_order,
      weight_category: a.weight_category,
      age_category: a.age_category,
      seed_number: i + 1,
      matchup_slot: slot,
      is_bye: false,
    };
  });
}

function groupMatchups(seeds: AthleteSeed[]): { slot: number; a: AthleteSeed; b: AthleteSeed | null }[] {
  const slots: Record<number, AthleteSeed[]> = {};
  seeds.forEach(s => {
    if (!slots[s.matchup_slot]) slots[s.matchup_slot] = [];
    slots[s.matchup_slot].push(s);
  });
  return Object.entries(slots).map(([slot, pair]) => ({
    slot: Number(slot),
    a: pair[0],
    b: pair[1] ?? null,
  })).sort((a, b) => a.slot - b.slot);
}

// ─── Main Component ───────────────────────────────────────────────────────────

export default function TournamentBracketManagementPage() {
  const { user, profile } = useAuth();
  const { showToast } = useToast();
  const supabase = createClient();

  const [activeTab, setActiveTab] = useState<ActiveTab>('brackets');
  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [selectedCompId, setSelectedCompId] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [realtimeStatus, setRealtimeStatus] = useState<'connected' | 'disconnected'>('disconnected');

  // Bracket state
  const [sessions, setSessions] = useState<BracketSession[]>([]);
  const [showNewBracket, setShowNewBracket] = useState(false);
  const [newBracket, setNewBracket] = useState<Omit<BracketSession, 'seeds' | 'isExpanded' | 'isSaving' | 'total_athletes' | 'total_matchups'>>({
    competition_id: '',
    discipline: 'kyorugi',
    category_name: '',
    seeding_method: 'belt_and_category',
    status: 'draft',
    generation_notes: '',
  });
  const [athleteForms, setAthleteForms] = useState<AthleteForm[]>([{ ...EMPTY_ATHLETE }]);

  // Tatami state
  const [tatamis, setTatamis] = useState<TatamiEntry[]>([]);
  const [showNewTatami, setShowNewTatami] = useState(false);
  const [newTatami, setNewTatami] = useState<Omit<TatamiEntry, 'id' | 'isEditing'>>({
    competition_id: '',
    tatami_number: 1,
    tatami_name: '',
    discipline: null,
    category_name: '',
    status: 'available',
    current_match: '',
    assigned_athletes: 0,
    notes: '',
  });

  // KPIs
  const [kpis, setKpis] = useState({ totalBrackets: 0, publishedBrackets: 0, totalTatamis: 0, activeTatamis: 0 });

  // ─── Auth guard ───────────────────────────────────────────────────────────

  const userRole = profile?.role ?? '';
  const isAllowed = ALLOWED_ROLES.includes(userRole);

  // ─── Load competitions ────────────────────────────────────────────────────

  const loadCompetitions = useCallback(async () => {
    try {
      const { data, error } = await supabase
        .from('competitions')
        .select('id, name, date_start, city, comp_type')
        .order('date_start', { ascending: false })
        .limit(50);
      if (error) { console.log('competitions error:', error.message); return; }
      setCompetitions(data || []);
      if (data && data.length > 0 && !selectedCompId) {
        setSelectedCompId(data[0].id);
        setNewBracket(p => ({ ...p, competition_id: data[0].id }));
        setNewTatami(p => ({ ...p, competition_id: data[0].id }));
      }
    } catch (e: any) { console.log('load competitions error:', e.message); }
  }, [supabase, selectedCompId]);

  // ─── Load bracket sessions ────────────────────────────────────────────────

  const loadSessions = useCallback(async (compId: string) => {
    if (!compId) return;
    try {
      const { data: sessData, error: sessErr } = await supabase
        .from('bracket_generation_sessions')
        .select('*')
        .eq('competition_id', compId)
        .order('created_at', { ascending: false });
      if (sessErr) { console.log('sessions error:', sessErr.message); return; }

      const sessionList: BracketSession[] = [];
      for (const s of (sessData || [])) {
        const { data: seedData } = await supabase
          .from('bracket_athlete_seeds')
          .select('*')
          .eq('session_id', s.id)
          .order('seed_number', { ascending: true });

        sessionList.push({
          id: s.id,
          competition_id: s.competition_id,
          discipline: s.discipline ?? 'kyorugi',
          category_name: s.category_name ?? '',
          seeding_method: s.seeding_method ?? 'belt_and_category',
          status: s.status ?? 'draft',
          total_athletes: s.total_athletes ?? 0,
          total_matchups: s.total_matchups ?? 0,
          generation_notes: s.generation_notes ?? '',
          seeds: (seedData || []).map((sd: any) => ({
            id: sd.id,
            athlete_name: sd.athlete_name ?? '',
            athlete_club: sd.athlete_club ?? '',
            belt_rank: sd.belt_rank ?? '',
            belt_rank_order: sd.belt_rank_order ?? 99,
            weight_category: sd.weight_category ?? '',
            age_category: sd.age_category ?? '',
            seed_number: sd.seed_number ?? 0,
            matchup_slot: sd.matchup_slot ?? 0,
            is_bye: sd.is_bye ?? false,
          })),
          isExpanded: false,
          isSaving: false,
        });
      }
      setSessions(sessionList);
    } catch (e: any) { console.log('load sessions error:', e.message); }
  }, [supabase]);

  // ─── Load tatamis ─────────────────────────────────────────────────────────

  const loadTatamis = useCallback(async (compId: string) => {
    if (!compId) return;
    try {
      const { data, error } = await supabase
        .from('tatami_sessions')
        .select('*')
        .eq('competition_id', compId)
        .order('tatami_number', { ascending: true });
      if (error) { console.log('tatamis error:', error.message); return; }
      setTatamis((data || []).map((t: any) => ({
        id: t.id,
        competition_id: t.competition_id,
        tatami_number: t.tatami_number ?? 1,
        tatami_name: t.tatami_name ?? `Tatami ${t.tatami_number}`,
        discipline: t.discipline ?? null,
        category_name: t.category_name ?? '',
        status: t.status ?? 'available',
        current_match: t.current_match ?? '',
        assigned_athletes: t.assigned_athletes ?? 0,
        notes: t.notes ?? '',
        isEditing: false,
      })));
    } catch (e: any) { console.log('load tatamis error:', e.message); }
  }, [supabase]);

  // ─── Initial load ─────────────────────────────────────────────────────────

  useEffect(() => {
    const init = async () => {
      setLoading(true);
      await loadCompetitions();
      setLoading(false);
    };
    init();
  }, [loadCompetitions]);

  useEffect(() => {
    if (!selectedCompId) return;
    loadSessions(selectedCompId);
    loadTatamis(selectedCompId);
  }, [selectedCompId, loadSessions, loadTatamis]);

  // ─── KPIs ─────────────────────────────────────────────────────────────────

  useEffect(() => {
    setKpis({
      totalBrackets: sessions.length,
      publishedBrackets: sessions.filter(s => s.status === 'published').length,
      totalTatamis: tatamis.length,
      activeTatamis: tatamis.filter(t => t.status === 'active').length,
    });
  }, [sessions, tatamis]);

  // ─── Real-time subscription ───────────────────────────────────────────────

  useEffect(() => {
    if (!selectedCompId) return;
    const channel = supabase
      .channel(`bracket_mgmt_${selectedCompId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'bracket_generation_sessions', filter: `competition_id=eq.${selectedCompId}` }, () => {
        loadSessions(selectedCompId);
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'tatami_sessions', filter: `competition_id=eq.${selectedCompId}` }, () => {
        loadTatamis(selectedCompId);
      })
      .subscribe((status) => {
        setRealtimeStatus(status === 'SUBSCRIBED' ? 'connected' : 'disconnected');
      });
    return () => { supabase.removeChannel(channel); };
  }, [selectedCompId, supabase, loadSessions, loadTatamis]);

  // ─── Create bracket ───────────────────────────────────────────────────────

  const handleCreateBracket = async () => {
    if (!newBracket.category_name.trim()) { showToast('Nom de catégorie requis', 'error'); return; }
    if (!newBracket.competition_id) { showToast('Sélectionnez une compétition', 'error'); return; }
    const validAthletes = athleteForms.filter(a => a.athlete_name.trim());
    if (validAthletes.length < 2) { showToast('Minimum 2 athlètes requis', 'error'); return; }

    const seeds = autoSeedAthletes(validAthletes, newBracket.seeding_method);
    const matchupCount = Math.ceil(seeds.length / 2);

    try {
      const { data: sess, error: sessErr } = await supabase
        .from('bracket_generation_sessions')
        .insert({
          competition_id: newBracket.competition_id,
          discipline: newBracket.discipline,
          category_name: newBracket.category_name,
          seeding_method: newBracket.seeding_method,
          status: newBracket.status,
          total_athletes: validAthletes.length,
          total_matchups: matchupCount,
          generation_notes: newBracket.generation_notes,
          created_by: user?.id,
        })
        .select()
        .single();
      if (sessErr) { console.log('create session error:', sessErr.message); showToast('Erreur création bracket', 'error'); return; }

      const seedRows = seeds.map(s => ({
        session_id: sess.id,
        competition_id: newBracket.competition_id,
        athlete_name: s.athlete_name,
        athlete_club: s.athlete_club,
        belt_rank: s.belt_rank,
        belt_rank_order: s.belt_rank_order,
        weight_category: s.weight_category,
        age_category: s.age_category,
        seed_number: s.seed_number,
        matchup_slot: s.matchup_slot,
        is_bye: s.is_bye,
      }));

      const { error: seedErr } = await supabase.from('bracket_athlete_seeds').insert(seedRows);
      if (seedErr) { console.log('create seeds error:', seedErr.message); }

      showToast(`Bracket créé — ${validAthletes.length} athlètes auto-seedés`, 'success');
      setShowNewBracket(false);
      setAthleteForms([{ ...EMPTY_ATHLETE }]);
      setNewBracket(p => ({ ...p, category_name: '', generation_notes: '' }));
      await loadSessions(newBracket.competition_id);
    } catch (e: any) { console.log('create bracket error:', e.message); showToast('Erreur création bracket', 'error'); }
  };

  // ─── Update bracket status ────────────────────────────────────────────────

  const handleUpdateStatus = async (sessionId: string, newStatus: BracketStatus) => {
    setSessions(prev => prev.map(s => s.id === sessionId ? { ...s, isSaving: true } : s));
    try {
      const { error } = await supabase
        .from('bracket_generation_sessions')
        .update({ status: newStatus })
        .eq('id', sessionId);
      if (error) { console.log('update status error:', error.message); showToast('Erreur mise à jour statut', 'error'); return; }
      setSessions(prev => prev.map(s => s.id === sessionId ? { ...s, status: newStatus, isSaving: false } : s));
      showToast(`Statut mis à jour : ${STATUS_CONFIG[newStatus].label}`, 'success');
    } catch (e: any) { console.log('update status error:', e.message); setSessions(prev => prev.map(s => s.id === sessionId ? { ...s, isSaving: false } : s)); }
  };

  // ─── Delete bracket ───────────────────────────────────────────────────────

  const handleDeleteBracket = async (sessionId: string) => {
    if (!confirm('Supprimer ce bracket et tous ses seeds ?')) return;
    try {
      await supabase.from('bracket_athlete_seeds').delete().eq('session_id', sessionId);
      const { error } = await supabase.from('bracket_generation_sessions').delete().eq('id', sessionId);
      if (error) { console.log('delete bracket error:', error.message); showToast('Erreur suppression', 'error'); return; }
      setSessions(prev => prev.filter(s => s.id !== sessionId));
      showToast('Bracket supprimé', 'success');
    } catch (e: any) { console.log('delete bracket error:', e.message); }
  };

  // ─── Create tatami ────────────────────────────────────────────────────────

  const handleCreateTatami = async () => {
    if (!newTatami.tatami_name.trim()) { showToast('Nom du tatami requis', 'error'); return; }
    if (!newTatami.competition_id) { showToast('Sélectionnez une compétition', 'error'); return; }
    try {
      const { error } = await supabase.from('tatami_sessions').insert({
        competition_id: newTatami.competition_id,
        tatami_number: newTatami.tatami_number,
        tatami_name: newTatami.tatami_name,
        discipline: newTatami.discipline,
        category_name: newTatami.category_name,
        status: newTatami.status,
        current_match: newTatami.current_match,
        assigned_athletes: newTatami.assigned_athletes,
        notes: newTatami.notes,
      });
      if (error) { console.log('create tatami error:', error.message); showToast('Erreur création tatami', 'error'); return; }
      showToast('Tatami créé', 'success');
      setShowNewTatami(false);
      setNewTatami(p => ({ ...p, tatami_name: '', category_name: '', current_match: '', notes: '', tatami_number: tatamis.length + 2 }));
      await loadTatamis(newTatami.competition_id);
    } catch (e: any) { console.log('create tatami error:', e.message); }
  };

  // ─── Update tatami status ─────────────────────────────────────────────────

  const handleUpdateTatamiStatus = async (tatamiId: string, newStatus: TatamiStatus) => {
    try {
      const { error } = await supabase.from('tatami_sessions').update({ status: newStatus }).eq('id', tatamiId);
      if (error) { console.log('update tatami status error:', error.message); showToast('Erreur mise à jour tatami', 'error'); return; }
      setTatamis(prev => prev.map(t => t.id === tatamiId ? { ...t, status: newStatus } : t));
      showToast(`Tatami : ${TATAMI_STATUS_CONFIG[newStatus].label}`, 'success');
    } catch (e: any) { console.log('update tatami status error:', e.message); }
  };

  // ─── Delete tatami ────────────────────────────────────────────────────────

  const handleDeleteTatami = async (tatamiId: string) => {
    if (!confirm('Supprimer ce tatami ?')) return;
    try {
      const { error } = await supabase.from('tatami_sessions').delete().eq('id', tatamiId);
      if (error) { console.log('delete tatami error:', error.message); showToast('Erreur suppression tatami', 'error'); return; }
      setTatamis(prev => prev.filter(t => t.id !== tatamiId));
      showToast('Tatami supprimé', 'success');
    } catch (e: any) { console.log('delete tatami error:', e.message); }
  };

  // ─── Helpers ──────────────────────────────────────────────────────────────

  const handleCompChange = (compId: string) => {
    setSelectedCompId(compId);
    setNewBracket(p => ({ ...p, competition_id: compId }));
    setNewTatami(p => ({ ...p, competition_id: compId }));
  };

  const toggleExpand = (idx: number) => {
    setSessions(prev => prev.map((s, i) => i === idx ? { ...s, isExpanded: !s.isExpanded } : s));
  };

  const addAthleteRow = () => setAthleteForms(prev => [...prev, { ...EMPTY_ATHLETE }]);
  const removeAthleteRow = (idx: number) => setAthleteForms(prev => prev.filter((_, i) => i !== idx));
  const updateAthleteRow = (idx: number, field: keyof AthleteForm, value: string) => {
    setAthleteForms(prev => prev.map((a, i) => i === idx ? { ...a, [field]: value } : a));
  };

  const getDisciplineConfig = (d: Discipline) => DISCIPLINES.find(x => x.value === d) ?? DISCIPLINES[0];

  // ─── Render ───────────────────────────────────────────────────────────────

  if (!isAllowed && !loading) {
    return (
      <>
        <TopBar />
        <div className="min-h-screen bg-slate-50 flex items-center justify-center">
          <div className="text-center p-8">
            <Shield size={48} className="text-slate-300 mx-auto mb-4" />
            <p className="text-slate-500 font-500">Accès réservé aux admins, coachs et staff fédéral.</p>
          </div>
        </div>
      </>
    );
  }

  const selectedComp = competitions.find(c => c.id === selectedCompId);

  return (
    <>
      <TopBar />
      <ToastContainer />
      <div className="min-h-screen bg-slate-50">
        {/* ── Header ── */}
        <div className="bg-white border-b border-slate-200 px-4 sm:px-6 py-4">
          <div className="max-w-7xl mx-auto">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-primary-600 flex items-center justify-center shrink-0">
                  <GitBranch size={20} className="text-white" />
                </div>
                <div>
                  <h1 className="text-lg font-700 text-navy-900">Gestion Brackets Tournoi</h1>
                  <p className="text-xs text-slate-500">Création brackets, auto-seeding, tatamis & statuts temps réel</p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <span className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-600 ${realtimeStatus === 'connected' ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'}`}>
                  <span className={`w-1.5 h-1.5 rounded-full ${realtimeStatus === 'connected' ? 'bg-emerald-500 animate-pulse' : 'bg-slate-400'}`} />
                  {realtimeStatus === 'connected' ? 'Temps réel' : 'Hors ligne'}
                </span>
              </div>
            </div>

            {/* Competition selector */}
            <div className="mt-4">
              <select
                value={selectedCompId}
                onChange={e => handleCompChange(e.target.value)}
                className="w-full sm:w-auto px-3 py-2 rounded-lg border border-slate-200 bg-white text-sm text-navy-800 font-500 focus:outline-none focus:ring-2 focus:ring-primary-300"
              >
                <option value="">— Sélectionner une compétition —</option>
                {competitions.map(c => (
                  <option key={c.id} value={c.id}>{c.name}{c.city ? ` — ${c.city}` : ''}</option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {/* ── KPI bento grid ── */}
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {[
              { label: 'Brackets créés',   value: kpis.totalBrackets,     icon: <GitBranch size={16} />, color: 'text-primary-600', bg: 'bg-primary-50' },
              { label: 'Brackets publiés', value: kpis.publishedBrackets, icon: <CheckCircle2 size={16} />, color: 'text-emerald-600', bg: 'bg-emerald-50' },
              { label: 'Tatamis total',    value: kpis.totalTatamis,      icon: <MapPin size={16} />, color: 'text-blue-600', bg: 'bg-blue-50' },
              { label: 'Tatamis actifs',   value: kpis.activeTatamis,     icon: <Activity size={16} />, color: 'text-amber-600', bg: 'bg-amber-50' },
            ].map((kpi, i) => (
              <div key={i} className="bg-white rounded-xl border border-slate-200 p-4 flex items-center gap-3">
                <div className={`w-9 h-9 rounded-lg ${kpi.bg} flex items-center justify-center shrink-0`}>
                  <span className={kpi.color}>{kpi.icon}</span>
                </div>
                <div>
                  <p className="text-xl font-700 text-navy-900">{kpi.value}</p>
                  <p className="text-xs text-slate-500 leading-tight">{kpi.label}</p>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* ── Tabs ── */}
        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          <div className="flex gap-1 bg-slate-100 rounded-xl p-1 w-fit">
            {([
              { key: 'brackets', label: 'Brackets', icon: <GitBranch size={14} /> },
              { key: 'tatamis',  label: 'Tatamis',  icon: <MapPin size={14} /> },
              { key: 'overview', label: 'Vue d\'ensemble', icon: <BarChart2 size={14} /> },
            ] as { key: ActiveTab; label: string; icon: React.ReactNode }[]).map(tab => (
              <button
                key={tab.key}
                onClick={() => setActiveTab(tab.key)}
                className={`flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-600 transition-all ${activeTab === tab.key ? 'bg-white text-navy-900 shadow-sm' : 'text-slate-500 hover:text-navy-700'}`}
              >
                {tab.icon}{tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-4 space-y-4">

          {/* ══════════════════════════════════════════════════════════════
              TAB: BRACKETS
          ══════════════════════════════════════════════════════════════ */}
          {activeTab === 'brackets' && (
            <div className="space-y-4">
              {/* Action bar */}
              <div className="flex items-center justify-between">
                <p className="text-sm text-slate-500">{sessions.length} bracket{sessions.length !== 1 ? 's' : ''} pour cette compétition</p>
                <button
                  onClick={() => setShowNewBracket(true)}
                  disabled={!selectedCompId}
                  className="flex items-center gap-2 px-4 py-2 rounded-lg bg-primary-600 text-white text-sm font-600 hover:bg-primary-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                >
                  <Plus size={15} />Créer un bracket
                </button>
              </div>

              {/* New bracket form */}
              {showNewBracket && (
                <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                  <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
                    <div className="flex items-center gap-2">
                      <Shuffle size={16} className="text-primary-600" />
                      <span className="font-700 text-navy-900 text-sm">Nouveau Bracket — Auto-Seeding</span>
                    </div>
                    <button onClick={() => setShowNewBracket(false)} className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-slate-600 transition-colors">
                      <X size={16} />
                    </button>
                  </div>
                  <div className="p-5 space-y-5">
                    {/* Bracket config */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                      <div>
                        <label className="block text-xs font-600 text-slate-600 mb-1.5">Discipline</label>
                        <div className="flex gap-2 flex-wrap">
                          {DISCIPLINES.map(d => (
                            <button
                              key={d.value}
                              onClick={() => setNewBracket(p => ({ ...p, discipline: d.value }))}
                              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-600 transition-all ${newBracket.discipline === d.value ? `${d.bg} ${d.color} ${d.border}` : 'bg-white text-slate-500 border-slate-200 hover:border-slate-300'}`}
                            >
                              {d.icon}{d.label}
                            </button>
                          ))}
                        </div>
                      </div>
                      <div>
                        <label className="block text-xs font-600 text-slate-600 mb-1.5">Catégorie *</label>
                        <input
                          type="text"
                          value={newBracket.category_name}
                          onChange={e => setNewBracket(p => ({ ...p, category_name: e.target.value }))}
                          placeholder="ex: -68kg Seniors H"
                          className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-600 text-slate-600 mb-1.5">Méthode de seeding</label>
                        <select
                          value={newBracket.seeding_method}
                          onChange={e => setNewBracket(p => ({ ...p, seeding_method: e.target.value as SeedingMethod }))}
                          className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300"
                        >
                          {SEEDING_METHODS.map(m => <option key={m.value} value={m.value}>{m.label}</option>)}
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-600 text-slate-600 mb-1.5">Statut initial</label>
                        <select
                          value={newBracket.status}
                          onChange={e => setNewBracket(p => ({ ...p, status: e.target.value as BracketStatus }))}
                          className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300"
                        >
                          {(Object.keys(STATUS_CONFIG) as BracketStatus[]).map(s => (
                            <option key={s} value={s}>{STATUS_CONFIG[s].label}</option>
                          ))}
                        </select>
                      </div>
                    </div>

                    {/* Athletes table */}
                    <div>
                      <div className="flex items-center justify-between mb-2">
                        <label className="text-xs font-600 text-slate-600">Athlètes ({athleteForms.filter(a => a.athlete_name.trim()).length} valides)</label>
                        <button onClick={addAthleteRow} className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 text-slate-600 text-xs font-600 hover:bg-slate-200 transition-colors">
                          <Plus size={12} />Ajouter
                        </button>
                      </div>
                      <div className="rounded-xl border border-slate-200 overflow-hidden">
                        <div className="overflow-x-auto">
                          <table className="w-full text-xs">
                            <thead className="bg-slate-50 border-b border-slate-200">
                              <tr>
                                {['Nom Athlète', 'Club', 'Grade Ceinture', 'Catégorie Poids', 'Catégorie Âge', ''].map(h => (
                                  <th key={h} className="px-3 py-2 text-left font-600 text-slate-500">{h}</th>
                                ))}
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {athleteForms.map((a, idx) => (
                                <tr key={idx} className="hover:bg-slate-50">
                                  <td className="px-3 py-2">
                                    <input type="text" value={a.athlete_name} onChange={e => updateAthleteRow(idx, 'athlete_name', e.target.value)} placeholder="Nom Prénom" className="w-full px-2 py-1 rounded border border-slate-200 text-xs text-navy-800 focus:outline-none focus:ring-1 focus:ring-primary-300" />
                                  </td>
                                  <td className="px-3 py-2">
                                    <input type="text" value={a.athlete_club} onChange={e => updateAthleteRow(idx, 'athlete_club', e.target.value)} placeholder="Club" className="w-full px-2 py-1 rounded border border-slate-200 text-xs text-navy-800 focus:outline-none focus:ring-1 focus:ring-primary-300" />
                                  </td>
                                  <td className="px-3 py-2">
                                    <select value={a.belt_rank} onChange={e => updateAthleteRow(idx, 'belt_rank', e.target.value)} className="w-full px-2 py-1 rounded border border-slate-200 text-xs text-navy-800 focus:outline-none focus:ring-1 focus:ring-primary-300">
                                      {BELT_RANKS.map(b => <option key={b.label} value={b.label}>{b.label}</option>)}
                                    </select>
                                  </td>
                                  <td className="px-3 py-2">
                                    <input type="text" value={a.weight_category} onChange={e => updateAthleteRow(idx, 'weight_category', e.target.value)} placeholder="-68kg" className="w-full px-2 py-1 rounded border border-slate-200 text-xs text-navy-800 focus:outline-none focus:ring-1 focus:ring-primary-300" />
                                  </td>
                                  <td className="px-3 py-2">
                                    <input type="text" value={a.age_category} onChange={e => updateAthleteRow(idx, 'age_category', e.target.value)} placeholder="Senior" className="w-full px-2 py-1 rounded border border-slate-200 text-xs text-navy-800 focus:outline-none focus:ring-1 focus:ring-primary-300" />
                                  </td>
                                  <td className="px-3 py-2">
                                    {athleteForms.length > 1 && (
                                      <button onClick={() => removeAthleteRow(idx)} className="p-1 rounded hover:bg-red-50 text-slate-400 hover:text-red-500 transition-colors">
                                        <Trash2 size={12} />
                                      </button>
                                    )}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    </div>

                    {/* Notes */}
                    <div>
                      <label className="block text-xs font-600 text-slate-600 mb-1.5">Notes de génération</label>
                      <textarea
                        value={newBracket.generation_notes}
                        onChange={e => setNewBracket(p => ({ ...p, generation_notes: e.target.value }))}
                        rows={2}
                        placeholder="Notes optionnelles..."
                        className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300 resize-none"
                      />
                    </div>

                    {/* Seeding preview */}
                    {athleteForms.filter(a => a.athlete_name.trim()).length >= 2 && (
                      <div className="bg-slate-50 rounded-xl p-4 border border-slate-200">
                        <p className="text-xs font-700 text-slate-600 mb-3 flex items-center gap-1.5">
                          <Shuffle size={12} />Aperçu auto-seeding ({newBracket.seeding_method})
                        </p>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {groupMatchups(autoSeedAthletes(athleteForms.filter(a => a.athlete_name.trim()), newBracket.seeding_method)).map(m => (
                            <div key={m.slot} className="flex items-center gap-2 bg-white rounded-lg border border-slate-200 px-3 py-2">
                              <span className="text-xs font-700 text-slate-400 w-5">#{m.slot}</span>
                              <div className="flex-1 min-w-0">
                                <p className="text-xs font-600 text-navy-800 truncate">{m.a.athlete_name}</p>
                                <p className="text-xs text-slate-400 truncate">{m.a.belt_rank}</p>
                              </div>
                              <ArrowRight size={12} className="text-slate-300 shrink-0" />
                              <div className="flex-1 min-w-0 text-right">
                                {m.b ? (
                                  <>
                                    <p className="text-xs font-600 text-navy-800 truncate">{m.b.athlete_name}</p>
                                    <p className="text-xs text-slate-400 truncate">{m.b.belt_rank}</p>
                                  </>
                                ) : (
                                  <span className="text-xs text-slate-400 italic">BYE</span>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    <div className="flex justify-end gap-2">
                      <button onClick={() => setShowNewBracket(false)} className="px-4 py-2 rounded-lg border border-slate-200 text-sm font-600 text-slate-600 hover:bg-slate-50 transition-colors">Annuler</button>
                      <button onClick={handleCreateBracket} className="flex items-center gap-2 px-4 py-2 rounded-lg bg-primary-600 text-white text-sm font-600 hover:bg-primary-700 transition-colors">
                        <Shuffle size={14} />Générer le bracket
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* Sessions list */}
              {loading ? (
                <div className="flex items-center justify-center py-16">
                  <Loader2 size={24} className="animate-spin text-primary-500" />
                </div>
              ) : sessions.length === 0 ? (
                <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center">
                  <GitBranch size={40} className="text-slate-200 mx-auto mb-3" />
                  <p className="text-slate-500 font-500 text-sm">Aucun bracket pour cette compétition</p>
                  <p className="text-slate-400 text-xs mt-1">Créez votre premier bracket avec auto-seeding</p>
                </div>
              ) : (
                <div className="space-y-3">
                  {sessions.map((sess, idx) => {
                    const disc = getDisciplineConfig(sess.discipline);
                    const statusCfg = STATUS_CONFIG[sess.status];
                    return (
                      <div key={sess.id ?? idx} className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                        {/* Session header */}
                        <div className="flex items-center gap-3 px-5 py-4">
                          <div className={`w-8 h-8 rounded-lg ${disc.bg} flex items-center justify-center shrink-0`}>
                            <span className={disc.color}>{disc.icon}</span>
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-700 text-navy-900 text-sm">{sess.category_name}</span>
                              <span className={`flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-600 border ${statusCfg.bg} ${statusCfg.color} ${statusCfg.border}`}>
                                {statusCfg.icon}{statusCfg.label}
                              </span>
                              <span className={`px-2 py-0.5 rounded-full text-xs font-600 ${disc.bg} ${disc.color} border ${disc.border}`}>{disc.label}</span>
                            </div>
                            <div className="flex items-center gap-3 mt-0.5">
                              <span className="text-xs text-slate-500 flex items-center gap-1"><Users size={11} />{sess.total_athletes} athlètes</span>
                              <span className="text-xs text-slate-500 flex items-center gap-1"><Hash size={11} />{sess.total_matchups} matchups</span>
                              <span className="text-xs text-slate-400">{SEEDING_METHODS.find(m => m.value === sess.seeding_method)?.label}</span>
                            </div>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            {/* Status transitions */}
                            {sess.status === 'draft' && (
                              <button onClick={() => sess.id && handleUpdateStatus(sess.id, 'preview')} disabled={sess.isSaving} className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-blue-50 text-blue-700 text-xs font-600 hover:bg-blue-100 transition-colors disabled:opacity-50">
                                {sess.isSaving ? <Loader2 size={11} className="animate-spin" /> : <Eye size={11} />}Prévisualiser
                              </button>
                            )}
                            {sess.status === 'preview' && (
                              <button onClick={() => sess.id && handleUpdateStatus(sess.id, 'published')} disabled={sess.isSaving} className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-50 text-emerald-700 text-xs font-600 hover:bg-emerald-100 transition-colors disabled:opacity-50">
                                {sess.isSaving ? <Loader2 size={11} className="animate-spin" /> : <Play size={11} />}Publier
                              </button>
                            )}
                            {sess.status === 'published' && (
                              <button onClick={() => sess.id && handleUpdateStatus(sess.id, 'archived')} disabled={sess.isSaving} className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-100 text-slate-600 text-xs font-600 hover:bg-slate-200 transition-colors disabled:opacity-50">
                                {sess.isSaving ? <Loader2 size={11} className="animate-spin" /> : <Shield size={11} />}Archiver
                              </button>
                            )}
                            {sess.status === 'archived' && (
                              <button onClick={() => sess.id && handleUpdateStatus(sess.id, 'draft')} disabled={sess.isSaving} className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-100 text-slate-600 text-xs font-600 hover:bg-slate-200 transition-colors disabled:opacity-50">
                                {sess.isSaving ? <Loader2 size={11} className="animate-spin" /> : <RotateCcw size={11} />}Réactiver
                              </button>
                            )}
                            <button onClick={() => toggleExpand(idx)} className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-slate-600 transition-colors">
                              {sess.isExpanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                            </button>
                            <button onClick={() => sess.id && handleDeleteBracket(sess.id)} className="p-1.5 rounded-lg hover:bg-red-50 text-slate-400 hover:text-red-500 transition-colors">
                              <Trash2 size={14} />
                            </button>
                          </div>
                        </div>

                        {/* Expanded seeds */}
                        {sess.isExpanded && sess.seeds.length > 0 && (
                          <div className="border-t border-slate-100 px-5 py-4">
                            <p className="text-xs font-700 text-slate-500 mb-3 flex items-center gap-1.5">
                              <Shuffle size={12} />Appariements auto-seedés
                            </p>
                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                              {groupMatchups(sess.seeds).map(m => (
                                <div key={m.slot} className="flex items-center gap-2 bg-slate-50 rounded-lg border border-slate-200 px-3 py-2.5">
                                  <span className="text-xs font-700 text-slate-400 w-6 shrink-0">#{m.slot}</span>
                                  <div className="flex-1 min-w-0">
                                    <p className="text-xs font-600 text-navy-800 truncate">{m.a.athlete_name}</p>
                                    <p className="text-xs text-slate-400 truncate">{m.a.belt_rank}</p>
                                  </div>
                                  <span className="text-slate-300 text-xs font-700 shrink-0">vs</span>
                                  <div className="flex-1 min-w-0 text-right">
                                    {m.b ? (
                                      <>
                                        <p className="text-xs font-600 text-navy-800 truncate">{m.b.athlete_name}</p>
                                        <p className="text-xs text-slate-400 truncate">{m.b.belt_rank}</p>
                                      </>
                                    ) : (
                                      <span className="text-xs text-slate-400 italic">BYE</span>
                                    )}
                                  </div>
                                </div>
                              ))}
                            </div>
                            {sess.generation_notes && (
                              <p className="mt-3 text-xs text-slate-500 italic">{sess.generation_notes}</p>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* ══════════════════════════════════════════════════════════════
              TAB: TATAMIS
          ══════════════════════════════════════════════════════════════ */}
          {activeTab === 'tatamis' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <p className="text-sm text-slate-500">{tatamis.length} tatami{tatamis.length !== 1 ? 's' : ''} configuré{tatamis.length !== 1 ? 's' : ''}</p>
                <button
                  onClick={() => setShowNewTatami(true)}
                  disabled={!selectedCompId}
                  className="flex items-center gap-2 px-4 py-2 rounded-lg bg-primary-600 text-white text-sm font-600 hover:bg-primary-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                >
                  <Plus size={15} />Ajouter un tatami
                </button>
              </div>

              {/* New tatami form */}
              {showNewTatami && (
                <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                  <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
                    <div className="flex items-center gap-2">
                      <MapPin size={16} className="text-primary-600" />
                      <span className="font-700 text-navy-900 text-sm">Nouveau Tatami</span>
                    </div>
                    <button onClick={() => setShowNewTatami(false)} className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-slate-600 transition-colors">
                      <X size={16} />
                    </button>
                  </div>
                  <div className="p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                    <div>
                      <label className="block text-xs font-600 text-slate-600 mb-1.5">Numéro</label>
                      <input type="number" min={1} value={newTatami.tatami_number} onChange={e => setNewTatami(p => ({ ...p, tatami_number: Number(e.target.value) }))} className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300" />
                    </div>
                    <div>
                      <label className="block text-xs font-600 text-slate-600 mb-1.5">Nom *</label>
                      <input type="text" value={newTatami.tatami_name} onChange={e => setNewTatami(p => ({ ...p, tatami_name: e.target.value }))} placeholder="ex: Tatami A" className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300" />
                    </div>
                    <div>
                      <label className="block text-xs font-600 text-slate-600 mb-1.5">Discipline</label>
                      <select value={newTatami.discipline ?? ''} onChange={e => setNewTatami(p => ({ ...p, discipline: (e.target.value || null) as Discipline | null }))} className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300">
                        <option value="">— Toutes —</option>
                        {DISCIPLINES.map(d => <option key={d.value} value={d.value}>{d.label}</option>)}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-600 text-slate-600 mb-1.5">Catégorie</label>
                      <input type="text" value={newTatami.category_name} onChange={e => setNewTatami(p => ({ ...p, category_name: e.target.value }))} placeholder="ex: -68kg Seniors" className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300" />
                    </div>
                    <div>
                      <label className="block text-xs font-600 text-slate-600 mb-1.5">Statut initial</label>
                      <select value={newTatami.status} onChange={e => setNewTatami(p => ({ ...p, status: e.target.value as TatamiStatus }))} className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300">
                        {(Object.keys(TATAMI_STATUS_CONFIG) as TatamiStatus[]).map(s => (
                          <option key={s} value={s}>{TATAMI_STATUS_CONFIG[s].label}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-600 text-slate-600 mb-1.5">Notes</label>
                      <input type="text" value={newTatami.notes} onChange={e => setNewTatami(p => ({ ...p, notes: e.target.value }))} placeholder="Notes optionnelles" className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300" />
                    </div>
                    <div className="sm:col-span-2 lg:col-span-3 flex justify-end gap-2">
                      <button onClick={() => setShowNewTatami(false)} className="px-4 py-2 rounded-lg border border-slate-200 text-sm font-600 text-slate-600 hover:bg-slate-50 transition-colors">Annuler</button>
                      <button onClick={handleCreateTatami} className="flex items-center gap-2 px-4 py-2 rounded-lg bg-primary-600 text-white text-sm font-600 hover:bg-primary-700 transition-colors">
                        <Save size={14} />Créer le tatami
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* Tatami grid */}
              {loading ? (
                <div className="flex items-center justify-center py-16">
                  <Loader2 size={24} className="animate-spin text-primary-500" />
                </div>
              ) : tatamis.length === 0 ? (
                <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center">
                  <MapPin size={40} className="text-slate-200 mx-auto mb-3" />
                  <p className="text-slate-500 font-500 text-sm">Aucun tatami configuré</p>
                  <p className="text-slate-400 text-xs mt-1">Ajoutez des tatamis pour gérer les espaces de compétition</p>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {tatamis.map((t) => {
                    const stCfg = TATAMI_STATUS_CONFIG[t.status];
                    const discCfg = t.discipline ? getDisciplineConfig(t.discipline) : null;
                    return (
                      <div key={t.id} className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                        <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <div className="w-8 h-8 rounded-lg bg-slate-100 flex items-center justify-center">
                              <span className="text-sm font-700 text-slate-600">T{t.tatami_number}</span>
                            </div>
                            <div>
                              <p className="font-700 text-navy-900 text-sm">{t.tatami_name}</p>
                              {discCfg && <span className={`text-xs font-600 ${discCfg.color}`}>{discCfg.label}</span>}
                            </div>
                          </div>
                          <div className="flex items-center gap-1">
                            <span className={`flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-600 ${stCfg.bg} ${stCfg.color}`}>
                              <span className={`w-1.5 h-1.5 rounded-full ${stCfg.dot}`} />
                              {stCfg.label}
                            </span>
                          </div>
                        </div>
                        <div className="px-4 py-3 space-y-2">
                          {t.category_name && (
                            <p className="text-xs text-slate-500 flex items-center gap-1.5"><Trophy size={11} />{t.category_name}</p>
                          )}
                          {t.current_match && (
                            <p className="text-xs text-slate-500 flex items-center gap-1.5"><Activity size={11} />{t.current_match}</p>
                          )}
                          {t.assigned_athletes > 0 && (
                            <p className="text-xs text-slate-500 flex items-center gap-1.5"><Users size={11} />{t.assigned_athletes} athlètes assignés</p>
                          )}
                          {t.notes && (
                            <p className="text-xs text-slate-400 italic">{t.notes}</p>
                          )}
                        </div>
                        {/* Status actions */}
                        <div className="px-4 py-3 border-t border-slate-100 flex items-center gap-1.5 flex-wrap">
                          {(Object.keys(TATAMI_STATUS_CONFIG) as TatamiStatus[]).filter(s => s !== t.status).map(s => (
                            <button
                              key={s}
                              onClick={() => t.id && handleUpdateTatamiStatus(t.id, s)}
                              className={`flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-600 transition-colors ${TATAMI_STATUS_CONFIG[s].bg} ${TATAMI_STATUS_CONFIG[s].color} hover:opacity-80`}
                            >
                              <span className={`w-1.5 h-1.5 rounded-full ${TATAMI_STATUS_CONFIG[s].dot}`} />
                              {TATAMI_STATUS_CONFIG[s].label}
                            </button>
                          ))}
                          <button onClick={() => t.id && handleDeleteTatami(t.id)} className="ml-auto p-1 rounded-lg hover:bg-red-50 text-slate-400 hover:text-red-500 transition-colors">
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* ══════════════════════════════════════════════════════════════
              TAB: OVERVIEW
          ══════════════════════════════════════════════════════════════ */}
          {activeTab === 'overview' && (
            <div className="space-y-4">
              {/* Competition info */}
              {selectedComp && (
                <div className="bg-white rounded-2xl border border-slate-200 p-5">
                  <h3 className="font-700 text-navy-900 text-sm mb-3 flex items-center gap-2"><Trophy size={15} className="text-primary-600" />Compétition sélectionnée</h3>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                    <div><p className="text-xs text-slate-400">Nom</p><p className="text-sm font-600 text-navy-800">{selectedComp.name}</p></div>
                    <div><p className="text-xs text-slate-400">Ville</p><p className="text-sm font-600 text-navy-800">{selectedComp.city ?? '—'}</p></div>
                    <div><p className="text-xs text-slate-400">Date</p><p className="text-sm font-600 text-navy-800">{selectedComp.date_start ? new Date(selectedComp.date_start).toLocaleDateString('fr-FR') : '—'}</p></div>
                    <div><p className="text-xs text-slate-400">Type</p><p className="text-sm font-600 text-navy-800">{selectedComp.comp_type ?? '—'}</p></div>
                  </div>
                </div>
              )}

              {/* Brackets by discipline */}
              <div className="bg-white rounded-2xl border border-slate-200 p-5">
                <h3 className="font-700 text-navy-900 text-sm mb-4 flex items-center gap-2"><GitBranch size={15} className="text-primary-600" />Brackets par discipline</h3>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {DISCIPLINES.map(d => {
                    const discSessions = sessions.filter(s => s.discipline === d.value);
                    return (
                      <div key={d.value} className={`rounded-xl border p-4 ${d.bg} ${d.border}`}>
                        <div className="flex items-center gap-2 mb-3">
                          <span className={d.color}>{d.icon}</span>
                          <span className={`font-700 text-sm ${d.color}`}>{d.label}</span>
                        </div>
                        <p className="text-2xl font-700 text-navy-900">{discSessions.length}</p>
                        <p className="text-xs text-slate-500 mt-1">bracket{discSessions.length !== 1 ? 's' : ''}</p>
                        <div className="mt-3 space-y-1">
                          {(Object.keys(STATUS_CONFIG) as BracketStatus[]).map(st => {
                            const count = discSessions.filter(s => s.status === st).length;
                            if (count === 0) return null;
                            return (
                              <div key={st} className="flex items-center justify-between">
                                <span className={`text-xs font-600 ${STATUS_CONFIG[st].color}`}>{STATUS_CONFIG[st].label}</span>
                                <span className="text-xs font-700 text-navy-700">{count}</span>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Tatami overview */}
              <div className="bg-white rounded-2xl border border-slate-200 p-5">
                <h3 className="font-700 text-navy-900 text-sm mb-4 flex items-center gap-2"><MapPin size={15} className="text-primary-600" />État des tatamis</h3>
                {tatamis.length === 0 ? (
                  <p className="text-sm text-slate-400 text-center py-4">Aucun tatami configuré</p>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    {(Object.keys(TATAMI_STATUS_CONFIG) as TatamiStatus[]).map(st => {
                      const count = tatamis.filter(t => t.status === st).length;
                      const cfg = TATAMI_STATUS_CONFIG[st];
                      return (
                        <div key={st} className={`rounded-xl border p-4 ${cfg.bg}`}>
                          <div className="flex items-center gap-2 mb-2">
                            <span className={`w-2 h-2 rounded-full ${cfg.dot}`} />
                            <span className={`text-xs font-600 ${cfg.color}`}>{cfg.label}</span>
                          </div>
                          <p className="text-2xl font-700 text-navy-900">{count}</p>
                          <p className="text-xs text-slate-500">tatami{count !== 1 ? 's' : ''}</p>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Athletes seeded */}
              <div className="bg-white rounded-2xl border border-slate-200 p-5">
                <h3 className="font-700 text-navy-900 text-sm mb-4 flex items-center gap-2"><Users size={15} className="text-primary-600" />Athlètes seedés</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {sessions.map(s => {
                    const disc = getDisciplineConfig(s.discipline);
                    const stCfg = STATUS_CONFIG[s.status];
                    return (
                      <div key={s.id} className="flex items-center gap-3 p-3 rounded-xl border border-slate-200 bg-slate-50">
                        <div className={`w-8 h-8 rounded-lg ${disc.bg} flex items-center justify-center shrink-0`}>
                          <span className={disc.color}>{disc.icon}</span>
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-xs font-700 text-navy-800 truncate">{s.category_name}</p>
                          <p className="text-xs text-slate-500">{s.total_athletes} athlètes · {s.total_matchups} matchups</p>
                        </div>
                        <span className={`flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-600 border ${stCfg.bg} ${stCfg.color} ${stCfg.border}`}>
                          {stCfg.icon}
                        </span>
                      </div>
                    );
                  })}
                  {sessions.length === 0 && <p className="text-sm text-slate-400 col-span-3 text-center py-4">Aucun bracket créé</p>}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </>
  );
}
