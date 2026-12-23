'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from '@/lib/next-compat/link';
import { useAuth } from '@/contexts/AuthContext';
import { ROLE_GETTING_STARTED } from '@/lib/roleGettingStarted';
import {
  getRoleGettingStartedStorageKey,
  isRoleGettingStartedProgressReady,
  loadRoleGettingStartedProgress,
  saveRoleGettingStartedProgress,
} from '@/lib/roleGettingStartedProgress';
import { ArrowRight, Check, ChevronDown, Circle, Lightbulb, RotateCcw } from 'lucide-react';

export default function RoleGettingStarted() {
  const { profile } = useAuth();
  const profileId = profile?.id;
  const role = profile?.role ?? '';
  const guide = ROLE_GETTING_STARTED[role];
  const currentStorageKey = profileId && guide
    ? getRoleGettingStartedStorageKey(profileId, role)
    : null;
  const [completedStepIds, setCompletedStepIds] = useState<string[]>([]);
  const [loadedStorageKey, setLoadedStorageKey] = useState<string | null>(null);
  const [collapsed, setCollapsed] = useState(false);
  const [storageWarning, setStorageWarning] = useState('');

  useEffect(() => {
    setLoadedStorageKey(null);
    setStorageWarning('');
    if (!profileId || !guide || !currentStorageKey) {
      setCompletedStepIds([]);
      setCollapsed(false);
      return;
    }
    try {
      const loaded = loadRoleGettingStartedProgress(
        window.localStorage,
        profileId,
        role,
        guide.steps.map(step => step.id),
      );
      setCompletedStepIds(loaded.completedStepIds);
      setCollapsed(loaded.completedStepIds.length >= guide.steps.length);
      if (!loaded.storageAvailable) {
        setStorageWarning('La progression ne peut pas être mémorisée sur cet appareil.');
      }
    } catch {
      setCompletedStepIds([]);
      setCollapsed(false);
      setStorageWarning('La progression ne peut pas être mémorisée sur cet appareil.');
    }
    setLoadedStorageKey(currentStorageKey);
  }, [profileId, role, guide, currentStorageKey]);

  const activeStep = useMemo(
    () => guide?.steps.find(step => !completedStepIds.includes(step.id)) ?? null,
    [guide, completedStepIds],
  );

  if (
    !profileId ||
    !guide ||
    !currentStorageKey ||
    !isRoleGettingStartedProgressReady(profileId, role, loadedStorageKey)
  ) return null;

  const saveProgress = (next: string[]) => {
    setCompletedStepIds(next);
    let saved = false;
    try {
      saved = saveRoleGettingStartedProgress(window.localStorage, profileId, role, next);
    } catch {
      saved = false;
    }
    if (saved) {
      setStorageWarning('');
    } else {
      setStorageWarning('La progression reste visible jusqu’à la fermeture de cet écran, mais le navigateur n’a pas pu la sauvegarder.');
    }
  };

  const markComplete = (stepId: string) => {
    if (!completedStepIds.includes(stepId)) {
      const next = [...completedStepIds, stepId];
      saveProgress(next);
      if (next.length >= guide.steps.length) setCollapsed(true);
    }
  };
  const resetProgress = () => saveProgress([]);
  const allComplete = completedStepIds.length >= guide.steps.length;

  return (
    <section className="mx-auto max-w-screen-2xl px-4 pt-4" aria-labelledby="role-getting-started-title">
      <div className="overflow-hidden rounded-2xl border border-orange-200 bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 bg-orange-50 px-4 py-3 sm:px-5">
          <div>
            {role !== 'federation' && (
              <p className="text-[11px] font-bold uppercase tracking-wide text-orange-700">Démarrage guidé · {guide.label}</p>
            )}
            <h2 id="role-getting-started-title" className="mt-0.5 text-base font-bold text-slate-900">
              {allComplete ? 'Votre parcours de démarrage est terminé' : 'Vos trois premières étapes'}
            </h2>
            <p className="mt-0.5 text-xs text-slate-600">{guide.introduction}</p>
          </div>
          <div className="flex items-center gap-2">
            <span className="rounded-full border border-orange-200 bg-white px-2.5 py-1 text-xs font-semibold text-orange-800">
              {completedStepIds.length}/{guide.steps.length} terminées
            </span>
            <button
              type="button"
              onClick={() => setCollapsed(value => !value)}
              className="inline-flex min-h-9 items-center gap-1 rounded-lg px-2.5 text-xs font-semibold text-slate-600 hover:bg-white"
              aria-expanded={!collapsed}
              aria-controls="role-getting-started-content"
            >
              {collapsed ? 'Afficher' : 'Réduire'}
              <ChevronDown size={14} className={collapsed ? '' : 'rotate-180'} />
            </button>
          </div>
        </div>

        {!collapsed && (
          <div id="role-getting-started-content" className="p-4 sm:p-5">
            <ol className="grid gap-2 md:grid-cols-3">
              {guide.steps.map((step, index) => {
                const isComplete = completedStepIds.includes(step.id);
                return (
                  <li key={step.id} className={`rounded-xl border p-3 ${isComplete ? 'border-emerald-200 bg-emerald-50/60' : 'border-slate-200 bg-white'}`}>
                    <div className="flex items-start gap-2">
                      {isComplete
                        ? <Check size={17} className="mt-0.5 shrink-0 text-emerald-700" aria-label="Terminé" />
                        : <Circle size={17} className="mt-0.5 shrink-0 text-slate-400" aria-hidden="true" />}
                      <div className="min-w-0">
                        <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Étape {index + 1}</p>
                        <p className="mt-0.5 text-sm font-bold text-slate-800">{step.title}</p>
                        <p className="mt-1 text-xs leading-relaxed text-slate-600">{step.description}</p>
                        <div className="mt-3 flex flex-wrap gap-2">
                          <Link href={step.href} className="inline-flex min-h-8 items-center gap-1 rounded-lg bg-slate-900 px-2.5 text-xs font-semibold text-white hover:bg-slate-700">
                            Ouvrir <ArrowRight size={12} />
                          </Link>
                          {!isComplete && (
                            <button type="button" onClick={() => markComplete(step.id)} className="min-h-8 rounded-lg border border-slate-200 px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50">
                              Marquer terminé
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ol>

            {activeStep && (
              <div className="mt-3 flex items-start gap-2 rounded-xl border border-blue-100 bg-blue-50 px-3.5 py-3 text-blue-950">
                <Lightbulb size={16} className="mt-0.5 shrink-0 text-blue-700" />
                <p className="text-xs leading-relaxed"><strong>Conseil pour l’étape actuelle :</strong> {activeStep.tip}</p>
              </div>
            )}
            {storageWarning && <p className="mt-2 text-xs text-amber-700">{storageWarning}</p>}
            <Link href="/first-login-tutorial" className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:text-blue-900">
              Ouvrir le tutoriel détaillé <ArrowRight size={12} />
            </Link>
            {allComplete && (
              <button type="button" onClick={resetProgress} className="mt-3 inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-slate-800">
                <RotateCcw size={13} /> Recommencer le parcours
              </button>
            )}
          </div>
        )}
      </div>
    </section>
  );
}

export function RoleContextualTip({ pathname }: { pathname: string }) {
  const { profile } = useAuth();
  const role = profile?.role ?? '';
  const guide = ROLE_GETTING_STARTED[role];
  const currentPath = pathname.replace(/\/+$/, '') || '/';
  if (!guide) return null;

  const index = guide.steps.findIndex(step => (step.href.replace(/\/+$/, '') || '/') === currentPath);
  if (index < 0) return null;
  const step = guide.steps[index];
  const nextStep = guide.steps[index + 1];

  return (
    <aside className="border-b border-blue-100 bg-blue-50/90" aria-label={`Conseil pour ${guide.label}`}>
      <div className="mx-auto flex max-w-screen-2xl flex-wrap items-center justify-between gap-2 px-4 py-2.5 lg:px-6 xl:px-10">
        <p className="flex min-w-0 items-start gap-2 text-xs leading-relaxed text-blue-950">
          <Lightbulb size={15} className="mt-0.5 shrink-0 text-blue-700" />
          <span><strong>Conseil · {step.title} :</strong> {step.tip}</span>
        </p>
        {nextStep && (
          <Link href={nextStep.href} className="inline-flex min-h-8 shrink-0 items-center gap-1 rounded-lg px-2.5 text-xs font-semibold text-blue-800 hover:bg-blue-100">
            Étape suivante <ArrowRight size={12} />
          </Link>
        )}
      </div>
    </aside>
  );
}
