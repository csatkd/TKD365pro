'use client';
import React, { useState, useCallback } from 'react';
import Link from '@/lib/next-compat/link';
import {
  ClipboardList,
  Shield,
  Shuffle,
  Grid3X3,
  Swords,
  Trophy,
  ChevronRight,
  CheckCircle2,
  ArrowRight,
  Bell,
  Loader2,
} from 'lucide-react';

// ─── Types ────────────────────────────────────────────────────────────────────

export type WorkflowStep =
  | 'enrollment' | 'validation' | 'draws' | 'tatami' | 'scoring' | 'results';

interface WorkflowStepConfig {
  key: WorkflowStep;
  label: string;
  shortLabel: string;
  href: string;
  icon: React.ReactNode;
  description: string;
}

const WORKFLOW_STEPS: WorkflowStepConfig[] = [
  {
    key: 'enrollment',
    label: 'Inscriptions',
    shortLabel: 'Inscriptions',
    href: '/competition-enrollment',
    icon: <ClipboardList className="w-4 h-4" />,
    description: 'Inscription des athlètes',
  },
  {
    key: 'validation',
    label: 'Validation Staff',
    shortLabel: 'Validation',
    href: '/staff-mobile-money-validation',
    icon: <Shield className="w-4 h-4" />,
    description: 'Validation des paiements',
  },
  {
    key: 'draws',
    label: 'Tirages au Sort',
    shortLabel: 'Tirages',
    href: '/tirages-au-sort',
    icon: <Shuffle className="w-4 h-4" />,
    description: 'Génération des tableaux',
  },
  {
    key: 'tatami',
    label: 'Planification Tatamis',
    shortLabel: 'Tatamis',
    href: '/tatami-scheduling',
    icon: <Grid3X3 className="w-4 h-4" />,
    description: 'Affectation des créneaux',
  },
  {
    key: 'scoring',
    label: 'Saisie Scores',
    shortLabel: 'Scores',
    href: '/judge-scoring',
    icon: <Swords className="w-4 h-4" />,
    description: 'Arbitrage et scores',
  },
  {
    key: 'results',
    label: 'Résultats Finaux',
    shortLabel: 'Résultats',
    href: '/competition-results',
    icon: <Trophy className="w-4 h-4" />,
    description: 'Publication des résultats',
  },
];

// ─── Props ────────────────────────────────────────────────────────────────────

interface CompetitionWorkflowBannerProps {
  currentStep: WorkflowStep;
  competitionName?: string;
  competitionId?: string;
  completedSteps?: WorkflowStep[];
  /** Show the "next step" CTA button */
  showNextStep?: boolean;
  /** Custom next step override */
  nextStepHref?: string;
  nextStepLabel?: string;
  /** Compact mode for smaller screens */
  compact?: boolean;
  /** Called after a step notification is successfully sent */
  onStepNotified?: (step: WorkflowStep, athletesNotified: number) => void;
}

// ─── Component ────────────────────────────────────────────────────────────────

