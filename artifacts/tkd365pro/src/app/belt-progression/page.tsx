'use client';
import React, { useState, useEffect, useMemo } from 'react';
import TopBar from '@/components/TopBar';

import { useAuth } from '@/contexts/AuthContext';
import { createClient } from '@/lib/supabase/client';
import { Award, Users, ChevronDown, ChevronUp, Search, Download, CheckCircle2, XCircle, Clock, Star, Plus, Edit2, Trash2, AlertCircle, BarChart2, FileText, X, Check, RefreshCw, Lock, BookOpen, Target, ArrowRight, ChevronRight, Save, Upload } from 'lucide-react';
import Icon from '@/components/ui/AppIcon';
import { useStaffGuard } from '@/hooks/useStaffGuard';


// ─── Types ────────────────────────────────────────────────────────────────────

type BeltId =
  | 'blanche' | 'jaune' | 'orange' | 'verte' | 'bleue' | 'rouge' |'1dan' | '2dan' | '3dan' | '4dan' | '5dan' | '6dan' | '7dan' | '8dan' | '9dan';

type PassStatus = 'passed' | 'failed' | 'pending' | 'deferred' | 'absent';
type TabKey = 'rules' | 'criteria' | 'history' | 'passrates';

interface BeltLevel {
  id: BeltId;
  label: string;
  category: 'couleur' | 'noire';
  color: string;
  bg: string;
  border: string;
  dan?: number;
}

interface ProgressionRule {
  id: string;
  fromBelt: BeltId;
  toBelt: BeltId;
  minMonths: number;
  minAge?: number;
  maxAge?: number;
  requiresCoachApproval: boolean;
  requiresFederationApproval: boolean;
  minCompetitions?: number;
  notes: string;
  active: boolean;
}

interface TestingCriteria {
  id: string;
  beltId: BeltId;
  category: string;
  description: string;
  weight: number; // percentage
  passMark: number; // out of 100
  mandatory: boolean;
}

interface AthleteGradeRecord {
  id: string;
  athleteId: string;
  athleteName: string;
  licenseNo: string;
  club: string;
  ligue: string;
  fromBelt: BeltId;
  toBelt: BeltId;
  examDate: string;
  examiner: string;
  scores: { criteria: string; score: number; max: number }[];
  totalScore: number;
  passMark: number;
  status: PassStatus;
  certIssued: boolean;
  certNumber?: string;
  notes?: string;
  selected?: boolean;
}

// ─── Belt Config ──────────────────────────────────────────────────────────────

const BELTS: BeltLevel[] = [
  { id: 'blanche', label: 'Blanche', category: 'couleur', color: 'text-navy-700', bg: 'bg-white', border: 'border-navy-300' },
  { id: 'jaune',   label: 'Jaune',   category: 'couleur', color: 'text-yellow-700', bg: 'bg-yellow-50', border: 'border-yellow-300' },
  { id: 'orange',  label: 'Orange',  category: 'couleur', color: 'text-orange-700', bg: 'bg-orange-50', border: 'border-orange-300' },
  { id: 'verte',   label: 'Verte',   category: 'couleur', color: 'text-green-700',  bg: 'bg-green-50',  border: 'border-green-300' },
  { id: 'bleue',   label: 'Bleue',   category: 'couleur', color: 'text-blue-700',   bg: 'bg-blue-50',   border: 'border-blue-300' },
  { id: 'rouge',   label: 'Rouge',   category: 'couleur', color: 'text-red-700',    bg: 'bg-red-50',    border: 'border-red-300' },
  { id: '1dan',    label: '1er Dan', category: 'noire',   color: 'text-white',      bg: 'bg-navy-800',  border: 'border-navy-900', dan: 1 },
  { id: '2dan',    label: '2e Dan',  category: 'noire',   color: 'text-white',      bg: 'bg-navy-800',  border: 'border-navy-900', dan: 2 },
  { id: '3dan',    label: '3e Dan',  category: 'noire',   color: 'text-white',      bg: 'bg-navy-800',  border: 'border-navy-900', dan: 3 },
  { id: '4dan',    label: '4e Dan',  category: 'noire',   color: 'text-white',      bg: 'bg-navy-800',  border: 'border-navy-900', dan: 4 },
  { id: '5dan',    label: '5e Dan',  category: 'noire',   color: 'text-yellow-300', bg: 'bg-navy-900',  border: 'border-yellow-500', dan: 5 },
  { id: '6dan',    label: '6e Dan',  category: 'noire',   color: 'text-yellow-300', bg: 'bg-navy-900',  border: 'border-yellow-500', dan: 6 },
];

const getBelt = (id: BeltId): BeltLevel => BELTS.find(b => b.id === id) ?? BELTS[0];

// ─── Helpers ──────────────────────────────────────────────────────────────────

