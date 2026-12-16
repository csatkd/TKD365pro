'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { useAuth } from '@/contexts/AuthContext';
import { useStaffGuard } from '@/hooks/useStaffGuard';
import { CheckCircle2, XCircle, Clock, Eye, Edit2, Send, FileCheck, Shield, Search, RefreshCw, History, Pen, Flag, ArrowRight, CheckCheck, X, BarChart2,  } from 'lucide-react';
import { alertMedalistResult } from '@/lib/emailAlerts';

// ─── Types ────────────────────────────────────────────────────────────────────

type ValidationStatus = 'pending_review' | 'under_review' | 'validated' | 'rejected' | 'published';
type TabKey = 'pending' | 'validated' | 'published' | 'audit';
type AuditAction =
  | 'submitted_for_review' | 'review_started' | 'score_corrected'
  | 'winner_overridden'| 'protest_noted' | 'validated' | 'rejected' |'signature_applied' | 'published' | 'unpublished';

interface MatchResult {
  id: string;
  competition_id: string | null;
  match_number: number;
  athlete_red_name: string;
  athlete_blue_name: string;
  athlete_red_club: string | null;
  athlete_blue_club: string | null;
  score_red: number;
  score_blue: number;
  penalties_red: number;
  penalties_blue: number;
  winner_side: string | null;
  category: string;
  stage: string;
  event_type: string;
  competition_name: string | null;
  created_at: string;
  updated_at: string;
}

interface Validation {
  id: string;
  match_score_id: string;
  competition_id: string | null;
  snapshot_red_name: string;
  snapshot_blue_name: string;
  snapshot_red_club: string | null;
  snapshot_blue_club: string | null;
  snapshot_score_red: number;
  snapshot_score_blue: number;
  snapshot_penalties_red: number;
  snapshot_penalties_blue: number;
  snapshot_winner_side: string | null;
  snapshot_category: string | null;
  snapshot_stage: string | null;
  snapshot_event_type: string | null;
  corrected_score_red: number | null;
  corrected_score_blue: number | null;
  corrected_penalties_red: number | null;
  corrected_penalties_blue: number | null;
  corrected_winner_side: string | null;
  correction_reason: string | null;
  validation_status: ValidationStatus;
  reviewed_by: string | null;
  reviewed_at: string | null;
  review_notes: string | null;
  protest_flag: boolean;
  protest_notes: string | null;
  signed_by: string | null;
  signed_at: string | null;
  signature_hash: string | null;
  signer_name: string | null;
  signer_role: string | null;
  published_by: string | null;
  published_at: string | null;
  publication_notes: string | null;
  created_at: string;
  updated_at: string;
}

interface AuditEntry {
  id: string;
  validation_id: string | null;
  match_score_id: string | null;
  action: AuditAction;
  performed_by: string | null;
  performer_name: string | null;
  performer_role: string | null;
  old_status: ValidationStatus | null;
  new_status: ValidationStatus | null;
  field_changed: string | null;
  old_value: string | null;
  new_value: string | null;
  notes: string | null;
  created_at: string;
}

interface ReviewForm {
  corrected_score_red: string;
  corrected_score_blue: string;
  corrected_penalties_red: string;
  corrected_penalties_blue: string;
  corrected_winner_side: string;
  correction_reason: string;
  review_notes: string;
  protest_flag: boolean;
  protest_notes: string;
}

// ─── Constants ────────────────────────────────────────────────────────────────

const STATUS_CONFIG: Record<ValidationStatus, { label: string; color: string; icon: React.ReactNode }> = {
  pending_review: { label: 'En attente', color: 'bg-amber-50 text-amber-700 border-amber-200', icon: <Clock size={11} /> },
  under_review: { label: 'En cours', color: 'bg-blue-50 text-blue-700 border-blue-200', icon: <Eye size={11} /> },
  validated: { label: 'Validé', color: 'bg-emerald-50 text-emerald-700 border-emerald-200', icon: <CheckCircle2 size={11} /> },
  rejected: { label: 'Rejeté', color: 'bg-red-50 text-red-700 border-red-200', icon: <XCircle size={11} /> },
  published: { label: 'Publié', color: 'bg-purple-50 text-purple-700 border-purple-200', icon: <Send size={11} /> },
};

const AUDIT_ACTION_LABELS: Record<AuditAction, string> = {
  submitted_for_review: 'Soumis pour révision',
  review_started: 'Révision démarrée',
  score_corrected: 'Score corrigé',
  winner_overridden: 'Vainqueur modifié',
  protest_noted: 'Protestation enregistrée',
  validated: 'Résultat validé',
  rejected: 'Résultat rejeté',
  signature_applied: 'Signature apposée',
  published: 'Résultat publié',
  unpublished: 'Publication annulée',
};

const STAGE_LABELS: Record<string, string> = {
  poules: 'Poules', quarts: 'Quarts de finale',
  demis: 'Demi-finales', finale: 'Finale', petite_finale: 'Petite Finale',
};

