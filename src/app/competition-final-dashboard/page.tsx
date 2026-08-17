'use client';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import TopBar from '@/components/TopBar';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { createClient } from '@/lib/supabase/client';
import { useActiveCompetition } from '@/contexts/ActiveCompetitionContext';
import ActiveCompetitionBadge from '@/components/ActiveCompetitionBadge';
import { Trophy, Medal, Star, Flame, Swords, GitBranch, RefreshCw, Target, Award, Users, CheckCircle2, Clock, Zap, BarChart2, Crown, Shield, ArrowUp, Download, FileDown, Layers, Settings2, Globe, Filter, Image, AlignLeft, Play, ChevronDown, ChevronUp, CheckCircle, XCircle, Loader2, Package } from 'lucide-react';
import {
  exportFinalResultsPDF,
  exportBracketTreePDF,
  exportRankingsPDF,
  exportMedalProjectionsPDF,
  exportCompleteFederationRecordPDF,
  runBatchExport,
  DEFAULT_REPORT_CONFIG,
  type ReportConfig,
  type BatchExportJob,
} from '@/lib/competitionPdfExport';

// ─── Types ────────────────────────────────────────────────────────────────────
type Discipline = 'kyorugi' | 'poomsae' | 'casse';
type MatchStatus = 'pending' | 'in_progress' | 'paused' | 'completed' | 'cancelled';
type BracketSide = 'winners' | 'losers' | 'grand_final';

interface Competition { id: string; name: string; }

interface MatchResult {
  id: string;
  round_number: number;
  match_number: number;
  athlete1_name: string;
  athlete1_club: string;
  athlete2_name: string;
  athlete2_club: string;
  score_athlete1: string;
  score_athlete2: string;
  winner_name: string;
  status: MatchStatus;
  category: string;
  format: string;
  bracket_side?: BracketSide;
  is_bye: boolean;
}

interface AthleteRanking {
  name: string;
  club: string;
  category: string;
  wins: number;
  losses: number;
  totalScore: number;
  matchesPlayed: number;
  rank: number;
  medalProjection: 'gold' | 'silver' | 'bronze' | 'qualified' | 'eliminated' | null;
  bracketStatus: 'active' | 'eliminated' | 'champion' | 'finalist';
  discipline: Discipline;
}

interface DisciplineStats {
  total: number;
  completed: number;
  pending: number;
  inProgress: number;
}

// ─── Constants ────────────────────────────────────────────────────────────────
const DISCIPLINE_CONFIG: Record<Discipline, {
  label: string; icon: React.ReactNode; color: string; bg: string;
  border: string; gradient: string; table: string;
}> = {
  kyorugi: {
    label: 'Kyorugi', icon: <Swords size={16} />,
    color: 'text-red-700', bg: 'bg-red-50', border: 'border-red-200',
    gradient: 'from-red-600 to-red-800', table: 'kyorugi_match_pairings',
  },
  poomsae: {
    label: 'Poomsae', icon: <Star size={16} />,
    color: 'text-purple-700', bg: 'bg-purple-50', border: 'border-purple-200',
    gradient: 'from-purple-600 to-purple-800', table: 'poomsae_match_pairings',
  },
  casse: {
    label: 'Cassé', icon: <Flame size={16} />,
    color: 'text-orange-700', bg: 'bg-orange-50', border: 'border-orange-200',
    gradient: 'from-orange-600 to-orange-800', table: 'casse_match_pairings',
  },
};

const MEDAL_CONFIG: Record<string, { label: string; color: string; icon: React.ReactNode }> = {
  gold: { label: 'Or', color: 'text-yellow-600 bg-yellow-50 border-yellow-200', icon: <Crown size={12} /> },
  silver: { label: 'Argent', color: 'text-slate-500 bg-slate-50 border-slate-200', icon: <Medal size={12} /> },
  bronze: { label: 'Bronze', color: 'text-amber-700 bg-amber-50 border-amber-200', icon: <Award size={12} /> },
  qualified: { label: 'Qualifié', color: 'text-green-700 bg-green-50 border-green-200', icon: <CheckCircle2 size={12} /> },
  eliminated: { label: 'Éliminé', color: 'text-red-600 bg-red-50 border-red-200', icon: <Shield size={12} /> },
};

// ─── Helpers ──────────────────────────────────────────────────────────────────
function getMatchCategory(match: Record<string, string>, discipline: Discipline): string {
  if (discipline === 'kyorugi') return `${match.weight_category ?? ''} · ${match.age_category ?? ''} · ${match.gender ?? ''}`;
  if (discipline === 'poomsae') return `${match.belt_grade ?? ''} · ${match.age_category ?? ''} · ${match.performance_type ?? ''}`;
  return `${match.belt_grade ?? ''} · ${match.weight_category ?? ''} · ${match.board_difficulty ?? ''}`;
}

function computeAthleteRankings(matches: MatchResult[], discipline: Discipline): AthleteRanking[] {
  const map = new Map<string, AthleteRanking>();

  for (const m of matches) {
    if (m.is_bye || m.status === 'cancelled') continue;

    const athletes = [
      { name: m.athlete1_name, club: m.athlete1_club, score: parseFloat(m.score_athlete1) || 0 },
      { name: m.athlete2_name, club: m.athlete2_club, score: parseFloat(m.score_athlete2) || 0 },
    ];

    for (const a of athletes) {
      if (!a.name) continue;
      if (!map.has(a.name)) {
        map.set(a.name, {
          name: a.name, club: a.club, category: m.category,
          wins: 0, losses: 0, totalScore: 0, matchesPlayed: 0,
          rank: 0, medalProjection: null, bracketStatus: 'active', discipline,
        });
      }
      const entry = map.get(a.name)!;
      entry.totalScore += a.score;
      if (m.status === 'completed') {
        entry.matchesPlayed += 1;
        if (m.winner_name === a.name) entry.wins += 1;
        else if (m.winner_name && m.winner_name !== a.name) entry.losses += 1;
      }
    }
  }

  const rankings = Array.from(map.values()).sort((a, b) => {
    if (b.wins !== a.wins) return b.wins - a.wins;
    return b.totalScore - a.totalScore;
  });

  rankings.forEach((r, i) => {
    r.rank = i + 1;
    if (r.losses >= 2) r.bracketStatus = 'eliminated';
    if (i === 0 && r.wins > 0) {
      r.medalProjection = 'gold';
      r.bracketStatus = 'champion';
    } else if (i === 1) {
      r.medalProjection = 'silver';
      r.bracketStatus = 'finalist';
    } else if (i === 2 || i === 3) {
      r.medalProjection = 'bronze';
    } else if (r.losses === 0 && r.matchesPlayed > 0) {
      r.medalProjection = 'qualified';
    } else if (r.losses >= 2) {
      r.medalProjection = 'eliminated';
      r.bracketStatus = 'eliminated';
    }
  });

  return rankings;
}

