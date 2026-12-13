'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { ToastContainer, useToast } from '@/components/ui/Toast';
import { getPermissions } from '@/lib/rolePermissions';
import { Trophy, CheckCircle2, AlertTriangle, XCircle, Clock, RefreshCw, Loader2, Search, Swords, Star, Zap, ChevronDown, ChevronUp, Award, FileText, Globe, CheckCheck, ArrowRight, Crown, Download, EyeOff, Send, AlertCircle, ClipboardCheck, BookOpen } from 'lucide-react';

export const dynamic = 'force-dynamic';

// ─── Types ────────────────────────────────────────────────────────────────────

type Discipline = 'all' | 'Kyorugi' | 'Poomsae' | 'Casse';
type BoutStatus = 'scored' | 'pending' | 'disputed';
type AdvancementStatus = 'confirmed' | 'pending' | 'rejected';
type PublishStage = 'draft' | 'staged' | 'published';

interface Competition {
  id: string;
  name: string;
  date_start: string;
  city?: string;
  status: string;
  comp_type?: string;
}

interface ScoredBout {
  id: string;
  competition_id: string;
  category_name: string;
  event_type: string;
  round_name: string;
  tatami_number?: number;
  athlete_red_name: string;
  athlete_red_club: string;
  athlete_blue_name: string;
  athlete_blue_club: string;
  score_red: number;
  score_blue: number;
  winner_name: string;
  winner_side: 'red' | 'blue';
  bout_status: BoutStatus;
  advancement_status: AdvancementStatus;
  publish_stage: PublishStage;
  notes?: string;
  scored_at?: string;
  arbiter_name?: string;
}

interface CategorySummary {
  key: string;
  category_name: string;
  event_type: string;
  total_bouts: number;
  scored_bouts: number;
  confirmed_bouts: number;
  disputed_bouts: number;
  publish_stage: PublishStage;
  bouts: ScoredBout[];
}

interface CertificateEntry {
  id: string;
  athlete_name: string;
  athlete_club: string;
  category_name: string;
  event_type: string;
  rank: number;
  medal: 'gold' | 'silver' | 'bronze' | null;
  competition_name: string;
  generated: boolean;
}

// ─── Mock Data ────────────────────────────────────────────────────────────────

const MOCK_COMPETITIONS: Competition[] = [
  { id: 'c1', name: 'Championnat National Senior 2026', date_start: '2026-07-20', city: 'Alger', status: 'active', comp_type: 'national' },
  { id: 'c2', name: 'Coupe de la Fédération — Juniors', date_start: '2026-07-15', city: 'Oran', status: 'completed', comp_type: 'cup' },
];

