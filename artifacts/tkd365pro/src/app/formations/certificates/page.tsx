'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { Award, Search, Send, CheckCircle2, XCircle, Eye, ChevronDown, ChevronUp, Users, FileText, Mail, Loader2, GraduationCap,  } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { createClient } from '@/lib/supabase/client';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { COUNTRY_PROFILE } from '@/lib/countryProfile';

// ─── Types ────────────────────────────────────────────────────────────────────

type CertStatus = 'generated' | 'sent' | 'failed';

interface StageCertificate {
  id: string;
  stage_id: string;
  registration_id?: string;
  participant_name: string;
  participant_email?: string;
  club_name?: string;
  instructor: string;
  stage_title: string;
  stage_type: string;
  stage_level: string;
  start_date: string;
  end_date: string;
  location: string;
  certification_level?: string;
  certificate_number: string;
  status: CertStatus;
  generated_at?: string;
  sent_at?: string;
}

interface TechnicalStage {
  id: string;
  title: string;
  stage_type: string;
  level: string;
  status: string;
  start_date: string;
  end_date: string;
  location: string;
  instructor: string;
  certification_level?: string;
  registrationCount?: number;
}

interface StageRegistration {
  id: string;
  stage_id: string;
  participant_name: string;
  participant_email?: string;
  club_name?: string;
  status: string;
}

// ─── Config ───────────────────────────────────────────────────────────────────

const CERT_STATUS_CFG: Record<CertStatus, { label: string; color: string; bg: string; icon: React.ReactNode }> = {
  generated: { label: 'Générée',  color: 'text-blue-700',    bg: 'bg-blue-50 border-blue-200',    icon: <FileText size={11} /> },
  sent:      { label: 'Envoyée',  color: 'text-emerald-700', bg: 'bg-emerald-50 border-emerald-200', icon: <CheckCircle2 size={11} /> },
  failed:    { label: 'Échec',    color: 'text-red-700',     bg: 'bg-red-50 border-red-200',      icon: <XCircle size={11} /> },
};

function genCertNumber(stageId: string, regId: string): string {
  const ts = Date.now().toString(36).toUpperCase();
  const sid = stageId.slice(0, 4).toUpperCase();
  const rid = regId.slice(0, 4).toUpperCase();
  return `TKD-${sid}-${rid}-${ts}`;
}

// ─── Component ────────────────────────────────────────────────────────────────

