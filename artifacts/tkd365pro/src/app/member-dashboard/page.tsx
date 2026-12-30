'use client';
import DocumentExpiryNotice from '@/components/DocumentExpiryNotice';
import { getStandardFooterText } from '@/lib/footerBranding';
import React, { useEffect, useState, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { User, Trophy, Calendar, Award, Download, Shield, MapPin, Clock, CheckCircle, XCircle, AlertCircle, RefreshCw, Swords, Hash, Building2, Medal, FileText, Loader2, BadgeCheck, Target, Activity,  } from 'lucide-react';

// ─── Types ────────────────────────────────────────────────────────────────────

interface MemberProfile {
  id: string;
  full_name: string;
  email: string;
  tkd_code: string | null;
  role: string;
  club_id: string | null;
  club_name?: string | null;
  belt?: string | null;
  license_no?: string | null;
  license_status?: string | null;
  license_expiry_date?: string | null;
  avatar_url?: string | null;
  phone?: string | null;
  date_of_birth?: string | null;
  gender?: string | null;
  ligue_name?: string | null;
}

interface EventRegistration {
  id: string;
  event_id: string;
  status: string;
  created_at: string;
  tkd_events?: { title: string; event_date: string | null; location: string | null; event_type: string | null } | null;
}

interface KyorugiReg {
  id: string;
  competition_id: string;
  athlete_name: string;
  weight_category: string | null;
  age_category: string | null;
  belt_grade: string | null;
  registration_status: string;
  payment_status: string;
  created_at: string;
  competitions?: { name: string; date_start: string | null; location: string | null; city: string | null } | null;
}

interface TatamiAssignment {
  id: string;
  competition_id: string | null;
  discipline: string;
  tatami_number: number;
  athlete_name: string;
  category_name: string;
  time_slot_start: string | null;
  time_slot_end: string | null;
  slot_order: number;
  assignment_status: string | null;
  competitions?: { name: string; date_start: string | null } | null;
}

interface FederalRanking {
  id: string;
  athlete_name: string;
  athlete_club: string | null;
  total_points: number;
  kyorugi_points: number;
  poomsae_points: number;
  casse_points: number;
  gold_medals: number;
  silver_medals: number;
  bronze_medals: number;
  competitions_count: number;
  rank_position: number | null;
  last_updated: string | null;
}

interface CertificateLog {
  id: string;
  competition_id: string;
  athlete_name: string;
  category_name: string;
  event_type: string;
  medal: string | null;
  final_rank: number;
  email_status: string;
  sent_at: string | null;
  queued_at: string;
  competition_name?: string | null;
}

type TabKey = 'profile' | 'rankings' | 'registrations' | 'brackets' | 'schedule' | 'certificates';

// ─── Helpers ──────────────────────────────────────────────────────────────────

function fmtDate(d: string | null | undefined): string {
  if (!d) return '—';
  return new Date(d).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' });
}

function fmtDateTime(d: string | null | undefined): string {
  if (!d) return '—';
  return new Date(d).toLocaleString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

const REG_STATUS: Record<string, { label: string; bg: string; icon: React.ReactNode }> = {
  pending:    { label: 'En attente', bg: 'bg-amber-50 text-amber-700 border-amber-200',   icon: <Clock size={12} /> },
  approved:   { label: 'Approuvé',   bg: 'bg-emerald-50 text-emerald-700 border-emerald-200', icon: <CheckCircle size={12} /> },
  rejected:   { label: 'Rejeté',     bg: 'bg-red-50 text-red-700 border-red-200',         icon: <XCircle size={12} /> },
  waitlisted: { label: 'Liste att.', bg: 'bg-blue-50 text-blue-700 border-blue-200',      icon: <AlertCircle size={12} /> },
};

const MEDAL_CFG: Record<string, { icon: string; bg: string; text: string }> = {
  gold:   { icon: '🥇', bg: 'bg-yellow-50 border-yellow-200', text: 'text-yellow-700' },
  silver: { icon: '🥈', bg: 'bg-slate-50 border-slate-200',   text: 'text-slate-600' },
  bronze: { icon: '🥉', bg: 'bg-orange-50 border-orange-200', text: 'text-orange-700' },
};

const DISC_COLORS: Record<string, string> = {
  kyorugi: 'bg-primary-50 text-primary-700 border-primary-200',
  poomsae: 'bg-amber-50 text-amber-700 border-amber-200',
  casse:   'bg-purple-50 text-purple-700 border-purple-200',
};

const TABS: { key: TabKey; label: string; icon: React.ReactNode }[] = [
  { key: 'profile',       label: 'Mon Profil',      icon: <User size={15} /> },
  { key: 'rankings',      label: 'Classements',     icon: <Trophy size={15} /> },
  { key: 'registrations', label: 'Inscriptions',    icon: <FileText size={15} /> },
  { key: 'brackets',      label: 'Brackets',        icon: <Target size={15} /> },
  { key: 'schedule',      label: 'Programme',       icon: <Calendar size={15} /> },
  { key: 'certificates',  label: 'Certificats',     icon: <Award size={15} /> },
];

function generateCertHTML(cert: CertificateLog): string {
  const medal = cert.medal ? MEDAL_CFG[cert.medal] : null;
  const rankSuffix = cert.final_rank === 1 ? 'er' : 'ème';
  const dateStr = cert.sent_at
    ? new Date(cert.sent_at).toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' })
    : new Date(cert.queued_at).toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' });
  return `<!DOCTYPE html><html lang="fr"><head><meta charset="UTF-8"/><title>Certificat — ${cert.athlete_name}</title>
<style>body{margin:0;padding:0;background:#f8f7f4;font-family:'DM Sans',sans-serif;}
.page{width:794px;min-height:560px;margin:40px auto;background:#fff;border-radius:12px;overflow:hidden;box-shadow:0 4px 32px rgba(0,0,0,.12);}
.header{background:linear-gradient(135deg,#1e3a5f 0%,#2d5a8e 60%,#1e3a5f 100%);padding:36px 48px 28px;text-align:center;}
.header h1{color:#fff;font-size:22px;font-weight:700;margin:0 0 4px;letter-spacing:.04em;text-transform:uppercase;}
.header p{color:rgba(255,255,255,.75);font-size:13px;margin:0;}
.body{padding:40px 56px;text-align:center;}
.label{font-size:12px;color:#6b7280;text-transform:uppercase;letter-spacing:.08em;margin-bottom:6px;}
.name{font-size:32px;font-weight:700;color:#1e3a5f;margin:0 0 24px;}
.medal-row{display:flex;align-items:center;justify-content:center;gap:16px;margin:24px 0;}
.medal-icon{font-size:56px;line-height:1;}
.rank-box{background:#f0f4f8;border-radius:10px;padding:14px 28px;}
.rank-num{font-size:36px;font-weight:700;color:#1e3a5f;line-height:1;}
.rank-label{font-size:12px;color:#6b7280;margin-top:2px;}
.details{display:flex;justify-content:center;gap:32px;margin:24px 0;flex-wrap:wrap;}
.detail-item{text-align:center;}
.detail-val{font-size:15px;font-weight:600;color:#374151;}
.detail-key{font-size:11px;color:#9ca3af;text-transform:uppercase;letter-spacing:.06em;margin-top:2px;}
.footer{border-top:1px solid #e5e7eb;padding:20px 48px;display:grid;grid-template-columns:1fr auto 1fr;align-items:center;}
.footer-left{font-size:11px;color:#9ca3af;}
.footer-brand{grid-column:2;grid-row:1;text-align:center;font-size:11px;color:#64748b;font-weight:700;white-space:nowrap;}
.seal{grid-column:3;justify-self:end;width:52px;height:52px;border-radius:50%;background:linear-gradient(135deg,#1e3a5f,#2d5a8e);display:flex;align-items:center;justify-content:center;color:#fff;font-size:20px;}
</style></head><body><div class="page">
 <div class="header"><h1>🥋 Fédération Ivoirienne de Taekwondo</h1><p>Certificat Officiel de Résultat de Compétition</p></div>
<div class="body">
<div class="label">Décerné à</div>
<div class="name">${cert.athlete_name}</div>
<div class="medal-row">${medal ? `<div class="medal-icon">${medal.icon}</div>` : ''}
<div class="rank-box"><div class="rank-num">${cert.final_rank}${rankSuffix}</div><div class="rank-label">Classement Final</div></div></div>
<div class="details">
<div class="detail-item"><div class="detail-val">${cert.competition_name || '—'}</div><div class="detail-key">Compétition</div></div>
<div class="detail-item"><div class="detail-val">${cert.category_name}</div><div class="detail-key">Catégorie</div></div>
<div class="detail-item"><div class="detail-val">${cert.event_type}</div><div class="detail-key">Discipline</div></div>
<div class="detail-item"><div class="detail-val">${dateStr}</div><div class="detail-key">Date</div></div>
</div></div>
<div class="footer"><div class="footer-left">Certificat généré le ${dateStr}</div><div class="footer-brand">${getStandardFooterText()}</div><div class="seal">🏅</div></div>
</div></body></html>`;
}

// ─── Main Component ───────────────────────────────────────────────────────────

export default function MemberDashboardPage() {
  const { profile, user } = useAuth();
  const { showToast, toasts, removeToast } = useToast();
  const supabase = createClient();

  const [activeTab, setActiveTab] = useState<TabKey>('profile');
  const [loading, setLoading] = useState(true);

  const [memberProfile, setMemberProfile] = useState<MemberProfile | null>(null);
  const [eventRegs, setEventRegs] = useState<EventRegistration[]>([]);
  const [kyorugiRegs, setKyorugiRegs] = useState<KyorugiReg[]>([]);
  const [tatamiAssignments, setTatamiAssignments] = useState<TatamiAssignment[]>([]);
  const [federalRanking, setFederalRanking] = useState<FederalRanking | null>(null);
  const [certificates, setCertificates] = useState<CertificateLog[]>([]);

  const loadData = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      // Profile
      const { data: profileData } = await supabase
        .from('user_profiles')
        .select('id, full_name, email, tkd_code, role, club_id, avatar_url, phone, date_of_birth:birth_date')
        .eq('id', user.id)
        .single();

      let clubName: string | null = null;
      let ligueName: string | null = null;
      if (profileData?.club_id) {
        const { data: clubData } = await supabase
          .from('clubs')
          .select('name, ligue_id')
          .eq('id', profileData.club_id)
          .single();
        clubName = clubData?.name ?? null;
        if (clubData?.ligue_id) {
          const { data: ligueData } = await supabase
            .from('ligues')
            .select('name')
            .eq('id', clubData.ligue_id)
            .single();
          ligueName = ligueData?.name ?? null;
        }
      }

      // Athlete record for belt/license
      const { data: athleteData } = await supabase
        .from('athletes')
        .select('belt, license_no, license_status, license_expiry_date, phone, date_of_birth')
        .eq('user_id', user.id)
        .maybeSingle();

      setMemberProfile({
        ...profileData,
        club_name: clubName,
        ligue_name: ligueName,
        belt: athleteData?.belt ?? null,
        license_no: athleteData?.license_no ?? null,
        license_status: athleteData?.license_status ?? null,
        license_expiry_date: athleteData?.license_expiry_date ?? null,
        phone: athleteData?.phone ?? null,
        date_of_birth: athleteData?.date_of_birth ?? null,
      } as MemberProfile);

      // Event registrations
      const { data: evtRegs } = await supabase
        .from('event_registrations')
        .select('id, event_id, status:registration_status, created_at, tkd_events!event_registrations_event_id_fkey(title, location:city, event_type)')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false })
        .limit(10);
      setEventRegs((evtRegs as unknown as EventRegistration[]) ?? []);

      // Kyorugi registrations
      const { data: kyoRegs } = await supabase
        .from('kyorugi_registrations')
        .select('id, competition_id, athlete_name, weight_category, age_category, belt_grade, registration_status, payment_status, created_at, competitions(name, date_start, location, city)')
        .eq('athlete_id', user.id)
        .order('created_at', { ascending: false })
        .limit(10);
      setKyorugiRegs((kyoRegs as unknown as KyorugiReg[]) ?? []);

      // Tatami assignments (bracket/schedule)
      const fullName = profileData?.full_name ?? '';
      if (fullName) {
        const { data: tatami } = await supabase
          .from('athlete_tatami_assignments')
          .select('id, competition_id, discipline, tatami_number, athlete_name, category_name, time_slot_start, time_slot_end, slot_order, assignment_status, competitions(name, date_start)')
          .ilike('athlete_name', `%${fullName}%`)
          .order('time_slot_start', { ascending: true })
          .limit(20);
        setTatamiAssignments((tatami as unknown as TatamiAssignment[]) ?? []);
      }

      // Federal rankings
      if (fullName) {
        const { data: rankData } = await supabase
          .from('athlete_federal_rankings')
          .select('*')
          .ilike('athlete_name', `%${fullName}%`)
          .maybeSingle();
        setFederalRanking(rankData as FederalRanking ?? null);
      }

      // Certificates
      if (fullName) {
        const { data: certs } = await supabase
          .from('competition_certificate_delivery_log')
          .select('id, competition_id, athlete_name, category_name, event_type, medal, final_rank, email_status, sent_at, queued_at, competition_name')
          .ilike('athlete_name', `%${fullName}%`)
          .order('queued_at', { ascending: false })
          .limit(20);
        setCertificates((certs as CertificateLog[]) ?? []);
      }
    } catch (err) {
      console.error('Member dashboard load error:', err);
      showToast('Erreur lors du chargement des données', 'error');
    } finally {
      setLoading(false);
    }
  }, [user, supabase, showToast]);

  useEffect(() => { loadData(); }, [loadData]);

  const handleDownloadCert = (cert: CertificateLog) => {
    const html = generateCertHTML(cert);
    const blob = new Blob([html], { type: 'text/html' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `certificat_${cert.athlete_name.replace(/\s+/g, '_')}_${cert.competition_name ?? cert.competition_id}.html`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Certificat téléchargé', 'success');
  };

  // ─── Stats ─────────────────────────────────────────────────────────────────
  const totalRegs = eventRegs.length + kyorugiRegs.length;
  const approvedRegs = kyorugiRegs.filter(r => r.registration_status === 'approved').length;
  const totalCerts = certificates.length;
  const upcomingMatches = tatamiAssignments.filter(a => a.time_slot_start && new Date(a.time_slot_start) > new Date()).length;

  if (loading) {
    return (
      <div className="min-h-screen bg-gray-50">
        <TopBar />
        <div className="flex items-center justify-center h-[calc(100vh-64px)]">
          <div className="flex flex-col items-center gap-3">
            <Loader2 className="w-8 h-8 animate-spin text-primary-600" />
            <p className="text-sm text-gray-500">Chargement du tableau de bord…</p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      {/* ── Hero Header ── */}
      <div className="bg-gradient-to-br from-[#1e3a5f] via-[#2d5a8e] to-[#1e3a5f] text-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
          <div className="flex flex-col sm:flex-row items-start sm:items-center gap-5">
            {/* Avatar */}
            <div className="w-16 h-16 rounded-2xl bg-white/20 backdrop-blur flex items-center justify-center text-2xl font-bold shrink-0">
              {memberProfile?.full_name?.charAt(0)?.toUpperCase() ?? '?'}
            </div>
            <div className="flex-1 min-w-0">
              <h1 className="text-2xl font-bold truncate">{memberProfile?.full_name ?? 'Membre'}</h1>
              <div className="flex flex-wrap items-center gap-3 mt-1.5">
                {memberProfile?.tkd_code && (
                  <span className="flex items-center gap-1 text-white/70 text-sm">
                    <Hash size={13} />{memberProfile.tkd_code}
                  </span>
                )}
                {memberProfile?.club_name && (
                  <span className="flex items-center gap-1 text-white/70 text-sm">
                    <Building2 size={13} />{memberProfile.club_name}
                  </span>
                )}
                {memberProfile?.belt && (
                  <span className="flex items-center gap-1 text-white/70 text-sm">
                    <Shield size={13} />Ceinture {memberProfile.belt}
                  </span>
                )}
              </div>
            </div>
            <button
              onClick={loadData}
              className="flex items-center gap-2 px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 transition-colors text-sm font-medium"
            >
              <RefreshCw size={14} />Actualiser
            </button>
          </div>

          {/* KPI row */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-6">
            {[
              { label: 'Inscriptions', value: totalRegs, icon: <FileText size={16} />, color: 'bg-white/10' },
              { label: 'Approuvées', value: approvedRegs, icon: <CheckCircle size={16} />, color: 'bg-white/10' },
              { label: 'Matchs à venir', value: upcomingMatches, icon: <Swords size={16} />, color: 'bg-white/10' },
              { label: 'Certificats', value: totalCerts, icon: <Award size={16} />, color: 'bg-white/10' },
            ].map(kpi => (
              <div key={kpi.label} className={`${kpi.color} backdrop-blur rounded-xl p-3 flex items-center gap-3`}>
                <div className="text-white/70">{kpi.icon}</div>
                <div>
                  <div className="text-xl font-bold">{kpi.value}</div>
                  <div className="text-white/60 text-xs">{kpi.label}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* ── Tabs ── */}
      <div className="bg-white border-b border-gray-200 sticky top-0 z-10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex gap-1 overflow-x-auto scrollbar-hide py-1">
            {TABS.map(tab => (
              <button
                key={tab.key}
                onClick={() => setActiveTab(tab.key)}
                className={`flex items-center gap-2 px-4 py-3 text-sm font-medium whitespace-nowrap border-b-2 transition-colors ${
                  activeTab === tab.key
                    ? 'border-primary-600 text-primary-700' :'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'
                }`}
              >
                {tab.icon}{tab.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* ── Content ── */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">

        {/* ── PROFILE TAB ── */}
        {activeTab === 'profile' && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Personal info */}
            <div className="lg:col-span-2 bg-white rounded-2xl border border-gray-200 p-6">
              <h2 className="text-base font-semibold text-gray-900 mb-5 flex items-center gap-2">
                <User size={16} className="text-primary-600" />Informations Personnelles
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {[
                  { label: 'Nom complet', value: memberProfile?.full_name },
                  { label: 'Email', value: memberProfile?.email },
                  { label: 'Code TKD', value: memberProfile?.tkd_code },
                  { label: 'Rôle', value: memberProfile?.role },
                  { label: 'Club', value: memberProfile?.club_name },
                  { label: 'Ligue', value: memberProfile?.ligue_name },
                  { label: 'Genre', value: memberProfile?.gender },
                  { label: 'Date de naissance', value: fmtDate(memberProfile?.date_of_birth) },
                ].map(field => (
                  <div key={field.label} className="bg-gray-50 rounded-xl p-3">
                    <div className="text-xs text-gray-500 mb-1">{field.label}</div>
                    <div className="text-sm font-medium text-gray-900">{field.value ?? '—'}</div>
                  </div>
                ))}
              </div>
            </div>

            {/* License & Belt */}
            <div className="flex flex-col gap-4">
              <div className="bg-white rounded-2xl border border-gray-200 p-6">
                <h2 className="text-base font-semibold text-gray-900 mb-4 flex items-center gap-2">
                  <BadgeCheck size={16} className="text-primary-600" />Licence & Grade
                </h2>
                <div className="space-y-3">
                  <div className="flex justify-between items-center py-2 border-b border-gray-100">
                    <span className="text-sm text-gray-500">N° Licence</span>
                    <span className="text-sm font-semibold text-gray-900">{memberProfile?.license_no ?? '—'}</span>
                  </div>
                  <div className="flex justify-between items-center py-2 border-b border-gray-100">
                    <span className="text-sm text-gray-500">Statut</span>
                    <span className={`text-xs font-medium px-2 py-1 rounded-full ${
                      memberProfile?.license_status === 'active' ? 'bg-emerald-100 text-emerald-700' :
                      memberProfile?.license_status === 'expired'? 'bg-red-100 text-red-700' : 'bg-gray-100 text-gray-600'
                    }`}>
                      {memberProfile?.license_status ?? '—'}
                    </span>
                  </div>
                  <div className="flex justify-between items-center py-2 border-b border-gray-100">
                    <span className="text-sm text-gray-500">Expiration</span>
                    <div className="text-right"><span className="text-sm font-medium text-gray-900">{fmtDate(memberProfile?.license_expiry_date)}</span><DocumentExpiryNotice date={memberProfile?.license_expiry_date}/></div>
                  </div>
                  <div className="flex justify-between items-center py-2">
                    <span className="text-sm text-gray-500">Ceinture</span>
                    <span className="text-sm font-semibold text-gray-900 capitalize">{memberProfile?.belt ?? '—'}</span>
                  </div>
                </div>
              </div>

              {/* Quick stats */}
              <div className="bg-gradient-to-br from-primary-50 to-blue-50 rounded-2xl border border-primary-100 p-5">
                <h3 className="text-sm font-semibold text-primary-800 mb-3 flex items-center gap-2">
                  <Activity size={14} />Résumé Activité
                </h3>
                <div className="space-y-2">
                  <div className="flex justify-between text-sm">
                    <span className="text-gray-600">Compétitions inscrites</span>
                    <span className="font-semibold text-primary-700">{kyorugiRegs.length}</span>
                  </div>
                  <div className="flex justify-between text-sm">
                    <span className="text-gray-600">Événements inscrits</span>
                    <span className="font-semibold text-primary-700">{eventRegs.length}</span>
                  </div>
                  <div className="flex justify-between text-sm">
                    <span className="text-gray-600">Tatamis assignés</span>
                    <span className="font-semibold text-primary-700">{tatamiAssignments.length}</span>
                  </div>
                  <div className="flex justify-between text-sm">
                    <span className="text-gray-600">Certificats obtenus</span>
                    <span className="font-semibold text-primary-700">{certificates.length}</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ── RANKINGS TAB ── */}
        {activeTab === 'rankings' && (
          <div className="space-y-6">
            {federalRanking ? (
              <>
                {/* Rank hero */}
                <div className="bg-gradient-to-br from-[#1e3a5f] to-[#2d5a8e] rounded-2xl p-6 text-white">
                  <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                    <div>
                      <div className="text-white/60 text-sm mb-1">Classement Fédéral National</div>
                      <div className="text-5xl font-bold">
                        #{federalRanking.rank_position ?? '—'}
                      </div>
                      <div className="text-white/70 text-sm mt-1">{federalRanking.athlete_name}</div>
                    </div>
                    <div className="flex gap-4">
                      <div className="text-center">
                        <div className="text-2xl font-bold">{federalRanking.total_points}</div>
                        <div className="text-white/60 text-xs">Points Total</div>
                      </div>
                      <div className="text-center">
                        <div className="text-2xl font-bold">{federalRanking.competitions_count}</div>
                        <div className="text-white/60 text-xs">Compétitions</div>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Points breakdown */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  {[
                    { label: 'Kyorugi', points: federalRanking.kyorugi_points, color: 'border-primary-200 bg-primary-50', text: 'text-primary-700' },
                    { label: 'Poomsae', points: federalRanking.poomsae_points, color: 'border-amber-200 bg-amber-50', text: 'text-amber-700' },
                    { label: 'Casse',   points: federalRanking.casse_points,   color: 'border-purple-200 bg-purple-50', text: 'text-purple-700' },
                  ].map(d => (
                    <div key={d.label} className={`rounded-xl border p-4 ${d.color}`}>
                      <div className="text-xs font-medium text-gray-500 mb-1">{d.label}</div>
                      <div className={`text-2xl font-bold ${d.text}`}>{d.points}</div>
                      <div className="text-xs text-gray-400 mt-0.5">points</div>
                    </div>
                  ))}
                </div>

                {/* Medals */}
                <div className="bg-white rounded-2xl border border-gray-200 p-6">
                  <h3 className="text-sm font-semibold text-gray-700 mb-4 flex items-center gap-2">
                    <Medal size={15} className="text-amber-500" />Palmarès Médailles
                  </h3>
                  <div className="flex gap-6">
                    {[
                      { icon: '🥇', count: federalRanking.gold_medals,   label: 'Or' },
                      { icon: '🥈', count: federalRanking.silver_medals, label: 'Argent' },
                      { icon: '🥉', count: federalRanking.bronze_medals, label: 'Bronze' },
                    ].map(m => (
                      <div key={m.label} className="flex items-center gap-3">
                        <span className="text-3xl">{m.icon}</span>
                        <div>
                          <div className="text-xl font-bold text-gray-900">{m.count}</div>
                          <div className="text-xs text-gray-500">{m.label}</div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </>
            ) : (
              <div className="bg-white rounded-2xl border border-gray-200 p-12 text-center">
                <Trophy className="w-12 h-12 text-gray-300 mx-auto mb-3" />
                <p className="text-gray-500 font-medium">Aucun classement fédéral disponible</p>
                <p className="text-gray-400 text-sm mt-1">Participez à des compétitions pour apparaître dans le classement national</p>
              </div>
            )}
          </div>
        )}

        {/* ── REGISTRATIONS TAB ── */}
        {activeTab === 'registrations' && (
          <div className="space-y-6">
            {/* Kyorugi registrations */}
            <div className="bg-white rounded-2xl border border-gray-200 overflow-hidden">
              <div className="px-6 py-4 border-b border-gray-100 flex items-center justify-between">
                <h2 className="text-base font-semibold text-gray-900 flex items-center gap-2">
                  <Swords size={16} className="text-primary-600" />Inscriptions Compétitions
                </h2>
                <span className="text-xs text-gray-400 bg-gray-100 px-2 py-1 rounded-full">{kyorugiRegs.length} inscription(s)</span>
              </div>
              {kyorugiRegs.length === 0 ? (
                <div className="p-8 text-center text-gray-400">
                  <FileText className="w-8 h-8 mx-auto mb-2 opacity-40" />
                  <p className="text-sm">Aucune inscription de compétition</p>
                </div>
              ) : (
                <div className="divide-y divide-gray-100">
                  {kyorugiRegs.map(reg => {
                    const st = REG_STATUS[reg.registration_status] ?? REG_STATUS.pending;
                    return (
                      <div key={reg.id} className="px-6 py-4 hover:bg-gray-50 transition-colors">
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex-1 min-w-0">
                            <div className="font-medium text-gray-900 text-sm truncate">
                              {reg.competitions?.name ?? 'Compétition'}
                            </div>
                            <div className="flex flex-wrap gap-2 mt-1.5">
                              {reg.weight_category && (
                                <span className="text-xs text-gray-500 bg-gray-100 px-2 py-0.5 rounded-full">{reg.weight_category}</span>
                              )}
                              {reg.age_category && (
                                <span className="text-xs text-gray-500 bg-gray-100 px-2 py-0.5 rounded-full">{reg.age_category}</span>
                              )}
                              {reg.belt_grade && (
                                <span className="text-xs text-gray-500 bg-gray-100 px-2 py-0.5 rounded-full capitalize">{reg.belt_grade}</span>
                              )}
                            </div>
                            <div className="flex items-center gap-3 mt-2 text-xs text-gray-400">
                              {reg.competitions?.date_start && (
                                <span className="flex items-center gap-1"><Calendar size={11} />{fmtDate(reg.competitions.date_start)}</span>
                              )}
                              {(reg.competitions?.city || reg.competitions?.location) && (
                                <span className="flex items-center gap-1"><MapPin size={11} />{reg.competitions.city ?? reg.competitions.location}</span>
                              )}
                            </div>
                          </div>
                          <div className="flex flex-col items-end gap-2 shrink-0">
                            <span className={`flex items-center gap-1 text-xs font-medium px-2 py-1 rounded-full border ${st.bg}`}>
                              {st.icon}{st.label}
                            </span>
                            <span className={`text-xs px-2 py-0.5 rounded-full ${
                              reg.payment_status === 'payé' ? 'bg-emerald-50 text-emerald-700' :
                              reg.payment_status === 'exonéré'? 'bg-blue-50 text-blue-700' : 'bg-amber-50 text-amber-700'
                            }`}>
                              {reg.payment_status}
                            </span>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Event registrations */}
            <div className="bg-white rounded-2xl border border-gray-200 overflow-hidden">
              <div className="px-6 py-4 border-b border-gray-100 flex items-center justify-between">
                <h2 className="text-base font-semibold text-gray-900 flex items-center gap-2">
                  <Calendar size={16} className="text-primary-600" />Inscriptions Événements
                </h2>
                <span className="text-xs text-gray-400 bg-gray-100 px-2 py-1 rounded-full">{eventRegs.length} inscription(s)</span>
              </div>
              {eventRegs.length === 0 ? (
                <div className="p-8 text-center text-gray-400">
                  <Calendar className="w-8 h-8 mx-auto mb-2 opacity-40" />
                  <p className="text-sm">Aucune inscription à un événement</p>
                </div>
              ) : (
                <div className="divide-y divide-gray-100">
                  {eventRegs.map(reg => (
                    <div key={reg.id} className="px-6 py-4 hover:bg-gray-50 transition-colors">
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex-1 min-w-0">
                          <div className="font-medium text-gray-900 text-sm truncate">
                            {reg.tkd_events?.title ?? 'Événement'}
                          </div>
                          <div className="flex items-center gap-3 mt-1 text-xs text-gray-400">
                            {reg.tkd_events?.event_date && (
                              <span className="flex items-center gap-1"><Calendar size={11} />{fmtDate(reg.tkd_events.event_date)}</span>
                            )}
                            {reg.tkd_events?.location && (
                              <span className="flex items-center gap-1"><MapPin size={11} />{reg.tkd_events.location}</span>
                            )}
                            {reg.tkd_events?.event_type && (
                              <span className="text-gray-400">{reg.tkd_events.event_type}</span>
                            )}
                          </div>
                        </div>
                        <span className={`text-xs font-medium px-2 py-1 rounded-full border ${
                          reg.status === 'confirmed' ? 'bg-emerald-50 text-emerald-700 border-emerald-200' :
                          reg.status === 'pending'? 'bg-amber-50 text-amber-700 border-amber-200' : 'bg-gray-50 text-gray-600 border-gray-200'
                        }`}>
                          {reg.status}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* ── BRACKETS TAB ── */}
        {activeTab === 'brackets' && (
          <div className="bg-white rounded-2xl border border-gray-200 overflow-hidden">
            <div className="px-6 py-4 border-b border-gray-100 flex items-center justify-between">
              <h2 className="text-base font-semibold text-gray-900 flex items-center gap-2">
                <Target size={16} className="text-primary-600" />Assignations Brackets & Tatamis
              </h2>
              <span className="text-xs text-gray-400 bg-gray-100 px-2 py-1 rounded-full">{tatamiAssignments.length} assignation(s)</span>
            </div>
            {tatamiAssignments.length === 0 ? (
              <div className="p-12 text-center">
                <Target className="w-10 h-10 text-gray-300 mx-auto mb-3" />
                <p className="text-gray-500 font-medium">Aucune assignation de bracket</p>
                <p className="text-gray-400 text-sm mt-1">Vos assignations de tatami apparaîtront ici après la génération des brackets</p>
              </div>
            ) : (
              <div className="divide-y divide-gray-100">
                {tatamiAssignments.map(a => (
                  <div key={a.id} className="px-6 py-4 hover:bg-gray-50 transition-colors">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 mb-1">
                          <span className={`text-xs font-medium px-2 py-0.5 rounded-full border capitalize ${DISC_COLORS[a.discipline] ?? 'bg-gray-50 text-gray-600 border-gray-200'}`}>
                            {a.discipline}
                          </span>
                          <span className="text-sm font-medium text-gray-900">{a.category_name}</span>
                        </div>
                        <div className="flex flex-wrap gap-3 text-xs text-gray-500 mt-1">
                          <span className="flex items-center gap-1">
                            <Hash size={11} />Tatami {a.tatami_number}
                          </span>
                          {a.competitions?.name && (
                            <span className="flex items-center gap-1">
                              <Trophy size={11} />{a.competitions.name}
                            </span>
                          )}
                          {a.time_slot_start && (
                            <span className="flex items-center gap-1">
                              <Clock size={11} />{fmtDateTime(a.time_slot_start)}
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="shrink-0">
                        <span className={`text-xs font-medium px-2 py-1 rounded-full border ${
                          a.assignment_status === 'confirmed' ? 'bg-emerald-50 text-emerald-700 border-emerald-200' :
                          a.assignment_status === 'pending'? 'bg-amber-50 text-amber-700 border-amber-200' : 'bg-gray-50 text-gray-600 border-gray-200'
                        }`}>
                          {a.assignment_status ?? 'assigné'}
                        </span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ── SCHEDULE TAB ── */}
        {activeTab === 'schedule' && (
          <div className="space-y-4">
            {tatamiAssignments.length === 0 ? (
              <div className="bg-white rounded-2xl border border-gray-200 p-12 text-center">
                <Calendar className="w-10 h-10 text-gray-300 mx-auto mb-3" />
                <p className="text-gray-500 font-medium">Aucun match programmé</p>
                <p className="text-gray-400 text-sm mt-1">Votre programme de matchs apparaîtra ici</p>
              </div>
            ) : (
              tatamiAssignments.map(a => {
                const isPast = a.time_slot_start ? new Date(a.time_slot_start) < new Date() : false;
                return (
                  <div key={a.id} className={`bg-white rounded-2xl border p-5 transition-all ${isPast ? 'border-gray-100 opacity-70' : 'border-gray-200 hover:border-primary-200 hover:shadow-sm'}`}>
                    <div className="flex items-start gap-4">
                      {/* Time column */}
                      <div className="shrink-0 w-20 text-center">
                        {a.time_slot_start ? (
                          <>
                            <div className="text-lg font-bold text-gray-900">
                              {new Date(a.time_slot_start).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}
                            </div>
                            <div className="text-xs text-gray-400">
                              {new Date(a.time_slot_start).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' })}
                            </div>
                          </>
                        ) : (
                          <div className="text-sm text-gray-400">—</div>
                        )}
                      </div>

                      {/* Divider */}
                      <div className={`w-0.5 self-stretch rounded-full ${isPast ? 'bg-gray-200' : 'bg-primary-200'}`} />

                      {/* Details */}
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap mb-1">
                          <span className={`text-xs font-medium px-2 py-0.5 rounded-full border capitalize ${DISC_COLORS[a.discipline] ?? 'bg-gray-50 text-gray-600 border-gray-200'}`}>
                            {a.discipline}
                          </span>
                          <span className="text-sm font-semibold text-gray-900">{a.category_name}</span>
                          {isPast && <span className="text-xs text-gray-400 bg-gray-100 px-2 py-0.5 rounded-full">Passé</span>}
                        </div>
                        <div className="flex flex-wrap gap-3 text-xs text-gray-500">
                          <span className="flex items-center gap-1"><Hash size={11} />Tatami {a.tatami_number}</span>
                          {a.competitions?.name && (
                            <span className="flex items-center gap-1"><Trophy size={11} />{a.competitions.name}</span>
                          )}
                          {a.time_slot_end && (
                            <span className="flex items-center gap-1">
                              <Clock size={11} />Fin: {new Date(a.time_slot_end).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Slot order badge */}
                      <div className="shrink-0 w-8 h-8 rounded-full bg-primary-50 border border-primary-200 flex items-center justify-center text-xs font-bold text-primary-700">
                        {a.slot_order}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}

        {/* ── CERTIFICATES TAB ── */}
        {activeTab === 'certificates' && (
          <div className="bg-white rounded-2xl border border-gray-200 overflow-hidden">
            <div className="px-6 py-4 border-b border-gray-100 flex items-center justify-between">
              <h2 className="text-base font-semibold text-gray-900 flex items-center gap-2">
                <Award size={16} className="text-primary-600" />Mes Certificats
              </h2>
              <span className="text-xs text-gray-400 bg-gray-100 px-2 py-1 rounded-full">{certificates.length} certificat(s)</span>
            </div>
            <a className="block text-orange-700 underline my-2" href="/institutional-registry">Mes documents certifiés et vérification QR</a>
            {certificates.length === 0 ? (
              <div className="p-12 text-center">
                <Award className="w-10 h-10 text-gray-300 mx-auto mb-3" />
                <p className="text-gray-500 font-medium">Aucun certificat disponible</p>
                <p className="text-gray-400 text-sm mt-1">Vos certificats de compétition apparaîtront ici après publication des résultats</p>
              </div>
            ) : (
              <div className="divide-y divide-gray-100">
                {certificates.map(cert => {
                  const medal = cert.medal ? MEDAL_CFG[cert.medal] : null;
                  return (
                    <div key={cert.id} className={`px-6 py-4 hover:bg-gray-50 transition-colors ${medal ? medal.bg + ' border-l-4 ' + (cert.medal === 'gold' ? 'border-yellow-400' : cert.medal === 'silver' ? 'border-slate-400' : 'border-orange-400') : ''}`}>
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-start gap-3 flex-1 min-w-0">
                          {medal && <span className="text-2xl shrink-0">{medal.icon}</span>}
                          <div className="flex-1 min-w-0">
                            <div className="font-medium text-gray-900 text-sm">
                              {cert.competition_name ?? 'Compétition'}
                            </div>
                            <div className="flex flex-wrap gap-2 mt-1">
                              <span className="text-xs text-gray-500 bg-gray-100 px-2 py-0.5 rounded-full">{cert.category_name}</span>
                              <span className="text-xs text-gray-500 bg-gray-100 px-2 py-0.5 rounded-full">{cert.event_type}</span>
                              <span className="text-xs font-semibold text-primary-700 bg-primary-50 px-2 py-0.5 rounded-full">
                                {cert.final_rank}{cert.final_rank === 1 ? 'er' : 'ème'} place
                              </span>
                            </div>
                            <div className="flex items-center gap-3 mt-1.5 text-xs text-gray-400">
                              <span className="flex items-center gap-1">
                                <Clock size={11} />{fmtDate(cert.sent_at ?? cert.queued_at)}
                              </span>
                              <span className={`flex items-center gap-1 px-1.5 py-0.5 rounded-full border ${
                                cert.email_status === 'sent' ? 'bg-emerald-50 text-emerald-600 border-emerald-200' :
                                cert.email_status === 'failed'? 'bg-red-50 text-red-600 border-red-200' : 'bg-amber-50 text-amber-600 border-amber-200'
                              }`}>
                                {cert.email_status === 'sent' ? <CheckCircle size={10} /> : cert.email_status === 'failed' ? <XCircle size={10} /> : <Clock size={10} />}
                                {cert.email_status}
                              </span>
                            </div>
                          </div>
                        </div>
                        <button
                          onClick={() => handleDownloadCert(cert)}
                          className="shrink-0 flex items-center gap-1.5 px-3 py-2 bg-primary-600 hover:bg-primary-700 text-white text-xs font-medium rounded-xl transition-colors"
                        >
                          <Download size={13} />Télécharger
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
