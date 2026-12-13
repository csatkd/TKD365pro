'use client';
import React, { useState, useEffect, useCallback, useMemo } from 'react';

import { Plus, Minus,  } from 'lucide-react';







import { redirect } from '@/lib/next-compat/navigation';

interface Competition {
  id: string;
  name: string;
  date_start: string | null;
}

interface KyorugiReg {
  id: string;
  competition_id: string;
  athlete_name: string;
  club_name: string;
  weight_category: string;
  age_category: string;
  gender: string;
  registration_status: string;
}

interface JudgeScore {
  id?: string;
  registration_id: string;
  round_number: number;
  round_label: string;
  judge_number: number;
  judge_name: string;
  score_points: number;
  score_ripostes: number;
  deductions: number;
  judge_notes: string;
  is_locked: boolean;
  // Enhanced fields (stored in judge_notes as JSON fallback or separate columns if migrated)
  gam_jeom_count?: number;
  corner?: 'red' | 'blue';
}

interface RoundAggregate {
  id?: string;
  registration_id: string;
  round_number: number;
  round_label: string;
  judges_count: number;
  raw_points_sum: number;
  raw_ripostes_sum: number;
  deductions_sum: number;
  trimmed_points: number;
  trimmed_ripostes: number;
  round_total: number;
  is_finalized: boolean;
}

const ROUNDS = [
  { number: 1, label: 'Round 1' },
  { number: 2, label: 'Round 2' },
  { number: 3, label: 'Round 3 / Finale' },
];

const CORNER_COLORS = {
  red: { bg: 'bg-red-50', border: 'border-red-200', badge: 'bg-red-100 text-red-700', dot: 'bg-red-500' },
  blue: { bg: 'bg-blue-50', border: 'border-blue-200', badge: 'bg-blue-100 text-blue-700', dot: 'bg-blue-500' },
};

// ─── Sub-components ───────────────────────────────────────────────────────────

function IntScoreInput({
  value, onChange, disabled, label, max = 99, color = 'primary',
}: {
  value: number; onChange: (v: number) => void; disabled?: boolean;
  label: string; max?: number; color?: 'primary' | 'red' | 'blue' | 'orange' | 'green' | 'purple';
}) {
  const colorMap: Record<string, string> = {
    primary: 'bg-primary-500 hover:bg-primary-600',
    red: 'bg-red-500 hover:bg-red-600',
    blue: 'bg-blue-500 hover:bg-blue-600',
    orange: 'bg-orange-500 hover:bg-orange-600',
    green: 'bg-green-500 hover:bg-green-600',
    purple: 'bg-purple-500 hover:bg-purple-600',
  };
  const labelColorMap: Record<string, string> = {
    primary: 'text-primary-600',
    red: 'text-red-600',
    blue: 'text-blue-600',
    orange: 'text-orange-600',
    green: 'text-green-600',
    purple: 'text-purple-600',
  };
  return (
    <div className="flex flex-col items-center gap-1">
      <span className={`text-xs font-700 uppercase tracking-wide ${labelColorMap[color]}`}>{label}</span>
      <div className="flex items-center gap-1.5">
        <button
          onClick={() => onChange(Math.max(0, value - 1))}
          disabled={disabled || value <= 0}
          className="w-8 h-8 rounded-xl bg-slate-200 hover:bg-slate-300 text-slate-700 flex items-center justify-center transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
        >
          <Minus size={13} />
        </button>
        <input
          type="number" min={0} max={max} step={1} value={value}
          onChange={e => onChange(Math.min(max, Math.max(0, parseInt(e.target.value) || 0)))}
          disabled={disabled}
          className="w-16 text-center text-xl font-800 text-navy-800 border border-navy-200 rounded-xl py-1.5 focus:outline-none focus:ring-2 focus:ring-primary-300 disabled:bg-slate-50 disabled:text-navy-400"
        />
        <button
          onClick={() => onChange(Math.min(max, value + 1))}
          disabled={disabled || value >= max}
          className={`w-8 h-8 rounded-xl text-white flex items-center justify-center transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${colorMap[color]}`}
        >
          <Plus size={13} />
        </button>
      </div>
      <span className="text-xs text-navy-400">pts</span>
    </div>
  );
}

