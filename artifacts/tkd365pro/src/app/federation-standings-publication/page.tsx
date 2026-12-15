'use client';
import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { getPermissions } from '@/lib/rolePermissions';
import { ToastContainer, useToast } from '@/components/ui/Toast';
import { Trophy, Medal, Lock, Unlock, RefreshCw, Loader2, Shield, Search, CheckCircle2, AlertTriangle, Swords, Clock, X } from 'lucide-react';

export const dynamic = 'force-dynamic';

// ─── Types ────────────────────────────────────────────────────────────────────
type MedalType = 'gold' | 'silver' | 'bronze' | null;

interface Competition {
  id: string;
  name: string;
  date_start: string;
  city: string | null;
  status: string;
}

interface PairingRow {
  id: string;
  competition_id: string;
  weight_category: string;
  age_category: string;
  gender: string;
  format: 'round_robin' | 'knockout';
  round_number: number;
  match_number: number;
  athlete1_name: string;
  athlete1_club: string | null;
  athlete2_name: string | null;
  athlete2_club: string | null;
  is_bye: boolean;
  status: string;
  winner_name: string | null;
}

interface StandingEntry {
  rank: number;
  medal: MedalType;
  athlete_name: string;
  athlete_club: string;
  wins: number;
  losses: number;
}

interface CategoryStanding {
  key: string;
  label: string;
  weight_category: string;
  age_category: string;
  gender: string;
  format: string;
  total_matches: number;
  completed_matches: number;
  entries: StandingEntry[];
}

interface Publication {
  id: string;
  competition_id: string;
  discipline: string;
  category_key: string;
  category_label: string;
  status: string;
  is_frozen: boolean;
  standings: StandingEntry[];
  matches_count: number;
  frozen_at: string;
  published_at: string;
  unfrozen_at: string | null;
  unfreeze_reason: string | null;
}

const MEDAL_UI: Record<'gold' | 'silver' | 'bronze', { emoji: string; label: string; cls: string }> = {
  gold: { emoji: '🥇', label: 'Or', cls: 'bg-yellow-50 text-yellow-800 border-yellow-300' },
  silver: { emoji: '🥈', label: 'Argent', cls: 'bg-slate-50 text-slate-700 border-slate-300' },
  bronze: { emoji: '🥉', label: 'Bronze', cls: 'bg-orange-50 text-orange-800 border-orange-300' },
};

const RANK_POINTS: Record<number, number> = { 1: 100, 2: 70, 3: 50 };

// ─── Standing computation ─────────────────────────────────────────────────────
function categoryKey(p: { weight_category: string; age_category: string; gender: string }): string {
  return `${p.weight_category ?? ''}|${p.age_category ?? ''}|${p.gender ?? ''}`;
}

