'use client';
import React from 'react';
import Link from '@/lib/next-compat/link';
import { Lock, AlertTriangle, ArrowRight, RefreshCw } from 'lucide-react';

const STEP_HREFS: Record<string, string> = {
  enrollment: '/competition-enrollment',
  validation: '/staff-mobile-money-validation',
  draws: '/tirages-au-sort',
  tatami: '/tatami-scheduling',
  scoring: '/judge-scoring',
  results: '/competition-results',
};

interface WorkflowBlockedBannerProps {
  missingStepLabels: string[];
  missingSteps: string[];
  onRefresh?: () => void;
  refreshing?: boolean;
}

export default function WorkflowBlockedBanner({
  missingStepLabels,
  missingSteps,
  onRefresh,
  refreshing = false,
}: WorkflowBlockedBannerProps) {
  return (
    <div className="flex flex-col items-center justify-center min-h-[60vh] px-4">
      <div className="bg-white border border-amber-200 rounded-2xl shadow-lg max-w-lg w-full p-8 text-center">
        {/* Icon */}
        <div className="flex items-center justify-center w-16 h-16 rounded-full bg-amber-50 border-2 border-amber-200 mx-auto mb-5">
          <Lock className="w-8 h-8 text-amber-500" />
        </div>

        {/* Title */}
        <h2 className="text-xl font-bold text-slate-800 mb-2">
          Étapes préalables requises
        </h2>
        <p className="text-sm text-slate-500 mb-6">
          Cette section est verrouillée jusqu'à ce que les étapes suivantes du workflow soient complétées&nbsp;:
        </p>

        {/* Missing steps list */}
        <div className="space-y-2 mb-7">
          {missingStepLabels.map((label, i) => (
            <Link
              key={missingSteps[i]}
              href={STEP_HREFS[missingSteps[i]] ?? '#'}
              className="flex items-center justify-between gap-3 px-4 py-3 bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded-xl transition-colors group"
            >
              <div className="flex items-center gap-2.5">
                <AlertTriangle className="w-4 h-4 text-amber-500 flex-shrink-0" />
                <span className="text-sm font-semibold text-amber-800">{label}</span>
              </div>
              <ArrowRight className="w-4 h-4 text-amber-400 group-hover:text-amber-600 transition-colors flex-shrink-0" />
            </Link>
          ))}
        </div>

        {/* Refresh button */}
        {onRefresh && (
          <button
            onClick={onRefresh}
            disabled={refreshing}
            className="inline-flex items-center gap-2 px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-600 text-sm font-medium rounded-lg transition-colors disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
            Vérifier à nouveau
          </button>
        )}
      </div>
    </div>
  );
}
