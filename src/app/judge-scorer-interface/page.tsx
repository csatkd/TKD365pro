'use client';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import TopBar from '@/components/TopBar';
import { Swords, Star, Zap, Plus, Minus, Save, Loader2, Wifi, WifiOff, Radio, Users, Bell, Shield, Target } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import Icon from '@/components/ui/AppIcon';



// ─── Types ────────────────────────────────────────────────────────────────────

type Discipline = 'kyorugi' | 'poomsae' | 'casse';

interface Competition {
  id: string;
  name: string;
  date_start: string | null;
}

interface MatchEntry {
  id: string;
  competition_id: string;
  athlete_name: string;
  club_name: string;
  category: string;
  registration_status: string;
  discipline: Discipline;
}

interface KyorugiScore {
  red_points: number;
  blue_points: number;
  red_gam_jeom: number;
  blue_gam_jeom: number;
  red_penalties: number;
  blue_penalties: number;
  round_number: number;
  winner_corner: 'red' | 'blue' | null;
  is_locked: boolean;
}

interface PoomsaeScore {
  accuracy: number;
  presentation: number;
  difficulty: number;
  deductions: number;
  round_number: number;
  is_locked: boolean;
}

interface CasseScore {
  technique: number;
  power: number;
  precision: number;
  board_difficulty: number;
  deductions: number;
  round_number: number;
  is_locked: boolean;
}

interface BroadcastEntry {
  id: string;
  discipline: Discipline;
  athlete_name: string;
  category: string;
  score_summary: string;
  broadcast_at: string;
  status: 'sent' | 'pending';
}

// ─── Score Button Component ───────────────────────────────────────────────────

function ScoreBtn({
  value, onChange, disabled, label, color = 'slate', max = 99,
}: {
  value: number; onChange: (v: number) => void; disabled?: boolean;
  label: string; color?: string; max?: number;
}) {
  const colorMap: Record<string, string> = {
    red: 'bg-red-500 hover:bg-red-600',
    blue: 'bg-blue-500 hover:bg-blue-600',
    amber: 'bg-amber-500 hover:bg-amber-600',
    green: 'bg-green-500 hover:bg-green-600',
    purple: 'bg-purple-500 hover:bg-purple-600',
    slate: 'bg-slate-600 hover:bg-slate-700',
  };
  const labelMap: Record<string, string> = {
    red: 'text-red-600', blue: 'text-blue-600', amber: 'text-amber-600',
    green: 'text-green-600', purple: 'text-purple-600', slate: 'text-slate-600',
  };
  return (
    <div className="flex flex-col items-center gap-1.5">
      <span className={`text-xs font-700 uppercase tracking-wider ${labelMap[color] || 'text-slate-600'}`}>{label}</span>
      <div className="flex items-center gap-2">
        <button
          onClick={() => onChange(Math.max(0, value - 1))}
          disabled={disabled || value <= 0}
          className="w-9 h-9 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center transition-all disabled:opacity-40 disabled:cursor-not-allowed shadow-sm"
        >
          <Minus size={14} />
        </button>
        <div className={`w-14 h-12 rounded-xl border-2 flex items-center justify-center text-2xl font-800 shadow-inner ${
          color === 'red' ? 'border-red-200 bg-red-50 text-red-700' :
          color === 'blue' ? 'border-blue-200 bg-blue-50 text-blue-700' :
          color === 'amber'? 'border-amber-200 bg-amber-50 text-amber-700' : 'border-slate-200 bg-white text-slate-800'
        }`}>
          {value}
        </div>
        <button
          onClick={() => onChange(Math.min(max, value + 1))}
          disabled={disabled || value >= max}
          className={`w-9 h-9 rounded-xl text-white flex items-center justify-center transition-all disabled:opacity-40 disabled:cursor-not-allowed shadow-sm ${colorMap[color] || 'bg-slate-600 hover:bg-slate-700'}`}
        >
          <Plus size={14} />
        </button>
      </div>
    </div>
  );
}

// ─── Kyorugi Panel ────────────────────────────────────────────────────────────