function stageLabel(s: string) { return STAGE_LABELS[s] ?? s; }
function stageFromRoundName(roundName?: string | null) {
  const normalized = (roundName ?? '').trim().toLocaleLowerCase();
  if (normalized.includes('petite')) return 'petite_finale';
  if (normalized.includes('demi')) return 'demis';
  if (normalized.includes('quart')) return 'quarts';
  if (normalized.includes('final')) return 'finale';
  return 'poules';
}
function timeSince(iso: string) {
  const diff = Math.floor((Date.now() - new Date(iso).getTime()) / 1000);
  if (diff < 60) return `il y a ${diff}s`;
  if (diff < 3600) return `il y a ${Math.floor(diff / 60)}min`;
  if (diff < 86400) return `il y a ${Math.floor(diff / 3600)}h`;
  return new Date(iso).toLocaleString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

// ─── Sub-components ───────────────────────────────────────────────────────────

function StatusBadge({ status }: { status: ValidationStatus }) {
  const cfg = STATUS_CONFIG[status];
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-xs font-600 ${cfg.color}`}>
      {cfg.icon}{cfg.label}
    </span>
  );
}

function ScoreDisplay({
  redName, blueName, redClub, blueClub,
  scoreRed, scoreBlue, penRed, penBlue, winner,
  label, dimmed,
}: {
  redName: string; blueName: string; redClub?: string | null; blueClub?: string | null;
  scoreRed: number; scoreBlue: number; penRed: number; penBlue: number;
  winner?: string | null; label?: string; dimmed?: boolean;
}) {
  const redWon = winner === 'red';
  const blueWon = winner === 'blue';
  return (
    <div className={`rounded-xl border overflow-hidden ${dimmed ? 'opacity-60' : ''}`}>
      {label && (
        <div className="px-3 py-1.5 bg-slate-50 border-b text-xs font-600 text-slate-500 uppercase tracking-wide">{label}</div>
      )}
      <div className="grid grid-cols-[1fr_auto_1fr]">
        <div className={`p-3 text-center ${redWon ? 'bg-red-50' : 'bg-white'}`}>
          <div className="text-red-500 text-[10px] font-800 uppercase tracking-widest mb-1">🔴 Rouge</div>
          <div className="font-700 text-sm text-slate-800 truncate">{redName}</div>
          {redClub && <div className="text-slate-400 text-xs truncate">{redClub}</div>}
          <div className={`text-3xl font-900 font-mono mt-2 ${redWon ? 'text-red-600' : 'text-slate-700'}`}>{scoreRed}</div>
          {penRed > 0 && <div className="text-xs text-red-400 font-600 mt-0.5">GAM {penRed}</div>}
          {redWon && <div className="mt-1 text-xs text-amber-600 font-700">🏆 Vainqueur</div>}
        </div>
        <div className="flex items-center justify-center px-3 bg-slate-50 border-x">
          <span className="text-slate-300 font-700 text-sm">VS</span>
        </div>
        <div className={`p-3 text-center ${blueWon ? 'bg-blue-50' : 'bg-white'}`}>
          <div className="text-blue-500 text-[10px] font-800 uppercase tracking-widest mb-1">🔵 Bleu</div>
          <div className="font-700 text-sm text-slate-800 truncate">{blueName}</div>
          {blueClub && <div className="text-slate-400 text-xs truncate">{blueClub}</div>}
          <div className={`text-3xl font-900 font-mono mt-2 ${blueWon ? 'text-blue-600' : 'text-slate-700'}`}>{scoreBlue}</div>
          {penBlue > 0 && <div className="text-xs text-blue-400 font-600 mt-0.5">GAM {penBlue}</div>}
          {blueWon && <div className="mt-1 text-xs text-amber-600 font-700">🏆 Vainqueur</div>}
        </div>
      </div>
    </div>
  );
}

// ─── Review Modal ─────────────────────────────────────────────────────────────

function ReviewModal({
  validation,
  onClose,
  onSave,
  onValidate,
  onReject,
  onSign,
  onPublish,
  saving,
}: {
  validation: Validation;
  onClose: () => void;
  onSave: (v: Validation, form: ReviewForm) => Promise<void>;
  onValidate: (v: Validation, form: ReviewForm) => Promise<void>;
  onReject: (v: Validation, form: ReviewForm) => Promise<void>;
  onSign: (v: Validation) => Promise<void>;
  onPublish: (v: Validation, notes: string) => Promise<void>;
  saving: boolean;
}) {
  const [form, setForm] = useState<ReviewForm>({
    corrected_score_red: String(validation.corrected_score_red ?? validation.snapshot_score_red),
    corrected_score_blue: String(validation.corrected_score_blue ?? validation.snapshot_score_blue),
    corrected_penalties_red: String(validation.corrected_penalties_red ?? validation.snapshot_penalties_red),
    corrected_penalties_blue: String(validation.corrected_penalties_blue ?? validation.snapshot_penalties_blue),
    corrected_winner_side: validation.corrected_winner_side ?? validation.snapshot_winner_side ?? '',
    correction_reason: validation.correction_reason ?? '',
    review_notes: validation.review_notes ?? '',
    protest_flag: validation.protest_flag,
    protest_notes: validation.protest_notes ?? '',
  });
  const [pubNotes, setPubNotes] = useState(validation.publication_notes ?? '');
  const [activeSection, setActiveSection] = useState<'scores' | 'notes' | 'publish'>('scores');

  const hasCorrections =
    Number(form.corrected_score_red) !== validation.snapshot_score_red ||
    Number(form.corrected_score_blue) !== validation.snapshot_score_blue ||
    Number(form.corrected_penalties_red) !== validation.snapshot_penalties_red ||
    Number(form.corrected_penalties_blue) !== validation.snapshot_penalties_blue ||
    form.corrected_winner_side !== (validation.snapshot_winner_side ?? '');

  const canValidate = validation.validation_status === 'pending_review' || validation.validation_status === 'under_review';
  const canSign = validation.validation_status === 'validated' && !validation.signed_at;
  const canPublish = validation.validation_status === 'validated' && !!validation.signed_at;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b flex items-center justify-between bg-slate-50">
          <div>
            <h2 className="text-lg font-800 text-slate-900">Révision du Résultat</h2>
            <p className="text-sm text-slate-500 mt-0.5">
              {validation.snapshot_category && <span className="font-600">{validation.snapshot_category}</span>}
              {validation.snapshot_stage && <span> · {stageLabel(validation.snapshot_stage)}</span>}
            </p>
          </div>
          <div className="flex items-center gap-3">
            <StatusBadge status={validation.validation_status} />
            <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-200 transition-colors">
              <X size={18} className="text-slate-500" />
            </button>
          </div>
        </div>

        {/* Tabs */}
        <div className="flex border-b bg-white">
          {(['scores', 'notes', 'publish'] as const).map((s) => (
            <button
              key={s}
              onClick={() => setActiveSection(s)}
              className={`flex-1 py-3 text-sm font-600 transition-colors border-b-2 ${
                activeSection === s
                  ? 'border-blue-600 text-blue-700' :'border-transparent text-slate-500 hover:text-slate-700'
              }`}
            >
              {s === 'scores' ? 'Scores & Corrections' : s === 'notes' ? 'Notes & Protestation' : 'Signature & Publication'}
            </button>
          ))}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {activeSection === 'scores' && (
            <>
              {/* Original scores */}
              <ScoreDisplay
                label="Scores originaux (tableau de bord)"
                redName={validation.snapshot_red_name}
                blueName={validation.snapshot_blue_name}
                redClub={validation.snapshot_red_club}
                blueClub={validation.snapshot_blue_club}
                scoreRed={validation.snapshot_score_red}
                scoreBlue={validation.snapshot_score_blue}
                penRed={validation.snapshot_penalties_red}
                penBlue={validation.snapshot_penalties_blue}
                winner={validation.snapshot_winner_side}
                dimmed={hasCorrections}
              />

              {/* Correction fields */}
              <div className="rounded-xl border border-slate-200 overflow-hidden">
                <div className="px-4 py-2.5 bg-amber-50 border-b border-amber-100 flex items-center gap-2">
                  <Edit2 size={14} className="text-amber-600" />
                  <span className="text-xs font-700 text-amber-700 uppercase tracking-wide">Corrections (optionnel)</span>
                </div>
                <div className="p-4 grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-600 text-slate-600 mb-1">Score Rouge</label>
                    <input
                      type="number" min="0"
                      value={form.corrected_score_red}
                      onChange={(e) => setForm((f) => ({ ...f, corrected_score_red: e.target.value }))}
                      className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-600 text-slate-600 mb-1">Score Bleu</label>
                    <input
                      type="number" min="0"
                      value={form.corrected_score_blue}
                      onChange={(e) => setForm((f) => ({ ...f, corrected_score_blue: e.target.value }))}
                      className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-600 text-slate-600 mb-1">Gam-jeom Rouge</label>
                    <input
                      type="number" min="0"
                      value={form.corrected_penalties_red}
                      onChange={(e) => setForm((f) => ({ ...f, corrected_penalties_red: e.target.value }))}
                      className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-600 text-slate-600 mb-1">Gam-jeom Bleu</label>
                    <input
                      type="number" min="0"
                      value={form.corrected_penalties_blue}
                      onChange={(e) => setForm((f) => ({ ...f, corrected_penalties_blue: e.target.value }))}
                      className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                  <div className="col-span-2">
                    <label className="block text-xs font-600 text-slate-600 mb-1">Vainqueur</label>
                    <select
                      value={form.corrected_winner_side}
                      onChange={(e) => setForm((f) => ({ ...f, corrected_winner_side: e.target.value }))}
                      className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                    >
                      <option value="">— Inchangé —</option>
                      <option value="red">🔴 Rouge</option>
                      <option value="blue">🔵 Bleu</option>
                      <option value="draw">Égalité</option>
                    </select>
                  </div>
                  {hasCorrections && (
                    <div className="col-span-2">
                      <label className="block text-xs font-600 text-slate-600 mb-1">Motif de correction <span className="text-red-500">*</span></label>
                      <textarea
                        rows={2}
                        value={form.correction_reason}
                        onChange={(e) => setForm((f) => ({ ...f, correction_reason: e.target.value }))}
                        placeholder="Expliquer la raison de la correction..."
                        className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none"
                      />
                    </div>
                  )}
                </div>
              </div>
            </>
          )}

          {activeSection === 'notes' && (
            <div className="space-y-4">
              <div>
                <label className="block text-sm font-700 text-slate-700 mb-1.5">Notes de révision</label>
                <textarea
                  rows={4}
                  value={form.review_notes}
                  onChange={(e) => setForm((f) => ({ ...f, review_notes: e.target.value }))}
                  placeholder="Observations, remarques sur le match..."
                  className="w-full border border-slate-200 rounded-xl px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none"
                />
              </div>
              <div className="rounded-xl border border-red-100 overflow-hidden">
                <div className="px-4 py-2.5 bg-red-50 border-b border-red-100 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Flag size={14} className="text-red-500" />
                    <span className="text-xs font-700 text-red-700 uppercase tracking-wide">Protestation</span>
                  </div>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <span className="text-xs text-slate-600">Signaler une protestation</span>
                    <div
                      onClick={() => setForm((f) => ({ ...f, protest_flag: !f.protest_flag }))}
                      className={`w-10 h-5 rounded-full transition-colors cursor-pointer ${form.protest_flag ? 'bg-red-500' : 'bg-slate-200'}`}
                    >
                      <div className={`w-4 h-4 bg-white rounded-full shadow mt-0.5 transition-transform ${form.protest_flag ? 'translate-x-5' : 'translate-x-0.5'}`} />
                    </div>
                  </label>
                </div>
                {form.protest_flag && (
                  <div className="p-4">
                    <textarea
                      rows={3}
                      value={form.protest_notes}
                      onChange={(e) => setForm((f) => ({ ...f, protest_notes: e.target.value }))}
                      placeholder="Détails de la protestation..."
                      className="w-full border border-red-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-red-400 resize-none"
                    />
                  </div>
                )}
              </div>
            </div>
          )}

          {activeSection === 'publish' && (
            <div className="space-y-4">
              {/* Signature status */}
              <div className={`rounded-xl border p-4 ${validation.signed_at ? 'border-emerald-200 bg-emerald-50' : 'border-slate-200 bg-slate-50'}`}>
                <div className="flex items-center gap-3">
                  <div className={`w-10 h-10 rounded-full flex items-center justify-center ${validation.signed_at ? 'bg-emerald-100' : 'bg-slate-200'}`}>
                    <Pen size={18} className={validation.signed_at ? 'text-emerald-600' : 'text-slate-400'} />
                  </div>
                  <div>
                    <div className="font-700 text-sm text-slate-800">Signature numérique</div>
                    {validation.signed_at ? (
                      <div className="text-xs text-emerald-600 mt-0.5">
                        Signé par <strong>{validation.signer_name}</strong> ({validation.signer_role}) · {timeSince(validation.signed_at)}
                      </div>
                    ) : (
                      <div className="text-xs text-slate-500 mt-0.5">Signature requise avant publication</div>
                    )}
                  </div>
                  {canSign && (
                    <button
                      onClick={() => onSign(validation)}
                      disabled={saving}
                      className="ml-auto px-4 py-2 bg-slate-800 text-white text-sm font-600 rounded-lg hover:bg-slate-700 transition-colors disabled:opacity-50"
                    >
                      Signer
                    </button>
                  )}
                </div>
                {validation.signature_hash && (
                  <div className="mt-3 px-3 py-2 bg-white rounded-lg border border-emerald-100">
                    <div className="text-[10px] text-slate-400 font-600 uppercase tracking-wide mb-0.5">Hash de signature</div>
                    <div className="font-mono text-xs text-slate-600 break-all">{validation.signature_hash}</div>
                  </div>
                )}
              </div>

              {/* Publication status */}
              <div className={`rounded-xl border p-4 ${validation.published_at ? 'border-purple-200 bg-purple-50' : 'border-slate-200 bg-slate-50'}`}>
                <div className="flex items-center gap-3">
                  <div className={`w-10 h-10 rounded-full flex items-center justify-center ${validation.published_at ? 'bg-purple-100' : 'bg-slate-200'}`}>
                    <Send size={18} className={validation.published_at ? 'text-purple-600' : 'text-slate-400'} />
                  </div>
                  <div>
                    <div className="font-700 text-sm text-slate-800">Publication officielle</div>
                    {validation.published_at ? (
                      <div className="text-xs text-purple-600 mt-0.5">
                        Publié {timeSince(validation.published_at)}
                      </div>
                    ) : (
                      <div className="text-xs text-slate-500 mt-0.5">
                        {canPublish ? 'Prêt à publier' : 'Validation + signature requises'}
                      </div>
                    )}
                  </div>
                </div>
                {canPublish && !validation.published_at && (
                  <div className="mt-4 space-y-3">
                    <textarea
                      rows={2}
                      value={pubNotes}
                      onChange={(e) => setPubNotes(e.target.value)}
                      placeholder="Notes de publication (optionnel)..."
                      className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-purple-500 resize-none"
                    />
                    <button
                      onClick={() => onPublish(validation, pubNotes)}
                      disabled={saving}
                      className="w-full py-2.5 bg-purple-600 text-white text-sm font-700 rounded-lg hover:bg-purple-700 transition-colors disabled:opacity-50 flex items-center justify-center gap-2"
                    >
                      <Send size={15} />
                      Publier officiellement
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Footer actions */}
        <div className="px-6 py-4 border-t bg-slate-50 flex items-center justify-between gap-3">
          <button
            onClick={onClose}
            className="px-4 py-2 border border-slate-200 text-slate-600 text-sm font-600 rounded-lg hover:bg-slate-100 transition-colors"
          >
            Fermer
          </button>
          <div className="flex items-center gap-2">
            <button
              onClick={() => onSave(validation, form)}
              disabled={saving}
              className="px-4 py-2 border border-slate-300 text-slate-700 text-sm font-600 rounded-lg hover:bg-slate-100 transition-colors disabled:opacity-50"
            >
              Enregistrer
            </button>
            {canValidate && (
              <>
                <button
                  onClick={() => onReject(validation, form)}
                  disabled={saving}
                  className="px-4 py-2 bg-red-50 border border-red-200 text-red-700 text-sm font-600 rounded-lg hover:bg-red-100 transition-colors disabled:opacity-50 flex items-center gap-1.5"
                >
                  <XCircle size={14} />
                  Rejeter
                </button>
                <button
                  onClick={() => onValidate(validation, form)}
                  disabled={saving || (hasCorrections && !form.correction_reason.trim())}
                  className="px-4 py-2 bg-emerald-600 text-white text-sm font-700 rounded-lg hover:bg-emerald-700 transition-colors disabled:opacity-50 flex items-center gap-1.5"
                >
                  <CheckCircle2 size={14} />
                  Valider
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function MatchResultValidationPage() {
  const supabase = createClient();
  const { profile } = useAuth();
  const { isAuthorized, isLoading: guardLoading } = useStaffGuard(['federation', 'ligue']);
  const { showToast, toasts, removeToast } = useToast();

  const [activeTab, setActiveTab] = useState<TabKey>('pending');
  const [validations, setValidations] = useState<Validation[]>([]);
  const [auditTrail, setAuditTrail] = useState<AuditEntry[]>([]);
  const [unvalidatedMatches, setUnvalidatedMatches] = useState<MatchResult[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedValidation, setSelectedValidation] = useState<Validation | null>(null);
  const [expandedAudit, setExpandedAudit] = useState<string | null>(null);

  // ─── Data fetching ──────────────────────────────────────────────────────────

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const [valsResult, auditResult, matchesResult] = await Promise.all([
        supabase.from('match_result_validations').select('*').order('created_at', { ascending: false }),
        supabase.from('match_result_audit_trail').select('*').order('created_at', { ascending: false }).limit(200),
        supabase.from('match_scores').select('*, match_rounds(competition_id, competitions(name), category, stage, event_type), competition:competitions!match_scores_competition_id_fkey(name)').order('updated_at', { ascending: false }).limit(100),
      ]);

      if (valsResult.error) throw valsResult.error;
      if (auditResult.error) throw auditResult.error;
      if (matchesResult.error) throw matchesResult.error;

      const vals = valsResult.data;
      const audit = auditResult.data;
      const matches = matchesResult.data;

      if (vals) setValidations(vals as Validation[]);
      if (audit) setAuditTrail(audit as AuditEntry[]);

      if (matches) {
        const validatedIds = new Set((vals ?? []).map((v: Validation) => v.match_score_id));
        const unvalidated = matches
          .filter((m: any) => !validatedIds.has(m.id))
          .map((m: any) => ({
            id: m.id,
            competition_id: m.competition_id ?? m.match_rounds?.competition_id ?? null,
            match_number: m.match_number,
            athlete_red_name: m.athlete_red_name,
            athlete_blue_name: m.athlete_blue_name,
            athlete_red_club: m.athlete_red_club,
            athlete_blue_club: m.athlete_blue_club,
            score_red: m.score_red,
            score_blue: m.score_blue,
            penalties_red: m.penalties_red,
            penalties_blue: m.penalties_blue,
            winner_side: m.winner_side,
            category: m.match_rounds?.category ?? m.category_name ?? '—',
            stage: m.match_rounds?.stage ?? stageFromRoundName(m.round_name),
            event_type: m.match_rounds?.event_type ?? (m.bout_id ? 'Kyorugi' : '—'),
            competition_name: m.match_rounds?.competitions?.name ?? m.competition?.name ?? null,
            created_at: m.created_at,
            updated_at: m.updated_at,
          }));
        setUnvalidatedMatches(unvalidated as MatchResult[]);
      }
    } catch {
      showToast('Erreur lors du chargement des données', 'error');
    } finally {
      setLoading(false);
    }
  }, [supabase, showToast]);

  useEffect(() => { if (isAuthorized) fetchData(); }, [isAuthorized, fetchData]);

  // ─── Actions ────────────────────────────────────────────────────────────────

  const submitForReview = async (match: MatchResult) => {
    setSaving(true);
    try {
      const { data: val, error } = await supabase.from('match_result_validations').insert({
        match_score_id: match.id,
        competition_id: match.competition_id,
        snapshot_red_name: match.athlete_red_name,
        snapshot_blue_name: match.athlete_blue_name,
        snapshot_red_club: match.athlete_red_club,
        snapshot_blue_club: match.athlete_blue_club,
        snapshot_score_red: match.score_red,
        snapshot_score_blue: match.score_blue,
        snapshot_penalties_red: match.penalties_red,
        snapshot_penalties_blue: match.penalties_blue,
        snapshot_winner_side: match.winner_side,
        snapshot_category: match.category,
        snapshot_stage: match.stage,
        snapshot_event_type: match.event_type,
        validation_status: 'pending_review',
        created_by: profile?.id ?? null,
      }).select().single();

      if (error) throw error;

      if (!val) throw new Error('La demande de validation n’a pas été créée.');

      const { error: auditError } = await supabase.from('match_result_audit_trail').insert({
          validation_id: val.id,
          match_score_id: match.id,
          action: 'submitted_for_review',
          performed_by: profile?.id ?? null,
          performer_name: profile?.fullName ?? null,
          performer_role: profile?.role ?? null,
          new_status: 'pending_review',
          notes: 'Résultat soumis pour révision depuis le tableau de bord live',
        });
      if (auditError) {
        const { error: cleanupError } = await supabase.from('match_result_validations').delete().eq('id', val.id);
        if (cleanupError) {
          throw new Error(`La demande existe, mais son journal de suivi a échoué. Identifiant : ${val.id}`);
        }
        throw auditError;
      }

      showToast('Résultat soumis pour révision', 'success');
      await fetchData();
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Erreur lors de la soumission', 'error');
    } finally {
      setSaving(false);
    }
  };

  const persistReview = async (v: Validation, form: ReviewForm) => {
    const hasCorrections =
      Number(form.corrected_score_red) !== v.snapshot_score_red ||
      Number(form.corrected_score_blue) !== v.snapshot_score_blue ||
      Number(form.corrected_penalties_red) !== v.snapshot_penalties_red ||
      Number(form.corrected_penalties_blue) !== v.snapshot_penalties_blue ||
      form.corrected_winner_side !== (v.snapshot_winner_side ?? '');

    const { error } = await supabase.from('match_result_validations').update({
      corrected_score_red: hasCorrections ? Number(form.corrected_score_red) : null,
      corrected_score_blue: hasCorrections ? Number(form.corrected_score_blue) : null,
      corrected_penalties_red: hasCorrections ? Number(form.corrected_penalties_red) : null,
      corrected_penalties_blue: hasCorrections ? Number(form.corrected_penalties_blue) : null,
      corrected_winner_side: hasCorrections && form.corrected_winner_side ? form.corrected_winner_side : null,
      correction_reason: hasCorrections ? form.correction_reason : null,
      review_notes: form.review_notes || null,
      protest_flag: form.protest_flag,
      protest_notes: form.protest_flag ? form.protest_notes : null,
      validation_status: 'under_review',
      reviewed_by: profile?.id ?? null,
      reviewed_at: new Date().toISOString(),
    }).eq('id', v.id);
    if (error) throw error;

    const auditEntries: any[] = [];
    if (v.validation_status !== 'under_review') {
      auditEntries.push({
        validation_id: v.id, match_score_id: v.match_score_id,
        action: 'review_started', performed_by: profile?.id ?? null,
        performer_name: profile?.fullName ?? null, performer_role: profile?.role ?? null,
        old_status: v.validation_status, new_status: 'under_review',
      });
    }
    if (hasCorrections) {
      auditEntries.push({
        validation_id: v.id, match_score_id: v.match_score_id,
        action: 'score_corrected', performed_by: profile?.id ?? null,
        performer_name: profile?.fullName ?? null, performer_role: profile?.role ?? null,
        notes: form.correction_reason,
      });
    }
    if (form.protest_flag && !v.protest_flag) {
      auditEntries.push({
        validation_id: v.id, match_score_id: v.match_score_id,
        action: 'protest_noted', performed_by: profile?.id ?? null,
        performer_name: profile?.fullName ?? null, performer_role: profile?.role ?? null,
        notes: form.protest_notes,
      });
    }
    if (auditEntries.length > 0) {
      const { error: auditError } = await supabase.from('match_result_audit_trail').insert(auditEntries);
      if (auditError) throw auditError;
    }
  };

  const saveReview = async (v: Validation, form: ReviewForm) => {
    setSaving(true);
    try {
      await persistReview(v, form);
      showToast('Révision enregistrée', 'success');
      await fetchData();
      setSelectedValidation(null);
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Erreur lors de l’enregistrement', 'error');
    } finally {
      setSaving(false);
    }
  };

  const validateResult = async (v: Validation, form: ReviewForm) => {
    setSaving(true);
    try {
      await persistReview(v, form);
      const { error } = await supabase.from('match_result_validations').update({
        validation_status: 'validated',
        reviewed_by: profile?.id ?? null,
        reviewed_at: new Date().toISOString(),
      }).eq('id', v.id);
      if (error) throw error;

      const { error: auditError } = await supabase.from('match_result_audit_trail').insert({
        validation_id: v.id, match_score_id: v.match_score_id,
        action: 'validated', performed_by: profile?.id ?? null,
        performer_name: profile?.fullName ?? null, performer_role: profile?.role ?? null,
        old_status: v.validation_status, new_status: 'validated',
        notes: form.review_notes || null,
      });
      if (auditError) throw new Error(`Résultat validé, mais le journal de suivi n’a pas été enregistré : ${auditError.message}`);

      showToast('Résultat validé avec succès', 'success');
      await fetchData();
      setSelectedValidation(null);
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Erreur lors de la validation', 'error');
      await fetchData();
    } finally {
      setSaving(false);
    }
  };

  const rejectResult = async (v: Validation, form: ReviewForm) => {
    if (!form.review_notes.trim()) {
      showToast('Veuillez indiquer le motif du rejet dans les notes', 'error');
      return;
    }
    setSaving(true);
    try {
      const { error } = await supabase.from('match_result_validations').update({
        validation_status: 'rejected',
        review_notes: form.review_notes,
        reviewed_by: profile?.id ?? null,
        reviewed_at: new Date().toISOString(),
      }).eq('id', v.id);
      if (error) throw error;

      const { error: auditError } = await supabase.from('match_result_audit_trail').insert({
        validation_id: v.id, match_score_id: v.match_score_id,
        action: 'rejected', performed_by: profile?.id ?? null,
        performer_name: profile?.fullName ?? null, performer_role: profile?.role ?? null,
        old_status: v.validation_status, new_status: 'rejected',
        notes: form.review_notes,
      });
      if (auditError) throw new Error(`Résultat rejeté, mais le journal d’audit n’a pas été enregistré : ${auditError.message}`);

      showToast('Résultat rejeté', 'success');
      await fetchData();
      setSelectedValidation(null);
    } catch {
      showToast('Erreur lors du rejet', 'error');
    } finally {
      setSaving(false);
    }
  };

  const signResult = async (v: Validation) => {
    setSaving(true);
    try {
      const ts = new Date().toISOString();
      const raw = `${v.match_score_id}|${profile?.id}|${ts}|${v.corrected_score_red ?? v.snapshot_score_red}:${v.corrected_score_blue ?? v.snapshot_score_blue}`;
      // Simple deterministic hash representation (not crypto — just a fingerprint for display)
      let hash = 0;
      for (let i = 0; i < raw.length; i++) { hash = ((hash << 5) - hash) + raw.charCodeAt(i); hash |= 0; }
      const sigHash = Math.abs(hash).toString(16).padStart(8, '0') + '-' + Date.now().toString(16);

      const { error } = await supabase.from('match_result_validations').update({
        signed_by: profile?.id ?? null,
        signed_at: ts,
        signature_hash: sigHash,
        signer_name: profile?.fullName ?? null,
        signer_role: profile?.role ?? null,
      }).eq('id', v.id);
      if (error) throw error;

      const { error: auditError } = await supabase.from('match_result_audit_trail').insert({
        validation_id: v.id, match_score_id: v.match_score_id,
        action: 'signature_applied', performed_by: profile?.id ?? null,
        performer_name: profile?.fullName ?? null, performer_role: profile?.role ?? null,
        notes: `Signature: ${sigHash}`,
      });
      if (auditError) throw new Error(`Signature apposée, mais le journal d’audit n’a pas été enregistré : ${auditError.message}`);

      showToast('Signature apposée avec succès', 'success');
      await fetchData();
      // Refresh selected validation
      const { data: updated } = await supabase.from('match_result_validations').select('*').eq('id', v.id).single();
      if (updated) setSelectedValidation(updated as Validation);
    } catch {
      showToast('Erreur lors de la signature', 'error');
    } finally {
      setSaving(false);
    }
  };

  const publishResult = async (v: Validation, notes: string) => {
    setSaving(true);
    try {
      const publishedAt = new Date().toISOString();

      const { error } = await supabase.from('match_result_validations').update({
        validation_status: 'published',
        published_by: profile?.id ?? null,
        published_at: publishedAt,
        publication_notes: notes || null,
      }).eq('id', v.id);
      if (error) throw error;

      // Check whether the competition has officially reached the published phase
      let isCompetitionPublished = false;
      if (v.competition_id) {
        const { data: wf } = await supabase
          .from('competition_workflow_states')
          .select('phase')
          .eq('competition_id', v.competition_id)
          .maybeSingle();
        isCompetitionPublished = wf?.phase === 'published' || wf?.phase === 'archived';
      }

      // ── Determine winner & loser for competition_final_results ─────────────
      const winnerSide = v.corrected_winner_side ?? v.snapshot_winner_side;
      const category   = v.snapshot_category ?? 'Général';
      const eventType  = v.snapshot_event_type ?? 'Kyorugi';
      const stage      = v.snapshot_stage ?? '';

      // Determine medal based on stage
      const isFinal        = stage === 'finale';
      const isPetiteFinale = stage === 'petite_finale';

      type MedalType = 'gold' | 'silver' | 'bronze';
      interface MedalistEntry {
        athleteName: string;
        athleteClub: string | null;
        finalRank: number;
        medal: MedalType;
      }

      const medalists: MedalistEntry[] = [];

      if (isFinal && winnerSide) {
        const winner = winnerSide === 'red'
          ? { name: v.snapshot_red_name, club: v.snapshot_red_club }
          : { name: v.snapshot_blue_name, club: v.snapshot_blue_club };
        const loser = winnerSide === 'red'
          ? { name: v.snapshot_blue_name, club: v.snapshot_blue_club }
          : { name: v.snapshot_red_name, club: v.snapshot_red_club };

        medalists.push({ athleteName: winner.name, athleteClub: winner.club, finalRank: 1, medal: 'gold' });
        medalists.push({ athleteName: loser.name,  athleteClub: loser.club,  finalRank: 2, medal: 'silver' });
      } else if (isPetiteFinale && winnerSide) {
        const winner = winnerSide === 'red'
          ? { name: v.snapshot_red_name, club: v.snapshot_red_club }
          : { name: v.snapshot_blue_name, club: v.snapshot_blue_club };

        medalists.push({ athleteName: winner.name, athleteClub: winner.club, finalRank: 3, medal: 'bronze' });
        // 4th place — no medal, not inserted
      }

      // Insert medalists into competition_final_results (draft until official publication)
      if (medalists.length > 0) {
        const rows = medalists.map((m) => ({
          competition_id:         v.competition_id ?? null,
          category_name:          category,
          event_type:             eventType,
          athlete_name:           m.athleteName,
          athlete_club:           m.athleteClub,
          final_rank:             m.finalRank,
          medal:                  m.medal,
          publish_status:         isCompetitionPublished ? 'published' : 'draft',
          ranking_points_awarded: m.medal === 'gold' ? 100 : m.medal === 'silver' ? 75 : 50,
          notification_sent:      false,
          created_by:             profile?.id ?? null,
        }));

        const { error: cfError } = await supabase
          .from('competition_final_results')
          .upsert(rows, { onConflict: 'competition_id,category_name,final_rank' });

        if (cfError) {
          throw new Error(`Validation enregistrée, mais la mise à jour du podium a échoué : ${cfError.message}`);
        }

        // Only send official medalist emails once the competition is officially published
        if (isCompetitionPublished) {
          let competitionName = 'Compétition';
          if (v.competition_id) {
            const { data: comp } = await supabase
              .from('competitions')
              .select('name')
              .eq('id', v.competition_id)
              .single();
            if (comp?.name) competitionName = comp.name;
          }

          await Promise.all(
            medalists.map((m) =>
              alertMedalistResult({
                athleteName:          m.athleteName,
                competitionName,
                categoryName:         category,
                eventType,
                finalRank:            m.finalRank,
                medal:                m.medal,
                rankingPointsAwarded: m.medal === 'gold' ? 100 : m.medal === 'silver' ? 75 : 50,
                competitionDate:      publishedAt.split('T')[0],
              })
            )
          );

          if (v.competition_id) {
            await supabase
              .from('competition_final_results')
              .update({ notification_sent: true })
              .eq('competition_id', v.competition_id)
              .eq('category_name', category)
              .in('final_rank', medalists.map((m) => m.finalRank));
          }
        }
      }

      const { error: auditError } = await supabase.from('match_result_audit_trail').insert({
        validation_id: v.id, match_score_id: v.match_score_id,
        action: 'published', performed_by: profile?.id ?? null,
        performer_name: profile?.fullName ?? null, performer_role: profile?.role ?? null,
        old_status: 'validated', new_status: 'published',
        notes: notes || null,
      });
      if (auditError) throw new Error(`Résultat validé, mais le journal d’audit n’a pas été enregistré : ${auditError.message}`);

      showToast(
        isCompetitionPublished
          ? 'Résultat publié officiellement'
          : 'Résultat validé et enregistré en brouillon — les notifications partiront après la publication officielle',
        'success'
      );
      await fetchData();
      setSelectedValidation(null);
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Erreur lors de la publication', 'error');
    } finally {
      setSaving(false);
    }
  };

  // ─── Filtered data ──────────────────────────────────────────────────────────

  const q = searchQuery.toLowerCase();

  const pendingValidations = validations.filter(
    (v) => (v.validation_status === 'pending_review' || v.validation_status === 'under_review') &&
      (!q || v.snapshot_red_name.toLowerCase().includes(q) || v.snapshot_blue_name.toLowerCase().includes(q) || (v.snapshot_category ?? '').toLowerCase().includes(q))
  );

  const validatedValidations = validations.filter(
    (v) => v.validation_status === 'validated' &&
      (!q || v.snapshot_red_name.toLowerCase().includes(q) || v.snapshot_blue_name.toLowerCase().includes(q))
  );

  const publishedValidations = validations.filter(
    (v) => v.validation_status === 'published' &&
      (!q || v.snapshot_red_name.toLowerCase().includes(q) || v.snapshot_blue_name.toLowerCase().includes(q))
  );

  const filteredUnvalidated = unvalidatedMatches.filter(
    (m) => !q || m.athlete_red_name.toLowerCase().includes(q) || m.athlete_blue_name.toLowerCase().includes(q) || m.category.toLowerCase().includes(q)
  );

  const filteredAudit = auditTrail.filter(
    (a) => !q || (a.performer_name ?? '').toLowerCase().includes(q) || AUDIT_ACTION_LABELS[a.action].toLowerCase().includes(q)
  );

  // ─── Stats ──────────────────────────────────────────────────────────────────

  const stats = [
    { label: 'En attente', value: validations.filter((v) => v.validation_status === 'pending_review').length, color: 'text-amber-600', bg: 'bg-amber-50 border-amber-100' },
    { label: 'En révision', value: validations.filter((v) => v.validation_status === 'under_review').length, color: 'text-blue-600', bg: 'bg-blue-50 border-blue-100' },
    { label: 'Validés', value: validations.filter((v) => v.validation_status === 'validated').length, color: 'text-emerald-600', bg: 'bg-emerald-50 border-emerald-100' },
    { label: 'Publiés', value: validations.filter((v) => v.validation_status === 'published').length, color: 'text-purple-600', bg: 'bg-purple-50 border-purple-100' },
  ];

  // ─── Render ──────────────────────────────────────────────────────────────────

  if (guardLoading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="w-8 h-8 border-4 border-blue-600 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (!isAuthorized) return null;

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8">
        {/* Header */}
        <div className="mb-8">
          <div className="flex items-start justify-between gap-4 flex-wrap">
            <div>
              <div className="flex items-center gap-3 mb-2">
                <div className="w-10 h-10 rounded-xl bg-blue-600 flex items-center justify-center">
                  <FileCheck size={20} className="text-white" />
                </div>
                <div>
                  <h1 className="text-2xl font-900 text-slate-900">Validation des Résultats</h1>
                  <p className="text-sm text-slate-500">Révision, signature et publication officielle des résultats de matchs</p>
                </div>
              </div>
            </div>
            <button
              onClick={fetchData}
              disabled={loading}
              className="flex items-center gap-2 px-4 py-2 border border-slate-200 text-slate-600 text-sm font-600 rounded-xl hover:bg-white transition-colors disabled:opacity-50"
            >
              <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
              Actualiser
            </button>
          </div>

          {/* Stats */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-6">
            {stats.map((s) => (
              <div key={s.label} className={`rounded-xl border p-4 ${s.bg}`}>
                <div className={`text-2xl font-900 ${s.color}`}>{s.value}</div>
                <div className="text-xs text-slate-500 font-600 mt-0.5">{s.label}</div>
              </div>
            ))}
          </div>
        </div>

        {/* Search */}
        <div className="mb-5 relative">
          <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Rechercher par athlète, catégorie..."
            className="w-full pl-10 pr-4 py-2.5 border border-slate-200 rounded-xl text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>

        {/* Tabs */}
        <div className="flex gap-1 mb-6 bg-white border border-slate-200 rounded-xl p-1 overflow-x-auto">
          {([
            { key: 'pending', label: 'À réviser', count: pendingValidations.length + filteredUnvalidated.length, icon: <Clock size={14} /> },
            { key: 'validated', label: 'Validés', count: validatedValidations.length, icon: <CheckCircle2 size={14} /> },
            { key: 'published', label: 'Publiés', count: publishedValidations.length, icon: <Send size={14} /> },
            { key: 'audit', label: 'Journal d\'audit', count: filteredAudit.length, icon: <History size={14} /> },
          ] as { key: TabKey; label: string; count: number; icon: React.ReactNode }[]).map((tab) => (
            <button
              key={tab.key}
              onClick={() => setActiveTab(tab.key)}
              className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-600 transition-colors whitespace-nowrap ${
                activeTab === tab.key
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              {tab.icon}
              {tab.label}
              <span className={`text-xs px-1.5 py-0.5 rounded-full font-700 ${
                activeTab === tab.key ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-500'
              }`}>
                {tab.count}
              </span>
            </button>
          ))}
        </div>

        {/* Tab content */}
        {loading ? (
          <div className="flex items-center justify-center py-20">
            <div className="w-8 h-8 border-4 border-blue-600 border-t-transparent rounded-full animate-spin" />
          </div>
        ) : (
          <>
            {/* ── PENDING TAB ── */}
            {activeTab === 'pending' && (
              <div className="space-y-6">
                {/* Unvalidated matches from scoreboard */}
                {filteredUnvalidated.length > 0 && (
                  <div>
                    <div className="flex items-center gap-2 mb-3">
                      <BarChart2 size={16} className="text-amber-500" />
                      <h2 className="text-sm font-800 text-slate-700 uppercase tracking-wide">
                        Résultats du tableau de bord — non soumis ({filteredUnvalidated.length})
                      </h2>
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                      {filteredUnvalidated.map((m) => (
                        <div key={m.id} className="bg-white rounded-xl border border-slate-200 hover:border-blue-300 transition-colors overflow-hidden">
                          <div className="px-4 py-2.5 bg-slate-50 border-b flex items-center justify-between">
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="text-xs font-600 text-slate-500 truncate">{m.category}</span>
                              <span className="text-slate-300 text-xs">·</span>
                              <span className="text-xs text-slate-400">{stageLabel(m.stage)}</span>
                            </div>
                            {m.competition_name && (
                              <span className="text-xs text-slate-400 truncate max-w-[100px]">{m.competition_name}</span>
                            )}
                          </div>
                          <div className="p-4">
                            <div className="flex items-center gap-2 mb-3">
                              <div className="flex-1 min-w-0">
                                <div className={`text-sm font-700 truncate ${m.winner_side === 'red' ? 'text-red-600' : 'text-slate-700'}`}>
                                  {m.winner_side === 'red' && '🏆 '}{m.athlete_red_name}
                                </div>
                                <div className="text-xs text-slate-400 truncate">{m.athlete_red_club ?? '—'}</div>
                              </div>
                              <div className="text-center shrink-0">
                                <div className="text-xl font-900 font-mono text-slate-800">
                                  {m.score_red} — {m.score_blue}
                                </div>
                              </div>
                              <div className="flex-1 min-w-0 text-right">
                                <div className={`text-sm font-700 truncate ${m.winner_side === 'blue' ? 'text-blue-600' : 'text-slate-700'}`}>
                                  {m.winner_side === 'blue' && '🏆 '}{m.athlete_blue_name}
                                </div>
                                <div className="text-xs text-slate-400 truncate">{m.athlete_blue_club ?? '—'}</div>
                              </div>
                            </div>
                            <button
                              onClick={() => submitForReview(m)}
                              disabled={saving}
                              className="w-full py-2 bg-blue-600 text-white text-xs font-700 rounded-lg hover:bg-blue-700 transition-colors disabled:opacity-50 flex items-center justify-center gap-1.5"
                            >
                              <ArrowRight size={13} />
                              Soumettre pour révision
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Pending validations */}
                {pendingValidations.length > 0 && (
                  <div>
                    <div className="flex items-center gap-2 mb-3">
                      <Clock size={16} className="text-blue-500" />
                      <h2 className="text-sm font-800 text-slate-700 uppercase tracking-wide">
                        En cours de révision ({pendingValidations.length})
                      </h2>
                    </div>
                    <div className="space-y-3">
                      {pendingValidations.map((v) => (
                        <ValidationRow
                          key={v.id}
                          validation={v}
                          onReview={() => setSelectedValidation(v)}
                        />
                      ))}
                    </div>
                  </div>
                )}

                {filteredUnvalidated.length === 0 && pendingValidations.length === 0 && (
                  <div className="text-center py-16 text-slate-400">
                    <CheckCheck size={40} className="mx-auto mb-3 opacity-30" />
                    <p className="font-600">Aucun résultat en attente de révision</p>
                    <p className="text-sm mt-1">Tous les résultats ont été traités</p>
                  </div>
                )}
              </div>
            )}

            {/* ── VALIDATED TAB ── */}
            {activeTab === 'validated' && (
              <div className="space-y-3">
                {validatedValidations.length === 0 ? (
                  <div className="text-center py-16 text-slate-400">
                    <Shield size={40} className="mx-auto mb-3 opacity-30" />
                    <p className="font-600">Aucun résultat validé</p>
                  </div>
                ) : (
                  validatedValidations.map((v) => (
                    <ValidationRow
                      key={v.id}
                      validation={v}
                      onReview={() => setSelectedValidation(v)}
                    />
                  ))
                )}
              </div>
            )}

            {/* ── PUBLISHED TAB ── */}
            {activeTab === 'published' && (
              <div className="space-y-3">
                {publishedValidations.length === 0 ? (
                  <div className="text-center py-16 text-slate-400">
                    <Send size={40} className="mx-auto mb-3 opacity-30" />
                    <p className="font-600">Aucun résultat publié</p>
                  </div>
                ) : (
                  publishedValidations.map((v) => (
                    <ValidationRow
                      key={v.id}
                      validation={v}
                      onReview={() => setSelectedValidation(v)}
                    />
                  ))
                )}
              </div>
            )}

            {/* ── AUDIT TAB ── */}
            {activeTab === 'audit' && (
              <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
                <div className="px-5 py-4 border-b flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <History size={16} className="text-slate-500" />
                    <span className="font-700 text-slate-800">Journal d'audit complet</span>
                    <span className="text-xs text-slate-400">({filteredAudit.length} entrées)</span>
                  </div>
                </div>
                {filteredAudit.length === 0 ? (
                  <div className="text-center py-16 text-slate-400">
                    <History size={40} className="mx-auto mb-3 opacity-30" />
                    <p className="font-600">Aucune entrée d'audit</p>
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {filteredAudit.map((entry) => (
                      <div key={entry.id} className="px-5 py-3 hover:bg-slate-50 transition-colors">
                        <div className="flex items-start gap-3">
                          <div className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 mt-0.5 ${
                            entry.action === 'published' ? 'bg-purple-100' :
                            entry.action === 'validated' ? 'bg-emerald-100' :
                            entry.action === 'rejected' ? 'bg-red-100' :
                            entry.action === 'signature_applied'? 'bg-blue-100' : 'bg-slate-100'
                          }`}>
                            {entry.action === 'published' ? <Send size={12} className="text-purple-600" /> :
                             entry.action === 'validated' ? <CheckCircle2 size={12} className="text-emerald-600" /> :
                             entry.action === 'rejected' ? <XCircle size={12} className="text-red-600" /> :
                             entry.action === 'signature_applied' ? <Pen size={12} className="text-blue-600" /> :
                             <History size={12} className="text-slate-500" />}
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-sm font-700 text-slate-800">{AUDIT_ACTION_LABELS[entry.action]}</span>
                              {entry.old_status && entry.new_status && (
                                <div className="flex items-center gap-1">
                                  <StatusBadge status={entry.old_status} />
                                  <ArrowRight size={12} className="text-slate-400" />
                                  <StatusBadge status={entry.new_status} />
                                </div>
                              )}
                            </div>
                            <div className="flex items-center gap-3 mt-0.5 flex-wrap">
                              {entry.performer_name && (
                                <span className="text-xs text-slate-500">
                                  Par <strong>{entry.performer_name}</strong>
                                  {entry.performer_role && <span className="text-slate-400"> ({entry.performer_role})</span>}
                                </span>
                              )}
                              <span className="text-xs text-slate-400">{timeSince(entry.created_at)}</span>
                            </div>
                            {entry.notes && (
                              <div className="mt-1 text-xs text-slate-500 bg-slate-50 rounded-lg px-2 py-1 border border-slate-100">
                                {entry.notes}
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </div>

      {/* Review Modal */}
      {selectedValidation && (
        <ReviewModal
          validation={selectedValidation}
          onClose={() => setSelectedValidation(null)}
          onSave={saveReview}
          onValidate={validateResult}
          onReject={rejectResult}
          onSign={signResult}
          onPublish={publishResult}
          saving={saving}
        />
      )}
    </div>
  );
}

// ─── Validation Row ───────────────────────────────────────────────────────────

function ValidationRow({ validation: v, onReview }: { validation: Validation; onReview: () => void }) {
  const effectiveScoreRed = v.corrected_score_red ?? v.snapshot_score_red;
  const effectiveScoreBlue = v.corrected_score_blue ?? v.snapshot_score_blue;
  const effectiveWinner = v.corrected_winner_side ?? v.snapshot_winner_side;
  const hasCorrections = v.corrected_score_red !== null || v.corrected_score_blue !== null || v.corrected_winner_side !== null;

  return (
    <div className="bg-white rounded-xl border border-slate-200 hover:border-blue-200 transition-colors overflow-hidden">
      <div className="px-4 py-3 flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-3 min-w-0">
          <StatusBadge status={v.validation_status} />
          {v.snapshot_category && (
            <span className="text-xs font-600 text-slate-600">{v.snapshot_category}</span>
          )}
          {v.snapshot_stage && (
            <span className="text-xs text-slate-400">{stageLabel(v.snapshot_stage)}</span>
          )}
          {v.protest_flag && (
            <span className="flex items-center gap-1 px-2 py-0.5 rounded-full bg-red-50 border border-red-200 text-red-600 text-xs font-600">
              <Flag size={10} />Protestation
            </span>
          )}
          {hasCorrections && (
            <span className="flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-600 text-xs font-600">
              <Edit2 size={10} />Corrigé
            </span>
          )}
          {v.signed_at && (
            <span className="flex items-center gap-1 px-2 py-0.5 rounded-full bg-blue-50 border border-blue-200 text-blue-600 text-xs font-600">
              <Pen size={10} />Signé
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          <span className="text-xs text-slate-400">{timeSince(v.updated_at)}</span>
          <button
            onClick={onReview}
            className="px-3 py-1.5 bg-blue-600 text-white text-xs font-700 rounded-lg hover:bg-blue-700 transition-colors flex items-center gap-1.5"
          >
            <Eye size={12} />
            Réviser
          </button>
        </div>
      </div>
      <div className="px-4 pb-4">
        <div className="flex items-center gap-3">
          <div className="flex-1 min-w-0">
            <div className={`text-sm font-700 truncate ${effectiveWinner === 'red' ? 'text-red-600' : 'text-slate-700'}`}>
              {effectiveWinner === 'red' && '🏆 '}{v.snapshot_red_name}
            </div>
            <div className="text-xs text-slate-400 truncate">{v.snapshot_red_club ?? '—'}</div>
          </div>
          <div className="text-center shrink-0">
            <div className="text-xl font-900 font-mono text-slate-800">
              {effectiveScoreRed} — {effectiveScoreBlue}
            </div>
            {hasCorrections && (
              <div className="text-[10px] text-amber-500 font-600">
                orig. {v.snapshot_score_red}–{v.snapshot_score_blue}
              </div>
            )}
          </div>
          <div className="flex-1 min-w-0 text-right">
            <div className={`text-sm font-700 truncate ${effectiveWinner === 'blue' ? 'text-blue-600' : 'text-slate-700'}`}>
              {effectiveWinner === 'blue' && '🏆 '}{v.snapshot_blue_name}
            </div>
            <div className="text-xs text-slate-400 truncate">{v.snapshot_blue_club ?? '—'}</div>
          </div>
        </div>
      </div>
    </div>
  );
}