const statusConfig: Record<PassStatus, { label: string; color: string; bg: string; border: string; icon: React.ElementType }> = {
  passed:   { label: 'Reçu',     color: 'text-green-700',  bg: 'bg-green-50',  border: 'border-green-200',  icon: CheckCircle2 },
  failed:   { label: 'Échoué',   color: 'text-red-700',    bg: 'bg-red-50',    border: 'border-red-200',    icon: XCircle },
  pending:  { label: 'En cours', color: 'text-blue-700',   bg: 'bg-blue-50',   border: 'border-blue-200',   icon: Clock },
  deferred: { label: 'Ajourné',  color: 'text-amber-700',  bg: 'bg-amber-50',  border: 'border-amber-200',  icon: AlertCircle },
  absent:   { label: 'Absent',   color: 'text-slate-700',  bg: 'bg-slate-50',  border: 'border-slate-200',  icon: XCircle },
};

function BeltBadge({ beltId, size = 'sm' }: { beltId: BeltId; size?: 'xs' | 'sm' }) {
  const belt = getBelt(beltId);
  const px = size === 'xs' ? 'px-1.5 py-0.5 text-xs' : 'px-2.5 py-1 text-xs';
  return (
    <span className={`inline-flex items-center gap-1 rounded-full font-600 border ${px} ${belt.bg} ${belt.color} ${belt.border}`}>
      {belt.category === 'noire' && belt.dan && (
        <span className="flex gap-0.5">
          {Array.from({ length: Math.min(belt.dan, 3) }).map((_, i) => (
            <Star key={i} size={7} className="fill-current" />
          ))}
        </span>
      )}
      {belt.label}
    </span>
  );
}