function computeCategoryStanding(matches: PairingRow[]): CategoryStanding {
  const first = matches[0];
  const real = matches.filter((m) => !m.is_bye && m.athlete2_name);
  const completed = real.filter((m) => m.status === 'completed' && m.winner_name);

  const stats = new Map<string, { club: string; wins: number; losses: number; lastRound: number }>();
  const touch = (name: string | null, club: string | null) => {
    if (!name) return;
    if (!stats.has(name)) stats.set(name, { club: club ?? '', wins: 0, losses: 0, lastRound: 0 });
  };
  matches.forEach((m) => {
    touch(m.athlete1_name, m.athlete1_club);
    touch(m.athlete2_name, m.athlete2_club);
  });
  completed.forEach((m) => {
    const loser = m.winner_name === m.athlete1_name ? m.athlete2_name : m.athlete1_name;
    const w = stats.get(m.winner_name as string);
    const l = loser ? stats.get(loser) : undefined;
    if (w) { w.wins += 1; w.lastRound = Math.max(w.lastRound, m.round_number); }
    if (l) { l.losses += 1; l.lastRound = Math.max(l.lastRound, m.round_number); }
  });

  let ordered: string[] = [];
  const format = first.format;

  if (format === 'knockout') {
    const maxRound = Math.max(...real.map((m) => m.round_number), 0);
    const finals = completed.filter((m) => m.round_number === maxRound);
    const finalMatch = finals.length === 1 ? finals[0] : null;
    const rest = [...stats.keys()];
    if (finalMatch) {
      const champion = finalMatch.winner_name as string;
      const runnerUp = champion === finalMatch.athlete1_name ? finalMatch.athlete2_name : finalMatch.athlete1_name;
      ordered.push(champion);
      if (runnerUp) ordered.push(runnerUp);
    }
    const remaining = rest
      .filter((n) => !ordered.includes(n))
      .sort((a, b) => {
        const sa = stats.get(a)!; const sb = stats.get(b)!;
        return sb.lastRound - sa.lastRound || sb.wins - sa.wins || a.localeCompare(b);
      });
    ordered = [...ordered, ...remaining];
  } else {
    ordered = [...stats.keys()].sort((a, b) => {
      const sa = stats.get(a)!; const sb = stats.get(b)!;
      return sb.wins - sa.wins || sa.losses - sb.losses || a.localeCompare(b);
    });
  }

  const hasResults = completed.length > 0;
  const entries: StandingEntry[] = ordered.map((name, idx) => {
    const s = stats.get(name)!;
    const rank = idx + 1;
    return {
      rank,
      medal: hasResults ? (rank === 1 ? 'gold' : rank === 2 ? 'silver' : rank === 3 ? 'bronze' : null) : null,
      athlete_name: name,
      athlete_club: s.club,
      wins: s.wins,
      losses: s.losses,
    };
  });

  return {
    key: categoryKey(first),
    label: `${first.weight_category} · ${first.age_category} · ${first.gender === 'F' ? 'Femmes' : first.gender === 'H' ? 'Hommes' : first.gender}`,
    weight_category: first.weight_category,
    age_category: first.age_category,
    gender: first.gender,
    format,
    total_matches: real.length,
    completed_matches: completed.length,
    entries,
  };
}

