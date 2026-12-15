'use client';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { ToastContainer, useToast } from '@/components/ui/Toast';
import { useAuth } from '@/contexts/AuthContext';
import { Search, X, Filter, ChevronDown, ChevronUp, User, Building2, Phone, Mail, Award, Trophy, Calendar, RefreshCw, Eye, EyeOff, CheckCircle2, Clock, AlertCircle, Users, MapPin, Hash, ArrowUpDown, ChevronRight, History, GraduationCap, ClipboardList } from 'lucide-react';
import Icon from '@/components/ui/AppIcon';


// ─── Types ────────────────────────────────────────────────────────────────────

type BeltId = 'blanche' | 'jaune' | 'orange' | 'verte' | 'bleue' | 'rouge' | '1dan' | '2dan' | '3dan' | '4dan' | '5dan' | '6dan';

interface Athlete {
  id: string;
  name: string;
  license_no: string;
  club: string;
  ligue: string;
  belt: BeltId;
  status: 'actif' | 'inactif' | 'suspendu';
  age: number;
  gender: string;
  weight: string;
  category: string;
  coach: string;
  join_date: string;
  profile_photo_url?: string | null;
  national_ranking?: number | null;
  phone?: string | null;
  email?: string | null;
  date_of_birth?: string | null;
  national_id?: string | null;
  emergency_contact?: string | null;
  emergency_phone?: string | null;
  belt_history_count: number;
  exam_sessions_count: number;
  belt_exams_count: number;
  club_transfers_count: number;
  competition_entries_count: number;
  last_belt_exam_date?: string | null;
}

interface BeltHistoryEntry {
  id: string;
  belt: string;
  exam_date: string;
  certified_by: string;
  notes: string;
}

interface ExamRecord {
  id: string;
  session_title: string;
  exam_date: string;
  target_belt: string;
  eligibility_status: string;
  candidate_status?: string;
  result_notes?: string;
  source: 'exam_session' | 'belt_exam';
}

interface ClubTransfer {
  id: string;
  from_club: string;
  to_club: string;
  transfer_date: string;
  reason: string;
}

interface AthleteDetail {
  athlete: Athlete;
  beltHistory: BeltHistoryEntry[];
  examRecords: ExamRecord[];
  clubTransfers: ClubTransfer[];
}

interface Filters {
  search: string;
  club: string;
  belt: BeltId | '';
  status: string;
  gender: string;
  ligue: string;
  hasExamRecords: boolean;
  hasBeltHistory: boolean;
}

// ─── Config ───────────────────────────────────────────────────────────────────

const BELT_CONFIG: Record<BeltId, { label: string; bg: string; text: string; dot: string }> = {
  blanche:  { label: 'Blanche',  bg: 'bg-slate-100',  text: 'text-slate-700', dot: 'bg-white border border-slate-300' },
  jaune:    { label: 'Jaune',    bg: 'bg-yellow-100', text: 'text-yellow-800', dot: 'bg-yellow-400' },
  orange:   { label: 'Orange',   bg: 'bg-orange-100', text: 'text-orange-800', dot: 'bg-orange-500' },
  verte:    { label: 'Verte',    bg: 'bg-green-100',  text: 'text-green-800',  dot: 'bg-green-500' },
  bleue:    { label: 'Bleue',    bg: 'bg-blue-100',   text: 'text-blue-800',   dot: 'bg-blue-500' },
  rouge:    { label: 'Rouge',    bg: 'bg-red-100',    text: 'text-red-800',    dot: 'bg-red-500' },
  '1dan':   { label: '1er Dan',  bg: 'bg-slate-800',  text: 'text-white',      dot: 'bg-slate-900' },
  '2dan':   { label: '2e Dan',   bg: 'bg-slate-800',  text: 'text-white',      dot: 'bg-slate-900' },
  '3dan':   { label: '3e Dan',   bg: 'bg-slate-800',  text: 'text-white',      dot: 'bg-slate-900' },
  '4dan':   { label: '4e Dan',   bg: 'bg-slate-900',  text: 'text-yellow-300', dot: 'bg-yellow-400' },
  '5dan':   { label: '5e Dan',   bg: 'bg-slate-900',  text: 'text-yellow-300', dot: 'bg-yellow-400' },
  '6dan':   { label: '6e Dan',   bg: 'bg-slate-900',  text: 'text-yellow-300', dot: 'bg-yellow-400' },
};

const BELT_OPTIONS: BeltId[] = ['blanche','jaune','orange','verte','bleue','rouge','1dan','2dan','3dan','4dan','5dan','6dan'];

