'use client';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { Loader2, Printer, Link2, Download, Trophy, Layers, Swords, Users, AlertCircle } from 'lucide-react';

interface PreviewConfig {
  id: string;
  competition_id: string;
  category_name: string;
  discipline: string;
  bracket_format: string;
  allow_byes: boolean;
  config_status: string;
}

interface PreviewSeed {
  id: string;
  pool_id: string;
  athlete_name: string;
  athlete_club: string | null;
  belt_rank: string | null;
  weight_kg: number | null;
  ranking_points: number;
  seed_number: number;
  is_bye: boolean;
  is_withdrawn: boolean;
}

interface PreviewPool {
  id: string;
  pool_number: number;
  pool_label: string;
  ring_number: number | null;
  gender: string | null;
  age_category: string | null;
  weight_min: number | null;
  weight_max: number | null;
}

interface PreviewMatch {
  id: string;
  pool_label: string;
  ring_number: string;
  match_number: number;
  round_label: string;
  athlete_a_name: string;
  athlete_a_club: string;
  athlete_b_name: string;
  athlete_b_club: string;
  match_date: string;
  match_time: string;
  status: string;
  notes: string;
}

interface BracketPreviewProps {
  config: PreviewConfig;
  competitionName: string;
  refreshKey?: number;
}

interface Slot {
  seed: number | null;
  name: string;
  club: string;
  isBye: boolean;
}

interface Pairing {
  matchNo: number;
  a: Slot;
  b: Slot;
  generated: PreviewMatch | null;
}

const STATUS_LABELS: Record<string, string> = {
  scheduled: 'Planifié',
  in_progress: 'En cours',
  completed: 'Terminé',
  postponed: 'Reporté',
  cancelled: 'Annulé',
};

const nextPow2 = (n: number): number => {
  let s = 2;
  while (s < n) s *= 2;
  return s;
};

// Standard bracket seeding order (1 vs N, with top seeds kept apart)
const seedOrder = (size: number): number[] => {
  let order = [1, 2];
  while (order.length < size) {
    const total = order.length * 2 + 1;
    const next: number[] = [];
    order.forEach(s => {
      next.push(s);
      next.push(total - s);
    });
    order = next;
  }
  return order;
};

const EMPTY_SLOT: Slot = { seed: null, name: 'BYE', club: '', isBye: true };

