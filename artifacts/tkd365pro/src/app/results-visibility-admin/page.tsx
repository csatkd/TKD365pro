'use client';
import React, { useState, useEffect, useCallback, useMemo } from 'react';
import Link from '@/lib/next-compat/link';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useStaffGuard } from '@/hooks/useStaffGuard';
import { canWriteBracketData } from '@/lib/bracketPermissions';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import {
  Eye, EyeOff, Globe, GitBranch, CalendarClock, Trophy, ListChecks, Loader2, RefreshCw,
  Swords, Star, Zap, Save, ExternalLink, Send, Undo2, Search, AlertTriangle,
} from 'lucide-react';

export const dynamic = 'force-dynamic';

// ─── Types ────────────────────────────────────────────────────────────────────

type DisciplineKey = 'kyorugi' | 'poomsae' | 'casse';
type TabKey = 'brackets' | 'schedule' | 'visibility';
type MatchStatus = 'pending' | 'in_progress' | 'completed' | 'cancelled';

interface Competition {
  id: string;
  name: string;
  city: string | null;
  date_start: string | null;
}

interface BracketSession {
  id: string;
  discipline: DisciplineKey;
  category_name: string;
  status: string;
  total_athletes: number;
  published_at: string | null;
}

interface ScheduleMatch {
  id: string;
  discipline: DisciplineKey;
  category: string;
  round_number: number;
  match_number: number;
  athlete1_name: string;
  athlete2_name: string | null;
  is_bye: boolean;
  tatami: string | null;
  time_slot: string | null;
  status: MatchStatus;
}

interface ScheduleDraft {
  tatami: string;
  time_slot: string;
  status: MatchStatus;
}

interface VisibilitySettings {
  is_listed: boolean;
  show_brackets: boolean;
  show_schedule: boolean;
  show_scores: boolean;
  show_standings: boolean;
}

// ─── Config ───────────────────────────────────────────────────────────────────

const DEFAULT_SETTINGS: VisibilitySettings = {
  is_listed: true,
  show_brackets: true,
  show_schedule: true,
  show_scores: true,
  show_standings: true,
};

const DISCIPLINES: Record<DisciplineKey, { label: string; badge: string; icon: React.ReactNode; table: string }> = {
  kyorugi: { label: 'Kyorugi', badge: 'bg-red-50 text-red-700 border-red-200', icon: <Swords size={12} />, table: 'kyorugi_match_pairings' },
  poomsae: { label: 'Poomsae', badge: 'bg-purple-50 text-purple-700 border-purple-200', icon: <Star size={12} />, table: 'poomsae_match_pairings' },
  casse: { label: 'Casse', badge: 'bg-amber-50 text-amber-700 border-amber-200', icon: <Zap size={12} />, table: 'casse_match_pairings' },
};

const STATUS_LABEL: Record<MatchStatus, string> = {
  pending: 'À venir',
  in_progress: 'En cours',
  completed: 'Terminé',
  cancelled: 'Annulé',
};

const VISIBILITY_ITEMS: Array<{ key: keyof VisibilitySettings; label: string; hint: string; icon: React.ReactNode }> = [
  { key: 'is_listed', label: 'Compétition visible publiquement', hint: 'Si désactivé, la compétition disparaît de la page publique.', icon: <Globe size={16} /> },
  { key: 'show_brackets', label: 'Afficher les brackets', hint: 'Appariements et tableaux des brackets publiés.', icon: <GitBranch size={16} /> },
  { key: 'show_schedule', label: 'Afficher le programme', hint: 'Tatami et horaires des combats à venir.', icon: <CalendarClock size={16} /> },
  { key: 'show_scores', label: 'Afficher les scores finaux', hint: 'Scores des combats terminés.', icon: <ListChecks size={16} /> },
  { key: 'show_standings', label: 'Afficher les classements', hint: 'Classements et médailles définitifs.', icon: <Trophy size={16} /> },
];

const normalizeDiscipline = (d: string): DisciplineKey => {
  const v = (d ?? '').toLowerCase();
  if (v.startsWith('poom')) return 'poomsae';
  if (v.startsWith('cass')) return 'casse';
  return 'kyorugi';
};

