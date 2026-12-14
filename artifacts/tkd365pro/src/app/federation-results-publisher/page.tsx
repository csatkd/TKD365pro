'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { ToastContainer, useToast } from '@/components/ui/Toast';
import { getPermissions } from '@/lib/rolePermissions';
import { Trophy, Medal, Star, Swords, Zap, Globe, Lock, EyeOff, ChevronDown, ChevronUp, Search, Filter, Clock, Building2, Users, Flag, Shield, X, Hash, Loader2, RefreshCw, ArrowRight } from 'lucide-react';

export const dynamic = 'force-dynamic';

// ─── Types ────────────────────────────────────────────────────────────────────

type Discipline = 'kyorugi' | 'poomsae' | 'casse';
type PublishStatus = 'draft' | 'published' | 'archived';
type MedalType = 'gold' | 'silver' | 'bronze';

interface Competition {
  id: string;
  name: string;
  date_start: string;
  city?: string;
  venue?: string;
  status: string;
  comp_type?: string;
}

interface MedalResult {
  id: string;
  rank: number;
  medal: MedalType | null;
  athlete_name: string;
  athlete_club: string;
  category_name: string;
  event_type: string;
  total_score?: number | null;
  notes?: string | null;
}

interface ClubStanding {
  rank: number;
  club_name: string;
  gold: number;
  silver: number;
  bronze: number;
  total_medals: number;
  total_points: number;
  athletes_count: number;
}

interface AthleteStanding {
  rank: number;
  athlete_name: string;
  club_name: string;
  gold: number;
  silver: number;
  bronze: number;
  total_points: number;
}

// ─── Config ───────────────────────────────────────────────────────────────────

const disciplineConfig: Record<string, { label: string; color: string; bg: string; border: string; icon: React.ReactNode }> = {
  kyorugi: { label: 'Kyorugi', color: 'text-red-700',    bg: 'bg-red-50',    border: 'border-red-200',    icon: <Swords size={13} /> },
  poomsae: { label: 'Poomsae', color: 'text-purple-700', bg: 'bg-purple-50', border: 'border-purple-200', icon: <Star size={13} /> },
  casse:   { label: 'Cassé',   color: 'text-amber-700',  bg: 'bg-amber-50',  border: 'border-amber-200',  icon: <Zap size={13} /> },
  Kyorugi: { label: 'Kyorugi', color: 'text-red-700',    bg: 'bg-red-50',    border: 'border-red-200',    icon: <Swords size={13} /> },
  Poomsae: { label: 'Poomsae', color: 'text-purple-700', bg: 'bg-purple-50', border: 'border-purple-200', icon: <Star size={13} /> },
  Casse:   { label: 'Cassé',   color: 'text-amber-700',  bg: 'bg-amber-50',  border: 'border-amber-200',  icon: <Zap size={13} /> },
};

const medalConfig: Record<MedalType, { label: string; color: string; bg: string; border: string; emoji: string }> = {
  gold:   { label: 'Or',     color: 'text-yellow-700', bg: 'bg-yellow-50',  border: 'border-yellow-300', emoji: '🥇' },
  silver: { label: 'Argent', color: 'text-slate-600',  bg: 'bg-slate-50',   border: 'border-slate-300',  emoji: '🥈' },
  bronze: { label: 'Bronze', color: 'text-orange-700', bg: 'bg-orange-50',  border: 'border-orange-300', emoji: '🥉' },
};

const publishStatusConfig: Record<PublishStatus, { label: string; color: string; bg: string; icon: React.ReactNode }> = {
  draft:     { label: 'Brouillon',  color: 'text-gray-600',   bg: 'bg-gray-100',   icon: <Clock size={12} /> },
  published: { label: 'Publié',     color: 'text-green-700',  bg: 'bg-green-100',  icon: <Globe size={12} /> },
  archived:  { label: 'Archivé',    color: 'text-slate-600',  bg: 'bg-slate-100',  icon: <Lock size={12} /> },
};

// ─── Helpers ──────────────────────────────────────────────────────────────────

function groupResultsByCategory(results: MedalResult[]): Record<string, MedalResult[]> {
  return results.reduce<Record<string, MedalResult[]>>((acc, r) => {
    const key = `${r.event_type}__${r.category_name}`;
    if (!acc[key]) acc[key] = [];
    acc[key].push(r);
    return acc;
  }, {});
}