const MOCK_BOUTS: ScoredBout[] = [
  { id: 'b1', competition_id: 'c1', category_name: '-68kg Hommes', event_type: 'Kyorugi', round_name: 'Finale', tatami_number: 1, athlete_red_name: 'Karim Benali', athlete_red_club: 'Club Alger Centre', athlete_blue_name: 'Yacine Hamdi', athlete_blue_club: 'Club Oran Est', score_red: 12, score_blue: 8, winner_name: 'Karim Benali', winner_side: 'red', bout_status: 'scored', advancement_status: 'confirmed', publish_stage: 'staged', scored_at: '2026-07-20T14:30:00Z', arbiter_name: 'Ref. Mourad Saidi' },
  { id: 'b2', competition_id: 'c1', category_name: '-68kg Hommes', event_type: 'Kyorugi', round_name: 'Demi-finale', tatami_number: 1, athlete_red_name: 'Karim Benali', athlete_red_club: 'Club Alger Centre', athlete_blue_name: 'Sofiane Kaci', athlete_blue_club: 'Club Blida', score_red: 9, score_blue: 5, winner_name: 'Karim Benali', winner_side: 'red', bout_status: 'scored', advancement_status: 'confirmed', publish_stage: 'staged', scored_at: '2026-07-20T11:00:00Z', arbiter_name: 'Ref. Mourad Saidi' },
  { id: 'b3', competition_id: 'c1', category_name: '-68kg Hommes', event_type: 'Kyorugi', round_name: 'Demi-finale', tatami_number: 2, athlete_red_name: 'Yacine Hamdi', athlete_red_club: 'Club Oran Est', athlete_blue_name: 'Riad Bouazza', athlete_blue_club: 'Club Constantine', score_red: 7, score_blue: 6, winner_name: 'Yacine Hamdi', winner_side: 'red', bout_status: 'disputed', advancement_status: 'pending', publish_stage: 'draft', scored_at: '2026-07-20T11:45:00Z', arbiter_name: 'Ref. Aissa Benkhelil', notes: 'Réclamation déposée par le coach de Constantine' },
  { id: 'b4', competition_id: 'c1', category_name: '-57kg Femmes', event_type: 'Kyorugi', round_name: 'Finale', tatami_number: 3, athlete_red_name: 'Amira Zouaoui', athlete_red_club: 'Club Sétif', athlete_blue_name: 'Nadia Cherif', athlete_blue_club: 'Club Annaba', score_red: 15, score_blue: 10, winner_name: 'Amira Zouaoui', winner_side: 'red', bout_status: 'scored', advancement_status: 'confirmed', publish_stage: 'staged', scored_at: '2026-07-20T15:00:00Z', arbiter_name: 'Ref. Fatima Boudali' },
  { id: 'b5', competition_id: 'c1', category_name: '-57kg Femmes', event_type: 'Kyorugi', round_name: 'Demi-finale', tatami_number: 3, athlete_red_name: 'Amira Zouaoui', athlete_red_club: 'Club Sétif', athlete_blue_name: 'Houda Mansouri', athlete_blue_club: 'Club Tizi Ouzou', score_red: 11, score_blue: 4, winner_name: 'Amira Zouaoui', winner_side: 'red', bout_status: 'scored', advancement_status: 'confirmed', publish_stage: 'staged', scored_at: '2026-07-20T12:00:00Z', arbiter_name: 'Ref. Fatima Boudali' },
  { id: 'b6', competition_id: 'c1', category_name: 'Poomsae Individuel Hommes', event_type: 'Poomsae', round_name: 'Finale', tatami_number: 4, athlete_red_name: 'Bilal Rahmani', athlete_red_club: 'Club Alger Nord', athlete_blue_name: 'Tarek Bensalem', athlete_blue_club: 'Club Béjaïa', score_red: 8.45, score_blue: 8.20, winner_name: 'Bilal Rahmani', winner_side: 'red', bout_status: 'scored', advancement_status: 'pending', publish_stage: 'draft', scored_at: '2026-07-20T16:00:00Z', arbiter_name: 'Ref. Samir Ouali' },
  { id: 'b7', competition_id: 'c1', category_name: '-80kg Hommes', event_type: 'Kyorugi', round_name: 'Quart de finale', tatami_number: 2, athlete_red_name: 'Mehdi Larbi', athlete_red_club: 'Club Batna', athlete_blue_name: 'Nassim Bouzid', athlete_blue_club: 'Club Skikda', score_red: 0, score_blue: 0, winner_name: '', winner_side: 'red', bout_status: 'pending', advancement_status: 'pending', publish_stage: 'draft', scored_at: undefined, arbiter_name: undefined },
];

const MOCK_CERTIFICATES: CertificateEntry[] = [
  { id: 'cert1', athlete_name: 'Karim Benali', athlete_club: 'Club Alger Centre', category_name: '-68kg Hommes', event_type: 'Kyorugi', rank: 1, medal: 'gold', competition_name: 'Championnat National Senior 2026', generated: true },
  { id: 'cert2', athlete_name: 'Yacine Hamdi', athlete_club: 'Club Oran Est', category_name: '-68kg Hommes', event_type: 'Kyorugi', rank: 2, medal: 'silver', competition_name: 'Championnat National Senior 2026', generated: false },
  { id: 'cert3', athlete_name: 'Sofiane Kaci', athlete_club: 'Club Blida', category_name: '-68kg Hommes', event_type: 'Kyorugi', rank: 3, medal: 'bronze', competition_name: 'Championnat National Senior 2026', generated: false },
  { id: 'cert4', athlete_name: 'Amira Zouaoui', athlete_club: 'Club Sétif', category_name: '-57kg Femmes', event_type: 'Kyorugi', rank: 1, medal: 'gold', competition_name: 'Championnat National Senior 2026', generated: true },
  { id: 'cert5', athlete_name: 'Nadia Cherif', athlete_club: 'Club Annaba', category_name: '-57kg Femmes', event_type: 'Kyorugi', rank: 2, medal: 'silver', competition_name: 'Championnat National Senior 2026', generated: false },
  { id: 'cert6', athlete_name: 'Bilal Rahmani', athlete_club: 'Club Alger Nord', category_name: 'Poomsae Individuel Hommes', event_type: 'Poomsae', rank: 1, medal: 'gold', competition_name: 'Championnat National Senior 2026', generated: false },
];

// ─── Config ───────────────────────────────────────────────────────────────────

const disciplineConfig: Record<string, { label: string; color: string; bg: string; border: string; icon: React.ReactNode }> = {
  Kyorugi: { label: 'Kyorugi', color: 'text-red-700', bg: 'bg-red-50', border: 'border-red-200', icon: <Swords size={12} /> },
  Poomsae: { label: 'Poomsae', color: 'text-purple-700', bg: 'bg-purple-50', border: 'border-purple-200', icon: <Star size={12} /> },
  Casse:   { label: 'Cassé',   color: 'text-amber-700',  bg: 'bg-amber-50',  border: 'border-amber-200',  icon: <Zap size={12} /> },
};