const STATUS_CONFIG = {
  actif:    { label: 'Actif',    color: 'text-green-700', bg: 'bg-green-50 border border-green-200', icon: CheckCircle2 },
  inactif:  { label: 'Inactif',  color: 'text-slate-500', bg: 'bg-slate-50 border border-slate-200', icon: Clock },
  suspendu: { label: 'Suspendu', color: 'text-red-700',   bg: 'bg-red-50 border border-red-200',     icon: AlertCircle },
};

const DEFAULT_FILTERS: Filters = {
  search: '', club: '', belt: '', status: '', gender: '', ligue: '',
  hasExamRecords: false, hasBeltHistory: false,
};

// ─── Belt Badge ───────────────────────────────────────────────────────────────

function BeltBadge({ belt }: { belt: BeltId }) {
  const cfg = BELT_CONFIG[belt] || BELT_CONFIG['blanche'];
  return (
    <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold ${cfg.bg} ${cfg.text}`}>
      <span className={`w-2.5 h-2.5 rounded-full ${cfg.dot}`} />
      {cfg.label}
    </span>
  );
}

// ─── Status Badge ─────────────────────────────────────────────────────────────

function StatusBadge({ status }: { status: 'actif' | 'inactif' | 'suspendu' }) {
  const cfg = STATUS_CONFIG[status] || STATUS_CONFIG['inactif'];
  const Icon = cfg.icon;
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${cfg.bg} ${cfg.color}`}>
      <Icon className="w-3 h-3" />
      {cfg.label}
    </span>
  );
}

// ─── Athlete Detail Modal ─────────────────────────────────────────────────────

