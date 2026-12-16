'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { Users, DollarSign, ClipboardList, BarChart2, Search, RefreshCw, CheckCircle2, Clock, XCircle, TrendingUp, Shield, Filter, Building2, Pencil, Save, X, Plus, Trash2, Phone, Mail, MapPin, Calendar, Award, FileText, Upload } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useClubGuard } from '@/hooks/useClubGuard';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import ClubLogo from '@/components/ClubLogo';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  PieChart, Pie, Cell, Legend
} from 'recharts';
import Icon from '@/components/ui/AppIcon';


// ─── Types ────────────────────────────────────────────────────────────────────

type ActiveTab = 'profile' | 'members' | 'fees' | 'registrations' | 'performance';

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
  logo_url: string | null;
  status: string | null;
  license_number: string | null;
  president_name: string | null;
  coach_name: string | null;
  member_count: number | null;
}

interface ClubMember {
  id: string;
  full_name: string;
  email: string | null;
  phone: string | null;
  belt_grade: string | null;
  member_status: string;
  license_no: string | null;
  date_of_birth: string | null;
  gender: string | null;
  joined_at: string | null;
  notes: string | null;
}

interface Athlete {
  id: string;
  fullName: string;
  beltGrade: string | null;
  gender: string | null;
  weightCategory: string | null;
  ageCategory: string | null;
  status: string | null;
  clubName: string | null;
  licenseNumber: string | null;
  createdAt: string;
}

interface ParticipationFee {
  id: string;
  label: string;
  feeType: string;
  amountDue: number;
  amountPaid: number;
  paymentStatus: string;
  dueDate: string | null;
  paidDate: string | null;
  athleteName: string | null;
  eventTitle: string | null;
}

interface EventRegistration {
  id: string;
  fullName: string;
  email: string;
  clubName: string | null;
  beltGrade: string | null;
  weightCategory: string | null;
  ageCategory: string | null;
  registrationStatus: string;
  submittedAt: string;
  eventTitle: string | null;
  eventDate: string | null;
}

interface PerformanceMetric {
  athleteId: string;
  athleteName: string;
  wins: number;
  losses: number;
  totalMatches: number;
  winRate: number;
  category: string | null;
}

interface ClubStats {
  totalAthletes: number;
  activeAthletes: number;
  totalFeesDue: number;
  totalFeesPaid: number;
  pendingRegistrations: number;
  approvedRegistrations: number;
  avgWinRate: number;
  totalMembers: number;
}

// ─── Config ───────────────────────────────────────────────────────────────────

const ALLOWED_ROLES = ['club', 'federation', 'ligue'];

const tabs: { key: ActiveTab; label: string; icon: React.ElementType }[] = [
  { key: 'profile',       label: 'Profil Club',            icon: Building2 },
  { key: 'members',       label: 'Membres',                icon: Users },
  { key: 'fees',          label: 'Frais & Factures',       icon: DollarSign },
  { key: 'registrations', label: 'Inscriptions',           icon: ClipboardList },
  { key: 'performance',   label: 'Performance',            icon: BarChart2 },
];

const feeStatusConfig: Record<string, { label: string; color: string; bg: string; icon: React.ElementType }> = {
  payé:       { label: 'Payé',       color: 'text-green-700',  bg: 'bg-green-100',  icon: CheckCircle2 },
  en_attente: { label: 'En attente', color: 'text-amber-700',  bg: 'bg-amber-100',  icon: Clock },
  exonéré:    { label: 'Exonéré',    color: 'text-blue-700',   bg: 'bg-blue-100',   icon: Shield },
  annulé:     { label: 'Annulé',     color: 'text-red-700',    bg: 'bg-red-100',    icon: XCircle },
};

const regStatusConfig: Record<string, { label: string; color: string; bg: string }> = {
  pending:    { label: 'En attente', color: 'text-amber-700',  bg: 'bg-amber-100' },
  approved:   { label: 'Approuvée',  color: 'text-green-700',  bg: 'bg-green-100' },
  rejected:   { label: 'Rejetée',    color: 'text-red-700',    bg: 'bg-red-100' },
  waitlisted: { label: 'Liste att.', color: 'text-blue-700',   bg: 'bg-blue-100' },
};

