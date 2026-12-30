'use client';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useStaffGuard } from '@/hooks/useStaffGuard';
import { UserPlus, ClipboardList, CheckSquare, ShieldCheck, Search, RefreshCw, AlertTriangle, CheckCircle2, XCircle, Clock, Users, Tag, Loader2, Trash2 } from 'lucide-react';
import Icon from '@/components/ui/AppIcon';


// ─── Types ────────────────────────────────────────────────────────────────────

interface Competition {
  id: string;
  name: string;
  comp_type: string;
  date_start: string;
  date_end: string;
  status: string;
  location: string;
}

interface Athlete {
  id: string;
  full_name: string;
  tkd_code: string | null;
  club_id: string | null;
  belt_level: string | null;
  birth_date: string | null;
  gender: string | null;
  weight_kg: number | null;
  clubs?: { name: string } | null;
}

interface EventRegistration {
  id: string;
  competition_id: string;
  athlete_id: string;
  category_name: string;
  weight_class: string | null;
  registration_status: string;
  payment_status: string;
  eligibility_status: string | null;
  eligibility_notes: string | null;
  checked_in: boolean;
  check_in_time: string | null;
  check_in_by: string | null;
  created_at: string;
  updated_at: string;
  athletes?: Athlete | null;
  competitions?: { name: string; date_start: string } | null;
}

interface CategoryOption {
  name: string;
  weight_class: string;
  gender: string;
  age_group: string;
}

// ─── Constants ────────────────────────────────────────────────────────────────

const REGISTRATION_STATUSES = ['pending', 'confirmed', 'cancelled', 'waitlist'] as const;
const ELIGIBILITY_STATUSES = ['eligible', 'ineligible', 'pending_review'] as const;

const statusConfig: Record<string, { label: string; color: string; icon: React.ReactNode }> = {
  pending: { label: 'En attente', color: 'bg-amber-100 text-amber-700 border-amber-200', icon: <Clock size={12} /> },
  confirmed: { label: 'Confirmé', color: 'bg-green-100 text-green-700 border-green-200', icon: <CheckCircle2 size={12} /> },
  cancelled: { label: 'Annulé', color: 'bg-red-100 text-red-700 border-red-200', icon: <XCircle size={12} /> },
  waitlist: { label: 'Liste d\'attente', color: 'bg-blue-100 text-blue-700 border-blue-200', icon: <Clock size={12} /> },
};

const eligibilityConfig: Record<string, { label: string; color: string }> = {
  eligible: { label: 'Éligible', color: 'bg-green-100 text-green-700' },
  ineligible: { label: 'Non éligible', color: 'bg-red-100 text-red-700' },
  pending_review: { label: 'En révision', color: 'bg-amber-100 text-amber-700' },
};

const TABS = [
  { key: 'register', label: 'Inscrire un athlète', icon: UserPlus },
  { key: 'manage', label: 'Gérer les inscriptions', icon: ClipboardList },
  { key: 'checkin', label: 'Pointage', icon: CheckSquare },
  { key: 'eligibility', label: 'Éligibilité', icon: ShieldCheck },
] as const;

type TabKey = typeof TABS[number]['key'];

// ─── Helpers ──────────────────────────────────────────────────────────────────

