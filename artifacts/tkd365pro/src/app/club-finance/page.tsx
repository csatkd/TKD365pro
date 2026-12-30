'use client';
import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { formatCurrencyXOF } from '@/lib/countryProfile';
import { useUnsavedWork } from '@/lib/unsavedWorkRegistry';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useAuth, type FederationRole } from '@/contexts/AuthContext';
import { useClubGuard } from '@/hooks/useClubGuard';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { Wallet, PiggyBank, Plus, X, Save, ChevronDown, CheckCircle2, Clock, XCircle, Loader2, RefreshCw, ArrowUpRight, ArrowDownRight, DollarSign, Users, Filter, Pencil, Trash2 } from 'lucide-react';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend } from 'recharts';

// ─── Types ────────────────────────────────────────────────────────────────────

type TransactionType = 'cotisation' | 'budget_alloue' | 'revenu' | 'depense' | 'remboursement' | 'subvention';
type TransactionStatus = 'confirme' | 'en_attente' | 'annule';
type BudgetCategory = 'cotisations' | 'competitions' | 'formations' | 'equipements' | 'location' | 'administratif' | 'autre';

interface ClubTransaction {
  id: string;
  club_id: string | null;
  year: number;
  month: number;
  transaction_date: string;
  type: TransactionType;
  category: BudgetCategory;
  label: string;
  amount: number;
  status: TransactionStatus;
  member_id: string | null;
  reference: string | null;
  notes: string | null;
  created_at: string;
  reversal_of: string | null;
}

interface ClubBudget {
  id: string;
  club_id: string | null;
  year: number;
  month: number;
  category: BudgetCategory;
  label: string;
  allocated_amount: number;
  notes: string | null;
  created_at: string;
}

interface MonthlyBreakdown {
  month: number;
  label: string;
  revenus: number;
  depenses: number;
  cotisations: number;
  solde: number;
}

interface TransactionFormData {
  transaction_date: string;
  type: TransactionType;
  category: BudgetCategory;
  label: string;
  amount: string;
  status: TransactionStatus;
  reference: string;
  notes: string;
}

interface BudgetFormData {
  month: number;
  category: BudgetCategory;
  label: string;
  allocated_amount: string;
  notes: string;
}

// ─── Constants ────────────────────────────────────────────────────────────────

const CLUB_FINANCE_ROLES: FederationRole[] = ['club', 'federation', 'ligue'];

const MONTHS_FR = [
  'Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin',
  'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre'
];

const INCOME_TYPES: TransactionType[] = ['cotisation', 'revenu', 'subvention', 'budget_alloue'];
const EXPENSE_TYPES: TransactionType[] = ['depense', 'remboursement'];

const typeConfig: Record<TransactionType, { label: string; color: string; bg: string; isIncome: boolean }> = {
  cotisation:    { label: 'Cotisation',    color: 'text-blue-700',   bg: 'bg-blue-100',   isIncome: true },
  budget_alloue: { label: 'Budget alloué', color: 'text-violet-700', bg: 'bg-violet-100', isIncome: true },
  revenu:        { label: 'Revenu',        color: 'text-green-700',  bg: 'bg-green-100',  isIncome: true },
  depense:       { label: 'Dépense',       color: 'text-red-700',    bg: 'bg-red-100',    isIncome: false },
  remboursement: { label: 'Remboursement', color: 'text-orange-700', bg: 'bg-orange-100', isIncome: false },
  subvention:    { label: 'Subvention',    color: 'text-teal-700',   bg: 'bg-teal-100',   isIncome: true },
};

const statusConfig: Record<TransactionStatus, { label: string; color: string; bg: string; icon: React.ElementType }> = {
  confirme:   { label: 'Confirmé',   color: 'text-green-700', bg: 'bg-green-100', icon: CheckCircle2 },
  en_attente: { label: 'En attente', color: 'text-amber-700', bg: 'bg-amber-100', icon: Clock },
  annule:     { label: 'Annulé',     color: 'text-slate-600', bg: 'bg-slate-100', icon: XCircle },
};

const categoryLabels: Record<BudgetCategory, string> = {
  cotisations:  'Cotisations',
  competitions: 'Activités sportives du club',
  formations:   'Formation interne du club',
  equipements:  'Équipements',
  location:     'Location',
  administratif:'Administratif',
  autre:        'Autre',
};

const defaultForm: TransactionFormData = {
  transaction_date: new Date().toISOString().split('T')[0],
  type: 'cotisation',
  category: 'cotisations',
  label: '',
  amount: '',
  status: 'confirme',
  reference: '',
  notes: '',
};

const defaultBudgetForm = (): BudgetFormData => ({
  month: new Date().getMonth() + 1,
  category: 'administratif',
  label: '',
  allocated_amount: '',
  notes: '',
});

const formatAmount = formatCurrencyXOF;

// ─── Component ────────────────────────────────────────────────────────────────

