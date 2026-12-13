'use client';
import React, { useState } from 'react';
import TopBar from '@/components/TopBar';
import {
  Award, Plus, CheckCircle2, XCircle, Clock, Search,
  ChevronDown, X, Eye, Shield, Users, Calendar,
  ThumbsUp, ThumbsDown, AlertCircle, Filter, Star,
  BookOpen, Layers
} from 'lucide-react';
import Icon from '@/components/ui/AppIcon';
import EventFilesSection from '@/components/EventFilesSection';
import { useAuth } from '@/contexts/AuthContext';


// ─── Types ────────────────────────────────────────────────────────────────────

type RoleKey = 'Fédération' | 'Ligue' | 'Club' | 'Coach' | 'Arbitre' | 'Maître';
type BeltCategory = 'couleur' | 'noire';
type ExamResult = 'reçu' | 'ajourné' | 'en attente';
type ApprovalStatus = 'approuvé' | 'en révision' | 'rejeté' | 'soumis';

interface BeltLevel {
  id: string;
  label: string;
  category: BeltCategory;
  color: string;
  bg: string;
  border: string;
  dan?: number;
}

interface Candidate {
  id: string;
  name: string;
  club: string;
  ligue: string;
  currentBelt: string;
  targetBelt: string;
  beltCategory: BeltCategory;
  examDate: string;
  result: ExamResult;
  approvalStatus: ApprovalStatus;
  coach: string;
  age: number;
  licenseNo: string;
  notes?: string;
}

// ─── Belt Levels ──────────────────────────────────────────────────────────────

const beltLevels: BeltLevel[] = [
  // Ceintures de couleurs
  { id: 'blanche', label: 'Blanche', category: 'couleur', color: 'text-navy-600', bg: 'bg-white', border: 'border-navy-300' },
  { id: 'jaune', label: 'Jaune', category: 'couleur', color: 'text-yellow-700', bg: 'bg-yellow-50', border: 'border-yellow-300' },
  { id: 'orange', label: 'Orange', category: 'couleur', color: 'text-orange-700', bg: 'bg-orange-50', border: 'border-orange-300' },
  { id: 'verte', label: 'Verte', category: 'couleur', color: 'text-green-700', bg: 'bg-green-50', border: 'border-green-300' },
  { id: 'bleue', label: 'Bleue', category: 'couleur', color: 'text-blue-700', bg: 'bg-blue-50', border: 'border-blue-300' },
  { id: 'rouge', label: 'Rouge', category: 'couleur', color: 'text-red-700', bg: 'bg-red-50', border: 'border-red-300' },
  // Ceintures noires
  { id: '1dan', label: '1er Dan', category: 'noire', color: 'text-navy-100', bg: 'bg-navy-800', border: 'border-navy-900', dan: 1 },
  { id: '2dan', label: '2e Dan', category: 'noire', color: 'text-navy-100', bg: 'bg-navy-800', border: 'border-navy-900', dan: 2 },
  { id: '3dan', label: '3e Dan', category: 'noire', color: 'text-navy-100', bg: 'bg-navy-800', border: 'border-navy-900', dan: 3 },
  { id: '4dan', label: '4e Dan', category: 'noire', color: 'text-navy-100', bg: 'bg-navy-800', border: 'border-navy-900', dan: 4 },
  { id: '5dan', label: '5e Dan', category: 'noire', color: 'text-yellow-300', bg: 'bg-navy-900', border: 'border-yellow-500', dan: 5 },
  { id: '6dan', label: '6e Dan', category: 'noire', color: 'text-yellow-300', bg: 'bg-navy-900', border: 'border-yellow-500', dan: 6 },
];

const getBelt = (id: string) => beltLevels.find((b) => b.id === id) ?? beltLevels[0];

// ─── Mock Data ────────────────────────────────────────────────────────────────