function StatusBadge({ status }: { status: PassStatus }) {
  const cfg = statusConfig[status];
  const Icon = cfg.icon;
  return (
    <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-600 border ${cfg.bg} ${cfg.color} ${cfg.border}`}>
      <Icon size={11} /> {cfg.label}
    </span>
  );
}

// ─── Export helpers ───────────────────────────────────────────────────────────

function exportCSV(rows: AthleteGradeRecord[], filename: string) {
  const headers = ['Athlète','Licence','Club','Ligue','De','Vers','Date Examen','Examinateur','Score Total','Note Passage','Statut','Certificat','N° Certificat','Notes'];
  const lines = rows.map(r => [
    r.athleteName, r.licenseNo, r.club, r.ligue,
    getBelt(r.fromBelt).label, getBelt(r.toBelt).label,
    r.examDate, r.examiner,
    r.totalScore, r.passMark, statusConfig[r.status].label,
    r.certIssued ? 'Oui' : 'Non', r.certNumber ?? '', r.notes ?? ''
  ].map(v => `"${v}"`).join(','));
  const csv = [headers.join(','), ...lines].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename; a.click();
  URL.revokeObjectURL(url);
}

function exportCertCSV(rows: AthleteGradeRecord[]) {
  const certified = rows.filter(r => r.certIssued);
  const headers = ['N° Certificat','Athlète','Licence','Club','Ligue','Grade Obtenu','Date Examen','Examinateur'];
  const lines = certified.map(r => [
    r.certNumber ?? '', r.athleteName, r.licenseNo, r.club, r.ligue,
    getBelt(r.toBelt).label, r.examDate, r.examiner
  ].map(v => `"${v}"`).join(','));
  const csv = [headers.join(','), ...lines].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = 'certifications_grades.csv'; a.click();
  URL.revokeObjectURL(url);
}

// ─── Rule Editor Modal ────────────────────────────────────────────────────────

interface RuleModalProps {
  rule: ProgressionRule | null;
  onClose: () => void;
  onSave: (r: ProgressionRule) => void;
}

function RuleModal({ rule, onClose, onSave }: RuleModalProps) {
  const isNew = !rule;
  const [form, setForm] = useState<ProgressionRule>(rule ?? {
    id: `r${Date.now()}`, fromBelt: 'blanche', toBelt: 'jaune',
    minMonths: 3, requiresCoachApproval: true, requiresFederationApproval: false,
    notes: '', active: true,
  });

  const set = (k: keyof ProgressionRule, v: unknown) => setForm(f => ({ ...f, [k]: v }));

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-navy-900/60 backdrop-blur-sm">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden">
        <div className="px-6 py-4 flex items-center justify-between border-b border-navy-100">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl bg-primary-100"><BookOpen size={16} className="text-primary-600" /></div>
            <h2 className="text-base font-700 text-navy-800">{isNew ? 'Nouvelle règle' : 'Modifier la règle'}</h2>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-navy-100 text-navy-400 transition-colors"><X size={16} /></button>
        </div>
        <div className="px-6 py-5 space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-600 text-navy-600 mb-1.5">Ceinture de départ</label>
              <select value={form.fromBelt} onChange={e => set('fromBelt', e.target.value as BeltId)}
                className="w-full px-3 py-2 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300">
                {BELTS.map(b => <option key={b.id} value={b.id}>{b.label}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-600 text-navy-600 mb-1.5">Ceinture cible</label>
              <select value={form.toBelt} onChange={e => set('toBelt', e.target.value as BeltId)}
                className="w-full px-3 py-2 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300">
                {BELTS.map(b => <option key={b.id} value={b.id}>{b.label}</option>)}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-600 text-navy-600 mb-1.5">Délai min. (mois)</label>
              <input type="number" value={form.minMonths} onChange={e => set('minMonths', +e.target.value)} min={1}
                className="w-full px-3 py-2 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300" />
            </div>
            <div>
              <label className="block text-xs font-600 text-navy-600 mb-1.5">Âge min.</label>
              <input type="number" value={form.minAge ?? ''} onChange={e => set('minAge', e.target.value ? +e.target.value : undefined)} min={5}
                className="w-full px-3 py-2 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300" placeholder="—" />
            </div>
            <div>
              <label className="block text-xs font-600 text-navy-600 mb-1.5">Compétitions min.</label>
              <input type="number" value={form.minCompetitions ?? ''} onChange={e => set('minCompetitions', e.target.value ? +e.target.value : undefined)} min={0}
                className="w-full px-3 py-2 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300" placeholder="—" />
            </div>
          </div>
          <div className="flex items-center gap-6">
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={form.requiresCoachApproval} onChange={e => set('requiresCoachApproval', e.target.checked)}
                className="w-4 h-4 rounded border-navy-300 text-primary-600 focus:ring-primary-300" />
              <span className="text-sm text-navy-700">Approbation coach</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={form.requiresFederationApproval} onChange={e => set('requiresFederationApproval', e.target.checked)}
                className="w-4 h-4 rounded border-navy-300 text-primary-600 focus:ring-primary-300" />
              <span className="text-sm text-navy-700">Validation fédérale</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={form.active} onChange={e => set('active', e.target.checked)}
                className="w-4 h-4 rounded border-navy-300 text-primary-600 focus:ring-primary-300" />
              <span className="text-sm text-navy-700">Règle active</span>
            </label>
          </div>
          <div>
            <label className="block text-xs font-600 text-navy-600 mb-1.5">Notes / Conditions</label>
            <textarea value={form.notes} onChange={e => set('notes', e.target.value)} rows={2}
              className="w-full px-3 py-2 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300 resize-none" />
          </div>
        </div>
        <div className="px-6 py-4 flex justify-end gap-3 border-t border-navy-100 bg-navy-50">
          <button onClick={onClose} className="px-4 py-2 rounded-xl text-sm font-600 text-navy-600 hover:bg-navy-100 transition-colors">Annuler</button>
          <button onClick={() => onSave(form)} className="px-4 py-2 rounded-xl text-sm font-600 bg-primary-600 text-white hover:bg-primary-700 transition-colors flex items-center gap-2">
            <Save size={14} /> Enregistrer
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function BeltProgressionPage() {
  const { user, profile, role, isSuperAdmin } = useAuth();
  const { isAuthorized, isLoading: guardLoading } = useStaffGuard(['federation', 'ligue', 'maitre']);
  const [activeTab, setActiveTab] = useState<TabKey>('history');
  const [rules, setRules] = useState<ProgressionRule[]>([]);
  const [criteria, setCriteria] = useState<TestingCriteria[]>([]);
  const [history, setHistory] = useState<AthleteGradeRecord[]>([]);
  const [loadError, setLoadError] = useState(false);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<PassStatus | 'all'>('all');
  const [beltFilter, setBeltFilter] = useState<BeltId | 'all'>('all');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [ruleModal, setRuleModal] = useState<ProgressionRule | null | 'new'>(null);
  const [expandedRule, setExpandedRule] = useState<string | null>(null);
  const [expandedCritBelt, setExpandedCritBelt] = useState<BeltId | null>('1dan');
  const [bulkLoading, setBulkLoading] = useState(false);
  const [toast, setToast] = useState<{ msg: string; type: 'success' | 'error' } | null>(null);

  useEffect(() => {
    let cancelled = false;
    const supabase = createClient();
    const toBeltId = (val: string | null | undefined): BeltId => {
      const low = (val ?? '').toLowerCase();
      if (low.includes('jaune')) return 'jaune';
      if (low.includes('orange')) return 'orange';
      if (low.includes('vert')) return 'verte';
      if (low.includes('bleu')) return 'bleue';
      if (low.includes('rouge')) return 'rouge';
      if (low.includes('1') && low.includes('dan')) return '1dan';
      if (low.includes('2') && low.includes('dan')) return '2dan';
      if (low.includes('3') && low.includes('dan')) return '3dan';
      if (low.includes('4') && low.includes('dan')) return '4dan';
      if (low.includes('5') && low.includes('dan')) return '5dan';
      if (low.includes('6') && low.includes('dan')) return '6dan';
      return 'blanche';
    };
    const toStatus = (val: string | null | undefined): PassStatus => {
      const low = (val ?? '').toLowerCase();
      if (low === 'reçu' || low === 'passed') return 'passed';
      if (low === 'ajourné' || low === 'deferred') return 'deferred';
      if (low === 'échoué' || low === 'failed') return 'failed';
      if (low === 'absent') return 'absent';
      return 'pending';
    };
    supabase
      .from('grade_passages')
      .select('*')
      .order('created_at', { ascending: false })
      .then(({ data, error }) => {
        if (cancelled) return;
        if (error) {
          setLoadError(true);
          setHistory([]);
          return;
        }
        setLoadError(false);
        setHistory(
          (data ?? []).map((r: any) => ({
            id: String(r.id),
            athleteId: String(r.athlete_id ?? r.id),
            athleteName: r.candidate_name ?? '',
            licenseNo: r.license_no ?? '—',
            club: r.club ?? '—',
            ligue: r.ligue ?? '—',
            fromBelt: toBeltId(r.current_belt),
            toBelt: toBeltId(r.target_belt),
            examDate: r.exam_date ?? '—',
            examiner: r.examiner ?? '—',
            scores: [],
            totalScore: Number(r.score ?? 0),
            passMark: 60,
            status: toStatus(r.exam_result),
            certIssued: !!r.certificate_no,
            certNumber: r.certificate_no ?? undefined,
            notes: r.notes ?? undefined,
          })),
        );
      });
    return () => { cancelled = true; };
  }, []);

  const showToast = (msg: string, type: 'success' | 'error' = 'success') => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 3000);
  };

  // ── Staff guard ────────────────────────────────────────────────────────────
  const isStaff = isSuperAdmin || role === 'federation' || role === 'ligue' || role === 'maitre';

  // ── Filtered history ───────────────────────────────────────────────────────
  const filteredHistory = useMemo(() => {
    return history.filter(r => {
      const matchSearch = !search ||
        r.athleteName.toLowerCase().includes(search.toLowerCase()) ||
        r.licenseNo.toLowerCase().includes(search.toLowerCase()) ||
        r.club.toLowerCase().includes(search.toLowerCase());
      const matchStatus = statusFilter === 'all' || r.status === statusFilter;
      const matchBelt = beltFilter === 'all' || r.toBelt === beltFilter;
      return matchSearch && matchStatus && matchBelt;
    });
  }, [history, search, statusFilter, beltFilter]);

  // ── Pass rate stats ────────────────────────────────────────────────────────
  const passRateStats = useMemo(() => {
    const byBelt: Record<string, { total: number; passed: number; failed: number; deferred: number; absent: number; avgScore: number; scores: number[] }> = {};
    history.forEach(r => {
      const key = getBelt(r.toBelt).label;
      if (!byBelt[key]) byBelt[key] = { total: 0, passed: 0, failed: 0, deferred: 0, absent: 0, avgScore: 0, scores: [] };
      byBelt[key].total++;
      if (r.status === 'passed') byBelt[key].passed++;
      if (r.status === 'failed') byBelt[key].failed++;
      if (r.status === 'deferred') byBelt[key].deferred++;
      if (r.status === 'absent') byBelt[key].absent++;
      byBelt[key].scores.push(r.totalScore);
    });
    return Object.entries(byBelt).map(([belt, d]) => ({
      belt,
      total: d.total,
      passed: d.passed,
      failed: d.failed,
      deferred: d.deferred,
      absent: d.absent,
      passRate: d.total - d.absent > 0 ? Math.round((d.passed / (d.total - d.absent)) * 100) : 0,
      avgScore: d.scores.length > 0 ? Math.round(d.scores.reduce((a, b) => a + b, 0) / d.scores.length) : 0,
    }));
  }, [history]);

  // ── Bulk advancement ───────────────────────────────────────────────────────
  const handleBulkAdvance = async () => {
    if (selectedIds.size === 0) return;
    setBulkLoading(true);
    await new Promise(r => setTimeout(r, 1200));
    setHistory(prev => prev.map(r =>
      selectedIds.has(r.id) && r.status === 'passed' && !r.certIssued
        ? { ...r, certIssued: true, certNumber: `CERT-2026-${String(Math.floor(Math.random() * 9000) + 1000)}` }
        : r
    ));
    setSelectedIds(new Set());
    setBulkLoading(false);
    showToast(`${selectedIds.size} athlète(s) avancé(s) et certifié(s) avec succès`);
  };

  const toggleSelect = (id: string) => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  };

  const selectAllPassed = () => {
    const passedIds = filteredHistory.filter(r => r.status === 'passed' && !r.certIssued).map(r => r.id);
    setSelectedIds(new Set(passedIds));
  };

  const handleSaveRule = (r: ProgressionRule) => {
    setRules(prev => {
      const idx = prev.findIndex(x => x.id === r.id);
      return idx >= 0 ? prev.map(x => x.id === r.id ? r : x) : [...prev, r];
    });
    setRuleModal(null);
    showToast('Règle enregistrée');
  };

  const handleDeleteRule = (id: string) => {
    setRules(prev => prev.filter(r => r.id !== id));
    showToast('Règle supprimée');
  };

  const criteriaBelts = useMemo(() => {
    const belts = [...new Set(criteria.map(c => c.beltId))];
    return belts.map(id => ({ id, label: getBelt(id).label }));
  }, [criteria]);

  const tabs: { key: TabKey; label: string; icon: React.ElementType }[] = [
    { key: 'history',   label: 'Historique Grades',    icon: Award },
    { key: 'rules',     label: 'Règles de Progression', icon: BookOpen },
    { key: 'criteria',  label: 'Critères d\'Examen',    icon: Target },
    { key: 'passrates', label: 'Taux de Réussite',      icon: BarChart2 },
  ];

  // ─── Access guard ──────────────────────────────────────────────────────────
  if (guardLoading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <div className="w-8 h-8 border-2 border-primary-500 border-t-transparent rounded-full animate-spin" />
          <p className="text-sm text-navy-500">Vérification des accès…</p>
        </div>
      </div>
    );
  }

  if (!isAuthorized) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="bg-white rounded-2xl border border-red-200 p-8 max-w-sm text-center">
          <Lock size={32} className="text-red-400 mx-auto mb-3" />
          <h2 className="font-700 text-navy-800 mb-1">Accès restreint</h2>
          <p className="text-sm text-navy-500">Cette page est réservée au personnel fédéral (Fédération, Ligue, Maître).</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-navy-50">
      <TopBar />

      {/* Toast */}
      {toast && (
        <div className={`fixed top-20 right-4 z-50 flex items-center gap-2 px-4 py-3 rounded-xl shadow-lg text-sm font-600 border transition-all
          ${toast.type === 'success' ? 'bg-green-50 text-green-700 border-green-200' : 'bg-red-50 text-red-700 border-red-200'}`}>
          {toast.type === 'success' ? <CheckCircle2 size={16} /> : <XCircle size={16} />}
          {toast.msg}
        </div>
      )}

      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6">

        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-primary-100">
              <Award size={22} className="text-primary-600" />
            </div>
            <div>
              <h1 className="text-xl font-700 text-navy-800">Progression des Grades</h1>
              <p className="text-sm text-navy-500">Gestion des règles, critères d'examen et historique des grades</p>
            </div>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <button onClick={() => {
                if (history.length === 0) { showToast('Aucune donnée à exporter. Aucun fichier généré.', 'error'); return; }
                exportCSV(history, 'historique_grades.csv');
              }}
              className="flex items-center gap-2 px-3 py-2 rounded-xl text-sm font-600 bg-white border border-navy-200 text-navy-700 hover:bg-navy-50 transition-colors">
              <Download size={14} /> Export CSV
            </button>
            <button onClick={() => {
                if (history.filter(r => r.certIssued).length === 0) { showToast('Aucune certification à exporter. Aucun fichier généré.', 'error'); return; }
                exportCertCSV(history);
              }}
              className="flex items-center gap-2 px-3 py-2 rounded-xl text-sm font-600 bg-white border border-navy-200 text-navy-700 hover:bg-navy-50 transition-colors">
              <FileText size={14} /> Certifications
            </button>
          </div>
        </div>

        {/* KPI Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          {[
            { label: 'Total examens', value: loadError ? '—' : history.length, icon: Users, color: 'text-blue-600', bg: 'bg-blue-50' },
            { label: 'Reçus', value: loadError ? '—' : history.filter(r => r.status === 'passed').length, icon: CheckCircle2, color: 'text-green-600', bg: 'bg-green-50' },
            { label: 'Certifiés', value: loadError ? '—' : history.filter(r => r.certIssued).length, icon: Award, color: 'text-primary-600', bg: 'bg-primary-50' },
            { label: 'En attente', value: loadError ? '—' : history.filter(r => r.status === 'pending').length, icon: Clock, color: 'text-amber-600', bg: 'bg-amber-50' },
            { label: 'Absents', value: loadError ? '—' : history.filter(r => r.status === 'absent').length, icon: XCircle, color: 'text-slate-600', bg: 'bg-slate-100' },
          ].map(kpi => (
            <div key={kpi.label} className="bg-white rounded-2xl border border-navy-100 p-4 flex items-center gap-3">
              <div className={`p-2 rounded-xl ${kpi.bg}`}>
                <kpi.icon size={18} className={kpi.color} />
              </div>
              <div>
                <p className="text-xl font-700 text-navy-800">{kpi.value}</p>
                <p className="text-xs text-navy-500">{kpi.label}</p>
              </div>
            </div>
          ))}
        </div>

        {/* Tabs */}
        <div className="bg-white rounded-2xl border border-navy-100 overflow-hidden">
          <div className="flex border-b border-navy-100 overflow-x-auto">
            {tabs.map(t => (
              <button key={t.key} onClick={() => setActiveTab(t.key)}
                className={`flex items-center gap-2 px-5 py-3.5 text-sm font-600 whitespace-nowrap transition-colors border-b-2
                  ${activeTab === t.key ? 'border-primary-500 text-primary-600 bg-primary-50/50' : 'border-transparent text-navy-500 hover:text-navy-700 hover:bg-navy-50'}`}>
                <t.icon size={15} /> {t.label}
              </button>
            ))}
          </div>

          {/* ── Tab: History ──────────────────────────────────────────────── */}
          {activeTab === 'history' && (
            <div className="p-5 space-y-4">
              {/* Filters */}
              <div className="flex flex-col sm:flex-row gap-3">
                <div className="relative flex-1">
                  <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
                  <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Rechercher athlète, licence, club…"
                    className="w-full pl-9 pr-4 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300" />
                </div>
                <select value={statusFilter} onChange={e => setStatusFilter(e.target.value as PassStatus | 'all')}
                  className="px-3 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white">
                  <option value="all">Tous statuts</option>
                  {Object.entries(statusConfig).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
                </select>
                <select value={beltFilter} onChange={e => setBeltFilter(e.target.value as BeltId | 'all')}
                  className="px-3 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white">
                  <option value="all">Toutes ceintures</option>
                  {BELTS.map(b => <option key={b.id} value={b.id}>{b.label}</option>)}
                </select>
              </div>

              {/* Bulk actions */}
              <div className="flex items-center gap-3 flex-wrap">
                <button onClick={selectAllPassed}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-600 bg-navy-100 text-navy-700 hover:bg-navy-200 transition-colors">
                  <Check size={12} /> Sélectionner reçus non certifiés
                </button>
                {selectedIds.size > 0 && (
                  <>
                    <span className="text-xs text-navy-500">{selectedIds.size} sélectionné(s)</span>
                    <button onClick={handleBulkAdvance} disabled={bulkLoading}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-600 bg-primary-600 text-white hover:bg-primary-700 transition-colors disabled:opacity-60">
                      {bulkLoading ? <RefreshCw size={12} className="animate-spin" /> : <Upload size={12} />}
                      Avancement en masse + Certifier
                    </button>
                    <button onClick={() => setSelectedIds(new Set())}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-600 bg-navy-100 text-navy-600 hover:bg-navy-200 transition-colors">
                      <X size={12} /> Désélectionner
                    </button>
                  </>
                )}
                <span className="ml-auto text-xs text-navy-400">{filteredHistory.length} résultat(s)</span>
              </div>

              {/* Table */}
              <div className="overflow-x-auto rounded-xl border border-navy-100">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-navy-50 border-b border-navy-100">
                      <th className="px-4 py-3 text-left">
                        <input type="checkbox" className="w-4 h-4 rounded border-navy-300"
                          checked={selectedIds.size === filteredHistory.filter(r => r.status === 'passed' && !r.certIssued).length && filteredHistory.filter(r => r.status === 'passed' && !r.certIssued).length > 0}
                          onChange={e => e.target.checked ? selectAllPassed() : setSelectedIds(new Set())} />
                      </th>
                      <th className="px-4 py-3 text-left text-xs font-700 text-navy-600 uppercase tracking-wide">Athlète</th>
                      <th className="px-4 py-3 text-left text-xs font-700 text-navy-600 uppercase tracking-wide">Progression</th>
                      <th className="px-4 py-3 text-left text-xs font-700 text-navy-600 uppercase tracking-wide">Date</th>
                      <th className="px-4 py-3 text-left text-xs font-700 text-navy-600 uppercase tracking-wide">Score</th>
                      <th className="px-4 py-3 text-left text-xs font-700 text-navy-600 uppercase tracking-wide">Statut</th>
                      <th className="px-4 py-3 text-left text-xs font-700 text-navy-600 uppercase tracking-wide">Certificat</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-navy-50">
                    {filteredHistory.map(r => (
                      <tr key={r.id} className={`hover:bg-navy-50/50 transition-colors ${selectedIds.has(r.id) ? 'bg-primary-50/30' : ''}`}>
                        <td className="px-4 py-3">
                          <input type="checkbox" className="w-4 h-4 rounded border-navy-300"
                            checked={selectedIds.has(r.id)}
                            onChange={() => toggleSelect(r.id)}
                            disabled={r.status !== 'passed' || r.certIssued} />
                        </td>
                        <td className="px-4 py-3">
                          <div>
                            <p className="font-600 text-navy-800">{r.athleteName}</p>
                            <p className="text-xs text-navy-400">{r.licenseNo} · {r.club}</p>
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2">
                            <BeltBadge beltId={r.fromBelt} size="xs" />
                            <ArrowRight size={12} className="text-navy-400" />
                            <BeltBadge beltId={r.toBelt} size="xs" />
                          </div>
                        </td>
                        <td className="px-4 py-3 text-xs text-navy-600">{r.examDate}</td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2">
                            <div className="w-16 h-1.5 rounded-full bg-navy-100 overflow-hidden">
                              <div className={`h-full rounded-full transition-all ${r.totalScore >= r.passMark ? 'bg-green-500' : 'bg-red-400'}`}
                                style={{ width: `${Math.min(r.totalScore, 100)}%` }} />
                            </div>
                            <span className={`text-xs font-600 ${r.totalScore >= r.passMark ? 'text-green-700' : 'text-red-600'}`}>
                              {r.totalScore}/{r.passMark}
                            </span>
                          </div>
                        </td>
                        <td className="px-4 py-3"><StatusBadge status={r.status} /></td>
                        <td className="px-4 py-3">
                          {r.certIssued ? (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-600 bg-primary-50 text-primary-700 border border-primary-200">
                              <Award size={11} /> {r.certNumber}
                            </span>
                          ) : (
                            <span className="text-xs text-navy-400">—</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {filteredHistory.length === 0 && (
                  <div className="py-12 text-center text-navy-400 text-sm">Aucun résultat trouvé</div>
                )}
              </div>
            </div>
          )}

          {/* ── Tab: Rules ────────────────────────────────────────────────── */}
          {activeTab === 'rules' && (
            <div className="p-5 space-y-4">
              <div className="flex items-center justify-between">
                <p className="text-sm text-navy-500">{rules.length} règle(s) de progression configurée(s)</p>
                <button onClick={() => setRuleModal('new')}
                  className="flex items-center gap-2 px-3 py-2 rounded-xl text-sm font-600 bg-primary-600 text-white hover:bg-primary-700 transition-colors">
                  <Plus size={14} /> Nouvelle règle
                </button>
              </div>
              <div className="space-y-2">
                {rules.map(rule => {
                  const from = getBelt(rule.fromBelt);
                  const to = getBelt(rule.toBelt);
                  const isExpanded = expandedRule === rule.id;
                  return (
                    <div key={rule.id} className={`rounded-xl border transition-all ${rule.active ? 'border-navy-200 bg-white' : 'border-navy-100 bg-navy-50 opacity-60'}`}>
                      <div className="flex items-center gap-3 px-4 py-3 cursor-pointer" onClick={() => setExpandedRule(isExpanded ? null : rule.id)}>
                        <div className="flex items-center gap-2 flex-1 min-w-0">
                          <BeltBadge beltId={rule.fromBelt} size="xs" />
                          <ChevronRight size={14} className="text-navy-400 shrink-0" />
                          <BeltBadge beltId={rule.toBelt} size="xs" />
                          <span className="text-xs text-navy-500 ml-2 truncate hidden sm:block">{rule.notes}</span>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="text-xs text-navy-500 hidden sm:block">{rule.minMonths} mois min.</span>
                          {rule.requiresFederationApproval && (
                            <span className="px-2 py-0.5 rounded-full text-xs font-600 bg-primary-50 text-primary-700 border border-primary-200">Fédéral</span>
                          )}
                          {!rule.active && (
                            <span className="px-2 py-0.5 rounded-full text-xs font-600 bg-navy-100 text-navy-500">Inactif</span>
                          )}
                          <button onClick={e => { e.stopPropagation(); setRuleModal(rule); }}
                            className="p-1.5 rounded-lg hover:bg-navy-100 text-navy-400 transition-colors"><Edit2 size={13} /></button>
                          <button onClick={e => { e.stopPropagation(); handleDeleteRule(rule.id); }}
                            className="p-1.5 rounded-lg hover:bg-red-50 text-navy-400 hover:text-red-500 transition-colors"><Trash2 size={13} /></button>
                          {isExpanded ? <ChevronUp size={14} className="text-navy-400" /> : <ChevronDown size={14} className="text-navy-400" />}
                        </div>
                      </div>
                      {isExpanded && (
                        <div className="px-4 pb-4 pt-1 border-t border-navy-100">
                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                            <div className="bg-navy-50 rounded-lg p-3">
                              <p className="text-navy-400 mb-1">Délai minimum</p>
                              <p className="font-700 text-navy-800">{rule.minMonths} mois</p>
                            </div>
                            {rule.minAge && (
                              <div className="bg-navy-50 rounded-lg p-3">
                                <p className="text-navy-400 mb-1">Âge minimum</p>
                                <p className="font-700 text-navy-800">{rule.minAge} ans</p>
                              </div>
                            )}
                            {rule.minCompetitions && (
                              <div className="bg-navy-50 rounded-lg p-3">
                                <p className="text-navy-400 mb-1">Compétitions min.</p>
                                <p className="font-700 text-navy-800">{rule.minCompetitions}</p>
                              </div>
                            )}
                            <div className="bg-navy-50 rounded-lg p-3">
                              <p className="text-navy-400 mb-1">Approbations</p>
                              <p className="font-700 text-navy-800">
                                {[rule.requiresCoachApproval && 'Coach', rule.requiresFederationApproval && 'Fédération'].filter(Boolean).join(' + ') || '—'}
                              </p>
                            </div>
                          </div>
                          {rule.notes && (
                            <p className="mt-3 text-xs text-navy-600 bg-navy-50 rounded-lg px-3 py-2">{rule.notes}</p>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* ── Tab: Criteria ─────────────────────────────────────────────── */}
          {activeTab === 'criteria' && (
            <div className="p-5 space-y-4">
              <p className="text-sm text-navy-500">Critères d'évaluation par niveau de ceinture</p>
              <div className="flex gap-2 flex-wrap">
                {criteriaBelts.map(b => (
                  <button key={b.id} onClick={() => setExpandedCritBelt(expandedCritBelt === b.id ? null : b.id)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-600 border transition-colors
                      ${expandedCritBelt === b.id ? 'bg-primary-600 text-white border-primary-600' : 'bg-white text-navy-700 border-navy-200 hover:bg-navy-50'}`}>
                    {b.label}
                  </button>
                ))}
              </div>
              {expandedCritBelt && (
                <div className="space-y-2">
                  {criteria.filter(c => c.beltId === expandedCritBelt).map(c => (
                    <div key={c.id} className="bg-white rounded-xl border border-navy-100 p-4">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex-1">
                          <div className="flex items-center gap-2 mb-1">
                            <span className="px-2 py-0.5 rounded-full text-xs font-600 bg-navy-100 text-navy-600">{c.category}</span>
                            {c.mandatory && (
                              <span className="px-2 py-0.5 rounded-full text-xs font-600 bg-red-50 text-red-600 border border-red-200">Obligatoire</span>
                            )}
                          </div>
                          <p className="text-sm font-600 text-navy-800">{c.description}</p>
                        </div>
                        <div className="text-right shrink-0">
                          <p className="text-xs text-navy-400">Pondération</p>
                          <p className="text-lg font-700 text-primary-600">{c.weight}%</p>
                        </div>
                      </div>
                      <div className="mt-3 flex items-center gap-3">
                        <div className="flex-1 h-2 rounded-full bg-navy-100 overflow-hidden">
                          <div className="h-full rounded-full bg-primary-400" style={{ width: `${c.weight}%` }} />
                        </div>
                        <span className="text-xs text-navy-500">Note de passage: <span className="font-700 text-navy-700">{c.passMark}/100</span></span>
                      </div>
                    </div>
                  ))}
                  {criteria.filter(c => c.beltId === expandedCritBelt).length === 0 && (
                    <div className="py-8 text-center text-navy-400 text-sm">Aucun critère défini pour ce niveau</div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* ── Tab: Pass Rates ───────────────────────────────────────────── */}
          {activeTab === 'passrates' && (
            <div className="p-5 space-y-4">
              <div className="flex items-center justify-between">
                <p className="text-sm text-navy-500">Taux de réussite par niveau de ceinture</p>
                <button onClick={() => {
                  if (history.length === 0) { showToast('Aucune donnée à exporter. Aucun fichier généré.', 'error'); return; }
                  exportCSV(history, 'taux_reussite.csv');
                }}
                  className="flex items-center gap-2 px-3 py-2 rounded-xl text-sm font-600 bg-white border border-navy-200 text-navy-700 hover:bg-navy-50 transition-colors">
                  <Download size={13} /> Exporter
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {passRateStats.map(stat => (
                  <div key={stat.belt} className="bg-white rounded-xl border border-navy-100 p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <p className="text-sm font-700 text-navy-800">{stat.belt}</p>
                      <span className={`text-lg font-700 ${stat.passRate >= 70 ? 'text-green-600' : stat.passRate >= 50 ? 'text-amber-600' : 'text-red-600'}`}>
                        {stat.passRate}%
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-navy-100 overflow-hidden">
                      <div className={`h-full rounded-full transition-all ${stat.passRate >= 70 ? 'bg-green-500' : stat.passRate >= 50 ? 'bg-amber-400' : 'bg-red-400'}`}
                        style={{ width: `${stat.passRate}%` }} />
                    </div>
                    <div className="grid grid-cols-4 gap-2 text-xs">
                      <div className="text-center">
                        <p className="font-700 text-green-700">{stat.passed}</p>
                        <p className="text-navy-400">Reçus</p>
                      </div>
                      <div className="text-center">
                        <p className="font-700 text-red-600">{stat.failed}</p>
                        <p className="text-navy-400">Échoués</p>
                      </div>
                      <div className="text-center">
                        <p className="font-700 text-slate-600">{stat.absent}</p>
                        <p className="text-navy-400">Absents</p>
                      </div>
                      <div className="text-center">
                        <p className="font-700 text-navy-700">{stat.avgScore}</p>
                        <p className="text-navy-400">Moy. score</p>
                      </div>
                    </div>
                    <div className="pt-1 border-t border-navy-100 flex items-center justify-between text-xs text-navy-500">
                      <span>{stat.total} examen(s)</span>
                      <span>{stat.deferred} ajourné(s)</span>
                    </div>
                  </div>
                ))}
              </div>
              {passRateStats.length === 0 && (
                <div className="py-12 text-center text-navy-400 text-sm">Aucune donnée disponible</div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Rule Modal */}
      {ruleModal !== null && (
        <RuleModal
          rule={ruleModal === 'new' ? null : ruleModal}
          onClose={() => setRuleModal(null)}
          onSave={handleSaveRule}
        />
      )}
    </div>
  );
}
