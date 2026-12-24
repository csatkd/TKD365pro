'use client';
import { formatCurrencyXOF } from '@/lib/countryProfile';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { Building2, Users, UserCheck, Phone, DollarSign, MessageSquare, Search, RefreshCw, Pencil, Save, X, Mail, MapPin, CheckCircle2, Clock, XCircle, AlertCircle, Send, Award, Star, Hash, Globe, Calendar } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useStaffGuard } from '@/hooks/useStaffGuard';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { normalizeExternalUrl } from '@/lib/externalUrl';
import Icon from '../../components/ui/AppIcon';



// ─── Types ────────────────────────────────────────────────────────────────────

type ActiveTab = 'clubs' | 'coaches' | 'members' | 'contacts' | 'fees' | 'communication';

interface ClubProfile {
  id: string;
  name: string;
  city: string | null;
  region: string | null;
  address: string | null;
  phone: string | null;
  email: string | null;
  website: string | null;
  founded_year: number | null;
  status: string | null;
  license_number: string | null;
  president_name: string | null;
  coach_name: string | null;
  member_count: number | null;
}

interface CoachProfile {
  id: string;
  full_name: string;
  email: string | null;
  phone: string | null;
  role: string;
  club_id: string | null;
  club_name: string | null;
  belt_grade: string | null;
  is_active: boolean;
  created_at: string;
}

interface MemberProfile {
  id: string;
  full_name: string;
  email: string | null;
  phone: string | null;
  belt_grade: string | null;
  role: string;
  club_id: string | null;
  club_name: string | null;
  is_active: boolean;
  created_at: string;
}

interface CompetitionFee {
  id: string;
  athlete_name: string | null;
  club_name: string | null;
  event_title: string | null;
  amount_due: number;
  amount_paid: number;
  payment_status: string;
  due_date: string | null;
  paid_date: string | null;
}

interface Message {
  id: string;
  sender_name: string;
  content: string;
  created_at: string;
  channel: string;
  is_read: boolean;
}

interface HubStats {
  totalClubs: number;
  activeClubs: number;
  totalCoaches: number;
  totalMembers: number;
  pendingFees: number;
  totalFeesDue: number;
}

type ClubNameRow = Pick<ClubProfile, 'id' | 'name'>;
type CoachRow = Omit<CoachProfile, 'club_name'>;
type MemberRow = Omit<MemberProfile, 'club_name'>;

interface FeeRow {
  id: string;
  amount_due: number | null;
  amount_paid: number | null;
  payment_status: string | null;
  due_date: string | null;
  paid_date: string | null;
  athlete_id: string | null;
  event_id: string | null;
}

interface ProfileNameRow {
  id: string;
  full_name: string | null;
}

interface EventTitleRow {
  id: string;
  title: string | null;
}

interface HubMessageRow {
  id: string;
  content: string | null;
  created_at: string;
  conversation_id: string | null;
  sender_id: string | null;
}

interface ClubCountRow {
  id: string;
  status: string | null;
}

interface FeeStatusRow {
  amount_due: number | null;
  payment_status: string | null;
}

// ─── Config ───────────────────────────────────────────────────────────────────

const TABS: { key: ActiveTab; label: string; icon: React.ElementType }[] = [
  { key: 'clubs',         label: 'Profils Clubs',       icon: Building2 },
  { key: 'coaches',       label: 'Coachs',              icon: UserCheck },
  { key: 'members',       label: 'Membres',             icon: Users },
  { key: 'contacts',      label: 'Coordonnées',         icon: Phone },
  { key: 'fees',          label: 'Frais Compétition',   icon: DollarSign },
  { key: 'communication', label: 'Communication',       icon: MessageSquare },
];

const STATUS_CONFIG: Record<string, { label: string; color: string; bg: string; icon: React.ElementType }> = {
  active:   { label: 'Actif',     color: 'text-emerald-700', bg: 'bg-emerald-50 border-emerald-200',  icon: CheckCircle2 },
  inactive: { label: 'Inactif',   color: 'text-slate-500',   bg: 'bg-slate-50 border-slate-200',      icon: XCircle },
  pending:  { label: 'En attente',color: 'text-amber-700',   bg: 'bg-amber-50 border-amber-200',      icon: Clock },
  paid:     { label: 'Payé',      color: 'text-emerald-700', bg: 'bg-emerald-50 border-emerald-200',  icon: CheckCircle2 },
  unpaid:   { label: 'Impayé',    color: 'text-red-700',     bg: 'bg-red-50 border-red-200',          icon: XCircle },
  partial:  { label: 'Partiel',   color: 'text-amber-700',   bg: 'bg-amber-50 border-amber-200',      icon: AlertCircle },
};

// ─── Component ────────────────────────────────────────────────────────────────

