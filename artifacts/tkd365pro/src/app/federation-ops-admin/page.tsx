'use client';
import { formatCurrencyXOF } from '@/lib/countryProfile';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { Settings, Building2, DollarSign, Shield, Layers, Search, RefreshCw, Lock, Unlock } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useStaffGuard } from '@/hooks/useStaffGuard';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import Icon from '@/components/ui/AppIcon';


type AdminTab = 'events' | 'clubs' | 'fees' | 'staff' | 'bulk';

interface Club {
  id: string;
  name: string;
  code: string;
  status: string;
  members_count: number;
  president: string;
  email: string;
  phone: string;
}

interface StaffMember {
  id: string;
  full_name: string;
  email: string;
  role: string;
  position: string;
  entity_name: string;
  status: string;
  perm_manage_athletes: boolean;
  perm_manage_competitions: boolean;
  perm_manage_grades: boolean;
  perm_manage_clubs: boolean;
  perm_manage_staff: boolean;
  perm_view_reports: boolean;
  perm_export_data: boolean;
}

interface FeeRule {
  id: string;
  label: string;
  fee_type: string;
  amount_due: number;
  amount_paid: number;
  payment_status: string;
  due_date: string | null;
}

export default function FederationOpsAdminPage() {
  const supabase = createClient();
  const { user, role } = useAuth();
  const { isAuthorized, isLoading: guardLoading } = useStaffGuard(['federation', 'ligue']);
  const { toasts, addToast, removeToast } = useToast();

  const [activeTab, setActiveTab] = useState<AdminTab>('events');
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState('');

  // Clubs state
  const [clubs, setClubs] = useState<Club[]>([]);
  const [editingClub, setEditingClub] = useState<Club | null>(null);

  // Staff state
  const [staff, setStaff] = useState<StaffMember[]>([]);
  const [editingStaff, setEditingStaff] = useState<StaffMember | null>(null);

  // Fee rules state
  const [feeRules, setFeeRules] = useState<FeeRule[]>([]);

  // Events state
  const [events, setEvents] = useState<any[]>([]);

  // Bulk state
  const [bulkAction, setBulkAction] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkTarget, setBulkTarget] = useState<'clubs' | 'staff'>('clubs');

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const [eventsRes, clubsRes, staffRes, feesRes] = await Promise.all([
        supabase.from('tkd_events').select('*').order('date_start', { ascending: false }).limit(20),
        supabase.from('clubs').select('*').order('name'),
        supabase.from('federation_staff').select('*').order('full_name'),
        supabase.from('participation_fees').select('*').order('created_at', { ascending: false }).limit(30),
      ]);
      if (eventsRes.data) setEvents(eventsRes.data);
      if (clubsRes.data) setClubs(clubsRes.data);
      if (staffRes.data) setStaff(staffRes.data);
      if (feesRes.data) setFeeRules(feesRes.data);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchData(); }, [fetchData]);

  // Real-time subscriptions
  useEffect(() => {
    const ch1 = supabase.channel('ops-admin-clubs').on('postgres_changes', { event: '*', schema: 'public', table: 'clubs' }, fetchData).subscribe();
    const ch2 = supabase.channel('ops-admin-staff').on('postgres_changes', { event: '*', schema: 'public', table: 'federation_staff' }, fetchData).subscribe();
    const ch3 = supabase.channel('ops-admin-fees').on('postgres_changes', { event: '*', schema: 'public', table: 'participation_fees' }, fetchData).subscribe();
    return () => { supabase.removeChannel(ch1); supabase.removeChannel(ch2); supabase.removeChannel(ch3); };
  }, []);

  const updateClubStatus = async (id: string, status: string) => {
    const { error } = await supabase.from('clubs').update({ status }).eq('id', id);
    if (error) addToast({ type: 'error', message: error.message });
    else { addToast({ type: 'success', message: 'Statut du club mis à jour' }); fetchData(); }
  };

  const updateStaffPermission = async (id: string, perm: string, value: boolean) => {
    const { error } = await supabase.from('federation_staff').update({ [perm]: value }).eq('id', id);
    if (error) addToast({ type: 'error', message: error.message });
    else { addToast({ type: 'success', message: 'Permission mise à jour' }); fetchData(); }
  };

  const updateFeeStatus = async (id: string, payment_status: string) => {
    const { error } = await supabase.from('participation_fees').update({ payment_status }).eq('id', id);
    if (error) addToast({ type: 'error', message: error.message });
    else { addToast({ type: 'success', message: 'Statut de paiement mis à jour' }); fetchData(); }
  };

  const handleBulkAction = async () => {
    if (!bulkAction || !selectedIds.length) return;
    const table = bulkTarget === 'clubs' ? 'clubs' : 'federation_staff';
    let updatePayload: any = {};
    if (bulkAction === 'activate') updatePayload = { status: 'actif' };
    else if (bulkAction === 'suspend') updatePayload = { status: 'suspendu' };
    else if (bulkAction === 'deactivate') updatePayload = { status: 'inactif' };

    const { error } = await supabase.from(table).update(updatePayload).in('id', selectedIds);
    if (error) addToast({ type: 'error', message: error.message });
    else {
      addToast({ type: 'success', message: `${selectedIds.length} enregistrement(s) mis à jour` });
      setSelectedIds([]);
      setBulkAction('');
      fetchData();
    }
  };

  const filteredClubs = clubs.filter(c => c.name?.toLowerCase().includes(search.toLowerCase()) || c.code?.toLowerCase().includes(search.toLowerCase()));
  const filteredStaff = staff.filter(s => s.full_name?.toLowerCase().includes(search.toLowerCase()) || s.email?.toLowerCase().includes(search.toLowerCase()));
  const filteredFees = feeRules.filter(f => f.label?.toLowerCase().includes(search.toLowerCase()));
  const filteredEvents = events.filter(e => e.title?.toLowerCase().includes(search.toLowerCase()));

  const tabs: { key: AdminTab; label: string; icon: React.ElementType; count?: number }[] = [
    { key: 'events', label: 'Événements', icon: Layers, count: events.length },
    { key: 'clubs', label: 'Clubs', icon: Building2, count: clubs.length },
    { key: 'fees', label: 'Frais & Règles', icon: DollarSign, count: feeRules.length },
    { key: 'staff', label: 'Permissions Staff', icon: Shield, count: staff.length },
    { key: 'bulk', label: 'Opérations en masse', icon: Layers },
  ];

  const statusBadge = (status: string) => {
    const map: Record<string, string> = {
      actif: 'bg-green-100 text-green-700',
      inactif: 'bg-gray-100 text-gray-600',
      suspendu: 'bg-red-100 text-red-700',
      publié: 'bg-blue-100 text-blue-700',
      brouillon: 'bg-yellow-100 text-yellow-700',
      'en cours': 'bg-orange-100 text-orange-700',
      terminé: 'bg-navy-100 text-navy-600',
    };
    return map[status] || 'bg-gray-100 text-gray-600';
  };

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      {/* Header */}
      <div className="gradient-navy relative overflow-hidden">
        <div className="absolute inset-0 opacity-10">
          <div className="absolute top-0 left-1/4 w-96 h-96 bg-primary-500 rounded-full blur-3xl" />
        </div>
        <div className="relative max-w-screen-2xl mx-auto px-4 lg:px-8 xl:px-10 2xl:px-16 py-8">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <div className="flex items-center gap-3 mb-2">
                <div className="p-2 rounded-xl bg-primary-500/20 border border-primary-500/30">
                  <Settings size={20} className="text-primary-300" />
                </div>
                <h1 className="text-2xl lg:text-3xl font-800 text-white">Admin Opérationnel Fédération</h1>
              </div>
              <p className="text-navy-300 text-sm">Gestion des événements, clubs, frais, permissions et opérations en masse</p>
            </div>
            <button onClick={fetchData} className="flex items-center gap-2 px-4 py-2 rounded-xl bg-white/10 border border-white/20 text-white text-sm font-600 hover:bg-white/20 transition-all">
              <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
              Actualiser
            </button>
          </div>
        </div>
      </div>

      <div className="max-w-screen-2xl mx-auto px-4 lg:px-8 xl:px-10 2xl:px-16 py-6">
        {/* Tabs */}
        <div className="flex flex-wrap gap-2 mb-6">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.key}
                onClick={() => setActiveTab(tab.key)}
                className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-600 transition-all ${activeTab === tab.key ? 'bg-primary-600 text-white shadow-sm' : 'bg-white text-navy-600 border border-navy-200 hover:bg-navy-50'}`}
              >
                <Icon size={15} />
                {tab.label}
                {tab.count !== undefined && (
                  <span className={`px-1.5 py-0.5 rounded-full text-xs ${activeTab === tab.key ? 'bg-white/20 text-white' : 'bg-navy-100 text-navy-600'}`}>{tab.count}</span>
                )}
              </button>
            );
          })}
        </div>

        {/* Search */}
        <div className="relative mb-4">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
          <input
            type="text"
            placeholder="Rechercher..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-9 pr-4 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white"
          />
        </div>

        {/* ── Events Tab ── */}
        {activeTab === 'events' && (
          <div className="bg-white rounded-2xl border border-navy-100 overflow-hidden">
            <div className="px-5 py-4 border-b border-navy-100 flex items-center justify-between">
              <h2 className="font-700 text-navy-800">Gestion des Événements</h2>
              <span className="text-xs text-navy-400">{filteredEvents.length} événements</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[700px]">
                <thead className="bg-navy-50">
                  <tr>
                    {['Titre', 'Type', 'Statut', 'Date début', 'Niveau', 'Participants', 'Actions'].map(h => (
                      <th key={h} className="px-4 py-3 text-left text-xs font-700 text-navy-500 uppercase tracking-wide">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-navy-50">
                  {filteredEvents.map((ev) => (
                    <tr key={ev.id} className="hover:bg-navy-50/50 transition-colors">
                      <td className="px-4 py-3 text-sm font-600 text-navy-800">{ev.title}</td>
                      <td className="px-4 py-3 text-sm text-navy-600">{ev.event_type}</td>
                      <td className="px-4 py-3">
                        <span className={`px-2 py-0.5 rounded-full text-xs font-600 ${statusBadge(ev.event_status)}`}>{ev.event_status}</span>
                      </td>
                      <td className="px-4 py-3 text-sm text-navy-600">{ev.date_start}</td>
                      <td className="px-4 py-3 text-sm text-navy-600">{ev.event_level}</td>
                      <td className="px-4 py-3 text-sm text-navy-600">{ev.participants_count}/{ev.participant_limit}</td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1">
                          {['brouillon', 'publié', 'annulé'].map(s => (
                            <button key={s} onClick={() => supabase.from('tkd_events').update({ event_status: s }).eq('id', ev.id).then(() => fetchData())}
                              className={`px-2 py-1 rounded text-xs font-600 transition-colors ${ev.event_status === s ? 'bg-primary-100 text-primary-700' : 'bg-navy-50 text-navy-500 hover:bg-navy-100'}`}>
                              {s}
                            </button>
                          ))}
                        </div>
                      </td>
                    </tr>
                  ))}
                  {filteredEvents.length === 0 && (
                    <tr><td colSpan={7} className="px-4 py-8 text-center text-sm text-navy-400">Aucun événement trouvé</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* ── Clubs Tab ── */}
        {activeTab === 'clubs' && (
          <div className="bg-white rounded-2xl border border-navy-100 overflow-hidden">
            <div className="px-5 py-4 border-b border-navy-100 flex items-center justify-between">
              <h2 className="font-700 text-navy-800">Gestion des Clubs</h2>
              <span className="text-xs text-navy-400">{filteredClubs.length} clubs</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[700px]">
                <thead className="bg-navy-50">
                  <tr>
                    {['Club', 'Code', 'Président', 'Membres', 'Statut', 'Actions'].map(h => (
                      <th key={h} className="px-4 py-3 text-left text-xs font-700 text-navy-500 uppercase tracking-wide">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-navy-50">
                  {filteredClubs.map((club) => (
                    <tr key={club.id} className="hover:bg-navy-50/50 transition-colors">
                      <td className="px-4 py-3">
                        <p className="text-sm font-600 text-navy-800">{club.name}</p>
                        <p className="text-xs text-navy-400">{club.email}</p>
                      </td>
                      <td className="px-4 py-3 text-sm font-mono text-navy-600">{club.code}</td>
                      <td className="px-4 py-3 text-sm text-navy-600">{club.president}</td>
                      <td className="px-4 py-3 text-sm text-navy-600">{club.members_count}</td>
                      <td className="px-4 py-3">
                        <span className={`px-2 py-0.5 rounded-full text-xs font-600 ${statusBadge(club.status)}`}>{club.status}</span>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1">
                          {['actif', 'suspendu', 'inactif'].map(s => (
                            <button key={s} onClick={() => updateClubStatus(club.id, s)}
                              className={`px-2 py-1 rounded text-xs font-600 transition-colors ${club.status === s ? 'bg-primary-100 text-primary-700' : 'bg-navy-50 text-navy-500 hover:bg-navy-100'}`}>
                              {s}
                            </button>
                          ))}
                        </div>
                      </td>
                    </tr>
                  ))}
                  {filteredClubs.length === 0 && (
                    <tr><td colSpan={6} className="px-4 py-8 text-center text-sm text-navy-400">Aucun club trouvé</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* ── Fees Tab ── */}
        {activeTab === 'fees' && (
          <div className="bg-white rounded-2xl border border-navy-100 overflow-hidden">
            <div className="px-5 py-4 border-b border-navy-100 flex items-center justify-between">
              <h2 className="font-700 text-navy-800">Frais & Règles de Paiement</h2>
              <span className="text-xs text-navy-400">{filteredFees.length} entrées</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[600px]">
                <thead className="bg-navy-50">
                  <tr>
                    {['Libellé', 'Type', 'Montant dû', 'Montant payé', 'Statut', 'Échéance', 'Actions'].map(h => (
                      <th key={h} className="px-4 py-3 text-left text-xs font-700 text-navy-500 uppercase tracking-wide">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-navy-50">
                  {filteredFees.map((fee) => (
                    <tr key={fee.id} className="hover:bg-navy-50/50 transition-colors">
                      <td className="px-4 py-3 text-sm font-600 text-navy-800">{fee.label}</td>
                      <td className="px-4 py-3 text-xs text-navy-500">{fee.fee_type}</td>
                      <td className="px-4 py-3 text-sm font-700 text-navy-800">{formatCurrencyXOF(fee.amount_due)}</td>
                      <td className="px-4 py-3 text-sm text-green-700 font-600">{formatCurrencyXOF(fee.amount_paid)}</td>
                      <td className="px-4 py-3">
                        <span className={`px-2 py-0.5 rounded-full text-xs font-600 ${fee.payment_status === 'payé' ? 'bg-green-100 text-green-700' : fee.payment_status === 'en_attente' ? 'bg-yellow-100 text-yellow-700' : 'bg-gray-100 text-gray-600'}`}>
                          {fee.payment_status}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-xs text-navy-500">{fee.due_date || '—'}</td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1">
                          {['en_attente', 'payé', 'exonéré'].map(s => (
                            <button key={s} onClick={() => updateFeeStatus(fee.id, s)}
                              className={`px-2 py-1 rounded text-xs font-600 transition-colors ${fee.payment_status === s ? 'bg-primary-100 text-primary-700' : 'bg-navy-50 text-navy-500 hover:bg-navy-100'}`}>
                              {s}
                            </button>
                          ))}
                        </div>
                      </td>
                    </tr>
                  ))}
                  {filteredFees.length === 0 && (
                    <tr><td colSpan={7} className="px-4 py-8 text-center text-sm text-navy-400">Aucun frais trouvé</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* ── Staff Permissions Tab ── */}
        {activeTab === 'staff' && (
          <div className="bg-white rounded-2xl border border-navy-100 overflow-hidden">
            <div className="px-5 py-4 border-b border-navy-100 flex items-center justify-between">
              <h2 className="font-700 text-navy-800">Permissions du Staff</h2>
              <span className="text-xs text-navy-400">{filteredStaff.length} membres</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[900px]">
                <thead className="bg-navy-50">
                  <tr>
                    <th className="px-4 py-3 text-left text-xs font-700 text-navy-500 uppercase tracking-wide">Membre</th>
                    <th className="px-4 py-3 text-left text-xs font-700 text-navy-500 uppercase tracking-wide">Rôle</th>
                    <th className="px-4 py-3 text-center text-xs font-700 text-navy-500 uppercase tracking-wide">Athlètes</th>
                    <th className="px-4 py-3 text-center text-xs font-700 text-navy-500 uppercase tracking-wide">Compétitions</th>
                    <th className="px-4 py-3 text-center text-xs font-700 text-navy-500 uppercase tracking-wide">Grades</th>
                    <th className="px-4 py-3 text-center text-xs font-700 text-navy-500 uppercase tracking-wide">Clubs</th>
                    <th className="px-4 py-3 text-center text-xs font-700 text-navy-500 uppercase tracking-wide">Staff</th>
                    <th className="px-4 py-3 text-center text-xs font-700 text-navy-500 uppercase tracking-wide">Rapports</th>
                    <th className="px-4 py-3 text-center text-xs font-700 text-navy-500 uppercase tracking-wide">Export</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-navy-50">
                  {filteredStaff.map((s) => {
                    const perms = [
                      { key: 'perm_manage_athletes', val: s.perm_manage_athletes },
                      { key: 'perm_manage_competitions', val: s.perm_manage_competitions },
                      { key: 'perm_manage_grades', val: s.perm_manage_grades },
                      { key: 'perm_manage_clubs', val: s.perm_manage_clubs },
                      { key: 'perm_manage_staff', val: s.perm_manage_staff },
                      { key: 'perm_view_reports', val: s.perm_view_reports },
                      { key: 'perm_export_data', val: s.perm_export_data },
                    ];
                    return (
                      <tr key={s.id} className="hover:bg-navy-50/50 transition-colors">
                        <td className="px-4 py-3">
                          <p className="text-sm font-600 text-navy-800">{s.full_name}</p>
                          <p className="text-xs text-navy-400">{s.email}</p>
                        </td>
                        <td className="px-4 py-3">
                          <span className="px-2 py-0.5 rounded-full text-xs font-600 bg-blue-100 text-blue-700">{s.role}</span>
                        </td>
                        {perms.map((p) => (
                          <td key={p.key} className="px-4 py-3 text-center">
                            <button
                              onClick={() => updateStaffPermission(s.id, p.key, !p.val)}
                              className={`p-1.5 rounded-lg transition-colors ${p.val ? 'bg-green-100 text-green-600 hover:bg-green-200' : 'bg-gray-100 text-gray-400 hover:bg-gray-200'}`}
                            >
                              {p.val ? <Unlock size={14} /> : <Lock size={14} />}
                            </button>
                          </td>
                        ))}
                      </tr>
                    );
                  })}
                  {filteredStaff.length === 0 && (
                    <tr><td colSpan={9} className="px-4 py-8 text-center text-sm text-navy-400">Aucun membre du staff trouvé</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* ── Bulk Operations Tab ── */}
        {activeTab === 'bulk' && (
          <div className="space-y-6">
            <div className="bg-white rounded-2xl border border-navy-100 p-6">
              <h2 className="font-700 text-navy-800 mb-4">Opérations en Masse</h2>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
                <div>
                  <label className="block text-xs font-600 text-navy-600 mb-1.5">Cible</label>
                  <select value={bulkTarget} onChange={(e) => { setBulkTarget(e.target.value as any); setSelectedIds([]); }}
                    className="w-full px-3 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white">
                    <option value="clubs">Clubs</option>
                    <option value="staff">Staff</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-600 text-navy-600 mb-1.5">Action</label>
                  <select value={bulkAction} onChange={(e) => setBulkAction(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white">
                    <option value="">Choisir une action...</option>
                    <option value="activate">Activer</option>
                    <option value="suspend">Suspendre</option>
                    <option value="deactivate">Désactiver</option>
                  </select>
                </div>
                <div className="flex items-end">
                  <button
                    onClick={handleBulkAction}
                    disabled={!bulkAction || !selectedIds.length}
                    className="w-full px-4 py-2.5 rounded-xl bg-primary-600 text-white text-sm font-600 hover:bg-primary-700 disabled:opacity-40 disabled:cursor-not-allowed transition-all"
                  >
                    Appliquer ({selectedIds.length} sélectionné{selectedIds.length !== 1 ? 's' : ''})
                  </button>
                </div>
              </div>

              {/* Selection list */}
              <div className="border border-navy-100 rounded-xl overflow-hidden">
                <div className="bg-navy-50 px-4 py-2 flex items-center justify-between">
                  <span className="text-xs font-700 text-navy-600">{bulkTarget === 'clubs' ? 'Clubs' : 'Staff'}</span>
                  <button onClick={() => setSelectedIds(bulkTarget === 'clubs' ? clubs.map(c => c.id) : staff.map(s => s.id))}
                    className="text-xs text-primary-600 hover:underline font-600">Tout sélectionner</button>
                </div>
                <div className="max-h-64 overflow-y-auto divide-y divide-navy-50">
                  {(bulkTarget === 'clubs' ? clubs : staff).map((item: any) => (
                    <label key={item.id} className="flex items-center gap-3 px-4 py-2.5 hover:bg-navy-50 cursor-pointer">
                      <input type="checkbox" checked={selectedIds.includes(item.id)}
                        onChange={(e) => setSelectedIds(prev => e.target.checked ? [...prev, item.id] : prev.filter(id => id !== item.id))}
                        className="rounded border-navy-300 text-primary-600 focus:ring-primary-300" />
                      <span className="text-sm text-navy-700">{item.name || item.full_name}</span>
                      <span className={`ml-auto px-2 py-0.5 rounded-full text-xs font-600 ${statusBadge(item.status)}`}>{item.status}</span>
                    </label>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