export default function CompetitionWorkflowBanner({
  currentStep,
  competitionName,
  competitionId,
  completedSteps = [],
  showNextStep = true,
  nextStepHref,
  nextStepLabel,
  compact = false,
  onStepNotified,
}: CompetitionWorkflowBannerProps) {
  const currentIdx = WORKFLOW_STEPS.findIndex((s) => s.key === currentStep);
  const nextStep = currentIdx < WORKFLOW_STEPS.length - 1 ? WORKFLOW_STEPS[currentIdx + 1] : null;

  const resolvedNextHref = nextStepHref ?? nextStep?.href;
  const resolvedNextLabel = nextStepLabel ?? (nextStep ? `Étape suivante : ${nextStep.label}` : null);

  const [notifying, setNotifying] = useState(false);
  const [notified, setNotified] = useState(false);
  const [notifStats, setNotifStats] = useState<{ athletes: number; clubs: number; emails: number } | null>(null);

  // ── Trigger step notification ───────────────────────────────────────────────
  const handleNotifyStep = useCallback(async () => {
    if (!competitionId || !competitionName || notifying || notified) return;
    setNotifying(true);
    try {
      const res = await fetch('/api/competition/workflow-step-notify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          competition_id: competitionId,
          competition_name: competitionName,
          step: currentStep,
        }),
      });
      const data = await res.json();
      if (data.success) {
        setNotified(true);
        setNotifStats({
          athletes: data.athletes_notified ?? 0,
          clubs: data.clubs_notified ?? 0,
          emails: data.emails_sent ?? 0,
        });
        onStepNotified?.(currentStep, data.athletes_notified ?? 0);
      }
    } catch {
      // Silently fail — notifications are non-blocking
    } finally {
      setNotifying(false);
    }
  }, [competitionId, competitionName, currentStep, notifying, notified, onStepNotified]);

  return (
    <div className="bg-white border-b border-slate-200 shadow-sm">
      {/* Competition name bar */}
      {competitionName && (
        <div className="bg-gradient-to-r from-red-600 to-red-700 px-4 py-1.5">
          <p className="text-center text-xs text-red-100 font-medium">
            <Trophy className="w-3 h-3 inline mr-1.5 opacity-80" />
            {competitionName}
          </p>
        </div>
      )}

      <div className="max-w-7xl mx-auto px-4 py-3">
        {/* Steps */}
        <div className={`flex items-center gap-0 overflow-x-auto pb-1 ${compact ? 'gap-0' : ''}`}>
          {WORKFLOW_STEPS.map((step, idx) => {
            const isActive = step.key === currentStep;
            const isDone = completedSteps.includes(step.key) || idx < currentIdx;
            const isFuture = idx > currentIdx && !completedSteps.includes(step.key);

            return (
              <React.Fragment key={step.key}>
                <Link
                  href={step.href}
                  className={`flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium whitespace-nowrap transition-all flex-shrink-0 ${
                    isActive
                      ? 'bg-red-600 text-white shadow-sm'
                      : isDone
                      ? 'text-emerald-700 hover:bg-emerald-50'
                      : isFuture
                      ? 'text-slate-400 hover:text-slate-600 hover:bg-slate-50' :'text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {isDone && !isActive ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 flex-shrink-0" />
                  ) : (
                    <span className={`flex-shrink-0 ${isActive ? 'text-white' : isFuture ? 'text-slate-300' : ''}`}>
                      {step.icon}
                    </span>
                  )}
                  <span className={compact ? 'hidden sm:inline' : ''}>{step.shortLabel}</span>
                  {isActive && (
                    <span className="ml-1 w-1.5 h-1.5 rounded-full bg-white opacity-80 animate-pulse flex-shrink-0" />
                  )}
                </Link>
                {idx < WORKFLOW_STEPS.length - 1 && (
                  <ChevronRight
                    className={`w-3.5 h-3.5 flex-shrink-0 mx-0.5 ${
                      idx < currentIdx ? 'text-emerald-400' : 'text-slate-300'
                    }`}
                  />
                )}
              </React.Fragment>
            );
          })}
        </div>

        {/* Bottom row: next step CTA + notify button */}
        <div className="mt-2 flex items-center justify-between gap-2">
          {/* Notify athletes/clubs button — only shown when competitionId is provided */}
          {competitionId && competitionName && (
            <div className="flex flex-col gap-1">
              <button
                onClick={handleNotifyStep}
                disabled={notifying || notified}
                title={notified ? 'Notifications envoyées' : 'Notifier les athlètes et clubs de cette étape'}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                  notified
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200 cursor-default' :'bg-slate-50 hover:bg-slate-100 text-slate-600 border-slate-200'
                }`}
              >
                {notifying ? (
                  <><Loader2 className="w-3.5 h-3.5 animate-spin" />Envoi…</>
                ) : notified ? (
                  <><CheckCircle2 className="w-3.5 h-3.5" />Notifié</>
                ) : (
                  <><Bell className="w-3.5 h-3.5" />Notifier athlètes & clubs</>
                )}
              </button>
              {notified && notifStats && (
                <p className="text-[10px] text-emerald-600 font-medium pl-1">
                  {notifStats.athletes} athlète(s) · {notifStats.clubs} club(s) · {notifStats.emails} email(s) envoyé(s)
                </p>
              )}
            </div>
          )}

          {/* Next step CTA */}
          {showNextStep && resolvedNextHref && resolvedNextLabel && (
            <Link
              href={resolvedNextHref}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-red-50 hover:bg-red-100 text-red-700 text-xs font-semibold rounded-lg border border-red-200 transition-colors ml-auto"
            >
              {resolvedNextLabel}
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          )}
        </div>
      </div>
    </div>
  );
}
