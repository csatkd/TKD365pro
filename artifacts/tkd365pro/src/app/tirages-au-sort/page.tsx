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
import { resolveBracketProgression, type MatchOutcomeRecord } from '@workspace/api-zod';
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
  red_id?: string;
  blue_id?: string;
  red_from_match_id?: string;
  blue_from_match_id?: string;
  red_from_outcome?: 'winner' | 'loser';
  blue_from_outcome?: 'winner' | 'loser';
  bracket_side?: 'winners' | 'losers' | 'grand_final';
  conditional_on_match_id?: string;
  conditional_winner_side?: 'red' | 'blue';
  progression_status?: 'pending' | 'active' | 'not_required';
  winner?: string;
}

interface Round {
  round_number: number;
  round_name: string;
  bracket_side?: 'winners' | 'losers' | 'grand_final';
  matches: BracketMatch[];
}

interface BracketData {
  rounds: Round[];
  participants: Participant[];
  pools?: Pool[];
  bracket_type?: BracketType;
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
  hasResults: boolean;
}

// ─── Config ───────────────────────────────────────────────────────────────────

const BRACKET_TYPE_CONFIG: Record<BracketType, { label: string; color: string; bg: string; border: string; desc: string; supported: boolean }> = {
  single_elimination: { label: 'Élimination directe', color: 'text-red-700', bg: 'bg-red-50', border: 'border-red-200', desc: 'Un seul match perdu = éliminé', supported: true },
  double_elimination: { label: 'Double élimination', color: 'text-purple-700', bg: 'bg-purple-50', border: 'border-purple-200', desc: 'Tableaux gagnants et perdants, avec finale de remise conditionnelle', supported: true },
  repechage:          { label: 'Repêchage',           color: 'text-amber-700', bg: 'bg-amber-50', border: 'border-amber-200', desc: 'Perdants des demi-finales repêchés', supported: false },
  round_robin:        { label: 'Round Robin',         color: 'text-blue-700', bg: 'bg-blue-50', border: 'border-blue-200', desc: 'Chaque participant affronte tous les autres', supported: true },
  pool_play:          { label: 'Poules',              color: 'text-emerald-700', bg: 'bg-emerald-50', border: 'border-emerald-200', desc: 'Phase de poules puis élimination', supported: false },
};

const DRAW_STATUS_CONFIG: Record<DrawStatus, { label: string; color: string; bg: string; border: string; dot: string }> = {
  pending:   { label: 'En attente',   color: 'text-slate-600',   bg: 'bg-slate-50',   border: 'border-slate-200',   dot: 'bg-amber-400' },
  generated: { label: 'Généré',       color: 'text-emerald-700', bg: 'bg-emerald-50', border: 'border-emerald-200', dot: 'bg-emerald-500' },
  submitted: { label: 'En validation',color: 'text-blue-700',    bg: 'bg-blue-50',    border: 'border-blue-200',    dot: 'bg-blue-500' },
  approved:  { label: 'Approuvé',     color: 'text-violet-700',  bg: 'bg-violet-50',  border: 'border-violet-200',  dot: 'bg-violet-500' },
  published: { label: 'Publié',       color: 'text-green-700',   bg: 'bg-green-50',   border: 'border-green-200',   dot: 'bg-green-500' },
};

