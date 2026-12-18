'use client';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import TopBar from '@/components/TopBar';
import { Users, GitBranch, Activity, Plus, Trash2, RefreshCw, Search, ChevronDown, Zap, Wifi, WifiOff, Trophy, Swords, Loader2, ArrowRight, CheckCircle2, Clock, Building2 } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import Icon from '@/components/ui/AppIcon';
import { shuffleForDraw } from '@/lib/randomDraw';


// ─── Types ────────────────────────────────────────────────────────────────────

type BeltLevel = 'blanche' | 'jaune' | 'orange' | 'verte' | 'bleue' | 'rouge' | '1dan' | '2dan' | '3dan' | '4dan' | '5dan' | '6dan';
type Discipline = 'kyorugi' | 'poomsae' | 'casse';
type RegStatus = 'pending' | 'approved' | 'rejected' | 'waitlisted';
type MatchStatus = 'pending' | 'in_progress' | 'completed' | 'cancelled';

interface Competition {
  id: string;
  name: string;
  comp_type: string;
  date_start: string | null;
  status: string;
}

interface Athlete {
  id: string;
  name: string;
  license_no: string | null;
  club: string;
  belt: BeltLevel | null;
  age: number | null;
  gender: string;
  category: string;
  weight: string;
}

interface Registration {
  id: string;
  competition_id: string;
  athlete_id: string | null;
  athlete_name: string;
  athlete_license: string | null;
  athlete_club: string;
  club_id?: string | null;
  belt_level: string;
  age_category: string;
  weight_category: string;
  gender: string;
  discipline: Discipline;
  registration_status: RegStatus;
  notes: string;
  created_at: string;
}

interface BracketGroup {
  key: string;
  category: string;
  belt: string;
  discipline: Discipline;
  gender: string;
  athletes: Registration[];
  generated: boolean;
}

interface LiveMatch {
  id: string;
  competition_id: string | null;
  weight_category: string;
  age_category: string;
  gender: string;
  round_number: number;
  match_number: number;
  athlete1_name: string;
  athlete1_club: string | null;
  athlete2_name: string | null;
  athlete2_club: string | null;
  status: MatchStatus;
  winner_name: string | null;
  score_athlete1: string | null;
  score_athlete2: string | null;
  is_bye: boolean;
  bracket_side: string | null;
  notes?: string | null;
  updated_at: string;
}

// ─── Constants ────────────────────────────────────────────────────────────────

const BELT_LEVELS: BeltLevel[] = ['blanche', 'jaune', 'orange', 'verte', 'bleue', 'rouge', '1dan', '2dan', '3dan', '4dan', '5dan', '6dan'];
const BELT_COLORS: Record<string, string> = {
  blanche: 'bg-gray-100 text-gray-800 border border-gray-300',
  jaune: 'bg-yellow-100 text-yellow-800',
  orange: 'bg-orange-100 text-orange-800',
  verte: 'bg-green-100 text-green-800',
  bleue: 'bg-blue-100 text-blue-800',
  rouge: 'bg-red-100 text-red-800',
  '1dan': 'bg-gray-900 text-white',
  '2dan': 'bg-gray-900 text-white',
  '3dan': 'bg-gray-900 text-white',
  '4dan': 'bg-gray-900 text-white',
  '5dan': 'bg-gray-900 text-white',
  '6dan': 'bg-gray-900 text-white',
};
const AGE_CATEGORIES = ['Poussin', 'Benjamin', 'Minime', 'Cadet', 'Junior', 'Senior', 'Vétéran'];
const WEIGHT_CATEGORIES_H = ['-45kg', '-48kg', '-54kg', '-58kg', '-63kg', '-68kg', '-74kg', '-80kg', '-87kg', '+87kg'];
const WEIGHT_CATEGORIES_F = ['-42kg', '-44kg', '-46kg', '-49kg', '-53kg', '-57kg', '-62kg', '-67kg', '-73kg', '+73kg'];
const DISCIPLINES: Discipline[] = ['kyorugi', 'poomsae', 'casse'];
const STATUS_COLORS: Record<MatchStatus, string> = {
  pending: 'bg-gray-100 text-gray-600',
  in_progress: 'bg-amber-100 text-amber-700',
  completed: 'bg-green-100 text-green-700',
  cancelled: 'bg-red-100 text-red-700',
};
const STATUS_LABELS: Record<RegStatus, string> = {
  pending: 'En attente',
  approved: 'Approuvé',
  rejected: 'Rejeté',
  waitlisted: 'Liste d\'attente',
};
const REG_STATUSES: RegStatus[] = ['pending', 'approved', 'rejected', 'waitlisted'];

// ─── Main Component ───────────────────────────────────────────────────────────

