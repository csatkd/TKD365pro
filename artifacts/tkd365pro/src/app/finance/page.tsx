'use client';
import React, { useState, useMemo, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import {
  DollarSign, Building2, Users, CheckCircle2, Clock, XCircle, RotateCcw, Minus,
  Download, Search, ChevronDown, ChevronUp, ArrowUpRight, BarChart3, Wallet,
  FileText, CreditCard, AlertTriangle, Eye, X, Plus, Send, Printer, Receipt,
  Tag, Calendar, Hash, TrendingUp, Filter
} from 'lucide-react';
import { useMultiRealtimeSync } from '@/hooks/useRealtimeSync';

// ─── Types ────────────────────────────────────────────────────────────────────

type PaymentStatus = 'paid' | 'pending' | 'unpaid' | 'refunded' | 'waived';
type TransactionType = 'fee_collection' | 'club_settlement' | 'registration' | 'refund' | 'adjustment';
type InvoiceStatus = 'draft' | 'sent' | 'paid' | 'overdue' | 'cancelled';

interface Transaction {
  id: string;
  reference: string;
  date: string;
  entity: string;
  entity_type: 'athlete' | 'club' | 'federation';
  type: TransactionType;
  competition: string;
  category: string;
  amount_due: number;
  amount_paid: number;
  balance: number;
  status: PaymentStatus;
  method: string | null;
  notes: string | null;
}

interface ClubSettlement {
  club: string;
  athletes: number;
  total_due: number;
  total_paid: number;
  outstanding: number;
  status: 'settled' | 'partial' | 'outstanding';
  last_payment: string | null;
}

interface Invoice {
  id: string;
  reference: string;
  club: string;
  competition: string;
  issue_date: string;
  due_date: string;
  athletes_count: number;
  subtotal: number;
  tax: number;
  total: number;
  paid: number;
  balance: number;
  status: InvoiceStatus;
  notes: string | null;
}

interface ParticipationFee {
  id: string;
  competition: string;
  discipline: 'Kyorugi' | 'Poomsae' | 'Mixte';
  category: string;
  age_group: string;
  fee_amount: number;
  late_fee: number;
  waiver_eligible: boolean;
  registered: number;
  paid_count: number;
  total_collected: number;
}

// ─── Mock Data ────────────────────────────────────────────────────────────────

const TRANSACTIONS: Transaction[] = [
  { id: '1', reference: 'FIN-2026-001', date: '2026-04-03', entity: 'Ahmed Ben Ali', entity_type: 'athlete', type: 'fee_collection', competition: 'Championnat National U18', category: 'U18 -58kg Kyorugi', amount_due: 15000, amount_paid: 15000, balance: 0, status: 'paid', method: 'Virement bancaire', notes: null },
  { id: '2', reference: 'FIN-2026-002', date: '2026-04-04', entity: 'Fatma Trabelsi', entity_type: 'athlete', type: 'registration', competition: 'Championnat National Senior', category: 'Senior -67kg Kyorugi', amount_due: 15000, amount_paid: 15000, balance: 0, status: 'pending', method: 'Chèque', notes: 'Chèque reçu par courrier' },
  { id: '3', reference: 'FIN-2026-003', date: '2026-04-05', entity: 'Youssef Mansouri', entity_type: 'athlete', type: 'fee_collection', competition: 'Championnat National Senior', category: 'Senior -80kg Kyorugi', amount_due: 15000, amount_paid: 0, balance: 15000, status: 'unpaid', method: null, notes: null },
  { id: '4', reference: 'FIN-2026-004', date: '2026-04-05', entity: 'Sarra Khelifi', entity_type: 'athlete', type: 'fee_collection', competition: 'Open Poomsae Régional', category: 'U15 -44kg Poomsae', amount_due: 12000, amount_paid: 12000, balance: 0, status: 'paid', method: 'Espèces', notes: 'Payé en main propre' },
  { id: '5', reference: 'FIN-2026-005', date: '2026-04-06', entity: 'Karim Bouazizi', entity_type: 'athlete', type: 'refund', competition: 'Championnat National U21', category: 'U21 -68kg Kyorugi', amount_due: 15000, amount_paid: 15000, balance: 0, status: 'refunded', method: 'Virement bancaire', notes: 'Remboursé suite rejet dossier' },
  { id: '6', reference: 'FIN-2026-006', date: '2026-04-06', entity: 'Rania Hamdi', entity_type: 'athlete', type: 'adjustment', competition: 'Open Poomsae Régional', category: 'U18 -44kg Poomsae', amount_due: 12000, amount_paid: 0, balance: 0, status: 'waived', method: null, notes: 'Dispensée — athlète nationale' },
  { id: '7', reference: 'FIN-2026-007', date: '2026-04-08', entity: 'Club Sfax TKD', entity_type: 'club', type: 'club_settlement', competition: 'Championnat National Senior', category: 'Règlement Club', amount_due: 36000, amount_paid: 36000, balance: 0, status: 'pending', method: 'Virement bancaire', notes: null },
  { id: '8', reference: 'FIN-2026-008', date: '2026-04-08', entity: 'Nour Belhaj', entity_type: 'athlete', type: 'registration', competition: 'Open Poomsae Régional', category: 'U12 -30kg Poomsae', amount_due: 10500, amount_paid: 0, balance: 10500, status: 'unpaid', method: null, notes: null },
  { id: '9', reference: 'FIN-2026-009', date: '2026-04-09', entity: 'Club Étoile Tunis', entity_type: 'club', type: 'club_settlement', competition: 'Championnat National U18', category: 'Règlement Club', amount_due: 75000, amount_paid: 45000, balance: 30000, status: 'pending', method: 'Virement bancaire', notes: 'Paiement partiel reçu' },
  { id: '10', reference: 'FIN-2026-010', date: '2026-04-10', entity: 'Mehdi Chaabane', entity_type: 'athlete', type: 'fee_collection', competition: 'Championnat National Senior', category: 'Senior +87kg Kyorugi', amount_due: 15000, amount_paid: 0, balance: 15000, status: 'unpaid', method: null, notes: null },
  { id: '11', reference: 'FIN-2026-011', date: '2026-04-11', entity: 'Club Monastir Champ.', entity_type: 'club', type: 'club_settlement', competition: 'Open Poomsae Régional', category: 'Règlement Club', amount_due: 48000, amount_paid: 48000, balance: 0, status: 'paid', method: 'Virement bancaire', notes: null },
  { id: '12', reference: 'FIN-2026-012', date: '2026-04-12', entity: 'Leila Gharbi', entity_type: 'athlete', type: 'fee_collection', competition: 'Championnat National U18', category: 'U18 -49kg Kyorugi', amount_due: 15000, amount_paid: 15000, balance: 0, status: 'paid', method: 'Espèces', notes: null },
  { id: '13', reference: 'FIN-2026-013', date: '2026-04-13', entity: 'Club Sousse Elite', entity_type: 'club', type: 'club_settlement', competition: 'Championnat National Senior', category: 'Règlement Club', amount_due: 60000, amount_paid: 20000, balance: 40000, status: 'unpaid', method: 'Virement bancaire', notes: 'Solde en attente' },
  { id: '14', reference: 'FIN-2026-014', date: '2026-04-14', entity: 'Omar Zouari', entity_type: 'athlete', type: 'registration', competition: 'Open Poomsae Régional', category: 'Senior Poomsae Individuel', amount_due: 12000, amount_paid: 12000, balance: 0, status: 'paid', method: 'Virement bancaire', notes: null },
  { id: '15', reference: 'FIN-2026-015', date: '2026-04-15', entity: 'Club Nabeul TKD', entity_type: 'club', type: 'club_settlement', competition: 'Championnat National U18', category: 'Règlement Club', amount_due: 45000, amount_paid: 0, balance: 45000, status: 'unpaid', method: null, notes: null },
];

const CLUB_SETTLEMENTS: ClubSettlement[] = [
  { club: 'Club Étoile Tunis', athletes: 12, total_due: 180000, total_paid: 150000, outstanding: 30000, status: 'partial', last_payment: '2026-04-09' },
  { club: 'Club Sfax TKD', athletes: 8, total_due: 120000, total_paid: 120000, outstanding: 0, status: 'settled', last_payment: '2026-04-08' },
  { club: 'Club Monastir Champ.', athletes: 6, total_due: 90000, total_paid: 90000, outstanding: 0, status: 'settled', last_payment: '2026-04-11' },
  { club: 'Club Sousse Elite', athletes: 5, total_due: 75000, total_paid: 30000, outstanding: 45000, status: 'outstanding', last_payment: '2026-04-13' },
  { club: 'Club Bizerte TKD', athletes: 4, total_due: 60000, total_paid: 60000, outstanding: 0, status: 'settled', last_payment: '2026-04-07' },
  { club: 'Club Nabeul TKD', athletes: 3, total_due: 45000, total_paid: 0, outstanding: 45000, status: 'outstanding', last_payment: null },
];

const INVOICES: Invoice[] = [
  { id: 'INV-001', reference: 'FACT-2026-001', club: 'Club Étoile Tunis', competition: 'Championnat National U18', issue_date: '2026-04-01', due_date: '2026-04-15', athletes_count: 12, subtotal: 180000, tax: 0, total: 180000, paid: 150000, balance: 30000, status: 'overdue', notes: 'Paiement partiel reçu le 09/04' },
  { id: 'INV-002', reference: 'FACT-2026-002', club: 'Club Sfax TKD', competition: 'Championnat National Senior', issue_date: '2026-04-02', due_date: '2026-04-20', athletes_count: 8, subtotal: 120000, tax: 0, total: 120000, paid: 120000, balance: 0, status: 'paid', notes: null },
  { id: 'INV-003', reference: 'FACT-2026-003', club: 'Club Monastir Champ.', competition: 'Open Poomsae Régional', issue_date: '2026-04-03', due_date: '2026-04-25', athletes_count: 6, subtotal: 90000, tax: 0, total: 90000, paid: 90000, balance: 0, status: 'paid', notes: null },
  { id: 'INV-004', reference: 'FACT-2026-004', club: 'Club Sousse Elite', competition: 'Championnat National Senior', issue_date: '2026-04-05', due_date: '2026-04-22', athletes_count: 5, subtotal: 75000, tax: 0, total: 75000, paid: 30000, balance: 45000, status: 'overdue', notes: 'Relance envoyée le 16/04' },
  { id: 'INV-005', reference: 'FACT-2026-005', club: 'Club Bizerte TKD', competition: 'Championnat National U18', issue_date: '2026-04-06', due_date: '2026-04-28', athletes_count: 4, subtotal: 60000, tax: 0, total: 60000, paid: 60000, balance: 0, status: 'paid', notes: null },
  { id: 'INV-006', reference: 'FACT-2026-006', club: 'Club Nabeul TKD', competition: 'Championnat National U18', issue_date: '2026-04-08', due_date: '2026-04-30', athletes_count: 3, subtotal: 45000, tax: 0, total: 45000, paid: 0, balance: 45000, status: 'sent', notes: null },
  { id: 'INV-007', reference: 'FACT-2026-007', club: 'Club Gafsa TKD', competition: 'Open Poomsae Régional', issue_date: '2026-04-10', due_date: '2026-05-05', athletes_count: 7, subtotal: 84000, tax: 0, total: 84000, paid: 0, balance: 84000, status: 'draft', notes: 'En attente de validation' },
  { id: 'INV-008', reference: 'FACT-2026-008', club: 'Club Kairouan Sport', competition: 'Championnat National Senior', issue_date: '2026-04-12', due_date: '2026-05-10', athletes_count: 9, subtotal: 135000, tax: 0, total: 135000, paid: 0, balance: 135000, status: 'sent', notes: null },
];

const PARTICIPATION_FEES: ParticipationFee[] = [
  { id: 'FEE-001', competition: 'Championnat National Senior', discipline: 'Kyorugi', category: 'Senior -58kg', age_group: 'Senior', fee_amount: 15000, late_fee: 20000, waiver_eligible: false, registered: 18, paid_count: 14, total_collected: 210000 },
  { id: 'FEE-002', competition: 'Championnat National Senior', discipline: 'Kyorugi', category: 'Senior -68kg', age_group: 'Senior', fee_amount: 15000, late_fee: 20000, waiver_eligible: false, registered: 22, paid_count: 19, total_collected: 285000 },
  { id: 'FEE-003', competition: 'Championnat National Senior', discipline: 'Kyorugi', category: 'Senior -80kg', age_group: 'Senior', fee_amount: 15000, late_fee: 20000, waiver_eligible: false, registered: 15, paid_count: 12, total_collected: 180000 },
  { id: 'FEE-004', competition: 'Championnat National U18', discipline: 'Kyorugi', category: 'U18 -49kg', age_group: 'U18', fee_amount: 12000, late_fee: 16000, waiver_eligible: true, registered: 20, paid_count: 18, total_collected: 216000 },
  { id: 'FEE-005', competition: 'Championnat National U18', discipline: 'Kyorugi', category: 'U18 -58kg', age_group: 'U18', fee_amount: 12000, late_fee: 16000, waiver_eligible: true, registered: 16, paid_count: 16, total_collected: 192000 },
  { id: 'FEE-006', competition: 'Open Poomsae Régional', discipline: 'Poomsae', category: 'U15 Individuel', age_group: 'U15', fee_amount: 10000, late_fee: 13000, waiver_eligible: true, registered: 30, paid_count: 25, total_collected: 250000 },
  { id: 'FEE-007', competition: 'Open Poomsae Régional', discipline: 'Poomsae', category: 'Senior Individuel', age_group: 'Senior', fee_amount: 12000, late_fee: 15000, waiver_eligible: false, registered: 24, paid_count: 20, total_collected: 240000 },
  { id: 'FEE-008', competition: 'Open Poomsae Régional', discipline: 'Poomsae', category: 'U12 Individuel', age_group: 'U12', fee_amount: 8000, late_fee: 10000, waiver_eligible: true, registered: 28, paid_count: 22, total_collected: 176000 },
  { id: 'FEE-009', competition: 'Championnat National U21', discipline: 'Kyorugi', category: 'U21 -68kg', age_group: 'U21', fee_amount: 13000, late_fee: 17000, waiver_eligible: true, registered: 12, paid_count: 10, total_collected: 130000 },
  { id: 'FEE-010', competition: 'Championnat National U21', discipline: 'Mixte', category: 'U21 Poomsae Équipe', age_group: 'U21', fee_amount: 25000, late_fee: 30000, waiver_eligible: false, registered: 8, paid_count: 6, total_collected: 150000 },
];

// ─── Helpers ──────────────────────────────────────────────────────────────────

function fmt(n: number) {
  return new Intl.NumberFormat('fr-FR').format(n) + ' FCFA';
}

function fmtDate(d: string | null) {
  if (!d) return '—';
  return new Date(d).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' });
}

function escapeCSV(v: unknown) {
  const s = v == null ? '' : String(v);
  return s.includes(',') || s.includes('"') || s.includes('\n') ? `"${s.replace(/"/g, '""')}"` : s;
}

function downloadCSV(filename: string, headers: string[], rows: Record<string, unknown>[]) {
  const head = headers.map(escapeCSV).join(',');
  const body = rows.map((r) => headers.map((h) => escapeCSV(r[h])).join(',')).join('\n');
  const blob = new Blob(['\uFEFF' + head + '\n' + body], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename; a.click();
  URL.revokeObjectURL(url);
}

// ─── Status Configs ───────────────────────────────────────────────────────────

const STATUS_CFG: Record<PaymentStatus, { label: string; bg: string; text: string; icon: React.ReactNode }> = {
  paid:     { label: 'Payé',           bg: 'bg-emerald-50', text: 'text-emerald-700', icon: <CheckCircle2 className="w-3.5 h-3.5" /> },
  pending:  { label: 'En vérification',bg: 'bg-amber-50',   text: 'text-amber-700',   icon: <Clock className="w-3.5 h-3.5" /> },
  unpaid:   { label: 'Non payé',       bg: 'bg-red-50',     text: 'text-red-700',     icon: <XCircle className="w-3.5 h-3.5" /> },
  refunded: { label: 'Remboursé',      bg: 'bg-sky-50',     text: 'text-sky-700',     icon: <RotateCcw className="w-3.5 h-3.5" /> },
  waived:   { label: 'Dispensé',       bg: 'bg-slate-50',   text: 'text-slate-500',   icon: <Minus className="w-3.5 h-3.5" /> },
};

const TYPE_CFG: Record<TransactionType, { label: string; color: string }> = {
  fee_collection:  { label: 'Collecte Frais',   color: 'text-violet-600 bg-violet-50' },
  club_settlement: { label: 'Règlement Club',   color: 'text-orange-600 bg-orange-50' },
  registration:    { label: 'Inscription',      color: 'text-blue-600 bg-blue-50' },
  refund:          { label: 'Remboursement',    color: 'text-sky-600 bg-sky-50' },
  adjustment:      { label: 'Ajustement',       color: 'text-slate-600 bg-slate-100' },
};

const SETTLEMENT_CFG: Record<ClubSettlement['status'], { label: string; bg: string; text: string; dot: string }> = {
  settled:     { label: 'Soldé',      bg: 'bg-emerald-50', text: 'text-emerald-700', dot: 'bg-emerald-500' },
  partial:     { label: 'Partiel',    bg: 'bg-amber-50',   text: 'text-amber-700',   dot: 'bg-amber-500' },
  outstanding: { label: 'En retard', bg: 'bg-red-50',     text: 'text-red-700',     dot: 'bg-red-500' },
};

const INVOICE_STATUS_CFG: Record<InvoiceStatus, { label: string; bg: string; text: string; icon: React.ReactNode }> = {
  draft:     { label: 'Brouillon',  bg: 'bg-slate-100',   text: 'text-slate-600',   icon: <FileText className="w-3.5 h-3.5" /> },
  sent:      { label: 'Envoyée',    bg: 'bg-blue-50',     text: 'text-blue-700',    icon: <Send className="w-3.5 h-3.5" /> },
  paid:      { label: 'Payée',      bg: 'bg-emerald-50',  text: 'text-emerald-700', icon: <CheckCircle2 className="w-3.5 h-3.5" /> },
  overdue:   { label: 'En retard',  bg: 'bg-red-50',      text: 'text-red-700',     icon: <AlertTriangle className="w-3.5 h-3.5" /> },
  cancelled: { label: 'Annulée',    bg: 'bg-slate-50',    text: 'text-slate-400',   icon: <XCircle className="w-3.5 h-3.5" /> },
};

// ─── Sub-components ───────────────────────────────────────────────────────────

function KPICard({ icon, label, value, sub, accent }: { icon: React.ReactNode; label: string; value: string; sub?: string; accent: string }) {
  return (
    <div className="bg-white rounded-2xl border border-slate-100 p-5 flex items-start gap-4 shadow-sm">
      <div className={`w-11 h-11 rounded-xl flex items-center justify-center flex-shrink-0 ${accent}`}>
        {icon}
      </div>
      <div className="min-w-0">
        <p className="text-xs text-slate-500 font-medium mb-0.5">{label}</p>
        <p className="text-xl font-bold text-slate-800 leading-tight">{value}</p>
        {sub && <p className="text-xs text-slate-400 mt-0.5">{sub}</p>}
      </div>
    </div>
  );
}

function StatusBadge({ status }: { status: PaymentStatus }) {
  const c = STATUS_CFG[status];
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${c.bg} ${c.text}`}>
      {c.icon}{c.label}
    </span>
  );
}

function TypeBadge({ type }: { type: TransactionType }) {
  const c = TYPE_CFG[type];
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${c.color}`}>
      {c.label}
    </span>
  );
}

