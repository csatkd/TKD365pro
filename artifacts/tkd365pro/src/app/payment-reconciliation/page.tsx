'use client';
import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import TopBar from '@/components/TopBar';
import { ToastContainer, useToast } from '@/components/ui/Toast';
import { createClient } from '@/lib/supabase/client';
import { DollarSign, Users, Building2, ShieldCheck, Search, Filter, Download, RefreshCw, CheckCircle2, Clock, XCircle, AlertTriangle, ChevronDown, ChevronUp, Eye, FileText, Loader2, BarChart3, ArrowUpRight, ArrowDownRight, Minus, RotateCcw, Trophy, Layers, Activity, PieChart, X } from 'lucide-react';

// ─── Types ────────────────────────────────────────────────────────────────────

type PaymentStatus = 'paid' | 'pending_verification' | 'unpaid' | 'refunded' | 'waived';
type RecordType = 'competition_fee' | 'athlete_registration' | 'club_settlement' | 'revenue_audit';

interface ReconciliationRecord {
  id: string;
  record_type: RecordType;
  reference: string;
  entity_name: string;
  entity_type: 'athlete' | 'club' | 'federation';
  competition_name: string;
  category: string;
  amount_due: number;
  amount_paid: number;
  balance: number;
  payment_status: PaymentStatus;
  payment_method: string | null;
  payment_ref: string | null;
  payment_date: string | null;
  due_date: string;
  notes: string | null;
  created_at: string;
}

interface BalanceSummary {
  total_due: number;
  total_collected: number;
  total_pending: number;
  total_outstanding: number;
  total_refunded: number;
  total_waived: number;
  collection_rate: number;
  record_count: number;
}

interface ClubSettlement {
  club_name: string;
  athlete_count: number;
  total_fees: number;
  paid: number;
  pending: number;
  outstanding: number;
  settlement_status: 'settled' | 'partial' | 'outstanding';
}

// ─── Mock Data ────────────────────────────────────────────────────────────────

const MOCK_RECORDS: ReconciliationRecord[] = [
  { id: '1', record_type: 'competition_fee', reference: 'COMP-2026-001', entity_name: 'Ahmed Ben Ali', entity_type: 'athlete', competition_name: 'Championnat National U18', category: 'U18 -58kg Kyorugi', amount_due: 15000, amount_paid: 15000, balance: 0, payment_status: 'paid', payment_method: 'Virement bancaire', payment_ref: 'VIR-2026-001', payment_date: '2026-04-03', due_date: '2026-04-10', notes: null, created_at: '2026-04-01T10:00:00Z' },
  { id: '2', record_type: 'athlete_registration', reference: 'REG-2026-002', entity_name: 'Fatma Trabelsi', entity_type: 'athlete', competition_name: 'Championnat National Senior', category: 'Senior -67kg Kyorugi', amount_due: 15000, amount_paid: 15000, balance: 0, payment_status: 'pending_verification', payment_method: 'Chèque', payment_ref: 'CHQ-00123', payment_date: '2026-04-04', due_date: '2026-04-12', notes: 'Chèque reçu par courrier', created_at: '2026-04-02T09:30:00Z' },
  { id: '3', record_type: 'athlete_registration', reference: 'REG-2026-003', entity_name: 'Youssef Mansouri', entity_type: 'athlete', competition_name: 'Championnat National Senior', category: 'Senior -80kg Kyorugi', amount_due: 15000, amount_paid: 0, balance: 15000, payment_status: 'unpaid', payment_method: null, payment_ref: null, payment_date: null, due_date: '2026-04-12', notes: null, created_at: '2026-04-03T14:15:00Z' },
  { id: '4', record_type: 'competition_fee', reference: 'COMP-2026-004', entity_name: 'Sarra Khelifi', entity_type: 'athlete', competition_name: 'Open Poomsae Régional', category: 'U15 -44kg Poomsae', amount_due: 12000, amount_paid: 12000, balance: 0, payment_status: 'paid', payment_method: 'Espèces', payment_ref: null, payment_date: '2026-04-05', due_date: '2026-04-08', notes: 'Payé en main propre', created_at: '2026-04-04T11:00:00Z' },
  { id: '5', record_type: 'athlete_registration', reference: 'REG-2026-005', entity_name: 'Karim Bouazizi', entity_type: 'athlete', competition_name: 'Championnat National U21', category: 'U21 -68kg Kyorugi', amount_due: 15000, amount_paid: 15000, balance: 0, payment_status: 'refunded', payment_method: 'Virement bancaire', payment_ref: 'VIR-2026-005', payment_date: '2026-04-06', due_date: '2026-04-10', notes: 'Remboursé suite rejet dossier', created_at: '2026-04-05T08:45:00Z' },
  { id: '6', record_type: 'competition_fee', reference: 'COMP-2026-006', entity_name: 'Rania Hamdi', entity_type: 'athlete', competition_name: 'Open Poomsae Régional', category: 'U18 -44kg Poomsae', amount_due: 12000, amount_paid: 0, balance: 0, payment_status: 'waived', payment_method: null, payment_ref: null, payment_date: null, due_date: '2026-04-08', notes: 'Dispensée — athlète nationale', created_at: '2026-04-06T16:00:00Z' },
  { id: '7', record_type: 'club_settlement', reference: 'CLUB-2026-007', entity_name: 'Club Sfax TKD', entity_type: 'club', competition_name: 'Championnat National Senior', category: 'Poomsae Équipe Senior', amount_due: 36000, amount_paid: 36000, balance: 0, payment_status: 'pending_verification', payment_method: 'Virement bancaire', payment_ref: 'VIR-2026-007', payment_date: '2026-04-08', due_date: '2026-04-15', notes: null, created_at: '2026-04-07T10:30:00Z' },
  { id: '8', record_type: 'athlete_registration', reference: 'REG-2026-008', entity_name: 'Nour Belhaj', entity_type: 'athlete', competition_name: 'Open Poomsae Régional', category: 'U12 -30kg Poomsae', amount_due: 10500, amount_paid: 0, balance: 10500, payment_status: 'unpaid', payment_method: null, payment_ref: null, payment_date: null, due_date: '2026-04-08', notes: null, created_at: '2026-04-08T09:00:00Z' },
  { id: '9', record_type: 'club_settlement', reference: 'CLUB-2026-009', entity_name: 'Club Étoile Tunis', entity_type: 'club', competition_name: 'Championnat National U18', category: 'Règlement Club', amount_due: 75000, amount_paid: 45000, balance: 30000, payment_status: 'pending_verification', payment_method: 'Virement bancaire', payment_ref: 'VIR-2026-009', payment_date: '2026-04-09', due_date: '2026-04-20', notes: 'Paiement partiel reçu', created_at: '2026-04-09T11:00:00Z' },
  { id: '10', record_type: 'revenue_audit', reference: 'AUDIT-2026-010', entity_name: 'Fédération TKD', entity_type: 'federation', competition_name: 'Championnat National U18', category: 'Audit Revenus Compétition', amount_due: 250000, amount_paid: 220000, balance: 30000, payment_status: 'pending_verification', payment_method: 'Multiple', payment_ref: 'AUDIT-Q1-2026', payment_date: '2026-04-10', due_date: '2026-04-30', notes: 'Audit trimestriel Q1 2026', created_at: '2026-04-10T08:00:00Z' },
  { id: '11', record_type: 'competition_fee', reference: 'COMP-2026-011', entity_name: 'Mehdi Chaabane', entity_type: 'athlete', competition_name: 'Championnat National Senior', category: 'Senior +87kg Kyorugi', amount_due: 15000, amount_paid: 0, balance: 15000, payment_status: 'unpaid', payment_method: null, payment_ref: null, payment_date: null, due_date: '2026-04-12', notes: null, created_at: '2026-04-10T14:00:00Z' },
  { id: '12', record_type: 'club_settlement', reference: 'CLUB-2026-012', entity_name: 'Club Monastir Champ.', entity_type: 'club', competition_name: 'Open Poomsae Régional', category: 'Règlement Club', amount_due: 48000, amount_paid: 48000, balance: 0, payment_status: 'paid', payment_method: 'Virement bancaire', payment_ref: 'VIR-2026-012', payment_date: '2026-04-11', due_date: '2026-04-15', notes: null, created_at: '2026-04-11T09:00:00Z' },
];

