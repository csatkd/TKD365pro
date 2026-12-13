'use client';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from '@/lib/next-compat/link';
import { Swords, GitBranch, Wifi, WifiOff, ChevronRight, Trophy, ShieldCheck } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';

interface LiveProgressProps {
  userId: string | null;
  role: string | null;
  fullName: string | null;
  isSuperAdmin: boolean;
}

interface MatchRow {
  id: string;
  competition_id: string;
  round_name: string | null;
  match_number: number | null;
  tatami: number | null;
  red_athlete_id: string | null;
  red_name: string | null;
  red_club: string | null;
  red_score: number | null;
  blue_athlete_id: string | null;
  blue_name: string | null;
  blue_club: string | null;
  blue_score: number | null;
  winner_side: string | null;
  match_status: string;
  updated_at: string | null;
}

interface BracketMatchRow {
  id: string;
  competition_id: string | null;
  category_name: string | null;
  round_number: number;
  athlete1_name: string | null;
  athlete2_name: string | null;
  winner_name: string | null;
  status: string;
  updated_at: string | null;
}

interface BracketProgress {
  key: string;
  competitionId: string;
  competitionName: string;
  category: string;
  total: number;
  completed: number;
  inProgress: number;
  currentRound: number;
  champion: string | null;
}

interface Scope {
  isStaff: boolean;
  athleteIds: Set<string>;
  names: Set<string>;
  clubNames: Set<string>;
}

const MATCH_COLUMNS =
  'id, competition_id, round_name, match_number, tatami, red_athlete_id, red_name, red_club, red_score, blue_athlete_id, blue_name, blue_club, blue_score, winner_side, match_status, updated_at';
const BRACKET_COLUMNS =
  'id, competition_id, category_name, round_number, athlete1_name, athlete2_name, winner_name, status, updated_at';
const PAIRING_COLUMNS =
  'id, competition_id, weight_category, age_category, gender, round_number, match_number, tatami, athlete1_id, athlete1_name, athlete1_club, athlete2_id, athlete2_name, athlete2_club, score_athlete1, score_athlete2, winner_name, status, is_bye, updated_at';

interface PairingRow {
  id: string;
  competition_id: string | null;
  weight_category: string;
  age_category: string;
  gender: string;
  round_number: number;
  match_number: number | null;
  tatami: string | number | null;
  athlete1_id: string | null;
  athlete1_name: string | null;
  athlete1_club: string | null;
  athlete2_id: string | null;
  athlete2_name: string | null;
  athlete2_club: string | null;
  score_athlete1: string | number | null;
  score_athlete2: string | number | null;
  winner_name: string | null;
  status: string;
  is_bye: boolean;
  updated_at: string | null;
}

const norm = (s: string | null | undefined): string => (s ?? '').trim().toLowerCase();