function KyorugiPanel({
  score, onChange, disabled, onBroadcast, broadcasting,
}: {
  score: KyorugiScore;
  onChange: (s: KyorugiScore) => void;
  disabled: boolean;
  onBroadcast: () => void;
  broadcasting: boolean;
}) {
  const redTotal = Math.max(0, score.red_points - score.red_gam_jeom - score.red_penalties);
  const blueTotal = Math.max(0, score.blue_points - score.blue_gam_jeom - score.blue_penalties);

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-2">
        <span className="text-sm font-600 text-navy-600">Round :</span>
        {[1, 2, 3].map(r => (
          <button
            key={r}
            onClick={() => !disabled && onChange({ ...score, round_number: r })}
            disabled={disabled}
            className={`px-3 py-1.5 rounded-lg text-sm font-700 transition-all border ${
              score.round_number === r
                ? 'bg-navy-700 text-white border-navy-700 shadow-sm'
                : 'bg-white text-navy-600 border-navy-200 hover:border-navy-400'
            } disabled:opacity-50`}
          >
            R{r}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div className="bg-red-50 border border-red-200 rounded-2xl p-4 space-y-4">
          <div className="flex items-center gap-2">
            <div className="w-3 h-3 rounded-full bg-red-500" />
            <span className="font-700 text-red-700 text-sm uppercase tracking-wide">Coin Rouge</span>
          </div>
          <div className="text-center">
            <div className="text-4xl font-900 text-red-700">{redTotal}</div>
            <div className="text-xs text-red-500 font-600">pts nets</div>
          </div>
          <div className="grid grid-cols-3 gap-2">
            <ScoreBtn value={score.red_points} onChange={v => onChange({ ...score, red_points: v })} disabled={disabled} label="Points" color="red" />
            <ScoreBtn value={score.red_gam_jeom} onChange={v => onChange({ ...score, red_gam_jeom: v })} disabled={disabled} label="Gam-Jeom" color="amber" max={20} />
            <ScoreBtn value={score.red_penalties} onChange={v => onChange({ ...score, red_penalties: v })} disabled={disabled} label="Pénalités" color="slate" max={10} />
          </div>
        </div>

        <div className="bg-blue-50 border border-blue-200 rounded-2xl p-4 space-y-4">
          <div className="flex items-center gap-2">
            <div className="w-3 h-3 rounded-full bg-blue-500" />
            <span className="font-700 text-blue-700 text-sm uppercase tracking-wide">Coin Bleu</span>
          </div>
          <div className="text-center">
            <div className="text-4xl font-900 text-blue-700">{blueTotal}</div>
            <div className="text-xs text-blue-500 font-600">pts nets</div>
          </div>
          <div className="grid grid-cols-3 gap-2">
            <ScoreBtn value={score.blue_points} onChange={v => onChange({ ...score, blue_points: v })} disabled={disabled} label="Points" color="blue" />
            <ScoreBtn value={score.blue_gam_jeom} onChange={v => onChange({ ...score, blue_gam_jeom: v })} disabled={disabled} label="Gam-Jeom" color="amber" max={20} />
            <ScoreBtn value={score.blue_penalties} onChange={v => onChange({ ...score, blue_penalties: v })} disabled={disabled} label="Pénalités" color="slate" max={10} />
          </div>
        </div>
      </div>

      <div className="bg-white border border-navy-200 rounded-2xl p-4">
        <div className="text-sm font-700 text-navy-600 mb-3">Déclarer le vainqueur</div>
        <div className="flex gap-3">
          {(['red', 'blue', null] as const).map(corner => (
            <button
              key={String(corner)}
              onClick={() => !disabled && onChange({ ...score, winner_corner: corner })}
              disabled={disabled}
              className={`flex-1 py-2.5 rounded-xl text-sm font-700 transition-all border ${
                score.winner_corner === corner
                  ? corner === 'red' ? 'bg-red-500 text-white border-red-500 shadow-sm'
                    : corner === 'blue' ? 'bg-blue-500 text-white border-blue-500 shadow-sm'
                    : 'bg-slate-500 text-white border-slate-500 shadow-sm' :'bg-white text-navy-600 border-navy-200 hover:border-navy-400'
              } disabled:opacity-50`}
            >
              {corner === 'red' ? '🔴 Rouge' : corner === 'blue' ? '🔵 Bleu' : 'Nul / En cours'}
            </button>
          ))}
        </div>
      </div>

      <button
        onClick={onBroadcast}
        disabled={disabled || broadcasting}
        className="w-full py-3 rounded-2xl bg-gradient-to-r from-primary-600 to-primary-700 text-white font-700 flex items-center justify-center gap-2 hover:from-primary-700 hover:to-primary-800 transition-all disabled:opacity-50 shadow-md"
      >
        {broadcasting ? <Loader2 size={16} className="animate-spin" /> : <Radio size={16} />}
        {broadcasting ? 'Diffusion en cours...' : 'Diffuser les scores en temps réel'}
      </button>
    </div>
  );
}

// ─── Poomsae Panel ────────────────────────────────────────────────────────────

function PoomsaePanel({
  score, onChange, disabled, onBroadcast, broadcasting,
}: {
  score: PoomsaeScore;
  onChange: (s: PoomsaeScore) => void;
  disabled: boolean;
  onBroadcast: () => void;
  broadcasting: boolean;
}) {
  const total = Math.max(0, score.accuracy + score.presentation + score.difficulty - score.deductions);

  const fields: { key: keyof PoomsaeScore; label: string; color: string; max: number }[] = [
    { key: 'accuracy', label: 'Précision', color: 'blue', max: 10 },
    { key: 'presentation', label: 'Présentation', color: 'purple', max: 10 },
    { key: 'difficulty', label: 'Difficulté', color: 'amber', max: 10 },
    { key: 'deductions', label: 'Déductions', color: 'slate', max: 5 },
  ];

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-2 flex-wrap">
        <span className="text-sm font-600 text-navy-600">Phase :</span>
        {[
          { n: 1, label: 'Préliminaires' },
          { n: 2, label: 'Demi-finales' },
          { n: 3, label: 'Finale' },
        ].map(r => (
          <button
            key={r.n}
            onClick={() => !disabled && onChange({ ...score, round_number: r.n })}
            disabled={disabled}
            className={`px-3 py-1.5 rounded-lg text-xs font-700 transition-all border ${
              score.round_number === r.n
                ? 'bg-navy-700 text-white border-navy-700 shadow-sm'
                : 'bg-white text-navy-600 border-navy-200 hover:border-navy-400'
            } disabled:opacity-50`}
          >
            {r.label}
          </button>
        ))}
      </div>

      <div className="bg-gradient-to-br from-purple-50 to-blue-50 border border-purple-200 rounded-2xl p-5 text-center">
        <div className="text-5xl font-900 text-purple-700">{total.toFixed(1)}</div>
        <div className="text-sm text-purple-500 font-600 mt-1">Score total / 25</div>
      </div>

      <div className="grid grid-cols-2 gap-4">
        {fields.map(f => (
          <div key={f.key} className="bg-white border border-navy-100 rounded-2xl p-4 flex flex-col items-center gap-2">
            <ScoreBtn
              value={score[f.key] as number}
              onChange={v => onChange({ ...score, [f.key]: v })}
              disabled={disabled}
              label={f.label}
              color={f.color}
              max={f.max}
            />
            <div className="text-xs text-navy-400">/ {f.max}</div>
          </div>
        ))}
      </div>

      <button
        onClick={onBroadcast}
        disabled={disabled || broadcasting}
        className="w-full py-3 rounded-2xl bg-gradient-to-r from-purple-600 to-blue-600 text-white font-700 flex items-center justify-center gap-2 hover:from-purple-700 hover:to-blue-700 transition-all disabled:opacity-50 shadow-md"
      >
        {broadcasting ? <Loader2 size={16} className="animate-spin" /> : <Radio size={16} />}
        {broadcasting ? 'Diffusion en cours...' : 'Diffuser les scores en temps réel'}
      </button>
    </div>
  );
}

// ─── Cassé Panel ─────────────────────────────────────────────────────────────

function CassePanel({
  score, onChange, disabled, onBroadcast, broadcasting,
}: {
  score: CasseScore;
  onChange: (s: CasseScore) => void;
  disabled: boolean;
  onBroadcast: () => void;
  broadcasting: boolean;
}) {
  const total = Math.max(0, score.technique + score.power + score.precision + score.board_difficulty - score.deductions);

  const fields: { key: keyof CasseScore; label: string; color: string; max: number }[] = [
    { key: 'technique', label: 'Technique', color: 'amber', max: 10 },
    { key: 'power', label: 'Puissance', color: 'red', max: 10 },
    { key: 'precision', label: 'Précision', color: 'green', max: 10 },
    { key: 'board_difficulty', label: 'Difficulté Planche', color: 'purple', max: 5 },
    { key: 'deductions', label: 'Déductions', color: 'slate', max: 5 },
  ];

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-2 flex-wrap">
        <span className="text-sm font-600 text-navy-600">Phase :</span>
        {[
          { n: 1, label: 'Qualifications' },
          { n: 2, label: 'Demi-finales' },
          { n: 3, label: 'Finale' },
        ].map(r => (
          <button
            key={r.n}
            onClick={() => !disabled && onChange({ ...score, round_number: r.n })}
            disabled={disabled}
            className={`px-3 py-1.5 rounded-lg text-xs font-700 transition-all border ${
              score.round_number === r.n
                ? 'bg-navy-700 text-white border-navy-700 shadow-sm'
                : 'bg-white text-navy-600 border-navy-200 hover:border-navy-400'
            } disabled:opacity-50`}
          >
            {r.label}
          </button>
        ))}
      </div>

      <div className="bg-gradient-to-br from-amber-50 to-orange-50 border border-amber-200 rounded-2xl p-5 text-center">
        <div className="text-5xl font-900 text-amber-700">{total.toFixed(1)}</div>
        <div className="text-sm text-amber-500 font-600 mt-1">Score total / 35</div>
      </div>

      <div className="grid grid-cols-2 gap-4">
        {fields.map(f => (
          <div key={f.key} className="bg-white border border-navy-100 rounded-2xl p-4 flex flex-col items-center gap-2">
            <ScoreBtn
              value={score[f.key] as number}
              onChange={v => onChange({ ...score, [f.key]: v })}
              disabled={disabled}
              label={f.label}
              color={f.color}
              max={f.max}
            />
            <div className="text-xs text-navy-400">/ {f.max}</div>
          </div>
        ))}
      </div>

      <button
        onClick={onBroadcast}
        disabled={disabled || broadcasting}
        className="w-full py-3 rounded-2xl bg-gradient-to-r from-amber-500 to-orange-500 text-white font-700 flex items-center justify-center gap-2 hover:from-amber-600 hover:to-orange-600 transition-all disabled:opacity-50 shadow-md"
      >
        {broadcasting ? <Loader2 size={16} className="animate-spin" /> : <Radio size={16} />}
        {broadcasting ? 'Diffusion en cours...' : 'Diffuser les scores en temps réel'}
      </button>
    </div>
  );
}

