'use client';
import React, { useState } from 'react';
import TopBar from '@/components/TopBar';
import { ClipboardList, Plus, Pencil, Eye, CheckCircle2, Clock, Search, Calendar, MapPin, User, X, Shield, Award, Filter, RefreshCw, CheckCheck, Ban, UserCheck, UserPlus, AlertCircle, LayoutList, LayoutGrid, ChevronDown, ChevronUp, Download, FileText } from 'lucide-react';
import Icon from '@/components/ui/AppIcon';
import { alertDesignationAssignment } from '@/lib/emailAlerts';
import { useAuth } from '@/contexts/AuthContext';
import { useStaffGuard } from '@/hooks/useStaffGuard';


// ─── Types ───────────────────────────────────────────────────────────────────

type RoleKey = 'Fédération' | 'Ligue' | 'Club' | 'Coach' | 'Arbitre' | 'Maître';
type AssignmentStatus = 'en attente' | 'assigné' | 'confirmé' | 'absent';
type CompType = 'Kyorugi' | 'Poomsae' | 'Casse';
type ArbitreRole = 'Arbitre Central' | 'Arbitre de Coin' | 'Juge de Table' | 'Chronométreur';

interface Assignment {
  id: string;
  arbitreName: string;
  arbitreGrade: string;
  arbitreClub: string;
  competition: string;
  compType: CompType;
  compDate: string;
  location: string;
  role: ArbitreRole;
  status: AssignmentStatus;
  assignedBy: string;
  assignedDate: string;
  notes?: string;
}

// ─── Mock Data ────────────────────────────────────────────────────────────────

const mockAssignments: Assignment[] = [
  {
    id: 'a1', arbitreName: 'Mohamed Ben Ali', arbitreGrade: 'Arbitre National A', arbitreClub: 'Club Étoile Tunis',
    competition: 'Championnat National Kyorugi U18', compType: 'Kyorugi',
    compDate: '12–14 Avr 2026', location: 'Tunis — Salle Omnisports',
    role: 'Arbitre Central', status: 'confirmé',
    assignedBy: 'Fédération Nationale', assignedDate: '01 Avr 2026',
    notes: 'Expérience requise catégorie U18'
  },
  {
    id: 'a2', arbitreName: 'Sonia Trabelsi', arbitreGrade: 'Arbitre International', arbitreClub: 'Club Sfax TKD',
    competition: 'Championnat National Kyorugi U18', compType: 'Kyorugi',
    compDate: '12–14 Avr 2026', location: 'Tunis — Salle Omnisports',
    role: 'Arbitre de Coin', status: 'confirmé',
    assignedBy: 'Fédération Nationale', assignedDate: '01 Avr 2026',
  },
  {
    id: 'a3', arbitreName: 'Karim Mansouri', arbitreGrade: 'Arbitre Régional B', arbitreClub: 'Ligue Nord',
    competition: 'Open Poomsae Ligue Nord', compType: 'Poomsae',
    compDate: '20 Avr 2026', location: 'Bizerte — Complexe Sportif',
    role: 'Juge de Table', status: 'en attente',
    assignedBy: 'Ligue Nord', assignedDate: '05 Avr 2026',
  },
  {
    id: 'a4', arbitreName: 'Fatma Khelifi', arbitreGrade: 'Arbitre National B', arbitreClub: 'Club Monastir',
    competition: 'Open Poomsae Ligue Nord', compType: 'Poomsae',
    compDate: '20 Avr 2026', location: 'Bizerte — Complexe Sportif',
    role: 'Arbitre Central', status: 'assigné',
    assignedBy: 'Ligue Nord', assignedDate: '06 Avr 2026',
    notes: 'En attente de confirmation de l\'arbitre'
  },
  {
    id: 'a5', arbitreName: 'Youssef Hamdi', arbitreGrade: 'Arbitre Régional A', arbitreClub: 'Club Sousse',
    competition: 'Coupe de Casse Interclubs', compType: 'Casse',
    compDate: '27 Avr 2026', location: 'Sfax — Dojo Central',
    role: 'Chronométreur', status: 'en attente',
    assignedBy: 'Ligue Sud', assignedDate: '07 Avr 2026',
  },
  {
    id: 'a6', arbitreName: 'Leila Bouzid', arbitreGrade: 'Arbitre International', arbitreClub: 'Fédération Nationale',
    competition: 'Grand Prix Kyorugi Senior', compType: 'Kyorugi',
    compDate: '3–4 Mai 2026', location: 'Sousse — Palais des Sports',
    role: 'Arbitre Central', status: 'assigné',
    assignedBy: 'Fédération Nationale', assignedDate: '06 Avr 2026',
  },
  {
    id: 'a7', arbitreName: 'Nabil Chaabane', arbitreGrade: 'Arbitre Régional B', arbitreClub: 'Club Nabeul',
    competition: 'Interligues Poomsae 2026', compType: 'Poomsae',
    compDate: '10–11 Avr 2026', location: 'Monastir — Salle Omnisports',
    role: 'Juge de Table', status: 'absent',
    assignedBy: 'Fédération Nationale', assignedDate: '28 Mar 2026',
    notes: 'Indisponible sur la période'
  },
  {
    id: 'a8', arbitreName: 'Amira Sassi', arbitreGrade: 'Arbitre National A', arbitreClub: 'Club Ariana',
    competition: 'Interligues Poomsae 2026', compType: 'Poomsae',
    compDate: '10–11 Avr 2026', location: 'Monastir — Salle Omnisports',
    role: 'Arbitre de Coin', status: 'confirmé',
    assignedBy: 'Fédération Nationale', assignedDate: '30 Mar 2026',
  },
  {
    id: 'a9', arbitreName: 'Riadh Gharbi', arbitreGrade: 'Arbitre Régional A', arbitreClub: 'Club Gafsa',
    competition: 'Championnat National Kyorugi U18', compType: 'Kyorugi',
    compDate: '12–14 Avr 2026', location: 'Tunis — Salle Omnisports',
    role: 'Chronométreur', status: 'en attente',
    assignedBy: 'Fédération Nationale', assignedDate: '03 Avr 2026',
  },
  {
    id: 'a10', arbitreName: 'Ines Maaloul', arbitreGrade: 'Arbitre National B', arbitreClub: 'Club Gabès',
    competition: 'Coupe de Casse Interclubs', compType: 'Casse',
    compDate: '27 Avr 2026', location: 'Sfax — Dojo Central',
    role: 'Arbitre de Coin', status: 'assigné',
    assignedBy: 'Ligue Sud', assignedDate: '07 Avr 2026',
  },
  {
    id: 'a11', arbitreName: 'Tarek Bouaziz', arbitreGrade: 'Arbitre Régional A', arbitreClub: 'Club Kélibia',
    competition: 'Grand Prix Kyorugi Senior', compType: 'Kyorugi',
    compDate: '3–4 Mai 2026', location: 'Sousse — Palais des Sports',
    role: 'Arbitre de Coin', status: 'absent',
    assignedBy: 'Fédération Nationale', assignedDate: '02 Avr 2026',
    notes: 'Blessure — remplaçant requis'
  },
  {
    id: 'a12', arbitreName: 'Salma Jebali', arbitreGrade: 'Arbitre National A', arbitreClub: 'Club Hammamet',
    competition: 'Open Poomsae Ligue Nord', compType: 'Poomsae',
    compDate: '20 Avr 2026', location: 'Bizerte — Complexe Sportif',
    role: 'Juge de Table', status: 'confirmé',
    assignedBy: 'Ligue Nord', assignedDate: '08 Avr 2026',
  },
];

