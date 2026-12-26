'use client';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import TopBar from '@/components/TopBar';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { syncKyorugiProgression } from '@/lib/syncKyorugiProgression';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useScoreEntryGuard } from '@/hooks/useRefereeGuard';
import {
  Trophy, Swords, Save, Play, Loader2, Wifi, WifiOff, RefreshCw, Crown, Lock, UserCheck, CheckCircle2, Clock,
} from 'lucide-react';

export const dynamic = 'force-dynamic';

type MatchStatus = 'pending' | 'in_progress' | 'completed' | 'cancelled';

interface Competition {
  id: string;
  name: string;
  date_start: string | null;
}

interface Pairing {
  id: string;
  competition_id: string | null;
  weight_category: string;
  age_category: string;
  gender: string;
  round_number: number;
  match_number: number;
  athlete1_name: string;
  athlete1_club: string | null;
  athlete2_name: string | null;
  athlete2_club: string | null;
  is_bye: boolean;
  tatami: string | null;
  status: MatchStatus;
  winner_name: string | null;
  score_athlete1: string | null;
  score_athlete2: string | null;
  match_duration_seconds: number | null;
}

interface Referee {
  id: string;
  full_name: string | null;
  email: string | null;
}

interface Assignment {
  id: string;
  pairing_id: string;
  referee_user_id: string;
}

const STATUS_LABEL: Record<MatchStatus, string> = {
  pending: 'En attente',
  in_progress: 'En cours',
  completed: 'Terminé',
  cancelled: 'Annulé',
};

const STATUS_STYLE: Record<MatchStatus, string> = {
  pending: 'bg-slate-100 text-slate-600',
  in_progress: 'bg-amber-100 text-amber-700',
  completed: 'bg-green-100 text-green-700',
  cancelled: 'bg-red-100 text-red-600',
};

const categoryKey = (p: Pairing) => `${p.age_category} · ${p.weight_category} · ${p.gender}`;
const roundLabel = (round: number, maxRound: number) => {
  if (round === maxRound) return 'Finale';
  if (round === maxRound - 1) return 'Demi-finales';
  if (round === maxRound - 2) return 'Quarts de finale';
  return `Tour ${round}`;
};
const fmtDuration = (secs: number | null) => {
  if (secs === null || secs === undefined) return '';
  const m = Math.floor(secs / 60);
  const s = secs % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
};
const toInt = (v: string | null | undefined) => {
  const n = parseInt(String(v ?? '').split('|')[0], 10);
  return Number.isFinite(n) ? n : 0;
};

interface ResultFormProps {
  pairing: Pairing;
  canEdit: boolean;
  onSaved: () => void;
  onError: (msg: string) => void;
  onSuccess: (msg: string) => void;
}