function AthleteDetailModal({ detail, onClose, showContact }: {
  detail: AthleteDetail;
  onClose: () => void;
  showContact: boolean;
}) {
  const [activeTab, setActiveTab] = useState<'overview' | 'belt' | 'exams' | 'clubs'>('overview');
  const overlayRef = useRef<HTMLDivElement>(null);

  const handleOverlayClick = (e: React.MouseEvent) => {
    if (e.target === overlayRef.current) onClose();
  };

  const { athlete, beltHistory, examRecords, clubTransfers } = detail;

  const tabs = [
    { id: 'overview', label: 'Profil', icon: User },
    { id: 'belt',     label: `Ceintures (${beltHistory.length})`, icon: Award },
    { id: 'exams',    label: `Examens (${examRecords.length})`, icon: GraduationCap },
    { id: 'clubs',    label: `Clubs (${clubTransfers.length})`, icon: Building2 },
  ] as const;

  return (
    <div
      ref={overlayRef}
      onClick={handleOverlayClick}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4"
    >
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-gradient-to-r from-slate-50 to-white">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-full bg-gradient-to-br from-blue-500 to-indigo-600 flex items-center justify-center text-white font-bold text-lg shadow">
              {athlete.name.charAt(0).toUpperCase()}
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-900">{athlete.name}</h2>
              <div className="flex items-center gap-2 mt-0.5">
                <span className="text-xs text-slate-500 font-mono">{athlete.license_no}</span>
                <StatusBadge status={athlete.status} />
              </div>
            </div>
          </div>
          <button onClick={onClose} className="p-2 rounded-xl hover:bg-slate-100 text-slate-400 hover:text-slate-600 transition-colors">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tabs */}
        <div className="flex border-b border-slate-100 px-6 gap-1 bg-white">
          {tabs.map(tab => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`flex items-center gap-1.5 px-3 py-3 text-sm font-medium border-b-2 transition-colors ${
                  activeTab === tab.id
                    ? 'border-blue-600 text-blue-700' :'border-transparent text-slate-500 hover:text-slate-700'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-6">
          {activeTab === 'overview' && (
            <div className="space-y-5">
              {/* Belt & Stats */}
              <div className="grid grid-cols-2 gap-4">
                <div className="bg-slate-50 rounded-xl p-4">
                  <p className="text-xs text-slate-500 mb-1">Ceinture actuelle</p>
                  <BeltBadge belt={athlete.belt} />
                </div>
                <div className="bg-slate-50 rounded-xl p-4">
                  <p className="text-xs text-slate-500 mb-1">Classement national</p>
                  <p className="font-bold text-slate-800">{athlete.national_ranking ? `#${athlete.national_ranking}` : '—'}</p>
                </div>
              </div>

              {/* Info grid */}
              <div className="grid grid-cols-2 gap-3">
                {[
                  { label: 'Club', value: athlete.club, icon: Building2 },
                  { label: 'Ligue', value: athlete.ligue, icon: MapPin },
                  { label: 'Coach', value: athlete.coach, icon: User },
                  { label: 'Catégorie', value: athlete.category, icon: Hash },
                  { label: 'Âge', value: athlete.age ? `${athlete.age} ans` : '—', icon: Calendar },
                  { label: 'Genre', value: athlete.gender, icon: Users },
                  { label: 'Poids', value: athlete.weight ? `${athlete.weight} kg` : '—', icon: ArrowUpDown },
                  { label: 'Inscription', value: athlete.join_date ? new Date(athlete.join_date).toLocaleDateString('fr-FR') : '—', icon: Calendar },
                ].map(item => (
                  <div key={item.label} className="flex items-start gap-2 p-3 bg-slate-50 rounded-lg">
                    <item.icon className="w-4 h-4 text-slate-400 mt-0.5 shrink-0" />
                    <div>
                      <p className="text-xs text-slate-500">{item.label}</p>
                      <p className="text-sm font-medium text-slate-800">{item.value || '—'}</p>
                    </div>
                  </div>
                ))}
              </div>

              {/* Contact info (permission-gated) */}
              {showContact && (
                <div className="border border-blue-100 rounded-xl p-4 bg-blue-50/40">
                  <h3 className="text-sm font-semibold text-blue-800 mb-3 flex items-center gap-2">
                    <Phone className="w-4 h-4" /> Coordonnées
                  </h3>
                  <div className="grid grid-cols-2 gap-3">
                    {[
                      { label: 'Téléphone', value: athlete.phone, icon: Phone },
                      { label: 'Email', value: athlete.email, icon: Mail },
                      { label: 'Contact urgence', value: athlete.emergency_contact, icon: User },
                      { label: 'Tél. urgence', value: athlete.emergency_phone, icon: Phone },
                    ].map(item => (
                      <div key={item.label} className="flex items-start gap-2">
                        <item.icon className="w-3.5 h-3.5 text-blue-400 mt-0.5 shrink-0" />
                        <div>
                          <p className="text-xs text-blue-600">{item.label}</p>
                          <p className="text-sm font-medium text-slate-800">{item.value || '—'}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Activity summary */}
              <div className="grid grid-cols-3 gap-3">
                {[
                  { label: 'Passages ceinture', value: athlete.belt_history_count, icon: Award, color: 'text-amber-600', bg: 'bg-amber-50' },
                  { label: 'Examens', value: athlete.exam_sessions_count + athlete.belt_exams_count, icon: GraduationCap, color: 'text-blue-600', bg: 'bg-blue-50' },
                  { label: 'Compétitions', value: athlete.competition_entries_count, icon: Trophy, color: 'text-green-600', bg: 'bg-green-50' },
                ].map(item => (
                  <div key={item.label} className={`${item.bg} rounded-xl p-3 text-center`}>
                    <item.icon className={`w-5 h-5 ${item.color} mx-auto mb-1`} />
                    <p className={`text-xl font-bold ${item.color}`}>{item.value}</p>
                    <p className="text-xs text-slate-500 mt-0.5">{item.label}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {activeTab === 'belt' && (
            <div className="space-y-3">
              {beltHistory.length === 0 ? (
                <div className="text-center py-10 text-slate-400">
                  <Award className="w-10 h-10 mx-auto mb-2 opacity-30" />
                  <p className="text-sm">Aucun historique de ceinture enregistré</p>
                </div>
              ) : (
                <div className="relative">
                  <div className="absolute left-5 top-0 bottom-0 w-0.5 bg-slate-200" />
                  {beltHistory.map((entry, idx) => (
                    <div key={entry.id} className="relative flex gap-4 pb-4">
                      <div className="w-10 h-10 rounded-full bg-white border-2 border-slate-200 flex items-center justify-center shrink-0 z-10">
                        <Award className="w-4 h-4 text-amber-500" />
                      </div>
                      <div className="flex-1 bg-slate-50 rounded-xl p-3">
                        <div className="flex items-center justify-between mb-1">
                          <BeltBadge belt={entry.belt as BeltId} />
                          <span className="text-xs text-slate-500">
                            {entry.exam_date ? new Date(entry.exam_date).toLocaleDateString('fr-FR') : '—'}
                          </span>
                        </div>
                        {entry.certified_by && (
                          <p className="text-xs text-slate-600 mt-1">
                            <span className="font-medium">Certifié par :</span> {entry.certified_by}
                          </p>
                        )}
                        {entry.notes && (
                          <p className="text-xs text-slate-500 mt-1 italic">{entry.notes}</p>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {activeTab === 'exams' && (
            <div className="space-y-3">
              {examRecords.length === 0 ? (
                <div className="text-center py-10 text-slate-400">
                  <GraduationCap className="w-10 h-10 mx-auto mb-2 opacity-30" />
                  <p className="text-sm">Aucun dossier d'examen enregistré</p>
                </div>
              ) : (
                examRecords.map(record => {
                  const statusMap: Record<string, { label: string; color: string; bg: string }> = {
                    reçu:      { label: 'Reçu',       color: 'text-green-700',  bg: 'bg-green-50 border-green-200' },
                    ajourné:   { label: 'Ajourné',    color: 'text-amber-700',  bg: 'bg-amber-50 border-amber-200' },
                    absent:    { label: 'Absent',     color: 'text-slate-500',  bg: 'bg-slate-50 border-slate-200' },
                    confirmé:  { label: 'Confirmé',   color: 'text-blue-700',   bg: 'bg-blue-50 border-blue-200' },
                    invité:    { label: 'Invité',     color: 'text-indigo-700', bg: 'bg-indigo-50 border-indigo-200' },
                    éligible:  { label: 'Éligible',   color: 'text-green-700',  bg: 'bg-green-50 border-green-200' },
                    inéligible:{ label: 'Inéligible', color: 'text-red-700',    bg: 'bg-red-50 border-red-200' },
                  };
                  const statusKey = record.candidate_status || record.eligibility_status || '';
                  const statusCfg = statusMap[statusKey] || { label: statusKey, color: 'text-slate-600', bg: 'bg-slate-50 border-slate-200' };
                  return (
                    <div key={record.id} className="border border-slate-200 rounded-xl p-4 hover:border-blue-200 transition-colors">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex-1">
                          <p className="font-semibold text-slate-800 text-sm">{record.session_title}</p>
                          <div className="flex items-center gap-2 mt-1">
                            <span className="text-xs text-slate-500">
                              {record.exam_date ? new Date(record.exam_date).toLocaleDateString('fr-FR') : '—'}
                            </span>
                            {record.target_belt && (
                              <BeltBadge belt={record.target_belt as BeltId} />
                            )}
                          </div>
                          {record.result_notes && (
                            <p className="text-xs text-slate-500 mt-1.5 italic">{record.result_notes}</p>
                          )}
                        </div>
                        <span className={`text-xs font-medium px-2 py-0.5 rounded-full border ${statusCfg.bg} ${statusCfg.color}`}>
                          {statusCfg.label}
                        </span>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}

          {activeTab === 'clubs' && (
            <div className="space-y-3">
              {/* Current club */}
              <div className="bg-blue-50 border border-blue-200 rounded-xl p-4">
                <div className="flex items-center gap-2 mb-1">
                  <Building2 className="w-4 h-4 text-blue-600" />
                  <span className="text-xs font-semibold text-blue-700 uppercase tracking-wide">Club actuel</span>
                </div>
                <p className="font-bold text-slate-800">{athlete.club || '—'}</p>
                <p className="text-xs text-slate-500">{athlete.ligue}</p>
              </div>

              {/* Transfer history */}
              {clubTransfers.length === 0 ? (
                <div className="text-center py-8 text-slate-400">
                  <History className="w-8 h-8 mx-auto mb-2 opacity-30" />
                  <p className="text-sm">Aucun transfert enregistré</p>
                </div>
              ) : (
                <div>
                  <h4 className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-2">Historique des transferts</h4>
                  {clubTransfers.map(transfer => (
                    <div key={transfer.id} className="border border-slate-200 rounded-xl p-3 mb-2">
                      <div className="flex items-center gap-2 text-sm">
                        <span className="text-slate-600 font-medium">{transfer.from_club || '—'}</span>
                        <ChevronRight className="w-4 h-4 text-slate-400" />
                        <span className="text-slate-800 font-semibold">{transfer.to_club}</span>
                      </div>
                      <div className="flex items-center gap-3 mt-1">
                        <span className="text-xs text-slate-500">
                          {transfer.transfer_date ? new Date(transfer.transfer_date).toLocaleDateString('fr-FR') : '—'}
                        </span>
                        {transfer.reason && (
                          <span className="text-xs text-slate-400 italic">{transfer.reason}</span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function AthleteRegistryPage() {
  const { permissions } = useAuth();
  const supabase = createClient();
  const { addToast, toasts, removeToast } = useToast();

  const [athletes, setAthletes] = useState<Athlete[]>([]);
  const [loading, setLoading] = useState(true);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);
  const PAGE_SIZE = 20;

  const [filters, setFilters] = useState<Filters>(DEFAULT_FILTERS);
  const [showFilters, setShowFilters] = useState(false);
  const [sortField, setSortField] = useState<'name' | 'belt' | 'club' | 'status'>('name');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');

  const [selectedDetail, setSelectedDetail] = useState<AthleteDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const [clubs, setClubs] = useState<string[]>([]);
  const [ligues, setLigues] = useState<string[]>([]);

  const showContact = permissions.showAthleteContactInfo;
  const canExport = permissions.canExportData;

  // ─── Fetch filter options ──────────────────────────────────────────────────

  useEffect(() => {
    const fetchOptions = async () => {
      const { data: clubData } = await supabase
        .from('athletes').select('club').not('club', 'is', null).order('club');
      if (clubData) {
        const unique = [...new Set((clubData as Array<{ club: string | null }>).map((r) => r.club).filter((v): v is string => Boolean(v)))];
        setClubs(unique);
      }
      const { data: ligueData } = await supabase
        .from('athletes')
        .select('ligue')
        .not('ligue', 'is', null)
        .order('ligue');
      if (ligueData) {
        const unique = [...new Set((ligueData as Array<{ ligue: string | null }>).map((r) => r.ligue).filter((v): v is string => Boolean(v)))];
        setLigues(unique);
      }
    };
    fetchOptions();
  }, []);

  // ─── Fetch athletes ────────────────────────────────────────────────────────

  const fetchAthletes = useCallback(async (resetPage = false) => {
    setLoading(true);
    try {
      const currentPage = resetPage ? 0 : page;
      if (resetPage) setPage(0);

      let query = supabase
        .from('athlete_registry_view')
        .select('*', { count: 'exact' });

      if (filters.search) {
        query = query.or(
          `name.ilike.%${filters.search}%,license_no.ilike.%${filters.search}%,club.ilike.%${filters.search}%,coach.ilike.%${filters.search}%`
        );
      }
      if (filters.club) query = query.eq('club', filters.club);
      if (filters.belt) query = query.eq('belt', filters.belt);
      if (filters.status) query = query.eq('status', filters.status);
      if (filters.gender) query = query.eq('gender', filters.gender);
      if (filters.ligue) query = query.eq('ligue', filters.ligue);
      if (filters.hasBeltHistory) query = query.gt('belt_history_count', 0);
      if (filters.hasExamRecords) query = query.gt('exam_sessions_count', 0);

      query = query
        .order(sortField, { ascending: sortDir === 'asc' })
        .range(currentPage * PAGE_SIZE, currentPage * PAGE_SIZE + PAGE_SIZE - 1);

      const { data, count, error } = await query;
      if (error) throw error;
      setAthletes((data as Athlete[]) || []);
      setTotal(count || 0);
    } catch (err: any) {
      addToast({ type: 'error', message: err.message || 'Erreur lors du chargement' });
    } finally {
      setLoading(false);
    }
  }, [filters, page, sortField, sortDir]);

  useEffect(() => { fetchAthletes(); }, [page, sortField, sortDir]);
  useEffect(() => { fetchAthletes(true); }, [filters]);

  // ─── Fetch athlete detail ──────────────────────────────────────────────────

  const openDetail = async (athlete: Athlete) => {
    setDetailLoading(true);
    try {
      const [beltRes, examRes, legacyExamRes, transferRes] = await Promise.all([
        supabase
          .from('athlete_belt_history')
          .select('*')
          .eq('athlete_id', athlete.id)
          .order('exam_date', { ascending: false }),
        supabase
          .from('exam_session_candidates')
          .select('id, full_name, eligibility_status, created_at, session_id, exam_sessions(title, exam_date, target_belt_id)')
          .eq('athlete_id', athlete.id)
          .order('created_at', { ascending: false }),
        supabase
          .from('belt_exam_candidates')
          .select('id, full_name, candidate_status, result_notes, created_at, session_id, belt_exam_sessions(title, exam_date, target_belt_id)')
          .eq('athlete_id', athlete.id)
          .order('created_at', { ascending: false }),
        supabase
          .from('athlete_club_transfers')
          .select('*')
          .eq('athlete_id', athlete.id)
          .order('transfer_date', { ascending: false }),
      ]);

      const beltHistory: BeltHistoryEntry[] = (beltRes.data || []).map((r: any) => ({
        id: r.id,
        belt: r.belt,
        exam_date: r.exam_date,
        certified_by: r.certified_by,
        notes: r.notes,
      }));

      const examRecords: ExamRecord[] = [
        ...(examRes.data || []).map((r: any) => ({
          id: r.id,
          session_title: r.exam_sessions?.title || 'Session d\'examen',
          exam_date: r.exam_sessions?.exam_date || r.created_at,
          target_belt: r.exam_sessions?.target_belt_id || '',
          eligibility_status: r.eligibility_status || '',
          source: 'exam_session' as const,
        })),
        ...(legacyExamRes.data || []).map((r: any) => ({
          id: r.id,
          session_title: r.belt_exam_sessions?.title || 'Examen de ceinture',
          exam_date: r.belt_exam_sessions?.exam_date || r.created_at,
          target_belt: r.belt_exam_sessions?.target_belt_id || '',
          eligibility_status: '',
          candidate_status: r.candidate_status || '',
          result_notes: r.result_notes || '',
          source: 'belt_exam' as const,
        })),
      ].sort((a, b) => new Date(b.exam_date).getTime() - new Date(a.exam_date).getTime());

      const clubTransfers: ClubTransfer[] = (transferRes.data || []).map((r: any) => ({
        id: r.id,
        from_club: r.from_club,
        to_club: r.to_club,
        transfer_date: r.transfer_date,
        reason: r.reason,
      }));

      setSelectedDetail({ athlete, beltHistory, examRecords, clubTransfers });
    } catch (err: any) {
      addToast({ type: 'error', message: 'Impossible de charger le dossier' });
    } finally {
      setDetailLoading(false);
    }
  };

  // ─── Sort toggle ───────────────────────────────────────────────────────────

  const toggleSort = (field: typeof sortField) => {
    if (sortField === field) setSortDir(d => d === 'asc' ? 'desc' : 'asc');
    else { setSortField(field); setSortDir('asc'); }
  };

  const activeFilterCount = Object.entries(filters).filter(([k, v]) => {
    if (k === 'search') return false;
    return v !== '' && v !== false;
  }).length;

  const totalPages = Math.ceil(total / PAGE_SIZE);

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      {selectedDetail && (
        <AthleteDetailModal
          detail={selectedDetail}
          onClose={() => setSelectedDetail(null)}
          showContact={showContact}
        />
      )}

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Page Header */}
        <div className="mb-6">
          <div className="flex items-center gap-3 mb-1">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-blue-600 to-indigo-700 flex items-center justify-center shadow">
              <ClipboardList className="w-5 h-5 text-white" />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-slate-900">Registre Unifié des Athlètes</h1>
              <p className="text-sm text-slate-500">Historique ceintures, dossiers examens, affiliation club & coordonnées</p>
            </div>
          </div>
        </div>

        {/* Search & Actions Bar */}
        <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-4 mb-4">
          <div className="flex flex-col sm:flex-row gap-3">
            {/* Search */}
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
              <input
                type="text"
                placeholder="Rechercher par nom, licence, club, coach…"
                value={filters.search}
                onChange={e => setFilters(f => ({ ...f, search: e.target.value }))}
                className="w-full pl-9 pr-4 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              />
              {filters.search && (
                <button onClick={() => setFilters(f => ({ ...f, search: '' }))} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600">
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            {/* Filter toggle */}
            <button
              onClick={() => setShowFilters(s => !s)}
              className={`flex items-center gap-2 px-4 py-2.5 rounded-xl border text-sm font-medium transition-colors ${
                showFilters || activeFilterCount > 0
                  ? 'bg-blue-50 border-blue-300 text-blue-700' :'border-slate-200 text-slate-600 hover:bg-slate-50'
              }`}
            >
              <Filter className="w-4 h-4" />
              Filtres
              {activeFilterCount > 0 && (
                <span className="bg-blue-600 text-white text-xs rounded-full w-5 h-5 flex items-center justify-center">
                  {activeFilterCount}
                </span>
              )}
              {showFilters ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </button>

            {/* Refresh */}
            <button
              onClick={() => fetchAthletes(true)}
              className="flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 text-sm font-medium text-slate-600 hover:bg-slate-50 transition-colors"
            >
              <RefreshCw className="w-4 h-4" />
              Actualiser
            </button>
          </div>

          {/* Expanded filters */}
          {showFilters && (
            <div className="mt-4 pt-4 border-t border-slate-100 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
              {/* Belt */}
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">Ceinture</label>
                <select
                  value={filters.belt}
                  onChange={e => setFilters(f => ({ ...f, belt: e.target.value as BeltId | '' }))}
                  className="w-full text-sm border border-slate-200 rounded-lg px-2.5 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <option value="">Toutes</option>
                  {BELT_OPTIONS.map(b => (
                    <option key={b} value={b}>{BELT_CONFIG[b].label}</option>
                  ))}
                </select>
              </div>

              {/* Status */}
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">Statut</label>
                <select
                  value={filters.status}
                  onChange={e => setFilters(f => ({ ...f, status: e.target.value }))}
                  className="w-full text-sm border border-slate-200 rounded-lg px-2.5 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <option value="">Tous</option>
                  <option value="actif">Actif</option>
                  <option value="inactif">Inactif</option>
                  <option value="suspendu">Suspendu</option>
                </select>
              </div>

              {/* Gender */}
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">Genre</label>
                <select
                  value={filters.gender}
                  onChange={e => setFilters(f => ({ ...f, gender: e.target.value }))}
                  className="w-full text-sm border border-slate-200 rounded-lg px-2.5 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <option value="">Tous</option>
                  <option value="M">Masculin</option>
                  <option value="F">Féminin</option>
                </select>
              </div>

              {/* Club */}
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">Club</label>
                <select
                  value={filters.club}
                  onChange={e => setFilters(f => ({ ...f, club: e.target.value }))}
                  className="w-full text-sm border border-slate-200 rounded-lg px-2.5 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <option value="">Tous</option>
                  {clubs.map(c => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>

              {/* Ligue */}
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">Ligue</label>
                <select
                  value={filters.ligue}
                  onChange={e => setFilters(f => ({ ...f, ligue: e.target.value }))}
                  className="w-full text-sm border border-slate-200 rounded-lg px-2.5 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <option value="">Toutes</option>
                  {ligues.map(l => <option key={l} value={l}>{l}</option>)}
                </select>
              </div>

              {/* Quick filters */}
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">Dossiers</label>
                <div className="space-y-1.5">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={filters.hasBeltHistory}
                      onChange={e => setFilters(f => ({ ...f, hasBeltHistory: e.target.checked }))}
                      className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                    />
                    <span className="text-xs text-slate-600">Avec historique ceinture</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={filters.hasExamRecords}
                      onChange={e => setFilters(f => ({ ...f, hasExamRecords: e.target.checked }))}
                      className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                    />
                    <span className="text-xs text-slate-600">Avec dossiers examens</span>
                  </label>
                </div>
              </div>

              {/* Reset */}
              {activeFilterCount > 0 && (
                <div className="col-span-full flex justify-end">
                  <button
                    onClick={() => setFilters(DEFAULT_FILTERS)}
                    className="flex items-center gap-1.5 text-xs text-red-600 hover:text-red-700 font-medium"
                  >
                    <X className="w-3.5 h-3.5" />
                    Réinitialiser les filtres
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Stats bar */}
        <div className="flex items-center justify-between mb-4">
          <p className="text-sm text-slate-600">
            <span className="font-semibold text-slate-900">{total.toLocaleString('fr-FR')}</span> athlète{total !== 1 ? 's' : ''} trouvé{total !== 1 ? 's' : ''}
            {filters.search && <span className="text-slate-400"> pour « {filters.search} »</span>}
          </p>
          {!showContact && (
            <div className="flex items-center gap-1.5 text-xs text-slate-400">
              <EyeOff className="w-3.5 h-3.5" />
              Coordonnées masquées
            </div>
          )}
        </div>

        {/* Table */}
        <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200">
                  <th className="text-left px-4 py-3 font-semibold text-slate-600">
                    <button onClick={() => toggleSort('name')} className="flex items-center gap-1 hover:text-slate-900">
                      Athlète
                      <ArrowUpDown className="w-3.5 h-3.5" />
                    </button>
                  </th>
                  <th className="text-left px-4 py-3 font-semibold text-slate-600">
                    <button onClick={() => toggleSort('belt')} className="flex items-center gap-1 hover:text-slate-900">
                      Ceinture
                      <ArrowUpDown className="w-3.5 h-3.5" />
                    </button>
                  </th>
                  <th className="text-left px-4 py-3 font-semibold text-slate-600">
                    <button onClick={() => toggleSort('club')} className="flex items-center gap-1 hover:text-slate-900">
                      Club / Ligue
                      <ArrowUpDown className="w-3.5 h-3.5" />
                    </button>
                  </th>
                  <th className="text-left px-4 py-3 font-semibold text-slate-600">
                    <button onClick={() => toggleSort('status')} className="flex items-center gap-1 hover:text-slate-900">
                      Statut
                      <ArrowUpDown className="w-3.5 h-3.5" />
                    </button>
                  </th>
                  <th className="text-left px-4 py-3 font-semibold text-slate-600">Dossiers</th>
                  {showContact && (
                    <th className="text-left px-4 py-3 font-semibold text-slate-600">Contact</th>
                  )}
                  <th className="text-right px-4 py-3 font-semibold text-slate-600">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  Array.from({ length: 8 }).map((_, i) => (
                    <tr key={i} className="animate-pulse">
                      <td className="px-4 py-3"><div className="h-4 bg-slate-200 rounded w-32" /></td>
                      <td className="px-4 py-3"><div className="h-4 bg-slate-200 rounded w-20" /></td>
                      <td className="px-4 py-3"><div className="h-4 bg-slate-200 rounded w-28" /></td>
                      <td className="px-4 py-3"><div className="h-4 bg-slate-200 rounded w-16" /></td>
                      <td className="px-4 py-3"><div className="h-4 bg-slate-200 rounded w-24" /></td>
                      {showContact && <td className="px-4 py-3"><div className="h-4 bg-slate-200 rounded w-24" /></td>}
                      <td className="px-4 py-3"><div className="h-4 bg-slate-200 rounded w-16 ml-auto" /></td>
                    </tr>
                  ))
                ) : athletes.length === 0 ? (
                  <tr>
                    <td colSpan={showContact ? 7 : 6} className="text-center py-16 text-slate-400">
                      <Users className="w-12 h-12 mx-auto mb-3 opacity-20" />
                      <p className="font-medium">Aucun athlète trouvé</p>
                      <p className="text-xs mt-1">Modifiez vos critères de recherche</p>
                    </td>
                  </tr>
                ) : (
                  athletes.map(athlete => (
                    <tr key={athlete.id} className="hover:bg-slate-50 transition-colors group">
                      {/* Athlete */}
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          <div className="w-9 h-9 rounded-full bg-gradient-to-br from-blue-500 to-indigo-600 flex items-center justify-center text-white font-bold text-sm shrink-0">
                            {athlete.name.charAt(0).toUpperCase()}
                          </div>
                          <div>
                            <p className="font-semibold text-slate-900">{athlete.name}</p>
                            <p className="text-xs text-slate-400 font-mono">{athlete.license_no}</p>
                          </div>
                        </div>
                      </td>

                      {/* Belt */}
                      <td className="px-4 py-3">
                        <BeltBadge belt={athlete.belt} />
                        {athlete.last_belt_exam_date && (
                          <p className="text-xs text-slate-400 mt-0.5">
                            {new Date(athlete.last_belt_exam_date).toLocaleDateString('fr-FR')}
                          </p>
                        )}
                      </td>

                      {/* Club */}
                      <td className="px-4 py-3">
                        <p className="font-medium text-slate-800">{athlete.club || '—'}</p>
                        <p className="text-xs text-slate-400">{athlete.ligue}</p>
                      </td>

                      {/* Status */}
                      <td className="px-4 py-3">
                        <StatusBadge status={athlete.status} />
                      </td>

                      {/* Dossiers */}
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2 flex-wrap">
                          {athlete.belt_history_count > 0 && (
                            <span className="inline-flex items-center gap-1 text-xs text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-full">
                              <Award className="w-3 h-3" />
                              {athlete.belt_history_count}
                            </span>
                          )}
                          {(athlete.exam_sessions_count + athlete.belt_exams_count) > 0 && (
                            <span className="inline-flex items-center gap-1 text-xs text-blue-700 bg-blue-50 border border-blue-200 px-2 py-0.5 rounded-full">
                              <GraduationCap className="w-3 h-3" />
                              {athlete.exam_sessions_count + athlete.belt_exams_count}
                            </span>
                          )}
                          {athlete.competition_entries_count > 0 && (
                            <span className="inline-flex items-center gap-1 text-xs text-green-700 bg-green-50 border border-green-200 px-2 py-0.5 rounded-full">
                              <Trophy className="w-3 h-3" />
                              {athlete.competition_entries_count}
                            </span>
                          )}
                          {athlete.belt_history_count === 0 && (athlete.exam_sessions_count + athlete.belt_exams_count) === 0 && athlete.competition_entries_count === 0 && (
                            <span className="text-xs text-slate-400">—</span>
                          )}
                        </div>
                      </td>

                      {/* Contact */}
                      {showContact && (
                        <td className="px-4 py-3">
                          <div className="space-y-0.5">
                            {athlete.phone && (
                              <div className="flex items-center gap-1 text-xs text-slate-600">
                                <Phone className="w-3 h-3 text-slate-400" />
                                {athlete.phone}
                              </div>
                            )}
                            {athlete.email && (
                              <div className="flex items-center gap-1 text-xs text-slate-600">
                                <Mail className="w-3 h-3 text-slate-400" />
                                <span className="truncate max-w-[120px]">{athlete.email}</span>
                              </div>
                            )}
                            {!athlete.phone && !athlete.email && (
                              <span className="text-xs text-slate-400">—</span>
                            )}
                          </div>
                        </td>
                      )}

                      {/* Actions */}
                      <td className="px-4 py-3 text-right">
                        <button
                          onClick={() => openDetail(athlete)}
                          disabled={detailLoading}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-50 text-blue-700 text-xs font-medium hover:bg-blue-100 transition-colors border border-blue-200 disabled:opacity-50"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          Dossier
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="flex items-center justify-between px-4 py-3 border-t border-slate-100 bg-slate-50">
              <p className="text-xs text-slate-500">
                Page {page + 1} sur {totalPages} — {total} athlètes
              </p>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setPage(p => Math.max(0, p - 1))}
                  disabled={page === 0}
                  className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 text-slate-600 hover:bg-white disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                >
                  Précédent
                </button>
                <button
                  onClick={() => setPage(p => Math.min(totalPages - 1, p + 1))}
                  disabled={page >= totalPages - 1}
                  className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 text-slate-600 hover:bg-white disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                >
                  Suivant
                </button>
              </div>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
