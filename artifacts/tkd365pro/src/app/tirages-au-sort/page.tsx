'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { ToastContainer, useToast } from '@/components/ui/Toast';
import CompetitionWorkflowBanner from '@/components/CompetitionWorkflowBanner';
import { useAuth } from '@/contexts/AuthContext';
import { createClient } from '@/lib/supabase/client';
import { useBracketWriteGuard } from '@/hooks/useBracketWriteGuard';
import { useWorkflowGuard } from '@/hooks/useWorkflowGuard';
import WorkflowBlockedBanner from '@/components/WorkflowBlockedBanner';
import { Shuffle, Trophy, Users, ChevronDown, ChevronUp, Loader2, CheckCircle2, Clock, AlertTriangle, RotateCcw, Eye, GitBranch, Hash, Shield, Zap, Filter, Search, ChevronRight, Circle, Award, Send, Globe, CreditCard, XCircle } from 'lucide-react';
import Link from '@/lib/next-compat/link';

// ─── Types ────────────────────────────────────────────────────────────────────

type BracketType = 'single_elimination' | 'double_elimination' | 'repechage' | 'round_robin' | 'pool_play';
type DrawStatus = 'pending' | 'generated' | 'submitted' | 'approved' | 'published';

interface Competition {
  id: string;
  name: string;
  comp_type: string;
  status: string;
  date_start: string | null;
  city: string | null;
}

interface Category {
  id: string;
  competition_id: string;
  name: string;
  comp_type: string;
  gender: string;
  age_group: string;
  weight_label: string;
  max_participants: number;
  current_participants: number;
  bracket_type: string;
  is_active: boolean;
}

interface Participant {
  id: string;
  name: string;
  club: string;
  seed?: number;
}

interface BracketMatch {
  match_id: string;
  position: number;
  red: string;
  blue: string;
  winner?: string;
}

interface Round {
  round_number: number;
  round_name: string;
  matches: BracketMatch[];
}

interface BracketData {
  rounds: Round[];
  participants: Participant[];
  pools?: Pool[];
}

interface Pool {
  pool_name: string;
  participants: string[];
  matches: BracketMatch[];
}

interface CategoryDraw {
  categoryId: string;
  categoryName: string;
  bracketType: BracketType;
  status: DrawStatus;
  bracketId: string | null;
  bracketData: BracketData | null;
  participantsCount: number;
  generatedAt: string | null;
  approvalRequestId: string | null;
  publicationStatus: string | null;
  publishedAt: string | null;
}

// ─── Config ───────────────────────────────────────────────────────────────────

const BRACKET_TYPE_CONFIG: Record<BracketType, { label: string; color: string; bg: string; border: string; desc: string }> = {
  single_elimination: { label: 'Élimination directe', color: 'text-red-700', bg: 'bg-red-50', border: 'border-red-200', desc: 'Un seul match perdu = éliminé' },
  double_elimination: { label: 'Double élimination', color: 'text-purple-700', bg: 'bg-purple-50', border: 'border-purple-200', desc: 'Deux défaites pour être éliminé' },
  repechage:          { label: 'Repêchage',           color: 'text-amber-700', bg: 'bg-amber-50', border: 'border-amber-200', desc: 'Perdants des demi-finales repêchés' },
  round_robin:        { label: 'Round Robin',         color: 'text-blue-700', bg: 'bg-blue-50', border: 'border-blue-200', desc: 'Chaque participant affronte tous les autres' },
  pool_play:          { label: 'Poules',              color: 'text-emerald-700', bg: 'bg-emerald-50', border: 'border-emerald-200', desc: 'Phase de poules puis élimination' },
};

const DRAW_STATUS_CONFIG: Record<DrawStatus, { label: string; color: string; bg: string; border: string; dot: string }> = {
  pending:   { label: 'En attente',   color: 'text-slate-600',   bg: 'bg-slate-50',   border: 'border-slate-200',   dot: 'bg-amber-400' },
  generated: { label: 'Généré',       color: 'text-emerald-700', bg: 'bg-emerald-50', border: 'border-emerald-200', dot: 'bg-emerald-500' },
  submitted: { label: 'En validation',color: 'text-blue-700',    bg: 'bg-blue-50',    border: 'border-blue-200',    dot: 'bg-blue-500' },
  approved:  { label: 'Approuvé',     color: 'text-violet-700',  bg: 'bg-violet-50',  border: 'border-violet-200',  dot: 'bg-violet-500' },
  published: { label: 'Publié',       color: 'text-green-700',   bg: 'bg-green-50',   border: 'border-green-200',   dot: 'bg-green-500' },
};

const GENDER_LABELS: Record<string, string> = { H: 'Hommes', F: 'Femmes', Mixte: 'Mixte' };

// ─── Draw Generation Logic ────────────────────────────────────────────────────

function generateParticipants(count: number): Participant[] {
  const names = [
    'Ali Hassan', 'Kim Min-jun', 'Carlos Ruiz', 'Ahmed Benali', 'Yuki Tanaka',
    'Pierre Martin', 'Luca Rossi', 'Omar Diallo', 'Jae-won Park', 'Mehdi Karimi',
    'Fatou Ndiaye', 'Sara Gonzalez', 'Amira Khalil', 'Hana Suzuki', 'Léa Dupont',
    'Nour Mansouri', 'Ines Boudali', 'Rania Tazi', 'Chioma Obi', 'Yuna Kim',
    'Tarek Saleh', 'Bilal Ouali', 'Ryo Nakamura', 'Seun Adeyemi', 'Marco Ferretti',
    'Hamza Benali', 'Kwame Asante', 'Dani Morales', 'Soo-jin Lee', 'Aya Yamamoto',
    'Ismail Toure', 'Nadia Petrov', 'Emre Yilmaz', 'Zara Ahmed', 'Finn Larsen',
  ];
  const clubs = ['Club Olympique', 'TKD Elite', 'Dragon Rouge', 'Tigre Blanc', 'Phoenix TKD', 'Étoile Dorée', 'Cobra Club', 'Panthère Noire'];
  const shuffled = [...names].sort(() => Math.random() - 0.5).slice(0, count);
  return shuffled.map((name, i) => ({
    id: `p${i + 1}`,
    name,
    club: clubs[Math.floor(Math.random() * clubs.length)],
    seed: i + 1,
  }));
}

