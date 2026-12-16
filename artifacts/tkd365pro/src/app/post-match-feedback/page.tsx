'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { Star, ChevronDown, RefreshCw, Search, CheckCircle2, Clock, MessageSquare, Swords, Trophy, TrendingUp, TrendingDown, Minus, Send, X, Target, Zap, Shield, Brain, Heart, BarChart2, Plus, Pencil } from 'lucide-react';
import Icon from '../../components/ui/AppIcon';


export const dynamic = 'force-dynamic';

// ─── Types ────────────────────────────────────────────────────────────────────
type MatchOutcome = 'win' | 'loss' | 'draw';
type FeedbackStatus = 'draft' | 'submitted' | 'reviewed';
type PerformanceDimension = 'technique' | 'physical' | 'mental' | 'tactical' | 'attitude';

interface Competition { id: string; name: string; date_start?: string | null; }

interface MatchFeedback {
  id: string;
  competition_id: string | null;
  athlete_id: string | null;
  athlete_name: string | null;
  category_name: string | null;
  match_date: string | null;
  opponent_name: string | null;
  match_outcome: MatchOutcome | null;
  match_rating: number | null;
  performance_reflection: string | null;
  strengths_noted: string | null;
  areas_to_improve: string | null;
  coach_notes: string | null;
  coach_rating: number | null;
  technique_score: number | null;
  physical_score: number | null;
  mental_score: number | null;
  tactical_score: number | null;
  attitude_score: number | null;
  status: FeedbackStatus;
  submitted_at: string | null;
  reviewed_at: string | null;
  created_at: string;
  updated_at: string;
}

interface FeedbackForm {
  competition_id: string;
  athlete_name: string;
  category_name: string;
  match_date: string;
  opponent_name: string;
  match_outcome: MatchOutcome;
  match_rating: number;
  performance_reflection: string;
  strengths_noted: string;
  areas_to_improve: string;
  coach_notes: string;
  coach_rating: number;
  technique_score: number;
  physical_score: number;
  mental_score: number;
  tactical_score: number;
  attitude_score: number;
}

// ─── Config ───────────────────────────────────────────────────────────────────
const outcomeConfig: Record<MatchOutcome, { label: string; color: string; bg: string; icon: React.ElementType }> = {
  win:  { label: 'Victoire',  color: 'text-emerald-700', bg: 'bg-emerald-50 border border-emerald-200', icon: TrendingUp },
  loss: { label: 'Défaite',   color: 'text-red-700',     bg: 'bg-red-50 border border-red-200',         icon: TrendingDown },
  draw: { label: 'Nul',       color: 'text-amber-700',   bg: 'bg-amber-50 border border-amber-200',     icon: Minus },
};

const statusConfig: Record<FeedbackStatus, { label: string; color: string; bg: string; icon: React.ElementType }> = {
  draft:     { label: 'Brouillon',  color: 'text-slate-600',   bg: 'bg-slate-50 border border-slate-200',   icon: Pencil },
  submitted: { label: 'Soumis',     color: 'text-sky-700',     bg: 'bg-sky-50 border border-sky-200',       icon: Send },
  reviewed:  { label: 'Examiné',    color: 'text-violet-700',  bg: 'bg-violet-50 border border-violet-200', icon: CheckCircle2 },
};

const dimensionConfig: Record<PerformanceDimension, { label: string; icon: React.ElementType; color: string }> = {
  technique: { label: 'Technique',   icon: Target,  color: 'text-sky-600' },
  physical:  { label: 'Physique',    icon: Zap,     color: 'text-orange-600' },
  mental:    { label: 'Mental',      icon: Brain,   color: 'text-violet-600' },
  tactical:  { label: 'Tactique',    icon: Shield,  color: 'text-teal-600' },
  attitude:  { label: 'Attitude',    icon: Heart,   color: 'text-rose-600' },
};

const emptyForm = (): FeedbackForm => ({
  competition_id: '',
  athlete_name: '',
  category_name: '',
  match_date: new Date().toISOString().split('T')[0],
  opponent_name: '',
  match_outcome: 'win',
  match_rating: 3,
  performance_reflection: '',
  strengths_noted: '',
  areas_to_improve: '',
  coach_notes: '',
  coach_rating: 3,
  technique_score: 3,
  physical_score: 3,
  mental_score: 3,
  tactical_score: 3,
  attitude_score: 3,
});

