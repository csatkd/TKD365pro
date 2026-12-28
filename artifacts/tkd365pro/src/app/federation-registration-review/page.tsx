'use client';
import SecureDocumentLink from '@/components/SecureDocumentLink';
import { withStandardFooterText } from '@/lib/footerBranding';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { Shield, Search, RefreshCw, CheckCircle2, XCircle, Clock, Filter, ChevronDown, ChevronUp, User, FileText, Building2, Award, Calendar, Mail, Swords, Star, Layers, CheckCheck, Users, Download } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useStaffGuard } from '@/hooks/useStaffGuard';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { issueOfficialLicenseForRegistration } from '@/lib/officialLicense';

// ─── Types ────────────────────────────────────────────────────────────────────

type RegStatus = 'pending' | 'approved' | 'rejected' | 'contacted';

interface PublicRegistration {
  id: string;
  role: 'athlete' | 'coach';
  full_name: string;
  email: string;
  phone: string | null;
  date_of_birth: string | null;
  gender: string | null;
  belt_grade: string | null;
  club_id: string | null;
  club_name_manual: string | null;
  license_no: string | null;
  notes: string | null;
  registration_status: RegStatus | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  review_notes: string | null;
  rejection_reason: string | null;
  license_generated_at: string | null;
  created_at: string;
  discipline: string | null;
  category: string | null;
  weight_class: string | null;
  competition_level: string | null;
  medical_cert_url: string | null;
  medical_cert_expiry: string | null;
  medical_cert_status: string | null;
  // joined
  club_name?: string;
}

interface LicenseRecord {
  id: string;
  license_number: string;
  issued_at: string;
  valid_until: string | null;
  license_status: string;
  pdf_generated: boolean;
  pdf_generated_at: string | null;
}

const STATUS_CONFIG: Record<RegStatus, { label: string; color: string; bg: string; border: string; icon: React.ReactNode }> = {
  pending:   { label: 'En attente',  color: 'text-amber-700',  bg: 'bg-amber-50',  border: 'border-amber-200', icon: <Clock size={12} /> },
  approved:  { label: 'Approuvé',    color: 'text-green-700',  bg: 'bg-green-50',  border: 'border-green-200', icon: <CheckCircle2 size={12} /> },
  rejected:  { label: 'Rejeté',      color: 'text-red-700',    bg: 'bg-red-50',    border: 'border-red-200',   icon: <XCircle size={12} /> },
  contacted: { label: 'Contacté',    color: 'text-blue-700',   bg: 'bg-blue-50',   border: 'border-blue-200',  icon: <Mail size={12} /> },
};

const DISCIPLINE_ICONS: Record<string, React.ReactNode> = {
  kyorugi: <Swords size={13} className="text-red-500" />,
  poomsae: <Star size={13} className="text-purple-500" />,
  casse:   <Layers size={13} className="text-orange-500" />,
};

const GENDER_LABEL: Record<string, string> = {
  H: 'Homme', M: 'Homme', m: 'Homme', homme: 'Homme',
  F: 'Femme', f: 'Femme', femme: 'Femme',
};

function formatDate(d: string | null): string {
  if (!d) return '—';
  return new Date(d).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' });
}

function calcAge(dob: string | null): string {
  if (!dob) return '—';
  const diff = Date.now() - new Date(dob).getTime();
  return `${Math.floor(diff / (1000 * 60 * 60 * 24 * 365.25))} ans`;
}