const toLocalInput = (iso: string | null): string => {
  if (!iso) return '';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

const isPublished = (b: BracketSession): boolean => b.status === 'published' || !!b.published_at;

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function ResultsVisibilityAdminPage() {
  const supabase = useMemo(() => createClient(), []);
  const { user, profile, isSuperAdmin } = useAuth();
  const canWriteBrackets = canWriteBracketData(profile, isSuperAdmin);
  const { isAuthorized, isLoading: guardLoading } = useStaffGuard();
  const { toasts, addToast, removeToast } = useToast();
  const showToast = (message: string, type: 'success' | 'error' | 'warning') => addToast(type, message);

  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [loadingComps, setLoadingComps] = useState(true);
  const [loadingData, setLoadingData] = useState(false);
  const [tab, setTab] = useState<TabKey>('brackets');
  const visibleTab: TabKey = !canWriteBrackets && tab === 'brackets' ? 'schedule' : tab;

  const [brackets, setBrackets] = useState<BracketSession[]>([]);
  const [matches, setMatches] = useState<ScheduleMatch[]>([]);
  const [drafts, setDrafts] = useState<Record<string, ScheduleDraft>>({});
  const [settings, setSettings] = useState<VisibilitySettings>(DEFAULT_SETTINGS);

  const [busyId, setBusyId] = useState<string | null>(null);
  const [savingSettings, setSavingSettings] = useState(false);
  const [disciplineFilter, setDisciplineFilter] = useState<'all' | DisciplineKey>('all');
  const [search, setSearch] = useState('');

  // Load competitions
  useEffect(() => {
    if (!isAuthorized) return;
    let cancelled = false;
    const load = async () => {
      setLoadingComps(true);
      const { data, error } = await supabase
        .from('competitions')
        .select('id, name, city, date_start')
        .order('date_start', { ascending: false });
      if (cancelled) return;
      if (error) {
        showToast('Impossible de charger les compétitions.', 'error');
      } else {
        const list = (data ?? []) as Competition[];
        setCompetitions(list);
        setSelectedId((prev) => prev || list[0]?.id || '');
      }
      setLoadingComps(false);
    };
    load();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [supabase, isAuthorized]);

  const loadCompetitionData = useCallback(
    async (competitionId: string) => {
      if (!competitionId) return;
      setLoadingData(true);
      try {
        const [bRes, kRes, pRes, cRes, sRes] = await Promise.all([
          supabase
            .from('bracket_generation_sessions')
            .select('id, discipline, category_name, status, total_athletes, published_at')
            .eq('competition_id', competitionId)
            .neq('status', 'archived')
            .order('discipline')
            .order('category_name'),
          supabase
            .from('kyorugi_match_pairings')
            .select('id, weight_category, age_category, gender, round_number, match_number, athlete1_name, athlete2_name, is_bye, tatami, time_slot, status')
            .eq('competition_id', competitionId)
            .order('round_number')
            .order('match_number'),
          supabase
            .from('poomsae_match_pairings')
            .select('id, belt_grade, age_category, gender, round_number, match_number, athlete1_name, athlete2_name, is_bye, tatami, time_slot, status')
            .eq('competition_id', competitionId)
            .order('round_number')
            .order('match_number'),
          supabase
            .from('casse_match_pairings')
            .select('id, belt_grade, weight_category, age_category, round_number, match_number, athlete1_name, athlete2_name, is_bye, tatami, time_slot, status')
            .eq('competition_id', competitionId)
            .order('round_number')
            .order('match_number'),
          supabase.from('public_results_settings').select('*').eq('competition_id', competitionId).maybeSingle(),
        ]);

        setBrackets(
          ((bRes.data ?? []) as Array<BracketSession & { discipline: string }>).map((b) => ({
            ...b,
            discipline: normalizeDiscipline(b.discipline),
          }))
        );

        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const mapRows = (rows: any[] | null, discipline: DisciplineKey): ScheduleMatch[] =>
          (rows ?? []).map((r) => ({
            id: r.id,
            discipline,
            category:
              discipline === 'kyorugi'
                ? [r.weight_category, r.age_category, r.gender].filter(Boolean).join(' · ')
                : discipline === 'poomsae'
                ? [r.belt_grade, r.age_category, r.gender].filter(Boolean).join(' · ')
                : [r.belt_grade, r.weight_category, r.age_category].filter(Boolean).join(' · '),
            round_number: r.round_number ?? 1,
            match_number: r.match_number ?? 1,
            athlete1_name: r.athlete1_name ?? '',
            athlete2_name: r.athlete2_name ?? null,
            is_bye: !!r.is_bye,
            tatami: r.tatami ?? null,
            time_slot: r.time_slot ?? null,
            status: (r.status ?? 'pending') as MatchStatus,
          }));

        setMatches([
          ...mapRows(kRes.data, 'kyorugi'),
          ...mapRows(pRes.data, 'poomsae'),
          ...mapRows(cRes.data, 'casse'),
        ]);
        setDrafts({});

        const s = sRes.data as (VisibilitySettings & { competition_id: string }) | null;
        setSettings(
          s
            ? {
                is_listed: s.is_listed,
                show_brackets: s.show_brackets,
                show_schedule: s.show_schedule,
                show_scores: s.show_scores,
                show_standings: s.show_standings,
              }
            : DEFAULT_SETTINGS
        );
      } catch {
        showToast('Impossible de charger les données de la compétition.', 'error');
      } finally {
        setLoadingData(false);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [supabase]
  );

  useEffect(() => {
    if (selectedId && isAuthorized) loadCompetitionData(selectedId);
  }, [selectedId, isAuthorized, loadCompetitionData]);

  // ─── Bracket publish / unpublish ────────────────────────────────────────────

  const publishBracket = async (b: BracketSession) => {
    setBusyId(b.id);
    const { error } = await supabase
      .from('bracket_generation_sessions')
      .update({ status: 'published', updated_at: new Date().toISOString() })
      .eq('id', b.id);
    if (error) {
      showToast(error.message || 'Publication refusée.', 'error');
    } else {
      showToast(`Bracket « ${b.category_name || 'Général'} » publié.`, 'success');
      await loadCompetitionData(selectedId);
    }
    setBusyId(null);
  };

  const unpublishBracket = async (b: BracketSession) => {
    setBusyId(b.id);
    const { error } = await supabase
      .from('bracket_generation_sessions')
      .update({
        status: 'draft',
        published_at: null,
        published_by: null,
        updated_at: new Date().toISOString(),
      })
      .eq('id', b.id);
    if (error) {
      showToast(error.message || 'Impossible de dépublier.', 'error');
    } else {
      showToast(`Bracket « ${b.category_name || 'Général'} » retiré de la page publique.`, 'success');
      await loadCompetitionData(selectedId);
    }
    setBusyId(null);
  };

  // ─── Schedule ───────────────────────────────────────────────────────────────

  const updateDraft = (m: ScheduleMatch, patch: Partial<ScheduleDraft>) => {
    setDrafts((prev) => {
      const base: ScheduleDraft = prev[m.id] ?? {
        tatami: m.tatami ?? '',
        time_slot: toLocalInput(m.time_slot),
        status: m.status,
      };
      return { ...prev, [m.id]: { ...base, ...patch } };
    });
  };

  const saveMatch = async (m: ScheduleMatch) => {
    const d = drafts[m.id];
    if (!d) return;
    setBusyId(m.id);
    const payload: Record<string, unknown> = {
      tatami: d.tatami.trim() || null,
      time_slot: d.time_slot ? new Date(d.time_slot).toISOString() : null,
      status: d.status,
      updated_at: new Date().toISOString(),
    };
    if (m.discipline !== 'kyorugi' && !payload.tatami) payload.tatami = 'Tatami 1';
    const { error } = await supabase.from(DISCIPLINES[m.discipline].table).update(payload).eq('id', m.id);
    if (error) {
      showToast(error.message || 'Impossible d’enregistrer le combat.', 'error');
    } else {
      showToast('Programme du combat mis à jour.', 'success');
      setMatches((prev) =>
        prev.map((x) =>
          x.id === m.id && x.discipline === m.discipline
            ? { ...x, tatami: payload.tatami as string | null, time_slot: payload.time_slot as string | null, status: d.status }
            : x
        )
      );
      setDrafts((prev) => {
        const next = { ...prev };
        delete next[m.id];
        return next;
      });
    }
    setBusyId(null);
  };

  // ─── Visibility settings ────────────────────────────────────────────────────

  const toggleSetting = (key: keyof VisibilitySettings) =>
    setSettings((prev) => ({ ...prev, [key]: !prev[key] }));

  const saveSettings = async () => {
    if (!selectedId) return;
    setSavingSettings(true);
    const { error } = await supabase.from('public_results_settings').upsert(
      {
        competition_id: selectedId,
        ...settings,
        updated_by: user?.id ?? null,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'competition_id' }
    );
    if (error) {
      showToast(error.message || 'Impossible d’enregistrer la visibilité.', 'error');
    } else {
      showToast('Visibilité publique mise à jour.', 'success');
    }
    setSavingSettings(false);
  };

  // ─── Derived ────────────────────────────────────────────────────────────────

  const q = search.trim().toLowerCase();
  const filteredMatches = useMemo(
    () =>
      matches.filter(
        (m) =>
          (disciplineFilter === 'all' || m.discipline === disciplineFilter) &&
          (!q ||
            [m.athlete1_name, m.athlete2_name, m.category, m.tatami].some((v) => (v ?? '').toLowerCase().includes(q)))
      ),
    [matches, disciplineFilter, q]
  );

  const publishedCount = brackets.filter(isPublished).length;
  const selectedComp = competitions.find((c) => c.id === selectedId) ?? null;

  const allTabs: Array<{ key: TabKey; label: string; icon: React.ReactNode; count?: number }> = [
    { key: 'brackets', label: 'Brackets', icon: <GitBranch size={15} />, count: brackets.length },
    { key: 'schedule', label: 'Programme des combats', icon: <CalendarClock size={15} />, count: matches.length },
    { key: 'visibility', label: 'Visibilité publique', icon: <Eye size={15} /> },
  ];
  const tabs = allTabs.filter((item) => item.key !== 'brackets' || canWriteBrackets);

  if (guardLoading || !isAuthorized) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 text-slate-400 gap-2">
        <Loader2 className="animate-spin" size={18} /> Chargement…
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-6">
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3 mb-6">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">Publication & visibilité des résultats</h1>
            <p className="text-sm text-slate-500 mt-1">
              Publiez ou dépubliez les brackets, gérez le programme des combats et contrôlez ce que les spectateurs voient.
            </p>
          </div>
          <Link
            href="/public-results"
            target="_blank"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg px-3 py-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500"
          >
            <ExternalLink size={14} /> Voir la page publique
          </Link>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4 mb-5 flex flex-col sm:flex-row sm:items-center gap-3">
          <label htmlFor="competition-select" className="text-sm font-medium text-slate-700 shrink-0">
            Compétition
          </label>
          <select
            id="competition-select"
            value={selectedId}
            onChange={(e) => setSelectedId(e.target.value)}
            disabled={loadingComps}
            className="flex-1 text-sm border border-slate-300 rounded-lg px-3 py-2 bg-white focus:outline-none focus:ring-2 focus:ring-primary-500"
          >
            {competitions.length === 0 ? <option value="">Aucune compétition</option> : null}
            {competitions.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
                {c.city ? ` — ${c.city}` : ''}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => loadCompetitionData(selectedId)}
            disabled={!selectedId || loadingData}
            className="inline-flex items-center justify-center gap-1.5 text-sm text-slate-700 border border-slate-300 hover:bg-slate-50 rounded-lg px-3 py-2 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500"
          >
            <RefreshCw size={14} className={loadingData ? 'animate-spin' : ''} /> Actualiser
          </button>
        </div>

        {selectedComp ? (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-5">
            {[
              { label: 'Brackets publiés', value: `${publishedCount}/${brackets.length}` },
              { label: 'Combats planifiés', value: `${matches.filter((m) => m.time_slot).length}/${matches.length}` },
              { label: 'Page publique', value: settings.is_listed ? 'Visible' : 'Masquée' },
              { label: 'Sections affichées', value: `${[settings.show_brackets, settings.show_schedule, settings.show_scores, settings.show_standings].filter(Boolean).length}/4` },
            ].map((s) => (
              <div key={s.label} className="bg-white border border-slate-200 rounded-xl px-4 py-3">
                <p className="text-xs text-slate-500">{s.label}</p>
                <p className="text-lg font-semibold text-slate-900 mt-0.5">{s.value}</p>
              </div>
            ))}
          </div>
        ) : null}

        <div className="flex gap-1 border-b border-slate-200 mb-5 overflow-x-auto" role="tablist">
          {tabs.map((t) => (
            <button
              key={t.key}
              type="button"
              role="tab"
              aria-selected={visibleTab === t.key}
              onClick={() => setTab(t.key)}
              className={`inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium border-b-2 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 ${
                visibleTab === t.key
                  ? 'border-primary-600 text-primary-700' :'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              {t.icon} {t.label}
              {typeof t.count === 'number' ? (
                <span className="text-xs bg-slate-100 text-slate-600 rounded-full px-1.5 py-0.5">{t.count}</span>
              ) : null}
            </button>
          ))}
        </div>

        {loadingComps || loadingData ? (
          <div className="flex items-center justify-center py-20 text-slate-400 gap-2">
            <Loader2 className="animate-spin" size={18} /> Chargement…
          </div>
        ) : !selectedId ? (
          <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
            Aucune compétition disponible.
          </div>
        ) : visibleTab === 'brackets' ? (
          brackets.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
              <GitBranch className="mx-auto text-slate-300 mb-3" size={36} />
              <p className="text-sm font-semibold text-slate-700">Aucun bracket pour cette compétition</p>
              <p className="text-xs text-slate-500 mt-1">Générez d’abord des brackets depuis le générateur de brackets.</p>
            </div>
          ) : (
            <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
              {brackets.map((b) => {
                const cfg = DISCIPLINES[b.discipline];
                const published = isPublished(b);
                return (
                  <div key={b.id} className="px-4 py-3 flex flex-col sm:flex-row sm:items-center gap-3">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className={`inline-flex items-center gap-1 text-xs font-medium px-2 py-0.5 rounded-full border ${cfg.badge}`}>
                          {cfg.icon} {cfg.label}
                        </span>
                        <span className="text-sm font-semibold text-slate-800 truncate">{b.category_name || 'Général'}</span>
                      </div>
                      <p className="text-xs text-slate-500 mt-1">{b.total_athletes} athlète(s)</p>
                    </div>
                    <span
                      className={`inline-flex items-center gap-1 text-xs font-medium px-2.5 py-1 rounded-full border w-fit ${
                        published
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200' :'bg-slate-50 text-slate-600 border-slate-200'
                      }`}
                    >
                      {published ? <Eye size={12} /> : <EyeOff size={12} />}
                      {published ? 'Publié' : 'Non publié'}
                    </span>
                    {published ? (
                      <button
                        type="button"
                        onClick={() => unpublishBracket(b)}
                        disabled={busyId === b.id}
                        className="inline-flex items-center justify-center gap-1.5 text-sm font-medium text-red-700 border border-red-200 hover:bg-red-50 rounded-lg px-3 py-2 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500"
                      >
                        {busyId === b.id ? <Loader2 size={14} className="animate-spin" /> : <Undo2 size={14} />} Dépublier
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => publishBracket(b)}
                        disabled={busyId === b.id}
                        className="inline-flex items-center justify-center gap-1.5 text-sm font-medium text-white bg-primary-600 hover:bg-primary-700 rounded-lg px-3 py-2 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500"
                      >
                        {busyId === b.id ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />} Publier
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )
        ) : visibleTab === 'schedule' ? (
          <div>
            <div className="flex flex-col sm:flex-row gap-3 mb-4">
              <div className="relative flex-1">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Rechercher un athlète, une catégorie, un tatami…"
                  aria-label="Rechercher un combat"
                  className="w-full text-sm border border-slate-300 rounded-lg pl-9 pr-3 py-2 bg-white focus:outline-none focus:ring-2 focus:ring-primary-500"
                />
              </div>
              <select
                value={disciplineFilter}
                onChange={(e) => setDisciplineFilter(e.target.value as 'all' | DisciplineKey)}
                aria-label="Filtrer par discipline"
                className="text-sm border border-slate-300 rounded-lg px-3 py-2 bg-white focus:outline-none focus:ring-2 focus:ring-primary-500"
              >
                <option value="all">Toutes disciplines</option>
                <option value="kyorugi">Kyorugi</option>
                <option value="poomsae">Poomsae</option>
                <option value="casse">Casse</option>
              </select>
            </div>

            {filteredMatches.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
                <CalendarClock className="mx-auto text-slate-300 mb-3" size={36} />
                <p className="text-sm font-semibold text-slate-700">Aucun combat à planifier</p>
                <p className="text-xs text-slate-500 mt-1">Les appariements apparaîtront ici une fois générés.</p>
              </div>
            ) : (
              <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
                {filteredMatches.map((m) => {
                  const cfg = DISCIPLINES[m.discipline];
                  const d = drafts[m.id];
                  const tatami = d ? d.tatami : m.tatami ?? '';
                  const timeSlot = d ? d.time_slot : toLocalInput(m.time_slot);
                  const status = d ? d.status : m.status;
                  return (
                    <div key={`${m.discipline}-${m.id}`} className="px-4 py-3 flex flex-col lg:flex-row lg:items-center gap-3">
                      <div className="lg:w-72 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className={`inline-flex items-center gap-1 text-xs font-medium px-2 py-0.5 rounded-full border ${cfg.badge}`}>
                            {cfg.icon} {cfg.label}
                          </span>
                          <span className="text-xs text-slate-500">
                            T{m.round_number} · M{m.match_number}
                          </span>
                        </div>
                        <p className="text-sm font-medium text-slate-800 mt-1 truncate">
                          {m.athlete1_name || '—'} {m.is_bye ? '(BYE)' : `vs ${m.athlete2_name || '—'}`}
                        </p>
                        <p className="text-xs text-slate-400 truncate">{m.category || 'Général'}</p>
                      </div>
                      <div className="flex-1 grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <input
                          type="text"
                          value={tatami}
                          onChange={(e) => updateDraft(m, { tatami: e.target.value })}
                          placeholder="Tatami"
                          aria-label="Tatami"
                          className="text-sm border border-slate-300 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-primary-500"
                        />
                        <input
                          type="datetime-local"
                          value={timeSlot}
                          onChange={(e) => updateDraft(m, { time_slot: e.target.value })}
                          aria-label="Horaire"
                          className="text-sm border border-slate-300 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-primary-500"
                        />
                        <select
                          value={status}
                          onChange={(e) => updateDraft(m, { status: e.target.value as MatchStatus })}
                          aria-label="Statut"
                          className="text-sm border border-slate-300 rounded-lg px-3 py-2 bg-white focus:outline-none focus:ring-2 focus:ring-primary-500"
                        >
                          {(Object.keys(STATUS_LABEL) as MatchStatus[]).map((s) => (
                            <option key={s} value={s}>
                              {STATUS_LABEL[s]}
                            </option>
                          ))}
                        </select>
                      </div>
                      <button
                        type="button"
                        onClick={() => saveMatch(m)}
                        disabled={!d || busyId === m.id}
                        className="inline-flex items-center justify-center gap-1.5 text-sm font-medium text-white bg-primary-600 hover:bg-primary-700 rounded-lg px-3 py-2 disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500"
                      >
                        {busyId === m.id ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />} Enregistrer
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        ) : (
          <div className="bg-white border border-slate-200 rounded-xl">
            <div className="divide-y divide-slate-100">
              {VISIBILITY_ITEMS.map((item) => {
                const on = settings[item.key];
                const disabled = item.key !== 'is_listed' && !settings.is_listed;
                return (
                  <div key={item.key} className="px-4 py-4 flex items-center gap-3">
                    <span className="text-slate-500">{item.icon}</span>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-semibold text-slate-800">{item.label}</p>
                      <p className="text-xs text-slate-500 mt-0.5">{item.hint}</p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={on}
                      aria-label={item.label}
                      disabled={disabled}
                      onClick={() => toggleSetting(item.key)}
                      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 ${
                        on ? 'bg-primary-600' : 'bg-slate-300'
                      }`}
                    >
                      <span
                        className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
                          on ? 'translate-x-5' : 'translate-x-0.5'
                        }`}
                      />
                    </button>
                  </div>
                );
              })}
            </div>
            {!settings.is_listed ? (
              <div className="mx-4 mb-4 flex items-start gap-2 bg-amber-50 border border-amber-200 text-amber-800 text-xs rounded-lg px-3 py-2">
                <AlertTriangle size={14} className="mt-0.5 shrink-0" />
                Cette compétition est masquée : aucune information ne sera visible sur la page publique.
              </div>
            ) : null}
            <div className="px-4 py-3 border-t border-slate-100 flex justify-end">
              <button
                type="button"
                onClick={saveSettings}
                disabled={savingSettings}
                className="inline-flex items-center gap-1.5 text-sm font-medium text-white bg-primary-600 hover:bg-primary-700 rounded-lg px-4 py-2 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500"
              >
                {savingSettings ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />} Enregistrer la visibilité
              </button>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