export default function BracketPreview({ config, competitionName, refreshKey = 0 }: BracketPreviewProps) {
  const supabase = useMemo(() => createClient(), []);
  const isKyorugi = /kyorugi/i.test(config.discipline);
  const [loading, setLoading] = useState(true);
  const [pools, setPools] = useState<PreviewPool[]>([]);
  const [seeds, setSeeds] = useState<PreviewSeed[]>([]);
  const [matches, setMatches] = useState<PreviewMatch[]>([]);
  const [rounds, setRounds] = useState<{ round_number: number; round_label: string }[]>([]);
  const [copied, setCopied] = useState(false);
  const [shareUrl, setShareUrl] = useState('');

  useEffect(() => {
    setShareUrl(window.location.href);
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    const { data: poolData } = await supabase
      .from('bracket_pools')
      .select('id, pool_number, pool_label, ring_number, gender, age_category, weight_min, weight_max')
      .eq('bracket_config_id', config.id)
      .order('pool_number', { ascending: true });
    const poolList = (poolData || []) as PreviewPool[];
    setPools(poolList);

    const { data: seedData } = await supabase
      .from('bracket_pool_seeds')
      .select('id, pool_id, athlete_name, athlete_club, belt_rank, weight_kg, ranking_points, seed_number, is_bye, is_withdrawn')
      .eq('bracket_config_id', config.id)
      .order('seed_number', { ascending: true });
    setSeeds((seedData || []) as PreviewSeed[]);

    const { data: roundData } = await supabase
      .from('bracket_round_configs')
      .select('round_number, round_label')
      .eq('bracket_config_id', config.id)
      .order('round_number', { ascending: true });
    setRounds(roundData || []);

    if (poolList.length > 0) {
      const { data: matchData } = await supabase
        .from('tournament_match_calendar')
        .select('id, pool_label, ring_number, match_number, round_label, athlete_a_name, athlete_a_club, athlete_b_name, athlete_b_club, match_date, match_time, status, notes')
        .eq('competition_id', config.competition_id)
        .eq('discipline', config.discipline)
        .in('pool_label', poolList.map(p => p.pool_label))
        .order('match_number', { ascending: true });
      setMatches(((matchData || []) as PreviewMatch[]).filter(m => (m.notes || '').includes(config.category_name)));
    } else {
      setMatches([]);
    }
    setLoading(false);
  }, [supabase, config.id, config.competition_id, config.discipline, config.category_name]);

  useEffect(() => { load(); }, [load, refreshKey]);

  const isRoundRobin = config.bracket_format === 'round_robin' || config.bracket_format === 'pool_then_elimination';

  const poolPairings = useMemo(() => {
    const result: Record<string, Pairing[]> = {};
    pools.forEach(pool => {
      const poolSeeds = seeds
        .filter(s => s.pool_id === pool.id && !s.is_withdrawn)
        .sort((a, b) => a.seed_number - b.seed_number);
      const poolMatches = matches.filter(m => m.pool_label === pool.pool_label);
      const toSlot = (s: PreviewSeed | undefined): Slot =>
        s ? { seed: s.seed_number, name: s.athlete_name, club: s.athlete_club || '', isBye: false } : EMPTY_SLOT;
      const pairings: Pairing[] = [];

      if (poolSeeds.length >= 2) {
        if (isRoundRobin) {
          let no = 1;
          for (let i = 0; i < poolSeeds.length; i++) {
            for (let j = i + 1; j < poolSeeds.length; j++) {
              pairings.push({ matchNo: no, a: toSlot(poolSeeds[i]), b: toSlot(poolSeeds[j]), generated: poolMatches.find(m => m.match_number === no) || null });
              no++;
            }
          }
        } else {
          const size = nextPow2(poolSeeds.length);
          let order = seedOrder(size);
          let no = 1;
          for (let i = 0; i < order.length; i += 2) {
            const a = poolSeeds[order[i] - 1];
            const b = poolSeeds[order[i + 1] - 1];
            if (!a && !b) continue;
            pairings.push({
              matchNo: no,
              a: toSlot(a),
              b: toSlot(b),
              generated: null,
            });
            no++;
          }
          // Attach generated match rows by athlete names (generator uses 1 vs N order)
          pairings.forEach(p => {
            p.generated =
              poolMatches.find(m =>
                (m.athlete_a_name === p.a.name && m.athlete_b_name === p.b.name) ||
                (m.athlete_a_name === p.b.name && m.athlete_b_name === p.a.name)
              ) || null;
          });
        }
      }
      result[pool.id] = pairings;
    });
    return result;
  }, [pools, seeds, matches, isRoundRobin]);

  const totalAthletes = seeds.filter(s => !s.is_withdrawn).length;
  const totalPairings = Object.values(poolPairings).reduce((sum, p) => sum + p.length, 0);
  const generatedCount = matches.length;
  const firstRoundLabel = isRoundRobin
    ? (config.bracket_format === 'round_robin' ? 'Round Robin' : 'Phase de Poules')
    : (rounds[0]?.round_label || 'Tour de qualification');

  const handlePrint = () => window.print();

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  const handleCsv = () => {
    const lines: string[] = ['Poule;Ring;Match;Tour;Seed A;Athlète A;Club A;Seed B;Athlète B;Club B;Date;Heure;Statut'];
    pools.forEach(pool => {
      (poolPairings[pool.id] || []).forEach(p => {
        const g = p.generated;
        lines.push([
          pool.pool_label,
          pool.ring_number ? `Ring ${pool.ring_number}` : '',
          p.matchNo,
          firstRoundLabel,
          p.a.seed ?? '',
          p.a.name,
          p.a.club,
          p.b.seed ?? '',
          p.b.name,
          p.b.club,
          g?.match_date || '',
          g?.match_time?.slice(0, 5) || '',
          g ? (STATUS_LABELS[g.status] || g.status) : 'Non généré',
        ].map(v => `"${String(v).replace(/"/g, '""')}"`).join(';'));
      });
    });
    const blob = new Blob(['\uFEFF' + lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `bracket-${config.category_name.replace(/\s+/g, '-').toLowerCase()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-16">
        <Loader2 size={28} className="animate-spin text-primary-500" />
      </div>
    );
  }

  return (
    <div className="bracket-print-area">
      <style>{`
        @media print {
          body * { visibility: hidden !important; }
          .bracket-print-area, .bracket-print-area * { visibility: visible !important; }
          .bracket-print-area { position: absolute; left: 0; top: 0; width: 100%; padding: 16px; }
          .bracket-no-print { display: none !important; }
          .bracket-pool-card { break-inside: avoid; }
        }
      `}</style>

      <div className="hidden print:block text-center mb-3">
        <p className="text-xs font-bold tracking-wide text-slate-500">TKD365 pro — Document officiel</p>
        <p className="text-sm font-semibold text-slate-700">{competitionName}</p>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 mb-5">
        <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-4">
          <div>
            <p className="text-xs font-semibold text-slate-400 uppercase tracking-wide">{competitionName}</p>
            <h2 className="text-lg font-bold text-slate-900 mt-0.5">{config.category_name}</h2>
            <div className="flex flex-wrap items-center gap-3 mt-2 text-xs text-slate-500">
              <span className="flex items-center gap-1"><Layers size={12} /> {pools.length} poule{pools.length > 1 ? 's' : ''}</span>
              <span className="flex items-center gap-1"><Users size={12} /> {totalAthletes} athlète{totalAthletes > 1 ? 's' : ''}</span>
              <span className="flex items-center gap-1"><Swords size={12} /> {totalPairings} match{totalPairings > 1 ? 's' : ''} (1er tour)</span>
              <span className={`px-2 py-0.5 rounded-full font-semibold border ${generatedCount > 0 ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-amber-50 text-amber-700 border-amber-200'}`}>
                {generatedCount > 0 ? `${generatedCount} match${generatedCount > 1 ? 's' : ''} généré${generatedCount > 1 ? 's' : ''}` : 'Matchs non générés'}
              </span>
            </div>
          </div>
          <div className="bracket-no-print flex flex-wrap gap-2">
            <button onClick={handlePrint} className="flex items-center gap-1.5 px-3 py-2 bg-white border border-slate-200 text-slate-700 rounded-lg text-xs font-semibold hover:bg-slate-50 transition-colors">
              <Printer size={14} /> Imprimer / PDF
            </button>
            <button onClick={handleCsv} className="flex items-center gap-1.5 px-3 py-2 bg-white border border-slate-200 text-slate-700 rounded-lg text-xs font-semibold hover:bg-slate-50 transition-colors">
              <Download size={14} /> CSV
            </button>
            <button onClick={handleCopy} className="flex items-center gap-1.5 px-3 py-2 bg-primary-600 text-white rounded-lg text-xs font-semibold hover:bg-primary-700 transition-colors">
              <Link2 size={14} /> {copied ? 'Lien copié' : 'Copier le lien'}
            </button>
          </div>
        </div>
      </div>

      {pools.length === 0 || totalAthletes === 0 ? (
        <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-12 text-center">
          <AlertCircle size={32} className="text-slate-300 mx-auto mb-3" />
          <p className="text-slate-500 font-medium mb-1">Aucun athlète seedé</p>
          <p className="text-slate-400 text-sm">Ajoutez des poules et des athlètes dans l&apos;onglet « Poules &amp; Seeding » pour visualiser le bracket</p>
        </div>
      ) : (
        <div className="space-y-5">
          {pools.map(pool => {
            const pairings = poolPairings[pool.id] || [];
            const poolSeeds = seeds.filter(s => s.pool_id === pool.id && !s.is_withdrawn).sort((a, b) => a.seed_number - b.seed_number);
            return (
              <div key={pool.id} className="bracket-pool-card bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                <div className="px-5 py-3 bg-slate-50 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Trophy size={15} className="text-primary-600" />
                    <h3 className="font-bold text-slate-900 text-sm">{pool.pool_label}</h3>
                    <span className="text-xs text-slate-500">
                      {[pool.age_category, pool.gender, pool.weight_min != null && pool.weight_max != null ? `${pool.weight_min}–${pool.weight_max} kg` : null].filter(Boolean).join(' · ')}
                    </span>
                  </div>
                  <span className="text-xs font-semibold text-slate-600">{pool.ring_number ? `Ring ${pool.ring_number}` : 'Ring 1'}</span>
                </div>

                {poolSeeds.length < 2 ? (
                  <p className="p-5 text-sm text-slate-400 italic">Au moins 2 athlètes sont requis pour former des appariements.</p>
                ) : (
                  <div className="grid grid-cols-1 lg:grid-cols-3 gap-0 lg:divide-x divide-slate-100">
                    {/* Seeding list */}
                    <div className="p-4">
                      <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-2">Seeding</p>
                      <ol className="space-y-1.5">
                        {poolSeeds.map(s => (
                          <li key={s.id} className="flex items-center gap-2 text-sm">
                            <span className="w-6 h-6 rounded-full bg-primary-50 text-primary-700 border border-primary-200 text-xs font-bold flex items-center justify-center flex-shrink-0">{s.seed_number}</span>
                            <div className="min-w-0">
                              <p className="font-semibold text-slate-800 truncate">{s.athlete_name}</p>
                              <p className="text-xs text-slate-400 truncate">
                                {[s.athlete_club, ...(!isKyorugi ? [s.belt_rank] : []), s.weight_kg != null ? `${s.weight_kg} kg` : null].filter(Boolean).join(' · ')}
                              </p>
                            </div>
                          </li>
                        ))}
                      </ol>
                    </div>

                    {/* Pairings */}
                    <div className="p-4 lg:col-span-2">
                      <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-2">{firstRoundLabel} — Appariements</p>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        {pairings.map(p => (
                          <div key={p.matchNo} className="border border-slate-200 rounded-xl overflow-hidden">
                            <div className="flex items-center justify-between px-3 py-1.5 bg-slate-50 border-b border-slate-100 text-xs">
                              <span className="font-bold text-slate-700">Match {p.matchNo}</span>
                              <span className="text-slate-400">
                                {p.generated
                                  ? `${p.generated.match_date} · ${p.generated.match_time.slice(0, 5)} · ${STATUS_LABELS[p.generated.status] || p.generated.status}`
                                  : 'Non généré'}
                              </span>
                            </div>
                            {[{ slot: p.a, tone: 'bg-red-50 text-red-700 border-red-200' }, { slot: p.b, tone: 'bg-blue-50 text-blue-700 border-blue-200' }].map((row, idx) => (
                              <div key={idx} className={`flex items-center gap-2 px-3 py-2 ${idx === 0 ? 'border-b border-slate-100' : ''} ${row.slot.isBye ? 'bg-slate-50' : ''}`}>
                                <span className={`w-6 h-6 rounded-full border text-xs font-bold flex items-center justify-center flex-shrink-0 ${row.slot.isBye ? 'bg-slate-100 text-slate-400 border-slate-200' : row.tone}`}>
                                  {row.slot.seed ?? '–'}
                                </span>
                                <div className="min-w-0">
                                  <p className={`text-sm font-semibold truncate ${row.slot.isBye ? 'text-slate-400 italic' : 'text-slate-800'}`}>
                                    {row.slot.isBye ? 'BYE (exempt)' : row.slot.name}
                                  </p>
                                  {row.slot.club && <p className="text-xs text-slate-400 truncate">{row.slot.club}</p>}
                                </div>
                              </div>
                            ))}
                          </div>
                        ))}
                      </div>
                      {!isRoundRobin && rounds.length > 1 && (
                        <p className="mt-3 text-xs text-slate-400 flex items-center gap-1 flex-wrap">
                          Suite du tableau : {rounds.slice(1).map(r => r.round_label).join(' → ')}
                        </p>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
