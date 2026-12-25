'use client';
import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import Link from '@/lib/next-compat/link';
import AppLogo from '@/components/ui/AppLogo';
import { getStandardFooterText } from '@/lib/footerBranding';
import { createClient } from '@/lib/supabase/client';
import { Trophy, Medal, Swords, Star, Zap, Search, RefreshCw, Loader2, Calendar, MapPin, GitBranch, ListChecks, LogIn, Users, CheckCircle2 } from 'lucide-react';

export const dynamic = 'force-dynamic';

// ─── Types ────────────────────────────────────────────────────────────────────

type TabKey = 'athletes' | 'brackets' | 'scores' | 'standings';
type DisciplineKey = 'kyorugi' | 'poomsae' | 'casse';

interface Competition {
  id: string;
  name: string;
  city: string | null;
  date_start: string | null;
  status: string;
}

interface PublishedBracket {
  id: string;
  discipline: DisciplineKey;
  category_name: string;
  total_athletes: number;
  published_at: string | null;
}

interface Pairing {
  id: string;
  discipline: DisciplineKey;
  category: string;
  round_number: number;
  match_number: number;
  athlete1_name: string;
  athlete1_club: string | null;
  athlete2_name: string | null;
  athlete2_club: string | null;
  is_bye: boolean;
  status: string;
  winner_name: string | null;
  score_athlete1: string | null;
  score_athlete2: string | null;
  tatami: string | null;
}

interface Standing {
  discipline: string;
  category_name: string;
  athlete_name: string;
  club_name: string;
  final_rank: number | null;
  medal: 'gold' | 'silver' | 'bronze' | null;
  total_score: number | null;
  is_live?: boolean;
  wins?: number;
}

interface ResultsSettings {
  is_listed: boolean;
  show_brackets: boolean;
  show_schedule: boolean;
  show_scores: boolean;
  show_standings: boolean;
}

const DEFAULT_SETTINGS: ResultsSettings = {
  is_listed: true,
  show_brackets: true,
  show_schedule: true,
  show_scores: true,
  show_standings: true,
};

interface RegisteredAthlete {
  id: string;
  athlete_name: string;
  athlete_club: string;
  weight_category: string;
  age_category: string;
  gender: string;
  discipline: DisciplineKey;
  registration_status: string;
}

// ─── Config ───────────────────────────────────────────────────────────────────

const DISCIPLINES: Record<DisciplineKey, { label: string; badge: string; icon: React.ReactNode }> = {
  kyorugi: { label: 'Kyorugi', badge: 'bg-red-50 text-red-700 border-red-200', icon: <Swords size={13} /> },
  poomsae: { label: 'Poomsae', badge: 'bg-purple-50 text-purple-700 border-purple-200', icon: <Star size={13} /> },
  casse: { label: 'Casse', badge: 'bg-amber-50 text-amber-700 border-amber-200', icon: <Zap size={13} /> },
};

const MEDAL_STYLE: Record<string, string> = {
  gold: 'bg-yellow-100 text-yellow-800 border-yellow-300',
  silver: 'bg-slate-100 text-slate-700 border-slate-300',
  bronze: 'bg-orange-100 text-orange-800 border-orange-300',
};

const MEDAL_LABEL: Record<string, string> = { gold: 'Or', silver: 'Argent', bronze: 'Bronze' };

const normalizeDiscipline = (d: string): DisciplineKey => {
  const v = (d ?? '').toLowerCase();
  if (v.startsWith('poom')) return 'poomsae';
  if (v.startsWith('cass')) return 'casse';
  return 'kyorugi';
};

