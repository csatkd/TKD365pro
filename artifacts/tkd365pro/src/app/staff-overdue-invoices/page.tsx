'use client';
import React, { useState, useEffect, useCallback, useMemo } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { AlertCircle, Clock, CheckCircle2, XCircle, Send, RefreshCw, Loader2, Search, FileText, Users, TrendingDown, Bell, MessageSquare, CheckSquare, Square, X, Eye,  } from 'lucide-react';


// ─── Types ────────────────────────────────────────────────────────────────────

type InvoiceStatus   = 'en_attente' | 'paye' | 'en_retard' | 'annule';
type CollectionStatus = 'pending' | 'reminded' | 'in_negotiation' | 'escalated' | 'resolved' | 'written_off';
type ReminderChannel  = 'email' | 'sms' | 'notification' | 'manual';

interface OverdueInvoice {
  id: string;
  invoice_number: string;
  amount: number;
  due_date: string;
  paid_at: string | null;
  payment_status: InvoiceStatus;
  collection_status: CollectionStatus | null;
  collection_notes: string | null;
  last_reminded_at: string | null;
  notes: string | null;
  member_id: string;
  plan_id: string;
  created_at: string;
  // enriched
  member_name?: string;
  member_email?: string;
  plan_name?: string;
  reminder_count?: number;
}

interface ReminderLog {
  id: string;
  invoice_id: string;
  member_id: string;
  sent_by: string | null;
  channel: ReminderChannel;
  message: string | null;
  sent_at: string;
}

// ─── Config ───────────────────────────────────────────────────────────────────

const statusConfig: Record<InvoiceStatus, { label: string; color: string; bg: string; icon: React.ElementType }> = {
  en_attente: { label: 'En attente', color: 'text-amber-700',  bg: 'bg-amber-100',  icon: Clock },
  paye:       { label: 'Payé',       color: 'text-green-700',  bg: 'bg-green-100',  icon: CheckCircle2 },
  en_retard:  { label: 'En retard',  color: 'text-red-700',    bg: 'bg-red-100',    icon: AlertCircle },
  annule:     { label: 'Annulé',     color: 'text-slate-600',  bg: 'bg-slate-100',  icon: XCircle },
};

const collectionConfig: Record<CollectionStatus, { label: string; color: string; bg: string }> = {
  pending:        { label: 'À traiter',       color: 'text-slate-600',  bg: 'bg-slate-100' },
  reminded:       { label: 'Rappelé',         color: 'text-blue-700',   bg: 'bg-blue-100' },
  in_negotiation: { label: 'En négociation',  color: 'text-violet-700', bg: 'bg-violet-100' },
  escalated:      { label: 'Escaladé',        color: 'text-orange-700', bg: 'bg-orange-100' },
  resolved:       { label: 'Résolu',          color: 'text-green-700',  bg: 'bg-green-100' },
  written_off:    { label: 'Passé en perte',  color: 'text-slate-500',  bg: 'bg-slate-100' },
};

const channelConfig: Record<ReminderChannel, { label: string; icon: React.ElementType }> = {
  email:        { label: 'Email',        icon: MessageSquare },
  sms:          { label: 'SMS',          icon: MessageSquare },
  notification: { label: 'Notification', icon: Bell },
  manual:       { label: 'Manuel',       icon: FileText },
};

const formatAmount = (n: number) =>
  new Intl.NumberFormat('fr-CI', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n) + ' FCFA';

const formatDate = (d: string) =>
  new Date(d).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' });

const daysSince = (d: string) => {
  const diff = Date.now() - new Date(d).getTime();
  return Math.floor(diff / (1000 * 60 * 60 * 24));
};

// ─── Component ────────────────────────────────────────────────────────────────