function InvoiceStatusBadge({ status }: { status: InvoiceStatus }) {
  const c = INVOICE_STATUS_CFG[status];
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${c.bg} ${c.text}`}>
      {c.icon}{c.label}
    </span>
  );
}

// ─── Invoice Detail Modal ─────────────────────────────────────────────────────

function InvoiceDetailModal({ invoice, onClose }: { invoice: Invoice; onClose: () => void }) {
  const cfg = INVOICE_STATUS_CFG[invoice.status];
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
          <div>
            <h3 className="font-semibold text-slate-800">Facture {invoice.reference}</h3>
            <p className="text-xs text-slate-400 mt-0.5">{invoice.club}</p>
          </div>
          <div className="flex items-center gap-2">
            <InvoiceStatusBadge status={invoice.status} />
            <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400">
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="px-6 py-5 space-y-4">
          {/* Meta */}
          <div className="grid grid-cols-2 gap-4">
            <div className="bg-slate-50 rounded-xl p-3">
              <p className="text-xs text-slate-400 mb-0.5">Date d&apos;émission</p>
              <p className="text-sm font-semibold text-slate-800">{fmtDate(invoice.issue_date)}</p>
            </div>
            <div className="bg-slate-50 rounded-xl p-3">
              <p className="text-xs text-slate-400 mb-0.5">Date d&apos;échéance</p>
              <p className={`text-sm font-semibold ${invoice.status === 'overdue' ? 'text-red-600' : 'text-slate-800'}`}>{fmtDate(invoice.due_date)}</p>
            </div>
          </div>

          {/* Line items */}
          <div className="border border-slate-100 rounded-xl overflow-hidden">
            <div className="bg-slate-50 px-4 py-2 grid grid-cols-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">
              <span>Description</span>
              <span className="text-center">Athlètes</span>
              <span className="text-right">Montant</span>
            </div>
            <div className="px-4 py-3 grid grid-cols-3 text-sm border-t border-slate-100">
              <span className="text-slate-700">Frais de participation</span>
              <span className="text-center text-slate-600">{invoice.athletes_count}</span>
              <span className="text-right font-medium text-slate-800">{fmt(invoice.subtotal)}</span>
            </div>
            <div className="px-4 py-3 grid grid-cols-3 text-sm border-t border-slate-100 bg-slate-50">
              <span className="font-semibold text-slate-800 col-span-2">Total</span>
              <span className="text-right font-bold text-slate-900">{fmt(invoice.total)}</span>
            </div>
          </div>

          {/* Payment summary */}
          <div className="grid grid-cols-3 gap-3 text-center">
            <div className="bg-emerald-50 rounded-xl p-3">
              <p className="text-xs text-emerald-600 mb-0.5">Payé</p>
              <p className="text-sm font-bold text-emerald-700">{fmt(invoice.paid)}</p>
            </div>
            <div className={`rounded-xl p-3 ${invoice.balance > 0 ? 'bg-red-50' : 'bg-slate-50'}`}>
              <p className={`text-xs mb-0.5 ${invoice.balance > 0 ? 'text-red-600' : 'text-slate-400'}`}>Solde</p>
              <p className={`text-sm font-bold ${invoice.balance > 0 ? 'text-red-700' : 'text-slate-400'}`}>{invoice.balance > 0 ? fmt(invoice.balance) : '—'}</p>
            </div>
            <div className="bg-slate-50 rounded-xl p-3">
              <p className="text-xs text-slate-400 mb-0.5">Compétition</p>
              <p className="text-xs font-medium text-slate-700 leading-tight">{invoice.competition}</p>
            </div>
          </div>

          {invoice.notes && (
            <div className="bg-amber-50 border border-amber-100 rounded-xl px-4 py-3 text-sm text-amber-800">
              <span className="font-medium">Note: </span>{invoice.notes}
            </div>
          )}
        </div>

        {/* Footer actions */}
        <div className="px-6 py-4 border-t border-slate-100 flex items-center justify-between gap-2">
          <div className="flex gap-2">
            <button className="inline-flex items-center gap-1.5 px-3 py-2 text-xs border border-slate-200 rounded-xl hover:bg-slate-50 transition-colors text-slate-600">
              <Printer className="w-3.5 h-3.5" /> Imprimer
            </button>
            <button className="inline-flex items-center gap-1.5 px-3 py-2 text-xs border border-slate-200 rounded-xl hover:bg-slate-50 transition-colors text-slate-600">
              <Download className="w-3.5 h-3.5" /> PDF
            </button>
          </div>
          <button onClick={onClose} className="px-4 py-2 text-sm font-medium bg-slate-900 text-white rounded-xl hover:bg-slate-700 transition-colors">
            Fermer
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Billing Report Export Modal ──────────────────────────────────────────────

function BillingReportModal({ onClose }: { onClose: () => void }) {
  const [reportType, setReportType] = useState<'transactions' | 'invoices' | 'fees' | 'settlements'>('transactions');
  const [period, setPeriod] = useState<'month' | 'quarter' | 'year' | 'custom'>('month');

  function handleExport() {
    if (reportType === 'transactions') {
      const headers = ['reference', 'date', 'entity', 'type', 'competition', 'category', 'amount_due', 'amount_paid', 'balance', 'status', 'method', 'notes'];
      downloadCSV(`rapport_transactions_${period}.csv`, headers, TRANSACTIONS as unknown as Record<string, unknown>[]);
    } else if (reportType === 'invoices') {
      const headers = ['reference', 'club', 'competition', 'issue_date', 'due_date', 'athletes_count', 'total', 'paid', 'balance', 'status'];
      downloadCSV(`rapport_factures_${period}.csv`, headers, INVOICES as unknown as Record<string, unknown>[]);
    } else if (reportType === 'fees') {
      const headers = ['competition', 'discipline', 'category', 'age_group', 'fee_amount', 'late_fee', 'registered', 'paid_count', 'total_collected'];
      downloadCSV(`rapport_frais_participation_${period}.csv`, headers, PARTICIPATION_FEES as unknown as Record<string, unknown>[]);
    } else {
      const headers = ['club', 'athletes', 'total_due', 'total_paid', 'outstanding', 'status', 'last_payment'];
      downloadCSV(`rapport_reglements_clubs_${period}.csv`, headers, CLUB_SETTLEMENTS as unknown as Record<string, unknown>[]);
    }
    onClose();
  }

  const reportOptions = [
    { id: 'transactions' as const, label: 'Historique Transactions', icon: <FileText className="w-4 h-4" />, desc: 'Toutes les transactions financières' },
    { id: 'invoices' as const, label: 'Factures Clubs', icon: <Receipt className="w-4 h-4" />, desc: 'Factures émises aux clubs' },
    { id: 'fees' as const, label: 'Frais de Participation', icon: <Tag className="w-4 h-4" />, desc: 'Barème et collecte par catégorie' },
    { id: 'settlements' as const, label: 'Règlements Clubs', icon: <Building2 className="w-4 h-4" />, desc: 'Soldes et statuts par club' },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
          <div>
            <h3 className="font-semibold text-slate-800">Exporter Rapport Comptable</h3>
            <p className="text-xs text-slate-400 mt-0.5">Générer un rapport CSV pour la comptabilité fédérale</p>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-6 py-5 space-y-5">
          {/* Report type */}
          <div>
            <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-2">Type de rapport</p>
            <div className="grid grid-cols-2 gap-2">
              {reportOptions.map(opt => (
                <button
                  key={opt.id}
                  onClick={() => setReportType(opt.id)}
                  className={`flex items-start gap-2.5 p-3 rounded-xl border text-left transition-all ${
                    reportType === opt.id
                      ? 'border-slate-800 bg-slate-900 text-white' :'border-slate-200 hover:border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  <span className={`mt-0.5 flex-shrink-0 ${reportType === opt.id ? 'text-white' : 'text-slate-500'}`}>{opt.icon}</span>
                  <div>
                    <p className={`text-xs font-semibold leading-tight ${reportType === opt.id ? 'text-white' : 'text-slate-800'}`}>{opt.label}</p>
                    <p className={`text-xs mt-0.5 leading-tight ${reportType === opt.id ? 'text-slate-300' : 'text-slate-400'}`}>{opt.desc}</p>
                  </div>
                </button>
              ))}
            </div>
          </div>

          {/* Period */}
          <div>
            <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-2">Période</p>
            <div className="grid grid-cols-4 gap-1.5">
              {[
                { id: 'month' as const, label: 'Ce mois' },
                { id: 'quarter' as const, label: 'Trimestre' },
                { id: 'year' as const, label: 'Année' },
                { id: 'custom' as const, label: 'Tout' },
              ].map(p => (
                <button
                  key={p.id}
                  onClick={() => setPeriod(p.id)}
                  className={`py-2 rounded-xl text-xs font-medium transition-colors ${
                    period === p.id ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          {/* Summary */}
          <div className="bg-slate-50 rounded-xl p-4 text-sm">
            <p className="text-slate-500 text-xs">
              <span className="font-semibold text-slate-700">Format: </span>CSV (UTF-8 avec BOM) — compatible Excel & logiciels comptables
            </p>
          </div>
        </div>

        <div className="px-6 py-4 border-t border-slate-100 flex justify-end gap-2">
          <button onClick={onClose} className="px-4 py-2 text-sm border border-slate-200 rounded-xl hover:bg-slate-50 transition-colors text-slate-600">
            Annuler
          </button>
          <button
            onClick={handleExport}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium bg-slate-900 text-white rounded-xl hover:bg-slate-700 transition-colors"
          >
            <Download className="w-4 h-4" /> Exporter
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

type Tab = 'overview' | 'invoices' | 'fees' | 'transactions' | 'settlements' | 'status';

export default function FinancePage() {
  const [tab, setTab] = useState<Tab>('overview');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<PaymentStatus | 'all'>('all');
  const [typeFilter, setTypeFilter] = useState<TransactionType | 'all'>('all');
  const [invoiceStatusFilter, setInvoiceStatusFilter] = useState<InvoiceStatus | 'all'>('all');
  const [feeCompFilter, setFeeCompFilter] = useState<string>('all');
  const [sortField, setSortField] = useState<keyof Transaction>('date');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [detailTx, setDetailTx] = useState<Transaction | null>(null);
  const [detailInvoice, setDetailInvoice] = useState<Invoice | null>(null);
  const [showBillingExport, setShowBillingExport] = useState(false);
  const [lastSynced, setLastSynced] = useState<Date>(new Date());
  const [realtimeActive, setRealtimeActive] = useState(false);

  useMultiRealtimeSync(
    ['participation_fees', 'event_registrations'],
    useCallback(() => {
      setLastSynced(new Date());
      setRealtimeActive(true);
      setTimeout(() => setRealtimeActive(false), 2000);
    }, [])
  );

  // ─── KPIs ──────────────────────────────────────────────────────────────────
  const kpis = useMemo(() => {
    const total_due = TRANSACTIONS.reduce((s, t) => s + t.amount_due, 0);
    const total_paid = TRANSACTIONS.reduce((s, t) => s + t.amount_paid, 0);
    const total_outstanding = TRANSACTIONS.filter(t => t.status === 'unpaid').reduce((s, t) => s + t.balance, 0);
    const total_pending = TRANSACTIONS.filter(t => t.status === 'pending').reduce((s, t) => s + t.amount_due, 0);
    const collection_rate = total_due > 0 ? Math.round((total_paid / total_due) * 100) : 0;
    const paid_count = TRANSACTIONS.filter(t => t.status === 'paid').length;
    const unpaid_count = TRANSACTIONS.filter(t => t.status === 'unpaid').length;
    const invoices_overdue = INVOICES.filter(i => i.status === 'overdue').length;
    const invoices_total = INVOICES.reduce((s, i) => s + i.total, 0);
    const fees_total_collected = PARTICIPATION_FEES.reduce((s, f) => s + f.total_collected, 0);
    return { total_due, total_paid, total_outstanding, total_pending, collection_rate, paid_count, unpaid_count, invoices_overdue, invoices_total, fees_total_collected };
  }, []);

  // ─── Filtered Transactions ─────────────────────────────────────────────────
  const filtered = useMemo(() => {
    let rows = [...TRANSACTIONS];
    if (search) {
      const q = search.toLowerCase();
      rows = rows.filter(t =>
        t.reference.toLowerCase().includes(q) ||
        t.entity.toLowerCase().includes(q) ||
        t.competition.toLowerCase().includes(q) ||
        t.category.toLowerCase().includes(q)
      );
    }
    if (statusFilter !== 'all') rows = rows.filter(t => t.status === statusFilter);
    if (typeFilter !== 'all') rows = rows.filter(t => t.type === typeFilter);
    rows.sort((a, b) => {
      const av = a[sortField] ?? '';
      const bv = b[sortField] ?? '';
      const cmp = String(av).localeCompare(String(bv), 'fr');
      return sortDir === 'asc' ? cmp : -cmp;
    });
    return rows;
  }, [search, statusFilter, typeFilter, sortField, sortDir]);

  // ─── Filtered Invoices ─────────────────────────────────────────────────────
  const filteredInvoices = useMemo(() => {
    let rows = [...INVOICES];
    if (search) {
      const q = search.toLowerCase();
      rows = rows.filter(i => i.reference.toLowerCase().includes(q) || i.club.toLowerCase().includes(q) || i.competition.toLowerCase().includes(q));
    }
    if (invoiceStatusFilter !== 'all') rows = rows.filter(i => i.status === invoiceStatusFilter);
    return rows;
  }, [search, invoiceStatusFilter]);

  // ─── Filtered Fees ─────────────────────────────────────────────────────────
  const filteredFees = useMemo(() => {
    let rows = [...PARTICIPATION_FEES];
    if (feeCompFilter !== 'all') rows = rows.filter(f => f.competition === feeCompFilter);
    if (search) {
      const q = search.toLowerCase();
      rows = rows.filter(f => f.category.toLowerCase().includes(q) || f.competition.toLowerCase().includes(q));
    }
    return rows;
  }, [feeCompFilter, search]);

  const feeCompetitions = useMemo(() => [...new Set(PARTICIPATION_FEES.map(f => f.competition))], []);

  function toggleSort(field: keyof Transaction) {
    if (sortField === field) setSortDir(d => d === 'asc' ? 'desc' : 'asc');
    else { setSortField(field); setSortDir('desc'); }
  }

  function SortIcon({ field }: { field: keyof Transaction }) {
    if (sortField !== field) return <ChevronDown className="w-3.5 h-3.5 text-slate-300" />;
    return sortDir === 'asc'
      ? <ChevronUp className="w-3.5 h-3.5 text-slate-600" />
      : <ChevronDown className="w-3.5 h-3.5 text-slate-600" />;
  }

  function exportTransactions() {
    const headers = ['reference', 'date', 'entity', 'type', 'competition', 'category', 'amount_due', 'amount_paid', 'balance', 'status', 'method', 'notes'];
    downloadCSV('transactions_finance.csv', headers, filtered as unknown as Record<string, unknown>[]);
  }

  function exportSettlements() {
    const headers = ['club', 'athletes', 'total_due', 'total_paid', 'outstanding', 'status', 'last_payment'];
    downloadCSV('reglements_clubs.csv', headers, CLUB_SETTLEMENTS as unknown as Record<string, unknown>[]);
  }

  const TABS: { id: Tab; label: string; icon: React.ReactNode }[] = [
    { id: 'overview',      label: 'Vue d\'ensemble',      icon: <BarChart3 className="w-4 h-4" /> },
    { id: 'invoices',      label: 'Factures Clubs',       icon: <Receipt className="w-4 h-4" /> },
    { id: 'fees',          label: 'Frais Participation',  icon: <Tag className="w-4 h-4" /> },
    { id: 'transactions',  label: 'Historique',           icon: <FileText className="w-4 h-4" /> },
    { id: 'settlements',   label: 'Règlements Clubs',     icon: <Building2 className="w-4 h-4" /> },
    { id: 'status',        label: 'Statuts Paiements',    icon: <CreditCard className="w-4 h-4" /> },
  ];

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />

      {/* Header */}
      <div className="bg-white border-b border-slate-100">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6">
          <div className="flex items-center justify-between gap-4 flex-wrap">
            <div>
              <h1 className="text-2xl font-bold text-slate-900">Finance & Comptabilité Fédérale</h1>
              <p className="text-sm text-slate-500 mt-0.5">Facturation clubs, frais de participation, statuts paiements et rapports comptables</p>
            </div>
            <div className="flex items-center gap-2">
              <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium transition-all ${realtimeActive ? 'bg-green-100 text-green-700' : 'bg-slate-100 text-slate-500'}`}>
                <span className={`w-1.5 h-1.5 rounded-full ${realtimeActive ? 'bg-green-500 animate-pulse' : 'bg-slate-400'}`} />
                {realtimeActive ? 'Mise à jour…' : 'Temps réel actif'}
              </span>
              <button
                onClick={() => setShowBillingExport(true)}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-800 text-white text-sm font-medium hover:bg-slate-700 transition-colors"
              >
                <Download className="w-4 h-4" />
                Rapport Comptable
              </button>
            </div>
          </div>

          {/* Tabs */}
          <div className="flex gap-1 mt-5 overflow-x-auto pb-1 scrollbar-hide">
            {TABS.map(t => (
              <button
                key={t.id}
                onClick={() => { setTab(t.id); setSearch(''); }}
                className={`inline-flex items-center gap-1.5 px-3 sm:px-4 py-2 rounded-xl text-xs sm:text-sm font-medium whitespace-nowrap transition-colors flex-shrink-0 ${
                  tab === t.id ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                {t.icon}{t.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6">

        {/* ── OVERVIEW TAB ─────────────────────────────────────────────────── */}
        {tab === 'overview' && (
          <>
            {/* KPI Grid */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <KPICard
                icon={<DollarSign className="w-5 h-5 text-emerald-600" />}
                label="Total Collecté"
                value={fmt(kpis.total_paid)}
                sub={`${kpis.collection_rate}% du total dû`}
                accent="bg-emerald-50"
              />
              <KPICard
                icon={<Wallet className="w-5 h-5 text-violet-600" />}
                label="Total Dû"
                value={fmt(kpis.total_due)}
                sub={`${TRANSACTIONS.length} transactions`}
                accent="bg-violet-50"
              />
              <KPICard
                icon={<AlertTriangle className="w-5 h-5 text-red-500" />}
                label="Impayés"
                value={fmt(kpis.total_outstanding)}
                sub={`${kpis.unpaid_count} transactions`}
                accent="bg-red-50"
              />
              <KPICard
                icon={<Receipt className="w-5 h-5 text-orange-500" />}
                label="Factures en Retard"
                value={String(kpis.invoices_overdue)}
                sub={`sur ${INVOICES.length} factures`}
                accent="bg-orange-50"
              />
            </div>

            {/* Second KPI row */}
            <div className="grid grid-cols-2 lg:grid-cols-3 gap-4">
              <KPICard
                icon={<Tag className="w-5 h-5 text-blue-600" />}
                label="Frais Collectés (Participation)"
                value={fmt(kpis.fees_total_collected)}
                sub={`${PARTICIPATION_FEES.length} catégories`}
                accent="bg-blue-50"
              />
              <KPICard
                icon={<Clock className="w-5 h-5 text-amber-500" />}
                label="En vérification"
                value={fmt(kpis.total_pending)}
                sub="En attente de confirmation"
                accent="bg-amber-50"
              />
              <KPICard
                icon={<TrendingUp className="w-5 h-5 text-slate-600" />}
                label="Taux de Collecte"
                value={`${kpis.collection_rate}%`}
                sub="Transactions payées / dues"
                accent="bg-slate-100"
              />
            </div>

            {/* Collection Rate Bar */}
            <div className="bg-white rounded-2xl border border-slate-100 p-6 shadow-sm">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-base font-semibold text-slate-800">Taux de Collecte Global</h2>
                <span className="text-2xl font-bold text-emerald-600">{kpis.collection_rate}%</span>
              </div>
              <div className="w-full bg-slate-100 rounded-full h-3 overflow-hidden">
                <div
                  className="h-3 rounded-full bg-gradient-to-r from-emerald-400 to-emerald-600 transition-all duration-700"
                  style={{ width: `${kpis.collection_rate}%` }}
                />
              </div>
              <div className="flex items-center justify-between mt-3 text-xs text-slate-500">
                <span>{fmt(kpis.total_paid)} collectés</span>
                <span>{fmt(kpis.total_due)} total dû</span>
              </div>
            </div>

            {/* Two-column: Invoice summary + Status distribution */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Invoice Status Summary */}
              <div className="bg-white rounded-2xl border border-slate-100 p-6 shadow-sm">
                <div className="flex items-center justify-between mb-4">
                  <h2 className="text-base font-semibold text-slate-800">Statut des Factures</h2>
                  <button onClick={() => setTab('invoices')} className="text-xs text-slate-500 hover:text-slate-800 flex items-center gap-1">
                    Voir tout <ArrowUpRight className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div className="space-y-2.5">
                  {(Object.keys(INVOICE_STATUS_CFG) as InvoiceStatus[]).map(s => {
                    const count = INVOICES.filter(i => i.status === s).length;
                    const cfg = INVOICE_STATUS_CFG[s];
                    const total = INVOICES.filter(i => i.status === s).reduce((sum, i) => sum + i.total, 0);
                    return (
                      <div key={s} className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${cfg.bg} ${cfg.text}`}>
                            {cfg.icon}{cfg.label}
                          </span>
                          <span className="text-xs text-slate-400">{count} facture{count !== 1 ? 's' : ''}</span>
                        </div>
                        <span className="text-sm font-semibold text-slate-700">{fmt(total)}</span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Status Distribution */}
              <div className="bg-white rounded-2xl border border-slate-100 p-6 shadow-sm">
                <h2 className="text-base font-semibold text-slate-800 mb-4">Répartition Transactions par Statut</h2>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  {(Object.keys(STATUS_CFG) as PaymentStatus[]).map(s => {
                    const count = TRANSACTIONS.filter(t => t.status === s).length;
                    const cfg = STATUS_CFG[s];
                    return (
                      <div key={s} className={`rounded-xl p-3 ${cfg.bg} flex flex-col items-center gap-1`}>
                        <span className={`text-xl font-bold ${cfg.text}`}>{count}</span>
                        <span className={`text-xs font-medium text-center ${cfg.text}`}>{cfg.label}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Recent Transactions Preview */}
            <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
              <div className="flex items-center justify-between px-6 py-4 border-b border-slate-50">
                <h2 className="text-base font-semibold text-slate-800">Transactions Récentes</h2>
                <button onClick={() => setTab('transactions')} className="text-xs text-slate-500 hover:text-slate-800 flex items-center gap-1">
                  Voir tout <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="divide-y divide-slate-50">
                {TRANSACTIONS.slice(0, 6).map(tx => (
                  <div key={tx.id} className="flex items-center justify-between px-6 py-3 hover:bg-slate-50 transition-colors">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-8 h-8 rounded-lg bg-slate-100 flex items-center justify-center flex-shrink-0">
                        {tx.entity_type === 'club' ? <Building2 className="w-4 h-4 text-slate-500" /> : <Users className="w-4 h-4 text-slate-500" />}
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-slate-800 truncate">{tx.entity}</p>
                        <p className="text-xs text-slate-400 truncate">{tx.reference} · {fmtDate(tx.date)}</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-3 flex-shrink-0">
                      <span className="text-sm font-semibold text-slate-800">{fmt(tx.amount_paid)}</span>
                      <StatusBadge status={tx.status} />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </>
        )}

        {/* ── INVOICES TAB ─────────────────────────────────────────────────── */}
        {tab === 'invoices' && (
          <>
            {/* Invoice KPIs */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              {(Object.keys(INVOICE_STATUS_CFG) as InvoiceStatus[]).filter(s => s !== 'cancelled').map(s => {
                const count = INVOICES.filter(i => i.status === s).length;
                const cfg = INVOICE_STATUS_CFG[s];
                const total = INVOICES.filter(i => i.status === s).reduce((sum, i) => sum + i.total, 0);
                return (
                  <div key={s} className={`rounded-2xl p-4 border ${cfg.bg} border-transparent shadow-sm`}>
                    <div className="flex items-center justify-between mb-2">
                      <span className={`${cfg.text}`}>{cfg.icon}</span>
                      <span className={`text-2xl font-bold ${cfg.text}`}>{count}</span>
                    </div>
                    <p className={`text-xs font-semibold ${cfg.text}`}>{cfg.label}</p>
                    <p className={`text-xs mt-0.5 ${cfg.text} opacity-75`}>{fmt(total)}</p>
                  </div>
                );
              })}
            </div>

            {/* Toolbar */}
            <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
              <div className="flex flex-wrap items-center gap-3 px-6 py-4 border-b border-slate-100">
                <div className="relative flex-1 min-w-[200px]">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                  <input
                    value={search}
                    onChange={e => setSearch(e.target.value)}
                    placeholder="Rechercher club, référence, compétition…"
                    className="w-full pl-9 pr-4 py-2 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-slate-300"
                  />
                </div>
                <select
                  value={invoiceStatusFilter}
                  onChange={e => setInvoiceStatusFilter(e.target.value as InvoiceStatus | 'all')}
                  className="px-3 py-2 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-slate-300 bg-white"
                >
                  <option value="all">Tous les statuts</option>
                  {(Object.keys(INVOICE_STATUS_CFG) as InvoiceStatus[]).map(s => (
                    <option key={s} value={s}>{INVOICE_STATUS_CFG[s].label}</option>
                  ))}
                </select>
                <button
                  onClick={() => {
                    const headers = ['reference', 'club', 'competition', 'issue_date', 'due_date', 'athletes_count', 'total', 'paid', 'balance', 'status'];
                    downloadCSV('factures_clubs.csv', headers, filteredInvoices as unknown as Record<string, unknown>[]);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-sm border border-slate-200 rounded-xl hover:bg-slate-50 transition-colors"
                >
                  <Download className="w-4 h-4" /> Exporter
                </button>
                <button className="inline-flex items-center gap-1.5 px-3 py-2 text-sm bg-slate-900 text-white rounded-xl hover:bg-slate-700 transition-colors">
                  <Plus className="w-4 h-4" /> Nouvelle Facture
                </button>
                <span className="text-xs text-slate-400 ml-auto">{filteredInvoices.length} facture(s)</span>
              </div>

              {/* Invoice Table */}
              <div className="overflow-x-auto">
                <table className="w-full text-sm min-w-[750px]">
                  <thead>
                    <tr className="bg-slate-50 text-left">
                      {['Référence', 'Club', 'Compétition', 'Émission', 'Échéance', 'Athlètes', 'Total', 'Payé', 'Solde', 'Statut', ''].map(h => (
                        <th key={h} className="px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide whitespace-nowrap">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-50">
                    {filteredInvoices.map(inv => (
                      <tr key={inv.id} className="hover:bg-slate-50 transition-colors">
                        <td className="px-4 py-3 font-mono text-xs text-slate-600 whitespace-nowrap">{inv.reference}</td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2">
                            <div className="w-6 h-6 rounded-md bg-slate-100 flex items-center justify-center flex-shrink-0">
                              <Building2 className="w-3.5 h-3.5 text-slate-500" />
                            </div>
                            <span className="font-medium text-slate-800 whitespace-nowrap">{inv.club}</span>
                          </div>
                        </td>
                        <td className="px-4 py-3 text-slate-600 max-w-[160px] truncate">{inv.competition}</td>
                        <td className="px-4 py-3 text-slate-500 whitespace-nowrap text-xs">{fmtDate(inv.issue_date)}</td>
                        <td className={`px-4 py-3 whitespace-nowrap text-xs font-medium ${inv.status === 'overdue' ? 'text-red-600' : 'text-slate-500'}`}>{fmtDate(inv.due_date)}</td>
                        <td className="px-4 py-3 text-center text-slate-600">
                          <span className="inline-flex items-center gap-1 text-xs">
                            <Users className="w-3 h-3" />{inv.athletes_count}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right font-medium text-slate-700 whitespace-nowrap">{fmt(inv.total)}</td>
                        <td className="px-4 py-3 text-right font-semibold text-emerald-700 whitespace-nowrap">{fmt(inv.paid)}</td>
                        <td className={`px-4 py-3 text-right font-medium whitespace-nowrap ${inv.balance > 0 ? 'text-red-600' : 'text-slate-400'}`}>
                          {inv.balance > 0 ? fmt(inv.balance) : '—'}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap"><InvoiceStatusBadge status={inv.status} /></td>
                        <td className="px-4 py-3">
                          <button
                            onClick={() => setDetailInvoice(inv)}
                            className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-slate-700 transition-colors"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                        </td>
                      </tr>
                    ))}
                    {filteredInvoices.length === 0 && (
                      <tr>
                        <td colSpan={11} className="px-4 py-12 text-center text-slate-400 text-sm">
                          Aucune facture trouvée
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        )}

        {/* ── FEES TAB ─────────────────────────────────────────────────────── */}
        {tab === 'fees' && (
          <>
            {/* Fee Summary KPIs */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              <KPICard
                icon={<Tag className="w-5 h-5 text-blue-600" />}
                label="Total Collecté"
                value={fmt(PARTICIPATION_FEES.reduce((s, f) => s + f.total_collected, 0))}
                sub={`${PARTICIPATION_FEES.length} catégories`}
                accent="bg-blue-50"
              />
              <KPICard
                icon={<Users className="w-5 h-5 text-violet-600" />}
                label="Athlètes Inscrits"
                value={String(PARTICIPATION_FEES.reduce((s, f) => s + f.registered, 0))}
                sub="Toutes compétitions"
                accent="bg-violet-50"
              />
              <KPICard
                icon={<CheckCircle2 className="w-5 h-5 text-emerald-600" />}
                label="Paiements Reçus"
                value={String(PARTICIPATION_FEES.reduce((s, f) => s + f.paid_count, 0))}
                sub="Frais confirmés"
                accent="bg-emerald-50"
              />
              <KPICard
                icon={<Hash className="w-5 h-5 text-orange-500" />}
                label="Compétitions"
                value={String(feeCompetitions.length)}
                sub="Avec barème défini"
                accent="bg-orange-50"
              />
            </div>

            {/* Filters */}
            <div className="flex flex-wrap items-center gap-3">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                <input
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                  placeholder="Rechercher catégorie, compétition…"
                  className="w-full pl-9 pr-4 py-2 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-slate-300 bg-white"
                />
              </div>
              <div className="flex items-center gap-2">
                <Filter className="w-4 h-4 text-slate-400" />
                <select
                  value={feeCompFilter}
                  onChange={e => setFeeCompFilter(e.target.value)}
                  className="px-3 py-2 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-slate-300 bg-white"
                >
                  <option value="all">Toutes les compétitions</option>
                  {feeCompetitions.map(c => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
              <button
                onClick={() => {
                  const headers = ['competition', 'discipline', 'category', 'age_group', 'fee_amount', 'late_fee', 'waiver_eligible', 'registered', 'paid_count', 'total_collected'];
                  downloadCSV('frais_participation.csv', headers, filteredFees as unknown as Record<string, unknown>[]);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-sm border border-slate-200 rounded-xl hover:bg-slate-50 transition-colors bg-white"
              >
                <Download className="w-4 h-4" /> Exporter
              </button>
            </div>

            {/* Fee Cards by Competition */}
            {feeCompetitions.filter(c => feeCompFilter === 'all' || c === feeCompFilter).map(comp => {
              const compFees = filteredFees.filter(f => f.competition === comp);
              if (compFees.length === 0) return null;
              const compTotal = compFees.reduce((s, f) => s + f.total_collected, 0);
              const compRegistered = compFees.reduce((s, f) => s + f.registered, 0);
              const compPaid = compFees.reduce((s, f) => s + f.paid_count, 0);
              return (
                <div key={comp} className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
                  {/* Competition header */}
                  <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-slate-50">
                    <div>
                      <h3 className="font-semibold text-slate-800">{comp}</h3>
                      <p className="text-xs text-slate-400 mt-0.5">{compFees.length} catégories · {compRegistered} inscrits · {compPaid} payés</p>
                    </div>
                    <div className="text-right">
                      <p className="text-lg font-bold text-emerald-600">{fmt(compTotal)}</p>
                      <p className="text-xs text-slate-400">collectés</p>
                    </div>
                  </div>

                  {/* Fee rows */}
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm min-w-[700px]">
                      <thead>
                        <tr className="text-left">
                          <th className="px-4 py-2.5 text-xs font-semibold text-slate-500 uppercase tracking-wide">Catégorie</th>
                          <th className="px-4 py-2.5 text-xs font-semibold text-slate-500 uppercase tracking-wide">Discipline</th>
                          <th className="px-4 py-2.5 text-xs font-semibold text-slate-500 uppercase tracking-wide">Groupe d&apos;âge</th>
                          <th className="px-4 py-2.5 text-xs font-semibold text-slate-500 uppercase tracking-wide text-right">Frais Normal</th>
                          <th className="px-4 py-2.5 text-xs font-semibold text-slate-500 uppercase tracking-wide text-right">Frais Tardif</th>
                          <th className="px-4 py-2.5 text-xs font-semibold text-slate-500 uppercase tracking-wide text-center">Inscrits</th>
                          <th className="px-4 py-2.5 text-xs font-semibold text-slate-500 uppercase tracking-wide text-center">Payés</th>
                          <th className="px-4 py-2.5 text-xs font-semibold text-slate-500 uppercase tracking-wide text-right">Collecté</th>
                          <th className="px-4 py-2.5 text-xs font-semibold text-slate-500 uppercase tracking-wide text-center">Dispense</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-50">
                        {compFees.map(fee => {
                          const pct = fee.registered > 0 ? Math.round((fee.paid_count / fee.registered) * 100) : 0;
                          return (
                            <tr key={fee.id} className="hover:bg-slate-50 transition-colors">
                              <td className="px-4 py-3 font-medium text-slate-800">{fee.category}</td>
                              <td className="px-4 py-3">
                                <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${
                                  fee.discipline === 'Kyorugi' ? 'bg-red-50 text-red-700' :
                                  fee.discipline === 'Poomsae'? 'bg-blue-50 text-blue-700' : 'bg-purple-50 text-purple-700'
                                }`}>
                                  {fee.discipline}
                                </span>
                              </td>
                              <td className="px-4 py-3 text-slate-500 text-xs">{fee.age_group}</td>
                              <td className="px-4 py-3 text-right font-medium text-slate-700">{fmt(fee.fee_amount)}</td>
                              <td className="px-4 py-3 text-right text-amber-600 font-medium">{fmt(fee.late_fee)}</td>
                              <td className="px-4 py-3 text-center text-slate-600">{fee.registered}</td>
                              <td className="px-4 py-3 text-center">
                                <div className="flex flex-col items-center gap-1">
                                  <span className="text-emerald-600 font-semibold">{fee.paid_count}</span>
                                  <div className="w-12 bg-slate-100 rounded-full h-1.5 overflow-hidden">
                                    <div className={`h-1.5 rounded-full ${pct === 100 ? 'bg-emerald-500' : pct >= 70 ? 'bg-amber-400' : 'bg-red-400'}`} style={{ width: `${pct}%` }} />
                                  </div>
                                  <span className="text-xs text-slate-400">{pct}%</span>
                                </div>
                              </td>
                              <td className="px-4 py-3 text-right font-bold text-emerald-700">{fmt(fee.total_collected)}</td>
                              <td className="px-4 py-3 text-center">
                                {fee.waiver_eligible
                                  ? <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-slate-100 text-slate-600">Oui</span>
                                  : <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-slate-50 text-slate-400">Non</span>
                                }
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              );
            })}
          </>
        )}

        {/* ── TRANSACTIONS TAB ─────────────────────────────────────────────── */}
        {tab === 'transactions' && (
          <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
            {/* Toolbar */}
            <div className="flex flex-wrap items-center gap-3 px-6 py-4 border-b border-slate-100">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                <input
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                  placeholder="Rechercher référence, entité, compétition…"
                  className="w-full pl-9 pr-4 py-2 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-slate-300"
                />
              </div>
              <select
                value={statusFilter}
                onChange={e => setStatusFilter(e.target.value as PaymentStatus | 'all')}
                className="px-3 py-2 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-slate-300 bg-white"
              >
                <option value="all">Tous les statuts</option>
                {(Object.keys(STATUS_CFG) as PaymentStatus[]).map(s => (
                  <option key={s} value={s}>{STATUS_CFG[s].label}</option>
                ))}
              </select>
              <select
                value={typeFilter}
                onChange={e => setTypeFilter(e.target.value as TransactionType | 'all')}
                className="px-3 py-2 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-slate-300 bg-white"
              >
                <option value="all">Tous les types</option>
                {(Object.keys(TYPE_CFG) as TransactionType[]).map(t => (
                  <option key={t} value={t}>{TYPE_CFG[t].label}</option>
                ))}
              </select>
              <button
                onClick={exportTransactions}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-sm border border-slate-200 rounded-xl hover:bg-slate-50 transition-colors"
              >
                <Download className="w-4 h-4" /> Exporter
              </button>
              <span className="text-xs text-slate-400 ml-auto">{filtered.length} résultat(s)</span>
            </div>

            {/* Table */}
            <div className="overflow-x-auto" style={{ WebkitOverflowScrolling: 'touch' }}>
              <table className="w-full text-sm min-w-[800px]">
                <thead>
                  <tr className="bg-slate-50 text-left">
                    {[
                      { label: 'Référence', field: 'reference' as keyof Transaction },
                      { label: 'Date', field: 'date' as keyof Transaction },
                      { label: 'Entité', field: 'entity' as keyof Transaction },
                      { label: 'Type', field: 'type' as keyof Transaction },
                      { label: 'Compétition', field: 'competition' as keyof Transaction },
                      { label: 'Montant Dû', field: 'amount_due' as keyof Transaction },
                      { label: 'Montant Payé', field: 'amount_paid' as keyof Transaction },
                      { label: 'Solde', field: 'balance' as keyof Transaction },
                      { label: 'Statut', field: 'status' as keyof Transaction },
                    ].map(col => (
                      <th
                        key={col.field}
                        onClick={() => toggleSort(col.field)}
                        className="px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide cursor-pointer hover:text-slate-700 whitespace-nowrap"
                      >
                        <span className="inline-flex items-center gap-1">
                          {col.label} <SortIcon field={col.field} />
                        </span>
                      </th>
                    ))}
                    <th className="px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-50">
                  {filtered.map(tx => (
                    <tr key={tx.id} className="hover:bg-slate-50 transition-colors">
                      <td className="px-4 py-3 font-mono text-xs text-slate-600 whitespace-nowrap">{tx.reference}</td>
                      <td className="px-4 py-3 text-slate-600 whitespace-nowrap">{fmtDate(tx.date)}</td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <div className="w-6 h-6 rounded-md bg-slate-100 flex items-center justify-center flex-shrink-0">
                            {tx.entity_type === 'club' ? <Building2 className="w-3.5 h-3.5 text-slate-500" /> : <Users className="w-3.5 h-3.5 text-slate-500" />}
                          </div>
                          <span className="font-medium text-slate-800 whitespace-nowrap">{tx.entity}</span>
                        </div>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap"><TypeBadge type={tx.type} /></td>
                      <td className="px-4 py-3 text-slate-600 max-w-[180px] truncate">{tx.competition}</td>
                      <td className="px-4 py-3 text-right font-medium text-slate-700 whitespace-nowrap">{fmt(tx.amount_due)}</td>
                      <td className="px-4 py-3 text-right font-semibold text-emerald-700 whitespace-nowrap">{fmt(tx.amount_paid)}</td>
                      <td className={`px-4 py-3 text-right font-medium whitespace-nowrap ${tx.balance > 0 ? 'text-red-600' : 'text-slate-400'}`}>
                        {tx.balance > 0 ? fmt(tx.balance) : '—'}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap"><StatusBadge status={tx.status} /></td>
                      <td className="px-4 py-3">
                        <button
                          onClick={() => setDetailTx(tx)}
                          className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-slate-700 transition-colors"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                  {filtered.length === 0 && (
                    <tr>
                      <td colSpan={10} className="px-4 py-12 text-center text-slate-400 text-sm">
                        Aucune transaction trouvée
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* ── SETTLEMENTS TAB ──────────────────────────────────────────────── */}
        {tab === 'settlements' && (
          <>
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-800">Règlements par Club</h2>
              <button
                onClick={exportSettlements}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-sm border border-slate-200 rounded-xl hover:bg-slate-50 transition-colors bg-white"
              >
                <Download className="w-4 h-4" /> Exporter
              </button>
            </div>

            {/* Summary Row */}
            <div className="grid grid-cols-3 gap-3 sm:gap-4">
              {[
                { label: 'Clubs Soldés', value: CLUB_SETTLEMENTS.filter(c => c.status === 'settled').length, color: 'text-emerald-600', bg: 'bg-emerald-50' },
                { label: 'Paiements Partiels', value: CLUB_SETTLEMENTS.filter(c => c.status === 'partial').length, color: 'text-amber-600', bg: 'bg-amber-50' },
                { label: 'Clubs en Retard', value: CLUB_SETTLEMENTS.filter(c => c.status === 'outstanding').length, color: 'text-red-600', bg: 'bg-red-50' },
              ].map(s => (
                <div key={s.label} className={`${s.bg} rounded-2xl p-5 text-center`}>
                  <p className={`text-3xl font-bold ${s.color}`}>{s.value}</p>
                  <p className={`text-sm font-medium mt-1 ${s.color}`}>{s.label}</p>
                </div>
              ))}
            </div>

            {/* Club Cards */}
            <div className="grid gap-4">
              {CLUB_SETTLEMENTS.map(cs => {
                const cfg = SETTLEMENT_CFG[cs.status];
                const pct = cs.total_due > 0 ? Math.round((cs.total_paid / cs.total_due) * 100) : 0;
                return (
                  <div key={cs.club} className="bg-white rounded-2xl border border-slate-100 p-5 shadow-sm">
                    <div className="flex items-start justify-between gap-4 flex-wrap">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-xl bg-slate-100 flex items-center justify-center">
                          <Building2 className="w-5 h-5 text-slate-500" />
                        </div>
                        <div>
                          <h3 className="font-semibold text-slate-800">{cs.club}</h3>
                          <p className="text-xs text-slate-400">{cs.athletes} athlètes · Dernier paiement: {fmtDate(cs.last_payment)}</p>
                        </div>
                      </div>
                      <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold ${cfg.bg} ${cfg.text}`}>
                        <span className={`w-1.5 h-1.5 rounded-full ${cfg.dot}`} />
                        {cfg.label}
                      </span>
                    </div>

                    <div className="mt-4 grid grid-cols-3 gap-4 text-center">
                      <div>
                        <p className="text-xs text-slate-400 mb-0.5">Total Dû</p>
                        <p className="text-sm font-bold text-slate-700">{fmt(cs.total_due)}</p>
                      </div>
                      <div>
                        <p className="text-xs text-slate-400 mb-0.5">Payé</p>
                        <p className="text-sm font-bold text-emerald-600">{fmt(cs.total_paid)}</p>
                      </div>
                      <div>
                        <p className="text-xs text-slate-400 mb-0.5">Solde</p>
                        <p className={`text-sm font-bold ${cs.outstanding > 0 ? 'text-red-600' : 'text-slate-400'}`}>
                          {cs.outstanding > 0 ? fmt(cs.outstanding) : '—'}
                        </p>
                      </div>
                    </div>

                    <div className="mt-3">
                      <div className="flex items-center justify-between text-xs text-slate-400 mb-1">
                        <span>Progression</span>
                        <span>{pct}%</span>
                      </div>
                      <div className="w-full bg-slate-100 rounded-full h-2 overflow-hidden">
                        <div
                          className={`h-2 rounded-full transition-all duration-500 ${
                            pct === 100 ? 'bg-emerald-500' : pct >= 50 ? 'bg-amber-400' : 'bg-red-400'
                          }`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}

        {/* ── STATUS TAB ───────────────────────────────────────────────────── */}
        {tab === 'status' && (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {(Object.keys(STATUS_CFG) as PaymentStatus[]).map(s => {
                const cfg = STATUS_CFG[s];
                const txs = TRANSACTIONS.filter(t => t.status === s);
                const total = txs.reduce((sum, t) => sum + t.amount_paid, 0);
                return (
                  <div key={s} className="bg-white rounded-2xl border border-slate-100 p-5 shadow-sm">
                    <div className="flex items-center justify-between mb-3">
                      <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-sm font-semibold ${cfg.bg} ${cfg.text}`}>
                        {cfg.icon}{cfg.label}
                      </span>
                      <span className={`text-2xl font-bold ${cfg.text}`}>{txs.length}</span>
                    </div>
                    <p className="text-xs text-slate-400 mb-1">Montant total</p>
                    <p className="text-lg font-bold text-slate-800">{fmt(total)}</p>
                    <div className="mt-3 space-y-1.5 max-h-40 overflow-y-auto">
                      {txs.map(tx => (
                        <div key={tx.id} className="flex items-center justify-between text-xs py-1 border-b border-slate-50 last:border-0">
                          <span className="text-slate-600 truncate mr-2">{tx.entity}</span>
                          <span className="font-medium text-slate-700 flex-shrink-0">{fmt(tx.amount_paid)}</span>
                        </div>
                      ))}
                      {txs.length === 0 && <p className="text-xs text-slate-400 py-2">Aucune transaction</p>}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Payment Methods Breakdown */}
            <div className="bg-white rounded-2xl border border-slate-100 p-6 shadow-sm">
              <h2 className="text-base font-semibold text-slate-800 mb-4">Méthodes de Paiement</h2>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                {['Virement bancaire', 'Chèque', 'Espèces', null].map(method => {
                  const txs = TRANSACTIONS.filter(t => t.method === method);
                  const label = method ?? 'Non renseigné';
                  const total = txs.reduce((s, t) => s + t.amount_paid, 0);
                  return (
                    <div key={label} className="bg-slate-50 rounded-xl p-4">
                      <p className="text-xs font-medium text-slate-500 mb-1">{label}</p>
                      <p className="text-lg font-bold text-slate-800">{txs.length}</p>
                      <p className="text-xs text-slate-400">{fmt(total)}</p>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Calendar of upcoming due dates */}
            <div className="bg-white rounded-2xl border border-slate-100 p-6 shadow-sm">
              <div className="flex items-center gap-2 mb-4">
                <Calendar className="w-4 h-4 text-slate-500" />
                <h2 className="text-base font-semibold text-slate-800">Échéances à Venir</h2>
              </div>
              <div className="space-y-2">
                {INVOICES.filter(i => i.status !== 'paid' && i.status !== 'cancelled').map(inv => (
                  <div key={inv.id} className="flex items-center justify-between py-2 border-b border-slate-50 last:border-0">
                    <div className="flex items-center gap-3">
                      <div className={`w-2 h-2 rounded-full flex-shrink-0 ${inv.status === 'overdue' ? 'bg-red-500' : 'bg-amber-400'}`} />
                      <div>
                        <p className="text-sm font-medium text-slate-800">{inv.club}</p>
                        <p className="text-xs text-slate-400">{inv.competition}</p>
                      </div>
                    </div>
                    <div className="text-right flex-shrink-0">
                      <p className={`text-sm font-semibold ${inv.status === 'overdue' ? 'text-red-600' : 'text-slate-700'}`}>{fmt(inv.balance)}</p>
                      <p className={`text-xs ${inv.status === 'overdue' ? 'text-red-500' : 'text-slate-400'}`}>Échéance: {fmtDate(inv.due_date)}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </>
        )}
      </div>

      {/* ── Transaction Detail Modal ──────────────────────────────────────────── */}
      {detailTx && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
              <h3 className="font-semibold text-slate-800">Détail Transaction</h3>
              <button onClick={() => setDetailTx(null)} className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="px-6 py-5 space-y-3">
              {[
                { label: 'Référence', value: detailTx.reference },
                { label: 'Date', value: fmtDate(detailTx.date) },
                { label: 'Entité', value: detailTx.entity },
                { label: 'Type', value: TYPE_CFG[detailTx.type].label },
                { label: 'Compétition', value: detailTx.competition },
                { label: 'Catégorie', value: detailTx.category },
                { label: 'Montant Dû', value: fmt(detailTx.amount_due) },
                { label: 'Montant Payé', value: fmt(detailTx.amount_paid) },
                { label: 'Solde', value: detailTx.balance > 0 ? fmt(detailTx.balance) : '—' },
                { label: 'Méthode', value: detailTx.method ?? '—' },
                { label: 'Notes', value: detailTx.notes ?? '—' },
              ].map(row => (
                <div key={row.label} className="flex items-start justify-between gap-4 text-sm">
                  <span className="text-slate-400 flex-shrink-0 w-32">{row.label}</span>
                  <span className="font-medium text-slate-800 text-right">{row.value}</span>
                </div>
              ))}
              <div className="flex items-center justify-between text-sm pt-1">
                <span className="text-slate-400 w-32">Statut</span>
                <StatusBadge status={detailTx.status} />
              </div>
            </div>
            <div className="px-6 py-4 border-t border-slate-100 flex justify-end">
              <button
                onClick={() => setDetailTx(null)}
                className="px-4 py-2 text-sm font-medium bg-slate-900 text-white rounded-xl hover:bg-slate-700 transition-colors"
              >
                Fermer
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Invoice Detail Modal ──────────────────────────────────────────────── */}
      {detailInvoice && (
        <InvoiceDetailModal invoice={detailInvoice} onClose={() => setDetailInvoice(null)} />
      )}

      {/* ── Billing Report Export Modal ───────────────────────────────────────── */}
      {showBillingExport && (
        <BillingReportModal onClose={() => setShowBillingExport(false)} />
      )}
    </div>
  );
}