function nextPowerOf2(n: number): number {
  let p = 1;
  while (p < n) p *= 2;
  return p;
}

function generateBracketData(participants: Participant[], type: BracketType): BracketData {
  const shuffled = [...participants].sort(() => Math.random() - 0.5);

  if (type === 'round_robin') {
    const matches: BracketMatch[] = [];
    let pos = 1;
    for (let i = 0; i < shuffled.length; i++) {
      for (let j = i + 1; j < shuffled.length; j++) {
        matches.push({ match_id: `m${pos}`, position: pos, red: shuffled[i].name, blue: shuffled[j].name });
        pos++;
      }
    }
    return { rounds: [{ round_number: 1, round_name: 'Round Robin', matches }], participants: shuffled };
  }

  if (type === 'pool_play') {
    const poolCount = Math.max(2, Math.ceil(shuffled.length / 4));
    const pools: Pool[] = Array.from({ length: poolCount }, (_, i) => ({
      pool_name: `Poule ${String.fromCharCode(65 + i)}`,
      participants: [],
      matches: [],
    }));
    shuffled.forEach((p, i) => pools[i % poolCount].participants.push(p.name));
    pools.forEach(pool => {
      let pos = 1;
      for (let i = 0; i < pool.participants.length; i++) {
        for (let j = i + 1; j < pool.participants.length; j++) {
          pool.matches.push({ match_id: `${pool.pool_name}-m${pos}`, position: pos, red: pool.participants[i], blue: pool.participants[j] });
          pos++;
        }
      }
    });
    return { rounds: [], participants: shuffled, pools };
  }

  const size = nextPowerOf2(shuffled.length);
  const byes = size - shuffled.length;
  const seeded: (Participant | null)[] = [...shuffled, ...Array(byes).fill(null)];
  const rounds: Round[] = [];
  let current = seeded;
  let roundNum = 1;

  while (current.length > 1) {
    const matches: BracketMatch[] = [];
    const next: (Participant | null)[] = [];
    for (let i = 0; i < current.length; i += 2) {
      const a = current[i];
      const b = current[i + 1];
      if (a && b) {
        matches.push({ match_id: `r${roundNum}m${i / 2 + 1}`, position: i / 2 + 1, red: a.name, blue: b.name });
        next.push({ id: `w_r${roundNum}_${i / 2}`, name: 'TBD', club: '' });
      } else if (a) {
        next.push(a);
      }
    }
    const rName = current.filter(Boolean).length <= 2 ? 'Finale' :
      current.filter(Boolean).length <= 4 ? 'Demi-finales' :
      current.filter(Boolean).length <= 8 ? 'Quarts de finale' : `Tour ${roundNum}`;
    if (matches.length > 0) rounds.push({ round_number: roundNum, round_name: rName, matches });
    current = next;
    roundNum++;
    if (roundNum > 8) break;
  }

  if (type === 'repechage' && rounds.length >= 2) {
    const semiFinal = rounds[rounds.length - 2];
    const repechageMatches: BracketMatch[] = semiFinal.matches.map((m, i) => ({
      match_id: `rep_${i + 1}`,
      position: i + 1,
      red: `Perdant ${m.match_id}`,
      blue: `Perdant ${m.match_id}`,
    }));
    rounds.push({ round_number: roundNum, round_name: 'Repêchage (Bronze)', matches: repechageMatches });
  }

  return { rounds, participants: shuffled };
}

// ─── Component ────────────────────────────────────────────────────────────────

