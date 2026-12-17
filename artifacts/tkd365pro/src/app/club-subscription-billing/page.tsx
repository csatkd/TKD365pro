'use client';
import React, { useState, useEffect, useCallback, useMemo } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import {
  CreditCard, Plus, X, Save, CheckCircle2, Clock, AlertCircle, XCircle,
  Loader2, RefreshCw, FileText, Edit2, Trash2, ChevronDown, Users,
  CalendarDays, DollarSign, TrendingUp, Search, Filter
} from 'lucide-react';
import Icon from '@/components/ui/AppIcon';


// ─── Types ────────────────────────────────────────────────────────────────────

type BillingCycle = 'mensuel' | 'trimestriel' | 'semestriel' | 'annuel';
type InvoiceStatus = 'en_attente' | 'paye' | 'en_retard' | 'annule';
type ActiveView = 'plans' | 'invoices' | 'add_plan' | 'edit_plan' | 'add_invoice';

interface SubscriptionPlan {
  id: string;
  club_id: string | null;
  name: string;
  description: string | null;
  amount: number;
  billing_cycle: BillingCycle;
  is_active: boolean;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

interface SubscriptionInvoice {
  id: string;
  plan_id: string;
  member_id: string;
  club_id: string | null;
  invoice_number: string;
  amount: number;
  due_date: string;
  paid_at: string | null;
  payment_status: InvoiceStatus;
  notes: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  // joined
  member_name?: string;
  plan_name?: string;
}

interface ClubMember {
  id: string;
  full_name: string;
  email: string | null;
  belt_grade: string | null;
  member_status: string;
}

interface PlanFormData {
  name: string;
  description: string;
  amount: string;
  billing_cycle: BillingCycle;
  is_active: boolean;
}

interface InvoiceFormData {
  plan_id: string;
  member_id: string;
  invoice_number: string;
  amount: string;
  due_date: string;
  payment_status: InvoiceStatus;
  notes: string;
}

// ─── Config ───────────────────────────────────────────────────────────────────

const cycleConfig: Record<BillingCycle, { label: string; color: string; bg: string }> = {
  mensuel:      { label: 'Mensuel',      color: 'text-blue-700',   bg: 'bg-blue-100' },
  trimestriel:  { label: 'Trimestriel',  color: 'text-violet-700', bg: 'bg-violet-100' },
  semestriel:   { label: 'Semestriel',   color: 'text-teal-700',   bg: 'bg-teal-100' },
  annuel:       { label: 'Annuel',       color: 'text-amber-700',  bg: 'bg-amber-100' },
};

const statusConfig: Record<InvoiceStatus, { label: string; color: string; bg: string; icon: React.ElementType }> = {
  en_attente: { label: 'En attente', color: 'text-amber-700',  bg: 'bg-amber-100',  icon: Clock },
  paye:       { label: 'Payé',       color: 'text-green-700',  bg: 'bg-green-100',  icon: CheckCircle2 },
  en_retard:  { label: 'En retard',  color: 'text-red-700',    bg: 'bg-red-100',    icon: AlertCircle },
  annule:     { label: 'Annulé',     color: 'text-slate-600',  bg: 'bg-slate-100',  icon: XCircle },
};

const defaultPlanForm: PlanFormData = {
  name: '',
  description: '',
  amount: '',
  billing_cycle: 'mensuel',
  is_active: true,
};

const defaultInvoiceForm: InvoiceFormData = {
  plan_id: '',
  member_id: '',
  invoice_number: '',
  amount: '',
  due_date: new Date().toISOString().split('T')[0],
  payment_status: 'en_attente',
  notes: '',
};

const formatAmount = (n: number) =>
  new Intl.NumberFormat('fr-CI', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n) + ' FCFA';

const formatDate = (d: string) =>
  new Date(d).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' });

// ─── Component ────────────────────────────────────────────────────────────────

export default function ClubSubscriptionBillingPage() {
  const { user } = useAuth();
  const { toasts, addToast, removeToast } = useToast();
  const supabase = createClient();

  const [activeView, setActiveView] = useState<ActiveView>('plans');
  const [plans, setPlans] = useState<SubscriptionPlan[]>([]);
  const [invoices, setInvoices] = useState<SubscriptionInvoice[]>([]);
  const [members, setMembers] = useState<ClubMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [editingPlan, setEditingPlan] = useState<SubscriptionPlan | null>(null);
  const [planForm, setPlanForm] = useState<PlanFormData>(defaultPlanForm);
  const [invoiceForm, setInvoiceForm] = useState<InvoiceFormData>(defaultInvoiceForm);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterStatus, setFilterStatus] = useState<InvoiceStatus | 'all'>('all');
  const [filterPlan, setFilterPlan] = useState<string>('all');
  const [updatingInvoiceId, setUpdatingInvoiceId] = useState<string | null>(null);