function computeStats(matches: MatchResult[]): DisciplineStats {
  return {
    total: matches.length,
    completed: matches.filter(m => m.status === 'completed').length,
    pending: matches.filter(m => m.status === 'pending').length,
    inProgress: matches.filter(m => m.status === 'in_progress').length,
  };
}

// ─── Sub-components ───────────────────────────────────────────────────────────
function StatCard({ label, value, icon, color }: { label: string; value: number | string; icon: React.ReactNode; color: string }) {
  return (
    <div className="bg-white rounded-2xl border border-navy-100 p-4 flex items-center gap-3">
      <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${color}`}>{icon}</div>
      <div>
        <p className="text-2xl font-bold text-navy-900">{value}</p>
        <p className="text-xs text-navy-500">{label}</p>
      </div>
    </div>
  );
}

function ProgressBar({ completed, total, color }: { completed: number; total: number; color: string }) {
  const pct = total > 0 ? Math.round((completed / total) * 100) : 0;
  return (
    <div className="flex items-center gap-2">
      <div className="flex-1 h-2 bg-slate-100 rounded-full overflow-hidden">
        <div className={`h-full rounded-full transition-all ${color}`} style={{ width: `${pct}%` }} />
      </div>
      <span className="text-xs font-semibold text-navy-600 w-10 text-right">{pct}%</span>
    </div>
  );
}

function MedalBadge({ projection }: { projection: string | null }) {
  if (!projection || !MEDAL_CONFIG[projection]) return null;
  const cfg = MEDAL_CONFIG[projection];
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold border ${cfg.color}`}>
      {cfg.icon}{cfg.label}
    </span>
  );
}