const MOCK_CLUB_SETTLEMENTS: ClubSettlement[] = [
  { club_name: 'Club Étoile Tunis', athlete_count: 12, total_fees: 180000, paid: 150000, pending: 15000, outstanding: 15000, settlement_status: 'partial' },
  { club_name: 'Club Sfax TKD', athlete_count: 8, total_fees: 120000, paid: 120000, pending: 0, outstanding: 0, settlement_status: 'settled' },
  { club_name: 'Club Monastir Champ.', athlete_count: 6, total_fees: 90000, paid: 90000, pending: 0, outstanding: 0, settlement_status: 'settled' },
  { club_name: 'Club Sousse Elite', athlete_count: 5, total_fees: 75000, paid: 30000, pending: 15000, outstanding: 30000, settlement_status: 'outstanding' },
  { club_name: 'Club Bizerte TKD', athlete_count: 4, total_fees: 60000, paid: 60000, pending: 0, outstanding: 0, settlement_status: 'settled' },
  { club_name: 'Club Nabeul TKD', athlete_count: 3, total_fees: 45000, paid: 0, pending: 0, outstanding: 45000, settlement_status: 'outstanding' },
];

// ─── Helpers ──────────────────────────────────────────────────────────────────

function formatFCFA(amount: number): string {
  return new Intl.NumberFormat('fr-FR').format(amount) + ' FCFA';
}

function formatDate(dateStr: string | null): string {
  if (!dateStr) return '—';
  return new Date(dateStr).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' });
}

function escapeCSV(val: unknown): string {
  const str = val == null ? '' : String(val);
  if (str.includes(',') || str.includes('"') || str.includes('\n')) return `"${str.replace(/"/g, '""')}"`;
  return str;
}

function downloadCSV(filename: string, headers: string[], rows: Record<string, unknown>[]) {
  const head = headers.map(escapeCSV).join(',');
  const body = rows.map((r) => headers.map((h) => escapeCSV(r[h])).join(',')).join('\n');
  const blob = new Blob(['\uFEFF' + head + '\n' + body], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

const PAYMENT_STATUS_CONFIG: Record<PaymentStatus, { label: string; bg: string; text: string; icon: React.ReactNode }> = {
  paid: { label: 'Payé', bg: 'bg-emerald-50', text: 'text-emerald-700', icon: <CheckCircle2 className="w-3.5 h-3.5" /> },
  pending_verification: { label: 'En vérification', bg: 'bg-amber-50', text: 'text-amber-700', icon: <Clock className="w-3.5 h-3.5" /> },
  unpaid: { label: 'Non payé', bg: 'bg-red-50', text: 'text-red-700', icon: <XCircle className="w-3.5 h-3.5" /> },
  refunded: { label: 'Remboursé', bg: 'bg-sky-50', text: 'text-sky-700', icon: <RotateCcw className="w-3.5 h-3.5" /> },
  waived: { label: 'Dispensé', bg: 'bg-slate-50', text: 'text-slate-600', icon: <Minus className="w-3.5 h-3.5" /> },
};

const RECORD_TYPE_CONFIG: Record<RecordType, { label: string; color: string; icon: React.ReactNode }> = {
  competition_fee: { label: 'Frais Compétition', color: 'text-violet-600 bg-violet-50', icon: <Trophy className="w-3.5 h-3.5" /> },
  athlete_registration: { label: 'Inscription Athlète', color: 'text-blue-600 bg-blue-50', icon: <Users className="w-3.5 h-3.5" /> },
  club_settlement: { label: 'Règlement Club', color: 'text-orange-600 bg-orange-50', icon: <Building2 className="w-3.5 h-3.5" /> },
  revenue_audit: { label: 'Audit Revenus', color: 'text-teal-600 bg-teal-50', icon: <ShieldCheck className="w-3.5 h-3.5" /> },
};

// ─── Sub-components ───────────────────────────────────────────────────────────

function KPICard({ label, value, sub, trend, icon, accent }: {
  label: string; value: string; sub?: string; trend?: 'up' | 'down' | 'neutral';
  icon: React.ReactNode; accent: string;
}) {
  return (
    <div className="bg-white rounded-xl border border-slate-200 p-4 sm:p-5 flex items-start gap-3 sm:gap-4 shadow-sm hover:shadow-md transition-shadow">
      <div className={`w-10 h-10 sm:w-11 sm:h-11 rounded-xl flex items-center justify-center flex-shrink-0 ${accent}`}>
        {icon}
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-xs font-medium text-slate-500 uppercase tracking-wide mb-1 leading-tight">{label}</p>
        <p className="text-base sm:text-xl font-bold text-slate-900 leading-tight truncate">{value}</p>
        {sub && (
          <p className="text-xs text-slate-500 mt-1 flex items-center gap-1">
            {trend === 'up' && <ArrowUpRight className="w-3 h-3 text-emerald-500" />}
            {trend === 'down' && <ArrowDownRight className="w-3 h-3 text-red-500" />}
            {sub}
          </p>
        )}
      </div>
    </div>
  );
}

function StatusBadge({ status }: { status: PaymentStatus }) {
  const cfg = PAYMENT_STATUS_CONFIG[status];
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium border ${cfg.bg} ${cfg.text} border-current/20`}>
      {cfg.icon}
      {cfg.label}
    </span>
  );
}

function TypeBadge({ type }: { type: RecordType }) {
  const cfg = RECORD_TYPE_CONFIG[type];
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${cfg.color}`}>
      {cfg.icon}
      {cfg.label}
    </span>
  );
}