// ─── Role permissions ─────────────────────────────────────────────────────────

const rolePermissions: Record<RoleKey, {
  canCreate: boolean; canEdit: boolean; canAssign: boolean;
  canConfirm: boolean; canCancel: boolean; label: string;
}> = {
  Fédération: { canCreate: true,  canEdit: true,  canAssign: true,  canConfirm: true,  canCancel: true,  label: 'Gestionnaire fédéral' },
  Ligue:      { canCreate: true,  canEdit: true,  canAssign: true,  canConfirm: false, canCancel: true,  label: 'Gestionnaire de ligue' },
  Club:       { canCreate: false, canEdit: false, canAssign: false, canConfirm: false, canCancel: false, label: 'Lecture seule' },
  Coach:      { canCreate: false, canEdit: false, canAssign: false, canConfirm: false, canCancel: false, label: 'Lecture seule' },
  Arbitre:    { canCreate: false, canEdit: false, canAssign: false, canConfirm: true,  canCancel: false, label: 'Confirmation personnelle' },
  Maître:     { canCreate: false, canEdit: false, canAssign: false, canConfirm: false, canCancel: false, label: 'Lecture seule' },
};

// ─── Config ───────────────────────────────────────────────────────────────────

const statusConfig: Record<AssignmentStatus, {
  icon: React.ElementType; color: string; bg: string; border: string;
  label: string; dot: string; tabBg: string; tabText: string; tabActiveBg: string;
}> = {
  'en attente': {
    icon: Clock,
    color: 'text-amber-700', bg: 'bg-amber-50', border: 'border-amber-200',
    label: 'En attente', dot: 'bg-amber-500',
    tabBg: 'bg-amber-50 border-amber-200 text-amber-700',
    tabText: 'text-amber-600',
    tabActiveBg: 'bg-amber-500 text-white border-amber-500',
  },
  'assigné': {
    icon: UserPlus,
    color: 'text-blue-700', bg: 'bg-blue-50', border: 'border-blue-200',
    label: 'Assigné', dot: 'bg-blue-500',
    tabBg: 'bg-blue-50 border-blue-200 text-blue-700',
    tabText: 'text-blue-600',
    tabActiveBg: 'bg-blue-500 text-white border-blue-500',
  },
  'confirmé': {
    icon: CheckCircle2,
    color: 'text-emerald-700', bg: 'bg-emerald-50', border: 'border-emerald-200',
    label: 'Confirmé', dot: 'bg-emerald-500',
    tabBg: 'bg-emerald-50 border-emerald-200 text-emerald-700',
    tabText: 'text-emerald-600',
    tabActiveBg: 'bg-emerald-500 text-white border-emerald-500',
  },
  'absent': {
    icon: AlertCircle,
    color: 'text-red-700', bg: 'bg-red-50', border: 'border-red-200',
    label: 'Absent', dot: 'bg-red-500',
    tabBg: 'bg-red-50 border-red-200 text-red-700',
    tabText: 'text-red-600',
    tabActiveBg: 'bg-red-500 text-white border-red-500',
  },
};

const compTypeConfig: Record<CompType, { color: string; bg: string; border: string }> = {
  Kyorugi: { color: 'text-primary-700', bg: 'bg-primary-50',  border: 'border-primary-200' },
  Poomsae: { color: 'text-purple-700',  bg: 'bg-purple-50',   border: 'border-purple-200' },
  Casse:   { color: 'text-orange-700',  bg: 'bg-orange-50',   border: 'border-orange-200' },
};

const arbitreRoleConfig: Record<ArbitreRole, { color: string; bg: string }> = {
  'Arbitre Central':  { color: 'text-primary-700', bg: 'bg-primary-100' },
  'Arbitre de Coin':  { color: 'text-purple-700',  bg: 'bg-purple-100' },
  'Juge de Table':    { color: 'text-teal-700',    bg: 'bg-teal-100' },
  'Chronométreur':    { color: 'text-navy-600',    bg: 'bg-navy-100' },
};

const ROLES: RoleKey[] = ['Fédération', 'Ligue', 'Club', 'Coach', 'Arbitre', 'Maître'];
const ALL_STATUSES: AssignmentStatus[] = ['en attente', 'assigné', 'confirmé', 'absent'];
const ALL_COMP_TYPES: CompType[] = ['Kyorugi', 'Poomsae', 'Casse'];

// ─── Export Utilities ─────────────────────────────────────────────────────────

function exportDesignationsCSV(assignments: Assignment[]) {
  const headers = ['Arbitre', 'Grade', 'Club', 'Compétition', 'Type', 'Date', 'Lieu', 'Rôle assigné', 'Statut', 'Assigné par', 'Date assignation'];
  const rows = assignments.map(a => [
    a.arbitreName, a.arbitreGrade, a.arbitreClub,
    a.competition, a.compType, a.compDate, a.location,
    a.role, a.status, a.assignedBy, a.assignedDate,
  ]);
  const csv = [headers, ...rows].map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const el = document.createElement('a');
  el.href = url; el.download = 'designations.csv'; el.click();
  URL.revokeObjectURL(url);
}