// ─── Page ─────────────────────────────────────────────────────────────────────
export default function FederationStandingsPublicationPage() {
  const supabase = useMemo(() => createClient(), []);
  const { user, profile } = useAuth();
  const { toasts, addToast, removeToast } = useToast();
  const mountedRef = useRef(true);

  const permissions = getPermissions(profile?.role ?? null, profile?.isSuperAdmin ?? false);
  const canAccess = permissions.canAccessCompetitionAdmin;

  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [selectedComp, setSelectedComp] = useState('');
  const [pairings, setPairings] = useState<PairingRow[]>([]);
  const [publications, setPublications] = useState<Publication[]>([]);
  const [workflowPhase, setWorkflowPhase] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | 'frozen' | 'provisional' | 'ready'>('all');
  const [confirmCat, setConfirmCat] = useState<CategoryStanding | null>(null);
  const [unfreezeCat, setUnfreezeCat] = useState<Publication | null>(null);
  const [unfreezeReason, setUnfreezeReason] = useState('');

  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  useEffect(() => {
    const load = async () => {
      const { data } = await supabase
        .from('competitions')
        .select('id, name, date_start, city, status')
        .order('date_start', { ascending: false })
        .limit(50);
      if (data && mountedRef.current) {
        setCompetitions(data as Competition[]);
        if (data.length > 0) setSelectedComp(data[0].id);
      }
    };
    load();
  }, [supabase]);

  const loadData = useCallback(async (compId: string) => {
    if (!compId) return;
    setLoading(true);
    setWorkflowPhase(null);
    try {
      const [pRes, pubRes, workflowRes] = await Promise.all([
        supabase
          .from('kyorugi_match_pairings')
          .select('id, competition_id, weight_category, age_category, gender, format, round_number, match_number, athlete1_name, athlete1_club, athlete2_name, athlete2_club, is_bye, status, winner_name')
          .eq('competition_id', compId)
          .order('round_number', { ascending: true })
          .order('match_number', { ascending: true }),
        supabase
          .from('competition_standings_publications')
          .select('*')
          .eq('competition_id', compId)
          .eq('discipline', 'Kyorugi'),
        supabase
          .from('competition_workflow_states')
          .select('phase')
          .eq('competition_id', compId)
          .maybeSingle(),
      ]);
      if (!mountedRef.current) return;
      setPairings((pRes.data as PairingRow[]) ?? []);
      setPublications(((pubRes.data as Publication[]) ?? []).map((p) => ({ ...p, standings: Array.isArray(p.standings) ? p.standings : [] })));
      if (workflowRes.error) {
        setWorkflowPhase(null);
        addToast(`Impossible de vérifier la phase officielle : ${workflowRes.error.message}`, 'error');
      } else {
        setWorkflowPhase(workflowRes.data?.phase ?? null);
      }
    } catch (err) {
      console.error('Failed to load standings data:', err);
      addToast('Erreur de chargement des résultats', 'error');
    } finally {
      if (mountedRef.current) setLoading(false);
    }
  }, [supabase, addToast]);

  useEffect(() => { if (selectedComp) loadData(selectedComp); }, [selectedComp, loadData]);

  // Realtime: live matches + publications
  useEffect(() => {
    if (!selectedComp) return;
    const channel = supabase
      .channel(`standings-publication-${selectedComp}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'kyorugi_match_pairings', filter: `competition_id=eq.${selectedComp}` }, () => loadData(selectedComp))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'competition_standings_publications', filter: `competition_id=eq.${selectedComp}` }, () => loadData(selectedComp))
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [supabase, selectedComp, loadData]);

  const categories = useMemo<CategoryStanding[]>(() => {
    const groups = new Map<string, PairingRow[]>();
    pairings.forEach((p) => {
      const k = categoryKey(p);
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k)!.push(p);
    });
    return [...groups.values()].map(computeCategoryStanding).sort((a, b) => a.label.localeCompare(b.label));
  }, [pairings]);

  const pubByKey = useMemo(() => {
    const m = new Map<string, Publication>();
    publications.forEach((p) => m.set(p.category_key, p));
    return m;
  }, [publications]);

  const isReady = (c: CategoryStanding) => c.total_matches > 0 && c.completed_matches === c.total_matches;

  const visibleCategories = categories.filter((c) => {
    const pub = pubByKey.get(c.key);
    const frozen = !!pub?.is_frozen;
    if (filter === 'frozen' && !frozen) return false;
    if (filter === 'provisional' && frozen) return false;
    if (filter === 'ready' && (frozen || !isReady(c))) return false;
    if (search) {
      const q = search.toLowerCase();
      const hit = c.label.toLowerCase().includes(q) || c.entries.some((e) => e.athlete_name.toLowerCase().includes(q) || e.athlete_club.toLowerCase().includes(q));
      if (!hit) return false;
    }
    return true;
  });

  const kpis = useMemo(() => {
    const frozen = categories.filter((c) => pubByKey.get(c.key)?.is_frozen).length;
    const ready = categories.filter((c) => !pubByKey.get(c.key)?.is_frozen && isReady(c)).length;
    return { total: categories.length, frozen, ready, provisional: categories.length - frozen };
  }, [categories, pubByKey]);

  const publishCategory = async (cat: CategoryStanding) => {
    if (workflowPhase !== 'published') {
      addToast('La publication des catégories exige d’abord la transition officielle de la compétition.', 'error');
      return;
    }
    if (!user) return;
    setBusyKey(cat.key);
    try {
      const now = new Date().toISOString();
      const snapshot = cat.entries;

      const { error: pubErr } = await supabase
        .from('competition_standings_publications')
        .upsert({
          competition_id: selectedComp,
          discipline: 'Kyorugi',
          category_key: cat.key,
          category_label: cat.label,
          weight_category: cat.weight_category,
          age_category: cat.age_category,
          gender: cat.gender,
          status: 'published',
          is_frozen: true,
          standings: snapshot,
          matches_count: cat.completed_matches,
          frozen_at: now,
          published_at: now,
          published_by: user.id,
          unfrozen_at: null,
          unfrozen_by: null,
          unfreeze_reason: null,
        }, { onConflict: 'competition_id,discipline,category_key' });
      if (pubErr) throw pubErr;

      // Write official medals/ranks into kyorugi_final_results
      const rows = snapshot.map((e) => ({
        competition_id: selectedComp,
        registration_id: crypto.randomUUID(),
        category_name: cat.label,
        athlete_name: e.athlete_name,
        athlete_club: e.athlete_club,
        athlete_gender: cat.gender,
        weight_category: cat.weight_category,
        age_category: cat.age_category,
        final_rank: e.rank,
        medal: e.medal,
        ranking_points_awarded: RANK_POINTS[e.rank] ?? 0,
        notes: 'Classement officiel publié par la fédération',
        published_at: now,
        published_by: user.id,
      }));

      // Replace previous official rows of this category
      const { error: delErr } = await supabase
        .from('kyorugi_final_results')
        .delete()
        .eq('competition_id', selectedComp)
        .eq('category_name', cat.label);
      if (delErr) throw delErr;
      if (rows.length > 0) {
        const { error: insErr } = await supabase.from('kyorugi_final_results').insert(rows);
        if (insErr) throw insErr;
      }

      addToast(`Classement officiel publié et gelé — ${cat.label}`, 'success');
      await loadData(selectedComp);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erreur lors de la publication';
      console.error('Publish failed:', err);
      addToast(msg, 'error');
    } finally {
      if (mountedRef.current) { setBusyKey(null); setConfirmCat(null); }
    }
  };

  const publishAllReady = async () => {
    if (workflowPhase !== 'published') {
      addToast('La publication des catégories exige d’abord la transition officielle de la compétition.', 'error');
      return;
    }
    const targets = categories.filter((c) => !pubByKey.get(c.key)?.is_frozen && isReady(c));
    for (const c of targets) {
      await publishCategory(c);
    }
  };

  const unfreezeCategory = async (pub: Publication) => {
    if (workflowPhase !== 'published') {
      addToast('Le dégel des classements est verrouillé avant la publication officielle.', 'error');
      return;
    }
    if (!user || !unfreezeReason.trim()) return;
    setBusyKey(pub.category_key);
    try {
      const { error } = await supabase
        .from('competition_standings_publications')
        .update({
          is_frozen: false,
          status: 'unfrozen',
          unfrozen_at: new Date().toISOString(),
          unfrozen_by: user.id,
          unfreeze_reason: unfreezeReason.trim(),
        })
        .eq('id', pub.id);
      if (error) throw error;
      addToast('Catégorie dégelée — le classement redevient provisoire', 'info');
      await loadData(selectedComp);
    } catch (err: unknown) {
      addToast(err instanceof Error ? err.message : 'Erreur lors du dégel', 'error');
    } finally {
      if (mountedRef.current) { setBusyKey(null); setUnfreezeCat(null); setUnfreezeReason(''); }
    }
  };

  if (!canAccess) {
    return (
      <div className="min-h-screen bg-gray-50">
        <TopBar />
        <div className="flex flex-col items-center justify-center min-h-[60vh] gap-4">
          <Shield size={48} className="text-red-400" />
          <h2 className="text-xl font-semibold text-gray-700">Accès réservé à la Fédération</h2>
          <p className="text-gray-500 text-sm">Vous n&apos;avez pas les droits nécessaires pour accéder à cette page.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      {confirmCat && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md p-6">
            <div className="flex items-start gap-3 mb-4">
              <div className="p-2.5 rounded-xl bg-green-50 border border-green-100"><Lock size={20} className="text-green-600" /></div>
              <div className="flex-1">
                <h3 className="font-semibold text-gray-900">Publier et figer le classement</h3>
                <p className="text-sm text-gray-500 mt-1">
                  <strong>{confirmCat.label}</strong> — les médailles seront officielles et les résultats de combat de cette catégorie seront verrouillés.
                </p>
              </div>
              <button onClick={() => setConfirmCat(null)} className="text-gray-400 hover:text-gray-600"><X size={18} /></button>
            </div>
            <ul className="text-sm text-gray-700 space-y-1 mb-5">
              {confirmCat.entries.filter((e) => e.medal).map((e) => (
                <li key={e.athlete_name}>{MEDAL_UI[e.medal as 'gold' | 'silver' | 'bronze'].emoji} {e.athlete_name} <span className="text-gray-400">· {e.athlete_club || '—'}</span></li>
              ))}
            </ul>
            <div className="flex gap-3 justify-end">
              <button onClick={() => setConfirmCat(null)} className="px-4 py-2 text-sm font-medium text-gray-600 bg-gray-100 hover:bg-gray-200 rounded-lg min-h-[44px]">Annuler</button>
              <button
                onClick={() => publishCategory(confirmCat)}
                disabled={workflowPhase !== 'published' || busyKey === confirmCat.key}
                className="px-4 py-2 text-sm font-medium text-white bg-green-600 hover:bg-green-700 rounded-lg disabled:opacity-50 min-h-[44px] flex items-center gap-2"
              >
                {busyKey === confirmCat.key && <Loader2 size={14} className="animate-spin" />} Publier & figer
              </button>
            </div>
          </div>
        </div>
      )}

      {unfreezeCat && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md p-6">
            <div className="flex items-start gap-3 mb-4">
              <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-100"><Unlock size={20} className="text-amber-600" /></div>
              <div className="flex-1">
                <h3 className="font-semibold text-gray-900">Dégeler le classement</h3>
                <p className="text-sm text-gray-500 mt-1">{unfreezeCat.category_label} — le classement redeviendra provisoire. Indiquez le motif (obligatoire).</p>
              </div>
              <button onClick={() => { setUnfreezeCat(null); setUnfreezeReason(''); }} className="text-gray-400 hover:text-gray-600"><X size={18} /></button>
            </div>
            <textarea
              value={unfreezeReason}
              onChange={(e) => setUnfreezeReason(e.target.value)}
              rows={3}
              placeholder="Motif du dégel (ex: réclamation acceptée)"
              className="w-full border border-gray-200 rounded-lg p-3 text-sm mb-4 focus:outline-none focus:ring-2 focus:ring-amber-300"
            />
            <div className="flex gap-3 justify-end">
              <button onClick={() => { setUnfreezeCat(null); setUnfreezeReason(''); }} className="px-4 py-2 text-sm font-medium text-gray-600 bg-gray-100 hover:bg-gray-200 rounded-lg min-h-[44px]">Annuler</button>
              <button
                onClick={() => unfreezeCategory(unfreezeCat)}
                disabled={workflowPhase !== 'published' || !unfreezeReason.trim() || busyKey === unfreezeCat.category_key}
                className="px-4 py-2 text-sm font-medium text-white bg-amber-600 hover:bg-amber-700 rounded-lg disabled:opacity-50 min-h-[44px]"
              >
                Dégeler
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
          <div>
            <div className="flex items-center gap-2 mb-1 flex-wrap">
              <Trophy size={22} className="text-orange-500" />
              <h1 className="text-xl font-bold text-gray-900">Classements Officiels — Publication & Gel</h1>
              <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-red-100 text-red-700 border border-red-200 flex items-center gap-1"><Shield size={10} /> Fédération</span>
            </div>
            <p className="text-sm text-gray-500">Vérifiez les résultats des combats en direct, puis publiez les classements et médailles officiels par catégorie en gelant le classement provisoire.</p>
          </div>
          <div className="flex items-center gap-2">
            <button onClick={() => loadData(selectedComp)} className="flex items-center gap-2 px-3 py-2 text-sm font-medium text-gray-600 bg-white border border-gray-200 rounded-lg hover:bg-gray-50 min-h-[44px]">
              <RefreshCw size={15} className={loading ? 'animate-spin' : ''} /> Actualiser
            </button>
            <button
              onClick={publishAllReady}
              disabled={workflowPhase !== 'published' || kpis.ready === 0 || busyKey !== null}
              className="flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-green-600 hover:bg-green-700 rounded-lg disabled:opacity-50 disabled:cursor-not-allowed min-h-[44px]"
            >
              <Lock size={15} /> Publier les catégories terminées ({kpis.ready})
            </button>
          </div>
        </div>

        {workflowPhase !== 'published' && (
          <div className="flex items-center gap-2 p-3 mb-5 bg-amber-50 border border-amber-200 rounded-xl text-sm text-amber-800">
            <Shield size={16} className="shrink-0" />
            Les classements par catégorie restent provisoires jusqu’à la publication officielle des résultats.
          </div>
        )}

        <div className="bg-white rounded-xl border border-gray-200 p-4 mb-5 shadow-sm">
          <div className="flex flex-col sm:flex-row sm:items-center gap-3">
            <label htmlFor="comp-select" className="text-sm font-semibold text-gray-700 shrink-0">Compétition :</label>
            <select
              id="comp-select"
              value={selectedComp}
              onChange={(e) => setSelectedComp(e.target.value)}
              className="flex-1 border border-gray-200 rounded-lg px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-orange-300 min-h-[44px]"
            >
              {competitions.length === 0 && <option value="">Aucune compétition</option>}
              {competitions.map((c) => (
                <option key={c.id} value={c.id}>{c.name}{c.city ? ` — ${c.city}` : ''}</option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-5">
          {[
            { label: 'Catégories', value: kpis.total, cls: 'bg-blue-50 text-blue-700' },
            { label: 'Prêtes à publier', value: kpis.ready, cls: 'bg-green-50 text-green-700' },
            { label: 'Provisoires', value: kpis.provisional, cls: 'bg-amber-50 text-amber-700' },
            { label: 'Gelées (officielles)', value: kpis.frozen, cls: 'bg-slate-100 text-slate-700' },
          ].map((k) => (
            <div key={k.label} className={`rounded-xl p-4 ${k.cls}`}>
              <div className="text-2xl font-bold">{k.value}</div>
              <div className="text-xs font-medium mt-1">{k.label}</div>
            </div>
          ))}
        </div>

        <div className="flex flex-col md:flex-row gap-3 mb-5">
          <div className="relative flex-1">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Rechercher une catégorie, un athlète ou un club…"
              className="w-full pl-9 pr-3 py-2 border border-gray-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-orange-300 min-h-[44px]"
            />
          </div>
          <div className="flex gap-2 flex-wrap">
            {([['all', 'Toutes'], ['ready', 'Prêtes'], ['provisional', 'Provisoires'], ['frozen', 'Gelées']] as const).map(([k, l]) => (
              <button
                key={k}
                onClick={() => setFilter(k)}
                className={`px-3 py-2 rounded-lg text-sm font-medium border min-h-[44px] ${filter === k ? 'bg-orange-500 text-white border-orange-500' : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'}`}
              >
                {l}
              </button>
            ))}
          </div>
        </div>

        {loading && categories.length === 0 ? (
          <div className="flex items-center justify-center py-16 text-gray-400 gap-2"><Loader2 className="animate-spin" size={18} /> Chargement…</div>
        ) : visibleCategories.length === 0 ? (
          <div className="bg-white border border-gray-200 rounded-xl p-10 text-center text-sm text-gray-500">
            <Swords size={32} className="mx-auto mb-3 text-gray-300" />
            Aucune catégorie à afficher. Générez des pairings Kyorugi pour cette compétition.
          </div>
        ) : (
          <div className="space-y-4">
            {visibleCategories.map((cat) => {
              const pub = pubByKey.get(cat.key);
              const frozen = !!pub?.is_frozen;
              const ready = isReady(cat);
              const entries = frozen && pub ? pub.standings : cat.entries;
              const drift = frozen && pub ? JSON.stringify(pub.standings.map((e) => e.athlete_name)) !== JSON.stringify(cat.entries.map((e) => e.athlete_name)) : false;
              return (
                <div key={cat.key} className={`bg-white rounded-xl border shadow-sm overflow-hidden ${frozen ? 'border-green-300' : 'border-gray-200'}`}>
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 border-b border-gray-100">
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="font-semibold text-gray-900">{cat.label}</h3>
                        {frozen ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-green-100 text-green-700 border border-green-200"><Lock size={11} /> Officiel · gelé</span>
                        ) : ready ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-blue-100 text-blue-700 border border-blue-200"><CheckCircle2 size={11} /> Prêt à publier</span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-amber-100 text-amber-700 border border-amber-200"><Clock size={11} /> Provisoire</span>
                        )}
                      </div>
                      <p className="text-xs text-gray-500 mt-1">
                        {cat.format === 'knockout' ? 'Élimination directe' : 'Poule'} · {cat.completed_matches}/{cat.total_matches} combats terminés
                        {frozen && pub ? ` · gelé le ${new Date(pub.frozen_at).toLocaleString('fr-FR')}` : ''}
                        {!frozen && pub?.unfreeze_reason ? ` · dégelé: ${pub.unfreeze_reason}` : ''}
                      </p>
                    </div>
                    <div className="flex gap-2">
                      {frozen && pub ? (
                        <button onClick={() => setUnfreezeCat(pub)} disabled={workflowPhase !== 'published'} className="flex items-center gap-2 px-3 py-2 text-sm font-medium text-amber-700 bg-amber-50 border border-amber-200 rounded-lg hover:bg-amber-100 disabled:opacity-40 disabled:cursor-not-allowed min-h-[44px]">
                          <Unlock size={14} /> Dégeler
                        </button>
                      ) : (
                        <button
                          onClick={() => setConfirmCat(cat)}
                          disabled={workflowPhase !== 'published' || !ready || busyKey === cat.key}
                          title={workflowPhase !== 'published' ? 'La phase officielle « Publié » est requise' : ready ? '' : 'Tous les combats doivent être terminés'}
                          className="flex items-center gap-2 px-3 py-2 text-sm font-semibold text-white bg-green-600 hover:bg-green-700 rounded-lg disabled:opacity-40 disabled:cursor-not-allowed min-h-[44px]"
                        >
                          <Lock size={14} /> Publier & figer
                        </button>
                      )}
                    </div>
                  </div>

                  {drift && (
                    <div className="flex items-center gap-2 px-4 py-2 bg-amber-50 text-amber-800 text-xs border-b border-amber-100">
                      <AlertTriangle size={13} /> Les résultats en direct diffèrent du classement gelé. Le classement officiel reste inchangé.
                    </div>
                  )}

                  {entries.length === 0 ? (
                    <div className="p-4 text-sm text-gray-400">Aucun athlète.</div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-sm">
                        <thead className="bg-gray-50 text-xs text-gray-500">
                          <tr>
                            <th className="text-left px-4 py-2 w-16">Rang</th>
                            <th className="text-left px-4 py-2">Athlète</th>
                            <th className="text-left px-4 py-2">Club</th>
                            <th className="text-center px-4 py-2">V</th>
                            <th className="text-center px-4 py-2">D</th>
                            <th className="text-left px-4 py-2">Médaille</th>
                          </tr>
                        </thead>
                        <tbody>
                          {entries.map((e) => (
                            <tr key={`${cat.key}-${e.athlete_name}`} className="border-t border-gray-100">
                              <td className="px-4 py-2 font-semibold text-gray-700">{e.rank}</td>
                              <td className="px-4 py-2 text-gray-900">{e.athlete_name}</td>
                              <td className="px-4 py-2 text-gray-500">{e.athlete_club || '—'}</td>
                              <td className="px-4 py-2 text-center text-green-700">{e.wins}</td>
                              <td className="px-4 py-2 text-center text-red-600">{e.losses}</td>
                              <td className="px-4 py-2">
                                {e.medal ? (
                                  <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold border ${MEDAL_UI[e.medal].cls}`}>
                                    <Medal size={11} /> {MEDAL_UI[e.medal].emoji} {MEDAL_UI[e.medal].label}{!frozen ? ' (prov.)' : ''}
                                  </span>
                                ) : <span className="text-gray-300">—</span>}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
