'use client';
import React, { useState, useEffect, useCallback, useMemo } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useStaffGuard } from '@/hooks/useStaffGuard';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { Trophy, Medal, Search, RefreshCw, Loader2, ChevronDown, ChevronUp, Save, Send, CheckCircle2, AlertCircle, Clock, Star, Swords, Zap, Crown, Users, BarChart2, Plus, Shield, Check, X } from 'lucide-react';

export const dynamic = 'force-dynamic';

// ─── Types ────────────────────────────────────────────────────────────────────

type Discipline = 'Kyorugi' | 'Poomsae' | 'Casse' | 'all';
type MedalType = 'gold' | 'silver' | 'bronze' | null;
type PublishStatus = 'draft' | 'published';

interface Competition {
  id: string;
  name: string;
  date_start: string;
  city?: string;
  status: string;
  comp_type?: string;
}

interface ResultEntry {
  id?: string;
  competition_id: string;
  category_name: string;
  event_type: string;
  athlete_name: string;
  athlete_club: string;
  final_rank: number | null;
  medal: MedalType;
  total_score: number | null;
  notes: string;
  publish_status: PublishStatus;
  recorded_by?: string | null;
  recorded_at?: string | null;
}

interface CategoryGroup {
  key: string;
  category_name: string;
  event_type: string;
  entries: ResultEntry[];
  isExpanded: boolean;
  isSaving: boolean;
  isPublished: boolean;
}

// ─── Config ───────────────────────────────────────────────────────────────────

const DISCIPLINE_CONFIG: Record<string, { label: string; color: string; bg: string; border: string; icon: React.ReactNode }> = {
  Kyorugi: { label: 'Kyorugi', color: 'text-red-700',    bg: 'bg-red-50',    border: 'border-red-200',    icon: <Swords size={13} /> },
  kyorugi: { label: 'Kyorugi', color: 'text-red-700',    bg: 'bg-red-50',    border: 'border-red-200',    icon: <Swords size={13} /> },
  Poomsae: { label: 'Poomsae', color: 'text-violet-700', bg: 'bg-violet-50', border: 'border-violet-200', icon: <Star size={13} /> },
  poomsae: { label: 'Poomsae', color: 'text-violet-700', bg: 'bg-violet-50', border: 'border-violet-200', icon: <Star size={13} /> },
  Casse:   { label: 'Casse',   color: 'text-orange-700', bg: 'bg-orange-50', border: 'border-orange-200', icon: <Zap size={13} /> },
  casse:   { label: 'Casse',   color: 'text-orange-700', bg: 'bg-orange-50', border: 'border-orange-200', icon: <Zap size={13} /> },
};

const MEDAL_CONFIG: Record<string, { icon: string; label: string; bg: string; border: string; text: string }> = {
  gold:   { icon: '🥇', label: 'Or',     bg: 'bg-yellow-50', border: 'border-yellow-300', text: 'text-yellow-700' },
  silver: { icon: '🥈', label: 'Argent', bg: 'bg-slate-50',  border: 'border-slate-300',  text: 'text-slate-600' },
  bronze: { icon: '🥉', label: 'Bronze', bg: 'bg-orange-50', border: 'border-orange-300', text: 'text-orange-700' },
};

const RANK_MEDAL_MAP: Record<number, MedalType> = { 1: 'gold', 2: 'silver', 3: 'bronze' };

function RankBadge({ rank }: { rank: number | null }) {
  if (!rank) return <span className="text-slate-400 text-sm">—</span>;
  if (rank === 1) return <span className="text-lg">🥇</span>;
  if (rank === 2) return <span className="text-lg">🥈</span>;
  if (rank === 3) return <span className="text-lg">🥉</span>;
  return <span className="inline-flex items-center justify-center w-7 h-7 rounded-full bg-slate-100 text-slate-600 text-xs font-bold border border-slate-200">{rank}</span>;
}

// ─── Main Component ───────────────────────────────────────────────────────────

