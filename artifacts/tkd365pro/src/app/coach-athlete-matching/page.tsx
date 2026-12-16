'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { Users, Search, UserPlus, CheckCircle2, Clock, XCircle, RefreshCw, ChevronDown, Shield, Star, Target, Swords, BookOpen, Dumbbell, X, AlertCircle, User, Building2, Bell, AlertTriangle, Send } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useStaffGuard } from '@/hooks/useStaffGuard';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import Icon from '@/components/ui/AppIcon';


// ─── Types ────────────────────────────────────────────────────────────────────

type MentorshipType = 'entrainement' | 'mentoring' | 'competition' | 'technique';
type AssignmentStatus = 'actif' | 'inactif' | 'suspendu';
type PanelView = 'coaches' | 'athletes' | 'assignments' | 'renewals';

interface CoachProfile {
  id: string;
  fullName: string;
  role: string;
  club: string | null;
  ligue: string | null;
  speciality: string | null;
  email: string | null;
  phone: string | null;
  assignedCount: number;
}

interface AthleteRow {
  id: string;
  name: string;
  licenseNo: string | null;
  club: string | null;
  belt: string | null;
  status: string | null;
  age: number | null;
  gender: string | null;
  category: string | null;
  weight: string | null;
  coachName: string | null;
  assignmentId: string | null;
}

interface Assignment {
  id: string;
  coachId: string;
  coachName: string;
  coachClub: string | null;
  athleteId: string;
  athleteName: string;
  athleteClub: string | null;
  athleteBelt: string | null;
  mentorshipType: MentorshipType;
  status: AssignmentStatus;
  notes: string | null;
  createdAt: string;
}

interface ExpiringAthlete {
  athleteId: string;
  athleteName: string;
  athleteEmail: string | null;
  coachId: string;
  coachName: string;
  club: string | null;
  belt: string | null;
  expiryType: 'licence' | 'assurance';
  expiryDate: string;
  daysUntilExpiry: number;
  reminderSent: boolean;
}

// ─── Config ───────────────────────────────────────────────────────────────────

const ALLOWED_ROLES = ['federation', 'ligue', 'maitre', 'staff', 'coach', 'club'];

const mentorshipConfig: Record<MentorshipType, { label: string; color: string; bg: string; icon: React.ElementType }> = {
  entrainement: { label: 'Entraînement',  color: 'text-blue-700',   bg: 'bg-blue-100',   icon: Dumbbell },
  mentoring:    { label: 'Mentorat',      color: 'text-purple-700', bg: 'bg-purple-100', icon: BookOpen },
  competition:  { label: 'Compétition',   color: 'text-red-700',    bg: 'bg-red-100',    icon: Swords },
  technique:    { label: 'Technique',     color: 'text-amber-700',  bg: 'bg-amber-100',  icon: Target },
};

const assignmentStatusConfig: Record<AssignmentStatus, { label: string; color: string; bg: string; icon: React.ElementType }> = {
  actif:    { label: 'Actif',    color: 'text-green-700', bg: 'bg-green-50 border border-green-200',  icon: CheckCircle2 },
  inactif:  { label: 'Inactif',  color: 'text-gray-600',  bg: 'bg-gray-50 border border-gray-200',    icon: Clock },
  suspendu: { label: 'Suspendu', color: 'text-red-700',   bg: 'bg-red-50 border border-red-200',      icon: XCircle },
};

const beltColors: Record<string, string> = {
  blanche: 'bg-gray-100 text-gray-700',
  jaune:   'bg-yellow-100 text-yellow-700',
  orange:  'bg-orange-100 text-orange-700',
  verte:   'bg-green-100 text-green-700',
  bleue:   'bg-blue-100 text-blue-700',
  rouge:   'bg-red-100 text-red-700',
  '1dan':  'bg-gray-900 text-white',
  '2dan':  'bg-gray-900 text-white',
  '3dan':  'bg-gray-900 text-white',
  '4dan':  'bg-gray-900 text-white',
  '5dan':  'bg-gray-900 text-white',
  '6dan':  'bg-gray-900 text-white',
};

// ─── Component ────────────────────────────────────────────────────────────────