/** Build a simple PDF-like HTML blob and trigger download */
function downloadLicensePDF(reg: PublicRegistration, licenseNumber: string, issuedAt: string, validUntil: string) {
  const html = `<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="UTF-8"/>
<title>Licence TKD365 pro — ${reg.full_name}</title>
<style>
  body { font-family: Arial, sans-serif; margin: 0; padding: 0; background: #f5f5f5; }
  .card { width: 600px; margin: 40px auto; background: white; border-radius: 16px; overflow: hidden; box-shadow: 0 4px 24px rgba(0,0,0,0.12); }
  .header { background: linear-gradient(135deg, #dc2626, #991b1b); color: white; padding: 32px; text-align: center; }
  .header h1 { margin: 0 0 4px; font-size: 28px; letter-spacing: 2px; }
  .header p { margin: 0; opacity: 0.85; font-size: 13px; }
  .badge { display: inline-block; background: rgba(255,255,255,0.2); border: 1px solid rgba(255,255,255,0.4); border-radius: 8px; padding: 4px 12px; font-size: 12px; margin-top: 12px; }
  .body { padding: 32px; }
  .license-no { text-align: center; font-size: 22px; font-weight: bold; color: #dc2626; letter-spacing: 3px; background: #fef2f2; border: 2px dashed #fca5a5; border-radius: 12px; padding: 16px; margin-bottom: 24px; }
  .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; }
  .field label { font-size: 11px; color: #6b7280; text-transform: uppercase; letter-spacing: 0.5px; }
  .field p { margin: 4px 0 0; font-size: 14px; font-weight: 600; color: #111827; }
  .footer { background: #f9fafb; border-top: 1px solid #e5e7eb; padding: 16px 32px; text-align: center; font-size: 11px; color: #9ca3af; }
  .valid { display: inline-block; background: #d1fae5; color: #065f46; border-radius: 6px; padding: 4px 10px; font-size: 12px; font-weight: 600; margin-top: 16px; }
</style>
</head>
<body>
<div class="card">
  <div class="header">
    <h1>TKD365 pro</h1>
    <p>Fédération Nationale de Taekwondo</p>
    <div class="badge">LICENCE OFFICIELLE</div>
  </div>
  <div class="body">
    <div class="license-no">${licenseNumber}</div>
    <div class="grid">
      <div class="field"><label>Nom complet</label><p>${reg.full_name}</p></div>
      <div class="field"><label>Email</label><p>${reg.email}</p></div>
      <div class="field"><label>Discipline</label><p>${reg.discipline ? reg.discipline.charAt(0).toUpperCase() + reg.discipline.slice(1) : '—'}</p></div>
      <div class="field"><label>Catégorie</label><p>${reg.category ?? '—'}</p></div>
      <div class="field"><label>Ceinture</label><p>${reg.belt_grade ?? '—'}</p></div>
      <div class="field"><label>Club</label><p>${reg.club_name ?? '—'}</p></div>
      <div class="field"><label>Date de naissance</label><p>${formatDate(reg.date_of_birth)}</p></div>
      <div class="field"><label>Genre</label><p>${GENDER_LABEL[reg.gender ?? ''] ?? reg.gender ?? '—'}</p></div>
    </div>
    <div style="margin-top:20px; text-align:center;">
      <div class="field" style="display:inline-block; text-align:left;">
        <label>Date d'émission</label><p>${formatDate(issuedAt)}</p>
      </div>
      &nbsp;&nbsp;&nbsp;
      <div class="field" style="display:inline-block; text-align:left;">
        <label>Valide jusqu'au</label><p>${formatDate(validUntil)}</p>
      </div>
    </div>
    <div style="text-align:center;"><span class="valid">✓ LICENCE VALIDE</span></div>
  </div>
  <div class="footer">${withStandardFooterText(`Fédération Nationale de Taekwondo · Document officiel généré le ${formatDate(new Date().toISOString())}`)}</div>
</div>
</body>
</html>`;

  const blob = new Blob([html], { type: 'text/html' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `licence_tkd365_pro_${reg.full_name.replace(/\s+/g, '_').toLowerCase()}_${licenseNumber}.html`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

// ─── Status Badge ─────────────────────────────────────────────────────────────

function StatusBadge({ status }: { status: RegStatus | null }) {
  const s = status ?? 'pending';
  const cfg = STATUS_CONFIG[s];
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium border ${cfg.bg} ${cfg.color} ${cfg.border}`}>
      {cfg.icon}{cfg.label}
    </span>
  );
}

// ─── KPI Card ─────────────────────────────────────────────────────────────────

function KpiCard({ label, value, icon, color, bg }: { label: string; value: number | string; icon: React.ReactNode; color: string; bg: string }) {
  return (
    <div className={`${bg} rounded-2xl border border-gray-100 p-5 flex items-center gap-4 shadow-sm`}>
      <div className={`w-11 h-11 rounded-xl flex items-center justify-center ${color} bg-white shadow-sm`}>
        {icon}
      </div>
      <div>
        <div className="text-2xl font-bold text-gray-900">{value}</div>
        <div className="text-xs text-gray-500 mt-0.5">{label}</div>
      </div>
    </div>
  );
}

// ─── Main Component ───────────────────────────────────────────────────────────

export default function FederationRegistrationReviewPage() {
  const { user } = useAuth();
  const { isAuthorized, isLoading: guardLoading } = useStaffGuard(['federation']);
  const { toasts, addToast, removeToast } = useToast();
  const supabase = createClient();

  // ── State ──────────────────────────────────────────────────────────────────
  const [registrations, setRegistrations] = useState<PublicRegistration[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<RegStatus | 'all'>('pending');
  const [disciplineFilter, setDisciplineFilter] = useState<string>('all');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [rejectionReasons, setRejectionReasons] = useState<Record<string, string>>({});
  const [reviewNotes, setReviewNotes] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState<string | null>(null);
  const [stats, setStats] = useState({ total: 0, pending: 0, approved: 0, rejected: 0, contacted: 0 });
  const [licenseRecords, setLicenseRecords] = useState<Record<string, LicenseRecord>>({});

  // ── Fetch ──────────────────────────────────────────────────────────────────
  const fetchRegistrations = useCallback(async () => {
    setLoading(true);
    try {
      let query = supabase
        .from('public_registrations')
        .select(`
          id, role, full_name, email, phone, date_of_birth, gender, belt_grade,
          club_id, club_name_manual, license_no, notes, registration_status,
          reviewed_by, reviewed_at, review_notes, rejection_reason, license_generated_at,
          created_at, discipline, category, weight_class, competition_level, medical_cert_url, medical_cert_expiry, medical_cert_status,
          clubs(name)`)
        .order('created_at', { ascending: false });

      if (statusFilter !== 'all') {
        query = query.eq('registration_status', statusFilter);
      }

      const { data, error } = await query;
      if (error) throw error;

      const enriched: PublicRegistration[] = (data ?? []).map((r: any) => ({
        ...r,
        club_name: r.clubs?.name ?? r.club_name_manual ?? null,
        clubs: undefined,
      }));

      setRegistrations(enriched);
      setStats({
        total: enriched.length,
        pending: enriched.filter(r => (r.registration_status ?? 'pending') === 'pending').length,
        approved: enriched.filter(r => r.registration_status === 'approved').length,
        rejected: enriched.filter(r => r.registration_status === 'rejected').length,
        contacted: enriched.filter(r => r.registration_status === 'contacted').length,
      });

      // Fetch license records for approved registrations
      const approvedIds = enriched
        .filter(r => r.registration_status === 'approved')
        .map(r => r.id);
      if (approvedIds.length > 0) {
        const { data: licenses } = await supabase
          .from('license_registry')
          .select('id, registration_id, license_number, issued_at, valid_until, license_status, pdf_generated, pdf_generated_at')
          .in('registration_id', approvedIds);
        if (licenses) {
          const map: Record<string, LicenseRecord> = {};
          (licenses as any[]).forEach(l => { map[l.registration_id] = l; });
          setLicenseRecords(map);
        }
      }
    } catch (err: any) {
      addToast({ type: 'error', message: 'Erreur lors du chargement des inscriptions.' });
    } finally {
      setLoading(false);
    }
  }, [statusFilter]);

  useEffect(() => { fetchRegistrations(); }, [fetchRegistrations]);

  const reviewMedicalCertificate = async (reg: PublicRegistration, approved: boolean) => {
    if (!reg.medical_cert_url || (approved && (!reg.medical_cert_expiry || reg.medical_cert_expiry < new Date().toISOString().slice(0,10)))) {
      addToast({type:'error',message:'Certificat absent ou expiré.'}); return;
    }
    // Compare-and-set: do not validate a replacement uploaded while reviewing.
    let query = supabase.from('public_registrations').update({medical_cert_status: approved ? 'valid' : 'rejected'})
      .eq('id',reg.id).eq('medical_cert_url',reg.medical_cert_url);
    query = reg.medical_cert_expiry ? query.eq('medical_cert_expiry',reg.medical_cert_expiry) : query.is('medical_cert_expiry',null);
    const {data,error} = await query.select('id').maybeSingle();
    if (error || !data) { addToast({type:'error',message:'Validation refusée ou pièce modifiée. Actualisez.'}); return; }
    addToast({type:'success',message:approved ? 'Certificat validé.' : 'Certificat rejeté.'});
    await fetchRegistrations();
  };

  // ── Filter ─────────────────────────────────────────────────────────────────
  const filtered = registrations.filter(r => {
    const q = searchQuery.toLowerCase();
    const matchSearch = !q ||
      r.full_name?.toLowerCase().includes(q) ||
      r.email?.toLowerCase().includes(q) ||
      r.club_name?.toLowerCase().includes(q) ||
      r.license_no?.toLowerCase().includes(q);
    const matchDiscipline = disciplineFilter === 'all' || r.discipline === disciplineFilter;
    return matchSearch && matchDiscipline;
  });

  // ── Review action ──────────────────────────────────────────────────────────
  async function handleReview(reg: PublicRegistration, action: 'approved' | 'rejected' | 'contacted') {
    if (action === 'rejected' && !rejectionReasons[reg.id]?.trim()) {
      addToast({ type: 'error', message: 'Veuillez saisir un motif de rejet.' });
      return;
    }
    setSubmitting(reg.id);
    let registrationUpdated = false;
    try {
      const patch: Record<string, unknown> = {
        registration_status: action,
        reviewed_by: user?.id,
        reviewed_at: new Date().toISOString(),
        review_notes: reviewNotes[reg.id]?.trim() || null,
      };
      if (action === 'rejected') {
        patch.rejection_reason = rejectionReasons[reg.id]?.trim();
      }

      const { error } = await supabase
        .from('public_registrations')
        .update(patch)
        .eq('id', reg.id);

      if (error) throw error;
      registrationUpdated = true;

      // ── Auto-generate license on approval ──────────────────────────────────
      if (action === 'approved') {
        await autoGenerateLicense({ ...reg, ...patch } as PublicRegistration);
      }

      // ── Send email notification ────────────────────────────────────────────
      if (action === 'approved' || action === 'rejected') {
        try {
          await fetch('/api/email/athlete-approval', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              athleteName: reg.full_name,
              athleteEmail: reg.email,
              status: action,
              discipline: reg.discipline ?? 'taekwondo',
              category: reg.category,
              clubName: reg.club_name,
              reviewedBy: 'Administration fédérale',
              notes: action === 'rejected' ? rejectionReasons[reg.id]?.trim() : undefined,
            }),
          });
        } catch {
          // Email failure is non-blocking
        }
      }

      const labels: Record<string, string> = {
        approved: 'approuvé — licence générée automatiquement',
        rejected: 'rejeté',
        contacted: 'marqué comme contacté',
      };
      addToast({ type: 'success', message: `Dossier ${labels[action]} avec succès.` });
      setExpandedId(null);
      fetchRegistrations();
    } catch {
      addToast({
        type: 'error',
        message: registrationUpdated && action === 'approved'
          ? 'Dossier approuvé, mais la licence n’a pas pu être attribuée. Réessayez avec « Générer la licence ».'
          : 'Erreur lors de la mise à jour du dossier.',
      });
    } finally {
      setSubmitting(null);
    }
  }

  // ── Auto-generate license and insert into license_registry ────────────────
  async function autoGenerateLicense(reg: PublicRegistration) {
    const license = await issueOfficialLicenseForRegistration(reg.id);
    await sendLicenseEmail(
      reg,
      license.license_number,
      license.issued_at,
      license.valid_until ?? new Date(new Date().setFullYear(new Date().getFullYear() + 1)).toISOString()
    );
  }

  // ── Send license email to athlete ─────────────────────────────────────────
  async function sendLicenseEmail(
    reg: PublicRegistration,
    licenseNumber: string,
    issuedAt: string,
    validUntil: string | null
  ) {
    try {
      const res = await fetch('/api/email/license-generated', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          athleteName: reg.full_name,
          athleteEmail: reg.email,
          licenseNumber,
          discipline: reg.discipline,
          category: reg.category,
          beltGrade: reg.belt_grade,
          clubName: reg.club_name ?? reg.club_name_manual,
          issuedAt,
          validUntil,
          registrationId: reg.id,
        }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        console.error('License email failed:', body?.error);
      }
    } catch (err: any) {
      console.error('License email send error:', err?.message);
    }
  }

  // ── Generate PDF for existing license ─────────────────────────────────────
  async function handleGeneratePDF(reg: PublicRegistration) {
    const license = licenseRecords[reg.id];
    if (!license) {
      addToast({ type: 'error', message: 'Aucune licence trouvée pour ce dossier.' });
      return;
    }
    setSubmitting(`pdf-${reg.id}`);
    try {
      downloadLicensePDF(
        reg,
        license.license_number,
        license.issued_at,
        license.valid_until ?? new Date(new Date().setFullYear(new Date().getFullYear() + 1)).toISOString()
      );

      // Mark PDF as generated
      await supabase
        .from('license_registry')
        .update({ pdf_generated: true, pdf_generated_at: new Date().toISOString() })
        .eq('id', license.id);

      addToast({ type: 'success', message: `PDF de licence téléchargé pour ${reg.full_name}.` });
      fetchRegistrations();
    } catch {
      addToast({ type: 'error', message: 'Erreur lors de la génération du PDF.' });
    } finally {
      setSubmitting(null);
    }
  }

  // ── Generate license (manual trigger for already-approved) ────────────────
  async function handleGenerateLicense(reg: PublicRegistration) {
    if (reg.registration_status !== 'approved') {
      addToast({ type: 'error', message: 'Le dossier doit être approuvé avant la génération de licence.' });
      return;
    }
    setSubmitting(`license-${reg.id}`);
    try {
      await autoGenerateLicense(reg);
      addToast({ type: 'success', message: `Licence générée pour ${reg.full_name}.` });
      fetchRegistrations();
    } catch {
      addToast({ type: 'error', message: 'Erreur lors de la génération de la licence.' });
    } finally {
      setSubmitting(null);
    }
  }

  // ── Bulk approve ───────────────────────────────────────────────────────────
  async function handleBulkApprove() {
    const pendingList = filtered.filter(r => (r.registration_status ?? 'pending') === 'pending');
    if (pendingList.length === 0) return;
    setSubmitting('bulk');
    let approvalsSaved = false;
    try {
      const ids = pendingList.map(r => r.id);
      const { error } = await supabase
        .from('public_registrations')
        .update({
          registration_status: 'approved',
          reviewed_by: user?.id,
          reviewed_at: new Date().toISOString(),
        })
        .in('id', ids);

      if (error) throw error;
      approvalsSaved = true;

      // Auto-generate licenses for all bulk-approved
      for (const reg of pendingList) {
        await autoGenerateLicense(reg);
      }

      addToast({ type: 'success', message: `${pendingList.length} dossier(s) approuvé(s) — licences générées.` });
      fetchRegistrations();
    } catch {
      addToast({
        type: 'error',
        message: approvalsSaved
          ? 'Dossiers approuvés, mais au moins une licence n’a pas pu être attribuée. Réessayez la génération pour les dossiers concernés.'
          : 'Erreur lors de l\'approbation en masse.',
      });
    } finally {
      setSubmitting(null);
    }
  }

  // ─── Guard ─────────────────────────────────────────────────────────────────
  if (guardLoading) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="w-8 h-8 border-4 border-red-600 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  const pendingCount = filtered.filter(r => (r.registration_status ?? 'pending') === 'pending').length;

  // ─── Render ────────────────────────────────────────────────────────────────
  return (
    <div className="min-h-screen bg-gray-50 font-sans">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">

        {/* ── Header ── */}
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 mb-8">
          <div className="flex items-start gap-4">
            <div className="w-12 h-12 bg-gradient-to-br from-red-600 to-red-700 rounded-2xl flex items-center justify-center shadow-md flex-shrink-0">
              <Shield size={22} className="text-white" />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-gray-900 tracking-tight">
                Tableau de Bord — Inscriptions Athlètes
              </h1>
              <p className="text-sm text-gray-500 mt-1">
                Examiner les dossiers en attente, valider les documents et approuver ou rejeter les candidatures
              </p>
            </div>
          </div>
          <button
            onClick={fetchRegistrations}
            className="flex items-center gap-2 px-4 py-2.5 bg-white border border-gray-200 rounded-xl text-sm text-gray-600 hover:bg-gray-50 transition-colors shadow-sm flex-shrink-0"
          >
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
            Actualiser
          </button>
        </div>

        {/* ── KPI Cards ── */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
          <KpiCard label="Total inscriptions" value={stats.total} icon={<Users size={20} />} color="text-gray-600" bg="bg-white" />
          <KpiCard label="En attente" value={stats.pending} icon={<Clock size={20} />} color="text-amber-600" bg="bg-amber-50" />
          <KpiCard label="Approuvés" value={stats.approved} icon={<CheckCircle2 size={20} />} color="text-green-600" bg="bg-green-50" />
          <KpiCard label="Rejetés" value={stats.rejected} icon={<XCircle size={20} />} color="text-red-600" bg="bg-red-50" />
        </div>

        {/* ── Filters Bar ── */}
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4 mb-4">
          <div className="flex flex-col sm:flex-row gap-3 items-start sm:items-center justify-between">
            <div className="flex flex-wrap gap-3 items-center">
              {/* Search */}
              <div className="relative">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                <input
                  type="text"
                  placeholder="Nom, email, club, licence…"
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                  className="pl-9 pr-3 py-2 border border-gray-200 rounded-xl text-sm w-60 focus:outline-none focus:ring-2 focus:ring-red-200 focus:border-red-400 transition-all"
                />
              </div>

              {/* Status filter */}
              <div className="flex items-center gap-1 bg-gray-100 rounded-xl p-1">
                {(['all', 'pending', 'approved', 'rejected', 'contacted'] as const).map(s => (
                  <button
                    key={s}
                    onClick={() => setStatusFilter(s)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
                      statusFilter === s
                        ? 'bg-white shadow text-gray-800'
                        : 'text-gray-500 hover:text-gray-700'
                    }`}
                  >
                    {s === 'all' ? 'Tous' : STATUS_CONFIG[s as RegStatus]?.label ?? s}
                  </button>
                ))}
              </div>

              {/* Discipline filter */}
              <div className="flex items-center gap-1 bg-gray-100 rounded-xl p-1">
                {(['all', 'kyorugi', 'poomsae', 'casse'] as const).map(d => (
                  <button
                    key={d}
                    onClick={() => setDisciplineFilter(d)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
                      disciplineFilter === d
                        ? 'bg-white shadow text-gray-800'
                        : 'text-gray-500 hover:text-gray-700'
                    }`}
                  >
                    {d === 'all' ? 'Toutes disciplines' : d.charAt(0).toUpperCase() + d.slice(1)}
                  </button>
                ))}
              </div>
            </div>

            {/* Bulk approve */}
            {pendingCount > 0 && statusFilter === 'pending' && (
              <button
                onClick={handleBulkApprove}
                disabled={submitting === 'bulk'}
                className="flex items-center gap-2 px-4 py-2 bg-green-600 text-white rounded-xl text-sm font-medium hover:bg-green-700 disabled:opacity-50 transition-colors shadow-sm"
              >
                <CheckCheck size={14} />
                {submitting === 'bulk' ? 'Traitement…' : `Tout approuver (${pendingCount})`}
              </button>
            )}
          </div>
        </div>

        {/* ── Registration List ── */}
        <div className="space-y-3">
          {loading ? (
            <div className="bg-white rounded-2xl border border-gray-100 p-12 flex items-center justify-center">
              <div className="flex flex-col items-center gap-3">
                <div className="w-8 h-8 border-4 border-red-600 border-t-transparent rounded-full animate-spin" />
                <span className="text-sm text-gray-500">Chargement des dossiers…</span>
              </div>
            </div>
          ) : filtered.length === 0 ? (
            <div className="bg-white rounded-2xl border border-gray-100 p-12 text-center">
              <FileText size={40} className="text-gray-300 mx-auto mb-3" />
              <p className="text-gray-500 font-medium">Aucun dossier trouvé</p>
              <p className="text-sm text-gray-400 mt-1">Modifiez vos filtres ou attendez de nouvelles inscriptions</p>
            </div>
          ) : (
            filtered.map(reg => {
              const isExpanded = expandedId === reg.id;
              const status = reg.registration_status ?? 'pending';
              const cfg = STATUS_CONFIG[status];
              const license = licenseRecords[reg.id];

              return (
                <div
                  key={reg.id}
                  className={`bg-white rounded-2xl border transition-all shadow-sm ${
                    isExpanded ? 'border-red-200 shadow-md' : 'border-gray-100 hover:border-gray-200'
                  }`}
                >
                  {/* ── Row header ── */}
                  <div
                    className="flex items-center gap-4 p-4 cursor-pointer select-none"
                    onClick={() => setExpandedId(isExpanded ? null : reg.id)}
                  >
                    {/* Avatar */}
                    <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-gray-100 to-gray-200 flex items-center justify-center flex-shrink-0">
                      <User size={18} className="text-gray-500" />
                    </div>

                    {/* Name + meta */}
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-semibold text-gray-900 text-sm">{reg.full_name}</span>
                        <StatusBadge status={status} />
                        {reg.discipline && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs bg-gray-100 text-gray-600 border border-gray-200">
                            {DISCIPLINE_ICONS[reg.discipline] ?? null}
                            {reg.discipline.charAt(0).toUpperCase() + reg.discipline.slice(1)}
                          </span>
                        )}
                        {license && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs bg-emerald-50 text-emerald-700 border border-emerald-200">
                            <Award size={11} />
                            {license.license_number}
                          </span>
                        )}
                        {license?.pdf_generated && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs bg-blue-50 text-blue-700 border border-blue-200">
                            <Download size={11} />PDF généré
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-3 mt-1 flex-wrap">
                        <span className="text-xs text-gray-500 flex items-center gap-1">
                          <Mail size={11} />{reg.email}
                        </span>
                        {reg.club_name && (
                          <span className="text-xs text-gray-500 flex items-center gap-1">
                            <Building2 size={11} />{reg.club_name}
                          </span>
                        )}
                        {reg.belt_grade && (
                          <span className="text-xs text-gray-500 flex items-center gap-1">
                            <Award size={11} />{reg.belt_grade}
                          </span>
                        )}
                        <span className="text-xs text-gray-400 flex items-center gap-1">
                          <Calendar size={11} />{formatDate(reg.created_at)}
                        </span>
                      </div>
                    </div>

                    {/* Expand icon */}
                    <div className="flex-shrink-0 text-gray-400">
                      {isExpanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                    </div>
                  </div>

                  {/* ── Expanded detail ── */}
                  {isExpanded && (
                    <div className="border-t border-gray-100 p-5">
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">

                        {/* Left: Athlete info */}
                        <div className="space-y-4">
                          <h3 className="text-xs font-semibold text-gray-400 uppercase tracking-wider">Informations Athlète</h3>
                          <div className="grid grid-cols-2 gap-3">
                            {[
                              { label: 'Nom complet', value: reg.full_name },
                              { label: 'Email', value: reg.email },
                              { label: 'Téléphone', value: reg.phone ?? '—' },
                              { label: 'Genre', value: GENDER_LABEL[reg.gender ?? ''] ?? reg.gender ?? '—' },
                              { label: 'Date de naissance', value: formatDate(reg.date_of_birth) },
                              { label: 'Âge', value: calcAge(reg.date_of_birth) },
                              { label: 'Ceinture', value: reg.belt_grade ?? '—' },
                              { label: 'Numéro de licence', value: reg.license_no ?? '—' },
                              { label: 'Club', value: reg.club_name ?? '—' },
                              { label: 'Discipline', value: reg.discipline ? reg.discipline.charAt(0).toUpperCase() + reg.discipline.slice(1) : '—' },
                              { label: 'Catégorie', value: reg.category ?? '—' },
                              { label: 'Classe de poids', value: reg.weight_class ?? '—' },
                              { label: 'Niveau compétition', value: reg.competition_level ?? '—' },
                              { label: 'Soumis le', value: formatDate(reg.created_at) },
                            ].map(({ label, value }) => (
                              <div key={label}>
                                <div className="text-xs text-gray-400">{label}</div>
                                <div className="text-sm font-medium text-gray-800 mt-0.5">{value}</div>
                              </div>
                            ))}
                          </div>

                          {reg.medical_cert_url && <div className="bg-gray-50 rounded-xl p-3 border border-gray-100 space-y-2">
                            <div className="text-sm font-semibold">Certificat médical · {reg.medical_cert_status ?? 'pending'}</div>
                            <div className="text-xs text-gray-600">Expiration : {formatDate(reg.medical_cert_expiry)}</div>
                            <SecureDocumentLink reference={reg.medical_cert_url} className="text-blue-600 text-sm hover:underline">Consulter la pièce</SecureDocumentLink>
                            <div className="flex gap-2">
                              <button type="button" className="text-xs px-3 py-2 rounded bg-green-100 text-green-800" onClick={() => reviewMedicalCertificate(reg,true)}>Valider</button>
                              <button type="button" className="text-xs px-3 py-2 rounded bg-red-100 text-red-800" onClick={() => reviewMedicalCertificate(reg,false)}>Rejeter</button>
                            </div>
                          </div>}
                          {reg.notes && (
                            <div className="bg-gray-50 rounded-xl p-3 border border-gray-100">
                              <div className="text-xs text-gray-400 mb-1">Notes du candidat</div>
                              <p className="text-sm text-gray-700">{reg.notes}</p>
                            </div>
                          )}

                          {reg.review_notes && (
                            <div className="bg-blue-50 rounded-xl p-3 border border-blue-100">
                              <div className="text-xs text-blue-500 mb-1">Notes de révision</div>
                              <p className="text-sm text-blue-800">{reg.review_notes}</p>
                            </div>
                          )}

                          {reg.rejection_reason && (
                            <div className="bg-red-50 rounded-xl p-3 border border-red-100">
                              <div className="text-xs text-red-500 mb-1">Motif de rejet</div>
                              <p className="text-sm text-red-800">{reg.rejection_reason}</p>
                            </div>
                          )}

                          {reg.reviewed_at && (
                            <div className="text-xs text-gray-400">
                              Révisé le {formatDate(reg.reviewed_at)}
                            </div>
                          )}

                          {/* ── License Record ── */}
                          {license && (
                            <div className="bg-emerald-50 rounded-xl p-4 border border-emerald-200 space-y-2">
                              <div className="flex items-center gap-2">
                                <Award size={15} className="text-emerald-600" />
                                <span className="text-sm font-semibold text-emerald-800">Licence Officielle</span>
                              </div>
                              <div className="grid grid-cols-2 gap-2">
                                <div>
                                  <div className="text-xs text-emerald-600">Numéro</div>
                                  <div className="text-sm font-bold text-emerald-900 font-mono">{license.license_number}</div>
                                </div>
                                <div>
                                  <div className="text-xs text-emerald-600">Statut</div>
                                  <div className="text-sm font-medium text-emerald-800 capitalize">{license.license_status}</div>
                                </div>
                                <div>
                                  <div className="text-xs text-emerald-600">Émise le</div>
                                  <div className="text-sm font-medium text-emerald-800">{formatDate(license.issued_at)}</div>
                                </div>
                                <div>
                                  <div className="text-xs text-emerald-600">Valide jusqu'au</div>
                                  <div className="text-sm font-medium text-emerald-800">{formatDate(license.valid_until)}</div>
                                </div>
                              </div>
                              {license.pdf_generated && license.pdf_generated_at && (
                                <div className="text-xs text-emerald-600 flex items-center gap-1">
                                  <Download size={11} />
                                  PDF généré le {formatDate(license.pdf_generated_at)}
                                </div>
                              )}
                            </div>
                          )}
                        </div>

                        {/* Right: Review panel */}
                        <div className="space-y-4">
                          <h3 className="text-xs font-semibold text-gray-400 uppercase tracking-wider">Décision Fédérale</h3>

                          {/* Review notes */}
                          <div>
                            <label className="text-xs font-medium text-gray-600 block mb-1.5">
                              Notes de révision (optionnel)
                            </label>
                            <textarea
                              rows={3}
                              placeholder="Commentaires internes sur ce dossier…"
                              value={reviewNotes[reg.id] ?? reg.review_notes ?? ''}
                              onChange={e => setReviewNotes(prev => ({ ...prev, [reg.id]: e.target.value }))}
                              className="w-full px-3 py-2.5 border border-gray-200 rounded-xl text-sm text-gray-800 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-red-200 focus:border-red-400 resize-none transition-all"
                            />
                          </div>

                          {/* Rejection reason */}
                          <div>
                            <label className="text-xs font-medium text-gray-600 block mb-1.5">
                              Motif de rejet <span className="text-gray-400">(requis si rejet)</span>
                            </label>
                            <textarea
                              rows={2}
                              placeholder="Expliquer la raison du rejet…"
                              value={rejectionReasons[reg.id] ?? reg.rejection_reason ?? ''}
                              onChange={e => setRejectionReasons(prev => ({ ...prev, [reg.id]: e.target.value }))}
                              className="w-full px-3 py-2.5 border border-gray-200 rounded-xl text-sm text-gray-800 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-red-200 focus:border-red-400 resize-none transition-all"
                            />
                          </div>

                          {/* Action buttons */}
                          <div className="flex flex-wrap gap-2 pt-1">
                            <button
                              onClick={() => handleReview(reg, 'approved')}
                              disabled={submitting === reg.id || status === 'approved'}
                              className="flex items-center gap-1.5 px-4 py-2 bg-green-600 text-white rounded-xl text-sm font-medium hover:bg-green-700 disabled:opacity-50 transition-colors shadow-sm"
                            >
                              <CheckCircle2 size={14} />
                              {status === 'approved' ? 'Déjà approuvé' : 'Approuver'}
                            </button>
                            <button
                              onClick={() => handleReview(reg, 'rejected')}
                              disabled={submitting === reg.id}
                              className="flex items-center gap-1.5 px-4 py-2 bg-red-600 text-white rounded-xl text-sm font-medium hover:bg-red-700 disabled:opacity-50 transition-colors shadow-sm"
                            >
                              <XCircle size={14} />
                              Rejeter
                            </button>
                            <button
                              onClick={() => handleReview(reg, 'contacted')}
                              disabled={submitting === reg.id}
                              className="flex items-center gap-1.5 px-4 py-2 bg-blue-600 text-white rounded-xl text-sm font-medium hover:bg-blue-700 disabled:opacity-50 transition-colors shadow-sm"
                            >
                              <Mail size={14} />
                              Contacté
                            </button>
                          </div>

                          {/* License generation panel */}
                          {status === 'approved' && (
                            <div className="border-t border-gray-100 pt-4 space-y-3">
                              <div className="text-xs font-semibold text-gray-400 uppercase tracking-wider">Gestion de Licence</div>

                              {!license ? (
                                <div className="flex items-center justify-between bg-amber-50 rounded-xl p-3 border border-amber-200">
                                  <div>
                                    <div className="text-sm font-medium text-amber-800">Licence non encore créée</div>
                                    <div className="text-xs text-amber-600 mt-0.5">Cliquez pour créer et enregistrer dans le registre</div>
                                  </div>
                                  <button
                                    onClick={() => handleGenerateLicense(reg)}
                                    disabled={submitting === `license-${reg.id}`}
                                    className="flex items-center gap-1.5 px-4 py-2 bg-emerald-600 text-white rounded-xl text-sm font-medium hover:bg-emerald-700 disabled:opacity-50 transition-colors shadow-sm"
                                  >
                                    <Award size={14} />
                                    {submitting === `license-${reg.id}` ? 'Création…' : 'Créer Licence'}
                                  </button>
                                </div>
                              ) : (
                                <div className="flex items-center justify-between bg-emerald-50 rounded-xl p-3 border border-emerald-200">
                                  <div>
                                    <div className="text-sm font-medium text-emerald-800">
                                      Licence <span className="font-mono font-bold">{license.license_number}</span>
                                    </div>
                                    <div className="text-xs text-emerald-600 mt-0.5">
                                      Valide jusqu'au {formatDate(license.valid_until)}
                                    </div>
                                  </div>
                                  <button
                                    onClick={() => handleGeneratePDF(reg)}
                                    disabled={submitting === `pdf-${reg.id}`}
                                    className="flex items-center gap-1.5 px-4 py-2 bg-blue-600 text-white rounded-xl text-sm font-medium hover:bg-blue-700 disabled:opacity-50 transition-colors shadow-sm"
                                  >
                                    <Download size={14} />
                                    {submitting === `pdf-${reg.id}` ? 'Génération…' : license.pdf_generated ? 'Re-télécharger PDF' : 'Télécharger PDF'}
                                  </button>
                                </div>
                              )}
                            </div>
                          )}

                          {submitting === reg.id && (
                            <div className="flex items-center gap-2 text-sm text-gray-500">
                              <div className="w-4 h-4 border-2 border-gray-400 border-t-transparent rounded-full animate-spin" />
                              Traitement en cours…
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* ── Footer count ── */}
        {!loading && filtered.length > 0 && (
          <div className="mt-4 text-center text-xs text-gray-400">
            {filtered.length} dossier{filtered.length > 1 ? 's' : ''} affiché{filtered.length > 1 ? 's' : ''}
          </div>
        )}
      </div>
    </div>
  );
}
