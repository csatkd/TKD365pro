'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { UserCheck, Plus, Search, X, Save, RefreshCw, Pencil, Trash2, CheckCircle2, Clock, AlertCircle, Calendar, Phone, Mail, Shield, ChevronDown, ChevronUp, WifiOff, Wifi, AlertTriangle } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useStaffGuard } from '@/hooks/useStaffGuard';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { validateSummonsForm } from '@/lib/validation';
import { alertOfficialSummons } from '@/lib/emailAlerts';

type SummonsStatus = 'pending' | 'confirmed' | 'declined' | 'absent';

interface Summons {
  id: string;
  competition_id: string;
  official_name: string;
  official_role: string;
  club_or_ligue: string;
  email: string;
  phone: string;
  summons_status: SummonsStatus;
  assigned_tatami: number | null;
  assigned_session: string;
  report_time: string | null;
  confirmed_at: string | null;
  notes: string;
  created_at: string;
}

interface Competition {
  id: string;
  name: string;
  date_start: string;
}

const statusConfig: Record<SummonsStatus, { label: string; color: string; bg: string; icon: React.ElementType }> = {
  pending:   { label: 'En attente',  color: 'text-amber-700',  bg: 'bg-amber-50 border border-amber-200',  icon: Clock },
  confirmed: { label: 'Confirmé',    color: 'text-green-700',  bg: 'bg-green-50 border border-green-200',  icon: CheckCircle2 },
  declined:  { label: 'Décliné',     color: 'text-red-700',    bg: 'bg-red-50 border border-red-200',      icon: X },
  absent:    { label: 'Absent',      color: 'text-navy-500',   bg: 'bg-navy-50 border border-navy-200',    icon: AlertCircle },
};

const ROLES = ['Arbitre Central', 'Arbitre Latéral', 'Juge Poomsae', 'Superviseur', 'Médecin', 'Chronométreur', 'Annonceur', 'Secrétaire', 'Commissaire Sportif', 'Délégué Technique', 'Directeur de Compétition'];
const OFFLINE_KEY = 'tkd365_offline_officials';

function loadOfflineQueue(): Summons[] {
  if (typeof window === 'undefined') return [];
  try { return JSON.parse(localStorage.getItem(OFFLINE_KEY) || '[]'); } catch { return []; }
}
function saveOfflineQueue(items: Summons[]) {
  if (typeof window === 'undefined') return;
  localStorage.setItem(OFFLINE_KEY, JSON.stringify(items));
}

