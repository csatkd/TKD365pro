'use client';
import React, { useState, useEffect, useCallback, useRef } from 'react';

import { Plus, Minus, Loader2, Radio } from 'lucide-react';




import { redirect } from '@/lib/next-compat/navigation';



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

export default function JudgeScorerInterfaceRedirectPage() {
  redirect('/arbitre-live-scoring');
}