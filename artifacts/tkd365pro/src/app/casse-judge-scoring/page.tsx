'use client';
import React, { useState, useEffect, useCallback, useMemo } from 'react';

import { Plus, Minus,  } from 'lucide-react';







import { redirect } from '@/lib/next-compat/navigation';

interface Competition {
  id: string;
  name: string;
  date_start: string | null;
}

interface CasseReg {
  id: string;
  competition_id: string;
  athlete_name: string;
  club_name: string;
  weight_category: string;
  board_difficulty: string;
  board_count: number;
  technique_type: string;
  registration_status: string;
}

interface JudgeScore {
  id?: string;
  registration_id: string;
  round_number: number;
  round_label: string;
  judge_number: number;
  judge_name: string;
  score_technique: number;
  score_presentation: number;
  technique_execution: number;
  technique_power: number;
  technique_speed: number;
  board_difficulty_score: number;
  board_feedback: string;
  deductions: number;
  judge_notes: string;
  is_locked: boolean;
}

interface RoundAggregate {
  id?: string;
  registration_id: string;
  round_number: number;
  round_label: string;
  judges_count: number;
  raw_technique_sum: number;
  raw_presentation_sum: number;
  raw_execution_sum: number;
  raw_board_difficulty_sum: number;
  deductions_sum: number;
  trimmed_technique: number;
  trimmed_presentation: number;
  trimmed_execution: number;
  trimmed_board_difficulty: number;
  round_total: number;
  is_finalized: boolean;
}

const ROUNDS = [
  { number: 1, label: 'Qualifications' },
  { number: 2, label: 'Demi-finales' },
  { number: 3, label: 'Finale' },
];

// Board difficulty levels for Cassé
const BOARD_DIFFICULTY_LEVELS = [
  { value: 0, label: 'Aucune', desc: 'Pas de difficulté planche' },
  { value: 1, label: 'Niveau 1', desc: 'Planche simple' },
  { value: 2, label: 'Niveau 2', desc: 'Planche intermédiaire' },
  { value: 3, label: 'Niveau 3', desc: 'Planche avancée' },
  { value: 4, label: 'Niveau 4', desc: 'Planche difficile' },
  { value: 5, label: 'Niveau 5', desc: 'Planche maximale' },
];

function ScoreInput({
  value, onChange, disabled, label, max = 10, step = 0.1, color = 'primary',
}: {
  value: number; onChange: (v: number) => void; disabled?: boolean;
  label: string; max?: number; step?: number; color?: string;
}) {
  const btnClass =
    color === 'blue' ? 'bg-blue-500 hover:bg-blue-600' :
    color === 'purple' ? 'bg-purple-500 hover:bg-purple-600' :
    color === 'amber' ? 'bg-amber-500 hover:bg-amber-600' :
    color === 'green' ? 'bg-green-500 hover:bg-green-600' :
    color === 'orange' ? 'bg-orange-500 hover:bg-orange-600' :
    color === 'red'? 'bg-red-400 hover:bg-red-500' : 'bg-primary-500 hover:bg-primary-600';
  return (
    <div className="flex flex-col items-center gap-1">
      {label && <span className="text-xs font-600 text-navy-500 uppercase tracking-wide text-center">{label}</span>}
      <div className="flex items-center gap-1.5">
        <button
          onClick={() => onChange(Math.max(0, parseFloat((value - step).toFixed(2))))}
          disabled={disabled || value <= 0}
          className="w-7 h-7 rounded-lg bg-slate-200 hover:bg-slate-300 text-slate-700 flex items-center justify-center transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
        >
          <Minus size={12} />
        </button>
        <input
          type="number" min={0} max={max} step={step} value={value}
          onChange={e => onChange(Math.min(max, Math.max(0, parseFloat(e.target.value) || 0)))}
          disabled={disabled}
          className="w-16 text-center text-lg font-800 text-navy-800 border border-navy-200 rounded-xl py-1 focus:outline-none focus:ring-2 focus:ring-primary-300 disabled:bg-slate-50 disabled:text-navy-400"
        />
        <button
          onClick={() => onChange(Math.min(max, parseFloat((value + step).toFixed(2))))}
          disabled={disabled || value >= max}
          className={`w-7 h-7 rounded-xl ${btnClass} text-white flex items-center justify-center transition-colors disabled:opacity-40 disabled:cursor-not-allowed`}
        >
          <Plus size={12} />
        </button>
      </div>
      <span className="text-xs text-navy-400">/ {max}</span>
    </div>
  );
}