const GENDER_LABELS: Record<string, string> = { H: 'Hommes', F: 'Femmes', Mixte: 'Mixte' };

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
  const [retryingProgression, setRetryingProgression] = useState<string | null>(null);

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
      .select('id, category_name, bracket_type, bracket_data, participants_count, is_generated, generated_at, publication_status, published_at, approval_request_id, red_score, blue_score, winner_side')
      .eq('competition_id', compId);
    if (brErr) addToast({ type: 'error', message: brErr.message });

    const catList = (cats as Category[]) || [];
    const bracketList = (brackets as Array<{
      id: string; category_name: string; bracket_type: string;
      bracket_data: BracketData | null; participants_count: number;
      is_generated: boolean; generated_at: string | null;
      publication_status: string | null; published_at: string | null;
      approval_request_id: string | null;
      red_score: number | null; blue_score: number | null; winner_side: string | null;
    }>) || [];

    const doubleBrackets = bracketList.filter(bracket =>
      bracket.bracket_type === 'double_elimination' &&
      Array.isArray(bracket.bracket_data?.rounds),
    );
    const bracketIds = doubleBrackets.map(bracket => bracket.id);
    const progressionByBracket = new Map<string, Map<string, {
      red: string | null;
      blue: string | null;
      winner?: 'red' | 'blue';
      conditionalStatus?: 'pending' | 'active' | 'not_required';
    }>>();
    if (bracketIds.length) {
      const { data: slots, error: slotsError } = await supabase
        .from('tatami_match_slots')
        .select('id, bracket_id, match_id, red_athlete, blue_athlete, slot_status')
        .eq('competition_id', compId)
        .in('bracket_id', bracketIds);
      if (slotsError) {
        addToast({ type: 'error', message: `Impossible de lire la progression des tableaux : ${slotsError.message}` });
      } else if (slots?.length) {
        const slotIds = slots.map(slot => slot.id);
        const { data: scores, error: scoresError } = await supabase
          .from('match_scores')
          .select('id, winner_side')
          .in('id', slotIds);
        if (scoresError) {
          addToast({ type: 'error', message: `Les résultats en direct ne sont pas disponibles : ${scoresError.message}` });
        } else {
          const winnerBySlot = new Map<string, 'red' | 'blue'>(
            (scores ?? [])
              .filter(score => score.winner_side === 'red' || score.winner_side === 'blue')
              .map(score => [score.id, score.winner_side as 'red' | 'blue']),
          );
          for (const bracket of doubleBrackets) {
            if (!bracket.bracket_data) continue;
            const bracketSlots = slots.filter(slot => slot.bracket_id === bracket.id);
            const outcomes: Record<string, MatchOutcomeRecord> = {};
            const winnerByMatch = new Map<string, 'red' | 'blue'>();
            for (const slot of bracketSlots) {
              if (slot.slot_status !== 'completed') continue;
              const winner = winnerBySlot.get(slot.id);
              if (!winner || !slot.match_id) continue;
              outcomes[slot.match_id] = {
                winner_side: winner,
                red_name: slot.red_athlete,
                blue_name: slot.blue_athlete,
              };
              winnerByMatch.set(slot.match_id, winner);
            }
            const resolved = resolveBracketProgression(bracket.bracket_data, outcomes);
            progressionByBracket.set(bracket.id, new Map(resolved.map(item => [
              item.match.match_id,
              {
                red: item.red?.name ?? null,
                blue: item.blue?.name ?? null,
                winner: winnerByMatch.get(item.match.match_id),
                ...(item.match.conditional_on_match_id ? {
                  conditionalStatus: !item.condition_known
                    ? 'pending'
                    : item.active
                      ? 'active'
                      : 'not_required',
                } : {}),
              },
            ])));
          }
        }
      }
    }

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
        bracketType: (existing?.bracket_type as BracketType) || (cat.bracket_type as BracketType) || 'single_elimination',
        status,
        bracketId: existing?.id || null,
        bracketData: existing?.bracket_data
          ? {
              ...existing.bracket_data,
              rounds: existing.bracket_data.rounds.map(round => ({
                ...round,
                matches: round.matches.map(match => {
                  const resolved = existing.id
                    ? progressionByBracket.get(existing.id)?.get(match.match_id)
                    : undefined;
                  return resolved ? {
                    ...match,
                    red: resolved.red ?? match.red,
                    blue: resolved.blue ?? match.blue,
                    ...(resolved.winner ? { winner: resolved.winner } : {}),
                    ...(resolved.conditionalStatus ? { progression_status: resolved.conditionalStatus } : {}),
                  } : match;
                }),
              })),
            }
          : null,
        participantsCount: existing?.participants_count ?? 0,
        generatedAt: existing?.generated_at || null,
        approvalRequestId: existing?.approval_request_id || null,
        publicationStatus: existing?.publication_status || null,
        publishedAt: existing?.published_at || null,
        hasResults: existing?.red_score != null || existing?.blue_score != null || existing?.winner_side != null,
      };
    });
    setCategoryDraws(drawsMap);
    setLoadingCats(false);
  }, []);

  const retryProgression = useCallback(async (categoryId: string) => {
    const draw = categoryDraws[categoryId];
    if (!selectedCompId || !draw?.bracketId || retryingProgression) return;
    setRetryingProgression(categoryId);
    try {
      const { data: slots, error: slotsError } = await supabase
        .from('tatami_match_slots')
        .select('id, match_id, category_name, round_name, red_athlete, blue_athlete, scheduled_time')
        .eq('competition_id', selectedCompId)
        .eq('bracket_id', draw.bracketId)
        .eq('slot_status', 'completed')
        .order('scheduled_time', { ascending: false });
      if (slotsError) throw slotsError;
      if (!slots?.length) {
        addToast({ type: 'info', message: 'Aucun match terminé à recalculer pour ce tableau.' });
        return;
      }

      const { data: scores, error: scoresError } = await supabase
        .from('match_scores')
        .select('id, winner_side')
        .in('id', slots.map(slot => slot.id));
      if (scoresError) throw scoresError;
      const winners = new Map(
        (scores ?? [])
          .filter(score => score.winner_side === 'red' || score.winner_side === 'blue')
          .map(score => [score.id, score.winner_side as 'red' | 'blue']),
      );
      const latest = slots.find(slot => winners.has(slot.id));
      if (!latest) {
        addToast({ type: 'info', message: 'Aucun résultat validé ne permet de reprendre la progression.' });
        return;
      }

      const response = await fetch('/api/competition/auto-advance-bracket', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          competition_id: selectedCompId,
          bout_id: latest.id,
          winner: winners.get(latest.id),
          red_athlete_name: latest.red_athlete,
          blue_athlete_name: latest.blue_athlete,
          category_name: latest.category_name,
          round_name: latest.round_name,
        }),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok || !result?.success || !result?.advanced) {
        throw new Error(result?.error || result?.message || 'La progression du tableau n’a pas pu être recalculée.');
      }
      addToast({ type: 'success', message: result.message || 'La progression du tableau a été recalculée.' });
      await fetchCategories(selectedCompId);
    } catch (error) {
      addToast({
        type: 'error',
        message: error instanceof Error ? error.message : 'Impossible de recalculer la progression.',
      });
    } finally {
      setRetryingProgression(null);
    }
  }, [addToast, categoryDraws, fetchCategories, retryingProgression, selectedCompId]);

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
  const generateDraw = useCallback(async (catId: string, bracketType?: BracketType): Promise<boolean> => {
    if (pendingPaymentsError) {
      addToast({ type: 'error', message: pendingPaymentsError });
      return false;
    }
    if (pendingPaymentsCount > 0) {
      addToast({ type: 'error', message: `Impossible de générer : ${pendingPaymentsCount} inscription(s) en attente de validation de paiement.` });
      return false;
    }
    const cat = categories.find(c => c.id === catId);
    if (!cat) return false;
    const draw = categoryDraws[catId];
    if (draw && draw.status !== 'pending') {
      addToast({ type: 'error', message: 'Ce tirage existe déjà. Réinitialisez uniquement un brouillon avant d’en créer un nouveau.' });
      return false;
    }
    const type = bracketType || draw?.bracketType || (cat.bracket_type as BracketType) || 'single_elimination';
    if (!BRACKET_TYPE_CONFIG[type]?.supported) {
      addToast({ type: 'error', message: 'Ce format n’est pas encore pris en charge par le générateur officiel.' });
      return false;
    }

    setGeneratingCat(catId);
    try {
      const response = await fetch('/api/competition/auto-seed-brackets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          competition_id: selectedCompId,
          category_id: catId,
          bracket_type: type,
        }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || !result.success) {
        throw new Error(result.error || 'Le serveur n’a pas pu générer ce tableau.');
      }

      const generated = (result.generated ?? []).find((item: { category_id?: string }) => item.category_id === catId);
      const skipped = (result.skipped ?? []).includes(cat.name);
      if (generated) {
        addToast({ type: 'success', message: `Tirage créé à partir des inscriptions approuvées — ${cat.name}` });
        await fetchCategories(selectedCompId);
        return true;
      }
      if (skipped) {
        addToast({ type: 'info', message: 'Le tableau existe déjà ou a commencé; aucun nouveau tirage n’a été appliqué.' });
        await fetchCategories(selectedCompId);
        return false;
      }

      const categoryError = (result.errors ?? []).find((item: { category?: string }) => item.category === cat.name);
      throw new Error(categoryError?.error || 'Aucun tableau n’a été créé pour cette catégorie.');
    } catch (err: unknown) {
      addToast({ type: 'error', message: err instanceof Error ? err.message : 'Erreur lors de la génération' });
      return false;
    } finally {
      setGeneratingCat(null);
    }
  }, [categories, categoryDraws, selectedCompId, pendingPaymentsCount, pendingPaymentsError, fetchCategories, addToast]);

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
    const pendingCategories = categories.filter(cat => categoryDraws[cat.id]?.status === 'pending');
    if (pendingCategories.length === 0) {
      addToast({ type: 'info', message: 'Tous les tableaux ont déjà un tirage; aucun tableau n’a été modifié.' });
      return;
    }
    setGeneratingAll(true);
    let generatedCount = 0;
    let failedCount = 0;
    try {
      for (const cat of pendingCategories) {
        if (await generateDraw(cat.id)) generatedCount += 1;
        else failedCount += 1;
      }
    } finally {
      setGeneratingAll(false);
    }
    addToast({
      type: failedCount > 0 ? 'error' : 'success',
      message: `${generatedCount} tirage(s) créé(s)${failedCount > 0 ? `, ${failedCount} catégorie(s) à vérifier` : ''}.`,
    });
  }, [categories, categoryDraws, generateDraw, pendingPaymentsCount, pendingPaymentsError, addToast]);

  // ── Reset draw ──
  const resetDraw = useCallback(async (catId: string) => {
    const draw = categoryDraws[catId];
    if (!draw?.bracketId || draw.status !== 'generated' || draw.hasResults) {
      addToast({ type: 'error', message: 'Seul un brouillon sans résultat peut être réinitialisé.' });
      return;
    }
    const { data, error } = await supabase
      .from('competition_brackets')
      .update({ is_generated: false, bracket_data: null, generated_at: null, publication_status: 'draft', published_at: null, approval_request_id: null })
      .eq('id', draw.bracketId)
      .eq('publication_status', 'draft')
      .is('red_score', null)
      .is('blue_score', null)
      .is('winner_side', null)
      .is('approval_request_id', null)
      .select('id')
      .maybeSingle();
    if (error) { addToast({ type: 'error', message: error.message }); return; }
    if (!data) {
      addToast({ type: 'error', message: 'Le tableau a changé ou comporte déjà un résultat; il n’a pas été réinitialisé.' });
      await fetchCategories(selectedCompId);
      return;
    }
    setCategoryDraws(prev => ({
      ...prev,
      [catId]: { ...prev[catId], status: 'pending', bracketData: null, generatedAt: null, approvalRequestId: null, publicationStatus: 'draft', publishedAt: null },
    }));
    addToast({ type: 'success', message: 'Tirage réinitialisé' });
  }, [categoryDraws, fetchCategories, selectedCompId, addToast]);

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
                              {draw?.status === 'pending' ? 'À vérifier' : draw?.participantsCount ?? 0} / {cat.max_participants} inscrits approuvés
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
                          {draw?.status !== 'pending' && draw?.bracketType === 'double_elimination' && (
                            <button
                              onClick={() => retryProgression(cat.id)}
                              disabled={retryingProgression !== null}
                              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-purple-700 bg-purple-50 border border-purple-200 rounded-lg hover:bg-purple-100 disabled:opacity-50 transition-colors"
                            >
                              {retryingProgression === cat.id
                                ? <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                : <RotateCcw className="w-3.5 h-3.5" />}
                              Réessayer la progression
                            </button>
                          )}

                          {/* Reset (only if not published) */}
                          {draw?.status === 'generated' && !draw.hasResults && (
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
                          {draw?.status === 'pending' && (
                            <button
                              onClick={() => generateDraw(cat.id)}
                              disabled={isGenerating || loadingPaymentCheck || !!pendingPaymentsError || pendingPaymentsCount > 0}
                              title={pendingPaymentsError ?? (pendingPaymentsCount > 0 ? `${pendingPaymentsCount} paiement(s) en attente de validation` : undefined)}
                              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 disabled:bg-slate-300 disabled:cursor-not-allowed rounded-lg transition-colors"
                            >
                              {isGenerating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : pendingPaymentsCount > 0 ? <XCircle className="w-3.5 h-3.5" /> : <Shuffle className="w-3.5 h-3.5" />}
                              Tirer au sort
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
                              <p className="text-xs text-slate-500 mb-2">
                                Le tirage utilise uniquement les inscriptions approuvées. Les formats désactivés ne sont pas encore générés par le moteur officiel.
                              </p>
                              <div className="flex flex-wrap gap-2">
                                {(Object.keys(BRACKET_TYPE_CONFIG) as BracketType[]).map(bt => {
                                  const cfg = BRACKET_TYPE_CONFIG[bt];
                                  const isActive = (draw?.bracketType || 'single_elimination') === bt;
                                  return (
                                    <button
                                      key={bt}
                                      type="button"
                                      disabled={!cfg.supported}
                                      onClick={() => {
                                        setCategoryDraws(prev => ({
                                          ...prev,
                                          [cat.id]: { ...prev[cat.id], bracketType: bt },
                                        }));
                                      }}
                                      title={!cfg.supported ? 'Format non pris en charge pour le moment' : undefined}
                                      className={`flex flex-col items-start px-3 py-2 rounded-lg border text-xs transition-colors disabled:cursor-not-allowed disabled:opacity-45 ${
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

                          {draw?.hasResults && (
                            <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                              Un résultat existe déjà. La réinitialisation et un nouveau tirage sont bloqués pour préserver le résultat.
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
                <span className={`text-xs font-bold px-3 py-1 rounded-full ${
                  round.bracket_side === 'winners'
                    ? 'text-emerald-800 bg-emerald-100'
                    : round.bracket_side === 'losers'
                      ? 'text-amber-800 bg-amber-100'
                      : round.bracket_side === 'grand_final'
                        ? 'text-purple-800 bg-purple-100'
                        : 'text-slate-700 bg-slate-100'
                }`}>{round.round_name}</span>
              </div>
              {round.matches.some(match => match.conditional_on_match_id) && (() => {
                const reset = round.matches.find(match => match.conditional_on_match_id);
                const status = reset?.progression_status;
                return (
                  <p className={`text-[10px] text-center ${
                    status === 'not_required' ? 'text-slate-500' : 'text-purple-700'
                  }`}>
                    {status === 'not_required'
                      ? 'Finale de remise non requise'
                      : status === 'active'
                        ? 'Finale de remise activée'
                        : 'Jouée seulement si le tableau perdants gagne la grande finale'}
                  </p>
                );
              })()}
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
  const unresolved = (name: string) => /^(?:Vainqueur|Perdant|TBD|À déterminer)\b/i.test(name);
  return (
    <div className={`bg-white rounded-lg border border-slate-200 overflow-hidden shadow-sm ${compact ? 'text-xs' : 'text-sm'}`}>
      <div className={`flex items-center gap-2 px-2.5 py-1.5 border-b border-slate-100 ${match.winner === 'red' ? 'bg-red-50' : ''}`}>
        <Circle className={`w-2.5 h-2.5 flex-shrink-0 ${match.winner === 'red' ? 'text-red-500 fill-red-500' : 'text-red-300'}`} />
        <span className={`font-medium truncate ${match.winner === 'red' ? 'text-red-700' : 'text-slate-700'} ${unresolved(match.red) ? 'text-slate-400 italic' : ''}`}>
          {match.red}
        </span>
        {match.winner === 'red' && <CheckCircle2 className="w-3 h-3 text-red-500 ml-auto flex-shrink-0" />}
      </div>
      <div className={`flex items-center gap-2 px-2.5 py-1.5 ${match.winner === 'blue' ? 'bg-blue-50' : ''}`}>
        <Circle className={`w-2.5 h-2.5 flex-shrink-0 ${match.winner === 'blue' ? 'text-blue-500 fill-blue-500' : 'text-blue-300'}`} />
        <span className={`font-medium truncate ${match.winner === 'blue' ? 'text-blue-700' : 'text-slate-700'} ${unresolved(match.blue) ? 'text-slate-400 italic' : ''}`}>
          {match.blue}
        </span>
        {match.winner === 'blue' && <CheckCircle2 className="w-3 h-3 text-blue-500 ml-auto flex-shrink-0" />}
      </div>
    </div>
  );
}