export default function StaffResultsRecorderPage() {
  const { user } = useAuth();
  const { isAuthorized, isLoading: guardLoading } = useStaffGuard(['federation', 'ligue', 'staff', 'club'] as any);
  const { toasts, addToast, removeToast } = useToast();
  const supabase = createClient();

  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [selectedCompId, setSelectedCompId] = useState<string>('');
  const [selectedComp, setSelectedComp] = useState<Competition | null>(null);
  const [workflowPhase, setWorkflowPhase] = useState<string | null>(null);
  const [disciplineFilter, setDisciplineFilter] = useState<Discipline>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [loadingComps, setLoadingComps] = useState(true);

  // Category groups with their result entries
  const [categoryGroups, setCategoryGroups] = useState<CategoryGroup[]>([]);

  // New entry form state
  const [showAddForm, setShowAddForm] = useState(false);
  const [addingToCategory, setAddingToCategory] = useState<string | null>(null);
  const [newEntry, setNewEntry] = useState<Partial<ResultEntry>>({
    athlete_name: '', athlete_club: '', final_rank: null, total_score: null, notes: '', event_type: 'Kyorugi'
  });
  const [newCategoryName, setNewCategoryName] = useState('');

  // Stats
  const totalEntries = useMemo(() => categoryGroups.reduce((s, g) => s + g.entries.length, 0), [categoryGroups]);
  const publishedCategories = useMemo(
    () => workflowPhase === 'published' ? categoryGroups.filter(g => g.isPublished).length : 0,
    [categoryGroups, workflowPhase]
  );
  const draftCategories = useMemo(() => categoryGroups.length - publishedCategories, [categoryGroups.length, publishedCategories]);
  const totalMedals = useMemo(() => categoryGroups.reduce((s, g) => s + g.entries.filter(e => e.medal).length, 0), [categoryGroups]);

  // ─── Load competitions ────────────────────────────────────────────────────

  const loadCompetitions = useCallback(async () => {
    setLoadingComps(true);
    try {
      const { data, error } = await supabase
        .from('competitions')
        .select('id, name, date_start, city, status, comp_type')
        .order('date_start', { ascending: false })
        .limit(50);
      if (error) throw error;
      setCompetitions(data || []);
    } catch (err: any) {
      addToast('Erreur chargement compétitions: ' + err.message, 'error');
    } finally {
      setLoadingComps(false);
    }
  }, [supabase]);

  useEffect(() => { loadCompetitions(); }, [loadCompetitions]);

  // ─── Load results for selected competition ────────────────────────────────

  const loadResults = useCallback(async (compId: string) => {
    if (!compId) return;
    setLoading(true);
    setWorkflowPhase(null);
    try {
      const { data: workflowState, error: workflowError } = await supabase
        .from('competition_workflow_states')
        .select('phase')
        .eq('competition_id', compId)
        .maybeSingle();
      if (workflowError) {
        addToast(`Impossible de vérifier la phase officielle; la publication reste verrouillée : ${workflowError.message}`, 'error');
      } else {
        setWorkflowPhase(workflowState?.phase ?? null);
      }
      const officiallyPublished = !workflowError && workflowState?.phase === 'published';

      const { data, error } = await supabase
        .from('competition_final_results')
        .select('*')
        .eq('competition_id', compId)
        .order('category_name')
        .order('final_rank');
      if (error) throw error;

      // Group by category
      const grouped: Record<string, ResultEntry[]> = {};
      (data || []).forEach((row: any) => {
        const key = `${row.event_type}__${row.category_name}`;
        if (!grouped[key]) grouped[key] = [];
        grouped[key].push({
          id: row.id,
          competition_id: row.competition_id,
          category_name: row.category_name,
          event_type: row.event_type,
          athlete_name: row.athlete_name,
          athlete_club: row.athlete_club,
          final_rank: row.final_rank,
          medal: row.medal,
          total_score: row.total_score,
          notes: row.notes || '',
          publish_status: row.publish_status || 'draft',
          recorded_by: row.recorded_by,
          recorded_at: row.recorded_at,
        });
      });

      const groups: CategoryGroup[] = Object.entries(grouped).map(([key, entries]) => ({
        key,
        category_name: entries[0].category_name,
        event_type: entries[0].event_type,
        entries: entries.sort((a, b) => (a.final_rank ?? 99) - (b.final_rank ?? 99)),
        isExpanded: true,
        isSaving: false,
        isPublished: officiallyPublished && entries.every(e => e.publish_status === 'published'),
      }));

      setCategoryGroups(groups.sort((a, b) => a.category_name.localeCompare(b.category_name)));
    } catch (err: any) {
      addToast('Erreur chargement résultats: ' + err.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [supabase, addToast]);

  useEffect(() => {
    if (selectedCompId) {
      const comp = competitions.find(c => c.id === selectedCompId) || null;
      setSelectedComp(comp);
      loadResults(selectedCompId);
    } else {
      setSelectedComp(null);
      setCategoryGroups([]);
    }
  }, [selectedCompId, competitions, loadResults]);

  // ─── Toggle category expand ───────────────────────────────────────────────

  const toggleExpand = (key: string) => {
    setCategoryGroups(prev => prev.map(g => g.key === key ? { ...g, isExpanded: !g.isExpanded } : g));
  };

  // ─── Update entry field ───────────────────────────────────────────────────

  const updateEntry = (groupKey: string, entryIdx: number, field: keyof ResultEntry, value: any) => {
    setCategoryGroups(prev => prev.map(g => {
      if (g.key !== groupKey) return g;
      const entries = [...g.entries];
      const entry = { ...entries[entryIdx], [field]: value };
      // Auto-assign medal based on rank
      if (field === 'final_rank') {
        entry.medal = RANK_MEDAL_MAP[value as number] ?? null;
      }
      entries[entryIdx] = entry;
      return { ...g, entries };
    }));
  };

  // ─── Save category results ────────────────────────────────────────────────

  const saveCategory = async (groupKey: string) => {
    const group = categoryGroups.find(g => g.key === groupKey);
    if (!group) return;

    setCategoryGroups(prev => prev.map(g => g.key === groupKey ? { ...g, isSaving: true } : g));
    try {
      for (const entry of group.entries) {
        const payload = {
          competition_id: selectedCompId,
          category_name: entry.category_name,
          event_type: entry.event_type,
          athlete_name: entry.athlete_name,
          athlete_club: entry.athlete_club,
          final_rank: entry.final_rank,
          medal: entry.medal,
          total_score: entry.total_score,
          notes: entry.notes,
          publish_status: entry.publish_status,
          recorded_by: user?.id ?? null,
          recorded_at: new Date().toISOString(),
        };

        if (entry.id) {
          const { error } = await supabase
            .from('competition_final_results')
            .update(payload)
            .eq('id', entry.id);
          if (error) throw error;
        } else {
          const { data, error } = await supabase
            .from('competition_final_results')
            .insert(payload)
            .select('id')
            .single();
          if (error) throw error;
          // Update local id
          setCategoryGroups(prev => prev.map(g => {
            if (g.key !== groupKey) return g;
            const entries = g.entries.map(e =>
              e.athlete_name === entry.athlete_name && !e.id ? { ...e, id: data.id } : e
            );
            return { ...g, entries };
          }));
        }
      }
      addToast(`Catégorie "${group.category_name}" sauvegardée ✓`, 'success');
    } catch (err: any) {
      addToast('Erreur sauvegarde: ' + err.message, 'error');
    } finally {
      setCategoryGroups(prev => prev.map(g => g.key === groupKey ? { ...g, isSaving: false } : g));
    }
  };

  // ─── Publish category ─────────────────────────────────────────────────────

  const publishCategory = async (groupKey: string) => {
    if (workflowPhase !== 'published') {
      addToast('La publication de catégorie attend la transition officielle vers « Publié ».', 'error');
      return;
    }
    const group = categoryGroups.find(g => g.key === groupKey);
    if (!group) return;

    setCategoryGroups(prev => prev.map(g => g.key === groupKey ? { ...g, isSaving: true } : g));
    try {
      // Update all entries to published
      const ids = group.entries.filter(e => e.id).map(e => e.id as string);
      if (ids.length > 0) {
        const { error } = await supabase
          .from('competition_final_results')
          .update({ publish_status: 'published', recorded_by: user?.id ?? null })
          .in('id', ids);
        if (error) throw error;
      }

      setCategoryGroups(prev => prev.map(g => {
        if (g.key !== groupKey) return g;
        return {
          ...g,
          isPublished: true,
          entries: g.entries.map(e => ({ ...e, publish_status: 'published' as PublishStatus })),
        };
      }));
      addToast(`Résultats "${group.category_name}" publiés aux athlètes & coaches ✓`, 'success');
    } catch (err: any) {
      addToast('Erreur publication: ' + err.message, 'error');
    } finally {
      setCategoryGroups(prev => prev.map(g => g.key === groupKey ? { ...g, isSaving: false } : g));
    }
  };

  // ─── Add new entry to category ────────────────────────────────────────────

  const addEntryToCategory = (groupKey: string) => {
    setAddingToCategory(groupKey);
    setNewEntry({ athlete_name: '', athlete_club: '', final_rank: null, total_score: null, notes: '' });
  };

  const confirmAddEntry = (groupKey: string) => {
    if (!newEntry.athlete_name?.trim()) return;
    const group = categoryGroups.find(g => g.key === groupKey);
    if (!group) return;

    const entry: ResultEntry = {
      competition_id: selectedCompId,
      category_name: group.category_name,
      event_type: group.event_type,
      athlete_name: newEntry.athlete_name || '',
      athlete_club: newEntry.athlete_club || '',
      final_rank: newEntry.final_rank ?? null,
      medal: newEntry.final_rank ? (RANK_MEDAL_MAP[newEntry.final_rank] ?? null) : null,
      total_score: newEntry.total_score ?? null,
      notes: newEntry.notes || '',
      publish_status: 'draft',
    };

    setCategoryGroups(prev => prev.map(g =>
      g.key === groupKey ? { ...g, entries: [...g.entries, entry].sort((a, b) => (a.final_rank ?? 99) - (b.final_rank ?? 99)) } : g
    ));
    setAddingToCategory(null);
    setNewEntry({ athlete_name: '', athlete_club: '', final_rank: null, total_score: null, notes: '' });
  };

  // ─── Add new category ─────────────────────────────────────────────────────

  const addNewCategory = () => {
    if (!newCategoryName.trim() || !newEntry.event_type) return;
    const key = `${newEntry.event_type}__${newCategoryName.trim()}`;
    if (categoryGroups.find(g => g.key === key)) {
      addToast('Cette catégorie existe déjà', 'error');
      return;
    }
    const group: CategoryGroup = {
      key,
      category_name: newCategoryName.trim(),
      event_type: newEntry.event_type as string,
      entries: [],
      isExpanded: true,
      isSaving: false,
      isPublished: false,
    };
    setCategoryGroups(prev => [...prev, group]);
    setShowAddForm(false);
    setNewCategoryName('');
    setNewEntry({ athlete_name: '', athlete_club: '', final_rank: null, total_score: null, notes: '', event_type: 'Kyorugi' });
  };

  // ─── Remove entry ─────────────────────────────────────────────────────────

  const removeEntry = async (groupKey: string, entryIdx: number) => {
    const group = categoryGroups.find(g => g.key === groupKey);
    if (!group) return;
    const entry = group.entries[entryIdx];

    if (entry.id) {
      const { error } = await supabase.from('competition_final_results').delete().eq('id', entry.id);
      if (error) { addToast('Erreur suppression: ' + error.message, 'error'); return; }
    }

    setCategoryGroups(prev => prev.map(g => {
      if (g.key !== groupKey) return g;
      const entries = g.entries.filter((_, i) => i !== entryIdx);
      return { ...g, entries };
    }));
  };

  // ─── Filtered groups ──────────────────────────────────────────────────────

  const filteredGroups = useMemo(() => {
    return categoryGroups.filter(g => {
      const matchDiscipline = disciplineFilter === 'all' || g.event_type.toLowerCase() === disciplineFilter.toLowerCase();
      const matchSearch = !searchQuery || g.category_name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        g.entries.some(e => e.athlete_name.toLowerCase().includes(searchQuery.toLowerCase()) || e.athlete_club.toLowerCase().includes(searchQuery.toLowerCase()));
      return matchDiscipline && matchSearch;
    });
  }, [categoryGroups, disciplineFilter, searchQuery]);

  // ─── Guard ────────────────────────────────────────────────────────────────

  if (guardLoading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <Loader2 className="animate-spin text-orange-500" size={32} />
      </div>
    );
  }

  if (!isAuthorized) {
    return (
      <div className="min-h-screen bg-slate-50">
        <TopBar />
        <div className="flex items-center justify-center h-[80vh]">
          <div className="text-center">
            <Shield size={48} className="text-slate-300 mx-auto mb-3" />
            <p className="text-slate-500 font-medium">Accès réservé au personnel fédéral</p>
          </div>
        </div>
      </div>
    );
  }

  // ─── Render ───────────────────────────────────────────────────────────────

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6">

        {/* ── Header ── */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <div className="w-8 h-8 rounded-lg bg-orange-100 flex items-center justify-center">
                <Trophy size={16} className="text-orange-600" />
              </div>
              <h1 className="text-xl font-bold text-slate-800">Enregistrement Résultats — Staff</h1>
            </div>
             <p className="text-sm text-slate-500">Saisie des résultats et publication par catégorie après la transition officielle</p>
          </div>
          <button
            onClick={() => { if (selectedCompId) loadResults(selectedCompId); }}
            disabled={!selectedCompId || loading}
            className="flex items-center gap-2 px-3 py-2 text-sm text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-40 transition-colors"
          >
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
            Actualiser
          </button>
        </div>

        {selectedComp && workflowPhase !== 'published' && (
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 p-4 bg-amber-50 border border-amber-200 rounded-xl">
            <p className="text-sm text-amber-800">
              Les résultats restent en brouillon pour les athlètes jusqu’à la publication officielle.
            </p>
            <a
              href={`/results-publication-gate?competition_id=${encodeURIComponent(selectedComp.id)}`}
              className="inline-flex items-center gap-2 text-sm font-semibold text-amber-900 hover:underline"
            >
              Ouvrir la porte officielle <Send size={14} />
            </a>
          </div>
        )}

        {/* ── Competition selector ── */}
        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
          <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-2">
            Sélectionner une compétition
          </label>
          {loadingComps ? (
            <div className="flex items-center gap-2 text-slate-400 text-sm py-2">
              <Loader2 size={14} className="animate-spin" /> Chargement...
            </div>
          ) : (
            <select
              value={selectedCompId}
              onChange={e => setSelectedCompId(e.target.value)}
              className="w-full border border-slate-200 rounded-lg px-3 py-2.5 text-sm text-slate-700 bg-white focus:outline-none focus:ring-2 focus:ring-orange-400 focus:border-transparent"
            >
              <option value="">— Choisir une compétition —</option>
              {competitions.map(c => (
                <option key={c.id} value={c.id}>
                  {c.name} {c.date_start ? `(${new Date(c.date_start).toLocaleDateString('fr-FR')})` : ''} {c.city ? `— ${c.city}` : ''}
                </option>
              ))}
            </select>
          )}
        </div>

        {/* ── KPI row ── */}
        {selectedComp && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {[
              { label: 'Athlètes enregistrés', value: totalEntries, icon: <Users size={16} className="text-blue-500" />, bg: 'bg-blue-50', border: 'border-blue-100' },
              { label: 'Catégories', value: categoryGroups.length, icon: <BarChart2 size={16} className="text-violet-500" />, bg: 'bg-violet-50', border: 'border-violet-100' },
              { label: 'Médailles attribuées', value: totalMedals, icon: <Medal size={16} className="text-yellow-500" />, bg: 'bg-yellow-50', border: 'border-yellow-100' },
              { label: 'Publiées', value: publishedCategories, icon: <Send size={16} className="text-green-500" />, bg: 'bg-green-50', border: 'border-green-100' },
            ].map(kpi => (
              <div key={kpi.label} className={`${kpi.bg} border ${kpi.border} rounded-xl p-3 flex items-center gap-3`}>
                <div className="shrink-0">{kpi.icon}</div>
                <div>
                  <p className="text-xl font-bold text-slate-800">{kpi.value}</p>
                  <p className="text-xs text-slate-500 leading-tight">{kpi.label}</p>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* ── Filters + Add category ── */}
        {selectedComp && (
          <div className="flex flex-col sm:flex-row gap-3 items-start sm:items-center">
            <div className="relative flex-1 max-w-xs">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                placeholder="Rechercher catégorie ou athlète..."
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                className="w-full pl-8 pr-3 py-2 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-orange-400"
              />
            </div>
            <div className="flex gap-2 flex-wrap">
              {(['all', 'Kyorugi', 'Poomsae', 'Casse'] as const).map(d => (
                <button
                  key={d}
                  onClick={() => setDisciplineFilter(d)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors ${
                    disciplineFilter === d
                      ? 'bg-orange-500 text-white border-orange-500' :'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {d === 'all' ? 'Toutes' : d === 'Casse' ? 'Casse' : d}
                </button>
              ))}
            </div>
            <button
              onClick={() => setShowAddForm(true)}
              className="flex items-center gap-2 px-3 py-2 text-sm font-medium text-white bg-orange-500 hover:bg-orange-600 rounded-lg transition-colors ml-auto"
            >
              <Plus size={14} />
              Nouvelle catégorie
            </button>
          </div>
        )}

        {/* ── Add category form ── */}
        {showAddForm && (
          <div className="bg-white rounded-xl border border-orange-200 p-4 shadow-sm">
            <h3 className="text-sm font-semibold text-slate-700 mb-3 flex items-center gap-2">
              <Plus size={14} className="text-orange-500" />
              Ajouter une nouvelle catégorie
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs text-slate-500 mb-1">Discipline *</label>
                <select
                  value={newEntry.event_type || 'Kyorugi'}
                  onChange={e => setNewEntry(p => ({ ...p, event_type: e.target.value }))}
                  className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-orange-400"
                >
                  <option value="Kyorugi">Kyorugi</option>
                  <option value="Poomsae">Poomsae</option>
                  <option value="Casse">Casse</option>
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs text-slate-500 mb-1">Nom de la catégorie *</label>
                <input
                  type="text"
                  placeholder="ex: -58kg Hommes Senior, Poomsae Individuel Ceinture Noire..."
                  value={newCategoryName}
                  onChange={e => setNewCategoryName(e.target.value)}
                  className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-orange-400"
                />
              </div>
            </div>
            <div className="flex gap-2 mt-3">
              <button
                onClick={addNewCategory}
                disabled={!newCategoryName.trim()}
                className="flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-orange-500 hover:bg-orange-600 disabled:opacity-40 rounded-lg transition-colors"
              >
                <Check size={14} /> Créer
              </button>
              <button
                onClick={() => { setShowAddForm(false); setNewCategoryName(''); }}
                className="flex items-center gap-2 px-4 py-2 text-sm text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
              >
                <X size={14} /> Annuler
              </button>
            </div>
          </div>
        )}

        {/* ── Loading state ── */}
        {loading && (
          <div className="flex items-center justify-center py-16">
            <Loader2 className="animate-spin text-orange-500" size={28} />
            <span className="ml-3 text-slate-500 text-sm">Chargement des résultats...</span>
          </div>
        )}

        {/* ── Empty state ── */}
        {!loading && selectedComp && filteredGroups.length === 0 && (
          <div className="bg-white rounded-xl border border-slate-200 p-12 text-center">
            <Trophy size={40} className="text-slate-200 mx-auto mb-3" />
            <p className="text-slate-500 font-medium">Aucun résultat enregistré</p>
            <p className="text-slate-400 text-sm mt-1">Créez une catégorie pour commencer la saisie</p>
          </div>
        )}

        {/* ── No competition selected ── */}
        {!selectedComp && !loadingComps && (
          <div className="bg-white rounded-xl border border-slate-200 p-12 text-center">
            <Trophy size={40} className="text-slate-200 mx-auto mb-3" />
            <p className="text-slate-500 font-medium">Sélectionnez une compétition</p>
            <p className="text-slate-400 text-sm mt-1">Choisissez une compétition pour enregistrer les résultats</p>
          </div>
        )}

        {/* ── Category groups ── */}
        {!loading && filteredGroups.map(group => {
          const discConf = DISCIPLINE_CONFIG[group.event_type] || DISCIPLINE_CONFIG['Kyorugi'];
          return (
            <div key={group.key} className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
              {/* Category header */}
              <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100 bg-slate-50">
                <div className="flex items-center gap-3 min-w-0">
                  <button onClick={() => toggleExpand(group.key)} className="text-slate-400 hover:text-slate-600 transition-colors shrink-0">
                    {group.isExpanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                  </button>
                  <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-xs font-medium border ${discConf.bg} ${discConf.color} ${discConf.border}`}>
                    {discConf.icon}
                    {discConf.label}
                  </span>
                  <span className="font-semibold text-slate-800 text-sm truncate">{group.category_name}</span>
                  <span className="text-xs text-slate-400 shrink-0">{group.entries.length} athlète{group.entries.length !== 1 ? 's' : ''}</span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {group.isPublished ? (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-green-100 text-green-700 border border-green-200">
                      <CheckCircle2 size={11} /> Publié
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-amber-100 text-amber-700 border border-amber-200">
                      <Clock size={11} /> Brouillon
                    </span>
                  )}
                  <button
                    onClick={() => saveCategory(group.key)}
                    disabled={group.isSaving}
                    className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-500 hover:bg-blue-600 disabled:opacity-50 rounded-lg transition-colors"
                  >
                    {group.isSaving ? <Loader2 size={11} className="animate-spin" /> : <Save size={11} />}
                    Sauvegarder
                  </button>
                  {!group.isPublished && (
                    <button
                      onClick={() => publishCategory(group.key)}
                      disabled={group.isSaving || group.entries.length === 0 || workflowPhase !== 'published'}
                      title={workflowPhase !== 'published' ? 'La phase officielle « Publié » est requise' : undefined}
                      className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-green-500 hover:bg-green-600 disabled:opacity-50 rounded-lg transition-colors"
                    >
                      {group.isSaving ? <Loader2 size={11} className="animate-spin" /> : <Send size={11} />}
                      Publier
                    </button>
                  )}
                </div>
              </div>

              {/* Entries table */}
              {group.isExpanded && (
                <div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b border-slate-100">
                          <th className="text-left px-4 py-2.5 text-xs font-semibold text-slate-500 uppercase tracking-wide w-16">Rang</th>
                          <th className="text-left px-4 py-2.5 text-xs font-semibold text-slate-500 uppercase tracking-wide">Athlète</th>
                          <th className="text-left px-4 py-2.5 text-xs font-semibold text-slate-500 uppercase tracking-wide">Club</th>
                          <th className="text-left px-4 py-2.5 text-xs font-semibold text-slate-500 uppercase tracking-wide w-28">Score total</th>
                          <th className="text-left px-4 py-2.5 text-xs font-semibold text-slate-500 uppercase tracking-wide w-28">Médaille</th>
                          <th className="text-left px-4 py-2.5 text-xs font-semibold text-slate-500 uppercase tracking-wide">Notes</th>
                          <th className="w-10 px-2"></th>
                        </tr>
                      </thead>
                      <tbody>
                        {group.entries.map((entry, idx) => (
                          <tr key={idx} className="border-b border-slate-50 hover:bg-slate-50/50 transition-colors">
                            {/* Rank */}
                            <td className="px-4 py-2.5">
                              <div className="flex items-center gap-2">
                                <input
                                  type="number"
                                  min={1}
                                  value={entry.final_rank ?? ''}
                                  onChange={e => updateEntry(group.key, idx, 'final_rank', e.target.value ? parseInt(e.target.value) : null)}
                                  disabled={group.isPublished}
                                  className="w-14 border border-slate-200 rounded-md px-2 py-1 text-sm text-center focus:outline-none focus:ring-2 focus:ring-orange-400 disabled:bg-slate-50 disabled:text-slate-400"
                                />
                                <RankBadge rank={entry.final_rank} />
                              </div>
                            </td>
                            {/* Athlete name */}
                            <td className="px-4 py-2.5">
                              <input
                                type="text"
                                value={entry.athlete_name}
                                onChange={e => updateEntry(group.key, idx, 'athlete_name', e.target.value)}
                                disabled={group.isPublished}
                                className="w-full border border-slate-200 rounded-md px-2 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-orange-400 disabled:bg-slate-50 disabled:text-slate-400"
                                placeholder="Nom de l'athlète"
                              />
                            </td>
                            {/* Club */}
                            <td className="px-4 py-2.5">
                              <input
                                type="text"
                                value={entry.athlete_club}
                                onChange={e => updateEntry(group.key, idx, 'athlete_club', e.target.value)}
                                disabled={group.isPublished}
                                className="w-full border border-slate-200 rounded-md px-2 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-orange-400 disabled:bg-slate-50 disabled:text-slate-400"
                                placeholder="Club"
                              />
                            </td>
                            {/* Score */}
                            <td className="px-4 py-2.5">
                              <input
                                type="number"
                                step="0.01"
                                value={entry.total_score ?? ''}
                                onChange={e => updateEntry(group.key, idx, 'total_score', e.target.value ? parseFloat(e.target.value) : null)}
                                disabled={group.isPublished}
                                className="w-full border border-slate-200 rounded-md px-2 py-1.5 text-sm text-center focus:outline-none focus:ring-2 focus:ring-orange-400 disabled:bg-slate-50 disabled:text-slate-400"
                                placeholder="0.00"
                              />
                            </td>
                            {/* Medal */}
                            <td className="px-4 py-2.5">
                              <select
                                value={entry.medal ?? ''}
                                onChange={e => updateEntry(group.key, idx, 'medal', e.target.value || null)}
                                disabled={group.isPublished}
                                className={`w-full border rounded-md px-2 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-orange-400 disabled:opacity-60 ${
                                  entry.medal ? `${MEDAL_CONFIG[entry.medal].bg} ${MEDAL_CONFIG[entry.medal].text} border-slate-200` : 'bg-white text-slate-500 border-slate-200'
                                }`}
                              >
                                <option value="">— Aucune —</option>
                                <option value="gold">🥇 Or</option>
                                <option value="silver">🥈 Argent</option>
                                <option value="bronze">🥉 Bronze</option>
                              </select>
                            </td>
                            {/* Notes */}
                            <td className="px-4 py-2.5">
                              <input
                                type="text"
                                value={entry.notes}
                                onChange={e => updateEntry(group.key, idx, 'notes', e.target.value)}
                                disabled={group.isPublished}
                                className="w-full border border-slate-200 rounded-md px-2 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-orange-400 disabled:bg-slate-50 disabled:text-slate-400"
                                placeholder="Remarques..."
                              />
                            </td>
                            {/* Remove */}
                            <td className="px-2 py-2.5">
                              {!group.isPublished && (
                                <button
                                  onClick={() => removeEntry(group.key, idx)}
                                  className="p-1 text-slate-300 hover:text-red-500 transition-colors rounded"
                                  title="Supprimer"
                                >
                                  <X size={14} />
                                </button>
                              )}
                            </td>
                          </tr>
                        ))}

                        {/* Inline add entry row */}
                        {addingToCategory === group.key && (
                          <tr className="border-b border-orange-100 bg-orange-50/30">
                            <td className="px-4 py-2.5">
                              <input
                                type="number"
                                min={1}
                                value={newEntry.final_rank ?? ''}
                                onChange={e => setNewEntry(p => ({ ...p, final_rank: e.target.value ? parseInt(e.target.value) : null }))}
                                className="w-14 border border-orange-300 rounded-md px-2 py-1 text-sm text-center focus:outline-none focus:ring-2 focus:ring-orange-400"
                                placeholder="#"
                                autoFocus
                              />
                            </td>
                            <td className="px-4 py-2.5">
                              <input
                                type="text"
                                value={newEntry.athlete_name || ''}
                                onChange={e => setNewEntry(p => ({ ...p, athlete_name: e.target.value }))}
                                className="w-full border border-orange-300 rounded-md px-2 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-orange-400"
                                placeholder="Nom de l'athlète *"
                              />
                            </td>
                            <td className="px-4 py-2.5">
                              <input
                                type="text"
                                value={newEntry.athlete_club || ''}
                                onChange={e => setNewEntry(p => ({ ...p, athlete_club: e.target.value }))}
                                className="w-full border border-orange-300 rounded-md px-2 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-orange-400"
                                placeholder="Club"
                              />
                            </td>
                            <td className="px-4 py-2.5">
                              <input
                                type="number"
                                step="0.01"
                                value={newEntry.total_score ?? ''}
                                onChange={e => setNewEntry(p => ({ ...p, total_score: e.target.value ? parseFloat(e.target.value) : null }))}
                                className="w-full border border-orange-300 rounded-md px-2 py-1.5 text-sm text-center focus:outline-none focus:ring-2 focus:ring-orange-400"
                                placeholder="0.00"
                              />
                            </td>
                            <td className="px-4 py-2.5 text-slate-400 text-xs">Auto</td>
                            <td className="px-4 py-2.5">
                              <input
                                type="text"
                                value={newEntry.notes || ''}
                                onChange={e => setNewEntry(p => ({ ...p, notes: e.target.value }))}
                                className="w-full border border-orange-300 rounded-md px-2 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-orange-400"
                                placeholder="Notes..."
                              />
                            </td>
                            <td className="px-2 py-2.5">
                              <div className="flex gap-1">
                                <button onClick={() => confirmAddEntry(group.key)} className="p-1 text-green-600 hover:text-green-700 transition-colors">
                                  <Check size={14} />
                                </button>
                                <button onClick={() => setAddingToCategory(null)} className="p-1 text-slate-400 hover:text-red-500 transition-colors">
                                  <X size={14} />
                                </button>
                              </div>
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>

                  {/* Add athlete button */}
                  {!group.isPublished && addingToCategory !== group.key && (
                    <div className="px-4 py-2.5 border-t border-slate-100">
                      <button
                        onClick={() => addEntryToCategory(group.key)}
                        className="flex items-center gap-2 text-xs text-orange-600 hover:text-orange-700 font-medium transition-colors"
                      >
                        <Plus size={13} />
                        Ajouter un athlète
                      </button>
                    </div>
                  )}

                  {/* Podium summary */}
                  {group.entries.some(e => e.medal) && (
                    <div className="px-4 py-3 bg-gradient-to-r from-yellow-50/60 to-orange-50/40 border-t border-slate-100">
                      <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-2 flex items-center gap-1.5">
                        <Crown size={11} className="text-yellow-500" />
                        Podium
                      </p>
                      <div className="flex flex-wrap gap-3">
                        {(['gold', 'silver', 'bronze'] as const).map(medal => {
                          const winner = group.entries.find(e => e.medal === medal);
                          if (!winner) return null;
                          const mc = MEDAL_CONFIG[medal];
                          return (
                            <div key={medal} className={`flex items-center gap-2 px-3 py-1.5 rounded-lg border ${mc.bg} ${mc.border}`}>
                              <span className="text-base">{mc.icon}</span>
                              <div>
                                <p className={`text-xs font-semibold ${mc.text}`}>{winner.athlete_name || '—'}</p>
                                <p className="text-xs text-slate-400">{winner.athlete_club || '—'}</p>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}

        {/* ── Publish all summary ── */}
        {selectedComp && categoryGroups.length > 0 && draftCategories > 0 && (
          <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <AlertCircle size={18} className="text-amber-500 shrink-0" />
              <div>
                <p className="text-sm font-semibold text-amber-800">
                  {draftCategories} catégorie{draftCategories > 1 ? 's' : ''} en brouillon
                </p>
                <p className="text-xs text-amber-600">Sauvegardez et publiez chaque catégorie pour rendre les résultats visibles aux athlètes et coaches.</p>
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <Clock size={13} className="text-amber-500" />
              <span className="text-xs text-amber-600 font-medium">Non publié</span>
            </div>
          </div>
        )}

        {selectedComp && categoryGroups.length > 0 && draftCategories === 0 && (
          <div className="bg-green-50 border border-green-200 rounded-xl p-4 flex items-center gap-3">
            <CheckCircle2 size={18} className="text-green-500 shrink-0" />
            <div>
              <p className="text-sm font-semibold text-green-800">Tous les résultats sont publiés</p>
              <p className="text-xs text-green-600">Les athlètes et coaches peuvent consulter les classements officiels.</p>
            </div>
          </div>
        )}

      </div>
    </div>
  );
}