export default function StaffOverdueInvoicesPage() {
  const { user } = useAuth();
  const { toasts, addToast, removeToast } = useToast();
  const supabase = createClient();

  const [invoices, setInvoices] = useState<OverdueInvoice[]>([]);
  const [reminderLogs, setReminderLogs] = useState<ReminderLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [filterStatus, setFilterStatus] = useState<InvoiceStatus | 'all'>('all');
  const [filterCollection, setFilterCollection] = useState<CollectionStatus | 'all'>('all');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [detailInvoice, setDetailInvoice] = useState<OverdueInvoice | null>(null);
  const [reminderMessage, setReminderMessage] = useState('');
  const [reminderChannel, setReminderChannel] = useState<ReminderChannel>('email');
  const [showBulkPanel, setShowBulkPanel] = useState(false);
  const [editingNotes, setEditingNotes] = useState<{ id: string; notes: string } | null>(null);

  // ─── Fetch ──────────────────────────────────────────────────────────────────

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const [invRes, logsRes, membersRes, plansRes] = await Promise.all([
        supabase
          .from('club_subscription_invoices')
          .select('*')
          .in('payment_status', ['en_retard', 'en_attente'])
          .order('due_date', { ascending: true }),
        supabase
          .from('invoice_reminder_logs')
          .select('*')
          .order('sent_at', { ascending: false }),
        supabase.from('club_members').select('id, full_name, email'),
        supabase.from('club_subscription_plans').select('id, name'),
      ]);

      if (invRes.error) throw invRes.error;

      const memberMap = new Map((membersRes.data ?? []).map((m: { id: string; full_name: string; email: string | null }) => [m.id, m]));
      const planMap   = new Map((plansRes.data  ?? []).map((p: { id: string; name: string }) => [p.id, p.name]));
      const logs      = (logsRes.data ?? []) as ReminderLog[];

      const countMap = new Map<string, number>();
      logs.forEach(l => countMap.set(l.invoice_id, (countMap.get(l.invoice_id) ?? 0) + 1));

      const enriched: OverdueInvoice[] = (invRes.data ?? []).map((inv: OverdueInvoice) => {
        const m = memberMap.get(inv.member_id) as { full_name: string; email: string | null } | undefined;
        return {
          ...inv,
          member_name:    m?.full_name ?? '—',
          member_email:   m?.email ?? '',
          plan_name:      planMap.get(inv.plan_id) ?? '—',
          reminder_count: countMap.get(inv.id) ?? 0,
        };
      });

      setInvoices(enriched);
      setReminderLogs(logs);
    } catch (err: unknown) {
      addToast(err instanceof Error ? err.message : 'Erreur de chargement', 'error');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchData(); }, [fetchData]);

  // ─── KPIs ──────────────────────────────────────────────────────────────────

  const kpis = useMemo(() => {
    const overdue   = invoices.filter(i => i.payment_status === 'en_retard');
    const pending   = invoices.filter(i => i.payment_status === 'en_attente');
    const totalAmt  = invoices.reduce((s, i) => s + i.amount, 0);
    const overdueAmt = overdue.reduce((s, i) => s + i.amount, 0);
    const neverReminded = overdue.filter(i => !i.last_reminded_at && (i.collection_status === 'pending' || !i.collection_status));
    return { overdue: overdue.length, pending: pending.length, totalAmt, overdueAmt, neverReminded: neverReminded.length };
  }, [invoices]);

  // ─── Filtered ──────────────────────────────────────────────────────────────

  const filtered = useMemo(() => {
    return invoices.filter(inv => {
      const q = searchQuery.toLowerCase();
      const matchSearch = !q ||
        inv.member_name?.toLowerCase().includes(q) ||
        inv.invoice_number.toLowerCase().includes(q) ||
        inv.plan_name?.toLowerCase().includes(q);
      const matchStatus = filterStatus === 'all' || inv.payment_status === filterStatus;
      const matchColl   = filterCollection === 'all' || (inv.collection_status ?? 'pending') === filterCollection;
      return matchSearch && matchStatus && matchColl;
    });
  }, [invoices, searchQuery, filterStatus, filterCollection]);

  // ─── Selection ─────────────────────────────────────────────────────────────

  const toggleSelect = (id: string) => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  };

  const toggleAll = () => {
    if (selectedIds.size === filtered.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(filtered.map(i => i.id)));
    }
  };

  // ─── Send Bulk Reminders ────────────────────────────────────────────────────

  const sendBulkReminders = async () => {
    if (selectedIds.size === 0) { addToast('Sélectionnez au moins une facture', 'error'); return; }
    setSending(true);
    try {
      const targets = invoices.filter(i => selectedIds.has(i.id));
      const now = new Date().toISOString();

      const logs = targets.map(inv => ({
        invoice_id: inv.id,
        member_id:  inv.member_id,
        sent_by:    user?.id ?? null,
        channel:    reminderChannel,
        message:    reminderMessage ||
          `Rappel de paiement — Facture ${inv.invoice_number} d'un montant de ${formatAmount(inv.amount)} est en retard. Merci de régulariser votre situation.`,
        sent_at: now,
      }));

      const { error: logErr } = await supabase.from('invoice_reminder_logs').insert(logs);
      if (logErr) throw logErr;

      // Update collection_status + last_reminded_at
      for (const inv of targets) {
        await supabase
          .from('club_subscription_invoices')
          .update({ collection_status: 'reminded', last_reminded_at: now })
          .eq('id', inv.id);
      }

      addToast(`${targets.length} rappel(s) envoyé(s) avec succès`, 'success');
      setSelectedIds(new Set());
      setShowBulkPanel(false);
      setReminderMessage('');
      await fetchData();
    } catch (err: unknown) {
      addToast(err instanceof Error ? err.message : 'Erreur lors de l\'envoi', 'error');
    } finally {
      setSending(false);
    }
  };

  // ─── Update Collection Status ───────────────────────────────────────────────

  const updateCollectionStatus = async (invoiceId: string, status: CollectionStatus) => {
    setUpdatingId(invoiceId);
    try {
      const { error } = await supabase
        .from('club_subscription_invoices')
        .update({ collection_status: status })
        .eq('id', invoiceId);
      if (error) throw error;
      setInvoices(prev => prev.map(i => i.id === invoiceId ? { ...i, collection_status: status } : i));
      if (detailInvoice?.id === invoiceId) setDetailInvoice(prev => prev ? { ...prev, collection_status: status } : null);
      addToast('Statut mis à jour', 'success');
    } catch (err: unknown) {
      addToast(err instanceof Error ? err.message : 'Erreur', 'error');
    } finally {
      setUpdatingId(null);
    }
  };

  // ─── Save Notes ─────────────────────────────────────────────────────────────

  const saveNotes = async () => {
    if (!editingNotes) return;
    setUpdatingId(editingNotes.id);
    try {
      const { error } = await supabase
        .from('club_subscription_invoices')
        .update({ collection_notes: editingNotes.notes })
        .eq('id', editingNotes.id);
      if (error) throw error;
      setInvoices(prev => prev.map(i => i.id === editingNotes.id ? { ...i, collection_notes: editingNotes.notes } : i));
      setEditingNotes(null);
      addToast('Notes sauvegardées', 'success');
    } catch (err: unknown) {
      addToast(err instanceof Error ? err.message : 'Erreur', 'error');
    } finally {
      setUpdatingId(null);
    }
  };

  // ─── Reminder history for detail panel ─────────────────────────────────────

  const invoiceReminders = useMemo(() => {
    if (!detailInvoice) return [];
    return reminderLogs.filter(l => l.invoice_id === detailInvoice.id);
  }, [detailInvoice, reminderLogs]);

  // ─── Render ─────────────────────────────────────────────────────────────────

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8">

        {/* Header */}
        <div className="flex items-center justify-between mb-8">
          <div>
            <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
              <AlertCircle className="w-6 h-6 text-red-500" />
              Recouvrement — Factures en Retard
            </h1>
            <p className="text-slate-500 text-sm mt-1">Suivi des impayés, envoi de rappels en masse et statut de recouvrement par membre</p>
          </div>
          <button
            onClick={fetchData}
            className="flex items-center gap-2 px-4 py-2 bg-white border border-slate-200 rounded-lg text-slate-600 hover:bg-slate-50 text-sm font-medium transition-colors"
          >
            <RefreshCw className="w-4 h-4" />
            Actualiser
          </button>
        </div>

        {/* KPIs */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-8">
          {[
            { label: 'Factures en retard',    value: kpis.overdue,       icon: AlertCircle, color: 'text-red-600',    bg: 'bg-red-50',    border: 'border-red-100' },
            { label: 'En attente',            value: kpis.pending,       icon: Clock,       color: 'text-amber-600',  bg: 'bg-amber-50',  border: 'border-amber-100' },
            { label: 'Montant impayé',        value: formatAmount(kpis.overdueAmt), icon: TrendingDown, color: 'text-rose-600', bg: 'bg-rose-50', border: 'border-rose-100' },
            { label: 'Jamais rappelés',       value: kpis.neverReminded, icon: Bell,        color: 'text-violet-600', bg: 'bg-violet-50', border: 'border-violet-100' },
          ].map(({ label, value, icon: Ic, color, bg, border }) => (
            <div key={label} className={`${bg} border ${border} rounded-xl p-4`}>
              <div className="flex items-center gap-2 mb-2">
                {React.createElement(Ic, { className: `w-4 h-4 ${color}` })}
                <span className="text-xs text-slate-500 font-medium">{label}</span>
              </div>
              <p className={`text-2xl font-bold ${color}`}>{value}</p>
            </div>
          ))}
        </div>

        {/* Filters + Bulk Action Bar */}
        <div className="bg-white border border-slate-200 rounded-xl p-4 mb-4 flex flex-col sm:flex-row gap-3 items-start sm:items-center justify-between">
          <div className="flex flex-wrap gap-3 flex-1">
            {/* Search */}
            <div className="relative flex-1 min-w-[200px]">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
              <input
                type="text"
                placeholder="Rechercher membre, facture…"
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                className="w-full pl-9 pr-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-red-300"
              />
            </div>

            {/* Status filter */}
            <select
              value={filterStatus}
              onChange={e => setFilterStatus(e.target.value as InvoiceStatus | 'all')}
              className="px-3 py-2 border border-slate-200 rounded-lg text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-red-300"
            >
              <option value="all">Tous statuts</option>
              <option value="en_retard">En retard</option>
              <option value="en_attente">En attente</option>
            </select>

            {/* Collection filter */}
            <select
              value={filterCollection}
              onChange={e => setFilterCollection(e.target.value as CollectionStatus | 'all')}
              className="px-3 py-2 border border-slate-200 rounded-lg text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-red-300"
            >
              <option value="all">Tous recouvrements</option>
              {(Object.keys(collectionConfig) as CollectionStatus[]).map(s => (
                <option key={s} value={s}>{collectionConfig[s].label}</option>
              ))}
            </select>
          </div>

          {/* Bulk reminder button */}
          {selectedIds.size > 0 && (
            <button
              onClick={() => setShowBulkPanel(true)}
              className="flex items-center gap-2 px-4 py-2 bg-red-600 text-white rounded-lg text-sm font-semibold hover:bg-red-700 transition-colors whitespace-nowrap"
            >
              <Send className="w-4 h-4" />
              Envoyer rappel ({selectedIds.size})
            </button>
          )}
        </div>

        {/* Table */}
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden mb-6">
          {loading ? (
            <div className="flex items-center justify-center py-20">
              <Loader2 className="w-8 h-8 text-red-500 animate-spin" />
            </div>
          ) : filtered.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-20 text-slate-400">
              <CheckCircle2 className="w-12 h-12 mb-3 text-green-300" />
              <p className="font-medium">Aucune facture en retard</p>
              <p className="text-sm">Tous les paiements sont à jour</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200">
                    <th className="px-4 py-3 text-left">
                      <button onClick={toggleAll} className="text-slate-400 hover:text-slate-600">
                        {selectedIds.size === filtered.length && filtered.length > 0
                          ? <CheckSquare className="w-4 h-4 text-red-500" />
                          : <Square className="w-4 h-4" />}
                      </button>
                    </th>
                    <th className="px-4 py-3 text-left font-semibold text-slate-600">Facture</th>
                    <th className="px-4 py-3 text-left font-semibold text-slate-600">Membre</th>
                    <th className="px-4 py-3 text-left font-semibold text-slate-600">Plan</th>
                    <th className="px-4 py-3 text-right font-semibold text-slate-600">Montant</th>
                    <th className="px-4 py-3 text-left font-semibold text-slate-600">Échéance</th>
                    <th className="px-4 py-3 text-left font-semibold text-slate-600">Retard</th>
                    <th className="px-4 py-3 text-left font-semibold text-slate-600">Statut paiement</th>
                    <th className="px-4 py-3 text-left font-semibold text-slate-600">Recouvrement</th>
                    <th className="px-4 py-3 text-left font-semibold text-slate-600">Rappels</th>
                    <th className="px-4 py-3 text-center font-semibold text-slate-600">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filtered.map(inv => {
                    const days = daysSince(inv.due_date);
                    const payConf = statusConfig[inv.payment_status];
                    const PayIcon = payConf.icon;
                    const collStatus = (inv.collection_status ?? 'pending') as CollectionStatus;
                    const collConf = collectionConfig[collStatus];
                    const isSelected = selectedIds.has(inv.id);

                    return (
                      <tr key={inv.id} className={`hover:bg-slate-50 transition-colors ${isSelected ? 'bg-red-50' : ''}`}>
                        <td className="px-4 py-3">
                          <button onClick={() => toggleSelect(inv.id)}>
                            {isSelected
                              ? <CheckSquare className="w-4 h-4 text-red-500" />
                              : <Square className="w-4 h-4 text-slate-300" />}
                          </button>
                        </td>
                        <td className="px-4 py-3 font-mono text-xs text-slate-700 font-semibold">{inv.invoice_number}</td>
                        <td className="px-4 py-3">
                          <div className="font-medium text-slate-800">{inv.member_name}</div>
                          {inv.member_email && <div className="text-xs text-slate-400">{inv.member_email}</div>}
                        </td>
                        <td className="px-4 py-3 text-slate-600">{inv.plan_name}</td>
                        <td className="px-4 py-3 text-right font-semibold text-slate-800">{formatAmount(inv.amount)}</td>
                        <td className="px-4 py-3 text-slate-600">{formatDate(inv.due_date)}</td>
                        <td className="px-4 py-3">
                          <span className={`font-bold text-sm ${days > 30 ? 'text-red-600' : days > 14 ? 'text-orange-600' : 'text-amber-600'}`}>
                            {days}j
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${payConf.bg} ${payConf.color}`}>
                            <PayIcon className="w-3 h-3" />
                            {payConf.label}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <select
                            value={collStatus}
                            onChange={e => updateCollectionStatus(inv.id, e.target.value as CollectionStatus)}
                            disabled={updatingId === inv.id}
                            className={`text-xs px-2 py-1 rounded-full border-0 font-medium cursor-pointer focus:outline-none focus:ring-1 focus:ring-slate-300 ${collConf.bg} ${collConf.color}`}
                          >
                            {(Object.keys(collectionConfig) as CollectionStatus[]).map(s => (
                              <option key={s} value={s}>{collectionConfig[s].label}</option>
                            ))}
                          </select>
                        </td>
                        <td className="px-4 py-3 text-center">
                          <span className={`inline-flex items-center gap-1 text-xs font-medium ${(inv.reminder_count ?? 0) > 0 ? 'text-blue-600' : 'text-slate-400'}`}>
                            <Bell className="w-3 h-3" />
                            {inv.reminder_count ?? 0}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-center">
                          <button
                            onClick={() => setDetailInvoice(inv)}
                            className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 hover:text-slate-700 transition-colors"
                            title="Voir détails"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Summary footer */}
        {!loading && filtered.length > 0 && (
          <div className="flex items-center justify-between text-sm text-slate-500 px-1">
            <span>{filtered.length} facture(s) affichée(s)</span>
            <span className="font-semibold text-slate-700">
              Total : {formatAmount(filtered.reduce((s, i) => s + i.amount, 0))}
            </span>
          </div>
        )}
      </div>

      {/* ─── Bulk Reminder Panel ─────────────────────────────────────────────── */}
      {showBulkPanel && (
        <div className="fixed inset-0 bg-black/40 z-50 flex items-end sm:items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
              <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                <Send className="w-5 h-5 text-red-500" />
                Envoyer des rappels en masse
              </h2>
              <button onClick={() => setShowBulkPanel(false)} className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="px-6 py-5 space-y-4">
              <div className="bg-red-50 border border-red-100 rounded-lg px-4 py-3 text-sm text-red-700">
                <strong>{selectedIds.size} facture(s)</strong> sélectionnée(s) — un rappel sera envoyé à chaque membre concerné.
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Canal d'envoi</label>
                <select
                  value={reminderChannel}
                  onChange={e => setReminderChannel(e.target.value as ReminderChannel)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-red-300"
                >
                  {(Object.keys(channelConfig) as ReminderChannel[]).map(c => (
                    <option key={c} value={c}>{channelConfig[c].label}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Message personnalisé (optionnel)</label>
                <textarea
                  rows={4}
                  value={reminderMessage}
                  onChange={e => setReminderMessage(e.target.value)}
                  placeholder="Laissez vide pour utiliser le message par défaut…"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-red-300 resize-none"
                />
              </div>
            </div>

            <div className="flex gap-3 px-6 pb-6">
              <button
                onClick={() => setShowBulkPanel(false)}
                className="flex-1 px-4 py-2.5 border border-slate-200 rounded-lg text-sm font-medium text-slate-600 hover:bg-slate-50 transition-colors"
              >
                Annuler
              </button>
              <button
                onClick={sendBulkReminders}
                disabled={sending}
                className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 bg-red-600 text-white rounded-lg text-sm font-semibold hover:bg-red-700 disabled:opacity-60 transition-colors"
              >
                {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                {sending ? 'Envoi…' : 'Envoyer les rappels'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ─── Detail Panel ────────────────────────────────────────────────────── */}
      {detailInvoice && (
        <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-end">
          <div className="bg-white h-full w-full max-w-md shadow-2xl overflow-y-auto flex flex-col">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 sticky top-0 bg-white z-10">
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <FileText className="w-5 h-5 text-red-500" />
                {detailInvoice.invoice_number}
              </h2>
              <button onClick={() => setDetailInvoice(null)} className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="px-6 py-5 space-y-5 flex-1">
              {/* Member info */}
              <div className="bg-slate-50 rounded-xl p-4 space-y-2">
                <div className="flex items-center gap-2 text-slate-700 font-semibold">
                  <Users className="w-4 h-4 text-slate-400" />
                  {detailInvoice.member_name}
                </div>
                {detailInvoice.member_email && (
                  <p className="text-sm text-slate-500">{detailInvoice.member_email}</p>
                )}
              </div>

              {/* Invoice details */}
              <div className="grid grid-cols-2 gap-3">
                {[
                  { label: 'Montant', value: formatAmount(detailInvoice.amount) },
                  { label: 'Échéance', value: formatDate(detailInvoice.due_date) },
                  { label: 'Plan', value: detailInvoice.plan_name ?? '—' },
                  { label: 'Retard', value: `${daysSince(detailInvoice.due_date)} jours` },
                ].map(({ label, value }) => (
                  <div key={label} className="bg-slate-50 rounded-lg p-3">
                    <p className="text-xs text-slate-400 mb-0.5">{label}</p>
                    <p className="text-sm font-semibold text-slate-800">{value}</p>
                  </div>
                ))}
              </div>

              {/* Collection status */}
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-2">Statut de recouvrement</label>
                <div className="grid grid-cols-2 gap-2">
                  {(Object.keys(collectionConfig) as CollectionStatus[]).map(s => {
                    const conf = collectionConfig[s];
                    const active = (detailInvoice.collection_status ?? 'pending') === s;
                    return (
                      <button
                        key={s}
                        onClick={() => updateCollectionStatus(detailInvoice.id, s)}
                        disabled={updatingId === detailInvoice.id}
                        className={`px-3 py-2 rounded-lg text-xs font-medium border transition-all ${
                          active
                            ? `${conf.bg} ${conf.color} border-current`
                            : 'bg-white text-slate-500 border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        {conf.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Notes */}
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-2">Notes de recouvrement</label>
                {editingNotes?.id === detailInvoice.id ? (
                  <div className="space-y-2">
                    <textarea
                      rows={3}
                      value={editingNotes.notes}
                      onChange={e => setEditingNotes({ ...editingNotes, notes: e.target.value })}
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-red-300 resize-none"
                    />
                    <div className="flex gap-2">
                      <button
                        onClick={saveNotes}
                        disabled={updatingId === detailInvoice.id}
                        className="flex-1 flex items-center justify-center gap-1 px-3 py-1.5 bg-slate-800 text-white rounded-lg text-xs font-medium hover:bg-slate-700 transition-colors"
                      >
                        {updatingId === detailInvoice.id ? <Loader2 className="w-3 h-3 animate-spin" /> : null}
                        Sauvegarder
                      </button>
                      <button onClick={() => setEditingNotes(null)} className="px-3 py-1.5 border border-slate-200 rounded-lg text-xs text-slate-500 hover:bg-slate-50">
                        Annuler
                      </button>
                    </div>
                  </div>
                ) : (
                  <div
                    onClick={() => setEditingNotes({ id: detailInvoice.id, notes: detailInvoice.collection_notes ?? '' })}
                    className="min-h-[60px] px-3 py-2 border border-dashed border-slate-200 rounded-lg text-sm text-slate-500 cursor-pointer hover:bg-slate-50 transition-colors"
                  >
                    {detailInvoice.collection_notes || <span className="italic text-slate-300">Cliquer pour ajouter des notes…</span>}
                  </div>
                )}
              </div>

              {/* Reminder history */}
              <div>
                <h3 className="text-sm font-semibold text-slate-700 mb-3 flex items-center gap-2">
                  <Bell className="w-4 h-4 text-slate-400" />
                  Historique des rappels ({invoiceReminders.length})
                </h3>
                {invoiceReminders.length === 0 ? (
                  <p className="text-sm text-slate-400 italic">Aucun rappel envoyé</p>
                ) : (
                  <div className="space-y-2">
                    {invoiceReminders.map(log => {
                      const ch = channelConfig[log.channel];
                      const ChIcon = ch.icon;
                      return (
                        <div key={log.id} className="bg-slate-50 rounded-lg px-3 py-2.5">
                          <div className="flex items-center justify-between mb-1">
                            <span className="flex items-center gap-1 text-xs font-medium text-slate-600">
                              <ChIcon className="w-3 h-3" />
                              {ch.label}
                            </span>
                            <span className="text-xs text-slate-400">{formatDate(log.sent_at)}</span>
                          </div>
                          {log.message && <p className="text-xs text-slate-500 line-clamp-2">{log.message}</p>}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            {/* Quick send reminder from detail */}
            <div className="px-6 py-4 border-t border-slate-100 sticky bottom-0 bg-white">
              <button
                onClick={() => {
                  setSelectedIds(new Set([detailInvoice.id]));
                  setDetailInvoice(null);
                  setShowBulkPanel(true);
                }}
                className="w-full flex items-center justify-center gap-2 px-4 py-2.5 bg-red-600 text-white rounded-lg text-sm font-semibold hover:bg-red-700 transition-colors"
              >
                <Send className="w-4 h-4" />
                Envoyer un rappel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