const memberStatusConfig: Record<string, { label: string; color: string; bg: string }> = {
  actif:      { label: 'Actif',      color: 'text-green-700',  bg: 'bg-green-100' },
  inactif:    { label: 'Inactif',    color: 'text-navy-600',   bg: 'bg-navy-100' },
  suspendu:   { label: 'Suspendu',   color: 'text-red-700',    bg: 'bg-red-100' },
  en_attente: { label: 'En attente', color: 'text-amber-700',  bg: 'bg-amber-100' },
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

const PIE_COLORS = ['#f97316', '#3b82f6', '#10b981', '#f59e0b', '#8b5cf6'];

const inputClass = 'w-full px-3.5 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 placeholder-navy-300 focus:outline-none focus:ring-2 focus:ring-primary-300 focus:border-primary-400 transition-all bg-white';

// ─── Component ────────────────────────────────────────────────────────────────

export default function ClubManagerPage() {
  const { user, profile, role, isSuperAdmin, loading: authLoading } = useAuth();
  const { isAuthorized, isLoading: guardLoading } = useClubGuard();
  const supabase = createClient();
  const { toasts, addToast, removeToast } = useToast();

  const [activeTab, setActiveTab] = useState<ActiveTab>('profile');
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');

  // Club profile
  const [clubProfile, setClubProfile] = useState<ClubProfile | null>(null);
  const [editingProfile, setEditingProfile] = useState(false);
  const [profileDraft, setProfileDraft] = useState<Partial<ClubProfile>>({});
  const [savingProfile, setSavingProfile] = useState(false);
  const [uploadingLogo, setUploadingLogo] = useState(false);

  // Members
  const [members, setMembers] = useState<ClubMember[]>([]);
  const [showMemberModal, setShowMemberModal] = useState(false);
  const [editingMember, setEditingMember] = useState<Partial<ClubMember> | null>(null);
  const [savingMember, setSavingMember] = useState(false);

  // Other data
  const [athletes, setAthletes] = useState<Athlete[]>([]);
  const [fees, setFees] = useState<ParticipationFee[]>([]);
  const [registrations, setRegistrations] = useState<EventRegistration[]>([]);
  const [performanceMetrics, setPerformanceMetrics] = useState<PerformanceMetric[]>([]);
  const [clubStats, setClubStats] = useState<ClubStats>({
    totalAthletes: 0, activeAthletes: 0,
    totalFeesDue: 0, totalFeesPaid: 0,
    pendingRegistrations: 0, approvedRegistrations: 0,
    avgWinRate: 0, totalMembers: 0,
  });

  const isAllowed = !authLoading && (isSuperAdmin || (profile && ALLOWED_ROLES.includes(profile.role)));

  // ─── Data Fetching ──────────────────────────────────────────────────────────

  const fetchClubProfile = useCallback(async () => {
    if (!profile?.clubId) {
      if (profile?.role === 'club') {
        setClubProfile(null);
        return;
      }
      // Try to find club by user profile
      if (profile?.role === 'ligue' && !profile.ligueId) {
        setClubProfile(null);
        return;
      }
      let clubQuery = supabase.from('clubs').select('*');
      if (profile?.role === 'ligue') clubQuery = clubQuery.eq('ligue_id', profile.ligueId);
      const { data } = await clubQuery.order('name').limit(1).maybeSingle();
      if (data) setClubProfile(data as ClubProfile);
      return;
    }
    const { data, error } = await supabase
      .from('clubs')
      .select('*')
      .eq('id', profile.clubId)
      .single();
    if (error && error.code !== 'PGRST116') addToast({ type: 'error', message: error.message });
    if (data) setClubProfile(data as ClubProfile);
  }, [profile?.clubId, profile?.ligueId, profile?.role]);

  const fetchMembers = useCallback(async () => {
    const query = supabase
      .from('club_members')
      .select('*')
      .order('full_name');
    if (profile?.clubId) query.eq('club_id', profile.clubId);
    const { data, error } = await query;
    if (error) addToast({ type: 'error', message: 'Erreur chargement membres: ' + error.message });
    else setMembers((data as ClubMember[]) || []);
  }, [profile?.clubId]);

  const fetchAthletes = useCallback(async () => {
    const { data, error } = await supabase
      .from('athletes')
      .select('id, full_name:name, belt_grade:belt, gender, weight_category:category, age_category:category, status, club_name:club, license_number:license_no, created_at')
      .order('name', { ascending: true });
    if (error) { addToast({ type: 'error', message: 'Erreur chargement athlètes' }); return; }
    setAthletes((data || []).map((a: any) => ({
      id: a.id,
      fullName: a.full_name,
      beltGrade: a.belt_grade,
      gender: a.gender,
      weightCategory: a.weight_category,
      ageCategory: a.age_category,
      status: a.status,
      clubName: a.club_name,
      licenseNumber: a.license_number,
      createdAt: a.created_at,
    })));
  }, []);

  const fetchFees = useCallback(async () => {
    const { data, error } = await supabase
      .from('participation_fees')
      .select(`id, label, fee_type, amount_due, amount_paid, payment_status, due_date, paid_date, athletes!participation_fees_athlete_id_fkey(full_name:name), tkd_events!participation_fees_event_id_fkey(title)`)
      .order('created_at', { ascending: false });
    if (error) { addToast({ type: 'error', message: 'Erreur chargement frais' }); return; }
    setFees((data || []).map((f: any) => ({
      id: f.id, label: f.label, feeType: f.fee_type,
      amountDue: f.amount_due, amountPaid: f.amount_paid,
      paymentStatus: f.payment_status, dueDate: f.due_date, paidDate: f.paid_date,
      athleteName: f.athletes?.full_name ?? null,
      eventTitle: f.tkd_events?.title ?? null,
    })));
  }, []);

  const fetchRegistrations = useCallback(async () => {
    const { data, error } = await supabase
      .from('event_registrations')
      .select(`id, full_name, email, club_name, belt_grade, weight_category, age_category, registration_status, submitted_at, tkd_events!event_registrations_event_id_fkey(title)`)
      .order('submitted_at', { ascending: false });
    if (error) { addToast({ type: 'error', message: 'Erreur chargement inscriptions' }); return; }
    setRegistrations((data || []).map((r: any) => ({
      id: r.id, fullName: r.full_name, email: r.email, clubName: r.club_name,
      beltGrade: r.belt_grade, weightCategory: r.weight_category, ageCategory: r.age_category,
      registrationStatus: r.registration_status, submittedAt: r.submitted_at,
      eventTitle: r.tkd_events?.title ?? null, eventDate: r.tkd_events?.event_date ?? null,
    })));
  }, []);

  const fetchPerformance = useCallback(async () => {
    const { data, error } = await supabase
      .from('match_scores')
      .select('id, winner_athlete_id, athlete_red_id, athlete_blue_id, athlete_red_name, athlete_blue_name, category:category_name');
    if (error) { addToast({ type: 'error', message: 'Erreur chargement performances' }); return; }
    const map: Record<string, { name: string; wins: number; losses: number; category: string | null }> = {};
    (data || []).forEach((m: any) => {
      const wId = m.winner_athlete_id;
      const lId = !wId ? null : (wId === m.athlete_red_id ? m.athlete_blue_id : m.athlete_red_id);
      const wName = (wId === m.athlete_red_id ? m.athlete_red_name : m.athlete_blue_name) ?? 'Inconnu';
      const lName = (wId === m.athlete_red_id ? m.athlete_blue_name : m.athlete_red_name) ?? 'Inconnu';
      if (wId) { if (!map[wId]) map[wId] = { name: wName, wins: 0, losses: 0, category: m.category }; map[wId].wins += 1; }
      if (lId) { if (!map[lId]) map[lId] = { name: lName, wins: 0, losses: 0, category: m.category }; map[lId].losses += 1; }
    });
    const metrics: PerformanceMetric[] = Object.entries(map).map(([id, v]) => ({
      athleteId: id, athleteName: v.name, wins: v.wins, losses: v.losses,
      totalMatches: v.wins + v.losses,
      winRate: v.wins + v.losses > 0 ? Math.round((v.wins / (v.wins + v.losses)) * 100) : 0,
      category: v.category,
    })).sort((a, b) => b.winRate - a.winRate);
    setPerformanceMetrics(metrics);
  }, []);

  const computeStats = useCallback((
    aths: Athlete[], fs: ParticipationFee[], regs: EventRegistration[],
    perf: PerformanceMetric[], mems: ClubMember[]
  ) => {
    setClubStats({
      totalAthletes: aths.length,
      activeAthletes: aths.filter(a => a.status === 'actif').length,
      totalFeesDue: fs.reduce((s, f) => s + f.amountDue, 0),
      totalFeesPaid: fs.reduce((s, f) => s + f.amountPaid, 0),
      pendingRegistrations: regs.filter(r => r.registrationStatus === 'pending').length,
      approvedRegistrations: regs.filter(r => r.registrationStatus === 'approved').length,
      avgWinRate: perf.length > 0 ? Math.round(perf.reduce((s, p) => s + p.winRate, 0) / perf.length) : 0,
      totalMembers: mems.length,
    });
  }, []);

  const loadAll = useCallback(async () => {
    setLoading(true);
    await Promise.allSettled([
      fetchClubProfile(), fetchMembers(), fetchAthletes(),
      fetchFees(), fetchRegistrations(), fetchPerformance(),
    ]);
    setLoading(false);
  }, [fetchClubProfile, fetchMembers, fetchAthletes, fetchFees, fetchRegistrations, fetchPerformance]);

  useEffect(() => {
    if (!authLoading && user) loadAll();
    else if (!authLoading && !user) setLoading(false);
  }, [authLoading, user, loadAll]);

  useEffect(() => {
    computeStats(athletes, fees, registrations, performanceMetrics, members);
  }, [athletes, fees, registrations, performanceMetrics, members, computeStats]);

  // ─── Club Profile Actions ───────────────────────────────────────────────────

  const startEditProfile = () => {
    setProfileDraft(clubProfile || {});
    setEditingProfile(true);
  };

  const saveProfile = async () => {
    if (!clubProfile?.id) return;
    setSavingProfile(true);
    const { error } = await supabase
      .from('clubs')
      .update({
        name: profileDraft.name,
        city: profileDraft.city,
        district: profileDraft.region,
        address: profileDraft.address,
        phone: profileDraft.phone,
        email: profileDraft.email,
        website: profileDraft.website,
        founded_year: profileDraft.founded_year,
        president_name: profileDraft.president_name,
        coach_name: profileDraft.coach_name,
      })
      .eq('id', clubProfile.id);
    setSavingProfile(false);
    if (error) addToast({ type: 'error', message: error.message });
    else {
      addToast({ type: 'success', message: 'Profil du club mis à jour' });
      setEditingProfile(false);
      fetchClubProfile();
    }
  };

  const uploadClubLogo = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || !clubProfile?.id) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 3 * 1024 * 1024 || file.size === 0) {
      addToast({ type: 'error', message: 'Choisissez un logo PNG, JPEG ou WebP de 3 Mo maximum.' });
      return;
    }

    setUploadingLogo(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session?.access_token) throw new Error('Votre session a expiré. Reconnectez-vous.');
      const response = await fetch(`/api/storage/club-logos/${clubProfile.id}`, {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${session.access_token}`,
          'Content-Type': file.type,
        },
        body: file,
      });
      const savedLogo = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(savedLogo.error || 'Le logo n’a pas pu être enregistré.');

      setClubProfile(current => current ? { ...current, logo_url: savedLogo.objectPath } : current);
      addToast({ type: 'success', message: 'Logo du club mis à jour.' });
    } catch (error: any) {
      addToast({ type: 'error', message: error?.message || 'Erreur lors du téléversement du logo.' });
    } finally {
      setUploadingLogo(false);
    }
  };

  const removeClubLogo = async () => {
    if (!clubProfile?.id || !window.confirm('Retirer le logo de ce club ?')) return;
    setUploadingLogo(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session?.access_token) throw new Error('Votre session a expiré. Reconnectez-vous.');
      const response = await fetch(`/api/storage/club-logos/${clubProfile.id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${session.access_token}` },
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || 'Le logo n’a pas pu être retiré.');
      setClubProfile(current => current ? { ...current, logo_url: null } : current);
      addToast({ type: 'success', message: 'Logo du club retiré.' });
    } catch (error: any) {
      addToast({ type: 'error', message: error?.message || 'Erreur lors du retrait du logo.' });
    } finally {
      setUploadingLogo(false);
    }
  };

  // ─── Member Actions ─────────────────────────────────────────────────────────

  const saveMember = async () => {
    if (!editingMember) return;
    setSavingMember(true);
    const payload = {
      club_id: clubProfile?.id || null,
      full_name: editingMember.full_name || '',
      email: editingMember.email || null,
      phone: editingMember.phone || null,
      belt_grade: editingMember.belt_grade || 'blanche',
      member_status: editingMember.member_status || 'actif',
      license_no: editingMember.license_no || null,
      date_of_birth: editingMember.date_of_birth || null,
      gender: editingMember.gender || null,
      notes: editingMember.notes || null,
    };
    let error: any;
    if (editingMember.id) {
      const result = await supabase.from('club_members').update(payload).eq('id', editingMember.id);
      error = result.error;
    } else {
      const result = await supabase.from('club_members').insert(payload);
      error = result.error;
    }
    setSavingMember(false);
    if (error) addToast({ type: 'error', message: error.message });
    else {
      addToast({ type: 'success', message: editingMember.id ? 'Membre mis à jour' : 'Membre ajouté' });
      setShowMemberModal(false);
      setEditingMember(null);
      fetchMembers();
    }
  };

  const deleteMember = async (id: string) => {
    const { error } = await supabase.from('club_members').delete().eq('id', id);
    if (error) addToast({ type: 'error', message: error.message });
    else { addToast({ type: 'success', message: 'Membre supprimé' }); fetchMembers(); }
  };

  // ─── Filtered Data ──────────────────────────────────────────────────────────

  const filteredAthletes = athletes.filter(a => {
    const matchSearch = !searchQuery || a.fullName.toLowerCase().includes(searchQuery.toLowerCase());
    const matchStatus = statusFilter === 'all' || a.status === statusFilter;
    return matchSearch && matchStatus;
  });

  const filteredMembers = members.filter(m => {
    const matchSearch = !searchQuery || m.full_name.toLowerCase().includes(searchQuery.toLowerCase());
    const matchStatus = statusFilter === 'all' || m.member_status === statusFilter;
    return matchSearch && matchStatus;
  });

  const filteredFees = fees.filter(f => {
    const matchSearch = !searchQuery ||
      f.label.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (f.athleteName || '').toLowerCase().includes(searchQuery.toLowerCase());
    const matchStatus = statusFilter === 'all' || f.paymentStatus === statusFilter;
    return matchSearch && matchStatus;
  });

  const filteredRegistrations = registrations.filter(r => {
    const matchSearch = !searchQuery ||
      r.fullName.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (r.eventTitle || '').toLowerCase().includes(searchQuery.toLowerCase());
    const matchStatus = statusFilter === 'all' || r.registrationStatus === statusFilter;
    return matchSearch && matchStatus;
  });

  // ─── Chart Data ─────────────────────────────────────────────────────────────

  const beltDistribution = Object.entries(
    athletes.reduce((acc, a) => {
      const belt = a.beltGrade || 'blanche';
      acc[belt] = (acc[belt] || 0) + 1;
      return acc;
    }, {} as Record<string, number>)
  ).map(([name, value]) => ({ name, value }));

  const feesByStatus = [
    { name: 'Payé', value: fees.filter(f => f.paymentStatus === 'payé').length },
    { name: 'En attente', value: fees.filter(f => f.paymentStatus === 'en_attente').length },
    { name: 'Exonéré', value: fees.filter(f => f.paymentStatus === 'exonéré').length },
    { name: 'Annulé', value: fees.filter(f => f.paymentStatus === 'annulé').length },
  ].filter(d => d.value > 0);

  const topPerformers = performanceMetrics.slice(0, 8);

  const fmt = (n: number) => `${Math.round(n).toLocaleString('fr-FR')} FCFA`;
  const fmtDate = (d: string | null) => d ? new Date(d).toLocaleDateString('fr-FR') : '—';

  // ─── Render ─────────────────────────────────────────────────────────────────

  if (authLoading || loading) {
    return (
      <div className="min-h-screen bg-navy-50">
        <TopBar />
        <div className="flex items-center justify-center h-[calc(100vh-64px)]">
          <div className="flex flex-col items-center gap-3">
            <div className="w-10 h-10 border-4 border-primary-500 border-t-transparent rounded-full animate-spin" />
            <p className="text-navy-500 text-sm">Chargement du tableau de bord...</p>
          </div>
        </div>
      </div>
    );
  }

  if (!isAllowed) {
    return (
      <div className="min-h-screen bg-navy-50">
        <TopBar />
        <div className="flex items-center justify-center h-[calc(100vh-64px)]">
          <div className="text-center">
            <Shield size={48} className="text-navy-300 mx-auto mb-3" />
            <p className="text-navy-600 font-600">Accès réservé aux gestionnaires de club</p>
            <p className="text-navy-400 text-sm mt-1">Connectez-vous avec un compte club, ligue ou fédération.</p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-navy-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <div className="max-w-screen-2xl mx-auto px-4 lg:px-8 xl:px-10 2xl:px-16 py-8">

        {/* Header */}
        <div className="flex items-center justify-between mb-6">
          <div>
            <h1 className="text-2xl font-800 text-navy-900">Espace Gestionnaire de Club</h1>
            <p className="text-navy-500 text-sm mt-0.5">Profil, membres, frais, inscriptions et performances</p>
          </div>
          <button onClick={loadAll}
            className="flex items-center gap-2 px-4 py-2 rounded-lg border border-navy-200 text-navy-600 hover:bg-navy-100 text-sm font-500 transition-all">
            <RefreshCw size={15} />Actualiser
          </button>
        </div>

        {/* KPI Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-3 mb-6">
          {[
            { label: 'Membres Club', value: clubStats.totalMembers, icon: Users, color: 'text-purple-600', bg: 'bg-purple-50' },
            { label: 'Total Athlètes', value: clubStats.totalAthletes, icon: Users, color: 'text-primary-600', bg: 'bg-primary-50' },
            { label: 'Actifs', value: clubStats.activeAthletes, icon: CheckCircle2, color: 'text-green-600', bg: 'bg-green-50' },
            { label: 'Frais Dus (FCFA)', value: fmt(clubStats.totalFeesDue), icon: DollarSign, color: 'text-amber-600', bg: 'bg-amber-50' },
            { label: 'Frais Payés (FCFA)', value: fmt(clubStats.totalFeesPaid), icon: CheckCircle2, color: 'text-green-600', bg: 'bg-green-50' },
            { label: 'Inscr. Att.', value: clubStats.pendingRegistrations, icon: Clock, color: 'text-amber-600', bg: 'bg-amber-50' },
            { label: 'Inscr. App.', value: clubStats.approvedRegistrations, icon: ClipboardList, color: 'text-blue-600', bg: 'bg-blue-50' },
            { label: 'Taux Victoire', value: `${clubStats.avgWinRate}%`, icon: TrendingUp, color: 'text-purple-600', bg: 'bg-purple-50' },
          ].map((kpi, i) => (
            <div key={i} className="bg-white rounded-xl border border-navy-100 p-3 card-shadow-sm">
              <div className={`w-8 h-8 rounded-lg ${kpi.bg} flex items-center justify-center mb-2`}>
                <kpi.icon size={15} className={kpi.color} />
              </div>
              <p className="text-lg font-800 text-navy-900 leading-tight">{kpi.value}</p>
              <p className="text-xs text-navy-500 mt-0.5 leading-snug">{kpi.label}</p>
            </div>
          ))}
        </div>

        {/* Tabs */}
        <div className="bg-white rounded-xl border border-navy-100 card-shadow-sm overflow-hidden">
          <div className="flex border-b border-navy-100 overflow-x-auto scrollbar-none">
            {tabs.map(tab => (
              <button key={tab.key}
                onClick={() => { setActiveTab(tab.key); setSearchQuery(''); setStatusFilter('all'); }}
                className={`flex items-center gap-2 px-4 sm:px-5 py-3.5 text-sm font-600 whitespace-nowrap transition-all border-b-2 min-h-[52px] ${
                  activeTab === tab.key
                    ? 'border-primary-500 text-primary-600 bg-primary-50/50' :'border-transparent text-navy-500 hover:text-navy-700 hover:bg-navy-50'
                }`}>
                <tab.icon size={16} />
                <span className="hidden sm:inline">{tab.label}</span>
                <span className="sm:hidden">{tab.label.split(' ')[0]}</span>
              </button>
            ))}
          </div>

          {/* Search & Filter Bar */}
          {activeTab !== 'performance' && activeTab !== 'profile' && (
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 sm:gap-3 px-4 sm:px-5 py-3 border-b border-navy-100 bg-navy-50/40">
              <div className="relative flex-1">
                <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
                <input type="text" placeholder="Rechercher..." value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                  className="w-full pl-9 pr-3 py-2.5 text-sm border border-navy-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-primary-300 min-h-[44px]" />
              </div>
              <div className="relative">
                <Filter size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
                <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)}
                  className="w-full sm:w-auto pl-8 pr-8 py-2.5 text-sm border border-navy-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-primary-300 appearance-none min-h-[44px]">
                  <option value="all">Tous les statuts</option>
                  {activeTab === 'members' && (<>
                    <option value="actif">Actif</option>
                    <option value="inactif">Inactif</option>
                    <option value="suspendu">Suspendu</option>
                    <option value="en_attente">En attente</option>
                  </>)}
                  {activeTab === 'fees' && (<>
                    <option value="payé">Payé</option>
                    <option value="en_attente">En attente</option>
                    <option value="exonéré">Exonéré</option>
                    <option value="annulé">Annulé</option>
                  </>)}
                  {activeTab === 'registrations' && (<>
                    <option value="pending">En attente</option>
                    <option value="approved">Approuvée</option>
                    <option value="rejected">Rejetée</option>
                    <option value="waitlisted">Liste d'attente</option>
                  </>)}
                </select>
              </div>
              {activeTab === 'members' && (
                <button onClick={() => { setEditingMember({}); setShowMemberModal(true); }}
                  className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-primary-500 text-white text-sm font-600 hover:bg-primary-600 transition-all min-h-[44px]">
                  <Plus size={14} />Ajouter
                </button>
              )}
            </div>
          )}

          {/* ── Profile Tab ── */}
          {activeTab === 'profile' && (
            <div className="p-4 sm:p-6">
              <div className="flex items-center justify-between mb-5">
                <h2 className="text-base font-700 text-navy-800 flex items-center gap-2">
                  <Building2 size={16} className="text-primary-500" />Profil du Club
                </h2>
                {!editingProfile ? (
                  <button onClick={startEditProfile}
                    className="flex items-center gap-2 px-4 py-2 rounded-xl border border-navy-200 text-sm text-navy-600 hover:bg-navy-50">
                    <Pencil size={14} />Modifier
                  </button>
                ) : (
                  <div className="flex gap-2">
                    <button onClick={() => setEditingProfile(false)}
                      className="flex items-center gap-2 px-4 py-2 rounded-xl border border-navy-200 text-sm text-navy-600 hover:bg-navy-50">
                      <X size={14} />Annuler
                    </button>
                    <button onClick={saveProfile} disabled={savingProfile}
                      className="flex items-center gap-2 px-4 py-2 rounded-xl bg-primary-500 text-white text-sm font-600 hover:bg-primary-600 disabled:opacity-60">
                      <Save size={14} />{savingProfile ? 'Sauvegarde...' : 'Enregistrer'}
                    </button>
                  </div>
                )}
              </div>

              {!clubProfile ? (
                <div className="text-center py-12">
                  <Building2 size={40} className="text-navy-200 mx-auto mb-3" />
                  <p className="text-navy-500">Aucun profil de club trouvé</p>
                  <p className="text-navy-400 text-sm mt-1">Votre compte n'est pas encore associé à un club.</p>
                </div>
              ) : editingProfile ? (
                <div className="space-y-5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {[
                      { label: 'Nom du Club', field: 'name' as const, type: 'text' },
                      { label: 'Ville', field: 'city' as const, type: 'text' },
                      { label: 'Région / Ligue', field: 'region' as const, type: 'text' },
                      { label: 'Adresse', field: 'address' as const, type: 'text' },
                      { label: 'Téléphone', field: 'phone' as const, type: 'text' },
                      { label: 'Email', field: 'email' as const, type: 'email' },
                      { label: 'Site Web', field: 'website' as const, type: 'url' },
                      { label: 'Année de Fondation', field: 'founded_year' as const, type: 'number' },
                      { label: 'Président', field: 'president_name' as const, type: 'text' },
                      { label: 'Entraîneur Principal', field: 'coach_name' as const, type: 'text' },
                      { label: 'Statut', field: 'status' as const, type: 'text' },
                      { label: 'N° Licence', field: 'license_number' as const, type: 'text' },
                    ].map(({ label, field, type }) => (
                      <div key={field}>
                        <label className="block text-xs font-600 text-navy-600 mb-1.5">{label}</label>
                        <input type={type}
                          value={(profileDraft[field] as string) || ''}
                          onChange={e => setProfileDraft(p => ({ ...p, [field]: type === 'number' ? parseInt(e.target.value) || null : e.target.value }))}
                          className={inputClass} />
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {[
                    { label: 'Nom', value: clubProfile.name, icon: Building2 },
                    { label: 'Ville', value: clubProfile.city, icon: MapPin },
                    { label: 'Région', value: clubProfile.region, icon: MapPin },
                    { label: 'Adresse', value: clubProfile.address, icon: MapPin },
                    { label: 'Téléphone', value: clubProfile.phone, icon: Phone },
                    { label: 'Email', value: clubProfile.email, icon: Mail },
                    { label: 'Site Web', value: clubProfile.website, icon: FileText },
                    { label: 'Fondé en', value: clubProfile.founded_year ? String(clubProfile.founded_year) : null, icon: Calendar },
                    { label: 'N° Licence', value: clubProfile.license_number, icon: Award },
                    { label: 'Président', value: clubProfile.president_name, icon: Users },
                    { label: 'Entraîneur', value: clubProfile.coach_name, icon: Users },
                    { label: 'Statut', value: clubProfile.status, icon: CheckCircle2 },
                  ].map(({ label, value, icon: Icon }) => (
                    <div key={label} className="bg-navy-50 rounded-xl p-4">
                      <div className="flex items-center gap-2 mb-1">
                        <Icon size={13} className="text-navy-400" />
                        <span className="text-xs font-600 text-navy-500 uppercase tracking-wide">{label}</span>
                      </div>
                      <p className="text-sm font-600 text-navy-800">{value || '—'}</p>
                    </div>
                  ))}
                </div>
              )}

              {clubProfile && (
                <div className="mt-5 flex flex-wrap items-center gap-4 rounded-xl border border-navy-100 bg-navy-50/50 p-4">
                  <ClubLogo
                    logoUrl={clubProfile.logo_url}
                    clubName={clubProfile.name}
                    className="h-16 w-16 text-navy-400 bg-white"
                  />
                  <div className="min-w-[180px] flex-1">
                    <p className="text-sm font-700 text-navy-800">Logo du club</p>
                    <p className="mt-1 text-xs text-navy-500">PNG, JPEG ou WebP — 3 Mo maximum. Il sera visible sur les écrans activés.</p>
                  </div>
                  <label className={`inline-flex cursor-pointer items-center gap-2 rounded-lg bg-primary-600 px-3 py-2 text-sm font-600 text-white hover:bg-primary-700 ${uploadingLogo ? 'pointer-events-none opacity-60' : ''}`}>
                    <Upload size={14} />
                    {uploadingLogo ? 'Traitement...' : clubProfile.logo_url ? 'Changer' : 'Ajouter'}
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="sr-only"
                      disabled={uploadingLogo}
                      onChange={uploadClubLogo}
                    />
                  </label>
                  {clubProfile.logo_url && (
                    <button
                      type="button"
                      onClick={removeClubLogo}
                      disabled={uploadingLogo}
                      className="inline-flex items-center gap-2 rounded-lg border border-red-200 px-3 py-2 text-sm font-600 text-red-700 hover:bg-red-50 disabled:opacity-60"
                    >
                      <Trash2 size={14} /> Retirer
                    </button>
                  )}
                </div>
              )}

              {/* Affiliation summary */}
              <div className="mt-6 pt-5 border-t border-navy-100">
                <h3 className="text-sm font-700 text-navy-700 mb-3 flex items-center gap-2">
                  <Award size={14} className="text-amber-500" />Résumé de Participation
                </h3>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  {[
                    { label: 'Athlètes Inscrits', value: clubStats.totalAthletes, color: 'text-primary-600' },
                    { label: 'Compétitions', value: new Set(registrations.map(r => r.eventTitle)).size, color: 'text-blue-600' },
                    { label: 'Inscriptions Approuvées', value: clubStats.approvedRegistrations, color: 'text-green-600' },
                    { label: 'Taux Victoire Moyen', value: `${clubStats.avgWinRate}%`, color: 'text-purple-600' },
                  ].map((s, i) => (
                    <div key={i} className="bg-white rounded-xl border border-navy-100 p-4 text-center">
                      <p className={`text-xl font-800 ${s.color}`}>{s.value}</p>
                      <p className="text-xs text-navy-500 mt-1">{s.label}</p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* ── Members Tab ── */}
          {activeTab === 'members' && (
            <div className="p-4 sm:p-5">
              <p className="text-sm text-navy-500 mb-3">{filteredMembers.length} membre(s) trouvé(s)</p>
              {filteredMembers.length === 0 ? (
                <div className="text-center py-16">
                  <Users size={40} className="text-navy-300 mx-auto mb-3" />
                  <p className="text-navy-500">Aucun membre trouvé</p>
                  <button onClick={() => { setEditingMember({}); setShowMemberModal(true); }}
                    className="mt-3 flex items-center gap-2 px-4 py-2 rounded-xl bg-primary-500 text-white text-sm font-600 hover:bg-primary-600 mx-auto">
                    <Plus size={14} />Ajouter un membre
                  </button>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm min-w-[600px]">
                    <thead>
                      <tr className="border-b border-navy-100">
                        {['Nom', 'Ceinture', 'Genre', 'Statut', 'Licence', 'Téléphone', 'Adhésion', 'Actions'].map(h => (
                          <th key={h} className="text-left py-2.5 px-3 text-xs font-600 text-navy-500 uppercase tracking-wide">{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {filteredMembers.map(m => {
                        const sc = memberStatusConfig[m.member_status] || memberStatusConfig.actif;
                        return (
                          <tr key={m.id} className="border-b border-navy-50 hover:bg-navy-50/50 transition-colors">
                            <td className="py-3 px-3 font-600 text-navy-800 whitespace-nowrap">{m.full_name}</td>
                            <td className="py-3 px-3">
                              <span className={`px-2 py-0.5 rounded-full text-xs font-600 ${beltColors[m.belt_grade?.toLowerCase() || 'blanche'] || 'bg-gray-100 text-gray-700'}`}>
                                {m.belt_grade || '—'}
                              </span>
                            </td>
                            <td className="py-3 px-3 text-navy-600">{m.gender || '—'}</td>
                            <td className="py-3 px-3">
                              <span className={`px-2 py-0.5 rounded-full text-xs font-600 whitespace-nowrap ${sc.bg} ${sc.color}`}>
                                {sc.label}
                              </span>
                            </td>
                            <td className="py-3 px-3 font-mono text-xs text-navy-500">{m.license_no || '—'}</td>
                            <td className="py-3 px-3 text-navy-600 text-xs">{m.phone || '—'}</td>
                            <td className="py-3 px-3 text-navy-500 text-xs whitespace-nowrap">{fmtDate(m.joined_at)}</td>
                            <td className="py-3 px-3">
                              <div className="flex items-center gap-1">
                                <button onClick={() => { setEditingMember(m); setShowMemberModal(true); }}
                                  className="p-1.5 rounded-lg bg-navy-50 text-navy-600 hover:bg-navy-100">
                                  <Pencil size={12} />
                                </button>
                                <button onClick={() => deleteMember(m.id)}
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
              )}
            </div>
          )}

          {/* ── Fees Tab ── */}
          {activeTab === 'fees' && (
            <div className="p-4 sm:p-5">
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-5">
                {[
                  { label: 'Total Dû', value: `${fmt(fees.reduce((s, f) => s + f.amountDue, 0))}`, color: 'text-amber-600' },
                  { label: 'Total Payé', value: `${fmt(fees.reduce((s, f) => s + f.amountPaid, 0))}`, color: 'text-green-600' },
                  { label: 'Solde Restant', value: `${fmt(fees.reduce((s, f) => s + (f.amountDue - f.amountPaid), 0))}`, color: 'text-red-600' },
                  { label: 'Taux Recouvrement', value: fees.reduce((s, f) => s + f.amountDue, 0) > 0 ? `${Math.round((fees.reduce((s, f) => s + f.amountPaid, 0) / fees.reduce((s, f) => s + f.amountDue, 0)) * 100)}%` : '0%', color: 'text-blue-600' },
                ].map((c, i) => (
                  <div key={i} className="bg-navy-50 rounded-lg p-3 text-center">
                    <p className={`text-base sm:text-lg font-800 ${c.color} leading-tight`}>{c.value}</p>
                    <p className="text-xs text-navy-500 mt-0.5">{c.label}</p>
                  </div>
                ))}
              </div>
              <p className="text-sm text-navy-500 mb-3">{filteredFees.length} facture(s) trouvée(s)</p>
              {filteredFees.length === 0 ? (
                <div className="text-center py-16">
                  <DollarSign size={40} className="text-navy-300 mx-auto mb-3" />
                  <p className="text-navy-500">Aucune facture trouvée</p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm min-w-[600px]">
                    <thead>
                      <tr className="border-b border-navy-100">
                        {['Athlète', 'Événement', 'Libellé', 'Montant Dû', 'Montant Payé', 'Échéance', 'Statut'].map(h => (
                          <th key={h} className="text-left py-2.5 px-3 text-xs font-600 text-navy-500 uppercase tracking-wide">{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {filteredFees.map(f => {
                        const cfg = feeStatusConfig[f.paymentStatus] || feeStatusConfig['en_attente'];
                        const StatusIcon = cfg.icon;
                        return (
                          <tr key={f.id} className="border-b border-navy-50 hover:bg-navy-50/50 transition-colors">
                            <td className="py-3 px-3 font-600 text-navy-800 whitespace-nowrap">{f.athleteName || '—'}</td>
                            <td className="py-3 px-3 text-navy-600 max-w-[140px] truncate">{f.eventTitle || '—'}</td>
                            <td className="py-3 px-3 text-navy-600 whitespace-nowrap">{f.label}</td>
                            <td className="py-3 px-3 font-700 text-navy-800 whitespace-nowrap">{fmt(f.amountDue)}</td>
                            <td className="py-3 px-3 font-700 text-green-700 whitespace-nowrap">{fmt(f.amountPaid)}</td>
                            <td className="py-3 px-3 text-navy-500 whitespace-nowrap">{fmtDate(f.dueDate)}</td>
                            <td className="py-3 px-3">
                              <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-600 whitespace-nowrap ${cfg.bg} ${cfg.color}`}>
                                <StatusIcon size={11} />
                                {cfg.label}
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
              {feesByStatus.length > 0 && (
                <div className="mt-8 pt-6 border-t border-navy-100">
                  <h3 className="text-sm font-700 text-navy-700 mb-4">Répartition des Frais par Statut</h3>
                  <div className="h-48">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie data={feesByStatus} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={70} label={({ name, value }) => `${name} (${value})`}>
                          {feesByStatus.map((_, i) => (
                            <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />
                          ))}
                        </Pie>
                        <Tooltip /><Legend />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ── Registrations Tab ── */}
          {activeTab === 'registrations' && (
            <div className="p-4 sm:p-5">
              <p className="text-sm text-navy-500 mb-3">{filteredRegistrations.length} inscription(s) trouvée(s)</p>
              {filteredRegistrations.length === 0 ? (
                <div className="text-center py-16">
                  <ClipboardList size={40} className="text-navy-300 mx-auto mb-3" />
                  <p className="text-navy-500">Aucune inscription trouvée</p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm min-w-[640px]">
                    <thead>
                      <tr className="border-b border-navy-100">
                        {['Athlète', 'Compétition', 'Date Événement', 'Ceinture', 'Catégorie', 'Poids', 'Soumis le', 'Statut'].map(h => (
                          <th key={h} className="text-left py-2.5 px-3 text-xs font-600 text-navy-500 uppercase tracking-wide">{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {filteredRegistrations.map(r => {
                        const cfg = regStatusConfig[r.registrationStatus] || regStatusConfig['pending'];
                        return (
                          <tr key={r.id} className="border-b border-navy-50 hover:bg-navy-50/50 transition-colors">
                            <td className="py-3 px-3 font-600 text-navy-800 whitespace-nowrap">{r.fullName}</td>
                            <td className="py-3 px-3 text-navy-600 max-w-[140px] truncate">{r.eventTitle || '—'}</td>
                            <td className="py-3 px-3 text-navy-500 whitespace-nowrap">{fmtDate(r.eventDate)}</td>
                            <td className="py-3 px-3">
                              {r.beltGrade ? (
                                <span className={`px-2 py-0.5 rounded-full text-xs font-600 ${beltColors[r.beltGrade.toLowerCase()] || 'bg-gray-100 text-gray-700'}`}>{r.beltGrade}</span>
                              ) : '—'}
                            </td>
                            <td className="py-3 px-3 text-navy-600 whitespace-nowrap">{r.ageCategory || '—'}</td>
                            <td className="py-3 px-3 text-navy-600 whitespace-nowrap">{r.weightCategory || '—'}</td>
                            <td className="py-3 px-3 text-navy-500 whitespace-nowrap">{fmtDate(r.submittedAt)}</td>
                            <td className="py-3 px-3">
                              <span className={`px-2 py-0.5 rounded-full text-xs font-600 whitespace-nowrap ${cfg.bg} ${cfg.color}`}>
                                {cfg.label}
                              </span>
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

          {/* ── Performance Tab ── */}
          {activeTab === 'performance' && (
            <div className="p-4 sm:p-5">
              {performanceMetrics.length === 0 ? (
                <div className="text-center py-16">
                  <BarChart2 size={40} className="text-navy-300 mx-auto mb-3" />
                  <p className="text-navy-500">Aucune donnée de performance disponible</p>
                  <p className="text-navy-400 text-xs mt-1">Les métriques apparaîtront après l'enregistrement des résultats de matchs</p>
                </div>
              ) : (
                <>
                  <div className="mb-8">
                    <h3 className="text-sm font-700 text-navy-700 mb-4">Taux de Victoire — Top Athlètes</h3>
                    <div className="h-56 sm:h-64">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={topPerformers} margin={{ top: 5, right: 20, left: 0, bottom: 5 }}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                          <XAxis dataKey="athleteName" tick={{ fontSize: 11 }} tickFormatter={v => v.split(' ')[0]} />
                          <YAxis domain={[0, 100]} tickFormatter={v => `${v}%`} tick={{ fontSize: 11 }} />
                          <Tooltip formatter={(v: any) => [`${v}%`, 'Taux victoire']} />
                          <Bar dataKey="winRate" fill="#f97316" radius={[4, 4, 0, 0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                  <h3 className="text-sm font-700 text-navy-700 mb-3">Détail des Performances</h3>
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm min-w-[480px]">
                      <thead>
                        <tr className="border-b border-navy-100">
                          {['#', 'Athlète', 'Catégorie', 'Victoires', 'Défaites', 'Total Matchs', 'Taux Victoire'].map(h => (
                            <th key={h} className="text-left py-2.5 px-3 text-xs font-600 text-navy-500 uppercase tracking-wide">{h}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {performanceMetrics.map((p, i) => (
                          <tr key={p.athleteId} className="border-b border-navy-50 hover:bg-navy-50/50 transition-colors">
                            <td className="py-3 px-3 text-navy-400 font-600">#{i + 1}</td>
                            <td className="py-3 px-3 font-600 text-navy-800 whitespace-nowrap">{p.athleteName}</td>
                            <td className="py-3 px-3 text-navy-600 whitespace-nowrap">{p.category || '—'}</td>
                            <td className="py-3 px-3 font-700 text-green-700">{p.wins}</td>
                            <td className="py-3 px-3 font-700 text-red-600">{p.losses}</td>
                            <td className="py-3 px-3 text-navy-600">{p.totalMatches}</td>
                            <td className="py-3 px-3">
                              <div className="flex items-center gap-2">
                                <div className="flex-1 bg-navy-100 rounded-full h-1.5 max-w-[60px]">
                                  <div className="h-1.5 rounded-full bg-primary-500" style={{ width: `${p.winRate}%` }} />
                                </div>
                                <span className={`text-xs font-700 whitespace-nowrap ${p.winRate >= 60 ? 'text-green-600' : p.winRate >= 40 ? 'text-amber-600' : 'text-red-600'}`}>
                                  {p.winRate}%
                                </span>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Member Modal */}
      {showMemberModal && editingMember !== null && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between p-6 border-b border-navy-100">
              <h2 className="text-lg font-700 text-navy-800">{editingMember.id ? 'Modifier le membre' : 'Nouveau membre'}</h2>
              <button onClick={() => { setShowMemberModal(false); setEditingMember(null); }} className="p-2 rounded-xl hover:bg-navy-50">
                <X size={18} className="text-navy-500" />
              </button>
            </div>
            <div className="p-6 grid grid-cols-2 gap-4">
              <div className="col-span-2">
                <label className="block text-xs font-600 text-navy-600 mb-1.5">Nom complet *</label>
                <input value={editingMember.full_name || ''} onChange={e => setEditingMember(p => ({ ...p, full_name: e.target.value }))} className={inputClass} placeholder="Prénom Nom" />
              </div>
              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5">Email</label>
                <input type="email" value={editingMember.email || ''} onChange={e => setEditingMember(p => ({ ...p, email: e.target.value }))} className={inputClass} />
              </div>
              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5">Téléphone</label>
                <input value={editingMember.phone || ''} onChange={e => setEditingMember(p => ({ ...p, phone: e.target.value }))} className={inputClass} />
              </div>
              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5">Ceinture</label>
                <select value={editingMember.belt_grade || 'blanche'} onChange={e => setEditingMember(p => ({ ...p, belt_grade: e.target.value }))} className={inputClass}>
                  {['blanche', 'jaune', 'orange', 'verte', 'bleue', 'rouge', 'noire'].map(b => <option key={b} value={b}>{b.charAt(0).toUpperCase() + b.slice(1)}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5">Genre</label>
                <select value={editingMember.gender || ''} onChange={e => setEditingMember(p => ({ ...p, gender: e.target.value }))} className={inputClass}>
                  <option value="">Sélectionner...</option>
                  <option value="M">Masculin</option>
                  <option value="F">Féminin</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5">Statut</label>
                <select value={editingMember.member_status || 'actif'} onChange={e => setEditingMember(p => ({ ...p, member_status: e.target.value }))} className={inputClass}>
                  <option value="actif">Actif</option>
                  <option value="inactif">Inactif</option>
                  <option value="suspendu">Suspendu</option>
                  <option value="en_attente">En attente</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5">N° Licence</label>
                <input value={editingMember.license_no || ''} onChange={e => setEditingMember(p => ({ ...p, license_no: e.target.value }))} className={inputClass} />
              </div>
              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5">Date de Naissance</label>
                <input type="date" value={editingMember.date_of_birth || ''} onChange={e => setEditingMember(p => ({ ...p, date_of_birth: e.target.value }))} className={inputClass} />
              </div>
              <div className="col-span-2">
                <label className="block text-xs font-600 text-navy-600 mb-1.5">Notes</label>
                <textarea value={editingMember.notes || ''} onChange={e => setEditingMember(p => ({ ...p, notes: e.target.value }))} className={inputClass + ' resize-none'} rows={2} />
              </div>
            </div>
            <div className="flex justify-end gap-3 p-6 border-t border-navy-100">
              <button onClick={() => { setShowMemberModal(false); setEditingMember(null); }} className="px-4 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-600 hover:bg-navy-50">Annuler</button>
              <button onClick={saveMember} disabled={savingMember || !editingMember.full_name}
                className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-primary-500 text-white text-sm font-600 hover:bg-primary-600 disabled:opacity-60">
                <Save size={14} />{savingMember ? 'Sauvegarde...' : 'Enregistrer'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