// ─── Defaults ─────────────────────────────────────────────────────────────────

const DEFAULT_KYORUGI: KyorugiScore = {
  red_points: 0, blue_points: 0,
  red_gam_jeom: 0, blue_gam_jeom: 0,
  red_penalties: 0, blue_penalties: 0,
  round_number: 1, winner_corner: null, is_locked: false,
};

const DEFAULT_POOMSAE: PoomsaeScore = {
  accuracy: 0, presentation: 0, difficulty: 0, deductions: 0,
  round_number: 1, is_locked: false,
};

const DEFAULT_CASSE: CasseScore = {
  technique: 0, power: 0, precision: 0, board_difficulty: 0, deductions: 0,
  round_number: 1, is_locked: false,
};

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function JudgeScorerInterfacePage() {
  const supabase = createClient();
  const { user } = useAuth();
  const { toasts, addToast, removeToast } = useToast();

  const [discipline, setDiscipline] = useState<Discipline>('kyorugi');
  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [selectedCompId, setSelectedCompId] = useState('');
  const [entries, setEntries] = useState<MatchEntry[]>([]);
  const [selectedEntry, setSelectedEntry] = useState<MatchEntry | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [broadcasting, setBroadcasting] = useState(false);
  const [isLocked, setIsLocked] = useState(false);
  const [realtimeConnected, setRealtimeConnected] = useState(false);
  const [broadcasts, setBroadcasts] = useState<BroadcastEntry[]>([]);
  const [showBroadcastLog, setShowBroadcastLog] = useState(false);
  const [judgeNumber, setJudgeNumber] = useState(1);
  const [tatamiNumber, setTatamiNumber] = useState(1);

  const [kyorugiScore, setKyorugiScore] = useState<KyorugiScore>(DEFAULT_KYORUGI);
  const [poomsaeScore, setPoomsaeScore] = useState<PoomsaeScore>(DEFAULT_POOMSAE);
  const [casseScore, setCasseScore] = useState<CasseScore>(DEFAULT_CASSE);

  const channelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);

  // ── Load competitions ──────────────────────────────────────────────────────
  useEffect(() => {
    const load = async () => {
      const { data } = await supabase
        .from('competitions')
        .select('id, name, date_start')
        .order('date_start', { ascending: false })
        .limit(20);
      setCompetitions(data ?? []);
      if (data && data.length > 0) setSelectedCompId(data[0].id);
    };
    load();
  }, []);

  // ── Load entries by discipline ─────────────────────────────────────────────
  useEffect(() => {
    if (!selectedCompId) return;
    const load = async () => {
      setLoading(true);
      setSelectedEntry(null);
      try {
        if (discipline === 'kyorugi') {
          const { data } = await supabase
            .from('kyorugi_registrations')
            .select('id, competition_id, athlete_name, club_name, weight_category, age_category, registration_status')
            .eq('competition_id', selectedCompId)
            .order('athlete_name');
          setEntries((data ?? []).map(r => ({
            id: r.id, competition_id: r.competition_id,
            athlete_name: r.athlete_name ?? '', club_name: r.club_name ?? '',
            category: `${r.age_category ?? ''} — ${r.weight_category ?? ''}`,
            registration_status: r.registration_status ?? '', discipline: 'kyorugi',
          })));
        } else if (discipline === 'poomsae') {
          const { data } = await supabase
            .from('poomsae_registrations')
            .select('id, competition_id, athlete_name, club_name, belt_grade, age_category, registration_status')
            .eq('competition_id', selectedCompId)
            .order('athlete_name');
          setEntries((data ?? []).map(r => ({
            id: r.id, competition_id: r.competition_id,
            athlete_name: r.athlete_name ?? '', club_name: r.club_name ?? '',
            category: `${r.age_category ?? ''} — ${r.belt_grade ?? ''}`,
            registration_status: r.registration_status ?? '', discipline: 'poomsae',
          })));
        } else {
          const { data } = await supabase
            .from('casse_registrations')
            .select('id, competition_id, athlete_name, club_name, weight_category, board_difficulty, registration_status')
            .eq('competition_id', selectedCompId)
            .order('athlete_name');
          setEntries((data ?? []).map(r => ({
            id: r.id, competition_id: r.competition_id,
            athlete_name: r.athlete_name ?? '', club_name: r.club_name ?? '',
            category: `${r.weight_category ?? ''} — ${r.board_difficulty ?? ''}`,
            registration_status: r.registration_status ?? '', discipline: 'casse',
          })));
        }
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [selectedCompId, discipline]);

  // ── Realtime channel ───────────────────────────────────────────────────────
  useEffect(() => {
    if (!selectedCompId) return;
    const channelName = `judge-scores-${selectedCompId}-tatami-${tatamiNumber}`;
    const ch = supabase.channel(channelName, { config: { broadcast: { self: false } } });
    ch.subscribe(status => {
      setRealtimeConnected(status === 'SUBSCRIBED');
    });
    channelRef.current = ch;
    return () => {
      ch.unsubscribe();
      channelRef.current = null;
      setRealtimeConnected(false);
    };
  }, [selectedCompId, tatamiNumber]);

  // ── Reset scores on entry change ───────────────────────────────────────────
  useEffect(() => {
    setKyorugiScore(DEFAULT_KYORUGI);
    setPoomsaeScore(DEFAULT_POOMSAE);
    setCasseScore(DEFAULT_CASSE);
    setIsLocked(false);
  }, [selectedEntry]);

  // ── Save score to DB ───────────────────────────────────────────────────────
  const handleSave = useCallback(async () => {
    if (!selectedEntry || !user) return;
    setSaving(true);
    try {
      if (discipline === 'kyorugi') {
        const { error } = await supabase.from('kyorugi_judge_scores').upsert({
          registration_id: selectedEntry.id,
          round_number: kyorugiScore.round_number,
          round_label: `Round ${kyorugiScore.round_number}`,
          judge_number: judgeNumber,
          judge_name: user.email ?? 'Juge',
          score_points: kyorugiScore.red_points,
          score_ripostes: kyorugiScore.blue_points,
          deductions: kyorugiScore.red_gam_jeom + kyorugiScore.blue_gam_jeom,
          judge_notes: JSON.stringify({
            red_points: kyorugiScore.red_points,
            blue_points: kyorugiScore.blue_points,
            red_gam_jeom: kyorugiScore.red_gam_jeom,
            blue_gam_jeom: kyorugiScore.blue_gam_jeom,
            red_penalties: kyorugiScore.red_penalties,
            blue_penalties: kyorugiScore.blue_penalties,
            winner_corner: kyorugiScore.winner_corner,
            tatami: tatamiNumber,
          }),
          is_locked: isLocked,
        });
        if (error) throw error;
      } else if (discipline === 'poomsae') {
        const { error } = await supabase.from('poomsae_judge_scores').upsert({
          registration_id: selectedEntry.id,
          round_number: poomsaeScore.round_number,
          round_label: ['Préliminaires', 'Demi-finales', 'Finale'][poomsaeScore.round_number - 1],
          judge_number: judgeNumber,
          judge_name: user.email ?? 'Juge',
          score_accuracy: poomsaeScore.accuracy,
          score_presentation: poomsaeScore.presentation,
          difficulty_level: poomsaeScore.difficulty,
          technique_quality: 0,
          deductions: poomsaeScore.deductions,
          judge_notes: JSON.stringify({ tatami: tatamiNumber }),
          is_locked: isLocked,
        });
        if (error) throw error;
      } else {
        const { error } = await supabase.from('casse_judge_scores').upsert({
          registration_id: selectedEntry.id,
          round_number: casseScore.round_number,
          round_label: ['Qualifications', 'Demi-finales', 'Finale'][casseScore.round_number - 1],
          judge_number: judgeNumber,
          judge_name: user.email ?? 'Juge',
          score_technique: casseScore.technique,
          score_presentation: casseScore.power,
          technique_execution: casseScore.precision,
          technique_power: casseScore.power,
          technique_speed: 0,
          board_difficulty_score: casseScore.board_difficulty,
          board_feedback: '',
          deductions: casseScore.deductions,
          judge_notes: JSON.stringify({ tatami: tatamiNumber }),
          is_locked: isLocked,
        });
        if (error) throw error;
      }
      addToast('success', 'Score enregistré avec succès');
    } catch (err: unknown) {
      addToast('error', (err as Error).message || 'Erreur lors de la sauvegarde');
    } finally {
      setSaving(false);
    }
  }, [selectedEntry, user, discipline, kyorugiScore, poomsaeScore, casseScore, judgeNumber, tatamiNumber, isLocked]);

  // ── Broadcast score ────────────────────────────────────────────────────────
  const handleBroadcast = useCallback(async () => {
    if (!selectedEntry || !channelRef.current) return;
    setBroadcasting(true);
    try {
      await handleSave();

      let summary = '';
      if (discipline === 'kyorugi') {
        const redNet = Math.max(0, kyorugiScore.red_points - kyorugiScore.red_gam_jeom - kyorugiScore.red_penalties);
        const blueNet = Math.max(0, kyorugiScore.blue_points - kyorugiScore.blue_gam_jeom - kyorugiScore.blue_penalties);
        summary = `🔴 ${redNet} pts — 🔵 ${blueNet} pts${kyorugiScore.winner_corner ? ` | Vainqueur: ${kyorugiScore.winner_corner === 'red' ? '🔴 Rouge' : '🔵 Bleu'}` : ''}`;
      } else if (discipline === 'poomsae') {
        const total = Math.max(0, poomsaeScore.accuracy + poomsaeScore.presentation + poomsaeScore.difficulty - poomsaeScore.deductions);
        summary = `⭐ ${total.toFixed(1)} pts (Précision: ${poomsaeScore.accuracy} | Présentation: ${poomsaeScore.presentation} | Difficulté: ${poomsaeScore.difficulty})`;
      } else {
        const total = Math.max(0, casseScore.technique + casseScore.power + casseScore.precision + casseScore.board_difficulty - casseScore.deductions);
        summary = `⚡ ${total.toFixed(1)} pts (Technique: ${casseScore.technique} | Puissance: ${casseScore.power} | Précision: ${casseScore.precision})`;
      }

      await channelRef.current.send({
        type: 'broadcast',
        event: 'score_update',
        payload: {
          discipline,
          entry_id: selectedEntry.id,
          athlete_name: selectedEntry.athlete_name,
          category: selectedEntry.category,
          club_name: selectedEntry.club_name,
          judge_number: judgeNumber,
          tatami_number: tatamiNumber,
          summary,
          timestamp: new Date().toISOString(),
          kyorugi: discipline === 'kyorugi' ? kyorugiScore : null,
          poomsae: discipline === 'poomsae' ? poomsaeScore : null,
          casse: discipline === 'casse' ? casseScore : null,
        },
      });

      await supabase.from('live_match_scores').upsert({
        competition_id: selectedEntry.competition_id,
        tatami_number: tatamiNumber,
        discipline,
        athlete_name: selectedEntry.athlete_name,
        score_data: JSON.stringify({
          summary,
          kyorugi: discipline === 'kyorugi' ? kyorugiScore : null,
          poomsae: discipline === 'poomsae' ? poomsaeScore : null,
          casse: discipline === 'casse' ? casseScore : null,
        }),
        updated_at: new Date().toISOString(),
      });

      const broadcastId = `${Date.now()}-${Math.floor(Math.random() * 10000)}`;
      setBroadcasts(prev => [{
        id: broadcastId,
        discipline,
        athlete_name: selectedEntry.athlete_name,
        category: selectedEntry.category,
        score_summary: summary,
        broadcast_at: new Date().toISOString(),
        status: 'sent',
      }, ...prev.slice(0, 19)]);

      addToast('success', 'Score diffusé aux coachs et athlètes');
    } catch (err: unknown) {
      addToast('error', (err as Error).message || 'Erreur lors de la diffusion');
    } finally {
      setBroadcasting(false);
    }
  }, [selectedEntry, discipline, kyorugiScore, poomsaeScore, casseScore, judgeNumber, tatamiNumber, handleSave]);

  // ── Discipline config ──────────────────────────────────────────────────────
  const disciplineConfig = {
    kyorugi: { label: 'Kyorugi', icon: Swords, color: 'text-red-600', bg: 'bg-red-50', border: 'border-red-200', activeBg: 'bg-red-600' },
    poomsae: { label: 'Poomsae', icon: Star, color: 'text-purple-600', bg: 'bg-purple-50', border: 'border-purple-200', activeBg: 'bg-purple-600' },
    casse: { label: 'Cassé', icon: Zap, color: 'text-amber-600', bg: 'bg-amber-50', border: 'border-amber-200', activeBg: 'bg-amber-600' },
  };

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <div className="max-w-7xl mx-auto px-4 py-6 space-y-6">

        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-800 text-navy-900 flex items-center gap-2">
              <Shield size={24} className="text-primary-600" />
              Interface Juge &amp; Scoreur
            </h1>
            <p className="text-sm text-navy-500 mt-0.5">Saisie des scores en temps réel — Diffusion instantanée aux coachs et athlètes</p>
          </div>
          <div className="flex items-center gap-3">
            <div className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-700 ${
              realtimeConnected ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'
            }`}>
              {realtimeConnected ? <Wifi size={12} /> : <WifiOff size={12} />}
              {realtimeConnected ? 'Temps réel actif' : 'Hors ligne'}
            </div>
            <button
              onClick={() => setShowBroadcastLog(v => !v)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-navy-100 text-navy-700 text-xs font-700 hover:bg-navy-200 transition-colors"
            >
              <Bell size={12} />
              Journal ({broadcasts.length})
            </button>
          </div>
        </div>

        {/* KPI strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {[
            { label: 'Scores diffusés', value: broadcasts.length, icon: Radio, color: 'text-primary-600', bg: 'bg-primary-50' },
            { label: 'Juge N°', value: judgeNumber, icon: Shield, color: 'text-navy-600', bg: 'bg-navy-50' },
            { label: 'Tatami', value: tatamiNumber, icon: Target, color: 'text-amber-600', bg: 'bg-amber-50' },
            { label: 'Participants', value: entries.length, icon: Users, color: 'text-green-600', bg: 'bg-green-50' },
          ].map(kpi => (
            <div key={kpi.label} className={`${kpi.bg} border border-navy-100 rounded-2xl p-4 flex items-center gap-3`}>
              <div className="w-10 h-10 rounded-xl bg-white flex items-center justify-center shadow-sm">
                <kpi.icon size={18} className={kpi.color} />
              </div>
              <div>
                <div className="text-xl font-800 text-navy-800">{kpi.value}</div>
                <div className="text-xs text-navy-500 font-600">{kpi.label}</div>
              </div>
            </div>
          ))}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">

          {/* Left: Config + Entry selector */}
          <div className="space-y-4">

            {/* Discipline tabs */}
            <div className="bg-white border border-navy-100 rounded-2xl p-4 shadow-sm">
              <div className="text-xs font-700 text-navy-500 uppercase tracking-wider mb-3">Discipline</div>
              <div className="grid grid-cols-3 gap-2">
                {(Object.keys(disciplineConfig) as Discipline[]).map(d => {
                  const cfg = disciplineConfig[d];
                  const Icon = cfg.icon;
                  return (
                    <button
                      key={d}
                      onClick={() => setDiscipline(d)}
                      className={`py-2.5 rounded-xl text-xs font-700 flex flex-col items-center gap-1 transition-all border ${
                        discipline === d
                          ? `${cfg.activeBg} text-white border-transparent shadow-md`
                          : `${cfg.bg} ${cfg.color} ${cfg.border} hover:shadow-sm`
                      }`}
                    >
                      <Icon size={16} />
                      {cfg.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Competition + Judge config */}
            <div className="bg-white border border-navy-100 rounded-2xl p-4 shadow-sm space-y-3">
              <div className="text-xs font-700 text-navy-500 uppercase tracking-wider">Configuration</div>
              <div>
                <label className="text-xs font-600 text-navy-600 mb-1 block">Compétition</label>
                <select
                  value={selectedCompId}
                  onChange={e => setSelectedCompId(e.target.value)}
                  className="w-full border border-navy-200 rounded-xl px-3 py-2 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white"
                >
                  <option value="">— Sélectionner —</option>
                  {competitions.map(c => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-600 text-navy-600 mb-1 block">N° Juge</label>
                  <select
                    value={judgeNumber}
                    onChange={e => setJudgeNumber(Number(e.target.value))}
                    className="w-full border border-navy-200 rounded-xl px-3 py-2 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white"
                  >
                    {[1, 2, 3, 4, 5].map(n => <option key={n} value={n}>Juge {n}</option>)}
                  </select>
                </div>
                <div>
                  <label className="text-xs font-600 text-navy-600 mb-1 block">Tatami</label>
                  <select
                    value={tatamiNumber}
                    onChange={e => setTatamiNumber(Number(e.target.value))}
                    className="w-full border border-navy-200 rounded-xl px-3 py-2 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white"
                  >
                    {[1, 2, 3, 4, 5, 6, 7, 8].map(n => <option key={n} value={n}>Tatami {n}</option>)}
                  </select>
                </div>
              </div>
            </div>

            {/* Entry list */}
            <div className="bg-white border border-navy-100 rounded-2xl shadow-sm overflow-hidden">
              <div className="px-4 py-3 border-b border-navy-100 flex items-center justify-between">
                <div className="text-xs font-700 text-navy-500 uppercase tracking-wider">
                  Participants ({entries.length})
                </div>
                {loading && <Loader2 size={14} className="animate-spin text-primary-500" />}
              </div>
              <div className="max-h-80 overflow-y-auto divide-y divide-navy-50">
                {entries.length === 0 && !loading && (
                  <div className="px-4 py-8 text-center text-sm text-navy-400">
                    Aucun participant trouvé
                  </div>
                )}
                {entries.map(entry => (
                  <button
                    key={entry.id}
                    onClick={() => setSelectedEntry(entry)}
                    className={`w-full text-left px-4 py-3 hover:bg-slate-50 transition-colors ${
                      selectedEntry?.id === entry.id ? 'bg-primary-50 border-l-2 border-primary-500' : ''
                    }`}
                  >
                    <div className="font-700 text-sm text-navy-800">{entry.athlete_name}</div>
                    <div className="text-xs text-navy-500 mt-0.5">{entry.category}</div>
                    <div className="text-xs text-navy-400">{entry.club_name}</div>
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Center + Right: Score input */}
          <div className="lg:col-span-2 space-y-4">
            {!selectedEntry ? (
              <div className="bg-white border border-navy-100 rounded-2xl p-12 text-center shadow-sm">
                <div className="w-16 h-16 bg-navy-50 rounded-2xl flex items-center justify-center mx-auto mb-4">
                  <Target size={28} className="text-navy-400" />
                </div>
                <div className="text-lg font-700 text-navy-700 mb-2">Sélectionner un participant</div>
                <div className="text-sm text-navy-400">Choisissez un athlète dans la liste pour commencer la saisie des scores</div>
              </div>
            ) : (
              <div className="bg-white border border-navy-100 rounded-2xl shadow-sm overflow-hidden">
                {/* Athlete header */}
                <div className={`px-5 py-4 border-b border-navy-100 ${
                  discipline === 'kyorugi' ? 'bg-gradient-to-r from-red-50 to-white' :
                  discipline === 'poomsae'? 'bg-gradient-to-r from-purple-50 to-white' : 'bg-gradient-to-r from-amber-50 to-white'
                }`}>
                  <div className="flex items-center justify-between flex-wrap gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        {discipline === 'kyorugi' ? <Swords size={18} className="text-red-600" /> :
                         discipline === 'poomsae' ? <Star size={18} className="text-purple-600" /> :
                         <Zap size={18} className="text-amber-600" />}
                        <span className="font-800 text-lg text-navy-900">{selectedEntry.athlete_name}</span>
                      </div>
                      <div className="text-sm text-navy-500 mt-0.5">{selectedEntry.category} · {selectedEntry.club_name}</div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => setIsLocked(v => !v)}
                        className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-700 transition-all ${
                          isLocked ? 'bg-red-100 text-red-700' : 'bg-green-100 text-green-700'
                        }`}
                      >
                        <Shield size={12} />
                        {isLocked ? 'Verrouillé' : 'Actif'}
                      </button>
                      <button
                        onClick={handleSave}
                        disabled={saving}
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-primary-600 text-white text-xs font-700 hover:bg-primary-700 transition-colors disabled:opacity-50"
                      >
                        {saving ? <Loader2 size={12} className="animate-spin" /> : <Save size={12} />}
                        Sauvegarder
                      </button>
                    </div>
                  </div>
                </div>

                {/* Score panels */}
                <div className="p-5">
                  {discipline === 'kyorugi' && (
                    <KyorugiPanel
                      score={kyorugiScore}
                      onChange={setKyorugiScore}
                      disabled={isLocked}
                      onBroadcast={handleBroadcast}
                      broadcasting={broadcasting}
                    />
                  )}
                  {discipline === 'poomsae' && (
                    <PoomsaePanel
                      score={poomsaeScore}
                      onChange={setPoomsaeScore}
                      disabled={isLocked}
                      onBroadcast={handleBroadcast}
                      broadcasting={broadcasting}
                    />
                  )}
                  {discipline === 'casse' && (
                    <CassePanel
                      score={casseScore}
                      onChange={setCasseScore}
                      disabled={isLocked}
                      onBroadcast={handleBroadcast}
                      broadcasting={broadcasting}
                    />
                  )}
                </div>
              </div>
            )}

            {/* Broadcast log */}
            {showBroadcastLog && (
              <div className="bg-white border border-navy-100 rounded-2xl shadow-sm overflow-hidden">
                <div className="px-4 py-3 border-b border-navy-100">
                  <div className="text-xs font-700 text-navy-500 uppercase tracking-wider">Journal de diffusion</div>
                </div>
                <div className="max-h-64 overflow-y-auto divide-y divide-navy-50">
                  {broadcasts.length === 0 && (
                    <div className="px-4 py-6 text-center text-sm text-navy-400">Aucune diffusion</div>
                  )}
                  {broadcasts.map(b => (
                    <div key={b.id} className="px-4 py-3">
                      <div className="flex items-center justify-between">
                        <span className="font-700 text-sm text-navy-800">{b.athlete_name}</span>
                        <span className="text-xs text-navy-400">{new Date(b.broadcast_at).toLocaleTimeString()}</span>
                      </div>
                      <div className="text-xs text-navy-500 mt-0.5">{b.score_summary}</div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}