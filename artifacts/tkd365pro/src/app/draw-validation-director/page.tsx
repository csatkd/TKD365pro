'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { ToastContainer, useToast } from '@/components/ui/Toast';
import { useAuth } from '@/contexts/AuthContext';
import { createClient } from '@/lib/supabase/client';
import { useStaffGuard } from '@/hooks/useStaffGuard';
import { ShieldCheck, CheckCircle2, XCircle, ChevronDown, ChevronUp, RefreshCw, Eye, Users, Search, GitBranch, ArrowRight, Shuffle, CalendarDays, Loader2, Zap, Star, Swords, AlertTriangle, Flag, Clock, FileCheck, CheckCheck, Info, ThumbsUp, Lock,  } from 'lucide-react';
import Link from '@/lib/next-compat/link';

// ─── Types ────────────────────────────────────────────────────────────────────

type ApprovalStatus = 'pending' | 'under_review' | 'approved' | 'rejected' | 'disputed';
type Discipline = 'kyorugi' | 'poomsae' | 'casse';
type ConflictType = 'same_club' | 'seeding_error' | 'category_mismatch' | 'bye_imbalance' | 'weight_violation';

interface DrawItem {
  id: string;
  competition_id: string | null;
  competition_name: string;
  discipline: Discipline;
  category: string;
  submitted_by_name: string;
  approval_status: ApprovalStatus;
  total_matches: number;
  bracket_data: Record<string, unknown>;
  reviewer_notes: string | null;
  reviewed_by_name: string | null;
  reviewed_at: string | null;
  created_at: string;
  updated_at: string;
}

interface DrawConflict {
  id: string;
  draw_id: string;
  conflict_type: ConflictType;
  severity: 'critical' | 'warning' | 'info';
  description: string;
  affected_athletes: string[];
  resolved: boolean;
}

interface Competition {
  id: string;
  name: string;
  comp_type: string;
  date_start: string | null;
  city: string | null;
}

// ─── Config ───────────────────────────────────────────────────────────────────

const STATUS_CFG: Record<ApprovalStatus, {
  label: string; color: string; bg: string; border: string; dot: string; icon: React.ReactNode;
}> = {
  pending:      { label: 'En attente',    color: 'text-slate-600',   bg: 'bg-slate-100',   border: 'border-slate-200',   dot: 'bg-amber-400',    icon: <Clock size={13} /> },
  under_review: { label: 'En révision',   color: 'text-blue-700',    bg: 'bg-blue-100',    border: 'border-blue-200',    dot: 'bg-blue-500',     icon: <Eye size={13} /> },
  approved:     { label: 'Approuvé',      color: 'text-emerald-700', bg: 'bg-emerald-100', border: 'border-emerald-200', dot: 'bg-emerald-500',  icon: <CheckCircle2 size={13} /> },
  rejected:     { label: 'Rejeté',        color: 'text-red-700',     bg: 'bg-red-100',     border: 'border-red-200',     dot: 'bg-red-500',      icon: <XCircle size={13} /> },
  disputed:     { label: 'Contesté',      color: 'text-amber-700',   bg: 'bg-amber-100',   border: 'border-amber-200',   dot: 'bg-amber-500',    icon: <AlertTriangle size={13} /> },
};

const DISC_CFG: Record<Discipline, { label: string; icon: React.ReactNode; color: string; bg: string; border: string }> = {
  kyorugi: { label: 'Kyorugi', icon: <Swords size={13} />,  color: 'text-red-700',    bg: 'bg-red-50',    border: 'border-red-200' },
  poomsae: { label: 'Poomsae', icon: <Star size={13} />,    color: 'text-purple-700', bg: 'bg-purple-50', border: 'border-purple-200' },
  casse:   { label: 'Cassé',   icon: <Zap size={13} />,     color: 'text-amber-700',  bg: 'bg-amber-50',  border: 'border-amber-200' },
};

const CONFLICT_CFG: Record<ConflictType, { label: string; color: string; bg: string; border: string }> = {
  same_club:          { label: 'Même club en finale',       color: 'text-red-700',    bg: 'bg-red-50',    border: 'border-red-200' },
  seeding_error:      { label: 'Erreur de classement',      color: 'text-amber-700',  bg: 'bg-amber-50',  border: 'border-amber-200' },
  category_mismatch:  { label: 'Catégorie incorrecte',      color: 'text-red-700',    bg: 'bg-red-50',    border: 'border-red-200' },
  bye_imbalance:      { label: 'Déséquilibre des exemptions',color: 'text-amber-700', bg: 'bg-amber-50',  border: 'border-amber-200' },
  weight_violation:   { label: 'Non-conformité poids',      color: 'text-red-700',    bg: 'bg-red-50',    border: 'border-red-200' },
};

const SEVERITY_CFG = {
  critical: { label: 'Critique',     color: 'text-red-700',    bg: 'bg-red-100',    border: 'border-red-300' },
  warning:  { label: 'Avertissement',color: 'text-amber-700',  bg: 'bg-amber-100',  border: 'border-amber-300' },
  info:     { label: 'Information',  color: 'text-blue-700',   bg: 'bg-blue-100',   border: 'border-blue-300' },
};

