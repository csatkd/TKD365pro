'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { ShieldCheck, Clock, CheckCircle2, XCircle, AlertTriangle, MessageSquare, ChevronDown, ChevronUp, Eye, ThumbsUp, ThumbsDown, Minus, Send, RefreshCw, Flag, FileCheck, Swords, Star, Zap, Users, CheckCheck, AlertCircle, Search } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useStaffGuard } from '@/hooks/useStaffGuard';
import { alertBracketApproved, alertBracketRejected } from '@/lib/emailAlerts';

// ─── Types ────────────────────────────────────────────────────────────────────
type ApprovalStatus = 'pending' | 'under_review' | 'approved' | 'rejected' | 'disputed';
type DisputeStatus = 'open' | 'investigating' | 'resolved_upheld' | 'resolved_dismissed';
type DisputeType = 'score_error' | 'wrong_winner' | 'rule_violation' | 'technical_issue' | 'other';
type VoteDecision = 'approve' | 'reject' | 'abstain';
type Discipline = 'kyorugi' | 'poomsae' | 'casse';

interface ApprovalRequest {
  id: string;
  competition_id: string | null;
  competition_name: string;
  discipline: Discipline;
  category: string;
  submitted_by: string | null;
  submitted_by_name: string;
  approval_status: ApprovalStatus;
  total_matches: number;
  completed_matches: number;
  bracket_data: Record<string, unknown>;
  results_summary: Record<string, unknown>;
  reviewer_notes: string | null;
  reviewed_by: string | null;
  reviewed_by_name: string | null;
  reviewed_at: string | null;
  published_at: string | null;
  created_at: string;
  updated_at: string;
}

interface ApprovalVote {
  id: string;
  request_id: string;
  voter_id: string;
  voter_name: string;
  voter_role: string;
  decision: VoteDecision;
  comment: string | null;
  voted_at: string;
}

interface Dispute {
  id: string;
  request_id: string;
  match_id: string | null;
  match_description: string | null;
  dispute_type: DisputeType;
  dispute_status: DisputeStatus;
  raised_by: string | null;
  raised_by_name: string;
  raised_by_role: string;
  description: string;
  evidence_notes: string | null;
  resolution_notes: string | null;
  resolved_by: string | null;
  resolved_by_name: string | null;
  resolved_at: string | null;
  created_at: string;
}

// ─── Config Maps ──────────────────────────────────────────────────────────────
const approvalStatusConfig: Record<ApprovalStatus, { label: string; color: string; bg: string; icon: React.ReactNode }> = {
  pending:      { label: 'En attente',     color: 'text-slate-600',  bg: 'bg-slate-100',  icon: <Clock size={13} /> },
  under_review: { label: 'En révision',    color: 'text-blue-700',   bg: 'bg-blue-100',   icon: <Eye size={13} /> },
  approved:     { label: 'Approuvé',       color: 'text-emerald-700',bg: 'bg-emerald-100',icon: <CheckCircle2 size={13} /> },
  rejected:     { label: 'Rejeté',         color: 'text-red-700',    bg: 'bg-red-100',    icon: <XCircle size={13} /> },
  disputed:     { label: 'Contesté',       color: 'text-amber-700',  bg: 'bg-amber-100',  icon: <AlertTriangle size={13} /> },
};

const disputeStatusConfig: Record<DisputeStatus, { label: string; color: string; bg: string }> = {
  open:                  { label: 'Ouvert',           color: 'text-red-700',    bg: 'bg-red-100' },
  investigating:         { label: 'En investigation', color: 'text-amber-700',  bg: 'bg-amber-100' },
  resolved_upheld:       { label: 'Résolu — Confirmé',color: 'text-emerald-700',bg: 'bg-emerald-100' },
  resolved_dismissed:    { label: 'Résolu — Rejeté',  color: 'text-slate-600',  bg: 'bg-slate-100' },
};

const disputeTypeLabels: Record<DisputeType, string> = {
  score_error:      'Erreur de score',
  wrong_winner:     'Mauvais vainqueur',
  rule_violation:   'Violation de règle',
  technical_issue:  'Problème technique',
  other:            'Autre',
};