// ─── Star Rating Component ────────────────────────────────────────────────────
function StarRating({ value, onChange, max = 5, size = 'md', readOnly = false }: {
  value: number; onChange?: (v: number) => void; max?: number; size?: 'sm' | 'md' | 'lg'; readOnly?: boolean;
}) {
  const [hovered, setHovered] = useState(0);
  const sz = size === 'sm' ? 'w-4 h-4' : size === 'lg' ? 'w-7 h-7' : 'w-5 h-5';
  return (
    <div className="flex gap-0.5">
      {Array.from({ length: max }, (_, i) => i + 1).map(n => (
        <button
          key={n}
          type="button"
          disabled={readOnly}
          onClick={() => onChange?.(n)}
          onMouseEnter={() => !readOnly && setHovered(n)}
          onMouseLeave={() => setHovered(0)}
          className={`${readOnly ? 'cursor-default' : 'cursor-pointer hover:scale-110'} transition-transform`}
        >
          <Star
            className={`${sz} transition-colors ${
              n <= (hovered || value)
                ? 'fill-amber-400 text-amber-400' :'fill-slate-200 text-slate-300'
            }`}
          />
        </button>
      ))}
    </div>
  );
}

// ─── Dimension Slider ─────────────────────────────────────────────────────────
function DimensionSlider({ dim, value, onChange, readOnly = false }: {
  dim: PerformanceDimension; value: number; onChange?: (v: number) => void; readOnly?: boolean;
}) {
  const cfg = dimensionConfig[dim];
  const Icon = cfg.icon;
  const pct = ((value - 1) / 4) * 100;
  const barColor = value >= 4 ? 'bg-emerald-500' : value === 3 ? 'bg-sky-500' : value === 2 ? 'bg-amber-500' : 'bg-red-500';
  return (
    <div className="flex items-center gap-3">
      <div className={`flex items-center gap-1.5 w-28 shrink-0`}>
        <Icon className={`w-4 h-4 ${cfg.color}`} />
        <span className="text-xs font-medium text-slate-600">{cfg.label}</span>
      </div>
      <div className="flex-1 relative">
        <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
          <div className={`h-full ${barColor} rounded-full transition-all`} style={{ width: `${pct}%` }} />
        </div>
        {!readOnly && (
          <input
            type="range" min={1} max={5} step={1} value={value}
            onChange={e => onChange?.(Number(e.target.value))}
            className="absolute inset-0 w-full opacity-0 cursor-pointer h-2"
          />
        )}
      </div>
      <span className={`text-xs font-bold w-4 text-right ${
        value >= 4 ? 'text-emerald-600' : value === 3 ? 'text-sky-600' : value === 2 ? 'text-amber-600' : 'text-red-600'
      }`}>{value}</span>
    </div>
  );
}