function exportDesignationsPDF(assignments: Assignment[]) {
  const rows = assignments.map(a =>
    `<tr><td>${a.arbitreName}</td><td>${a.arbitreGrade}</td><td>${a.competition}</td><td>${a.compDate}</td><td>${a.location}</td><td>${a.role}</td><td>${a.status}</td></tr>`
  ).join('');
  const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Désignations</title>
  <style>body{font-family:Arial,sans-serif;font-size:11px;margin:20px}h1{font-size:16px;margin-bottom:12px}
  table{width:100%;border-collapse:collapse}th,td{border:1px solid #ccc;padding:5px 8px;text-align:left}
  th{background:#1e3a5f;color:#fff}tr:nth-child(even){background:#f5f7fa}
  @media print{body{margin:0}}</style></head>
  <body><h1>Liste des Désignations — ${new Date().toLocaleDateString('fr-FR')}</h1>
  <table><thead><tr><th>Arbitre</th><th>Grade</th><th>Compétition</th><th>Date</th><th>Lieu</th><th>Rôle</th><th>Statut</th></tr></thead>
  <tbody>${rows}</tbody></table></body></html>`;
  const win = window.open('', '_blank');
  if (win) { win.document.write(html); win.document.close(); win.print(); }
}

// ─── Action Modal ─────────────────────────────────────────────────────────────

type ModalMode = 'create' | 'edit' | 'view' | 'assign' | 'confirm' | 'cancel';

interface ModalProps {
  mode: ModalMode;
  assignment?: Assignment;
  onClose: () => void;
  onAction?: (id: string, newStatus: AssignmentStatus) => void;
  onCreate?: (data: Partial<Assignment>) => void;
}

function AssignmentModal({ mode, assignment, onClose, onAction, onCreate }: ModalProps) {
  const [form, setForm] = useState<Partial<Assignment>>(
    assignment ?? { compType: 'Kyorugi', status: 'en attente', role: 'Arbitre Central' }
  );
  const [comment, setComment] = useState('');

  const isView    = mode === 'view';
  const isCreate  = mode === 'create';
  const isEdit    = mode === 'edit';
  const isAssign  = mode === 'assign';
  const isConfirm = mode === 'confirm';
  const isCancel  = mode === 'cancel';

  const titles: Record<ModalMode, string> = {
    create:  'Nouvelle désignation',
    edit:    'Modifier la désignation',
    view:    'Détails de la désignation',
    assign:  'Assigner l\'arbitre',
    confirm: 'Confirmer la désignation',
    cancel:  'Annuler la désignation',
  };

  const handleAction = () => {
    if (isCreate) {
      onCreate?.(form);
      onClose();
      return;
    }
    if (!assignment) return;
    if (isAssign)  onAction?.(assignment.id, 'assigné');
    if (isConfirm) onAction?.(assignment.id, 'confirmé');
    if (isCancel)  onAction?.(assignment.id, 'absent');
    onClose();
  };

  const headerBg = isCancel ? 'bg-red-50' : isConfirm ? 'bg-emerald-50' : isAssign ? 'bg-blue-50' : 'bg-white';
  const iconBg   = isCancel ? 'bg-red-100' : isConfirm ? 'bg-emerald-100' : isAssign ? 'bg-blue-100' : 'bg-primary-100';
  const btnBg    = isCancel ? 'bg-red-500 hover:bg-red-600' : isConfirm ? 'bg-emerald-500 hover:bg-emerald-600' : isAssign ? 'bg-blue-500 hover:bg-blue-600' : 'gradient-orange hover:opacity-90';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-navy-900/60 backdrop-blur-sm animate-fade-in">
      <div className="bg-white rounded-2xl card-shadow-lg w-full max-w-lg overflow-hidden">
        {/* Header */}
        <div className={`px-6 py-4 flex items-center justify-between border-b border-navy-100 ${headerBg}`}>
          <div className="flex items-center gap-3">
            <div className={`p-2 rounded-xl ${iconBg}`}>
              {isCancel  ? <Ban size={18} className="text-red-600" /> :
               isConfirm ? <CheckCheck size={18} className="text-emerald-600" /> :
               isAssign  ? <UserPlus size={18} className="text-blue-600" /> :
               isView    ? <Eye size={18} className="text-primary-600" /> :
               <ClipboardList size={18} className="text-primary-600" />}
            </div>
            <h2 className="text-base font-700 text-navy-900">{titles[mode]}</h2>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-navy-100 text-navy-400 transition-colors">
            <X size={18} />
          </button>
        </div>

        <div className="p-6 space-y-4 max-h-[70vh] overflow-y-auto">
          {/* Detail view for action modals */}
          {(isView || isAssign || isConfirm || isCancel) && assignment && (
            <div className="space-y-3">
              <div className="flex items-center gap-3 p-3 bg-navy-50 rounded-xl">
                <div className="w-10 h-10 rounded-full bg-primary-100 flex items-center justify-center shrink-0">
                  <User size={18} className="text-primary-600" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-700 text-navy-900">{assignment.arbitreName}</p>
                  <p className="text-xs text-navy-500">{assignment.arbitreGrade} · {assignment.arbitreClub}</p>
                </div>
                <span className={`shrink-0 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-600 ${statusConfig[assignment.status].bg} ${statusConfig[assignment.status].border} border ${statusConfig[assignment.status].color}`}>
                  <span className={`w-1.5 h-1.5 rounded-full ${statusConfig[assignment.status].dot}`} />
                  {statusConfig[assignment.status].label}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="col-span-2 p-3 bg-navy-50 rounded-xl">
                  <p className="text-xs text-navy-400 mb-1">Compétition</p>
                  <p className="text-sm font-600 text-navy-800 leading-tight">{assignment.competition}</p>
                </div>
                <div className="p-3 bg-navy-50 rounded-xl">
                  <p className="text-xs text-navy-400 mb-1 flex items-center gap-1"><Calendar size={11} /> Date</p>
                  <p className="text-sm font-600 text-navy-800">{assignment.compDate}</p>
                </div>
                <div className="p-3 bg-navy-50 rounded-xl">
                  <p className="text-xs text-navy-400 mb-1 flex items-center gap-1"><MapPin size={11} /> Lieu</p>
                  <p className="text-sm font-600 text-navy-800 leading-tight">{assignment.location}</p>
                </div>
                <div className="p-3 bg-navy-50 rounded-xl">
                  <p className="text-xs text-navy-400 mb-1">Rôle assigné</p>
                  <span className={`inline-block px-2 py-0.5 rounded-lg text-xs font-600 ${arbitreRoleConfig[assignment.role].bg} ${arbitreRoleConfig[assignment.role].color}`}>
                    {assignment.role}
                  </span>
                </div>
                <div className="p-3 bg-navy-50 rounded-xl">
                  <p className="text-xs text-navy-400 mb-1">Discipline</p>
                  <span className={`inline-block px-2 py-0.5 rounded-lg text-xs font-600 border ${compTypeConfig[assignment.compType].bg} ${compTypeConfig[assignment.compType].color} ${compTypeConfig[assignment.compType].border}`}>
                    {assignment.compType}
                  </span>
                </div>
              </div>

              {assignment.notes && (
                <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl">
                  <p className="text-xs text-amber-700 font-600 mb-1">Notes</p>
                  <p className="text-sm text-amber-800">{assignment.notes}</p>
                </div>
              )}

              {(isAssign || isConfirm || isCancel) && (
                <div>
                  <label className="block text-xs font-600 text-navy-600 mb-1.5">Commentaire (optionnel)</label>
                  <textarea
                    value={comment}
                    onChange={e => setComment(e.target.value)}
                    rows={3}
                    placeholder="Ajouter un commentaire..."
                    className="w-full px-3 py-2 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300 resize-none"
                  />
                </div>
              )}

              {isCancel && (
                <div className="p-3 bg-red-50 border border-red-200 rounded-xl">
                  <p className="text-xs text-red-700 font-600">⚠ Cette action marquera l'arbitre comme absent pour cet événement.</p>
                </div>
              )}
            </div>
          )}

          {/* Create / Edit form */}
          {(isCreate || isEdit) && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div className="col-span-2">
                  <label className="block text-xs font-600 text-navy-600 mb-1.5">Nom de l'arbitre / référé</label>
                  <input type="text" value={form.arbitreName ?? ''} onChange={e => setForm(f => ({ ...f, arbitreName: e.target.value }))}
                    placeholder="Nom complet" className="w-full px-3 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300" />
                </div>
                <div>
                  <label className="block text-xs font-600 text-navy-600 mb-1.5">Grade / Niveau</label>
                  <input type="text" value={form.arbitreGrade ?? ''} onChange={e => setForm(f => ({ ...f, arbitreGrade: e.target.value }))}
                    placeholder="ex: Arbitre National A" className="w-full px-3 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300" />
                </div>
                <div>
                  <label className="block text-xs font-600 text-navy-600 mb-1.5">Club / Ligue</label>
                  <input type="text" value={form.arbitreClub ?? ''} onChange={e => setForm(f => ({ ...f, arbitreClub: e.target.value }))}
                    placeholder="Club ou Ligue" className="w-full px-3 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300" />
                </div>
                <div className="col-span-2">
                  <label className="block text-xs font-600 text-navy-600 mb-1.5">Compétition / Événement</label>
                  <input type="text" value={form.competition ?? ''} onChange={e => setForm(f => ({ ...f, competition: e.target.value }))}
                    placeholder="Nom de la compétition" className="w-full px-3 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300" />
                </div>
                <div>
                  <label className="block text-xs font-600 text-navy-600 mb-1.5">Discipline</label>
                  <select value={form.compType ?? 'Kyorugi'} onChange={e => setForm(f => ({ ...f, compType: e.target.value as CompType }))}
                    className="w-full px-3 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white">
                    {ALL_COMP_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-600 text-navy-600 mb-1.5">Rôle assigné</label>
                  <select value={form.role ?? 'Arbitre Central'} onChange={e => setForm(f => ({ ...f, role: e.target.value as ArbitreRole }))}
                    className="w-full px-3 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white">
                    {(['Arbitre Central', 'Arbitre de Coin', 'Juge de Table', 'Chronométreur'] as ArbitreRole[]).map(r => (
                      <option key={r} value={r}>{r}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-600 text-navy-600 mb-1.5">Date</label>
                  <input type="text" value={form.compDate ?? ''} onChange={e => setForm(f => ({ ...f, compDate: e.target.value }))}
                    placeholder="ex: 12–14 Avr 2026" className="w-full px-3 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300" />
                </div>
                <div>
                  <label className="block text-xs font-600 text-navy-600 mb-1.5">Lieu</label>
                  <input type="text" value={form.location ?? ''} onChange={e => setForm(f => ({ ...f, location: e.target.value }))}
                    placeholder="Ville — Salle" className="w-full px-3 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300" />
                </div>
                <div className="col-span-2">
                  <label className="block text-xs font-600 text-navy-600 mb-1.5">Notes (optionnel)</label>
                  <textarea value={form.notes ?? ''} onChange={e => setForm(f => ({ ...f, notes: e.target.value }))}
                    rows={2} placeholder="Informations complémentaires..."
                    className="w-full px-3 py-2 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300 resize-none" />
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-navy-100 flex items-center justify-end gap-3">
          <button onClick={onClose} className="px-4 py-2 rounded-xl border border-navy-200 text-sm font-600 text-navy-600 hover:bg-navy-50 transition-colors">
            {isView ? 'Fermer' : 'Annuler'}
          </button>
          {!isView && (
            <button
              onClick={handleAction}
              className={`px-5 py-2 rounded-xl text-sm font-600 text-white transition-all active:scale-95 ${btnBg}`}
            >
              {isCreate  ? 'Créer la désignation' : isEdit    ?'Enregistrer': isAssign  ?'Confirmer l\'assignation' : isConfirm ?'Confirmer ma présence': 'Marquer absent'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
// ─── Assignment List Row ──────────────────────────────────────────────────────

interface RowProps {
  assignment: Assignment;
  perms: typeof rolePermissions[RoleKey];
  activeRole: RoleKey;
  onView: () => void;
  onAssign: () => void;
  onConfirm: () => void;
  onCancel: () => void;
  onEdit: () => void;
}

function AssignmentRow({ assignment: a, perms, activeRole, onView, onAssign, onConfirm, onCancel, onEdit }: RowProps) {
  const sc = statusConfig[a.status];
  const tc = compTypeConfig[a.compType];
  const rc = arbitreRoleConfig[a.role];

  const showAssign  = perms.canAssign  && a.status === 'en attente';
  const showConfirm = perms.canConfirm && (a.status === 'assigné' || (activeRole === 'Arbitre' && a.status === 'assigné'));
  const showCancel  = perms.canCancel  && (a.status === 'assigné' || a.status === 'confirmé');

  return (
    <tr className="border-b border-navy-50 hover:bg-navy-50/50 transition-colors group">
      {/* Arbitre */}
      <td className="px-4 py-3.5">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-full bg-primary-100 flex items-center justify-center shrink-0">
            <User size={15} className="text-primary-600" />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-700 text-navy-900 truncate">{a.arbitreName}</p>
            <p className="text-xs text-navy-400 truncate">{a.arbitreGrade}</p>
          </div>
        </div>
      </td>

      {/* Event */}
      <td className="px-4 py-3.5 hidden md:table-cell">
        <div className="min-w-0">
          <p className="text-sm font-500 text-navy-800 truncate max-w-[200px]">{a.competition}</p>
          <div className="flex items-center gap-1.5 mt-0.5">
            <span className={`px-1.5 py-0.5 rounded text-xs font-500 border ${tc.bg} ${tc.color} ${tc.border}`}>{a.compType}</span>
            <span className={`px-1.5 py-0.5 rounded text-xs font-600 ${rc.bg} ${rc.color}`}>{a.role}</span>
          </div>
        </div>
      </td>

      {/* Date */}
      <td className="px-4 py-3.5 hidden lg:table-cell">
        <div className="flex items-center gap-1.5 text-xs text-navy-600">
          <Calendar size={12} className="text-navy-400 shrink-0" />
          <span className="font-500">{a.compDate}</span>
        </div>
      </td>

      {/* Location */}
      <td className="px-4 py-3.5 hidden xl:table-cell">
        <div className="flex items-center gap-1.5 text-xs text-navy-600 max-w-[160px]">
          <MapPin size={12} className="text-navy-400 shrink-0" />
          <span className="truncate">{a.location}</span>
        </div>
      </td>

      {/* Status */}
      <td className="px-4 py-3.5">
        <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-600 border ${sc.bg} ${sc.border} ${sc.color}`}>
          <span className={`w-1.5 h-1.5 rounded-full ${sc.dot}`} />
          {sc.label}
        </span>
      </td>

      {/* Actions */}
      <td className="px-4 py-3.5">
        <div className="flex items-center gap-1.5 flex-wrap">
          <button onClick={onView}
            className="p-1.5 rounded-lg bg-navy-50 text-navy-500 hover:bg-navy-100 hover:text-navy-700 transition-colors" title="Voir détails">
            <Eye size={14} />
          </button>
          {perms.canEdit && (
            <button onClick={onEdit}
              className="p-1.5 rounded-lg bg-blue-50 text-blue-600 hover:bg-blue-100 transition-colors" title="Modifier">
              <Pencil size={14} />
            </button>
          )}
          {showAssign && (
            <button onClick={onAssign}
              className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-blue-50 text-blue-700 text-xs font-600 hover:bg-blue-100 transition-colors">
              <UserPlus size={13} /> Assigner
            </button>
          )}
          {showConfirm && (
            <button onClick={onConfirm}
              className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-50 text-emerald-700 text-xs font-600 hover:bg-emerald-100 transition-colors">
              <CheckCheck size={13} /> Confirmer
            </button>
          )}
          {showCancel && (
            <button onClick={onCancel}
              className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-red-50 text-red-700 text-xs font-600 hover:bg-red-100 transition-colors">
              <Ban size={13} /> Annuler
            </button>
          )}
        </div>
      </td>
    </tr>
  );
}

