'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { AlertTriangle, Plus, Search, X, Save, RefreshCw, Pencil, CheckCircle2, Clock, AlertCircle, Eye, FileText } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useStaffGuard } from '@/hooks/useStaffGuard';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { validateProtestForm } from '@/lib/validation';

export const dynamic = 'force-dynamic';

type ProtestStatus = 'submitted' | 'under_review' | 'accepted' | 'rejected' | 'withdrawn';

interface Protest {
  id: string;
  competition_id: string;
  match_reference: string;
  protesting_club: string;
  protesting_athlete: string;
  protest_reason: string;
  protest_details: string;
  protest_status: ProtestStatus;
  reviewed_by_name: string;
  reviewed_at: string | null;
  resolution_notes: string;
  tatami_number: number | null;
  category_name: string;
  submitted_at: string;
  created_at: string;
}

interface Competition {
  id: string;
  name: string;
}

const statusConfig: Record<ProtestStatus, { label: string; color: string; bg: string; icon: React.ElementType }> = {
  submitted:    { label: 'Soumise',   color: 'text-blue-700',  bg: 'bg-blue-50 border border-blue-200',   icon: FileText },
  under_review: { label: 'En examen', color: 'text-amber-700', bg: 'bg-amber-50 border border-amber-200', icon: Clock },
  accepted:     { label: 'Acceptée',  color: 'text-green-700', bg: 'bg-green-50 border border-green-200', icon: CheckCircle2 },
  rejected:     { label: 'Rejetée',   color: 'text-red-700',   bg: 'bg-red-50 border border-red-200',     icon: X },
  withdrawn:    { label: 'Retirée',   color: 'text-navy-500',  bg: 'bg-navy-50 border border-navy-200',   icon: AlertCircle },
};

const PROTEST_REASONS = [
  'Erreur de score', 'Gam-jeom contesté', 'Décision arbitrale incorrecte',
  'Violation des règles de combat', 'Problème de catégorie', 'Irrégularité de procédure',
  'Comportement antisportif', 'Autre',
];