export default function StageCertificatesPage() {
  const { user } = useAuth();
  const supabase = createClient();
  const { showToast, toasts, removeToast } = useToast();

  const [stages, setStages] = useState<TechnicalStage[]>([]);
  const [selectedStage, setSelectedStage] = useState<TechnicalStage | null>(null);
  const [registrations, setRegistrations] = useState<StageRegistration[]>([]);
  const [certificates, setCertificates] = useState<StageCertificate[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingRegs, setLoadingRegs] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [sendingId, setSendingId] = useState<string | null>(null);
  const [sendingAll, setSendingAll] = useState(false);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<CertStatus | 'all'>('all');
  const [expandedStage, setExpandedStage] = useState<string | null>(null);
  const [previewCert, setPreviewCert] = useState<StageCertificate | null>(null);

  // ─── Load completed stages ─────────────────────────────────────────────────

  const loadStages = useCallback(async () => {
    setLoading(true);
    const { data, error } = await supabase
      .from('technical_stages')
      .select('id, title, stage_type, level, status, start_date, end_date, location, instructor, certification_level')
      .eq('status', 'terminé')
      .order('end_date', { ascending: false });

    if (error) {
      showToast('Erreur lors du chargement des stages', 'error');
    } else {
      // Count registrations per stage
      const stagesWithCount = await Promise.all(
        (data || []).map(async (s) => {
          const { count } = await supabase
            .from('stage_registrations')
            .select('id', { count: 'exact', head: true })
            .eq('stage_id', s.id)
            .in('status', ['présent', 'confirmé']);
          return { ...s, registrationCount: count ?? 0 };
        })
      );
      setStages(stagesWithCount);
    }
    setLoading(false);
  }, [supabase, showToast]);

  useEffect(() => { loadStages(); }, [loadStages]);

  // ─── Load registrations + certificates for selected stage ─────────────────

  const loadStageDetails = useCallback(async (stage: TechnicalStage) => {
    setLoadingRegs(true);
    setSelectedStage(stage);
    setExpandedStage(stage.id);

    const [regsResult, certsResult] = await Promise.all([
      supabase
        .from('stage_registrations')
        .select('id, stage_id, participant_name, participant_email, club_name, status')
        .eq('stage_id', stage.id)
        .in('status', ['présent', 'confirmé']),
      supabase
        .from('stage_certificates')
        .select('*')
        .eq('stage_id', stage.id)
        .order('generated_at', { ascending: false }),
    ]);

    setRegistrations(regsResult.data || []);
    setCertificates(certsResult.data || []);
    setLoadingRegs(false);
  }, [supabase]);

  // ─── Generate certificates for all present participants ───────────────────

  const generateCertificates = useCallback(async () => {
    if (!selectedStage) return;
    setGenerating(true);

    const existingRegIds = new Set(certificates.map((c) => c.registration_id));
    const toGenerate = registrations.filter((r) => !existingRegIds.has(r.id));

    if (toGenerate.length === 0) {
      showToast('Toutes les attestations ont déjà été générées', 'info');
      setGenerating(false);
      return;
    }

    const newCerts: Omit<StageCertificate, 'id' | 'generated_at' | 'sent_at'>[] = toGenerate.map((reg) => ({
      stage_id: selectedStage.id,
      registration_id: reg.id,
      participant_name: reg.participant_name,
      participant_email: reg.participant_email || '',
      club_name: reg.club_name || '',
      instructor: selectedStage.instructor,
      stage_title: selectedStage.title,
      stage_type: selectedStage.stage_type,
      stage_level: selectedStage.level,
      start_date: selectedStage.start_date,
      end_date: selectedStage.end_date,
      location: selectedStage.location,
      certification_level: selectedStage.certification_level || '',
      certificate_number: genCertNumber(selectedStage.id, reg.id),
      status: 'generated' as CertStatus,
      created_by: user?.id || null,
    }));

    const { error } = await supabase.from('stage_certificates').insert(newCerts);

    if (error) {
      showToast(`Erreur lors de la génération : ${error.message}`, 'error');
    } else {
      showToast(`${toGenerate.length} attestation(s) générée(s) avec succès`, 'success');
      await loadStageDetails(selectedStage);
    }
    setGenerating(false);
  }, [selectedStage, registrations, certificates, supabase, user, showToast, loadStageDetails]);

  // ─── Send single certificate ───────────────────────────────────────────────

  const sendCertificate = useCallback(async (cert: StageCertificate) => {
    if (!cert.participant_email) {
      showToast('Aucun email pour ce participant', 'error');
      return;
    }
    setSendingId(cert.id);

    const res = await fetch('/api/email/stage-certificate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        certificateId: cert.id,
        participantName: cert.participant_name,
        participantEmail: cert.participant_email,
        clubName: cert.club_name,
        instructor: cert.instructor,
        stageTitle: cert.stage_title,
        stageType: cert.stage_type,
        stageLevel: cert.stage_level,
        startDate: cert.start_date,
        endDate: cert.end_date,
        location: cert.location,
        certificationLevel: cert.certification_level,
        certificateNumber: cert.certificate_number,
      }),
    });

    const json = await res.json();
    if (json.success) {
      showToast(`Attestation envoyée à ${cert.participant_email}`, 'success');
      if (selectedStage) await loadStageDetails(selectedStage);
    } else {
      showToast(`Échec d'envoi : ${json.error}`, 'error');
    }
    setSendingId(null);
  }, [selectedStage, showToast, loadStageDetails]);

  // ─── Send all unsent certificates ─────────────────────────────────────────

  const sendAllCertificates = useCallback(async () => {
    const unsent = certificates.filter((c) => c.status !== 'sent' && c.participant_email);
    if (unsent.length === 0) {
      showToast('Toutes les attestations ont déjà été envoyées', 'info');
      return;
    }
    setSendingAll(true);
    let successCount = 0;
    let failCount = 0;

    for (const cert of unsent) {
      const res = await fetch('/api/email/stage-certificate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          certificateId: cert.id,
          participantName: cert.participant_name,
          participantEmail: cert.participant_email,
          clubName: cert.club_name,
          instructor: cert.instructor,
          stageTitle: cert.stage_title,
          stageType: cert.stage_type,
          stageLevel: cert.stage_level,
          startDate: cert.start_date,
          endDate: cert.end_date,
          location: cert.location,
          certificationLevel: cert.certification_level,
          certificateNumber: cert.certificate_number,
        }),
      });
      const json = await res.json();
      if (json.success) successCount++;
      else failCount++;
    }

    showToast(`${successCount} envoyée(s)${failCount > 0 ? `, ${failCount} échec(s)` : ''}`, successCount > 0 ? 'success' : 'error');
    if (selectedStage) await loadStageDetails(selectedStage);
    setSendingAll(false);
  }, [certificates, selectedStage, showToast, loadStageDetails]);

  // ─── Filtered certificates ─────────────────────────────────────────────────

  const filteredCerts = certificates.filter((c) => {
    const matchSearch = !search ||
      c.participant_name.toLowerCase().includes(search.toLowerCase()) ||
      c.participant_email?.toLowerCase().includes(search.toLowerCase()) ||
      c.club_name?.toLowerCase().includes(search.toLowerCase()) ||
      c.certificate_number.toLowerCase().includes(search.toLowerCase());
    const matchStatus = statusFilter === 'all' || c.status === statusFilter;
    return matchSearch && matchStatus;
  });

  const sentCount = certificates.filter((c) => c.status === 'sent').length;
  const generatedCount = certificates.filter((c) => c.status === 'generated').length;
  const failedCount = certificates.filter((c) => c.status === 'failed').length;

  // ─── Render ────────────────────────────────────────────────────────────────

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <div className="max-w-7xl mx-auto px-4 py-8">
        {/* Header */}
        <div className="mb-8">
          <div className="flex items-center gap-3 mb-2">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-amber-500 to-orange-600 flex items-center justify-center shadow-sm">
              <Award size={20} className="text-white" />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-slate-800">Attestations de Stage</h1>
              <p className="text-sm text-slate-500">Génération et envoi automatique des attestations PDF de fin de stage</p>
            </div>
          </div>
        </div>

        {/* Stage list */}
        {loading ? (
          <div className="flex items-center justify-center py-20">
            <Loader2 size={32} className="animate-spin text-blue-500" />
          </div>
        ) : stages.length === 0 ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center">
            <GraduationCap size={48} className="mx-auto text-slate-300 mb-4" />
            <p className="text-slate-500 font-medium">Aucun stage terminé</p>
            <p className="text-sm text-slate-400 mt-1">Les attestations sont disponibles pour les stages avec le statut « Terminé »</p>
          </div>
        ) : (
          <div className="space-y-4">
            {stages.map((stage) => {
              const isExpanded = expandedStage === stage.id;
              return (
                <div key={stage.id} className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-sm">
                  {/* Stage header row */}
                  <button
                    onClick={() => isExpanded ? setExpandedStage(null) : loadStageDetails(stage)}
                    className="w-full flex items-center justify-between px-6 py-4 hover:bg-slate-50 transition-colors text-left"
                  >
                    <div className="flex items-center gap-4">
                      <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-blue-500 to-indigo-600 flex items-center justify-center flex-shrink-0">
                        <GraduationCap size={18} className="text-white" />
                      </div>
                      <div>
                        <p className="font-semibold text-slate-800">{stage.title}</p>
                        <div className="flex items-center gap-3 mt-0.5">
                          <span className="text-xs text-slate-500">{stage.stage_type} — {stage.level}</span>
                          <span className="text-xs text-slate-400">•</span>
                          <span className="text-xs text-slate-500">{stage.start_date} → {stage.end_date}</span>
                          <span className="text-xs text-slate-400">•</span>
                          <span className="text-xs text-slate-500">{stage.location}</span>
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-4">
                      <div className="flex items-center gap-1.5 text-xs text-slate-500">
                        <Users size={13} />
                        <span>{stage.registrationCount} participant(s)</span>
                      </div>
                      {isExpanded ? <ChevronUp size={16} className="text-slate-400" /> : <ChevronDown size={16} className="text-slate-400" />}
                    </div>
                  </button>

                  {/* Expanded content */}
                  {isExpanded && (
                    <div className="border-t border-slate-100 px-6 py-5">
                      {loadingRegs ? (
                        <div className="flex items-center justify-center py-8">
                          <Loader2 size={24} className="animate-spin text-blue-500" />
                        </div>
                      ) : (
                        <>
                          {/* Stats + actions bar */}
                          <div className="flex flex-wrap items-center justify-between gap-4 mb-5">
                            <div className="flex items-center gap-3">
                              <div className="flex items-center gap-1.5 px-3 py-1.5 bg-blue-50 rounded-lg border border-blue-100">
                                <FileText size={13} className="text-blue-600" />
                                <span className="text-xs font-semibold text-blue-700">{generatedCount} générée(s)</span>
                              </div>
                              <div className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-50 rounded-lg border border-emerald-100">
                                <CheckCircle2 size={13} className="text-emerald-600" />
                                <span className="text-xs font-semibold text-emerald-700">{sentCount} envoyée(s)</span>
                              </div>
                              {failedCount > 0 && (
                                <div className="flex items-center gap-1.5 px-3 py-1.5 bg-red-50 rounded-lg border border-red-100">
                                  <XCircle size={13} className="text-red-600" />
                                  <span className="text-xs font-semibold text-red-700">{failedCount} échec(s)</span>
                                </div>
                              )}
                            </div>
                            <div className="flex items-center gap-2">
                              <button
                                onClick={generateCertificates}
                                disabled={generating || registrations.length === 0}
                                className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white text-sm font-semibold rounded-xl hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                              >
                                {generating ? <Loader2 size={14} className="animate-spin" /> : <Award size={14} />}
                                Générer les attestations
                              </button>
                              <button
                                onClick={sendAllCertificates}
                                disabled={sendingAll || certificates.length === 0}
                                className="flex items-center gap-2 px-4 py-2 bg-emerald-600 text-white text-sm font-semibold rounded-xl hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                              >
                                {sendingAll ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
                                Envoyer tout
                              </button>
                            </div>
                          </div>

                          {/* Filters */}
                          {certificates.length > 0 && (
                            <div className="flex items-center gap-3 mb-4">
                              <div className="relative flex-1 max-w-xs">
                                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                                <input
                                  type="text"
                                  placeholder="Rechercher un participant..."
                                  value={search}
                                  onChange={(e) => setSearch(e.target.value)}
                                  className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500"
                                />
                              </div>
                              <div className="flex items-center gap-1.5">
                                {(['all', 'generated', 'sent', 'failed'] as const).map((s) => (
                                  <button
                                    key={s}
                                    onClick={() => setStatusFilter(s)}
                                    className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors ${
                                      statusFilter === s
                                        ? 'bg-slate-800 text-white' :'bg-slate-100 text-slate-600 hover:bg-slate-200'
                                    }`}
                                  >
                                    {s === 'all' ? 'Tous' : CERT_STATUS_CFG[s].label}
                                  </button>
                                ))}
                              </div>
                            </div>
                          )}

                          {/* Certificates table */}
                          {certificates.length === 0 ? (
                            <div className="text-center py-10 bg-slate-50 rounded-xl border border-dashed border-slate-200">
                              <Award size={32} className="mx-auto text-slate-300 mb-2" />
                              <p className="text-sm text-slate-500">Aucune attestation générée</p>
                              <p className="text-xs text-slate-400 mt-1">Cliquez sur « Générer les attestations » pour créer les attestations des {registrations.length} participant(s)</p>
                            </div>
                          ) : filteredCerts.length === 0 ? (
                            <div className="text-center py-8 text-slate-400 text-sm">Aucun résultat pour cette recherche</div>
                          ) : (
                            <div className="overflow-x-auto rounded-xl border border-slate-200">
                              <table className="w-full text-sm">
                                <thead>
                                  <tr className="bg-slate-50 border-b border-slate-200">
                                    <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Participant</th>
                                    <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Club</th>
                                    <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">N° Attestation</th>
                                    <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Statut</th>
                                    <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Envoyé le</th>
                                    <th className="text-right px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Actions</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                  {filteredCerts.map((cert) => {
                                    const cfg = CERT_STATUS_CFG[cert.status];
                                    const isSending = sendingId === cert.id;
                                    return (
                                      <tr key={cert.id} className="hover:bg-slate-50 transition-colors">
                                        <td className="px-4 py-3">
                                          <p className="font-medium text-slate-800">{cert.participant_name}</p>
                                          {cert.participant_email && (
                                            <p className="text-xs text-slate-400 mt-0.5">{cert.participant_email}</p>
                                          )}
                                        </td>
                                        <td className="px-4 py-3 text-slate-600 text-xs">{cert.club_name || '—'}</td>
                                        <td className="px-4 py-3">
                                          <span className="font-mono text-xs text-slate-600 bg-slate-100 px-2 py-0.5 rounded">{cert.certificate_number}</span>
                                        </td>
                                        <td className="px-4 py-3">
                                          <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold border ${cfg.bg} ${cfg.color}`}>
                                            {cfg.icon}
                                            {cfg.label}
                                          </span>
                                        </td>
                                        <td className="px-4 py-3 text-xs text-slate-500">
                                          {cert.sent_at
                                            ? new Date(cert.sent_at).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' })
                                            : '—'}
                                        </td>
                                        <td className="px-4 py-3">
                                          <div className="flex items-center justify-end gap-2">
                                            <button
                                              onClick={() => setPreviewCert(cert)}
                                              className="p-1.5 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
                                              title="Aperçu"
                                            >
                                              <Eye size={14} />
                                            </button>
                                            <button
                                              onClick={() => sendCertificate(cert)}
                                              disabled={isSending || !cert.participant_email}
                                              className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 text-white text-xs font-semibold rounded-lg hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                                              title={cert.participant_email ? 'Envoyer par email' : 'Aucun email'}
                                            >
                                              {isSending ? <Loader2 size={12} className="animate-spin" /> : <Mail size={12} />}
                                              {cert.status === 'sent' ? 'Renvoyer' : 'Envoyer'}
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
                        </>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Preview Modal */}
      {previewCert && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
              <div className="flex items-center gap-2">
                <Award size={18} className="text-amber-500" />
                <h3 className="font-semibold text-slate-800">Aperçu de l'attestation</h3>
              </div>
              <button onClick={() => setPreviewCert(null)} className="p-1.5 hover:bg-slate-100 rounded-lg transition-colors">
                <XCircle size={18} className="text-slate-400" />
              </button>
            </div>
            <div className="p-6 space-y-4">
              {/* Certificate preview card */}
              <div className="border-4 border-slate-800 rounded-lg overflow-hidden">
                <div className="bg-gradient-to-r from-slate-800 to-blue-900 px-6 py-4 text-center">
                  <p className="text-white font-black text-xl tracking-widest">🥋 TKD365 pro</p>
                  <p className="text-blue-300 text-xs tracking-widest mt-1">{COUNTRY_PROFILE.federation.name.toUpperCase()}</p>
                </div>
                <div className="bg-amber-50 px-6 py-3 text-center border-b border-amber-200">
                  <p className="text-xs text-amber-700 tracking-widest uppercase font-semibold">Attestation Officielle de Participation</p>
                </div>
                <div className="bg-white px-6 py-5 text-center">
                  <p className="text-sm text-slate-500 mb-1">La {COUNTRY_PROFILE.federation.name} certifie que</p>
                  <p className="text-2xl font-bold text-slate-800 border-b-2 border-t-2 border-slate-800 py-2 my-2">{previewCert.participant_name}</p>
                  {previewCert.club_name && <p className="text-sm text-slate-500 mb-2">{previewCert.club_name}</p>}
                  <p className="text-sm text-slate-500 mb-2">a participé et complété avec succès le stage technique</p>
                  <div className="bg-blue-50 border border-blue-200 rounded-lg px-4 py-3 mb-4">
                    <p className="text-lg font-bold text-blue-800">{previewCert.stage_title}</p>
                    <p className="text-xs text-blue-600 mt-1">{previewCert.stage_type} — Niveau {previewCert.stage_level}</p>
                  </div>
                  <div className="grid grid-cols-2 gap-3 text-left text-sm mb-4">
                    <div className="bg-slate-50 rounded-lg p-3">
                      <p className="text-xs text-slate-400 uppercase tracking-wide mb-1">📅 Dates</p>
                      <p className="font-semibold text-slate-700">{previewCert.start_date} → {previewCert.end_date}</p>
                    </div>
                    <div className="bg-slate-50 rounded-lg p-3">
                      <p className="text-xs text-slate-400 uppercase tracking-wide mb-1">📍 Lieu</p>
                      <p className="font-semibold text-slate-700">{previewCert.location}</p>
                    </div>
                    <div className="bg-slate-50 rounded-lg p-3">
                      <p className="text-xs text-slate-400 uppercase tracking-wide mb-1">👨‍🏫 Formateur</p>
                      <p className="font-semibold text-slate-700">{previewCert.instructor}</p>
                    </div>
                    <div className="bg-slate-50 rounded-lg p-3">
                      <p className="text-xs text-slate-400 uppercase tracking-wide mb-1">🏅 Certification</p>
                      <p className="font-semibold text-slate-700">{previewCert.certification_level || 'Participation'}</p>
                    </div>
                  </div>
                  <div className="flex items-center justify-between pt-3 border-t border-slate-200">
                    <div className="text-left">
                      <p className="text-xs text-slate-400">Le Formateur</p>
                      <p className="text-sm font-semibold text-slate-700">{previewCert.instructor}</p>
                    </div>
                    <div className="w-16 h-16 rounded-full border-2 border-slate-800 bg-blue-50 flex items-center justify-center">
                      <span className="text-2xl">🥋</span>
                    </div>
                    <div className="text-right">
                      <p className="text-xs text-slate-400">Le Président</p>
                      <p className="text-sm font-semibold text-slate-700">{COUNTRY_PROFILE.federation.acronym}</p>
                    </div>
                  </div>
                </div>
                <div className="bg-slate-800 px-6 py-2 text-center">
                  <p className="text-blue-300 text-xs font-mono">N° {previewCert.certificate_number}</p>
                </div>
              </div>

              {/* Actions */}
              <div className="flex items-center justify-end gap-3 pt-2">
                <button onClick={() => setPreviewCert(null)} className="px-4 py-2 text-sm text-slate-600 hover:bg-slate-100 rounded-xl transition-colors">
                  Fermer
                </button>
                <button
                  onClick={() => { sendCertificate(previewCert); setPreviewCert(null); }}
                  disabled={!previewCert.participant_email}
                  className="flex items-center gap-2 px-4 py-2 bg-emerald-600 text-white text-sm font-semibold rounded-xl hover:bg-emerald-700 disabled:opacity-50 transition-colors"
                >
                  <Mail size={14} />
                  Envoyer par email
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