function timeAgo(ts: string | null): string {
  if (!ts) return '';
  const diff = Math.max(0, Math.floor((Date.now() - new Date(ts).getTime()) / 1000));
  if (diff < 60) return `${diff}s`;
  if (diff < 3600) return `${Math.floor(diff / 60)}min`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h`;
  return `${Math.floor(diff / 86400)}j`;
}

export default function LiveCompetitionProgress({ userId, role, fullName, isSuperAdmin }: LiveProgressProps) {
  const isStaff = isSuperAdmin || role === 'federation' || role === 'ligue';
  const isCoach = role === 'coach';

  const [matches, setMatches] = useState<MatchRow[]>([]);
  const [bracketRows, setBracketRows] = useState<BracketMatchRow[]>([]);
  const [compNames, setCompNames] = useState<Record<string, string>>({});
  const [scope, setScope] = useState<Scope | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [connected, setConnected] = useState(false);
  const [lastEventAt, setLastEventAt] = useState<string | null>(null);
  const [, setTick] = useState(0);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // ── Resolve visibility scope (staff = everything, coach = own team) ─────────
  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    const supabase = createClient();

    async function resolveScope() {
      if (isStaff) {
        if (!cancelled) setScope({ isStaff: true, athleteIds: new Set(), names: new Set(), clubNames: new Set() });
        return;
      }
      const athleteIds = new Set<string>();
      const names = new Set<string>();
      const clubNames = new Set<string>();

      try {
        const { data: roster } = await supabase
          .from('coach_athlete_roster')
          .select('athlete_id, athletes:athlete_id (id, name, club)')
          .eq('coach_id', userId!)
          .eq('is_active', true);
        (roster ?? []).forEach((r: any) => {
          const a = Array.isArray(r.athletes) ? r.athletes[0] : r.athletes;
          if (a?.id) athleteIds.add(a.id);
          if (a?.name) names.add(norm(a.name));
        });

        if (fullName) {
          const { data: byCoachName } = await supabase
            .from('athletes')
            .select('id, name')
            .ilike('coach', fullName.trim());
          (byCoachName ?? []).forEach((a: any) => {
            if (a?.id) athleteIds.add(a.id);
            if (a?.name) names.add(norm(a.name));
          });
        }

        const { data: teams } = await supabase
          .from('coach_team_assignments')
          .select('team_name, clubs:club_id (name)')
          .eq('coach_id', userId!)
          .eq('is_active', true);
        (teams ?? []).forEach((t: any) => {
          const c = Array.isArray(t.clubs) ? t.clubs[0] : t.clubs;
          if (c?.name) clubNames.add(norm(c.name));
          if (t?.team_name) clubNames.add(norm(t.team_name));
        });
      } catch {
        // fall through with whatever was resolved
      }
      if (!cancelled) setScope({ isStaff: false, athleteIds, names, clubNames });
    }

    resolveScope();
    return () => {
      cancelled = true;
    };
  }, [userId, fullName, isStaff]);

  // ── Data fetch ──────────────────────────────────────────────────────────────
  const fetchData = useCallback(async () => {
    const supabase = createClient();
    try {
      const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();

      const [matchesRes, bracketRes, pairingsRes] = await Promise.all([
        supabase
          .from('kyorugi_matches')
          .select(MATCH_COLUMNS)
          .or(`match_status.eq.in_progress,updated_at.gte.${since}`)
          .order('updated_at', { ascending: false })
          .limit(300),
        supabase
          .from('bracket_matches')
          .select(BRACKET_COLUMNS)
          .order('updated_at', { ascending: false })
          .limit(1500),
        supabase
          .from('kyorugi_match_pairings')
          .select(PAIRING_COLUMNS)
          .eq('is_bye', false)
          .or(`status.eq.in_progress,updated_at.gte.${since}`)
          .order('updated_at', { ascending: false })
          .limit(300),
      ]);

      if (matchesRes.error) throw matchesRes.error;
      if (bracketRes.error) throw bracketRes.error;

      const baseMatches = (matchesRes.data ?? []) as MatchRow[];
      const seen = new Set(
        baseMatches.map((x) => `${x.competition_id}|${norm(x.red_name)}|${norm(x.blue_name)}`)
      );
      const pairingMatches: MatchRow[] = ((pairingsRes.data ?? []) as PairingRow[])
        .filter((p) => (p.status === 'in_progress' || p.status === 'completed') && p.athlete2_name)
        .filter((p) => !seen.has(`${p.competition_id}|${norm(p.athlete1_name)}|${norm(p.athlete2_name)}`))
        .map((p) => ({
          id: p.id,
          competition_id: p.competition_id as string,
          round_name: `${p.age_category} · ${p.weight_category} · Tour ${p.round_number}`,
          match_number: p.match_number,
          tatami: p.tatami ? parseInt(String(p.tatami).replace(/\D/g, ''), 10) || null : null,
          red_athlete_id: p.athlete1_id,
          red_name: p.athlete1_name,
          red_club: p.athlete1_club,
          red_score: parseInt(String(p.score_athlete1 ?? '0').split('|')[0], 10) || 0,
          blue_athlete_id: p.athlete2_id,
          blue_name: p.athlete2_name,
          blue_club: p.athlete2_club,
          blue_score: parseInt(String(p.score_athlete2 ?? '0').split('|')[0], 10) || 0,
          winner_side: p.winner_name
            ? (norm(p.winner_name) === norm(p.athlete1_name) ? 'red' : 'blue')
            : null,
          match_status: p.status,
          updated_at: p.updated_at,
        }));

      const m = [...baseMatches, ...pairingMatches].sort(
        (a, b) => new Date(b.updated_at ?? 0).getTime() - new Date(a.updated_at ?? 0).getTime()
      );
      const b = (bracketRes.data ?? []) as BracketMatchRow[];

      // Bracket progress also comes from generated pairings (kyorugi_match_pairings)
      const { data: allPairings } = await supabase
        .from('kyorugi_match_pairings')
        .select('id, competition_id, weight_category, age_category, gender, round_number, athlete1_name, athlete2_name, winner_name, status, is_bye, updated_at')
        .order('updated_at', { ascending: false })
        .limit(3000);
      const existingKeys = new Set(
        b.map((x) => `${x.competition_id}::${x.category_name ?? ''}`)
      );
      const pairingBracketRows: BracketMatchRow[] = ((allPairings ?? []) as Array<{
        id: string; competition_id: string | null; weight_category: string; age_category: string; gender: string;
        round_number: number; athlete1_name: string | null; athlete2_name: string | null; winner_name: string | null;
        status: string; is_bye: boolean; updated_at: string | null;
      }>)
        .map((p) => ({
          id: p.id,
          competition_id: p.competition_id,
          category_name: `${p.age_category} · ${p.weight_category} · ${p.gender}`,
          round_number: p.round_number,
          athlete1_name: p.athlete1_name,
          athlete2_name: p.athlete2_name,
          winner_name: p.winner_name,
          status: p.is_bye ? 'completed' : p.status,
          updated_at: p.updated_at,
        }))
        .filter((p) => !existingKeys.has(`${p.competition_id}::${p.category_name}`));
      const bAll = [...b, ...pairingBracketRows];

      const compIds = Array.from(
        new Set([...m.map((x) => x.competition_id), ...bAll.map((x) => x.competition_id)].filter(Boolean) as string[])
      );
      if (compIds.length > 0) {
        const { data: comps } = await supabase.from('competitions').select('id, name').in('id', compIds);
        const map: Record<string, string> = {};
        (comps ?? []).forEach((c: { id: string; name: string }) => {
          map[c.id] = c.name;
        });
        setCompNames(map);
      }

      setMatches(m);
      setBracketRows(bAll);
      setError(null);
    } catch (e: any) {
      setError(e?.message ?? 'Impossible de charger la progression');
    } finally {
      setLoading(false);
    }
  }, []);

  const scheduleRefresh = useCallback(() => {
    setLastEventAt(new Date().toISOString());
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      fetchData();
    }, 250);
  }, [fetchData]);

  useEffect(() => {
    if (!userId) return;
    fetchData();
  }, [userId, fetchData]);

  // ── Realtime subscriptions ──────────────────────────────────────────────────
  useEffect(() => {
    if (!userId) return;
    const supabase = createClient();
    const channel = supabase
      .channel(`dashboard-live-progress:${userId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'kyorugi_matches' }, scheduleRefresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'bracket_matches' }, scheduleRefresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'kyorugi_match_pairings' }, scheduleRefresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'competition_brackets' }, scheduleRefresh)
      .subscribe((status) => setConnected(status === 'SUBSCRIBED'));

    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
      supabase.removeChannel(channel);
    };
  }, [userId, scheduleRefresh]);

  // Refresh relative timestamps
  useEffect(() => {
    const id = setInterval(() => setTick((t) => t + 1), 30000);
    return () => clearInterval(id);
  }, []);

  // ── Scope filtering ─────────────────────────────────────────────────────────
  const matchInScope = useCallback(
    (m: MatchRow): boolean => {
      if (!scope) return false;
      if (scope.isStaff) return true;
      if ((m.red_athlete_id && scope.athleteIds.has(m.red_athlete_id)) || (m.blue_athlete_id && scope.athleteIds.has(m.blue_athlete_id))) {
        return true;
      }
      if (scope.names.has(norm(m.red_name)) || scope.names.has(norm(m.blue_name))) return true;
      if (scope.clubNames.has(norm(m.red_club)) || scope.clubNames.has(norm(m.blue_club))) return true;
      return false;
    },
    [scope]
  );

  const bracketInScope = useCallback(
    (b: BracketMatchRow): boolean => {
      if (!scope) return false;
      if (scope.isStaff) return true;
      return scope.names.has(norm(b.athlete1_name)) || scope.names.has(norm(b.athlete2_name));
    },
    [scope]
  );

  const visibleMatches = useMemo(() => matches.filter(matchInScope), [matches, matchInScope]);
  const ongoing = useMemo(() => visibleMatches.filter((m) => m.match_status === 'in_progress'), [visibleMatches]);
  const recent = useMemo(
    () => visibleMatches.filter((m) => m.match_status === 'completed').slice(0, 5),
    [visibleMatches]
  );

  // Brackets: staff see every category; coaches see only categories containing their athletes
  const progress = useMemo<BracketProgress[]>(() => {
    if (!scope) return [];
    const groups = new Map<string, BracketMatchRow[]>();
    bracketRows.forEach((b) => {
      if (!b.competition_id) return;
      const key = `${b.competition_id}::${b.category_name ?? 'Catégorie'}`;
      const arr = groups.get(key) ?? [];
      arr.push(b);
      groups.set(key, arr);
    });

    const out: BracketProgress[] = [];
    groups.forEach((rows, key) => {
      if (!scope.isStaff && !rows.some(bracketInScope)) return;
      const total = rows.length;
      const completed = rows.filter((r) => r.status === 'completed').length;
      const inProgress = rows.filter((r) => r.status === 'in_progress').length;
      const open = rows.filter((r) => r.status !== 'completed' && r.status !== 'cancelled');
      const maxRound = Math.max(...rows.map((r) => r.round_number));
      const currentRound = open.length > 0 ? Math.min(...open.map((r) => r.round_number)) : maxRound;
      const finalMatch = rows.find((r) => r.round_number === maxRound && r.status === 'completed');
      out.push({
        key,
        competitionId: rows[0].competition_id as string,
        competitionName: compNames[rows[0].competition_id as string] ?? 'Compétition',
        category: rows[0].category_name ?? 'Catégorie',
        total,
        completed,
        inProgress,
        currentRound,
        champion: finalMatch?.winner_name ?? null,
      });
    });
    return out
      .sort((a, b) => {
        if (b.inProgress !== a.inProgress) return b.inProgress - a.inProgress;
        return a.completed / a.total - b.completed / b.total;
      })
      .slice(0, 8);
  }, [bracketRows, scope, bracketInScope, compNames]);

  const ready = !loading && scope !== null;

  return (
    <section className="bg-white rounded-2xl border border-navy-100 card-shadow overflow-hidden" aria-label="Progression de la compétition en direct">
      <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-navy-100 bg-gradient-to-r from-green-50 to-white">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-green-100 border border-green-200 flex items-center justify-center shrink-0">
            <Swords size={15} className="text-green-600" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm font-700 text-navy-800 truncate">Progression de la compétition en direct</h2>
            <p className="text-[11px] text-navy-500 truncate flex items-center gap-1">
              {isStaff ? <ShieldCheck size={11} /> : null}
              {isStaff ? 'Vue complète de la compétition' : isCoach ? 'Matchs et tableaux de votre équipe' : 'Vos matchs et tableaux'}
              {lastEventAt ? ` · mis à jour il y a ${timeAgo(lastEventAt)}` : ''}
            </p>
          </div>
        </div>
        <span
          className={`flex items-center gap-1 text-[11px] font-600 px-2 py-1 rounded-full shrink-0 ${
            connected ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'
          }`}>
          {connected ? <Wifi size={11} /> : <WifiOff size={11} />}
          {connected ? 'En direct' : 'Connexion…'}
        </span>
      </div>

      {!ready ? (
        <div className="p-4 space-y-2 animate-pulse">
          <div className="h-14 bg-navy-50 rounded-xl" />
          <div className="h-14 bg-navy-50 rounded-xl" />
        </div>
      ) : error ? (
        <div className="px-4 py-6 text-center">
          <p className="text-sm font-600 text-red-600">Erreur de chargement</p>
          <p className="text-xs text-navy-400 mt-1">{error}</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-navy-50">
          {/* Ongoing matches */}
          <div>
            <div className="px-4 py-2.5 flex items-center justify-between bg-navy-50/40 border-b border-navy-50">
              <span className="flex items-center gap-1.5 text-xs font-700 text-navy-700">
                <Swords size={13} className="text-green-600" /> Combats en cours
              </span>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-700 bg-green-100 text-green-700">{ongoing.length}</span>
            </div>
            {ongoing.length === 0 && recent.length === 0 ? (
              <div className="px-4 py-8 text-center">
                <Swords size={24} className="mx-auto text-navy-200 mb-2" />
                <p className="text-sm font-600 text-navy-600">Aucun combat en cours</p>
                <p className="text-xs text-navy-400 mt-1">
                  {isStaff
                    ? 'Les scores apparaîtront ici dès leur enregistrement.' :'Les combats de votre équipe apparaîtront ici dès leur enregistrement.'}
                </p>
              </div>
            ) : (
              <ul className="divide-y divide-navy-50 max-h-[360px] overflow-y-auto">
                {[...ongoing, ...recent].map((m) => {
                  const live = m.match_status === 'in_progress';
                  const redWin = m.winner_side === 'red';
                  const blueWin = m.winner_side === 'blue';
                  return (
                    <li key={m.id} className="px-4 py-3 hover:bg-navy-50/50 transition-colors">
                      <div className="flex items-center justify-between gap-2 mb-1.5">
                        <span className="text-[10px] text-navy-400 truncate">
                          {compNames[m.competition_id] ?? 'Compétition'}
                          {m.round_name ? ` · ${m.round_name}` : ''}
                          {m.tatami ? ` · Tatami ${m.tatami}` : ''}
                        </span>
                        <span
                          className={`flex items-center gap-1 text-[10px] font-700 shrink-0 ${
                            live ? 'text-green-600' : 'text-navy-400'
                          }`}>
                          {live ? <span className="w-1.5 h-1.5 bg-green-500 rounded-full animate-pulse" /> : null}
                          {live ? 'En cours' : `Terminé · ${timeAgo(m.updated_at)}`}
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <div className="flex-1 min-w-0 text-right">
                          <p className={`text-xs truncate ${redWin ? 'font-800 text-navy-900' : 'font-600 text-navy-700'}`}>
                            {m.red_name || 'À déterminer'}
                          </p>
                          <p className="text-[10px] text-red-500 truncate">{m.red_club || 'Rouge'}</p>
                        </div>
                        <div className="shrink-0 flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-navy-900 text-white text-sm font-800 tabular-nums">
                          <span className="text-red-300">{m.red_score ?? 0}</span>
                          <span className="text-navy-400">-</span>
                          <span className="text-blue-300">{m.blue_score ?? 0}</span>
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className={`text-xs truncate ${blueWin ? 'font-800 text-navy-900' : 'font-600 text-navy-700'}`}>
                            {m.blue_name || 'À déterminer'}
                          </p>
                          <p className="text-[10px] text-blue-500 truncate">{m.blue_club || 'Bleu'}</p>
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          {/* Bracket progress */}
          <div>
            <div className="px-4 py-2.5 flex items-center justify-between bg-navy-50/40 border-b border-navy-50">
              <span className="flex items-center gap-1.5 text-xs font-700 text-navy-700">
                <GitBranch size={13} className="text-primary-600" /> Avancement des tableaux
              </span>
              <Link
                href="/live-bracket-view"
                className="flex items-center gap-0.5 text-[11px] font-600 text-primary-600 hover:text-primary-700 transition-colors">
                Voir les tableaux <ChevronRight size={12} />
              </Link>
            </div>
            {progress.length === 0 ? (
              <div className="px-4 py-8 text-center">
                <GitBranch size={24} className="mx-auto text-navy-200 mb-2" />
                <p className="text-sm font-600 text-navy-600">Aucun tableau actif</p>
                <p className="text-xs text-navy-400 mt-1">
                  {isStaff
                    ? 'La progression apparaîtra dès qu’un tableau sera généré.' :'Les tableaux contenant vos athlètes apparaîtront ici.'}
                </p>
              </div>
            ) : (
              <ul className="divide-y divide-navy-50 max-h-[360px] overflow-y-auto">
                {progress.map((p) => {
                  const pct = p.total > 0 ? Math.round((p.completed / p.total) * 100) : 0;
                  return (
                    <li key={p.key} className="px-4 py-3 hover:bg-navy-50/50 transition-colors">
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-xs font-700 text-navy-800 truncate">{p.category}</p>
                          <p className="text-[10px] text-navy-400 truncate">{p.competitionName}</p>
                        </div>
                        <div className="shrink-0 flex items-center gap-1.5">
                          {p.inProgress > 0 ? (
                            <span className="flex items-center gap-1 text-[10px] font-700 text-green-600">
                              <span className="w-1.5 h-1.5 bg-green-500 rounded-full animate-pulse" />
                              {p.inProgress} en cours
                            </span>
                          ) : null}
                          {p.champion ? (
                            <span className="flex items-center gap-1 text-[10px] font-700 px-2 py-0.5 rounded-full bg-amber-100 text-amber-700">
                              <Trophy size={10} /> {p.champion}
                            </span>
                          ) : (
                            <span className="text-[10px] font-600 px-2 py-0.5 rounded-full bg-navy-100 text-navy-600">
                              Tour {p.currentRound}
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="mt-2 flex items-center gap-2">
                        <div className="flex-1 h-1.5 rounded-full bg-navy-100 overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all duration-500 ${p.champion ? 'bg-amber-500' : 'bg-primary-500'}`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                        <span className="text-[10px] font-600 text-navy-500 tabular-nums shrink-0">
                          {p.completed}/{p.total}
                        </span>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