function formatDate(d: string | null): string {
  if (!d) return '—';
  return new Date(d).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

function formatDateTime(d: string | null): string {
  if (!d) return '—';
  return new Date(d).toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

function calcAge(birthDate: string | null): number | null {
  if (!birthDate) return null;
  const today = new Date();
  const birth = new Date(birthDate);
  let age = today.getFullYear() - birth.getFullYear();
  const m = today.getMonth() - birth.getMonth();
  if (m < 0 || (m === 0 && today.getDate() < birth.getDate())) age--;
  return age;
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function StaffEventRegistrationPage() {
  const supabase = createClient();
  const { user, profile } = useAuth();
  const { isAuthorized, isLoading: guardLoading } = useStaffGuard(['federation', 'ligue']);

  const [activeTab, setActiveTab] = useState<TabKey>('register');
  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [selectedComp, setSelectedComp] = useState<string>('');
  const [athletes, setAthletes] = useState<Athlete[]>([]);
  const [registrations, setRegistrations] = useState<EventRegistration[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<{ msg: string; type: 'success' | 'error' } | null>(null);

  // Register form state
  const [athleteSearch, setAthleteSearch] = useState('');
  const [athleteResults, setAthleteResults] = useState<Athlete[]>([]);
  const [selectedAthlete, setSelectedAthlete] = useState<Athlete | null>(null);
  const [categoryName, setCategoryName] = useState('');
  const [weightClass, setWeightClass] = useState('');
  const [regStatus, setRegStatus] = useState<string>('confirmed');
  const [searchingAthletes, setSearchingAthletes] = useState(false);

  // Manage tab filters
  const [filterStatus, setFilterStatus] = useState<string>('all');
  const [filterCategory, setFilterCategory] = useState<string>('all');
  const [filterSearch, setFilterSearch] = useState('');

  // Eligibility
  const [eligibilityNotes, setEligibilityNotes] = useState<Record<string, string>>({});

  const realtimeRef = useRef<any>(null);
  const searchDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const isStaff =
    profile?.isSuperAdmin ||
    profile?.role === 'federation' ||
    profile?.role === 'ligue' ||
    profile?.role === 'club' ||
    profile?.role === 'maitre';

  // ─── Toast helper ──────────────────────────────────────────────────────────
  const showToast = (msg: string, type: 'success' | 'error' = 'success') => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 3500);
  };

  // ─── Load competitions ─────────────────────────────────────────────────────
  useEffect(() => {
    const load = async () => {
      const { data } = await supabase
        .from('competitions')
        .select('id, name, comp_type, date_start, date_end, status, location')
        .in('status', ['à venir', 'en cours'])
        .order('date_start', { ascending: false })
        .limit(30);
      if (data) {
        setCompetitions(data as Competition[]);
        if (data.length > 0) setSelectedComp(data[0].id);
      }
    };
    load();
  }, []);

  // ─── Load registrations for selected competition ───────────────────────────
  const loadRegistrations = useCallback(async () => {
    if (!selectedComp) return;
    setLoading(true);
    try {
      const { data } = await supabase
        .from('athlete_competition_entries')
        .select(`
          id,
          competition_id,
          athlete_id,
          category,
          category_name,
          weight_category,
          entry_status,
          admin_approval_status,
          admin_notes,
          payment_status,
          weigh_in_status,
          weigh_in_at,
          reviewed_by,
          created_at,
          submitted_at,
          athletes!athlete_competition_entries_athlete_id_fkey (
            id,
            full_name:name,
            tkd_code:license_no,
            club_id,
            belt_level:belt,
            birth_date:date_of_birth,
            gender,
            weight_kg:weight,
            clubs ( name )
          )
        `)
        .eq('competition_id', selectedComp)
        .order('created_at', { ascending: false });

      if (data) {
        setRegistrations(
          data.map((r: any) => {
            const mappedStatus =
              r.entry_status === 'approved'
                ? 'confirmed'
                : r.entry_status === 'rejected'
                ? 'cancelled'
                : r.entry_status || 'pending';
            const mappedEligibility =
              r.admin_approval_status === 'approved'
                ? 'eligible'
                : r.admin_approval_status === 'rejected'
                ? 'ineligible'
                : 'pending_review';
            return {
              id: r.id,
              competition_id: r.competition_id,
              athlete_id: r.athlete_id,
              category_name: r.category_name || r.category || '',
              weight_class: r.weight_category || null,
              registration_status: mappedStatus,
              payment_status: r.payment_status || 'unpaid',
              eligibility_status: mappedEligibility,
              eligibility_notes: r.admin_notes || null,
              checked_in: Boolean(r.weigh_in_at || r.weigh_in_status === 'passed'),
              check_in_time: r.weigh_in_at || null,
              check_in_by: r.reviewed_by || null,
              created_at: r.created_at,
              updated_at: r.submitted_at || r.created_at,
              athletes: r.athletes || null,
            };
          }) as EventRegistration[]
        );
      }
    } finally {
      setLoading(false);
    }
  }, [selectedComp]);

  useEffect(() => {
    loadRegistrations();
  }, [loadRegistrations]);

  // ─── Real-time subscription with cleanup ──────────────────────────────────
  useEffect(() => {
    if (!selectedComp) return;

    // Clean up previous subscription before creating a new one
    if (realtimeRef.current) {
      supabase.removeChannel(realtimeRef.current);
      realtimeRef.current = null;
    }

    const channelName = `staff-reg-${selectedComp}-${Date.now()}`;
    const channel = supabase
      .channel(channelName)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'athlete_competition_entries',
          filter: `competition_id=eq.${selectedComp}`,
        },
        () => {
          loadRegistrations();
        }
      )
      .subscribe();

    realtimeRef.current = channel;

    return () => {
      if (realtimeRef.current) {
        supabase.removeChannel(realtimeRef.current);
        realtimeRef.current = null;
      }
    };
  }, [selectedComp]);

  // ─── Athlete search with debounce ──────────────────────────────────────────
  const searchAthletes = useCallback(async (query: string) => {
    const trimmed = query.trim().replace(/[,()]/g, ' ').trim();
    if (trimmed.length < 2) {
      setAthleteResults([]);
      return;
    }
    setSearchingAthletes(true);
    try {
      const { data, error } = await supabase
        .from('athletes')
        .select('id, full_name:name, tkd_code:license_no, belt_level:belt, birth_date:date_of_birth, gender, weight_kg:weight, clubs(name)')
        .or(`name.ilike.%${trimmed}%,license_no.ilike.%${trimmed}%`)
        .limit(10);
      if (error) throw error;
      setAthleteResults((data as unknown as Athlete[]) || []);
    } catch (err: any) {
      setAthleteResults([]);
      showToast(err?.message || 'Erreur lors de la recherche d\'athlètes', 'error');
    } finally {
      setSearchingAthletes(false);
    }
  }, []);

  useEffect(() => {
    if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);
    searchDebounceRef.current = setTimeout(() => searchAthletes(athleteSearch), 350);
    return () => {
      if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);
    };
  }, [athleteSearch, searchAthletes]);

  // ─── Register athlete ──────────────────────────────────────────────────────
  const handleRegister = async () => {
    if (!selectedAthlete || !selectedComp || !categoryName.trim()) {
      showToast('Veuillez sélectionner un athlète et une catégorie', 'error');
      return;
    }
    setSaving(true);
    try {
      const trimmedCategory = categoryName.trim();
      const trimmedWeight = weightClass.trim();

      // Check for duplicate
      const { data: existing } = await supabase
        .from('athlete_competition_entries')
        .select('id')
        .eq('competition_id', selectedComp)
        .eq('athlete_id', selectedAthlete.id)
        .eq('category_name', trimmedCategory)
        .maybeSingle();

      if (existing) {
        showToast('Cet athlète est déjà inscrit dans cette catégorie', 'error');
        return;
      }

      const compData = competitions.find((c) => c.id === selectedComp);
      const mappedEntryStatus =
        regStatus === 'confirmed' ? 'approved' : regStatus === 'cancelled' ? 'rejected' : regStatus;
      const { error } = await supabase.from('athlete_competition_entries').insert({
        athlete_id: selectedAthlete.id,
        competition_id: selectedComp,
        competition_name: compData?.name || '',
        competition_type: compData?.comp_type || 'Kyorugi',
        discipline: compData?.comp_type || 'Kyorugi',
        competition_date: compData?.date_start || '',
        location: compData?.location || '',
        category: trimmedCategory,
        category_name: trimmedCategory,
        weight_category: trimmedWeight || trimmedCategory,
        entry_status: mappedEntryStatus,
        admin_approval_status: 'pending',
        payment_status: 'unpaid',
        submitted_by_role: profile?.role || 'staff',
        submitted_by_user_id: user?.id ?? null,
        submitted_at: new Date().toISOString(),
      });

      if (error) throw error;

      showToast(`${selectedAthlete.full_name} inscrit(e) avec succès`);
      setSelectedAthlete(null);
      setAthleteSearch('');
      setAthleteResults([]);
      setCategoryName('');
      setWeightClass('');
      setRegStatus('confirmed');
      loadRegistrations();
    } catch (err: any) {
      showToast(err?.message || 'Erreur lors de l\'inscription', 'error');
    } finally {
      setSaving(false);
    }
  };

  // ─── Update registration status ────────────────────────────────────────────
  const updateStatus = async (regId: string, _field: string, value: string | boolean) => {
    const mappedEntryStatus =
      value === 'confirmed' ? 'approved' : value === 'cancelled' ? 'rejected' : String(value);
    const { error } = await supabase
      .from('athlete_competition_entries')
      .update({ entry_status: mappedEntryStatus })
      .eq('id', regId);
    if (!error) {
      showToast('Statut mis à jour');
      loadRegistrations();
    } else {
      showToast('Erreur lors de la mise à jour', 'error');
    }
  };

  // ─── Check-in athlete ──────────────────────────────────────────────────────
  const handleCheckIn = async (regId: string, currentCheckedIn: boolean) => {
    const now = new Date().toISOString();
    const { error } = await supabase
      .from('athlete_competition_entries')
      .update({
        weigh_in_status: !currentCheckedIn ? 'passed' : 'pending',
        weigh_in_at: !currentCheckedIn ? now : null,
        reviewed_by: !currentCheckedIn ? (user?.id || null) : null,
        reviewed_at: !currentCheckedIn ? now : null,
      })
      .eq('id', regId);
    if (!error) {
      showToast(!currentCheckedIn ? 'Athlète pointé(e)' : 'Pointage annulé');
      loadRegistrations();
    } else {
      showToast('Erreur lors du pointage', 'error');
    }
  };

  // ─── Update eligibility ────────────────────────────────────────────────────
  const updateEligibility = async (regId: string, status: string) => {
    const notes = eligibilityNotes[regId] || null;
    const mappedApproval =
      status === 'eligible' ? 'approved' : status === 'ineligible' ? 'rejected' : 'pending';
    const { error } = await supabase
      .from('athlete_competition_entries')
      .update({
        admin_approval_status: mappedApproval,
        admin_notes: notes,
        reviewed_by: user?.id || null,
        reviewed_at: new Date().toISOString(),
      })
      .eq('id', regId);
    if (!error) {
      showToast('Éligibilité mise à jour');
      loadRegistrations();
    } else {
      showToast('Erreur lors de la mise à jour', 'error');
    }
  };

  // ─── Delete registration ───────────────────────────────────────────────────
  const deleteRegistration = async (regId: string) => {
    if (!confirm('Supprimer cette inscription ?')) return;
    const { error } = await supabase.from('athlete_competition_entries').delete().eq('id', regId);
    if (!error) {
      showToast('Inscription supprimée');
      loadRegistrations();
    } else {
      showToast('Erreur lors de la suppression', 'error');
    }
  };

  // ─── Derived data ──────────────────────────────────────────────────────────
  const categories = ['all', ...Array.from(new Set(registrations.map((r) => r.category_name).filter(Boolean)))];

  const filteredRegs = registrations.filter((r) => {
    const matchStatus = filterStatus === 'all' || r.registration_status === filterStatus;
    const matchCat = filterCategory === 'all' || r.category_name === filterCategory;
    const matchSearch =
      !filterSearch ||
      r.athletes?.full_name?.toLowerCase().includes(filterSearch.toLowerCase()) ||
      r.athletes?.tkd_code?.toLowerCase().includes(filterSearch.toLowerCase());
    return matchStatus && matchCat && matchSearch;
  });

  const checkedInCount = registrations.filter((r) => r.checked_in).length;
  const confirmedCount = registrations.filter((r) => r.registration_status === 'confirmed').length;
  const eligibleCount = registrations.filter((r) => r.eligibility_status === 'eligible').length;
  const pendingEligibility = registrations.filter((r) => r.eligibility_status === 'pending_review').length;

  const selectedCompData = competitions.find((c) => c.id === selectedComp);

  // ─── Access guard ──────────────────────────────────────────────────────────
  if (!isStaff) {
    return (
      <div className="min-h-screen bg-navy-50">
        <TopBar />
        <div className="flex items-center justify-center min-h-[60vh]">
          <div className="text-center p-8 bg-white rounded-2xl border border-navy-100 shadow-sm max-w-sm">
            <AlertTriangle size={40} className="text-amber-500 mx-auto mb-4" />
            <h2 className="text-lg font-700 text-navy-900 mb-2">Accès restreint</h2>
            <p className="text-sm text-navy-500">
              Cet espace est réservé au staff (Fédération, Ligue, Club, Maître).
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />

      {/* Toast */}
      {toast && (
        <div className={`fixed bottom-5 right-5 z-50 flex items-center gap-2.5 px-4 py-3 rounded-xl shadow-lg border text-sm font-600 animate-fade-in ${
          toast.type === 'success' ?'bg-green-50 border-green-200 text-green-800' :'bg-red-50 border-red-200 text-red-800'
        }`}>
          {toast.type === 'success' ? <CheckCircle2 size={16} className="text-green-600" /> : <XCircle size={16} className="text-red-600" />}
          {toast.msg}
        </div>
      )}

      {/* Hero */}
      <div className="gradient-navy relative overflow-hidden">
        <div className="absolute inset-0 opacity-10">
          <div className="absolute top-0 left-1/4 w-96 h-96 bg-primary-400 rounded-full blur-3xl" />
        </div>
        <div className="relative max-w-screen-2xl mx-auto px-4 lg:px-8 xl:px-10 2xl:px-16 py-8">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <div className="flex items-center gap-3 mb-2">
                <div className="p-2.5 rounded-xl bg-primary-500/20 border border-primary-500/30">
                  <UserPlus size={22} className="text-primary-300" />
                </div>
                <div>
                  <h1 className="text-2xl lg:text-3xl font-800 text-white">Inscriptions Staff</h1>
                  <p className="text-navy-300 text-sm mt-0.5">Gérer les inscriptions, éligibilité et pointage des athlètes</p>
                </div>
              </div>
            </div>
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
              <select
                value={selectedComp}
                onChange={(e) => setSelectedComp(e.target.value)}
                className="w-full sm:w-auto px-3 py-3 rounded-xl border border-white/20 bg-white/10 text-white text-sm focus:outline-none min-w-[240px] min-h-[48px]"
              >
                <option value="" className="text-navy-800 bg-white">— Sélectionner une compétition —</option>
                {competitions.map((c) => (
                  <option key={c.id} value={c.id} className="text-navy-800 bg-white">
                    {c.name} ({formatDate(c.date_start)})
                  </option>
                ))}
              </select>
              <button
                onClick={loadRegistrations}
                disabled={loading}
                className="p-3 rounded-xl border border-white/20 bg-white/10 text-white hover:bg-white/20 transition-colors min-h-[48px] min-w-[48px] flex items-center justify-center"
              >
                <RefreshCw size={16} className={loading ? 'animate-spin' : ''} />
              </button>
            </div>
          </div>

          {/* Stats row */}
          {selectedComp && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-5">
              {[
                { label: 'Total inscrits', value: registrations.length, icon: Users, color: 'text-white' },
                { label: 'Confirmés', value: confirmedCount, icon: CheckCircle2, color: 'text-green-300' },
                { label: 'Pointés', value: checkedInCount, icon: CheckSquare, color: 'text-blue-300' },
                { label: 'Éligibilité en attente', value: pendingEligibility, icon: ShieldCheck, color: 'text-amber-300' },
              ].map((s) => {
                const Icon = s.icon;
                return (
                  <div key={s.label} className="bg-white/10 border border-white/20 rounded-xl p-3 flex items-center gap-3">
                    <Icon size={18} className={s.color} />
                    <div>
                      <div className="text-xl font-800 text-white">{s.value}</div>
                      <div className="text-xs text-navy-300">{s.label}</div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      <div className="max-w-screen-2xl mx-auto px-4 lg:px-8 xl:px-10 2xl:px-16 py-6">
        {/* Tabs */}
        <div className="flex gap-1.5 bg-white rounded-2xl border border-navy-100 p-1.5 overflow-x-auto scrollbar-none mb-6">
          {TABS.map((tab) => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.key}
                onClick={() => setActiveTab(tab.key)}
                className={`flex items-center gap-2 px-3 sm:px-4 py-2.5 rounded-xl text-sm font-600 transition-all whitespace-nowrap min-h-[44px] ${
                  activeTab === tab.key
                    ? 'bg-primary-500 text-white shadow-sm'
                    : 'text-navy-600 hover:bg-navy-50'
                }`}
              >
                <Icon size={14} />
                <span className="hidden sm:inline">{tab.label}</span>
                <span className="sm:hidden">{tab.label.split(' ')[0]}</span>
              </button>
            );
          })}
        </div>

        {/* ── Tab: Register ── */}
        {activeTab === 'register' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Athlete search */}
            <div className="bg-white rounded-2xl border border-navy-100 p-6">
              <h3 className="font-700 text-navy-800 mb-4 flex items-center gap-2">
                <Search size={16} className="text-primary-500" />
                Rechercher un athlète
              </h3>
              <div className="relative mb-3">
                <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
                <input
                  type="text"
                  placeholder="Nom ou code TKD..."
                  value={athleteSearch}
                  onChange={(e) => setAthleteSearch(e.target.value)}
                  className="w-full pl-9 pr-4 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:border-primary-400 focus:ring-2 focus:ring-primary-100 min-h-[48px]"
                />
                {searchingAthletes && (
                  <Loader2 size={14} className="absolute right-3 top-1/2 -translate-y-1/2 animate-spin text-primary-500" />
                )}
              </div>

              {/* Search results */}
              {athleteResults.length > 0 && (
                <div className="border border-navy-100 rounded-xl overflow-hidden mb-4 max-h-60 overflow-y-auto">
                  {athleteResults.map((a) => (
                    <button
                      key={a.id}
                      onClick={() => { setSelectedAthlete(a); setAthleteSearch(a.full_name); setAthleteResults([]); }}
                      className={`w-full text-left px-4 py-3 hover:bg-primary-50 transition-colors border-b border-navy-50 last:border-0 ${
                        selectedAthlete?.id === a.id ? 'bg-primary-50' : ''
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <div>
                          <p className="text-sm font-600 text-navy-800">{a.full_name}</p>
                          <p className="text-xs text-navy-400 mt-0.5">
                            {a.tkd_code || '—'} · {a.clubs?.name || 'Club inconnu'} · {a.belt_level || '—'}
                          </p>
                        </div>
                        {a.birth_date && (
                          <span className="text-xs text-navy-400">{calcAge(a.birth_date)} ans</span>
                        )}
                      </div>
                    </button>
                  ))}
                </div>
              )}

              {/* Selected athlete card */}
              {selectedAthlete && (
                <div className="p-4 rounded-xl bg-primary-50 border border-primary-200 mb-4">
                  <div className="flex items-start justify-between">
                    <div>
                      <p className="font-700 text-primary-800">{selectedAthlete.full_name}</p>
                      <p className="text-xs text-primary-600 mt-0.5">
                        {selectedAthlete.tkd_code} · {selectedAthlete.clubs?.name || '—'}
                      </p>
                      <div className="flex flex-wrap gap-2 mt-2">
                        {selectedAthlete.belt_level && (
                          <span className="px-2 py-0.5 rounded-lg bg-primary-100 text-primary-700 text-xs font-600">{selectedAthlete.belt_level}</span>
                        )}
                        {selectedAthlete.gender && (
                          <span className="px-2 py-0.5 rounded-lg bg-navy-100 text-navy-600 text-xs font-600">{selectedAthlete.gender}</span>
                        )}
                        {selectedAthlete.weight_kg && (
                          <span className="px-2 py-0.5 rounded-lg bg-navy-100 text-navy-600 text-xs font-600">{selectedAthlete.weight_kg} kg</span>
                        )}
                        {selectedAthlete.birth_date && (
                          <span className="px-2 py-0.5 rounded-lg bg-navy-100 text-navy-600 text-xs font-600">{calcAge(selectedAthlete.birth_date)} ans</span>
                        )}
                      </div>
                    </div>
                    <button
                      onClick={() => { setSelectedAthlete(null); setAthleteSearch(''); }}
                      className="text-primary-400 hover:text-primary-700 transition-colors"
                    >
                      <XCircle size={16} />
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Registration form */}
            <div className="bg-white rounded-2xl border border-navy-100 p-6">
              <h3 className="font-700 text-navy-800 mb-4 flex items-center gap-2">
                <Tag size={16} className="text-primary-500" />
                Détails de l'inscription
              </h3>

              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-600 text-navy-700 mb-1.5">Catégorie *</label>
                  <input
                    type="text"
                    placeholder="Ex: Kyorugi -58kg Senior Homme"
                    value={categoryName}
                    onChange={(e) => setCategoryName(e.target.value)}
                    className="w-full px-4 py-3 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:border-primary-400 focus:ring-2 focus:ring-primary-100 min-h-[48px]"
                  />
                </div>

                <div>
                  <label className="block text-sm font-600 text-navy-700 mb-1.5">Catégorie de poids</label>
                  <input
                    type="text"
                    placeholder="Ex: -58kg, +87kg, Fin..."
                    value={weightClass}
                    onChange={(e) => setWeightClass(e.target.value)}
                    className="w-full px-4 py-3 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:border-primary-400 focus:ring-2 focus:ring-primary-100 min-h-[48px]"
                  />
                </div>

                <div>
                  <label className="block text-sm font-600 text-navy-700 mb-1.5">Statut d'inscription</label>
                  <select
                    value={regStatus}
                    onChange={(e) => setRegStatus(e.target.value)}
                    className="w-full px-4 py-3 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:border-primary-400 bg-white min-h-[48px]"
                  >
                    {REGISTRATION_STATUSES.map((s) => (
                      <option key={s} value={s}>{statusConfig[s]?.label || s}</option>
                    ))}
                  </select>
                </div>

                <button
                  onClick={handleRegister}
                  disabled={saving || !selectedAthlete || !selectedComp || !categoryName.trim()}
                  className="w-full flex items-center justify-center gap-2 px-4 py-3 rounded-xl gradient-orange text-white font-600 text-sm hover:opacity-90 transition-all disabled:opacity-50 disabled:cursor-not-allowed min-h-[48px]"
                >
                  {saving ? <Loader2 size={16} className="animate-spin" /> : <UserPlus size={16} />}
                  Inscrire l'athlète
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ── Tab: Manage ── */}
        {activeTab === 'manage' && (
          <div className="space-y-4">
            {/* Filters */}
            <div className="bg-white rounded-2xl border border-navy-100 p-4 flex flex-col sm:flex-row flex-wrap gap-3 items-stretch sm:items-center">
              <div className="relative flex-1 min-w-[200px]">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
                <input
                  type="text"
                  placeholder="Rechercher un athlète..."
                  value={filterSearch}
                  onChange={(e) => setFilterSearch(e.target.value)}
                  className="w-full pl-8 pr-4 py-3 rounded-xl border border-navy-200 text-sm focus:outline-none focus:border-primary-400 min-h-[48px]"
                />
              </div>
              <select
                value={filterStatus}
                onChange={(e) => setFilterStatus(e.target.value)}
                className="px-3 py-3 rounded-xl border border-navy-200 text-sm bg-white focus:outline-none min-h-[48px]"
              >
                <option value="all">Tous les statuts</option>
                {REGISTRATION_STATUSES.map((s) => (
                  <option key={s} value={s}>{statusConfig[s]?.label}</option>
                ))}
              </select>
              <select
                value={filterCategory}
                onChange={(e) => setFilterCategory(e.target.value)}
                className="px-3 py-3 rounded-xl border border-navy-200 text-sm bg-white focus:outline-none min-h-[48px]"
              >
                {categories.map((c) => (
                  <option key={c} value={c}>{c === 'all' ? 'Toutes catégories' : c}</option>
                ))}
              </select>
              <span className="text-xs text-navy-400 font-600 self-center">{filteredRegs.length} résultat(s)</span>
            </div>

            {/* Table */}
            <div className="bg-white rounded-2xl border border-navy-100 overflow-hidden">
              {loading ? (
                <div className="p-12 text-center">
                  <Loader2 size={24} className="animate-spin text-primary-500 mx-auto mb-3" />
                  <p className="text-navy-500 text-sm">Chargement...</p>
                </div>
              ) : filteredRegs.length === 0 ? (
                <div className="p-12 text-center">
                  <ClipboardList size={36} className="text-navy-200 mx-auto mb-3" />
                  <p className="text-navy-500 font-600">Aucune inscription trouvée</p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm min-w-[700px]">
                    <thead className="bg-navy-50 border-b border-navy-100">
                      <tr>
                        {['Athlète', 'Catégorie', 'Poids', 'Statut', 'Paiement', 'Éligibilité', 'Pointé', 'Date', 'Actions'].map((h) => (
                          <th key={h} className="px-4 py-3 text-left text-xs font-700 text-navy-600 uppercase tracking-wide whitespace-nowrap">{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-navy-50">
                      {filteredRegs.map((reg) => {
                        const sc = statusConfig[reg.registration_status];
                        const ec = eligibilityConfig[reg.eligibility_status || 'pending_review'];
                        return (
                          <tr key={reg.id} className="hover:bg-slate-50 transition-colors">
                            <td className="px-4 py-3">
                              <div className="font-600 text-navy-800">{reg.athletes?.full_name || '—'}</div>
                              <div className="text-xs text-navy-400">{reg.athletes?.tkd_code || '—'}</div>
                            </td>
                            <td className="px-4 py-3 text-navy-600 text-xs">{reg.category_name}</td>
                            <td className="px-4 py-3 text-navy-500 text-xs">{reg.weight_class || '—'}</td>
                            <td className="px-4 py-3">
                              <select
                                value={reg.registration_status}
                                onChange={(e) => updateStatus(reg.id, 'registration_status', e.target.value)}
                                className={`px-2 py-1 rounded-lg text-xs font-600 border cursor-pointer focus:outline-none ${sc?.color || 'bg-navy-50 text-navy-600 border-navy-200'}`}
                              >
                                {REGISTRATION_STATUSES.map((s) => (
                                  <option key={s} value={s}>{statusConfig[s]?.label}</option>
                                ))}
                              </select>
                            </td>
                            <td className="px-4 py-3">
                              <span className={`px-2 py-0.5 rounded-lg text-xs font-600 ${
                                reg.payment_status === 'paid' ? 'bg-green-100 text-green-700' : 'bg-amber-100 text-amber-700'
                              }`}>
                                {reg.payment_status === 'paid' ? 'Payé' : 'En attente'}
                              </span>
                            </td>
                            <td className="px-4 py-3">
                              <span className={`px-2 py-0.5 rounded-lg text-xs font-600 ${ec?.color || 'bg-navy-100 text-navy-600'}`}>
                                {ec?.label || '—'}
                              </span>
                            </td>
                            <td className="px-4 py-3">
                              {reg.checked_in ? (
                                <span className="flex items-center gap-1 text-green-700 text-xs font-600">
                                  <CheckCircle2 size={13} /> Oui
                                </span>
                              ) : (
                                <span className="text-navy-400 text-xs">Non</span>
                              )}
                            </td>
                            <td className="px-4 py-3 text-xs text-navy-400">{formatDate(reg.created_at)}</td>
                            <td className="px-4 py-3">
                              <button
                                onClick={() => deleteRegistration(reg.id)}
                                className="p-2 rounded-lg text-red-400 hover:text-red-600 hover:bg-red-50 transition-colors min-w-[36px] min-h-[36px] flex items-center justify-center"
                                title="Supprimer"
                              >
                                <Trash2 size={14} />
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
          </div>
        )}

        {/* ── Tab: Check-in ── */}
        {activeTab === 'checkin' && (
          <div className="space-y-4">
            {/* Check-in stats */}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
              {[
                { label: 'Total inscrits', value: registrations.length, color: 'text-navy-700', bg: 'bg-navy-50', border: 'border-navy-200' },
                { label: 'Pointés', value: checkedInCount, color: 'text-green-700', bg: 'bg-green-50', border: 'border-green-200' },
                { label: 'Non pointés', value: registrations.length - checkedInCount, color: 'text-amber-700', bg: 'bg-amber-50', border: 'border-amber-200' },
              ].map((s) => (
                <div key={s.label} className={`${s.bg} border ${s.border} rounded-2xl p-4 text-center`}>
                  <div className={`text-3xl font-800 ${s.color}`}>{s.value}</div>
                  <div className="text-xs text-navy-500 mt-1">{s.label}</div>
                </div>
              ))}
            </div>

            {/* Check-in list grouped by category */}
            {categories.filter((c) => c !== 'all').map((cat) => {
              const catRegs = registrations.filter((r) => r.category_name === cat);
              const catChecked = catRegs.filter((r) => r.checked_in).length;
              return (
                <div key={cat} className="bg-white rounded-2xl border border-navy-100 overflow-hidden">
                  <div className="px-5 py-3.5 border-b border-navy-100 flex items-center justify-between bg-navy-50">
                    <div className="flex items-center gap-2">
                      <Tag size={14} className="text-primary-500" />
                      <h3 className="font-700 text-navy-800 text-sm">{cat}</h3>
                      <span className="text-xs text-navy-400">({catRegs.length} athlètes)</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <div className="w-24 h-2 rounded-full bg-navy-200 overflow-hidden">
                        <div
                          className="h-full bg-green-500 rounded-full transition-all"
                          style={{ width: catRegs.length > 0 ? `${(catChecked / catRegs.length) * 100}%` : '0%' }}
                        />
                      </div>
                      <span className="text-xs font-600 text-navy-600">{catChecked}/{catRegs.length}</span>
                    </div>
                  </div>
                  <div className="divide-y divide-navy-50">
                    {catRegs.map((reg) => (
                      <div key={reg.id} className={`px-5 py-3 flex items-center justify-between gap-4 ${reg.checked_in ? 'bg-green-50/40' : ''}`}>
                        <div className="flex items-center gap-3 min-w-0">
                          <div className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-700 shrink-0 ${
                            reg.checked_in ? 'bg-green-100 text-green-700' : 'bg-navy-100 text-navy-600'
                          }`}>
                            {reg.athletes?.full_name?.charAt(0) || '?'}
                          </div>
                          <div className="min-w-0">
                            <p className="font-600 text-navy-800 text-sm truncate">{reg.athletes?.full_name || '—'}</p>
                            <p className="text-xs text-navy-400">{reg.athletes?.tkd_code || '—'} · {reg.weight_class || '—'}</p>
                          </div>
                        </div>
                        <div className="flex items-center gap-3 shrink-0">
                          {reg.checked_in && reg.check_in_time && (
                            <span className="text-xs text-green-600 font-500 hidden sm:block">
                              {formatDateTime(reg.check_in_time)}
                            </span>
                          )}
                          <button
                            onClick={() => handleCheckIn(reg.id, reg.checked_in)}
                            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-600 border transition-all ${
                              reg.checked_in
                                ? 'bg-green-100 border-green-200 text-green-700 hover:bg-green-200' :'bg-white border-navy-200 text-navy-600 hover:bg-primary-50 hover:border-primary-300'
                            }`}
                          >
                            {reg.checked_in ? (
                              <><CheckCircle2 size={13} /> Pointé</>
                            ) : (
                              <><CheckSquare size={13} /> Pointer</>
                            )}
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}

            {registrations.length === 0 && !loading && (
              <div className="bg-white rounded-2xl border border-navy-100 p-12 text-center">
                <CheckSquare size={36} className="text-navy-200 mx-auto mb-3" />
                <p className="text-navy-500 font-600">Aucune inscription pour cette compétition</p>
              </div>
            )}
          </div>
        )}

        {/* ── Tab: Eligibility ── */}
        {activeTab === 'eligibility' && (
          <div className="space-y-4">
            {/* Summary */}
            <div className="grid grid-cols-3 gap-4">
              {[
                { label: 'Éligibles', value: eligibleCount, color: 'text-green-700', bg: 'bg-green-50', border: 'border-green-200' },
                { label: 'En révision', value: pendingEligibility, color: 'text-amber-700', bg: 'bg-amber-50', border: 'border-amber-200' },
                { label: 'Non éligibles', value: registrations.filter((r) => r.eligibility_status === 'ineligible').length, color: 'text-red-700', bg: 'bg-red-50', border: 'border-red-200' },
              ].map((s) => (
                <div key={s.label} className={`${s.bg} border ${s.border} rounded-2xl p-4 text-center`}>
                  <div className={`text-3xl font-800 ${s.color}`}>{s.value}</div>
                  <div className="text-xs text-navy-500 mt-1">{s.label}</div>
                </div>
              ))}
            </div>

            {/* Eligibility review list */}
            <div className="bg-white rounded-2xl border border-navy-100 overflow-hidden">
              <div className="px-5 py-4 border-b border-navy-100 flex items-center gap-2">
                <ShieldCheck size={16} className="text-primary-500" />
                <h3 className="font-700 text-navy-800">Vérification d'éligibilité</h3>
                <span className="ml-auto text-xs text-navy-400">{registrations.length} inscriptions</span>
              </div>
              {loading ? (
                <div className="p-12 text-center">
                  <Loader2 size={24} className="animate-spin text-primary-500 mx-auto" />
                </div>
              ) : registrations.length === 0 ? (
                <div className="p-12 text-center">
                  <ShieldCheck size={36} className="text-navy-200 mx-auto mb-3" />
                  <p className="text-navy-500">Aucune inscription à vérifier</p>
                </div>
              ) : (
                <div className="divide-y divide-navy-50">
                  {registrations.map((reg) => {
                    const ec = eligibilityConfig[reg.eligibility_status || 'pending_review'];
                    let age = calcAge(reg.athletes?.birth_date || null);
                    return (
                      <div key={reg.id} className="px-5 py-4">
                        <div className="flex flex-col sm:flex-row sm:items-start gap-4">
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <p className="font-700 text-navy-800">{reg.athletes?.full_name || '—'}</p>
                              <span className={`px-2 py-0.5 rounded-lg text-xs font-600 ${ec?.color || 'bg-navy-100 text-navy-600'}`}>
                                {ec?.label || '—'}
                              </span>
                            </div>
                            <div className="flex flex-wrap gap-3 mt-1.5 text-xs text-navy-500">
                              <span>{reg.athletes?.tkd_code || '—'}</span>
                              <span>Catégorie: {reg.category_name}</span>
                              {reg.athletes?.belt_level && <span>Ceinture: {reg.athletes.belt_level}</span>}
                              {age !== null && <span>Âge: {age} ans</span>}
                              {reg.athletes?.weight_kg && <span>Poids: {reg.athletes.weight_kg} kg</span>}
                            </div>
                            {reg.eligibility_notes && (
                              <p className="mt-1.5 text-xs text-navy-500 italic">{reg.eligibility_notes}</p>
                            )}
                          </div>
                          <div className="flex flex-col gap-2 sm:items-end shrink-0">
                            <div className="flex gap-2">
                              {ELIGIBILITY_STATUSES.map((s) => (
                                <button
                                  key={s}
                                  onClick={() => updateEligibility(reg.id, s)}
                                  className={`px-2.5 py-1 rounded-lg text-xs font-600 border transition-all ${
                                    reg.eligibility_status === s
                                      ? eligibilityConfig[s]?.color + 'border-current' :'bg-white border-navy-200 text-navy-500 hover:border-navy-300'
                                  }`}
                                >
                                  {eligibilityConfig[s]?.label}
                                </button>
                              ))}
                            </div>
                            <input
                              type="text"
                              placeholder="Notes d'éligibilité..."
                              value={eligibilityNotes[reg.id] || reg.eligibility_notes || ''}
                              onChange={(e) => setEligibilityNotes((prev) => ({ ...prev, [reg.id]: e.target.value }))}
                              className="px-3 py-1.5 rounded-xl border border-navy-200 text-xs text-navy-700 focus:outline-none focus:border-primary-400 w-full sm:w-64"
                            />
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