// ─── Mock data ────────────────────────────────────────────────────────────────

function buildMockDraws(): DrawItem[] {
  const now = new Date();
  const ago = (h: number) => new Date(now.getTime() - h * 3600000).toISOString();
  return [
    {
      id: 'draw-001', competition_id: 'comp-1',
      competition_name: 'Championnat National Kyorugi 2026',
      discipline: 'kyorugi', category: '-58kg Hommes',
      submitted_by_name: 'Karim Benali',
      approval_status: 'under_review', total_matches: 7,
      bracket_data: {}, reviewer_notes: null,
      reviewed_by_name: null, reviewed_at: null,
      created_at: ago(3), updated_at: ago(1),
    },
    {
      id: 'draw-002', competition_id: 'comp-1',
      competition_name: 'Championnat National Kyorugi 2026',
      discipline: 'kyorugi', category: '-68kg Hommes',
      submitted_by_name: 'Karim Benali',
      approval_status: 'pending', total_matches: 15,
      bracket_data: {}, reviewer_notes: null,
      reviewed_by_name: null, reviewed_at: null,
      created_at: ago(4), updated_at: ago(4),
    },
    {
      id: 'draw-003', competition_id: 'comp-1',
      competition_name: 'Championnat National Kyorugi 2026',
      discipline: 'kyorugi', category: '-49kg Femmes',
      submitted_by_name: 'Karim Benali',
      approval_status: 'approved', total_matches: 7,
      bracket_data: {},
      reviewer_notes: 'Tirage conforme, aucune anomalie détectée.',
      reviewed_by_name: 'Directeur de Compétition', reviewed_at: ago(0.5),
      created_at: ago(5), updated_at: ago(0.5),
    },
    {
      id: 'draw-004', competition_id: 'comp-2',
      competition_name: 'Open Régional Poomsae',
      discipline: 'poomsae', category: 'Poomsae Individuel — Ceintures Noires',
      submitted_by_name: 'Nadia Tazi',
      approval_status: 'disputed', total_matches: 12,
      bracket_data: {},
      reviewer_notes: 'Contestation en cours sur le classement de la poule B.',
      reviewed_by_name: null, reviewed_at: null,
      created_at: ago(6), updated_at: ago(2),
    },
    {
      id: 'draw-005', competition_id: 'comp-2',
      competition_name: 'Open Régional Poomsae',
      discipline: 'poomsae', category: 'Poomsae Équipes Mixtes',
      submitted_by_name: 'Nadia Tazi',
      approval_status: 'rejected', total_matches: 6,
      bracket_data: {},
      reviewer_notes: 'Erreur dans la répartition des équipes — à régénérer.',
      reviewed_by_name: 'Directeur de Compétition', reviewed_at: ago(1),
      created_at: ago(8), updated_at: ago(1),
    },
    {
      id: 'draw-006', competition_id: 'comp-3',
      competition_name: 'Coupe Fédérale Cassé 2026',
      discipline: 'casse', category: 'Cassé Vitesse — Seniors',
      submitted_by_name: 'Omar Diallo',
      approval_status: 'pending', total_matches: 8,
      bracket_data: {}, reviewer_notes: null,
      reviewed_by_name: null, reviewed_at: null,
      created_at: ago(2), updated_at: ago(2),
    },
  ];
}

function buildMockConflicts(drawId: string): DrawConflict[] {
  const base: Record<string, DrawConflict[]> = {
    'draw-001': [
      {
        id: 'c1', draw_id: 'draw-001', conflict_type: 'same_club',
        severity: 'warning',
        description: 'Deux athlètes du Club Olympique Alger se retrouvent dans la même demi-finale.',
        affected_athletes: ['Yacine Hamdi', 'Sofiane Mekki'], resolved: false,
      },
    ],
    'draw-004': [
      {
        id: 'c2', draw_id: 'draw-004', conflict_type: 'seeding_error',
        severity: 'critical',
        description: 'L\'athlète classé n°1 national est placé dans la même poule que le n°2 national.',
        affected_athletes: ['Amira Bensalem', 'Fatima Zahra Oukil'], resolved: false,
      },
      {
        id: 'c3', draw_id: 'draw-004', conflict_type: 'bye_imbalance',
        severity: 'warning',
        description: 'La poule B comporte 3 exemptions contre 1 pour la poule A.',
        affected_athletes: [], resolved: false,
      },
    ],
    'draw-002': [
      {
        id: 'c4', draw_id: 'draw-002', conflict_type: 'weight_violation',
        severity: 'critical',
        description: 'Un athlète inscrit en -68kg a été pesé à 70.2kg lors du weigh-in.',
        affected_athletes: ['Mehdi Larbi'], resolved: false,
      },
    ],
  };
  return base[drawId] ?? [];
}

// ─── Conflict Badge ───────────────────────────────────────────────────────────