// ─── Collapsible Balance Report ───────────────────────────────────────────────

function BalanceReport({ summary }: { summary: BalanceSummary }) {
  const [expanded, setExpanded] = useState(true);

  return (
    <div className="bg-white rounded-xl border border-slate-200 mb-6 shadow-sm overflow-hidden">
      {/* Header — always visible, tap to toggle */}
      <button
        onClick={() => setExpanded(e => !e)}
        className="w-full flex items-center justify-between px-4 sm:px-5 py-3 sm:py-4 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-500 active:bg-slate-50 transition-colors"
        aria-expanded={expanded}
      >
        <div className="flex items-center gap-2">
          <PieChart className="w-4 h-4 text-slate-500 flex-shrink-0" />
          <span className="text-sm font-semibold text-slate-700">Rapport de Solde Global</span>
          <span className="hidden sm:inline text-xs text-slate-400 font-normal">— {summary.collection_rate}% collecté</span>
        </div>
        <div className="flex items-center gap-2">
          <span className="sm:hidden text-xs font-semibold text-violet-600">{summary.collection_rate}%</span>
          {expanded
            ? <ChevronUp className="w-4 h-4 text-slate-400" />
            : <ChevronDown className="w-4 h-4 text-slate-400" />
          }
        </div>
      </button>

      {/* Progress bar — always visible */}
      <div className="px-4 sm:px-5 pb-3">
        <div className="w-full h-2.5 sm:h-3 bg-slate-100 rounded-full overflow-hidden flex">
          <div
            className="h-full bg-emerald-500 transition-all duration-700"
            style={{ width: `${summary.total_due > 0 ? (summary.total_collected / summary.total_due) * 100 : 0}%` }}
          />
          <div
            className="h-full bg-amber-400 transition-all duration-700"
            style={{ width: `${summary.total_due > 0 ? (summary.total_pending / summary.total_due) * 100 : 0}%` }}
          />
          <div
            className="h-full bg-red-400 transition-all duration-700"
            style={{ width: `${summary.total_due > 0 ? (summary.total_outstanding / summary.total_due) * 100 : 0}%` }}
          />
        </div>
      </div>

      {/* Collapsible fee breakdown — stacked on mobile, flex-wrap on desktop */}
      {expanded && (
        <div className="px-4 sm:px-5 pb-4 border-t border-slate-100 pt-3">
          {/* Mobile: stacked 2-col grid */}
          <div className="grid grid-cols-2 sm:hidden gap-2">
            {[
              { label: 'Collecté', value: formatFCFA(summary.total_collected), color: 'bg-emerald-500', textColor: 'text-emerald-700' },
              { label: 'En vérification', value: formatFCFA(summary.total_pending), color: 'bg-amber-400', textColor: 'text-amber-700' },
              { label: 'Impayé', value: formatFCFA(summary.total_outstanding), color: 'bg-red-400', textColor: 'text-red-700' },
              { label: 'Remboursé', value: formatFCFA(summary.total_refunded), color: 'bg-sky-400', textColor: 'text-sky-700' },
              { label: 'Dispensé', value: formatFCFA(summary.total_waived), color: 'bg-slate-300', textColor: 'text-slate-600' },
              { label: 'Total dû', value: formatFCFA(summary.total_due), color: 'bg-violet-400', textColor: 'text-violet-700' },
            ].map(({ label, value, color, textColor }) => (
              <div key={label} className="bg-slate-50 rounded-lg p-2.5 flex flex-col gap-1">
                <div className="flex items-center gap-1.5">
                  <span className={`w-2 h-2 rounded-full flex-shrink-0 ${color}`} />
                  <span className="text-xs text-slate-500 leading-tight">{label}</span>
                </div>
                <span className={`text-sm font-bold ${textColor} leading-tight`}>{value}</span>
              </div>
            ))}
          </div>
          {/* Desktop: inline flex-wrap */}
          <div className="hidden sm:flex flex-wrap gap-4">
            {[
              { label: 'Collecté', value: formatFCFA(summary.total_collected), color: 'bg-emerald-500' },
              { label: 'En vérification', value: formatFCFA(summary.total_pending), color: 'bg-amber-400' },
              { label: 'Impayé', value: formatFCFA(summary.total_outstanding), color: 'bg-red-400' },
              { label: 'Remboursé', value: formatFCFA(summary.total_refunded), color: 'bg-sky-400' },
              { label: 'Dispensé', value: formatFCFA(summary.total_waived), color: 'bg-slate-300' },
            ].map(({ label, value, color }) => (
              <div key={label} className="flex items-center gap-1.5">
                <span className={`w-2.5 h-2.5 rounded-full ${color}`} />
                <span className="text-xs text-slate-600">{label}: <span className="font-semibold text-slate-800">{value}</span></span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Mobile Transaction Card ──────────────────────────────────────────────────

function MobileTransactionCard({ record, onOpen }: { record: ReconciliationRecord; onOpen: () => void }) {
  const isOverdue = record.payment_status === 'unpaid' && new Date(record.due_date) < new Date();
  const balanceColor = record.balance > 0 ? 'text-red-600' : record.balance < 0 ? 'text-amber-600' : 'text-emerald-600';

  return (
    <button
      onClick={onOpen}
      className={`w-full text-left bg-white rounded-xl border shadow-sm p-4 active:scale-[0.99] transition-transform focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-500 ${isOverdue ? 'border-red-200 bg-red-50/30' : 'border-slate-200'}`}
    >
      {/* Row 1: reference + status */}
      <div className="flex items-start justify-between gap-2 mb-2">
        <div className="flex items-center gap-1.5 min-w-0">
          {isOverdue && <AlertTriangle className="w-3.5 h-3.5 text-red-500 flex-shrink-0" />}
          <span className="font-mono text-xs font-bold text-slate-700 truncate">{record.reference}</span>
        </div>
        <StatusBadge status={record.payment_status} />
      </div>

      {/* Row 2: entity + type */}
      <div className="flex items-center justify-between mb-3">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-slate-900 truncate">{record.entity_name}</p>
          <p className="text-xs text-slate-400 truncate mt-0.5">{record.category}</p>
        </div>
        <TypeBadge type={record.record_type} />
      </div>

      {/* Row 3: stacked fee breakdown */}
      <div className="grid grid-cols-3 gap-2 bg-slate-50 rounded-lg p-2.5">
        <div className="text-center">
          <p className="text-xs text-slate-400 mb-0.5">Dû</p>
          <p className="text-xs font-bold text-slate-800 leading-tight">{new Intl.NumberFormat('fr-FR').format(record.amount_due)}</p>
        </div>
        <div className="text-center border-x border-slate-200">
          <p className="text-xs text-slate-400 mb-0.5">Payé</p>
          <p className="text-xs font-bold text-emerald-700 leading-tight">{new Intl.NumberFormat('fr-FR').format(record.amount_paid)}</p>
        </div>
        <div className="text-center">
          <p className="text-xs text-slate-400 mb-0.5">Solde</p>
          <p className={`text-xs font-bold leading-tight ${balanceColor}`}>{new Intl.NumberFormat('fr-FR').format(record.balance)}</p>
        </div>
      </div>

      {/* Row 4: competition + due date */}
      <div className="flex items-center justify-between mt-2.5 gap-2">
        <p className="text-xs text-slate-500 truncate flex-1">{record.competition_name}</p>
        <span className={`text-xs flex-shrink-0 ${isOverdue ? 'text-red-600 font-semibold' : 'text-slate-400'}`}>
          Éch. {formatDate(record.due_date)}
        </span>
      </div>
    </button>
  );
}

// ─── Touch-Friendly Detail Drawer ─────────────────────────────────────────────

function DetailDrawer({ record, onClose }: { record: ReconciliationRecord; onClose: () => void }) {
  const balanceColor = record.balance > 0 ? 'text-red-600' : record.balance < 0 ? 'text-amber-600' : 'text-emerald-600';
  const dragStartY = useRef<number>(0);
  const drawerRef = useRef<HTMLDivElement>(null);
  const [dragOffset, setDragOffset] = useState(0);
  const [isDragging, setIsDragging] = useState(false);

  // Swipe-to-close on mobile
  function handleTouchStart(e: React.TouchEvent) {
    dragStartY.current = e.touches[0].clientY;
    setIsDragging(true);
  }
  function handleTouchMove(e: React.TouchEvent) {
    const delta = e.touches[0].clientY - dragStartY.current;
    if (delta > 0) setDragOffset(delta);
  }
  function handleTouchEnd() {
    setIsDragging(false);
    if (dragOffset > 100) {
      onClose();
    } else {
      setDragOffset(0);
    }
  }

  // Lock body scroll when drawer is open
  useEffect(() => {
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = ''; };
  }, []);

  return (
    <div className="fixed inset-0 z-50 flex flex-col sm:flex-row">
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-black/40 backdrop-blur-sm"
        onClick={onClose}
      />

      {/* Mobile: bottom sheet | Desktop: right panel */}
      <div
        ref={drawerRef}
        className="relative mt-auto sm:mt-0 sm:ml-auto w-full sm:w-full sm:max-w-md bg-white shadow-2xl flex flex-col
          rounded-t-2xl sm:rounded-none
          max-h-[90vh] sm:max-h-none sm:h-full
          overflow-hidden"
        style={{
          transform: `translateY(${dragOffset}px)`,
          transition: isDragging ? 'none' : 'transform 0.3s ease',
        }}
      >
        {/* Mobile drag handle */}
        <div
          className="sm:hidden flex justify-center pt-3 pb-1 cursor-grab active:cursor-grabbing touch-none"
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
        >
          <div className="w-10 h-1 bg-slate-300 rounded-full" />
        </div>

        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 bg-slate-50 flex-shrink-0">
          <div>
            <p className="text-xs text-slate-500 font-medium uppercase tracking-wide">Détail Réconciliation</p>
            <p className="text-base font-bold text-slate-900 mt-0.5">{record.reference}</p>
          </div>
          <button
            onClick={onClose}
            className="p-2.5 rounded-xl hover:bg-slate-200 active:bg-slate-300 transition-colors min-w-[44px] min-h-[44px] flex items-center justify-center"
            aria-label="Fermer"
          >
            <X className="w-5 h-5 text-slate-500" />
          </button>
        </div>

        {/* Scrollable content */}
        <div className="p-5 space-y-5 flex-1 overflow-y-auto">
          {/* Badges */}
          <div className="flex items-center gap-2 flex-wrap">
            <TypeBadge type={record.record_type} />
            <StatusBadge status={record.payment_status} />
          </div>

          {/* Stacked fee breakdown — 3 cards */}
          <div className="grid grid-cols-1 gap-2">
            <div className="flex items-center justify-between bg-slate-50 rounded-xl p-3.5">
              <p className="text-sm text-slate-500">Montant dû</p>
              <p className="text-base font-bold text-slate-900">{formatFCFA(record.amount_due)}</p>
            </div>
            <div className="flex items-center justify-between bg-emerald-50 rounded-xl p-3.5">
              <p className="text-sm text-slate-500">Montant payé</p>
              <p className="text-base font-bold text-emerald-700">{formatFCFA(record.amount_paid)}</p>
            </div>
            <div className={`flex items-center justify-between rounded-xl p-3.5 ${record.balance > 0 ? 'bg-red-50' : 'bg-slate-50'}`}>
              <p className="text-sm text-slate-500">Solde restant</p>
              <p className={`text-lg font-bold ${balanceColor}`}>{formatFCFA(record.balance)}</p>
            </div>
          </div>

          {/* Detail rows */}
          <div className="space-y-0 divide-y divide-slate-100 rounded-xl border border-slate-100 overflow-hidden">
            {[
              { label: 'Entité', value: record.entity_name },
              { label: 'Type entité', value: record.entity_type === 'athlete' ? 'Athlète' : record.entity_type === 'club' ? 'Club' : 'Fédération' },
              { label: 'Compétition', value: record.competition_name },
              { label: 'Catégorie', value: record.category },
              { label: 'Méthode paiement', value: record.payment_method ?? '—' },
              { label: 'Référence paiement', value: record.payment_ref ?? '—' },
              { label: 'Date paiement', value: formatDate(record.payment_date) },
              { label: 'Date échéance', value: formatDate(record.due_date) },
              { label: 'Date création', value: formatDate(record.created_at) },
            ].map(({ label, value }) => (
              <div key={label} className="flex justify-between items-start gap-4 px-4 py-3 bg-white">
                <span className="text-xs text-slate-500 flex-shrink-0 pt-0.5">{label}</span>
                <span className="text-xs font-medium text-slate-800 text-right break-words max-w-[60%]">{value}</span>
              </div>
            ))}
          </div>

          {record.notes && (
            <div className="bg-amber-50 border border-amber-200 rounded-xl p-4">
              <p className="text-xs font-semibold text-amber-700 mb-1">Notes</p>
              <p className="text-sm text-amber-800 leading-relaxed">{record.notes}</p>
            </div>
          )}

          {/* Bottom safe area spacer for mobile */}
          <div className="h-4 sm:hidden" />
        </div>
      </div>
    </div>
  );
}

// ─── Main Component ───────────────────────────────────────────────────────────

type TabKey = 'overview' | 'registrations' | 'settlements' | 'audit';

export default function PaymentReconciliationPage() {
  const { toastSuccess, toastError } = useToast();
  const [records, setRecords] = useState<ReconciliationRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<TabKey>('overview');
  const [search, setSearch] = useState('');
  const [filterStatus, setFilterStatus] = useState('');
  const [filterType, setFilterType] = useState('');
  const [showFilters, setShowFilters] = useState(false);
  const [selectedRecord, setSelectedRecord] = useState<ReconciliationRecord | null>(null);
  const [lastRefresh, setLastRefresh] = useState<Date | null>(null);
  const [sortField, setSortField] = useState<keyof ReconciliationRecord>('created_at');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const supabase = createClient();
      const { data, error } = await supabase
        .from('competition_public_entries')
        .select('id, confirmation_code, athlete_full_name, club_name, category_name, entry_type, payment_status, entry_fee, created_at')
        .order('created_at', { ascending: false })
        .limit(50);

      if (data && !error && data.length > 0) {
        const mapped: ReconciliationRecord[] = data.map((e: Record<string, unknown>, i: number) => ({
          id: String(e.id),
          record_type: (e.entry_type === 'club' ? 'club_settlement' : 'athlete_registration') as RecordType,
          reference: String(e.confirmation_code ?? `REF-${i + 1}`),
          entity_name: String(e.athlete_full_name ?? ''),
          entity_type: e.entry_type === 'club' ? 'club' : 'athlete',
          competition_name: 'Compétition TKD365',
          category: String(e.category_name ?? ''),
          amount_due: Number(e.entry_fee ?? 0),
          amount_paid: (e.payment_status as string) === 'paid' ? Number(e.entry_fee ?? 0) : 0,
          balance: (e.payment_status as string) === 'paid' ? 0 : Number(e.entry_fee ?? 0),
          payment_status: (e.payment_status as PaymentStatus) ?? 'unpaid',
          payment_method: null,
          payment_ref: null,
          payment_date: null,
          due_date: new Date(Date.now() + 7 * 86400000).toISOString().split('T')[0],
          notes: null,
          created_at: String(e.created_at),
        }));
        setRecords(mapped);
      } else {
        setRecords(MOCK_RECORDS);
      }
    } catch {
      setRecords(MOCK_RECORDS);
    } finally {
      setLoading(false);
      setLastRefresh(new Date());
    }
  }, []);

  useEffect(() => {
    fetchData();
    const supabase = createClient();
    const channel = supabase
      .channel('payment-reconciliation-realtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'competition_public_entries' }, () => {
        fetchData();
      })
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [fetchData]);

  // ─── Computed ──────────────────────────────────────────────────────────────

  const summary: BalanceSummary = useMemo(() => {
    const total_due = records.reduce((s, r) => s + r.amount_due, 0);
    const total_collected = records.filter(r => r.payment_status === 'paid').reduce((s, r) => s + r.amount_paid, 0);
    const total_pending = records.filter(r => r.payment_status === 'pending_verification').reduce((s, r) => s + r.amount_due, 0);
    const total_outstanding = records.filter(r => r.payment_status === 'unpaid').reduce((s, r) => s + r.balance, 0);
    const total_refunded = records.filter(r => r.payment_status === 'refunded').reduce((s, r) => s + r.amount_paid, 0);
    const total_waived = records.filter(r => r.payment_status === 'waived').reduce((s, r) => s + r.amount_due, 0);
    const collection_rate = total_due > 0 ? Math.round((total_collected / total_due) * 100) : 0;
    return { total_due, total_collected, total_pending, total_outstanding, total_refunded, total_waived, collection_rate, record_count: records.length };
  }, [records]);

  const filtered = useMemo(() => {
    let list = [...records];
    if (search) {
      const q = search.toLowerCase();
      list = list.filter(r =>
        r.entity_name.toLowerCase().includes(q) ||
        r.reference.toLowerCase().includes(q) ||
        r.competition_name.toLowerCase().includes(q) ||
        r.category.toLowerCase().includes(q)
      );
    }
    if (filterStatus) list = list.filter(r => r.payment_status === filterStatus);
    if (filterType) list = list.filter(r => r.record_type === filterType);
    if (activeTab === 'registrations') list = list.filter(r => r.record_type === 'athlete_registration' || r.record_type === 'competition_fee');
    if (activeTab === 'settlements') list = list.filter(r => r.record_type === 'club_settlement');
    if (activeTab === 'audit') list = list.filter(r => r.record_type === 'revenue_audit');
    list.sort((a, b) => {
      const av = a[sortField] ?? '';
      const bv = b[sortField] ?? '';
      const cmp = String(av).localeCompare(String(bv));
      return sortDir === 'asc' ? cmp : -cmp;
    });
    return list;
  }, [records, search, filterStatus, filterType, activeTab, sortField, sortDir]);

  function toggleSort(field: keyof ReconciliationRecord) {
    if (sortField === field) setSortDir(d => d === 'asc' ? 'desc' : 'asc');
    else { setSortField(field); setSortDir('asc'); }
  }

  function SortIcon({ field }: { field: keyof ReconciliationRecord }) {
    if (sortField !== field) return <ChevronDown className="w-3.5 h-3.5 text-slate-400" />;
    return sortDir === 'asc' ? <ChevronUp className="w-3.5 h-3.5 text-slate-700" /> : <ChevronDown className="w-3.5 h-3.5 text-slate-700" />;
  }

  function handleExport() {
    const headers = ['Référence', 'Type', 'Entité', 'Compétition', 'Catégorie', 'Montant dû (FCFA)', 'Montant payé (FCFA)', 'Solde (FCFA)', 'Statut', 'Méthode', 'Date paiement', 'Échéance'];
    const rows = filtered.map(r => ({
      'Référence': r.reference,
      'Type': RECORD_TYPE_CONFIG[r.record_type].label,
      'Entité': r.entity_name,
      'Compétition': r.competition_name,
      'Catégorie': r.category,
      'Montant dû (FCFA)': r.amount_due,
      'Montant payé (FCFA)': r.amount_paid,
      'Solde (FCFA)': r.balance,
      'Statut': PAYMENT_STATUS_CONFIG[r.payment_status].label,
      'Méthode': r.payment_method ?? '',
      'Date paiement': r.payment_date ?? '',
      'Échéance': r.due_date,
    }));
    downloadCSV(`reconciliation_${new Date().toISOString().split('T')[0]}.csv`, headers, rows);
    toastSuccess('Export CSV téléchargé');
  }

  const tabs: { key: TabKey; label: string; icon: React.ReactNode }[] = [
    { key: 'overview', label: 'Vue d\'ensemble', icon: <BarChart3 className="w-4 h-4" /> },
    { key: 'registrations', label: 'Inscriptions & Frais', icon: <Users className="w-4 h-4" /> },
    { key: 'settlements', label: 'Règlements Clubs', icon: <Building2 className="w-4 h-4" /> },
    { key: 'audit', label: 'Audit Revenus', icon: <ShieldCheck className="w-4 h-4" /> },
  ];

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <ToastContainer />

      <div className="max-w-screen-2xl mx-auto px-3 sm:px-6 lg:px-8 py-5 sm:py-8">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4 mb-6 sm:mb-8">
          <div>
            <div className="flex items-center gap-2 mb-1 flex-wrap">
              <div className="w-8 h-8 rounded-lg bg-violet-600 flex items-center justify-center flex-shrink-0">
                <Activity className="w-4 h-4 text-white" />
              </div>
              <h1 className="text-xl sm:text-2xl font-bold text-slate-900" style={{ fontFamily: 'DM Sans, sans-serif' }}>
                Réconciliation des Paiements
              </h1>
              <span className="flex items-center gap-1 px-2 py-0.5 bg-emerald-50 text-emerald-700 text-xs font-semibold rounded-full border border-emerald-200">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                Temps réel
              </span>
            </div>
            <p className="text-xs sm:text-sm text-slate-500">
              Suivi des frais de compétition, inscriptions athlètes, règlements clubs et audits revenus
              {lastRefresh && <span className="ml-2 text-slate-400 hidden sm:inline">· Mis à jour {lastRefresh.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</span>}
            </p>
          </div>
          <div className="flex items-center gap-2 flex-shrink-0">
            <button
              onClick={fetchData}
              disabled={loading}
              className="flex items-center gap-2 px-3 py-2.5 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors disabled:opacity-50 min-h-[44px]"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Actualiser</span>
            </button>
            <button
              onClick={handleExport}
              className="flex items-center gap-2 px-3 sm:px-4 py-2.5 text-sm font-semibold text-white bg-violet-600 rounded-lg hover:bg-violet-700 transition-colors min-h-[44px]"
            >
              <Download className="w-4 h-4" />
              <span className="hidden sm:inline">Exporter CSV</span>
              <span className="sm:hidden">Export</span>
            </button>
          </div>
        </div>

        {/* KPI Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 mb-6 sm:mb-8">
          <KPICard
            label="Total Collecté"
            value={formatFCFA(summary.total_collected)}
            sub={`Taux: ${summary.collection_rate}%`}
            trend="up"
            icon={<DollarSign className="w-5 h-5 text-emerald-600" />}
            accent="bg-emerald-50"
          />
          <KPICard
            label="En Attente"
            value={formatFCFA(summary.total_pending)}
            sub={`${records.filter(r => r.payment_status === 'pending_verification').length} dossiers`}
            trend="neutral"
            icon={<Clock className="w-5 h-5 text-amber-600" />}
            accent="bg-amber-50"
          />
          <KPICard
            label="Impayés"
            value={formatFCFA(summary.total_outstanding)}
            sub={`${records.filter(r => r.payment_status === 'unpaid').length} dossiers`}
            trend="down"
            icon={<AlertTriangle className="w-5 h-5 text-red-600" />}
            accent="bg-red-50"
          />
          <KPICard
            label="Total Dû"
            value={formatFCFA(summary.total_due)}
            sub={`${summary.record_count} enregistrements`}
            trend="neutral"
            icon={<Layers className="w-5 h-5 text-violet-600" />}
            accent="bg-violet-50"
          />
        </div>

        {/* Collapsible Balance Report */}
        <BalanceReport summary={summary} />

        {/* Tabs */}
        <div className="flex gap-1 bg-white border border-slate-200 rounded-xl p-1 mb-6 shadow-sm overflow-x-auto no-scrollbar">
          {tabs.map(tab => (
            <button
              key={tab.key}
              onClick={() => setActiveTab(tab.key)}
              className={`flex items-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-2.5 rounded-lg text-xs sm:text-sm font-medium whitespace-nowrap transition-all min-h-[40px] ${
                activeTab === tab.key
                  ? 'bg-violet-600 text-white shadow-sm'
                  : 'text-slate-600 hover:bg-slate-50'
              }`}
            >
              {tab.icon}
              <span className="hidden xs:inline sm:inline">{tab.label}</span>
            </button>
          ))}
        </div>

        {/* Club Settlements Tab */}
        {activeTab === 'settlements' && (
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm mb-6">
            <div className="px-4 sm:px-6 py-4 border-b border-slate-100">
              <h2 className="text-base font-semibold text-slate-800">Règlements par Club</h2>
              <p className="text-xs text-slate-500 mt-0.5">Synthèse des soldes par club pour la période en cours</p>
            </div>
            {/* Mobile: stacked cards */}
            <div className="sm:hidden divide-y divide-slate-100">
              {MOCK_CLUB_SETTLEMENTS.map((club) => {
                const statusCfg = {
                  settled: { label: 'Soldé', cls: 'bg-emerald-50 text-emerald-700' },
                  partial: { label: 'Partiel', cls: 'bg-amber-50 text-amber-700' },
                  outstanding: { label: 'Impayé', cls: 'bg-red-50 text-red-700' },
                }[club.settlement_status];
                const pct = club.total_fees > 0 ? Math.round((club.paid / club.total_fees) * 100) : 0;
                return (
                  <div key={club.club_name} className="p-4">
                    <div className="flex items-center justify-between mb-2">
                      <div className="flex items-center gap-2">
                        <div className="w-8 h-8 rounded-lg bg-orange-50 flex items-center justify-center flex-shrink-0">
                          <Building2 className="w-4 h-4 text-orange-600" />
                        </div>
                        <div>
                          <p className="font-semibold text-slate-900 text-sm">{club.club_name}</p>
                          <p className="text-xs text-slate-400">{club.athlete_count} athlètes</p>
                        </div>
                      </div>
                      <span className={`px-2.5 py-1 rounded-full text-xs font-semibold ${statusCfg.cls}`}>{statusCfg.label}</span>
                    </div>
                    {/* Progress bar */}
                    <div className="w-full h-1.5 bg-slate-100 rounded-full mb-2 overflow-hidden">
                      <div className="h-full bg-emerald-500 rounded-full" style={{ width: `${pct}%` }} />
                    </div>
                    {/* Stacked fee breakdown */}
                    <div className="grid grid-cols-3 gap-2 bg-slate-50 rounded-lg p-2.5">
                      <div className="text-center">
                        <p className="text-xs text-slate-400 mb-0.5">Total dû</p>
                        <p className="text-xs font-bold text-slate-800">{new Intl.NumberFormat('fr-FR').format(club.total_fees)}</p>
                      </div>
                      <div className="text-center border-x border-slate-200">
                        <p className="text-xs text-slate-400 mb-0.5">Payé</p>
                        <p className="text-xs font-bold text-emerald-700">{new Intl.NumberFormat('fr-FR').format(club.paid)}</p>
                      </div>
                      <div className="text-center">
                        <p className="text-xs text-slate-400 mb-0.5">Impayé</p>
                        <p className="text-xs font-bold text-red-600">{new Intl.NumberFormat('fr-FR').format(club.outstanding)}</p>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
            {/* Desktop: table */}
            <div className="hidden sm:block overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-100">
                    <th className="text-left px-6 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Club</th>
                    <th className="text-center px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Athlètes</th>
                    <th className="text-right px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Total Dû</th>
                    <th className="text-right px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Payé</th>
                    <th className="text-right px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">En attente</th>
                    <th className="text-right px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Impayé</th>
                    <th className="text-center px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Statut</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {MOCK_CLUB_SETTLEMENTS.map((club) => {
                    const statusCfg = {
                      settled: { label: 'Soldé', cls: 'bg-emerald-50 text-emerald-700' },
                      partial: { label: 'Partiel', cls: 'bg-amber-50 text-amber-700' },
                      outstanding: { label: 'Impayé', cls: 'bg-red-50 text-red-700' },
                    }[club.settlement_status];
                    const pct = club.total_fees > 0 ? Math.round((club.paid / club.total_fees) * 100) : 0;
                    return (
                      <tr key={club.club_name} className="hover:bg-slate-50 transition-colors">
                        <td className="px-6 py-4">
                          <div className="flex items-center gap-2">
                            <div className="w-8 h-8 rounded-lg bg-orange-50 flex items-center justify-center">
                              <Building2 className="w-4 h-4 text-orange-600" />
                            </div>
                            <div>
                              <p className="font-medium text-slate-900">{club.club_name}</p>
                              <div className="w-24 h-1.5 bg-slate-100 rounded-full mt-1 overflow-hidden">
                                <div className="h-full bg-emerald-500 rounded-full" style={{ width: `${pct}%` }} />
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-4 text-center">
                          <span className="inline-flex items-center gap-1 text-slate-700 font-medium">
                            <Users className="w-3.5 h-3.5 text-slate-400" />
                            {club.athlete_count}
                          </span>
                        </td>
                        <td className="px-4 py-4 text-right font-semibold text-slate-900">{formatFCFA(club.total_fees)}</td>
                        <td className="px-4 py-4 text-right font-semibold text-emerald-700">{formatFCFA(club.paid)}</td>
                        <td className="px-4 py-4 text-right font-medium text-amber-700">{formatFCFA(club.pending)}</td>
                        <td className="px-4 py-4 text-right font-medium text-red-700">{formatFCFA(club.outstanding)}</td>
                        <td className="px-4 py-4 text-center">
                          <span className={`px-2.5 py-1 rounded-full text-xs font-semibold ${statusCfg.cls}`}>{statusCfg.label}</span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Search & Filters */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm mb-4">
          <div className="flex flex-col sm:flex-row gap-3 p-3 sm:p-4">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
              <input
                type="text"
                placeholder="Rechercher par nom, référence..."
                value={search}
                onChange={e => setSearch(e.target.value)}
                className="w-full pl-9 pr-4 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-violet-500 focus:border-transparent min-h-[44px]"
              />
            </div>
            <button
              onClick={() => setShowFilters(f => !f)}
              className={`flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium rounded-lg border transition-colors min-h-[44px] ${showFilters ? 'bg-violet-50 border-violet-200 text-violet-700' : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'}`}
            >
              <Filter className="w-4 h-4" />
              Filtres
              {(filterStatus || filterType) && <span className="w-2 h-2 rounded-full bg-violet-500" />}
            </button>
          </div>
          {showFilters && (
            <div className="px-3 sm:px-4 pb-4 grid grid-cols-1 sm:grid-cols-3 gap-3 border-t border-slate-100 pt-4">
              <div>
                <label className="text-xs font-medium text-slate-500 mb-1 block">Statut paiement</label>
                <select
                  value={filterStatus}
                  onChange={e => setFilterStatus(e.target.value)}
                  className="w-full text-sm border border-slate-200 rounded-lg px-3 py-2.5 focus:outline-none focus:ring-2 focus:ring-violet-500 min-h-[44px]"
                >
                  <option value="">Tous</option>
                  {Object.entries(PAYMENT_STATUS_CONFIG).map(([k, v]) => (
                    <option key={k} value={k}>{v.label}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-xs font-medium text-slate-500 mb-1 block">Type d'enregistrement</label>
                <select
                  value={filterType}
                  onChange={e => setFilterType(e.target.value)}
                  className="w-full text-sm border border-slate-200 rounded-lg px-3 py-2.5 focus:outline-none focus:ring-2 focus:ring-violet-500 min-h-[44px]"
                >
                  <option value="">Tous</option>
                  {Object.entries(RECORD_TYPE_CONFIG).map(([k, v]) => (
                    <option key={k} value={k}>{v.label}</option>
                  ))}
                </select>
              </div>
              <div className="flex items-end">
                <button
                  onClick={() => { setFilterStatus(''); setFilterType(''); setSearch(''); }}
                  className="w-full text-sm text-slate-600 border border-slate-200 rounded-lg px-3 py-2.5 hover:bg-slate-50 transition-colors min-h-[44px]"
                >
                  Réinitialiser
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Records — Mobile: card list | Desktop: table */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="px-4 sm:px-6 py-4 border-b border-slate-100 flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold text-slate-800">
                {activeTab === 'overview' && 'Tous les Enregistrements'}
                {activeTab === 'registrations' && 'Inscriptions & Frais de Compétition'}
                {activeTab === 'settlements' && 'Transactions de Règlement'}
                {activeTab === 'audit' && 'Audit des Revenus'}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">{filtered.length} enregistrement{filtered.length !== 1 ? 's' : ''}</p>
            </div>
            {loading && <Loader2 className="w-4 h-4 text-violet-500 animate-spin" />}
          </div>

          {/* Mobile card list */}
          <div className="sm:hidden">
            {loading ? (
              <div className="p-4 space-y-3">
                {Array.from({ length: 4 }).map((_, i) => (
                  <div key={i} className="animate-pulse bg-slate-100 rounded-xl h-28" />
                ))}
              </div>
            ) : filtered.length === 0 ? (
              <div className="px-4 py-16 text-center">
                <div className="flex flex-col items-center gap-3">
                  <div className="w-12 h-12 rounded-full bg-slate-100 flex items-center justify-center">
                    <FileText className="w-6 h-6 text-slate-400" />
                  </div>
                  <p className="text-slate-500 font-medium">Aucun enregistrement trouvé</p>
                  <p className="text-xs text-slate-400">Modifiez vos filtres ou actualisez les données</p>
                </div>
              </div>
            ) : (
              <div className="p-3 space-y-3">
                {filtered.map((record) => (
                  <MobileTransactionCard
                    key={record.id}
                    record={record}
                    onOpen={() => setSelectedRecord(record)}
                  />
                ))}
              </div>
            )}
          </div>

          {/* Desktop table */}
          <div className="hidden sm:block overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-100">
                  <th className="text-left px-6 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide cursor-pointer hover:text-slate-700" onClick={() => toggleSort('reference')}>
                    <span className="flex items-center gap-1">Référence <SortIcon field="reference" /></span>
                  </th>
                  <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Type</th>
                  <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide cursor-pointer hover:text-slate-700" onClick={() => toggleSort('entity_name')}>
                    <span className="flex items-center gap-1">Entité <SortIcon field="entity_name" /></span>
                  </th>
                  <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide hidden lg:table-cell">Compétition</th>
                  <th className="text-right px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide cursor-pointer hover:text-slate-700" onClick={() => toggleSort('amount_due')}>
                    <span className="flex items-center justify-end gap-1">Montant dû <SortIcon field="amount_due" /></span>
                  </th>
                  <th className="text-right px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Payé</th>
                  <th className="text-right px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Solde</th>
                  <th className="text-center px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Statut</th>
                  <th className="text-center px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide hidden md:table-cell cursor-pointer hover:text-slate-700" onClick={() => toggleSort('due_date')}>
                    <span className="flex items-center justify-center gap-1">Échéance <SortIcon field="due_date" /></span>
                  </th>
                  <th className="text-center px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  Array.from({ length: 6 }).map((_, i) => (
                    <tr key={i} className="animate-pulse">
                      {Array.from({ length: 10 }).map((_, j) => (
                        <td key={j} className="px-4 py-4"><div className="h-4 bg-slate-100 rounded" /></td>
                      ))}
                    </tr>
                  ))
                ) : filtered.length === 0 ? (
                  <tr>
                    <td colSpan={10} className="px-6 py-16 text-center">
                      <div className="flex flex-col items-center gap-3">
                        <div className="w-12 h-12 rounded-full bg-slate-100 flex items-center justify-center">
                          <FileText className="w-6 h-6 text-slate-400" />
                        </div>
                        <p className="text-slate-500 font-medium">Aucun enregistrement trouvé</p>
                        <p className="text-xs text-slate-400">Modifiez vos filtres ou actualisez les données</p>
                      </div>
                    </td>
                  </tr>
                ) : (
                  filtered.map((record) => {
                    const balanceColor = record.balance > 0 ? 'text-red-600 font-semibold' : record.balance < 0 ? 'text-amber-600' : 'text-emerald-600';
                    const isOverdue = record.payment_status === 'unpaid' && new Date(record.due_date) < new Date();
                    return (
                      <tr key={record.id} className={`hover:bg-slate-50 transition-colors ${isOverdue ? 'bg-red-50/30' : ''}`}>
                        <td className="px-6 py-4">
                          <div className="flex items-center gap-2">
                            {isOverdue && <AlertTriangle className="w-3.5 h-3.5 text-red-500 flex-shrink-0" />}
                            <span className="font-mono text-xs font-semibold text-slate-700">{record.reference}</span>
                          </div>
                        </td>
                        <td className="px-4 py-4"><TypeBadge type={record.record_type} /></td>
                        <td className="px-4 py-4">
                          <div>
                            <p className="font-medium text-slate-900 text-xs">{record.entity_name}</p>
                            <p className="text-xs text-slate-400 mt-0.5">{record.category}</p>
                          </div>
                        </td>
                        <td className="px-4 py-4 hidden lg:table-cell">
                          <p className="text-xs text-slate-600 max-w-[160px] truncate">{record.competition_name}</p>
                        </td>
                        <td className="px-4 py-4 text-right font-semibold text-slate-900 text-xs">{formatFCFA(record.amount_due)}</td>
                        <td className="px-4 py-4 text-right text-xs text-emerald-700 font-medium">{formatFCFA(record.amount_paid)}</td>
                        <td className={`px-4 py-4 text-right text-xs ${balanceColor}`}>{formatFCFA(record.balance)}</td>
                        <td className="px-4 py-4 text-center"><StatusBadge status={record.payment_status} /></td>
                        <td className="px-4 py-4 text-center hidden md:table-cell">
                          <span className={`text-xs ${isOverdue ? 'text-red-600 font-semibold' : 'text-slate-500'}`}>
                            {formatDate(record.due_date)}
                          </span>
                        </td>
                        <td className="px-4 py-4 text-center">
                          <button
                            onClick={() => setSelectedRecord(record)}
                            className="p-2 rounded-lg hover:bg-violet-50 text-slate-400 hover:text-violet-600 transition-colors min-w-[36px] min-h-[36px] flex items-center justify-center mx-auto"
                            title="Voir détails"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* Table Footer Summary */}
          {filtered.length > 0 && !loading && (
            <div className="px-4 sm:px-6 py-3 bg-slate-50 border-t border-slate-100 flex flex-wrap gap-3 sm:gap-6 text-xs text-slate-600">
              <span>Total dû: <strong className="text-slate-900">{formatFCFA(filtered.reduce((s, r) => s + r.amount_due, 0))}</strong></span>
              <span>Total payé: <strong className="text-emerald-700">{formatFCFA(filtered.reduce((s, r) => s + r.amount_paid, 0))}</strong></span>
              <span>Solde total: <strong className="text-red-600">{formatFCFA(filtered.reduce((s, r) => s + r.balance, 0))}</strong></span>
            </div>
          )}
        </div>
      </div>

      {/* Touch-Friendly Detail Drawer */}
      {selectedRecord && (
        <DetailDrawer record={selectedRecord} onClose={() => setSelectedRecord(null)} />
      )}
    </div>
  );
}
