'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { Users, BookOpen, Link2, BarChart2, Search, Plus, X, RefreshCw, Shield, CheckCircle2, Clock, XCircle, Edit2, Trash2, Award, Calendar, MapPin, UserCheck, AlertCircle,  } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useClubGuard } from '@/hooks/useClubGuard';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import RoleGettingStarted from '@/components/RoleGettingStarted';

// ─── Types ────────────────────────────────────────────────────────────────────

type MemberStatus = 'actif' | 'inactif' | 'suspendu' | 'en_attente';
type FormationStatus = 'planifiée' | 'en cours' | 'terminée' | 'annulée';
type AffiliationStatus = 'active' | 'expirée' | 'en_attente' | 'suspendue';
type ActiveTab = 'overview' | 'members' | 'formations' | 'affiliations';

interface ClubMember {
  id: string;
  clubId: string | null;
  userId: string | null;
  fullName: string;
  email: string | null;
  phone: string | null;
  beltGrade: string;
  memberStatus: MemberStatus;
  licenseNo: string | null;
  gender: string | null;
  joinedAt: string | null;
  notes: string | null;
  createdAt: string;
}

interface ClubFormation {
  id: string;
  clubId: string | null;
  organizerId: string | null;
  title: string;
  formationType: string;
  formationStatus: FormationStatus;
  formationDate: string | null;
  startTime: string | null;
  endTime: string | null;
  location: string | null;
  maxParticipants: number;
  registeredCount: number;
  description: string | null;
  createdAt: string;
}

interface ClubAffiliation {
  id: string;
  clubId: string | null;
  ligueId: string | null;
  affiliationYear: number;
  affiliationStatus: AffiliationStatus;
  affiliationDate: string | null;
  expiryDate: string | null;
  licenseCount: number;
  feePaid: boolean;
  notes: string | null;
  createdAt: string;
  ligue?: { id: string; name: string } | null;
}

interface ClubInfo {
  id: string;
  name: string;
  city: string | null;
  region: string | null;
}

interface MemberFormData {
  fullName: string;
  email: string;
  phone: string;
  beltGrade: string;
  memberStatus: MemberStatus;
  licenseNo: string;
  gender: string;
  joinedAt: string;
  notes: string;
}

// ─── Config ───────────────────────────────────────────────────────────────────

const memberStatusConfig: Record<MemberStatus, { label: string; color: string; bg: string; dot: string; icon: React.ElementType }> = {
  actif:      { label: 'Actif',      color: 'text-green-700',  bg: 'bg-green-100',  dot: 'bg-green-500',  icon: CheckCircle2 },
  inactif:    { label: 'Inactif',    color: 'text-navy-600',   bg: 'bg-navy-100',   dot: 'bg-navy-400',   icon: XCircle },
  suspendu:   { label: 'Suspendu',   color: 'text-red-700',    bg: 'bg-red-100',    dot: 'bg-red-500',    icon: AlertCircle },
  en_attente: { label: 'En attente', color: 'text-amber-700',  bg: 'bg-amber-100',  dot: 'bg-amber-500',  icon: Clock },
};

const formationStatusConfig: Record<FormationStatus, { label: string; color: string; bg: string; dot: string }> = {
  'planifiée': { label: 'Planifiée',  color: 'text-blue-700',   bg: 'bg-blue-100',   dot: 'bg-blue-500' },
  'en cours':  { label: 'En cours',   color: 'text-green-700',  bg: 'bg-green-100',  dot: 'bg-green-500' },
  'terminée':  { label: 'Terminée',   color: 'text-navy-600',   bg: 'bg-navy-100',   dot: 'bg-navy-400' },
  'annulée':   { label: 'Annulée',    color: 'text-red-700',    bg: 'bg-red-100',    dot: 'bg-red-500' },
};

const affiliationStatusConfig: Record<AffiliationStatus, { label: string; color: string; bg: string; dot: string }> = {
  active:      { label: 'Active',      color: 'text-green-700',  bg: 'bg-green-100',  dot: 'bg-green-500' },
  expirée:     { label: 'Expirée',     color: 'text-red-700',    bg: 'bg-red-100',    dot: 'bg-red-500' },
  en_attente:  { label: 'En attente',  color: 'text-amber-700',  bg: 'bg-amber-100',  dot: 'bg-amber-500' },
  suspendue:   { label: 'Suspendue',   color: 'text-navy-600',   bg: 'bg-navy-100',   dot: 'bg-navy-400' },
};

