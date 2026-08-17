'use client';
import React from 'react';
import { Trophy, ChevronDown, X } from 'lucide-react';
import { useActiveCompetition } from '@/contexts/ActiveCompetitionContext';

interface ActiveCompetitionBadgeProps {
  className?: string;
}

export default function ActiveCompetitionBadge({ className = '' }: ActiveCompetitionBadgeProps) {
  const { activeCompetition, setActiveCompetition, openSelectorModal } = useActiveCompetition();

  if (!activeCompetition) {
    return (
      <button
        onClick={openSelectorModal}
        className={`flex items-center gap-2 px-3 py-1.5 rounded-xl border-2 border-dashed border-red-300 bg-red-50 text-red-600 text-xs font-600 hover:bg-red-100 transition-colors ${className}`}
      >
        <Trophy size={13} />
        <span>Sélectionner une compétition</span>
        <ChevronDown size={13} />
      </button>
    );
  }

  return (
    <div className={`flex items-center gap-1 ${className}`}>
      <button
        onClick={openSelectorModal}
        className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-red-600 text-white text-xs font-600 hover:bg-red-700 transition-colors max-w-[260px]"
      >
        <Trophy size={13} className="flex-shrink-0" />
        <span className="truncate">{activeCompetition.name}</span>
        <ChevronDown size={13} className="flex-shrink-0" />
      </button>
      <button
        onClick={() => setActiveCompetition(null)}
        className="p-1.5 rounded-lg bg-red-100 hover:bg-red-200 text-red-600 transition-colors"
        title="Effacer la compétition active"
      >
        <X size={12} />
      </button>
    </div>
  );
}