// ─── Assignment Card ──────────────────────────────────────────────────────────

interface CardProps {
  assignment: Assignment;
  perms: typeof rolePermissions[RoleKey];
  activeRole: RoleKey;
  onView: () => void;
  onAssign: () => void;
  onConfirm: () => void;
  onCancel: () => void;
  onEdit: () => void;
}

function AssignmentCard({ assignment: a, perms, activeRole, onView, onAssign, onConfirm, onCancel, onEdit }: CardProps) {
  const sc = statusConfig[a.status];
  const tc = compTypeConfig[a.compType];
  const rc = arbitreRoleConfig[a.role];

  const showAssign  = perms.canAssign  && a.status === 'en attente';
  const showConfirm = perms.canConfirm && a.status === 'assigné';
  const showCancel  = perms.canCancel  && (a.status === 'assigné' || a.status === 'confirmé');

  return (
    <div className="bg-white rounded-2xl border border-navy-100 hover:border-primary-200 hover:shadow-md transition-all duration-200 overflow-hidden">
      <div className={`h-1 w-full ${sc.dot}`} />
      <div className="p-5">
        {/* Header */}
        <div className="flex items-start justify-between gap-2 mb-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-primary-100 flex items-center justify-center shrink-0">
              <User size={18} className="text-primary-600" />
            </div>
            <div>
              <p className="text-sm font-700 text-navy-900">{a.arbitreName}</p>
              <p className="text-xs text-navy-500">{a.arbitreGrade}</p>
              <p className="text-xs text-navy-400">{a.arbitreClub}</p>
            </div>
          </div>
          <span className={`shrink-0 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-600 border ${sc.bg} ${sc.border} ${sc.color}`}>
            <span className={`w-1.5 h-1.5 rounded-full ${sc.dot}`} />
            {sc.label}
          </span>
        </div>

        {/* Event info */}
        <div className="space-y-2 mb-4">
          <div className="flex items-start gap-2">
            <Award size={13} className="text-navy-400 mt-0.5 shrink-0" />
            <p className="text-sm text-navy-700 font-500 leading-tight">{a.competition}</p>
          </div>
          <div className="flex items-center gap-2">
            <Calendar size={13} className="text-navy-400 shrink-0" />
            <p className="text-xs text-navy-600 font-500">{a.compDate}</p>
          </div>
          <div className="flex items-center gap-2">
            <MapPin size={13} className="text-navy-400 shrink-0" />
            <p className="text-xs text-navy-500 truncate">{a.location}</p>
          </div>
        </div>

        {/* Tags */}
        <div className="flex items-center gap-2 flex-wrap mb-4">
          <span className={`px-2.5 py-1 rounded-lg text-xs font-600 border ${tc.bg} ${tc.color} ${tc.border}`}>{a.compType}</span>
          <span className={`px-2.5 py-1 rounded-lg text-xs font-600 ${rc.bg} ${rc.color}`}>{a.role}</span>
        </div>

        {a.notes && (
          <div className="mb-4 px-3 py-2 bg-amber-50 border border-amber-100 rounded-lg">
            <p className="text-xs text-amber-700 leading-relaxed">{a.notes}</p>
          </div>
        )}

        {/* Assigned by */}
        <div className="flex items-center justify-between text-xs text-navy-400 mb-4 pt-3 border-t border-navy-50">
          <span>Par <span className="font-600 text-navy-600">{a.assignedBy}</span></span>
          <span>{a.assignedDate}</span>
        </div>

        {/* Actions */}
        <div className="flex items-center gap-2 flex-wrap">
          <button onClick={onView}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-navy-50 text-navy-600 text-xs font-600 hover:bg-navy-100 transition-colors">
            <Eye size={13} /> Voir
          </button>
          {perms.canEdit && (
            <button onClick={onEdit}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-50 text-blue-700 text-xs font-600 hover:bg-blue-100 transition-colors">
              <Pencil size={13} /> Modifier
            </button>
          )}
          {showAssign && (
            <button onClick={onAssign}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-50 text-blue-700 text-xs font-600 hover:bg-blue-100 transition-colors">
              <UserPlus size={13} /> Assigner
            </button>
          )}
          {showConfirm && (
            <button onClick={onConfirm}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-50 text-emerald-700 text-xs font-600 hover:bg-emerald-100 transition-colors">
              <CheckCheck size={13} /> Confirmer
            </button>
          )}
          {showCancel && (
            <button onClick={onCancel}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-50 text-red-700 text-xs font-600 hover:bg-red-100 transition-colors">
              <Ban size={13} /> Annuler
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function DesignationsPage() {
  const [activeRole, setActiveRole]     = useState<RoleKey>('Fédération');
  const [activeTab, setActiveTab]       = useState<AssignmentStatus | 'tous'>('tous');
  const [typeFilter, setTypeFilter]     = useState<CompType | 'tous'>('tous');
  const [search, setSearch]             = useState('');
  const [viewMode, setViewMode]         = useState<'list' | 'cards'>('list');
  const [modal, setModal]               = useState<{ mode: ModalMode; assignment?: Assignment } | null>(null);
  const [assignments, setAssignments]   = useState<Assignment[]>(mockAssignments);
  const [sortField, setSortField]       = useState<'arbitreName' | 'compDate' | 'competition'>('compDate');
  const [sortAsc, setSortAsc]           = useState(true);

  const { isSuperAdmin } = useAuth();
  const { isAuthorized, isLoading: guardLoading } = useStaffGuard();

  const perms = isSuperAdmin
    ? { canCreate: true, canEdit: true, canAssign: true, canConfirm: true, canCancel: true, label: 'Super Administrateur' }
    : rolePermissions[activeRole];

  const handleSort = (field: typeof sortField) => {
    if (sortField === field) setSortAsc(a => !a);
    else { setSortField(field); setSortAsc(true); }
  };

  const filtered = assignments
    .filter(a => {
      const matchTab    = activeTab === 'tous' || a.status === activeTab;
      const matchType   = typeFilter === 'tous' || a.compType === typeFilter;
      const matchSearch = !search ||
        a.arbitreName.toLowerCase().includes(search.toLowerCase()) ||
        a.competition.toLowerCase().includes(search.toLowerCase()) ||
        a.location.toLowerCase().includes(search.toLowerCase());
      const matchRole   = activeRole !== 'Arbitre' || ['a1', 'a2', 'a3'].includes(a.id);
      return matchTab && matchType && matchSearch && matchRole;
    })
    .sort((x, y) => {
      const a = x[sortField] ?? '';
      const b = y[sortField] ?? '';
      return sortAsc ? a.localeCompare(b) : b.localeCompare(a);
    });

  const handleAction = (id: string, newStatus: AssignmentStatus) => {
    setAssignments(prev => prev.map(a => a.id === id ? { ...a, status: newStatus } : a));
    if (newStatus === 'assigné' || newStatus === 'confirmé') {
      const target = assignments.find(a => a.id === id);
      if (target) {
        alertDesignationAssignment({
          arbitreName:  target.arbitreName,
          competition:  target.competition,
          role:         target.role,
          date:         target.compDate,
          location:     target.location,
          assignedBy:   target.assignedBy,
        });
      }
    }
  };

  const handleCreate = (data: Partial<Assignment>) => {
    const newItem: Assignment = {
      id: `a${Date.now()}`,
      arbitreName: data.arbitreName ?? 'Nouvel arbitre',
      arbitreGrade: data.arbitreGrade ?? '',
      arbitreClub: data.arbitreClub ?? '',
      competition: data.competition ?? '',
      compType: data.compType ?? 'Kyorugi',
      compDate: data.compDate ?? '',
      location: data.location ?? '',
      role: data.role ?? 'Arbitre Central',
      status: 'en attente',
      assignedBy: activeRole,
      assignedDate: new Date().toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' }),
      notes: data.notes,
    };
    setAssignments(prev => [newItem, ...prev]);
    alertDesignationAssignment({
      arbitreName: newItem.arbitreName,
      competition: newItem.competition,
      role:        newItem.role,
      date:        newItem.compDate,
      location:    newItem.location,
      assignedBy:  newItem.assignedBy,
    });
  };

  const tabCounts: Record<AssignmentStatus | 'tous', number> = {
    tous:         assignments.length,
    'en attente': assignments.filter(a => a.status === 'en attente').length,
    'assigné':    assignments.filter(a => a.status === 'assigné').length,
    'confirmé':   assignments.filter(a => a.status === 'confirmé').length,
    'absent':     assignments.filter(a => a.status === 'absent').length,
  };

  const SortIcon = ({ field }: { field: typeof sortField }) => (
    sortField === field
      ? (sortAsc ? <ChevronUp size={13} className="text-primary-500" /> : <ChevronDown size={13} className="text-primary-500" />)
      : <ChevronDown size={13} className="text-navy-300" />
  );

  return (
    <div className="min-h-screen bg-navy-50/40">
      <TopBar />

      <main className="max-w-screen-2xl mx-auto px-4 lg:px-8 xl:px-10 2xl:px-16 py-8">

        {/* Page Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-8">
          <div>
            <div className="flex items-center gap-3 mb-1">
              <div className="p-2.5 rounded-xl bg-primary-100">
                <ClipboardList size={22} className="text-primary-600" />
              </div>
              <h1 className="text-2xl font-800 text-navy-900">Désignations</h1>
            </div>
            <p className="text-sm text-navy-500 ml-12">Liste des désignations arbitres & référés par événement</p>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            {perms.canCreate && (
              <button
                onClick={() => setModal({ mode: 'create' })}
                className="flex items-center gap-2 px-5 py-2.5 rounded-xl gradient-orange text-white text-sm font-600 hover:opacity-90 transition-all active:scale-95 shadow-sm"
              >
                <Plus size={16} />
                Nouvelle désignation
              </button>
            )}
            {/* Export buttons */}
            <button
              onClick={() => exportDesignationsCSV(filtered)}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-emerald-300 bg-emerald-50 text-emerald-700 text-sm font-600 hover:bg-emerald-100 transition-all active:scale-95"
              title="Exporter en CSV"
            >
              <Download size={14} />
              CSV
            </button>
            <button
              onClick={() => exportDesignationsPDF(filtered)}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-rose-300 bg-rose-50 text-rose-700 text-sm font-600 hover:bg-rose-100 transition-all active:scale-95"
              title="Exporter en PDF"
            >
              <FileText size={14} />
              PDF
            </button>
          </div>
        </div>

        {/* KPI Bar */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-6">
          {[
            { label: 'En attente', value: tabCounts['en attente'], color: 'text-amber-700',   bg: 'bg-amber-50',   icon: Clock,         dot: 'bg-amber-500',   border: 'border-amber-100' },
            { label: 'Assignés',   value: tabCounts['assigné'],    color: 'text-blue-700',    bg: 'bg-blue-50',    icon: UserPlus,      dot: 'bg-blue-500',    border: 'border-blue-100' },
            { label: 'Confirmés',  value: tabCounts['confirmé'],   color: 'text-emerald-700', bg: 'bg-emerald-50', icon: CheckCircle2,  dot: 'bg-emerald-500', border: 'border-emerald-100' },
            { label: 'Absents',    value: tabCounts['absent'],     color: 'text-red-700',     bg: 'bg-red-50',     icon: AlertCircle,   dot: 'bg-red-500',     border: 'border-red-100' },
          ].map(s => (
            <div key={s.label} className={`${s.bg} rounded-2xl border ${s.border} p-4 flex items-center gap-3`}>
              <div className={`w-9 h-9 rounded-xl ${s.bg} flex items-center justify-center`}>
                <s.icon size={18} className={s.color} />
              </div>
              <div>
                <p className={`text-2xl font-800 ${s.color}`}>{s.value}</p>
                <p className="text-xs text-navy-500">{s.label}</p>
              </div>
            </div>
          ))}
        </div>

        {/* Role Selector */}
        <div className="bg-white rounded-2xl border border-navy-100 p-4 mb-5">
          <div className="flex items-center gap-2 mb-3">
            <Shield size={14} className="text-navy-400" />
            <span className="text-xs font-600 text-navy-500 uppercase tracking-wide">Rôle actif</span>
          </div>
          <div className="flex flex-wrap gap-2">
            {ROLES.map(r => (
              <button key={r} onClick={() => setActiveRole(r)}
                className={`px-4 py-2 rounded-xl text-sm font-600 transition-all ${
                  activeRole === r ? 'gradient-orange text-white shadow-sm' : 'bg-navy-50 text-navy-600 hover:bg-navy-100'
                }`}>
                {r}
              </button>
            ))}
          </div>
          <div className="mt-3 flex items-center gap-2 flex-wrap">
            <UserCheck size={13} className="text-navy-400" />
            <span className="text-xs text-navy-500">{rolePermissions[activeRole].label} —</span>
            {perms.canCreate  && <span className="text-xs px-2 py-0.5 bg-emerald-50 text-emerald-700 rounded-full border border-emerald-200">Créer</span>}
            {perms.canEdit    && <span className="text-xs px-2 py-0.5 bg-blue-50 text-blue-700 rounded-full border border-blue-200">Modifier</span>}
            {perms.canAssign  && <span className="text-xs px-2 py-0.5 bg-blue-50 text-blue-700 rounded-full border border-blue-200">Assigner</span>}
            {perms.canConfirm && <span className="text-xs px-2 py-0.5 bg-emerald-50 text-emerald-700 rounded-full border border-emerald-200">Confirmer</span>}
            {perms.canCancel  && <span className="text-xs px-2 py-0.5 bg-red-50 text-red-700 rounded-full border border-red-200">Annuler</span>}
            {!perms.canCreate && !perms.canEdit && !perms.canAssign && !perms.canConfirm && !perms.canCancel && (
              <span className="text-xs px-2 py-0.5 bg-navy-50 text-navy-500 rounded-full border border-navy-200">Lecture seule</span>
            )}
          </div>
        </div>

        {/* Status Tabs */}
        <div className="bg-white rounded-2xl border border-navy-100 mb-5 overflow-hidden">
          <div className="flex border-b border-navy-100 overflow-x-auto">
            {/* All tab */}
            <button
              onClick={() => setActiveTab('tous')}
              className={`flex items-center gap-2 px-5 py-3.5 text-sm font-600 whitespace-nowrap border-b-2 transition-all ${
                activeTab === 'tous' ?'border-primary-500 text-primary-600 bg-primary-50/50' :'border-transparent text-navy-500 hover:text-navy-700 hover:bg-navy-50'
              }`}
            >
              <ClipboardList size={15} />
              Toutes
              <span className={`px-2 py-0.5 rounded-full text-xs font-700 ${activeTab === 'tous' ? 'bg-primary-100 text-primary-700' : 'bg-navy-100 text-navy-600'}`}>
                {tabCounts.tous}
              </span>
            </button>

            {ALL_STATUSES.map(s => {
              const cfg = statusConfig[s];
              const Icon = cfg.icon;
              const isActive = activeTab === s;
              return (
                <button
                  key={s}
                  onClick={() => setActiveTab(s)}
                  className={`flex items-center gap-2 px-5 py-3.5 text-sm font-600 whitespace-nowrap border-b-2 transition-all ${
                    isActive
                      ? `border-current ${cfg.color} bg-opacity-30`
                      : 'border-transparent text-navy-500 hover:text-navy-700 hover:bg-navy-50'
                  }`}
                  style={isActive ? { borderBottomColor: 'currentColor' } : {}}
                >
                  <Icon size={15} className={isActive ? cfg.color : ''} />
                  {cfg.label}
                  <span className={`px-2 py-0.5 rounded-full text-xs font-700 ${isActive ? `${cfg.bg} ${cfg.color} border ${cfg.border}` : 'bg-navy-100 text-navy-600'}`}>
                    {tabCounts[s]}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Filters row */}
          <div className="px-4 py-3 flex flex-col sm:flex-row gap-3 items-start sm:items-center">
            {/* Search */}
            <div className="relative flex-1 min-w-0">
              <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
              <input
                type="text"
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder="Rechercher arbitre, compétition, lieu..."
                className="w-full pl-9 pr-4 py-2 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300"
              />
            </div>

            {/* Type filter */}
            <div className="flex items-center gap-1.5 flex-wrap">
              <Filter size={13} className="text-navy-400 shrink-0" />
              {(['tous', ...ALL_COMP_TYPES] as const).map(t => (
                <button key={t} onClick={() => setTypeFilter(t)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-600 transition-all ${
                    typeFilter === t ? 'bg-navy-800 text-white' : 'bg-navy-50 text-navy-600 hover:bg-navy-100'
                  }`}>
                  {t === 'tous' ? 'Tous' : t}
                </button>
              ))}
            </div>

            {/* View toggle */}
            <div className="flex items-center gap-1 bg-navy-50 rounded-xl p-1 shrink-0">
              <button onClick={() => setViewMode('list')}
                className={`p-1.5 rounded-lg transition-all ${viewMode === 'list' ? 'bg-white text-navy-800 shadow-sm' : 'text-navy-400'}`}
                title="Vue liste">
                <LayoutList size={15} />
              </button>
              <button onClick={() => setViewMode('cards')}
                className={`p-1.5 rounded-lg transition-all ${viewMode === 'cards' ? 'bg-white text-navy-800 shadow-sm' : 'text-navy-400'}`}
                title="Vue cartes">
                <LayoutGrid size={15} />
              </button>
            </div>

            {/* Reset */}
            {(activeTab !== 'tous' || typeFilter !== 'tous' || search) && (
              <button
                onClick={() => { setActiveTab('tous'); setTypeFilter('tous'); setSearch(''); }}
                className="flex items-center gap-1.5 text-xs text-primary-600 hover:text-primary-700 font-600 shrink-0"
              >
                <RefreshCw size={12} /> Réinitialiser
              </button>
            )}
          </div>
        </div>

        {/* Results count */}
        <div className="flex items-center justify-between mb-4">
          <p className="text-sm text-navy-500">
            <span className="font-700 text-navy-800">{filtered.length}</span> désignation{filtered.length !== 1 ? 's' : ''} trouvée{filtered.length !== 1 ? 's' : ''}
          </p>
        </div>

        {/* Content — List View */}
        {viewMode === 'list' ? (
          <div className="bg-white rounded-2xl border border-navy-100 overflow-hidden">
            {filtered.length > 0 ? (
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead>
                    <tr className="border-b border-navy-100 bg-navy-50/60">
                      <th className="px-4 py-3 text-left">
                        <button onClick={() => handleSort('arbitreName')} className="flex items-center gap-1 text-xs font-700 text-navy-500 uppercase tracking-wide hover:text-navy-700 transition-colors">
                          Arbitre / Référé <SortIcon field="arbitreName" />
                        </button>
                      </th>
                      <th className="px-4 py-3 text-left hidden md:table-cell">
                        <button onClick={() => handleSort('competition')} className="flex items-center gap-1 text-xs font-700 text-navy-500 uppercase tracking-wide hover:text-navy-700 transition-colors">
                          Événement <SortIcon field="competition" />
                        </button>
                      </th>
                      <th className="px-4 py-3 text-left hidden lg:table-cell">
                        <button onClick={() => handleSort('compDate')} className="flex items-center gap-1 text-xs font-700 text-navy-500 uppercase tracking-wide hover:text-navy-700 transition-colors">
                          Date <SortIcon field="compDate" />
                        </button>
                      </th>
                      <th className="px-4 py-3 text-left hidden xl:table-cell">
                        <span className="text-xs font-700 text-navy-500 uppercase tracking-wide">Lieu</span>
                      </th>
                      <th className="px-4 py-3 text-left">
                        <span className="text-xs font-700 text-navy-500 uppercase tracking-wide">Statut</span>
                      </th>
                      <th className="px-4 py-3 text-left">
                        <span className="text-xs font-700 text-navy-500 uppercase tracking-wide">Actions</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {filtered.map(a => (
                      <AssignmentRow
                        key={a.id}
                        assignment={a}
                        perms={perms}
                        activeRole={activeRole}
                        onView={() => setModal({ mode: 'view', assignment: a })}
                        onAssign={() => setModal({ mode: 'assign', assignment: a })}
                        onConfirm={() => setModal({ mode: 'confirm', assignment: a })}
                        onCancel={() => setModal({ mode: 'cancel', assignment: a })}
                        onEdit={() => setModal({ mode: 'edit', assignment: a })}
                      />
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center py-16 text-center">
                <div className="w-16 h-16 rounded-2xl bg-navy-100 flex items-center justify-center mb-4">
                  <ClipboardList size={28} className="text-navy-400" />
                </div>
                <p className="text-navy-600 font-600 mb-1">Aucune désignation trouvée</p>
                <p className="text-sm text-navy-400">Modifiez vos filtres ou créez une nouvelle désignation</p>
              </div>
            )}
          </div>
        ) : (
          /* Content — Cards View */
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {filtered.map(a => (
              <AssignmentCard
                key={a.id}
                assignment={a}
                perms={perms}
                activeRole={activeRole}
                onView={() => setModal({ mode: 'view', assignment: a })}
                onAssign={() => setModal({ mode: 'assign', assignment: a })}
                onConfirm={() => setModal({ mode: 'confirm', assignment: a })}
                onCancel={() => setModal({ mode: 'cancel', assignment: a })}
                onEdit={() => setModal({ mode: 'edit', assignment: a })}
              />
            ))}
            {filtered.length === 0 && (
              <div className="col-span-full flex flex-col items-center justify-center py-16 text-center">
                <div className="w-16 h-16 rounded-2xl bg-navy-100 flex items-center justify-center mb-4">
                  <ClipboardList size={28} className="text-navy-400" />
                </div>
                <p className="text-navy-600 font-600 mb-1">Aucune désignation trouvée</p>
                <p className="text-sm text-navy-400">Modifiez vos filtres ou créez une nouvelle désignation</p>
              </div>
            )}
          </div>
        )}
      </main>

      {/* Modal */}
      {modal && (
        <AssignmentModal
          mode={modal.mode}
          assignment={modal.assignment}
          onClose={() => setModal(null)}
          onAction={handleAction}
          onCreate={handleCreate}
        />
      )}
    </div>
  );
}