const formatDate = (d: string | null): string => {
  if (!d) return '';
  const dt = new Date(d);
  if (isNaN(dt.getTime())) return '';
  return dt.toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric', timeZone: 'UTC' });
};

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function PublicResultsPage() {
  const supabase = useMemo(() => createClient(), []);

  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [selectedId, setSelectedId] = useState<string>('');
  const [brackets, setBrackets] = useState<PublishedBracket[]>([]);
  const [pairings, setPairings] = useState<Pairing[]>([]);
  const [standings, setStandings] = useState<Standing[]>([]);
  const [registrations, setRegistrations] = useState<RegisteredAthlete[]>([]);
  const [weightFilter, setWeightFilter] = useState('all');
  const [ageFilter, setAgeFilter] = useState('all');
  const [genderFilter, setGenderFilter] = useState('all');
  const [loadingComps, setLoadingComps] = useState(true);
  const [loadingData, setLoadingData] = useState(false);
  const [settingsByComp, setSettingsByComp] = useState<Record<string, ResultsSettings>>({});
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<TabKey>('athletes');
  const [disciplineFilter, setDisciplineFilter] = useState<'all' | DisciplineKey>('all');
  const [search, setSearch] = useState('');
  const [liveStatus, setLiveStatus] = useState<'connecting' | 'live' | 'offline'>('connecting');
  const [lastUpdate, setLastUpdate] = useState<string>('');
  const selectedIdRef = useRef<string>('');

  // Load competitions that have published content
  const loadCompetitions = useCallback(
    async (silent = false) => {
      if (!silent) setLoadingComps(true);
      setError(null);
      try {
        const [bracketRes, standingRes, regIdsRes] = await Promise.all([
          supabase
            .from('bracket_generation_sessions')
            .select('competition_id')
            .not('competition_id', 'is', null),
          supabase.from('official_final_standings').select('competition_id'),
          supabase
            .from('competition_athlete_registrations')
            .select('competition_id')
            .eq('registration_status', 'approved')
            .not('competition_id', 'is', null),
        ]);
        const ids = new Set<string>();
        (regIdsRes.data ?? []).forEach((r: { competition_id: string | null }) => {
          if (r.competition_id) ids.add(r.competition_id);
        });
        (bracketRes.data ?? []).forEach((r: { competition_id: string | null }) => {
          if (r.competition_id) ids.add(r.competition_id);
        });
        (standingRes.data ?? []).forEach((r: { competition_id: string | null }) => {
          if (r.competition_id) ids.add(r.competition_id);
        });

        if (ids.size === 0) {
          setCompetitions([]);
          setSelectedId('');
          return;
        }

        const { data, error: compErr } = await supabase
          .from('competitions')
          .select('id, name, city, date_start, status')
          .in('id', Array.from(ids))
          .order('date_start', { ascending: false });
        if (compErr) throw compErr;

        const { data: settingsRows } = await supabase
          .from('public_results_settings')
          .select('competition_id, is_listed, show_brackets, show_schedule, show_scores, show_standings');
        const settingsMap: Record<string, ResultsSettings> = {};
        (settingsRows ?? []).forEach((s: ResultsSettings & { competition_id: string }) => {
          settingsMap[s.competition_id] = {
            is_listed: s.is_listed,
            show_brackets: s.show_brackets,
            show_schedule: s.show_schedule,
            show_scores: s.show_scores,
            show_standings: s.show_standings,
          };
        });
        setSettingsByComp(settingsMap);

        const list = ((data ?? []) as Competition[]).filter((c) => settingsMap[c.id]?.is_listed !== false);
        setCompetitions(list);
        setSelectedId((prev) => (prev && list.some((c) => c.id === prev) ? prev : list[0]?.id || ''));
      } catch (e) {
        if (!silent) setError('Impossible de charger les compétitions. Veuillez réessayer.');
      } finally {
        if (!silent) setLoadingComps(false);
      }
    },
    [supabase]
  );

  useEffect(() => {
    loadCompetitions();
  }, [loadCompetitions]);

  const loadCompetitionData = useCallback(
    async (competitionId: string, silent = false) => {
      if (!competitionId) return;
      if (!silent) setLoadingData(true);
      setError(null);
      try {
        const [bracketRes, kRes, pRes, cRes, stRes, regRes] = await Promise.all([
          supabase
            .from('bracket_generation_sessions')
            .select('id, discipline, category_name, total_athletes, published_at, status')
            .eq('competition_id', competitionId)
            .or('status.eq.published,published_at.not.is.null')
            .order('discipline')
            .order('category_name'),
          supabase
            .from('kyorugi_match_pairings')
            .select('*')
            .eq('competition_id', competitionId)
            .order('round_number')
            .order('match_number'),
          supabase
            .from('poomsae_match_pairings')
            .select('*')
            .eq('competition_id', competitionId)
            .order('round_number')
            .order('match_number'),
          supabase
            .from('casse_match_pairings')
            .select('*')
            .eq('competition_id', competitionId)
            .order('round_number')
            .order('match_number'),
          supabase
            .from('official_final_standings')
            .select('discipline, category_name, athlete_name, club_name, final_rank, medal, total_score')
            .eq('competition_id', competitionId)
            .order('final_rank', { ascending: true }),
          supabase
            .from('competition_athlete_registrations')
            .select('id, athlete_name, athlete_club, weight_category, age_category, gender, discipline, registration_status')
            .eq('competition_id', competitionId)
            .eq('registration_status', 'approved')
            .order('athlete_name'),
        ]);

        setRegistrations(
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          ((regRes.data ?? []) as any[]).map((r) => ({
            id: r.id,
            athlete_name: r.athlete_name ?? '',
            athlete_club: r.athlete_club ?? '',
            weight_category: r.weight_category ?? '',
            age_category: r.age_category ?? '',
            gender: r.gender ?? '',
            discipline: normalizeDiscipline(r.discipline ?? ''),
            registration_status: r.registration_status ?? 'approved',
          }))
        );

        setBrackets(
          ((bracketRes.data ?? []) as Array<PublishedBracket>).map((b) => ({
            id: b.id,
            discipline: normalizeDiscipline(b.discipline),
            category_name: b.category_name,
            total_athletes: b.total_athletes,
            published_at: b.published_at,
          }))
        );

        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const mapRows = (rows: any[] | null, discipline: DisciplineKey): Pairing[] =>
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
            athlete1_club: r.athlete1_club ?? null,
            athlete2_name: r.athlete2_name ?? null,
            athlete2_club: r.athlete2_club ?? null,
            is_bye: !!r.is_bye,
            status: r.status ?? 'pending',
            winner_name: r.winner_name || null,
            score_athlete1: r.score_athlete1 || null,
            score_athlete2: r.score_athlete2 || null,
            tatami: r.tatami ?? null,
          }));

        setPairings([
          ...mapRows(kRes.data, 'kyorugi'),
          ...mapRows(pRes.data, 'poomsae'),
          ...mapRows(cRes.data, 'casse'),
        ]);
        setStandings((stRes.data ?? []) as Standing[]);
      } catch (e) {
        if (!silent) setError('Impossible de charger les résultats. Veuillez réessayer.');
      } finally {
        if (!silent) setLoadingData(false);
      }
    },
    [supabase]
  );

  useEffect(() => {
    selectedIdRef.current = selectedId;
    if (selectedId) loadCompetitionData(selectedId);
  }, [selectedId, loadCompetitionData]);

  // Realtime: push published bracket, score, standing and visibility changes
  useEffect(() => {
    let dataTimer: ReturnType<typeof setTimeout> | null = null;
    let compTimer: ReturnType<typeof setTimeout> | null = null;

    const stamp = () => {
      setLastUpdate(new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' }));
    };

    const scheduleDataRefresh = () => {
      if (dataTimer) clearTimeout(dataTimer);
      dataTimer = setTimeout(() => {
        const id = selectedIdRef.current;
        if (id) loadCompetitionData(id, true).then(stamp);
      }, 400);
    };

    const scheduleFullRefresh = () => {
      if (compTimer) clearTimeout(compTimer);
      compTimer = setTimeout(() => {
        loadCompetitions(true).then(() => {
          const id = selectedIdRef.current;
          if (id) loadCompetitionData(id, true);
          stamp();
        });
      }, 400);
    };

    const dataTables = [
      'kyorugi_match_pairings',
      'poomsae_match_pairings',
      'casse_match_pairings',
      'kyorugi_final_results',
      'poomsae_final_results',
      'casse_final_results',
    ];
    const structureTables = ['bracket_generation_sessions', 'public_results_settings', 'competition_athlete_registrations'];

    let channel = supabase.channel('public-results-live');
    dataTables.forEach((table) => {
      channel = channel.on('postgres_changes', { event: '*', schema: 'public', table }, scheduleDataRefresh);
    });
    structureTables.forEach((table) => {
      channel = channel.on('postgres_changes', { event: '*', schema: 'public', table }, scheduleFullRefresh);
    });

    channel.subscribe((status) => {
      if (status === 'SUBSCRIBED') setLiveStatus('live');
      else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') setLiveStatus('offline');
    });

    return () => {
      if (dataTimer) clearTimeout(dataTimer);
      if (compTimer) clearTimeout(compTimer);
      supabase.removeChannel(channel);
    };
  }, [supabase, loadCompetitions, loadCompetitionData]);

  const selectedComp = competitions.find((c) => c.id === selectedId) ?? null;
  const visibility = settingsByComp[selectedId] ?? DEFAULT_SETTINGS;
  const q = search.trim().toLowerCase();

  const matchesSearch = (...values: Array<string | null | undefined>) =>
    !q || values.some((v) => (v ?? '').toLowerCase().includes(q));

  // Only show pairings for disciplines that have a published bracket
  const publishedDisciplines = useMemo(() => new Set(brackets.map((b) => b.discipline)), [brackets]);

  const visibleBracketPairings = useMemo(
    () =>
      !visibility.show_brackets
        ? []
        : pairings.filter(
            (p) =>
              publishedDisciplines.has(p.discipline) &&
              (disciplineFilter === 'all' || p.discipline === disciplineFilter) &&
              matchesSearch(p.athlete1_name, p.athlete2_name, p.athlete1_club, p.athlete2_club, p.category)
          ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [pairings, publishedDisciplines, disciplineFilter, q, visibility.show_brackets]
  );

  const finalScores = useMemo(
    () =>
      !visibility.show_scores
        ? []
        : pairings.filter(
            (p) =>
              p.status === 'completed' &&
              !p.is_bye &&
              (disciplineFilter === 'all' || p.discipline === disciplineFilter) &&
              matchesSearch(p.athlete1_name, p.athlete2_name, p.winner_name, p.athlete1_club, p.athlete2_club, p.category)
          ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [pairings, disciplineFilter, q, visibility.show_scores]
  );

  const groupBy = <T,>(items: T[], keyFn: (i: T) => string): Array<[string, T[]]> => {
    const map = new Map<string, T[]>();
    items.forEach((i) => {
      const k = keyFn(i);
      map.set(k, [...(map.get(k) ?? []), i]);
    });
    return Array.from(map.entries());
  };

  const weightOptions = useMemo(
    () => Array.from(new Set(registrations.map((r) => r.weight_category).filter(Boolean))).sort((a, b) => a.localeCompare(b, 'fr', { numeric: true })),
    [registrations]
  );
  const ageOptions = useMemo(
    () => Array.from(new Set(registrations.map((r) => r.age_category).filter(Boolean))).sort((a, b) => a.localeCompare(b, 'fr')),
    [registrations]
  );

  useEffect(() => {
    setWeightFilter('all');
    setAgeFilter('all');
    setGenderFilter('all');
  }, [selectedId]);

  const visibleRegistrations = useMemo(
    () =>
      registrations.filter(
        (r) =>
          (disciplineFilter === 'all' || r.discipline === disciplineFilter) &&
          (weightFilter === 'all' || r.weight_category === weightFilter) &&
          (ageFilter === 'all' || r.age_category === ageFilter) &&
          (genderFilter === 'all' || r.gender === genderFilter) &&
          matchesSearch(r.athlete_name, r.athlete_club, r.weight_category, r.age_category)
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [registrations, disciplineFilter, weightFilter, ageFilter, genderFilter, q]
  );

  const groupedRegistrations = useMemo(
    () =>
      groupBy(
        visibleRegistrations,
        (r) => `${r.discipline}||${[r.weight_category, r.age_category, r.gender === 'F' ? 'Femmes' : r.gender === 'H' ? 'Hommes' : r.gender].filter(Boolean).join(' · ') || 'Général'}`
      ),
    [visibleRegistrations]
  );

  const groupedBrackets = useMemo(
    () => groupBy(visibleBracketPairings, (p) => `${p.discipline}||${p.category || 'Général'}`),
    [visibleBracketPairings]
  );

  // Live standings are computed from saved match results, so they change the moment a score is saved.
  // Official published standings take priority for any category that already has them.
  const liveStandings = useMemo<Standing[]>(() => {
    interface Acc {
      name: string;
      club: string;
      wins: number;
      played: number;
      maxRound: number;
      eliminated: boolean;
    }
    const groups = new Map<string, Map<string, Acc>>();
    const touch = (p: Pairing, name: string | null, club: string | null): Acc | null => {
      if (!name) return null;
      const key = `${p.discipline}||${p.category || 'Général'}`;
      let rows = groups.get(key);
      if (!rows) {
        rows = new Map();
        groups.set(key, rows);
      }
      let a = rows.get(name);
      if (!a) {
        a = { name, club: club ?? '', wins: 0, played: 0, maxRound: 0, eliminated: false };
        rows.set(name, a);
      }
      a.maxRound = Math.max(a.maxRound, p.round_number);
      return a;
    };

    pairings.forEach((p) => {
      const a1 = touch(p, p.athlete1_name, p.athlete1_club);
      const a2 = p.is_bye ? null : touch(p, p.athlete2_name, p.athlete2_club);
      if (p.status !== 'completed' || !p.winner_name) return;
      [a1, a2].forEach((a) => {
        if (!a) return;
        a.played += 1;
        if (a.name === p.winner_name) {
          if (!p.is_bye) a.wins += 1;
        } else {
          a.eliminated = true;
        }
      });
    });

    const out: Standing[] = [];
    groups.forEach((rows, key) => {
      const [disc, cat] = key.split('||');
      const list = Array.from(rows.values()).filter((a) => a.played > 0);
      list.sort(
        (x, y) =>
          Number(x.eliminated) - Number(y.eliminated) ||
          y.wins - x.wins ||
          y.maxRound - x.maxRound ||
          x.name.localeCompare(y.name)
      );
      list.forEach((a, idx) => {
        out.push({
          discipline: disc,
          category_name: cat,
          athlete_name: a.name,
          club_name: a.club,
          final_rank: idx + 1,
          medal: null,
          total_score: a.wins,
          is_live: true,
          wins: a.wins,
        });
      });
    });
    return out;
  }, [pairings]);

  const visibleStandings = useMemo<Standing[]>(() => {
    if (!visibility.show_standings) return [];
    const catKey = (s: Standing) => `${normalizeDiscipline(s.discipline)}||${s.category_name || 'Général'}`;
    const officialKeys = new Set(standings.map(catKey));
    const merged = [...standings, ...liveStandings.filter((s) => !officialKeys.has(catKey(s)))];
    return merged.filter(
      (s) =>
        (disciplineFilter === 'all' || normalizeDiscipline(s.discipline) === disciplineFilter) &&
        matchesSearch(s.athlete_name, s.club_name, s.category_name)
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [standings, liveStandings, disciplineFilter, q, visibility.show_standings]);

  const groupedStandings = useMemo(
    () => groupBy(visibleStandings, (s) => `${normalizeDiscipline(s.discipline)}||${s.category_name || 'Général'}`),
    [visibleStandings]
  );

  const tabs: Array<{ key: TabKey; label: string; icon: React.ReactNode; count: number }> = [
    { key: 'athletes', label: 'Athlètes inscrits', icon: <Users size={15} />, count: visibleRegistrations.length },
    { key: 'brackets', label: 'Brackets', icon: <GitBranch size={15} />, count: visibleBracketPairings.length },
    { key: 'scores', label: 'Scores finaux', icon: <ListChecks size={15} />, count: finalScores.length },
    { key: 'standings', label: 'Classements', icon: <Trophy size={15} />, count: visibleStandings.length },
  ];

  const renderMatchRow = (p: Pairing, showScore: boolean) => {
    const a1Wins = !!p.winner_name && p.winner_name === p.athlete1_name;
    const a2Wins = !!p.winner_name && p.winner_name === p.athlete2_name;
    return (
      <div key={`${p.discipline}-${p.id}`} className="px-4 py-3 flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4">
        <div className="text-xs text-slate-500 w-28 shrink-0">
          Tour {p.round_number} · Match {p.match_number}
          {p.tatami && visibility.show_schedule ? <div className="text-slate-400">{p.tatami}</div> : null}
        </div>
        <div className="flex-1 grid grid-cols-1 sm:grid-cols-[1fr_auto_1fr] items-center gap-2">
          <div className={`text-sm ${a1Wins ? 'font-semibold text-slate-900' : 'text-slate-700'}`}>
            {p.athlete1_name || '—'}
            {p.athlete1_club ? <span className="block text-xs text-slate-400">{p.athlete1_club}</span> : null}
          </div>
          <div className="text-center text-sm font-semibold text-slate-800 tabular-nums">
            {p.is_bye ? (
              <span className="text-xs font-medium text-slate-400">BYE</span>
            ) : showScore && (p.score_athlete1 || p.score_athlete2) ? (
              `${p.score_athlete1 ?? '0'} – ${p.score_athlete2 ?? '0'}`
            ) : (
              <span className="text-xs font-medium text-slate-400">vs</span>
            )}
          </div>
          <div className={`text-sm sm:text-right ${a2Wins ? 'font-semibold text-slate-900' : 'text-slate-700'}`}>
            {p.is_bye ? '—' : p.athlete2_name || '—'}
            {!p.is_bye && p.athlete2_club ? <span className="block text-xs text-slate-400">{p.athlete2_club}</span> : null}
          </div>
        </div>
        <div className="sm:w-40 shrink-0 text-xs sm:text-right">
          {p.status === 'completed' && p.winner_name ? (
            <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
              <Trophy size={12} /> {p.winner_name}
            </span>
          ) : p.status === 'in_progress' ? (
            <span className="text-red-600 font-medium">En cours</span>
          ) : p.status === 'cancelled' ? (
            <span className="text-slate-400">Annulé</span>
          ) : (
            <span className="text-slate-400">À venir</span>
          )}
        </div>
      </div>
    );
  };

  const renderGroupHeader = (key: string) => {
    const [d, label] = key.split('||');
    const cfg = DISCIPLINES[d as DisciplineKey] ?? DISCIPLINES.kyorugi;
    return (
      <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center gap-2">
        <span className={`inline-flex items-center gap-1 text-xs font-medium px-2 py-0.5 rounded-full border ${cfg.badge}`}>
          {cfg.icon} {cfg.label}
        </span>
        <span className="text-sm font-semibold text-slate-800">{label}</span>
      </div>
    );
  };

  const emptyState = (title: string, text: string) => (
    <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
      <Trophy className="mx-auto text-slate-300 mb-3" size={36} />
      <p className="text-sm font-semibold text-slate-700">{title}</p>
      <p className="text-xs text-slate-500 mt-1">{text}</p>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="bg-white border-b border-slate-200">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 rounded">
            <AppLogo size={32} />
            <span className="text-sm font-semibold text-slate-900">TKD365 pro</span>
          </Link>
          <Link
            href="/sign-up-login-screen"
            className="inline-flex items-center gap-1.5 text-sm text-slate-600 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 rounded px-2 py-1"
          >
            <LogIn size={15} /> Se connecter
          </Link>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-8">
        <div className="mb-6">
          <h1 className="text-2xl font-bold text-slate-900">Résultats officiels</h1>
          <p className="text-sm text-slate-500 mt-1">
            Athlètes inscrits approuvés, brackets publiés, scores finaux et classements. Accès libre, sans connexion.
          </p>
          <div className="mt-2 inline-flex items-center gap-2 text-xs text-slate-500" aria-live="polite">
            <span
              className={`inline-block w-2 h-2 rounded-full ${
                liveStatus === 'live' ? 'bg-emerald-500 animate-pulse' : liveStatus === 'offline' ? 'bg-slate-400' : 'bg-amber-400'
              }`}
            />
            {liveStatus === 'live'
              ? `En direct${lastUpdate ? ` · mis à jour à ${lastUpdate}` : ''}`
              : liveStatus === 'offline' ?'Hors ligne · utilisez Actualiser' :'Connexion en direct…'}
          </div>
        </div>

        {error ? (
          <div role="alert" className="mb-4 bg-red-50 border border-red-200 text-red-700 text-sm rounded-lg px-4 py-3">
            {error}
          </div>
        ) : null}

        {loadingComps ? (
          <div className="flex items-center justify-center py-24 text-slate-400 gap-2">
            <Loader2 className="animate-spin" size={18} /> Chargement…
          </div>
        ) : competitions.length === 0 ? (
          emptyState('Aucun résultat publié pour le moment', 'Les brackets et classements apparaîtront ici dès leur publication officielle.')
        ) : (
          <>
            <div className="bg-white border border-slate-200 rounded-xl p-4 mb-4 flex flex-col lg:flex-row lg:items-end gap-3">
              <div className="flex-1">
                <label htmlFor="competition" className="block text-xs font-medium text-slate-600 mb-1">
                  Compétition
                </label>
                <select
                  id="competition"
                  value={selectedId}
                  onChange={(e) => setSelectedId(e.target.value)}
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-primary-500"
                >
                  {competitions.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="discipline" className="block text-xs font-medium text-slate-600 mb-1">
                  Discipline
                </label>
                <select
                  id="discipline"
                  value={disciplineFilter}
                  onChange={(e) => setDisciplineFilter(e.target.value as 'all' | DisciplineKey)}
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-primary-500"
                >
                  <option value="all">Toutes</option>
                  <option value="kyorugi">Kyorugi</option>
                  <option value="poomsae">Poomsae</option>
                  <option value="casse">Casse</option>
                </select>
              </div>
              <div className="lg:w-64">
                <label htmlFor="search" className="block text-xs font-medium text-slate-600 mb-1">
                  Rechercher
                </label>
                <div className="relative">
                  <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    id="search"
                    type="search"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Athlète, club, catégorie"
                    className="w-full border border-slate-300 rounded-lg pl-9 pr-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
                  />
                </div>
              </div>
              <button
                type="button"
                onClick={() => loadCompetitionData(selectedId)}
                disabled={loadingData}
                className="inline-flex items-center justify-center gap-1.5 border border-slate-300 rounded-lg px-3 py-2 text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500"
              >
                <RefreshCw size={14} className={loadingData ? 'animate-spin' : ''} /> Actualiser
              </button>
            </div>

            {selectedComp ? (
              <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-sm text-slate-600 mb-4">
                <span className="font-semibold text-slate-900">{selectedComp.name}</span>
                {selectedComp.date_start ? (
                  <span className="inline-flex items-center gap-1">
                    <Calendar size={14} /> {formatDate(selectedComp.date_start)}
                  </span>
                ) : null}
                {selectedComp.city ? (
                  <span className="inline-flex items-center gap-1">
                    <MapPin size={14} /> {selectedComp.city}
                  </span>
                ) : null}
              </div>
            ) : null}

            <div role="tablist" className="flex gap-1 border-b border-slate-200 mb-4 overflow-x-auto">
              {tabs.map((t) => (
                <button
                  key={t.key}
                  role="tab"
                  type="button"
                  aria-selected={tab === t.key}
                  onClick={() => setTab(t.key)}
                  className={`inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium border-b-2 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 ${
                    tab === t.key
                      ? 'border-primary-600 text-primary-700' :'border-transparent text-slate-500 hover:text-slate-800'
                  }`}
                >
                  {t.icon} {t.label}
                  <span className="text-xs bg-slate-100 text-slate-600 rounded-full px-1.5 py-0.5">{t.count}</span>
                </button>
              ))}
            </div>

            {loadingData ? (
              <div className="flex items-center justify-center py-16 text-slate-400 gap-2">
                <Loader2 className="animate-spin" size={18} /> Chargement…
              </div>
            ) : tab === 'athletes' ? (
              <>
                <div className="bg-white border border-slate-200 rounded-xl p-4 mb-4 grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label htmlFor="weight-filter" className="block text-xs font-medium text-slate-600 mb-1">
                      Catégorie de poids
                    </label>
                    <select
                      id="weight-filter"
                      value={weightFilter}
                      onChange={(e) => setWeightFilter(e.target.value)}
                      className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-primary-500"
                    >
                      <option value="all">Toutes</option>
                      {weightOptions.map((w) => (
                        <option key={w} value={w}>
                          {w}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="age-filter" className="block text-xs font-medium text-slate-600 mb-1">
                      Catégorie d’âge
                    </label>
                    <select
                      id="age-filter"
                      value={ageFilter}
                      onChange={(e) => setAgeFilter(e.target.value)}
                      className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-primary-500"
                    >
                      <option value="all">Toutes</option>
                      {ageOptions.map((a) => (
                        <option key={a} value={a}>
                          {a}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="gender-filter" className="block text-xs font-medium text-slate-600 mb-1">
                      Genre
                    </label>
                    <select
                      id="gender-filter"
                      value={genderFilter}
                      onChange={(e) => setGenderFilter(e.target.value)}
                      className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-primary-500"
                    >
                      <option value="all">Tous</option>
                      <option value="H">Hommes</option>
                      <option value="F">Femmes</option>
                    </select>
                  </div>
                </div>
                {groupedRegistrations.length === 0 ? (
                  emptyState('Aucun athlète inscrit', 'Les athlètes approuvés pour cette compétition apparaîtront ici.')
                ) : (
                  <div className="space-y-4">
                    {groupedRegistrations.map(([key, rows]) => (
                      <section key={key} className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                        {renderGroupHeader(key)}
                        <div className="overflow-x-auto">
                          <table className="w-full text-sm">
                            <thead>
                              <tr className="text-left text-xs text-slate-500 border-b border-slate-100">
                                <th className="px-4 py-2 font-medium">Athlète</th>
                                <th className="px-4 py-2 font-medium">Club</th>
                                <th className="px-4 py-2 font-medium">Poids</th>
                                <th className="px-4 py-2 font-medium">Âge</th>
                                <th className="px-4 py-2 font-medium text-right">Statut</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {rows.map((r) => (
                                <tr key={r.id}>
                                  <td className="px-4 py-2.5 font-medium text-slate-800">{r.athlete_name}</td>
                                  <td className="px-4 py-2.5 text-slate-500">{r.athlete_club || '—'}</td>
                                  <td className="px-4 py-2.5 text-slate-600">{r.weight_category || '—'}</td>
                                  <td className="px-4 py-2.5 text-slate-600">{r.age_category || '—'}</td>
                                  <td className="px-4 py-2.5 text-right">
                                    <span className="inline-flex items-center gap-1 text-xs font-medium px-2 py-0.5 rounded-full border bg-emerald-50 text-emerald-700 border-emerald-200">
                                      <CheckCircle2 size={12} /> Approuvé
                                    </span>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </section>
                    ))}
                  </div>
                )}
              </>
            ) : tab === 'brackets' ? (
              groupedBrackets.length === 0 ? (
                emptyState('Aucun bracket publié', 'Les brackets de cette compétition n’ont pas encore été publiés.')
              ) : (
                <div className="space-y-4">
                  {groupedBrackets.map(([key, rows]) => (
                    <section key={key} className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                      {renderGroupHeader(key)}
                      <div className="divide-y divide-slate-100">
                        {groupBy(rows, (r) => String(r.round_number))
                          .sort((a, b) => Number(a[0]) - Number(b[0]))
                          .map(([round, matches]) => (
                            <div key={round}>
                              <div className="px-4 py-1.5 text-xs font-semibold uppercase tracking-wide text-slate-400 bg-white">
                                Tour {round}
                              </div>
                              <div className="divide-y divide-slate-100">{matches.map((m) => renderMatchRow(m, true))}</div>
                            </div>
                          ))}
                      </div>
                    </section>
                  ))}
                </div>
              )
            ) : tab === 'scores' ? (
              finalScores.length === 0 ? (
                emptyState('Aucun score final', 'Les scores des combats terminés seront affichés ici.')
              ) : (
                <div className="space-y-4">
                  {groupBy(finalScores, (p) => `${p.discipline}||${p.category || 'Général'}`).map(([key, rows]) => (
                    <section key={key} className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                      {renderGroupHeader(key)}
                      <div className="divide-y divide-slate-100">{rows.map((m) => renderMatchRow(m, true))}</div>
                    </section>
                  ))}
                </div>
              )
            ) : groupedStandings.length === 0 ? (
              emptyState('Aucun classement', 'Les classements apparaîtront dès qu\'un score sera enregistré.')
            ) : (
              <div className="space-y-4">
                {groupedStandings.map(([key, rows]) => (
                  <section key={key} className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                    {renderGroupHeader(key)}
                    {rows.some((r) => r.is_live) ? (
                      <div className="px-4 py-1.5 text-xs text-red-600 bg-red-50 border-b border-red-100 flex items-center gap-1.5">
                        <span className="inline-block w-1.5 h-1.5 rounded-full bg-red-500 animate-pulse" />
                        Classement provisoire en direct · score = victoires
                      </div>
                    ) : null}
                    <div className="overflow-x-auto">
                      <table className="w-full text-sm">
                        <thead>
                          <tr className="text-left text-xs text-slate-500 border-b border-slate-100">
                            <th className="px-4 py-2 font-medium w-16">Rang</th>
                            <th className="px-4 py-2 font-medium">Athlète</th>
                            <th className="px-4 py-2 font-medium">Club</th>
                            <th className="px-4 py-2 font-medium text-right">Score</th>
                            <th className="px-4 py-2 font-medium text-right">Médaille</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {rows.map((s, idx) => (
                            <tr key={`${s.athlete_name}-${idx}`}>
                              <td className="px-4 py-2.5 font-semibold text-slate-800 tabular-nums">{s.final_rank ?? '—'}</td>
                              <td className="px-4 py-2.5 text-slate-800">{s.athlete_name}</td>
                              <td className="px-4 py-2.5 text-slate-500">{s.club_name || '—'}</td>
                              <td className="px-4 py-2.5 text-right text-slate-700 tabular-nums">
                                {s.total_score != null
                                  ? s.is_live
                                    ? `${s.total_score} V`
                                    : Number(s.total_score).toFixed(2)
                                  : '—'}
                              </td>
                              <td className="px-4 py-2.5 text-right">
                                {s.medal ? (
                                  <span className={`inline-flex items-center gap-1 text-xs font-medium px-2 py-0.5 rounded-full border ${MEDAL_STYLE[s.medal]}`}>
                                    <Medal size={12} /> {MEDAL_LABEL[s.medal]}
                                  </span>
                                ) : (
                                  <span className="text-slate-300">—</span>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </section>
                ))}
              </div>
            )}
          </>
        )}
      </main>

      <footer className="border-t border-slate-200 bg-white mt-10">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-5 text-xs text-slate-400 text-center">
          Résultats officiels publiés par la fédération · {getStandardFooterText()}
        </div>
      </footer>
    </div>
  );
}
