'use client';
import React, { useEffect, useState, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import RoleGettingStarted from '@/components/RoleGettingStarted';
import { createClient } from '@/lib/supabase/client';
import { getStandardFooterText } from '@/lib/footerBranding';
import { useAuth } from '@/contexts/AuthContext';
import { useAthleteGuard } from '@/hooks/useAthleteGuard';
import { Trophy, Shield, Award, Calendar, MapPin, User, BookOpen, CheckCircle, XCircle, Clock, Star, Hash, Building2, Swords, FileText, BadgeCheck, Loader2, Activity, ChevronDown, ChevronRight, Scale, GraduationCap, RefreshCw, CheckCheck, Ban, Download, ExternalLink,  } from 'lucide-react';

// ─── Types ────────────────────────────────────────────────────────────────────

interface AthleteProfile {
  id: string;
  name: string;
  license_no: string | null;
  club: string | null;
  ligue: string | null;
  belt: string | null;
  status: string | null;
  age: number | null;
  gender: string | null;
  coach: string | null;
  category?: string | null;
  license_status?: 'active' | 'expired' | 'suspended' | 'pending' | null;
  license_expiry_date?: string | null;
  insurance_valid?: boolean | null;
  insurance_expiry_date?: string | null;
}

interface BeltHistory {
  id: string;
  belt: string;
  exam_date: string | null;
  certified_by: string | null;
  notes: string | null;
}

interface KyorugiRegistration {
  id: string;
  competition_id: string;
  athlete_name: string;
  athlete_license: string | null;
  weight_category: string | null;
  age_category: string | null;
  belt_grade: string | null;
  registration_status: 'pending' | 'approved' | 'rejected' | 'waitlisted';
  payment_status: 'en_attente' | 'payé' | 'exonéré';
  created_at: string;
  competitions?: { name: string; date_start: string | null; location: string | null; city: string | null } | null;
}

interface LiveResult {
  id: string;
  competition_id: string | null;
  athlete_name: string;
  category: string | null;
  discipline: string | null;
  rank_position: number | null;
  score: number | null;
  result_label: string | null;
  published_at: string | null;
  competition?: { name: string } | null;
}

interface CompetitionEntry {
  id: string;
  competition_name: string;
  competition_type: string;
  competition_date: string;
  location: string;
  category: string;
  result: string;
  rank_position: number | null;
}

interface Formation {
  id: string;
  title: string;
  type: string;
  discipline: string;
  level: string;
  status: string;
  start_date: string;
  end_date: string;
  location: string;
  organizer: string;
  max_attendees: number;
  description: string;
  instructor: string;
  certification_level?: string | null;
  registration_status?: string | null;
}

interface ExamResult {
  id: string;
  session_id: string;
  full_name: string;
  current_belt: string;
  candidate_status: string;
  exam_score: number | null;
  exam_grade: string | null;
  exam_decision: string | null;
  result_published: boolean;
  belt_promoted: boolean;
  session?: {
    title: string;
    exam_date: string;
    location: string | null;
    target_belt_id: string;
    results_published: boolean;
  };
}

interface PublishedGradeResult {
  id: string;
  session_title: string;
  exam_date: string | null;
  target_belt_id: string | null;
  decision: 'reçu' | 'ajourné' | 'absent';
  published_at: string | null;
}

interface Certificate {
  id: string;
  athlete_id?: string | null;
  athlete_name?: string | null;
  certificate_type: string;
  title: string;
  issued_at: string | null;
  issued_by?: string | null;
  competition_name?: string | null;
  belt_level?: string | null;
  formation_title?: string | null;
  download_url?: string | null;
  metadata?: Record<string, unknown> | null;
}

type TabKey = 'competitions' | 'formations' | 'grades' | 'certificates';

// ─── Config ───────────────────────────────────────────────────────────────────

const BELT_ORDER = ['blanche', 'jaune', 'orange', 'verte', 'bleue', 'rouge', '1dan', '2dan', '3dan', '4dan', '5dan', '6dan'];

const BELT_LABELS: Record<string, string> = {
  blanche: 'Blanche', jaune: 'Jaune', orange: 'Orange', verte: 'Verte',
  bleue: 'Bleue', rouge: 'Rouge',
  '1dan': '1er Dan', '2dan': '2e Dan', '3dan': '3e Dan',
  '4dan': '4e Dan', '5dan': '5e Dan', '6dan': '6e Dan',
};

const BELT_STYLES: Record<string, { bg: string; text: string; bar: string; border: string; dot: string }> = {
  blanche: { bg: 'bg-gray-100', text: 'text-gray-700', bar: 'bg-gray-400', border: 'border-gray-300', dot: 'bg-gray-400' },
  jaune:   { bg: 'bg-yellow-100', text: 'text-yellow-700', bar: 'bg-yellow-400', border: 'border-yellow-300', dot: 'bg-yellow-400' },
  orange:  { bg: 'bg-orange-100', text: 'text-orange-700', bar: 'bg-orange-400', border: 'border-orange-300', dot: 'bg-orange-400' },
  verte:   { bg: 'bg-green-100', text: 'text-green-700', bar: 'bg-green-500', border: 'border-green-300', dot: 'bg-green-500' },
  bleue:   { bg: 'bg-blue-100', text: 'text-blue-700', bar: 'bg-blue-500', border: 'border-blue-300', dot: 'bg-blue-500' },
  rouge:   { bg: 'bg-red-100', text: 'text-red-700', bar: 'bg-red-500', border: 'border-red-300', dot: 'bg-red-500' },
  '1dan':  { bg: 'bg-gray-900', text: 'text-white', bar: 'bg-gray-600', border: 'border-gray-700', dot: 'bg-gray-500' },
  '2dan':  { bg: 'bg-gray-900', text: 'text-white', bar: 'bg-gray-600', border: 'border-gray-700', dot: 'bg-gray-500' },
  '3dan':  { bg: 'bg-gray-900', text: 'text-white', bar: 'bg-gray-600', border: 'border-gray-700', dot: 'bg-gray-500' },
  '4dan':  { bg: 'bg-gray-900', text: 'text-white', bar: 'bg-gray-600', border: 'border-gray-700', dot: 'bg-gray-500' },
  '5dan':  { bg: 'bg-gray-900', text: 'text-yellow-300', bar: 'bg-yellow-400', border: 'border-yellow-600', dot: 'bg-yellow-400' },
  '6dan':  { bg: 'bg-gray-900', text: 'text-yellow-300', bar: 'bg-yellow-400', border: 'border-yellow-600', dot: 'bg-yellow-400' },
};

const FORMATION_STATUS_CONFIG: Record<string, { label: string; color: string; bg: string; icon: React.ReactNode }> = {
  planifiée:  { label: 'Planifiée',  color: 'text-blue-700',    bg: 'bg-blue-50 border-blue-200',    icon: <Clock size={12} /> },
  'en cours': { label: 'En cours',   color: 'text-emerald-700', bg: 'bg-emerald-50 border-emerald-200', icon: <RefreshCw size={12} /> },
  terminée:   { label: 'Terminée',   color: 'text-navy-600',    bg: 'bg-navy-50 border-navy-200',    icon: <CheckCheck size={12} /> },
  annulée:    { label: 'Annulée',    color: 'text-red-700',     bg: 'bg-red-50 border-red-200',      icon: <Ban size={12} /> },
};

const FORMATION_TYPE_COLORS: Record<string, string> = {
  Arbitrage: 'bg-purple-100 text-purple-700',
  Coaching:  'bg-orange-100 text-orange-700',
  Poomsae:   'bg-blue-100 text-blue-700',
  Kyorugi:   'bg-red-100 text-red-700',
  Casse:     'bg-yellow-100 text-yellow-700',
  Maître:    'bg-teal-100 text-teal-700',
};

const CERT_TYPE_COLORS: Record<string, { bg: string; text: string; icon: React.ReactNode }> = {
  competition: { bg: 'bg-amber-50 border-amber-200', text: 'text-amber-700', icon: <Trophy size={16} className="text-amber-500" /> },
  grade:       { bg: 'bg-blue-50 border-blue-200',   text: 'text-blue-700',  icon: <Shield size={16} className="text-blue-500" /> },
  formation:   { bg: 'bg-green-50 border-green-200', text: 'text-green-700', icon: <GraduationCap size={16} className="text-green-500" /> },
  medical:     { bg: 'bg-red-50 border-red-200',     text: 'text-red-700',   icon: <FileText size={16} className="text-red-500" /> },
  default:     { bg: 'bg-navy-50 border-navy-200',   text: 'text-navy-700',  icon: <Award size={16} className="text-navy-500" /> },
};

const TABS: { key: TabKey; label: string; icon: React.ReactNode }[] = [
  { key: 'competitions', label: 'Compétitions',    icon: <Trophy size={15} /> },
  { key: 'formations',   label: 'Formations',      icon: <BookOpen size={15} /> },
  { key: 'grades',       label: 'Historique Grades', icon: <Shield size={15} /> },
  { key: 'certificates', label: 'Certificats',     icon: <Award size={15} /> },
];

// ─── Helpers ──────────────────────────────────────────────────────────────────

function getBeltStyle(belt: string | null) {
  if (!belt) return BELT_STYLES['blanche'];
  return BELT_STYLES[belt.toLowerCase()] ?? BELT_STYLES['blanche'];
}

function getBeltLabel(belt: string | null) {
  if (!belt) return '—';
  return BELT_LABELS[belt.toLowerCase()] ?? belt;
}

function fmtDate(d: string | null | undefined): string {
  if (!d) return '—';
  try { return new Date(d).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' }); }
  catch { return d; }
}

function regStatusBadge(s: string): string {
  switch (s) {
    case 'approved':   return 'bg-green-100 text-green-700 border-green-200';
    case 'pending':    return 'bg-yellow-100 text-yellow-700 border-yellow-200';
    case 'rejected':   return 'bg-red-100 text-red-700 border-red-200';
    case 'waitlisted': return 'bg-blue-100 text-blue-700 border-blue-200';
    default:           return 'bg-gray-100 text-gray-600 border-gray-200';
  }
}

function regStatusLabel(s: string): string {
  switch (s) {
    case 'approved':   return 'Approuvée';
    case 'pending':    return 'En attente';
    case 'rejected':   return 'Refusée';
    case 'waitlisted': return "Liste d'attente";
    default:           return s;
  }
}

function payStatusBadge(s: string): string {
  switch (s) {
    case 'payé':       return 'bg-green-100 text-green-700';
    case 'en_attente': return 'bg-orange-100 text-orange-700';
    case 'exonéré':    return 'bg-blue-100 text-blue-700';
    default:           return 'bg-gray-100 text-gray-600';
  }
}

function getDecisionStyle(decision: string | null) {
  if (decision === 'reçu')    return { bg: 'bg-green-50', text: 'text-green-700', border: 'border-green-200', icon: <CheckCircle size={14} className="text-green-600" /> };
  if (decision === 'ajourné') return { bg: 'bg-amber-50', text: 'text-amber-700', border: 'border-amber-200', icon: <Clock size={14} className="text-amber-600" /> };
  if (decision === 'absent')  return { bg: 'bg-red-50',   text: 'text-red-700',   border: 'border-red-200',   icon: <XCircle size={14} className="text-red-600" /> };
  return { bg: 'bg-slate-50', text: 'text-slate-600', border: 'border-slate-200', icon: <Clock size={14} className="text-slate-500" /> };
}

function EmptyState({ icon, message, sub }: { icon: React.ReactNode; message: string; sub?: string }) {
  return (
    <div className="bg-white rounded-2xl border border-navy-100 py-14 flex flex-col items-center justify-center text-slate-400">
      {icon}
      <p className="mt-3 text-sm font-600 text-navy-500">{message}</p>
      {sub && <p className="mt-1 text-xs text-navy-400">{sub}</p>}
    </div>
  );
}

// ─── Main Component ────────────────────────────────────────────────────────────

export default function AthleteDashboardCanonical() {
  const { user, profile } = useAuth();
  const { isAuthorized, isLoading: guardLoading } = useAthleteGuard(['athlete', 'coach', 'federation', 'ligue']);
  const supabase = createClient();

  const [activeTab, setActiveTab] = useState<TabKey>('competitions');
  const [athlete, setAthlete] = useState<AthleteProfile | null>(null);
  const [beltHistory, setBeltHistory] = useState<BeltHistory[]>([]);
  const [registrations, setRegistrations] = useState<KyorugiRegistration[]>([]);
  const [liveResults, setLiveResults] = useState<LiveResult[]>([]);
  const [competitionEntries, setCompetitionEntries] = useState<CompetitionEntry[]>([]);
  const [formations, setFormations] = useState<Formation[]>([]);
  const [examResults, setExamResults] = useState<ExamResult[]>([]);
  const [publishedGradeResults, setPublishedGradeResults] = useState<PublishedGradeResult[]>([]);
  const [publishedGradeResultsError, setPublishedGradeResultsError] = useState(false);
  const [certificates, setCertificates] = useState<Certificate[]>([]);
  const [loading, setLoading] = useState(true);
  const [expandedComp, setExpandedComp] = useState<Set<string>>(new Set());

  // ─── Data Fetching ──────────────────────────────────────────────────────────

  const fetchData = useCallback(async () => {
    setLoading(true);
    setPublishedGradeResults([]);
    setPublishedGradeResultsError(false);
    try {
      // Resolve athlete record
      let athleteData: AthleteProfile | null = null;
      if (user?.id) {
        const { data } = await supabase.from('athletes').select('*').eq('user_id', user.id).maybeSingle();
        if (data) athleteData = data;
      }
      if (!athleteData && profile?.tkdCode) {
        const { data } = await supabase.from('athletes').select('*').eq('license_no', profile.tkdCode).maybeSingle();
        if (data) athleteData = data;
      }
      setAthlete(athleteData);

      if (athleteData) {
        const [
          beltRes, regRes, compEntriesRes, examRes,
        ] = await Promise.all([
          supabase.from('athlete_belt_history').select('*').eq('athlete_id', athleteData.id).order('exam_date', { ascending: true }),
          supabase.from('kyorugi_registrations').select('id, competition_id, athlete_name, athlete_license, weight_category, age_category, belt_grade, registration_status, payment_status, created_at, competitions(name, date_start, location, city)').or(`athlete_license.eq.${athleteData.license_no ?? ''},athlete_name.eq.${athleteData.name}`).order('created_at', { ascending: false }),
          supabase.from('athlete_competition_entries').select('*').eq('athlete_id', athleteData.id).order('competition_date', { ascending: false }),
          supabase.from('belt_exam_candidates').select('*, session:belt_exam_sessions(title, exam_date, location, target_belt_id, results_published)').eq('athlete_id', athleteData.id).eq('result_published', true).order('created_at', { ascending: false }),
        ]);

        setBeltHistory(beltRes.data || []);
        setRegistrations((regRes.data as unknown as KyorugiRegistration[]) || []);
        setCompetitionEntries(compEntriesRes.data || []);
        const publishedLegacyExams = ((examRes.data as ExamResult[]) || [])
          .filter((exam) => exam.result_published && exam.session?.results_published);
        setExamResults(publishedLegacyExams);

        try {
          const { data: candidates, error: candidatesError } = await supabase
            .from('exam_session_candidates')
            .select('id, session_id')
            .eq('athlete_id', athleteData.id)
            .not('grade_passage_id', 'is', null);

          if (candidatesError) throw candidatesError;
          const candidateRows = candidates ?? [];
          if (candidateRows.length === 0) {
            setPublishedGradeResults([]);
            setPublishedGradeResultsError(false);
          } else {
            const candidateIds = candidateRows.map((candidate) => candidate.id);
            const { data: rankings, error: rankingsError } = await supabase
              .from('exam_final_rankings')
              .select('id, candidate_id, decision, published_at')
              .in('candidate_id', candidateIds)
              .eq('published', true);

            if (rankingsError) throw rankingsError;
            const rankingRows = rankings ?? [];
            const sessionIds = [...new Set(candidateRows.map((candidate) => candidate.session_id))];
            const { data: sessions, error: sessionsError } = await supabase
              .from('exam_sessions')
              .select('id, title, exam_date, target_belt_id')
              .in('id', sessionIds);

            if (sessionsError) throw sessionsError;
            const candidateById = new Map(candidateRows.map((candidate) => [candidate.id, candidate]));
            const sessionById = new Map((sessions ?? []).map((session) => [session.id, session]));
            const officialResults: PublishedGradeResult[] = rankingRows.flatMap((ranking) => {
              const candidate = candidateById.get(ranking.candidate_id);
              const session = candidate ? sessionById.get(candidate.session_id) : undefined;
              const decision: PublishedGradeResult['decision'] | null = ranking.decision === 'réussi'
                ? 'reçu'
                : ranking.decision === 'échoué'
                  ? 'ajourné'
                  : ranking.decision === 'absent'
                    ? 'absent'
                    : null;

              if (!candidate || !session || !decision) return [];
              return [{
                id: ranking.id,
                session_title: session.title,
                exam_date: session.exam_date,
                target_belt_id: session.target_belt_id,
                decision,
                published_at: ranking.published_at,
              }];
            }).sort((a, b) => (b.exam_date ?? '').localeCompare(a.exam_date ?? ''));

            if (officialResults.length !== rankingRows.length) {
              throw new Error('Un résultat publié est incomplet.');
            }
            setPublishedGradeResults(officialResults);
            setPublishedGradeResultsError(false);
          }
        } catch {
          setPublishedGradeResults([]);
          setPublishedGradeResultsError(true);
        }

        // Live results from competition_final_results
        const { data: liveRes } = await supabase
          .from('competition_final_results')
          .select('id, competition_id, athlete_name, category:category_name, discipline:event_type, rank_position:final_rank, score:total_score, published_at:updated_at, competition:competitions(name)')
          .or(`athlete_name.eq.${athleteData.name},athlete_license.eq.${athleteData.license_no ?? ''}`)
          .order('updated_at', { ascending: false })
          .limit(30);
        setLiveResults((liveRes as unknown as LiveResult[]) || []);

        // Certificates: stage_certificates + competition certificates
        const [stageCertRes, compCertRes] = await Promise.all([
          supabase.from('stage_certificates').select('id, athlete_name:participant_name, title:stage_title, issued_at:created_at, formation_title:stage_title').or(`athlete_id.eq.${athleteData.id},athlete_name.eq.${athleteData.name}`).order('created_at', { ascending: false }),
          supabase.from('competition_certificate_delivery_log').select('id, athlete_name, certificate_type, competition_name, issued_at:queued_at').or(`athlete_id.eq.${athleteData.id},athlete_name.eq.${athleteData.name}`).order('queued_at', { ascending: false }),
        ]);

        const allCerts: Certificate[] = [
          ...((stageCertRes.data || []).map((c: Record<string, unknown>) => ({
            id: c.id as string,
            athlete_id: c.athlete_id as string | null,
            athlete_name: c.athlete_name as string | null,
            certificate_type: (c.certificate_type as string) || 'formation',
            title: (c.title as string) || 'Certificat de formation',
            issued_at: c.issued_at as string | null,
            issued_by: c.issued_by as string | null,
            formation_title: c.formation_title as string | null,
            download_url: c.download_url as string | null,
          }))),
          ...((compCertRes.data || []).map((c: Record<string, unknown>) => ({
            id: c.id as string,
            athlete_id: c.athlete_id as string | null,
            athlete_name: c.athlete_name as string | null,
            certificate_type: (c.certificate_type as string) || 'competition',
            title: `Certificat — ${c.competition_name as string || 'Compétition'}`,
            issued_at: c.issued_at as string | null,
            competition_name: c.competition_name as string | null,
            download_url: c.download_url as string | null,
          }))),
        ].sort((a, b) => {
          if (!a.issued_at) return 1;
          if (!b.issued_at) return -1;
          return new Date(b.issued_at).getTime() - new Date(a.issued_at).getTime();
        });
        setCertificates(allCerts);
      } else {
        setPublishedGradeResults([]);
        setPublishedGradeResultsError(false);
        setExamResults([]);
      }

      // Formations — fetch from tkd_events (type formation) or formations table
      const { data: formationsData } = await supabase
        .from('tkd_events')
        .select('id, title, event_type, event_status, event_level, date_start, date_end, venue, city, description, organizer_name:organizer')
        .eq('event_type', 'Formation')
        .order('date_start', { ascending: false })
        .limit(30);

      if (formationsData && formationsData.length > 0) {
        setFormations(formationsData.map((f) => ({
          id: f.id,
          title: f.title,
          type: 'Formation',
          discipline: 'Toutes',
          level: f.event_level || 'National',
          status: f.event_status || 'planifiée',
          start_date: f.date_start,
          end_date: f.date_end || f.date_start,
          location: [f.venue, f.city].filter(Boolean).join(', ') || '—',
          organizer: f.organizer_name || 'Fédération',
          max_attendees: 0,
          description: f.description || '',
          instructor: '—',
        })));
      } else {
        // Fallback: try formations table if it exists
        const { data: formData } = await supabase
          .from('formations')
          .select('*')
          .order('start_date', { ascending: false })
          .limit(30);
        setFormations((formData as Formation[]) || []);
      }
    } catch {
      // silent
    } finally {
      setLoading(false);
    }
  }, [user?.id, profile, supabase]);

  useEffect(() => { if (isAuthorized) fetchData(); }, [isAuthorized, fetchData]);

  // ─── Derived ─────────────────────────────────────────────────────────────────

  const currentBeltIdx = athlete?.belt ? BELT_ORDER.indexOf(athlete.belt.toLowerCase()) : -1;
  const nextBelt = currentBeltIdx >= 0 && currentBeltIdx < BELT_ORDER.length - 1 ? BELT_ORDER[currentBeltIdx + 1] : null;
  const beltProgress = currentBeltIdx >= 0 ? Math.round(((currentBeltIdx + 1) / BELT_ORDER.length) * 100) : 0;

  const approvedRegs = registrations.filter(r => r.registration_status === 'approved');
  const pendingRegs  = registrations.filter(r => r.registration_status === 'pending');
  const medals       = competitionEntries.filter(c => c.rank_position && c.rank_position <= 3).length;
  const passedExams  = examResults.filter(e => e.exam_decision === 'reçu').length
    + publishedGradeResults.filter((result) => result.decision === 'reçu').length;

  // ─── Guard ──────────────────────────────────────────────────────────────────

  if (guardLoading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-primary-500" />
      </div>
    );
  }
  if (!isAuthorized) return null;

  // ─── Render ───────────────────────────────────────────────────────────────────

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <RoleGettingStarted />

      {/* Hero Banner */}
      <div className="gradient-navy relative overflow-hidden">
        <div className="absolute inset-0 opacity-10 pointer-events-none">
          <div className="absolute top-0 left-1/4 w-96 h-96 bg-primary-500 rounded-full blur-3xl" />
          <div className="absolute bottom-0 right-1/4 w-80 h-80 bg-secondary-600 rounded-full blur-3xl" />
        </div>
        <div className="relative max-w-screen-2xl mx-auto px-4 lg:px-8 xl:px-10 2xl:px-16 py-10 lg:py-12">
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
            <div className="flex items-center gap-5">
              <div className="w-16 h-16 rounded-2xl gradient-orange flex items-center justify-center shrink-0 card-shadow-md">
                <User size={28} className="text-white" />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2 mb-1">
                  <span className="px-2.5 py-0.5 rounded-full bg-primary-500/20 text-primary-300 text-xs font-600 border border-primary-500/30">
                    Tableau de Bord Athlète
                  </span>
                  {athlete?.belt && (
                    <span className={`px-2.5 py-0.5 rounded-full text-xs font-600 border ${getBeltStyle(athlete.belt).bg} ${getBeltStyle(athlete.belt).text} ${getBeltStyle(athlete.belt).border}`}>
                      Ceinture {getBeltLabel(athlete.belt)}
                    </span>
                  )}
                </div>
                <h1 className="text-2xl lg:text-3xl font-800 text-white leading-tight">
                  {loading ? 'Chargement...' : athlete?.name || profile?.fullName || 'Mon Tableau de Bord'}
                </h1>
                {athlete && (
                  <p className="mt-1 text-navy-300 text-sm flex flex-wrap gap-3">
                    {athlete.license_no && <span className="flex items-center gap-1"><Hash size={12} />{athlete.license_no}</span>}
                    {athlete.club && <span className="flex items-center gap-1"><Building2 size={12} />{athlete.club}</span>}
                    {athlete.ligue && <span>{athlete.ligue}</span>}
                  </p>
                )}
              </div>
            </div>
            {athlete && !loading && (
              <div className="flex flex-wrap gap-3">
                {[
                  { label: 'Inscriptions',  value: registrations.length },
                  { label: 'Compétitions',  value: competitionEntries.length },
                  { label: 'Médailles',     value: medals },
                  { label: 'Examens réussis', value: passedExams },
                  { label: 'Certificats',   value: certificates.length },
                ].map((stat) => (
                  <div key={stat.label} className="px-4 py-3 rounded-xl bg-white/10 border border-white/20 text-center min-w-[72px]">
                    <p className="text-xl font-800 text-white">{stat.value}</p>
                    <p className="text-xs text-navy-300 mt-0.5">{stat.label}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Tab Navigation */}
      <div className="bg-white border-b border-navy-100 sticky top-16 z-40">
        <div className="max-w-screen-2xl mx-auto px-4 lg:px-8 xl:px-10 2xl:px-16">
          <div className="flex gap-0.5 overflow-x-auto scrollbar-none">
            {TABS.map((tab) => (
              <button
                key={tab.key}
                onClick={() => setActiveTab(tab.key)}
                className={`flex items-center gap-1.5 sm:gap-2 px-4 sm:px-5 py-3.5 text-xs sm:text-sm font-600 border-b-2 transition-all duration-150 whitespace-nowrap min-h-[52px] shrink-0 ${
                  activeTab === tab.key
                    ? 'border-primary-500 text-primary-600' :'border-transparent text-navy-500 hover:text-navy-700 hover:border-navy-200'
                }`}
              >
                {tab.icon}
                <span>{tab.label}</span>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Content */}
      <div className="max-w-screen-2xl mx-auto px-4 lg:px-8 xl:px-10 2xl:px-16 py-6 sm:py-8 space-y-6">
        {loading ? (
          <div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-6">
            {[...Array(6)].map((_, i) => (
              <div key={i} className="bg-white rounded-xl border border-navy-100 card-shadow p-5 animate-pulse">
                <div className="h-4 bg-navy-100 rounded w-1/3 mb-4" />
                <div className="space-y-3">
                  <div className="h-3 bg-navy-50 rounded w-full" />
                  <div className="h-3 bg-navy-50 rounded w-4/5" />
                </div>
              </div>
            ))}
          </div>
        ) : (
          <>
            {/* ══════════════════════════════════════════════════════════════════
                TAB: COMPÉTITIONS (Inscriptions + Résultats Live)
            ══════════════════════════════════════════════════════════════════ */}
            {activeTab === 'competitions' && (
              <div className="space-y-6">
                {/* Summary KPIs */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4">
                  {[
                    { label: 'Inscriptions totales', value: registrations.length,  icon: <Swords size={18} />,    color: 'text-primary-600 bg-primary-50' },
                    { label: 'Approuvées',            value: approvedRegs.length,   icon: <CheckCircle size={18} />, color: 'text-green-600 bg-green-50' },
                    { label: 'En attente',            value: pendingRegs.length,    icon: <Clock size={18} />,     color: 'text-amber-600 bg-amber-50' },
                    { label: 'Résultats live',        value: liveResults.length,    icon: <Activity size={18} />,  color: 'text-secondary-600 bg-secondary-50' },
                  ].map((kpi) => (
                    <div key={kpi.label} className="bg-white rounded-xl border border-navy-100 card-shadow p-4 sm:p-5">
                      <div className={`w-9 h-9 rounded-lg flex items-center justify-center mb-3 ${kpi.color}`}>{kpi.icon}</div>
                      <p className="text-2xl font-800 text-navy-900">{kpi.value}</p>
                      <p className="text-xs text-navy-400 mt-0.5 leading-snug">{kpi.label}</p>
                    </div>
                  ))}
                </div>

                {/* Registered Competitions */}
                <div className="bg-white rounded-xl border border-navy-100 card-shadow overflow-hidden">
                  <div className="p-5 border-b border-navy-50 flex items-center justify-between">
                    <div>
                      <h2 className="text-base font-700 text-navy-800 flex items-center gap-2">
                        <Swords size={16} className="text-primary-500" /> Inscriptions aux Compétitions
                      </h2>
                      <p className="text-xs text-navy-400 mt-0.5">{registrations.length} inscription(s) enregistrée(s)</p>
                    </div>
                  </div>
                  {registrations.length === 0 ? (
                    <div className="p-10 text-center">
                      <Swords size={36} className="text-navy-200 mx-auto mb-3" />
                      <p className="text-sm text-navy-400">Aucune inscription trouvée</p>
                      <a href="/athlete-competition-registration-form" className="inline-block mt-3 text-xs font-700 text-primary-600 hover:underline">→ S'inscrire à une compétition</a>
                    </div>
                  ) : (
                    <div className="divide-y divide-navy-50">
                      {registrations.map((reg) => (
                        <div key={reg.id} className="p-4 hover:bg-navy-50/30 transition-colors">
                          <div className="flex items-start justify-between gap-3">
                            <div className="flex-1 min-w-0">
                              <p className="text-sm font-700 text-navy-800 truncate">
                                {reg.competitions?.name ?? `Compétition #${reg.competition_id.slice(0, 8)}`}
                              </p>
                              <div className="flex flex-wrap gap-3 text-xs text-navy-500 mt-1.5">
                                {reg.competitions?.date_start && (
                                  <span className="flex items-center gap-1"><Calendar size={11} />{fmtDate(reg.competitions.date_start)}</span>
                                )}
                                {(reg.competitions?.city || reg.competitions?.location) && (
                                  <span className="flex items-center gap-1"><MapPin size={11} />{reg.competitions?.city ?? reg.competitions?.location}</span>
                                )}
                                {reg.weight_category && <span className="flex items-center gap-1"><Scale size={11} />{reg.weight_category}</span>}
                                {reg.age_category && <span>{reg.age_category}</span>}
                              </div>
                              <p className="text-xs text-navy-400 mt-1">Inscrit le {fmtDate(reg.created_at)}</p>
                            </div>
                            <div className="flex flex-col items-end gap-1.5 shrink-0">
                              <span className={`px-2.5 py-1 rounded-full text-xs font-700 border ${regStatusBadge(reg.registration_status)}`}>
                                {regStatusLabel(reg.registration_status)}
                              </span>
                              <span className={`px-2.5 py-1 rounded-full text-xs font-600 ${payStatusBadge(reg.payment_status)}`}>
                                {reg.payment_status === 'payé' ? 'Payé' : reg.payment_status === 'exonéré' ? 'Exonéré' : 'Paiement en attente'}
                              </span>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Live Results */}
                <div className="bg-white rounded-xl border border-navy-100 card-shadow overflow-hidden">
                  <div className="p-5 border-b border-navy-50 flex items-center justify-between">
                    <div>
                      <h2 className="text-base font-700 text-navy-800 flex items-center gap-2">
                        <Activity size={16} className="text-secondary-500" /> Résultats Live & Publiés
                      </h2>
                      <p className="text-xs text-navy-400 mt-0.5">{liveResults.length} résultat(s) disponible(s)</p>
                    </div>
                    <span className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-secondary-50 text-secondary-700 text-xs font-600 border border-secondary-200">
                      <span className="w-1.5 h-1.5 rounded-full bg-secondary-500 animate-pulse" /> Live
                    </span>
                  </div>
                  {liveResults.length === 0 ? (
                    <div className="p-10 text-center">
                      <Activity size={36} className="text-navy-200 mx-auto mb-3" />
                      <p className="text-sm text-navy-400">Aucun résultat live disponible</p>
                    </div>
                  ) : (
                    <div className="divide-y divide-navy-50">
                      {liveResults.map((result) => {
                        const rank = result.rank_position;
                        const medal = rank === 1 ? '🥇' : rank === 2 ? '🥈' : rank === 3 ? '🥉' : null;
                        return (
                          <div key={result.id} className="p-4 hover:bg-navy-50/30 transition-colors">
                            <div className="flex items-center gap-3">
                              <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 text-lg ${rank && rank <= 3 ? 'bg-amber-50 border border-amber-200' : 'bg-navy-50 border border-navy-200'}`}>
                                {medal ?? (rank ? `#${rank}` : '—')}
                              </div>
                              <div className="flex-1 min-w-0">
                                <p className="text-sm font-700 text-navy-800">
                                  {result.competition?.name || `Compétition #${result.competition_id?.slice(0, 8) ?? '?'}`}
                                </p>
                                <div className="flex flex-wrap gap-2 mt-1 text-xs text-navy-500">
                                  {result.category && <span className="px-2 py-0.5 rounded-md bg-navy-50 border border-navy-200">{result.category}</span>}
                                  {result.discipline && <span className="px-2 py-0.5 rounded-md bg-primary-50 text-primary-700 border border-primary-200">{result.discipline}</span>}
                                  {result.result_label && <span className="font-600 text-navy-700">{result.result_label}</span>}
                                </div>
                              </div>
                              <div className="text-right shrink-0">
                                {result.score !== null && (
                                  <p className="text-lg font-800 text-navy-800">{result.score}</p>
                                )}
                                <p className="text-xs text-navy-400">{fmtDate(result.published_at)}</p>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Competition History */}
                <div className="bg-white rounded-xl border border-navy-100 card-shadow overflow-hidden">
                  <div className="p-5 border-b border-navy-50 flex items-center justify-between">
                    <div>
                      <h2 className="text-base font-700 text-navy-800 flex items-center gap-2">
                        <Trophy size={16} className="text-amber-500" /> Historique des Participations
                      </h2>
                      <p className="text-xs text-navy-400 mt-0.5">{competitionEntries.length} participation(s)</p>
                    </div>
                  </div>
                  {competitionEntries.length === 0 ? (
                    <div className="p-10 text-center">
                      <Trophy size={36} className="text-navy-200 mx-auto mb-3" />
                      <p className="text-sm text-navy-400">Aucune participation enregistrée</p>
                    </div>
                  ) : (
                    <div className="divide-y divide-navy-50">
                      {competitionEntries.map((entry) => {
                        const rank = entry.rank_position;
                        const medal = rank === 1 ? '🥇' : rank === 2 ? '🥈' : rank === 3 ? '🥉' : null;
                        const isExpanded = expandedComp.has(entry.id);
                        return (
                          <div key={entry.id}>
                            <button
                              onClick={() => setExpandedComp(prev => {
                                const next = new Set(prev);
                                if (next.has(entry.id)) next.delete(entry.id); else next.add(entry.id);
                                return next;
                              })}
                              className="w-full flex items-center gap-3 p-4 hover:bg-navy-50/30 transition-colors text-left"
                            >
                              <div className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 text-base ${rank && rank <= 3 ? 'bg-amber-50' : 'bg-navy-50'}`}>
                                {medal ?? <Trophy size={15} className="text-navy-400" />}
                              </div>
                              <div className="flex-1 min-w-0">
                                <p className="text-sm font-700 text-navy-800">{entry.competition_name}</p>
                                <div className="flex items-center gap-2 mt-0.5 flex-wrap text-xs text-navy-500">
                                  <span>{entry.category}</span>
                                  {entry.location && <><span className="text-navy-200">·</span><span className="flex items-center gap-1"><MapPin size={10} />{entry.location}</span></>}
                                  <span className="px-1.5 py-0.5 rounded bg-navy-100 text-navy-600">{entry.competition_type}</span>
                                </div>
                              </div>
                              <div className="text-right shrink-0 flex items-center gap-2">
                                <div>
                                  <p className={`text-sm font-700 ${rank === 1 ? 'text-amber-600' : rank === 2 ? 'text-slate-500' : rank === 3 ? 'text-orange-600' : 'text-navy-600'}`}>{entry.result}</p>
                                  <p className="text-xs text-navy-400 font-mono">{entry.competition_date}</p>
                                </div>
                                {isExpanded ? <ChevronDown size={15} className="text-navy-400" /> : <ChevronRight size={15} className="text-navy-400" />}
                              </div>
                            </button>
                            {isExpanded && (
                              <div className="px-4 pb-4 bg-navy-50/20 border-t border-navy-50">
                                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 pt-3">
                                  <div><p className="text-xs text-navy-400">Compétition</p><p className="text-sm font-600 text-navy-700">{entry.competition_name}</p></div>
                                  <div><p className="text-xs text-navy-400">Type</p><p className="text-sm font-600 text-navy-700">{entry.competition_type}</p></div>
                                  <div><p className="text-xs text-navy-400">Catégorie</p><p className="text-sm font-600 text-navy-700">{entry.category}</p></div>
                                  <div><p className="text-xs text-navy-400">Résultat</p><p className="text-sm font-600 text-navy-700">{entry.result}</p></div>
                                  {rank && <div><p className="text-xs text-navy-400">Classement</p><p className="text-sm font-600 text-navy-700">#{rank}</p></div>}
                                  {entry.location && <div><p className="text-xs text-navy-400">Lieu</p><p className="text-sm font-600 text-navy-700">{entry.location}</p></div>}
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* ══════════════════════════════════════════════════════════════════
                TAB: FORMATIONS
            ══════════════════════════════════════════════════════════════════ */}
            {activeTab === 'formations' && (
              <div className="space-y-6">
                {/* Summary */}
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 sm:gap-4">
                  {[
                    { label: 'Formations disponibles', value: formations.length,                                                                icon: <BookOpen size={18} />, color: 'text-primary-600 bg-primary-50' },
                    { label: 'En cours',               value: formations.filter(f => f.status === 'en cours').length,                          icon: <RefreshCw size={18} />, color: 'text-emerald-600 bg-emerald-50' },
                    { label: 'Planifiées',             value: formations.filter(f => f.status === 'planifiée' || f.status === 'publié').length, icon: <Calendar size={18} />, color: 'text-blue-600 bg-blue-50' },
                  ].map((kpi) => (
                    <div key={kpi.label} className="bg-white rounded-xl border border-navy-100 card-shadow p-4 sm:p-5">
                      <div className={`w-9 h-9 rounded-lg flex items-center justify-center mb-3 ${kpi.color}`}>{kpi.icon}</div>
                      <p className="text-2xl font-800 text-navy-900">{kpi.value}</p>
                      <p className="text-xs text-navy-400 mt-0.5 leading-snug">{kpi.label}</p>
                    </div>
                  ))}
                </div>

                {formations.length === 0 ? (
                  <EmptyState
                    icon={<BookOpen className="w-10 h-10 text-slate-300" />}
                    message="Aucune formation disponible"
                    sub="Les formations publiées apparaîtront ici."
                  />
                ) : (
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    {formations.map((formation) => {
                      const statusCfg = FORMATION_STATUS_CONFIG[formation.status] || FORMATION_STATUS_CONFIG['planifiée'];
                      const typeCfg = FORMATION_TYPE_COLORS[formation.type] || 'bg-navy-100 text-navy-700';
                      return (
                        <div key={formation.id} className="bg-white rounded-xl border border-navy-100 card-shadow p-5 hover:shadow-md transition-shadow">
                          <div className="flex items-start justify-between gap-3 mb-3">
                            <div className="flex-1 min-w-0">
                              <div className="flex flex-wrap gap-1.5 mb-2">
                                <span className={`text-xs px-2 py-0.5 rounded-full font-600 ${typeCfg}`}>{formation.type}</span>
                                <span className={`text-xs px-2 py-0.5 rounded-full border font-600 flex items-center gap-1 ${statusCfg.bg} ${statusCfg.color}`}>
                                  {statusCfg.icon}{statusCfg.label}
                                </span>
                              </div>
                              <h3 className="text-sm font-700 text-navy-800 leading-snug">{formation.title}</h3>
                            </div>
                          </div>
                          <div className="space-y-1.5 text-xs text-navy-500">
                            <div className="flex items-center gap-2">
                              <Calendar size={12} className="text-primary-400 shrink-0" />
                              <span>{fmtDate(formation.start_date)}{formation.end_date && formation.end_date !== formation.start_date ? ` → ${fmtDate(formation.end_date)}` : ''}</span>
                            </div>
                            {formation.location && formation.location !== '—' && (
                              <div className="flex items-center gap-2">
                                <MapPin size={12} className="text-primary-400 shrink-0" />
                                <span>{formation.location}</span>
                              </div>
                            )}
                            {formation.organizer && (
                              <div className="flex items-center gap-2">
                                <Building2 size={12} className="text-primary-400 shrink-0" />
                                <span>{formation.organizer}</span>
                              </div>
                            )}
                            {formation.instructor && formation.instructor !== '—' && (
                              <div className="flex items-center gap-2">
                                <GraduationCap size={12} className="text-primary-400 shrink-0" />
                                <span>{formation.instructor}</span>
                              </div>
                            )}
                          </div>
                          {formation.description && (
                            <p className="mt-3 text-xs text-navy-500 leading-relaxed line-clamp-2">{formation.description}</p>
                          )}
                          {formation.certification_level && (
                            <div className="mt-3 flex items-center gap-2 p-2.5 bg-amber-50 rounded-lg border border-amber-200">
                              <Award size={13} className="text-amber-600 shrink-0" />
                              <p className="text-xs text-amber-700 font-600">{formation.certification_level}</p>
                            </div>
                          )}
                          <div className="mt-3 pt-3 border-t border-navy-50 flex items-center justify-between">
                            <span className="text-xs text-navy-400">{formation.level}</span>
                            <a href="/formations" className="flex items-center gap-1 text-xs font-600 text-primary-600 hover:text-primary-700 transition-colors">
                              Voir détails <ExternalLink size={11} />
                            </a>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                <div className="bg-blue-50 border border-blue-200 rounded-xl p-4 flex items-start gap-3">
                  <BookOpen className="w-5 h-5 text-blue-600 flex-shrink-0 mt-0.5" />
                  <div>
                    <p className="text-sm text-blue-700 font-600">Accéder à toutes les formations</p>
                    <p className="text-xs text-blue-600 mt-0.5">Consultez le catalogue complet des formations, stages et certifications disponibles.</p>
                    <a href="/formations" className="inline-block mt-2 text-xs font-700 text-blue-600 hover:text-blue-800 underline underline-offset-2">→ Voir le catalogue formations</a>
                  </div>
                </div>
              </div>
            )}

            {/* ══════════════════════════════════════════════════════════════════
                TAB: HISTORIQUE DES GRADES
            ══════════════════════════════════════════════════════════════════ */}
            {activeTab === 'grades' && (
              <div className="space-y-6">
                {/* Current Belt Card */}
                {athlete?.belt && (
                  <div className={`rounded-2xl border p-6 card-shadow-sm ${getBeltStyle(athlete.belt).bg} ${getBeltStyle(athlete.belt).border}`}>
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="text-xs font-600 text-navy-500 uppercase tracking-wide mb-1">Ceinture actuelle</p>
                        <p className={`text-3xl font-800 ${getBeltStyle(athlete.belt).text}`}>{getBeltLabel(athlete.belt)}</p>
                        {nextBelt && <p className="text-sm text-navy-500 mt-1">Prochaine étape : <span className="font-600">{getBeltLabel(nextBelt)}</span></p>}
                      </div>
                      <div className={`w-16 h-16 rounded-2xl flex items-center justify-center ${getBeltStyle(athlete.belt).dot} opacity-30`}>
                        <Shield size={32} className="text-white" />
                      </div>
                    </div>
                    <div className="mt-4">
                      <div className="flex justify-between text-xs text-navy-500 mb-1"><span>Progression globale</span><span>{beltProgress}%</span></div>
                      <div className="h-2 bg-white/50 rounded-full overflow-hidden">
                        <div className={`h-full rounded-full ${getBeltStyle(athlete.belt).bar} transition-all`} style={{ width: `${beltProgress}%` }} />
                      </div>
                    </div>
                  </div>
                )}

                {/* Belt Progression Visual */}
                <div className="bg-white rounded-xl border border-navy-100 card-shadow p-5">
                  <h2 className="text-base font-700 text-navy-800 mb-4">Parcours de Ceintures</h2>
                  <div className="flex items-center gap-1 overflow-x-auto pb-2">
                    {BELT_ORDER.map((belt, idx) => {
                      const achieved = idx <= currentBeltIdx;
                      const isCurrent = idx === currentBeltIdx;
                      const style = getBeltStyle(belt);
                      return (
                        <React.Fragment key={belt}>
                          <div className="flex flex-col items-center gap-1 shrink-0">
                            <div className={`w-8 h-8 rounded-full border-2 flex items-center justify-center transition-all ${isCurrent ? `${style.dot} border-primary-400 ring-2 ring-primary-200` : achieved ? `${style.dot} border-transparent` : 'bg-navy-50 border-navy-200'}`}>
                              {achieved && <CheckCircle size={14} className="text-white" />}
                            </div>
                            <span className={`text-[9px] font-600 hidden lg:block ${achieved ? 'text-navy-700' : 'text-navy-300'}`}>{getBeltLabel(belt)}</span>
                          </div>
                          {idx < BELT_ORDER.length - 1 && (
                            <div className={`flex-1 h-0.5 min-w-[8px] ${idx < currentBeltIdx ? 'bg-primary-400' : 'bg-navy-100'}`} />
                          )}
                        </React.Fragment>
                      );
                    })}
                  </div>
                  <p className="text-xs text-navy-500 mt-3">{beltProgress}% du parcours accompli · {BELT_ORDER.length - currentBeltIdx - 1} grade(s) restant(s)</p>
                </div>

                {/* Belt History Timeline */}
                <div className="bg-white rounded-xl border border-navy-100 card-shadow overflow-hidden">
                  <div className="p-5 border-b border-navy-50 flex items-center justify-between">
                    <div>
                      <h2 className="text-base font-700 text-navy-800">Historique des Passages de Grade</h2>
                      <p className="text-xs text-navy-400 mt-0.5">{beltHistory.length} passage(s) enregistré(s)</p>
                    </div>
                    <Shield size={18} className="text-primary-400" />
                  </div>
                  {beltHistory.length === 0 ? (
                    <EmptyState icon={<Award className="w-10 h-10 text-slate-300" />} message="Aucun historique de grade disponible" />
                  ) : (
                    <div className="p-5">
                      <div className="relative">
                        <div className="absolute left-5 top-0 bottom-0 w-0.5 bg-navy-100" />
                        <div className="space-y-4">
                          {[...beltHistory].reverse().map((h, i) => (
                            <div key={h.id} className="relative flex gap-4 pl-12">
                              <div className={`absolute left-3.5 w-3 h-3 rounded-full border-2 border-white ${i === 0 ? getBeltStyle(h.belt).dot : 'bg-slate-300'}`} style={{ top: '14px' }} />
                              <div className="bg-white rounded-xl border border-navy-100 card-shadow p-4 flex-1">
                                <div className="flex items-center justify-between">
                                  <span className={`px-2.5 py-1 rounded-full text-xs font-700 capitalize ${getBeltStyle(h.belt).bg} ${getBeltStyle(h.belt).text} border ${getBeltStyle(h.belt).border}`}>
                                    {getBeltLabel(h.belt)}
                                  </span>
                                  <span className="text-xs text-navy-400">{fmtDate(h.exam_date)}</span>
                                </div>
                                {h.certified_by && (
                                  <p className="text-sm text-navy-500 mt-2 flex items-center gap-1">
                                    <BadgeCheck className="w-3.5 h-3.5 text-green-500" />Certifié par: {h.certified_by}
                                  </p>
                                )}
                                {h.notes && <p className="text-xs text-navy-400 mt-1 italic">{h.notes}</p>}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {/* Exam Results */}
                <div className="bg-white rounded-xl border border-navy-100 card-shadow overflow-hidden">
                  <div className="p-5 border-b border-navy-50 flex items-center justify-between">
                    <div>
                      <h2 className="text-base font-700 text-navy-800">Résultats officiels publiés</h2>
                      <p className="text-xs text-navy-400 mt-0.5">{publishedGradeResults.length} résultat(s)</p>
                    </div>
                    <Shield size={18} className="text-primary-400" />
                  </div>
                  {publishedGradeResultsError ? (
                    <div className="p-6 text-sm text-red-700" role="alert" data-testid="status-grade-results-error">
                      Impossible de charger vos résultats officiels pour le moment.
                    </div>
                  ) : publishedGradeResults.length === 0 ? (
                    <EmptyState
                      icon={<Award className="w-10 h-10 text-slate-300" />}
                      message="Aucun résultat officiel publié"
                      sub="Vos décisions apparaîtront ici après leur publication."
                    />
                  ) : (
                    <div className="divide-y divide-navy-50">
                      {publishedGradeResults.map((result) => {
                        const ds = getDecisionStyle(result.decision);
                        return (
                          <div key={result.id} className="p-4" data-testid={`card-published-grade-result-${result.id}`}>
                            <div className="flex flex-wrap items-start justify-between gap-3">
                              <div className="min-w-0">
                                <p className="font-700 text-navy-900 text-sm">{result.session_title}</p>
                                <div className="flex flex-wrap gap-x-4 gap-y-1 mt-1 text-xs text-navy-500">
                                  <span className="flex items-center gap-1">
                                    <Calendar size={11} /> Session : {fmtDate(result.exam_date)}
                                  </span>
                                  <span>
                                    Ceinture visée : <span className="font-600">{getBeltLabel(result.target_belt_id)}</span>
                                  </span>
                                  {result.published_at && <span>Publié le {fmtDate(result.published_at)}</span>}
                                </div>
                              </div>
                              <span className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-700 border shrink-0 ${ds.bg} ${ds.text} ${ds.border}`}>
                                {ds.icon}{result.decision.charAt(0).toUpperCase() + result.decision.slice(1)}
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Legacy exam results remain separate; unpublished entries are excluded. */}
                <div className="bg-white rounded-xl border border-navy-100 card-shadow overflow-hidden">
                  <div className="p-5 border-b border-navy-50 flex items-center justify-between">
                    <div>
                      <h2 className="text-base font-700 text-navy-800">Résultats d'Examens</h2>
                      <p className="text-xs text-navy-400 mt-0.5">{examResults.length} examen(s)</p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {[
                        { label: 'Reçus',    count: examResults.filter(e => e.exam_decision === 'reçu').length,    color: 'bg-green-100 text-green-700 border-green-200' },
                        { label: 'Ajournés', count: examResults.filter(e => e.exam_decision === 'ajourné').length, color: 'bg-amber-100 text-amber-700 border-amber-200' },
                      ].map((s) => (
                        <span key={s.label} className={`px-2.5 py-1 rounded-lg text-xs font-700 border ${s.color}`}>{s.label}: {s.count}</span>
                      ))}
                    </div>
                  </div>
                  {examResults.length === 0 ? (
                    <EmptyState icon={<BookOpen className="w-10 h-10 text-slate-300" />} message="Aucun examen enregistré" sub="Vos résultats d'examens apparaîtront ici une fois publiés." />
                  ) : (
                    <div className="divide-y divide-navy-50">
                      {examResults.map((exam) => {
                        const ds = getDecisionStyle(exam.exam_decision);
                        return (
                          <div key={exam.id} className={`p-4 hover:bg-navy-50/30 transition-colors ${!exam.result_published ? 'opacity-80' : ''}`}>
                            <div className="flex items-start justify-between gap-3">
                              <div className="flex-1 min-w-0">
                                <p className="font-700 text-navy-900 text-sm">{exam.session?.title ?? 'Examen de passage'}</p>
                                <div className="flex flex-wrap gap-3 mt-1 text-xs text-navy-500">
                                  <span>{fmtDate(exam.session?.exam_date)}</span>
                                  {exam.session?.location && <span className="flex items-center gap-1"><MapPin size={11} />{exam.session.location}</span>}
                                  <span>Grade actuel: <span className="font-600">{getBeltLabel(exam.current_belt)}</span></span>
                                  {exam.session?.target_belt_id && <span>Cible: <span className="font-600">{getBeltLabel(exam.session.target_belt_id)}</span></span>}
                                </div>
                              </div>
                              {exam.result_published && exam.exam_decision ? (
                                <span className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-700 border shrink-0 ${ds.bg} ${ds.text} ${ds.border}`}>
                                  {ds.icon}{exam.exam_decision.charAt(0).toUpperCase() + exam.exam_decision.slice(1)}
                                </span>
                              ) : (
                                <span className="flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-600 bg-slate-50 text-slate-500 border border-slate-200 shrink-0">
                                  <Clock size={12} /> En attente
                                </span>
                              )}
                            </div>
                            {exam.result_published && (exam.exam_score !== null || exam.exam_grade) && (
                              <div className="mt-3 pt-3 border-t border-navy-50 flex items-center gap-6">
                                {exam.exam_score !== null && (
                                  <div>
                                    <p className="text-2xl font-800 text-navy-900">{exam.exam_score}<span className="text-sm font-500 text-navy-400">/20</span></p>
                                    <p className="text-xs text-navy-500">Score</p>
                                  </div>
                                )}
                                {exam.exam_grade && <div><p className="text-lg font-700 text-navy-800">{exam.exam_grade}</p><p className="text-xs text-navy-500">Mention</p></div>}
                                {exam.belt_promoted && (
                                  <div className="ml-auto flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-green-100 text-green-700 border border-green-200 text-sm font-700">
                                    <Star size={14} /> Ceinture promue !
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* ══════════════════════════════════════════════════════════════════
                TAB: CERTIFICATS
            ══════════════════════════════════════════════════════════════════ */}
            {activeTab === 'certificates' && (
              <div className="space-y-6">
                {/* Summary */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4">
                  {[
                    { label: 'Total certificats',  value: certificates.length,                                                  icon: <Award size={18} />,         color: 'text-primary-600 bg-primary-50' },
                    { label: 'Compétition',         value: certificates.filter(c => c.certificate_type === 'competition').length, icon: <Trophy size={18} />,        color: 'text-amber-600 bg-amber-50' },
                    { label: 'Formation',           value: certificates.filter(c => c.certificate_type === 'formation').length,  icon: <GraduationCap size={18} />,  color: 'text-green-600 bg-green-50' },
                    { label: 'Grade',               value: certificates.filter(c => c.certificate_type === 'grade').length,      icon: <Shield size={18} />,        color: 'text-blue-600 bg-blue-50' },
                  ].map((kpi) => (
                    <div key={kpi.label} className="bg-white rounded-xl border border-navy-100 card-shadow p-4 sm:p-5">
                      <div className={`w-9 h-9 rounded-lg flex items-center justify-center mb-3 ${kpi.color}`}>{kpi.icon}</div>
                      <p className="text-2xl font-800 text-navy-900">{kpi.value}</p>
                      <p className="text-xs text-navy-400 mt-0.5 leading-snug">{kpi.label}</p>
                    </div>
                  ))}
                </div>

                {certificates.length === 0 ? (
                  <EmptyState
                    icon={<Award className="w-10 h-10 text-slate-300" />}
                    message="Aucun certificat disponible"
                    sub="Vos certificats de compétition, formation et grade apparaîtront ici."
                  />
                ) : (
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    {certificates.map((cert) => {
                      const typeCfg = CERT_TYPE_COLORS[cert.certificate_type] || CERT_TYPE_COLORS['default'];
                      return (
                        <div key={cert.id} className={`bg-white rounded-xl border card-shadow p-5 hover:shadow-md transition-shadow ${typeCfg.bg}`}>
                          <div className="flex items-start gap-3">
                            <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 bg-white border ${typeCfg.bg}`}>
                              {typeCfg.icon}
                            </div>
                            <div className="flex-1 min-w-0">
                              <div className="flex items-start justify-between gap-2">
                                <div className="flex-1 min-w-0">
                                  <p className="text-sm font-700 text-navy-800 leading-snug">{cert.title}</p>
                                  <div className="flex flex-wrap gap-2 mt-1.5 text-xs text-navy-500">
                                    <span className={`px-2 py-0.5 rounded-md font-600 capitalize ${typeCfg.bg} ${typeCfg.text}`}>
                                      {cert.certificate_type}
                                    </span>
                                    {cert.issued_at && <span className="flex items-center gap-1"><Calendar size={10} />{fmtDate(cert.issued_at)}</span>}
                                  </div>
                                  {cert.competition_name && (
                                    <p className="text-xs text-navy-500 mt-1 flex items-center gap-1"><Trophy size={10} />{cert.competition_name}</p>
                                  )}
                                  {cert.formation_title && cert.certificate_type === 'formation' && (
                                    <p className="text-xs text-navy-500 mt-1 flex items-center gap-1"><BookOpen size={10} />{cert.formation_title}</p>
                                  )}
                                  {cert.belt_level && (
                                    <p className="text-xs text-navy-500 mt-1 flex items-center gap-1"><Shield size={10} />{getBeltLabel(cert.belt_level)}</p>
                                  )}
                                  {cert.issued_by && (
                                    <p className="text-xs text-navy-400 mt-1 flex items-center gap-1"><BadgeCheck size={10} className="text-green-500" />Délivré par: {cert.issued_by}</p>
                                  )}
                                </div>
                                {cert.download_url && (
                                  <a
                                    href={cert.download_url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-navy-200 text-xs font-600 text-navy-700 hover:bg-navy-50 transition-colors shrink-0"
                                  >
                                    <Download size={12} /> Télécharger
                                  </a>
                                )}
                              </div>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                <div className="bg-blue-50 border border-blue-200 rounded-xl p-4 flex items-start gap-3">
                  <FileText className="w-5 h-5 text-blue-600 flex-shrink-0 mt-0.5" />
                  <div>
                    <p className="text-sm text-blue-700 font-600">Générer un certificat</p>
                    <p className="text-xs text-blue-600 mt-0.5">Pour générer ou demander un certificat officiel, contactez votre club ou la fédération.</p>
                    <a href="/certificate-generator" className="inline-block mt-2 text-xs font-700 text-blue-600 hover:text-blue-800 underline underline-offset-2">→ Générateur de certificats</a>
                  </div>
                </div>
              </div>
            )}
          </>
        )}
      </div>

      <footer className="mt-8 border-t border-navy-100 bg-white">
        <div className="max-w-screen-2xl mx-auto px-4 lg:px-8 xl:px-10 2xl:px-16 py-6 flex flex-col sm:flex-row items-center justify-between gap-3">
          <p className="text-xs text-navy-400">Tableau de Bord Athlète · Fédération Nationale de Taekwondo</p>
          <p className="text-xs text-navy-300">Données synchronisées en temps réel · {getStandardFooterText()}</p>
        </div>
      </footer>
    </div>
  );
}