export default function TiragesAuSortPage() {
  const supabase = createClient();
  const { user } = useAuth();
  const { isAuthorized, isLoading: guardLoading } = useBracketWriteGuard();
  const { toasts, addToast, removeToast } = useToast();

  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [selectedCompId, setSelectedCompId] = useState<string>('');
  const [selectedComp, setSelectedComp] = useState<Competition | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [categoryDraws, setCategoryDraws] = useState<Record<string, CategoryDraw>>({});
  const [loadingComps, setLoadingComps] = useState(true);
  const [loadingCats, setLoadingCats] = useState(false);
  const [generatingAll, setGeneratingAll] = useState(false);
  const [generatingCat, setGeneratingCat] = useState<string | null>(null);
  const [submittingCat, setSubmittingCat] = useState<string | null>(null);
  const [publishingCat, setPublishingCat] = useState<string | null>(null);
  const [expandedCat, setExpandedCat] = useState<string | null>(null);
  const [searchCat, setSearchCat] = useState('');
  const [filterGender, setFilterGender] = useState<string>('all');
  const [viewMode, setViewMode] = useState<'list' | 'bracket'>('list');
  const [activeBracketCat, setActiveBracketCat] = useState<string | null>(null);
  const [pendingPaymentsCount, setPendingPaymentsCount] = useState<number>(0);
  const [pendingPaymentsError, setPendingPaymentsError] = useState<string | null>(null);
  const [loadingPaymentCheck, setLoadingPaymentCheck] = useState(false);

  const workflowGuard = useWorkflowGuard(selectedCompId, ['enrollment', 'validation']);

  // ── Fetch pending payment inscriptions count ──
  const fetchPendingPayments = useCallback(async (compId: string) => {
    if (!compId) {
      setPendingPaymentsCount(0);
      setPendingPaymentsError(null);
      setLoadingPaymentCheck(false);
      return;
    }
    setLoadingPaymentCheck(true);
    try {
      const { count, error } = await supabase
        .from('competition_public_entries')
        .select('id', { count: 'exact', head: true })
        .eq('competition_id', compId)
        .eq('payment_status', 'pending_verification');
      if (error) throw error;
      setPendingPaymentsCount(count ?? 0);
      setPendingPaymentsError(null);
    } catch (error) {
      setPendingPaymentsError(error instanceof Error
        ? `Impossible de vérifier les paiements : ${error.message}`
        : 'Impossible de vérifier les paiements de cette compétition.');
    } finally {
      setLoadingPaymentCheck(false);
    }
  }, []);

  // ── Fetch competitions ──
  const fetchCompetitions = useCallback(async () => {
    setLoadingComps(true);
    const { data, error } = await supabase
      .from('competitions')
      .select('id, name, comp_type, status, date_start, city')
      .eq('comp_type', 'Kyorugi')
      .order('date_start', { ascending: false });
    if (error) addToast({ type: 'error', message: error.message });
    else setCompetitions((data as Competition[]) || []);
    setLoadingComps(false);
  }, []);

  // ── Fetch categories for selected competition ──
  const fetchCategories = useCallback(async (compId: string) => {
    if (!compId) return;
    setLoadingCats(true);
    const { data: cats, error: catsErr } = await supabase
      .from('competition_categories')
      .select('*')
      .eq('competition_id', compId)
      .eq('is_active', true)
      .order('sort_order');
    if (catsErr) { addToast({ type: 'error', message: catsErr.message }); setLoadingCats(false); return; }

    const { data: brackets, error: brErr } = await supabase
      .from('competition_brackets')
      .select('id, category_name, bracket_type, bracket_data, participants_count, is_generated, generated_at, publication_status, published_at, approval_request_id')
      .eq('competition_id', compId);
    if (brErr) addToast({ type: 'error', message: brErr.message });

    const catList = (cats as Category[]) || [];
    const bracketList = (brackets as Array<{
      id: string; category_name: string; bracket_type: string;
      bracket_data: BracketData | null; participants_count: number;
      is_generated: boolean; generated_at: string | null;
      publication_status: string | null; published_at: string | null;
      approval_request_id: string | null;
    }>) || [];

    setCategories(catList);

    const drawsMap: Record<string, CategoryDraw> = {};
    catList.forEach(cat => {
      const existing = bracketList.find(b => b.category_name === cat.name);
      let status: DrawStatus = 'pending';
      if (existing?.publication_status === 'published') status = 'published';
      else if (existing?.publication_status === 'approved') status = 'approved';
      else if (existing?.publication_status === 'submitted') status = 'submitted';
      else if (existing?.is_generated) status = 'generated';

      drawsMap[cat.id] = {
        categoryId: cat.id,
        categoryName: cat.name,
        bracketType: (cat.bracket_type as BracketType) || 'single_elimination',
        status,
        bracketId: existing?.id || null,
        bracketData: existing?.bracket_data || null,
        participantsCount: existing?.participants_count || cat.current_participants || 0,
        generatedAt: existing?.generated_at || null,
        approvalRequestId: existing?.approval_request_id || null,
        publicationStatus: existing?.publication_status || null,
        publishedAt: existing?.published_at || null,
      };
    });
    setCategoryDraws(drawsMap);
    setLoadingCats(false);
  }, []);

  useEffect(() => { fetchCompetitions(); }, [fetchCompetitions]);
  useEffect(() => {
    if (selectedCompId) {
      fetchCategories(selectedCompId);
      fetchPendingPayments(selectedCompId);
      const comp = competitions.find(c => c.id === selectedCompId) || null;
      setSelectedComp(comp);
    }
  }, [selectedCompId, fetchCategories, fetchPendingPayments, competitions]);

  // ── Generate draw for one category ──
  const generateDraw = useCallback(async (catId: string, bracketType?: BracketType) => {
    if (pendingPaymentsError) {
      addToast({ type: 'error', message: pendingPaymentsError });
      return;
    }
    if (pendingPaymentsCount > 0) {
      addToast({ type: 'error', message: `Impossible de générer : ${pendingPaymentsCount} inscription(s) en attente de validation de paiement.` });
      return;
    }
    const cat = categories.find(c => c.id === catId);
    if (!cat) return;
    const draw = categoryDraws[catId];
    const type = bracketType || draw?.bracketType || 'single_elimination';
    const count = Math.max(cat.current_participants || 4, 4);
    const participants = generateParticipants(count);
    const bracketData = generateBracketData(participants, type);

    setGeneratingCat(catId);
    try {
      if (draw?.bracketId) {
        const { error } = await supabase
          .from('competition_brackets')
          .update({
            bracket_type: type,
            bracket_data: bracketData,
            participants_count: count,
            is_generated: true,
            generated_at: new Date().toISOString(),
            generated_by: user?.id || null,
            publication_status: 'draft',
            published_at: null,
            approval_request_id: null,
          })
          .eq('id', draw.bracketId);
        if (error) throw error;
      } else {
        const { error } = await supabase
          .from('competition_brackets')
          .insert({
            competition_id: selectedCompId,
            category_name: cat.name,
            bracket_type: type,
            bracket_data: bracketData,
            participants_count: count,
            is_generated: true,
            generated_at: new Date().toISOString(),
            generated_by: user?.id || null,
            notes: `Tirage automatique — ${cat.name}`,
            publication_status: 'draft',
          });
        if (error) throw error;
      }
      setCategoryDraws(prev => ({
        ...prev,
        [catId]: {
          ...prev[catId],
          bracketType: type,
          status: 'generated',
          bracketData,
          participantsCount: count,
          generatedAt: new Date().toISOString(),
          approvalRequestId: null,
          publicationStatus: 'draft',
          publishedAt: null,
        },
      }));
      addToast({ type: 'success', message: `Tableau généré — ${cat.name}` });
    } catch (err: unknown) {
      addToast({ type: 'error', message: err instanceof Error ? err.message : 'Erreur lors de la génération' });
    } finally {
      setGeneratingCat(null);
    }
  }, [categories, categoryDraws, selectedCompId, user?.id, pendingPaymentsCount, pendingPaymentsError, addToast]);

  // ── Generate all draws ──
  const generateAllDraws = useCallback(async () => {
    if (pendingPaymentsError) {
      addToast({ type: 'error', message: pendingPaymentsError });
      return;
    }
    if (pendingPaymentsCount > 0) {
      addToast({ type: 'error', message: `Impossible de générer : ${pendingPaymentsCount} inscription(s) en attente de validation de paiement.` });
      return;
    }
    setGeneratingAll(true);
    for (const cat of categories) {
      await generateDraw(cat.id);
    }
    setGeneratingAll(false);
    addToast({ type: 'success', message: `Tous les tableaux ont été générés (${categories.length} catégories)` });
  }, [categories, generateDraw, pendingPaymentsCount, pendingPaymentsError, addToast]);

  // ── Reset draw ──
  const resetDraw = useCallback(async (catId: string) => {
    const draw = categoryDraws[catId];
    if (!draw?.bracketId) return;
    const { error } = await supabase
      .from('competition_brackets')
      .update({ is_generated: false, bracket_data: null, generated_at: null, publication_status: 'draft', published_at: null, approval_request_id: null })
      .eq('id', draw.bracketId);
    if (error) { addToast({ type: 'error', message: error.message }); return; }
    setCategoryDraws(prev => ({
      ...prev,
      [catId]: { ...prev[catId], status: 'pending', bracketData: null, generatedAt: null, approvalRequestId: null, publicationStatus: 'draft', publishedAt: null },
    }));
    addToast({ type: 'success', message: 'Tirage réinitialisé' });
  }, [categoryDraws]);

  // ── Submit bracket for validation ──────────────────────────────────────────
  const submitForValidation = useCallback(async (catId: string) => {
    const draw = categoryDraws[catId];
    if (!draw?.bracketId || draw.status !== 'generated') return;
    const cat = categories.find(c => c.id === catId);
    if (!cat) return;

    setSubmittingCat(catId);
    try {
      // Create bracket_approval_request
      const { data: reqData, error: reqErr } = await supabase
        .from('bracket_approval_requests')
        .insert({
          competition_id: selectedCompId || null,
          competition_name: selectedComp?.name ?? 'Compétition',
          discipline: 'kyorugi',
          category: cat.name,
          submitted_by: user?.id || null,
          submitted_by_name: 'Staff fédéral',
          approval_status: 'pending',
          total_matches: draw.bracketData?.rounds?.reduce((acc, r) => acc + r.matches.length, 0) ?? 0,
          completed_matches: 0,
          bracket_data: draw.bracketData ?? {},
          bracket_id: draw.bracketId,
        })
        .select('id')
        .single();

      if (reqErr) throw reqErr;

      // Update bracket publication_status to 'submitted'
      const { error: updErr } = await supabase
        .from('competition_brackets')
        .update({
          publication_status: 'submitted',
          approval_request_id: reqData.id,
        })
        .eq('id', draw.bracketId);

      if (updErr) throw updErr;

      setCategoryDraws(prev => ({
        ...prev,
        [catId]: {
          ...prev[catId],
          status: 'submitted',
          publicationStatus: 'submitted',
          approvalRequestId: reqData.id,
        },
      }));
      addToast({ type: 'success', message: `Tableau soumis pour validation — ${cat.name}` });
    } catch (err: unknown) {
      addToast({ type: 'error', message: err instanceof Error ? err.message : 'Erreur lors de la soumission' });
    } finally {
      setSubmittingCat(null);
    }
  }, [categoryDraws, categories, selectedCompId, selectedComp, user?.id]);

  // ── Approve and publish bracket ────────────────────────────────────────────
  const approveAndPublish = useCallback(async (catId: string) => {
    const draw = categoryDraws[catId];
    if (!draw?.bracketId) return;
    const cat = categories.find(c => c.id === catId);
    if (!cat) return;

    setPublishingCat(catId);
    try {
      const publishedAt = new Date().toISOString();

      // Update bracket to published
      const { error: bracketErr } = await supabase
        .from('competition_brackets')
        .update({
          publication_status: 'published',
          published_at: publishedAt,
          published_by: user?.id || null,
        })
        .eq('id', draw.bracketId);
      if (bracketErr) throw bracketErr;

      // Update approval request if exists
      if (draw.approvalRequestId) {
        await supabase
          .from('bracket_approval_requests')
          .update({
            approval_status: 'approved',
            reviewed_by: user?.id || null,
            reviewed_at: publishedAt,
            published_at: publishedAt,
          })
          .eq('id', draw.approvalRequestId);
      }

      setCategoryDraws(prev => ({
        ...prev,
        [catId]: {
          ...prev[catId],
          status: 'published',
          publicationStatus: 'published',
          publishedAt,
        },
      }));
      addToast({ type: 'success', message: `Tableau approuvé et publié — ${cat.name}` });
    } catch (err: unknown) {
      addToast({ type: 'error', message: err instanceof Error ? err.message : 'Erreur lors de la publication' });
    } finally {
      setPublishingCat(null);
    }
  }, [categoryDraws, categories, user?.id]);

  // ── Filtered categories ──
  const filteredCategories = categories.filter(cat => {
    const matchSearch = cat.name.toLowerCase().includes(searchCat.toLowerCase()) ||
      cat.age_group.toLowerCase().includes(searchCat.toLowerCase());
    const matchGender = filterGender === 'all' || cat.gender === filterGender;
    return matchSearch && matchGender;
  });

  const generatedCount = Object.values(categoryDraws).filter(d => d.status !== 'pending').length;
  const publishedCount = Object.values(categoryDraws).filter(d => d.status === 'published').length;
  const submittedCount = Object.values(categoryDraws).filter(d => d.status === 'submitted').length;
  const pendingCount = categories.length - generatedCount;

  if (guardLoading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-red-600" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <CompetitionWorkflowBanner
        currentStep="draws"
        completedSteps={['enrollment', 'validation']}
        showNextStep={publishedCount > 0}
        nextStepHref="/tatami-scheduling"
        nextStepLabel="Étape suivante : Planification Tatamis"
      />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      {/* ── Header ── */}
      <div className="bg-white border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-red-600 flex items-center justify-center shadow-sm">
                <Shuffle className="w-5 h-5 text-white" />
              </div>
              <div>
                <h1 className="text-xl font-bold text-slate-900 tracking-tight">Tirages au Sort</h1>
                <p className="text-sm text-slate-500">Génération · Validation · Publication des tableaux Kyorugi</p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Link href="/bracket-generator" className="inline-flex items-center gap-1.5 px-3 py-2 text-sm font-medium text-slate-600 bg-slate-100 rounded-lg hover:bg-slate-200 transition-colors">
                <GitBranch className="w-4 h-4" />
                Générateur avancé
              </Link>
              <Link href="/bracket-approval-gate" className="inline-flex items-center gap-1.5 px-3 py-2 text-sm font-medium text-slate-600 bg-slate-100 rounded-lg hover:bg-slate-200 transition-colors">
                <Shield className="w-4 h-4" />
                Validation
              </Link>
              <Link href="/live-bracket-management" className="inline-flex items-center gap-1.5 px-3 py-2 text-sm font-medium text-slate-600 bg-slate-100 rounded-lg hover:bg-slate-200 transition-colors">
                <Eye className="w-4 h-4" />
                Gestion live
              </Link>
              {publishedCount > 0 && (
                <Link
                  href="/tatami-scheduling"
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-emerald-600 rounded-lg hover:bg-emerald-700 transition-colors shadow-sm"
                >
                  <Send className="w-4 h-4" />
                  Planifier les tatamis →
                </Link>
              )}
            </div>
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">

        {/* ── Competition Selector ── */}
        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm">
          <label className="block text-sm font-semibold text-slate-700 mb-2">
            <Trophy className="w-4 h-4 inline mr-1.5 text-red-600" />
            Sélectionner une compétition Kyorugi
          </label>
          {loadingComps ? (
            <div className="flex items-center gap-2 text-slate-500 text-sm py-2">
              <Loader2 className="w-4 h-4 animate-spin" /> Chargement des compétitions…
            </div>
          ) : competitions.length === 0 ? (
            <div className="flex items-center gap-2 text-amber-600 text-sm py-2 bg-amber-50 rounded-lg px-3">
              <AlertTriangle className="w-4 h-4" />
              Aucune compétition Kyorugi trouvée. Créez-en une sur{' '}
              <Link href="/staff-competition-scheduler" className="underline font-medium">Planificateur</Link>.
            </div>
          ) : (
            <select
              value={selectedCompId}
              onChange={e => { setSelectedCompId(e.target.value); setExpandedCat(null); setActiveBracketCat(null); }}
              className="w-full border border-slate-200 rounded-lg px-3 py-2.5 text-sm text-slate-800 bg-white focus:outline-none focus:ring-2 focus:ring-red-500 focus:border-transparent"
            >
              <option value="">— Choisir une compétition —</option>
              {competitions.map(c => (
                <option key={c.id} value={c.id}>
                  {c.name} {c.city ? `— ${c.city}` : ''} {c.date_start ? `(${new Date(c.date_start).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' })})` : ''}
                </option>
              ))}
            </select>
          )}
        </div>

        {/* ── Workflow guard: block if enrollment/validation not done ── */}
        {selectedCompId && workflowGuard.loading && (
          <div className="flex items-center justify-center py-12">
            <Loader2 className="w-6 h-6 animate-spin text-slate-400" />
          </div>
        )}

        {selectedCompId && !workflowGuard.loading && !workflowGuard.isUnlocked && (
          <WorkflowBlockedBanner
            missingSteps={workflowGuard.missingSteps}
            missingStepLabels={workflowGuard.missingStepLabels}
            onRefresh={workflowGuard.refresh}
            refreshing={workflowGuard.loading}
          />
        )}

        {/* ── Main content: only shown when workflow is unlocked ── */}
        {(!selectedCompId || workflowGuard.isUnlocked) && (
          <>
            {/* ── Payment validation blocker banner ── */}
            {selectedCompId && (loadingPaymentCheck ? (
              <div className="flex items-center gap-2 text-slate-500 text-sm bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
                <Loader2 className="w-4 h-4 animate-spin" />
                Vérification des paiements en attente…
              </div>
            ) : pendingPaymentsError ? (
              <div className="flex items-center justify-between gap-4 text-rose-700 text-sm bg-rose-50 rounded-xl border border-rose-300 p-4 shadow-sm">
                <span>{pendingPaymentsError} La génération des tirages reste bloquée tant que la vérification n’a pas abouti.</span>
                <button
                  onClick={() => fetchPendingPayments(selectedCompId)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-rose-700 bg-rose-100 hover:bg-rose-200 rounded-lg border border-rose-300 transition-colors"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Réessayer
                </button>
              </div>
            ) : pendingPaymentsCount > 0 ? (
              <div className="bg-amber-50 border border-amber-300 rounded-xl p-4 shadow-sm">
                <div className="flex items-start gap-3">
                  <div className="w-9 h-9 rounded-lg bg-amber-100 flex items-center justify-center flex-shrink-0">
                    <CreditCard className="w-5 h-5 text-amber-600" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="text-sm font-bold text-amber-800">Génération de brackets bloquée</h3>
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-amber-200 text-amber-800 border border-amber-300">
                        <XCircle className="w-3 h-3" />
                        {pendingPaymentsCount} paiement{pendingPaymentsCount > 1 ? 's' : ''} en attente
                      </span>
                    </div>
                    <p className="text-xs text-amber-700 mt-1">
                      {pendingPaymentsCount} inscription{pendingPaymentsCount > 1 ? 's ont' : ' a'} un paiement en attente de validation. Tous les paiements doivent être validés avant de pouvoir générer les tableaux.
                    </p>
                    <div className="flex items-center gap-3 mt-3 flex-wrap">
                      <Link
                        href="/staff-competition-payment-review"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-amber-600 hover:bg-amber-700 rounded-lg transition-colors"
                      >
                        <CreditCard className="w-3.5 h-3.5" />
                        Valider les paiements
                      </Link>
                      <button
                        onClick={() => fetchPendingPayments(selectedCompId)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-amber-700 bg-amber-100 hover:bg-amber-200 rounded-lg border border-amber-300 transition-colors"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        Actualiser
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <div className="flex items-center gap-2 text-emerald-700 text-xs bg-emerald-50 border border-emerald-200 rounded-xl px-4 py-2.5 shadow-sm">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 flex-shrink-0" />
                Tous les paiements sont validés — génération des brackets autorisée.
              </div>
            ))}

            {/* Stats + Actions */}
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
              <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
                <div className="text-2xl font-bold text-slate-900">{categories.length}</div>
                <div className="text-xs text-slate-500 mt-0.5">Catégories</div>
              </div>
              <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
                <div className="text-2xl font-bold text-emerald-600">{generatedCount}</div>
                <div className="text-xs text-slate-500 mt-0.5">Générés</div>
              </div>
              <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
                <div className="text-2xl font-bold text-blue-600">{submittedCount}</div>
                <div className="text-xs text-slate-500 mt-0.5">En validation</div>
              </div>
              <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
                <div className="text-2xl font-bold text-green-600">{publishedCount}</div>
                <div className="text-xs text-slate-500 mt-0.5">Publiés</div>
              </div>
              <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm flex items-center justify-center">
                <button
                  onClick={generateAllDraws}
                  disabled={generatingAll || loadingCats || categories.length === 0 || loadingPaymentCheck || !!pendingPaymentsError || pendingPaymentsCount > 0}
                  title={pendingPaymentsError ?? (pendingPaymentsCount > 0 ? `${pendingPaymentsCount} paiement(s) en attente de validation` : undefined)}
                  className="w-full flex items-center justify-center gap-2 px-3 py-2 bg-red-600 hover:bg-red-700 disabled:bg-slate-300 disabled:cursor-not-allowed text-white text-sm font-semibold rounded-lg transition-colors"
                >
                  {generatingAll ? <Loader2 className="w-4 h-4 animate-spin" /> : <Shuffle className="w-4 h-4" />}
                  {generatingAll ? 'Génération…' : 'Tout générer'}
                </button>
              </div>
            </div>

            {/* Filters */}
            <div className="flex flex-col sm:flex-row gap-3">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                <input
                  type="text"
                  placeholder="Rechercher une catégorie…"
                  value={searchCat}
                  onChange={e => setSearchCat(e.target.value)}
                  className="w-full pl-9 pr-3 py-2.5 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-red-500"
                />
              </div>
              <div className="flex items-center gap-2">
                <Filter className="w-4 h-4 text-slate-400" />
                {['all', 'H', 'F', 'Mixte'].map(g => (
                  <button
                    key={g}
                    onClick={() => setFilterGender(g)}
                    className={`px-3 py-2 text-xs font-medium rounded-lg border transition-colors ${
                      filterGender === g
                        ? 'bg-red-600 text-white border-red-600' :'bg-white text-slate-600 border-slate-200 hover:border-red-300'
                    }`}
                  >
                    {g === 'all' ? 'Tous' : GENDER_LABELS[g]}
                  </button>
                ))}
              </div>
            </div>

            {/* Category List */}
            {loadingCats ? (
              <div className="flex items-center justify-center py-16 text-slate-500">
                <Loader2 className="w-6 h-6 animate-spin mr-2" /> Chargement des catégories…
              </div>
            ) : filteredCategories.length === 0 ? (
              <div className="bg-white rounded-xl border border-slate-200 p-10 text-center">
                <Users className="w-10 h-10 text-slate-300 mx-auto mb-3" />
                <p className="text-slate-500 text-sm">Aucune catégorie trouvée pour cette compétition.</p>
                <Link href="/age-weight-categories" className="mt-3 inline-flex items-center gap-1 text-sm text-red-600 hover:underline">
                  Gérer les catégories <ChevronRight className="w-3 h-3" />
                </Link>
              </div>
            ) : (
              <div className="space-y-3">
                {filteredCategories.map(cat => {
                  const draw = categoryDraws[cat.id];
                  const isExpanded = expandedCat === cat.id;
                  const isGenerating = generatingCat === cat.id;
                  const isSubmitting = submittingCat === cat.id;
                  const isPublishing = publishingCat === cat.id;
                  const bracketCfg = BRACKET_TYPE_CONFIG[draw?.bracketType || 'single_elimination'];
                  const statusCfg = DRAW_STATUS_CONFIG[draw?.status || 'pending'];

                  return (
                    <div key={cat.id} className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
                      {/* Category Header */}
                      <div className="flex items-center gap-3 p-4">
                        {/* Status dot */}
                        <div className={`w-2.5 h-2.5 rounded-full flex-shrink-0 ${statusCfg.dot}`} />

                        {/* Category info */}
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-semibold text-slate-900 text-sm">{cat.name}</span>
                            <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium border ${bracketCfg.color} ${bracketCfg.bg} ${bracketCfg.border}`}>
                              <GitBranch className="w-3 h-3" />
                              {bracketCfg.label}
                            </span>
                            <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium border ${statusCfg.color} ${statusCfg.bg} ${statusCfg.border}`}>
                              {draw?.status === 'published' ? <Globe className="w-3 h-3" /> :
                               draw?.status === 'submitted' ? <Send className="w-3 h-3" /> :
                               draw?.status === 'approved' ? <CheckCircle2 className="w-3 h-3" /> :
                               draw?.status === 'generated' ? <CheckCircle2 className="w-3 h-3" /> :
                               <Clock className="w-3 h-3" />}
                              {statusCfg.label}
                            </span>
                          </div>
                          <div className="flex items-center gap-3 mt-1 text-xs text-slate-500">
                            <span className="flex items-center gap-1">
                              <Shield className="w-3 h-3" />
                              {GENDER_LABELS[cat.gender] || cat.gender}
                            </span>
                            <span className="flex items-center gap-1">
                              <Hash className="w-3 h-3" />
                              {cat.age_group}
                            </span>
                            <span className="flex items-center gap-1">
                              <Zap className="w-3 h-3" />
                              {cat.weight_label || 'Poids libre'}
                            </span>
                            <span className="flex items-center gap-1">
                              <Users className="w-3 h-3" />
                              {draw?.participantsCount || cat.current_participants || 0} / {cat.max_participants} participants
                            </span>
                            {draw?.generatedAt && (
                              <span className="flex items-center gap-1">
                                <Clock className="w-3 h-3" />
                                {new Date(draw.generatedAt).toLocaleString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}
                              </span>
                            )}
                            {draw?.publishedAt && (
                              <span className="flex items-center gap-1 text-green-600">
                                <Globe className="w-3 h-3" />
                                Publié {new Date(draw.publishedAt).toLocaleString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}
                              </span>
                            )}
                          </div>
                        </div>

                        {/* Actions */}
                        <div className="flex items-center gap-2 flex-shrink-0 flex-wrap justify-end">
                          {/* View */}
                          {draw?.status !== 'pending' && (
                            <button
                              onClick={() => { setActiveBracketCat(cat.id); setViewMode('bracket'); setExpandedCat(cat.id); }}
                              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 transition-colors"
                            >
                              <Eye className="w-3.5 h-3.5" /> Voir
                            </button>
                          )}

                          {/* Reset (only if not published) */}
                          {draw?.status === 'generated' && (
                            <button
                              onClick={() => resetDraw(cat.id)}
                              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-600 bg-slate-100 border border-slate-200 rounded-lg hover:bg-slate-200 transition-colors"
                            >
                              <RotateCcw className="w-3.5 h-3.5" /> Réinitialiser
                            </button>
                          )}

                          {/* Submit for validation */}
                          {draw?.status === 'generated' && (
                            <button
                              onClick={() => submitForValidation(cat.id)}
                              disabled={isSubmitting}
                              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 rounded-lg transition-colors"
                            >
                              {isSubmitting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                              Soumettre
                            </button>
                          )}

                          {/* Approve & Publish */}
                          {(draw?.status === 'submitted' || draw?.status === 'approved') && (
                            <button
                              onClick={() => approveAndPublish(cat.id)}
                              disabled={isPublishing}
                              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-green-600 hover:bg-green-700 disabled:bg-slate-300 rounded-lg transition-colors"
                            >
                              {isPublishing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Globe className="w-3.5 h-3.5" />}
                              Approuver & Publier
                            </button>
                          )}

                          {/* Published badge */}
                          {draw?.status === 'published' && (
                            <span className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-green-700 bg-green-50 border border-green-200 rounded-lg">
                              <Globe className="w-3.5 h-3.5" /> Publié
                            </span>
                          )}

                          {/* Generate / Regenerate */}
                          {draw?.status !== 'published' && (
                            <button
                              onClick={() => generateDraw(cat.id)}
                              disabled={isGenerating || loadingPaymentCheck || !!pendingPaymentsError || pendingPaymentsCount > 0}
                              title={pendingPaymentsError ?? (pendingPaymentsCount > 0 ? `${pendingPaymentsCount} paiement(s) en attente de validation` : undefined)}
                              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 disabled:bg-slate-300 disabled:cursor-not-allowed rounded-lg transition-colors"
                            >
                              {isGenerating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : pendingPaymentsCount > 0 ? <XCircle className="w-3.5 h-3.5" /> : <Shuffle className="w-3.5 h-3.5" />}
                              {draw?.status !== 'pending' ? 'Regénérer' : 'Tirer au sort'}
                            </button>
                          )}

                          <button
                            onClick={() => setExpandedCat(isExpanded ? null : cat.id)}
                            className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100 transition-colors"
                          >
                            {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                          </button>
                        </div>
                      </div>

                      {/* Expanded: Bracket Type Selector + Bracket View */}
                      {isExpanded && (
                        <div className="border-t border-slate-100 p-4 bg-slate-50 space-y-4">
                          {/* Workflow steps */}
                          <div className="flex items-center gap-2 text-xs">
                            {(['pending', 'generated', 'submitted', 'approved', 'published'] as DrawStatus[]).map((step, idx) => {
                              const stepCfg = DRAW_STATUS_CONFIG[step];
                              const currentIdx = ['pending', 'generated', 'submitted', 'approved', 'published'].indexOf(draw?.status || 'pending');
                              const stepIdx = idx;
                              const isDone = stepIdx <= currentIdx;
                              return (
                                <React.Fragment key={step}>
                                  <div className={`flex items-center gap-1 px-2 py-1 rounded-full border text-xs font-medium transition-all ${
                                    isDone ? `${stepCfg.bg} ${stepCfg.color} ${stepCfg.border}` : 'bg-slate-100 text-slate-400 border-slate-200'
                                  }`}>
                                    {isDone ? <CheckCircle2 className="w-3 h-3" /> : <Circle className="w-3 h-3" />}
                                    {stepCfg.label}
                                  </div>
                                  {idx < 4 && <ChevronRight className="w-3 h-3 text-slate-300 flex-shrink-0" />}
                                </React.Fragment>
                              );
                            })}
                          </div>

                          {/* Bracket type selector (only if not published) */}
                          {draw?.status !== 'published' && (
                            <div>
                              <p className="text-xs font-semibold text-slate-600 mb-2">Format du tableau</p>
                              <div className="flex flex-wrap gap-2">
                                {(Object.keys(BRACKET_TYPE_CONFIG) as BracketType[]).map(bt => {
                                  const cfg = BRACKET_TYPE_CONFIG[bt];
                                  const isActive = (draw?.bracketType || 'single_elimination') === bt;
                                  return (
                                    <button
                                      key={bt}
                                      onClick={() => {
                                        setCategoryDraws(prev => ({
                                          ...prev,
                                          [cat.id]: { ...prev[cat.id], bracketType: bt },
                                        }));
                                      }}
                                      className={`flex flex-col items-start px-3 py-2 rounded-lg border text-xs transition-colors ${
                                        isActive
                                          ? `${cfg.bg} ${cfg.border} ${cfg.color} font-semibold`
                                          : 'bg-white border-slate-200 text-slate-600 hover:border-slate-300'
                                      }`}
                                    >
                                      <span className="font-medium">{cfg.label}</span>
                                      <span className="text-slate-400 font-normal">{cfg.desc}</span>
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          )}

                          {/* Bracket visualization */}
                          {draw?.bracketData && (activeBracketCat === cat.id || isExpanded) && (
                            <BracketView bracketData={draw.bracketData} bracketType={draw.bracketType} categoryName={cat.name} />
                          )}

                          {!draw?.bracketData && (
                            <div className="text-center py-6 text-slate-400 text-sm">
                              <Shuffle className="w-8 h-8 mx-auto mb-2 opacity-40" />
                              Aucun tirage effectué. Cliquez sur « Tirer au sort » pour générer le tableau.
                            </div>
                          )}

                          {/* Approval request link */}
                          {draw?.approvalRequestId && (
                            <div className="flex items-center gap-2 text-xs text-blue-600 bg-blue-50 rounded-lg px-3 py-2 border border-blue-200">
                              <Shield className="w-3.5 h-3.5 flex-shrink-0" />
                              <span>Demande de validation créée</span>
                              <Link href="/bracket-approval-gate" className="ml-auto font-semibold hover:underline flex items-center gap-1">
                                Voir dans Validation <ChevronRight className="w-3 h-3" />
                              </Link>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

// ─── Bracket View Component ───────────────────────────────────────────────────

function BracketView({ bracketData, bracketType, categoryName }: {
  bracketData: BracketData;
  bracketType: BracketType;
  categoryName: string;
}) {
  if (bracketType === 'pool_play' && bracketData.pools) {
    return (
      <div className="space-y-4">
        <p className="text-xs font-semibold text-slate-600">Répartition en poules — {categoryName}</p>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {bracketData.pools.map(pool => (
            <div key={pool.pool_name} className="bg-white rounded-lg border border-emerald-200 overflow-hidden">
              <div className="bg-emerald-600 px-3 py-2">
                <span className="text-white text-xs font-bold">{pool.pool_name}</span>
                <span className="text-emerald-200 text-xs ml-2">({pool.participants.length} athlètes)</span>
              </div>
              <div className="p-3 space-y-1.5">
                {pool.participants.map((p, i) => (
                  <div key={i} className="flex items-center gap-2 text-xs">
                    <span className="w-5 h-5 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center font-bold text-xs flex-shrink-0">{i + 1}</span>
                    <span className="text-slate-700 font-medium">{p}</span>
                  </div>
                ))}
              </div>
              <div className="border-t border-slate-100 p-3">
                <p className="text-xs font-semibold text-slate-500 mb-2">Matchs ({pool.matches.length})</p>
                {pool.matches.map(m => (
                  <div key={m.match_id} className="flex items-center gap-1.5 text-xs py-1 border-b border-slate-50 last:border-0">
                    <span className="px-1.5 py-0.5 bg-red-100 text-red-700 rounded font-medium truncate max-w-[80px]">{m.red}</span>
                    <span className="text-slate-400 font-bold text-xs">vs</span>
                    <span className="px-1.5 py-0.5 bg-blue-100 text-blue-700 rounded font-medium truncate max-w-[80px]">{m.blue}</span>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (bracketType === 'round_robin' && bracketData.rounds[0]) {
    const round = bracketData.rounds[0];
    return (
      <div className="space-y-3">
        <p className="text-xs font-semibold text-slate-600">Round Robin — {bracketData.participants.length} participants — {round.matches.length} matchs</p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {round.matches.map(m => (
            <MatchCard key={m.match_id} match={m} />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2 text-xs text-slate-500">
        <Users className="w-3.5 h-3.5" />
        <span>{bracketData.participants.length} participants</span>
        <span>·</span>
        <span>{bracketData.rounds.length} tours</span>
      </div>
      <div className="overflow-x-auto">
        <div className="flex gap-4 min-w-max pb-2">
          {bracketData.rounds.map(round => (
            <div key={round.round_number} className="flex flex-col gap-2" style={{ minWidth: '180px' }}>
              <div className="text-center">
                <span className="text-xs font-bold text-slate-700 bg-slate-100 px-3 py-1 rounded-full">{round.round_name}</span>
              </div>
              <div className="flex flex-col gap-3 mt-1">
                {round.matches.map(m => (
                  <MatchCard key={m.match_id} match={m} compact />
                ))}
              </div>
            </div>
          ))}
          <div className="flex flex-col items-center justify-center" style={{ minWidth: '80px' }}>
            <Award className="w-8 h-8 text-amber-400 mb-1" />
            <span className="text-xs font-bold text-amber-600">Vainqueur</span>
          </div>
        </div>
      </div>
    </div>
  );
}

function MatchCard({ match, compact = false }: { match: BracketMatch; compact?: boolean }) {
  return (
    <div className={`bg-white rounded-lg border border-slate-200 overflow-hidden shadow-sm ${compact ? 'text-xs' : 'text-sm'}`}>
      <div className={`flex items-center gap-2 px-2.5 py-1.5 border-b border-slate-100 ${match.winner === 'red' ? 'bg-red-50' : ''}`}>
        <Circle className={`w-2.5 h-2.5 flex-shrink-0 ${match.winner === 'red' ? 'text-red-500 fill-red-500' : 'text-red-300'}`} />
        <span className={`font-medium truncate ${match.winner === 'red' ? 'text-red-700' : 'text-slate-700'} ${match.red === 'TBD' ? 'text-slate-400 italic' : ''}`}>
          {match.red === 'TBD' ? 'À déterminer' : match.red}
        </span>
        {match.winner === 'red' && <CheckCircle2 className="w-3 h-3 text-red-500 ml-auto flex-shrink-0" />}
      </div>
      <div className={`flex items-center gap-2 px-2.5 py-1.5 ${match.winner === 'blue' ? 'bg-blue-50' : ''}`}>
        <Circle className={`w-2.5 h-2.5 flex-shrink-0 ${match.winner === 'blue' ? 'text-blue-500 fill-blue-500' : 'text-blue-300'}`} />
        <span className={`font-medium truncate ${match.winner === 'blue' ? 'text-blue-700' : 'text-slate-700'} ${match.blue === 'TBD' ? 'text-slate-400 italic' : ''}`}>
          {match.blue === 'TBD' ? 'À déterminer' : match.blue}
        </span>
        {match.winner === 'blue' && <CheckCircle2 className="w-3 h-3 text-blue-500 ml-auto flex-shrink-0" />}
      </div>
    </div>
  );
}