export default function OfficialsManagementPage() {
  const supabase = createClient();
  const { user } = useAuth();
  const { isAuthorized, isLoading: guardLoading } = useStaffGuard();
  const { toasts, addToast, removeToast } = useToast();

  const [summons, setSummons] = useState<Summons[]>([]);
  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [selectedComp, setSelectedComp] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [showModal, setShowModal] = useState(false);
  const [editingSummons, setEditingSummons] = useState<Partial<Summons> | null>(null);
  const [collapsedRoles, setCollapsedRoles] = useState<Record<string, boolean>>({});
  const [viewMode, setViewMode] = useState<'cards' | 'grouped'>('cards');
  const [isOnline, setIsOnline] = useState(true);
  const [offlineQueue, setOfflineQueue] = useState<Summons[]>([]);
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});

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
    const remaining: Summons[] = [];
    for (const item of queue) {
      const { error } = await supabase.from('officials_summons').insert({
        competition_id: item.competition_id,
        official_name: item.official_name,
        official_role: item.official_role,
        club_or_ligue: item.club_or_ligue,
        email: item.email,
        phone: item.phone,
        summons_status: item.summons_status,
        assigned_tatami: item.assigned_tatami,
        assigned_session: item.assigned_session,
        report_time: item.report_time,
        notes: item.notes,
      });
      if (!error) synced++;
      else remaining.push(item);
    }
    saveOfflineQueue(remaining);
    setOfflineQueue(remaining);
    if (synced > 0) {
      addToast({ type: 'success', message: `${synced} convocation(s) synchronisée(s)` });
      fetchData();
    }
  }, []);

  const fetchData = useCallback(async () => {
    setLoading(true);
    const query = supabase.from('officials_summons').select('*').order('created_at', { ascending: false });
    if (selectedComp) query.eq('competition_id', selectedComp);
    const { data, error } = await query;
    if (error) addToast({ type: 'error', message: error.message });
    else setSummons((data as Summons[]) || []);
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

  const saveSummons = async () => {
    if (!editingSummons) return;

    // ── Client-side validation ──────────────────────────────────────────────
    const { valid, errors } = validateSummonsForm({
      competition_id: editingSummons.competition_id || selectedComp,
      official_name: editingSummons.official_name,
      official_role: editingSummons.official_role,
      email: editingSummons.email,
      phone: editingSummons.phone,
      report_time: editingSummons.report_time || undefined,
    });
    if (!valid) {
      setFormErrors(errors);
      addToast({ type: 'error', message: 'Veuillez corriger les erreurs dans le formulaire' });
      return;
    }
    setFormErrors({});

    setSaving(true);
    const payload = {
      competition_id: editingSummons.competition_id || selectedComp || null,
      official_name: editingSummons.official_name || '',
      official_role: editingSummons.official_role || '',
      club_or_ligue: editingSummons.club_or_ligue || '',
      email: editingSummons.email || '',
      phone: editingSummons.phone || '',
      summons_status: editingSummons.summons_status || 'pending',
      assigned_tatami: editingSummons.assigned_tatami || null,
      assigned_session: editingSummons.assigned_session || '',
      report_time: editingSummons.report_time || null,
      notes: editingSummons.notes || '',
    };

    if (!isOnline && !editingSummons.id) {
      const offlineItem = { ...payload, id: `offline_${Date.now()}`, confirmed_at: null, created_at: new Date().toISOString() } as Summons;
      const queue = [...loadOfflineQueue(), offlineItem];
      saveOfflineQueue(queue);
      setOfflineQueue(queue);
      setSaving(false);
      addToast({ type: 'warning', message: 'Convocation sauvegardée hors-ligne' });
      setShowModal(false);
      setEditingSummons(null);
      setFormErrors({});
      return;
    }

    let saveError: { message: string } | null = null;
    if (editingSummons.id && !editingSummons.id.startsWith('offline_')) {
      const { error } = await supabase.from('officials_summons').update(payload).eq('id', editingSummons.id);
      saveError = error;
    } else {
      const { error } = await supabase.from('officials_summons').insert(payload);
      saveError = error;
    }
    setSaving(false);
    if (saveError) {
      addToast({ type: 'error', message: saveError.message });
    } else {
      addToast({ type: 'success', message: 'Convocation sauvegardée' });
      // Send summons email notification
      if (editingSummons.email && editingSummons.official_name) {
        const comp = competitions.find(c => c.id === (editingSummons.competition_id || selectedComp));
        alertOfficialSummons({
          officialName: editingSummons.official_name,
          officialEmail: editingSummons.email,
          officialRole: editingSummons.official_role || '—',
          competitionName: comp?.name || 'Compétition TKD',
          competitionDate: comp?.date_start ? new Date(comp.date_start).toLocaleDateString('fr-FR') : '—',
          competitionLocation: '—',
          reportTime: editingSummons.report_time ? new Date(editingSummons.report_time).toLocaleString('fr-FR') : '—',
          assignedTatami: editingSummons.assigned_tatami ?? undefined,
          assignedSession: editingSummons.assigned_session || undefined,
          assignedBy: user?.email || undefined,
        });
      }
      setShowModal(false);
      setEditingSummons(null);
      setFormErrors({});
      fetchData();
    }
  };

  const updateStatus = async (id: string, status: SummonsStatus) => {
    if (id.startsWith('offline_')) return;
    const { error } = await supabase.from('officials_summons').update({ summons_status: status, confirmed_at: status === 'confirmed' ? new Date().toISOString() : null }).eq('id', id);
    if (error) addToast({ type: 'error', message: error.message });
    else { addToast({ type: 'success', message: 'Statut mis à jour' }); fetchData(); }
  };

  const deleteSummons = async (id: string) => {
    if (id.startsWith('offline_')) {
      const queue = loadOfflineQueue().filter(i => i.id !== id);
      saveOfflineQueue(queue);
      setOfflineQueue(queue);
      addToast({ type: 'success', message: 'Convocation hors-ligne supprimée' });
      return;
    }
    const { error } = await supabase.from('officials_summons').delete().eq('id', id);
    if (error) addToast({ type: 'error', message: error.message });
    else { addToast({ type: 'success', message: 'Convocation supprimée' }); fetchData(); }
  };

  const toggleRole = (role: string) => {
    setCollapsedRoles(prev => ({ ...prev, [role]: !prev[role] }));
  };

  const filtered = summons.filter(s => {
    const matchSearch = !search || s.official_name?.toLowerCase().includes(search.toLowerCase()) || s.official_role?.toLowerCase().includes(search.toLowerCase());
    const matchStatus = statusFilter === 'all' || s.summons_status === statusFilter;
    return matchSearch && matchStatus;
  });

  const stats = {
    total: summons.length,
    confirmed: summons.filter(s => s.summons_status === 'confirmed').length,
    pending: summons.filter(s => s.summons_status === 'pending').length,
    declined: summons.filter(s => s.summons_status === 'declined').length,
  };

  // Group by role for grouped view
  const roleGroups = filtered.reduce((acc, s) => {
    const role = s.official_role || 'Autre';
    if (!acc[role]) acc[role] = [];
    acc[role].push(s);
    return acc;
  }, {} as Record<string, Summons[]>);

  const inputClass = 'w-full px-3.5 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 placeholder-navy-300 focus:outline-none focus:ring-2 focus:ring-primary-300 focus:border-primary-400 transition-all bg-white';
  const inputErrorClass = 'w-full px-3.5 py-2.5 rounded-xl border border-red-400 text-sm text-navy-800 placeholder-navy-300 focus:outline-none focus:ring-2 focus:ring-red-300 focus:border-red-400 transition-all bg-white';

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <div className="gradient-navy relative overflow-hidden">
        <div className="absolute inset-0 opacity-10">
          <div className="absolute top-0 right-0 w-96 h-96 bg-amber-500 rounded-full blur-3xl" />
        </div>
        <div className="relative max-w-screen-2xl mx-auto px-4 lg:px-8 xl:px-10 2xl:px-16 py-8">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <div className="flex items-center gap-3 mb-2">
                <div className="p-2 rounded-xl bg-amber-500/20 border border-amber-500/30">
                  <UserCheck size={20} className="text-amber-300" />
                </div>
                <h1 className="text-2xl lg:text-3xl font-800 text-white">Gestion des Officiels</h1>
              </div>
              <p className="text-navy-300 text-sm">Convocations, staff organisationnel, arbitres, médecins, délégués techniques</p>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-600 ${isOnline ? 'bg-green-500/20 text-green-300 border border-green-500/30' : 'bg-red-500/20 text-red-300 border border-red-500/30'}`}>
                {isOnline ? <Wifi size={12} /> : <WifiOff size={12} />}
                {isOnline ? 'En ligne' : 'Hors-ligne'}
              </span>
              {offlineQueue.length > 0 && (
                <button onClick={syncOfflineQueue} disabled={!isOnline}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-600 bg-amber-500/20 text-amber-300 border border-amber-500/30 hover:bg-amber-500/30 flex-shrink-0">
                  <AlertTriangle size={12} />{offlineQueue.length} en attente
                </button>
              )}
              <select value={selectedComp} onChange={e => setSelectedComp(e.target.value)}
                className="px-3 py-2 rounded-xl border border-white/20 bg-white/10 text-white text-sm focus:outline-none min-w-[180px] sm:min-w-[200px]">
                <option value="">Toutes les compétitions</option>
                {competitions.map(c => <option key={c.id} value={c.id} className="text-navy-800 bg-white">{c.name}</option>)}
              </select>
              <button onClick={() => { setEditingSummons({}); setShowModal(true); }}
                className="flex items-center gap-2 px-4 py-2 rounded-xl bg-amber-500 text-white text-sm font-600 hover:bg-amber-600 transition-all min-h-[40px]">
                <Plus size={14} /><span className="hidden sm:inline">Nouvelle convocation</span><span className="sm:hidden">Ajouter</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      <div className="max-w-screen-2xl mx-auto px-4 lg:px-8 xl:px-10 2xl:px-16 py-6 space-y-4">
        {/* Stats */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {[
            { label: 'Total', value: stats.total, color: 'text-navy-700', bg: 'bg-white' },
            { label: 'Confirmés', value: stats.confirmed, color: 'text-green-700', bg: 'bg-green-50' },
            { label: 'En attente', value: stats.pending, color: 'text-amber-700', bg: 'bg-amber-50' },
            { label: 'Déclinés', value: stats.declined, color: 'text-red-700', bg: 'bg-red-50' },
          ].map(s => (
            <div key={s.label} className={`${s.bg} rounded-2xl border border-navy-100 p-4 text-center`}>
              <div className={`text-2xl font-800 ${s.color}`}>{s.value}</div>
              <div className="text-xs text-navy-500 mt-1">{s.label}</div>
            </div>
          ))}
        </div>

        {/* Filters + View Toggle */}
        <div className="bg-white rounded-2xl border border-navy-100 p-4 flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
            <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Rechercher par nom ou rôle..."
              className="w-full pl-9 pr-4 py-2.5 rounded-xl border border-navy-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary-300 min-h-[44px]" />
          </div>
          <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)}
            className="px-3 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-700 focus:outline-none min-h-[44px]">
            <option value="all">Tous statuts</option>
            <option value="pending">En attente</option>
            <option value="confirmed">Confirmés</option>
            <option value="declined">Déclinés</option>
            <option value="absent">Absents</option>
          </select>
          {/* View mode toggle */}
          <div className="flex rounded-xl border border-navy-200 overflow-hidden">
            <button onClick={() => setViewMode('cards')}
              className={`flex-1 px-3 py-2.5 text-xs font-600 transition-colors min-h-[44px] ${viewMode === 'cards' ? 'bg-navy-800 text-white' : 'text-navy-600 hover:bg-navy-50'}`}>
              Cartes
            </button>
            <button onClick={() => setViewMode('grouped')}
              className={`flex-1 px-3 py-2.5 text-xs font-600 transition-colors min-h-[44px] ${viewMode === 'grouped' ? 'bg-navy-800 text-white' : 'text-navy-600 hover:bg-navy-50'}`}>
              Par rôle
            </button>
          </div>
          <button onClick={fetchData} className="flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-600 hover:bg-navy-50 min-h-[44px]">
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
          </button>
        </div>

        {/* Offline Queue Banner */}
        {offlineQueue.length > 0 && (
          <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <AlertTriangle size={16} className="text-amber-600 flex-shrink-0" />
              <p className="text-sm text-amber-700 font-600">{offlineQueue.length} convocation(s) en attente de synchronisation</p>
            </div>
            <button onClick={syncOfflineQueue} disabled={!isOnline}
              className="px-3 py-1.5 rounded-xl bg-amber-500 text-white text-xs font-600 hover:bg-amber-600 disabled:opacity-50 flex-shrink-0">
              Synchroniser
            </button>
          </div>
        )}

        {/* Cards View */}
        {viewMode === 'cards' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {loading ? (
              <div className="col-span-4 bg-white rounded-2xl border border-navy-100 p-12 text-center text-navy-400">Chargement...</div>
            ) : filtered.length === 0 ? (
              <div className="col-span-4 bg-white rounded-2xl border border-navy-100 p-12 text-center">
                <UserCheck size={40} className="text-navy-200 mx-auto mb-3" />
                <p className="text-navy-500 font-600">Aucune convocation</p>
              </div>
            ) : filtered.map(s => {
              const sc = statusConfig[s.summons_status];
              const StatusIcon = sc.icon;
              return (
                <div key={s.id} className="bg-white rounded-2xl border border-navy-100 p-5 hover:shadow-md transition-all active:scale-[0.99]">
                  <div className="flex items-start justify-between mb-3">
                    <div>
                      <h3 className="font-700 text-navy-800">{s.official_name}</h3>
                      <span className="inline-block mt-1 px-2 py-0.5 rounded-lg bg-amber-50 text-amber-700 text-xs font-600">{s.official_role}</span>
                    </div>
                    <span className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-600 ${sc.bg} ${sc.color}`}>
                      <StatusIcon size={10} />{sc.label}
                    </span>
                  </div>
                  {s.club_or_ligue && <p className="text-xs text-navy-500 mb-2">{s.club_or_ligue}</p>}
                  <div className="space-y-1 text-xs text-navy-500 mb-3">
                    {s.assigned_tatami && <div className="flex items-center gap-1"><Shield size={10} />Tatami {s.assigned_tatami}</div>}
                    {s.assigned_session && <div className="flex items-center gap-1"><Calendar size={10} />{s.assigned_session}</div>}
                    {s.report_time && <div className="flex items-center gap-1"><Clock size={10} />Rapport: {new Date(s.report_time).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}</div>}
                    {s.email && <div className="flex items-center gap-1"><Mail size={10} />{s.email}</div>}
                    {s.phone && <div className="flex items-center gap-1"><Phone size={10} />{s.phone}</div>}
                  </div>
                  <div className="flex gap-1.5">
                    {s.summons_status === 'pending' && (
                      <button onClick={() => updateStatus(s.id, 'confirmed')}
                        className="flex-1 py-2.5 rounded-lg bg-green-50 text-green-600 text-xs font-600 hover:bg-green-100 active:bg-green-100 min-h-[40px]">Confirmer</button>
                    )}
                    <button onClick={() => { setEditingSummons(s); setShowModal(true); }}
                      className="p-2.5 rounded-lg bg-navy-50 text-navy-600 hover:bg-navy-100 min-h-[40px] min-w-[40px] flex items-center justify-center">
                      <Pencil size={13} />
                    </button>
                    <button onClick={() => deleteSummons(s.id)}
                      className="p-2.5 rounded-lg bg-red-50 text-red-500 hover:bg-red-100 min-h-[40px] min-w-[40px] flex items-center justify-center">
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Grouped View — Collapsible by Role */}
        {viewMode === 'grouped' && (
          <div className="space-y-3">
            {loading ? (
              <div className="bg-white rounded-2xl border border-navy-100 p-12 text-center text-navy-400">Chargement...</div>
            ) : Object.keys(roleGroups).length === 0 ? (
              <div className="bg-white rounded-2xl border border-navy-100 p-12 text-center">
                <UserCheck size={40} className="text-navy-200 mx-auto mb-3" />
                <p className="text-navy-500 font-600">Aucune convocation</p>
              </div>
            ) : Object.entries(roleGroups).map(([role, roleSummons]) => {
              const isCollapsed = collapsedRoles[role];
              return (
                <div key={role} className="bg-white rounded-2xl border border-navy-100 overflow-hidden">
                  <button onClick={() => toggleRole(role)}
                    className="w-full bg-navy-50 px-5 py-4 border-b border-navy-100 flex items-center justify-between hover:bg-navy-100 transition-colors active:bg-navy-100 min-h-[56px]">
                    <h3 className="font-700 text-navy-800 flex items-center gap-2">
                      <UserCheck size={16} className="text-amber-500" />{role}
                      <span className="text-xs text-navy-500 font-400">({roleSummons.length})</span>
                    </h3>
                    {isCollapsed ? <ChevronDown size={18} className="text-navy-400" /> : <ChevronUp size={18} className="text-navy-400" />}
                  </button>
                  {!isCollapsed && (
                    <div className="divide-y divide-navy-50">
                      {roleSummons.map(s => {
                        const sc = statusConfig[s.summons_status];
                        const StatusIcon = sc.icon;
                        return (
                          <div key={s.id} className="p-4 flex items-center justify-between gap-3 hover:bg-slate-50 active:bg-slate-50">
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <p className="font-600 text-navy-800 text-sm">{s.official_name}</p>
                                <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-xs font-600 ${sc.bg} ${sc.color}`}>
                                  <StatusIcon size={9} />{sc.label}
                                </span>
                              </div>
                              <div className="flex items-center gap-3 text-xs text-navy-500 mt-1 flex-wrap">
                                {s.club_or_ligue && <span>{s.club_or_ligue}</span>}
                                {s.assigned_tatami && <span>Tatami {s.assigned_tatami}</span>}
                                {s.phone && <span>{s.phone}</span>}
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5 flex-shrink-0">
                              {s.summons_status === 'pending' && (
                                <button onClick={() => updateStatus(s.id, 'confirmed')}
                                  className="px-3 py-2 rounded-lg bg-green-50 text-green-600 text-xs font-600 hover:bg-green-100 min-h-[36px]">✓</button>
                              )}
                              <button onClick={() => { setEditingSummons(s); setShowModal(true); }}
                                className="p-2 rounded-lg bg-navy-50 text-navy-600 hover:bg-navy-100 min-h-[36px] min-w-[36px] flex items-center justify-center">
                                <Pencil size={12} />
                              </button>
                              <button onClick={() => deleteSummons(s.id)}
                                className="p-2 rounded-lg bg-red-50 text-red-500 hover:bg-red-100 min-h-[36px] min-w-[36px] flex items-center justify-center">
                                <Trash2 size={12} />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Modal — slides up from bottom on mobile */}
      {showModal && editingSummons !== null && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white rounded-t-2xl sm:rounded-2xl shadow-2xl w-full sm:max-w-lg max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between p-5 border-b border-navy-100">
              <h2 className="text-lg font-700 text-navy-800">{editingSummons.id ? 'Modifier la convocation' : 'Nouvelle convocation'}</h2>
              <button onClick={() => { setShowModal(false); setEditingSummons(null); }} className="p-2 rounded-xl hover:bg-navy-50 min-h-[40px] min-w-[40px] flex items-center justify-center">
                <X size={18} className="text-navy-500" />
              </button>
            </div>
            <div className="p-5 grid grid-cols-2 gap-4">
              <div className="col-span-2">
                <label className="block text-xs font-600 text-navy-600 mb-1.5">Compétition</label>
                <select value={editingSummons.competition_id || selectedComp || ''} onChange={e => setEditingSummons(p => ({ ...p, competition_id: e.target.value }))} className={inputClass}>
                  <option value="">Sélectionner...</option>
                  {competitions.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </div>
              <div className="col-span-2">
                <label className="block text-xs font-600 text-navy-600 mb-1.5">Nom de l'officiel *</label>
                <input value={editingSummons.official_name || ''} onChange={e => setEditingSummons(p => ({ ...p, official_name: e.target.value }))} className={inputClass} placeholder="Prénom Nom" />
              </div>
              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5">Rôle</label>
                <select value={editingSummons.official_role || ''} onChange={e => setEditingSummons(p => ({ ...p, official_role: e.target.value }))} className={inputClass}>
                  <option value="">Sélectionner...</option>
                  {ROLES.map(r => <option key={r} value={r}>{r}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5">Club / Ligue</label>
                <input value={editingSummons.club_or_ligue || ''} onChange={e => setEditingSummons(p => ({ ...p, club_or_ligue: e.target.value }))} className={inputClass} />
              </div>
              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5">Email</label>
                <input type="email" value={editingSummons.email || ''} onChange={e => setEditingSummons(p => ({ ...p, email: e.target.value }))} className={inputClass} />
              </div>
              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5">Téléphone</label>
                <input value={editingSummons.phone || ''} onChange={e => setEditingSummons(p => ({ ...p, phone: e.target.value }))} className={inputClass} />
              </div>
              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5">Tatami assigné</label>
                <input type="number" value={editingSummons.assigned_tatami || ''} onChange={e => setEditingSummons(p => ({ ...p, assigned_tatami: parseInt(e.target.value) || null }))} className={inputClass} placeholder="N°" />
              </div>
              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5">Session</label>
                <input value={editingSummons.assigned_session || ''} onChange={e => setEditingSummons(p => ({ ...p, assigned_session: e.target.value }))} className={inputClass} placeholder="Ex: Matin" />
              </div>
              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5">Heure de rapport</label>
                <input type="datetime-local" value={editingSummons.report_time ? editingSummons.report_time.slice(0, 16) : ''} onChange={e => setEditingSummons(p => ({ ...p, report_time: e.target.value ? new Date(e.target.value).toISOString() : null }))} className={inputClass} />
              </div>
              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5">Statut</label>
                <select value={editingSummons.summons_status || 'pending'} onChange={e => setEditingSummons(p => ({ ...p, summons_status: e.target.value as SummonsStatus }))} className={inputClass}>
                  <option value="pending">En attente</option>
                  <option value="confirmed">Confirmé</option>
                  <option value="declined">Décliné</option>
                  <option value="absent">Absent</option>
                </select>
              </div>
              <div className="col-span-2">
                <label className="block text-xs font-600 text-navy-600 mb-1.5">Notes</label>
                <textarea value={editingSummons.notes || ''} onChange={e => setEditingSummons(p => ({ ...p, notes: e.target.value }))} className={inputClass + ' resize-none'} rows={2} />
              </div>
            </div>
            <div className="flex justify-end gap-3 p-5 border-t border-navy-100">
              <button onClick={() => { setShowModal(false); setEditingSummons(null); }} className="px-4 py-3 rounded-xl border border-navy-200 text-sm text-navy-600 hover:bg-navy-50 min-h-[44px]">Annuler</button>
              <button onClick={saveSummons} disabled={saving}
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