export default function StaffClubHubPage() {
  const { profile } = useAuth();
  const { isAuthorized, isLoading: guardLoading } = useStaffGuard(['federation', 'ligue', 'maitre']);
  const { toasts, addToast, removeToast } = useToast();
  const supabase = createClient();

  const [activeTab, setActiveTab] = useState<ActiveTab>('clubs');
  const [loading, setLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  // Data states
  const [clubs, setClubs] = useState<ClubProfile[]>([]);
  const [coaches, setCoaches] = useState<CoachProfile[]>([]);
  const [members, setMembers] = useState<MemberProfile[]>([]);
  const [fees, setFees] = useState<CompetitionFee[]>([]);
  const [messages, setMessages] = useState<Message[]>([]);
  const [stats, setStats] = useState<HubStats>({
    totalClubs: 0, activeClubs: 0, totalCoaches: 0,
    totalMembers: 0, pendingFees: 0, totalFeesDue: 0,
  });

  // Edit states
  const [editingClub, setEditingClub] = useState<string | null>(null);
  const [clubDraft, setClubDraft] = useState<Partial<ClubProfile>>({});
  const [newMessage, setNewMessage] = useState('');
  const [selectedChannel, setSelectedChannel] = useState('general');
  const [sendingMessage, setSendingMessage] = useState(false);

  // ─── Data Fetching ─────────────────────────────────────────────────────────

  const fetchClubs = useCallback(async () => {
    const { data, error } = await supabase
      .from('clubs')
      .select('id, name, city, region:district, address, phone, email, website, founded_year, status, license_number, president_name, coach_name, member_count')
      .order('name');
    if (error) { addToast({ type: 'error', message: 'Erreur chargement clubs' }); return; }
    setClubs((data ?? []) as ClubProfile[]);
  }, [supabase]);

  const fetchCoaches = useCallback(async () => {
    const { data, error } = await supabase
      .from('user_profiles')
      .select('id, full_name, email, phone, role, club_id, is_active, created_at')
      .eq('role', 'coach')
      .order('full_name');
    if (error) { addToast({ type: 'error', message: 'Erreur chargement coachs' }); return; }

    const coachRows = (data ?? []) as CoachRow[];
    const clubIds = [...new Set(coachRows.map(c => c.club_id).filter((id): id is string => Boolean(id)))];
    let clubMap: Record<string, string> = {};
    if (clubIds.length > 0) {
      const { data: clubData } = await supabase.from('clubs').select('id, name').in('id', clubIds);
      ((clubData ?? []) as ClubNameRow[]).forEach(c => { clubMap[c.id] = c.name; });
    }
    setCoaches(coachRows.map(c => ({ ...c, club_name: c.club_id ? clubMap[c.club_id] || null : null })));
  }, [supabase]);

  const fetchMembers = useCallback(async () => {
    const { data, error } = await supabase
      .from('user_profiles')
      .select('id, full_name, email, phone, role, club_id, is_active, created_at')
      .in('role', ['athlete', 'club', 'coach'])
      .order('full_name')
      .limit(100);
    if (error) { addToast({ type: 'error', message: 'Erreur chargement membres' }); return; }

    const memberRows = (data ?? []) as MemberRow[];
    const clubIds = [...new Set(memberRows.map(m => m.club_id).filter((id): id is string => Boolean(id)))];
    let clubMap: Record<string, string> = {};
    if (clubIds.length > 0) {
      const { data: clubData } = await supabase.from('clubs').select('id, name').in('id', clubIds);
      ((clubData ?? []) as ClubNameRow[]).forEach(c => { clubMap[c.id] = c.name; });
    }
    setMembers(memberRows.map(m => ({ ...m, club_name: m.club_id ? clubMap[m.club_id] || null : null })));
  }, [supabase]);

  const fetchFees = useCallback(async () => {
    const { data, error } = await supabase
      .from('participation_fees')
      .select('id, amount_due, amount_paid, payment_status, due_date, paid_date, athlete_id, event_id')
      .order('due_date', { ascending: false })
      .limit(80);
    if (error) { addToast({ type: 'error', message: 'Erreur chargement frais' }); return; }

    const feeRows = (data ?? []) as FeeRow[];
    const athleteIds = [...new Set(feeRows.map(f => f.athlete_id).filter((id): id is string => Boolean(id)))];
    const eventIds = [...new Set(feeRows.map(f => f.event_id).filter((id): id is string => Boolean(id)))];
    let athleteMap: Record<string, string> = {};
    let eventMap: Record<string, string> = {};

    if (athleteIds.length > 0) {
      const { data: aData } = await supabase.from('user_profiles').select('id, full_name').in('id', athleteIds);
      ((aData ?? []) as ProfileNameRow[]).forEach(a => { athleteMap[a.id] = a.full_name ?? ''; });
    }
    if (eventIds.length > 0) {
      const { data: eData } = await supabase.from('tkd_events').select('id, title').in('id', eventIds);
      ((eData ?? []) as EventTitleRow[]).forEach(e => { eventMap[e.id] = e.title ?? ''; });
    }

    setFees(feeRows.map(f => ({
      id: f.id,
      athlete_name: f.athlete_id ? athleteMap[f.athlete_id] || null : null,
      club_name: null,
      event_title: f.event_id ? eventMap[f.event_id] || null : null,
      amount_due: f.amount_due || 0,
      amount_paid: f.amount_paid || 0,
      payment_status: f.payment_status || 'unpaid',
      due_date: f.due_date,
      paid_date: f.paid_date,
    })));
  }, [supabase]);

  const fetchMessages = useCallback(async () => {
    const { data, error } = await supabase
      .from('messages')
      .select('id, content, created_at, conversation_id, sender_id')
      .order('created_at', { ascending: false })
      .limit(50);
    if (error) { addToast({ type: 'error', message: 'Erreur chargement messages' }); return; }

    const messageRows = (data ?? []) as HubMessageRow[];
    const senderIds = [...new Set(messageRows.map(m => m.sender_id).filter((id): id is string => Boolean(id)))];
    let senderMap: Record<string, string> = {};
    if (senderIds.length > 0) {
      const { data: sData } = await supabase.from('user_profiles').select('id, full_name').in('id', senderIds);
      ((sData ?? []) as ProfileNameRow[]).forEach(s => { senderMap[s.id] = s.full_name ?? ''; });
    }

    setMessages(messageRows.map(m => ({
      id: m.id,
      sender_name: m.sender_id ? senderMap[m.sender_id] || 'Inconnu' : 'Système',
      content: m.content || '',
      created_at: m.created_at,
      channel: m.conversation_id || 'general',
      is_read: false,
    })));
  }, [supabase]);

  const fetchStats = useCallback(async () => {
    const [clubsRes, membersRes, feesRes] = await Promise.allSettled([
      supabase.from('clubs').select('id, status', { count: 'exact' }),
      supabase.from('user_profiles').select('id', { count: 'exact' }).in('role', ['athlete', 'club', 'coach']),
      supabase.from('participation_fees').select('amount_due, payment_status'),
    ]);

    const clubData = clubsRes.status === 'fulfilled'
      ? (clubsRes.value.data ?? []) as ClubCountRow[]
      : [];
    const memberCount = membersRes.status === 'fulfilled' ? membersRes.value.count || 0 : 0;
    const feeData = feesRes.status === 'fulfilled'
      ? (feesRes.value.data ?? []) as FeeStatusRow[]
      : [];

    const pendingFees = feeData.filter(f => f.payment_status !== 'paid').length;
    const totalFeesDue = feeData.filter(f => f.payment_status !== 'paid').reduce((s, f) => s + (f.amount_due || 0), 0);

    setStats({
      totalClubs: clubData.length,
      activeClubs: clubData.filter(c => c.status === 'active').length,
      totalCoaches: coaches.length,
      totalMembers: memberCount,
      pendingFees,
      totalFeesDue,
    });
  }, [supabase, coaches.length]);

  const loadAll = useCallback(async () => {
    setLoading(true);
    await Promise.allSettled([fetchClubs(), fetchCoaches(), fetchMembers(), fetchFees(), fetchMessages()]);
    setLoading(false);
  }, [fetchClubs, fetchCoaches, fetchMembers, fetchFees, fetchMessages]);

  useEffect(() => {
    if (isAuthorized) loadAll();
  }, [isAuthorized, loadAll]);

  useEffect(() => {
    if (isAuthorized) fetchStats();
  }, [isAuthorized, fetchStats, clubs, coaches, members]);

  // ─── Club Edit ─────────────────────────────────────────────────────────────

  const startEditClub = (club: ClubProfile) => {
    setEditingClub(club.id);
    setClubDraft({ ...club });
  };

  const saveClub = async () => {
    if (!editingClub) return;
    const websiteUrl = normalizeExternalUrl(clubDraft.website);
    if (clubDraft.website?.trim() && !websiteUrl) {
      addToast({ type: 'error', message: 'Saisissez une adresse web valide en HTTP ou HTTPS.' });
      return;
    }
    const { error } = await supabase.from('clubs').update({
      name: clubDraft.name,
      city: clubDraft.city,
      district: clubDraft.region,
      address: clubDraft.address,
      phone: clubDraft.phone,
      email: clubDraft.email,
      website: websiteUrl,
      president_name: clubDraft.president_name,
    }).eq('id', editingClub);
    if (error) { addToast({ type: 'error', message: 'Erreur mise à jour club' }); return; }
    addToast({ type: 'success', message: 'Club mis à jour avec succès' });
    setEditingClub(null);
    fetchClubs();
  };

  // ─── Send Message ──────────────────────────────────────────────────────────

  const sendMessage = async () => {
    if (!newMessage.trim() || !profile) return;
    setSendingMessage(true);
    const { error } = await supabase.from('messages').insert({
      content: newMessage.trim(),
      sender_id: profile.id,
      conversation_id: selectedChannel,
      msg_status: 'sent',
    });
    if (error) { addToast({ type: 'error', message: 'Erreur envoi message' }); }
    else { addToast({ type: 'success', message: 'Message envoyé' }); setNewMessage(''); fetchMessages(); }
    setSendingMessage(false);
  };

  // ─── Filters ───────────────────────────────────────────────────────────────

  const filteredClubs = clubs.filter(c =>
    !searchQuery || c.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
    (c.city || '').toLowerCase().includes(searchQuery.toLowerCase())
  );
  const filteredCoaches = coaches.filter(c =>
    !searchQuery || c.full_name.toLowerCase().includes(searchQuery.toLowerCase()) ||
    (c.email || '').toLowerCase().includes(searchQuery.toLowerCase())
  );
  const filteredMembers = members.filter(m =>
    !searchQuery || m.full_name.toLowerCase().includes(searchQuery.toLowerCase()) ||
    (m.email || '').toLowerCase().includes(searchQuery.toLowerCase())
  );
  const filteredFees = fees.filter(f =>
    !searchQuery || (f.athlete_name || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
    (f.event_title || '').toLowerCase().includes(searchQuery.toLowerCase())
  );

  // ─── Render ────────────────────────────────────────────────────────────────

  if (guardLoading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <div className="w-10 h-10 border-4 border-blue-600 border-t-transparent rounded-full animate-spin" />
          <p className="text-slate-500 text-sm font-medium">Chargement...</p>
        </div>
      </div>
    );
  }

  if (!isAuthorized) return null;

  const StatusBadge = ({ status }: { status: string }) => {
    const cfg = STATUS_CONFIG[status] || STATUS_CONFIG['pending'];
    const Icon = cfg.icon;
    return (
      <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium border ${cfg.bg} ${cfg.color}`}>
        <Icon className="w-3 h-3" />
        {cfg.label}
      </span>
    );
  };

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">

        {/* ── Header ── */}
        <div className="mb-8 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <div className="flex items-center gap-3 mb-1">
              <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-blue-600 to-indigo-700 flex items-center justify-center shadow-md">
                <Building2 className="w-5 h-5 text-white" />
              </div>
              <div>
                <h1 className="text-2xl font-bold text-slate-900" style={{ fontFamily: 'DM Sans, sans-serif' }}>
                  Hub Opérations Club
                </h1>
                <p className="text-sm text-slate-500">Gestion centralisée — Clubs, Coachs, Membres & Communication</p>
              </div>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
              <input
                type="text"
                placeholder="Rechercher..."
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                className="pl-9 pr-4 py-2 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 w-56"
              />
            </div>
            <button
              onClick={loadAll}
              disabled={loading}
              className="flex items-center gap-2 px-4 py-2 bg-white border border-slate-200 rounded-lg text-sm font-medium text-slate-700 hover:bg-slate-50 transition-colors"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
              Actualiser
            </button>
          </div>
        </div>

        {/* ── KPI Cards ── */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4 mb-8">
          {[
            { label: 'Clubs Total', value: stats.totalClubs, icon: Building2, color: 'bg-blue-50 text-blue-700', border: 'border-blue-100' },
            { label: 'Clubs Actifs', value: stats.activeClubs, icon: CheckCircle2, color: 'bg-emerald-50 text-emerald-700', border: 'border-emerald-100' },
            { label: 'Coachs', value: stats.totalCoaches, icon: UserCheck, color: 'bg-violet-50 text-violet-700', border: 'border-violet-100' },
            { label: 'Membres', value: stats.totalMembers, icon: Users, color: 'bg-sky-50 text-sky-700', border: 'border-sky-100' },
            { label: 'Frais Impayés', value: stats.pendingFees, icon: AlertCircle, color: 'bg-amber-50 text-amber-700', border: 'border-amber-100' },
            { label: 'Montant Dû', value: formatCurrencyXOF(stats.totalFeesDue), icon: DollarSign, color: 'bg-red-50 text-red-700', border: 'border-red-100' },
          ].map(kpi => (
            <div key={kpi.label} className={`bg-white rounded-xl border ${kpi.border} p-4 flex flex-col gap-2`}>
              <div className={`w-8 h-8 rounded-lg ${kpi.color} flex items-center justify-center`}>
                <kpi.icon className="w-4 h-4" />
              </div>
              <div>
                <p className="text-xl font-bold text-slate-900">{kpi.value}</p>
                <p className="text-xs text-slate-500 leading-tight">{kpi.label}</p>
              </div>
            </div>
          ))}
        </div>

        {/* ── Tabs ── */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="border-b border-slate-100 overflow-x-auto">
            <div className="flex min-w-max">
              {TABS.map(tab => (
                <button
                  key={tab.key}
                  onClick={() => setActiveTab(tab.key)}
                  className={`flex items-center gap-2 px-5 py-4 text-sm font-medium transition-colors border-b-2 whitespace-nowrap ${
                    activeTab === tab.key
                      ? 'border-blue-600 text-blue-700 bg-blue-50/50' :'border-transparent text-slate-500 hover:text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <tab.icon className="w-4 h-4" />
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="p-6">

            {/* ── Tab: Clubs ── */}
            {activeTab === 'clubs' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between mb-2">
                  <h2 className="text-base font-semibold text-slate-800">Profils des Clubs ({filteredClubs.length})</h2>
                </div>
                {loading ? (
                  <div className="flex justify-center py-12"><div className="w-8 h-8 border-4 border-blue-600 border-t-transparent rounded-full animate-spin" /></div>
                ) : filteredClubs.length === 0 ? (
                  <div className="text-center py-12 text-slate-400">
                    <Building2 className="w-10 h-10 mx-auto mb-3 opacity-30" />
                    <p className="text-sm">Aucun club trouvé</p>
                  </div>
                ) : (
                  <div className="grid gap-4">
                    {filteredClubs.map(club => (
                      <div key={club.id} className="border border-slate-200 rounded-xl p-5 hover:border-blue-200 hover:bg-blue-50/20 transition-all">
                        {editingClub === club.id ? (
                          <div className="space-y-4">
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                              {[
                                { field: 'name', label: 'Nom du club', type: 'text' },
                                { field: 'city', label: 'Ville', type: 'text' },
                                { field: 'region', label: 'Région', type: 'text' },
                                { field: 'address', label: 'Adresse', type: 'text' },
                                { field: 'phone', label: 'Téléphone', type: 'text' },
                                { field: 'email', label: 'Email', type: 'email' },
                                { field: 'website', label: 'Site web', type: 'text' },
                                { field: 'president_name', label: 'Président', type: 'text' },
                              ].map(({ field, label, type }) => (
                                <div key={field}>
                                  <label className="block text-xs font-medium text-slate-600 mb-1">{label}</label>
                                  <input
                                    type={type}
                                    value={(clubDraft as any)[field] || ''}
                                    onChange={e => setClubDraft(d => ({ ...d, [field]: e.target.value }))}
                                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                                  />
                                </div>
                              ))}
                            </div>
                            <div className="flex gap-2 pt-2">
                              <button onClick={saveClub} className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg text-sm font-medium hover:bg-blue-700 transition-colors">
                                <Save className="w-4 h-4" /> Enregistrer
                              </button>
                              <button onClick={() => setEditingClub(null)} className="flex items-center gap-2 px-4 py-2 bg-slate-100 text-slate-700 rounded-lg text-sm font-medium hover:bg-slate-200 transition-colors">
                                <X className="w-4 h-4" /> Annuler
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div className="flex items-start justify-between gap-4">
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-3 mb-2">
                                <div className="w-9 h-9 rounded-lg bg-gradient-to-br from-blue-500 to-indigo-600 flex items-center justify-center flex-shrink-0">
                                  <Building2 className="w-4 h-4 text-white" />
                                </div>
                                <div>
                                  <h3 className="font-semibold text-slate-900 text-sm">{club.name}</h3>
                                  <p className="text-xs text-slate-500">{[club.city, club.region].filter(Boolean).join(', ') || '—'}</p>
                                </div>
                                <StatusBadge status={club.status || 'pending'} />
                              </div>
                              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mt-3">
                                {club.license_number && (
                                  <div className="flex items-center gap-1.5 text-xs text-slate-600">
                                    <Hash className="w-3.5 h-3.5 text-slate-400" />
                                    <span>{club.license_number}</span>
                                  </div>
                                )}
                                {club.phone && (
                                  <div className="flex items-center gap-1.5 text-xs text-slate-600">
                                    <Phone className="w-3.5 h-3.5 text-slate-400" />
                                    <span>{club.phone}</span>
                                  </div>
                                )}
                                {club.email && (
                                  <div className="flex items-center gap-1.5 text-xs text-slate-600">
                                    <Mail className="w-3.5 h-3.5 text-slate-400" />
                                    <span className="truncate">{club.email}</span>
                                  </div>
                                )}
                                {club.president_name && (
                                  <div className="flex items-center gap-1.5 text-xs text-slate-600">
                                    <Star className="w-3.5 h-3.5 text-slate-400" />
                                    <span>{club.president_name}</span>
                                  </div>
                                )}
                                {club.member_count !== null && (
                                  <div className="flex items-center gap-1.5 text-xs text-slate-600">
                                    <Users className="w-3.5 h-3.5 text-slate-400" />
                                    <span>{club.member_count} membres</span>
                                  </div>
                                )}
                                {club.founded_year && (
                                  <div className="flex items-center gap-1.5 text-xs text-slate-600">
                                    <Calendar className="w-3.5 h-3.5 text-slate-400" />
                                    <span>Fondé {club.founded_year}</span>
                                  </div>
                                )}
                              </div>
                            </div>
                            <button
                              onClick={() => startEditClub(club)}
                              className="flex-shrink-0 p-2 rounded-lg text-slate-400 hover:text-blue-600 hover:bg-blue-50 transition-colors"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* ── Tab: Coaches ── */}
            {activeTab === 'coaches' && (
              <div className="space-y-4">
                <h2 className="text-base font-semibold text-slate-800 mb-2">Coachs ({filteredCoaches.length})</h2>
                {loading ? (
                  <div className="flex justify-center py-12"><div className="w-8 h-8 border-4 border-blue-600 border-t-transparent rounded-full animate-spin" /></div>
                ) : filteredCoaches.length === 0 ? (
                  <div className="text-center py-12 text-slate-400">
                    <UserCheck className="w-10 h-10 mx-auto mb-3 opacity-30" />
                    <p className="text-sm">Aucun coach trouvé</p>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b border-slate-100">
                          <th className="text-left py-3 px-4 text-xs font-semibold text-slate-500 uppercase tracking-wide">Coach</th>
                          <th className="text-left py-3 px-4 text-xs font-semibold text-slate-500 uppercase tracking-wide">Club</th>
                          <th className="text-left py-3 px-4 text-xs font-semibold text-slate-500 uppercase tracking-wide">Ceinture</th>
                          <th className="text-left py-3 px-4 text-xs font-semibold text-slate-500 uppercase tracking-wide">Contact</th>
                          <th className="text-left py-3 px-4 text-xs font-semibold text-slate-500 uppercase tracking-wide">Statut</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-50">
                        {filteredCoaches.map(coach => (
                          <tr key={coach.id} className="hover:bg-slate-50 transition-colors">
                            <td className="py-3 px-4">
                              <div className="flex items-center gap-3">
                                <div className="w-8 h-8 rounded-full bg-gradient-to-br from-violet-500 to-purple-600 flex items-center justify-center text-white text-xs font-bold flex-shrink-0">
                                  {coach.full_name.charAt(0).toUpperCase()}
                                </div>
                                <span className="font-medium text-slate-800">{coach.full_name}</span>
                              </div>
                            </td>
                            <td className="py-3 px-4 text-slate-600">{coach.club_name || <span className="text-slate-300">—</span>}</td>
                            <td className="py-3 px-4">
                              {coach.belt_grade ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-amber-50 border border-amber-200 text-amber-700 rounded-full text-xs font-medium">
                                  <Award className="w-3 h-3" />{coach.belt_grade}
                                </span>
                              ) : <span className="text-slate-300">—</span>}
                            </td>
                            <td className="py-3 px-4">
                              <div className="flex flex-col gap-0.5">
                                {coach.email && <span className="text-xs text-slate-600 flex items-center gap-1"><Mail className="w-3 h-3 text-slate-400" />{coach.email}</span>}
                                {coach.phone && <span className="text-xs text-slate-600 flex items-center gap-1"><Phone className="w-3 h-3 text-slate-400" />{coach.phone}</span>}
                              </div>
                            </td>
                            <td className="py-3 px-4">
                              <StatusBadge status={coach.is_active ? 'active' : 'inactive'} />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {/* ── Tab: Members ── */}
            {activeTab === 'members' && (
              <div className="space-y-4">
                <h2 className="text-base font-semibold text-slate-800 mb-2">Membres ({filteredMembers.length})</h2>
                {loading ? (
                  <div className="flex justify-center py-12"><div className="w-8 h-8 border-4 border-blue-600 border-t-transparent rounded-full animate-spin" /></div>
                ) : filteredMembers.length === 0 ? (
                  <div className="text-center py-12 text-slate-400">
                    <Users className="w-10 h-10 mx-auto mb-3 opacity-30" />
                    <p className="text-sm">Aucun membre trouvé</p>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b border-slate-100">
                          <th className="text-left py-3 px-4 text-xs font-semibold text-slate-500 uppercase tracking-wide">Membre</th>
                          <th className="text-left py-3 px-4 text-xs font-semibold text-slate-500 uppercase tracking-wide">Rôle</th>
                          <th className="text-left py-3 px-4 text-xs font-semibold text-slate-500 uppercase tracking-wide">Club</th>
                          <th className="text-left py-3 px-4 text-xs font-semibold text-slate-500 uppercase tracking-wide">Ceinture</th>
                          <th className="text-left py-3 px-4 text-xs font-semibold text-slate-500 uppercase tracking-wide">Contact</th>
                          <th className="text-left py-3 px-4 text-xs font-semibold text-slate-500 uppercase tracking-wide">Statut</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-50">
                        {filteredMembers.map(member => (
                          <tr key={member.id} className="hover:bg-slate-50 transition-colors">
                            <td className="py-3 px-4">
                              <div className="flex items-center gap-3">
                                <div className="w-8 h-8 rounded-full bg-gradient-to-br from-sky-500 to-blue-600 flex items-center justify-center text-white text-xs font-bold flex-shrink-0">
                                  {member.full_name.charAt(0).toUpperCase()}
                                </div>
                                <span className="font-medium text-slate-800">{member.full_name}</span>
                              </div>
                            </td>
                            <td className="py-3 px-4">
                              <span className="inline-flex items-center px-2 py-0.5 bg-slate-100 text-slate-600 rounded-full text-xs font-medium capitalize">
                                {member.role}
                              </span>
                            </td>
                            <td className="py-3 px-4 text-slate-600">{member.club_name || <span className="text-slate-300">—</span>}</td>
                            <td className="py-3 px-4">
                              {member.belt_grade ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-amber-50 border border-amber-200 text-amber-700 rounded-full text-xs font-medium">
                                  <Award className="w-3 h-3" />{member.belt_grade}
                                </span>
                              ) : <span className="text-slate-300">—</span>}
                            </td>
                            <td className="py-3 px-4">
                              <div className="flex flex-col gap-0.5">
                                {member.email && <span className="text-xs text-slate-600 flex items-center gap-1"><Mail className="w-3 h-3 text-slate-400" />{member.email}</span>}
                                {member.phone && <span className="text-xs text-slate-600 flex items-center gap-1"><Phone className="w-3 h-3 text-slate-400" />{member.phone}</span>}
                              </div>
                            </td>
                            <td className="py-3 px-4">
                              <StatusBadge status={member.is_active ? 'active' : 'inactive'} />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {/* ── Tab: Contacts ── */}
            {activeTab === 'contacts' && (
              <div className="space-y-4">
                <h2 className="text-base font-semibold text-slate-800 mb-2">Annuaire des Coordonnées</h2>
                {loading ? (
                  <div className="flex justify-center py-12"><div className="w-8 h-8 border-4 border-blue-600 border-t-transparent rounded-full animate-spin" /></div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                    {filteredClubs.map(club => {
                      const websiteUrl = normalizeExternalUrl(club.website);
                      return (
                      <div key={club.id} className="bg-slate-50 border border-slate-200 rounded-xl p-4 hover:border-blue-200 transition-colors">
                        <div className="flex items-center gap-3 mb-3">
                          <div className="w-9 h-9 rounded-lg bg-gradient-to-br from-blue-500 to-indigo-600 flex items-center justify-center flex-shrink-0">
                            <Building2 className="w-4 h-4 text-white" />
                          </div>
                          <div className="min-w-0">
                            <h3 className="font-semibold text-slate-900 text-sm truncate">{club.name}</h3>
                            <p className="text-xs text-slate-500">{[club.city, club.region].filter(Boolean).join(', ') || '—'}</p>
                          </div>
                        </div>
                        <div className="space-y-2">
                          {club.phone && (
                            <a href={`tel:${club.phone}`} className="flex items-center gap-2 text-xs text-slate-700 hover:text-blue-600 transition-colors">
                              <Phone className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" />
                              <span>{club.phone}</span>
                            </a>
                          )}
                          {club.email && (
                            <a href={`mailto:${club.email}`} className="flex items-center gap-2 text-xs text-slate-700 hover:text-blue-600 transition-colors">
                              <Mail className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" />
                              <span className="truncate">{club.email}</span>
                            </a>
                          )}
                          {club.address && (
                            <div className="flex items-start gap-2 text-xs text-slate-600">
                              <MapPin className="w-3.5 h-3.5 text-slate-400 flex-shrink-0 mt-0.5" />
                              <span>{club.address}</span>
                            </div>
                          )}
                          {websiteUrl && (
                            <a href={websiteUrl} target="_blank" rel="noopener noreferrer" className="flex items-center gap-2 text-xs text-blue-600 hover:underline">
                              <Globe className="w-3.5 h-3.5 flex-shrink-0" />
                              <span className="truncate">{club.website}</span>
                            </a>
                          )}
                          {club.president_name && (
                            <div className="flex items-center gap-2 text-xs text-slate-600">
                              <Star className="w-3.5 h-3.5 text-amber-400 flex-shrink-0" />
                              <span>Président : {club.president_name}</span>
                            </div>
                          )}
                          {club.coach_name && (
                            <div className="flex items-center gap-2 text-xs text-slate-600">
                              <UserCheck className="w-3.5 h-3.5 text-violet-400 flex-shrink-0" />
                              <span>Coach : {club.coach_name}</span>
                            </div>
                          )}
                        </div>
                      </div>
                      );
                    })}
                    {filteredClubs.length === 0 && (
                      <div className="col-span-3 text-center py-12 text-slate-400">
                        <Phone className="w-10 h-10 mx-auto mb-3 opacity-30" />
                        <p className="text-sm">Aucune coordonnée disponible</p>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* ── Tab: Fees ── */}
            {activeTab === 'fees' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between mb-2">
                  <h2 className="text-base font-semibold text-slate-800">Frais de Compétition ({filteredFees.length})</h2>
                  <div className="flex gap-2">
                    {['all', 'unpaid', 'partial', 'paid'].map(s => (
                      <button key={s} className="px-3 py-1 text-xs font-medium rounded-full border border-slate-200 text-slate-600 hover:bg-slate-50 transition-colors capitalize">
                        {s === 'all' ? 'Tous' : STATUS_CONFIG[s]?.label || s}
                      </button>
                    ))}
                  </div>
                </div>
                {loading ? (
                  <div className="flex justify-center py-12"><div className="w-8 h-8 border-4 border-blue-600 border-t-transparent rounded-full animate-spin" /></div>
                ) : filteredFees.length === 0 ? (
                  <div className="text-center py-12 text-slate-400">
                    <DollarSign className="w-10 h-10 mx-auto mb-3 opacity-30" />
                    <p className="text-sm">Aucun frais trouvé</p>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b border-slate-100">
                          <th className="text-left py-3 px-4 text-xs font-semibold text-slate-500 uppercase tracking-wide">Athlète</th>
                          <th className="text-left py-3 px-4 text-xs font-semibold text-slate-500 uppercase tracking-wide">Compétition</th>
                          <th className="text-right py-3 px-4 text-xs font-semibold text-slate-500 uppercase tracking-wide">Montant Dû</th>
                          <th className="text-right py-3 px-4 text-xs font-semibold text-slate-500 uppercase tracking-wide">Payé</th>
                          <th className="text-left py-3 px-4 text-xs font-semibold text-slate-500 uppercase tracking-wide">Échéance</th>
                          <th className="text-left py-3 px-4 text-xs font-semibold text-slate-500 uppercase tracking-wide">Statut</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-50">
                        {filteredFees.map(fee => (
                          <tr key={fee.id} className="hover:bg-slate-50 transition-colors">
                            <td className="py-3 px-4 font-medium text-slate-800">{fee.athlete_name || <span className="text-slate-300">—</span>}</td>
                            <td className="py-3 px-4 text-slate-600">{fee.event_title || <span className="text-slate-300">—</span>}</td>
                            <td className="py-3 px-4 text-right font-semibold text-slate-900">{formatCurrencyXOF(fee.amount_due)}</td>
                            <td className="py-3 px-4 text-right text-emerald-700 font-medium">{formatCurrencyXOF(fee.amount_paid)}</td>
                            <td className="py-3 px-4 text-slate-500 text-xs">
                              {fee.due_date ? new Date(fee.due_date).toLocaleDateString('fr-FR') : '—'}
                            </td>
                            <td className="py-3 px-4">
                              <StatusBadge status={fee.payment_status} />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {/* ── Tab: Communication ── */}
            {activeTab === 'communication' && (
              <div className="space-y-5">
                <div className="flex items-center justify-between">
                  <h2 className="text-base font-semibold text-slate-800">Communication Club</h2>
                  <div className="flex items-center gap-2">
                    <label className="text-xs text-slate-500 font-medium">Canal :</label>
                    <select
                      value={selectedChannel}
                      onChange={e => setSelectedChannel(e.target.value)}
                      className="text-sm border border-slate-200 rounded-lg px-3 py-1.5 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                    >
                      <option value="general">Général</option>
                      <option value="coaches">Coachs</option>
                      <option value="competitions">Compétitions</option>
                      <option value="admin">Administration</option>
                    </select>
                  </div>
                </div>

                {/* Message composer */}
                <div className="bg-slate-50 border border-slate-200 rounded-xl p-4">
                  <label className="block text-xs font-semibold text-slate-600 mb-2 uppercase tracking-wide">Nouveau Message</label>
                  <textarea
                    value={newMessage}
                    onChange={e => setNewMessage(e.target.value)}
                    placeholder="Rédigez votre message pour les clubs et membres..."
                    rows={3}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none"
                  />
                  <div className="flex justify-end mt-3">
                    <button
                      onClick={sendMessage}
                      disabled={!newMessage.trim() || sendingMessage}
                      className="flex items-center gap-2 px-5 py-2 bg-blue-600 text-white rounded-lg text-sm font-medium hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                    >
                      <Send className="w-4 h-4" />
                      {sendingMessage ? 'Envoi...' : 'Envoyer'}
                    </button>
                  </div>
                </div>

                {/* Messages list */}
                <div className="space-y-3">
                  <h3 className="text-sm font-semibold text-slate-700">Messages Récents</h3>
                  {loading ? (
                    <div className="flex justify-center py-8"><div className="w-8 h-8 border-4 border-blue-600 border-t-transparent rounded-full animate-spin" /></div>
                  ) : messages.length === 0 ? (
                    <div className="text-center py-10 text-slate-400">
                      <MessageSquare className="w-10 h-10 mx-auto mb-3 opacity-30" />
                      <p className="text-sm">Aucun message récent</p>
                    </div>
                  ) : (
                    messages.map(msg => (
                      <div key={msg.id} className={`flex gap-3 p-4 rounded-xl border transition-colors ${msg.is_read ? 'bg-white border-slate-100' : 'bg-blue-50/40 border-blue-100'}`}>
                        <div className="w-8 h-8 rounded-full bg-gradient-to-br from-blue-500 to-indigo-600 flex items-center justify-center text-white text-xs font-bold flex-shrink-0">
                          {msg.sender_name.charAt(0).toUpperCase()}
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-2 mb-1">
                            <span className="text-sm font-semibold text-slate-800">{msg.sender_name}</span>
                            <div className="flex items-center gap-2">
                              <span className="text-xs px-2 py-0.5 bg-slate-100 text-slate-500 rounded-full">{msg.channel}</span>
                              <span className="text-xs text-slate-400">
                                {new Date(msg.created_at).toLocaleString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}
                              </span>
                            </div>
                          </div>
                          <p className="text-sm text-slate-700 leading-relaxed">{msg.content}</p>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}

          </div>
        </div>
      </div>
    </div>
  );
}