function GamJeomInput({
  value, onChange, disabled,
}: { value: number; onChange: (v: number) => void; disabled?: boolean }) {
  return (
    <div className="flex flex-col items-center gap-1">
      <span className="text-xs font-700 uppercase tracking-wide text-amber-600">Gam-Jeom</span>
      <div className="flex items-center gap-1.5">
        <button
          onClick={() => onChange(Math.max(0, value - 1))}
          disabled={disabled || value <= 0}
          className="w-8 h-8 rounded-xl bg-slate-200 hover:bg-slate-300 text-slate-700 flex items-center justify-center transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
        >
          <Minus size={13} />
        </button>
        <input
          type="number" min={0} max={20} step={1} value={value}
          onChange={e => onChange(Math.min(20, Math.max(0, parseInt(e.target.value) || 0)))}
          disabled={disabled}
          className="w-16 text-center text-xl font-800 text-amber-700 border border-amber-200 rounded-xl py-1.5 focus:outline-none focus:ring-2 focus:ring-amber-300 disabled:bg-slate-50 disabled:text-navy-400"
        />
        <button
          onClick={() => onChange(Math.min(20, value + 1))}
          disabled={disabled || value >= 20}
          className="w-8 h-8 rounded-xl bg-amber-500 hover:bg-amber-600 text-white flex items-center justify-center transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
        >
          <Plus size={13} />
        </button>
      </div>
      <span className="text-xs text-navy-400">×0.5 pts</span>
    </div>
  );
}

function DeductionInput({
  value, onChange, disabled,
}: { value: number; onChange: (v: number) => void; disabled?: boolean }) {
  return (
    <div className="flex flex-col items-center gap-1">
      <span className="text-xs font-700 uppercase tracking-wide text-red-600">Déductions</span>
      <div className="flex items-center gap-1.5">
        <button
          onClick={() => onChange(Math.max(0, parseFloat((value - 0.5).toFixed(1))))}
          disabled={disabled || value <= 0}
          className="w-8 h-8 rounded-xl bg-slate-200 hover:bg-slate-300 text-slate-700 flex items-center justify-center transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
        >
          <Minus size={13} />
        </button>
        <input
          type="number" min={0} max={10} step={0.5} value={value}
          onChange={e => onChange(Math.min(10, Math.max(0, parseFloat(e.target.value) || 0)))}
          disabled={disabled}
          className="w-16 text-center text-xl font-800 text-red-700 border border-red-200 rounded-xl py-1.5 focus:outline-none focus:ring-2 focus:ring-red-300 disabled:bg-slate-50 disabled:text-navy-400"
        />
        <button
          onClick={() => onChange(Math.min(10, parseFloat((value + 0.5).toFixed(1))))}
          disabled={disabled || value >= 10}
          className="w-8 h-8 rounded-xl bg-red-500 hover:bg-red-600 text-white flex items-center justify-center transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
        >
          <Plus size={13} />
        </button>
      </div>
      <span className="text-xs text-navy-400">/ 10</span>
    </div>
  );
}

// ─── Aggregate computation ────────────────────────────────────────────────────

function computeAggregate(
  scores: JudgeScore[], roundNumber: number, roundLabel: string, regId: string
): RoundAggregate {
  const roundScores = scores.filter(s => s.round_number === roundNumber);
  const n = roundScores.length;
  if (n === 0) {
    return {
      registration_id: regId, round_number: roundNumber, round_label: roundLabel,
      judges_count: 0, raw_points_sum: 0, raw_ripostes_sum: 0, deductions_sum: 0,
      trimmed_points: 0, trimmed_ripostes: 0, round_total: 0, is_finalized: false,
    };
  }
  const pointsArr = roundScores.map(s => s.score_points).sort((a, b) => a - b);
  const ripostesArr = roundScores.map(s => s.score_ripostes).sort((a, b) => a - b);
  const deductions = roundScores.reduce((sum, s) => sum + s.deductions, 0);

  let trimmedPoints = pointsArr.reduce((s, v) => s + v, 0);
  let trimmedRipostes = ripostesArr.reduce((s, v) => s + v, 0);
  if (n >= 5) {
    trimmedPoints = pointsArr.slice(1, -1).reduce((s, v) => s + v, 0);
    trimmedRipostes = ripostesArr.slice(1, -1).reduce((s, v) => s + v, 0);
  }
  const total = parseFloat((trimmedPoints + trimmedRipostes - deductions).toFixed(2));
  return {
    registration_id: regId, round_number: roundNumber, round_label: roundLabel,
    judges_count: n,
    raw_points_sum: pointsArr.reduce((s, v) => s + v, 0),
    raw_ripostes_sum: ripostesArr.reduce((s, v) => s + v, 0),
    deductions_sum: parseFloat(deductions.toFixed(2)),
    trimmed_points: trimmedPoints,
    trimmed_ripostes: trimmedRipostes,
    round_total: Math.max(0, total),
    is_finalized: roundScores.every(s => s.is_locked),
  };
}

// ─── Main page ────────────────────────────────────────────────────────────────

export default function KyorugiJudgeScoringRedirectPage() {
  redirect('/arbitre-live-scoring');
}