function BoardDifficultySelector({
  value, onChange, disabled,
}: { value: number; onChange: (v: number) => void; disabled?: boolean }) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex flex-wrap gap-1.5">
        {BOARD_DIFFICULTY_LEVELS.map(dl => (
          <button
            key={dl.value}
            onClick={() => !disabled && onChange(dl.value)}
            disabled={disabled}
            title={dl.desc}
            className={`px-2.5 py-1.5 rounded-lg text-xs font-700 transition-all border ${
              value === dl.value
                ? 'bg-orange-500 text-white border-orange-500 shadow-sm'
                : 'bg-white text-navy-600 border-navy-200 hover:border-orange-300 hover:bg-orange-50'
            } disabled:opacity-50 disabled:cursor-not-allowed`}
          >
            {dl.label}
          </button>
        ))}
      </div>
      <span className="text-xs text-orange-600 font-600">Score difficulté: {value.toFixed(1)} pts</span>
    </div>
  );
}

function computeAggregate(
  scores: JudgeScore[], roundNumber: number, roundLabel: string, regId: string
): RoundAggregate {
  const roundScores = scores.filter(s => s.round_number === roundNumber);
  const n = roundScores.length;
  if (n === 0) {
    return {
      registration_id: regId, round_number: roundNumber, round_label: roundLabel,
      judges_count: 0, raw_technique_sum: 0, raw_presentation_sum: 0,
      raw_execution_sum: 0, raw_board_difficulty_sum: 0,
      deductions_sum: 0, trimmed_technique: 0, trimmed_presentation: 0,
      trimmed_execution: 0, trimmed_board_difficulty: 0,
      round_total: 0, is_finalized: false,
    };
  }

  const techScores = roundScores.map(s => s.score_technique).sort((a, b) => a - b);
  const presScores = roundScores.map(s => s.score_presentation).sort((a, b) => a - b);
  const execScores = roundScores.map(s => s.technique_execution).sort((a, b) => a - b);
  const boardScores = roundScores.map(s => s.board_difficulty_score).sort((a, b) => a - b);
  const deductions = roundScores.reduce((sum, s) => sum + s.deductions, 0);

  // WT standard: drop highest + lowest if 5 judges
  const trim = (arr: number[]) =>
    n >= 5 ? arr.slice(1, -1).reduce((s, v) => s + v, 0) : arr.reduce((s, v) => s + v, 0);

  const trimmedTech = trim(techScores);
  const trimmedPres = trim(presScores);
  const trimmedExec = trim(execScores);
  const trimmedBoard = trim(boardScores);

  const total = parseFloat((trimmedTech + trimmedPres + trimmedExec + trimmedBoard - deductions).toFixed(2));

  return {
    registration_id: regId, round_number: roundNumber, round_label: roundLabel,
    judges_count: n,
    raw_technique_sum: parseFloat(techScores.reduce((s, v) => s + v, 0).toFixed(2)),
    raw_presentation_sum: parseFloat(presScores.reduce((s, v) => s + v, 0).toFixed(2)),
    raw_execution_sum: parseFloat(execScores.reduce((s, v) => s + v, 0).toFixed(2)),
    raw_board_difficulty_sum: parseFloat(boardScores.reduce((s, v) => s + v, 0).toFixed(2)),
    deductions_sum: parseFloat(deductions.toFixed(2)),
    trimmed_technique: parseFloat(trimmedTech.toFixed(2)),
    trimmed_presentation: parseFloat(trimmedPres.toFixed(2)),
    trimmed_execution: parseFloat(trimmedExec.toFixed(2)),
    trimmed_board_difficulty: parseFloat(trimmedBoard.toFixed(2)),
    round_total: Math.max(0, total),
    is_finalized: roundScores.every(s => s.is_locked),
  };
}

export default function CasseJudgeScoringRedirectPage() {
  redirect('/arbitre-live-scoring');
}