const boutStatusConfig: Record<BoutStatus, { label: string; color: string; bg: string; border: string; icon: React.ReactNode }> = {
  scored:   { label: 'Scoré',     color: 'text-green-700', bg: 'bg-green-50',  border: 'border-green-200', icon: <CheckCircle2 size={12} /> },
  pending:  { label: 'En attente', color: 'text-amber-700', bg: 'bg-amber-50',  border: 'border-amber-200', icon: <Clock size={12} /> },
  disputed: { label: 'Contesté',  color: 'text-red-700',   bg: 'bg-red-50',    border: 'border-red-200',   icon: <AlertTriangle size={12} /> },
};

const advancementConfig: Record<AdvancementStatus, { label: string; color: string; bg: string; border: string }> = {
  confirmed: { label: 'Confirmé',    color: 'text-green-700', bg: 'bg-green-50',  border: 'border-green-200' },
  pending:   { label: 'En attente',  color: 'text-amber-700', bg: 'bg-amber-50',  border: 'border-amber-200' },
  rejected:  { label: 'Rejeté',      color: 'text-red-700',   bg: 'bg-red-50',    border: 'border-red-200' },
};

const publishConfig: Record<PublishStage, { label: string; color: string; bg: string; border: string; icon: React.ReactNode }> = {
  draft:     { label: 'Brouillon',  color: 'text-slate-600', bg: 'bg-slate-50',  border: 'border-slate-200', icon: <EyeOff size={12} /> },
  staged:    { label: 'Préparé',    color: 'text-blue-700',  bg: 'bg-blue-50',   border: 'border-blue-200',  icon: <Clock size={12} /> },
  published: { label: 'Publié',     color: 'text-green-700', bg: 'bg-green-50',  border: 'border-green-200', icon: <Globe size={12} /> },
};

const medalConfig: Record<string, { emoji: string; label: string; color: string }> = {
  gold:   { emoji: '🥇', label: 'Or',     color: 'text-yellow-600' },
  silver: { emoji: '🥈', label: 'Argent', color: 'text-slate-500' },
  bronze: { emoji: '🥉', label: 'Bronze', color: 'text-orange-600' },
};

// ─── Helpers ──────────────────────────────────────────────────────────────────

function buildCategorySummaries(bouts: ScoredBout[]): CategorySummary[] {
  const map: Record<string, ScoredBout[]> = {};
  bouts.forEach(b => {
    const key = `${b.event_type}__${b.category_name}`;
    if (!map[key]) map[key] = [];
    map[key].push(b);
  });
  return Object.entries(map).map(([key, catBouts]) => ({
    key,
    category_name: catBouts[0].category_name,
    event_type: catBouts[0].event_type,
    total_bouts: catBouts.length,
    scored_bouts: catBouts.filter(b => b.bout_status === 'scored').length,
    confirmed_bouts: catBouts.filter(b => b.advancement_status === 'confirmed').length,
    disputed_bouts: catBouts.filter(b => b.bout_status === 'disputed').length,
    publish_stage: catBouts.every(b => b.publish_stage === 'published') ? 'published' : catBouts.some(b => b.publish_stage === 'staged') ? 'staged' : 'draft',
    bouts: catBouts,
  }));
}

// ─── Main Component ───────────────────────────────────────────────────────────

type ActiveTab = 'bouts' | 'certificates' | 'publication';