const mockCandidates: Candidate[] = [
  { id: 'g1', name: 'Amir Ben Salah', club: 'Club Étoile Tunis', ligue: 'Ligue Tunis', currentBelt: 'rouge', targetBelt: '1dan', beltCategory: 'noire', examDate: '15 Avr 2026', result: 'en attente', approvalStatus: 'soumis', coach: 'Maître Karim Jlassi', age: 19, licenseNo: 'TKD-2024-0412' },
  { id: 'g2', name: 'Sarra Meddeb', club: 'Club Sfax Sport', ligue: 'Ligue Sud', currentBelt: 'bleue', targetBelt: 'rouge', beltCategory: 'couleur', examDate: '15 Avr 2026', result: 'reçu', approvalStatus: 'approuvé', coach: 'Coach Nadia Trabelsi', age: 16, licenseNo: 'TKD-2023-0887' },
  { id: 'g3', name: 'Youssef Gharbi', club: 'Club Bizerte TKD', ligue: 'Ligue Nord', currentBelt: '1dan', targetBelt: '2dan', beltCategory: 'noire', examDate: '20 Avr 2026', result: 'en attente', approvalStatus: 'en révision', coach: 'Maître Slim Bouaziz', age: 24, licenseNo: 'TKD-2021-0156', notes: 'Dossier incomplet — attestation médicale manquante' },
  { id: 'g4', name: 'Lina Chaabane', club: 'Club Sousse Elite', ligue: 'Ligue Centre', currentBelt: 'verte', targetBelt: 'bleue', beltCategory: 'couleur', examDate: '10 Avr 2026', result: 'reçu', approvalStatus: 'approuvé', coach: 'Coach Amine Saidi', age: 14, licenseNo: 'TKD-2025-0034' },
  { id: 'g5', name: 'Mehdi Oueslati', club: 'Club Nabeul TKD', ligue: 'Ligue Cap Bon', currentBelt: 'orange', targetBelt: 'verte', beltCategory: 'couleur', examDate: '10 Avr 2026', result: 'ajourné', approvalStatus: 'rejeté', coach: 'Coach Fatma Belhaj', age: 13, licenseNo: 'TKD-2025-0201', notes: 'Technique insuffisante — à représenter dans 3 mois' },
  { id: 'g6', name: 'Rim Khelifi', club: 'Club Monastir Sport', ligue: 'Ligue Centre', currentBelt: '2dan', targetBelt: '3dan', beltCategory: 'noire', examDate: '25 Avr 2026', result: 'en attente', approvalStatus: 'soumis', coach: 'Maître Hedi Mansour', age: 28, licenseNo: 'TKD-2019-0078' },
  { id: 'g7', name: 'Tarek Bouzid', club: 'Club Gabès TKD', ligue: 'Ligue Sud-Est', currentBelt: 'jaune', targetBelt: 'orange', beltCategory: 'couleur', examDate: '12 Avr 2026', result: 'reçu', approvalStatus: 'approuvé', coach: 'Coach Rania Hamdi', age: 11, licenseNo: 'TKD-2025-0312' },
  { id: 'g8', name: 'Nour Hamrouni', club: 'Club Étoile Tunis', ligue: 'Ligue Tunis', currentBelt: '3dan', targetBelt: '4dan', beltCategory: 'noire', examDate: '25 Avr 2026', result: 'en attente', approvalStatus: 'en révision', coach: 'Maître Karim Jlassi', age: 32, licenseNo: 'TKD-2016-0023', notes: 'En attente de validation fédérale' },
  { id: 'g9', name: 'Khalil Dridi', club: 'Club Sfax Sport', ligue: 'Ligue Sud', currentBelt: 'blanche', targetBelt: 'jaune', beltCategory: 'couleur', examDate: '8 Avr 2026', result: 'reçu', approvalStatus: 'approuvé', coach: 'Coach Nadia Trabelsi', age: 9, licenseNo: 'TKD-2026-0001' },
  { id: 'g10', name: 'Ines Ferchichi', club: 'Club Bizerte TKD', ligue: 'Ligue Nord', currentBelt: 'rouge', targetBelt: '1dan', beltCategory: 'noire', examDate: '15 Avr 2026', result: 'ajourné', approvalStatus: 'rejeté', coach: 'Maître Slim Bouaziz', age: 21, licenseNo: 'TKD-2022-0445', notes: 'Poomsae non validé — nouvelle tentative autorisée' },
];

// ─── Role Permissions ─────────────────────────────────────────────────────────

const rolePermissions: Record<RoleKey, {
  canCreate: boolean;
  canApprove: boolean;
  canReject: boolean;
  canView: boolean;
  canEdit: boolean;
  approvalLabel: string;
}> = {
  Fédération: { canCreate: true, canApprove: true, canReject: true, canView: true, canEdit: true, approvalLabel: 'Validation fédérale' },
  Ligue:      { canCreate: true, canApprove: true, canReject: true, canView: true, canEdit: true, approvalLabel: 'Validation ligue' },
  Club:       { canCreate: true, canApprove: false, canReject: false, canView: true, canEdit: false, approvalLabel: 'Soumission club' },
  Coach:      { canCreate: true, canApprove: false, canReject: false, canView: true, canEdit: false, approvalLabel: 'Proposition coach' },
  Arbitre:    { canCreate: false, canApprove: false, canReject: false, canView: true, canEdit: false, approvalLabel: 'Lecture seule' },
  Maître:     { canCreate: true, canApprove: true, canReject: false, canView: true, canEdit: true, approvalLabel: 'Recommandation maître' },
};

// ─── Config ───────────────────────────────────────────────────────────────────

