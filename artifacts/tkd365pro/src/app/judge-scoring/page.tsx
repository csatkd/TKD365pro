'use client';
import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';








import { Plus, Minus } from 'lucide-react';



import { redirect } from '@/lib/next-compat/navigation';

// ─── Types ────────────────────────────────────────────────────────────────────

interface Competition {
  id: string;
  name: string;
  date_start: string | null;
  city: string | null;
}

interface MatchSlot {
  id: string;
  competition_id: string;
  category_name: string;
  match_id: string;
  red_athlete: string;
  blue_athlete: string;
  round_name: string;
  tatami_number: number;
  scheduled_time: string;
  slot_status: string;
}

interface RoundScore {
  round_number: number;
  round_label: string;
  red_body_points: number;
  red_head_points: number;
  red_penalties: number;
  blue_body_points: number;
  blue_head_points: number;
  blue_penalties: number;
  is_locked: boolean;
  id?: string;
}

interface MatchSummary {
  red_total_score: number;
  blue_total_score: number;
  red_total_penalties: number;
  blue_total_penalties: number;
  rounds_completed: number;
  match_status: string;
  winner: string | null;
  decision_type: string | null;
}

const ROUNDS_CONFIG = [
  { number: 1, label: 'Round 1' },
  { number: 2, label: 'Round 2' },
  { number: 3, label: 'Round 3' },
  { number: 4, label: 'Prolongation' },
];

const DEFAULT_ROUND = (): RoundScore => ({
  round_number: 1,
  round_label: 'Round 1',
  red_body_points: 0,
  red_head_points: 0,
  red_penalties: 0,
  blue_body_points: 0,
  blue_head_points: 0,
  blue_penalties: 0,
  is_locked: false,
});

function calcTotal(r: RoundScore, side: 'red' | 'blue') {
  return side === 'red'
    ? r.red_body_points + r.red_head_points
    : r.blue_body_points + r.blue_head_points;
}

// ─── Counter Button ───────────────────────────────────────────────────────────

interface CounterProps {
  value: number;
  onIncrement: () => void;
  onDecrement: () => void;
  disabled?: boolean;
  color?: 'red' | 'blue';
  label: string;
  points?: number;
}

function Counter({ value, onIncrement, onDecrement, disabled, color = 'red', label, points }: CounterProps) {
  const base = color === 'red' ?'border-red-300 bg-red-50' :'border-blue-300 bg-blue-50';
  const btnInc = color === 'red' ?'bg-red-600 hover:bg-red-700 text-white' :'bg-blue-600 hover:bg-blue-700 text-white';
  const btnDec = 'bg-slate-200 hover:bg-slate-300 text-slate-700';

  return (
    <div className={`flex flex-col items-center gap-1 border rounded-xl p-3 ${base}`}>
      <span className="text-xs font-semibold text-slate-500 uppercase tracking-wide">{label}</span>
      {points !== undefined && (
        <span className="text-xs text-slate-400">{points > 0 ? `+${points} pt${points > 1 ? 's' : ''}` : 'Pénalité'}</span>
      )}
      <div className="flex items-center gap-2 mt-1">
        <button
          onClick={onDecrement}
          disabled={disabled || value <= 0}
          className={`w-8 h-8 rounded-lg flex items-center justify-center font-bold text-lg transition-colors ${btnDec} disabled:opacity-40 disabled:cursor-not-allowed`}
        >
          <Minus size={14} />
        </button>
        <span className="w-10 text-center text-2xl font-bold text-slate-800">{value}</span>
        <button
          onClick={onIncrement}
          disabled={disabled}
          className={`w-8 h-8 rounded-lg flex items-center justify-center font-bold text-lg transition-colors ${btnInc} disabled:opacity-40 disabled:cursor-not-allowed`}
        >
          <Plus size={14} />
        </button>
      </div>
    </div>
  );
}

// ─── Main Component ───────────────────────────────────────────────────────────

export default function JudgeScoringRedirectPage() {
  redirect('/arbitre-live-scoring');
}