const disciplineConfig: Record<Discipline, { label: string; icon: React.ReactNode; color: string; bg: string; border: string }> = {
  kyorugi: { label: 'Kyorugi', icon: <Swords size={14} />, color: 'text-red-700',    bg: 'bg-red-50',    border: 'border-red-200' },
  poomsae: { label: 'Poomsae', icon: <Star size={14} />,   color: 'text-purple-700', bg: 'bg-purple-50', border: 'border-purple-200' },
  casse:   { label: 'Casse',   icon: <Zap size={14} />,    color: 'text-amber-700',  bg: 'bg-amber-50',  border: 'border-amber-200' },
};

const voteConfig: Record<VoteDecision, { label: string; color: string; bg: string; icon: React.ReactNode }> = {
  approve: { label: 'Approuver', color: 'text-emerald-700', bg: 'bg-emerald-100', icon: <ThumbsUp size={14} /> },
  reject:  { label: 'Rejeter',   color: 'text-red-700',     bg: 'bg-red-100',     icon: <ThumbsDown size={14} /> },
  abstain: { label: 'Abstention',color: 'text-slate-600',   bg: 'bg-slate-100',   icon: <Minus size={14} /> },
};

// ─── Dispute Modal ────────────────────────────────────────────────────────────
function DisputeModal({
  requestId,
  onClose,
  onSubmit,
}: {
  requestId: string;
  onClose: () => void;
  onSubmit: (data: Partial<Dispute>) => Promise<void>;
}) {
  const [form, setForm] = useState({
    match_description: '',
    dispute_type: 'score_error' as DisputeType,
    description: '',
    evidence_notes: '',
    raised_by_name: '',
    raised_by_role: '',
  });
  const [loading, setLoading] = useState(false);

  const handleSubmit = async () => {
    if (!form.description.trim() || !form.raised_by_name.trim()) return;
    setLoading(true);
    await onSubmit({ ...form, request_id: requestId });
    setLoading(false);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
          <div className="flex items-center gap-2">
            <Flag size={18} className="text-amber-600" />
            <h3 className="font-semibold text-slate-800 text-base">Soumettre une contestation</h3>
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600 transition-colors">
            <XCircle size={20} />
          </button>
        </div>
        <div className="p-6 space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Nom du contestataire *</label>
              <input
                className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-400"
                placeholder="Nom complet"
                value={form.raised_by_name}
                onChange={e => setForm(f => ({ ...f, raised_by_name: e.target.value }))}
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Rôle</label>
              <input
                className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-400"
                placeholder="Coach, Arbitre…"
                value={form.raised_by_role}
                onChange={e => setForm(f => ({ ...f, raised_by_role: e.target.value }))}
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Type de contestation</label>
            <select
              className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-400"
              value={form.dispute_type}
              onChange={e => setForm(f => ({ ...f, dispute_type: e.target.value as DisputeType }))}
            >
              {(Object.entries(disputeTypeLabels) as [DisputeType, string][]).map(([k, v]) => (
                <option key={k} value={k}>{v}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Match concerné</label>
            <input
              className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-400"
              placeholder="Ex: Finale -68kg H, Match 7"
              value={form.match_description}
              onChange={e => setForm(f => ({ ...f, match_description: e.target.value }))}
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Description de la contestation *</label>
            <textarea
              rows={3}
              className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-400 resize-none"
              placeholder="Décrivez précisément le problème constaté…"
              value={form.description}
              onChange={e => setForm(f => ({ ...f, description: e.target.value }))}
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Éléments de preuve</label>
            <textarea
              rows={2}
              className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-400 resize-none"
              placeholder="Vidéo, témoins, documents…"
              value={form.evidence_notes}
              onChange={e => setForm(f => ({ ...f, evidence_notes: e.target.value }))}
            />
          </div>
        </div>
        <div className="flex justify-end gap-3 px-6 py-4 border-t border-slate-100">
          <button onClick={onClose} className="px-4 py-2 text-sm text-slate-600 hover:text-slate-800 transition-colors">Annuler</button>
          <button
            onClick={handleSubmit}
            disabled={loading || !form.description.trim() || !form.raised_by_name.trim()}
            className="flex items-center gap-2 px-5 py-2 bg-amber-600 text-white text-sm font-medium rounded-lg hover:bg-amber-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
          >
            {loading ? <RefreshCw size={14} className="animate-spin" /> : <Send size={14} />}
            Soumettre
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Vote Panel ───────────────────────────────────────────────────────────────
function VotePanel({
  requestId,
  votes,
  onVote,
}: {
  requestId: string;
  votes: ApprovalVote[];
  onVote: (requestId: string, decision: VoteDecision, comment: string) => Promise<void>;
}) {
  const [decision, setDecision] = useState<VoteDecision>('approve');
  const [comment, setComment] = useState('');
  const [voterName, setVoterName] = useState('');
  const [loading, setLoading] = useState(false);

  const approveCount = votes.filter(v => v.decision === 'approve').length;
  const rejectCount = votes.filter(v => v.decision === 'reject').length;
  const abstainCount = votes.filter(v => v.decision === 'abstain').length;

  const handleVote = async () => {
    if (!voterName.trim()) return;
    setLoading(true);
    await onVote(requestId, decision, comment);
    setComment('');
    setLoading(false);
  };

  return (
    <div className="space-y-4">
      {/* Vote tally */}
      <div className="flex gap-3">
        <div className="flex-1 bg-emerald-50 border border-emerald-200 rounded-xl p-3 text-center">
          <div className="text-2xl font-bold text-emerald-700">{approveCount}</div>
          <div className="text-xs text-emerald-600 mt-0.5">Approbations</div>
        </div>
        <div className="flex-1 bg-red-50 border border-red-200 rounded-xl p-3 text-center">
          <div className="text-2xl font-bold text-red-700">{rejectCount}</div>
          <div className="text-xs text-red-600 mt-0.5">Rejets</div>
        </div>
        <div className="flex-1 bg-slate-50 border border-slate-200 rounded-xl p-3 text-center">
          <div className="text-2xl font-bold text-slate-600">{abstainCount}</div>
          <div className="text-xs text-slate-500 mt-0.5">Abstentions</div>
        </div>
      </div>

      {/* Existing votes */}
      {votes.length > 0 && (
        <div className="space-y-2">
          <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Votes enregistrés</p>
          {votes.map(v => {
            const cfg = voteConfig[v.decision];
            return (
              <div key={v.id} className="flex items-start gap-3 p-3 bg-slate-50 rounded-xl border border-slate-100">
                <span className={`flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${cfg.bg} ${cfg.color}`}>
                  {cfg.icon}{cfg.label}
                </span>
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-semibold text-slate-700">{v.voter_name} <span className="font-normal text-slate-400">— {v.voter_role}</span></p>
                  {v.comment && <p className="text-xs text-slate-500 mt-0.5 line-clamp-2">{v.comment}</p>}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Cast vote */}
      <div className="border border-slate-200 rounded-xl p-4 space-y-3 bg-white">
        <p className="text-xs font-semibold text-slate-600 uppercase tracking-wide">Soumettre votre vote</p>
        <input
          className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400"
          placeholder="Votre nom"
          value={voterName}
          onChange={e => setVoterName(e.target.value)}
        />
        <div className="flex gap-2">
          {(['approve', 'reject', 'abstain'] as VoteDecision[]).map(d => {
            const cfg = voteConfig[d];
            return (
              <button
                key={d}
                onClick={() => setDecision(d)}
                className={`flex-1 flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-medium border transition-all ${
                  decision === d
                    ? `${cfg.bg} ${cfg.color} border-current shadow-sm`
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
          onClick={handleVote}
          disabled={loading || !voterName.trim()}
          className="w-full flex items-center justify-center gap-2 py-2.5 bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
        >
          {loading ? <RefreshCw size={14} className="animate-spin" /> : <Send size={14} />}
          Enregistrer le vote
        </button>
      </div>
    </div>
  );
}

// ─── Dispute Resolution Panel ─────────────────────────────────────────────────
function DisputeResolutionPanel({
  dispute,
  onResolve,
}: {
  dispute: Dispute;
  onResolve: (disputeId: string, status: 'resolved_upheld' | 'resolved_dismissed', notes: string) => Promise<void>;
}) {
  const [notes, setNotes] = useState('');
  const [loading, setLoading] = useState(false);
  const cfg = disputeStatusConfig[dispute.dispute_status];

  const handleResolve = async (status: 'resolved_upheld' | 'resolved_dismissed') => {
    setLoading(true);
    await onResolve(dispute.id, status, notes);
    setLoading(false);
  };

  return (
    <div className="border border-amber-200 rounded-xl bg-amber-50 p-4 space-y-3">
      <div className="flex items-start justify-between gap-3">
        <div className="flex-1">
          <div className="flex items-center gap-2 mb-1">
            <span className={`flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${cfg.bg} ${cfg.color}`}>
              {cfg.label}
            </span>
            <span className="text-xs text-slate-500">{disputeTypeLabels[dispute.dispute_type]}</span>
          </div>
          {dispute.match_description && (
            <p className="text-xs font-semibold text-slate-700 mb-1">{dispute.match_description}</p>
          )}
          <p className="text-xs text-slate-600">{dispute.description}</p>
          {dispute.evidence_notes && (
            <p className="text-xs text-slate-500 mt-1 italic">Preuves: {dispute.evidence_notes}</p>
          )}
          <p className="text-xs text-slate-400 mt-1">
            Soulevé par <span className="font-medium text-slate-600">{dispute.raised_by_name}</span>
            {dispute.raised_by_role && ` (${dispute.raised_by_role})`}
          </p>
        </div>
      </div>

      {dispute.dispute_status !== 'resolved_upheld' && dispute.dispute_status !== 'resolved_dismissed' && (
        <div className="space-y-2 pt-2 border-t border-amber-200">
          <textarea
            rows={2}
            className="w-full border border-amber-200 rounded-lg px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-amber-400 resize-none"
            placeholder="Notes de résolution…"
            value={notes}
            onChange={e => setNotes(e.target.value)}
          />
          <div className="flex gap-2">
            <button
              onClick={() => handleResolve('resolved_upheld')}
              disabled={loading}
              className="flex-1 flex items-center justify-center gap-1.5 py-2 bg-emerald-600 text-white text-xs font-medium rounded-lg hover:bg-emerald-700 disabled:opacity-50 transition-colors"
            >
              <CheckCircle2 size={13} /> Contestation confirmée
            </button>
            <button
              onClick={() => handleResolve('resolved_dismissed')}
              disabled={loading}
              className="flex-1 flex items-center justify-center gap-1.5 py-2 bg-slate-600 text-white text-xs font-medium rounded-lg hover:bg-slate-700 disabled:opacity-50 transition-colors"
            >
              <XCircle size={13} /> Contestation rejetée
            </button>
          </div>
        </div>
      )}

      {dispute.resolution_notes && (
        <div className="pt-2 border-t border-amber-200">
          <p className="text-xs text-slate-500 italic">Résolution: {dispute.resolution_notes}</p>
          {dispute.resolved_by_name && (
            <p className="text-xs text-slate-400 mt-0.5">Par {dispute.resolved_by_name}</p>
          )}
        </div>
      )}
    </div>
  );
}

// ─── Request Card ─────────────────────────────────────────────────────────────
function RequestCard({
  request,
  votes,
  disputes,
  onVote,
  onDispute,
  onResolveDispute,
  onUpdateStatus,
}: {
  request: ApprovalRequest;
  votes: ApprovalVote[];
  disputes: Dispute[];
  onVote: (requestId: string, decision: VoteDecision, comment: string) => Promise<void>;
  onDispute: (requestId: string) => void;
  onResolveDispute: (disputeId: string, status: 'resolved_upheld' | 'resolved_dismissed', notes: string) => Promise<void>;
  onUpdateStatus: (requestId: string, status: ApprovalStatus, notes?: string) => Promise<void>;
}) {
  const [expanded, setExpanded] = useState(false);
  const [activeTab, setActiveTab] = useState<'votes' | 'disputes'>('votes');
  const [statusLoading, setStatusLoading] = useState(false);

  const statusCfg = approvalStatusConfig[request.approval_status];
  const discCfg = disciplineConfig[request.discipline];
  const completionPct = request.total_matches > 0
    ? Math.round((request.completed_matches / request.total_matches) * 100)
    : 0;

  const handlePublish = async () => {
    setStatusLoading(true);
    await onUpdateStatus(request.id, 'approved');
    setStatusLoading(false);
  };

  const handleReject = async () => {
    setStatusLoading(true);
    await onUpdateStatus(request.id, 'rejected');
    setStatusLoading(false);
  };

  const handleStartReview = async () => {
    setStatusLoading(true);
    await onUpdateStatus(request.id, 'under_review');
    setStatusLoading(false);
  };

  return (
    <div className={`bg-white rounded-2xl border shadow-sm overflow-hidden transition-all ${
      request.approval_status === 'disputed' ? 'border-amber-300' :
      request.approval_status === 'approved' ? 'border-emerald-200' :
      request.approval_status === 'rejected'? 'border-red-200' : 'border-slate-200'
    }`}>
      {/* Header */}
      <div className="p-5">
        <div className="flex items-start justify-between gap-4">
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap mb-2">
              <span className={`flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold border ${discCfg.bg} ${discCfg.color} ${discCfg.border}`}>
                {discCfg.icon}{discCfg.label}
              </span>
              <span className={`flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold ${statusCfg.bg} ${statusCfg.color}`}>
                {statusCfg.icon}{statusCfg.label}
              </span>
              {disputes.length > 0 && (
                <span className="flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-amber-100 text-amber-700">
                  <Flag size={11} />{disputes.length} contestation{disputes.length > 1 ? 's' : ''}
                </span>
              )}
            </div>
            <h3 className="font-bold text-slate-800 text-base leading-tight">{request.competition_name}</h3>
            <p className="text-sm text-slate-500 mt-0.5">{request.category}</p>
          </div>
          <button
            onClick={() => setExpanded(e => !e)}
            className="flex-shrink-0 p-2 rounded-xl hover:bg-slate-100 text-slate-400 hover:text-slate-600 transition-colors"
          >
            {expanded ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
          </button>
        </div>

        {/* Progress bar */}
        <div className="mt-4">
          <div className="flex justify-between text-xs text-slate-500 mb-1.5">
            <span>{request.completed_matches}/{request.total_matches} matchs complétés</span>
            <span className="font-semibold">{completionPct}%</span>
          </div>
          <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
            <div
              className={`h-full rounded-full transition-all ${completionPct === 100 ? 'bg-emerald-500' : 'bg-blue-500'}`}
              style={{ width: `${completionPct}%` }}
            />
          </div>
        </div>

        {/* Quick stats */}
        <div className="flex items-center gap-4 mt-3 text-xs text-slate-500">
          <span className="flex items-center gap-1"><Users size={12} />{votes.length} vote{votes.length !== 1 ? 's' : ''}</span>
          <span className="flex items-center gap-1"><MessageSquare size={12} />{disputes.length} contestation{disputes.length !== 1 ? 's' : ''}</span>
          <span className="ml-auto">Soumis par <span className="font-medium text-slate-700">{request.submitted_by_name}</span></span>
        </div>

        {/* Action buttons */}
        {request.approval_status !== 'approved' && (
          <div className="flex gap-2 mt-4">
            {request.approval_status === 'pending' && (
              <button
                onClick={handleStartReview}
                disabled={statusLoading}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-blue-600 text-white text-xs font-medium rounded-lg hover:bg-blue-700 disabled:opacity-50 transition-colors"
              >
                <Eye size={13} />Démarrer révision
              </button>
            )}
            {(request.approval_status === 'under_review') && (
              <>
                <button
                  onClick={handlePublish}
                  disabled={statusLoading || disputes.some(d => d.dispute_status === 'open' || d.dispute_status === 'investigating')}
                  className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 text-white text-xs font-medium rounded-lg hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                  title={disputes.some(d => d.dispute_status === 'open' || d.dispute_status === 'investigating') ? 'Résolvez les contestations en cours avant de publier' : ''}
                >
                  <CheckCheck size={13} />Approuver & Publier
                </button>
                <button
                  onClick={handleReject}
                  disabled={statusLoading}
                  className="flex items-center gap-1.5 px-3 py-1.5 bg-red-100 text-red-700 text-xs font-medium rounded-lg hover:bg-red-200 disabled:opacity-50 transition-colors"
                >
                  <XCircle size={13} />Rejeter
                </button>
              </>
            )}
            {request.approval_status === 'disputed' && (
              <button
                onClick={handleStartReview}
                disabled={statusLoading}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-blue-600 text-white text-xs font-medium rounded-lg hover:bg-blue-700 disabled:opacity-50 transition-colors"
              >
                <Eye size={13} />Reprendre révision
              </button>
            )}
            <button
              onClick={() => { setExpanded(true); onDispute(request.id); }}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-amber-100 text-amber-700 text-xs font-medium rounded-lg hover:bg-amber-200 transition-colors"
            >
              <Flag size={13} />Contester
            </button>
          </div>
        )}

        {request.approval_status === 'approved' && request.published_at && (
          <div className="flex items-center gap-2 mt-3 px-3 py-2 bg-emerald-50 rounded-xl border border-emerald-200">
            <CheckCircle2 size={14} className="text-emerald-600" />
            <span className="text-xs text-emerald-700 font-medium">
              Publié le {new Date(request.published_at).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' })}
            </span>
          </div>
        )}
      </div>

      {/* Expanded panel */}
      {expanded && (
        <div className="border-t border-slate-100">
          {/* Tabs */}
          <div className="flex border-b border-slate-100">
            {(['votes', 'disputes'] as const).map(tab => (
              <button
                key={tab}
                onClick={() => setActiveTab(tab)}
                className={`flex-1 py-3 text-xs font-semibold transition-colors ${
                  activeTab === tab
                    ? 'text-blue-700 border-b-2 border-blue-600 bg-blue-50/50' :'text-slate-500 hover:text-slate-700'
                }`}
              >
                {tab === 'votes' ? `Votes (${votes.length})` : `Contestations (${disputes.length})`}
              </button>
            ))}
          </div>

          <div className="p-5">
            {activeTab === 'votes' && (
              <VotePanel requestId={request.id} votes={votes} onVote={onVote} />
            )}
            {activeTab === 'disputes' && (
              <div className="space-y-3">
                {disputes.length === 0 ? (
                  <div className="text-center py-8 text-slate-400">
                    <AlertCircle size={32} className="mx-auto mb-2 opacity-40" />
                    <p className="text-sm">Aucune contestation pour ce tableau</p>
                  </div>
                ) : (
                  disputes.map(d => (
                    <DisputeResolutionPanel key={d.id} dispute={d} onResolve={onResolveDispute} />
                  ))
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────
export default function BracketApprovalGatePage() {
  const { user } = useAuth();
  const { isAuthorized, isLoading: guardLoading } = useStaffGuard();
  const supabase = createClient();

  const [requests, setRequests] = useState<ApprovalRequest[]>([]);
  const [votes, setVotes] = useState<Record<string, ApprovalVote[]>>({});
  const [disputes, setDisputes] = useState<Record<string, Dispute[]>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filterStatus, setFilterStatus] = useState<ApprovalStatus | 'all'>('all');
  const [filterDiscipline, setFilterDiscipline] = useState<Discipline | 'all'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [disputeModalFor, setDisputeModalFor] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const { data: reqData, error: reqErr } = await supabase
        .from('bracket_approval_requests')
        .select('*')
        .order('created_at', { ascending: false });
      if (reqErr) throw reqErr;

      const { data: voteData, error: voteErr } = await supabase
        .from('bracket_approval_votes')
        .select('*')
        .order('voted_at', { ascending: true });
      if (voteErr) throw voteErr;

      const { data: dispData, error: dispErr } = await supabase
        .from('bracket_disputes')
        .select('*')
        .order('created_at', { ascending: false });
      if (dispErr) throw dispErr;

      setRequests((reqData as ApprovalRequest[]) || []);

      const voteMap: Record<string, ApprovalVote[]> = {};
      for (const v of (voteData as ApprovalVote[]) || []) {
        if (!voteMap[v.request_id]) voteMap[v.request_id] = [];
        voteMap[v.request_id].push(v);
      }
      setVotes(voteMap);

      const dispMap: Record<string, Dispute[]> = {};
      for (const d of (dispData as Dispute[]) || []) {
        if (!dispMap[d.request_id]) dispMap[d.request_id] = [];
        dispMap[d.request_id].push(d);
      }
      setDisputes(dispMap);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Erreur de chargement');
    } finally {
      setLoading(false);
    }
  }, [supabase]);

  useEffect(() => { loadData(); }, [loadData]);

  const handleVote = async (requestId: string, decision: VoteDecision, comment: string) => {
    const { error } = await supabase.from('bracket_approval_votes').upsert({
      request_id: requestId,
      voter_id: user?.id ?? null,
      voter_name: user?.email ?? 'Arbitre',
      voter_role: 'Arbitre',
      decision,
      comment: comment || null,
    }, { onConflict: 'request_id,voter_id' });
    if (!error) await loadData();
  };

  const handleSubmitDispute = async (data: Partial<Dispute>) => {
    const { error: dispErr } = await supabase.from('bracket_disputes').insert({
      request_id: data.request_id,
      match_description: data.match_description || null,
      dispute_type: data.dispute_type ?? 'other',
      dispute_status: 'open',
      raised_by: user?.id ?? null,
      raised_by_name: data.raised_by_name ?? '',
      raised_by_role: data.raised_by_role ?? '',
      description: data.description ?? '',
      evidence_notes: data.evidence_notes || null,
    });
    if (!dispErr) {
      // Mark request as disputed
      await supabase.from('bracket_approval_requests')
        .update({ approval_status: 'disputed', updated_at: new Date().toISOString() })
        .eq('id', data.request_id);
      await loadData();
    }
  };

  const handleResolveDispute = async (
    disputeId: string,
    status: 'resolved_upheld' | 'resolved_dismissed',
    notes: string
  ) => {
    const { error } = await supabase.from('bracket_disputes').update({
      dispute_status: status,
      resolution_notes: notes || null,
      resolved_by: user?.id ?? null,
      resolved_by_name: user?.email ?? 'Staff',
      resolved_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    }).eq('id', disputeId);
    if (!error) await loadData();
  };

  const handleUpdateStatus = async (requestId: string, status: ApprovalStatus, notes?: string) => {
    const update: Partial<ApprovalRequest> = {
      approval_status: status,
      updated_at: new Date().toISOString(),
    };
    if (notes) update.reviewer_notes = notes;
    if (status === 'approved') update.published_at = new Date().toISOString();
    if (status === 'approved' || status === 'rejected') {
      update.reviewed_by = user?.id ?? null;
      update.reviewed_by_name = user?.email ?? 'Staff';
      update.reviewed_at = new Date().toISOString();
    }
    const { error } = await supabase.from('bracket_approval_requests').update(update).eq('id', requestId);
    if (!error) {
      // Send email notification for approval or rejection
      const req = requests.find(r => r.id === requestId);
      if (req) {
        const reviewerName = user?.email ?? 'Staff fédéral';
        const disciplineLabels: Record<string, string> = {
          kyorugi: 'Kyorugi',
          poomsae: 'Poomsae',
          casse: 'Casse',
        };
        const disciplineLabel = disciplineLabels[req.discipline] || req.discipline;
        if (status === 'approved') {
          alertBracketApproved({
            competitionName: req.competition_name,
            discipline: disciplineLabel,
            category: req.category,
            reviewedBy: reviewerName,
            publishedAt: new Date().toLocaleDateString('fr-FR'),
          });

          // ── Auto-advance workflow to 'tatami' when bracket is approved ──────
          if (req.competition_id) {
            try {
              const res = await fetch('/api/competition/workflow-transition', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  competition_id: req.competition_id,
                  target_phase: 'tatami',
                  notes: `Avancement automatique suite à l'approbation du bracket "${req.category}" (${disciplineLabel}) par ${reviewerName}`,
                }),
              });
              const json = await res.json();
              if (!res.ok && json?.error) {
                // Non-blocking: log but don't block the approval UI
                console.warn('[workflow-transition] Auto-advance to tatami skipped:', json.error);
              }
            } catch (transitionErr) {
              console.warn('[workflow-transition] Auto-advance request failed:', transitionErr);
            }
          }
        } else if (status === 'rejected') {
          alertBracketRejected({
            competitionName: req.competition_name,
            discipline: disciplineLabel,
            category: req.category,
            reviewedBy: reviewerName,
            notes: notes,
          });
        }
      }
      await loadData();
    }
  };

  // Filtered requests
  const filtered = requests.filter(r => {
    if (filterStatus !== 'all' && r.approval_status !== filterStatus) return false;
    if (filterDiscipline !== 'all' && r.discipline !== filterDiscipline) return false;
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      if (!r.competition_name.toLowerCase().includes(q) && !r.category.toLowerCase().includes(q)) return false;
    }
    return true;
  });

  // Summary counts
  const counts = {
    pending: requests.filter(r => r.approval_status === 'pending').length,
    under_review: requests.filter(r => r.approval_status === 'under_review').length,
    approved: requests.filter(r => r.approval_status === 'approved').length,
    rejected: requests.filter(r => r.approval_status === 'rejected').length,
    disputed: requests.filter(r => r.approval_status === 'disputed').length,
  };

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <div className="max-w-5xl mx-auto px-4 py-8">
        {/* Page header */}
        <div className="mb-8">
          <div className="flex items-center gap-3 mb-2">
            <div className="p-2.5 bg-blue-600 rounded-xl">
              <ShieldCheck size={22} className="text-white" />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-slate-900">Validation des Tableaux</h1>
              <p className="text-sm text-slate-500">Portail de vérification arbitrale et résolution des contestations</p>
            </div>
          </div>
        </div>

        {/* KPI strip */}
        <div className="grid grid-cols-5 gap-3 mb-6">
          {([
            { key: 'pending',      label: 'En attente',  color: 'text-slate-700',  bg: 'bg-white',        border: 'border-slate-200' },
            { key: 'under_review', label: 'En révision', color: 'text-blue-700',   bg: 'bg-blue-50',      border: 'border-blue-200' },
            { key: 'approved',     label: 'Approuvés',   color: 'text-emerald-700',bg: 'bg-emerald-50',   border: 'border-emerald-200' },
            { key: 'rejected',     label: 'Rejetés',     color: 'text-red-700',    bg: 'bg-red-50',       border: 'border-red-200' },
            { key: 'disputed',     label: 'Contestés',   color: 'text-amber-700',  bg: 'bg-amber-50',     border: 'border-amber-200' },
          ] as const).map(({ key, label, color, bg, border }) => (
            <button
              key={key}
              onClick={() => setFilterStatus(filterStatus === key ? 'all' : key)}
              className={`rounded-xl border p-3 text-center transition-all ${bg} ${border} ${filterStatus === key ? 'ring-2 ring-offset-1 ring-blue-400' : 'hover:shadow-sm'}`}
            >
              <div className={`text-2xl font-bold ${color}`}>{counts[key]}</div>
              <div className={`text-xs mt-0.5 ${color} opacity-80`}>{label}</div>
            </button>
          ))}
        </div>

        {/* Filters */}
        <div className="flex flex-wrap gap-3 mb-6">
          <div className="relative flex-1 min-w-48">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              className="w-full pl-9 pr-4 py-2.5 bg-white border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-400"
              placeholder="Rechercher compétition, catégorie…"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
            />
          </div>
          <select
            className="px-4 py-2.5 bg-white border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-400"
            value={filterDiscipline}
            onChange={e => setFilterDiscipline(e.target.value as Discipline | 'all')}
          >
            <option value="all">Toutes disciplines</option>
            <option value="kyorugi">Kyorugi</option>
            <option value="poomsae">Poomsae</option>
            <option value="casse">Casse</option>
          </select>
          <button
            onClick={loadData}
            className="flex items-center gap-2 px-4 py-2.5 bg-white border border-slate-200 rounded-xl text-sm text-slate-600 hover:bg-slate-50 transition-colors"
          >
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
            Actualiser
          </button>
        </div>

        {/* Content */}
        {error && (
          <div className="flex items-center gap-3 p-4 bg-red-50 border border-red-200 rounded-xl mb-6 text-sm text-red-700">
            <AlertCircle size={16} />
            {error}
          </div>
        )}

        {loading ? (
          <div className="space-y-4">
            {[1, 2, 3].map(i => (
              <div key={i} className="bg-white rounded-2xl border border-slate-200 p-5 animate-pulse">
                <div className="h-4 bg-slate-200 rounded w-1/3 mb-3" />
                <div className="h-3 bg-slate-100 rounded w-1/2 mb-2" />
                <div className="h-2 bg-slate-100 rounded w-full" />
              </div>
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="text-center py-16 bg-white rounded-2xl border border-slate-200">
            <FileCheck size={48} className="mx-auto mb-4 text-slate-300" />
            <p className="text-slate-500 font-medium">Aucune demande de validation trouvée</p>
            <p className="text-slate-400 text-sm mt-1">
              {requests.length === 0
                ? 'Les tableaux soumis pour validation apparaîtront ici' :'Modifiez les filtres pour voir plus de résultats'}
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {filtered.map(req => (
              <RequestCard
                key={req.id}
                request={req}
                votes={votes[req.id] ?? []}
                disputes={disputes[req.id] ?? []}
                onVote={handleVote}
                onDispute={setDisputeModalFor}
                onResolveDispute={handleResolveDispute}
                onUpdateStatus={handleUpdateStatus}
              />
            ))}
          </div>
        )}
      </div>

      {/* Dispute modal */}
      {disputeModalFor && (
        <DisputeModal
          requestId={disputeModalFor}
          onClose={() => setDisputeModalFor(null)}
          onSubmit={handleSubmitDispute}
        />
      )}
    </div>
  );
}
