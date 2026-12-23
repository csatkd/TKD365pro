'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Loader2, Save, ShieldCheck, Users } from 'lucide-react';
import TopBar from '@/components/TopBar';
import { ToastContainer, useToast } from '@/components/ui/Toast';
import { useRefereeGuard } from '@/hooks/useRefereeGuard';
import { createClient } from '@/lib/supabase/client';
import type { FederationRole } from '@/contexts/AuthContext';

type CompetitionOption = { id: string; name: string };
type RefereeOption = { id: string; full_name: string | null; email: string | null };
type Assignment = { judge_number: number; judge_id: string; tatami_label: string };

const MANAGER_ROLES: FederationRole[] = ['federation', 'ligue'];
const JUDGE_SLOTS = [1, 2, 3, 4, 5];

function emptySlots(): Record<number, string> {
  return Object.fromEntries(JUDGE_SLOTS.map((slot) => [slot, '']));
}

export default function PoomsaeJudgeAssignmentsPage() {
  const supabase = createClient();
  const { isAuthorized, isLoading: guardLoading } = useRefereeGuard(MANAGER_ROLES);
  const { toasts, addToast, removeToast } = useToast();
  const [competitions, setCompetitions] = useState<CompetitionOption[]>([]);
  const [referees, setReferees] = useState<RefereeOption[]>([]);
  const [tatamis, setTatamis] = useState<string[]>([]);
  const [selectedCompetition, setSelectedCompetition] = useState('');
  const [selectedTatami, setSelectedTatami] = useState('');
  const [slots, setSlots] = useState<Record<number, string>>(emptySlots);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!isAuthorized) return;
    let cancelled = false;

    void (async () => {
      const { data, error } = await supabase
        .from('competitions')
        .select('id, name')
        .eq('comp_type', 'Poomsae')
        .order('date_start', { ascending: false })
        .limit(100);
      if (cancelled) return;
      if (error) {
        addToast(error.message || 'Impossible de charger les compétitions Poomsae', 'error');
        return;
      }
      setCompetitions(data || []);
    })();

    return () => { cancelled = true; };
  }, [isAuthorized]);

  useEffect(() => {
    if (!isAuthorized || !selectedCompetition) {
      setTatamis([]);
      setSelectedTatami('');
      setSlots(emptySlots());
      return;
    }
    let cancelled = false;

    void (async () => {
      setLoading(true);
      const [pairingsResult, refereesResult] = await Promise.all([
        supabase
          .from('poomsae_match_pairings')
          .select('tatami')
          .eq('competition_id', selectedCompetition)
          .not('tatami', 'is', null),
        supabase
          .from('user_profiles')
          .select('id, full_name, email')
          .eq('role', 'arbitre')
          .eq('is_active', true)
          .order('full_name'),
      ]);
      if (cancelled) return;
      setLoading(false);

      if (pairingsResult.error) {
        addToast(pairingsResult.error.message || 'Impossible de charger les tatamis', 'error');
        setTatamis([]);
      } else {
        const distinctTatamis = Array.from(new Set(
          (pairingsResult.data || [])
            .map((row: { tatami: string | null }) => row.tatami?.trim())
            .filter((label): label is string => Boolean(label)),
        )).sort((a, b) => a.localeCompare(b, 'fr'));
        setTatamis(distinctTatamis);
        setSelectedTatami((current) => distinctTatamis.includes(current) ? current : distinctTatamis[0] || '');
      }

      if (refereesResult.error) {
        addToast(refereesResult.error.message || 'Impossible de charger les arbitres actifs', 'error');
        setReferees([]);
      } else {
        setReferees(refereesResult.data || []);
      }
    })();

    return () => { cancelled = true; };
  }, [isAuthorized, selectedCompetition]);

  const loadAssignments = useCallback(async () => {
    if (!selectedCompetition || !selectedTatami) {
      setSlots(emptySlots());
      return;
    }
    const { data, error } = await supabase
      .from('poomsae_judge_assignments')
      .select('judge_number, judge_id, tatami_label')
      .eq('competition_id', selectedCompetition)
      .eq('tatami_label', selectedTatami)
      .order('judge_number');
    if (error) {
      addToast(error.message || 'Impossible de charger les affectations', 'error');
      setSlots(emptySlots());
      return;
    }
    const next = emptySlots();
    for (const assignment of (data || []) as Assignment[]) {
      next[assignment.judge_number] = assignment.judge_id;
    }
    setSlots(next);
  }, [selectedCompetition, selectedTatami]);

  useEffect(() => { void loadAssignments(); }, [loadAssignments]);

  const assignedIds = useMemo(
    () => JUDGE_SLOTS.map((slot) => slots[slot]).filter(Boolean),
    [slots],
  );
  const canSave = Boolean(
    selectedCompetition &&
    selectedTatami &&
    JUDGE_SLOTS.every((slot) => slots[slot]) &&
    new Set(assignedIds).size === JUDGE_SLOTS.length,
  );

  const saveAssignments = async () => {
    if (!canSave) {
      addToast('Affectez cinq arbitres actifs différents avant d’enregistrer.', 'error');
      return;
    }
    setSaving(true);
    try {
      const assignments = JUDGE_SLOTS.map((judge_number) => ({
        judge_number,
        judge_id: slots[judge_number],
      }));
      const { error } = await supabase.rpc('save_poomsae_judge_panel', {
        p_competition_id: selectedCompetition,
        p_tatami_label: selectedTatami,
        p_assignments: assignments,
      });
      if (error) throw error;
      addToast('Les cinq affectations officielles ont été enregistrées.', 'success');
      await loadAssignments();
    } catch (error) {
      addToast(error instanceof Error ? error.message : 'Échec de l’enregistrement des affectations', 'error');
    } finally {
      setSaving(false);
    }
  };

  if (guardLoading || !isAuthorized) {
    return (
      <div className="min-h-screen bg-slate-50">
        <TopBar />
        <div className="mx-auto max-w-3xl px-3 py-10 text-center text-sm text-slate-500">
          Vérification des autorisations…
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />
      <main className="mx-auto max-w-4xl px-3 py-6 sm:px-4">
        <header className="mb-6">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary-100 text-primary-700">
              <ShieldCheck size={22} />
            </div>
            <div>
              <h1 className="text-xl font-bold text-slate-900">Affectations officielles — Poomsae</h1>
              <p className="mt-1 text-sm text-slate-600">
                Affectez les cinq places de juge par compétition et par tatami.
              </p>
            </div>
          </div>
        </header>

        <section className="space-y-5 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block">
              <span className="mb-2 block text-sm font-semibold text-slate-700">Compétition</span>
              <select
                value={selectedCompetition}
                onChange={(event) => {
                  setSelectedCompetition(event.target.value);
                  setSelectedTatami('');
                }}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm"
              >
                <option value="">Choisir une compétition</option>
                {competitions.map((competition) => (
                  <option key={competition.id} value={competition.id}>{competition.name}</option>
                ))}
              </select>
            </label>

            <label className="block">
              <span className="mb-2 block text-sm font-semibold text-slate-700">Tatami</span>
              <select
                value={selectedTatami}
                onChange={(event) => setSelectedTatami(event.target.value)}
                disabled={!tatamis.length}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm disabled:bg-slate-100"
              >
                <option value="">Choisir un tatami</option>
                {tatamis.map((tatami) => <option key={tatami} value={tatami}>{tatami}</option>)}
              </select>
            </label>
          </div>

          {!loading && selectedCompetition && tatamis.length === 0 && (
            <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
              Aucun tatami n’est défini. Générez ou planifiez d’abord les appariements Poomsae.
            </p>
          )}

          <div className="space-y-3">
            {JUDGE_SLOTS.map((slot) => (
              <label key={slot} className="grid items-center gap-2 sm:grid-cols-[130px_1fr]">
                <span className="flex items-center gap-2 text-sm font-semibold text-slate-700">
                  <Users size={15} className="text-slate-400" />
                  Juge {slot}
                </span>
                <select
                  value={slots[slot] || ''}
                  onChange={(event) => setSlots((current) => ({ ...current, [slot]: event.target.value }))}
                  disabled={!selectedTatami || loading}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm disabled:bg-slate-100"
                >
                  <option value="">Sélectionner un arbitre actif</option>
                  {referees.map((referee) => {
                    const usedInAnotherSlot = JUDGE_SLOTS.some(
                      (otherSlot) => otherSlot !== slot && slots[otherSlot] === referee.id,
                    );
                    return (
                      <option key={referee.id} value={referee.id} disabled={usedInAnotherSlot}>
                        {referee.full_name || referee.email || referee.id}
                      </option>
                    );
                  })}
                </select>
              </label>
            ))}
          </div>

          <div className="flex flex-col gap-3 border-t border-slate-100 pt-4 sm:flex-row sm:items-center sm:justify-between">
            <p className="flex items-center gap-2 text-xs text-slate-500">
              <CheckCircle2 size={15} className="text-emerald-600" />
              Les affectations sont verrouillées dès la première note saisie.
            </p>
            <button
              type="button"
              onClick={saveAssignments}
              disabled={!canSave || saving || loading}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-primary-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-primary-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {saving ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}
              Enregistrer les cinq juges
            </button>
          </div>
        </section>
      </main>
    </div>
  );
}