function ResultForm({ pairing, canEdit, onSaved, onError, onSuccess }: ResultFormProps) {
  const supabase = useMemo(() => createClient(), []);
  const [winner, setWinner] = useState<'athlete1' | 'athlete2' | ''>(
    pairing.winner_name && pairing.winner_name === pairing.athlete1_name ? 'athlete1'
      : pairing.winner_name && pairing.winner_name === pairing.athlete2_name ? 'athlete2' : ''
  );
  const [pts1, setPts1] = useState(String(toInt(pairing.score_athlete1)));
  const [pts2, setPts2] = useState(String(toInt(pairing.score_athlete2)));
  const [minutes, setMinutes] = useState(String(Math.floor((pairing.match_duration_seconds ?? 0) / 60)));
  const [seconds, setSeconds] = useState(String((pairing.match_duration_seconds ?? 0) % 60));
  const [busy, setBusy] = useState(false);

  const inputCls =
    'w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 text-base text-slate-800 focus:outline-none focus:ring-2 focus:ring-red-300 bg-white disabled:bg-slate-50 disabled:text-slate-400';

  const start = async () => {
    setBusy(true);
    const { error } = await supabase.rpc('start_match', { p_pairing_id: pairing.id });
    setBusy(false);
    if (error) { onError(error.message); return; }
    onSuccess('Combat démarré');
    onSaved();
  };

  const save = async () => {
    if (!winner) { onError('Sélectionnez le vainqueur'); return; }
    const p1 = parseInt(pts1, 10);
    const p2 = parseInt(pts2, 10);
    const mm = parseInt(minutes || '0', 10);
    const ss = parseInt(seconds || '0', 10);
    if (!Number.isFinite(p1) || !Number.isFinite(p2) || p1 < 0 || p2 < 0) { onError('Points invalides'); return; }
    if (!Number.isFinite(mm) || !Number.isFinite(ss) || mm < 0 || ss < 0 || ss > 59) { onError('Temps invalide (secondes entre 0 et 59)'); return; }
    setBusy(true);
    const { error } = await supabase.rpc('record_match_result', {
      p_pairing_id: pairing.id,
      p_winner_side: winner,
      p_score_athlete1: p1,
      p_score_athlete2: p2,
      p_duration_seconds: mm * 60 + ss,
      p_notes: null,
    });
    setBusy(false);
    if (error) { onError(error.message); return; }
    onSuccess('Résultat enregistré');
    if (pairing.competition_id) {
      const warning = await syncKyorugiProgression(pairing.competition_id);
      if (warning) onError(warning);
    }
    onSaved();
  };

  const disabled = !canEdit || busy;

  return (
    <div className="px-4 pb-4 pt-3 border-t border-slate-100 space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {([
          { side: 'athlete1' as const, name: pairing.athlete1_name, club: pairing.athlete1_club, color: 'red', val: pts1, set: setPts1 },
          { side: 'athlete2' as const, name: pairing.athlete2_name ?? '', club: pairing.athlete2_club, color: 'blue', val: pts2, set: setPts2 },
        ]).map((a) => (
          <div
            key={a.side}
            className={`rounded-xl border-2 p-3 space-y-2 ${winner === a.side ? 'border-green-400 bg-green-50' : 'border-slate-200 bg-slate-50'}`}
          >
            <button
              type="button"
              disabled={disabled}
              onClick={() => setWinner(winner === a.side ? '' : a.side)}
              className="w-full text-left disabled:cursor-not-allowed"
            >
              <p className={`text-sm font-bold truncate ${a.color === 'red' ? 'text-red-700' : 'text-blue-700'}`}>{a.name}</p>
              <p className="text-xs text-slate-500 truncate">{a.club || '—'}</p>
              {winner === a.side && (
                <span className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-green-700">
                  <Crown size={12} /> Vainqueur
                </span>
              )}
            </button>
            <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide">Points</label>
            <input
              type="number" inputMode="numeric" min={0} max={99}
              value={a.val}
              onChange={(e) => a.set(e.target.value)}
              disabled={disabled}
              className={inputCls}
            />
          </div>
        ))}
      </div>

      <div>
        <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1">Temps du combat</label>
        <div className="flex items-center gap-2 max-w-xs">
          <input
            type="number" inputMode="numeric" min={0} max={120}
            value={minutes} onChange={(e) => setMinutes(e.target.value)}
            disabled={disabled} className={inputCls} aria-label="Minutes"
          />
          <span className="text-slate-500 font-bold">min</span>
          <input
            type="number" inputMode="numeric" min={0} max={59}
            value={seconds} onChange={(e) => setSeconds(e.target.value)}
            disabled={disabled} className={inputCls} aria-label="Secondes"
          />
          <span className="text-slate-500 font-bold">s</span>
        </div>
      </div>

      {!canEdit ? (
        <div className="flex items-center gap-2 text-sm text-slate-600 bg-slate-100 border border-slate-200 rounded-xl px-3 py-2">
          <Lock size={14} /> Lecture seule — ce combat ne vous est pas assigné ou le résultat est déjà validé.
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          {pairing.status === 'pending' && (
            <button
              onClick={start}
              disabled={busy}
              className="flex items-center gap-1.5 px-4 py-2.5 bg-amber-500 hover:bg-amber-600 text-white text-sm font-semibold rounded-xl disabled:opacity-50"
            >
              {busy ? <Loader2 size={14} className="animate-spin" /> : <Play size={14} />} Démarrer
            </button>
          )}
          <button
            onClick={save}
            disabled={busy || !winner}
            className="flex items-center gap-1.5 px-4 py-2.5 bg-green-600 hover:bg-green-700 text-white text-sm font-semibold rounded-xl disabled:opacity-50"
          >
            {busy ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
            {pairing.status === 'completed' ? 'Corriger le résultat' : 'Valider le résultat'}
          </button>
        </div>
      )}
    </div>
  );
}