function computeClubStandings(results: MedalResult[]): ClubStanding[] {
  const map: Record<string, ClubStanding> = {};
  results.forEach(r => {
    const club = r.athlete_club || 'Inconnu';
    if (!map[club]) {
      map[club] = { rank: 0, club_name: club, gold: 0, silver: 0, bronze: 0, total_medals: 0, total_points: 0, athletes_count: 0 };
    }
    if (r.medal === 'gold') { map[club].gold++; map[club].total_points += 3; }
    else if (r.medal === 'silver') { map[club].silver++; map[club].total_points += 2; }
    else if (r.medal === 'bronze') { map[club].bronze++; map[club].total_points += 1; }
    if (r.medal) map[club].total_medals++;
    map[club].athletes_count++;
  });
  return Object.values(map)
    .sort((a, b) => b.total_points - a.total_points || b.gold - a.gold)
    .map((c, i) => ({ ...c, rank: i + 1 }));
}

function computeAthleteStandings(results: MedalResult[]): AthleteStanding[] {
  const map: Record<string, AthleteStanding> = {};
  results.forEach(r => {
    const key = r.athlete_name;
    if (!map[key]) {
      map[key] = { rank: 0, athlete_name: r.athlete_name, club_name: r.athlete_club || '', gold: 0, silver: 0, bronze: 0, total_points: 0 };
    }
    if (r.medal === 'gold') { map[key].gold++; map[key].total_points += 3; }
    else if (r.medal === 'silver') { map[key].silver++; map[key].total_points += 2; }
    else if (r.medal === 'bronze') { map[key].bronze++; map[key].total_points += 1; }
  });
  return Object.values(map)
    .sort((a, b) => b.total_points - a.total_points || b.gold - a.gold)
    .map((a, i) => ({ ...a, rank: i + 1 }));
}

// ─── Sub-components ───────────────────────────────────────────────────────────

interface MedalBadgeProps { medal: MedalType | null; rank: number }
function MedalBadge({ medal, rank }: MedalBadgeProps) {
  if (medal) {
    const m = medalConfig[medal];
    return (
      <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold border ${m.bg} ${m.color} ${m.border}`}>
        {m.emoji} {m.label}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-gray-50 text-gray-500 border border-gray-200">
      #{rank}
    </span>
  );
}

interface DisciplineTagProps { discipline: string; size?: 'sm' | 'xs' }
function DisciplineTag({ discipline, size = 'sm' }: DisciplineTagProps) {
  const d = disciplineConfig[discipline] ?? disciplineConfig['kyorugi'];
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-medium border ${d.bg} ${d.color} ${d.border} text-xs`}>
      {d.icon} {d.label}
    </span>
  );
}