export default function CoachAthleteMatchingPage() {
  const { user, profile, loading: authLoading } = useAuth();
  const { isAuthorized, isLoading: guardLoading } = useStaffGuard();
  const supabase = createClient();
  const { toasts, removeToast, addToast } = useToast();

  const [activeView, setActiveView] = useState<PanelView>('assignments');
  const [coaches, setCoaches] = useState<CoachProfile[]>([]);
  const [athletes, setAthletes] = useState<AthleteRow[]>([]);
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  // Renewal notifications state
  const [expiringAthletes, setExpiringAthletes] = useState<ExpiringAthlete[]>([]);
  const [renewalLoading, setRenewalLoading] = useState(false);
  const [sendingReminder, setSendingReminder] = useState<string | null>(null);
  const [renewalFilter, setRenewalFilter] = useState<'all' | 'urgent' | 'licence' | 'assurance'>('all');

  // Filters
  const [searchCoach, setSearchCoach] = useState('');
  const [searchAthlete, setSearchAthlete] = useState('');
  const [searchAssignment, setSearchAssignment] = useState('');
  const [filterMentorship, setFilterMentorship] = useState<string>('all');
  const [filterStatus, setFilterStatus] = useState<string>('all');
  const [filterBelt, setFilterBelt] = useState<string>('all');
  const [filterGender, setFilterGender] = useState<string>('all');

  // Assignment modal
  const [showAssignModal, setShowAssignModal] = useState(false);
  const [selectedCoach, setSelectedCoach] = useState<CoachProfile | null>(null);
  const [selectedAthlete, setSelectedAthlete] = useState<AthleteRow | null>(null);
  const [assignMentorshipType, setAssignMentorshipType] = useState<MentorshipType>('entrainement');
  const [assignNotes, setAssignNotes] = useState('');
  const [assignModalSearch, setAssignModalSearch] = useState('');
  const [assignStep, setAssignStep] = useState<'coach' | 'athlete' | 'confirm'>('coach');

  // ─── Data Fetching ─────────────────────────────────────────────────────────

  const fetchCoaches = useCallback(async () => {
    const { data, error } = await supabase
      .from('federation_staff')
      .select('id, full_name, role, club:entity_name, ligue:entity_name, speciality:position, email, phone')
      .eq('role', 'club')
      .order('full_name');
    if (error) { addToast({ type: 'error', message: error.message }); return; }

    // Count assignments per coach
    const { data: rosterData } = await supabase
      .from('coach_athlete_roster')
      .select('coach_id')
      .eq('status', 'actif');

    const countMap: Record<string, number> = {};
    (rosterData || []).forEach((r: { coach_id: string }) => {
      countMap[r.coach_id] = (countMap[r.coach_id] || 0) + 1;
    });

    setCoaches((data || []).map((c: {
      id: string; full_name: string; role: string; club: string | null;
      ligue: string | null; speciality: string | null; email: string | null; phone: string | null;
    }) => ({
      id: c.id,
      fullName: c.full_name,
      role: c.role,
      club: c.club,
      ligue: c.ligue,
      speciality: c.speciality,
      email: c.email,
      phone: c.phone,
      assignedCount: countMap[c.id] || 0,
    })));
  }, []);

  const fetchAthletes = useCallback(async () => {
    const { data, error } = await supabase
      .from('athletes')
      .select('id, name, license_no, club, belt, status, age, gender, category, weight, coach')
      .order('name');
    if (error) { addToast({ type: 'error', message: error.message }); return; }

    // Get current assignments
    const { data: rosterData } = await supabase
      .from('coach_athlete_roster')
      .select('id, athlete_id, coach_id')
      .eq('status', 'actif');

    const rosterMap: Record<string, { assignmentId: string; coachId: string }> = {};
    (rosterData || []).forEach((r: { id: string; athlete_id: string; coach_id: string }) => {
      rosterMap[r.athlete_id] = { assignmentId: r.id, coachId: r.coach_id };
    });

    setAthletes((data || []).map((a: {
      id: string; name: string; license_no: string | null; club: string | null;
      belt: string | null; status: string | null; age: number | null; gender: string | null;
      category: string | null; weight: string | null; coach: string | null;
    }) => ({
      id: a.id,
      name: a.name,
      licenseNo: a.license_no,
      club: a.club,
      belt: a.belt,
      status: a.status,
      age: a.age,
      gender: a.gender,
      category: a.category,
      weight: a.weight,
      coachName: a.coach,
      assignmentId: rosterMap[a.id]?.assignmentId || null,
    })));
  }, []);

  const fetchAssignments = useCallback(async () => {
    const { data, error } = await supabase
      .from('coach_athlete_roster')
      .select(`
        id, coach_id, athlete_id, mentorship_type, status, notes, created_at,
        athletes!coach_athlete_roster_athlete_id_fkey(name, club, belt),
        user_profiles!coach_athlete_roster_coach_id_fkey(full_name)`)
      .order('created_at', { ascending: false });

    if (error) { addToast({ type: 'error', message: error.message }); return; }

    type AssignmentRow = {
      id: string; coach_id: string; athlete_id: string; mentorship_type: string;
      status: string; notes: string | null; created_at: string;
      athletes: { name: string; club: string | null; belt: string | null } | null;
      user_profiles: { full_name: string } | null;
    };
    setAssignments(((data || []) as unknown as AssignmentRow[]).map((r) => ({
      id: r.id,
      coachId: r.coach_id,
      coachName: r.user_profiles?.full_name || 'Coach inconnu',
      coachClub: null,
      athleteId: r.athlete_id,
      athleteName: r.athletes?.name || 'Athlète inconnu',
      athleteClub: r.athletes?.club || null,
      athleteBelt: r.athletes?.belt || null,
      mentorshipType: (r.mentorship_type as MentorshipType) || 'entrainement',
      status: (r.status as AssignmentStatus) || 'actif',
      notes: r.notes,
      createdAt: r.created_at,
    })));
  }, []);

  // ─── Fetch Expiring Licences for Assigned Athletes ─────────────────────────

  const fetchExpiringLicences = useCallback(async () => {
    setRenewalLoading(true);
    try {
      // Get all active assignments with athlete + coach info
      const { data: roster, error: rosterError } = await supabase
        .from('coach_athlete_roster')
        .select(`
          id, coach_id, athlete_id,
          athletes!coach_athlete_roster_athlete_id_fkey(id, name, email, club, belt, license_expiry_date, insurance_expiry_date),
          user_profiles!coach_athlete_roster_coach_id_fkey(full_name)`)
        .eq('status', 'actif');

      if (rosterError) { addToast({ type: 'error', message: rosterError.message }); return; }

      const today = new Date();
      const in60 = new Date(today);
      in60.setDate(in60.getDate() + 60);

      const expiring: ExpiringAthlete[] = [];

      type ExpiringRosterRow = {
        id: string;
        coach_id: string;
        athlete_id: string;
        athletes: {
          id: string; name: string; email: string | null; club: string | null; belt: string | null;
          license_expiry_date: string | null; insurance_expiry_date: string | null;
        } | null;
        user_profiles: { full_name: string } | null;
      };
      ((roster || []) as unknown as ExpiringRosterRow[]).forEach((r) => {
        const athlete = r.athletes;
        if (!athlete) return;
        const coachName = r.user_profiles?.full_name || 'Coach inconnu';

        // Check licence expiry
        if (athlete.license_expiry_date) {
          const expiry = new Date(athlete.license_expiry_date);
          const daysUntil = Math.round((expiry.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
          if (daysUntil <= 60) {
            expiring.push({
              athleteId: athlete.id,
              athleteName: athlete.name,
              athleteEmail: athlete.email,
              coachId: r.coach_id,
              coachName,
              club: athlete.club,
              belt: athlete.belt,
              expiryType: 'licence',
              expiryDate: athlete.license_expiry_date,
              daysUntilExpiry: daysUntil,
              reminderSent: false,
            });
          }
        }

        // Check insurance expiry
        if (athlete.insurance_expiry_date) {
          const expiry = new Date(athlete.insurance_expiry_date);
          const daysUntil = Math.round((expiry.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
          if (daysUntil <= 60) {
            expiring.push({
              athleteId: athlete.id,
              athleteName: athlete.name,
              athleteEmail: athlete.email,
              coachId: r.coach_id,
              coachName,
              club: athlete.club,
              belt: athlete.belt,
              expiryType: 'assurance',
              expiryDate: athlete.insurance_expiry_date,
              daysUntilExpiry: daysUntil,
              reminderSent: false,
            });
          }
        }
      });

      // Sort: expired first, then by days ascending
      expiring.sort((a, b) => a.daysUntilExpiry - b.daysUntilExpiry);
      setExpiringAthletes(expiring);
    } finally {
      setRenewalLoading(false);
    }
  }, []);

  const fetchAll = useCallback(async () => {
    setLoading(true);
    await Promise.all([fetchCoaches(), fetchAthletes(), fetchAssignments()]);
    setLoading(false);
  }, [fetchCoaches, fetchAthletes, fetchAssignments]);

  useEffect(() => { fetchAll(); }, [fetchAll]);
  useEffect(() => {
    if (activeView === 'renewals') fetchExpiringLicences();
  }, [activeView, fetchExpiringLicences]);

  // ─── Send Renewal Reminder ─────────────────────────────────────────────────

  const handleSendReminder = async (item: ExpiringAthlete) => {
    const key = `${item.athleteId}-${item.expiryType}`;
    setSendingReminder(key);
    try {
      const res = await fetch('/api/coach/send-renewal-reminder', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          athleteId: item.athleteId,
          athleteName: item.athleteName,
          athleteEmail: item.athleteEmail,
          coachName: item.coachName,
          expiryDate: item.expiryDate,
          expiryType: item.expiryType,
          daysUntilExpiry: item.daysUntilExpiry,
        }),
      });
      const result = await res.json();
      if (result.success) {
        addToast({ type: 'success', message: `Rappel envoyé à ${item.athleteName}` });
        setExpiringAthletes(prev =>
          prev.map(e =>
            e.athleteId === item.athleteId && e.expiryType === item.expiryType
              ? { ...e, reminderSent: true }
              : e
          )
        );
      } else {
        addToast({ type: 'error', message: result.error || 'Erreur lors de l\'envoi' });
      }
    } catch {
      addToast({ type: 'error', message: 'Erreur réseau' });
    } finally {
      setSendingReminder(null);
    }
  };

  // ─── Assignment Actions ────────────────────────────────────────────────────

  const handleAssign = async () => {
    if (!selectedCoach || !selectedAthlete) return;
    setSaving(true);
    const { error } = await supabase.from('coach_athlete_roster').insert({
      coach_id: selectedCoach.id,
      athlete_id: selectedAthlete.id,
      mentorship_type: assignMentorshipType,
      status: 'actif',
      notes: assignNotes || null,
      assigned_by: user?.id || null,
    });
    setSaving(false);
    if (error) { addToast({ type: 'error', message: error.message }); return; }
    addToast({ type: 'success', message: `${selectedAthlete.name} assigné(e) à ${selectedCoach.fullName}` });
    setShowAssignModal(false);
    setSelectedCoach(null);
    setSelectedAthlete(null);
    setAssignNotes('');
    setAssignStep('coach');
    fetchAll();
  };

  const handleRemoveAssignment = async (assignmentId: string, athleteName: string) => {
    const { error } = await supabase
      .from('coach_athlete_roster')
      .update({ status: 'inactif' })
      .eq('id', assignmentId);
    if (error) { addToast({ type: 'error', message: error.message }); return; }
    addToast({ type: 'success', message: `Assignation de ${athleteName} désactivée` });
    fetchAll();
  };

  const handleUpdateStatus = async (assignmentId: string, newStatus: AssignmentStatus) => {
    const { error } = await supabase
      .from('coach_athlete_roster')
      .update({ status: newStatus })
      .eq('id', assignmentId);
    if (error) { addToast({ type: 'error', message: error.message }); return; }
    addToast({ type: 'success', message: 'Statut mis à jour' });
    fetchAll();
  };

  // ─── Filtered Data ─────────────────────────────────────────────────────────

  const filteredCoaches = coaches.filter(c => {
    if (!searchCoach) return true;
    const q = searchCoach.toLowerCase();
    return c.fullName.toLowerCase().includes(q) || c.club?.toLowerCase().includes(q) || c.role?.toLowerCase().includes(q);
  });

  const filteredAthletes = athletes.filter(a => {
    const matchSearch = !searchAthlete || a.name.toLowerCase().includes(searchAthlete.toLowerCase()) ||
      a.licenseNo?.toLowerCase().includes(searchAthlete.toLowerCase()) ||
      a.club?.toLowerCase().includes(searchAthlete.toLowerCase());
    const matchBelt = filterBelt === 'all' || a.belt === filterBelt;
    const matchGender = filterGender === 'all' || a.gender === filterGender;
    return matchSearch && matchBelt && matchGender;
  });

  const filteredAssignments = assignments.filter(a => {
    const matchSearch = !searchAssignment ||
      a.coachName.toLowerCase().includes(searchAssignment.toLowerCase()) ||
      a.athleteName.toLowerCase().includes(searchAssignment.toLowerCase());
    const matchMentorship = filterMentorship === 'all' || a.mentorshipType === filterMentorship;
    const matchStatus = filterStatus === 'all' || a.status === filterStatus;
    return matchSearch && matchMentorship && matchStatus;
  });

  const filteredExpiring = expiringAthletes.filter(e => {
    if (renewalFilter === 'urgent') return e.daysUntilExpiry <= 15;
    if (renewalFilter === 'licence') return e.expiryType === 'licence';
    if (renewalFilter === 'assurance') return e.expiryType === 'assurance';
    return true;
  });

  const modalAthletes = athletes.filter(a => {
    if (!assignModalSearch) return true;
    const q = assignModalSearch.toLowerCase();
    return a.name.toLowerCase().includes(q) || a.licenseNo?.toLowerCase().includes(q) || a.club?.toLowerCase().includes(q);
  });

  const modalCoaches = coaches.filter(c => {
    if (!assignModalSearch) return true;
    const q = assignModalSearch.toLowerCase();
    return c.fullName.toLowerCase().includes(q) || c.club?.toLowerCase().includes(q);
  });

  // ─── Stats ─────────────────────────────────────────────────────────────────

  const stats = {
    totalCoaches: coaches.length,
    totalAthletes: athletes.length,
    activeAssignments: assignments.filter(a => a.status === 'actif').length,
    unassignedAthletes: athletes.filter(a => !a.assignmentId).length,
  };

  const urgentRenewals = expiringAthletes.filter(e => e.daysUntilExpiry <= 15).length;

  // ─── Guard ─────────────────────────────────────────────────────────────────

  if (authLoading || guardLoading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary-600" />
      </div>
    );
  }
  if (!isAuthorized) return null;

  // ─── Render ────────────────────────────────────────────────────────────────

  const inputClass = 'w-full px-3.5 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 placeholder-navy-300 focus:outline-none focus:ring-2 focus:ring-primary-300 focus:border-primary-400 transition-all bg-white';
  const selectClass = 'px-3 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-700 focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white';

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      {/* ── Header ── */}
      <div className="gradient-navy relative overflow-hidden">
        <div className="absolute inset-0 opacity-10">
          <div className="absolute top-0 right-0 w-96 h-96 bg-blue-400 rounded-full blur-3xl" />
          <div className="absolute bottom-0 left-0 w-64 h-64 bg-indigo-500 rounded-full blur-3xl" />
        </div>
        <div className="relative max-w-screen-2xl mx-auto px-4 lg:px-8 xl:px-10 2xl:px-16 py-8">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <div className="flex items-center gap-3 mb-2">
                <div className="p-2 rounded-xl bg-blue-500/20 border border-blue-500/30">
                  <Users size={20} className="text-blue-300" />
                </div>
                <h1 className="text-2xl lg:text-3xl font-800 text-white">Matching Coach — Athlète</h1>
              </div>
              <p className="text-navy-300 text-sm">Assignation, mentorat et suivi d'encadrement pour l'entraînement et la compétition</p>
            </div>
            <div className="flex items-center gap-2">
              {urgentRenewals > 0 && (
                <button
                  onClick={() => setActiveView('renewals')}
                  className="flex items-center gap-2 px-3 py-2 rounded-xl bg-red-500/20 border border-red-400/40 text-red-200 text-sm font-600 hover:bg-red-500/30 transition-all">
                  <Bell size={14} className="animate-pulse" />
                  {urgentRenewals} renouvellement{urgentRenewals > 1 ? 's' : ''} urgent{urgentRenewals > 1 ? 's' : ''}
                </button>
              )}
              <button onClick={fetchAll} disabled={loading}
                className="p-2 rounded-xl border border-white/20 bg-white/10 text-white hover:bg-white/20 transition-all disabled:opacity-50">
                <RefreshCw size={16} className={loading ? 'animate-spin' : ''} />
              </button>
              <button onClick={() => { setShowAssignModal(true); setAssignStep('coach'); setAssignModalSearch(''); }}
                className="flex items-center gap-2 px-4 py-2 rounded-xl bg-blue-500 text-white text-sm font-600 hover:bg-blue-600 transition-all">
                <UserPlus size={14} /> Nouvelle assignation
              </button>
            </div>
          </div>
        </div>
      </div>

      <div className="max-w-screen-2xl mx-auto px-4 lg:px-8 xl:px-10 2xl:px-16 py-6 space-y-6">

        {/* ── KPI Cards ── */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          {[
            { label: 'Coachs actifs',       value: stats.totalCoaches,        color: 'text-blue-700',   bg: 'bg-blue-50',   icon: Shield },
            { label: 'Athlètes total',       value: stats.totalAthletes,       color: 'text-navy-700',   bg: 'bg-white',     icon: Users },
            { label: 'Assignations actives', value: stats.activeAssignments,   color: 'text-green-700',  bg: 'bg-green-50',  icon: CheckCircle2 },
            { label: 'Sans coach',           value: stats.unassignedAthletes,  color: 'text-amber-700',  bg: 'bg-amber-50',  icon: AlertCircle },
          ].map(s => {
            const Icon = s.icon;
            return (
              <div key={s.label} className={`${s.bg} rounded-2xl border border-navy-100 p-4 flex items-center gap-3`}>
                <div className={`p-2 rounded-xl bg-white border border-navy-100`}>
                  <Icon size={16} className={s.color} />
                </div>
                <div>
                  <div className={`text-2xl font-800 ${s.color}`}>{s.value}</div>
                  <div className="text-xs text-navy-500">{s.label}</div>
                </div>
              </div>
            );
          })}
        </div>

        {/* ── Tab Navigation ── */}
        <div className="bg-white rounded-2xl border border-navy-100 overflow-hidden">
          <div className="flex border-b border-navy-100 overflow-x-auto">
            {([
              { key: 'assignments', label: 'Assignations', count: assignments.length },
              { key: 'coaches',     label: 'Coachs',       count: coaches.length },
              { key: 'athletes',    label: 'Athlètes',     count: athletes.length },
              { key: 'renewals',    label: 'Renouvellements', count: expiringAthletes.length, urgent: urgentRenewals > 0 },
            ] as { key: PanelView; label: string; count: number; urgent?: boolean }[]).map(tab => (
              <button key={tab.key} onClick={() => setActiveView(tab.key)}
                className={`flex items-center gap-2 px-5 py-3.5 text-sm font-600 border-b-2 transition-all whitespace-nowrap ${
                  activeView === tab.key
                    ? 'border-primary-500 text-primary-700 bg-primary-50/50' : 'border-transparent text-navy-500 hover:text-navy-700 hover:bg-slate-50'
                }`}>
                {tab.urgent && <Bell size={12} className="text-red-500 animate-pulse" />}
                {tab.label}
                <span className={`text-xs px-1.5 py-0.5 rounded-full font-700 ${
                  tab.urgent ? 'bg-red-100 text-red-700' :
                  activeView === tab.key ? 'bg-primary-100 text-primary-700' : 'bg-navy-100 text-navy-500'
                }`}>{tab.count}</span>
              </button>
            ))}
          </div>

          {/* ── Assignments View ── */}
          {activeView === 'assignments' && (
            <div className="p-5 space-y-4">
              {/* Filters */}
              <div className="flex flex-col sm:flex-row gap-3 flex-wrap">
                <div className="relative flex-1 min-w-[200px]">
                  <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
                  <input value={searchAssignment} onChange={e => setSearchAssignment(e.target.value)}
                    placeholder="Rechercher coach ou athlète..."
                    className="w-full pl-9 pr-4 py-2.5 rounded-xl border border-navy-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary-300" />
                </div>
                <select value={filterMentorship} onChange={e => setFilterMentorship(e.target.value)} className={selectClass}>
                  <option value="all">Tous types</option>
                  {Object.entries(mentorshipConfig).map(([k, v]) => (
                    <option key={k} value={k}>{v.label}</option>
                  ))}
                </select>
                <select value={filterStatus} onChange={e => setFilterStatus(e.target.value)} className={selectClass}>
                  <option value="all">Tous statuts</option>
                  <option value="actif">Actif</option>
                  <option value="inactif">Inactif</option>
                  <option value="suspendu">Suspendu</option>
                </select>
              </div>

              {loading ? (
                <div className="flex justify-center py-12">
                  <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary-600" />
                </div>
              ) : filteredAssignments.length === 0 ? (
                <div className="text-center py-12 text-navy-400">
                  <Users size={40} className="mx-auto mb-3 opacity-30" />
                  <p className="font-600">Aucune assignation trouvée</p>
                  <p className="text-sm mt-1">Créez une nouvelle assignation avec le bouton ci-dessus</p>
                </div>
              ) : (
                <div className="space-y-3">
                  {filteredAssignments.map(a => {
                    const mConf = mentorshipConfig[a.mentorshipType] || mentorshipConfig.entrainement;
                    const sConf = assignmentStatusConfig[a.status] || assignmentStatusConfig.actif;
                    const MIcon = mConf.icon;
                    const SIcon = sConf.icon;
                    return (
                      <div key={a.id} className="flex flex-col sm:flex-row sm:items-center gap-3 p-4 rounded-xl border border-navy-100 bg-slate-50/50 hover:bg-white hover:shadow-sm transition-all">
                        {/* Coach */}
                        <div className="flex items-center gap-3 flex-1 min-w-0">
                          <div className="w-9 h-9 rounded-xl bg-blue-100 flex items-center justify-center flex-shrink-0">
                            <Shield size={16} className="text-blue-600" />
                          </div>
                          <div className="min-w-0">
                            <p className="text-sm font-700 text-navy-800 truncate">{a.coachName}</p>
                            <p className="text-xs text-navy-400">Coach</p>
                          </div>
                        </div>

                        {/* Arrow + Type */}
                        <div className="flex items-center gap-2 flex-shrink-0">
                          <span className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-600 ${mConf.bg} ${mConf.color}`}>
                            <MIcon size={11} /> {mConf.label}
                          </span>
                        </div>

                        {/* Athlete */}
                        <div className="flex items-center gap-3 flex-1 min-w-0">
                          <div className="w-9 h-9 rounded-xl bg-green-100 flex items-center justify-center flex-shrink-0">
                            <User size={16} className="text-green-600" />
                          </div>
                          <div className="min-w-0">
                            <p className="text-sm font-700 text-navy-800 truncate">{a.athleteName}</p>
                            <div className="flex items-center gap-1.5 mt-0.5">
                              {a.athleteBelt && (
                                <span className={`text-xs px-1.5 py-0.5 rounded-md font-600 ${beltColors[a.athleteBelt] || 'bg-gray-100 text-gray-600'}`}>
                                  {a.athleteBelt}
                                </span>
                              )}
                              {a.athleteClub && <span className="text-xs text-navy-400 truncate">{a.athleteClub}</span>}
                            </div>
                          </div>
                        </div>

                        {/* Status + Actions */}
                        <div className="flex items-center gap-2 flex-shrink-0">
                          <span className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-600 ${sConf.bg} ${sConf.color}`}>
                            <SIcon size={11} /> {sConf.label}
                          </span>
                          <div className="relative group">
                            <button className="p-1.5 rounded-lg hover:bg-navy-100 text-navy-400 hover:text-navy-700 transition-all">
                              <ChevronDown size={14} />
                            </button>
                            <div className="absolute right-0 top-full mt-1 w-40 bg-white rounded-xl border border-navy-100 shadow-lg z-10 hidden group-hover:block">
                              {(['actif', 'inactif', 'suspendu'] as AssignmentStatus[]).map(s => (
                                <button key={s} onClick={() => handleUpdateStatus(a.id, s)}
                                  className="w-full text-left px-3 py-2 text-xs text-navy-700 hover:bg-slate-50 first:rounded-t-xl last:rounded-b-xl">
                                  → {assignmentStatusConfig[s].label}
                                </button>
                              ))}
                              <div className="border-t border-navy-100" />
                              <button onClick={() => handleRemoveAssignment(a.id, a.athleteName)}
                                className="w-full text-left px-3 py-2 text-xs text-red-600 hover:bg-red-50 rounded-b-xl">
                                Désactiver
                              </button>
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* ── Coaches View ── */}
          {activeView === 'coaches' && (
            <div className="p-5 space-y-4">
              <div className="relative">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
                <input value={searchCoach} onChange={e => setSearchCoach(e.target.value)}
                  placeholder="Rechercher un coach..."
                  className="w-full pl-9 pr-4 py-2.5 rounded-xl border border-navy-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary-300" />
              </div>

              {loading ? (
                <div className="flex justify-center py-12">
                  <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary-600" />
                </div>
              ) : filteredCoaches.length === 0 ? (
                <div className="text-center py-12 text-navy-400">
                  <Shield size={40} className="mx-auto mb-3 opacity-30" />
                  <p className="font-600">Aucun coach trouvé</p>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {filteredCoaches.map(c => (
                    <div key={c.id} className="bg-white rounded-2xl border border-navy-100 p-4 hover:shadow-md transition-all">
                      <div className="flex items-start gap-3 mb-3">
                        <div className="w-10 h-10 rounded-xl bg-blue-100 flex items-center justify-center flex-shrink-0">
                          <Shield size={18} className="text-blue-600" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="font-700 text-navy-800 text-sm truncate">{c.fullName}</p>
                          <p className="text-xs text-navy-400 capitalize">{c.role}</p>
                        </div>
                        <span className="text-xs px-2 py-1 rounded-lg bg-blue-50 text-blue-700 font-700 flex-shrink-0">
                          {c.assignedCount} athlète{c.assignedCount !== 1 ? 's' : ''}
                        </span>
                      </div>
                      <div className="space-y-1.5 text-xs text-navy-500">
                        {c.club && (
                          <div className="flex items-center gap-1.5">
                            <Building2 size={11} className="text-navy-400" />
                            <span className="truncate">{c.club}</span>
                          </div>
                        )}
                        {c.speciality && (
                          <div className="flex items-center gap-1.5">
                            <Star size={11} className="text-amber-400" />
                            <span className="truncate">{c.speciality}</span>
                          </div>
                        )}
                        {c.email && (
                          <div className="flex items-center gap-1.5">
                            <span className="text-navy-300">@</span>
                            <span className="truncate">{c.email}</span>
                          </div>
                        )}
                      </div>
                      <button
                        onClick={() => {
                          setSelectedCoach(c);
                          setAssignStep('athlete');
                          setAssignModalSearch('');
                          setShowAssignModal(true);
                        }}
                        className="mt-3 w-full flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-blue-50 text-blue-700 text-xs font-600 hover:bg-blue-100 transition-all">
                        <UserPlus size={12} /> Assigner un athlète
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* ── Athletes View ── */}
          {activeView === 'athletes' && (
            <div className="p-5 space-y-4">
              <div className="flex flex-col sm:flex-row gap-3 flex-wrap">
                <div className="relative flex-1 min-w-[200px]">
                  <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
                  <input value={searchAthlete} onChange={e => setSearchAthlete(e.target.value)}
                    placeholder="Nom, licence, club..."
                    className="w-full pl-9 pr-4 py-2.5 rounded-xl border border-navy-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary-300" />
                </div>
                <select value={filterBelt} onChange={e => setFilterBelt(e.target.value)} className={selectClass}>
                  <option value="all">Toutes ceintures</option>
                  {['blanche','jaune','orange','verte','bleue','rouge','1dan','2dan','3dan','4dan','5dan','6dan'].map(b => (
                    <option key={b} value={b}>{b}</option>
                  ))}
                </select>
                <select value={filterGender} onChange={e => setFilterGender(e.target.value)} className={selectClass}>
                  <option value="all">Tous sexes</option>
                  <option value="H">Hommes</option>
                  <option value="F">Femmes</option>
                </select>
              </div>

              {loading ? (
                <div className="flex justify-center py-12">
                  <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary-600" />
                </div>
              ) : filteredAthletes.length === 0 ? (
                <div className="text-center py-12 text-navy-400">
                  <Users size={40} className="mx-auto mb-3 opacity-30" />
                  <p className="font-600">Aucun athlète trouvé</p>
                </div>
              ) : (
                <div className="space-y-2">
                  {filteredAthletes.map(a => (
                    <div key={a.id} className="flex flex-col sm:flex-row sm:items-center gap-3 p-3.5 rounded-xl border border-navy-100 bg-white hover:shadow-sm transition-all">
                      <div className="flex items-center gap-3 flex-1 min-w-0">
                        <div className="w-9 h-9 rounded-xl bg-green-100 flex items-center justify-center flex-shrink-0">
                          <User size={16} className="text-green-600" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-700 text-navy-800 truncate">{a.name}</p>
                          <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                            {a.licenseNo && <span className="text-xs text-navy-400">{a.licenseNo}</span>}
                            {a.club && <span className="text-xs text-navy-400 truncate">{a.club}</span>}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 flex-wrap flex-shrink-0">
                        {a.belt && (
                          <span className={`text-xs px-2 py-0.5 rounded-md font-600 ${beltColors[a.belt] || 'bg-gray-100 text-gray-600'}`}>
                            {a.belt}
                          </span>
                        )}
                        {a.category && <span className="text-xs text-navy-500 bg-navy-50 px-2 py-0.5 rounded-md">{a.category}</span>}
                        {a.gender && <span className="text-xs text-navy-400">{a.gender === 'H' ? '♂' : '♀'}</span>}
                      </div>
                      <div className="flex items-center gap-2 flex-shrink-0">
                        {a.assignmentId ? (
                          <span className="flex items-center gap-1 text-xs px-2.5 py-1 rounded-lg bg-green-50 border border-green-200 text-green-700 font-600">
                            <CheckCircle2 size={11} /> Assigné
                          </span>
                        ) : (
                          <button
                            onClick={() => {
                              setSelectedAthlete(a);
                              setAssignStep('coach');
                              setAssignModalSearch('');
                              setShowAssignModal(true);
                            }}
                            className="flex items-center gap-1 text-xs px-2.5 py-1 rounded-lg bg-amber-50 border border-amber-200 text-amber-700 font-600 hover:bg-amber-100 transition-all">
                            <UserPlus size={11} /> Assigner
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* ── Renewals View ── */}
          {activeView === 'renewals' && (
            <div className="p-5 space-y-4">
              {/* Header info */}
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div className="flex items-center gap-2">
                  <div className="p-2 rounded-xl bg-amber-50 border border-amber-200">
                    <Bell size={16} className="text-amber-600" />
                  </div>
                  <div>
                    <p className="text-sm font-700 text-navy-800">Renouvellements de licence — Athlètes assignés</p>
                    <p className="text-xs text-navy-400">Licences et assurances expirant dans les 60 prochains jours</p>
                  </div>
                </div>
                <button onClick={fetchExpiringLicences} disabled={renewalLoading}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-xl border border-navy-200 text-sm text-navy-600 hover:bg-slate-50 transition-all disabled:opacity-50">
                  <RefreshCw size={13} className={renewalLoading ? 'animate-spin' : ''} />
                  Actualiser
                </button>
              </div>

              {/* Filters */}
              <div className="flex gap-2 flex-wrap">
                {([
                  { key: 'all',       label: 'Tous',      count: expiringAthletes.length },
                  { key: 'urgent',    label: '≤ 15 jours', count: expiringAthletes.filter(e => e.daysUntilExpiry <= 15).length },
                  { key: 'licence',   label: 'Licences',  count: expiringAthletes.filter(e => e.expiryType === 'licence').length },
                  { key: 'assurance', label: 'Assurances', count: expiringAthletes.filter(e => e.expiryType === 'assurance').length },
                ] as { key: typeof renewalFilter; label: string; count: number }[]).map(f => (
                  <button key={f.key} onClick={() => setRenewalFilter(f.key)}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-600 border transition-all ${
                      renewalFilter === f.key
                        ? f.key === 'urgent' ? 'bg-red-100 text-red-700 border-red-300' : 'bg-primary-100 text-primary-700 border-primary-300' :'bg-white text-navy-500 border-navy-200 hover:bg-slate-50'
                    }`}>
                    {f.key === 'urgent' && <AlertTriangle size={11} />}
                    {f.label}
                    <span className={`px-1 py-0.5 rounded-md font-700 text-xs ${
                      renewalFilter === f.key
                        ? f.key === 'urgent' ? 'bg-red-200 text-red-800' : 'bg-primary-200 text-primary-800' :'bg-navy-100 text-navy-500'
                    }`}>{f.count}</span>
                  </button>
                ))}
              </div>

              {renewalLoading ? (
                <div className="flex justify-center py-12">
                  <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary-600" />
                </div>
              ) : filteredExpiring.length === 0 ? (
                <div className="text-center py-12 text-navy-400">
                  <CheckCircle2 size={40} className="mx-auto mb-3 opacity-30 text-green-500" />
                  <p className="font-600 text-green-700">Aucun renouvellement urgent</p>
                  <p className="text-sm mt-1">Tous les athlètes assignés ont leurs licences à jour</p>
                </div>
              ) : (
                <div className="space-y-3">
                  {filteredExpiring.map((item, idx) => {
                    const key = `${item.athleteId}-${item.expiryType}`;
                    const isExpired = item.daysUntilExpiry < 0;
                    const isUrgent = item.daysUntilExpiry <= 15;
                    const isSending = sendingReminder === key;

                    return (
                      <div key={`${key}-${idx}`} className={`flex flex-col sm:flex-row sm:items-center gap-3 p-4 rounded-xl border transition-all ${
                        isExpired ? 'border-red-200 bg-red-50/50' : isUrgent  ?'border-amber-200 bg-amber-50/50': 'border-navy-100 bg-white'
                      }`}>
                        {/* Athlete info */}
                        <div className="flex items-center gap-3 flex-1 min-w-0">
                          <div className={`w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0 ${
                            isExpired ? 'bg-red-100' : isUrgent ? 'bg-amber-100' : 'bg-green-100'
                          }`}>
                            {isExpired || isUrgent
                              ? <AlertTriangle size={16} className={isExpired ? 'text-red-600' : 'text-amber-600'} />
                              : <User size={16} className="text-green-600" />
                            }
                          </div>
                          <div className="min-w-0">
                            <p className="text-sm font-700 text-navy-800 truncate">{item.athleteName}</p>
                            <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                              {item.club && <span className="text-xs text-navy-400 truncate">{item.club}</span>}
                              {item.belt && (
                                <span className={`text-xs px-1.5 py-0.5 rounded-md font-600 ${beltColors[item.belt] || 'bg-gray-100 text-gray-600'}`}>
                                  {item.belt}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        {/* Coach */}
                        <div className="flex items-center gap-1.5 flex-shrink-0 min-w-0">
                          <Shield size={12} className="text-blue-500 flex-shrink-0" />
                          <span className="text-xs text-navy-500 truncate max-w-[120px]">{item.coachName}</span>
                        </div>

                        {/* Expiry info */}
                        <div className="flex items-center gap-2 flex-shrink-0">
                          <span className={`text-xs px-2.5 py-1 rounded-lg font-600 border ${
                            item.expiryType === 'licence' ?'bg-blue-50 text-blue-700 border-blue-200' :'bg-purple-50 text-purple-700 border-purple-200'
                          }`}>
                            {item.expiryType === 'licence' ? 'Licence' : 'Assurance'}
                          </span>
                          <div className="text-right">
                            <p className={`text-xs font-700 ${isExpired ? 'text-red-700' : isUrgent ? 'text-amber-700' : 'text-navy-600'}`}>
                              {isExpired
                                ? `Expirée il y a ${Math.abs(item.daysUntilExpiry)}j`
                                : item.daysUntilExpiry === 0
                                ? 'Expire aujourd\'hui'
                                : `${item.daysUntilExpiry}j restants`}
                            </p>
                            <p className="text-xs text-navy-400">
                              {new Date(item.expiryDate).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' })}
                            </p>
                          </div>
                        </div>

                        {/* Action */}
                        <div className="flex-shrink-0">
                          {item.reminderSent ? (
                            <span className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-xl bg-green-50 border border-green-200 text-green-700 font-600">
                              <CheckCircle2 size={12} /> Rappel envoyé
                            </span>
                          ) : (
                            <button
                              onClick={() => handleSendReminder(item)}
                              disabled={isSending}
                              className={`flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-xl font-600 transition-all disabled:opacity-50 ${
                                isExpired
                                  ? 'bg-red-600 text-white hover:bg-red-700'
                                  : isUrgent
                                  ? 'bg-amber-500 text-white hover:bg-amber-600' :'bg-primary-600 text-white hover:bg-primary-700'
                              }`}>
                              {isSending
                                ? <RefreshCw size={12} className="animate-spin" />
                                : <Send size={12} />}
                              {isSending ? 'Envoi...' : 'Envoyer rappel'}
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Summary footer */}
              {filteredExpiring.length > 0 && (
                <div className="flex items-center justify-between pt-3 border-t border-navy-100">
                  <p className="text-xs text-navy-400">
                    {filteredExpiring.filter(e => e.reminderSent).length} rappel(s) envoyé(s) sur {filteredExpiring.length}
                  </p>
                  <button
                    onClick={async () => {
                      const unsent = filteredExpiring.filter(e => !e.reminderSent);
                      for (const item of unsent) {
                        await handleSendReminder(item);
                      }
                    }}
                    disabled={filteredExpiring.every(e => e.reminderSent) || sendingReminder !== null}
                    className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-xl bg-navy-800 text-white font-600 hover:bg-navy-900 transition-all disabled:opacity-40">
                    <Send size={11} /> Envoyer tous les rappels
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* ── Assignment Modal ── */}
      {showAssignModal && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg max-h-[90vh] flex flex-col">
            {/* Modal Header */}
            <div className="flex items-center justify-between p-5 border-b border-navy-100">
              <div>
                <h2 className="font-800 text-navy-800">Nouvelle assignation</h2>
                <p className="text-xs text-navy-400 mt-0.5">
                  {assignStep === 'coach' && 'Étape 1 — Sélectionner un coach'}
                  {assignStep === 'athlete' && 'Étape 2 — Sélectionner un athlète'}
                  {assignStep === 'confirm' && 'Étape 3 — Confirmer l\'assignation'}
                </p>
              </div>
              <button onClick={() => { setShowAssignModal(false); setSelectedCoach(null); setSelectedAthlete(null); setAssignStep('coach'); }}
                className="p-2 rounded-xl hover:bg-slate-100 text-navy-400 hover:text-navy-700 transition-all">
                <X size={18} />
              </button>
            </div>

            {/* Step indicators */}
            <div className="flex items-center gap-2 px-5 py-3 border-b border-navy-50">
              {(['coach', 'athlete', 'confirm'] as const).map((step, i) => (
                <React.Fragment key={step}>
                  <div className={`flex items-center gap-1.5 text-xs font-600 ${assignStep === step ? 'text-primary-700' : (
                    (step === 'athlete' && (assignStep === 'confirm')) || (step === 'coach' && assignStep !== 'coach')
                      ? 'text-green-600' : 'text-navy-300'
                  )}`}>
                    <div className={`w-5 h-5 rounded-full flex items-center justify-center text-xs font-800 ${
                      assignStep === step ? 'bg-primary-100 text-primary-700' : (
                        (step === 'athlete' && assignStep === 'confirm') || (step === 'coach' && assignStep !== 'coach')
                          ? 'bg-green-100 text-green-700' : 'bg-navy-100 text-navy-400'
                      )
                    }`}>{i + 1}</div>
                    <span className="hidden sm:inline">{step === 'coach' ? 'Coach' : step === 'athlete' ? 'Athlète' : 'Confirmer'}</span>
                  </div>
                  {i < 2 && <div className="flex-1 h-px bg-navy-100" />}
                </React.Fragment>
              ))}
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              {/* Step 1: Select Coach */}
              {assignStep === 'coach' && (
                <>
                  <div className="relative">
                    <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
                    <input value={assignModalSearch} onChange={e => setAssignModalSearch(e.target.value)}
                      placeholder="Rechercher un coach..."
                      className="w-full pl-9 pr-4 py-2.5 rounded-xl border border-navy-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary-300" />
                  </div>
                  <div className="space-y-2 max-h-64 overflow-y-auto">
                    {modalCoaches.length === 0 ? (
                      <p className="text-center text-navy-400 text-sm py-6">Aucun coach disponible</p>
                    ) : modalCoaches.map(c => (
                      <button key={c.id} onClick={() => { setSelectedCoach(c); setAssignStep('athlete'); setAssignModalSearch(''); }}
                        className={`w-full flex items-center gap-3 p-3 rounded-xl border text-left transition-all ${
                          selectedCoach?.id === c.id ? 'border-primary-400 bg-primary-50' : 'border-navy-100 hover:border-navy-200 hover:bg-slate-50'
                        }`}>
                        <div className="w-8 h-8 rounded-lg bg-blue-100 flex items-center justify-center flex-shrink-0">
                          <Shield size={14} className="text-blue-600" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-700 text-navy-800 truncate">{c.fullName}</p>
                          <p className="text-xs text-navy-400">{c.club || c.role}</p>
                        </div>
                        <span className="text-xs text-navy-400">{c.assignedCount} athlète{c.assignedCount !== 1 ? 's' : ''}</span>
                      </button>
                    ))}
                  </div>
                </>
              )}

              {/* Step 2: Select Athlete */}
              {assignStep === 'athlete' && (
                <>
                  {selectedCoach && (
                    <div className="flex items-center gap-2 p-3 rounded-xl bg-blue-50 border border-blue-200">
                      <Shield size={14} className="text-blue-600" />
                      <span className="text-sm font-700 text-blue-800">{selectedCoach.fullName}</span>
                      <button onClick={() => { setAssignStep('coach'); setAssignModalSearch(''); }}
                        className="ml-auto text-xs text-blue-500 hover:text-blue-700">Changer</button>
                    </div>
                  )}
                  <div className="relative">
                    <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
                    <input value={assignModalSearch} onChange={e => setAssignModalSearch(e.target.value)}
                      placeholder="Rechercher un athlète..."
                      className="w-full pl-9 pr-4 py-2.5 rounded-xl border border-navy-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary-300" />
                  </div>
                  <div className="space-y-2 max-h-56 overflow-y-auto">
                    {modalAthletes.length === 0 ? (
                      <p className="text-center text-navy-400 text-sm py-6">Aucun athlète trouvé</p>
                    ) : modalAthletes.map(a => (
                      <button key={a.id} onClick={() => { setSelectedAthlete(a); setAssignStep('confirm'); }}
                        className={`w-full flex items-center gap-3 p-3 rounded-xl border text-left transition-all ${
                          selectedAthlete?.id === a.id ? 'border-primary-400 bg-primary-50' : 'border-navy-100 hover:border-navy-200 hover:bg-slate-50'
                        }`}>
                        <div className="w-8 h-8 rounded-lg bg-green-100 flex items-center justify-center flex-shrink-0">
                          <User size={14} className="text-green-600" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-700 text-navy-800 truncate">{a.name}</p>
                          <p className="text-xs text-navy-400">{a.club || a.category}</p>
                        </div>
                        {a.belt && (
                          <span className={`text-xs px-1.5 py-0.5 rounded-md font-600 flex-shrink-0 ${beltColors[a.belt] || 'bg-gray-100 text-gray-600'}`}>
                            {a.belt}
                          </span>
                        )}
                        {a.assignmentId && (
                          <span className="text-xs text-green-600 flex-shrink-0">
                            <CheckCircle2 size={12} />
                          </span>
                        )}
                      </button>
                    ))}
                  </div>
                </>
              )}

              {/* Step 3: Confirm */}
              {assignStep === 'confirm' && selectedCoach && selectedAthlete && (
                <div className="space-y-4">
                  {/* Summary */}
                  <div className="grid grid-cols-2 gap-3">
                    <div className="p-3 rounded-xl bg-blue-50 border border-blue-200">
                      <p className="text-xs text-blue-500 font-600 mb-1">Coach</p>
                      <p className="text-sm font-800 text-blue-800">{selectedCoach.fullName}</p>
                      {selectedCoach.club && <p className="text-xs text-blue-500">{selectedCoach.club}</p>}
                    </div>
                    <div className="p-3 rounded-xl bg-green-50 border border-green-200">
                      <p className="text-xs text-green-500 font-600 mb-1">Athlète</p>
                      <p className="text-sm font-800 text-green-800">{selectedAthlete.name}</p>
                      {selectedAthlete.club && <p className="text-xs text-green-500">{selectedAthlete.club}</p>}
                    </div>
                  </div>

                  {/* Mentorship Type */}
                  <div>
                    <label className="block text-xs font-700 text-navy-600 mb-2">Type de mentorat</label>
                    <div className="grid grid-cols-2 gap-2">
                      {(Object.entries(mentorshipConfig) as [MentorshipType, typeof mentorshipConfig[MentorshipType]][]).map(([k, v]) => {
                        const MIcon = v.icon;
                        return (
                          <button key={k} onClick={() => setAssignMentorshipType(k)}
                            className={`flex items-center gap-2 p-2.5 rounded-xl border text-sm font-600 transition-all ${
                              assignMentorshipType === k
                                ? `${v.bg} ${v.color} border-current`
                                : 'border-navy-200 text-navy-500 hover:bg-slate-50'
                            }`}>
                            <MIcon size={14} /> {v.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Notes */}
                  <div>
                    <label className="block text-xs font-700 text-navy-600 mb-2">Notes (optionnel)</label>
                    <textarea value={assignNotes} onChange={e => setAssignNotes(e.target.value)}
                      rows={3} placeholder="Objectifs, contexte, instructions spécifiques..."
                      className={inputClass + ' resize-none'} />
                  </div>
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="flex items-center justify-between p-5 border-t border-navy-100">
              <button onClick={() => {
                if (assignStep === 'confirm') setAssignStep('athlete');
                else if (assignStep === 'athlete') setAssignStep('coach');
                else { setShowAssignModal(false); setSelectedCoach(null); setSelectedAthlete(null); }
              }} className="px-4 py-2 rounded-xl border border-navy-200 text-sm text-navy-600 hover:bg-slate-50 transition-all">
                {assignStep === 'coach' ? 'Annuler' : 'Retour'}
              </button>
              {assignStep === 'confirm' && (
                <button onClick={handleAssign} disabled={saving}
                  className="flex items-center gap-2 px-5 py-2 rounded-xl bg-primary-600 text-white text-sm font-700 hover:bg-primary-700 transition-all disabled:opacity-50">
                  {saving ? <RefreshCw size={14} className="animate-spin" /> : <CheckCircle2 size={14} />}
                  Confirmer l'assignation
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