const resultConfig: Record<ExamResult, { icon: React.ElementType; color: string; bg: string; border: string; label: string }> = {
  'reçu':       { icon: CheckCircle2, color: 'text-green-700', bg: 'bg-green-50', border: 'border-green-200', label: 'Reçu' },
  'ajourné':    { icon: XCircle,      color: 'text-red-700',   bg: 'bg-red-50',   border: 'border-red-200',   label: 'Ajourné' },
  'en attente': { icon: Clock,        color: 'text-blue-700',  bg: 'bg-blue-50',  border: 'border-blue-200',  label: 'En attente' },
};

const approvalConfig: Record<ApprovalStatus, { color: string; bg: string; border: string; label: string }> = {
  'approuvé':   { color: 'text-green-700',   bg: 'bg-green-50',   border: 'border-green-200',   label: 'Approuvé' },
  'en révision':{ color: 'text-yellow-700',  bg: 'bg-yellow-50',  border: 'border-yellow-200',  label: 'En révision' },
  'rejeté':     { color: 'text-red-700',     bg: 'bg-red-50',     border: 'border-red-200',     label: 'Rejeté' },
  'soumis':     { color: 'text-blue-700',    bg: 'bg-blue-50',    border: 'border-blue-200',    label: 'Soumis' },
};

const ROLES: RoleKey[] = ['Fédération', 'Ligue', 'Club', 'Coach', 'Arbitre', 'Maître'];
const BELT_CATEGORIES: { key: BeltCategory | 'all'; label: string }[] = [
  { key: 'all', label: 'Toutes' },
  { key: 'couleur', label: 'Ceintures de couleurs' },
  { key: 'noire', label: 'Ceintures noires' },
];
const RESULTS: { key: ExamResult | 'all'; label: string }[] = [
  { key: 'all', label: 'Tous résultats' },
  { key: 'reçu', label: 'Reçu' },
  { key: 'ajourné', label: 'Ajourné' },
  { key: 'en attente', label: 'En attente' },
];

// ─── Belt Badge ───────────────────────────────────────────────────────────────

function BeltBadge({ beltId, size = 'sm' }: { beltId: string; size?: 'xs' | 'sm' }) {
  const belt = getBelt(beltId);
  const px = size === 'xs' ? 'px-2 py-0.5 text-xs' : 'px-2.5 py-1 text-xs';
  return (
    <span className={`inline-flex items-center gap-1 rounded-full font-600 border ${px} ${belt.bg} ${belt.color} ${belt.border}`}>
      {belt.category === 'noire' && belt.dan && (
        <span className="flex gap-0.5">
          {Array.from({ length: Math.min(belt.dan, 3) }).map((_, i) => (
            <Star key={i} size={8} className="fill-current" />
          ))}
        </span>
      )}
      {belt.label}
    </span>
  );
}

// ─── Candidate Detail Modal ───────────────────────────────────────────────────

interface ModalProps {
  candidate: Candidate;
  role: RoleKey;
  onClose: () => void;
  onApprove?: (id: string) => void;
  onReject?: (id: string) => void;
}