interface PublishStatusBadgeProps { status: PublishStatus }
function PublishStatusBadge({ status }: PublishStatusBadgeProps) {
  const s = publishStatusConfig[status];
  return (
    <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold ${s.bg} ${s.color}`}>
      {s.icon} {s.label}
    </span>
  );
}

// ─── Category Results Card ────────────────────────────────────────────────────

interface CategoryResultsCardProps {
  categoryKey: string;
  results: MedalResult[];
  publishStatus: PublishStatus;
  publicationAllowed: boolean;
  onTogglePublish: (key: string, current: PublishStatus) => void;
}

function CategoryResultsCard({ categoryKey, results, publishStatus, publicationAllowed, onTogglePublish }: CategoryResultsCardProps) {
  const [expanded, setExpanded] = useState(true);
  const firstResult = results[0];
  const discipline = firstResult?.event_type;
  const category = firstResult?.category_name;

  return (
    <div className="bg-white rounded-xl border border-gray-200 overflow-hidden shadow-sm">
      <div className="flex items-center justify-between px-4 py-3 bg-gray-50 border-b border-gray-100">
        <div className="flex items-center gap-3 min-w-0">
          <button onClick={() => setExpanded(e => !e)} className="text-gray-400 hover:text-gray-600 transition-colors flex-shrink-0">
            {expanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
          </button>
          {discipline && <DisciplineTag discipline={discipline} />}
          <span className="font-semibold text-gray-800 text-sm truncate">{category}</span>
          <span className="text-xs text-gray-400 flex-shrink-0">{results.length} athlète(s)</span>
        </div>
        <div className="flex items-center gap-2 flex-shrink-0">
          <PublishStatusBadge status={publishStatus} />
          <button
            onClick={() => onTogglePublish(categoryKey, publishStatus)}
            disabled={publishStatus !== 'published' && !publicationAllowed}
            title={publishStatus !== 'published' && !publicationAllowed ? 'La phase officielle « Publié » est requise' : undefined}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
              publishStatus === 'published' ? 'bg-gray-100 text-gray-600 hover:bg-gray-200' : 'bg-green-600 text-white hover:bg-green-700 disabled:opacity-40 disabled:cursor-not-allowed'
            }`}
          >
            {publishStatus === 'published' ? <><EyeOff size={12} /> Dépublier</> : <><Globe size={12} /> Publier</>}
          </button>
        </div>
      </div>

      {expanded && (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-gray-100">
                <th className="text-left px-4 py-2.5 text-xs font-semibold text-gray-500 uppercase tracking-wide w-24">Rang</th>
                <th className="text-left px-4 py-2.5 text-xs font-semibold text-gray-500 uppercase tracking-wide">Athlète</th>
                <th className="text-left px-4 py-2.5 text-xs font-semibold text-gray-500 uppercase tracking-wide">Club</th>
                <th className="text-left px-4 py-2.5 text-xs font-semibold text-gray-500 uppercase tracking-wide w-24">Score</th>
              </tr>
            </thead>
            <tbody>
              {results.sort((a, b) => a.rank - b.rank).map((r, idx) => (
                <tr key={r.id} className={`border-b border-gray-50 hover:bg-gray-50 transition-colors ${idx % 2 === 0 ? '' : 'bg-gray-50/40'}`}>
                  <td className="px-4 py-3">
                    <MedalBadge medal={r.medal} rank={r.rank} />
                  </td>
                  <td className="px-4 py-3">
                    <div className="font-medium text-gray-900">{r.athlete_name}</div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-1.5 text-gray-700">
                      <Building2 size={12} className="text-gray-400 flex-shrink-0" />
                      <span className="text-sm">{r.athlete_club}</span>
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    {r.total_score != null && (
                      <span className="font-mono text-sm font-semibold text-gray-800 bg-gray-100 px-2 py-0.5 rounded">
                        {r.total_score}
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// ─── Main Component ───────────────────────────────────────────────────────────

export default function FederationResultsPublisher() {
  const { user, profile } = useAuth();
  const { toasts, addToast, removeToast } = useToast();
  const supabase = createClient();

  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [selectedCompetitionId, setSelectedCompetitionId] = useState<string>('');
  const [activeTab, setActiveTab] = useState<'results' | 'medals' | 'clubs' | 'athletes'>('results');
  const [activeDiscipline, setActiveDiscipline] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [publishStatuses, setPublishStatuses] = useState<Record<string, PublishStatus>>({});
  const [loading, setLoading] = useState(false);
  const [workflowPhase, setWorkflowPhase] = useState<string | null>(null);
  const [workflowPhaseLoading, setWorkflowPhaseLoading] = useState(false);
  const [compsLoading, setCompsLoading] = useState(true);
  const [publishAllModal, setPublishAllModal] = useState(false);
  const [results, setResults] = useState<MedalResult[]>([]);

  const permissions = getPermissions(profile?.role ?? null, profile?.isSuperAdmin ?? false);
  const canAccess = permissions.canAccessCompetitionAdmin;

  const selectedCompetition = competitions.find(c => c.id === selectedCompetitionId);

  // Load competitions
  useEffect(() => {
    const loadCompetitions = async () => {
      setCompsLoading(true);
      try {
        const { data, error } = await supabase
          .from('competitions')
          .select('id, name, date_start, city, venue, status, comp_type')
          .order('date_start', { ascending: false })
          .limit(30);
        if (!error && data && data.length > 0) {
          setCompetitions(data);
          setSelectedCompetitionId(data[0].id);
        }
      } catch (err) {
        console.error('Failed to load competitions:', err);
      } finally {
        setCompsLoading(false);
      }
    };
    loadCompetitions();
  }, []);

  // Load results when competition changes
  useEffect(() => {
    if (!selectedCompetitionId) return;
    const loadResults = async () => {
      setLoading(true);
      setWorkflowPhase(null);
      setWorkflowPhaseLoading(true);
      try {
        const { data: workflowState, error: workflowError } = await supabase
          .from('competition_workflow_states')
          .select('phase')
          .eq('competition_id', selectedCompetitionId)
          .maybeSingle();
        if (workflowError) {
          addToast(`Impossible de vérifier la phase officielle : ${workflowError.message}`, 'error');
        } else {
          setWorkflowPhase(workflowState?.phase ?? null);
        }

        const { data, error } = await supabase
          .from('competition_final_results')
          .select('id, competition_id, category_name, event_type, athlete_id, athlete_name, athlete_club, final_rank, medal, total_score, notes')
          .eq('competition_id', selectedCompetitionId)
          .order('final_rank', { ascending: true });
        if (!error && data) {
          setResults(data.map((r: any) => ({
            id: r.id,
            rank: r.final_rank,
            medal: r.medal as MedalType | null,
            athlete_name: r.athlete_name || 'Inconnu',
            athlete_club: r.athlete_club || '',
            category_name: r.category_name || '',
            event_type: r.event_type || 'Kyorugi',
            total_score: r.total_score,
            notes: r.notes,
          })));
        } else {
          setResults([]);
        }
      } catch (err) {
        console.error('Failed to load results:', err);
        setResults([]);
      } finally {
        setWorkflowPhaseLoading(false);
        setLoading(false);
      }
    };
    loadResults();
  }, [selectedCompetitionId]);

  // Filter results
  const filteredResults = results.filter(r => {
    const matchesDiscipline = activeDiscipline === 'all' ||
      r.event_type?.toLowerCase() === activeDiscipline.toLowerCase();
    const matchesSearch = !searchQuery ||
      r.athlete_name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      r.athlete_club.toLowerCase().includes(searchQuery.toLowerCase()) ||
      r.category_name.toLowerCase().includes(searchQuery.toLowerCase());
    return matchesDiscipline && matchesSearch;
  });

  const groupedResults = groupResultsByCategory(filteredResults);
  const clubStandings = computeClubStandings(results);
  const athleteStandings = computeAthleteStandings(results);

  const totalGold   = results.filter(r => r.medal === 'gold').length;
  const totalSilver = results.filter(r => r.medal === 'silver').length;
  const totalBronze = results.filter(r => r.medal === 'bronze').length;
  const totalPublished = Object.values(publishStatuses).filter(s => s === 'published').length;
  const totalCategories = Object.keys(groupResultsByCategory(results)).length;
  const publicationAllowed = workflowPhase === 'published' && !workflowPhaseLoading;

  const handleTogglePublish = useCallback((key: string, current: PublishStatus) => {
    const next: PublishStatus = current === 'published' ? 'draft' : 'published';
    if (next === 'published' && !publicationAllowed) {
      addToast('La publication par catégorie attend la phase officielle « Publié ».', 'error');
      return;
    }
    setPublishStatuses(prev => ({ ...prev, [key]: next }));
    addToast(
      next === 'published' ? 'Résultats publiés avec succès' : 'Résultats dépubliés',
      next === 'published' ? 'success' : 'info'
    );
  }, [addToast, publicationAllowed]);

  const handlePublishAll = useCallback(() => {
    if (!publicationAllowed) {
      addToast('La compétition doit d’abord passer par la porte officielle de publication.', 'error');
      return;
    }
    const allKeys = Object.keys(groupResultsByCategory(results));
    const newStatuses: Record<string, PublishStatus> = {};
    allKeys.forEach(k => { newStatuses[k] = 'published'; });
    setPublishStatuses(newStatuses);
    setPublishAllModal(false);
    addToast('Tous les résultats ont été publiés', 'success');

    // Trigger workflow-step-notify for the results step (fire-and-forget)
    if (selectedCompetitionId && selectedCompetition) {
      fetch('/api/competition/workflow-step-notify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          competition_id: selectedCompetitionId,
          competition_name: selectedCompetition.name,
          step: 'results',
          triggered_by: user?.id ?? null,
        }),
      }).catch((err) => {
        console.warn('[workflow-step-notify] results trigger failed:', err);
      });
    }
  }, [results, addToast, selectedCompetitionId, selectedCompetition, user?.id, publicationAllowed]);

  const getPublishStatus = (key: string): PublishStatus => publishStatuses[key] ?? 'draft';

  if (!canAccess) {
    return (
      <div className="min-h-screen bg-gray-50">
        <TopBar />
        <div className="flex flex-col items-center justify-center min-h-[60vh] gap-4">
          <Shield size={48} className="text-red-400" />
          <h2 className="text-xl font-semibold text-gray-700">Accès réservé à la Fédération</h2>
          <p className="text-gray-500 text-sm">Vous n'avez pas les droits nécessaires pour accéder à cette page.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      {/* Publish All Modal */}
      {publishAllModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md mx-4 p-6">
            <div className="flex items-start gap-4 mb-5">
              <div className="p-2.5 rounded-xl bg-green-50 border border-green-100">
                <Globe size={22} className="text-green-600" />
              </div>
              <div className="flex-1">
                <h3 className="font-semibold text-gray-900 text-base">Publier tous les résultats</h3>
                <p className="text-sm text-gray-500 mt-1">
                  Tous les résultats de <strong>{selectedCompetition?.name}</strong> seront rendus publics. Cette action est réversible.
                </p>
              </div>
              <button onClick={() => setPublishAllModal(false)} className="text-gray-400 hover:text-gray-600">
                <X size={18} />
              </button>
            </div>
            <div className="flex gap-3 justify-end">
              <button onClick={() => setPublishAllModal(false)} className="px-4 py-2 text-sm font-medium text-gray-600 bg-gray-100 hover:bg-gray-200 rounded-lg transition-colors">
                Annuler
              </button>
              <button onClick={handlePublishAll} disabled={!publicationAllowed} className="px-4 py-2 text-sm font-medium text-white bg-green-600 hover:bg-green-700 rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed">
                Publier tout
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">

        {/* Page Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <Trophy size={22} className="text-orange-500" />
              <h1 className="text-xl font-bold text-gray-900">Publication des Résultats Finaux</h1>
              <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-red-100 text-red-700 border border-red-200 flex items-center gap-1">
                <Shield size={10} /> Fédération
              </span>
            </div>
            <p className="text-sm text-gray-500">Publiez les résultats, classements médailles et standings par discipline après compétition</p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => { if (selectedCompetitionId) { setLoading(true); setTimeout(() => setLoading(false), 500); } }}
              className="flex items-center gap-2 px-3 py-2 text-sm font-medium text-gray-600 bg-white border border-gray-200 rounded-lg hover:bg-gray-50 transition-colors"
            >
              <RefreshCw size={15} /> Actualiser
            </button>
            <button
              onClick={() => {
                if (!publicationAllowed) {
                  addToast('La compétition doit d’abord passer par la porte officielle de publication.', 'error');
                  return;
                }
                setPublishAllModal(true);
              }}
              disabled={results.length === 0 || !publicationAllowed}
              className="flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-green-600 hover:bg-green-700 rounded-lg transition-colors shadow-sm disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {publicationAllowed ? <><Globe size={15} /> Publier tout</> : <><Lock size={15} /> Après phase « Publié »</>}
            </button>
          </div>
        </div>

        {/* Competition Selector */}
        <div className="bg-white rounded-xl border border-gray-200 p-4 mb-5 shadow-sm">
          {compsLoading ? (
            <div className="flex items-center gap-2 text-sm text-gray-400">
              <Loader2 size={14} className="animate-spin" /> Chargement des compétitions…
            </div>
          ) : competitions.length === 0 ? (
            <div className="text-sm text-gray-400">Aucune compétition disponible. Créez d'abord une compétition.</div>
          ) : (
            <div className="flex flex-col sm:flex-row sm:items-center gap-3">
              <label className="text-sm font-semibold text-gray-700 flex-shrink-0">Compétition :</label>
              <div className="flex flex-wrap gap-2 flex-1">
                {competitions.map(c => (
                  <button
                    key={c.id}
                    onClick={() => setSelectedCompetitionId(c.id)}
                    className={`flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium border transition-all ${
                      selectedCompetitionId === c.id
                        ? 'bg-orange-600 text-white border-orange-600 shadow-sm'
                        : 'bg-white text-gray-700 border-gray-200 hover:border-orange-300 hover:bg-orange-50'
                    }`}
                  >
                    <Trophy size={13} />
                    <span>{c.name}</span>
                    {c.city && (
                      <span className={`text-xs px-1.5 py-0.5 rounded-full ${selectedCompetitionId === c.id ? 'bg-orange-500 text-white' : 'bg-gray-100 text-gray-500'}`}>
                        {c.city}
                      </span>
                    )}
                  </button>
                ))}
              </div>
            </div>
          )}
          {selectedCompetition && (
            <div className="flex items-center gap-4 mt-3 pt-3 border-t border-gray-100">
              {selectedCompetition.venue && (
                <span className="text-xs text-gray-500 flex items-center gap-1">
                  <Flag size={11} /> {selectedCompetition.venue}
                </span>
              )}
              {selectedCompetition.date_start && (
                <span className="text-xs text-gray-500">{selectedCompetition.date_start}</span>
              )}
              {selectedCompetition.comp_type && (
                <DisciplineTag discipline={selectedCompetition.comp_type} size="xs" />
              )}
            </div>
          )}
        </div>

        {selectedCompetition && !publicationAllowed && (
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 p-4 mb-5 bg-amber-50 border border-amber-200 rounded-xl">
            <p className="text-sm text-amber-800">
              Les publications par catégorie attendent la transition officielle vers « Publié ».
            </p>
            <a
              href={`/results-publication-gate?competition_id=${encodeURIComponent(selectedCompetitionId)}`}
              className="inline-flex items-center gap-2 text-sm font-semibold text-amber-900 hover:underline"
            >
              Ouvrir la porte officielle <ArrowRight size={14} />
            </a>
          </div>
        )}

        {/* KPI Stats Row */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 mb-5">
          {[
            { label: 'Catégories', value: totalCategories, icon: <Hash size={16} className="text-gray-500" />, bg: 'bg-gray-50', border: 'border-gray-200' },
            { label: 'Médailles Or', value: totalGold, icon: <span className="text-base">🥇</span>, bg: 'bg-yellow-50', border: 'border-yellow-200' },
            { label: 'Médailles Argent', value: totalSilver, icon: <span className="text-base">🥈</span>, bg: 'bg-slate-50', border: 'border-slate-200' },
            { label: 'Médailles Bronze', value: totalBronze, icon: <span className="text-base">🥉</span>, bg: 'bg-orange-50', border: 'border-orange-200' },
            { label: 'Publiés', value: totalPublished, icon: <Globe size={16} className="text-green-500" />, bg: 'bg-green-50', border: 'border-green-200' },
          ].map((kpi, i) => (
            <div key={i} className={`${kpi.bg} border ${kpi.border} rounded-xl p-3 flex items-center gap-3`}>
              <div className="flex-shrink-0">{kpi.icon}</div>
              <div>
                <div className="text-xl font-bold text-gray-900">{kpi.value}</div>
                <div className="text-xs text-gray-500">{kpi.label}</div>
              </div>
            </div>
          ))}
        </div>

        {/* Tabs */}
        <div className="flex gap-1 bg-white border border-gray-200 rounded-xl p-1 mb-5 shadow-sm overflow-x-auto">
          {[
            { key: 'results',  label: 'Résultats par Catégorie', icon: <Trophy size={14} /> },
            { key: 'medals',   label: 'Classement Médailles',    icon: <Medal size={14} /> },
            { key: 'clubs',    label: 'Standings Clubs',         icon: <Building2 size={14} /> },
            { key: 'athletes', label: 'Standings Athlètes',      icon: <Users size={14} /> },
          ].map(tab => (
            <button
              key={tab.key}
              onClick={() => setActiveTab(tab.key as typeof activeTab)}
              className={`flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm font-medium transition-all whitespace-nowrap flex-1 justify-center ${
                activeTab === tab.key
                  ? 'bg-orange-600 text-white shadow-sm'
                  : 'text-gray-600 hover:bg-gray-50'
              }`}
            >
              {tab.icon} {tab.label}
            </button>
          ))}
        </div>

        {/* Loading state */}
        {loading && (
          <div className="flex items-center justify-center py-16">
            <Loader2 size={28} className="animate-spin text-orange-500" />
          </div>
        )}

        {!loading && !selectedCompetitionId && (
          <div className="bg-white rounded-xl border border-gray-200 p-12 text-center">
            <Trophy size={36} className="text-gray-300 mx-auto mb-3" />
            <p className="text-gray-500 text-sm">Sélectionnez une compétition pour afficher les résultats</p>
          </div>
        )}

        {!loading && selectedCompetitionId && (
          <>
            {/* ── Tab: Results by Category ── */}
            {activeTab === 'results' && (
              <div>
                <div className="flex flex-col sm:flex-row gap-3 mb-4">
                  <div className="relative flex-1">
                    <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                    <input
                      type="text"
                      placeholder="Rechercher athlète, club, catégorie…"
                      value={searchQuery}
                      onChange={e => setSearchQuery(e.target.value)}
                      className="w-full pl-9 pr-4 py-2.5 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-300 bg-white"
                    />
                  </div>
                  <div className="flex gap-2">
                    {(['all', 'Kyorugi', 'Poomsae', 'Casse'] as const).map(d => (
                      <button
                        key={d}
                        onClick={() => setActiveDiscipline(d)}
                        className={`px-3 py-2 rounded-lg text-xs font-medium border transition-all ${
                          activeDiscipline === d
                            ? d === 'all' ? 'bg-gray-800 text-white border-gray-800' : `${disciplineConfig[d]?.bg} ${disciplineConfig[d]?.color} ${disciplineConfig[d]?.border} font-semibold`
                            : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'
                        }`}
                      >
                        {d === 'all' ? 'Toutes' : disciplineConfig[d]?.label ?? d}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-3">
                  {Object.entries(groupedResults).length === 0 ? (
                    <div className="bg-white rounded-xl border border-gray-200 p-12 text-center">
                      <Trophy size={36} className="text-gray-300 mx-auto mb-3" />
                      <p className="text-gray-500 text-sm">Aucun résultat enregistré pour cette compétition</p>
                      <p className="text-gray-400 text-xs mt-1">Les résultats apparaîtront ici après la saisie via le module Post-Compétition</p>
                    </div>
                  ) : (
                    Object.entries(groupedResults).map(([key, catResults]) => (
                      <CategoryResultsCard
                        key={key}
                        categoryKey={key}
                        results={catResults}
                        publishStatus={getPublishStatus(key)}
                        publicationAllowed={publicationAllowed}
                        onTogglePublish={handleTogglePublish}
                      />
                    ))
                  )}
                </div>
              </div>
            )}

            {/* ── Tab: Medal Rankings ── */}
            {activeTab === 'medals' && (
              <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
                <div className="px-5 py-4 border-b border-gray-100 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Medal size={18} className="text-yellow-500" />
                    <h2 className="font-semibold text-gray-900">Classement Général des Médailles</h2>
                  </div>
                  <span className="text-xs text-gray-400">{results.filter(r => r.medal).length} médailles attribuées</span>
                </div>
                {results.filter(r => r.medal).length === 0 ? (
                  <div className="p-12 text-center text-gray-400 text-sm">Aucune médaille enregistrée pour cette compétition</div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="bg-gray-50 border-b border-gray-100">
                          <th className="text-left px-5 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wide w-16">Rang</th>
                          <th className="text-left px-5 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wide">Athlète</th>
                          <th className="text-left px-5 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wide">Discipline</th>
                          <th className="text-left px-5 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wide">Catégorie</th>
                          <th className="text-left px-5 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wide">Club</th>
                          <th className="text-left px-5 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wide w-28">Médaille</th>
                          <th className="text-left px-5 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wide w-20">Score</th>
                        </tr>
                      </thead>
                      <tbody>
                        {results.filter(r => r.medal).sort((a, b) => {
                          const order: Record<string, number> = { gold: 0, silver: 1, bronze: 2 };
                          return (order[a.medal!] ?? 3) - (order[b.medal!] ?? 3);
                        }).map((r, idx) => (
                          <tr key={r.id} className={`border-b border-gray-50 hover:bg-gray-50 transition-colors ${idx % 2 === 0 ? '' : 'bg-gray-50/30'}`}>
                            <td className="px-5 py-3 font-mono text-gray-500 text-xs">#{r.rank}</td>
                            <td className="px-5 py-3">
                              <div className="font-medium text-gray-900">{r.athlete_name}</div>
                            </td>
                            <td className="px-5 py-3"><DisciplineTag discipline={r.event_type} /></td>
                            <td className="px-5 py-3 text-gray-700 text-sm">{r.category_name}</td>
                            <td className="px-5 py-3">
                              <div className="text-sm text-gray-700">{r.athlete_club}</div>
                            </td>
                            <td className="px-5 py-3">
                              {r.medal && <MedalBadge medal={r.medal} rank={r.rank} />}
                            </td>
                            <td className="px-5 py-3">
                              {r.total_score != null && <span className="font-mono text-sm font-semibold text-gray-800 bg-gray-100 px-2 py-0.5 rounded">{r.total_score}</span>}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {/* ── Tab: Club Standings ── */}
            {activeTab === 'clubs' && (
              <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
                <div className="px-5 py-4 border-b border-gray-100 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Building2 size={18} className="text-green-600" />
                    <h2 className="font-semibold text-gray-900">Classement des Clubs</h2>
                  </div>
                  <span className="text-xs text-gray-400">{clubStandings.length} clubs classés</span>
                </div>
                {clubStandings.length === 0 ? (
                  <div className="p-12 text-center text-gray-400 text-sm">Aucun classement disponible</div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="bg-gray-50 border-b border-gray-100">
                          <th className="text-left px-5 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wide w-16">Rang</th>
                          <th className="text-left px-5 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wide">Club</th>
                          <th className="text-center px-4 py-3 text-xs font-semibold text-yellow-600 uppercase tracking-wide">🥇 Or</th>
                          <th className="text-center px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">🥈 Argent</th>
                          <th className="text-center px-4 py-3 text-xs font-semibold text-orange-600 uppercase tracking-wide">🥉 Bronze</th>
                          <th className="text-center px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wide">Total</th>
                          <th className="text-center px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wide">Points</th>
                          <th className="text-center px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wide">Athlètes</th>
                        </tr>
                      </thead>
                      <tbody>
                        {clubStandings.map((club, idx) => (
                          <tr key={idx} className={`border-b border-gray-50 hover:bg-gray-50 transition-colors ${club.rank <= 3 ? 'bg-yellow-50/30' : ''}`}>
                            <td className="px-5 py-3">
                              <span className={`inline-flex items-center justify-center w-7 h-7 rounded-full text-xs font-bold ${
                                club.rank === 1 ? 'bg-yellow-100 text-yellow-700' :
                                club.rank === 2 ? 'bg-slate-100 text-slate-600' :
                                club.rank === 3 ? 'bg-orange-100 text-orange-700' : 'bg-gray-100 text-gray-500'
                              }`}>{club.rank}</span>
                            </td>
                            <td className="px-5 py-3">
                              <div className="font-semibold text-gray-900">{club.club_name}</div>
                            </td>
                            <td className="px-4 py-3 text-center font-bold text-yellow-600">{club.gold}</td>
                            <td className="px-4 py-3 text-center font-bold text-slate-500">{club.silver}</td>
                            <td className="px-4 py-3 text-center font-bold text-orange-600">{club.bronze}</td>
                            <td className="px-4 py-3 text-center">
                              <span className="font-semibold text-gray-800 bg-gray-100 px-2 py-0.5 rounded text-sm">{club.total_medals}</span>
                            </td>
                            <td className="px-4 py-3 text-center">
                              <span className="font-bold text-orange-600">{club.total_points}</span>
                            </td>
                            <td className="px-4 py-3 text-center text-gray-600">{club.athletes_count}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {/* ── Tab: Athlete Standings ── */}
            {activeTab === 'athletes' && (
              <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
                <div className="px-5 py-4 border-b border-gray-100 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Users size={18} className="text-teal-600" />
                    <h2 className="font-semibold text-gray-900">Classement Individuel des Athlètes</h2>
                  </div>
                  <span className="text-xs text-gray-400">{athleteStandings.length} athlètes classés</span>
                </div>
                {athleteStandings.length === 0 ? (
                  <div className="p-12 text-center text-gray-400 text-sm">Aucun classement disponible</div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="bg-gray-50 border-b border-gray-100">
                          <th className="text-left px-5 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wide w-16">Rang</th>
                          <th className="text-left px-5 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wide">Athlète</th>
                          <th className="text-left px-5 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wide">Club</th>
                          <th className="text-center px-4 py-3 text-xs font-semibold text-yellow-600 uppercase tracking-wide">🥇</th>
                          <th className="text-center px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">🥈</th>
                          <th className="text-center px-4 py-3 text-xs font-semibold text-orange-600 uppercase tracking-wide">🥉</th>
                          <th className="text-center px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wide">Points</th>
                        </tr>
                      </thead>
                      <tbody>
                        {athleteStandings.map((athlete, idx) => (
                          <tr key={idx} className={`border-b border-gray-50 hover:bg-gray-50 transition-colors ${athlete.rank <= 3 ? 'bg-yellow-50/30' : ''}`}>
                            <td className="px-5 py-3">
                              <span className={`inline-flex items-center justify-center w-7 h-7 rounded-full text-xs font-bold ${
                                athlete.rank === 1 ? 'bg-yellow-100 text-yellow-700' :
                                athlete.rank === 2 ? 'bg-slate-100 text-slate-600' :
                                athlete.rank === 3 ? 'bg-orange-100 text-orange-700' : 'bg-gray-100 text-gray-500'
                              }`}>{athlete.rank}</span>
                            </td>
                            <td className="px-5 py-3">
                              <div className="font-semibold text-gray-900">{athlete.athlete_name}</div>
                            </td>
                            <td className="px-5 py-3">
                              <div className="text-sm text-gray-700">{athlete.club_name}</div>
                            </td>
                            <td className="px-4 py-3 text-center font-bold text-yellow-600">{athlete.gold}</td>
                            <td className="px-4 py-3 text-center font-bold text-slate-500">{athlete.silver}</td>
                            <td className="px-4 py-3 text-center font-bold text-orange-600">{athlete.bronze}</td>
                            <td className="px-4 py-3 text-center">
                              <span className="font-bold text-orange-600 text-base">{athlete.total_points}</span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