const beltColors: Record<string, string> = {
  blanche: 'bg-gray-100 text-gray-700',
  jaune:   'bg-yellow-100 text-yellow-700',
  orange:  'bg-orange-100 text-orange-700',
  verte:   'bg-green-100 text-green-700',
  bleue:   'bg-blue-100 text-blue-700',
  rouge:   'bg-red-100 text-red-700',
  noire:   'bg-gray-800 text-white',
};

const ALLOWED_ROLES = ['club', 'federation', 'ligue'];

const tabs: { key: ActiveTab; label: string; icon: React.ElementType }[] = [
  { key: 'overview',     label: "Vue d'ensemble", icon: BarChart2 },
  { key: 'members',      label: 'Membres',         icon: Users },
  { key: 'formations',   label: 'Formations',      icon: BookOpen },
  { key: 'affiliations', label: 'Affiliations',    icon: Link2 },
];

const defaultMemberForm: MemberFormData = {
  fullName: '', email: '', phone: '', beltGrade: 'blanche',
  memberStatus: 'actif', licenseNo: '', gender: 'M', joinedAt: '', notes: '',
};

// ─── Component ────────────────────────────────────────────────────────────────

export default function ClubDashboardPage() {
  const { user, profile, loading: authLoading, isSuperAdmin } = useAuth();
  const { isAuthorized, isLoading: guardLoading } = useClubGuard();
  const supabase = createClient();
  const { toasts, removeToast, success: toastSuccess, error: toastError } = useToast();

  const [activeTab, setActiveTab] = useState<ActiveTab>('overview');
  const [clubInfo, setClubInfo] = useState<ClubInfo | null>(null);
  const [members, setMembers] = useState<ClubMember[]>([]);
  const [formations, setFormations] = useState<ClubFormation[]>([]);
  const [affiliations, setAffiliations] = useState<ClubAffiliation[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<MemberStatus | 'all'>('all');
  const [showMemberForm, setShowMemberForm] = useState(false);
  const [editingMember, setEditingMember] = useState<ClubMember | null>(null);
  const [memberForm, setMemberForm] = useState<MemberFormData>(defaultMemberForm);
  const [savingMember, setSavingMember] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const isAllowed = !authLoading && (isSuperAdmin || (profile && ALLOWED_ROLES.includes(profile.role)));

  // ─── Data Fetching ──────────────────────────────────────────────────────────

  const fetchClubInfo = useCallback(async () => {
    const { data, error } = await supabase
      .from('clubs')
      .select('id, name, city, region:district')
      .limit(1)
      .maybeSingle();
    if (!error && data) setClubInfo(data as ClubInfo);
  }, []);

  const fetchMembers = useCallback(async () => {
    const { data, error } = await supabase
      .from('club_members')
      .select('*')
      .order('created_at', { ascending: false });
    if (error) { toastError('Erreur lors du chargement des membres'); return; }
    setMembers((data || []).map((m: any) => ({
      id: m.id,
      clubId: m.club_id,
      userId: m.user_id,
      fullName: m.full_name,
      email: m.email,
      phone: m.phone,
      beltGrade: m.belt_grade || 'blanche',
      memberStatus: m.member_status as MemberStatus,
      licenseNo: m.license_no,
      gender: m.gender,
      joinedAt: m.joined_at,
      notes: m.notes,
      createdAt: m.created_at,
    })));
  }, []);

  const fetchFormations = useCallback(async () => {
    const { data, error } = await supabase
      .from('club_formations')
      .select('*')
      .order('formation_date', { ascending: false });
    if (error) { toastError('Erreur lors du chargement des formations'); return; }
    setFormations((data || []).map((f: any) => ({
      id: f.id,
      clubId: f.club_id,
      organizerId: f.organizer_id,
      title: f.title,
      formationType: f.formation_type,
      formationStatus: f.formation_status as FormationStatus,
      formationDate: f.formation_date,
      startTime: f.start_time,
      endTime: f.end_time,
      location: f.location,
      maxParticipants: f.max_participants,
      registeredCount: f.registered_count,
      description: f.description,
      createdAt: f.created_at,
    })));
  }, []);

  const fetchAffiliations = useCallback(async () => {
    const { data, error } = await supabase
      .from('club_affiliations')
      .select('*, ligue:ligues(id, name)')
      .order('affiliation_year', { ascending: false });
    if (error) { toastError('Erreur lors du chargement des affiliations'); return; }
    setAffiliations((data || []).map((a: any) => ({
      id: a.id,
      clubId: a.club_id,
      ligueId: a.ligue_id,
      affiliationYear: a.affiliation_year,
      affiliationStatus: a.affiliation_status as AffiliationStatus,
      affiliationDate: a.affiliation_date,
      expiryDate: a.expiry_date,
      licenseCount: a.license_count,
      feePaid: a.fee_paid,
      notes: a.notes,
      createdAt: a.created_at,
      ligue: a.ligue,
    })));
  }, []);

  const loadAll = useCallback(async () => {
    setLoading(true);
    await Promise.all([fetchClubInfo(), fetchMembers(), fetchFormations(), fetchAffiliations()]);
    setLoading(false);
  }, [fetchClubInfo, fetchMembers, fetchFormations, fetchAffiliations]);

  useEffect(() => {
    if (!authLoading && user) loadAll();
    else if (!authLoading && !user) setLoading(false);
  }, [authLoading, user, loadAll]);

  // ─── Member CRUD ─────────────────────────────────────────────────────────────

  const openAddMember = () => {
    setEditingMember(null);
    setMemberForm(defaultMemberForm);
    setShowMemberForm(true);
  };

  const openEditMember = (m: ClubMember) => {
    setEditingMember(m);
    setMemberForm({
      fullName: m.fullName,
      email: m.email || '',
      phone: m.phone || '',
      beltGrade: m.beltGrade,
      memberStatus: m.memberStatus,
      licenseNo: m.licenseNo || '',
      gender: m.gender || 'M',
      joinedAt: m.joinedAt || '',
      notes: m.notes || '',
    });
    setShowMemberForm(true);
  };

  const handleSaveMember = async () => {
    if (!memberForm.fullName.trim()) { toastError('Le nom complet est requis'); return; }
    setSavingMember(true);
    const payload = {
      full_name: memberForm.fullName,
      email: memberForm.email || null,
      phone: memberForm.phone || null,
      belt_grade: memberForm.beltGrade,
      member_status: memberForm.memberStatus,
      license_no: memberForm.licenseNo || null,
      gender: memberForm.gender || null,
      joined_at: memberForm.joinedAt || null,
      notes: memberForm.notes || null,
      club_id: clubInfo?.id || null,
    };
    if (editingMember) {
      const { error } = await supabase.from('club_members').update(payload).eq('id', editingMember.id);
      if (error) { toastError('Erreur lors de la mise à jour'); }
      else { toastSuccess('Membre mis à jour'); setShowMemberForm(false); await fetchMembers(); }
    } else {
      const { error } = await supabase.from('club_members').insert(payload);
      if (error) { toastError('Erreur lors de la création'); }
      else { toastSuccess('Membre ajouté'); setShowMemberForm(false); await fetchMembers(); }
    }
    setSavingMember(false);
  };

  const handleDeleteMember = async (id: string) => {
    setDeletingId(id);
    const { error } = await supabase.from('club_members').delete().eq('id', id);
    if (error) { toastError('Erreur lors de la suppression'); }
    else { toastSuccess('Membre supprimé'); await fetchMembers(); }
    setDeletingId(null);
  };

  // ─── Derived Data ─────────────────────────────────────────────────────────────

  const filteredMembers = members.filter(m => {
    const matchesSearch = !searchQuery ||
      m.fullName.toLowerCase().includes(searchQuery.toLowerCase()) ||
      m.email?.toLowerCase().includes(searchQuery.toLowerCase()) ||
      m.licenseNo?.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesStatus = statusFilter === 'all' || m.memberStatus === statusFilter;
    return matchesSearch && matchesStatus;
  });

  const activeCount = members.filter(m => m.memberStatus === 'actif').length;
  const pendingCount = members.filter(m => m.memberStatus === 'en_attente').length;
  const suspendedCount = members.filter(m => m.memberStatus === 'suspendu').length;
  const upcomingFormations = formations.filter(f => f.formationStatus === 'planifiée' || f.formationStatus === 'en cours');
  const activeAffiliation = affiliations.find(a => a.affiliationStatus === 'active');
  const totalLicenses = activeAffiliation?.licenseCount || 0;

  const formatDate = (d: string | null) => {
    if (!d) return '—';
    return new Date(d).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' });
  };

  // ─── Access Guard ─────────────────────────────────────────────────────────────

  if (authLoading || loading) {
    return (
      <div className="min-h-screen bg-navy-50">
        <TopBar />
        <div className="flex items-center justify-center h-[calc(100vh-64px)]">
          <div className="flex flex-col items-center gap-3">
            <div className="w-10 h-10 border-3 border-primary-500 border-t-transparent rounded-full animate-spin" />
            <p className="text-sm text-navy-500">Chargement...</p>
          </div>
        </div>
      </div>
    );
  }

  if (!user || !isAllowed) {
    return (
      <div className="min-h-screen bg-navy-50">
        <TopBar />
        <div className="flex items-center justify-center h-[calc(100vh-64px)]">
          <div className="text-center max-w-sm">
            <div className="w-16 h-16 rounded-2xl bg-amber-100 flex items-center justify-center mx-auto mb-4">
              <Shield size={28} className="text-amber-600" />
            </div>
            <h2 className="text-xl font-700 text-navy-800 mb-2">Accès restreint</h2>
            <p className="text-sm text-navy-500">Cette section est réservée aux responsables de club et administrateurs fédéraux.</p>
          </div>
        </div>
      </div>
    );
  }

  // ─── Render ───────────────────────────────────────────────────────────────────

  return (
    <div className="min-h-screen bg-navy-50">
      <TopBar />
      <RoleGettingStarted />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <div className="max-w-screen-xl mx-auto px-4 lg:px-8 py-6 space-y-6">

        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-800 text-navy-900">Espace Club Manager</h1>
            <p className="text-sm text-navy-500 mt-0.5">
              {clubInfo ? `${clubInfo.name}${clubInfo.city ? ` — ${clubInfo.city}` : ''}` : 'Gestion du club'}
            </p>
          </div>
          <button
            onClick={loadAll}
            className="flex items-center gap-2 px-4 py-2 rounded-lg border border-navy-200 text-sm font-500 text-navy-600 hover:bg-navy-100 transition-all"
          >
            <RefreshCw size={14} />
            Actualiser
          </button>
        </div>

        {/* KPI Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            { label: 'Membres actifs', value: activeCount, icon: UserCheck, color: 'text-green-600', bg: 'bg-green-100' },
            { label: 'En attente', value: pendingCount, icon: Clock, color: 'text-amber-600', bg: 'bg-amber-100' },
            { label: 'Formations actives', value: upcomingFormations.length, icon: BookOpen, color: 'text-blue-600', bg: 'bg-blue-100' },
            { label: 'Licences affiliées', value: totalLicenses, icon: Award, color: 'text-primary-600', bg: 'bg-primary-100' },
          ].map((kpi, i) => (
            <div key={`kpi-${i}`} className="bg-white rounded-xl border border-navy-100 p-4 card-shadow-sm">
              <div className="flex items-center justify-between mb-3">
                <div className={`w-9 h-9 rounded-lg ${kpi.bg} flex items-center justify-center`}>
                  <kpi.icon size={18} className={kpi.color} />
                </div>
              </div>
              <p className="text-2xl font-800 text-navy-900">{kpi.value}</p>
              <p className="text-xs text-navy-500 mt-0.5">{kpi.label}</p>
            </div>
          ))}
        </div>

        {/* Tabs */}
        <div className="bg-white rounded-xl border border-navy-100 card-shadow-sm overflow-hidden">
          <div className="flex border-b border-navy-100 overflow-x-auto">
            {tabs.map(tab => (
              <button
                key={tab.key}
                onClick={() => setActiveTab(tab.key)}
                className={`flex items-center gap-2 px-5 py-3.5 text-sm font-600 whitespace-nowrap transition-all border-b-2 ${
                  activeTab === tab.key
                    ? 'border-primary-500 text-primary-600 bg-primary-50/50' :'border-transparent text-navy-500 hover:text-navy-700 hover:bg-navy-50'
                }`}
              >
                <tab.icon size={15} />
                {tab.label}
              </button>
            ))}
          </div>

          <div className="p-5">

            {/* ── Overview Tab ── */}
            {activeTab === 'overview' && (
              <div className="space-y-6">
                {/* Member distribution */}
                <div>
                  <h3 className="text-sm font-700 text-navy-700 mb-3">Répartition des membres</h3>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    {(Object.entries(memberStatusConfig) as [MemberStatus, typeof memberStatusConfig[MemberStatus]][]).map(([status, cfg]) => {
                      const count = members.filter(m => m.memberStatus === status).length;
                      return (
                        <div key={status} className="flex items-center gap-3 p-3 rounded-lg bg-navy-50 border border-navy-100">
                          <div className={`w-2.5 h-2.5 rounded-full ${cfg.dot} shrink-0`} />
                          <div>
                            <p className="text-lg font-800 text-navy-900">{count}</p>
                            <p className="text-xs text-navy-500">{cfg.label}</p>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Belt distribution */}
                <div>
                  <h3 className="text-sm font-700 text-navy-700 mb-3">Distribution par ceinture</h3>
                  <div className="flex flex-wrap gap-2">
                    {Object.entries(beltColors).map(([belt, cls]) => {
                      const count = members.filter(m => m.beltGrade === belt).length;
                      if (count === 0) return null;
                      return (
                        <span key={belt} className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-600 ${cls}`}>
                          {belt.charAt(0).toUpperCase() + belt.slice(1)} — {count}
                        </span>
                      );
                    })}
                  </div>
                </div>

                {/* Upcoming formations */}
                <div>
                  <h3 className="text-sm font-700 text-navy-700 mb-3">Formations à venir</h3>
                  {upcomingFormations.length === 0 ? (
                    <p className="text-sm text-navy-400 italic">Aucune formation planifiée</p>
                  ) : (
                    <div className="space-y-2">
                      {upcomingFormations.slice(0, 3).map(f => {
                        const cfg = formationStatusConfig[f.formationStatus];
                        return (
                          <div key={f.id} className="flex items-center justify-between p-3 rounded-lg border border-navy-100 hover:bg-navy-50 transition-colors">
                            <div className="flex items-center gap-3">
                              <div className="w-8 h-8 rounded-lg bg-blue-100 flex items-center justify-center shrink-0">
                                <BookOpen size={14} className="text-blue-600" />
                              </div>
                              <div>
                                <p className="text-sm font-600 text-navy-800">{f.title}</p>
                                <p className="text-xs text-navy-400">{formatDate(f.formationDate)}{f.location ? ` — ${f.location}` : ''}</p>
                              </div>
                            </div>
                            <span className={`text-xs font-600 px-2 py-0.5 rounded-full ${cfg.bg} ${cfg.color}`}>{cfg.label}</span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Affiliation status */}
                <div>
                  <h3 className="text-sm font-700 text-navy-700 mb-3">Affiliation en cours</h3>
                  {activeAffiliation ? (
                    <div className="flex items-center justify-between p-4 rounded-xl bg-green-50 border border-green-200">
                      <div className="flex items-center gap-3">
                        <div className="w-9 h-9 rounded-lg bg-green-100 flex items-center justify-center">
                          <Link2 size={16} className="text-green-600" />
                        </div>
                        <div>
                          <p className="text-sm font-700 text-navy-800">Saison {activeAffiliation.affiliationYear}</p>
                          <p className="text-xs text-navy-500">
                            {activeAffiliation.licenseCount} licences — expire le {formatDate(activeAffiliation.expiryDate)}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        {activeAffiliation.feePaid ? (
                          <span className="text-xs font-600 px-2 py-0.5 rounded-full bg-green-100 text-green-700">Cotisation payée</span>
                        ) : (
                          <span className="text-xs font-600 px-2 py-0.5 rounded-full bg-amber-100 text-amber-700">Cotisation en attente</span>
                        )}
                      </div>
                    </div>
                  ) : (
                    <p className="text-sm text-navy-400 italic">Aucune affiliation active</p>
                  )}
                </div>
              </div>
            )}

            {/* ── Members Tab ── */}
            {activeTab === 'members' && (
              <div className="space-y-4">
                {/* Toolbar */}
                <div className="flex flex-col sm:flex-row gap-3">
                  <div className="relative flex-1">
                    <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
                    <input
                      type="text"
                      placeholder="Rechercher un membre..."
                      value={searchQuery}
                      onChange={e => setSearchQuery(e.target.value)}
                      className="w-full pl-9 pr-4 py-2 text-sm border border-navy-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-300"
                    />
                  </div>
                  <select
                    value={statusFilter}
                    onChange={e => setStatusFilter(e.target.value as MemberStatus | 'all')}
                    className="px-3 py-2 text-sm border border-navy-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white"
                  >
                    <option value="all">Tous les statuts</option>
                    {(Object.entries(memberStatusConfig) as [MemberStatus, typeof memberStatusConfig[MemberStatus]][]).map(([k, v]) => (
                      <option key={k} value={k}>{v.label}</option>
                    ))}
                  </select>
                  <button
                    onClick={openAddMember}
                    className="flex items-center gap-2 px-4 py-2 rounded-lg gradient-orange text-white text-sm font-600 hover:opacity-90 transition-all active:scale-95 shrink-0"
                  >
                    <Plus size={14} />
                    Ajouter
                  </button>
                </div>

                {/* Members list */}
                {filteredMembers.length === 0 ? (
                  <div className="text-center py-12">
                    <Users size={32} className="text-navy-300 mx-auto mb-3" />
                    <p className="text-sm text-navy-400">Aucun membre trouvé</p>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b border-navy-100">
                          <th className="text-left py-2.5 px-3 text-xs font-600 text-navy-500 uppercase tracking-wide">Membre</th>
                          <th className="text-left py-2.5 px-3 text-xs font-600 text-navy-500 uppercase tracking-wide hidden sm:table-cell">Ceinture</th>
                          <th className="text-left py-2.5 px-3 text-xs font-600 text-navy-500 uppercase tracking-wide hidden md:table-cell">Licence</th>
                          <th className="text-left py-2.5 px-3 text-xs font-600 text-navy-500 uppercase tracking-wide">Statut</th>
                          <th className="text-left py-2.5 px-3 text-xs font-600 text-navy-500 uppercase tracking-wide hidden lg:table-cell">Inscrit le</th>
                          <th className="py-2.5 px-3" />
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-navy-50">
                        {filteredMembers.map(m => {
                          const sCfg = memberStatusConfig[m.memberStatus];
                          const bCls = beltColors[m.beltGrade] || 'bg-gray-100 text-gray-700';
                          return (
                            <tr key={m.id} className="hover:bg-navy-50 transition-colors">
                              <td className="py-3 px-3">
                                <div className="flex items-center gap-2.5">
                                  <div className="w-8 h-8 rounded-full gradient-orange flex items-center justify-center shrink-0">
                                    <span className="text-white text-xs font-700">{m.fullName.charAt(0)}</span>
                                  </div>
                                  <div>
                                    <p className="font-600 text-navy-800">{m.fullName}</p>
                                    {m.email && <p className="text-xs text-navy-400">{m.email}</p>}
                                  </div>
                                </div>
                              </td>
                              <td className="py-3 px-3 hidden sm:table-cell">
                                <span className={`text-xs font-600 px-2 py-0.5 rounded-full ${bCls}`}>
                                  {m.beltGrade.charAt(0).toUpperCase() + m.beltGrade.slice(1)}
                                </span>
                              </td>
                              <td className="py-3 px-3 hidden md:table-cell">
                                <span className="text-xs text-navy-500 font-mono">{m.licenseNo || '—'}</span>
                              </td>
                              <td className="py-3 px-3">
                                <span className={`inline-flex items-center gap-1 text-xs font-600 px-2 py-0.5 rounded-full ${sCfg.bg} ${sCfg.color}`}>
                                  <span className={`w-1.5 h-1.5 rounded-full ${sCfg.dot}`} />
                                  {sCfg.label}
                                </span>
                              </td>
                              <td className="py-3 px-3 hidden lg:table-cell text-xs text-navy-500">{formatDate(m.joinedAt)}</td>
                              <td className="py-3 px-3">
                                <div className="flex items-center gap-1 justify-end">
                                  <button
                                    onClick={() => openEditMember(m)}
                                    className="p-1.5 rounded-lg hover:bg-blue-50 text-navy-400 hover:text-blue-600 transition-colors"
                                    title="Modifier"
                                  >
                                    <Edit2 size={13} />
                                  </button>
                                  <button
                                    onClick={() => handleDeleteMember(m.id)}
                                    disabled={deletingId === m.id}
                                    className="p-1.5 rounded-lg hover:bg-red-50 text-navy-400 hover:text-red-600 transition-colors disabled:opacity-50"
                                    title="Supprimer"
                                  >
                                    {deletingId === m.id ? <RefreshCw size={13} className="animate-spin" /> : <Trash2 size={13} />}
                                  </button>
                                </div>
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

            {/* ── Formations Tab ── */}
            {activeTab === 'formations' && (
              <div className="space-y-3">
                {formations.length === 0 ? (
                  <div className="text-center py-12">
                    <BookOpen size={32} className="text-navy-300 mx-auto mb-3" />
                    <p className="text-sm text-navy-400">Aucune formation enregistrée</p>
                  </div>
                ) : (
                  formations.map(f => {
                    const cfg = formationStatusConfig[f.formationStatus];
                    const fillPct = f.maxParticipants > 0 ? Math.round((f.registeredCount / f.maxParticipants) * 100) : 0;
                    return (
                      <div key={f.id} className="p-4 rounded-xl border border-navy-100 hover:border-primary-200 hover:bg-primary-50/30 transition-all">
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-start gap-3">
                            <div className="w-9 h-9 rounded-lg bg-blue-100 flex items-center justify-center shrink-0 mt-0.5">
                              <BookOpen size={16} className="text-blue-600" />
                            </div>
                            <div>
                              <div className="flex items-center gap-2 flex-wrap">
                                <p className="font-700 text-navy-800">{f.title}</p>
                                <span className={`text-xs font-600 px-2 py-0.5 rounded-full ${cfg.bg} ${cfg.color}`}>{cfg.label}</span>
                                <span className="text-xs font-500 px-2 py-0.5 rounded-full bg-navy-100 text-navy-600">{f.formationType}</span>
                              </div>
                              {f.description && <p className="text-xs text-navy-500 mt-0.5">{f.description}</p>}
                              <div className="flex items-center gap-3 mt-1.5 flex-wrap">
                                {f.formationDate && (
                                  <span className="flex items-center gap-1 text-xs text-navy-400">
                                    <Calendar size={11} />
                                    {formatDate(f.formationDate)}
                                    {f.startTime && ` ${f.startTime}${f.endTime ? `–${f.endTime}` : ''}`}
                                  </span>
                                )}
                                {f.location && (
                                  <span className="flex items-center gap-1 text-xs text-navy-400">
                                    <MapPin size={11} />
                                    {f.location}
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                          <div className="text-right shrink-0">
                            <p className="text-sm font-700 text-navy-800">{f.registeredCount}/{f.maxParticipants}</p>
                            <p className="text-xs text-navy-400">participants</p>
                          </div>
                        </div>
                        {/* Fill bar */}
                        <div className="mt-3">
                          <div className="flex items-center justify-between mb-1">
                            <span className="text-xs text-navy-400">Remplissage</span>
                            <span className="text-xs font-600 text-navy-600">{fillPct}%</span>
                          </div>
                          <div className="h-1.5 bg-navy-100 rounded-full overflow-hidden">
                            <div
                              className={`h-full rounded-full transition-all ${fillPct >= 90 ? 'bg-red-500' : fillPct >= 70 ? 'bg-amber-500' : 'bg-green-500'}`}
                              style={{ width: `${fillPct}%` }}
                            />
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            )}

            {/* ── Affiliations Tab ── */}
            {activeTab === 'affiliations' && (
              <div className="space-y-3">
                {affiliations.length === 0 ? (
                  <div className="text-center py-12">
                    <Link2 size={32} className="text-navy-300 mx-auto mb-3" />
                    <p className="text-sm text-navy-400">Aucune affiliation enregistrée</p>
                  </div>
                ) : (
                  affiliations.map(a => {
                    const cfg = affiliationStatusConfig[a.affiliationStatus];
                    return (
                      <div key={a.id} className="p-4 rounded-xl border border-navy-100 hover:border-primary-200 hover:bg-primary-50/30 transition-all">
                        <div className="flex items-center justify-between gap-3 flex-wrap">
                          <div className="flex items-center gap-3">
                            <div className="w-10 h-10 rounded-xl bg-primary-100 flex items-center justify-center shrink-0">
                              <Link2 size={18} className="text-primary-600" />
                            </div>
                            <div>
                              <div className="flex items-center gap-2 flex-wrap">
                                <p className="font-700 text-navy-800">Saison {a.affiliationYear}</p>
                                <span className={`text-xs font-600 px-2 py-0.5 rounded-full ${cfg.bg} ${cfg.color}`}>{cfg.label}</span>
                                {a.feePaid ? (
                                  <span className="text-xs font-600 px-2 py-0.5 rounded-full bg-green-100 text-green-700">Cotisation payée</span>
                                ) : (
                                  <span className="text-xs font-600 px-2 py-0.5 rounded-full bg-amber-100 text-amber-700">Cotisation en attente</span>
                                )}
                              </div>
                              {a.ligue && <p className="text-xs text-navy-500 mt-0.5">Ligue: {a.ligue.name}</p>}
                            </div>
                          </div>
                          <div className="flex items-center gap-6 text-right">
                            <div>
                              <p className="text-lg font-800 text-navy-900">{a.licenseCount}</p>
                              <p className="text-xs text-navy-400">licences</p>
                            </div>
                            <div>
                              <p className="text-sm font-600 text-navy-700">{formatDate(a.affiliationDate)}</p>
                              <p className="text-xs text-navy-400">Date affiliation</p>
                            </div>
                            <div>
                              <p className="text-sm font-600 text-navy-700">{formatDate(a.expiryDate)}</p>
                              <p className="text-xs text-navy-400">Expiration</p>
                            </div>
                          </div>
                        </div>
                        {a.notes && (
                          <p className="mt-2 text-xs text-navy-400 italic border-t border-navy-50 pt-2">{a.notes}</p>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            )}

          </div>
        </div>
      </div>

      {/* ── Member Form Modal ── */}
      {showMemberForm && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-lg card-shadow-lg overflow-hidden animate-fade-in">
            <div className="flex items-center justify-between p-5 border-b border-navy-100">
              <h3 className="text-base font-700 text-navy-800">
                {editingMember ? 'Modifier le membre' : 'Ajouter un membre'}
              </h3>
              <button onClick={() => setShowMemberForm(false)} className="p-1.5 rounded-lg hover:bg-navy-100 text-navy-500 transition-colors">
                <X size={16} />
              </button>
            </div>
            <div className="p-5 space-y-4 max-h-[70vh] overflow-y-auto">
              <div className="grid grid-cols-2 gap-4">
                <div className="col-span-2">
                  <label className="block text-xs font-600 text-navy-600 mb-1">Nom complet *</label>
                  <input
                    type="text"
                    value={memberForm.fullName}
                    onChange={e => setMemberForm(p => ({ ...p, fullName: e.target.value }))}
                    className="w-full px-3 py-2 text-sm border border-navy-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-300"
                    placeholder="Nom et prénom"
                  />
                </div>
                <div>
                  <label className="block text-xs font-600 text-navy-600 mb-1">Email</label>
                  <input
                    type="email"
                    value={memberForm.email}
                    onChange={e => setMemberForm(p => ({ ...p, email: e.target.value }))}
                    className="w-full px-3 py-2 text-sm border border-navy-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-300"
                    placeholder="email@exemple.com"
                  />
                </div>
                <div>
                  <label className="block text-xs font-600 text-navy-600 mb-1">Téléphone</label>
                  <input
                    type="tel"
                    value={memberForm.phone}
                    onChange={e => setMemberForm(p => ({ ...p, phone: e.target.value }))}
                    className="w-full px-3 py-2 text-sm border border-navy-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-300"
                    placeholder="+225 XX XX XX XX XX"
                  />
                </div>
                <div>
                  <label className="block text-xs font-600 text-navy-600 mb-1">Ceinture</label>
                  <select
                    value={memberForm.beltGrade}
                    onChange={e => setMemberForm(p => ({ ...p, beltGrade: e.target.value }))}
                    className="w-full px-3 py-2 text-sm border border-navy-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white"
                  >
                    {Object.keys(beltColors).map(b => (
                      <option key={b} value={b}>{b.charAt(0).toUpperCase() + b.slice(1)}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-600 text-navy-600 mb-1">Statut</label>
                  <select
                    value={memberForm.memberStatus}
                    onChange={e => setMemberForm(p => ({ ...p, memberStatus: e.target.value as MemberStatus }))}
                    className="w-full px-3 py-2 text-sm border border-navy-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white"
                  >
                    {(Object.entries(memberStatusConfig) as [MemberStatus, typeof memberStatusConfig[MemberStatus]][]).map(([k, v]) => (
                      <option key={k} value={k}>{v.label}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-600 text-navy-600 mb-1">N° Licence</label>
                  <input
                    type="text"
                    value={memberForm.licenseNo}
                    onChange={e => setMemberForm(p => ({ ...p, licenseNo: e.target.value }))}
                    className="w-full px-3 py-2 text-sm border border-navy-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-300"
                    placeholder="LIC-2024-XXX"
                  />
                </div>
                <div>
                  <label className="block text-xs font-600 text-navy-600 mb-1">Genre</label>
                  <select
                    value={memberForm.gender}
                    onChange={e => setMemberForm(p => ({ ...p, gender: e.target.value }))}
                    className="w-full px-3 py-2 text-sm border border-navy-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white"
                  >
                    <option value="M">Masculin</option>
                    <option value="F">Féminin</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-600 text-navy-600 mb-1">Date d&apos;inscription</label>
                  <input
                    type="date"
                    value={memberForm.joinedAt}
                    onChange={e => setMemberForm(p => ({ ...p, joinedAt: e.target.value }))}
                    className="w-full px-3 py-2 text-sm border border-navy-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-300"
                  />
                </div>
                <div className="col-span-2">
                  <label className="block text-xs font-600 text-navy-600 mb-1">Notes</label>
                  <textarea
                    value={memberForm.notes}
                    onChange={e => setMemberForm(p => ({ ...p, notes: e.target.value }))}
                    rows={2}
                    className="w-full px-3 py-2 text-sm border border-navy-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-300 resize-none"
                    placeholder="Notes optionnelles..."
                  />
                </div>
              </div>
            </div>
            <div className="flex items-center justify-end gap-3 p-5 border-t border-navy-100">
              <button
                onClick={() => setShowMemberForm(false)}
                className="px-4 py-2 text-sm font-600 text-navy-600 hover:bg-navy-100 rounded-lg transition-colors"
              >
                Annuler
              </button>
              <button
                onClick={handleSaveMember}
                disabled={savingMember}
                className="flex items-center gap-2 px-5 py-2 rounded-lg gradient-orange text-white text-sm font-600 hover:opacity-90 transition-all active:scale-95 disabled:opacity-60"
              >
                {savingMember && <RefreshCw size={13} className="animate-spin" />}
                {editingMember ? 'Mettre à jour' : 'Ajouter'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