  // ─── Data Fetching ─────────────────────────────────────────────────────────

  const fetchAll = useCallback(async () => {
    setLoading(true);
    try {
      const [plansRes, invoicesRes, membersRes] = await Promise.all([
        supabase.from('club_subscription_plans').select('*').order('created_at', { ascending: false }),
        supabase.from('club_subscription_invoices').select('*').order('due_date', { ascending: false }),
        supabase.from('club_members').select('id, full_name, email, belt_grade, member_status').eq('member_status', 'actif').order('full_name'),
      ]);

      if (plansRes.error) throw plansRes.error;
      if (invoicesRes.error) throw invoicesRes.error;
      if (membersRes.error) throw membersRes.error;

      const plansData = (plansRes.data as SubscriptionPlan[]) || [];
      const membersData = (membersRes.data as ClubMember[]) || [];
      const invoicesRaw = (invoicesRes.data as SubscriptionInvoice[]) || [];

      // Enrich invoices with member/plan names
      const planMap = new Map(plansData.map(p => [p.id, p.name]));
      const memberMap = new Map(membersData.map(m => [m.id, m.full_name]));
      const enriched = invoicesRaw.map(inv => ({
        ...inv,
        plan_name: planMap.get(inv.plan_id) ?? '—',
        member_name: memberMap.get(inv.member_id) ?? '—',
      }));

      setPlans(plansData);
      setInvoices(enriched);
      setMembers(membersData);
    } catch (err: unknown) {
      addToast(err instanceof Error ? err.message : 'Erreur de chargement', 'error');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchAll(); }, [fetchAll]);

  // ─── KPIs ──────────────────────────────────────────────────────────────────

  const kpis = useMemo(() => {
    const total = invoices.length;
    const paid = invoices.filter(i => i.payment_status === 'paye').length;
    const pending = invoices.filter(i => i.payment_status === 'en_attente').length;
    const overdue = invoices.filter(i => i.payment_status === 'en_retard').length;
    const totalRevenue = invoices.filter(i => i.payment_status === 'paye').reduce((s, i) => s + i.amount, 0);
    const pendingAmount = invoices.filter(i => i.payment_status !== 'paye' && i.payment_status !== 'annule').reduce((s, i) => s + i.amount, 0);
    return { total, paid, pending, overdue, totalRevenue, pendingAmount };
  }, [invoices]);

  // ─── Filtered Invoices ─────────────────────────────────────────────────────

  const filteredInvoices = useMemo(() => {
    return invoices.filter(inv => {
      const matchSearch = !searchQuery ||
        inv.member_name?.toLowerCase().includes(searchQuery.toLowerCase()) ||
        inv.invoice_number.toLowerCase().includes(searchQuery.toLowerCase()) ||
        inv.plan_name?.toLowerCase().includes(searchQuery.toLowerCase());
      const matchStatus = filterStatus === 'all' || inv.payment_status === filterStatus;
      const matchPlan = filterPlan === 'all' || inv.plan_id === filterPlan;
      return matchSearch && matchStatus && matchPlan;
    });
  }, [invoices, searchQuery, filterStatus, filterPlan]);

  // ─── Plan CRUD ─────────────────────────────────────────────────────────────

  const handleSavePlan = async () => {
    if (!planForm.name.trim() || !planForm.amount) {
      addToast('Nom et montant requis', 'error'); return;
    }
    setSaving(true);
    try {
      const payload = {
        name: planForm.name.trim(),
        description: planForm.description.trim() || null,
        amount: parseFloat(planForm.amount),
        billing_cycle: planForm.billing_cycle,
        is_active: planForm.is_active,
        created_by: user?.id ?? null,
      };
      if (editingPlan) {
        const { error } = await supabase.from('club_subscription_plans').update(payload).eq('id', editingPlan.id);
        if (error) throw error;
        addToast('Plan mis à jour', 'success');
      } else {
        const { error } = await supabase.from('club_subscription_plans').insert(payload);
        if (error) throw error;
        addToast('Plan créé avec succès', 'success');
      }
      setPlanForm(defaultPlanForm);
      setEditingPlan(null);
      setActiveView('plans');
      fetchAll();
    } catch (err: unknown) {
      addToast(err instanceof Error ? err.message : 'Erreur lors de la sauvegarde', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDeletePlan = async (id: string) => {
    if (!confirm('Supprimer ce plan ? Les factures associées seront également supprimées.')) return;
    try {
      const { error } = await supabase.from('club_subscription_plans').delete().eq('id', id);
      if (error) throw error;
      addToast('Plan supprimé', 'success');
      fetchAll();
    } catch (err: unknown) {
      addToast(err instanceof Error ? err.message : 'Erreur de suppression', 'error');
    }
  };

  const handleEditPlan = (plan: SubscriptionPlan) => {
    setEditingPlan(plan);
    setPlanForm({
      name: plan.name,
      description: plan.description ?? '',
      amount: plan.amount.toString(),
      billing_cycle: plan.billing_cycle,
      is_active: plan.is_active,
    });
    setActiveView('edit_plan');
  };

  // ─── Invoice CRUD ──────────────────────────────────────────────────────────

  const generateInvoiceNumber = () => {
    const now = new Date();
    return `INV-${now.getFullYear()}-${String(invoices.length + 1).padStart(3, '0')}`;
  };

  const handleSaveInvoice = async () => {
    if (!invoiceForm.plan_id || !invoiceForm.member_id || !invoiceForm.amount || !invoiceForm.due_date) {
      addToast('Plan, membre, montant et date d\'échéance requis', 'error'); return;
    }
    setSaving(true);
    try {
      const finalInvoiceNumber = invoiceForm.invoice_number || generateInvoiceNumber();
      const payload = {
        plan_id: invoiceForm.plan_id,
        member_id: invoiceForm.member_id,
        invoice_number: finalInvoiceNumber,
        amount: parseFloat(invoiceForm.amount),
        due_date: invoiceForm.due_date,
        payment_status: invoiceForm.payment_status,
        notes: invoiceForm.notes.trim() || null,
        paid_at: invoiceForm.payment_status === 'paye' ? new Date().toISOString() : null,
        created_by: user?.id ?? null,
      };
      const { error } = await supabase.from('club_subscription_invoices').insert(payload);
      if (error) throw error;

      // Send automated invoice email to the member
      const member = members.find(m => m.id === invoiceForm.member_id);
      const plan = plans.find(p => p.id === invoiceForm.plan_id);
      if (member?.email) {
        try {
          await fetch('/api/email/invoice-notification', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              memberName: member.full_name,
              memberEmail: member.email,
              invoiceNumber: finalInvoiceNumber,
              planName: plan?.name ?? '—',
              amount: parseFloat(invoiceForm.amount),
              dueDate: invoiceForm.due_date,
              billingCycle: plan?.billing_cycle,
              notes: invoiceForm.notes.trim() || undefined,
            }),
          });
        } catch {
          // Email failure is non-blocking — invoice was already created
        }
      }

      addToast('Facture créée et email envoyé au membre', 'success');
      setInvoiceForm(defaultInvoiceForm);
      setActiveView('invoices');
      fetchAll();
    } catch (err: unknown) {
      addToast(err instanceof Error ? err.message : 'Erreur lors de la création', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleUpdateInvoiceStatus = async (invoiceId: string, newStatus: InvoiceStatus) => {
    setUpdatingInvoiceId(invoiceId);
    try {
      const payload: Record<string, unknown> = { payment_status: newStatus };
      if (newStatus === 'paye') payload.paid_at = new Date().toISOString();
      else payload.paid_at = null;
      const { error } = await supabase.from('club_subscription_invoices').update(payload).eq('id', invoiceId);
      if (error) throw error;
      addToast('Statut mis à jour', 'success');
      fetchAll();
    } catch (err: unknown) {
      addToast(err instanceof Error ? err.message : 'Erreur de mise à jour', 'error');
    } finally {
      setUpdatingInvoiceId(null);
    }
  };

  const handleDeleteInvoice = async (id: string) => {
    if (!confirm('Supprimer cette facture ?')) return;
    try {
      const { error } = await supabase.from('club_subscription_invoices').delete().eq('id', id);
      if (error) throw error;
      addToast('Facture supprimée', 'success');
      fetchAll();
    } catch (err: unknown) {
      addToast(err instanceof Error ? err.message : 'Erreur de suppression', 'error');
    }
  };

  // ─── Render ────────────────────────────────────────────────────────────────

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">

        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-8">
          <div>
            <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
              <CreditCard className="w-7 h-7 text-blue-600" />
              Abonnements & Facturation Club
            </h1>
            <p className="text-slate-500 text-sm mt-1">
              Gérez les plans d'abonnement récurrents et le suivi des paiements membres
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={fetchAll}
              className="p-2 rounded-lg border border-slate-200 bg-white text-slate-500 hover:text-slate-700 hover:bg-slate-50 transition-colors"
              title="Actualiser"
            >
              <RefreshCw className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* KPI Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
          {[
            { label: 'Total Factures', value: kpis.total, icon: FileText, color: 'text-slate-700', bg: 'bg-slate-100' },
            { label: 'Payées', value: kpis.paid, icon: CheckCircle2, color: 'text-green-700', bg: 'bg-green-100' },
            { label: 'En attente', value: kpis.pending, icon: Clock, color: 'text-amber-700', bg: 'bg-amber-100' },
            { label: 'En retard', value: kpis.overdue, icon: AlertCircle, color: 'text-red-700', bg: 'bg-red-100' },
          ].map(({ label, value, icon: Icon, color, bg }) => (
            <div key={label} className="bg-white rounded-xl border border-slate-200 p-4 flex items-center gap-3">
              <div className={`w-10 h-10 rounded-lg ${bg} flex items-center justify-center flex-shrink-0`}>
                <Icon className={`w-5 h-5 ${color}`} />
              </div>
              <div>
                <p className="text-xs text-slate-500">{label}</p>
                <p className="text-xl font-bold text-slate-900">{value}</p>
              </div>
            </div>
          ))}
        </div>

        {/* Revenue Summary */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-8">
          <div className="bg-white rounded-xl border border-slate-200 p-5 flex items-center gap-4">
            <div className="w-12 h-12 rounded-xl bg-green-100 flex items-center justify-center flex-shrink-0">
              <TrendingUp className="w-6 h-6 text-green-600" />
            </div>
            <div>
              <p className="text-sm text-slate-500">Revenus encaissés</p>
              <p className="text-2xl font-bold text-green-700">{formatAmount(kpis.totalRevenue)}</p>
            </div>
          </div>
          <div className="bg-white rounded-xl border border-slate-200 p-5 flex items-center gap-4">
            <div className="w-12 h-12 rounded-xl bg-amber-100 flex items-center justify-center flex-shrink-0">
              <DollarSign className="w-6 h-6 text-amber-600" />
            </div>
            <div>
              <p className="text-sm text-slate-500">Montant en attente / retard</p>
              <p className="text-2xl font-bold text-amber-700">{formatAmount(kpis.pendingAmount)}</p>
            </div>
          </div>
        </div>

        {/* Tab Navigation */}
        {(activeView === 'plans' || activeView === 'invoices') && (
          <div className="flex gap-1 bg-white border border-slate-200 rounded-xl p-1 mb-6 w-fit">
            {(['plans', 'invoices'] as const).map(tab => (
              <button
                key={tab}
                onClick={() => setActiveView(tab)}
                className={`px-5 py-2 rounded-lg text-sm font-medium transition-colors ${
                  activeView === tab
                    ? 'bg-blue-600 text-white shadow-sm'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                }`}
              >
                {tab === 'plans' ? 'Plans d\'abonnement' : 'Factures & Paiements'}
              </button>
            ))}
          </div>
        )}

        {/* ── PLANS VIEW ── */}
        {activeView === 'plans' && (
          <div>
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-semibold text-slate-800">Plans d'abonnement récurrents</h2>
              <button
                onClick={() => { setPlanForm(defaultPlanForm); setEditingPlan(null); setActiveView('add_plan'); }}
                className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg text-sm font-medium hover:bg-blue-700 transition-colors"
              >
                <Plus className="w-4 h-4" /> Nouveau plan
              </button>
            </div>

            {loading ? (
              <div className="flex items-center justify-center py-16">
                <Loader2 className="w-8 h-8 text-blue-500 animate-spin" />
              </div>
            ) : plans.length === 0 ? (
              <div className="bg-white rounded-xl border border-slate-200 p-12 text-center">
                <CreditCard className="w-12 h-12 text-slate-300 mx-auto mb-3" />
                <p className="text-slate-500 font-medium">Aucun plan d'abonnement</p>
                <p className="text-slate-400 text-sm mt-1">Créez votre premier plan pour commencer</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {plans.map(plan => {
                  const cycle = cycleConfig[plan.billing_cycle];
                  return (
                    <div key={plan.id} className="bg-white rounded-xl border border-slate-200 p-5 hover:shadow-md transition-shadow">
                      <div className="flex items-start justify-between mb-3">
                        <div className="flex-1 min-w-0">
                          <h3 className="font-semibold text-slate-900 truncate">{plan.name}</h3>
                          {plan.description && (
                            <p className="text-xs text-slate-500 mt-0.5 line-clamp-2">{plan.description}</p>
                          )}
                        </div>
                        <span className={`ml-2 flex-shrink-0 text-xs font-medium px-2 py-0.5 rounded-full ${cycle.bg} ${cycle.color}`}>
                          {cycle.label}
                        </span>
                      </div>
                      <div className="flex items-center justify-between mt-4">
                        <div>
                          <p className="text-2xl font-bold text-slate-900">{formatAmount(plan.amount)}</p>
                          <p className="text-xs text-slate-400">/ {cycle.label.toLowerCase()}</p>
                        </div>
                        <div className="flex items-center gap-1">
                          <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${plan.is_active ? 'bg-green-100 text-green-700' : 'bg-slate-100 text-slate-500'}`}>
                            {plan.is_active ? 'Actif' : 'Inactif'}
                          </span>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 mt-4 pt-4 border-t border-slate-100">
                        <button
                          onClick={() => handleEditPlan(plan)}
                          className="flex-1 flex items-center justify-center gap-1.5 py-1.5 rounded-lg border border-slate-200 text-slate-600 text-xs font-medium hover:bg-slate-50 transition-colors"
                        >
                          <Edit2 className="w-3.5 h-3.5" /> Modifier
                        </button>
                        <button
                          onClick={() => { setInvoiceForm({ ...defaultInvoiceForm, plan_id: plan.id, amount: plan.amount.toString() }); setActiveView('add_invoice'); }}
                          className="flex-1 flex items-center justify-center gap-1.5 py-1.5 rounded-lg bg-blue-50 text-blue-700 text-xs font-medium hover:bg-blue-100 transition-colors"
                        >
                          <FileText className="w-3.5 h-3.5" /> Facturer
                        </button>
                        <button
                          onClick={() => handleDeletePlan(plan.id)}
                          className="p-1.5 rounded-lg border border-slate-200 text-red-400 hover:bg-red-50 hover:text-red-600 transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* ── INVOICES VIEW ── */}
        {activeView === 'invoices' && (
          <div>
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-4">
              <h2 className="text-lg font-semibold text-slate-800">Factures & Suivi des paiements</h2>
              <button
                onClick={() => { setInvoiceForm(defaultInvoiceForm); setActiveView('add_invoice'); }}
                className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg text-sm font-medium hover:bg-blue-700 transition-colors"
              >
                <Plus className="w-4 h-4" /> Nouvelle facture
              </button>
            </div>

            {/* Filters */}
            <div className="flex flex-col sm:flex-row gap-3 mb-4">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                <input
                  type="text"
                  placeholder="Rechercher membre, numéro, plan…"
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                  className="w-full pl-9 pr-3 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div className="relative">
                <Filter className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                <select
                  value={filterStatus}
                  onChange={e => setFilterStatus(e.target.value as InvoiceStatus | 'all')}
                  className="pl-9 pr-8 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 appearance-none"
                >
                  <option value="all">Tous les statuts</option>
                  {(Object.keys(statusConfig) as InvoiceStatus[]).map(s => (
                    <option key={s} value={s}>{statusConfig[s].label}</option>
                  ))}
                </select>
                <ChevronDown className="absolute right-2 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
              </div>
              <div className="relative">
                <select
                  value={filterPlan}
                  onChange={e => setFilterPlan(e.target.value)}
                  className="pl-3 pr-8 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 appearance-none"
                >
                  <option value="all">Tous les plans</option>
                  {plans.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
                <ChevronDown className="absolute right-2 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
              </div>
            </div>

            {loading ? (
              <div className="flex items-center justify-center py-16">
                <Loader2 className="w-8 h-8 text-blue-500 animate-spin" />
              </div>
            ) : filteredInvoices.length === 0 ? (
              <div className="bg-white rounded-xl border border-slate-200 p-12 text-center">
                <FileText className="w-12 h-12 text-slate-300 mx-auto mb-3" />
                <p className="text-slate-500 font-medium">Aucune facture trouvée</p>
              </div>
            ) : (
              <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-slate-100 bg-slate-50">
                        <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">N° Facture</th>
                        <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Membre</th>
                        <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Plan</th>
                        <th className="text-right px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Montant</th>
                        <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Échéance</th>
                        <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Statut</th>
                        <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredInvoices.map(inv => {
                        const sc = statusConfig[inv.payment_status];
                        const StatusIcon = sc.icon;
                        const isUpdating = updatingInvoiceId === inv.id;
                        return (
                          <tr key={inv.id} className="hover:bg-slate-50 transition-colors">
                            <td className="px-4 py-3 font-mono text-xs text-slate-600">{inv.invoice_number}</td>
                            <td className="px-4 py-3">
                              <div className="flex items-center gap-2">
                                <div className="w-7 h-7 rounded-full bg-blue-100 flex items-center justify-center flex-shrink-0">
                                  <span className="text-xs font-bold text-blue-700">
                                    {(inv.member_name ?? '?')[0].toUpperCase()}
                                  </span>
                                </div>
                                <span className="font-medium text-slate-800">{inv.member_name}</span>
                              </div>
                            </td>
                            <td className="px-4 py-3 text-slate-600 max-w-[160px] truncate">{inv.plan_name}</td>
                            <td className="px-4 py-3 text-right font-semibold text-slate-900">{formatAmount(inv.amount)}</td>
                            <td className="px-4 py-3">
                              <div className="flex items-center gap-1.5 text-slate-600">
                                <CalendarDays className="w-3.5 h-3.5 text-slate-400" />
                                {formatDate(inv.due_date)}
                              </div>
                            </td>
                            <td className="px-4 py-3">
                              <div className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium ${sc.bg} ${sc.color}`}>
                                <StatusIcon className="w-3.5 h-3.5" />
                                {sc.label}
                              </div>
                            </td>
                            <td className="px-4 py-3">
                              <div className="flex items-center gap-1">
                                {isUpdating ? (
                                  <Loader2 className="w-4 h-4 text-blue-500 animate-spin" />
                                ) : (
                                  <div className="relative group">
                                    <select
                                      value={inv.payment_status}
                                      onChange={e => handleUpdateInvoiceStatus(inv.id, e.target.value as InvoiceStatus)}
                                      className="text-xs border border-slate-200 rounded-lg px-2 py-1 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer"
                                    >
                                      {(Object.keys(statusConfig) as InvoiceStatus[]).map(s => (
                                        <option key={s} value={s}>{statusConfig[s].label}</option>
                                      ))}
                                    </select>
                                  </div>
                                )}
                                <button
                                  onClick={() => handleDeleteInvoice(inv.id)}
                                  className="p-1 rounded text-red-400 hover:bg-red-50 hover:text-red-600 transition-colors"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ── ADD / EDIT PLAN FORM ── */}
        {(activeView === 'add_plan' || activeView === 'edit_plan') && (
          <div className="max-w-xl">
            <div className="flex items-center gap-3 mb-6">
              <button
                onClick={() => { setActiveView('plans'); setEditingPlan(null); setPlanForm(defaultPlanForm); }}
                className="p-2 rounded-lg border border-slate-200 bg-white text-slate-500 hover:bg-slate-50 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
              <h2 className="text-lg font-semibold text-slate-800">
                {activeView === 'edit_plan' ? 'Modifier le plan' : 'Nouveau plan d\'abonnement'}
              </h2>
            </div>

            <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-5">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">Nom du plan <span className="text-red-500">*</span></label>
                <input
                  type="text"
                  value={planForm.name}
                  onChange={e => setPlanForm(f => ({ ...f, name: e.target.value }))}
                  placeholder="Ex: Cotisation Mensuelle Standard"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">Description</label>
                <textarea
                  value={planForm.description}
                  onChange={e => setPlanForm(f => ({ ...f, description: e.target.value }))}
                  rows={2}
                  placeholder="Description optionnelle du plan…"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none"
                />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1.5">Montant (FCFA) <span className="text-red-500">*</span></label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={planForm.amount}
                    onChange={e => setPlanForm(f => ({ ...f, amount: e.target.value }))}
                    placeholder="0.00"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1.5">Cycle de facturation</label>
                  <div className="relative">
                    <select
                      value={planForm.billing_cycle}
                      onChange={e => setPlanForm(f => ({ ...f, billing_cycle: e.target.value as BillingCycle }))}
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 appearance-none"
                    >
                      {(Object.keys(cycleConfig) as BillingCycle[]).map(c => (
                        <option key={c} value={c}>{cycleConfig[c].label}</option>
                      ))}
                    </select>
                    <ChevronDown className="absolute right-2 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-3">
                <input
                  type="checkbox"
                  id="is_active"
                  checked={planForm.is_active}
                  onChange={e => setPlanForm(f => ({ ...f, is_active: e.target.checked }))}
                  className="w-4 h-4 text-blue-600 rounded border-slate-300 focus:ring-blue-500"
                />
                <label htmlFor="is_active" className="text-sm font-medium text-slate-700">Plan actif</label>
              </div>
              <div className="flex gap-3 pt-2">
                <button
                  onClick={() => { setActiveView('plans'); setEditingPlan(null); setPlanForm(defaultPlanForm); }}
                  className="flex-1 py-2.5 border border-slate-200 rounded-lg text-sm font-medium text-slate-600 hover:bg-slate-50 transition-colors"
                >
                  Annuler
                </button>
                <button
                  onClick={handleSavePlan}
                  disabled={saving}
                  className="flex-1 flex items-center justify-center gap-2 py-2.5 bg-blue-600 text-white rounded-lg text-sm font-medium hover:bg-blue-700 disabled:opacity-50 transition-colors"
                >
                  {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                  {activeView === 'edit_plan' ? 'Mettre à jour' : 'Créer le plan'}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ── ADD INVOICE FORM ── */}
        {activeView === 'add_invoice' && (
          <div className="max-w-xl">
            <div className="flex items-center gap-3 mb-6">
              <button
                onClick={() => { setActiveView('invoices'); setInvoiceForm(defaultInvoiceForm); }}
                className="p-2 rounded-lg border border-slate-200 bg-white text-slate-500 hover:bg-slate-50 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
              <h2 className="text-lg font-semibold text-slate-800">Nouvelle facture d'abonnement</h2>
            </div>

            <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-5">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">Plan d'abonnement <span className="text-red-500">*</span></label>
                <div className="relative">
                  <select
                    value={invoiceForm.plan_id}
                    onChange={e => {
                      const plan = plans.find(p => p.id === e.target.value);
                      setInvoiceForm(f => ({ ...f, plan_id: e.target.value, amount: plan ? plan.amount.toString() : f.amount }));
                    }}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 appearance-none"
                  >
                    <option value="">Sélectionner un plan…</option>
                    {plans.filter(p => p.is_active).map(p => (
                      <option key={p.id} value={p.id}>{p.name} — {formatAmount(p.amount)}/{cycleConfig[p.billing_cycle].label.toLowerCase()}</option>
                    ))}
                  </select>
                  <ChevronDown className="absolute right-2 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
                </div>
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">
                  <Users className="w-3.5 h-3.5 inline mr-1" />
                  Membre <span className="text-red-500">*</span>
                </label>
                <div className="relative">
                  <select
                    value={invoiceForm.member_id}
                    onChange={e => setInvoiceForm(f => ({ ...f, member_id: e.target.value }))}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 appearance-none"
                  >
                    <option value="">Sélectionner un membre…</option>
                    {members.map(m => (
                      <option key={m.id} value={m.id}>{m.full_name}{m.belt_grade ? ` — ${m.belt_grade}` : ''}</option>
                    ))}
                  </select>
                  <ChevronDown className="absolute right-2 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1.5">N° Facture</label>
                  <input
                    type="text"
                    value={invoiceForm.invoice_number}
                    onChange={e => setInvoiceForm(f => ({ ...f, invoice_number: e.target.value }))}
                    placeholder="Auto-généré si vide"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1.5">Montant (FCFA) <span className="text-red-500">*</span></label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={invoiceForm.amount}
                    onChange={e => setInvoiceForm(f => ({ ...f, amount: e.target.value }))}
                    placeholder="0.00"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1.5">Date d'échéance <span className="text-red-500">*</span></label>
                  <input
                    type="date"
                    value={invoiceForm.due_date}
                    onChange={e => setInvoiceForm(f => ({ ...f, due_date: e.target.value }))}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1.5">Statut initial</label>
                  <div className="relative">
                    <select
                      value={invoiceForm.payment_status}
                      onChange={e => setInvoiceForm(f => ({ ...f, payment_status: e.target.value as InvoiceStatus }))}
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 appearance-none"
                    >
                      {(Object.keys(statusConfig) as InvoiceStatus[]).map(s => (
                        <option key={s} value={s}>{statusConfig[s].label}</option>
                      ))}
                    </select>
                    <ChevronDown className="absolute right-2 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
                  </div>
                </div>
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">Notes</label>
                <textarea
                  value={invoiceForm.notes}
                  onChange={e => setInvoiceForm(f => ({ ...f, notes: e.target.value }))}
                  rows={2}
                  placeholder="Notes optionnelles…"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none"
                />
              </div>
              <div className="flex gap-3 pt-2">
                <button
                  onClick={() => { setActiveView('invoices'); setInvoiceForm(defaultInvoiceForm); }}
                  className="flex-1 py-2.5 border border-slate-200 rounded-lg text-sm font-medium text-slate-600 hover:bg-slate-50 transition-colors"
                >
                  Annuler
                </button>
                <button
                  onClick={handleSaveInvoice}
                  disabled={saving}
                  className="flex-1 flex items-center justify-center gap-2 py-2.5 bg-blue-600 text-white rounded-lg text-sm font-medium hover:bg-blue-700 disabled:opacity-50 transition-colors"
                >
                  {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                  Créer la facture
                </button>
              </div>
            </div>
          </div>
        )}

      </div>
    </div>
  );
}