export default function ClubFinancePage() {
  const { user, profile } = useAuth();
  const { isAuthorized, isLoading: accessLoading } = useClubGuard(CLUB_FINANCE_ROLES);
  const { toasts, addToast, removeToast } = useToast();
  const supabase = createClient();

  const currentYear = new Date().getFullYear();
  const currentMonth = new Date().getMonth() + 1;

  const [selectedYear, setSelectedYear] = useState(currentYear);
  const [selectedMonth, setSelectedMonth] = useState<number | null>(null);
  type ClubScope = { club_id: string; club_name: string; can_write: boolean };
  type FinanceSnapshot = { key: string; transactions: ClubTransaction[]; budgets: ClubBudget[]; closed: number[] };
  const [online, setOnline] = useState(() => navigator.onLine);
  const [scope, setScope] = useState<{ key: string; clubs: ClubScope[]; selected: string } | null>(null);
  const [snapshot, setSnapshot] = useState<FinanceSnapshot | null>(null);
  const scopeKey = isAuthorized && online && user?.id && profile?.isActive && !profile.isIndependentOrganizer && CLUB_FINANCE_ROLES.includes(profile.role)
    ? JSON.stringify([user.id, profile.role, profile.clubId, profile.ligueId]) : '';
  const currentScope = scope?.key === scopeKey ? scope : null;
  const clubId = currentScope?.selected || '';
  const canWrite = !!clubId && profile?.role === 'club' && online && currentScope?.clubs.some(c => c.club_id === clubId && c.can_write) === true;
  const dataKey = scopeKey && clubId ? JSON.stringify([scopeKey, clubId, selectedYear]) : '';
  const activeKey = useRef('');
  activeKey.current = dataKey;
  const readSerial = useRef(0);
  const scopeSerial = useRef(0);
  const mutationLock = useRef(false);
  const transactionId = useRef('');
  const unresolvedBooking = useRef<{ actor: string; club: string; id: string } | null>(null);
  const budgetId = useRef('');
  const transactions = snapshot?.key === dataKey ? snapshot.transactions : [];
  const budgets = snapshot?.key === dataKey ? snapshot.budgets : [];
  const closed = snapshot?.key === dataKey ? snapshot.closed : [];
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [formData, setFormData] = useState<TransactionFormData>(defaultForm);
  const [saving, setSaving] = useState(false);
  const [showBudgetForm, setShowBudgetForm] = useState(false);
  const [budgetFormTarget, setBudgetFormTarget] = useState<ClubBudget | null>(null);
  const [budgetForm, setBudgetForm] = useState<BudgetFormData>(defaultBudgetForm);
  const [savingBudget, setSavingBudget] = useState(false);
  const [formError, setFormError] = useState('');
  const [budgetError, setBudgetError] = useState('');
  useUnsavedWork('club-finance-operation', 'Écriture financière non confirmée', !!user?.id && (showForm || showBudgetForm || saving || savingBudget || unresolvedBooking.current?.actor === user.id));
  const [filterType, setFilterType] = useState<TransactionType | 'all'>('all');
  const [activeTab, setActiveTab] = useState<'overview' | 'transactions' | 'budgets'>('overview');

  // ─── Data Fetching ─────────────────────────────────────────────────────────

  useEffect(() => {
    if (unresolvedBooking.current && unresolvedBooking.current.actor !== user?.id) unresolvedBooking.current = null;
  }, [user?.id]);
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => { window.removeEventListener('online', update); window.removeEventListener('offline', update); };
  }, []);
  useEffect(() => {
    const request = ++scopeSerial.current;
    setScope(null);
    setSnapshot(null);
    if (!scopeKey) { setLoading(false); return; }
    setLoading(true);
    void (async () => {
      try {
        const { data, error } = await supabase.rpc('g45_finance_clubs');
        if (request !== scopeSerial.current) return;
        if (error || !Array.isArray(data)) throw Error('Périmètre financier indisponible.');
        const clubs = data.filter((c: ClubScope) => typeof c.club_id === 'string' && typeof c.club_name === 'string' && typeof c.can_write === 'boolean');
        const allowed = profile?.role === 'club' ? clubs.filter((c: ClubScope) => c.club_id === profile.clubId) : clubs;
        setScope({ key: scopeKey, clubs: allowed, selected: allowed.length === 1 ? allowed[0].club_id : '' });
      } catch {
        if (request === scopeSerial.current) addToast('Périmètre financier indisponible.', 'error');
      } finally { if (request === scopeSerial.current) setLoading(false); }
    })();
    return () => { scopeSerial.current++; };
  }, [scopeKey]);

  const fetchData = useCallback(async () => {
    if (!dataKey || !clubId || !navigator.onLine || activeKey.current !== dataKey) return;
    const request = ++readSerial.current;
    setLoading(true);
    setSnapshot(null);
    try {
      const [txRes, budgetRes, periodRes] = await Promise.all([
        supabase.from('club_transactions').select('*').eq('club_id', clubId).eq('year', selectedYear).order('transaction_date', { ascending: false }),
        supabase.from('club_budgets').select('*').eq('club_id', clubId).eq('year', selectedYear).is('archived_at', null).order('month', { ascending: true }),
        supabase.rpc('g45_finance_periods', { p_club: clubId, p_year: selectedYear }),
      ]);
      if (request !== readSerial.current || activeKey.current !== dataKey) return;
      if (txRes.error || budgetRes.error || periodRes.error) throw Error('Registre financier indisponible.');
      const tx = (txRes.data as ClubTransaction[]) || [];
      const bg = (budgetRes.data as ClubBudget[]) || [];
      if (tx.some(t => t.club_id !== clubId) || bg.some(b => b.club_id !== clubId)) throw Error('Périmètre financier incohérent.');
      const unresolved = unresolvedBooking.current;
      if (unresolved && unresolved.actor === user.id && unresolved.club === clubId && tx.some(t => t.id === unresolved.id)) unresolvedBooking.current = null;
      setSnapshot({ key: dataKey, transactions: tx, budgets: bg, closed: (periodRes.data ?? []).map((p: { month: number }) => p.month) });
    } catch {
      if (request === readSerial.current && activeKey.current === dataKey) addToast('Registre financier indisponible.', 'error');
    } finally {
      if (request === readSerial.current && activeKey.current === dataKey) setLoading(false);
    }
  }, [dataKey, clubId, selectedYear]);
  useEffect(() => {
    setSnapshot(null); setShowForm(false); setShowBudgetForm(false); setBudgetFormTarget(null);
    setSelectedMonth(null);
    if (dataKey) void fetchData();
    return () => { readSerial.current++; };
  }, [dataKey, fetchData]);

  const mutationReady = () => canWrite && navigator.onLine && !!dataKey && activeKey.current === dataKey && snapshot?.key === dataKey && !mutationLock.current;

  // ─── Computed Values ───────────────────────────────────────────────────────

  const filteredTransactions = useMemo(() => {
    let list = transactions;
    if (selectedMonth) list = list.filter(t => t.month === selectedMonth);
    if (filterType !== 'all') list = list.filter(t => t.type === filterType);
    return list;
  }, [transactions, selectedMonth, filterType]);

  const summary = useMemo(() => {
    const confirmed = transactions.filter(t => t.status === 'confirme');
    const totalRevenu = confirmed.filter(t => INCOME_TYPES.includes(t.type)).reduce((s, t) => s + t.amount, 0);
    const totalDepense = confirmed.filter(t => EXPENSE_TYPES.includes(t.type)).reduce((s, t) => s + t.amount, 0);
    const totalCotisations = confirmed.filter(t => t.type === 'cotisation').reduce((s, t) => s + t.amount, 0);
    const solde = totalRevenu - totalDepense;
    const pending = transactions.filter(t => t.status === 'en_attente').reduce((s, t) => s + t.amount, 0);
    return { totalRevenu, totalDepense, totalCotisations, solde, pending };
  }, [transactions]);

  const monthlyBreakdown = useMemo((): MonthlyBreakdown[] => {
    return MONTHS_FR.map((label, idx) => {
      const m = idx + 1;
      const monthTx = transactions.filter(t => t.month === m && t.status === 'confirme');
      const revenus = monthTx.filter(t => INCOME_TYPES.includes(t.type)).reduce((s, t) => s + t.amount, 0);
      const depenses = monthTx.filter(t => EXPENSE_TYPES.includes(t.type)).reduce((s, t) => s + t.amount, 0);
      const cotisations = monthTx.filter(t => t.type === 'cotisation').reduce((s, t) => s + t.amount, 0);
      return { month: m, label: label.slice(0, 3), revenus, depenses, cotisations, solde: revenus - depenses };
    });
  }, [transactions]);

  const categoryBreakdown = useMemo(() => {
    const cats: Record<BudgetCategory, { revenus: number; depenses: number }> = {
      cotisations: { revenus: 0, depenses: 0 }, competitions: { revenus: 0, depenses: 0 },
      formations: { revenus: 0, depenses: 0 }, equipements: { revenus: 0, depenses: 0 },
      location: { revenus: 0, depenses: 0 }, administratif: { revenus: 0, depenses: 0 }, autre: { revenus: 0, depenses: 0 },
    };
    transactions.filter(t => t.status === 'confirme').forEach(t => {
      if (INCOME_TYPES.includes(t.type)) cats[t.category].revenus += t.amount;
      else cats[t.category].depenses += t.amount;
    });
    return Object.entries(cats)
      .map(([cat, vals]) => ({ cat: cat as BudgetCategory, label: categoryLabels[cat as BudgetCategory], ...vals }))
      .filter(c => c.revenus !== 0 || c.depenses !== 0);
  }, [transactions]);

  // ─── Handlers ──────────────────────────────────────────────────────────────

  const handleSave = async () => {
    if (!mutationReady()) return;
    setFormError('');
    const amt = Number(formData.amount);
    if (!formData.label.trim() || !Number.isSafeInteger(amt) || amt <= 0 || amt > 9999999999) {
      setFormError('Libellé et montant entier positif en FCFA requis.'); return;
    }
    if (!transactionId.current) transactionId.current = crypto.randomUUID();
    const id = transactionId.current;
    unresolvedBooking.current = { actor: user.id, club: clubId, id };
    mutationLock.current = true; setSaving(true);
    try {
      const { data, error } = await supabase.rpc('g45_finance_book', {
        p_id: id, p_club: clubId, p_date: formData.transaction_date, p_type: formData.type,
        p_category: formData.category, p_label: formData.label.trim(), p_amount: amt, p_status: formData.status,
        p_reference: formData.reference.trim() || null, p_notes: formData.notes.trim() || null, p_member: null,
      });
      if (error || data !== id) throw Error('Écriture non confirmée. Réessayez la même opération.');
      if (unresolvedBooking.current?.id === id) unresolvedBooking.current = null;
      if (activeKey.current !== dataKey) return;
      addToast('Transaction enregistrée', 'success'); setShowForm(false); setFormData(defaultForm);
      transactionId.current = ''; await fetchData();
    } catch { if (activeKey.current === dataKey) setFormError('Écriture non confirmée. Réessayez la même opération.'); }
    finally { mutationLock.current = false; setSaving(false); }
  };

  const handleDelete = async (tx: ClubTransaction) => {
    if (!mutationReady() || tx.club_id !== clubId || tx.reversal_of || tx.status === 'annule') return;
    const reason = window.prompt('Motif de l’annulation ou de la contre-écriture (historique conservé) :')?.trim();
    if (!reason || reason.length < 3 || reason.length > 500) return;
    mutationLock.current = true; setSaving(true);
    try {
      const { data, error } = await supabase.rpc('g45_finance_reverse', { p_club: clubId, p_id: tx.id, p_reason: reason });
      if (error || typeof data !== 'string') throw Error('Rectification refusée.');
      if (activeKey.current === dataKey) { addToast('Rectification enregistrée.', 'success'); await fetchData(); }
    } catch { if (activeKey.current === dataKey) addToast('Rectification refusée ou non confirmée.', 'error'); }
    finally { mutationLock.current = false; setSaving(false); }
  };

  const openBudgetForm = (budget?: ClubBudget) => {
    if (!mutationReady() || (budget && budget.club_id !== clubId)) return;
    budgetId.current = budget?.id ?? crypto.randomUUID();
    setBudgetError('');
    setBudgetFormTarget(budget ?? null);
    setShowBudgetForm(true);
    setBudgetForm(budget ? {
      month: budget.month,
      category: budget.category,
      label: budget.label,
      allocated_amount: String(Math.round(budget.allocated_amount)),
      notes: budget.notes ?? '',
    } : defaultBudgetForm());
  };

  const handleSaveBudget = async () => {
    if (!mutationReady() || (budgetFormTarget && budgetFormTarget.club_id !== clubId)) return;
    setBudgetError('');
    const amount = Number(budgetForm.allocated_amount);
    if (!budgetForm.label.trim()) {
      setBudgetError('Le libellé du budget est requis.');
      return;
    }
    if (!Number.isSafeInteger(amount) || amount <= 0 || amount > 9999999999) {
      setBudgetError('Le budget doit être un montant entier en FCFA, supérieur à zéro.');
      return;
    }

    mutationLock.current = true; setSavingBudget(true);
    try {
      const payload = {
        year: selectedYear,
        month: budgetForm.month,
        category: budgetForm.category,
        label: budgetForm.label.trim(),
        allocated_amount: amount,
        notes: budgetForm.notes.trim() || null,
      };
      const result = budgetFormTarget
        ? await supabase.from('club_budgets').update(payload).eq('id', budgetFormTarget.id).eq('club_id', clubId).select('id').maybeSingle()
        : await supabase.from('club_budgets').insert({ ...payload, id: budgetId.current, club_id: clubId, created_by: user.id }).select('id').maybeSingle();
      if (result.error || result.data?.id !== budgetId.current) throw Error('Budget non confirmé.');
      if (activeKey.current !== dataKey) return;
      addToast(budgetFormTarget ? 'Budget mis à jour.' : 'Budget créé.', 'success');
      setBudgetFormTarget(null);
      setShowBudgetForm(false);
      await fetchData();
    } catch (err: unknown) {
      if (activeKey.current === dataKey) setBudgetError(err instanceof Error ? err.message : 'Impossible d’enregistrer le budget.');
    } finally {
      mutationLock.current = false; setSavingBudget(false);
    }
  };

  const handleDeleteBudget = async (budget: ClubBudget) => {
    if (!mutationReady() || budget.club_id !== clubId) return;
    const reason = window.prompt(`Motif d’archivage du budget « ${budget.label} » :`)?.trim();
    if (!reason || reason.length < 3 || reason.length > 500) return;
    mutationLock.current = true; setSavingBudget(true);
    try {
      const { data, error } = await supabase.rpc('g45_finance_archive_budget', { p_club: clubId, p_id: budget.id, p_reason: reason });
      if (error || data !== budget.id) throw Error('Archivage non confirmé.');
      if (activeKey.current === dataKey) { addToast('Budget archivé.', 'success'); await fetchData(); }
    } catch { if (activeKey.current === dataKey) addToast('Archivage refusé ou non confirmé.', 'error'); }
    finally { mutationLock.current = false; setSavingBudget(false); }
  };

  const handleClose = async () => {
    if (!mutationReady() || !selectedMonth || closed.includes(selectedMonth)) return;
    if (!window.confirm(`Clôturer définitivement ${MONTHS_FR[selectedMonth - 1]} ${selectedYear} ?`)) return;
    mutationLock.current = true; setSaving(true);
    try {
      const { data, error } = await supabase.rpc('g45_finance_close', { p_club: clubId, p_year: selectedYear, p_month: selectedMonth });
      if (error || data !== true) throw Error('Clôture refusée.');
      if (activeKey.current === dataKey) { addToast('Période clôturée.', 'success'); await fetchData(); }
    } catch { if (activeKey.current === dataKey) addToast('Clôture refusée ou non confirmée.', 'error'); }
    finally { mutationLock.current = false; setSaving(false); }
  };

  if (accessLoading || !isAuthorized) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-blue-600" aria-label="Vérification des accès" />
      </div>
    );
  }

  // ─── Render ────────────────────────────────────────────────────────────────

  return (
    <div className="min-h-screen bg-slate-50" style={{ fontFamily: 'DM Sans, sans-serif' }}>
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <div className="max-w-7xl mx-auto px-4 py-8">

        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-8">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">Comptabilité autonome du club</h1>
            <p className="text-slate-500 text-sm mt-1">Registre interne · Cotisations · Recettes · Dépenses · Budgets</p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            {currentScope && currentScope.clubs.length > 1 && <select aria-label="Club du registre" value={clubId} disabled={saving || savingBudget}
              onChange={e => setScope({ ...currentScope, selected: e.target.value })}
              className="max-w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-sm">
              <option value="">Sélectionner un club</option>
              {currentScope.clubs.map(c => <option key={c.club_id} value={c.club_id}>{c.club_name}</option>)}
            </select>}
            {/* Year selector */}
            <div className="relative">
              <select
                value={selectedYear}
                disabled={saving || savingBudget}
                aria-label="Année du registre"
                onChange={e => setSelectedYear(Number(e.target.value))}
                className="appearance-none bg-white border border-slate-200 rounded-xl px-4 py-2 pr-8 text-sm font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                {[currentYear - 1, currentYear, currentYear + 1].map(y => (
                  <option key={y} value={y}>{y}</option>
                ))}
              </select>
              <ChevronDown className="absolute right-2 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
            </div>
            <button
              disabled={!canWrite || !snapshot || saving || savingBudget}
              onClick={() => {
                if (!mutationReady()) return;
                const unresolved = unresolvedBooking.current;
                if (unresolved && unresolved.actor === user.id && unresolved.club === clubId) {
                  transactionId.current = unresolved.id;
                  addToast('Une écriture reste à confirmer. Ressaisissez exactement la même opération.', 'error');
                } else if (unresolved?.actor === user.id) {
                  addToast('Vérifiez d’abord l’écriture non confirmée dans son club d’origine.', 'error'); return;
                } else transactionId.current = crypto.randomUUID();
                setFormError(''); setShowForm(true); setFormData(defaultForm);
              }}
              className="flex items-center gap-2 bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-xl text-sm font-medium transition-colors"
            >
              <Plus className="w-4 h-4" /> Nouvelle transaction
            </button>
            <button onClick={fetchData} disabled={!clubId || !online || saving || savingBudget} aria-label="Actualiser le registre" className="p-2 bg-white border border-slate-200 rounded-xl hover:bg-slate-50 transition-colors">
              <RefreshCw className="w-4 h-4 text-slate-500" />
            </button>
          </div>
        </div>

        <div className="mb-6 rounded-xl border border-blue-100 bg-blue-50 px-4 py-3 text-sm text-blue-900">
          Ce registre concerne uniquement les finances internes de votre club. Les frais d’inscription et paiements des compétitions, événements et autres activités restent gérés séparément.
        </div>

        {clubId && online && snapshot?.key === dataKey && <div className="mb-4 flex flex-wrap items-center gap-3 text-sm">
          <span className="font-medium text-slate-700">{currentScope?.clubs.find(c => c.club_id === clubId)?.club_name}{canWrite ? '' : ' · Consultation uniquement'}</span>
          <label className="flex items-center gap-2">Mois de clôture
            <select aria-label="Mois de clôture" value={selectedMonth ?? ''} onChange={e => setSelectedMonth(e.target.value ? Number(e.target.value) : null)} className="rounded-xl border border-slate-200 bg-white px-3 py-2">
              <option value="">Choisir un mois</option>{MONTHS_FR.map((m, i) => <option key={m} value={i + 1}>{m}{closed.includes(i + 1) ? ' · clôturé' : ''}</option>)}
            </select>
          </label>
          {canWrite && <button disabled={!selectedMonth || closed.includes(selectedMonth) || saving || savingBudget}
            onClick={() => void handleClose()} className="rounded-xl border border-slate-200 bg-white px-3 py-2 disabled:opacity-50">Clôturer le mois</button>}
        </div>}
        {!online ? <p role="status" className="rounded-xl bg-white p-4 text-slate-600">Connexion requise pour consulter et modifier la comptabilité. Aucune écriture financière n’est mise en file hors ligne.</p>
          : !clubId && !loading ? <p role="status" className="rounded-xl bg-white p-4 text-slate-600">Sélectionnez un club autorisé pour consulter son registre.</p>
          : snapshot?.key !== dataKey && !loading ? <p role="status" className="rounded-xl bg-white p-4 text-slate-600">Registre indisponible. Actualisez pour réessayer.</p>
          : loading ? (
          <div className="flex items-center justify-center py-24">
            <Loader2 className="w-8 h-8 animate-spin text-blue-500" />
          </div>
        ) : (
          <>
            {/* KPI Cards */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
              <div className="bg-white rounded-2xl p-5 border border-slate-100 shadow-sm">
                <div className="flex items-center justify-between mb-3">
                  <span className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Solde</span>
                  <div className={`p-2 rounded-xl ${summary.solde >= 0 ? 'bg-green-100' : 'bg-red-100'}`}>
                    <Wallet className={`w-4 h-4 ${summary.solde >= 0 ? 'text-green-600' : 'text-red-600'}`} />
                  </div>
                </div>
                <p className={`text-2xl font-bold ${summary.solde >= 0 ? 'text-green-700' : 'text-red-700'}`}>
                  {formatAmount(summary.solde)}
                </p>
                <p className="text-xs text-slate-400 mt-1">Opérations confirmées uniquement</p>
              </div>

              <div className="bg-white rounded-2xl p-5 border border-slate-100 shadow-sm">
                <div className="flex items-center justify-between mb-3">
                  <span className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Revenus</span>
                  <div className="p-2 bg-blue-100 rounded-xl">
                    <ArrowUpRight className="w-4 h-4 text-blue-600" />
                  </div>
                </div>
                <p className="text-2xl font-bold text-slate-900">{formatAmount(summary.totalRevenu)}</p>
                <p className="text-xs text-slate-400 mt-1">Total {selectedYear}</p>
              </div>

              <div className="bg-white rounded-2xl p-5 border border-slate-100 shadow-sm">
                <div className="flex items-center justify-between mb-3">
                  <span className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Dépenses</span>
                  <div className="p-2 bg-red-100 rounded-xl">
                    <ArrowDownRight className="w-4 h-4 text-red-600" />
                  </div>
                </div>
                <p className="text-2xl font-bold text-slate-900">{formatAmount(summary.totalDepense)}</p>
                <p className="text-xs text-slate-400 mt-1">Total {selectedYear}</p>
              </div>

              <div className="bg-white rounded-2xl p-5 border border-slate-100 shadow-sm">
                <div className="flex items-center justify-between mb-3">
                  <span className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Cotisations confirmées</span>
                  <div className="p-2 bg-violet-100 rounded-xl">
                    <Users className="w-4 h-4 text-violet-600" />
                  </div>
                </div>
                <p className="text-2xl font-bold text-slate-900">{formatAmount(summary.totalCotisations)}</p>
                {summary.pending > 0 && (
                  <p className="text-xs text-amber-600 mt-1 font-medium">{formatAmount(summary.pending)} en opérations en attente</p>
                )}
              </div>
            </div>

            {/* Tabs */}
            <div className="flex gap-1 bg-white border border-slate-200 rounded-2xl p-1 mb-6 w-fit">
              {(['overview', 'transactions', 'budgets'] as const).map(tab => (
                <button
                  key={tab}
                  onClick={() => setActiveTab(tab)}
                  className={`px-5 py-2 rounded-xl text-sm font-medium transition-all ${
                    activeTab === tab
                      ? 'bg-blue-600 text-white shadow-sm'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                  }`}
                >
                  {tab === 'overview' ? 'Vue d\'ensemble' : tab === 'transactions' ? 'Transactions' : 'Budgets'}
                </button>
              ))}
            </div>

            {/* ── Overview Tab ── */}
            {activeTab === 'overview' && (
              <div className="space-y-6">
                {/* Monthly Chart */}
                <div className="bg-white rounded-2xl p-6 border border-slate-100 shadow-sm">
                  <h2 className="text-base font-semibold text-slate-800 mb-5">Ventilation mensuelle {selectedYear}</h2>
                  <ResponsiveContainer width="100%" height={280}>
                    <BarChart data={monthlyBreakdown} barGap={2}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                      <XAxis dataKey="label" tick={{ fontSize: 12, fill: '#64748b' }} axisLine={false} tickLine={false} />
                      <YAxis tick={{ fontSize: 11, fill: '#94a3b8' }} axisLine={false} tickLine={false}
                        tickFormatter={v => v >= 1000 ? `${(v / 1000).toFixed(0)}k` : String(v)} />
                      <Tooltip
                        formatter={(value: number) => [formatAmount(value), '']}
                        contentStyle={{ borderRadius: '12px', border: '1px solid #e2e8f0', fontSize: '12px' }}
                      />
                      <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '12px' }} />
                      <Bar dataKey="revenus" name="Revenus" fill="#3b82f6" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="depenses" name="Dépenses" fill="#f87171" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="cotisations" name="Cotisations" fill="#a78bfa" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>

                {/* Monthly Balance Table */}
                <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
                  <div className="px-6 py-4 border-b border-slate-100">
                    <h2 className="text-base font-semibold text-slate-800">Résumé du solde mensuel</h2>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="bg-slate-50">
                          <th className="text-left px-6 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Mois</th>
                          <th className="text-right px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Cotisations</th>
                          <th className="text-right px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Revenus</th>
                          <th className="text-right px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Dépenses</th>
                          <th className="text-right px-6 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Solde</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-50">
                        {monthlyBreakdown.map((row, i) => {
                          const hasData = row.revenus !== 0 || row.depenses !== 0;
                          return (
                            <tr
                              key={i}
                              onClick={() => setSelectedMonth(selectedMonth === row.month ? null : row.month)}
                              className={`cursor-pointer transition-colors ${
                                selectedMonth === row.month ? 'bg-blue-50' : hasData ? 'hover:bg-slate-50' : 'opacity-40'
                              } ${row.month === currentMonth && selectedYear === currentYear ? 'font-semibold' : ''}`}
                            >
                              <td className="px-6 py-3 text-slate-700">
                                <span className="flex items-center gap-2">
                                  {MONTHS_FR[i]}
                                  {row.month === currentMonth && selectedYear === currentYear && (
                                    <span className="text-xs bg-blue-100 text-blue-700 px-2 py-0.5 rounded-full">Actuel</span>
                                  )}
                                </span>
                              </td>
                              <td className="px-4 py-3 text-right text-violet-700">{row.cotisations !== 0 ? formatAmount(row.cotisations) : '—'}</td>
                              <td className="px-4 py-3 text-right text-blue-700">{row.revenus !== 0 ? formatAmount(row.revenus) : '—'}</td>
                              <td className="px-4 py-3 text-right text-red-600">{row.depenses !== 0 ? formatAmount(row.depenses) : '—'}</td>
                              <td className={`px-6 py-3 text-right font-semibold ${row.solde >= 0 ? 'text-green-700' : 'text-red-700'}`}>
                                {hasData ? formatAmount(row.solde) : '—'}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                      <tfoot>
                        <tr className="bg-slate-50 border-t-2 border-slate-200">
                          <td className="px-6 py-3 font-bold text-slate-800">Total {selectedYear}</td>
                          <td className="px-4 py-3 text-right font-bold text-violet-700">{formatAmount(summary.totalCotisations)}</td>
                          <td className="px-4 py-3 text-right font-bold text-blue-700">{formatAmount(summary.totalRevenu)}</td>
                          <td className="px-4 py-3 text-right font-bold text-red-600">{formatAmount(summary.totalDepense)}</td>
                          <td className={`px-6 py-3 text-right font-bold text-lg ${summary.solde >= 0 ? 'text-green-700' : 'text-red-700'}`}>
                            {formatAmount(summary.solde)}
                          </td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                </div>

                {/* Category Breakdown */}
                {categoryBreakdown.length > 0 && (
                  <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
                    <div className="px-6 py-4 border-b border-slate-100">
                      <h2 className="text-base font-semibold text-slate-800">Répartition par catégorie</h2>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-0 divide-y sm:divide-y-0 sm:divide-x divide-slate-100">
                      {categoryBreakdown.map(c => (
                        <div key={c.cat} className="px-6 py-4">
                          <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-2">{c.label}</p>
                          <div className="flex items-center justify-between">
                            <span className="text-sm text-blue-700 font-medium">{c.revenus >= 0 ? '+' : '−'}{formatAmount(Math.abs(c.revenus))}</span>
                            <span className="text-sm text-red-600 font-medium">{c.depenses >= 0 ? '−' : '+'}{formatAmount(Math.abs(c.depenses))}</span>
                          </div>
                          <div className="mt-2 h-1.5 bg-slate-100 rounded-full overflow-hidden">
                            {(c.revenus + c.depenses) > 0 && (
                              <div
                                className="h-full bg-blue-500 rounded-full"
                                style={{ width: `${(c.revenus / (c.revenus + c.depenses)) * 100}%` }}
                              />
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* ── Transactions Tab ── */}
            {activeTab === 'transactions' && (
              <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
                {/* Filters */}
                <div className="px-6 py-4 border-b border-slate-100 flex flex-wrap items-center gap-3">
                  <div className="flex items-center gap-2">
                    <Filter className="w-4 h-4 text-slate-400" />
                    <span className="text-sm text-slate-500">Filtrer :</span>
                  </div>
                  {/* Month filter */}
                  <div className="relative">
                    <select
                      value={selectedMonth ?? ''}
                      onChange={e => setSelectedMonth(e.target.value ? Number(e.target.value) : null)}
                      className="appearance-none bg-slate-50 border border-slate-200 rounded-lg px-3 py-1.5 pr-7 text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500"
                    >
                      <option value="">Tous les mois</option>
                      {MONTHS_FR.map((m, i) => <option key={i} value={i + 1}>{m}</option>)}
                    </select>
                    <ChevronDown className="absolute right-2 top-1/2 -translate-y-1/2 w-3 h-3 text-slate-400 pointer-events-none" />
                  </div>
                  {/* Type filter */}
                  <div className="relative">
                    <select
                      value={filterType}
                      onChange={e => setFilterType(e.target.value as TransactionType | 'all')}
                      className="appearance-none bg-slate-50 border border-slate-200 rounded-lg px-3 py-1.5 pr-7 text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500"
                    >
                      <option value="all">Tous les types</option>
                      {Object.entries(typeConfig).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
                    </select>
                    <ChevronDown className="absolute right-2 top-1/2 -translate-y-1/2 w-3 h-3 text-slate-400 pointer-events-none" />
                  </div>
                  <span className="ml-auto text-xs text-slate-400">{filteredTransactions.length} transaction(s)</span>
                </div>

                {filteredTransactions.length === 0 ? (
                  <div className="py-16 text-center text-slate-400">
                    <DollarSign className="w-10 h-10 mx-auto mb-3 opacity-30" />
                    <p className="text-sm">Aucune transaction trouvée</p>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="bg-slate-50">
                          <th className="text-left px-6 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Date</th>
                          <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Libellé</th>
                          <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Type</th>
                          <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Catégorie</th>
                          <th className="text-right px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Montant</th>
                          <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Statut</th>
                          <th className="px-4 py-3"></th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-50">
                        {filteredTransactions.map(tx => {
                          const tc = typeConfig[tx.type];
                          const sc = statusConfig[tx.status];
                          const StatusIcon = sc.icon;
                          const isIncome = INCOME_TYPES.includes(tx.type);
                          return (
                            <tr key={tx.id} className="hover:bg-slate-50 transition-colors">
                              <td className="px-6 py-3 text-slate-600 whitespace-nowrap">
                                {new Date(tx.transaction_date).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' })}
                              </td>
                              <td className="px-4 py-3 text-slate-800 font-medium max-w-xs truncate">{tx.label}</td>
                              <td className="px-4 py-3">
                                <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${tc.bg} ${tc.color}`}>
                                  {tc.label}
                                </span>
                              </td>
                              <td className="px-4 py-3 text-slate-500 text-xs">{categoryLabels[tx.category]}</td>
                              <td className={`px-4 py-3 text-right font-semibold whitespace-nowrap ${(isIncome === (tx.amount >= 0)) ? 'text-green-700' : 'text-red-600'}`}>
                                {(isIncome === (tx.amount >= 0)) ? '+' : '−'}{formatAmount(Math.abs(tx.amount))}
                              </td>
                              <td className="px-4 py-3">
                                <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${sc.bg} ${sc.color}`}>
                                  <StatusIcon className="w-3 h-3" />{sc.label}
                                </span>
                              </td>
                              <td className="px-4 py-3">
                                <button
                                  disabled={!canWrite || saving || savingBudget || !!tx.reversal_of || tx.status === 'annule' || transactions.some(t => t.reversal_of === tx.id)}
                                  onClick={() => void handleDelete(tx)}
                                  className="text-slate-300 hover:text-red-500 transition-colors"
                                  title="Annuler ou contrepasser" aria-label="Annuler ou contrepasser"
                                >
                                  <X className="w-4 h-4" />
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
            )}

            {/* ── Budgets Tab ── */}
            {activeTab === 'budgets' && (
              <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
                <div className="px-6 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
                  <h2 className="text-base font-semibold text-slate-800">Budgets alloués {selectedYear}</h2>
                  <button
                    disabled={!canWrite || saving || savingBudget} onClick={() => openBudgetForm()}
                    className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-blue-700"
                  >
                    <Plus className="h-4 w-4" /> Nouveau budget
                  </button>
                </div>
                {budgets.length === 0 ? (
                  <div className="py-16 text-center text-slate-400">
                    <PiggyBank className="w-10 h-10 mx-auto mb-3 opacity-30" />
                    <p className="text-sm">Aucun budget défini pour {selectedYear}</p>
                    <button disabled={!canWrite || saving || savingBudget} onClick={() => openBudgetForm()} className="mt-4 text-sm font-medium text-blue-700 hover:text-blue-900">
                      Créer le premier budget
                    </button>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="bg-slate-50">
                          <th className="text-left px-6 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Mois</th>
                          <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Libellé</th>
                          <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Catégorie</th>
                          <th className="text-right px-6 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Montant alloué</th>
                          <th className="px-4 py-3"></th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-50">
                        {budgets.map(b => (
                          <tr key={b.id} className="hover:bg-slate-50 transition-colors">
                            <td className="px-6 py-3 text-slate-600">{MONTHS_FR[b.month - 1]}</td>
                            <td className="px-4 py-3 text-slate-800 font-medium">{b.label}</td>
                            <td className="px-4 py-3">
                              <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-slate-100 text-slate-600">
                                {categoryLabels[b.category]}
                              </span>
                            </td>
                            <td className="px-6 py-3 text-right font-semibold text-slate-800">{formatAmount(b.allocated_amount)}</td>
                            <td className="px-4 py-3 text-right whitespace-nowrap">
                              <button
                                disabled={!canWrite || saving || savingBudget || closed.includes(b.month)} onClick={() => openBudgetForm(b)}
                                className="rounded-lg p-2 text-slate-400 hover:bg-blue-50 hover:text-blue-700"
                                aria-label={`Modifier le budget ${b.label}`}
                              >
                                <Pencil className="h-4 w-4" />
                              </button>
                              <button
                                disabled={!canWrite || saving || savingBudget || closed.includes(b.month)} onClick={() => void handleDeleteBudget(b)}
                                className="rounded-lg p-2 text-slate-400 hover:bg-red-50 hover:text-red-600"
                                aria-label={`Archiver le budget ${b.label}`}
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                      <tfoot>
                        <tr className="bg-slate-50 border-t-2 border-slate-200">
                          <td colSpan={3} className="px-6 py-3 font-bold text-slate-800">Total budgets alloués</td>
                          <td className="px-6 py-3 text-right font-bold text-slate-900">
                            {formatAmount(budgets.reduce((s, b) => s + b.allocated_amount, 0))}
                          </td>
                          <td></td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </div>

      {/* ── Add Transaction Modal ── */}
      {showForm && (
        <div className="fixed inset-0 bg-black/40 backdrop-blur-sm z-[130] flex items-center justify-center p-4">
          <div role="dialog" aria-modal="true" aria-labelledby="club-transaction-form-title" className="bg-white rounded-2xl shadow-2xl w-full max-w-lg max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
              <h2 id="club-transaction-form-title" className="text-base font-semibold text-slate-800">Nouvelle transaction</h2>
              <button disabled={saving} aria-label="Fermer" onClick={() => setShowForm(false)} className="p-1.5 hover:bg-slate-100 rounded-lg transition-colors">
                <X className="w-5 h-5 text-slate-500" />
              </button>
            </div>
            <div className="px-6 py-5 space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1.5">Date *</label>
                  <input
                    type="date"
                    value={formData.transaction_date}
                    onChange={e => setFormData(p => ({ ...p, transaction_date: e.target.value }))}
                    className="w-full border border-slate-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1.5">Montant (FCFA) *</label>
                  <input
                    type="number"
                    min="1"
                    step="1"
                    inputMode="numeric"
                    placeholder="0"
                    value={formData.amount}
                    onChange={e => {
                      const amount = e.target.value;
                      if (/^\d*$/.test(amount)) setFormData(p => ({ ...p, amount }));
                    }}
                    className="w-full border border-slate-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1.5">Libellé *</label>
                <input
                  type="text"
                  placeholder="Description de la transaction"
                  value={formData.label}
                  onChange={e => setFormData(p => ({ ...p, label: e.target.value }))}
                  className="w-full border border-slate-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1.5">Type</label>
                  <select
                    value={formData.type}
                    onChange={e => setFormData(p => ({ ...p, type: e.target.value as TransactionType }))}
                    className="w-full border border-slate-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    {Object.entries(typeConfig).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1.5">Catégorie</label>
                  <select
                    value={formData.category}
                    onChange={e => setFormData(p => ({ ...p, category: e.target.value as BudgetCategory }))}
                    className="w-full border border-slate-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    {Object.entries(categoryLabels).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1.5">Statut</label>
                  <select
                    value={formData.status}
                    onChange={e => setFormData(p => ({ ...p, status: e.target.value as TransactionStatus }))}
                    className="w-full border border-slate-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    {Object.entries(statusConfig).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1.5">Référence</label>
                  <input
                    type="text"
                    placeholder="N° reçu, virement..."
                    value={formData.reference}
                    onChange={e => setFormData(p => ({ ...p, reference: e.target.value }))}
                    className="w-full border border-slate-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1.5">Notes</label>
                <textarea
                  rows={2}
                  placeholder="Remarques optionnelles..."
                  value={formData.notes}
                  onChange={e => setFormData(p => ({ ...p, notes: e.target.value }))}
                  className="w-full border border-slate-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none"
                />
              </div>
            </div>
            {formError && <p role="alert" className="mx-6 my-2 text-sm text-red-700">{formError}</p>}
            <div className="px-6 py-4 border-t border-slate-100 flex justify-end gap-3">
              <button
                disabled={saving}
                onClick={() => setShowForm(false)}
                className="px-4 py-2 text-sm text-slate-600 hover:bg-slate-100 rounded-xl transition-colors"
              >
                Annuler
              </button>
              <button
                onClick={handleSave}
                disabled={saving || !canWrite || !snapshot}
                className="flex items-center gap-2 px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium rounded-xl transition-colors disabled:opacity-60"
              >
                {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                Enregistrer
              </button>
            </div>
          </div>
        </div>
      )}

      {showBudgetForm && (
        <div className="fixed inset-0 z-[130] flex items-center justify-center bg-black/40 p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="club-budget-form-title"
            className="w-full max-w-lg max-h-[92vh] overflow-y-auto rounded-2xl bg-white shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
              <h2 id="club-budget-form-title" className="text-base font-semibold text-slate-800">
                {budgetFormTarget ? 'Modifier le budget' : 'Nouveau budget du club'}
              </h2>
              <button
                disabled={savingBudget} onClick={() => setShowBudgetForm(false)}
                className="rounded-lg p-1.5 transition-colors hover:bg-slate-100"
                aria-label="Fermer"
              >
                <X className="h-5 w-5 text-slate-500" />
              </button>
            </div>
            <div className="space-y-4 px-6 py-5">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-600">Mois</label>
                  <select
                    value={budgetForm.month}
                    onChange={e => setBudgetForm(form => ({ ...form, month: Number(e.target.value) }))}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    {MONTHS_FR.map((month, index) => <option key={month} value={index + 1}>{month}</option>)}
                  </select>
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-600">Montant (FCFA)</label>
                  <input
                    type="number"
                    min="1"
                    step="1"
                    inputMode="numeric"
                    value={budgetForm.allocated_amount}
                    onChange={e => {
                      const amount = e.target.value;
                      if (/^\d*$/.test(amount)) setBudgetForm(form => ({ ...form, allocated_amount: amount }));
                    }}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-600">Libellé *</label>
                <input
                  value={budgetForm.label}
                  onChange={e => setBudgetForm(form => ({ ...form, label: e.target.value }))}
                  placeholder="Ex. fonctionnement du club"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-600">Catégorie</label>
                <select
                  value={budgetForm.category}
                  onChange={e => setBudgetForm(form => ({ ...form, category: e.target.value as BudgetCategory }))}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  {Object.entries(categoryLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
                </select>
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-600">Notes</label>
                <textarea
                  rows={3}
                  value={budgetForm.notes}
                  onChange={e => setBudgetForm(form => ({ ...form, notes: e.target.value }))}
                  className="w-full resize-none rounded-xl border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>
            {budgetError && <p role="alert" className="mx-6 my-2 text-sm text-red-700">{budgetError}</p>}
            <div className="flex justify-end gap-3 border-t border-slate-100 px-6 py-4">
              <button
                disabled={savingBudget} onClick={() => setShowBudgetForm(false)}
                className="rounded-xl px-4 py-2 text-sm text-slate-600 hover:bg-slate-100"
              >
                Annuler
              </button>
              <button
                onClick={() => void handleSaveBudget()}
                disabled={savingBudget || !canWrite || !snapshot}
                className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-60"
              >
                {savingBudget ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                Enregistrer
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