export default function ProtestsClaimsPage() {
  const supabase = createClient();
  const { user } = useAuth();
  const { isAuthorized, isLoading: guardLoading } = useStaffGuard();
  const { toasts, addToast, removeToast } = useToast();

  const [protests, setProtests] = useState<Protest[]>([]);
  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [selectedComp, setSelectedComp] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [showModal, setShowModal] = useState(false);
  const [editingProtest, setEditingProtest] = useState<Partial<Protest> | null>(null);
  const [viewProtest, setViewProtest] = useState<Protest | null>(null);

  const fetchData = useCallback(async () => {
    setLoading(true);
    const query = supabase.from('match_protests').select('*').order('submitted_at', { ascending: false });
    if (selectedComp) query.eq('competition_id', selectedComp);
    const { data, error } = await query;
    if (error) addToast({ type: 'error', message: error.message });
    else setProtests((data as Protest[]) || []);
    setLoading(false);
  }, [selectedComp]);

  useEffect(() => {
    const fetchComps = async () => {
      const { data } = await supabase.from('competitions').select('id, name').order('date_start', { ascending: false });
      if (data) setCompetitions(data as Competition[]);
    };
    fetchComps();
  }, []);

  useEffect(() => { fetchData(); }, [fetchData]);

  const saveProtest = async () => {
    if (!editingProtest) return;

    // ── Client-side validation ──────────────────────────────────────────────
    const { valid, errors } = validateProtestForm({
      competition_id: editingProtest.competition_id || selectedComp,
      match_reference: editingProtest.match_reference,
      protesting_club: editingProtest.protesting_club,
      protest_reason: editingProtest.protest_reason,
      protest_details: editingProtest.protest_details,
    });
    if (!valid) {
      const firstError = Object.values(errors)[0];
      addToast({ type: 'error', message: firstError || 'Veuillez corriger les erreurs' });
      return;
    }

    setSaving(true);
    const payload = {
      competition_id: editingProtest.competition_id || selectedComp || null,
      match_reference: editingProtest.match_reference || '',
      protesting_club: editingProtest.protesting_club || '',
      protesting_athlete: editingProtest.protesting_athlete || '',
      protest_reason: editingProtest.protest_reason || '',
      protest_details: editingProtest.protest_details || '',
      protest_status: editingProtest.protest_status || 'submitted',
      reviewed_by_name: editingProtest.reviewed_by_name || '',
      resolution_notes: editingProtest.resolution_notes || '',
      tatami_number: editingProtest.tatami_number || null,
      category_name: editingProtest.category_name || '',
      submitted_by: user?.id || null,
    };
    let dbError: unknown;
    if (editingProtest.id) {
      const { error } = await supabase.from('match_protests').update(payload).eq('id', editingProtest.id);
      dbError = error;
    } else {
      const { error } = await supabase.from('match_protests').insert(payload);
      dbError = error;
    }
    setSaving(false);
    if (dbError) addToast({ type: 'error', message: (dbError as any).message });
    else { addToast({ type: 'success', message: 'Réclamation sauvegardée' }); setShowModal(false); setEditingProtest(null); fetchData(); }
  };

  const updateStatus = async (id: string, status: ProtestStatus, resolution?: string) => {
    const { error } = await supabase.from('match_protests').update({
      protest_status: status,
      reviewed_at: new Date().toISOString(),
      reviewed_by_name: user?.email || '',
      resolution_notes: resolution || '',
    }).eq('id', id);
    if (error) addToast({ type: 'error', message: error.message });
    else { addToast({ type: 'success', message: 'Statut mis à jour' }); fetchData(); }
  };

  const filtered = protests.filter(p => {
    const matchSearch = !search || p.protesting_club?.toLowerCase().includes(search.toLowerCase()) || p.protest_reason?.toLowerCase().includes(search.toLowerCase()) || p.match_reference?.toLowerCase().includes(search.toLowerCase());
    const matchStatus = statusFilter === 'all' || p.protest_status === statusFilter;
    return matchSearch && matchStatus;
  });

  const stats = {
    total: protests.length,
    submitted: protests.filter(p => p.protest_status === 'submitted').length,
    under_review: protests.filter(p => p.protest_status === 'under_review').length,
    accepted: protests.filter(p => p.protest_status === 'accepted').length,
    rejected: protests.filter(p => p.protest_status === 'rejected').length,
  };

  const inputClass = 'w-full px-4 py-3 rounded-xl border border-navy-200 text-sm text-navy-800 placeholder-navy-300 focus:outline-none focus:ring-2 focus:ring-primary-300 focus:border-primary-400 transition-all bg-white';

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <div className="gradient-navy relative overflow-hidden">
        <div className="absolute inset-0 opacity-10">
          <div className="absolute top-0 right-0 w-96 h-96 bg-red-500 rounded-full blur-3xl" />
        </div>
        <div className="relative max-w-screen-2xl mx-auto px-4 lg:px-8 xl:px-10 2xl:px-16 py-8">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <div className="flex items-center gap-3 mb-2">
                <div className="p-2 rounded-xl bg-red-500/20 border border-red-500/30">
                  <AlertTriangle size={20} className="text-red-300" />
                </div>
                <h1 className="text-2xl lg:text-3xl font-800 text-white">Module de Réclamations</h1>
              </div>
              <p className="text-navy-300 text-sm">Enregistrement et traitement des recours sur les décisions de combat</p>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <select value={selectedComp} onChange={e => setSelectedComp(e.target.value)}
                className="px-3 py-2 rounded-xl border border-white/20 bg-white/10 text-white text-sm focus:outline-none min-w-[200px]">
                <option value="">Toutes les compétitions</option>
                {competitions.map(c => <option key={c.id} value={c.id} className="text-navy-800 bg-white">{c.name}</option>)}
              </select>
              <button onClick={() => { setEditingProtest({}); setShowModal(true); }}
                className="flex items-center gap-2 px-5 py-3 rounded-xl bg-red-500 text-white text-sm font-700 hover:bg-red-600 transition-all active:scale-95">
                <Plus size={16} /> Nouvelle réclamation
              </button>
            </div>
          </div>
        </div>
      </div>

      <div className="max-w-screen-2xl mx-auto px-4 lg:px-8 xl:px-10 2xl:px-16 py-6 space-y-6">
        {/* Stats — touch-friendly large cards */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-4">
          {[
            { label: 'Total', value: stats.total, color: 'text-navy-700', bg: 'bg-white' },
            { label: 'Soumises', value: stats.submitted, color: 'text-blue-700', bg: 'bg-blue-50' },
            { label: 'En examen', value: stats.under_review, color: 'text-amber-700', bg: 'bg-amber-50' },
            { label: 'Acceptées', value: stats.accepted, color: 'text-green-700', bg: 'bg-green-50' },
            { label: 'Rejetées', value: stats.rejected, color: 'text-red-700', bg: 'bg-red-50' },
          ].map(s => (
            <div key={s.label} className={`${s.bg} rounded-2xl border border-navy-100 p-5 text-center cursor-pointer hover:shadow-md transition-all active:scale-95`}
              onClick={() => setStatusFilter(s.label === 'Total' ? 'all' : s.label.toLowerCase().replace(' ', '_').replace('ées', 'ed').replace('ée', 'ed').replace('ises', 'itted').replace('ise', 'itted'))}>
              <div className={`text-3xl font-900 ${s.color}`}>{s.value}</div>
              <div className="text-xs text-navy-500 mt-1 font-600">{s.label}</div>
            </div>
          ))}
        </div>

        {/* Filters */}
        <div className="bg-white rounded-2xl border border-navy-100 p-4 flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
            <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Club, raison, référence match..."
              className="w-full pl-9 pr-4 py-3 rounded-xl border border-navy-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary-300" />
          </div>
          <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)} className="px-4 py-3 rounded-xl border border-navy-200 text-sm text-navy-700 focus:outline-none">
            <option value="all">Tous statuts</option>
            <option value="submitted">Soumises</option>
            <option value="under_review">En examen</option>
            <option value="accepted">Acceptées</option>
            <option value="rejected">Rejetées</option>
          </select>
          <button onClick={fetchData} className="flex items-center gap-2 px-5 py-3 rounded-xl border border-navy-200 text-sm text-navy-600 hover:bg-navy-50 active:scale-95">
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
          </button>
        </div>

        {/* Cards layout for touch — replaces table on mobile, table on desktop */}
        <div className="block sm:hidden space-y-3">
          {loading ? (
            <div className="bg-white rounded-2xl border border-navy-100 p-8 text-center text-navy-400">Chargement...</div>
          ) : filtered.length === 0 ? (
            <div className="bg-white rounded-2xl border border-navy-100 p-10 text-center">
              <AlertTriangle size={32} className="text-navy-200 mx-auto mb-2" />
              <p className="text-navy-400 text-sm">Aucune réclamation</p>
            </div>
          ) : filtered.map(p => {
            const sc = statusConfig[p.protest_status];
            const StatusIcon = sc.icon;
            return (
              <div key={p.id} className="bg-white rounded-2xl border border-navy-100 p-5 space-y-3">
                <div className="flex items-start justify-between">
                  <div>
                    <div className="font-700 text-navy-800">{p.protesting_club}</div>
                    <div className="text-sm text-navy-500">{p.protesting_athlete}</div>
                  </div>
                  <span className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-700 ${sc.bg} ${sc.color}`}>
                    <StatusIcon size={11} />{sc.label}
                  </span>
                </div>
                <div className="text-sm text-navy-700 font-600">{p.protest_reason}</div>
                <div className="flex items-center gap-2 text-xs text-navy-400">
                  <span>{p.match_reference || '—'}</span>
                  {p.tatami_number && <span>· T{p.tatami_number}</span>}
                  {p.category_name && <span>· {p.category_name}</span>}
                </div>
                {/* Touch action buttons */}
                <div className="flex gap-2 pt-1">
                  <button onClick={() => setViewProtest(p)}
                    className="flex-1 py-2.5 rounded-xl bg-navy-50 text-navy-600 text-sm font-600 hover:bg-navy-100 active:scale-95 flex items-center justify-center gap-1.5">
                    <Eye size={14} />Voir
                  </button>
                  {p.protest_status === 'submitted' && (
                    <button onClick={() => updateStatus(p.id, 'under_review')}
                      className="flex-1 py-2.5 rounded-xl bg-amber-50 text-amber-700 text-sm font-600 hover:bg-amber-100 active:scale-95 flex items-center justify-center gap-1.5">
                      <Clock size={14} />Examiner
                    </button>
                  )}
                  {p.protest_status === 'under_review' && (
                    <>
                      <button onClick={() => updateStatus(p.id, 'accepted', 'Réclamation acceptée')}
                        className="flex-1 py-2.5 rounded-xl bg-green-50 text-green-700 text-sm font-600 hover:bg-green-100 active:scale-95 flex items-center justify-center gap-1.5">
                        <CheckCircle2 size={14} />Accepter
                      </button>
                      <button onClick={() => updateStatus(p.id, 'rejected', 'Réclamation rejetée')}
                        className="flex-1 py-2.5 rounded-xl bg-red-50 text-red-700 text-sm font-600 hover:bg-red-100 active:scale-95 flex items-center justify-center gap-1.5">
                        <X size={14} />Rejeter
                      </button>
                    </>
                  )}
                  <button onClick={() => { setEditingProtest(p); setShowModal(true); }}
                    className="py-2.5 px-4 rounded-xl bg-navy-50 text-navy-600 text-sm font-600 hover:bg-navy-100 active:scale-95">
                    <Pencil size={14} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {/* Desktop table */}
        <div className="hidden sm:block bg-white rounded-2xl border border-navy-100 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-navy-50 border-b border-navy-100">
                <tr>
                  {['Réf. Match', 'Club / Athlète', 'Catégorie', 'Raison', 'Tatami', 'Statut', 'Actions'].map(h => (
                    <th key={h} className="px-4 py-3.5 text-left text-xs font-700 text-navy-600 uppercase tracking-wide">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-navy-50">
                {loading ? (
                  <tr><td colSpan={7} className="px-4 py-12 text-center text-navy-400">Chargement...</td></tr>
                ) : filtered.length === 0 ? (
                  <tr><td colSpan={7} className="px-4 py-12 text-center">
                    <AlertTriangle size={32} className="text-navy-200 mx-auto mb-2" />
                    <p className="text-navy-400 text-sm">Aucune réclamation</p>
                  </td></tr>
                ) : filtered.map(p => {
                  const sc = statusConfig[p.protest_status];
                  const StatusIcon = sc.icon;
                  return (
                    <tr key={p.id} className="hover:bg-slate-50 transition-colors">
                      <td className="px-4 py-3.5">
                        <div className="font-600 text-navy-800">{p.match_reference || '—'}</div>
                        <div className="text-xs text-navy-400">{new Date(p.submitted_at || p.created_at).toLocaleDateString('fr-FR')}</div>
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="font-600 text-navy-700">{p.protesting_club}</div>
                        <div className="text-xs text-navy-400">{p.protesting_athlete}</div>
                      </td>
                      <td className="px-4 py-3.5">
                        <span className="px-2 py-0.5 rounded-lg bg-primary-50 text-primary-700 text-xs font-600">{p.category_name || '—'}</span>
                      </td>
                      <td className="px-4 py-3.5 text-navy-600 text-xs max-w-[200px] truncate">{p.protest_reason}</td>
                      <td className="px-4 py-3.5 text-navy-600">{p.tatami_number ? `T${p.tatami_number}` : '—'}</td>
                      <td className="px-4 py-3.5">
                        <span className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-600 ${sc.bg} ${sc.color}`}>
                          <StatusIcon size={10} />{sc.label}
                        </span>
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="flex items-center gap-1.5">
                          <button onClick={() => setViewProtest(p)} title="Voir détails"
                            className="p-2 rounded-lg bg-navy-50 text-navy-600 hover:bg-navy-100 active:scale-95">
                            <Eye size={14} />
                          </button>
                          {p.protest_status === 'submitted' && (
                            <button onClick={() => updateStatus(p.id, 'under_review')}
                              className="p-2 rounded-lg bg-amber-50 text-amber-600 hover:bg-amber-100 active:scale-95" title="Mettre en examen">
                              <Clock size={14} />
                            </button>
                          )}
                          {p.protest_status === 'under_review' && (
                            <>
                              <button onClick={() => updateStatus(p.id, 'accepted', 'Réclamation acceptée')}
                                className="p-2 rounded-lg bg-green-50 text-green-600 hover:bg-green-100 active:scale-95" title="Accepter">
                                <CheckCircle2 size={14} />
                              </button>
                              <button onClick={() => updateStatus(p.id, 'rejected', 'Réclamation rejetée')}
                                className="p-2 rounded-lg bg-red-50 text-red-600 hover:bg-red-100 active:scale-95" title="Rejeter">
                                <X size={14} />
                              </button>
                            </>
                          )}
                          <button onClick={() => { setEditingProtest(p); setShowModal(true); }}
                            className="p-2 rounded-lg bg-navy-50 text-navy-600 hover:bg-navy-100 active:scale-95">
                            <Pencil size={14} />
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
      </div>

      {/* Create/Edit Modal */}
      {showModal && editingProtest !== null && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between p-6 border-b border-navy-100">
              <h2 className="text-lg font-700 text-navy-800">{editingProtest.id ? 'Modifier la réclamation' : 'Nouvelle réclamation'}</h2>
              <button onClick={() => { setShowModal(false); setEditingProtest(null); }} className="p-2.5 rounded-xl hover:bg-navy-50">
                <X size={20} className="text-navy-500" />
              </button>
            </div>
            <div className="p-6 grid grid-cols-2 gap-4">
              <div className="col-span-2">
                <label className="block text-xs font-600 text-navy-600 mb-1.5">Compétition</label>
                <select value={editingProtest.competition_id || selectedComp || ''} onChange={e => setEditingProtest(p => ({ ...p, competition_id: e.target.value }))} className={inputClass}>
                  <option value="">Sélectionner...</option>
                  {competitions.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5">Réf. Match</label>
                <input value={editingProtest.match_reference || ''} onChange={e => setEditingProtest(p => ({ ...p, match_reference: e.target.value }))} className={inputClass} placeholder="Ex: M-042" />
              </div>
              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5">N° Tatami</label>
                <input type="number" value={editingProtest.tatami_number || ''} onChange={e => setEditingProtest(p => ({ ...p, tatami_number: parseInt(e.target.value) }))} className={inputClass} placeholder="1" />
              </div>
              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5">Club réclamant *</label>
                <input value={editingProtest.protesting_club || ''} onChange={e => setEditingProtest(p => ({ ...p, protesting_club: e.target.value }))} className={inputClass} placeholder="Nom du club" />
              </div>
              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5">Athlète concerné</label>
                <input value={editingProtest.protesting_athlete || ''} onChange={e => setEditingProtest(p => ({ ...p, protesting_athlete: e.target.value }))} className={inputClass} placeholder="Nom athlète" />
              </div>
              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5">Catégorie</label>
                <input value={editingProtest.category_name || ''} onChange={e => setEditingProtest(p => ({ ...p, category_name: e.target.value }))} className={inputClass} placeholder="Ex: Senior H -80kg" />
              </div>
              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5">Raison *</label>
                <select value={editingProtest.protest_reason || ''} onChange={e => setEditingProtest(p => ({ ...p, protest_reason: e.target.value }))} className={inputClass}>
                  <option value="">Sélectionner...</option>
                  {PROTEST_REASONS.map(r => <option key={r} value={r}>{r}</option>)}
                </select>
              </div>
              <div className="col-span-2">
                <label className="block text-xs font-600 text-navy-600 mb-1.5">Détails de la réclamation</label>
                <textarea value={editingProtest.protest_details || ''} onChange={e => setEditingProtest(p => ({ ...p, protest_details: e.target.value }))} rows={3} className={inputClass} placeholder="Description détaillée..." />
              </div>
              {editingProtest.id && (
                <>
                  <div>
                    <label className="block text-xs font-600 text-navy-600 mb-1.5">Statut</label>
                    <select value={editingProtest.protest_status || 'submitted'} onChange={e => setEditingProtest(p => ({ ...p, protest_status: e.target.value as ProtestStatus }))} className={inputClass}>
                      <option value="submitted">Soumise</option>
                      <option value="under_review">En examen</option>
                      <option value="accepted">Acceptée</option>
                      <option value="rejected">Rejetée</option>
                      <option value="withdrawn">Retirée</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-600 text-navy-600 mb-1.5">Examiné par</label>
                    <input value={editingProtest.reviewed_by_name || ''} onChange={e => setEditingProtest(p => ({ ...p, reviewed_by_name: e.target.value }))} className={inputClass} placeholder="Nom du responsable" />
                  </div>
                  <div className="col-span-2">
                    <label className="block text-xs font-600 text-navy-600 mb-1.5">Notes de résolution</label>
                    <textarea value={editingProtest.resolution_notes || ''} onChange={e => setEditingProtest(p => ({ ...p, resolution_notes: e.target.value }))} rows={2} className={inputClass} placeholder="Décision et justification..." />
                  </div>
                </>
              )}
            </div>
            <div className="flex justify-end gap-3 p-6 border-t border-navy-100">
              <button onClick={() => { setShowModal(false); setEditingProtest(null); }} className="px-5 py-3 rounded-xl border border-navy-200 text-sm text-navy-600 hover:bg-navy-50 active:scale-95">Annuler</button>
              <button onClick={saveProtest} disabled={saving}
                className="flex items-center gap-2 px-6 py-3 rounded-xl bg-red-500 text-white text-sm font-700 hover:bg-red-600 disabled:opacity-60 active:scale-95">
                <Save size={15} />{saving ? 'Sauvegarde...' : 'Sauvegarder'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* View Detail Modal */}
      {viewProtest && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg">
            <div className="flex items-center justify-between p-6 border-b border-navy-100">
              <h2 className="text-lg font-700 text-navy-800">Détail de la réclamation</h2>
              <button onClick={() => setViewProtest(null)} className="p-2.5 rounded-xl hover:bg-navy-50"><X size={20} className="text-navy-500" /></button>
            </div>
            <div className="p-6 space-y-4">
              <div className="grid grid-cols-2 gap-3 text-sm">
                <div><span className="text-navy-500">Match:</span> <span className="font-600 text-navy-800">{viewProtest.match_reference || '—'}</span></div>
                <div><span className="text-navy-500">Tatami:</span> <span className="font-600 text-navy-800">{viewProtest.tatami_number ? `T${viewProtest.tatami_number}` : '—'}</span></div>
                <div><span className="text-navy-500">Club:</span> <span className="font-600 text-navy-800">{viewProtest.protesting_club}</span></div>
                <div><span className="text-navy-500">Catégorie:</span> <span className="font-600 text-navy-800">{viewProtest.category_name || '—'}</span></div>
              </div>
              <div>
                <p className="text-xs font-600 text-navy-500 mb-1">Raison</p>
                <p className="text-sm text-navy-800 font-600">{viewProtest.protest_reason}</p>
              </div>
              {viewProtest.protest_details && (
                <div>
                  <p className="text-xs font-600 text-navy-500 mb-1">Détails</p>
                  <p className="text-sm text-navy-700 bg-navy-50 rounded-xl p-3">{viewProtest.protest_details}</p>
                </div>
              )}
              {viewProtest.resolution_notes && (
                <div>
                  <p className="text-xs font-600 text-navy-500 mb-1">Résolution</p>
                  <p className="text-sm text-navy-700 bg-green-50 rounded-xl p-3">{viewProtest.resolution_notes}</p>
                  {viewProtest.reviewed_by_name && <p className="text-xs text-navy-400 mt-1">Par: {viewProtest.reviewed_by_name}</p>}
                </div>
              )}
              {/* Touch action buttons in detail view */}
              <div className="flex gap-3 pt-2">
                {viewProtest.protest_status === 'submitted' && (
                  <button onClick={() => { updateStatus(viewProtest.id, 'under_review'); setViewProtest(null); }}
                    className="flex-1 py-3 rounded-xl bg-amber-50 text-amber-700 text-sm font-700 hover:bg-amber-100 active:scale-95 flex items-center justify-center gap-2">
                    <Clock size={15} />Mettre en examen
                  </button>
                )}
                {viewProtest.protest_status === 'under_review' && (
                  <>
                    <button onClick={() => { updateStatus(viewProtest.id, 'accepted', 'Acceptée'); setViewProtest(null); }}
                      className="flex-1 py-3 rounded-xl bg-green-50 text-green-700 text-sm font-700 hover:bg-green-100 active:scale-95 flex items-center justify-center gap-2">
                      <CheckCircle2 size={15} />Accepter
                    </button>
                    <button onClick={() => { updateStatus(viewProtest.id, 'rejected', 'Rejetée'); setViewProtest(null); }}
                      className="flex-1 py-3 rounded-xl bg-red-50 text-red-700 text-sm font-700 hover:bg-red-100 active:scale-95 flex items-center justify-center gap-2">
                      <X size={15} />Rejeter
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