// ─── Page ─────────────────────────────────────────────────────────────────────
export default function PostMatchFeedbackPage() {
  const supabase = createClient();
  const { user, profile } = useAuth();
  const { addToast, toasts, removeToast } = useToast();

  const [feedbacks, setFeedbacks] = useState<MatchFeedback[]>([]);
  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<FeedbackStatus | 'all'>('all');
  const [outcomeFilter, setOutcomeFilter] = useState<MatchOutcome | 'all'>('all');
  const [showForm, setShowForm] = useState(false);
  const [selectedFeedback, setSelectedFeedback] = useState<MatchFeedback | null>(null);
  const [activeTab, setActiveTab] = useState<'athlete' | 'coach'>('athlete');
  const [form, setForm] = useState<FeedbackForm>(emptyForm());
  const [editingId, setEditingId] = useState<string | null>(null);

  const isCoach = profile?.role === 'coach' || profile?.role === 'federation' || profile?.role === 'maitre';
  const isAthlete = profile?.role === 'athlete';

  // ─── Fetch ─────────────────────────────────────────────────────────────────
  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const [comps, fbs] = await Promise.all([
        supabase.from('competitions').select('id, name, date_start').order('date_start', { ascending: false }).limit(30),
        supabase.from('post_match_feedback')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(100),
      ]);
      setCompetitions((comps.data ?? []) as Competition[]);
      setFeedbacks((fbs.data ?? []) as MatchFeedback[]);
    } catch {
      // graceful fallback
    } finally {
      setLoading(false);
    }
  }, [supabase]);

  useEffect(() => { fetchData(); }, [fetchData]);

  // ─── Filtered list ─────────────────────────────────────────────────────────
  const filtered = feedbacks.filter(fb => {
    const q = searchQuery.toLowerCase();
    const matchesSearch = !q || (fb.athlete_name || '').toLowerCase().includes(q) ||
      (fb.category_name || '').toLowerCase().includes(q) ||
      (fb.opponent_name || '').toLowerCase().includes(q);
    const matchesStatus = statusFilter === 'all' || fb.status === statusFilter;
    const matchesOutcome = outcomeFilter === 'all' || fb.match_outcome === outcomeFilter;
    return matchesSearch && matchesStatus && matchesOutcome;
  });

  // ─── KPIs ──────────────────────────────────────────────────────────────────
  const kpis = {
    total: feedbacks.length,
    submitted: feedbacks.filter(f => f.status === 'submitted').length,
    reviewed: feedbacks.filter(f => f.status === 'reviewed').length,
    avgRating: feedbacks.length
      ? (feedbacks.reduce((s, f) => s + (f.match_rating || 0), 0) / feedbacks.length).toFixed(1)
      : '—',
    wins: feedbacks.filter(f => f.match_outcome === 'win').length,
  };

  // ─── Save ──────────────────────────────────────────────────────────────────
  const handleSave = async (asDraft = false) => {
    if (!form.athlete_name.trim()) {
      addToast({ type: 'error', message: 'Le nom de l\'athlète est requis.' });
      return;
    }
    setSaving(true);
    try {
      const payload = {
        competition_id: form.competition_id || null,
        athlete_id: user?.id || null,
        athlete_name: form.athlete_name,
        category_name: form.category_name || null,
        match_date: form.match_date || null,
        opponent_name: form.opponent_name || null,
        match_outcome: form.match_outcome,
        match_rating: form.match_rating,
        performance_reflection: form.performance_reflection || null,
        strengths_noted: form.strengths_noted || null,
        areas_to_improve: form.areas_to_improve || null,
        coach_notes: form.coach_notes || null,
        coach_rating: form.coach_rating,
        technique_score: form.technique_score,
        physical_score: form.physical_score,
        mental_score: form.mental_score,
        tactical_score: form.tactical_score,
        attitude_score: form.attitude_score,
        status: asDraft ? 'draft' : 'submitted',
        submitted_at: asDraft ? null : new Date().toISOString(),
      };

      if (editingId) {
        const { error } = await supabase.from('post_match_feedback').update(payload).eq('id', editingId);
        if (error) throw error;
        addToast({ type: 'success', message: 'Feedback mis à jour.' });
      } else {
        const { error } = await supabase.from('post_match_feedback').insert(payload);
        if (error) throw error;
        addToast({ type: 'success', message: asDraft ? 'Brouillon sauvegardé.' : 'Feedback soumis avec succès.' });
      }
      setShowForm(false);
      setEditingId(null);
      setForm(emptyForm());
      fetchData();
    } catch (err: any) {
      addToast({ type: 'error', message: err?.message || 'Erreur lors de la sauvegarde.' });
    } finally {
      setSaving(false);
    }
  };

  const handleMarkReviewed = async (id: string) => {
    const { error } = await supabase.from('post_match_feedback')
      .update({ status: 'reviewed', reviewed_at: new Date().toISOString() })
      .eq('id', id);
    if (error) { addToast({ type: 'error', message: 'Erreur lors de la mise à jour.' }); return; }
    addToast({ type: 'success', message: 'Feedback marqué comme examiné.' });
    fetchData();
    if (selectedFeedback?.id === id) setSelectedFeedback(prev => prev ? { ...prev, status: 'reviewed' } : null);
  };

  const handleEdit = (fb: MatchFeedback) => {
    setForm({
      competition_id: fb.competition_id || '',
      athlete_name: fb.athlete_name || '',
      category_name: fb.category_name || '',
      match_date: fb.match_date || new Date().toISOString().split('T')[0],
      opponent_name: fb.opponent_name || '',
      match_outcome: fb.match_outcome || 'win',
      match_rating: fb.match_rating || 3,
      performance_reflection: fb.performance_reflection || '',
      strengths_noted: fb.strengths_noted || '',
      areas_to_improve: fb.areas_to_improve || '',
      coach_notes: fb.coach_notes || '',
      coach_rating: fb.coach_rating || 3,
      technique_score: fb.technique_score || 3,
      physical_score: fb.physical_score || 3,
      mental_score: fb.mental_score || 3,
      tactical_score: fb.tactical_score || 3,
      attitude_score: fb.attitude_score || 3,
    });
    setEditingId(fb.id);
    setShowForm(true);
    setSelectedFeedback(null);
  };

  const avgDimension = (dim: PerformanceDimension) => {
    const vals = feedbacks.map(f => f[`${dim}_score` as keyof MatchFeedback] as number).filter(Boolean);
    return vals.length ? (vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(1) : '—';
  };

  return (
    <div className="min-h-screen bg-slate-50 font-['DM_Sans',sans-serif]">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8">
        {/* ── Header ── */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-8">
          <div>
            <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
              <MessageSquare className="w-6 h-6 text-violet-600" />
              Feedback Post-Match
            </h1>
            <p className="text-sm text-slate-500 mt-1">Notation du match, réflexion sur la performance et notes du coach</p>
          </div>
          <div className="flex items-center gap-2">
            <button onClick={fetchData} className="p-2 rounded-lg border border-slate-200 bg-white text-slate-500 hover:text-slate-700 hover:border-slate-300 transition-colors">
              <RefreshCw className="w-4 h-4" />
            </button>
            <button
              onClick={() => { setForm(emptyForm()); setEditingId(null); setShowForm(true); }}
              className="flex items-center gap-2 px-4 py-2 bg-violet-600 text-white rounded-lg text-sm font-medium hover:bg-violet-700 transition-colors shadow-sm"
            >
              <Plus className="w-4 h-4" />
              Nouveau Feedback
            </button>
          </div>
        </div>

        {/* ── KPI Strip ── */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 mb-8">
          {[
            { label: 'Total', value: kpis.total, icon: BarChart2, color: 'text-slate-700', bg: 'bg-white' },
            { label: 'Soumis', value: kpis.submitted, icon: Send, color: 'text-sky-700', bg: 'bg-sky-50' },
            { label: 'Examinés', value: kpis.reviewed, icon: CheckCircle2, color: 'text-violet-700', bg: 'bg-violet-50' },
            { label: 'Note Moy.', value: kpis.avgRating, icon: Star, color: 'text-amber-700', bg: 'bg-amber-50' },
            { label: 'Victoires', value: kpis.wins, icon: Trophy, color: 'text-emerald-700', bg: 'bg-emerald-50' },
          ].map(k => {
            const Icon = k.icon;
            return (
              <div key={k.label} className={`${k.bg} rounded-xl border border-slate-200 p-4 flex items-center gap-3`}>
                <Icon className={`w-5 h-5 ${k.color} shrink-0`} />
                <div>
                  <p className="text-xs text-slate-500">{k.label}</p>
                  <p className={`text-xl font-bold ${k.color}`}>{k.value}</p>
                </div>
              </div>
            );
          })}
        </div>

        {/* ── Performance Radar Summary ── */}
        {feedbacks.length > 0 && (
          <div className="bg-white rounded-xl border border-slate-200 p-5 mb-6">
            <h2 className="text-sm font-semibold text-slate-700 mb-4 flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-violet-500" />
              Moyennes de Performance
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-5 gap-4">
              {(Object.keys(dimensionConfig) as PerformanceDimension[]).map(dim => {
                const cfg = dimensionConfig[dim];
                const Icon = cfg.icon;
                const avg = avgDimension(dim);
                const numAvg = avg === '—' ? 0 : parseFloat(avg);
                const pct = (numAvg / 5) * 100;
                return (
                  <div key={dim} className="flex flex-col items-center gap-2">
                    <Icon className={`w-5 h-5 ${cfg.color}`} />
                    <span className="text-xs font-medium text-slate-600">{cfg.label}</span>
                    <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                      <div className="h-full bg-violet-500 rounded-full" style={{ width: `${pct}%` }} />
                    </div>
                    <span className="text-sm font-bold text-slate-800">{avg}<span className="text-xs text-slate-400">/5</span></span>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* ── Filters ── */}
        <div className="flex flex-col sm:flex-row gap-3 mb-5">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
            <input
              type="text" placeholder="Rechercher athlète, catégorie, adversaire…"
              value={searchQuery} onChange={e => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-4 py-2.5 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-violet-300"
            />
          </div>
          <div className="relative">
            <select
              value={statusFilter} onChange={e => setStatusFilter(e.target.value as FeedbackStatus | 'all')}
              className="appearance-none pl-3 pr-8 py-2.5 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-violet-300 cursor-pointer"
            >
              <option value="all">Tous les statuts</option>
              {(Object.keys(statusConfig) as FeedbackStatus[]).map(s => (
                <option key={s} value={s}>{statusConfig[s].label}</option>
              ))}
            </select>
            <ChevronDown className="absolute right-2 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
          </div>
          <div className="relative">
            <select
              value={outcomeFilter} onChange={e => setOutcomeFilter(e.target.value as MatchOutcome | 'all')}
              className="appearance-none pl-3 pr-8 py-2.5 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-violet-300 cursor-pointer"
            >
              <option value="all">Tous les résultats</option>
              {(Object.keys(outcomeConfig) as MatchOutcome[]).map(o => (
                <option key={o} value={o}>{outcomeConfig[o].label}</option>
              ))}
            </select>
            <ChevronDown className="absolute right-2 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
          </div>
        </div>

        {/* ── Main Layout ── */}
        <div className="flex gap-5">
          {/* ── Feedback List ── */}
          <div className={`${selectedFeedback ? 'hidden lg:flex lg:flex-col' : 'flex flex-col'} flex-1 gap-3 min-w-0`}>
            {loading ? (
              <div className="flex items-center justify-center py-20 text-slate-400">
                <RefreshCw className="w-5 h-5 animate-spin mr-2" /> Chargement…
              </div>
            ) : filtered.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-20 text-slate-400 bg-white rounded-xl border border-slate-200">
                <MessageSquare className="w-10 h-10 mb-3 opacity-30" />
                <p className="text-sm font-medium">Aucun feedback trouvé</p>
                <p className="text-xs mt-1">Créez le premier feedback post-match</p>
              </div>
            ) : filtered.map(fb => {
              const outCfg = fb.match_outcome ? outcomeConfig[fb.match_outcome] : null;
              const stCfg = statusConfig[fb.status];
              const StIcon = stCfg.icon;
              const OutIcon = outCfg?.icon;
              return (
                <div
                  key={fb.id}
                  onClick={() => setSelectedFeedback(fb)}
                  className={`bg-white rounded-xl border transition-all cursor-pointer hover:shadow-md ${
                    selectedFeedback?.id === fb.id ? 'border-violet-400 shadow-md ring-1 ring-violet-200' : 'border-slate-200'
                  }`}
                >
                  <div className="p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-semibold text-slate-900 text-sm">{fb.athlete_name || '—'}</span>
                          {fb.category_name && (
                            <span className="text-xs bg-slate-100 text-slate-600 px-2 py-0.5 rounded-full">{fb.category_name}</span>
                          )}
                        </div>
                        <div className="flex items-center gap-3 mt-1.5 flex-wrap">
                          {outCfg && OutIcon && (
                            <span className={`inline-flex items-center gap-1 text-xs font-medium px-2 py-0.5 rounded-full ${outCfg.bg} ${outCfg.color}`}>
                              <OutIcon className="w-3 h-3" />{outCfg.label}
                            </span>
                          )}
                          <span className={`inline-flex items-center gap-1 text-xs font-medium px-2 py-0.5 rounded-full ${stCfg.bg} ${stCfg.color}`}>
                            <StIcon className="w-3 h-3" />{stCfg.label}
                          </span>
                          {fb.opponent_name && (
                            <span className="text-xs text-slate-500 flex items-center gap-1">
                              <Swords className="w-3 h-3" /> vs {fb.opponent_name}
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="flex flex-col items-end gap-1 shrink-0">
                        {fb.match_rating != null && (
                          <StarRating value={fb.match_rating} max={5} size="sm" readOnly />
                        )}
                        <span className="text-xs text-slate-400">
                          {fb.match_date ? new Date(fb.match_date).toLocaleDateString('fr-FR') : new Date(fb.created_at).toLocaleDateString('fr-FR')}
                        </span>
                      </div>
                    </div>
                    {fb.performance_reflection && (
                      <p className="text-xs text-slate-500 mt-2 line-clamp-2">{fb.performance_reflection}</p>
                    )}
                    {fb.coach_notes && (
                      <div className="mt-2 flex items-start gap-1.5 bg-violet-50 rounded-lg px-3 py-2">
                        <MessageSquare className="w-3 h-3 text-violet-500 mt-0.5 shrink-0" />
                        <p className="text-xs text-violet-700 line-clamp-1">{fb.coach_notes}</p>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* ── Detail Panel ── */}
          {selectedFeedback && (
            <div className="w-full lg:w-[420px] shrink-0">
              <div className="bg-white rounded-xl border border-slate-200 shadow-sm sticky top-4">
                {/* Panel Header */}
                <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
                  <h3 className="font-semibold text-slate-900 text-sm">Détail du Feedback</h3>
                  <div className="flex items-center gap-2">
                    {selectedFeedback.status !== 'reviewed' && isCoach && (
                      <button
                        onClick={() => handleMarkReviewed(selectedFeedback.id)}
                        className="flex items-center gap-1.5 px-3 py-1.5 bg-violet-600 text-white rounded-lg text-xs font-medium hover:bg-violet-700 transition-colors"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" /> Marquer examiné
                      </button>
                    )}
                    {selectedFeedback.status === 'draft' && (
                      <button
                        onClick={() => handleEdit(selectedFeedback)}
                        className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-100 text-slate-700 rounded-lg text-xs font-medium hover:bg-slate-200 transition-colors"
                      >
                        <Pencil className="w-3.5 h-3.5" /> Modifier
                      </button>
                    )}
                    <button onClick={() => setSelectedFeedback(null)} className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400">
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Tabs */}
                <div className="flex border-b border-slate-100">
                  {(['athlete', 'coach'] as const).map(tab => (
                    <button
                      key={tab}
                      onClick={() => setActiveTab(tab)}
                      className={`flex-1 py-2.5 text-xs font-medium transition-colors ${
                        activeTab === tab
                          ? 'text-violet-700 border-b-2 border-violet-600 bg-violet-50/50'
                          : 'text-slate-500 hover:text-slate-700'
                      }`}
                    >
                      {tab === 'athlete' ? '🏅 Athlète' : '📋 Coach'}
                    </button>
                  ))}
                </div>

                <div className="p-5 space-y-5 max-h-[70vh] overflow-y-auto">
                  {activeTab === 'athlete' ? (
                    <>
                      {/* Match Info */}
                      <div className="space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Match</span>
                          {selectedFeedback.match_outcome && (
                            <span className={`inline-flex items-center gap-1 text-xs font-medium px-2 py-0.5 rounded-full ${outcomeConfig[selectedFeedback.match_outcome].bg} ${outcomeConfig[selectedFeedback.match_outcome].color}`}>
                              {outcomeConfig[selectedFeedback.match_outcome].label}
                            </span>
                          )}
                        </div>
                        <div className="grid grid-cols-2 gap-2 text-xs">
                          <div className="bg-slate-50 rounded-lg p-2.5">
                            <p className="text-slate-400 mb-0.5">Athlète</p>
                            <p className="font-medium text-slate-800">{selectedFeedback.athlete_name || '—'}</p>
                          </div>
                          <div className="bg-slate-50 rounded-lg p-2.5">
                            <p className="text-slate-400 mb-0.5">Adversaire</p>
                            <p className="font-medium text-slate-800">{selectedFeedback.opponent_name || '—'}</p>
                          </div>
                          <div className="bg-slate-50 rounded-lg p-2.5">
                            <p className="text-slate-400 mb-0.5">Catégorie</p>
                            <p className="font-medium text-slate-800">{selectedFeedback.category_name || '—'}</p>
                          </div>
                          <div className="bg-slate-50 rounded-lg p-2.5">
                            <p className="text-slate-400 mb-0.5">Date</p>
                            <p className="font-medium text-slate-800">
                              {selectedFeedback.match_date ? new Date(selectedFeedback.match_date).toLocaleDateString('fr-FR') : '—'}
                            </p>
                          </div>
                        </div>
                      </div>

                      {/* Match Rating */}
                      <div>
                        <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-2">Notation du Match</p>
                        <div className="flex items-center gap-3">
                          <StarRating value={selectedFeedback.match_rating || 0} max={5} size="lg" readOnly />
                          <span className="text-2xl font-bold text-amber-500">{selectedFeedback.match_rating || '—'}</span>
                          <span className="text-sm text-slate-400">/5</span>
                        </div>
                      </div>

                      {/* Performance Dimensions */}
                      <div>
                        <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-3">Dimensions de Performance</p>
                        <div className="space-y-2.5">
                          {(Object.keys(dimensionConfig) as PerformanceDimension[]).map(dim => (
                            <DimensionSlider
                              key={dim} dim={dim}
                              value={(selectedFeedback[`${dim}_score` as keyof MatchFeedback] as number) || 1}
                              readOnly
                            />
                          ))}
                        </div>
                      </div>

                      {/* Reflection */}
                      {selectedFeedback.performance_reflection && (
                        <div>
                          <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-2">Réflexion sur la Performance</p>
                          <p className="text-sm text-slate-700 bg-slate-50 rounded-lg p-3 leading-relaxed">{selectedFeedback.performance_reflection}</p>
                        </div>
                      )}

                      {/* Strengths */}
                      {selectedFeedback.strengths_noted && (
                        <div>
                          <p className="text-xs font-semibold text-emerald-600 uppercase tracking-wide mb-2 flex items-center gap-1">
                            <TrendingUp className="w-3.5 h-3.5" /> Points Forts
                          </p>
                          <p className="text-sm text-slate-700 bg-emerald-50 rounded-lg p-3 leading-relaxed">{selectedFeedback.strengths_noted}</p>
                        </div>
                      )}

                      {/* Areas to improve */}
                      {selectedFeedback.areas_to_improve && (
                        <div>
                          <p className="text-xs font-semibold text-amber-600 uppercase tracking-wide mb-2 flex items-center gap-1">
                            <Target className="w-3.5 h-3.5" /> Axes d'Amélioration
                          </p>
                          <p className="text-sm text-slate-700 bg-amber-50 rounded-lg p-3 leading-relaxed">{selectedFeedback.areas_to_improve}</p>
                        </div>
                      )}
                    </>
                  ) : (
                    <>
                      {/* Coach Notes */}
                      <div>
                        <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-2">Notes du Coach</p>
                        {selectedFeedback.coach_notes ? (
                          <p className="text-sm text-slate-700 bg-violet-50 rounded-lg p-3 leading-relaxed border border-violet-100">{selectedFeedback.coach_notes}</p>
                        ) : (
                          <p className="text-sm text-slate-400 italic">Aucune note du coach</p>
                        )}
                      </div>

                      {/* Coach Rating */}
                      {selectedFeedback.coach_rating != null && (
                        <div>
                          <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-2">Évaluation Coach</p>
                          <div className="flex items-center gap-3">
                            <StarRating value={selectedFeedback.coach_rating} max={5} size="lg" readOnly />
                            <span className="text-2xl font-bold text-violet-500">{selectedFeedback.coach_rating}</span>
                            <span className="text-sm text-slate-400">/5</span>
                          </div>
                        </div>
                      )}

                      {/* Status Timeline */}
                      <div>
                        <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-3">Statut</p>
                        <div className="space-y-2">
                          {[
                            { label: 'Créé', date: selectedFeedback.created_at, done: true },
                            { label: 'Soumis', date: selectedFeedback.submitted_at, done: !!selectedFeedback.submitted_at },
                            { label: 'Examiné par le coach', date: selectedFeedback.reviewed_at, done: !!selectedFeedback.reviewed_at },
                          ].map((step, i) => (
                            <div key={i} className="flex items-center gap-3">
                              <div className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 ${step.done ? 'bg-violet-600' : 'bg-slate-200'}`}>
                                {step.done ? <CheckCircle2 className="w-3 h-3 text-white" /> : <Clock className="w-3 h-3 text-slate-400" />}
                              </div>
                              <div className="flex-1">
                                <p className={`text-xs font-medium ${step.done ? 'text-slate-800' : 'text-slate-400'}`}>{step.label}</p>
                                {step.date && <p className="text-xs text-slate-400">{new Date(step.date).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' })}</p>}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    </>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* ── New/Edit Feedback Modal ── */}
      {showForm && (
        <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/40 backdrop-blur-sm overflow-y-auto py-8 px-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl">
            {/* Modal Header */}
            <div className="flex items-center justify-between px-6 py-5 border-b border-slate-100">
              <div>
                <h2 className="text-lg font-bold text-slate-900">{editingId ? 'Modifier le Feedback' : 'Nouveau Feedback Post-Match'}</h2>
                <p className="text-xs text-slate-500 mt-0.5">Renseignez les informations du match et votre évaluation</p>
              </div>
              <button onClick={() => { setShowForm(false); setEditingId(null); }} className="p-2 rounded-lg hover:bg-slate-100 text-slate-400">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-6 max-h-[75vh] overflow-y-auto">
              {/* Match Info */}
              <section>
                <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-3 flex items-center gap-1.5">
                  <Swords className="w-3.5 h-3.5" /> Informations du Match
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">Athlète *</label>
                    <input
                      type="text" placeholder="Nom de l'athlète"
                      value={form.athlete_name} onChange={e => setForm(f => ({ ...f, athlete_name: e.target.value }))}
                      className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-violet-300"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">Adversaire</label>
                    <input
                      type="text" placeholder="Nom de l'adversaire"
                      value={form.opponent_name} onChange={e => setForm(f => ({ ...f, opponent_name: e.target.value }))}
                      className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-violet-300"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">Catégorie</label>
                    <input
                      type="text" placeholder="Ex: -68kg Senior"
                      value={form.category_name} onChange={e => setForm(f => ({ ...f, category_name: e.target.value }))}
                      className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-violet-300"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">Date du Match</label>
                    <input
                      type="date" value={form.match_date}
                      onChange={e => setForm(f => ({ ...f, match_date: e.target.value }))}
                      className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-violet-300"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">Compétition</label>
                    <div className="relative">
                      <select
                        value={form.competition_id} onChange={e => setForm(f => ({ ...f, competition_id: e.target.value }))}
                        className="appearance-none w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-violet-300 bg-white"
                      >
                        <option value="">— Sélectionner —</option>
                        {competitions.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                      </select>
                      <ChevronDown className="absolute right-2 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">Résultat</label>
                    <div className="flex gap-2">
                      {(Object.keys(outcomeConfig) as MatchOutcome[]).map(o => {
                        const cfg = outcomeConfig[o];
                        const Icon = cfg.icon;
                        return (
                          <button
                            key={o} type="button"
                            onClick={() => setForm(f => ({ ...f, match_outcome: o }))}
                            className={`flex-1 flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-medium border transition-all ${
                              form.match_outcome === o ? `${cfg.bg} ${cfg.color} border-current` : 'bg-white text-slate-500 border-slate-200 hover:border-slate-300'
                            }`}
                          >
                            <Icon className="w-3.5 h-3.5" />{cfg.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </section>

              {/* Match Rating */}
              <section>
                <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-3 flex items-center gap-1.5">
                  <Star className="w-3.5 h-3.5" /> Notation du Match
                </h3>
                <div className="flex items-center gap-4 bg-amber-50 rounded-xl p-4 border border-amber-100">
                  <StarRating value={form.match_rating} onChange={v => setForm(f => ({ ...f, match_rating: v }))} max={5} size="lg" />
                  <div>
                    <p className="text-2xl font-bold text-amber-600">{form.match_rating}<span className="text-sm text-amber-400">/5</span></p>
                    <p className="text-xs text-amber-600/70">
                      {form.match_rating === 5 ? 'Excellent' : form.match_rating === 4 ? 'Très bien' : form.match_rating === 3 ? 'Bien' : form.match_rating === 2 ? 'Passable' : 'À améliorer'}
                    </p>
                  </div>
                </div>
              </section>

              {/* Performance Dimensions */}
              <section>
                <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-3 flex items-center gap-1.5">
                  <BarChart2 className="w-3.5 h-3.5" /> Dimensions de Performance
                </h3>
                <div className="bg-slate-50 rounded-xl p-4 space-y-3 border border-slate-100">
                  {(Object.keys(dimensionConfig) as PerformanceDimension[]).map(dim => (
                    <DimensionSlider
                      key={dim} dim={dim}
                      value={form[`${dim}_score` as keyof FeedbackForm] as number}
                      onChange={v => setForm(f => ({ ...f, [`${dim}_score`]: v }))}
                    />
                  ))}
                </div>
              </section>

              {/* Reflection */}
              <section>
                <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-3 flex items-center gap-1.5">
                  <Brain className="w-3.5 h-3.5" /> Réflexion sur la Performance
                </h3>
                <textarea
                  rows={3} placeholder="Comment s'est déroulé ce match ? Qu'avez-vous ressenti ?"
                  value={form.performance_reflection}
                  onChange={e => setForm(f => ({ ...f, performance_reflection: e.target.value }))}
                  className="w-full px-3 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-violet-300 resize-none"
                />
              </section>

              {/* Strengths & Improvements */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <section>
                  <h3 className="text-xs font-semibold text-emerald-600 uppercase tracking-wide mb-2 flex items-center gap-1.5">
                    <TrendingUp className="w-3.5 h-3.5" /> Points Forts
                  </h3>
                  <textarea
                    rows={3} placeholder="Ce qui a bien fonctionné…"
                    value={form.strengths_noted}
                    onChange={e => setForm(f => ({ ...f, strengths_noted: e.target.value }))}
                    className="w-full px-3 py-2.5 text-sm border border-emerald-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-300 resize-none bg-emerald-50/30"
                  />
                </section>
                <section>
                  <h3 className="text-xs font-semibold text-amber-600 uppercase tracking-wide mb-2 flex items-center gap-1.5">
                    <Target className="w-3.5 h-3.5" /> Axes d'Amélioration
                  </h3>
                  <textarea
                    rows={3} placeholder="Ce qui peut être amélioré…"
                    value={form.areas_to_improve}
                    onChange={e => setForm(f => ({ ...f, areas_to_improve: e.target.value }))}
                    className="w-full px-3 py-2.5 text-sm border border-amber-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-300 resize-none bg-amber-50/30"
                  />
                </section>
              </div>

              {/* Coach Section */}
              <section className="border-t border-slate-100 pt-5">
                <h3 className="text-xs font-semibold text-violet-600 uppercase tracking-wide mb-3 flex items-center gap-1.5">
                  <MessageSquare className="w-3.5 h-3.5" /> Notes du Coach
                </h3>
                <textarea
                  rows={3} placeholder="Observations du coach, recommandations, points à travailler…"
                  value={form.coach_notes}
                  onChange={e => setForm(f => ({ ...f, coach_notes: e.target.value }))}
                  className="w-full px-3 py-2.5 text-sm border border-violet-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-violet-300 resize-none bg-violet-50/30"
                />
                <div className="mt-3">
                  <label className="block text-xs font-medium text-slate-600 mb-2">Évaluation Coach</label>
                  <div className="flex items-center gap-3">
                    <StarRating value={form.coach_rating} onChange={v => setForm(f => ({ ...f, coach_rating: v }))} max={5} size="md" />
                    <span className="text-sm font-bold text-violet-600">{form.coach_rating}/5</span>
                  </div>
                </div>
              </section>
            </div>

            {/* Modal Footer */}
            <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-slate-100 bg-slate-50/50 rounded-b-2xl">
              <button
                onClick={() => { setShowForm(false); setEditingId(null); }}
                className="px-4 py-2 text-sm text-slate-600 hover:text-slate-800 font-medium transition-colors"
              >
                Annuler
              </button>
              <button
                onClick={() => handleSave(true)} disabled={saving}
                className="px-4 py-2 text-sm border border-slate-300 bg-white text-slate-700 rounded-lg font-medium hover:bg-slate-50 transition-colors disabled:opacity-50"
              >
                Sauvegarder brouillon
              </button>
              <button
                onClick={() => handleSave(false)} disabled={saving}
                className="flex items-center gap-2 px-5 py-2 bg-violet-600 text-white rounded-lg text-sm font-medium hover:bg-violet-700 transition-colors disabled:opacity-50 shadow-sm"
              >
                {saving ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                Soumettre
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
