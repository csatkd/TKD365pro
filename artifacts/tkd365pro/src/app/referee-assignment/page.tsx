'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { Shield, Plus, Search, X, Save, RefreshCw, Pencil, Trash2, ChevronDown, ChevronUp, WifiOff, Wifi, AlertTriangle } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useRefereeGuard } from '@/hooks/useRefereeGuard';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { validateRefereeAssignmentForm } from '@/lib/validation';

interface RefereeAssignment {
  id: string;
  competition_id: string;
  referee_id: string | null;
  referee_name: string;
  referee_role: string;
  tatami_number: number | null;
  session_label: string;
  assignment_status: string;
  rotation_order: number;
  notes: string;
  created_at: string;
}

interface Competition {
  id: string;
  name: string;
  date_start: string;
}

const REFEREE_ROLES = ['Arbitre Central', 'Arbitre Latéral 1', 'Arbitre Latéral 2', 'Juge Poomsae', 'Superviseur', 'Arbitre de Table'];
const SESSIONS = ['Matin — Session 1', 'Matin — Session 2', 'Après-midi — Session 1', 'Après-midi — Session 2', 'Soirée'];
const OFFLINE_KEY = 'tkd365_offline_referee_assignments';

const statusConfig: Record<string, { label: string; color: string; bg: string }> = {
  assigned:   { label: 'Assigné',    color: 'text-blue-700',   bg: 'bg-blue-50 border border-blue-200' },
  confirmed:  { label: 'Confirmé',   color: 'text-green-700',  bg: 'bg-green-50 border border-green-200' },
  completed:  { label: 'Terminé',    color: 'text-navy-600',   bg: 'bg-navy-50 border border-navy-200' },
  cancelled:  { label: 'Annulé',     color: 'text-red-700',    bg: 'bg-red-50 border border-red-200' },
};

function loadOfflineQueue(): RefereeAssignment[] {
  if (typeof window === 'undefined') return [];
  try { return JSON.parse(localStorage.getItem(OFFLINE_KEY) || '[]'); } catch { return []; }
}
function saveOfflineQueue(items: RefereeAssignment[]) {
  if (typeof window === 'undefined') return;
  localStorage.setItem(OFFLINE_KEY, JSON.stringify(items));
}