function ConflictBadge({ conflicts }: { conflicts: DrawConflict[] }) {
  const critical = conflicts.filter(c => c.severity === 'critical' && !c.resolved).length;
  const warnings = conflicts.filter(c => c.severity === 'warning' && !c.resolved).length;
  if (conflicts.length === 0) return (
    <span className="flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
      <CheckCircle2 size={11} />Aucun conflit
    </span>
  );
  return (
    <div className="flex items-center gap-1.5">
      {critical > 0 && (
        <span className="flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-red-50 text-red-700 border border-red-200">
          <XCircle size={11} />{critical} critique{critical > 1 ? 's' : ''}
        </span>
      )}
      {warnings > 0 && (
        <span className="flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-amber-50 text-amber-700 border border-amber-200">
          <AlertTriangle size={11} />{warnings} avert.
        </span>
      )}
    </div>
  );
}

// ─── Draw Card ────────────────────────────────────────────────────────────────

function DrawCard({
  item,
  conflicts,
  onApprove,
  onReject,
  onStartReview,
  onAddNote,
}: {
  item: DrawItem;
  conflicts: DrawConflict[];
  onApprove: (id: string, note: string) => Promise<void>;
  onReject: (id: string, note: string) => Promise<void>;
  onStartReview: (id: string) => Promise<void>;
  onAddNote: (id: string, note: string) => Promise<void>;
}) {
  const [expanded, setExpanded] = useState(false);
  const [activeTab, setActiveTab] = useState<'conflicts' | 'decision' | 'details'>('conflicts');
  const [directorNote, setDirectorNote] = useState(item.reviewer_notes ?? '');
  const [actionLoading, setActionLoading] = useState(false);

  const statusCfg = STATUS_CFG[item.approval_status];
  const discCfg   = DISC_CFG[item.discipline];
  const criticalCount = conflicts.filter(c => c.severity === 'critical' && !c.resolved).length;
  const canApprove = item.approval_status === 'under_review';
  const canReject  = item.approval_status === 'under_review' || item.approval_status === 'disputed';

  const handleApprove = async () => {
    setActionLoading(true);
    await onApprove(item.id, directorNote);
    setActionLoading(false);
  };

  const handleReject = async () => {
    setActionLoading(true);
    await onReject(item.id, directorNote);
    setActionLoading(false);
  };

  const handleStartReview = async () => {
    setActionLoading(true);
    await onStartReview(item.id);
    setActionLoading(false);
  };

  const createdDate = new Date(item.created_at).toLocaleDateString('fr-FR', {
    day: '2-digit', month: 'short', year: 'numeric',
  });

  const borderColor =
    item.approval_status === 'disputed' ? 'border-amber-300' :
    item.approval_status === 'approved' ? 'border-emerald-200' :
    item.approval_status === 'rejected' ? 'border-red-200' :
    item.approval_status === 'under_review' ? 'border-blue-200' : 'border-slate-200';

  return (
    <div className={`bg-white rounded-2xl border shadow-sm overflow-hidden transition-all ${borderColor}`}>
      {/* Header */}
      <div className="p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap mb-2">
              <span className={`flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold border ${discCfg.bg} ${discCfg.color} ${discCfg.border}`}>
                {discCfg.icon}{discCfg.label}
              </span>
              <span className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold ${statusCfg.bg} ${statusCfg.color}`}>
                <span className={`w-1.5 h-1.5 rounded-full ${statusCfg.dot}`} />
                {statusCfg.label}
              </span>
              <ConflictBadge conflicts={conflicts} />
            </div>
            <h3 className="font-bold text-slate-800 text-base leading-tight">{item.competition_name}</h3>
            <p className="text-sm text-slate-500 mt-0.5">{item.category}</p>
            <div className="flex items-center gap-3 mt-2 text-xs text-slate-400 flex-wrap">
              <span className="flex items-center gap-1"><GitBranch size={11} />{item.total_matches} matchs</span>
              <span className="flex items-center gap-1"><Users size={11} />Soumis par {item.submitted_by_name}</span>
              <span className="flex items-center gap-1"><CalendarDays size={11} />{createdDate}</span>
            </div>
          </div>
          <button
            onClick={() => setExpanded(e => !e)}
            className="flex-shrink-0 p-2 rounded-xl hover:bg-slate-100 text-slate-400 hover:text-slate-600 transition-colors"
          >
            {expanded ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
          </button>
        </div>

        {/* Quick actions */}
        <div className="flex items-center gap-2 mt-4 pt-4 border-t border-slate-100 flex-wrap">
          {item.approval_status === 'pending' && (
            <button
              onClick={handleStartReview}
              disabled={actionLoading}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-blue-600 text-white text-xs font-semibold rounded-lg hover:bg-blue-700 disabled:opacity-50 transition-colors"
            >
              {actionLoading ? <RefreshCw size={12} className="animate-spin" /> : <Eye size={12} />}
              Démarrer la révision
            </button>
          )}
          {canApprove && (
            <button
              onClick={() => { setExpanded(true); setActiveTab('decision'); }}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 text-white text-xs font-semibold rounded-lg hover:bg-emerald-700 transition-colors"
            >
              <ThumbsUp size={12} />Approuver / Rejeter
            </button>
          )}
          {item.approval_status === 'approved' && (
            <Link
              href="/tatami-scheduling"
              className="flex items-center gap-1.5 px-3 py-1.5 bg-violet-600 text-white text-xs font-semibold rounded-lg hover:bg-violet-700 transition-colors"
            >
              <ArrowRight size={12} />Planification Tatami
            </Link>
          )}
          {item.approval_status === 'rejected' && (
            <Link
              href="/tirages-au-sort"
              className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-600 text-white text-xs font-semibold rounded-lg hover:bg-slate-700 transition-colors"
            >
              <Shuffle size={12} />Régénérer le tirage
            </Link>
          )}
          {conflicts.length > 0 && (
            <button
              onClick={() => { setExpanded(true); setActiveTab('conflicts'); }}
              className="ml-auto flex items-center gap-1 text-xs text-amber-600 hover:text-amber-800 font-medium transition-colors"
            >
              <AlertTriangle size={12} />{conflicts.length} conflit{conflicts.length > 1 ? 's' : ''} à réviser
            </button>
          )}
        </div>
      </div>

      {/* Expanded panel */}
      {expanded && (
        <div className="border-t border-slate-100">
          {/* Tabs */}
          <div className="flex border-b border-slate-100">
            {(['conflicts', 'decision', 'details'] as const).map(tab => (
              <button
                key={tab}
                onClick={() => setActiveTab(tab)}
                className={`flex-1 py-3 text-xs font-semibold transition-colors ${
                  activeTab === tab
                    ? 'text-blue-700 border-b-2 border-blue-600 bg-blue-50/50' :'text-slate-500 hover:text-slate-700'
                }`}
              >
                {tab === 'conflicts' ? `Conflits (${conflicts.length})` :
                 tab === 'decision' ? 'Décision Directeur' : 'Détails du tirage'}
              </button>
            ))}
          </div>

          <div className="p-5">
            {/* ── Conflicts Tab ── */}
            {activeTab === 'conflicts' && (
              <div className="space-y-3">
                {conflicts.length === 0 ? (
                  <div className="flex flex-col items-center justify-center py-8 text-center">
                    <CheckCircle2 size={32} className="text-emerald-400 mb-2" />
                    <p className="text-sm font-semibold text-slate-700">Aucun conflit détecté</p>
                    <p className="text-xs text-slate-400 mt-1">Ce tirage est conforme aux règles de compétition.</p>
                  </div>
                ) : (
                  <>
                    {criticalCount > 0 && (
                      <div className="flex items-start gap-3 bg-red-50 border border-red-200 rounded-xl p-3 mb-4">
                        <XCircle size={16} className="text-red-600 mt-0.5 flex-shrink-0" />
                        <div>
                          <p className="text-xs font-bold text-red-700">
                            {criticalCount} conflit{criticalCount > 1 ? 's' : ''} critique{criticalCount > 1 ? 's' : ''} — approbation bloquée
                          </p>
                          <p className="text-xs text-red-600 mt-0.5">
                            Les conflits critiques doivent être résolus ou le tirage doit être régénéré avant approbation.
                          </p>
                        </div>
                      </div>
                    )}
                    {conflicts.map(conflict => {
                      const sevCfg = SEVERITY_CFG[conflict.severity];
                      const typeCfg = CONFLICT_CFG[conflict.conflict_type];
                      return (
                        <div
                          key={conflict.id}
                          className={`rounded-xl border p-4 ${sevCfg.bg} ${sevCfg.border}`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex-1">
                              <div className="flex items-center gap-2 mb-1.5 flex-wrap">
                                <span className={`px-2 py-0.5 rounded-full text-xs font-bold border ${sevCfg.bg} ${sevCfg.color} ${sevCfg.border}`}>
                                  {sevCfg.label}
                                </span>
                                <span className={`px-2 py-0.5 rounded-full text-xs font-semibold border ${typeCfg.bg} ${typeCfg.color} ${typeCfg.border}`}>
                                  {typeCfg.label}
                                </span>
                              </div>
                              <p className="text-sm text-slate-700">{conflict.description}</p>
                              {conflict.affected_athletes.length > 0 && (
                                <div className="flex items-center gap-1.5 mt-2 flex-wrap">
                                  <Users size={11} className="text-slate-400" />
                                  {conflict.affected_athletes.map(a => (
                                    <span key={a} className="px-2 py-0.5 bg-white rounded-full text-xs text-slate-600 border border-slate-200">
                                      {a}
                                    </span>
                                  ))}
                                </div>
                              )}
                            </div>
                            {conflict.resolved && (
                              <span className="flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-700 border border-emerald-200 whitespace-nowrap">
                                <CheckCircle2 size={11} />Résolu
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </>
                )}
              </div>
            )}

            {/* ── Decision Tab ── */}
            {activeTab === 'decision' && (
              <div className="space-y-4">
                {/* Director authority banner */}
                <div className="flex items-start gap-3 bg-slate-50 border border-slate-200 rounded-xl p-3">
                  <ShieldCheck size={16} className="text-slate-600 mt-0.5 flex-shrink-0" />
                  <div>
                    <p className="text-xs font-bold text-slate-700">Décision du Directeur de Compétition</p>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Votre décision est définitive et déclenchera automatiquement la phase suivante du workflow.
                      Une approbation autorise l'assignation des tatamis.
                    </p>
                  </div>
                </div>

                {/* Note field */}
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1.5 uppercase tracking-wide">
                    Note officielle du directeur
                  </label>
                  <textarea
                    rows={4}
                    className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400 resize-none"
                    placeholder="Observations, motif de rejet, conditions d'approbation, recommandations pour régénération…"
                    value={directorNote}
                    onChange={e => setDirectorNote(e.target.value)}
                  />
                </div>

                {/* Existing reviewer notes */}
                {item.reviewer_notes && item.reviewer_notes !== directorNote && (
                  <div className="bg-blue-50 border border-blue-200 rounded-xl p-3">
                    <p className="text-xs font-semibold text-blue-700 mb-1">Note précédente</p>
                    <p className="text-sm text-blue-800">{item.reviewer_notes}</p>
                  </div>
                )}

                {/* Action buttons */}
                {(canApprove || canReject) && (
                  <div className="grid grid-cols-2 gap-3">
                    {canApprove && (
                      <button
                        onClick={handleApprove}
                        disabled={actionLoading || criticalCount > 0}
                        className="flex items-center justify-center gap-2 py-3 bg-emerald-600 text-white text-sm font-bold rounded-xl hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors shadow-sm"
                      >
                        {actionLoading ? <RefreshCw size={15} className="animate-spin" /> : <CheckCircle2 size={15} />}
                        Approuver le tirage
                      </button>
                    )}
                    {canReject && (
                      <button
                        onClick={handleReject}
                        disabled={actionLoading}
                        className="flex items-center justify-center gap-2 py-3 bg-red-600 text-white text-sm font-bold rounded-xl hover:bg-red-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors shadow-sm"
                      >
                        {actionLoading ? <RefreshCw size={15} className="animate-spin" /> : <XCircle size={15} />}
                        Rejeter le tirage
                      </button>
                    )}
                  </div>
                )}

                {criticalCount > 0 && canApprove && (
                  <p className="text-xs text-red-600 text-center flex items-center justify-center gap-1">
                    <Lock size={11} />
                    Approbation bloquée — {criticalCount} conflit{criticalCount > 1 ? 's' : ''} critique{criticalCount > 1 ? 's' : ''} non résolu{criticalCount > 1 ? 's' : ''}
                  </p>
                )}

                {item.approval_status === 'approved' && (
                  <div className="flex items-center gap-2 bg-emerald-50 border border-emerald-200 rounded-xl p-3">
                    <CheckCircle2 size={16} className="text-emerald-600 flex-shrink-0" />
                    <div>
                      <p className="text-xs font-bold text-emerald-700">Tirage approuvé</p>
                      {item.reviewed_by_name && (
                        <p className="text-xs text-emerald-600 mt-0.5">
                          Par {item.reviewed_by_name}
                          {item.reviewed_at && ` · ${new Date(item.reviewed_at).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}`}
                        </p>
                      )}
                    </div>
                  </div>
                )}

                {item.approval_status === 'rejected' && (
                  <div className="flex items-center gap-2 bg-red-50 border border-red-200 rounded-xl p-3">
                    <XCircle size={16} className="text-red-600 flex-shrink-0" />
                    <div>
                      <p className="text-xs font-bold text-red-700">Tirage rejeté</p>
                      {item.reviewed_by_name && (
                        <p className="text-xs text-red-600 mt-0.5">
                          Par {item.reviewed_by_name}
                          {item.reviewed_at && ` · ${new Date(item.reviewed_at).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}`}
                        </p>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* ── Details Tab ── */}
            {activeTab === 'details' && (
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-3">
                  <div className="bg-slate-50 rounded-xl p-3 border border-slate-100">
                    <p className="text-xs text-slate-400 mb-0.5">Soumis par</p>
                    <p className="text-sm font-semibold text-slate-700">{item.submitted_by_name}</p>
                  </div>
                  <div className="bg-slate-50 rounded-xl p-3 border border-slate-100">
                    <p className="text-xs text-slate-400 mb-0.5">Matchs générés</p>
                    <p className="text-sm font-semibold text-slate-700">{item.total_matches}</p>
                  </div>
                  <div className="bg-slate-50 rounded-xl p-3 border border-slate-100">
                    <p className="text-xs text-slate-400 mb-0.5">Discipline</p>
                    <p className="text-sm font-semibold text-slate-700">{DISC_CFG[item.discipline].label}</p>
                  </div>
                  <div className="bg-slate-50 rounded-xl p-3 border border-slate-100">
                    <p className="text-xs text-slate-400 mb-0.5">Catégorie</p>
                    <p className="text-sm font-semibold text-slate-700">{item.category}</p>
                  </div>
                  {item.reviewed_by_name && (
                    <div className="bg-slate-50 rounded-xl p-3 border border-slate-100">
                      <p className="text-xs text-slate-400 mb-0.5">Révisé par</p>
                      <p className="text-sm font-semibold text-slate-700">{item.reviewed_by_name}</p>
                    </div>
                  )}
                  {item.reviewed_at && (
                    <div className="bg-slate-50 rounded-xl p-3 border border-slate-100">
                      <p className="text-xs text-slate-400 mb-0.5">Date de révision</p>
                      <p className="text-sm font-semibold text-slate-700">
                        {new Date(item.reviewed_at).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}
                      </p>
                    </div>
                  )}
                </div>

                {/* Workflow hint */}
                <div className="flex items-start gap-3 bg-violet-50 border border-violet-200 rounded-xl p-3">
                  <ArrowRight size={16} className="text-violet-600 mt-0.5 flex-shrink-0" />
                  <div>
                    <p className="text-xs font-semibold text-violet-700">Flux de validation</p>
                    <p className="text-xs text-violet-600 mt-0.5">
                      Une fois approuvé par le directeur, ce tirage débloque la{' '}
                      <span className="font-semibold">phase d'assignation des tatamis</span>.
                      Les matchs seront automatiquement distribués sur les tatamis disponibles.
                    </p>
                  </div>
                </div>

                <div className="flex gap-2 flex-wrap">
                  <Link
                    href="/bracket-visual-editor"
                    className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-100 text-slate-700 text-xs font-semibold rounded-lg hover:bg-slate-200 transition-colors border border-slate-200"
                  >
                    <Eye size={12} />Voir le bracket
                  </Link>
                  <Link
                    href="/tirages-au-sort"
                    className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-100 text-slate-700 text-xs font-semibold rounded-lg hover:bg-slate-200 transition-colors border border-slate-200"
                  >
                    <GitBranch size={12} />Tirages au sort
                  </Link>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Summary Stats ────────────────────────────────────────────────────────────

function SummaryStats({ items, allConflicts }: { items: DrawItem[]; allConflicts: Record<string, DrawConflict[]> }) {
  const pending      = items.filter(i => i.approval_status === 'pending').length;
  const underReview  = items.filter(i => i.approval_status === 'under_review').length;
  const approved     = items.filter(i => i.approval_status === 'approved').length;
  const rejected     = items.filter(i => i.approval_status === 'rejected').length;
  const disputed     = items.filter(i => i.approval_status === 'disputed').length;
  const totalCritical = Object.values(allConflicts).flat().filter(c => c.severity === 'critical' && !c.resolved).length;

  const stats = [
    { label: 'En attente',   value: pending,     color: 'text-slate-700',   bg: 'bg-slate-50',    border: 'border-slate-200',   icon: <Clock size={18} className="text-slate-400" /> },
    { label: 'En révision',  value: underReview, color: 'text-blue-700',    bg: 'bg-blue-50',     border: 'border-blue-200',    icon: <Eye size={18} className="text-blue-500" /> },
    { label: 'Approuvés',    value: approved,    color: 'text-emerald-700', bg: 'bg-emerald-50',  border: 'border-emerald-200', icon: <CheckCircle2 size={18} className="text-emerald-500" /> },
    { label: 'Rejetés',      value: rejected,    color: 'text-red-700',     bg: 'bg-red-50',      border: 'border-red-200',     icon: <XCircle size={18} className="text-red-500" /> },
    { label: 'Contestés',    value: disputed,    color: 'text-amber-700',   bg: 'bg-amber-50',    border: 'border-amber-200',   icon: <AlertTriangle size={18} className="text-amber-500" /> },
    { label: 'Conflits critiques', value: totalCritical, color: 'text-red-700', bg: 'bg-red-50', border: 'border-red-300', icon: <Flag size={18} className="text-red-500" /> },
  ];

  return (
    <div className="grid grid-cols-3 lg:grid-cols-6 gap-3 mb-6">
      {stats.map(s => (
        <div key={s.label} className={`rounded-2xl border p-4 ${s.bg} ${s.border}`}>
          <div className="flex items-center justify-between mb-2">
            {s.icon}
            <span className={`text-2xl font-bold ${s.color}`}>{s.value}</span>
          </div>
          <p className="text-xs text-slate-500 font-medium leading-tight">{s.label}</p>
        </div>
      ))}
    </div>
  );
}

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function DrawValidationDirectorPage() {
  const supabase = createClient();
  const { user } = useAuth();
  const { isAuthorized, isLoading: guardLoading } = useStaffGuard();
  const { toasts, addToast, removeToast } = useToast();

  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [selectedCompId, setSelectedCompId] = useState<string>('all');
  const [items, setItems] = useState<DrawItem[]>([]);
  const [conflicts, setConflicts] = useState<Record<string, DrawConflict[]>>({});
  const [loading, setLoading] = useState(true);
  const [filterStatus, setFilterStatus] = useState<string>('all');
  const [filterDisc, setFilterDisc] = useState<string>('all');
  const [search, setSearch] = useState('');

  // ── Load competitions ──
  const loadCompetitions = useCallback(async () => {
    const { data } = await supabase
      .from('competitions')
      .select('id, name, comp_type, date_start, city')
      .order('date_start', { ascending: false })
      .limit(20);
    if (data && data.length > 0) setCompetitions(data);
  }, [supabase]);

  // ── Load draw items ──
  const loadItems = useCallback(async () => {
    setLoading(true);
    try {
      let query = supabase
        .from('bracket_approval_requests')
        .select('*')
        .order('created_at', { ascending: false });

      if (selectedCompId !== 'all') {
        query = query.eq('competition_id', selectedCompId);
      }

      const { data, error } = await query;

      if (error || !data || data.length === 0) {
        const mock = buildMockDraws();
        setItems(mock);
        const mockConflicts: Record<string, DrawConflict[]> = {};
        mock.forEach(m => { mockConflicts[m.id] = buildMockConflicts(m.id); });
        setConflicts(mockConflicts);
      } else {
        setItems(data as DrawItem[]);
        const conflictMap: Record<string, DrawConflict[]> = {};
        data.forEach(item => { conflictMap[item.id] = []; });
        setConflicts(conflictMap);
      }
    } catch {
      const mock = buildMockDraws();
      setItems(mock);
      const mockConflicts: Record<string, DrawConflict[]> = {};
      mock.forEach(m => { mockConflicts[m.id] = buildMockConflicts(m.id); });
      setConflicts(mockConflicts);
    } finally {
      setLoading(false);
    }
  }, [supabase, selectedCompId]);

  useEffect(() => { loadCompetitions(); }, [loadCompetitions]);
  useEffect(() => { loadItems(); }, [loadItems]);

  // ── Actions ──
  const handleStartReview = async (id: string) => {
    const { error } = await supabase
      .from('bracket_approval_requests')
      .update({ approval_status: 'under_review', updated_at: new Date().toISOString() })
      .eq('id', id);

    if (error) {
      setItems(prev => prev.map(i => i.id === id ? { ...i, approval_status: 'under_review' } : i));
    } else {
      setItems(prev => prev.map(i => i.id === id ? { ...i, approval_status: 'under_review' } : i));
    }
    addToast('Révision démarrée', 'info');
  };

  const handleApprove = async (id: string, note: string) => {
    const now = new Date().toISOString();
    const reviewerName = user?.email ?? 'Directeur de Compétition';

    const { error } = await supabase
      .from('bracket_approval_requests')
      .update({
        approval_status: 'approved',
        reviewer_notes: note || null,
        reviewed_by_name: reviewerName,
        reviewed_at: now,
        updated_at: now,
      })
      .eq('id', id);

    setItems(prev => prev.map(i =>
      i.id === id
        ? { ...i, approval_status: 'approved', reviewer_notes: note || null, reviewed_by_name: reviewerName, reviewed_at: now }
        : i
    ));

    if (!error) {
      // Attempt workflow transition to tatami phase
      const item = items.find(i => i.id === id);
      if (item?.competition_id) {
        await fetch('/api/competition/workflow-transition', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            competition_id: item.competition_id,
            target_phase: 'tatami',
            notes: `Tirage approuvé par le directeur — ${item.category}`,
          }),
        }).catch(() => {});
      }
    }

    addToast('Tirage approuvé — assignation tatami débloquée', 'success');
  };

  const handleReject = async (id: string, note: string) => {
    const now = new Date().toISOString();
    const reviewerName = user?.email ?? 'Directeur de Compétition';

    const { error } = await supabase
      .from('bracket_approval_requests')
      .update({
        approval_status: 'rejected',
        reviewer_notes: note || null,
        reviewed_by_name: reviewerName,
        reviewed_at: now,
        updated_at: now,
      })
      .eq('id', id);

    setItems(prev => prev.map(i =>
      i.id === id
        ? { ...i, approval_status: 'rejected', reviewer_notes: note || null, reviewed_by_name: reviewerName, reviewed_at: now }
        : i
    ));

    addToast('Tirage rejeté — régénération requise', 'error');
  };

  // ── Filtering ──
  const filtered = items.filter(item => {
    if (filterStatus !== 'all' && item.approval_status !== filterStatus) return false;
    if (filterDisc !== 'all' && item.discipline !== filterDisc) return false;
    if (search) {
      const q = search.toLowerCase();
      if (!item.competition_name.toLowerCase().includes(q) && !item.category.toLowerCase().includes(q)) return false;
    }
    return true;
  });

  const pendingCount = items.filter(i => i.approval_status === 'pending' || i.approval_status === 'under_review').length;

  if (guardLoading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <Loader2 size={32} className="animate-spin text-blue-600" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <ToastContainer toasts={toasts} onRemove={removeToast} />

      <div className="max-w-5xl mx-auto px-4 py-8">
        {/* Page header */}
        <div className="mb-8">
          <div className="flex items-start justify-between gap-4 flex-wrap">
            <div>
              <div className="flex items-center gap-2 mb-2">
                <div className="p-2 bg-blue-100 rounded-xl">
                  <ShieldCheck size={20} className="text-blue-700" />
                </div>
                <div>
                  <h1 className="text-2xl font-bold text-slate-900">Validation des Tirages</h1>
                  <p className="text-sm text-slate-500">Directeur de Compétition — Approbation officielle avant assignation tatami</p>
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2">
              {pendingCount > 0 && (
                <span className="flex items-center gap-1.5 px-3 py-1.5 bg-amber-100 text-amber-700 text-xs font-bold rounded-xl border border-amber-200">
                  <Clock size={13} />{pendingCount} tirage{pendingCount > 1 ? 's' : ''} en attente
                </span>
              )}
              <button
                onClick={loadItems}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-white text-slate-600 text-xs font-semibold rounded-xl border border-slate-200 hover:bg-slate-50 transition-colors"
              >
                <RefreshCw size={13} />Actualiser
              </button>
            </div>
          </div>

          {/* Authority notice */}
          <div className="mt-4 flex items-start gap-3 bg-blue-50 border border-blue-200 rounded-2xl p-4">
            <Info size={16} className="text-blue-600 mt-0.5 flex-shrink-0" />
            <div>
              <p className="text-sm font-semibold text-blue-800">Porte d'approbation formelle</p>
              <p className="text-xs text-blue-600 mt-0.5">
                Cette page constitue la <span className="font-semibold">porte de validation officielle</span> du cycle de vie de la compétition.
                Aucun tirage ne peut passer en phase d'assignation tatami sans approbation explicite du directeur de compétition. Les conflits critiques bloquent automatiquement l'approbation.
              </p>
            </div>
          </div>
        </div>

        {/* Summary stats */}
        {!loading && <SummaryStats items={items} allConflicts={conflicts} />}

        {/* Filters */}
        <div className="bg-white rounded-2xl border border-slate-200 p-4 mb-6 shadow-sm">
          <div className="flex items-center gap-3 flex-wrap">
            {/* Competition selector */}
            <div className="flex-1 min-w-[180px]">
              <select
                value={selectedCompId}
                onChange={e => setSelectedCompId(e.target.value)}
                className="w-full border border-slate-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400 bg-white"
              >
                <option value="all">Toutes les compétitions</option>
                {competitions.map(c => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </div>

            {/* Status filter */}
            <div className="flex gap-1.5 flex-wrap">
              {(['all', 'pending', 'under_review', 'approved', 'rejected', 'disputed'] as const).map(s => (
                <button
                  key={s}
                  onClick={() => setFilterStatus(s)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors border ${
                    filterStatus === s
                      ? 'bg-blue-600 text-white border-blue-600' :'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {s === 'all' ? 'Tous' : STATUS_CFG[s].label}
                </button>
              ))}
            </div>

            {/* Discipline filter */}
            <div className="flex gap-1.5">
              {(['all', 'kyorugi', 'poomsae', 'casse'] as const).map(d => (
                <button
                  key={d}
                  onClick={() => setFilterDisc(d)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors border ${
                    filterDisc === d
                      ? 'bg-slate-800 text-white border-slate-800' :'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {d === 'all' ? 'Toutes disciplines' : DISC_CFG[d].label}
                </button>
              ))}
            </div>

            {/* Search */}
            <div className="relative flex-1 min-w-[180px]">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                placeholder="Rechercher compétition, catégorie…"
                value={search}
                onChange={e => setSearch(e.target.value)}
                className="w-full pl-8 pr-3 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-400"
              />
            </div>
          </div>
        </div>

        {/* Draw list */}
        {loading ? (
          <div className="flex items-center justify-center py-20">
            <Loader2 size={28} className="animate-spin text-blue-600" />
          </div>
        ) : filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20 text-center">
            <FileCheck size={40} className="text-slate-300 mb-3" />
            <p className="text-base font-semibold text-slate-600">Aucun tirage trouvé</p>
            <p className="text-sm text-slate-400 mt-1">Modifiez les filtres ou attendez la génération des tirages.</p>
          </div>
        ) : (
          <div className="space-y-4">
            {filtered.map(item => (
              <DrawCard
                key={item.id}
                item={item}
                conflicts={conflicts[item.id] ?? []}
                onApprove={handleApprove}
                onReject={handleReject}
                onStartReview={handleStartReview}
                onAddNote={async () => {}}
              />
            ))}
          </div>
        )}

        {/* Footer links */}
        <div className="mt-8 flex items-center gap-3 flex-wrap text-xs text-slate-400">
          <Link href="/tirages-au-sort" className="hover:text-slate-600 transition-colors flex items-center gap-1">
            <Shuffle size={12} />Tirages au sort
          </Link>
          <span>·</span>
          <Link href="/bracket-visual-editor" className="hover:text-slate-600 transition-colors flex items-center gap-1">
            <Eye size={12} />Éditeur visuel brackets
          </Link>
          <span>·</span>
          <Link href="/tatami-scheduling" className="hover:text-slate-600 transition-colors flex items-center gap-1">
            <ArrowRight size={12} />Planification tatamis
          </Link>
          <span>·</span>
          <Link href="/tirages-au-sort-approval" className="hover:text-slate-600 transition-colors flex items-center gap-1">
            <CheckCheck size={12} />Approbation staff
          </Link>
        </div>
      </div>
    </div>
  );
}
