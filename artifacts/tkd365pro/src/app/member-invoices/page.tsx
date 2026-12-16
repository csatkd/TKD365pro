'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useAthleteGuard } from '@/hooks/useAthleteGuard';
import { FileText, Clock, CheckCircle2, AlertTriangle, Ban, CreditCard, ExternalLink, Copy, Check, RefreshCw, Lock, TrendingDown, TrendingUp, ChevronDown, ChevronUp, Search, Filter, X } from 'lucide-react';
import type { FederationRole } from '@/contexts/AuthContext';

export const dynamic = 'force-dynamic';

// ─── Types ────────────────────────────────────────────────────────────────────

type InvoiceStatus = 'en_attente' | 'paye' | 'en_retard' | 'annule' | 'exonere';
type InvoiceType =
  | 'cotisation_annuelle' |'licence' |'inscription_competition' |'inscription_examen' |'frais_formation' |'autre';

interface MemberInvoice {
  id: string;
  invoiceNumber: string;
  label: string;
  invoiceType: InvoiceType;
  amountDue: number;
  amountPaid: number;
  paymentStatus: InvoiceStatus;
  dueDate: string | null;
  paidAt: string | null;
  paymentLink: string | null;
  paymentMethod: string | null;
  receiptNumber: string | null;
  notes: string | null;
  createdAt: string;
}

// ─── Config ───────────────────────────────────────────────────────────────────

const statusConfig: Record<InvoiceStatus, { label: string; icon: React.ElementType; textColor: string; bgColor: string; borderColor: string }> = {
  en_attente: { label: 'En attente',  icon: Clock,         textColor: 'text-amber-700',  bgColor: 'bg-amber-50',  borderColor: 'border-amber-200' },
  paye:       { label: 'Payé',        icon: CheckCircle2,  textColor: 'text-emerald-700', bgColor: 'bg-emerald-50', borderColor: 'border-emerald-200' },
  en_retard:  { label: 'En retard',   icon: AlertTriangle, textColor: 'text-red-700',    bgColor: 'bg-red-50',    borderColor: 'border-red-200' },
  annule:     { label: 'Annulé',      icon: Ban,           textColor: 'text-slate-600',  bgColor: 'bg-slate-50',  borderColor: 'border-slate-200' },
  exonere:    { label: 'Exonéré',     icon: CheckCircle2,  textColor: 'text-blue-700',   bgColor: 'bg-blue-50',   borderColor: 'border-blue-200' },
};

const typeLabels: Record<InvoiceType, string> = {
  cotisation_annuelle:    'Cotisation annuelle',
  licence:                'Licence fédérale',
  inscription_competition:'Inscription compétition',
  inscription_examen:     'Inscription examen',
  frais_formation:        'Frais formation',
  autre:                  'Autre',
};

const ALLOWED_ROLES: FederationRole[] = ['athlete', 'coach', 'club', 'federation', 'ligue', 'arbitre', 'maitre'];

// ─── Component ────────────────────────────────────────────────────────────────