export default function RefereeAssignmentPage() {
  const supabase = createClient();
  const { user } = useAuth();
  const { isAuthorized, isLoading: guardLoading } = useRefereeGuard();
  const { toasts, addToast, removeToast } = useToast();

  const [assignments, setAssignments] = useState<RefereeAssignment[]>([]);
  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [selectedComp, setSelectedComp] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState('');
  const [tatamiFilter, setTatamiFilter] = useState<string>('all');
  const [showModal, setShowModal] = useState(false);
  const [editingAssignment, setEditingAssignment] = useState<Partial<RefereeAssignment> | null>(null);
  const [collapsedTatamis, setCollapsedTatamis] = useState<Record<number, boolean>>({});
  const [isOnline, setIsOnline] = useState(true);
  const [offlineQueue, setOfflineQueue] = useState<RefereeAssignment[]>([]);

  // Online/offline detection
  useEffect(() => {
    const handleOnline = () => { setIsOnline(true); syncOfflineQueue(); };
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    setIsOnline(navigator.onLine);
    setOfflineQueue(loadOfflineQueue());
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  const syncOfflineQueue = useCallback(async () => {
    const queue = loadOfflineQueue();
    if (queue.length === 0) return;
    let synced = 0;
    const remaining: RefereeAssignment[] = [];
    for (const item of queue) {
      const { error } = await supabase.from('referee_assignments').insert({
        competition_id: item.competition_id,
        referee_name: item.referee_name,
        referee_role: item.referee_role,
        tatami_number: item.tatami_number,
        session_label: item.session_label,
        assignment_status: item.assignment_status,
        rotation_order: item.rotation_order,
        notes: item.notes,
      });
      if (!error) synced++;
      else remaining.push(item);
    }
    saveOfflineQueue(remaining);
    setOfflineQueue(remaining);
    if (synced > 0) {
      addToast({ type: 'success', message: `${synced} affectation(s) synchronisée(s)` });
      fetchData();
    }
  }, []);

  const fetchData = useCallback(async () => {
    setLoading(true);
    const query = supabase.from('referee_assignments').select('*').order('tatami_number').order('rotation_order');
    if (selectedComp) query.eq('competition_id', selectedComp);
    const { data, error } = await query;
    if (error) addToast({ type: 'error', message: error.message });
    else setAssignments((data as RefereeAssignment[]) || []);
    setLoading(false);
  }, [selectedComp]);

  useEffect(() => {
    const fetchComps = async () => {
      const { data } = await supabase.from('competitions').select('id, name, date_start').order('date_start', { ascending: false });
      if (data) setCompetitions(data as Competition[]);
    };
    fetchComps();
  }, []);

  useEffect(() => { fetchData(); }, [fetchData]);

  const saveAssignment = async () => {
    if (!editingAssignment) return;

    // ── Client-side validation ──────────────────────────────────────────────
    const { valid, errors } = validateRefereeAssignmentForm({
      competition_id: editingAssignment.competition_id || selectedComp,
      referee_name: editingAssignment.referee_name,
      referee_role: editingAssignment.referee_role,
      tatami_number: editingAssignment.tatami_number,
      session_label: editingAssignment.session_label,
    });
    if (!valid) {
      const firstError = Object.values(errors)[0];
      addToast({ type: 'error', message: firstError || 'Veuillez corriger les erreurs' });
      return;
    }

    setSaving(true);
    const payload = {
      competition_id: editingAssignment.competition_id || selectedComp || null,
      referee_name: editingAssignment.referee_name || '',
      referee_role: editingAssignment.referee_role || '',
      tatami_number: editingAssignment.tatami_number || null,
      session_label: editingAssignment.session_label || '',
      assignment_status: editingAssignment.assignment_status || 'assigned',
      rotation_order: editingAssignment.rotation_order || 1,
      notes: editingAssignment.notes || '',
    };

    if (!isOnline && !editingAssignment.id) {
      const offlineItem = { ...payload, id: `offline_${Date.now()}`, created_at: new Date().toISOString() } as RefereeAssignment;
      const queue = [...loadOfflineQueue(), offlineItem];
      saveOfflineQueue(queue);
      setOfflineQueue(queue);
      setSaving(false);
      addToast({ type: 'warning', message: 'Affectation sauvegardée hors-ligne' });
      setShowModal(false);
      setEditingAssignment(null);
      return;
    }

    let supabaseError: unknown;
    if (editingAssignment.id && !editingAssignment.id.startsWith('offline_')) {
      const { error } = await supabase.from('referee_assignments').update(payload).eq('id', editingAssignment.id);
      supabaseError = error;
    } else {
      const { error } = await supabase.from('referee_assignments').insert(payload);
      supabaseError = error;
    }
    setSaving(false);
    if (supabaseError) addToast({ type: 'error', message: (supabaseError as { message: string }).message });
    else { addToast({ type: 'success', message: 'Affectation sauvegardée' }); setShowModal(false); setEditingAssignment(null); fetchData(); }
  };

  const deleteAssignment = async (id: string) => {
    if (id.startsWith('offline_')) {
      const queue = loadOfflineQueue().filter(i => i.id !== id);
      saveOfflineQueue(queue);
      setOfflineQueue(queue);
      addToast({ type: 'success', message: 'Affectation hors-ligne supprimée' });
      return;
    }
    const { error } = await supabase.from('referee_assignments').delete().eq('id', id);
    if (error) addToast({ type: 'error', message: error.message });
    else { addToast({ type: 'success', message: 'Affectation supprimée' }); fetchData(); }
  };

  const toggleTatami = (tatami: number) => {
    setCollapsedTatamis(prev => ({ ...prev, [tatami]: !prev[tatami] }));
  };

  const filtered = assignments.filter(a => {
    const matchSearch = !search || a.referee_name?.toLowerCase().includes(search.toLowerCase()) || a.referee_role?.toLowerCase().includes(search.toLowerCase());
    const matchTatami = tatamiFilter === 'all' || String(a.tatami_number) === tatamiFilter;
    return matchSearch && matchTatami;
  });

  const tatamiNumbers = [...new Set(assignments.map(a => a.tatami_number).filter(Boolean))].sort() as number[];
  const groupedByTatami = tatamiNumbers.reduce((acc, t) => {
    acc[t] = filtered.filter(a => a.tatami_number === t);
    return acc;
  }, {} as Record<number, RefereeAssignment[]>);

  const inputClass = 'w-full px-3.5 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 placeholder-navy-300 focus:outline-none focus:ring-2 focus:ring-primary-300 focus:border-primary-400 transition-all bg-white';

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <div className="gradient-navy relative overflow-hidden">
        <div className="absolute inset-0 opacity-10">
          <div className="absolute bottom-0 left-0 w-96 h-96 bg-amber-500 rounded-full blur-3xl" />
        </div>
        <div className="relative max-w-screen-2xl mx-auto px-4 lg:px-8 xl:px-10 2xl:px-16 py-8">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <div className="flex items-center gap-3 mb-2">
                <div className="p-2 rounded-xl bg-amber-500/20 border border-amber-500/30">
                  <Shield size={20} className="text-amber-300" />
                </div>
                <h1 className="text-2xl lg:text-3xl font-800 text-white">Affectation des Arbitres</h1>
              </div>
              <p className="text-navy-300 text-sm">Planification des rotations d'arbitres par aire de combat et par session</p>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              {/* Online/offline indicator */}
              <span className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-600 ${isOnline ? 'bg-green-500/20 text-green-300 border border-green-500/30' : 'bg-red-500/20 text-red-300 border border-red-500/30'}`}>
                {isOnline ? <Wifi size={12} /> : <WifiOff size={12} />}
                {isOnline ? 'En ligne' : 'Hors-ligne'}
              </span>
              {offlineQueue.length > 0 && (
                <button onClick={syncOfflineQueue}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-600 bg-amber-500/20 text-amber-300 border border-amber-500/30 hover:bg-amber-500/30">
                  <AlertTriangle size={12} />{offlineQueue.length} en attente
                </button>
              )}
              <select value={selectedComp} onChange={e => setSelectedComp(e.target.value)}
                className="px-3 py-2 rounded-xl border border-white/20 bg-white/10 text-white text-sm focus:outline-none min-w-[180px] sm:min-w-[200px]">
                <option value="">Toutes les compétitions</option>
                {competitions.map(c => <option key={c.id} value={c.id} className="text-navy-800 bg-white">{c.name}</option>)}
              </select>
              <button onClick={() => { setEditingAssignment({}); setShowModal(true); }}
                className="flex items-center gap-2 px-4 py-2 rounded-xl bg-amber-500 text-white text-sm font-600 hover:bg-amber-600 transition-all min-h-[40px]">
                <Plus size={14} /><span className="hidden sm:inline">Nouvelle affectation</span><span className="sm:hidden">Ajouter</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      <div className="max-w-screen-2xl mx-auto px-4 lg:px-8 xl:px-10 2xl:px-16 py-6 space-y-4">
        {/* Filters */}
        <div className="bg-white rounded-2xl border border-navy-100 p-4 flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
            <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Rechercher par arbitre ou rôle..."
              className="w-full pl-9 pr-4 py-2.5 rounded-xl border border-navy-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary-300 min-h-[44px]" />
          </div>
          <select value={tatamiFilter} onChange={e => setTatamiFilter(e.target.value)}
            className="px-3 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-700 focus:outline-none min-h-[44px]">
            <option value="all">Tous les tatamis</option>
            {tatamiNumbers.map(t => <option key={t} value={String(t)}>Tatami {t}</option>)}
          </select>
          <button onClick={fetchData} className="flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-600 hover:bg-navy-50 min-h-[44px]">
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
          </button>
        </div>

        {/* Offline Queue Banner */}
        {offlineQueue.length > 0 && (
          <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <AlertTriangle size={16} className="text-amber-600 flex-shrink-0" />
              <p className="text-sm text-amber-700 font-600">{offlineQueue.length} affectation(s) en attente de synchronisation</p>
            </div>
            <button onClick={syncOfflineQueue} disabled={!isOnline}
              className="px-3 py-1.5 rounded-xl bg-amber-500 text-white text-xs font-600 hover:bg-amber-600 disabled:opacity-50 flex-shrink-0">
              Synchroniser
            </button>
          </div>
        )}

        {/* Grouped by Tatami — Collapsible */}
        {loading ? (
          <div className="bg-white rounded-2xl border border-navy-100 p-12 text-center text-navy-400">Chargement...</div>
        ) : Object.keys(groupedByTatami).length === 0 && offlineQueue.length === 0 ? (
          <div className="bg-white rounded-2xl border border-navy-100 p-12 text-center">
            <Shield size={40} className="text-navy-200 mx-auto mb-3" />
            <p className="text-navy-500 font-600">Aucune affectation d'arbitre</p>
            <p className="text-navy-400 text-sm mt-1">Créez des affectations pour planifier les rotations</p>
          </div>
        ) : (
          <div className="space-y-3">
            {Object.entries(groupedByTatami).map(([tatami, tatAssignments]) => {
              const tatamiNum = Number(tatami);
              const isCollapsed = collapsedTatamis[tatamiNum];
              return (
                <div key={tatami} className="bg-white rounded-2xl border border-navy-100 overflow-hidden">
                  {/* Collapsible Header — touch-friendly */}
                  <button
                    onClick={() => toggleTatami(tatamiNum)}
                    className="w-full bg-navy-50 px-5 py-4 border-b border-navy-100 flex items-center justify-between hover:bg-navy-100 transition-colors active:bg-navy-100 min-h-[56px]">
                    <h3 className="font-700 text-navy-800 flex items-center gap-2">
                      <Shield size={16} className="text-amber-500" />Tatami {tatami}
                      <span className="text-xs text-navy-500 font-400">({tatAssignments.length} arbitre{tatAssignments.length > 1 ? 's' : ''})</span>
                    </h3>
                    {isCollapsed ? <ChevronDown size={18} className="text-navy-400" /> : <ChevronUp size={18} className="text-navy-400" />}
                  </button>

                  {!isCollapsed && (
                    <>
                      {/* Mobile card view */}
                      <div className="sm:hidden divide-y divide-navy-50">
                        {tatAssignments.map(a => {
                          const sc = statusConfig[a.assignment_status] || statusConfig.assigned;
                          return (
                            <div key={a.id} className="p-4">
                              <div className="flex items-start justify-between mb-2">
                                <div>
                                  <p className="font-700 text-navy-800">{a.referee_name}</p>
                                  <span className="inline-block mt-1 px-2 py-0.5 rounded-lg bg-amber-50 text-amber-700 text-xs font-600">{a.referee_role}</span>
                                </div>
                                <span className={`px-2 py-0.5 rounded-lg text-xs font-600 ${sc.bg} ${sc.color}`}>{sc.label}</span>
                              </div>
                              <div className="flex items-center gap-3 text-xs text-navy-500 mb-3">
                                {a.session_label && <span>{a.session_label}</span>}
                                <span className="w-5 h-5 rounded-full bg-navy-100 text-navy-700 text-xs font-700 inline-flex items-center justify-center">{a.rotation_order}</span>
                              </div>
                              <div className="flex gap-2">
                                <button onClick={() => { setEditingAssignment(a); setShowModal(true); }}
                                  className="flex-1 py-2.5 rounded-xl bg-navy-50 text-navy-600 text-xs font-600 hover:bg-navy-100 active:bg-navy-100 min-h-[40px]">
                                  Modifier
                                </button>
                                <button onClick={() => deleteAssignment(a.id)}
                                  className="px-4 py-2.5 rounded-xl bg-red-50 text-red-500 text-xs font-600 hover:bg-red-100 active:bg-red-100 min-h-[40px]">
                                  Supprimer
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>

                      {/* Desktop table view */}
                      <div className="hidden sm:block overflow-x-auto">
                        <table className="w-full text-sm">
                          <thead className="bg-navy-50/50">
                            <tr>
                              {['Arbitre', 'Rôle', 'Session', 'Rotation', 'Statut', 'Actions'].map(h => (
                                <th key={h} className="px-4 py-2.5 text-left text-xs font-700 text-navy-600 uppercase tracking-wide">{h}</th>
                              ))}
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-navy-50">
                            {tatAssignments.map(a => {
                              const sc = statusConfig[a.assignment_status] || statusConfig.assigned;
                              return (
                                <tr key={a.id} className="hover:bg-slate-50">
                                  <td className="px-4 py-3 font-600 text-navy-800">{a.referee_name}</td>
                                  <td className="px-4 py-3">
                                    <span className="px-2 py-0.5 rounded-lg bg-amber-50 text-amber-700 text-xs font-600">{a.referee_role}</span>
                                  </td>
                                  <td className="px-4 py-3 text-navy-600 text-xs">{a.session_label || '—'}</td>
                                  <td className="px-4 py-3 text-center">
                                    <span className="w-6 h-6 rounded-full bg-navy-100 text-navy-700 text-xs font-700 inline-flex items-center justify-center">{a.rotation_order}</span>
                                  </td>
                                  <td className="px-4 py-3">
                                    <span className={`px-2 py-0.5 rounded-lg text-xs font-600 ${sc.bg} ${sc.color}`}>{sc.label}</span>
                                  </td>
                                  <td className="px-4 py-3">
                                    <div className="flex items-center gap-1">
                                      <button onClick={() => { setEditingAssignment(a); setShowModal(true); }}
                                        className="p-1.5 rounded-lg bg-navy-50 text-navy-600 hover:bg-navy-100">
                                        <Pencil size={12} />
                                      </button>
                                      <button onClick={() => deleteAssignment(a.id)}
                                        className="p-1.5 rounded-lg bg-red-50 text-red-500 hover:bg-red-100">
                                        <Trash2 size={12} />
                                      </button>
                                    </div>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    </>
                  )}
                </div>
              );
            })}

            {/* Offline queue items */}
            {offlineQueue.length > 0 && (
              <div className="bg-amber-50 rounded-2xl border border-amber-200 overflow-hidden">
                <div className="bg-amber-100 px-5 py-3 border-b border-amber-200 flex items-center gap-2">
                  <WifiOff size={14} className="text-amber-600" />
                  <h3 className="font-700 text-amber-800 text-sm">Affectations hors-ligne ({offlineQueue.length})</h3>
                </div>
                <div className="divide-y divide-amber-100">
                  {offlineQueue.map(a => (
                    <div key={a.id} className="p-4 flex items-center justify-between gap-3">
                      <div>
                        <p className="font-600 text-navy-800 text-sm">{a.referee_name}</p>
                        <p className="text-xs text-navy-500">{a.referee_role} · Tatami {a.tatami_number || '—'}</p>
                      </div>
                      <button onClick={() => deleteAssignment(a.id)}
                        className="p-1.5 rounded-lg bg-red-50 text-red-500 hover:bg-red-100">
                        <Trash2 size={12} />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Modal */}
      {showModal && editingAssignment !== null && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white rounded-t-2xl sm:rounded-2xl shadow-2xl w-full sm:max-w-lg max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between p-5 border-b border-navy-100">
              <h2 className="text-lg font-700 text-navy-800">{editingAssignment.id ? 'Modifier l\'affectation' : 'Nouvelle affectation'}</h2>
              <button onClick={() => { setShowModal(false); setEditingAssignment(null); }} className="p-2 rounded-xl hover:bg-navy-50 min-h-[40px] min-w-[40px] flex items-center justify-center">
                <X size={18} className="text-navy-500" />
              </button>
            </div>
            <div className="p-5 grid grid-cols-2 gap-4">
              <div className="col-span-2">
                <label className="block text-xs font-600 text-navy-600 mb-1.5">Compétition</label>
                <select value={editingAssignment.competition_id || selectedComp || ''} onChange={e => setEditingAssignment(p => ({ ...p, competition_id: e.target.value }))} className={inputClass}>
                  <option value="">Sélectionner...</option>
                  {competitions.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </div>
              <div className="col-span-2">
                <label className="block text-xs font-600 text-navy-600 mb-1.5">Nom de l'arbitre *</label>
                <input value={editingAssignment.referee_name || ''} onChange={e => setEditingAssignment(p => ({ ...p, referee_name: e.target.value }))} className={inputClass} placeholder="Prénom Nom" />
              </div>
              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5">Rôle</label>
                <select value={editingAssignment.referee_role || ''} onChange={e => setEditingAssignment(p => ({ ...p, referee_role: e.target.value }))} className={inputClass}>
                  <option value="">Sélectionner...</option>
                  {REFEREE_ROLES.map(r => <option key={r} value={r}>{r}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5">N° Tatami</label>
                <input type="number" value={editingAssignment.tatami_number || ''} onChange={e => setEditingAssignment(p => ({ ...p, tatami_number: parseInt(e.target.value) || null }))} className={inputClass} placeholder="1" />
              </div>
              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5">Session</label>
                <select value={editingAssignment.session_label || ''} onChange={e => setEditingAssignment(p => ({ ...p, session_label: e.target.value }))} className={inputClass}>
                  <option value="">Sélectionner...</option>
                  {SESSIONS.map(s => <option key={s} value={s}>{s}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5">Ordre de rotation</label>
                <input type="number" value={editingAssignment.rotation_order || 1} onChange={e => setEditingAssignment(p => ({ ...p, rotation_order: parseInt(e.target.value) || 1 }))} className={inputClass} />
              </div>
              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5">Statut</label>
                <select value={editingAssignment.assignment_status || 'assigned'} onChange={e => setEditingAssignment(p => ({ ...p, assignment_status: e.target.value }))} className={inputClass}>
                  <option value="assigned">Assigné</option>
                  <option value="confirmed">Confirmé</option>
                  <option value="completed">Terminé</option>
                  <option value="cancelled">Annulé</option>
                </select>
              </div>
              <div className="col-span-2">
                <label className="block text-xs font-600 text-navy-600 mb-1.5">Notes</label>
                <textarea value={editingAssignment.notes || ''} onChange={e => setEditingAssignment(p => ({ ...p, notes: e.target.value }))} className={inputClass + ' resize-none'} rows={2} />
              </div>
            </div>
            <div className="flex justify-end gap-3 p-5 border-t border-navy-100">
              <button onClick={() => { setShowModal(false); setEditingAssignment(null); }} className="px-4 py-3 rounded-xl border border-navy-200 text-sm text-navy-600 hover:bg-navy-50 min-h-[44px]">Annuler</button>
              <button onClick={saveAssignment} disabled={saving}
                className="flex items-center gap-2 px-5 py-3 rounded-xl bg-amber-500 text-white text-sm font-600 hover:bg-amber-600 disabled:opacity-60 min-h-[44px]">
                <Save size={14} />{saving ? 'Sauvegarde...' : 'Enregistrer'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