function RankingTable({ rankings, discipline }: { rankings: AthleteRanking[]; discipline: Discipline }) {
  if (rankings.length === 0) {
    return <p className="text-center text-navy-400 py-8 text-sm">Aucun athlète classé pour cette discipline.</p>;
  }
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-navy-100">
            <th className="text-left py-2 px-3 text-xs font-semibold text-navy-500 w-10">#</th>
            <th className="text-left py-2 px-3 text-xs font-semibold text-navy-500">Athlète</th>
            <th className="text-left py-2 px-3 text-xs font-semibold text-navy-500 hidden md:table-cell">Catégorie</th>
            <th className="text-center py-2 px-3 text-xs font-semibold text-navy-500">V/D</th>
            <th className="text-right py-2 px-3 text-xs font-semibold text-navy-500">Score</th>
            <th className="text-center py-2 px-3 text-xs font-semibold text-navy-500">Statut</th>
            <th className="text-center py-2 px-3 text-xs font-semibold text-navy-500">Projection</th>
          </tr>
        </thead>
        <tbody>
          {rankings.map((r) => (
            <tr key={r.name} className={`border-b border-navy-50 hover:bg-slate-50 transition-colors ${r.rank <= 3 ? 'bg-amber-50/30' : ''}`}>
              <td className="py-2.5 px-3">
                {r.rank === 1 ? <Crown size={16} className="text-yellow-500" /> :
                  r.rank === 2 ? <Medal size={16} className="text-slate-400" /> :
                    r.rank === 3 ? <Award size={16} className="text-amber-600" /> :
                      <span className="text-navy-400 font-medium">{r.rank}</span>}
              </td>
              <td className="py-2.5 px-3">
                <p className="font-semibold text-navy-900 leading-tight">{r.name}</p>
                <p className="text-xs text-navy-400">{r.club}</p>
              </td>
              <td className="py-2.5 px-3 hidden md:table-cell">
                <span className="text-xs text-navy-500">{r.category}</span>
              </td>
              <td className="py-2.5 px-3 text-center">
                <span className="font-semibold text-green-700">{r.wins}</span>
                <span className="text-navy-300 mx-0.5">/</span>
                <span className="font-semibold text-red-600">{r.losses}</span>
              </td>
              <td className="py-2.5 px-3 text-right font-mono font-semibold text-navy-800">
                {r.totalScore.toFixed(1)}
              </td>
              <td className="py-2.5 px-3 text-center">
                {r.bracketStatus === 'champion' && <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-yellow-100 text-yellow-700 border border-yellow-200"><Crown size={10} />Champion</span>}
                {r.bracketStatus === 'finalist' && <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-blue-100 text-blue-700 border border-blue-200"><ArrowUp size={10} />Finaliste</span>}
                {r.bracketStatus === 'active' && <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-green-100 text-green-700 border border-green-200"><Zap size={10} />Actif</span>}
                {r.bracketStatus === 'eliminated' && <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-red-100 text-red-600 border border-red-200"><Shield size={10} />Éliminé</span>}
              </td>
              <td className="py-2.5 px-3 text-center">
                <MedalBadge projection={r.medalProjection} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function BracketProgressionView({ matches }: { matches: MatchResult[] }) {
  const rounds = Array.from(new Set(matches.map(m => m.round_number))).sort((a, b) => a - b);

  if (rounds.length === 0) return <p className="text-center text-navy-400 py-8 text-sm">Aucun match disponible.</p>;

  return (
    <div className="overflow-x-auto pb-2">
      <div className="flex gap-4 min-w-max">
        {rounds.map(round => {
          const roundMatches = matches.filter(m => m.round_number === round);
          const completed = roundMatches.filter(m => m.status === 'completed').length;
          return (
            <div key={round} className="flex flex-col gap-2 min-w-[200px]">
              <div className="flex items-center justify-between mb-1">
                <span className="text-xs font-bold text-navy-600">Round {round}</span>
                <span className="text-xs text-navy-400">{completed}/{roundMatches.length}</span>
              </div>
              {roundMatches.map(m => (
                <div key={m.id} className={`rounded-xl border p-3 text-xs ${m.status === 'completed' ? 'border-green-200 bg-green-50' : m.status === 'in_progress' ? 'border-blue-200 bg-blue-50' : 'border-navy-100 bg-white'}`}>
                  {m.bracket_side && (
                    <span className={`inline-block mb-1 px-1.5 py-0.5 rounded text-[10px] font-semibold ${m.bracket_side === 'winners' ? 'bg-green-100 text-green-700' : m.bracket_side === 'losers' ? 'bg-orange-100 text-orange-700' : 'bg-purple-100 text-purple-700'}`}>
                      {m.bracket_side === 'winners' ? 'Gagnants' : m.bracket_side === 'losers' ? 'Perdants' : 'Grande Finale'}
                    </span>
                  )}
                  <div className={`flex items-center justify-between gap-2 py-0.5 ${m.winner_name === m.athlete1_name && m.status === 'completed' ? 'font-bold text-navy-900' : 'text-navy-600'}`}>
                    <span className="truncate max-w-[100px]">{m.athlete1_name || 'BYE'}</span>
                    <span className="font-mono font-bold text-navy-800 shrink-0">{m.score_athlete1 || '—'}</span>
                  </div>
                  <div className={`flex items-center justify-between gap-2 py-0.5 ${m.winner_name === m.athlete2_name && m.status === 'completed' ? 'font-bold text-navy-900' : 'text-navy-600'}`}>
                    <span className="truncate max-w-[100px]">{m.athlete2_name || 'BYE'}</span>
                    <span className="font-mono font-bold text-navy-800 shrink-0">{m.score_athlete2 || '—'}</span>
                  </div>
                  {m.status === 'completed' && m.winner_name && (
                    <div className="mt-1.5 pt-1.5 border-t border-green-200 flex items-center gap-1 text-green-700 font-semibold">
                      <Trophy size={10} /><span className="truncate">{m.winner_name}</span>
                    </div>
                  )}
                  {m.status === 'in_progress' && (
                    <div className="mt-1.5 pt-1.5 border-t border-blue-200 flex items-center gap-1 text-blue-600">
                      <Clock size={10} /><span>En cours</span>
                    </div>
                  )}
                </div>
              ))}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function FinalScoresTable({ matches }: { matches: MatchResult[] }) {
  const completed = matches.filter(m => m.status === 'completed' && !m.is_bye);
  if (completed.length === 0) return <p className="text-center text-navy-400 py-8 text-sm">Aucun score final enregistré.</p>;

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-navy-100">
            <th className="text-left py-2 px-3 text-xs font-semibold text-navy-500">Match</th>
            <th className="text-left py-2 px-3 text-xs font-semibold text-navy-500 hidden md:table-cell">Catégorie</th>
            <th className="text-center py-2 px-3 text-xs font-semibold text-navy-500">Athlète 1</th>
            <th className="text-center py-2 px-3 text-xs font-semibold text-navy-500">Score</th>
            <th className="text-center py-2 px-3 text-xs font-semibold text-navy-500">Athlète 2</th>
            <th className="text-center py-2 px-3 text-xs font-semibold text-navy-500">Vainqueur</th>
          </tr>
        </thead>
        <tbody>
          {completed.map(m => (
            <tr key={m.id} className="border-b border-navy-50 hover:bg-slate-50 transition-colors">
              <td className="py-2.5 px-3">
                <p className="font-semibold text-navy-700 text-xs">R{m.round_number} · M{m.match_number}</p>
                {m.bracket_side && (
                  <span className={`text-[10px] font-medium ${m.bracket_side === 'winners' ? 'text-green-600' : m.bracket_side === 'losers' ? 'text-orange-600' : 'text-purple-600'}`}>
                    {m.bracket_side === 'winners' ? 'Gagnants' : m.bracket_side === 'losers' ? 'Perdants' : 'Grande Finale'}
                  </span>
                )}
              </td>
              <td className="py-2.5 px-3 hidden md:table-cell">
                <span className="text-xs text-navy-500">{m.category}</span>
              </td>
              <td className={`py-2.5 px-3 text-center text-xs ${m.winner_name === m.athlete1_name ? 'font-bold text-navy-900' : 'text-navy-500'}`}>
                {m.athlete1_name}
              </td>
              <td className="py-2.5 px-3 text-center">
                <span className="font-mono font-bold text-navy-800 bg-slate-100 px-2 py-0.5 rounded-lg text-xs">
                  {m.score_athlete1 || '0'} — {m.score_athlete2 || '0'}
                </span>
              </td>
              <td className={`py-2.5 px-3 text-center text-xs ${m.winner_name === m.athlete2_name ? 'font-bold text-navy-900' : 'text-navy-500'}`}>
                {m.athlete2_name}
              </td>
              <td className="py-2.5 px-3 text-center">
                {m.winner_name ? (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-yellow-100 text-yellow-700 border border-yellow-200">
                    <Trophy size={10} />{m.winner_name}
                  </span>
                ) : <span className="text-navy-300 text-xs">—</span>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ─── Report Customizer Panel ──────────────────────────────────────────────────
function ReportCustomizerPanel({
  config,
  onChange,
}: {
  config: ReportConfig;
  onChange: (c: ReportConfig) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  function toggleDiscipline(d: Discipline) {
    const next = config.disciplines.includes(d)
      ? config.disciplines.filter(x => x !== d)
      : [...config.disciplines, d];
    if (next.length === 0) return; // at least one
    onChange({ ...config, disciplines: next });
  }

  function handleLogoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      onChange({ ...config, logoUrl: ev.target?.result as string });
    };
    reader.readAsDataURL(file);
  }

  const disciplineLabels: Record<Discipline, string> = { kyorugi: 'Kyorugi', poomsae: 'Poomsae', casse: 'Cassé' };

  return (
    <div className="bg-white rounded-2xl border border-navy-100 overflow-hidden">
      <button
        onClick={() => setExpanded(v => !v)}
        className="w-full flex items-center justify-between px-4 py-3.5 hover:bg-slate-50 transition-colors"
      >
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-indigo-50 flex items-center justify-center">
            <Settings2 size={15} className="text-indigo-600" />
          </div>
          <div className="text-left">
            <p className="font-bold text-navy-800 text-sm">Personnalisation des Rapports</p>
            <p className="text-xs text-navy-400">Logo, pied de page, filtres disciplines, langue</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {/* Quick badges */}
          <span className={`text-[10px] px-2 py-0.5 rounded-full font-semibold border ${config.language === 'fr' ? 'bg-blue-50 text-blue-700 border-blue-200' : 'bg-green-50 text-green-700 border-green-200'}`}>
            {config.language === 'fr' ? '🇫🇷 FR' : '🇬🇧 EN'}
          </span>
          <span className="text-[10px] px-2 py-0.5 rounded-full font-semibold bg-slate-100 text-navy-600 border border-navy-100">
            {config.disciplines.length} discipline{config.disciplines.length > 1 ? 's' : ''}
          </span>
          {expanded ? <ChevronUp size={16} className="text-navy-400" /> : <ChevronDown size={16} className="text-navy-400" />}
        </div>
      </button>

      {expanded && (
        <div className="border-t border-navy-100 p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {/* Logo Upload */}
          <div className="space-y-2">
            <label className="flex items-center gap-1.5 text-xs font-semibold text-navy-700">
              <Image size={13} className="text-indigo-500" />
              Logo Header
            </label>
            <div
              onClick={() => fileRef.current?.click()}
              className="border-2 border-dashed border-navy-200 rounded-xl p-3 cursor-pointer hover:border-indigo-300 hover:bg-indigo-50/30 transition-colors flex flex-col items-center gap-2 min-h-[80px] justify-center"
            >
              {config.logoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={config.logoUrl} alt="Logo aperçu" className="max-h-12 max-w-full object-contain rounded" />
              ) : (
                <>
                  <Image size={20} className="text-navy-300" />
                  <span className="text-[10px] text-navy-400 text-center">Cliquer pour uploader<br />PNG / JPG</span>
                </>
              )}
            </div>
            {config.logoUrl && (
              <button
                onClick={() => onChange({ ...config, logoUrl: '' })}
                className="text-[10px] text-red-500 hover:text-red-700 transition-colors"
              >
                Supprimer le logo
              </button>
            )}
            <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/jpg" className="hidden" onChange={handleLogoUpload} />
          </div>

          {/* Footer Text */}
          <div className="space-y-2">
            <label className="flex items-center gap-1.5 text-xs font-semibold text-navy-700">
              <AlignLeft size={13} className="text-indigo-500" />
              Pied de page personnalisé
            </label>
            <textarea
              value={config.footerText ?? ''}
              onChange={e => onChange({ ...config, footerText: e.target.value })}
              placeholder="Ex : Fédération Nationale de Taekwondo — Document confidentiel"
              rows={3}
              className="w-full text-xs border border-navy-200 rounded-xl px-3 py-2 bg-white text-navy-800 placeholder-navy-300 focus:outline-none focus:ring-2 focus:ring-indigo-300 resize-none"
            />
            <p className="text-[10px] text-navy-400">Laissez vide pour le texte par défaut TKD365 Pro</p>
          </div>

          {/* Discipline Filters */}
          <div className="space-y-2">
            <label className="flex items-center gap-1.5 text-xs font-semibold text-navy-700">
              <Filter size={13} className="text-indigo-500" />
              Filtres par discipline
            </label>
            <div className="space-y-2">
              {(['kyorugi', 'poomsae', 'casse'] as Discipline[]).map(d => {
                const active = config.disciplines.includes(d);
                const dcfg = DISCIPLINE_CONFIG[d];
                return (
                  <button
                    key={d}
                    onClick={() => toggleDiscipline(d)}
                    className={`w-full flex items-center gap-2 px-3 py-2 rounded-xl border text-xs font-semibold transition-all ${active ? `${dcfg.bg} ${dcfg.color} ${dcfg.border}` : 'bg-slate-50 text-navy-400 border-navy-100'}`}
                  >
                    <span className={`w-4 h-4 rounded flex items-center justify-center border ${active ? 'bg-current border-current' : 'border-navy-200'}`}>
                      {active && <CheckCircle2 size={10} className="text-white" />}
                    </span>
                    {dcfg.icon}
                    {disciplineLabels[d]}
                  </button>
                );
              })}
            </div>
            <p className="text-[10px] text-navy-400">Disciplines incluses dans les exports batch et rapport complet</p>
          </div>

          {/* Language Toggle */}
          <div className="space-y-2">
            <label className="flex items-center gap-1.5 text-xs font-semibold text-navy-700">
              <Globe size={13} className="text-indigo-500" />
              Langue des rapports
            </label>
            <div className="flex flex-col gap-2">
              {(['fr', 'en'] as const).map(lang => (
                <button
                  key={lang}
                  onClick={() => onChange({ ...config, language: lang })}
                  className={`flex items-center gap-3 px-3 py-2.5 rounded-xl border text-xs font-semibold transition-all ${config.language === lang ? 'bg-indigo-600 text-white border-indigo-600 shadow-md' : 'bg-white text-navy-600 border-navy-200 hover:bg-slate-50'}`}
                >
                  <span className="text-base">{lang === 'fr' ? '🇫🇷' : '🇬🇧'}</span>
                  <div className="text-left">
                    <p>{lang === 'fr' ? 'Français' : 'English'}</p>
                    <p className={`text-[10px] ${config.language === lang ? 'text-indigo-200' : 'text-navy-400'}`}>
                      {lang === 'fr' ? 'Labels en français' : 'Labels in English'}
                    </p>
                  </div>
                  {config.language === lang && <CheckCircle2 size={14} className="ml-auto" />}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Batch Export Panel ───────────────────────────────────────────────────────
function BatchExportPanel({
  matchesByDiscipline,
  rankingsByDiscipline,
  competitionName,
  config,
  disabled,
}: {
  matchesByDiscipline: Record<Discipline, MatchResult[]>;
  rankingsByDiscipline: Record<Discipline, AthleteRanking[]>;
  competitionName: string;
  config: ReportConfig;
  disabled: boolean;
}) {
  const [jobs, setJobs] = useState<BatchExportJob[]>([]);
  const [running, setRunning] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [done, setDone] = useState(false);

  const doneCount = jobs.filter(j => j.status === 'done').length;
  const errorCount = jobs.filter(j => j.status === 'error').length;
  const totalCount = jobs.length;

  async function startBatch() {
    if (running || disabled) return;
    setRunning(true);
    setDone(false);
    setExpanded(true);

    await runBatchExport(
      matchesByDiscipline,
      rankingsByDiscipline,
      competitionName,
      config,
      (updatedJobs) => setJobs(updatedJobs),
    );

    setRunning(false);
    setDone(true);
  }

  function reset() {
    setJobs([]);
    setDone(false);
    setExpanded(false);
  }

  const statusIcon = (status: BatchExportJob['status']) => {
    if (status === 'done') return <CheckCircle size={14} className="text-green-500 shrink-0" />;
    if (status === 'error') return <XCircle size={14} className="text-red-500 shrink-0" />;
    if (status === 'running') return <Loader2 size={14} className="text-blue-500 animate-spin shrink-0" />;
    return <div className="w-3.5 h-3.5 rounded-full border-2 border-navy-200 shrink-0" />;
  };

  return (
    <div className="bg-white rounded-2xl border border-navy-100 overflow-hidden">
      <div className="flex items-center justify-between px-4 py-3.5">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-emerald-50 flex items-center justify-center">
            <Package size={15} className="text-emerald-600" />
          </div>
          <div>
            <p className="font-bold text-navy-800 text-sm">Export Batch Planifié</p>
            <p className="text-xs text-navy-400">
              {running
                ? `Génération en cours… ${doneCount}/${totalCount}`
                : done
                  ? `Terminé — ${doneCount} fichier(s) exporté(s)${errorCount > 0 ? `, ${errorCount} erreur(s)` : ''}`
                  : `Exporte tous les rapports (${config.disciplines.length} discipline(s)) en une seule opération`}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {done && (
            <button
              onClick={reset}
              className="text-xs text-navy-400 hover:text-navy-600 transition-colors px-2 py-1 rounded-lg hover:bg-slate-100"
            >
              Réinitialiser
            </button>
          )}
          {jobs.length > 0 && (
            <button
              onClick={() => setExpanded(v => !v)}
              className="text-xs text-navy-400 hover:text-navy-600 transition-colors p-1.5 rounded-lg hover:bg-slate-100"
            >
              {expanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
            </button>
          )}
          <button
            onClick={startBatch}
            disabled={running || disabled}
            className="flex items-center gap-2 px-4 py-2 bg-emerald-600 text-white rounded-xl text-sm font-semibold hover:bg-emerald-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed shadow-sm"
          >
            {running ? (
              <><Loader2 size={14} className="animate-spin" />En cours…</>
            ) : (
              <><Play size={14} />Lancer l&apos;export batch</>
            )}
          </button>
        </div>
      </div>

      {/* Progress bar */}
      {running && totalCount > 0 && (
        <div className="px-4 pb-2">
          <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
            <div
              className="h-full bg-emerald-500 rounded-full transition-all duration-300"
              style={{ width: `${Math.round((doneCount / totalCount) * 100)}%` }}
            />
          </div>
        </div>
      )}

      {/* Job list */}
      {expanded && jobs.length > 0 && (
        <div className="border-t border-navy-100 px-4 py-3 space-y-1.5 max-h-64 overflow-y-auto">
          {jobs.map(job => (
            <div key={job.id} className={`flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs transition-colors ${job.status === 'running' ? 'bg-blue-50 border border-blue-100' : job.status === 'done' ? 'bg-green-50 border border-green-100' : job.status === 'error' ? 'bg-red-50 border border-red-100' : 'bg-slate-50 border border-slate-100'}`}>
              {statusIcon(job.status)}
              <span className={`flex-1 font-medium ${job.status === 'done' ? 'text-green-700' : job.status === 'error' ? 'text-red-600' : job.status === 'running' ? 'text-blue-700' : 'text-navy-500'}`}>
                {job.label}
              </span>
              {job.status === 'done' && <span className="text-green-500 text-[10px] font-semibold">✓ Téléchargé</span>}
              {job.status === 'error' && <span className="text-red-500 text-[10px]">{job.error}</span>}
              {job.status === 'running' && <span className="text-blue-500 text-[10px] font-semibold">Génération…</span>}
            </div>
          ))}
        </div>
      )}

      {/* Summary when done */}
      {done && !expanded && (
        <div className="border-t border-navy-100 px-4 py-2.5 flex items-center gap-3">
          <div className="flex items-center gap-1.5 text-xs text-green-700 font-semibold">
            <CheckCircle size={13} />{doneCount} fichier(s) téléchargé(s)
          </div>
          {errorCount > 0 && (
            <div className="flex items-center gap-1.5 text-xs text-red-600 font-semibold">
              <XCircle size={13} />{errorCount} erreur(s)
            </div>
          )}
          <button onClick={() => setExpanded(true)} className="ml-auto text-[10px] text-navy-400 hover:text-navy-600 transition-colors">
            Voir détails
          </button>
        </div>
      )}
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────
export default function CompetitionFinalDashboardPage() {
  const { toast, toasts, removeToast } = useToast();
  const { activeCompetition } = useActiveCompetition();

  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [selectedCompId, setSelectedCompId] = useState<string>('');
  const [activeDiscipline, setActiveDiscipline] = useState<Discipline>('kyorugi');
  const [activeTab, setActiveTab] = useState<'scores' | 'rankings' | 'brackets' | 'projections'>('scores');
  const [loading, setLoading] = useState(false);
  const [lastRefresh, setLastRefresh] = useState<Date | null>(null);
  const [pdfLoading, setPdfLoading] = useState<string | null>(null);

  // Report config state
  const [reportConfig, setReportConfig] = useState<ReportConfig>(DEFAULT_REPORT_CONFIG);

  const [matchesByDiscipline, setMatchesByDiscipline] = useState<Record<Discipline, MatchResult[]>>({
    kyorugi: [], poomsae: [], casse: [],
  });

  const supabase = createClient();

  // Load competitions
  useEffect(() => {
    async function loadComps() {
      const { data } = await supabase
        .from('competitions')
        .select('id, name')
        .order('created_at', { ascending: false })
        .limit(30);
      if (data) {
        setCompetitions(data);
        const preferred = activeCompetition?.id ?? data[0]?.id ?? '';
        setSelectedCompId(preferred);
      }
    }
    loadComps();
  }, [activeCompetition]);

  // Load matches for all disciplines
  const loadMatches = useCallback(async () => {
    if (!selectedCompId) return;
    setLoading(true);
    try {
      const tables: Record<Discipline, string> = {
        kyorugi: 'kyorugi_match_pairings',
        poomsae: 'poomsae_match_pairings',
        casse: 'casse_match_pairings',
      };

      const results: Record<Discipline, MatchResult[]> = { kyorugi: [], poomsae: [], casse: [] };

      await Promise.all(
        (Object.entries(tables) as [Discipline, string][]).map(async ([disc, table]) => {
          const { data, error } = await supabase
            .from(table)
            .select('*')
            .eq('competition_id', selectedCompId)
            .order('round_number', { ascending: true })
            .order('match_number', { ascending: true });

          if (!error && data) {
            results[disc] = data.map((m: Record<string, string>) => ({
              id: m.id,
              round_number: parseInt(m.round_number) || 1,
              match_number: parseInt(m.match_number) || 1,
              athlete1_name: m.athlete1_name ?? '',
              athlete1_club: m.athlete1_club ?? '',
              athlete2_name: m.athlete2_name ?? '',
              athlete2_club: m.athlete2_club ?? '',
              score_athlete1: m.score_athlete1 ?? '',
              score_athlete2: m.score_athlete2 ?? '',
              winner_name: m.winner_name ?? '',
              status: (m.status as MatchStatus) ?? 'pending',
              category: getMatchCategory(m, disc),
              format: m.format ?? 'knockout',
              bracket_side: m.bracket_side as BracketSide | undefined,
              is_bye: m.is_bye === 'true' || m.is_bye === true,
            }));
          }
        })
      );

      setMatchesByDiscipline(results);
      setLastRefresh(new Date());
    } catch {
      toast('Erreur lors du chargement des données', 'error');
    } finally {
      setLoading(false);
    }
  }, [selectedCompId]);

  useEffect(() => {
    loadMatches();
  }, [loadMatches]);

  // Realtime subscription
  useEffect(() => {
    if (!selectedCompId) return;
    const tables = ['kyorugi_match_pairings', 'poomsae_match_pairings', 'casse_match_pairings'];
    const channels = tables.map(table =>
      supabase.channel(`final-dashboard-${table}-${selectedCompId}`)
        .on('postgres_changes', { event: '*', schema: 'public', table, filter: `competition_id=eq.${selectedCompId}` }, () => {
          loadMatches();
        })
        .subscribe()
    );
    return () => { channels.forEach(c => supabase.removeChannel(c)); };
  }, [selectedCompId, loadMatches]);

  const currentMatches = matchesByDiscipline[activeDiscipline];
  const currentStats = computeStats(currentMatches);
  const currentRankings = computeAthleteRankings(currentMatches, activeDiscipline);
  const cfg = DISCIPLINE_CONFIG[activeDiscipline];

  // Global stats
  const globalStats = {
    totalMatches: Object.values(matchesByDiscipline).reduce((s, m) => s + m.length, 0),
    completedMatches: Object.values(matchesByDiscipline).reduce((s, m) => s + m.filter(x => x.status === 'completed').length, 0),
    totalAthletes: new Set(Object.values(matchesByDiscipline).flatMap(m => m.flatMap(x => [x.athlete1_name, x.athlete2_name]).filter(Boolean))).size,
    champions: Object.values(matchesByDiscipline).flatMap(m => m.filter(x => x.status === 'completed' && x.winner_name && x.round_number === Math.max(...m.map(y => y.round_number)))).length,
  };

  const selectedCompName = competitions.find(c => c.id === selectedCompId)?.name ?? 'Compétition';

  // Compute all rankings
  const allRankings: Record<Discipline, ReturnType<typeof computeAthleteRankings>> = {
    kyorugi: computeAthleteRankings(matchesByDiscipline.kyorugi, 'kyorugi'),
    poomsae: computeAthleteRankings(matchesByDiscipline.poomsae, 'poomsae'),
    casse: computeAthleteRankings(matchesByDiscipline.casse, 'casse'),
  };

  // ─── PDF handlers ────────────────────────────────────────────────────────────
  async function handleExportResults() {
    if (!selectedCompId) { toast('Veuillez sélectionner une compétition', 'error'); return; }
    setPdfLoading('results');
    try {
      await exportFinalResultsPDF(currentMatches, activeDiscipline, selectedCompName, reportConfig);
      toast('PDF Résultats Finaux téléchargé', 'success');
    } catch {
      toast('Erreur lors de la génération du PDF', 'error');
    } finally {
      setPdfLoading(null);
    }
  }

  async function handleExportBrackets() {
    if (!selectedCompId) { toast('Veuillez sélectionner une compétition', 'error'); return; }
    setPdfLoading('brackets');
    try {
      await exportBracketTreePDF(currentMatches, activeDiscipline, selectedCompName, reportConfig);
      toast('PDF Arbre de Brackets téléchargé', 'success');
    } catch {
      toast('Erreur lors de la génération du PDF', 'error');
    } finally {
      setPdfLoading(null);
    }
  }

  async function handleExportRankings() {
    if (!selectedCompId) { toast('Veuillez sélectionner une compétition', 'error'); return; }
    setPdfLoading('rankings');
    try {
      await exportRankingsPDF(currentRankings, activeDiscipline, selectedCompName, reportConfig);
      toast('PDF Classements téléchargé', 'success');
    } catch {
      toast('Erreur lors de la génération du PDF', 'error');
    } finally {
      setPdfLoading(null);
    }
  }

  async function handleExportMedals() {
    if (!selectedCompId) { toast('Veuillez sélectionner une compétition', 'error'); return; }
    setPdfLoading('medals');
    try {
      await exportMedalProjectionsPDF(allRankings, selectedCompName, reportConfig);
      toast('PDF Projections Médailles téléchargé', 'success');
    } catch {
      toast('Erreur lors de la génération du PDF', 'error');
    } finally {
      setPdfLoading(null);
    }
  }

  async function handleExportComplete() {
    if (!selectedCompId) { toast('Veuillez sélectionner une compétition', 'error'); return; }
    setPdfLoading('complete');
    try {
      await exportCompleteFederationRecordPDF(matchesByDiscipline, allRankings, selectedCompName, reportConfig);
      toast('Rapport Complet Fédéral téléchargé', 'success');
    } catch {
      toast('Erreur lors de la génération du PDF', 'error');
    } finally {
      setPdfLoading(null);
    }
  }

  const tabs = [
    { key: 'scores', label: 'Scores Finaux', icon: <Trophy size={14} /> },
    { key: 'rankings', label: 'Classements', icon: <BarChart2 size={14} /> },
    { key: 'brackets', label: 'Progression Brackets', icon: <GitBranch size={14} /> },
    { key: 'projections', label: 'Médailles & Qualifications', icon: <Medal size={14} /> },
  ] as const;

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <div className="max-w-7xl mx-auto px-4 py-6 space-y-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-navy-900 flex items-center gap-2">
              <Trophy size={24} className="text-yellow-500" />
              Tableau de Bord Final
            </h1>
            <p className="text-navy-500 text-sm mt-0.5">Scores finaux, classements, progression brackets & projections médailles</p>
          </div>
          <div className="flex items-center gap-3 flex-wrap">
            <ActiveCompetitionBadge />
            <select
              value={selectedCompId}
              onChange={e => setSelectedCompId(e.target.value)}
              className="text-sm border border-navy-200 rounded-xl px-3 py-2 bg-white text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300"
            >
              <option value="">— Sélectionner une compétition —</option>
              {competitions.map(c => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
            <button
              onClick={loadMatches}
              disabled={loading}
              className="flex items-center gap-2 px-3 py-2 bg-white border border-navy-200 rounded-xl text-sm text-navy-700 hover:bg-slate-50 transition-colors disabled:opacity-50"
            >
              <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
              {loading ? 'Chargement…' : 'Actualiser'}
            </button>
          </div>
        </div>

        {/* Global KPIs */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <StatCard label="Matchs Total" value={globalStats.totalMatches} icon={<Target size={18} />} color="bg-blue-100 text-blue-600" />
          <StatCard label="Matchs Terminés" value={globalStats.completedMatches} icon={<CheckCircle2 size={18} />} color="bg-green-100 text-green-600" />
          <StatCard label="Athlètes Engagés" value={globalStats.totalAthletes} icon={<Users size={18} />} color="bg-purple-100 text-purple-600" />
          <StatCard label="Champions Désignés" value={globalStats.champions} icon={<Crown size={18} />} color="bg-yellow-100 text-yellow-600" />
        </div>

        {/* Report Customizer */}
        <ReportCustomizerPanel config={reportConfig} onChange={setReportConfig} />

        {/* PDF Export Panel */}
        <div className="bg-white rounded-2xl border border-navy-100 p-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-3">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-xl bg-red-50 flex items-center justify-center">
                <FileDown size={16} className="text-red-600" />
              </div>
              <div>
                <h3 className="font-bold text-navy-800 text-sm">Exports PDF Officiels</h3>
                <p className="text-xs text-navy-400">Archives fédérales · Certificats athlètes · Documents officiels</p>
              </div>
            </div>
            <button
              onClick={handleExportComplete}
              disabled={pdfLoading !== null || !selectedCompId}
              className="flex items-center gap-2 px-4 py-2 bg-navy-900 text-white rounded-xl text-sm font-semibold hover:bg-navy-800 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {pdfLoading === 'complete' ? (
                <RefreshCw size={14} className="animate-spin" />
              ) : (
                <Layers size={14} />
              )}
              {pdfLoading === 'complete' ? 'Génération…' : 'Rapport Complet Fédéral'}
            </button>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <button
              onClick={handleExportResults}
              disabled={pdfLoading !== null || !selectedCompId}
              className="flex items-center gap-2 px-3 py-2.5 bg-amber-50 border border-amber-200 text-amber-800 rounded-xl text-xs font-semibold hover:bg-amber-100 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {pdfLoading === 'results' ? <RefreshCw size={13} className="animate-spin shrink-0" /> : <Trophy size={13} className="shrink-0" />}
              <span className="truncate">Résultats Finaux</span>
            </button>
            <button
              onClick={handleExportBrackets}
              disabled={pdfLoading !== null || !selectedCompId}
              className="flex items-center gap-2 px-3 py-2.5 bg-green-50 border border-green-200 text-green-800 rounded-xl text-xs font-semibold hover:bg-green-100 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {pdfLoading === 'brackets' ? <RefreshCw size={13} className="animate-spin shrink-0" /> : <GitBranch size={13} className="shrink-0" />}
              <span className="truncate">Arbre Brackets</span>
            </button>
            <button
              onClick={handleExportRankings}
              disabled={pdfLoading !== null || !selectedCompId}
              className="flex items-center gap-2 px-3 py-2.5 bg-blue-50 border border-blue-200 text-blue-800 rounded-xl text-xs font-semibold hover:bg-blue-100 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {pdfLoading === 'rankings' ? <RefreshCw size={13} className="animate-spin shrink-0" /> : <BarChart2 size={13} className="shrink-0" />}
              <span className="truncate">Classements</span>
            </button>
            <button
              onClick={handleExportMedals}
              disabled={pdfLoading !== null || !selectedCompId}
              className="flex items-center gap-2 px-3 py-2.5 bg-purple-50 border border-purple-200 text-purple-800 rounded-xl text-xs font-semibold hover:bg-purple-100 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {pdfLoading === 'medals' ? <RefreshCw size={13} className="animate-spin shrink-0" /> : <Medal size={13} className="shrink-0" />}
              <span className="truncate">Projections Médailles</span>
            </button>
          </div>
          <p className="text-[10px] text-navy-400 mt-2">
            Les exports PDF utilisent la configuration personnalisée ci-dessus · Discipline active ({cfg.label}) pour Résultats, Brackets et Classements · Disciplines filtrées pour Projections et Rapport Complet
          </p>
        </div>

        {/* Batch Export Panel */}
        <BatchExportPanel
          matchesByDiscipline={matchesByDiscipline}
          rankingsByDiscipline={allRankings}
          competitionName={selectedCompName}
          config={reportConfig}
          disabled={!selectedCompId}
        />

        {/* Discipline Selector */}
        <div className="bg-white rounded-2xl border border-navy-100 p-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex gap-2">
              {(Object.keys(DISCIPLINE_CONFIG) as Discipline[]).map(disc => {
                const dcfg = DISCIPLINE_CONFIG[disc];
                const stats = computeStats(matchesByDiscipline[disc]);
                const pct = stats.total > 0 ? Math.round((stats.completed / stats.total) * 100) : 0;
                return (
                  <button
                    key={disc}
                    onClick={() => setActiveDiscipline(disc)}
                    className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold transition-all ${activeDiscipline === disc ? `bg-gradient-to-r ${dcfg.gradient} text-white shadow-md` : `${dcfg.bg} ${dcfg.color} hover:opacity-80`}`}
                  >
                    {dcfg.icon}
                    <span>{dcfg.label}</span>
                    <span className={`text-xs px-1.5 py-0.5 rounded-full ${activeDiscipline === disc ? 'bg-white/20 text-white' : 'bg-white/60 text-navy-600'}`}>{pct}%</span>
                  </button>
                );
              })}
            </div>
            <div className="flex flex-col gap-1 min-w-[200px]">
              <div className="flex justify-between text-xs text-navy-500">
                <span>{currentStats.completed} / {currentStats.total} matchs terminés</span>
                <span>{currentStats.inProgress} en cours</span>
              </div>
              <ProgressBar completed={currentStats.completed} total={currentStats.total} color={`bg-gradient-to-r ${cfg.gradient}`} />
            </div>
          </div>
        </div>

        {/* Tabs */}
        <div className="bg-white rounded-2xl border border-navy-100 overflow-hidden">
          <div className="flex border-b border-navy-100 overflow-x-auto">
            {tabs.map(tab => (
              <button
                key={tab.key}
                onClick={() => setActiveTab(tab.key)}
                className={`flex items-center gap-2 px-5 py-3.5 text-sm font-semibold whitespace-nowrap transition-colors border-b-2 ${activeTab === tab.key ? 'border-primary-500 text-primary-700 bg-primary-50/50' : 'border-transparent text-navy-500 hover:text-navy-700 hover:bg-slate-50'}`}
              >
                {tab.icon}{tab.label}
              </button>
            ))}
          </div>

          <div className="p-5">
            {/* Scores Finaux */}
            {activeTab === 'scores' && (
              <div>
                <div className="flex items-center justify-between mb-4">
                  <h2 className="font-bold text-navy-800 flex items-center gap-2">
                    <Trophy size={16} className="text-yellow-500" />
                    Scores Finaux — {cfg.label}
                  </h2>
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-navy-400">{currentMatches.filter(m => m.status === 'completed').length} résultats</span>
                    <button
                      onClick={handleExportResults}
                      disabled={pdfLoading !== null || !selectedCompId}
                      className="flex items-center gap-1.5 px-2.5 py-1.5 bg-amber-50 border border-amber-200 text-amber-700 rounded-lg text-xs font-semibold hover:bg-amber-100 transition-colors disabled:opacity-50"
                    >
                      <Download size={11} />PDF
                    </button>
                  </div>
                </div>
                <FinalScoresTable matches={currentMatches} />
              </div>
            )}

            {/* Classements */}
            {activeTab === 'rankings' && (
              <div>
                <div className="flex items-center justify-between mb-4">
                  <h2 className="font-bold text-navy-800 flex items-center gap-2">
                    <BarChart2 size={16} className="text-blue-500" />
                    Classements Athlètes — {cfg.label}
                  </h2>
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-navy-400">{currentRankings.length} athlètes</span>
                    <button
                      onClick={handleExportRankings}
                      disabled={pdfLoading !== null || !selectedCompId}
                      className="flex items-center gap-1.5 px-2.5 py-1.5 bg-blue-50 border border-blue-200 text-blue-700 rounded-lg text-xs font-semibold hover:bg-blue-100 transition-colors disabled:opacity-50"
                    >
                      <Download size={11} />PDF
                    </button>
                  </div>
                </div>
                <RankingTable rankings={currentRankings} discipline={activeDiscipline} />
              </div>
            )}

            {/* Progression Brackets */}
            {activeTab === 'brackets' && (
              <div>
                <div className="flex items-center justify-between mb-4">
                  <h2 className="font-bold text-navy-800 flex items-center gap-2">
                    <GitBranch size={16} className="text-green-500" />
                    Progression Brackets — {cfg.label}
                  </h2>
                  <div className="flex items-center gap-3">
                    <div className="flex items-center gap-3 text-xs">
                      <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-green-400 inline-block" />Terminé</span>
                      <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-blue-400 inline-block" />En cours</span>
                      <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-slate-300 inline-block" />En attente</span>
                    </div>
                    <button
                      onClick={handleExportBrackets}
                      disabled={pdfLoading !== null || !selectedCompId}
                      className="flex items-center gap-1.5 px-2.5 py-1.5 bg-green-50 border border-green-200 text-green-700 rounded-lg text-xs font-semibold hover:bg-green-100 transition-colors disabled:opacity-50"
                    >
                      <Download size={11} />PDF
                    </button>
                  </div>
                </div>
                <BracketProgressionView matches={currentMatches} />
              </div>
            )}

            {/* Projections Médailles */}
            {activeTab === 'projections' && (
              <div>
                <div className="flex items-center justify-between mb-4">
                  <h2 className="font-bold text-navy-800 flex items-center gap-2">
                    <Medal size={16} className="text-purple-500" />
                    Projections Médailles & Qualifications — {cfg.label}
                  </h2>
                  <button
                    onClick={handleExportMedals}
                    disabled={pdfLoading !== null || !selectedCompId}
                    className="flex items-center gap-1.5 px-2.5 py-1.5 bg-purple-50 border border-purple-200 text-purple-700 rounded-lg text-xs font-semibold hover:bg-purple-100 transition-colors disabled:opacity-50"
                  >
                    <Download size={11} />PDF Toutes Disciplines
                  </button>
                </div>

                {/* Podium */}
                {currentRankings.filter(r => r.rank <= 3 && r.matchesPlayed > 0).length > 0 && (
                  <div className="mb-6">
                    <h3 className="text-sm font-semibold text-navy-600 mb-3">Podium Projeté</h3>
                    <div className="flex items-end justify-center gap-4">
                      {currentRankings[1] && (
                        <div className="flex flex-col items-center gap-2">
                          <div className="w-16 h-16 rounded-2xl bg-slate-100 border-2 border-slate-300 flex items-center justify-center">
                            <Medal size={28} className="text-slate-400" />
                          </div>
                          <div className="bg-slate-100 rounded-xl px-3 py-2 text-center w-32 h-16 flex flex-col justify-center">
                            <p className="text-xs font-bold text-navy-800 truncate">{currentRankings[1].name}</p>
                            <p className="text-[10px] text-navy-400 truncate">{currentRankings[1].club}</p>
                          </div>
                          <span className="text-xs font-bold text-slate-500">2e — Argent</span>
                        </div>
                      )}
                      {currentRankings[0] && (
                        <div className="flex flex-col items-center gap-2 -mt-4">
                          <div className="w-20 h-20 rounded-2xl bg-yellow-100 border-2 border-yellow-400 flex items-center justify-center shadow-lg shadow-yellow-100">
                            <Crown size={32} className="text-yellow-500" />
                          </div>
                          <div className="bg-yellow-50 border border-yellow-200 rounded-xl px-3 py-2 text-center w-36 h-16 flex flex-col justify-center">
                            <p className="text-xs font-bold text-navy-900 truncate">{currentRankings[0].name}</p>
                            <p className="text-[10px] text-navy-500 truncate">{currentRankings[0].club}</p>
                          </div>
                          <span className="text-xs font-bold text-yellow-600">1er — Or</span>
                        </div>
                      )}
                      {currentRankings[2] && (
                        <div className="flex flex-col items-center gap-2">
                          <div className="w-16 h-16 rounded-2xl bg-amber-50 border-2 border-amber-300 flex items-center justify-center">
                            <Award size={28} className="text-amber-600" />
                          </div>
                          <div className="bg-amber-50 rounded-xl px-3 py-2 text-center w-32 h-16 flex flex-col justify-center">
                            <p className="text-xs font-bold text-navy-800 truncate">{currentRankings[2].name}</p>
                            <p className="text-[10px] text-navy-400 truncate">{currentRankings[2].club}</p>
                          </div>
                          <span className="text-xs font-bold text-amber-700">3e — Bronze</span>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* Full projection table */}
                <h3 className="text-sm font-semibold text-navy-600 mb-3">Tableau des Projections Complètes</h3>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-navy-100">
                        <th className="text-left py-2 px-3 text-xs font-semibold text-navy-500">#</th>
                        <th className="text-left py-2 px-3 text-xs font-semibold text-navy-500">Athlète</th>
                        <th className="text-center py-2 px-3 text-xs font-semibold text-navy-500">Matchs</th>
                        <th className="text-center py-2 px-3 text-xs font-semibold text-navy-500">V/D</th>
                        <th className="text-right py-2 px-3 text-xs font-semibold text-navy-500">Score Total</th>
                        <th className="text-center py-2 px-3 text-xs font-semibold text-navy-500">Statut Bracket</th>
                        <th className="text-center py-2 px-3 text-xs font-semibold text-navy-500">Projection</th>
                      </tr>
                    </thead>
                    <tbody>
                      {currentRankings.map(r => (
                        <tr key={r.name} className="border-b border-navy-50 hover:bg-slate-50 transition-colors">
                          <td className="py-2.5 px-3 font-bold text-navy-600">{r.rank}</td>
                          <td className="py-2.5 px-3">
                            <p className="font-semibold text-navy-900">{r.name}</p>
                            <p className="text-xs text-navy-400">{r.club}</p>
                          </td>
                          <td className="py-2.5 px-3 text-center text-navy-600">{r.matchesPlayed}</td>
                          <td className="py-2.5 px-3 text-center">
                            <span className="font-semibold text-green-700">{r.wins}</span>
                            <span className="text-navy-300 mx-0.5">/</span>
                            <span className="font-semibold text-red-600">{r.losses}</span>
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono font-bold text-navy-800">{r.totalScore.toFixed(1)}</td>
                          <td className="py-2.5 px-3 text-center">
                            {r.bracketStatus === 'champion' && <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-yellow-100 text-yellow-700 border border-yellow-200"><Crown size={10} />Champion</span>}
                            {r.bracketStatus === 'finalist' && <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-blue-100 text-blue-700 border border-blue-200"><ArrowUp size={10} />Finaliste</span>}
                            {r.bracketStatus === 'active' && <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-green-100 text-green-700 border border-green-200"><Zap size={10} />Actif</span>}
                            {r.bracketStatus === 'eliminated' && <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-red-100 text-red-600 border border-red-200"><Shield size={10} />Éliminé</span>}
                          </td>
                          <td className="py-2.5 px-3 text-center">
                            <MedalBadge projection={r.medalProjection} />
                          </td>
                        </tr>
                      ))}
                      {currentRankings.length === 0 && (
                        <tr><td colSpan={7} className="py-8 text-center text-navy-400 text-sm">Aucune donnée disponible.</td></tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        </div>

        {lastRefresh && (
          <p className="text-center text-xs text-navy-400">
            Dernière mise à jour : {lastRefresh.toLocaleTimeString('fr-FR')} · Temps réel activé
          </p>
        )}
      </div>
    </div>
  );
}