export default function MatchResultEntryPage() {
  const { isAuthorized, isLoading: guardLoading } = useScoreEntryGuard();
  const { user, profile, isSuperAdmin } = useAuth();
  const supabase = useMemo(() => createClient(), []);
  const { toasts, addToast, removeToast } = useToast();

  const isAdmin = isSuperAdmin || profile?.role === 'federation' || profile?.role === 'ligue';

  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [competitionId, setCompetitionId] = useState('');
  const [pairings, setPairings] = useState<Pairing[]>([]);
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [referees, setReferees] = useState<Referee[]>([]);
  const [category, setCategory] = useState('');
  const [selectedId, setSelectedId] = useState('');
  const [loading, setLoading] = useState(false);
  const [connected, setConnected] = useState(false);
  const [assigning, setAssigning] = useState(false);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!isAuthorized) return;
    const load = async () => {
      const { data, error } = await supabase
        .from('competitions')
        .select('id, name, date_start')
        .order('date_start', { ascending: false })
        .limit(50);
      if (error) { addToast(error.message, 'error'); return; }
      setCompetitions((data ?? []) as Competition[]);
    };
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAuthorized]);

  const loadData = useCallback(async () => {
    if (!competitionId) return;
    setLoading(true);
    const pRes = await supabase
      .from('kyorugi_match_pairings')
      .select('id, competition_id, weight_category, age_category, gender, round_number, match_number, athlete1_name, athlete1_club, athlete2_name, athlete2_club, is_bye, tatami, status, winner_name, score_athlete1, score_athlete2, match_duration_seconds')
      .eq('competition_id', competitionId)
      .eq('is_bye', false)
      .order('round_number', { ascending: true })
      .order('match_number', { ascending: true });
    if (pRes.error) addToast(pRes.error.message, 'error');
    const list = (pRes.data ?? []) as Pairing[];
    setPairings(list);

    const ids = list.map((p) => p.id);
    if (ids.length > 0) {
      const aRes = await supabase
        .from('match_referee_assignments')
        .select('id, pairing_id, referee_user_id')
        .in('pairing_id', ids);
      if (aRes.error) addToast(aRes.error.message, 'error');
      setAssignments((aRes.data ?? []) as Assignment[]);
    } else {
      setAssignments([]);
    }
    setLoading(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [competitionId]);

  useEffect(() => { loadData(); }, [loadData]);

  useEffect(() => {
    if (!isAdmin || !isAuthorized) return;
    supabase
      .from('user_profiles')
      .select('id, full_name, email')
      .eq('role', 'arbitre')
      .eq('is_active', true)
      .order('full_name')
      .then(({ data }) => setReferees((data ?? []) as Referee[]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAdmin, isAuthorized]);

  useEffect(() => {
    if (!competitionId) return;
    const schedule = () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
      debounceRef.current = setTimeout(() => { loadData(); }, 250);
    };
    const channel = supabase
      .channel(`match-result-entry:${competitionId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'kyorugi_match_pairings', filter: `competition_id=eq.${competitionId}` }, schedule)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'match_referee_assignments' }, schedule)
      .subscribe((s) => setConnected(s === 'SUBSCRIBED'));
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
      supabase.removeChannel(channel);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [competitionId, loadData]);

  const assignedSet = useMemo(
    () => new Set(assignments.filter((a) => a.referee_user_id === user?.id).map((a) => a.pairing_id)),
    [assignments, user?.id]
  );

  // Referees only see their assigned matches; admins see the whole competition
  const visible = useMemo(
    () => (isAdmin ? pairings : pairings.filter((p) => assignedSet.has(p.id))),
    [pairings, isAdmin, assignedSet]
  );

  const categories = useMemo(() => Array.from(new Set(visible.map(categoryKey))).sort(), [visible]);

  useEffect(() => {
    if (categories.length === 0) { setCategory(''); return; }
    if (!categories.includes(category)) setCategory(categories[0]);
  }, [categories, category]);

  const categoryMatches = useMemo(() => visible.filter((p) => categoryKey(p) === category), [visible, category]);
  const maxRound = useMemo(() => Math.max(1, ...pairings.filter((p) => categoryKey(p) === category).map((p) => p.round_number)), [pairings, category]);
  const selected = useMemo(() => visible.find((p) => p.id === selectedId) ?? null, [visible, selectedId]);

  const canEditSelected = (p: Pairing) => {
    if (!p.athlete2_name || !p.athlete2_name.trim()) return false;
    if (isAdmin) return true;
    return assignedSet.has(p.id) && p.status !== 'completed';
  };

  const refereeFor = (pairingId: string) => assignments.find((a) => a.pairing_id === pairingId)?.referee_user_id ?? '';

  const assignReferee = async (pairingId: string, refereeId: string) => {
    setAssigning(true);
    const existing = assignments.filter((a) => a.pairing_id === pairingId);
    if (existing.length > 0) {
      const { error: delErr } = await supabase.from('match_referee_assignments').delete().eq('pairing_id', pairingId);
      if (delErr) { addToast(delErr.message, 'error'); setAssigning(false); return; }
    }
    if (refereeId) {
      const { error } = await supabase
        .from('match_referee_assignments')
        .insert({ pairing_id: pairingId, referee_user_id: refereeId, assigned_by: user?.id ?? null });
      if (error) { addToast(error.message, 'error'); setAssigning(false); return; }
    }
    addToast(refereeId ? 'Arbitre assigné' : 'Assignation retirée', 'success');
    setAssigning(false);
    loadData();
  };

  if (guardLoading || !isAuthorized) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <Loader2 className="animate-spin text-slate-400" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />
      <div className="max-w-4xl mx-auto px-4 py-6 space-y-5">
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div>
            <h1 className="text-2xl font-black text-slate-900 flex items-center gap-2">
              <Trophy size={24} className="text-amber-500" /> Saisie des résultats en direct
            </h1>
            <p className="text-sm text-slate-500 mt-0.5">
              {isAdmin ? 'Tous les combats de la compétition' : 'Uniquement les combats qui vous sont assignés'}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <span className={`flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-full border ${connected ? 'text-green-700 bg-green-100 border-green-200' : 'text-slate-500 bg-slate-100 border-slate-200'}`}>
              {connected ? <Wifi size={12} /> : <WifiOff size={12} />} {connected ? 'Temps réel actif' : 'Connexion…'}
            </span>
            <button
              onClick={loadData}
              disabled={!competitionId || loading}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-white border border-slate-200 text-slate-600 text-xs font-semibold rounded-xl disabled:opacity-50"
            >
              <RefreshCw size={13} className={loading ? 'animate-spin' : ''} /> Actualiser
            </button>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1">Compétition</label>
            <select
              value={competitionId}
              onChange={(e) => { setCompetitionId(e.target.value); setSelectedId(''); setCategory(''); }}
              className="w-full min-h-[44px] border border-slate-200 rounded-xl px-3 text-sm bg-white"
            >
              <option value="">— Sélectionner —</option>
              {competitions.map((c) => (<option key={c.id} value={c.id}>{c.name}</option>))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1">Catégorie</label>
            <select
              value={category}
              onChange={(e) => { setCategory(e.target.value); setSelectedId(''); }}
              disabled={categories.length === 0}
              className="w-full min-h-[44px] border border-slate-200 rounded-xl px-3 text-sm bg-white disabled:bg-slate-50"
            >
              {categories.length === 0 && <option value="">Aucune catégorie</option>}
              {categories.map((c) => (<option key={c} value={c}>{c}</option>))}
            </select>
          </div>
        </div>

        {!competitionId ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-slate-500">
            <Trophy size={36} className="mx-auto text-slate-300 mb-2" />
            Sélectionnez une compétition pour commencer
          </div>
        ) : loading && pairings.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-10 flex items-center justify-center gap-2 text-slate-500">
            <Loader2 className="animate-spin" size={18} /> Chargement…
          </div>
        ) : visible.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center">
            <Swords size={36} className="mx-auto text-red-200 mb-2" />
            <p className="font-semibold text-slate-600">
              {isAdmin ? 'Aucun combat généré pour cette compétition' : 'Aucun combat ne vous est assigné'}
            </p>
            <p className="text-sm text-slate-400 mt-1">
              {isAdmin ? 'Générez les tableaux depuis Inscriptions & Brackets.' : 'Un administrateur de la fédération doit vous assigner des combats.'}
            </p>
          </div>
        ) : (
          <div className="space-y-2">
            {categoryMatches.map((p) => {
              const open = selectedId === p.id;
              const editable = canEditSelected(p);
              const ready = !!p.athlete2_name && p.athlete2_name.trim() !== '';
              return (
                <div
                  key={p.id}
                  className={`bg-white border rounded-2xl overflow-hidden ${p.status === 'in_progress' ? 'border-amber-300' : p.status === 'completed' ? 'border-green-200' : 'border-slate-200'}`}
                >
                  <button
                    type="button"
                    onClick={() => setSelectedId(open ? '' : p.id)}
                    className="w-full flex items-center justify-between gap-3 px-4 py-3 text-left hover:bg-slate-50"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap text-xs text-slate-500">
                        <span className="font-semibold text-slate-700">{roundLabel(p.round_number, maxRound)} · Combat {p.match_number}</span>
                        {p.tatami && <span className="bg-slate-100 px-2 py-0.5 rounded-full">{p.tatami}</span>}
                        <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-semibold ${STATUS_STYLE[p.status]}`}>
                          {p.status === 'completed' ? <CheckCircle2 size={11} /> : p.status === 'in_progress' ? <Play size={11} /> : <Clock size={11} />}
                          {STATUS_LABEL[p.status]}
                        </span>
                      </div>
                      <p className="text-sm font-bold text-slate-800 truncate mt-1">
                        <span className="text-red-700">{p.athlete1_name}</span>
                        <span className="text-slate-400 font-normal"> vs </span>
                        <span className="text-blue-700">{ready ? p.athlete2_name : 'À déterminer'}</span>
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      {p.status === 'completed' ? (
                        <>
                          <p className="text-sm font-black text-slate-800 tabular-nums">{toInt(p.score_athlete1)} - {toInt(p.score_athlete2)}</p>
                          <p className="text-xs text-green-700 font-semibold truncate max-w-[140px]">{p.winner_name}</p>
                          {p.match_duration_seconds !== null && <p className="text-[11px] text-slate-400">{fmtDuration(p.match_duration_seconds)}</p>}
                        </>
                      ) : !ready ? (
                        <span className="text-[11px] text-slate-400">En attente du tour précédent</span>
                      ) : null}
                    </div>
                  </button>

                  {open && (
                    <>
                      {isAdmin && (
                        <div className="px-4 pb-3 flex items-center gap-2 flex-wrap border-t border-slate-100 pt-3">
                          <UserCheck size={14} className="text-slate-500" />
                          <label className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Arbitre assigné</label>
                          <select
                            value={refereeFor(p.id)}
                            disabled={assigning}
                            onChange={(e) => assignReferee(p.id, e.target.value)}
                            className="min-h-[40px] border border-slate-200 rounded-xl px-3 text-sm bg-white"
                          >
                            <option value="">Aucun</option>
                            {referees.map((r) => (
                              <option key={r.id} value={r.id}>{r.full_name || r.email}</option>
                            ))}
                          </select>
                        </div>
                      )}
                      {ready ? (
                        <ResultForm
                          key={`${p.id}-${p.status}-${p.winner_name ?? ''}`}
                          pairing={p}
                          canEdit={editable}
                          onSaved={loadData}
                          onError={(m) => addToast(m, 'error')}
                          onSuccess={(m) => addToast(m, 'success')}
                        />
                      ) : (
                        <div className="px-4 pb-4 pt-3 border-t border-slate-100 text-sm text-slate-500">
                          Ce combat sera disponible dès que le vainqueur du tour précédent sera connu.
                        </div>
                      )}
                    </>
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
