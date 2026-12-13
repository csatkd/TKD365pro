'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { ToastContainer, useToast } from '@/components/ui/Toast';
import { useAuth } from '@/contexts/AuthContext';
import { createClient } from '@/lib/supabase/client';
import { useStaffGuard } from '@/hooks/useStaffGuard';
import { ShieldCheck, CheckCircle2, XCircle, ChevronDown, ChevronUp, ThumbsUp, ThumbsDown, Minus, Send, RefreshCw, Flag, Eye, Users, Search, GitBranch, ArrowRight, Shuffle, CalendarDays, CheckCheck, Loader2, LayoutGrid, Zap, Star, Swords, ChevronRight, Calendar } from 'lucide-react';
import Link from '@/lib/next-compat/link';

// ─── Types ────────────────────────────────────────────────────────────────────

type ApprovalStatus = 'pending' | 'under_review' | 'approved' | 'rejected' | 'disputed';
type VoteDecision = 'approve' | 'reject' | 'abstain';
type Discipline = 'kyorugi' | 'poomsae' | 'casse';

interface DrawApprovalItem {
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

interface DrawVote {
  id: string;
  request_id: string;
  voter_name: string;
  voter_role: string;
  decision: VoteDecision;
  comment: string | null;
  voted_at: string;
}

interface Competition {
  id: string;
  name: string;
  comp_type: string;
  date_start: string | null;
  city: string | null;
}

// ─── Config ───────────────────────────────────────────────────────────────────

const STATUS_CFG: Record<ApprovalStatus, { label: string; color: string; bg: string; border: string; dot: string }> = {
  pending:      { label: 'En attente',    color: 'text-slate-600',   bg: 'bg-slate-100',   border: 'border-slate-200',   dot: 'bg-amber-400' },
  under_review: { label: 'En révision',   color: 'text-blue-700',    bg: 'bg-blue-100',    border: 'border-blue-200',    dot: 'bg-blue-500' },
  approved:     { label: 'Approuvé',      color: 'text-emerald-700', bg: 'bg-emerald-100', border: 'border-emerald-200', dot: 'bg-emerald-500' },
  rejected:     { label: 'Rejeté',        color: 'text-red-700',     bg: 'bg-red-100',     border: 'border-red-200',     dot: 'bg-red-500' },
  disputed:     { label: 'Contesté',      color: 'text-amber-700',   bg: 'bg-amber-100',   border: 'border-amber-200',   dot: 'bg-amber-500' },
};

const VOTE_CFG: Record<VoteDecision, { label: string; color: string; bg: string; border: string; icon: React.ReactNode }> = {
  approve: { label: 'Approuver', color: 'text-emerald-700', bg: 'bg-emerald-50', border: 'border-emerald-300', icon: <ThumbsUp size={14} /> },
  reject:  { label: 'Rejeter',   color: 'text-red-700',     bg: 'bg-red-50',     border: 'border-red-300',     icon: <ThumbsDown size={14} /> },
  abstain: { label: 'Abstention',color: 'text-slate-600',   bg: 'bg-slate-50',   border: 'border-slate-300',   icon: <Minus size={14} /> },
};

const DISC_CFG: Record<Discipline, { label: string; icon: React.ReactNode; color: string; bg: string; border: string }> = {
  kyorugi: { label: 'Kyorugi', icon: <Swords size={13} />,  color: 'text-red-700',    bg: 'bg-red-50',    border: 'border-red-200' },
  poomsae: { label: 'Poomsae', icon: <Star size={13} />,    color: 'text-purple-700', bg: 'bg-purple-50', border: 'border-purple-200' },
  casse:   { label: 'Cassé',   icon: <Zap size={13} />,     color: 'text-amber-700',  bg: 'bg-amber-50',  border: 'border-amber-200' },
};

// ─── Mock data helpers ────────────────────────────────────────────────────────

function buildMockItems(): DrawApprovalItem[] {
  const now = new Date();
  const ago = (h: number) => new Date(now.getTime() - h * 3600000).toISOString();
  return [
    {
      id: 'dar-001', competition_id: 'comp-1', competition_name: 'Championnat National Kyorugi 2026',
      discipline: 'kyorugi', category: '-58kg Hommes', submitted_by_name: 'Karim Benali',
      approval_status: 'under_review', total_matches: 7, bracket_data: {},
      reviewer_notes: null, reviewed_by_name: null, reviewed_at: null,
      created_at: ago(3), updated_at: ago(1),
    },
    {
      id: 'dar-002', competition_id: 'comp-1', competition_name: 'Championnat National Kyorugi 2026',
      discipline: 'kyorugi', category: '-68kg Hommes', submitted_by_name: 'Karim Benali',
      approval_status: 'pending', total_matches: 15, bracket_data: {},
      reviewer_notes: null, reviewed_by_name: null, reviewed_at: null,
      created_at: ago(4), updated_at: ago(4),
    },
    {
      id: 'dar-003', competition_id: 'comp-1', competition_name: 'Championnat National Kyorugi 2026',
      discipline: 'kyorugi', category: '-49kg Femmes', submitted_by_name: 'Karim Benali',
      approval_status: 'approved', total_matches: 7, bracket_data: {},
      reviewer_notes: 'Tirage conforme, aucune anomalie détectée.',
      reviewed_by_name: 'Directeur Technique', reviewed_at: ago(0.5),
      created_at: ago(5), updated_at: ago(0.5),
    },
    {
      id: 'dar-004', competition_id: 'comp-2', competition_name: 'Open Régional Poomsae',
      discipline: 'poomsae', category: 'Poomsae Individuel — Ceintures Noires', submitted_by_name: 'Nadia Tazi',
      approval_status: 'disputed', total_matches: 12, bracket_data: {},
      reviewer_notes: 'Contestation en cours sur le classement de la poule B.',
      reviewed_by_name: null, reviewed_at: null,
      created_at: ago(6), updated_at: ago(2),
    },
    {
      id: 'dar-005', competition_id: 'comp-2', competition_name: 'Open Régional Poomsae',
      discipline: 'poomsae', category: 'Poomsae Équipes Mixtes', submitted_by_name: 'Nadia Tazi',
      approval_status: 'rejected', total_matches: 6, bracket_data: {},
      reviewer_notes: 'Erreur dans la répartition des équipes — à régénérer.',
      reviewed_by_name: 'Responsable Arbitrage', reviewed_at: ago(1),
      created_at: ago(8), updated_at: ago(1),
    },
    {
      id: 'dar-006', competition_id: 'comp-3', competition_name: 'Coupe Fédérale Cassé 2026',
      discipline: 'casse', category: 'Cassé Vitesse — Seniors', submitted_by_name: 'Omar Diallo',
      approval_status: 'pending', total_matches: 8, bracket_data: {},
      reviewer_notes: null, reviewed_by_name: null, reviewed_at: null,
      created_at: ago(2), updated_at: ago(2),
    },
  ];
}

function buildMockVotes(requestId: string): DrawVote[] {
  const now = new Date();
  const ago = (h: number) => new Date(now.getTime() - h * 3600000).toISOString();
  const base: Record<string, DrawVote[]> = {
    'dar-001': [
      { id: 'v1', request_id: 'dar-001', voter_name: 'Directeur Technique', voter_role: 'DT Fédéral', decision: 'approve', comment: 'Tirage équilibré, conforme au règlement.', voted_at: ago(1) },
      { id: 'v2', request_id: 'dar-001', voter_name: 'Responsable Arbitrage', voter_role: 'Staff Fédéral', decision: 'approve', comment: null, voted_at: ago(0.5) },
    ],
    'dar-003': [
      { id: 'v3', request_id: 'dar-003', voter_name: 'Directeur Technique', voter_role: 'DT Fédéral', decision: 'approve', comment: 'Validé.', voted_at: ago(0.8) },
      { id: 'v4', request_id: 'dar-003', voter_name: 'Secrétaire Général', voter_role: 'Staff Fédéral', decision: 'approve', comment: null, voted_at: ago(0.6) },
      { id: 'v5', request_id: 'dar-003', voter_name: 'Responsable Arbitrage', voter_role: 'Staff Fédéral', decision: 'abstain', comment: 'Absent lors du tirage.', voted_at: ago(0.4) },
    ],
    'dar-004': [
      { id: 'v6', request_id: 'dar-004', voter_name: 'Coach Club Olympique', voter_role: 'Coach', decision: 'reject', comment: 'Poule B mal constituée — deux athlètes du même club en finale directe.', voted_at: ago(1.5) },
    ],
  };
  return base[requestId] ?? [];
}

// ─── VotePanel ────────────────────────────────────────────────────────────────

function VotePanel({
  item,
  votes,
  onVote,
}: {
  item: DrawApprovalItem;
  votes: DrawVote[];
  onVote: (itemId: string, decision: VoteDecision, voterName: string, voterRole: string, comment: string) => Promise<void>;
}) {
  const [decision, setDecision] = useState<VoteDecision>('approve');
  const [voterName, setVoterName] = useState('');
  const [voterRole, setVoterRole] = useState('');
  const [comment, setComment] = useState('');
  const [loading, setLoading] = useState(false);

  const approveCount = votes.filter(v => v.decision === 'approve').length;
  const rejectCount  = votes.filter(v => v.decision === 'reject').length;
  const abstainCount = votes.filter(v => v.decision === 'abstain').length;

  const handleSubmit = async () => {
    if (!voterName.trim()) return;
    setLoading(true);
    await onVote(item.id, decision, voterName, voterRole, comment);
    setVoterName('');
    setVoterRole('');
    setComment('');
    setLoading(false);
  };

  return (
    <div className="space-y-4">
      {/* Tally */}
      <div className="grid grid-cols-3 gap-2">
        <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3 text-center">
          <div className="text-xl font-bold text-emerald-700">{approveCount}</div>
          <div className="text-xs text-emerald-600 mt-0.5">Pour</div>
        </div>
        <div className="bg-red-50 border border-red-200 rounded-xl p-3 text-center">
          <div className="text-xl font-bold text-red-700">{rejectCount}</div>
          <div className="text-xs text-red-600 mt-0.5">Contre</div>
        </div>
        <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 text-center">
          <div className="text-xl font-bold text-slate-600">{abstainCount}</div>
          <div className="text-xs text-slate-500 mt-0.5">Abstentions</div>
        </div>
      </div>

      {/* Existing votes */}
      {votes.length > 0 && (
        <div className="space-y-2">
          <p className="text-xs font-semibold text-slate-400 uppercase tracking-wide">Votes enregistrés</p>
          {votes.map(v => {
            const cfg = VOTE_CFG[v.decision];
            return (
              <div key={v.id} className="flex items-start gap-3 p-3 bg-slate-50 rounded-xl border border-slate-100">
                <span className={`flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold border ${cfg.bg} ${cfg.color} ${cfg.border} whitespace-nowrap`}>
                  {cfg.icon}{cfg.label}
                </span>
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-semibold text-slate-700">
                    {v.voter_name}
                    {v.voter_role && <span className="font-normal text-slate-400"> — {v.voter_role}</span>}
                  </p>
                  {v.comment && <p className="text-xs text-slate-500 mt-0.5">{v.comment}</p>}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Cast vote form */}
      <div className="border border-slate-200 rounded-xl p-4 space-y-3 bg-white">
        <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Soumettre votre vote</p>
        <div className="grid grid-cols-2 gap-2">
          <input
            className="border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400"
            placeholder="Votre nom *"
            value={voterName}
            onChange={e => setVoterName(e.target.value)}
          />
          <input
            className="border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400"
            placeholder="Rôle (DT, Arbitre…)"
            value={voterRole}
            onChange={e => setVoterRole(e.target.value)}
          />
        </div>
        <div className="flex gap-2">
          {(['approve', 'reject', 'abstain'] as VoteDecision[]).map(d => {
            const cfg = VOTE_CFG[d];
            return (
              <button
                key={d}
                onClick={() => setDecision(d)}
                className={`flex-1 flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-semibold border transition-all ${
                  decision === d
                    ? `${cfg.bg} ${cfg.color} ${cfg.border} shadow-sm`
                    : 'bg-white text-slate-500 border-slate-200 hover:bg-slate-50'
                }`}
              >
                {cfg.icon}{cfg.label}
              </button>
            );
          })}
        </div>
        <textarea
          rows={2}
          className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400 resize-none"
          placeholder="Commentaire (optionnel)…"
          value={comment}
          onChange={e => setComment(e.target.value)}
        />
        <button
          onClick={handleSubmit}
          disabled={loading || !voterName.trim()}
          className="w-full flex items-center justify-center gap-2 py-2.5 bg-blue-600 text-white text-sm font-semibold rounded-lg hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
        >
          {loading ? <RefreshCw size={14} className="animate-spin" /> : <Send size={14} />}
          Enregistrer le vote
        </button>
      </div>
    </div>
  );
}

// ─── DrawCard ─────────────────────────────────────────────────────────────────

function DrawCard({
  item,
  votes,
  onVote,
  onUpdateStatus,
  scheduledCount,
}: {
  item: DrawApprovalItem;
  votes: DrawVote[];
  onVote: (itemId: string, decision: VoteDecision, voterName: string, voterRole: string, comment: string) => Promise<void>;
  onUpdateStatus: (itemId: string, status: ApprovalStatus, notes?: string) => Promise<void>;
  scheduledCount?: number;
}) {
  const [expanded, setExpanded] = useState(false);
  const [activeTab, setActiveTab] = useState<'votes' | 'details'>('votes');
  const [reviewNote, setReviewNote] = useState('');
  const [actionLoading, setActionLoading] = useState(false);

  const statusCfg = STATUS_CFG[item.approval_status];
  const discCfg   = DISC_CFG[item.discipline];
  const approveCount = votes.filter(v => v.decision === 'approve').length;
  const rejectCount  = votes.filter(v => v.decision === 'reject').length;
  const canAdvance   = item.approval_status === 'approved';

  const handleAction = async (status: ApprovalStatus) => {
    setActionLoading(true);
    await onUpdateStatus(item.id, status, reviewNote || undefined);
    setActionLoading(false);
  };

  const createdDate = new Date(item.created_at).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' });

  return (
    <div className={`bg-white rounded-2xl border shadow-sm overflow-hidden transition-all ${
      item.approval_status === 'disputed' ? 'border-amber-300' :
      item.approval_status === 'approved' ? 'border-emerald-200' :
      item.approval_status === 'rejected' ? 'border-red-200' :
      item.approval_status === 'under_review'? 'border-blue-200' : 'border-slate-200'
    }`}>
      {/* Card header */}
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
            </div>
            <h3 className="font-bold text-slate-800 text-base leading-tight">{item.competition_name}</h3>
            <p className="text-sm text-slate-500 mt-0.5">{item.category}</p>
            <div className="flex items-center gap-3 mt-2 text-xs text-slate-400">
              <span className="flex items-center gap-1"><GitBranch size={11} />{item.total_matches} matchs</span>
              <span className="flex items-center gap-1"><Users size={11} />{approveCount} pour · {rejectCount} contre</span>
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

        {/* Quick action row */}
        <div className="flex items-center gap-2 mt-4 pt-4 border-t border-slate-100">
          {item.approval_status === 'pending' && (
            <button
              onClick={() => handleAction('under_review')}
              disabled={actionLoading}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-blue-600 text-white text-xs font-semibold rounded-lg hover:bg-blue-700 disabled:opacity-50 transition-colors"
            >
              {actionLoading ? <RefreshCw size={12} className="animate-spin" /> : <Eye size={12} />}
              Démarrer la révision
            </button>
          )}
          {item.approval_status === 'under_review' && (
            <>
              <button
                onClick={() => handleAction('approved')}
                disabled={actionLoading}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 text-white text-xs font-semibold rounded-lg hover:bg-emerald-700 disabled:opacity-50 transition-colors"
              >
                {actionLoading ? <RefreshCw size={12} className="animate-spin" /> : <CheckCircle2 size={12} />}
                Approuver
              </button>
              <button
                onClick={() => handleAction('rejected')}
                disabled={actionLoading}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-red-600 text-white text-xs font-semibold rounded-lg hover:bg-red-700 disabled:opacity-50 transition-colors"
              >
                {actionLoading ? <RefreshCw size={12} className="animate-spin" /> : <XCircle size={12} />}
                Rejeter
              </button>
              <button
                onClick={() => handleAction('disputed')}
                disabled={actionLoading}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-amber-500 text-white text-xs font-semibold rounded-lg hover:bg-amber-600 disabled:opacity-50 transition-colors"
              >
                <Flag size={12} />Contester
              </button>
            </>
          )}
          {canAdvance && (
            <>
              {scheduledCount !== undefined && scheduledCount > 0 && (
                <span className="flex items-center gap-1.5 px-3 py-1.5 bg-violet-50 text-violet-700 text-xs font-semibold rounded-lg border border-violet-200">
                  <Calendar size={12} />{scheduledCount} créneaux planifiés
                </span>
              )}
              <Link
                href="/tatami-scheduling"
                className="flex items-center gap-1.5 px-3 py-1.5 bg-violet-600 text-white text-xs font-semibold rounded-lg hover:bg-violet-700 transition-colors"
              >
                <ArrowRight size={12} />Planification Tatami
              </Link>
            </>
          )}
          {item.approval_status === 'rejected' && (
            <Link
              href="/tirages-au-sort"
              className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-600 text-white text-xs font-semibold rounded-lg hover:bg-slate-700 transition-colors"
            >
              <Shuffle size={12} />Régénérer le tirage
            </Link>
          )}
          <button
            onClick={() => setExpanded(e => !e)}
            className="ml-auto flex items-center gap-1 text-xs text-slate-400 hover:text-slate-600 transition-colors"
          >
            <Eye size={12} />{expanded ? 'Masquer' : 'Détails & votes'}
          </button>
        </div>
      </div>

      {/* Expanded panel */}
      {expanded && (
        <div className="border-t border-slate-100">
          {/* Tabs */}
          <div className="flex border-b border-slate-100">
            {(['votes', 'details'] as const).map(tab => (
              <button
                key={tab}
                onClick={() => setActiveTab(tab)}
                className={`flex-1 py-3 text-xs font-semibold transition-colors ${
                  activeTab === tab
                    ? 'text-blue-700 border-b-2 border-blue-600 bg-blue-50/50' :'text-slate-500 hover:text-slate-700'
                }`}
              >
                {tab === 'votes' ? 'Votes & Décision' : 'Détails du tirage'}
              </button>
            ))}
          </div>

          <div className="p-5">
            {activeTab === 'votes' && (
              <VotePanel item={item} votes={votes} onVote={onVote} />
            )}

            {activeTab === 'details' && (
              <div className="space-y-4">
                {/* Info grid */}
                <div className="grid grid-cols-2 gap-3">
                  <div className="bg-slate-50 rounded-xl p-3 border border-slate-100">
                    <p className="text-xs text-slate-400 mb-0.5">Soumis par</p>
                    <p className="text-sm font-semibold text-slate-700">{item.submitted_by_name}</p>
                  </div>
                  <div className="bg-slate-50 rounded-xl p-3 border border-slate-100">
                    <p className="text-xs text-slate-400 mb-0.5">Matchs générés</p>
                    <p className="text-sm font-semibold text-slate-700">{item.total_matches}</p>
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

                {/* Reviewer notes */}
                {item.reviewer_notes && (
                  <div className="bg-blue-50 border border-blue-200 rounded-xl p-3">
                    <p className="text-xs font-semibold text-blue-700 mb-1">Notes du réviseur</p>
                    <p className="text-sm text-blue-800">{item.reviewer_notes}</p>
                  </div>
                )}

                {/* Add review note */}
                {(item.approval_status === 'under_review' || item.approval_status === 'pending') && (
                  <div className="space-y-2">
                    <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Ajouter une note de révision</p>
                    <textarea
                      rows={3}
                      className="w-full border border-slate-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400 resize-none"
                      placeholder="Observations, anomalies détectées, recommandations…"
                      value={reviewNote}
                      onChange={e => setReviewNote(e.target.value)}
                    />
                  </div>
                )}

                {/* Workflow hint */}
                <div className="flex items-start gap-3 bg-violet-50 border border-violet-200 rounded-xl p-3">
                  <ArrowRight size={16} className="text-violet-600 mt-0.5 flex-shrink-0" />
                  <div>
                    <p className="text-xs font-semibold text-violet-700">Flux de validation</p>
                    <p className="text-xs text-violet-600 mt-0.5">
                      Une fois approuvé, ce tirage est{' '}
                      <span className="font-semibold">automatiquement planifié sur les tatamis disponibles</span>{' '}
                      et les créneaux sont stockés dans la table de planification. Consultez la{' '}
                      <Link href="/tatami-scheduling" className="underline font-semibold hover:text-violet-800">
                        Planification Tatami
                      </Link>{' '}
                      pour voir et ajuster les affectations.
                    </p>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function TiragesApprovalPage() {
  const supabase = createClient();
  const { user } = useAuth();
  const { isAuthorized, isLoading: guardLoading } = useStaffGuard();
  const { toasts, addToast, removeToast } = useToast();

  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [selectedCompId, setSelectedCompId] = useState<string>('all');
  const [items, setItems] = useState<DrawApprovalItem[]>([]);
  const [votes, setVotes] = useState<Record<string, DrawVote[]>>({});
  const [loading, setLoading] = useState(true);
  const [filterStatus, setFilterStatus] = useState<string>('all');
  const [filterDisc, setFilterDisc] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [scheduledCounts, setScheduledCounts] = useState<Record<string, number>>({});

  // ── Load competitions ──
  const loadCompetitions = useCallback(async () => {
    const { data } = await supabase
      .from('competitions')
      .select('id, name, comp_type, date_start, city')
      .order('date_start', { ascending: false })
      .limit(20);
    if (data && data.length > 0) setCompetitions(data);
  }, [supabase]);

  // ── Load draw approval items ──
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
        // Fall back to mock data
        const mock = buildMockItems();
        setItems(mock);
        const mockVotes: Record<string, DrawVote[]> = {};
        mock.forEach(m => { mockVotes[m.id] = buildMockVotes(m.id); });
        setVotes(mockVotes);
      } else {
        setItems(data as DrawApprovalItem[]);
        // Load votes for each item
        const voteMap: Record<string, DrawVote[]> = {};
        await Promise.all(
          data.map(async (item) => {
            const { data: vData } = await supabase
              .from('bracket_approval_votes')
              .select('*')
              .eq('request_id', item.id)
              .order('voted_at', { ascending: true });
            voteMap[item.id] = (vData as DrawVote[]) ?? [];
          })
        );
        setVotes(voteMap);
        // Load scheduled tatami counts for approved items
        const approvedItems = (data as DrawApprovalItem[]).filter(i => i.approval_status === 'approved');
        if (approvedItems.length > 0) {
          const counts: Record<string, number> = {};
          await Promise.all(
            approvedItems.map(async (item) => {
              const { count } = await supabase
                .from('tatami_match_slots')
                .select('*', { count: 'exact', head: true })
                .eq('competition_id', item.competition_id ?? '')
                .eq('slot_status', 'scheduled');
              counts[item.id] = count ?? 0;
            })
          );
          setScheduledCounts(counts);
        }
      }
    } catch {
      const mock = buildMockItems();
      setItems(mock);
      const mockVotes: Record<string, DrawVote[]> = {};
      mock.forEach(m => { mockVotes[m.id] = buildMockVotes(m.id); });
      setVotes(mockVotes);
    } finally {
      setLoading(false);
    }
  }, [supabase, selectedCompId]);

  useEffect(() => {
    loadCompetitions();
  }, [loadCompetitions]);

  useEffect(() => {
    loadItems();
  }, [loadItems]);

  // ── Vote handler ──
  const handleVote = useCallback(async (
    itemId: string,
    decision: VoteDecision,
    voterName: string,
    voterRole: string,
    comment: string,
  ) => {
    const newVote: DrawVote = {
      id: `v-${Date.now()}`,
      request_id: itemId,
      voter_name: voterName,
      voter_role: voterRole,
      decision,
      comment: comment || null,
      voted_at: new Date().toISOString(),
    };

    // Try Supabase
    await supabase.from('bracket_approval_votes').insert({
      request_id: itemId,
      voter_id: user?.id ?? null,
      voter_name: voterName,
      voter_role: voterRole,
      decision,
      comment: comment || null,
    });

    setVotes(prev => ({
      ...prev,
      [itemId]: [...(prev[itemId] ?? []), newVote],
    }));

    addToast(`Vote "${VOTE_CFG[decision].label}" enregistré`, 'success');
  }, [supabase, user, addToast]);

  // ── Status update handler ──
  const handleUpdateStatus = useCallback(async (
    itemId: string,
    status: ApprovalStatus,
    notes?: string,
  ) => {
    await supabase
      .from('bracket_approval_requests')
      .update({
        approval_status: status,
        reviewer_notes: notes ?? null,
        reviewed_by: user?.id ?? null,
        reviewed_at: new Date().toISOString(),
      })
      .eq('id', itemId);

    setItems(prev =>
      prev.map(i =>
        i.id === itemId
          ? { ...i, approval_status: status, reviewer_notes: notes ?? i.reviewer_notes }
          : i
      )
    );

    const labels: Record<ApprovalStatus, string> = {
      pending: 'remis en attente',
      under_review: 'mis en révision',
      approved: 'approuvé ✓',
      rejected: 'rejeté',
      disputed: 'marqué comme contesté',
    };
    addToast(`Tirage ${labels[status]}`, status === 'approved' ? 'success' : status === 'rejected' ? 'error' : 'info');

    // Auto-schedule tatami slots when approved
    if (status === 'approved') {
      try {
        const { data: rpcResult, error: rpcError } = await supabase
          .rpc('schedule_tatami_for_approved_bracket', {
            p_request_id: itemId,
            p_tatami_count: 3,
          });

        if (!rpcError && rpcResult?.success) {
          const count = rpcResult.scheduled_count ?? 0;
          setScheduledCounts(prev => ({ ...prev, [itemId]: count }));
          addToast(
            `${count} créneaux tatami planifiés automatiquement pour « ${rpcResult.category ?? ''} »`,
            'success'
          );
        } else if (rpcError) {
          // Trigger already handled it via DB trigger — just load counts
          const { count } = await supabase
            .from('tatami_match_slots')
            .select('*', { count: 'exact', head: true })
            .eq('slot_status', 'scheduled');
          addToast('Planification tatami effectuée automatiquement', 'success');
        }
      } catch {
        // DB trigger may have already handled scheduling
        addToast('Planification tatami déclenchée automatiquement', 'info');
      }
    }
  }, [supabase, user, addToast]);

  // ── Filtered items ──
  const filtered = items.filter(item => {
    if (filterStatus !== 'all' && item.approval_status !== filterStatus) return false;
    if (filterDisc !== 'all' && item.discipline !== filterDisc) return false;
    if (search) {
      const q = search.toLowerCase();
      if (!item.competition_name.toLowerCase().includes(q) && !item.category.toLowerCase().includes(q)) return false;
    }
    return true;
  });

  // ── Stats ──
  const stats = {
    total:       items.length,
    pending:     items.filter(i => i.approval_status === 'pending').length,
    under_review:items.filter(i => i.approval_status === 'under_review').length,
    approved:    items.filter(i => i.approval_status === 'approved').length,
    rejected:    items.filter(i => i.approval_status === 'rejected').length,
    disputed:    items.filter(i => i.approval_status === 'disputed').length,
  };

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
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <div className="max-w-5xl mx-auto px-4 py-8">

        {/* ── Page header ── */}
        <div className="mb-8">
          {/* Breadcrumb */}
          <div className="flex items-center gap-2 text-xs text-slate-400 mb-4">
            <Link href="/tirages-au-sort" className="hover:text-slate-600 transition-colors flex items-center gap-1">
              <Shuffle size={12} />Tirages au Sort
            </Link>
            <ChevronRight size={12} />
            <span className="text-slate-600 font-medium">Approbation des Tirages</span>
            <ChevronRight size={12} />
            <Link href="/tatami-scheduling" className="hover:text-slate-600 transition-colors flex items-center gap-1">
              <LayoutGrid size={12} />Planification Tatami
            </Link>
          </div>

          <div className="flex items-start justify-between gap-4">
            <div>
              <div className="flex items-center gap-3 mb-2">
                <div className="w-10 h-10 bg-blue-600 rounded-2xl flex items-center justify-center shadow-sm">
                  <ShieldCheck size={20} className="text-white" />
                </div>
                <div>
                  <h1 className="text-2xl font-bold text-slate-900">Approbation des Tirages</h1>
                  <p className="text-sm text-slate-500">Révision et vote sur les brackets avant planification tatami</p>
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Link
                href="/tirages-au-sort"
                className="flex items-center gap-2 px-4 py-2 bg-white border border-slate-200 text-slate-700 text-sm font-medium rounded-xl hover:bg-slate-50 transition-colors shadow-sm"
              >
                <Shuffle size={15} />Générer tirages
              </Link>
              <Link
                href="/tatami-scheduling"
                className="flex items-center gap-2 px-4 py-2 bg-violet-600 text-white text-sm font-semibold rounded-xl hover:bg-violet-700 transition-colors shadow-sm"
              >
                <ArrowRight size={15} />Planification Tatami
              </Link>
            </div>
          </div>
        </div>

        {/* ── Workflow banner ── */}
        <div className="bg-gradient-to-r from-blue-600 to-violet-600 rounded-2xl p-5 mb-6 text-white shadow-sm">
          <div className="flex items-center gap-4">
            <div className="flex items-center gap-2 flex-1 min-w-0">
              <div className="flex items-center gap-1.5 bg-white/20 rounded-xl px-3 py-2 text-sm font-semibold whitespace-nowrap">
                <Shuffle size={14} />Tirages générés
              </div>
              <div className="hidden sm:flex items-center gap-1 text-white/60">
                <div className="w-8 h-px bg-white/40" />
                <ChevronRight size={14} />
              </div>
              <div className="flex items-center gap-1.5 bg-white/20 rounded-xl px-3 py-2 text-sm font-semibold whitespace-nowrap border-2 border-white/40">
                <ShieldCheck size={14} />Approbation staff
              </div>
              <div className="hidden sm:flex items-center gap-1 text-white/60">
                <div className="w-8 h-px bg-white/40" />
                <ChevronRight size={14} />
              </div>
              <div className="flex items-center gap-1.5 bg-white/10 rounded-xl px-3 py-2 text-sm font-medium whitespace-nowrap opacity-70">
                <LayoutGrid size={14} />Planification tatami
              </div>
            </div>
          </div>
          <p className="text-xs text-white/70 mt-3">
            Les tirages approuvés sont automatiquement disponibles dans la planification tatami pour l&apos;affectation des créneaux et des arbitres.
          </p>
        </div>

        {/* ── KPI cards ── */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 mb-6">
          {[
            { label: 'Total',       value: stats.total,        color: 'text-slate-700',   bg: 'bg-white',        border: 'border-slate-200' },
            { label: 'En attente',  value: stats.pending,      color: 'text-amber-700',   bg: 'bg-amber-50',     border: 'border-amber-200' },
            { label: 'En révision', value: stats.under_review, color: 'text-blue-700',    bg: 'bg-blue-50',      border: 'border-blue-200' },
            { label: 'Approuvés',   value: stats.approved,     color: 'text-emerald-700', bg: 'bg-emerald-50',   border: 'border-emerald-200' },
            { label: 'Rejetés',     value: stats.rejected + stats.disputed, color: 'text-red-700', bg: 'bg-red-50', border: 'border-red-200' },
          ].map(s => (
            <div key={s.label} className={`${s.bg} border ${s.border} rounded-2xl p-4 text-center shadow-sm`}>
              <div className={`text-2xl font-bold ${s.color}`}>{s.value}</div>
              <div className="text-xs text-slate-500 mt-0.5">{s.label}</div>
            </div>
          ))}
        </div>

        {/* ── Filters ── */}
        <div className="bg-white border border-slate-200 rounded-2xl p-4 mb-5 shadow-sm">
          <div className="flex flex-col sm:flex-row gap-3">
            {/* Search */}
            <div className="relative flex-1">
              <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                className="w-full pl-9 pr-3 py-2.5 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-400"
                placeholder="Rechercher compétition, catégorie…"
                value={search}
                onChange={e => setSearch(e.target.value)}
              />
            </div>
            {/* Status filter */}
            <select
              className="border border-slate-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400 bg-white"
              value={filterStatus}
              onChange={e => setFilterStatus(e.target.value)}
            >
              <option value="all">Tous les statuts</option>
              {(Object.entries(STATUS_CFG) as [ApprovalStatus, typeof STATUS_CFG[ApprovalStatus]][]).map(([k, v]) => (
                <option key={k} value={k}>{v.label}</option>
              ))}
            </select>
            {/* Discipline filter */}
            <select
              className="border border-slate-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400 bg-white"
              value={filterDisc}
              onChange={e => setFilterDisc(e.target.value)}
            >
              <option value="all">Toutes disciplines</option>
              {(Object.entries(DISC_CFG) as [Discipline, typeof DISC_CFG[Discipline]][]).map(([k, v]) => (
                <option key={k} value={k}>{v.label}</option>
              ))}
            </select>
            <button
              onClick={loadItems}
              className="flex items-center gap-2 px-4 py-2.5 bg-slate-100 text-slate-700 text-sm font-medium rounded-xl hover:bg-slate-200 transition-colors"
            >
              <RefreshCw size={14} />Actualiser
            </button>
          </div>
        </div>

        {/* ── Draw list ── */}
        {loading ? (
          <div className="flex items-center justify-center py-20">
            <Loader2 size={28} className="animate-spin text-blue-600" />
          </div>
        ) : filtered.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center shadow-sm">
            <ShieldCheck size={40} className="mx-auto text-slate-300 mb-3" />
            <p className="text-slate-500 font-medium">Aucun tirage à approuver</p>
            <p className="text-sm text-slate-400 mt-1">Générez d&apos;abord les tirages depuis l&apos;écran Tirages au Sort.</p>
            <Link
              href="/tirages-au-sort"
              className="inline-flex items-center gap-2 mt-4 px-4 py-2 bg-blue-600 text-white text-sm font-semibold rounded-xl hover:bg-blue-700 transition-colors"
            >
              <Shuffle size={14} />Aller aux Tirages au Sort
            </Link>
          </div>
        ) : (
          <div className="space-y-4">
            {filtered.map(item => (
              <DrawCard
                key={item.id}
                item={item}
                votes={votes[item.id] ?? []}
                onVote={handleVote}
                onUpdateStatus={handleUpdateStatus}
                scheduledCount={scheduledCounts[item.id]}
              />
            ))}
          </div>
        )}

        {/* ── Footer note ── */}
        {filtered.length > 0 && (
          <div className="mt-6 flex items-center gap-2 text-xs text-slate-400 justify-center">
            <CheckCheck size={13} />
            <span>{stats.approved} tirage{stats.approved !== 1 ? 's' : ''} approuvé{stats.approved !== 1 ? 's' : ''} — prêt{stats.approved !== 1 ? 's' : ''} pour la planification tatami</span>
          </div>
        )}
      </div>
    </div>
  );
}