function CandidateModal({ candidate, role, onClose, onApprove, onReject }: ModalProps) {
  const { isSuperAdmin } = useAuth();
  const perms = isSuperAdmin
    ? { canCreate: true, canApprove: true, canReject: true, canView: true, canEdit: true, approvalLabel: 'Super Administrateur' }
    : rolePermissions[role];
  const result = resultConfig[candidate.result];
  const approval = approvalConfig[candidate.approvalStatus];
  const ResultIcon = result.icon;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-navy-900/60 backdrop-blur-sm animate-fade-in">
      <div className="bg-white rounded-2xl card-shadow-lg w-full max-w-lg overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 flex items-center justify-between border-b border-navy-100 bg-white">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl bg-primary-100">
              <Award size={18} className="text-primary-600" />
            </div>
            <div>
              <h2 className="text-base font-700 text-navy-800">{candidate.name}</h2>
              <p className="text-xs text-navy-400">{candidate.licenseNo}</p>
            </div>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-navy-100 text-navy-400 transition-colors">
            <X size={18} />
          </button>
        </div>

        {/* Body */}
        <div className="px-6 py-5 space-y-5">
          {/* Belt progression */}
          <div className="flex items-center gap-3 p-4 rounded-xl bg-navy-50 border border-navy-100">
            <div className="text-center">
              <p className="text-xs text-navy-400 mb-1.5">Ceinture actuelle</p>
              <BeltBadge beltId={candidate.currentBelt} />
            </div>
            <div className="flex-1 flex items-center justify-center">
              <div className="flex items-center gap-1">
                <div className="w-8 h-0.5 bg-navy-200" />
                <Award size={16} className="text-primary-500" />
                <div className="w-8 h-0.5 bg-navy-200" />
              </div>
            </div>
            <div className="text-center">
              <p className="text-xs text-navy-400 mb-1.5">Ceinture visée</p>
              <BeltBadge beltId={candidate.targetBelt} />
            </div>
          </div>

          {/* Info grid */}
          <div className="grid grid-cols-2 gap-3 text-sm">
            <div className="flex items-start gap-2">
              <Users size={14} className="text-navy-400 mt-0.5 shrink-0" />
              <div>
                <p className="text-xs text-navy-400">Club</p>
                <p className="font-600 text-navy-700">{candidate.club}</p>
              </div>
            </div>
            <div className="flex items-start gap-2">
              <Layers size={14} className="text-navy-400 mt-0.5 shrink-0" />
              <div>
                <p className="text-xs text-navy-400">Ligue</p>
                <p className="font-600 text-navy-700">{candidate.ligue}</p>
              </div>
            </div>
            <div className="flex items-start gap-2">
              <Calendar size={14} className="text-navy-400 mt-0.5 shrink-0" />
              <div>
                <p className="text-xs text-navy-400">Date d'examen</p>
                <p className="font-600 text-navy-700">{candidate.examDate}</p>
              </div>
            </div>
            <div className="flex items-start gap-2">
              <Shield size={14} className="text-navy-400 mt-0.5 shrink-0" />
              <div>
                <p className="text-xs text-navy-400">Coach / Maître</p>
                <p className="font-600 text-navy-700">{candidate.coach}</p>
              </div>
            </div>
          </div>

          {/* Status row */}
          <div className="flex items-center gap-2 flex-wrap">
            <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-600 border ${result.bg} ${result.color} ${result.border}`}>
              <ResultIcon size={12} /> {result.label}
            </span>
            <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-600 border ${approval.bg} ${approval.color} ${approval.border}`}>
              {approval.label}
            </span>
            <span className="px-3 py-1 rounded-full text-xs font-600 bg-navy-50 text-navy-600 border border-navy-200">
              {candidate.beltCategory === 'noire' ? 'Ceinture noire' : 'Ceinture de couleur'}
            </span>
          </div>

          {/* Notes */}
          {candidate.notes && (
            <div className="p-3 rounded-xl bg-yellow-50 border border-yellow-200 flex items-start gap-2.5">
              <AlertCircle size={14} className="text-yellow-600 mt-0.5 shrink-0" />
              <p className="text-xs text-yellow-800">{candidate.notes}</p>
            </div>
          )}

          {/* Documents & Affiches */}
          <div className="pt-1 border-t border-navy-100">
            <EventFilesSection
              eventType="grade"
              eventId={candidate.id}
              eventName={`Passage de grade — ${candidate.name}`}
              canUpload={true}
            />
          </div>

          {/* Approval workflow */}
          {(perms.canApprove || perms.canReject) && candidate.approvalStatus !== 'approuvé' && candidate.approvalStatus !== 'rejeté' && (
            <div className="p-4 rounded-xl bg-primary-50 border border-primary-100">
              <p className="text-xs font-600 text-primary-700 mb-3 flex items-center gap-1.5">
                <BookOpen size={13} /> Workflow d'approbation — {perms.approvalLabel}
              </p>
              <div className="flex items-center gap-2">
                {perms.canApprove && (
                  <button
                    onClick={() => { onApprove?.(candidate.id); onClose(); }}
                    className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-green-600 text-white text-sm font-600 hover:bg-green-700 transition-all active:scale-95"
                  >
                    <ThumbsUp size={14} /> Approuver
                  </button>
                )}
                {perms.canReject && (
                  <button
                    onClick={() => { onReject?.(candidate.id); onClose(); }}
                    className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-red-600 text-white text-sm font-600 hover:bg-red-700 transition-all active:scale-95"
                  >
                    <ThumbsDown size={14} /> Rejeter
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-navy-100 flex justify-end bg-navy-50/40">
          <button onClick={onClose} className="px-4 py-2 rounded-xl border border-navy-200 text-sm font-600 text-navy-600 hover:bg-navy-100 transition-all">
            Fermer
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Create/Edit Modal ────────────────────────────────────────────────────────

interface CreateModalProps {
  onClose: () => void;
}

function CreateCandidateModal({ onClose }: CreateModalProps) {
  const [form, setForm] = useState({ name: '', club: '', ligue: '', currentBelt: 'rouge', targetBelt: '1dan', examDate: '', coach: '', licenseNo: '' });

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-navy-900/60 backdrop-blur-sm animate-fade-in">
      <div className="bg-white rounded-2xl card-shadow-lg w-full max-w-lg overflow-hidden">
        <div className="px-6 py-4 flex items-center justify-between border-b border-navy-100">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl bg-primary-100">
              <Plus size={18} className="text-primary-600" />
            </div>
            <h2 className="text-base font-700 text-navy-800">Nouveau passage de grade</h2>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-navy-100 text-navy-400 transition-colors">
            <X size={18} />
          </button>
        </div>
        <div className="px-6 py-5 space-y-4 max-h-[70vh] overflow-y-auto">
          <div>
            <label className="block text-xs font-600 text-navy-600 mb-1.5">Nom du candidat</label>
            <input type="text" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Prénom Nom" className="w-full px-3.5 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 placeholder-navy-300 focus:outline-none focus:ring-2 focus:ring-primary-300 focus:border-primary-400 transition-all" />
          </div>
          <div>
            <label className="block text-xs font-600 text-navy-600 mb-1.5">N° de licence</label>
            <input type="text" value={form.licenseNo} onChange={(e) => setForm({ ...form, licenseNo: e.target.value })} placeholder="TKD-XXXX-XXXX" className="w-full px-3.5 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 placeholder-navy-300 focus:outline-none focus:ring-2 focus:ring-primary-300 focus:border-primary-400 transition-all" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-600 text-navy-600 mb-1.5">Club</label>
              <input type="text" value={form.club} onChange={(e) => setForm({ ...form, club: e.target.value })} placeholder="Nom du club" className="w-full px-3.5 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 placeholder-navy-300 focus:outline-none focus:ring-2 focus:ring-primary-300 focus:border-primary-400 transition-all" />
            </div>
            <div>
              <label className="block text-xs font-600 text-navy-600 mb-1.5">Ligue</label>
              <input type="text" value={form.ligue} onChange={(e) => setForm({ ...form, ligue: e.target.value })} placeholder="Ligue" className="w-full px-3.5 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 placeholder-navy-300 focus:outline-none focus:ring-2 focus:ring-primary-300 focus:border-primary-400 transition-all" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-600 text-navy-600 mb-1.5">Ceinture actuelle</label>
              <div className="relative">
                <select value={form.currentBelt} onChange={(e) => setForm({ ...form, currentBelt: e.target.value })} className="w-full appearance-none px-3.5 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300 focus:border-primary-400 bg-white transition-all">
                  {beltLevels.map((b) => <option key={b.id} value={b.id}>{b.label}</option>)}
                </select>
                <ChevronDown size={14} className="absolute right-3 top-1/2 -translate-y-1/2 text-navy-400 pointer-events-none" />
              </div>
            </div>
            <div>
              <label className="block text-xs font-600 text-navy-600 mb-1.5">Ceinture visée</label>
              <div className="relative">
                <select value={form.targetBelt} onChange={(e) => setForm({ ...form, targetBelt: e.target.value })} className="w-full appearance-none px-3.5 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300 focus:border-primary-400 bg-white transition-all">
                  {beltLevels.map((b) => <option key={b.id} value={b.id}>{b.label}</option>)}
                </select>
                <ChevronDown size={14} className="absolute right-3 top-1/2 -translate-y-1/2 text-navy-400 pointer-events-none" />
              </div>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-600 text-navy-600 mb-1.5">Date d'examen</label>
              <input type="text" value={form.examDate} onChange={(e) => setForm({ ...form, examDate: e.target.value })} placeholder="Ex: 15 Avr 2026" className="w-full px-3.5 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 placeholder-navy-300 focus:outline-none focus:ring-2 focus:ring-primary-300 focus:border-primary-400 transition-all" />
            </div>
            <div>
              <label className="block text-xs font-600 text-navy-600 mb-1.5">Coach / Maître</label>
              <input type="text" value={form.coach} onChange={(e) => setForm({ ...form, coach: e.target.value })} placeholder="Nom du coach" className="w-full px-3.5 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 placeholder-navy-300 focus:outline-none focus:ring-2 focus:ring-primary-300 focus:border-primary-400 transition-all" />
            </div>
          </div>
        </div>
        <div className="px-6 py-4 border-t border-navy-100 flex items-center justify-end gap-3 bg-navy-50/40">
          <button onClick={onClose} className="px-4 py-2 rounded-xl border border-navy-200 text-sm font-600 text-navy-600 hover:bg-navy-100 transition-all">Annuler</button>
          <button onClick={onClose} className="px-5 py-2 rounded-xl gradient-orange text-white text-sm font-600 hover:opacity-90 transition-all active:scale-95">Soumettre</button>
        </div>
      </div>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function GradesPage() {
  const [activeRole, setActiveRole] = useState<RoleKey>('Fédération');
  const [beltFilter, setBeltFilter] = useState<BeltCategory | 'all'>('all');
  const [resultFilter, setResultFilter] = useState<ExamResult | 'all'>('all');
  const [search, setSearch] = useState('');
  const [selectedCandidate, setSelectedCandidate] = useState<Candidate | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [candidates, setCandidates] = useState<Candidate[]>(mockCandidates);
  const { isSuperAdmin } = useAuth();

  const perms = isSuperAdmin
    ? { canCreate: true, canApprove: true, canReject: true, canView: true, canEdit: true, approvalLabel: 'Super Administrateur' }
    : rolePermissions[activeRole];

  const filtered = candidates.filter((c) => {
    const matchBelt = beltFilter === 'all' || c.beltCategory === beltFilter;
    const matchResult = resultFilter === 'all' || c.result === resultFilter;
    const matchSearch = !search || c.name.toLowerCase().includes(search.toLowerCase()) || c.club.toLowerCase().includes(search.toLowerCase()) || c.licenseNo.toLowerCase().includes(search.toLowerCase());
    return matchBelt && matchResult && matchSearch;
  });

  const handleApprove = (id: string) => {
    setCandidates((prev) => prev.map((c) => c.id === id ? { ...c, approvalStatus: 'approuvé' } : c));
  };

  const handleReject = (id: string) => {
    setCandidates((prev) => prev.map((c) => c.id === id ? { ...c, approvalStatus: 'rejeté' } : c));
  };

  // Stats
  const total = candidates.length;
  const recus = candidates.filter((c) => c.result === 'reçu').length;
  const enAttente = candidates.filter((c) => c.result === 'en attente').length;
  const noires = candidates.filter((c) => c.beltCategory === 'noire').length;

  return (
    <div className="min-h-screen bg-navy-50/30">
      <TopBar />

      <main className="max-w-screen-2xl mx-auto px-4 lg:px-8 xl:px-10 2xl:px-16 py-8">

        {/* Page Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-8">
          <div>
            <div className="flex items-center gap-2.5 mb-1">
              <div className="p-2 rounded-xl bg-primary-100">
                <Award size={20} className="text-primary-600" />
              </div>
              <h1 className="text-2xl font-800 text-navy-900 tracking-tight">Passages de Grade</h1>
            </div>
            <p className="text-sm text-navy-500 ml-11">Gestion des examens, ceintures de couleurs et ceintures noires</p>
          </div>
          {perms.canCreate && (
            <button
              onClick={() => setShowCreate(true)}
              className="flex items-center gap-2 px-5 py-2.5 rounded-xl gradient-orange text-white text-sm font-600 hover:opacity-90 transition-all active:scale-95 shrink-0"
            >
              <Plus size={16} /> Nouveau passage
            </button>
          )}
        </div>

        {/* Role Selector */}
        <div className="flex items-center gap-2 flex-wrap mb-6">
          <span className="text-xs font-600 text-navy-500 mr-1">Rôle :</span>
          {ROLES.map((role) => (
            <button
              key={role}
              onClick={() => setActiveRole(role)}
              className={`px-3.5 py-1.5 rounded-full text-xs font-600 border transition-all ${
                activeRole === role
                  ? 'bg-primary-600 text-white border-primary-600' :'bg-white text-navy-600 border-navy-200 hover:border-primary-300 hover:text-primary-600'
              }`}
            >
              {role}
            </button>
          ))}
        </div>

        {/* Stats Row */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
          {[
            { label: 'Total candidats', value: total, icon: Users, color: 'text-navy-600', bg: 'bg-navy-100' },
            { label: 'Reçus', value: recus, icon: CheckCircle2, color: 'text-green-600', bg: 'bg-green-100' },
            { label: 'En attente', value: enAttente, icon: Clock, color: 'text-blue-600', bg: 'bg-blue-100' },
            { label: 'Ceintures noires', value: noires, icon: Star, color: 'text-primary-600', bg: 'bg-primary-100' },
          ].map((stat) => {
            const Icon = stat.icon;
            return (
              <div key={stat.label} className="bg-white rounded-2xl border border-navy-100 p-4 card-shadow-sm flex items-center gap-3">
                <div className={`p-2.5 rounded-xl ${stat.bg}`}>
                  <Icon size={18} className={stat.color} />
                </div>
                <div>
                  <p className="text-2xl font-800 text-navy-900 tabular-nums">{stat.value}</p>
                  <p className="text-xs text-navy-500">{stat.label}</p>
                </div>
              </div>
            );
          })}
        </div>

        {/* Belt Category Tabs */}
        <div className="flex items-center gap-1 mb-4 bg-white rounded-xl border border-navy-100 p-1 w-fit card-shadow-sm">
          {BELT_CATEGORIES.map((cat) => (
            <button
              key={cat.key}
              onClick={() => setBeltFilter(cat.key)}
              className={`px-4 py-2 rounded-lg text-sm font-600 transition-all ${
                beltFilter === cat.key
                  ? 'bg-primary-600 text-white' :'text-navy-600 hover:bg-navy-50'
              }`}
            >
              {cat.label}
            </button>
          ))}
        </div>

        {/* Filters Row */}
        <div className="flex flex-col sm:flex-row items-start sm:items-center gap-3 mb-6">
          {/* Search */}
          <div className="relative flex-1 max-w-sm">
            <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-navy-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Rechercher candidat, club, licence..."
              className="w-full pl-9 pr-4 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 placeholder-navy-300 focus:outline-none focus:ring-2 focus:ring-primary-300 focus:border-primary-400 bg-white transition-all"
            />
          </div>

          {/* Result filter */}
          <div className="relative">
            <Filter size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400 pointer-events-none" />
            <select
              value={resultFilter}
              onChange={(e) => setResultFilter(e.target.value as ExamResult | 'all')}
              className="appearance-none pl-8 pr-8 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-700 focus:outline-none focus:ring-2 focus:ring-primary-300 focus:border-primary-400 bg-white transition-all"
            >
              {RESULTS.map((r) => <option key={r.key} value={r.key}>{r.label}</option>)}
            </select>
            <ChevronDown size={14} className="absolute right-3 top-1/2 -translate-y-1/2 text-navy-400 pointer-events-none" />
          </div>

          <p className="text-sm text-navy-400 ml-auto">{filtered.length} candidat{filtered.length !== 1 ? 's' : ''}</p>
        </div>

        {/* Belt Legend */}
        <div className="bg-white rounded-2xl border border-navy-100 p-4 mb-6 card-shadow-sm">
          <p className="text-xs font-700 text-navy-500 uppercase tracking-wider mb-3">Niveaux de ceintures</p>
          <div className="flex flex-wrap gap-2">
            {(beltFilter === 'all' || beltFilter === 'couleur') && (
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs text-navy-400 font-600 mr-1">Couleurs :</span>
                {beltLevels.filter((b) => b.category === 'couleur').map((b) => (
                  <BeltBadge key={b.id} beltId={b.id} size="xs" />
                ))}
              </div>
            )}
            {beltFilter === 'all' && <div className="w-px h-5 bg-navy-200 mx-1" />}
            {(beltFilter === 'all' || beltFilter === 'noire') && (
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs text-navy-400 font-600 mr-1">Noires :</span>
                {beltLevels.filter((b) => b.category === 'noire').map((b) => (
                  <BeltBadge key={b.id} beltId={b.id} size="xs" />
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Candidates Table */}
        <div className="bg-white rounded-2xl border border-navy-100 card-shadow-sm overflow-hidden">
          {/* Table header */}
          <div className="hidden lg:grid grid-cols-[2fr_1.5fr_1fr_1fr_1fr_1fr_auto] gap-4 px-5 py-3 border-b border-navy-100 bg-navy-50/60">
            {['Candidat', 'Club / Ligue', 'Progression', "Date d'examen", 'Résultat', 'Approbation', ''].map((h) => (
              <p key={h} className="text-xs font-700 text-navy-500 uppercase tracking-wider">{h}</p>
            ))}
          </div>

          {/* Rows */}
          {filtered.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 text-center">
              <div className="p-4 rounded-2xl bg-navy-50 mb-4">
                <Award size={32} className="text-navy-300" />
              </div>
              <p className="text-navy-500 font-600 mb-1">Aucun candidat trouvé</p>
              <p className="text-sm text-navy-400">Modifiez vos filtres ou ajoutez un nouveau passage de grade</p>
            </div>
          ) : (
            <div className="divide-y divide-navy-50">
              {filtered.map((candidate) => {
                const result = resultConfig[candidate.result];
                const approval = approvalConfig[candidate.approvalStatus];
                const ResultIcon = result.icon;
                const canAct = (perms.canApprove || perms.canReject) && candidate.approvalStatus !== 'approuvé' && candidate.approvalStatus !== 'rejeté';

                return (
                  <div key={candidate.id} className="px-5 py-4 hover:bg-navy-50/40 transition-colors">
                    {/* Mobile layout */}
                    <div className="lg:hidden space-y-3">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <p className="font-700 text-navy-800 text-sm">{candidate.name}</p>
                          <p className="text-xs text-navy-400">{candidate.licenseNo} · {candidate.club}</p>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-600 border ${result.bg} ${result.color} ${result.border}`}>
                            <ResultIcon size={10} /> {result.label}
                          </span>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <BeltBadge beltId={candidate.currentBelt} size="xs" />
                        <span className="text-navy-300 text-xs">→</span>
                        <BeltBadge beltId={candidate.targetBelt} size="xs" />
                        <span className="text-xs text-navy-400 ml-auto">{candidate.examDate}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-600 border ${approval.bg} ${approval.color} ${approval.border}`}>
                          {approval.label}
                        </span>
                        <div className="flex items-center gap-1 ml-auto">
                          <button onClick={() => setSelectedCandidate(candidate)} className="p-1.5 rounded-lg hover:bg-navy-100 text-navy-400 transition-colors" title="Voir détails">
                            <Eye size={14} />
                          </button>
                          {canAct && perms.canApprove && (
                            <button onClick={() => handleApprove(candidate.id)} className="p-1.5 rounded-lg hover:bg-green-100 text-green-600 transition-colors" title="Approuver">
                              <ThumbsUp size={14} />
                            </button>
                          )}
                          {canAct && perms.canReject && (
                            <button onClick={() => handleReject(candidate.id)} className="p-1.5 rounded-lg hover:bg-red-100 text-red-600 transition-colors" title="Rejeter">
                              <ThumbsDown size={14} />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Desktop layout */}
                    <div className="hidden lg:grid grid-cols-[2fr_1.5fr_1fr_1fr_1fr_1fr_auto] gap-4 items-center">
                      {/* Candidate */}
                      <div>
                        <p className="font-700 text-navy-800 text-sm">{candidate.name}</p>
                        <p className="text-xs text-navy-400">{candidate.licenseNo}</p>
                      </div>
                      {/* Club / Ligue */}
                      <div>
                        <p className="text-sm text-navy-700 font-500">{candidate.club}</p>
                        <p className="text-xs text-navy-400">{candidate.ligue}</p>
                      </div>
                      {/* Belt progression */}
                      <div className="flex items-center gap-1.5">
                        <BeltBadge beltId={candidate.currentBelt} size="xs" />
                        <span className="text-navy-300 text-xs">→</span>
                        <BeltBadge beltId={candidate.targetBelt} size="xs" />
                      </div>
                      {/* Exam date */}
                      <div className="flex items-center gap-1.5 text-sm text-navy-600">
                        <Calendar size={13} className="text-navy-400 shrink-0" />
                        {candidate.examDate}
                      </div>
                      {/* Result */}
                      <div>
                        <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-600 border ${result.bg} ${result.color} ${result.border}`}>
                          <ResultIcon size={11} /> {result.label}
                        </span>
                      </div>
                      {/* Approval */}
                      <div>
                        <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-600 border ${approval.bg} ${approval.color} ${approval.border}`}>
                          {approval.label}
                        </span>
                      </div>
                      {/* Actions */}
                      <div className="flex items-center gap-1">
                        <button onClick={() => setSelectedCandidate(candidate)} className="p-1.5 rounded-lg hover:bg-navy-100 text-navy-400 transition-colors" title="Voir détails">
                          <Eye size={15} />
                        </button>
                        {canAct && perms.canApprove && (
                          <button onClick={() => handleApprove(candidate.id)} className="p-1.5 rounded-lg hover:bg-green-100 text-green-600 transition-colors" title="Approuver">
                            <ThumbsUp size={15} />
                          </button>
                        )}
                        {canAct && perms.canReject && (
                          <button onClick={() => handleReject(candidate.id)} className="p-1.5 rounded-lg hover:bg-red-100 text-red-600 transition-colors" title="Rejeter">
                            <ThumbsDown size={15} />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Role permissions info */}
        <div className="mt-6 p-4 bg-white rounded-2xl border border-navy-100 card-shadow-sm">
          <p className="text-xs font-700 text-navy-500 uppercase tracking-wider mb-3">Permissions — {activeRole}</p>
          <div className="flex flex-wrap gap-2">
            {[
              { label: 'Soumettre', active: perms.canCreate },
              { label: 'Approuver', active: perms.canApprove },
              { label: 'Rejeter', active: perms.canReject },
              { label: 'Modifier', active: perms.canEdit },
              { label: 'Consulter', active: perms.canView },
            ].map((p) => (
              <span key={p.label} className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-600 border ${p.active ? 'bg-green-50 text-green-700 border-green-200' : 'bg-navy-50 text-navy-400 border-navy-200 opacity-60'}`}>
                {p.active ? <CheckCircle2 size={11} /> : <XCircle size={11} />} {p.label}
              </span>
            ))}
            <span className="ml-auto text-xs text-navy-400 italic">{perms.approvalLabel}</span>
          </div>
        </div>
      </main>

      {/* Modals */}
      {selectedCandidate && (
        <CandidateModal
          candidate={selectedCandidate}
          role={activeRole}
          onClose={() => setSelectedCandidate(null)}
          onApprove={handleApprove}
          onReject={handleReject}
        />
      )}
      {showCreate && <CreateCandidateModal onClose={() => setShowCreate(false)} />}
    </div>
  );
}