export default function CompetitionRegistrationBracketsPage() {
  const { user, profile, isSuperAdmin } = useAuth();
  const { showToast, toasts, removeToast } = useToast();
  const supabase = createClient();

  const isFederationAdmin = profile?.role === 'federation' || !!isSuperAdmin;
  const isClubAdmin = !isFederationAdmin && profile?.role === 'club';
  const canRegister = isFederationAdmin || isClubAdmin;
  const [myClubId, setMyClubId] = useState<string | null>(null);
  const [myClubName, setMyClubName] = useState<string>('');
  const [filterStatus, setFilterStatus] = useState<string>('');
  const [statusUpdatingId, setStatusUpdatingId] = useState<string>('');

  // ── State ──
  const [activeTab, setActiveTab] = useState<'register' | 'brackets' | 'live'>('register');
  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [selectedCompId, setSelectedCompId] = useState<string>('');
  const [athletes, setAthletes] = useState<Athlete[]>([]);
  const [registrations, setRegistrations] = useState<Registration[]>([]);
  const [liveMatches, setLiveMatches] = useState<LiveMatch[]>([]);
  const [bracketGroups, setBracketGroups] = useState<BracketGroup[]>([]);
  const [loading, setLoading] = useState(false);
  const [realtimeConnected, setRealtimeConnected] = useState(false);
  const [searchAthletes, setSearchAthletes] = useState('');
  const [filterBelt, setFilterBelt] = useState<string>('');
  const [filterDiscipline, setFilterDiscipline] = useState<string>('');
  const [generatingBracket, setGeneratingBracket] = useState<string>('');

  // Registration form
  const [form, setForm] = useState({
    athlete_id: '',
    athlete_name: '',
    athlete_license: '',
    athlete_club: '',
    belt_level: 'blanche' as BeltLevel,
    age_category: 'Senior',
    weight_category: '-68kg',
    gender: 'H',
    discipline: 'kyorugi' as Discipline,
    notes: '',
  });
  const [formLoading, setFormLoading] = useState(false);
  const [athleteSearch, setAthleteSearch] = useState('');
  const [showAthleteDropdown, setShowAthleteDropdown] = useState(false);
  const athleteDropdownRef = useRef<HTMLDivElement>(null);

  // ── Resolve club for club admins ──
  useEffect(() => {
    const resolveClub = async () => {
      if (!isClubAdmin || !profile?.clubId) { setMyClubId(null); setMyClubName(''); return; }
      const { data } = await supabase.from('clubs').select('id, name').eq('id', profile.clubId).maybeSingle();
      if (data) { setMyClubId(data.id); setMyClubName(data.name); }
    };
    resolveClub();
  }, [isClubAdmin, profile?.clubId]);

  // ── Load competitions ──
  useEffect(() => {
    loadCompetitions();
  }, []);

  // ── Load data when competition changes ──
  useEffect(() => {
    if (!selectedCompId) return;
    // Club admins must wait until their club is resolved so the list is never unscoped
    if (isClubAdmin && !myClubId) return;
    loadRegistrations();
    loadLiveMatches();
  }, [selectedCompId, isClubAdmin, myClubId]);

  // ── Build bracket groups from registrations ──
  useEffect(() => {
    buildBracketGroups();
  }, [registrations]);

  // ── Realtime subscription ──
  useEffect(() => {
    if (!selectedCompId) return;

    const channel = supabase
      .channel(`comp-brackets-${selectedCompId}`)
      .on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: 'competition_athlete_registrations',
        filter: `competition_id=eq.${selectedCompId}`,
      }, () => loadRegistrations())
      .on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: 'kyorugi_match_pairings',
        filter: `competition_id=eq.${selectedCompId}`,
      }, () => loadLiveMatches())
      .subscribe((status) => {
        setRealtimeConnected(status === 'SUBSCRIBED');
      });

    return () => { supabase.removeChannel(channel); };
  }, [selectedCompId]);

  // ── Close athlete dropdown on outside click ──
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (athleteDropdownRef.current && !athleteDropdownRef.current.contains(e.target as Node)) {
        setShowAthleteDropdown(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  // ── Data loaders ──
  const loadCompetitions = async () => {
    const { data } = await supabase
      .from('competitions')
      .select('id, name, comp_type, date_start, status')
      .order('created_at', { ascending: false })
      .limit(30);
    if (data) {
      setCompetitions(data);
      if (data.length > 0 && !selectedCompId) setSelectedCompId(data[0].id);
    }
  };

  const loadRegistrations = useCallback(async () => {
    if (!selectedCompId) return;
    setLoading(true);
    let query = supabase
      .from('competition_athlete_registrations')
      .select('*')
      .eq('competition_id', selectedCompId);
    if (isClubAdmin && myClubId) query = query.eq('club_id', myClubId);
    const { data, error } = await query.order('created_at', { ascending: false });
    if (error) showToast(error.message, 'error');
    else setRegistrations(data || []);
    setLoading(false);
  }, [selectedCompId, isClubAdmin, myClubId]);

  const loadLiveMatches = useCallback(async () => {
    if (!selectedCompId) return;
    const { data } = await supabase
      .from('kyorugi_match_pairings')
      .select('*')
      .eq('competition_id', selectedCompId)
      .order('round_number', { ascending: true })
      .order('match_number', { ascending: true });
    if (data) setLiveMatches(data);
  }, [selectedCompId]);

  const loadAthletes = async (search: string) => {
    if (search.length < 2) { setAthletes([]); return; }
    let query = supabase
      .from('athletes')
      .select('id, name, license_no, club, belt, age, gender, category, weight')
      .or(`name.ilike.%${search}%,license_no.ilike.%${search}%`);
    if (isClubAdmin && myClubName) query = query.eq('club', myClubName);
    const { data } = await query.limit(10);
    setAthletes(data || []);
  };

  // ── Build bracket groups (approved athletes only) ──
  const buildBracketGroups = () => {
    const map = new Map<string, BracketGroup>();
    registrations.forEach((r) => {
      if (r.registration_status !== 'approved') return;
      const key = `${r.discipline}|${r.age_category}|${r.belt_level}|${r.gender}`;
      if (!map.has(key)) {
        map.set(key, {
          key,
          category: r.age_category,
          belt: r.belt_level,
          discipline: r.discipline,
          gender: r.gender,
          athletes: [],
          generated: false,
        });
      }
      map.get(key)!.athletes.push(r);
    });
    setBracketGroups(Array.from(map.values()).sort((a, b) => a.category.localeCompare(b.category)));
  };

  // ── Registration form handlers ──
  const handleAthleteSelect = (a: Athlete) => {
    setForm((f) => ({
      ...f,
      athlete_id: a.id,
      athlete_name: a.name,
      athlete_license: a.license_no || '',
      athlete_club: a.club || '',
      belt_level: (a.belt as BeltLevel) || 'blanche',
      gender: a.gender || 'H',
      age_category: a.age
        ? a.age < 14 ? 'Cadet' : a.age < 18 ? 'Junior' : 'Senior' :'Senior',
      weight_category: a.weight || (a.gender === 'F' ? '-57kg' : '-68kg'),
    }));
    setAthleteSearch(a.name);
    setShowAthleteDropdown(false);
  };

  const handleSubmitRegistration = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCompId) { showToast('Sélectionnez une compétition', 'error'); return; }
    if (!canRegister) { showToast('Accès réservé aux administrateurs de club et de fédération', 'error'); return; }
    if (!form.athlete_name.trim()) { showToast('Nom de l\'athlète requis', 'error'); return; }
    if (isClubAdmin && !form.athlete_id) { showToast('Sélectionnez un athlète de votre club', 'error'); return; }
    setFormLoading(true);
    const { error } = await supabase.from('competition_athlete_registrations').insert({
      competition_id: selectedCompId,
      athlete_id: form.athlete_id || null,
      athlete_name: form.athlete_name.trim(),
      athlete_license: form.athlete_license || null,
      athlete_club: isClubAdmin ? myClubName : form.athlete_club,
      club_id: isClubAdmin ? myClubId : null,
      belt_level: form.belt_level,
      age_category: form.age_category,
      weight_category: form.weight_category,
      gender: form.gender,
      discipline: form.discipline,
      registration_status: isFederationAdmin ? 'approved' : 'pending',
      notes: form.notes,
      registered_by: user?.id || null,
    });
    if (error) showToast(error.message, 'error');
    else {
      showToast(isFederationAdmin ? 'Athlète inscrit et approuvé' : 'Inscription soumise — en attente d\'approbation fédération', 'success');
      setForm({ athlete_id: '', athlete_name: '', athlete_license: '', athlete_club: '', belt_level: 'blanche', age_category: 'Senior', weight_category: '-68kg', gender: 'H', discipline: 'kyorugi', notes: '' });
      setAthleteSearch('');
      loadRegistrations();
    }
    setFormLoading(false);
  };

  const handleDeleteRegistration = async (id: string) => {
    const { error } = await supabase.from('competition_athlete_registrations').delete().eq('id', id);
    if (error) showToast(error.message, 'error');
    else { showToast('Inscription supprimée', 'success'); loadRegistrations(); }
  };

  const handleChangeStatus = async (id: string, status: RegStatus) => {
    if (!isFederationAdmin) return;
    setStatusUpdatingId(id);
    const { error } = await supabase
      .from('competition_athlete_registrations')
      .update({ registration_status: status })
      .eq('id', id);
    if (error) showToast(error.message, 'error');
    else {
      setRegistrations((prev) => prev.map((r) => r.id === id ? { ...r, registration_status: status } : r));
      showToast(`Statut : ${STATUS_LABELS[status]}`, 'success');
    }
    setStatusUpdatingId('');
  };

  const handleApproveAllPending = async () => {
    if (!isFederationAdmin || !selectedCompId) return;
    const { error } = await supabase
      .from('competition_athlete_registrations')
      .update({ registration_status: 'approved' })
      .eq('competition_id', selectedCompId)
      .eq('registration_status', 'pending');
    if (error) showToast(error.message, 'error');
    else { showToast('Inscriptions en attente approuvées', 'success'); loadRegistrations(); }
  };

  // ── Auto-generate bracket (creates kyorugi_match_pairings) ──
  const handleGenerateBracket = async (group: BracketGroup) => {
    if (group.athletes.length < 2) { showToast('Minimum 2 athlètes requis pour générer un bracket', 'error'); return; }
    setGeneratingBracket(group.key);

    // Shuffle athletes for seeding
    const shuffled = shuffleForDraw(group.athletes);
    const pairings: object[] = [];
    let matchNum = 1;

    // Single elimination bracket generation
    for (let i = 0; i < shuffled.length; i += 2) {
      const a1 = shuffled[i];
      const a2 = shuffled[i + 1];
      pairings.push({
        competition_id: selectedCompId,
        weight_category: group.category,
        age_category: group.category,
        gender: group.gender,
        format: 'knockout',
        round_number: 1,
        match_number: matchNum++,
        athlete1_name: a1.athlete_name,
        athlete1_license: a1.athlete_license || null,
        athlete1_club: a1.athlete_club || null,
        athlete2_name: a2?.athlete_name || null,
        athlete2_license: a2?.athlete_license || null,
        athlete2_club: a2?.athlete_club || null,
        is_bye: !a2,
        status: a2 ? 'pending' : 'completed',
        winner_name: !a2 ? a1.athlete_name : null,
        winner_license: !a2 ? a1.athlete_license : null,
        bracket_side: 'winners',
        created_by: user?.id || null,
      });
    }

    const { error } = await supabase.from('kyorugi_match_pairings').insert(pairings);
    if (error) showToast(error.message, 'error');
    else {
      showToast(`Bracket généré — ${pairings.length} match(s) créé(s)`, 'success');
      setBracketGroups((prev) => prev.map((g) => g.key === group.key ? { ...g, generated: true } : g));
      loadLiveMatches();
      setActiveTab('live');
    }
    setGeneratingBracket('');
  };

  // ── Filtered registrations ──
  const filteredRegs = registrations.filter((r) => {
    const matchSearch = !searchAthletes || r.athlete_name.toLowerCase().includes(searchAthletes.toLowerCase()) || (r.athlete_club || '').toLowerCase().includes(searchAthletes.toLowerCase());
    const matchBelt = !filterBelt || r.belt_level === filterBelt;
    const matchDisc = !filterDiscipline || r.discipline === filterDiscipline;
    const matchStatus = !filterStatus || r.registration_status === filterStatus;
    return matchSearch && matchBelt && matchDisc && matchStatus;
  });

  const pendingCount = registrations.filter((r) => r.registration_status === 'pending').length;
  const approvedCount = registrations.filter((r) => r.registration_status === 'approved').length;
  const selectedComp = competitions.find((c) => c.id === selectedCompId);

  // ── Render ──
  return (
    <div className="min-h-screen bg-gray-950 text-gray-100 font-['DM_Sans',sans-serif]">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <div className="max-w-7xl mx-auto px-4 py-8">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-8">
          <div>
            <h1 className="text-2xl font-bold text-white flex items-center gap-2">
              <Swords className="w-6 h-6 text-red-400" />
              Inscriptions & Brackets Compétition
            </h1>
            <p className="text-gray-400 text-sm mt-1">Inscription athlètes, génération brackets par catégorie/ceinture, résultats en direct</p>
          </div>
          <div className="flex items-center gap-2">
            {isClubAdmin && (
              <span className="flex items-center gap-1 text-xs text-blue-300 bg-blue-400/10 px-2 py-1 rounded-full">
                <Building2 className="w-3 h-3" /> {myClubName || 'Mon club'}
              </span>
            )}
            {isFederationAdmin && (
              <span className="flex items-center gap-1 text-xs text-amber-300 bg-amber-400/10 px-2 py-1 rounded-full">
                <Building2 className="w-3 h-3" /> Tous les clubs
              </span>
            )}
            {realtimeConnected
              ? <span className="flex items-center gap-1 text-xs text-emerald-400 bg-emerald-400/10 px-2 py-1 rounded-full"><Wifi className="w-3 h-3" /> Temps réel</span>
              : <span className="flex items-center gap-1 text-xs text-gray-500 bg-gray-800 px-2 py-1 rounded-full"><WifiOff className="w-3 h-3" /> Hors ligne</span>
            }
          </div>
        </div>

        {/* Competition selector */}
        <div className="bg-gray-900 border border-gray-800 rounded-xl p-4 mb-6">
          <label className="block text-xs text-gray-400 mb-2 font-medium uppercase tracking-wider">Compétition</label>
          <div className="relative">
            <select
              value={selectedCompId}
              onChange={(e) => setSelectedCompId(e.target.value)}
              className="w-full bg-gray-800 border border-gray-700 rounded-lg px-4 py-2.5 text-white appearance-none pr-10 focus:outline-none focus:border-red-500"
            >
              <option value="">— Sélectionner une compétition —</option>
              {competitions.map((c) => (
                <option key={c.id} value={c.id}>{c.name} {c.date_start ? `(${c.date_start.slice(0, 10)})` : ''}</option>
              ))}
            </select>
            <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400 pointer-events-none" />
          </div>
        </div>

        {/* Stats bar */}
        {selectedCompId && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-6">
            {[
              { label: 'Inscrits', value: registrations.length, icon: Users, color: 'text-blue-400' },
              { label: 'En attente', value: pendingCount, icon: Clock, color: 'text-amber-400' },
              { label: 'Approuvés', value: approvedCount, icon: CheckCircle2, color: 'text-green-400' },
              { label: 'Matchs générés', value: liveMatches.length, icon: Swords, color: 'text-red-400' },
            ].map(({ label, value, icon: Icon, color }) => (
              <div key={label} className="bg-gray-900 border border-gray-800 rounded-xl p-4 flex items-center gap-3">
                <Icon className={`w-5 h-5 ${color}`} />
                <div>
                  <div className="text-xl font-bold text-white">{value}</div>
                  <div className="text-xs text-gray-400">{label}</div>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Tabs */}
        <div className="flex gap-1 bg-gray-900 border border-gray-800 rounded-xl p-1 mb-6 w-fit">
          {([
            { id: 'register', label: 'Inscription', icon: Plus },
            { id: 'brackets', label: 'Brackets', icon: GitBranch },
            { id: 'live', label: 'Résultats Live', icon: Activity },
          ] as const).map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              onClick={() => setActiveTab(id)}
              className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-all ${activeTab === id ? 'bg-red-600 text-white' : 'text-gray-400 hover:text-white'}`}
            >
              <Icon className="w-4 h-4" />
              {label}
            </button>
          ))}
        </div>

        {/* ── TAB: REGISTER ── */}
        {activeTab === 'register' && (
          <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
            {/* Form */}
            <div className="lg:col-span-2">
              <div className="bg-gray-900 border border-gray-800 rounded-xl p-6">
                <h2 className="text-base font-semibold text-white mb-4 flex items-center gap-2">
                  <Plus className="w-4 h-4 text-red-400" /> Inscrire un athlète
                </h2>
                <form onSubmit={handleSubmitRegistration} className="space-y-4">
                  {/* Athlete search */}
                  <div ref={athleteDropdownRef} className="relative">
                    <label className="block text-xs text-gray-400 mb-1">Rechercher un athlète</label>
                    <div className="relative">
                      <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-500" />
                      <input
                        type="text"
                        value={athleteSearch}
                        onChange={(e) => {
                          setAthleteSearch(e.target.value);
                          setForm((f) => ({ ...f, athlete_name: e.target.value, athlete_id: '' }));
                          loadAthletes(e.target.value);
                          setShowAthleteDropdown(true);
                        }}
                        placeholder="Nom ou numéro de licence..."
                        className="w-full bg-gray-800 border border-gray-700 rounded-lg pl-9 pr-4 py-2 text-sm text-white placeholder-gray-500 focus:outline-none focus:border-red-500"
                      />
                    </div>
                    {showAthleteDropdown && athletes.length > 0 && (
                      <div className="absolute z-20 w-full mt-1 bg-gray-800 border border-gray-700 rounded-lg shadow-xl max-h-48 overflow-y-auto">
                        {athletes.map((a) => (
                          <button
                            key={a.id}
                            type="button"
                            onClick={() => handleAthleteSelect(a)}
                            className="w-full text-left px-4 py-2.5 hover:bg-gray-700 transition-colors"
                          >
                            <div className="text-sm text-white font-medium">{a.name}</div>
                            <div className="text-xs text-gray-400">{a.club} · {a.license_no || 'Sans licence'} · <span className={`px-1.5 py-0.5 rounded text-xs ${BELT_COLORS[a.belt || 'blanche']}`}>{a.belt || 'blanche'}</span></div>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Manual name if not from DB */}
                  {!form.athlete_id && (
                    <div>
                      <label className="block text-xs text-gray-400 mb-1">Nom complet *</label>
                      <input
                        type="text"
                        value={form.athlete_name}
                        onChange={(e) => setForm((f) => ({ ...f, athlete_name: e.target.value }))}
                        placeholder="Nom de l'athlète"
                        className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-sm text-white placeholder-gray-500 focus:outline-none focus:border-red-500"
                      />
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs text-gray-400 mb-1">Licence</label>
                      <input
                        type="text"
                        value={form.athlete_license}
                        onChange={(e) => setForm((f) => ({ ...f, athlete_license: e.target.value }))}
                        placeholder="N° licence"
                        className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-sm text-white placeholder-gray-500 focus:outline-none focus:border-red-500"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-gray-400 mb-1">Club</label>
                      <input
                        type="text"
                        value={form.athlete_club}
                        onChange={(e) => setForm((f) => ({ ...f, athlete_club: e.target.value }))}
                        placeholder="Club"
                        className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-sm text-white placeholder-gray-500 focus:outline-none focus:border-red-500"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs text-gray-400 mb-1">Ceinture</label>
                      <select
                        value={form.belt_level}
                        onChange={(e) => setForm((f) => ({ ...f, belt_level: e.target.value as BeltLevel }))}
                        className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-red-500"
                      >
                        {BELT_LEVELS.map((b) => <option key={b} value={b}>{b}</option>)}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs text-gray-400 mb-1">Genre</label>
                      <select
                        value={form.gender}
                        onChange={(e) => setForm((f) => ({ ...f, gender: e.target.value, weight_category: e.target.value === 'F' ? '-57kg' : '-68kg' }))}
                        className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-red-500"
                      >
                        <option value="H">Homme</option>
                        <option value="F">Femme</option>
                        <option value="Mixte">Mixte</option>
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs text-gray-400 mb-1">Catégorie d'âge</label>
                      <select
                        value={form.age_category}
                        onChange={(e) => setForm((f) => ({ ...f, age_category: e.target.value }))}
                        className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-red-500"
                      >
                        {AGE_CATEGORIES.map((a) => <option key={a} value={a}>{a}</option>)}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs text-gray-400 mb-1">Catégorie poids</label>
                      <select
                        value={form.weight_category}
                        onChange={(e) => setForm((f) => ({ ...f, weight_category: e.target.value }))}
                        className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-red-500"
                      >
                        {(form.gender === 'F' ? WEIGHT_CATEGORIES_F : WEIGHT_CATEGORIES_H).map((w) => <option key={w} value={w}>{w}</option>)}
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs text-gray-400 mb-1">Discipline</label>
                    <div className="flex gap-2">
                      {DISCIPLINES.map((d) => (
                        <button
                          key={d}
                          type="button"
                          onClick={() => setForm((f) => ({ ...f, discipline: d }))}
                          className={`flex-1 py-2 rounded-lg text-xs font-medium capitalize transition-all ${form.discipline === d ? 'bg-red-600 text-white' : 'bg-gray-800 text-gray-400 hover:text-white border border-gray-700'}`}
                        >
                          {d}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs text-gray-400 mb-1">Notes</label>
                    <textarea
                      value={form.notes}
                      onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
                      rows={2}
                      placeholder="Notes optionnelles..."
                      className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-sm text-white placeholder-gray-500 focus:outline-none focus:border-red-500 resize-none"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={formLoading || !selectedCompId || !canRegister}
                    className="w-full bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white font-semibold py-2.5 rounded-lg transition-colors flex items-center justify-center gap-2"
                  >
                    {formLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
                    {isClubAdmin ? 'Soumettre l\'inscription' : 'Inscrire l\'athlète'}
                  </button>
                  {isClubAdmin && (
                    <p className="text-xs text-gray-500">Les inscriptions de club sont soumises « en attente » et doivent être approuvées par la fédération avant la génération des pairings.</p>
                  )}
                  {!canRegister && (
                    <p className="text-xs text-amber-400">Seuls les administrateurs de club et de fédération peuvent inscrire des athlètes.</p>
                  )}
                </form>
              </div>
            </div>

            {/* Registrations list */}
            <div className="lg:col-span-3">
              <div className="bg-gray-900 border border-gray-800 rounded-xl p-6">
                <div className="flex items-center justify-between mb-4">
                  <h2 className="text-base font-semibold text-white flex items-center gap-2">
                    <Users className="w-4 h-4 text-blue-400" /> Athlètes inscrits
                    <span className="text-xs bg-gray-800 text-gray-400 px-2 py-0.5 rounded-full">{filteredRegs.length}</span>
                  </h2>
                  <button onClick={loadRegistrations} className="text-gray-400 hover:text-white transition-colors">
                    <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
                  </button>
                </div>

                {/* Filters */}
                <div className="flex flex-wrap gap-2 mb-4">
                  <div className="relative flex-1 min-w-[160px]">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-gray-500" />
                    <input
                      type="text"
                      value={searchAthletes}
                      onChange={(e) => setSearchAthletes(e.target.value)}
                      placeholder="Rechercher..."
                      className="w-full bg-gray-800 border border-gray-700 rounded-lg pl-8 pr-3 py-1.5 text-xs text-white placeholder-gray-500 focus:outline-none focus:border-red-500"
                    />
                  </div>
                  <select
                    value={filterBelt}
                    onChange={(e) => setFilterBelt(e.target.value)}
                    className="bg-gray-800 border border-gray-700 rounded-lg px-3 py-1.5 text-xs text-white focus:outline-none focus:border-red-500"
                  >
                    <option value="">Toutes ceintures</option>
                    {BELT_LEVELS.map((b) => <option key={b} value={b}>{b}</option>)}
                  </select>
                  <select
                    value={filterStatus}
                    onChange={(e) => setFilterStatus(e.target.value)}
                    className="bg-gray-800 border border-gray-700 rounded-lg px-3 py-1.5 text-xs text-white focus:outline-none focus:border-red-500"
                  >
                    <option value="">Tous statuts</option>
                    {REG_STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABELS[s]}</option>)}
                  </select>
                  <select
                    value={filterDiscipline}
                    onChange={(e) => setFilterDiscipline(e.target.value)}
                    className="bg-gray-800 border border-gray-700 rounded-lg px-3 py-1.5 text-xs text-white focus:outline-none focus:border-red-500"
                  >
                    <option value="">Toutes disciplines</option>
                    {DISCIPLINES.map((d) => <option key={d} value={d}>{d}</option>)}
                  </select>
                </div>

                {isFederationAdmin && pendingCount > 0 && (
                  <div className="flex items-center justify-between bg-amber-900/20 border border-amber-800/40 rounded-lg px-3 py-2 mb-3">
                    <span className="text-xs text-amber-300">{pendingCount} inscription(s) en attente d'approbation</span>
                    <button onClick={handleApproveAllPending} className="text-xs bg-green-600 hover:bg-green-700 text-white px-3 py-1 rounded-md font-medium">Tout approuver</button>
                  </div>
                )}

                {loading ? (
                  <div className="flex items-center justify-center py-12 text-gray-500">
                    <Loader2 className="w-6 h-6 animate-spin mr-2" /> Chargement...
                  </div>
                ) : filteredRegs.length === 0 ? (
                  <div className="text-center py-12 text-gray-500">
                    <Users className="w-10 h-10 mx-auto mb-2 opacity-30" />
                    <p className="text-sm">Aucun athlète inscrit</p>
                  </div>
                ) : (
                  <div className="space-y-2 max-h-[500px] overflow-y-auto pr-1">
                    {filteredRegs.map((r) => (
                      <div key={r.id} className="flex items-center gap-3 bg-gray-800/60 border border-gray-700/50 rounded-lg px-4 py-3 hover:border-gray-600 transition-colors">
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-sm font-medium text-white truncate">{r.athlete_name}</span>
                            <span className={`text-xs px-1.5 py-0.5 rounded font-medium ${BELT_COLORS[r.belt_level] || 'bg-gray-700 text-gray-300'}`}>{r.belt_level}</span>
                            <span className="text-xs bg-gray-700 text-gray-300 px-1.5 py-0.5 rounded capitalize">{r.discipline}</span>
                          </div>
                          <div className="text-xs text-gray-400 mt-0.5 flex items-center gap-2 flex-wrap">
                            <span>{r.athlete_club || '—'}</span>
                            <span className="text-gray-600">·</span>
                            <span>{r.age_category}</span>
                            <span className="text-gray-600">·</span>
                            <span>{r.weight_category}</span>
                            <span className="text-gray-600">·</span>
                            <span>{r.gender}</span>
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          {isFederationAdmin ? (
                            <select
                              value={r.registration_status}
                              disabled={statusUpdatingId === r.id}
                              onChange={(e) => handleChangeStatus(r.id, e.target.value as RegStatus)}
                              className={`text-xs px-2 py-1 rounded-md border bg-gray-900 focus:outline-none ${r.registration_status === 'approved' ? 'border-green-700 text-green-400' : r.registration_status === 'pending' ? 'border-amber-700 text-amber-400' : r.registration_status === 'waitlisted' ? 'border-blue-700 text-blue-400' : 'border-red-700 text-red-400'}`}
                            >
                              {REG_STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABELS[s]}</option>)}
                            </select>
                          ) : (
                            <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${r.registration_status === 'approved' ? 'bg-green-900/50 text-green-400' : r.registration_status === 'pending' ? 'bg-amber-900/50 text-amber-400' : r.registration_status === 'waitlisted' ? 'bg-blue-900/50 text-blue-400' : 'bg-red-900/50 text-red-400'}`}>
                              {STATUS_LABELS[r.registration_status] || r.registration_status}
                            </span>
                          )}
                          {(isFederationAdmin || (isClubAdmin && r.registration_status !== 'approved')) && (
                            <button
                              onClick={() => handleDeleteRegistration(r.id)}
                              className="text-gray-600 hover:text-red-400 transition-colors"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* ── TAB: BRACKETS ── */}
        {activeTab === 'brackets' && (
          <div>
            {bracketGroups.length === 0 ? (
              <div className="bg-gray-900 border border-gray-800 rounded-xl p-12 text-center">
                <GitBranch className="w-12 h-12 mx-auto mb-3 text-gray-700" />
                <p className="text-gray-400 text-sm">Aucune catégorie disponible. Approuvez des inscriptions d'athlètes d'abord.</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                {bracketGroups.map((group) => (
                  <div key={group.key} className="bg-gray-900 border border-gray-800 rounded-xl p-5 hover:border-gray-700 transition-colors">
                    <div className="flex items-start justify-between mb-3">
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className={`text-xs px-2 py-0.5 rounded font-medium ${BELT_COLORS[group.belt] || 'bg-gray-700 text-gray-300'}`}>{group.belt}</span>
                          <span className="text-xs bg-gray-800 text-gray-400 px-2 py-0.5 rounded capitalize">{group.discipline}</span>
                          <span className="text-xs bg-gray-800 text-gray-400 px-2 py-0.5 rounded">{group.gender}</span>
                        </div>
                        <h3 className="text-sm font-semibold text-white mt-1.5">{group.category}</h3>
                      </div>
                      <span className="text-xs bg-blue-900/40 text-blue-400 px-2 py-1 rounded-full font-medium">{group.athletes.length} athlètes</span>
                    </div>

                    {/* Athletes list */}
                    <div className="space-y-1.5 mb-4 max-h-40 overflow-y-auto">
                      {group.athletes.map((a, i) => (
                        <div key={a.id} className="flex items-center gap-2 text-xs">
                          <span className="w-5 h-5 rounded-full bg-gray-800 text-gray-400 flex items-center justify-center text-xs font-bold shrink-0">{i + 1}</span>
                          <span className="text-gray-200 truncate">{a.athlete_name}</span>
                          <span className="text-gray-500 shrink-0">{a.athlete_club}</span>
                        </div>
                      ))}
                    </div>

                    {/* Bracket preview (simple visual) */}
                    {group.athletes.length >= 2 && (
                      <div className="bg-gray-800/50 rounded-lg p-3 mb-3">
                        <div className="text-xs text-gray-500 mb-2 font-medium">Aperçu bracket (Round 1)</div>
                        <div className="space-y-1">
                          {Array.from({ length: Math.ceil(group.athletes.length / 2) }).map((_, i) => {
                            const a1 = group.athletes[i * 2];
                            const a2 = group.athletes[i * 2 + 1];
                            return (
                              <div key={i} className="flex items-center gap-1 text-xs">
                                <span className="flex-1 bg-gray-700 rounded px-2 py-1 text-gray-200 truncate">{a1?.athlete_name}</span>
                                <span className="text-gray-600 text-xs">vs</span>
                                <span className={`flex-1 rounded px-2 py-1 truncate ${a2 ? 'bg-gray-700 text-gray-200' : 'bg-gray-800 text-gray-600 italic'}`}>{a2?.athlete_name || 'BYE'}</span>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    <button
                      onClick={() => handleGenerateBracket(group)}
                      disabled={generatingBracket === group.key || group.athletes.length < 2}
                      className="w-full bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white text-sm font-semibold py-2 rounded-lg transition-colors flex items-center justify-center gap-2"
                    >
                      {generatingBracket === group.key
                        ? <><Loader2 className="w-3.5 h-3.5 animate-spin" /> Génération...</>
                        : <><Zap className="w-3.5 h-3.5" /> Générer le bracket</>
                      }
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ── TAB: LIVE RESULTS ── */}
        {activeTab === 'live' && (
          <div>
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-base font-semibold text-white flex items-center gap-2">
                <Activity className="w-4 h-4 text-red-400" /> Résultats en direct
                <span className="text-xs bg-gray-800 text-gray-400 px-2 py-0.5 rounded-full">{liveMatches.length} matchs</span>
              </h2>
              <button onClick={loadLiveMatches} className="text-gray-400 hover:text-white transition-colors flex items-center gap-1 text-xs">
                <RefreshCw className="w-3.5 h-3.5" /> Actualiser
              </button>
            </div>

            {liveMatches.length === 0 ? (
              <div className="bg-gray-900 border border-gray-800 rounded-xl p-12 text-center">
                <Activity className="w-12 h-12 mx-auto mb-3 text-gray-700" />
                <p className="text-gray-400 text-sm">Aucun match généré. Générez des brackets d'abord.</p>
                <button onClick={() => setActiveTab('brackets')} className="mt-3 text-red-400 hover:text-red-300 text-sm flex items-center gap-1 mx-auto">
                  Aller aux brackets <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              <div className="space-y-3">
                {/* Group by round */}
                {Array.from(new Set(liveMatches.map((m) => m.round_number))).sort().map((round) => (
                  <div key={round}>
                    <div className="flex items-center gap-2 mb-2">
                      <div className="h-px flex-1 bg-gray-800" />
                      <span className="text-xs text-gray-500 font-medium px-2">Round {round}</span>
                      <div className="h-px flex-1 bg-gray-800" />
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      {liveMatches.filter((m) => m.round_number === round).map((match) => (
                        <div key={match.id} className={`bg-gray-900 border rounded-xl p-4 transition-colors ${match.status === 'in_progress' ? 'border-amber-500/50 shadow-amber-500/10 shadow-lg' : 'border-gray-800'}`}>
                          <div className="flex items-center justify-between mb-3">
                            <span className="text-xs text-gray-500">Match #{match.match_number} · {match.weight_category} · {match.age_category}</span>
                            <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${STATUS_COLORS[match.status]}`}>
                              {match.status === 'in_progress' ? '● En cours' : match.status === 'completed' ? '✓ Terminé' : match.status === 'cancelled' ? '✗ Annulé' : '○ En attente'}
                            </span>
                          </div>

                          <div className="flex items-center gap-3">
                            {/* Athlete 1 */}
                            <div className={`flex-1 rounded-lg p-3 text-center transition-colors ${match.winner_name === match.athlete1_name ? 'bg-green-900/30 border border-green-700/50' : 'bg-gray-800/60'}`}>
                              <div className="text-sm font-semibold text-white truncate">{match.athlete1_name}</div>
                              <div className="text-xs text-gray-400 truncate">{match.athlete1_club || '—'}</div>
                              {match.score_athlete1 && (
                                <div className="text-lg font-bold text-white mt-1">{match.score_athlete1}</div>
                              )}
                              {match.winner_name === match.athlete1_name && (
                                <div className="text-xs text-green-400 mt-1 flex items-center justify-center gap-1"><Trophy className="w-3 h-3" /> Vainqueur</div>
                              )}
                            </div>

                            <div className="text-gray-600 font-bold text-sm">VS</div>

                            {/* Athlete 2 */}
                            <div className={`flex-1 rounded-lg p-3 text-center transition-colors ${match.is_bye ? 'bg-gray-800/30 border border-dashed border-gray-700' : match.winner_name === match.athlete2_name ? 'bg-green-900/30 border border-green-700/50' : 'bg-gray-800/60'}`}>
                              {match.is_bye ? (
                                <div className="text-sm text-gray-600 italic">BYE</div>
                              ) : (
                                <>
                                  <div className="text-sm font-semibold text-white truncate">{match.athlete2_name || '—'}</div>
                                  <div className="text-xs text-gray-400 truncate">{match.athlete2_club || '—'}</div>
                                  {match.score_athlete2 && (
                                    <div className="text-lg font-bold text-white mt-1">{match.score_athlete2}</div>
                                  )}
                                  {match.winner_name === match.athlete2_name && (
                                    <div className="text-xs text-green-400 mt-1 flex items-center justify-center gap-1"><Trophy className="w-3 h-3" /> Vainqueur</div>
                                  )}
                                </>
                              )}
                            </div>
                          </div>

                          {match.notes && (
                            <div className="mt-2 text-xs text-gray-500 italic">{match.notes}</div>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