export default function MemberInvoicesPage() {
  const { user, profile } = useAuth();
  const { isAuthorized, isLoading: guardLoading } = useAthleteGuard(ALLOWED_ROLES);

  const [invoices, setInvoices] = useState<MemberInvoice[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<InvoiceStatus | 'all'>('all');

  // ─── Fetch ──────────────────────────────────────────────────────────────────

  const fetchInvoices = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setError(null);
    try {
      const supabase = createClient();
      const { data, error: fetchError } = await supabase
        .from('member_invoices')
        .select('*')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false });

      if (fetchError) throw fetchError;

      const mapped: MemberInvoice[] = (data || []).map((row: any) => ({
        id: row.id,
        invoiceNumber: row.invoice_number,
        label: row.label,
        invoiceType: row.invoice_type as InvoiceType,
        amountDue: Number(row.amount_due),
        amountPaid: Number(row.amount_paid),
        paymentStatus: row.payment_status as InvoiceStatus,
        dueDate: row.due_date,
        paidAt: row.paid_at,
        paymentLink: row.payment_link,
        paymentMethod: row.payment_method,
        receiptNumber: row.receipt_number,
        notes: row.notes,
        createdAt: row.created_at,
      }));
      setInvoices(mapped);
    } catch (err: any) {
      setError(err?.message || 'Erreur lors du chargement des factures.');
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (isAuthorized) fetchInvoices();
  }, [isAuthorized, fetchInvoices]);

  // ─── Helpers ────────────────────────────────────────────────────────────────

  const copyLink = async (link: string, id: string) => {
    try {
      await navigator.clipboard.writeText(link);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 2000);
    } catch {}
  };

  const formatDate = (dateStr: string | null) => {
    if (!dateStr) return '—';
    return new Date(dateStr).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' });
  };

  const formatAmount = (amount: number) =>
    new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' }).format(amount);

  // ─── Derived ────────────────────────────────────────────────────────────────

  const totalDue = invoices.filter(i => i.paymentStatus === 'en_attente' || i.paymentStatus === 'en_retard')
    .reduce((sum, i) => sum + (i.amountDue - i.amountPaid), 0);
  const totalPaid = invoices.filter(i => i.paymentStatus === 'paye').reduce((sum, i) => sum + i.amountPaid, 0);
  const overdueCount = invoices.filter(i => i.paymentStatus === 'en_retard').length;
  const pendingCount = invoices.filter(i => i.paymentStatus === 'en_attente').length;

  const filtered = invoices.filter(inv => {
    const matchSearch = !searchQuery ||
      inv.label.toLowerCase().includes(searchQuery.toLowerCase()) ||
      inv.invoiceNumber.toLowerCase().includes(searchQuery.toLowerCase());
    const matchStatus = statusFilter === 'all' || inv.paymentStatus === statusFilter;
    return matchSearch && matchStatus;
  });

  // ─── Guard ──────────────────────────────────────────────────────────────────

  if (guardLoading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <div className="w-10 h-10 border-4 border-blue-600 border-t-transparent rounded-full animate-spin" />
          <p className="text-slate-500 text-sm font-medium">Vérification des accès…</p>
        </div>
      </div>
    );
  }

  if (!isAuthorized) return null;

  // ─── Render ─────────────────────────────────────────────────────────────────

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />

      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8">

        {/* Header */}
        <div className="flex items-start justify-between mb-8">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <div className="w-8 h-8 rounded-lg bg-blue-600 flex items-center justify-center">
                <Lock className="w-4 h-4 text-white" />
              </div>
              <span className="text-xs font-semibold text-blue-600 uppercase tracking-widest">Espace Privé</span>
            </div>
            <h1 className="text-2xl font-bold text-slate-900">Mes Factures</h1>
            <p className="text-slate-500 text-sm mt-1">
              Consultez vos factures, suivez vos paiements et réglez en ligne en toute sécurité.
            </p>
          </div>
          <button
            onClick={fetchInvoices}
            disabled={loading}
            className="flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            Actualiser
          </button>
        </div>

        {/* KPI Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-8">
          <div className="bg-white rounded-xl border border-slate-200 p-4">
            <div className="flex items-center gap-2 mb-2">
              <div className="w-8 h-8 rounded-lg bg-red-50 flex items-center justify-center">
                <TrendingDown className="w-4 h-4 text-red-600" />
              </div>
              <span className="text-xs text-slate-500 font-medium">À régler</span>
            </div>
            <p className="text-xl font-bold text-red-600">{formatAmount(totalDue)}</p>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 p-4">
            <div className="flex items-center gap-2 mb-2">
              <div className="w-8 h-8 rounded-lg bg-emerald-50 flex items-center justify-center">
                <TrendingUp className="w-4 h-4 text-emerald-600" />
              </div>
              <span className="text-xs text-slate-500 font-medium">Réglé</span>
            </div>
            <p className="text-xl font-bold text-emerald-600">{formatAmount(totalPaid)}</p>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 p-4">
            <div className="flex items-center gap-2 mb-2">
              <div className="w-8 h-8 rounded-lg bg-amber-50 flex items-center justify-center">
                <Clock className="w-4 h-4 text-amber-600" />
              </div>
              <span className="text-xs text-slate-500 font-medium">En attente</span>
            </div>
            <p className="text-xl font-bold text-amber-600">{pendingCount}</p>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 p-4">
            <div className="flex items-center gap-2 mb-2">
              <div className="w-8 h-8 rounded-lg bg-red-50 flex items-center justify-center">
                <AlertTriangle className="w-4 h-4 text-red-600" />
              </div>
              <span className="text-xs text-slate-500 font-medium">En retard</span>
            </div>
            <p className="text-xl font-bold text-red-600">{overdueCount}</p>
          </div>
        </div>

        {/* Overdue Alert */}
        {overdueCount > 0 && (
          <div className="bg-red-50 border border-red-200 rounded-xl p-4 mb-6 flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-red-600 mt-0.5 flex-shrink-0" />
            <div>
              <p className="text-sm font-semibold text-red-800">
                {overdueCount} facture{overdueCount > 1 ? 's' : ''} en retard de paiement
              </p>
              <p className="text-xs text-red-600 mt-0.5">
                Veuillez régulariser votre situation dès que possible pour éviter toute suspension.
              </p>
            </div>
          </div>
        )}

        {/* Filters */}
        <div className="bg-white rounded-xl border border-slate-200 p-4 mb-4 flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
            <input
              type="text"
              placeholder="Rechercher une facture…"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-4 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
            />
            {searchQuery && (
              <button onClick={() => setSearchQuery('')} className="absolute right-3 top-1/2 -translate-y-1/2">
                <X className="w-4 h-4 text-slate-400 hover:text-slate-600" />
              </button>
            )}
          </div>
          <div className="flex items-center gap-2">
            <Filter className="w-4 h-4 text-slate-400" />
            <select
              value={statusFilter}
              onChange={e => setStatusFilter(e.target.value as InvoiceStatus | 'all')}
              className="text-sm border border-slate-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white"
            >
              <option value="all">Tous les statuts</option>
              {(Object.keys(statusConfig) as InvoiceStatus[]).map(s => (
                <option key={s} value={s}>{statusConfig[s].label}</option>
              ))}
            </select>
          </div>
        </div>

        {/* Invoice List */}
        {loading ? (
          <div className="bg-white rounded-xl border border-slate-200 p-12 flex flex-col items-center gap-3">
            <div className="w-8 h-8 border-4 border-blue-600 border-t-transparent rounded-full animate-spin" />
            <p className="text-slate-500 text-sm">Chargement des factures…</p>
          </div>
        ) : error ? (
          <div className="bg-white rounded-xl border border-red-200 p-8 text-center">
            <AlertTriangle className="w-10 h-10 text-red-400 mx-auto mb-3" />
            <p className="text-red-700 font-medium text-sm">{error}</p>
            <button onClick={fetchInvoices} className="mt-4 text-sm text-blue-600 hover:underline">Réessayer</button>
          </div>
        ) : filtered.length === 0 ? (
          <div className="bg-white rounded-xl border border-slate-200 p-12 text-center">
            <FileText className="w-12 h-12 text-slate-300 mx-auto mb-3" />
            <p className="text-slate-500 font-medium">Aucune facture trouvée</p>
            <p className="text-slate-400 text-sm mt-1">
              {invoices.length === 0 ? 'Vous n\'avez pas encore de factures.' : 'Aucune facture ne correspond à vos critères.'}
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {filtered.map(invoice => {
              const status = statusConfig[invoice.paymentStatus];
              const StatusIcon = status.icon;
              const isExpanded = expandedId === invoice.id;
              const balance = invoice.amountDue - invoice.amountPaid;
              const isPayable = (invoice.paymentStatus === 'en_attente' || invoice.paymentStatus === 'en_retard') && !!invoice.paymentLink;

              return (
                <div
                  key={invoice.id}
                  className={`bg-white rounded-xl border transition-all duration-200 ${
                    invoice.paymentStatus === 'en_retard' ?'border-red-200 shadow-sm shadow-red-50' :'border-slate-200'
                  }`}
                >
                  {/* Main Row */}
                  <div className="p-4 sm:p-5">
                    <div className="flex items-start gap-4">
                      {/* Icon */}
                      <div className={`w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 ${status.bgColor} border ${status.borderColor}`}>
                        <StatusIcon className={`w-5 h-5 ${status.textColor}`} />
                      </div>

                      {/* Info */}
                      <div className="flex-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2 mb-1">
                          <span className="text-xs font-mono text-slate-400">{invoice.invoiceNumber}</span>
                          <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold border ${status.bgColor} ${status.textColor} ${status.borderColor}`}>
                            <StatusIcon className="w-3 h-3" />
                            {status.label}
                          </span>
                          <span className="text-xs text-slate-400 bg-slate-100 px-2 py-0.5 rounded-full">
                            {typeLabels[invoice.invoiceType]}
                          </span>
                        </div>
                        <p className="font-semibold text-slate-800 text-sm leading-snug">{invoice.label}</p>
                        <div className="flex flex-wrap gap-x-4 gap-y-1 mt-1.5 text-xs text-slate-500">
                          {invoice.dueDate && (
                            <span>Échéance : <span className={invoice.paymentStatus === 'en_retard' ? 'text-red-600 font-semibold' : 'text-slate-700'}>{formatDate(invoice.dueDate)}</span></span>
                          )}
                          {invoice.paidAt && (
                            <span>Réglé le : <span className="text-emerald-700 font-medium">{formatDate(invoice.paidAt)}</span></span>
                          )}
                          {invoice.receiptNumber && (
                            <span>Reçu : <span className="text-slate-700">{invoice.receiptNumber}</span></span>
                          )}
                        </div>
                      </div>

                      {/* Amount + Actions */}
                      <div className="flex flex-col items-end gap-2 flex-shrink-0">
                        <div className="text-right">
                          <p className="text-lg font-bold text-slate-900">{formatAmount(invoice.amountDue)}</p>
                          {invoice.amountPaid > 0 && invoice.paymentStatus !== 'paye' && (
                            <p className="text-xs text-slate-500">Reste : <span className="text-red-600 font-semibold">{formatAmount(balance)}</span></p>
                          )}
                          {invoice.paymentStatus === 'paye' && (
                            <p className="text-xs text-emerald-600 font-medium">Soldé</p>
                          )}
                        </div>

                        <div className="flex items-center gap-2">
                          {isPayable && (
                            <a
                              href={invoice.paymentLink!}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="flex items-center gap-1.5 px-3 py-1.5 bg-blue-600 text-white text-xs font-semibold rounded-lg hover:bg-blue-700 transition-colors"
                            >
                              <CreditCard className="w-3.5 h-3.5" />
                              Payer
                              <ExternalLink className="w-3 h-3 opacity-70" />
                            </a>
                          )}
                          <button
                            onClick={() => setExpandedId(isExpanded ? null : invoice.id)}
                            className="p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-lg transition-colors"
                            aria-label={isExpanded ? 'Réduire' : 'Détails'}
                          >
                            {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Expanded Details */}
                  {isExpanded && (
                    <div className="border-t border-slate-100 px-4 sm:px-5 py-4 bg-slate-50 rounded-b-xl">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div className="space-y-2">
                          <h4 className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Détails du paiement</h4>
                          <div className="space-y-1.5 text-sm">
                            <div className="flex justify-between">
                              <span className="text-slate-500">Montant dû</span>
                              <span className="font-medium text-slate-800">{formatAmount(invoice.amountDue)}</span>
                            </div>
                            <div className="flex justify-between">
                              <span className="text-slate-500">Montant payé</span>
                              <span className="font-medium text-emerald-700">{formatAmount(invoice.amountPaid)}</span>
                            </div>
                            {invoice.amountPaid < invoice.amountDue && (
                              <div className="flex justify-between border-t border-slate-200 pt-1.5">
                                <span className="text-slate-500 font-medium">Solde restant</span>
                                <span className="font-bold text-red-600">{formatAmount(invoice.amountDue - invoice.amountPaid)}</span>
                              </div>
                            )}
                            {invoice.paymentMethod && (
                              <div className="flex justify-between">
                                <span className="text-slate-500">Mode de paiement</span>
                                <span className="font-medium text-slate-700">{invoice.paymentMethod}</span>
                              </div>
                            )}
                          </div>
                        </div>

                        <div className="space-y-2">
                          {invoice.notes && (
                            <>
                              <h4 className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Notes</h4>
                              <p className="text-sm text-slate-600 bg-white rounded-lg border border-slate-200 p-3">{invoice.notes}</p>
                            </>
                          )}
                          {isPayable && invoice.paymentLink && (
                            <div className="space-y-2">
                              <h4 className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Lien de paiement sécurisé</h4>
                              <div className="flex items-center gap-2 bg-white border border-slate-200 rounded-lg p-2">
                                <div className="flex items-center gap-1.5 flex-1 min-w-0">
                                  <Lock className="w-3.5 h-3.5 text-green-600 flex-shrink-0" />
                                  <span className="text-xs text-slate-500 truncate">{invoice.paymentLink}</span>
                                </div>
                                <button
                                  onClick={() => copyLink(invoice.paymentLink!, invoice.id)}
                                  className="flex items-center gap-1 px-2 py-1 text-xs font-medium text-slate-600 hover:text-blue-600 hover:bg-blue-50 rounded transition-colors flex-shrink-0"
                                >
                                  {copiedId === invoice.id ? (
                                    <><Check className="w-3.5 h-3.5 text-emerald-600" /><span className="text-emerald-600">Copié</span></>
                                  ) : (
                                    <><Copy className="w-3.5 h-3.5" />Copier</>
                                  )}
                                </button>
                              </div>
                              <a
                                href={invoice.paymentLink}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="flex items-center justify-center gap-2 w-full py-2.5 bg-blue-600 text-white text-sm font-semibold rounded-lg hover:bg-blue-700 transition-colors"
                              >
                                <CreditCard className="w-4 h-4" />
                                Procéder au paiement sécurisé
                                <ExternalLink className="w-3.5 h-3.5 opacity-70" />
                              </a>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* Footer note */}
        <div className="mt-8 flex items-center gap-2 text-xs text-slate-400 justify-center">
          <Lock className="w-3.5 h-3.5" />
          <span>Vos données financières sont protégées et accessibles uniquement par vous.</span>
        </div>
      </div>
    </div>
  );
}