export default function OfficialsBoutReviewPage() {
  const { user, role, isSuperAdmin } = useAuth();
  const { addToast } = useToast();
  const supabase = createClient();

  const [competitions, setCompetitions] = useState<Competition[]>(MOCK_COMPETITIONS);
  const [selectedCompId, setSelectedCompId] = useState<string>('c1');
  const [bouts, setBouts] = useState<ScoredBout[]>(MOCK_BOUTS);
  const [certificates, setCertificates] = useState<CertificateEntry[]>(MOCK_CERTIFICATES);
  const [loading, setLoading] = useState(false);
  const [activeTab, setActiveTab] = useState<ActiveTab>('bouts');
  const [disciplineFilter, setDisciplineFilter] = useState<Discipline>('all');
  const [statusFilter, setStatusFilter] = useState<BoutStatus | 'all'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedCategories, setExpandedCategories] = useState<Set<string>>(new Set());
  const [confirmingBout, setConfirmingBout] = useState<string | null>(null);
  const [generatingCert, setGeneratingCert] = useState<string | null>(null);
  const [stagingAll, setStagingAll] = useState(false);
  const [publishingAll, setPublishingAll] = useState(false);

  const permissions = getPermissions(role, isSuperAdmin);

  // ─── Derived Data ──────────────────────────────────────────────────────────

  const filteredBouts = bouts.filter(b => {
    if (b.competition_id !== selectedCompId) return false;
    if (disciplineFilter !== 'all' && b.event_type !== disciplineFilter) return false;
    if (statusFilter !== 'all' && b.bout_status !== statusFilter) return false;
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      return b.athlete_red_name.toLowerCase().includes(q) ||
        b.athlete_blue_name.toLowerCase().includes(q) ||
        b.category_name.toLowerCase().includes(q) ||
        b.round_name.toLowerCase().includes(q);
    }
    return true;
  });

  const categorySummaries = buildCategorySummaries(filteredBouts);
  const selectedComp = competitions.find(c => c.id === selectedCompId);

  const kpis = {
    totalBouts: bouts.filter(b => b.competition_id === selectedCompId).length,
    scoredBouts: bouts.filter(b => b.competition_id === selectedCompId && b.bout_status === 'scored').length,
    confirmedBouts: bouts.filter(b => b.competition_id === selectedCompId && b.advancement_status === 'confirmed').length,
    disputedBouts: bouts.filter(b => b.competition_id === selectedCompId && b.bout_status === 'disputed').length,
    stagedBouts: bouts.filter(b => b.competition_id === selectedCompId && b.publish_stage === 'staged').length,
    publishedBouts: bouts.filter(b => b.competition_id === selectedCompId && b.publish_stage === 'published').length,
    certsGenerated: certificates.filter(c => c.generated).length,
    certsPending: certificates.filter(c => !c.generated).length,
  };

  // ─── Actions ───────────────────────────────────────────────────────────────

  const handleConfirmAdvancement = useCallback(async (boutId: string) => {
    setConfirmingBout(boutId);
    await new Promise(r => setTimeout(r, 600));
    setBouts(prev => prev.map(b => b.id === boutId
      ? { ...b, advancement_status: 'confirmed', publish_stage: 'staged' }
      : b
    ));
    setConfirmingBout(null);
    addToast({ type: 'success', message: 'Avancement du vainqueur confirmé' });
  }, [addToast]);

  const handleRejectAdvancement = useCallback(async (boutId: string) => {
    setBouts(prev => prev.map(b => b.id === boutId
      ? { ...b, advancement_status: 'rejected' }
      : b
    ));
    addToast({ type: 'warning', message: 'Avancement rejeté — bout marqué pour révision' });
  }, [addToast]);

  const handleGenerateCertificate = useCallback(async (certId: string) => {
    setGeneratingCert(certId);
    await new Promise(r => setTimeout(r, 800));
    setCertificates(prev => prev.map(c => c.id === certId ? { ...c, generated: true } : c));
    setGeneratingCert(null);
    addToast({ type: 'success', message: 'Certificat généré avec succès' });
  }, [addToast]);

  const handleGenerateAllCertificates = useCallback(async () => {
    setGeneratingCert('all');
    await new Promise(r => setTimeout(r, 1200));
    setCertificates(prev => prev.map(c => ({ ...c, generated: true })));
    setGeneratingCert(null);
    addToast({ type: 'success', message: 'Tous les certificats ont été générés' });
  }, [addToast]);

  const handleStageAllResults = useCallback(async () => {
    setStagingAll(true);
    await new Promise(r => setTimeout(r, 1000));
    setBouts(prev => prev.map(b =>
      b.competition_id === selectedCompId && b.advancement_status === 'confirmed'
        ? { ...b, publish_stage: 'staged' }
        : b
    ));
    setStagingAll(false);
    addToast({ type: 'success', message: 'Résultats confirmés préparés pour publication' });
  }, [selectedCompId, addToast]);

  const handlePublishAll = useCallback(async () => {
    setPublishingAll(true);
    await new Promise(r => setTimeout(r, 1200));
    setBouts(prev => prev.map(b =>
      b.competition_id === selectedCompId && b.publish_stage === 'staged'
        ? { ...b, publish_stage: 'published' }
        : b
    ));
    setPublishingAll(false);
    addToast({ type: 'success', message: 'Résultats publiés avec succès !' });
  }, [selectedCompId, addToast]);

  const toggleCategory = (key: string) => {
    setExpandedCategories(prev => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key); else next.add(key);
      return next;
    });
  };

  // ─── Render ────────────────────────────────────────────────────────────────

  return (
    <div className="min-h-screen bg-slate-50" style={{ fontFamily: 'DM Sans, sans-serif' }}>
      <TopBar />
      <ToastContainer />

      <div className="max-w-7xl mx-auto px-4 py-6 space-y-6">

        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-indigo-600 to-purple-600 flex items-center justify-center">
                <ClipboardCheck size={16} className="text-white" />
              </div>
              <h1 className="text-xl font-bold text-slate-900">Révision Officielle des Bouts</h1>
            </div>
            <p className="text-sm text-slate-500">Révision des bouts scorés · Confirmation des avancements · Certificats finaux · Publication</p>
          </div>
          <div className="flex items-center gap-2">
            <select
              value={selectedCompId}
              onChange={e => setSelectedCompId(e.target.value)}
              className="text-sm border border-slate-200 rounded-lg px-3 py-2 bg-white text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              {competitions.map(c => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
            <button
              onClick={() => addToast({ type: 'info', message: 'Données actualisées' })}
              className="p-2 rounded-lg border border-slate-200 bg-white text-slate-500 hover:text-slate-700 hover:bg-slate-50 transition-colors"
            >
              <RefreshCw size={15} />
            </button>
          </div>
        </div>

        {/* KPI Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {[
            { label: 'Bouts scorés', value: `${kpis.scoredBouts}/${kpis.totalBouts}`, icon: <CheckCircle2 size={16} />, color: 'text-green-600', bg: 'bg-green-50', border: 'border-green-100' },
            { label: 'Avancements confirmés', value: kpis.confirmedBouts, icon: <CheckCheck size={16} />, color: 'text-blue-600', bg: 'bg-blue-50', border: 'border-blue-100' },
            { label: 'Bouts contestés', value: kpis.disputedBouts, icon: <AlertTriangle size={16} />, color: 'text-red-600', bg: 'bg-red-50', border: 'border-red-100' },
            { label: 'Résultats préparés', value: kpis.stagedBouts, icon: <Globe size={16} />, color: 'text-indigo-600', bg: 'bg-indigo-50', border: 'border-indigo-100' },
          ].map((kpi, i) => (
            <div key={i} className={`rounded-xl border ${kpi.border} ${kpi.bg} p-4`}>
              <div className={`flex items-center gap-2 ${kpi.color} mb-1`}>
                {kpi.icon}
                <span className="text-xs font-medium">{kpi.label}</span>
              </div>
              <div className="text-2xl font-bold text-slate-900">{kpi.value}</div>
            </div>
          ))}
        </div>

        {/* Tabs */}
        <div className="flex gap-1 bg-white border border-slate-200 rounded-xl p-1 w-fit">
          {([
            { key: 'bouts', label: 'Bouts Scorés', icon: <Swords size={14} /> },
            { key: 'certificates', label: 'Certificats', icon: <Award size={14} /> },
            { key: 'publication', label: 'Publication', icon: <Globe size={14} /> },
          ] as { key: ActiveTab; label: string; icon: React.ReactNode }[]).map(tab => (
            <button
              key={tab.key}
              onClick={() => setActiveTab(tab.key)}
              className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-all ${
                activeTab === tab.key
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'text-slate-600 hover:bg-slate-50'
              }`}
            >
              {tab.icon}
              {tab.label}
            </button>
          ))}
        </div>

        {/* ── TAB: Bouts Scorés ── */}
        {activeTab === 'bouts' && (
          <div className="space-y-4">
            {/* Filters */}
            <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap gap-3 items-center">
              <div className="relative flex-1 min-w-48">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  placeholder="Rechercher athlète, catégorie, round…"
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                  className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
              <select
                value={disciplineFilter}
                onChange={e => setDisciplineFilter(e.target.value as Discipline)}
                className="text-sm border border-slate-200 rounded-lg px-3 py-2 bg-white text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >
                <option value="all">Toutes disciplines</option>
                <option value="Kyorugi">Kyorugi</option>
                <option value="Poomsae">Poomsae</option>
                <option value="Casse">Cassé</option>
              </select>
              <select
                value={statusFilter}
                onChange={e => setStatusFilter(e.target.value as BoutStatus | 'all')}
                className="text-sm border border-slate-200 rounded-lg px-3 py-2 bg-white text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >
                <option value="all">Tous statuts</option>
                <option value="scored">Scorés</option>
                <option value="pending">En attente</option>
                <option value="disputed">Contestés</option>
              </select>
            </div>

            {/* Category Groups */}
            {categorySummaries.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-xl p-12 text-center">
                <Trophy size={32} className="mx-auto text-slate-300 mb-3" />
                <p className="text-slate-500 text-sm">Aucun bout trouvé pour les filtres sélectionnés</p>
              </div>
            ) : (
              categorySummaries.map(cat => {
                const disc = disciplineConfig[cat.event_type] || disciplineConfig.Kyorugi;
                const isExpanded = expandedCategories.has(cat.key);
                const allConfirmed = cat.confirmed_bouts === cat.scored_bouts && cat.scored_bouts > 0;

                return (
                  <div key={cat.key} className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                    {/* Category Header */}
                    <button
                      onClick={() => toggleCategory(cat.key)}
                      className="w-full flex items-center justify-between p-4 hover:bg-slate-50 transition-colors"
                    >
                      <div className="flex items-center gap-3">
                        <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium border ${disc.color} ${disc.bg} ${disc.border}`}>
                          {disc.icon} {disc.label}
                        </span>
                        <span className="font-semibold text-slate-900">{cat.category_name}</span>
                        {cat.disputed_bouts > 0 && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-red-50 text-red-700 border border-red-200">
                            <AlertTriangle size={10} /> {cat.disputed_bouts} contesté(s)
                          </span>
                        )}
                        {allConfirmed && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-green-50 text-green-700 border border-green-200">
                            <CheckCheck size={10} /> Tous confirmés
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-4">
                        <div className="hidden sm:flex items-center gap-4 text-xs text-slate-500">
                          <span>{cat.scored_bouts}/{cat.total_bouts} scorés</span>
                          <span>{cat.confirmed_bouts} confirmés</span>
                          <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border ${publishConfig[cat.publish_stage].color} ${publishConfig[cat.publish_stage].bg} ${publishConfig[cat.publish_stage].border}`}>
                            {publishConfig[cat.publish_stage].icon} {publishConfig[cat.publish_stage].label}
                          </span>
                        </div>
                        {isExpanded ? <ChevronUp size={16} className="text-slate-400" /> : <ChevronDown size={16} className="text-slate-400" />}
                      </div>
                    </button>

                    {/* Bouts List */}
                    {isExpanded && (
                      <div className="border-t border-slate-100 divide-y divide-slate-50">
                        {cat.bouts.map(bout => {
                          const bStatus = boutStatusConfig[bout.bout_status];
                          const aStatus = advancementConfig[bout.advancement_status];
                          const isConfirming = confirmingBout === bout.id;

                          return (
                            <div key={bout.id} className={`p-4 ${bout.bout_status === 'disputed' ? 'bg-red-50/30' : ''}`}>
                              <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                                {/* Round & Tatami */}
                                <div className="flex items-center gap-2 min-w-32">
                                  <span className="text-xs font-medium text-slate-500 bg-slate-100 px-2 py-0.5 rounded">{bout.round_name}</span>
                                  {bout.tatami_number && (
                                    <span className="text-xs text-slate-400">T{bout.tatami_number}</span>
                                  )}
                                </div>

                                {/* Athletes vs Score */}
                                <div className="flex-1 flex items-center gap-2">
                                  <div className={`flex-1 text-right ${bout.winner_side === 'red' ? 'font-semibold text-slate-900' : 'text-slate-600'}`}>
                                    <div className="text-sm">{bout.athlete_red_name}</div>
                                    <div className="text-xs text-slate-400">{bout.athlete_red_club}</div>
                                  </div>
                                  <div className="flex items-center gap-1 px-3">
                                    <span className={`text-lg font-bold ${bout.winner_side === 'red' ? 'text-red-600' : 'text-slate-400'}`}>{bout.score_red}</span>
                                    <span className="text-slate-300 text-sm">—</span>
                                    <span className={`text-lg font-bold ${bout.winner_side === 'blue' ? 'text-blue-600' : 'text-slate-400'}`}>{bout.score_blue}</span>
                                  </div>
                                  <div className={`flex-1 ${bout.winner_side === 'blue' ? 'font-semibold text-slate-900' : 'text-slate-600'}`}>
                                    <div className="text-sm">{bout.athlete_blue_name}</div>
                                    <div className="text-xs text-slate-400">{bout.athlete_blue_club}</div>
                                  </div>
                                </div>

                                {/* Status badges */}
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium border ${bStatus.color} ${bStatus.bg} ${bStatus.border}`}>
                                    {bStatus.icon} {bStatus.label}
                                  </span>
                                  <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium border ${aStatus.color} ${aStatus.bg} ${aStatus.border}`}>
                                    {aStatus.label}
                                  </span>
                                </div>

                                {/* Actions */}
                                {bout.bout_status === 'scored' && bout.advancement_status === 'pending' && (
                                  <div className="flex items-center gap-2">
                                    <button
                                      onClick={() => handleConfirmAdvancement(bout.id)}
                                      disabled={isConfirming}
                                      className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-green-600 text-white text-xs font-medium hover:bg-green-700 transition-colors disabled:opacity-60"
                                    >
                                      {isConfirming ? <Loader2 size={12} className="animate-spin" /> : <CheckCircle2 size={12} />}
                                      Confirmer
                                    </button>
                                    <button
                                      onClick={() => handleRejectAdvancement(bout.id)}
                                      className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-red-50 text-red-700 border border-red-200 text-xs font-medium hover:bg-red-100 transition-colors"
                                    >
                                      <XCircle size={12} /> Rejeter
                                    </button>
                                  </div>
                                )}
                                {bout.advancement_status === 'confirmed' && (
                                  <span className="flex items-center gap-1 text-xs text-green-600 font-medium">
                                    <CheckCheck size={12} /> Vainqueur confirmé
                                  </span>
                                )}
                              </div>

                              {/* Winner & Notes */}
                              {bout.winner_name && (
                                <div className="mt-2 flex items-center gap-2 text-xs text-slate-500">
                                  <Crown size={11} className="text-yellow-500" />
                                  <span>Vainqueur : <span className="font-medium text-slate-700">{bout.winner_name}</span></span>
                                  {bout.arbiter_name && <span className="text-slate-400">· {bout.arbiter_name}</span>}
                                </div>
                              )}
                              {bout.notes && (
                                <div className="mt-1 flex items-start gap-2 text-xs text-red-600 bg-red-50 rounded-lg px-3 py-1.5">
                                  <AlertCircle size={11} className="mt-0.5 shrink-0" />
                                  <span>{bout.notes}</span>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        )}

        {/* ── TAB: Certificats ── */}
        {activeTab === 'certificates' && (
          <div className="space-y-4">
            <div className="bg-white border border-slate-200 rounded-xl p-4 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-lg bg-amber-50 border border-amber-200 flex items-center justify-center">
                  <Award size={16} className="text-amber-600" />
                </div>
                <div>
                  <div className="text-sm font-semibold text-slate-900">Certificats Finaux</div>
                  <div className="text-xs text-slate-500">{kpis.certsGenerated} générés · {kpis.certsPending} en attente</div>
                </div>
              </div>
              <button
                onClick={handleGenerateAllCertificates}
                disabled={generatingCert === 'all'}
                className="flex items-center gap-2 px-4 py-2 rounded-lg bg-amber-600 text-white text-sm font-medium hover:bg-amber-700 transition-colors disabled:opacity-60"
              >
                {generatingCert === 'all' ? <Loader2 size={14} className="animate-spin" /> : <FileText size={14} />}
                Générer tous les certificats
              </button>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50">
                    <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Athlète</th>
                    <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide hidden sm:table-cell">Catégorie</th>
                    <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Rang</th>
                    <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide hidden md:table-cell">Médaille</th>
                    <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Statut</th>
                    <th className="text-right px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-50">
                  {certificates.map(cert => {
                    const medal = cert.medal ? medalConfig[cert.medal] : null;
                    const isGen = generatingCert === cert.id;
                    return (
                      <tr key={cert.id} className="hover:bg-slate-50/50 transition-colors">
                        <td className="px-4 py-3">
                          <div className="font-medium text-slate-900">{cert.athlete_name}</div>
                          <div className="text-xs text-slate-400">{cert.athlete_club}</div>
                        </td>
                        <td className="px-4 py-3 hidden sm:table-cell">
                          <div className="text-slate-700">{cert.category_name}</div>
                          <div className="text-xs text-slate-400">{cert.event_type}</div>
                        </td>
                        <td className="px-4 py-3">
                          <span className="font-semibold text-slate-900">#{cert.rank}</span>
                        </td>
                        <td className="px-4 py-3 hidden md:table-cell">
                          {medal ? (
                            <span className={`font-medium ${medal.color}`}>{medal.emoji} {medal.label}</span>
                          ) : <span className="text-slate-400">—</span>}
                        </td>
                        <td className="px-4 py-3">
                          {cert.generated ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-green-50 text-green-700 border border-green-200">
                              <CheckCircle2 size={10} /> Généré
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-amber-50 text-amber-700 border border-amber-200">
                              <Clock size={10} /> En attente
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="flex items-center justify-end gap-2">
                            {cert.generated ? (
                              <button className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-100 text-slate-700 text-xs font-medium hover:bg-slate-200 transition-colors">
                                <Download size={12} /> Télécharger
                              </button>
                            ) : (
                              <button
                                onClick={() => handleGenerateCertificate(cert.id)}
                                disabled={isGen}
                                className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-amber-600 text-white text-xs font-medium hover:bg-amber-700 transition-colors disabled:opacity-60"
                              >
                                {isGen ? <Loader2 size={12} className="animate-spin" /> : <FileText size={12} />}
                                Générer
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* ── TAB: Publication ── */}
        {activeTab === 'publication' && (
          <div className="space-y-4">
            {/* Publication Summary */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              {[
                { label: 'Brouillon', value: bouts.filter(b => b.competition_id === selectedCompId && b.publish_stage === 'draft').length, icon: <EyeOff size={16} />, color: 'text-slate-600', bg: 'bg-slate-50', border: 'border-slate-200' },
                { label: 'Préparés pour publication', value: kpis.stagedBouts, icon: <Clock size={16} />, color: 'text-blue-600', bg: 'bg-blue-50', border: 'border-blue-200' },
                { label: 'Publiés', value: kpis.publishedBouts, icon: <Globe size={16} />, color: 'text-green-600', bg: 'bg-green-50', border: 'border-green-200' },
              ].map((item, i) => (
                <div key={i} className={`rounded-xl border ${item.border} ${item.bg} p-4 flex items-center gap-4`}>
                  <div className={`w-10 h-10 rounded-lg flex items-center justify-center ${item.bg} border ${item.border}`}>
                    <span className={item.color}>{item.icon}</span>
                  </div>
                  <div>
                    <div className="text-2xl font-bold text-slate-900">{item.value}</div>
                    <div className={`text-xs font-medium ${item.color}`}>{item.label}</div>
                  </div>
                </div>
              ))}
            </div>

            {/* Publication Actions */}
            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
              <h3 className="font-semibold text-slate-900 flex items-center gap-2">
                <Send size={16} className="text-indigo-600" />
                Actions de publication
              </h3>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {/* Stage Results */}
                <div className="border border-blue-200 rounded-xl p-4 bg-blue-50/40">
                  <div className="flex items-start gap-3 mb-3">
                    <div className="w-8 h-8 rounded-lg bg-blue-100 flex items-center justify-center shrink-0">
                      <ClipboardCheck size={15} className="text-blue-600" />
                    </div>
                    <div>
                      <div className="text-sm font-semibold text-slate-900">Préparer les résultats</div>
                      <div className="text-xs text-slate-500 mt-0.5">Marque tous les bouts confirmés comme prêts pour publication. Étape de vérification finale avant diffusion.</div>
                    </div>
                  </div>
                  <button
                    onClick={handleStageAllResults}
                    disabled={stagingAll}
                    className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-blue-600 text-white text-sm font-medium hover:bg-blue-700 transition-colors disabled:opacity-60"
                  >
                    {stagingAll ? <Loader2 size={14} className="animate-spin" /> : <ArrowRight size={14} />}
                    Préparer tous les résultats confirmés
                  </button>
                </div>

                {/* Publish Results */}
                <div className="border border-green-200 rounded-xl p-4 bg-green-50/40">
                  <div className="flex items-start gap-3 mb-3">
                    <div className="w-8 h-8 rounded-lg bg-green-100 flex items-center justify-center shrink-0">
                      <Globe size={15} className="text-green-600" />
                    </div>
                    <div>
                      <div className="text-sm font-semibold text-slate-900">Publier les résultats</div>
                      <div className="text-xs text-slate-500 mt-0.5">Rend les résultats préparés visibles publiquement. Action irréversible — vérifiez avant de publier.</div>
                    </div>
                  </div>
                  <button
                    onClick={handlePublishAll}
                    disabled={publishingAll || kpis.stagedBouts === 0}
                    className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-green-600 text-white text-sm font-medium hover:bg-green-700 transition-colors disabled:opacity-60"
                  >
                    {publishingAll ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
                    Publier {kpis.stagedBouts} résultat(s) préparé(s)
                  </button>
                </div>
              </div>

              {/* Publication Checklist */}
              <div className="border border-slate-200 rounded-xl p-4 bg-slate-50/40">
                <div className="text-sm font-semibold text-slate-900 mb-3 flex items-center gap-2">
                  <BookOpen size={14} className="text-slate-500" />
                  Liste de vérification avant publication
                </div>
                <div className="space-y-2">
                  {[
                    { label: 'Tous les bouts finaux scorés', done: kpis.scoredBouts >= kpis.totalBouts - 1 },
                    { label: 'Avancements des vainqueurs confirmés', done: kpis.confirmedBouts > 0 },
                    { label: 'Aucun bout contesté en attente', done: kpis.disputedBouts === 0 },
                    { label: 'Certificats générés pour les médaillés', done: kpis.certsPending === 0 },
                    { label: 'Résultats préparés pour publication', done: kpis.stagedBouts > 0 },
                  ].map((item, i) => (
                    <div key={i} className="flex items-center gap-3">
                      <div className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 ${item.done ? 'bg-green-100' : 'bg-slate-100'}`}>
                        {item.done
                          ? <CheckCircle2 size={12} className="text-green-600" />
                          : <Clock size={12} className="text-slate-400" />
                        }
                      </div>
                      <span className={`text-sm ${item.done ? 'text-slate-700' : 'text-slate-400'}`}>{item.label}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Per-category publication status */}
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-100 bg-slate-50">
                <h3 className="text-sm font-semibold text-slate-700">Statut de publication par catégorie</h3>
              </div>
              <div className="divide-y divide-slate-50">
                {buildCategorySummaries(bouts.filter(b => b.competition_id === selectedCompId)).map(cat => {
                  const disc = disciplineConfig[cat.event_type] || disciplineConfig.Kyorugi;
                  const pub = publishConfig[cat.publish_stage];
                  return (
                    <div key={cat.key} className="px-4 py-3 flex items-center justify-between">
                      <div className="flex items-center gap-3">
                        <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium border ${disc.color} ${disc.bg} ${disc.border}`}>
                          {disc.icon} {disc.label}
                        </span>
                        <span className="text-sm font-medium text-slate-900">{cat.category_name}</span>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="text-xs text-slate-400">{cat.confirmed_bouts}/{cat.total_bouts} confirmés</span>
                        <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium border ${pub.color} ${pub.bg} ${pub.border}`}>
                          {pub.icon} {pub.label}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
