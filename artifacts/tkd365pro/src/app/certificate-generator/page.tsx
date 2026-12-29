'use client';
import { withStandardFooterText } from '@/lib/footerBranding';
import React, { useState, useRef, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { COUNTRY_PROFILE } from '@/lib/countryProfile';
import { ToastContainer, useToast } from '@/components/ui/Toast';
import { useStaffGuard } from '@/hooks/useStaffGuard';
import { Award, Medal, Users, Eye, RefreshCw, Palette, Type, CheckCircle2, Loader2, AlignCenter, AlignLeft, AlignRight, Star, Shield, Trophy, FileDown } from 'lucide-react';

export const dynamic = 'force-dynamic';

// ─── Types ────────────────────────────────────────────────────────────────────

type CertType = 'belt_promotion' | 'competition_medal' | 'tournament_participation';

interface BrandingConfig {
  federationName: string;
  primaryColor: string;
  accentColor: string;
  logoText: string;
  footerText: string;
  signatureTitle: string;
  signatureName: string;
  textAlign: 'left' | 'center' | 'right';
}

interface CertificateData {
  recipientName: string;
  certType: CertType;
  // Belt promotion
  fromBelt?: string;
  toBelt?: string;
  promotionDate?: string;
  dojang?: string;
  // Competition medal
  competitionName?: string;
  category?: string;
  rank?: string;
  medalType?: string;
  competitionDate?: string;
  location?: string;
  // Tournament participation
  tournamentName?: string;
  discipline?: string;
  participationDate?: string;
  tournamentLocation?: string;
  clubName?: string;
}

// ─── Constants ────────────────────────────────────────────────────────────────

const BELT_COLORS: Record<string, string> = {
  'Blanche': '#ffffff',
  'Jaune': '#fbbf24',
  'Orange': '#f97316',
  'Verte': '#22c55e',
  'Bleue': '#3b82f6',
  'Rouge': '#ef4444',
  'Noire 1er Dan': '#1f2937',
  'Noire 2e Dan': '#1f2937',
  'Noire 3e Dan': '#1f2937',
  'Noire 4e Dan': '#1f2937',
  'Noire 5e Dan': '#1f2937',
};

const BELTS = Object.keys(BELT_COLORS);

const MEDAL_TYPES = ['Or', 'Argent', 'Bronze'];
const RANKS = ['1ère place', '2ème place', '3ème place', '4ème place', '5ème place'];
const DISCIPLINES = ['Kyorugi', 'Poomsae', 'Cassé', 'Démonstration'];

const DEFAULT_BRANDING: BrandingConfig = {
  federationName: COUNTRY_PROFILE.federation.name,
  primaryColor: '#1e3a5f',
  accentColor: '#f97316',
  logoText: 'TKD365 pro',
  footerText: 'Ce certificat est délivré en reconnaissance des accomplissements exceptionnels dans la pratique du Taekwondo.',
  signatureTitle: 'Président de la Fédération',
  signatureName: '',
  textAlign: 'center',
};

const CERT_TYPE_LABELS: Record<CertType, string> = {
  belt_promotion: 'Promotion de Ceinture',
  competition_medal: 'Médaille de Compétition',
  tournament_participation: 'Participation Tournoi',
};

const CERT_TYPE_ICONS: Record<CertType, React.ReactNode> = {
  belt_promotion: <Award size={18} />,
  competition_medal: <Medal size={18} />,
  tournament_participation: <Users size={18} />,
};

// ─── PDF Generation ────────────────────────────────────────────────────────────

async function generateCertificatePDF(data: CertificateData, branding: BrandingConfig): Promise<void> {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const margin = 15;

  // ── Background & border ──
  doc.setFillColor(255, 255, 255);
  doc.rect(0, 0, pageW, pageH, 'F');

  // Primary color border
  const [pr, pg, pb] = hexToRgb(branding.primaryColor);
  const [ar, ag, ab] = hexToRgb(branding.accentColor);

  doc.setDrawColor(pr, pg, pb);
  doc.setLineWidth(3);
  doc.rect(8, 8, pageW - 16, pageH - 16, 'S');
  doc.setLineWidth(0.5);
  doc.rect(11, 11, pageW - 22, pageH - 22, 'S');

  // Top accent bar
  doc.setFillColor(pr, pg, pb);
  doc.rect(0, 0, pageW, 6, 'F');
  doc.setFillColor(ar, ag, ab);
  doc.rect(0, pageH - 4, pageW, 4, 'F');

  // Corner decorations
  const cornerSize = 12;
  doc.setDrawColor(ar, ag, ab);
  doc.setLineWidth(1.5);
  [[margin, margin], [pageW - margin, margin], [margin, pageH - margin], [pageW - margin, pageH - margin]].forEach(([cx, cy]) => {
    const dx = cx === margin ? 1 : -1;
    const dy = cy === margin ? 1 : -1;
    doc.line(cx, cy, cx + dx * cornerSize, cy);
    doc.line(cx, cy, cx, cy + dy * cornerSize);
  });

  // ── Header ──
  let y = 22;
  doc.setTextColor(120, 120, 120);
  doc.setFontSize(7);
  doc.setFont('helvetica', 'bold');
  doc.text(branding.logoText || 'TKD365 pro', pageW / 2, 13, { align: 'center' });
  doc.setTextColor(pr, pg, pb);
  doc.setFontSize(8);
  doc.setFont('helvetica', 'bold');
  doc.text(branding.federationName.toUpperCase(), pageW / 2, y, { align: 'center' });

  y += 5;
  doc.setDrawColor(ar, ag, ab);
  doc.setLineWidth(1);
  doc.line(pageW / 2 - 20, y, pageW / 2 + 20, y);

  y += 7;
  doc.setFontSize(22);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(pr, pg, pb);
  doc.text('CERTIFICAT', pageW / 2, y, { align: 'center' });

  y += 6;
  doc.setFontSize(9);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(ar, ag, ab);
  doc.text(CERT_TYPE_LABELS[data.certType].toUpperCase(), pageW / 2, y, { align: 'center' });

  // ── Recipient ──
  y += 10;
  doc.setFontSize(9);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(120, 120, 120);
  doc.text('DÉCERNÉ À', pageW / 2, y, { align: 'center' });

  y += 7;
  doc.setFontSize(20);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(pr, pg, pb);
  doc.text(data.recipientName, pageW / 2, y, { align: 'center' });

  // ── Body by cert type ──
  y += 8;
  doc.setFontSize(10);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(60, 60, 60);

  if (data.certType === 'belt_promotion') {
    doc.text('est promu(e) au grade de', pageW / 2, y, { align: 'center' });
    y += 8;
    doc.setFontSize(14);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(pr, pg, pb);
    doc.text(data.toBelt || 'Ceinture Noire', pageW / 2, y, { align: 'center' });
    if (data.fromBelt) {
      y += 5;
      doc.setFontSize(9);
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(120, 120, 120);
      doc.text(`Ceinture précédente : ${data.fromBelt}`, pageW / 2, y, { align: 'center' });
    }
    if (data.dojang) { y += 4; doc.text(`Dojang : ${data.dojang}`, pageW / 2, y, { align: 'center' }); }
    if (data.promotionDate) { y += 4; doc.text(`Date : ${data.promotionDate}`, pageW / 2, y, { align: 'center' }); }
  } else if (data.certType === 'competition_medal') {
    doc.text('a remporté la', pageW / 2, y, { align: 'center' });
    y += 8;
    doc.setFontSize(14);
    doc.setFont('helvetica', 'bold');
    const medalEmoji = data.medalType === 'Or' ? '🥇' : data.medalType === 'Argent' ? '🥈' : '🥉';
    doc.setTextColor(ar, ag, ab);
    doc.text(`${medalEmoji} Médaille ${data.medalType || 'de Compétition'}`, pageW / 2, y, { align: 'center' });
    if (data.rank) { y += 5; doc.setFontSize(9); doc.setFont('helvetica', 'normal'); doc.setTextColor(120, 120, 120); doc.text(data.rank, pageW / 2, y, { align: 'center' }); }
    if (data.competitionName) { y += 5; doc.setFontSize(10); doc.setFont('helvetica', 'bold'); doc.setTextColor(pr, pg, pb); doc.text(data.competitionName, pageW / 2, y, { align: 'center' }); }
    if (data.category) { y += 4; doc.setFontSize(9); doc.setFont('helvetica', 'normal'); doc.setTextColor(120, 120, 120); doc.text(`Catégorie : ${data.category}`, pageW / 2, y, { align: 'center' }); }
    if (data.competitionDate) { y += 4; doc.text(`Date : ${data.competitionDate}`, pageW / 2, y, { align: 'center' }); }
    if (data.location) { y += 4; doc.text(`Lieu : ${data.location}`, pageW / 2, y, { align: 'center' }); }
  } else {
    doc.text('a participé au tournoi', pageW / 2, y, { align: 'center' });
    y += 8;
    doc.setFontSize(13);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(pr, pg, pb);
    doc.text(data.tournamentName || 'Tournoi de Taekwondo', pageW / 2, y, { align: 'center' });
    if (data.discipline) { y += 5; doc.setFontSize(9); doc.setFont('helvetica', 'normal'); doc.setTextColor(120, 120, 120); doc.text(`Discipline : ${data.discipline}`, pageW / 2, y, { align: 'center' }); }
    if (data.clubName) { y += 4; doc.text(`Club : ${data.clubName}`, pageW / 2, y, { align: 'center' }); }
    if (data.participationDate) { y += 4; doc.text(`Date : ${data.participationDate}`, pageW / 2, y, { align: 'center' }); }
    if (data.tournamentLocation) { y += 4; doc.text(`Lieu : ${data.tournamentLocation}`, pageW / 2, y, { align: 'center' }); }
  }

  // ── Divider ──
  y += 8;
  doc.setDrawColor(pr, pg, pb);
  doc.setLineWidth(0.3);
  doc.setLineDashPattern([2, 2], 0);
  doc.line(margin + 20, y, pageW - margin - 20, y);
  doc.setLineDashPattern([], 0);

  // ── Footer text ──
  y += 6;
  doc.setFontSize(7);
  doc.setFont('helvetica', 'italic');
  doc.setTextColor(150, 150, 150);
  const footerLines = doc.splitTextToSize(withStandardFooterText(branding.footerText), pageW - margin * 4);
  doc.text(footerLines, pageW / 2, y, { align: 'center' });

  // ── Signatures ──
  y = pageH - 28;
  const sigW = 45;
  const sig1X = pageW / 2 - sigW - 10;
  const sig2X = pageW / 2 + 10;

  doc.setDrawColor(180, 180, 180);
  doc.setLineWidth(0.5);
  doc.line(sig1X, y, sig1X + sigW, y);
  doc.line(sig2X, y, sig2X + sigW, y);

  doc.setFontSize(7);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(pr, pg, pb);
  doc.text(branding.signatureName, sig1X + sigW / 2, y + 4, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(120, 120, 120);
  doc.text(branding.signatureTitle, sig1X + sigW / 2, y + 8, { align: 'center' });

  doc.setFont('helvetica', 'bold');
  doc.setTextColor(pr, pg, pb);
  doc.text("Date d'émission", sig2X + sigW / 2, y + 4, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(120, 120, 120);
  doc.text(new Date().toLocaleDateString('fr-FR'), sig2X + sigW / 2, y + 8, { align: 'center' });

  doc.setFontSize(12);
  doc.setTextColor(180, 45, 45);
  doc.text("BROUILLON NON CERTIFIE", pageW / 2, pageH - 12, { align: "center" });
  // ── Save ──
  const filename = `certificat_${data.recipientName.replace(/\s+/g, '_')}_${data.certType}.pdf`;
  doc.save(filename);
}

function hexToRgb(hex: string): [number, number, number] {
  const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
  return result ? [parseInt(result[1], 16), parseInt(result[2], 16), parseInt(result[3], 16)] : [30, 58, 95];
}

// ─── Certificate Preview Component ────────────────────────────────────────────

function CertificatePreview({ data, branding }: { data: CertificateData; branding: BrandingConfig }) {
  const alignClass = branding.textAlign === 'center' ? 'text-center' : branding.textAlign === 'right' ? 'text-right' : 'text-left';

  const renderBody = () => {
    if (data.certType === 'belt_promotion') {
      return (
        <>
          <p className="text-sm mb-2" style={{ color: branding.primaryColor }}>
            est promu(e) au grade de
          </p>
          <div className="my-4 flex items-center justify-center gap-4">
            {data.fromBelt && (
              <>
                <div className="flex flex-col items-center gap-1">
                  <div className="w-10 h-3 rounded-full border border-gray-300" style={{ backgroundColor: BELT_COLORS[data.fromBelt] ?? '#ccc' }} />
                  <span className="text-xs text-gray-500">{data.fromBelt}</span>
                </div>
                <span className="text-gray-400 text-lg">→</span>
              </>
            )}
            <div className="flex flex-col items-center gap-1">
              <div className="w-14 h-4 rounded-full border-2 border-gray-400" style={{ backgroundColor: BELT_COLORS[data.toBelt ?? ''] ?? '#1f2937' }} />
              <span className="text-sm font-700" style={{ color: branding.primaryColor }}>{data.toBelt || 'Ceinture Noire'}</span>
            </div>
          </div>
          {data.dojang && <p className="text-xs text-gray-500 mt-1">Dojang : {data.dojang}</p>}
          {data.promotionDate && <p className="text-xs text-gray-500">Date : {data.promotionDate}</p>}
        </>
      );
    }

    if (data.certType === 'competition_medal') {
      const medalColors: Record<string, string> = { Or: '#f59e0b', Argent: '#9ca3af', Bronze: '#b45309' };
      const medalColor = medalColors[data.medalType ?? ''] ?? branding.accentColor;
      return (
        <>
          <p className="text-sm mb-2" style={{ color: branding.primaryColor }}>
            a remporté la
          </p>
          <div className="my-3 flex items-center justify-center gap-2">
            <div className="w-12 h-12 rounded-full flex items-center justify-center text-white text-lg font-800 shadow-md" style={{ backgroundColor: medalColor }}>
              {data.medalType === 'Or' ? '🥇' : data.medalType === 'Argent' ? '🥈' : '🥉'}
            </div>
            <div>
              <p className="font-800 text-base" style={{ color: medalColor }}>Médaille {data.medalType || 'de Compétition'}</p>
              <p className="text-xs text-gray-500">{data.rank || '1ère place'}</p>
            </div>
          </div>
          {data.competitionName && <p className="text-sm font-600" style={{ color: branding.primaryColor }}>{data.competitionName}</p>}
          {data.category && <p className="text-xs text-gray-500">Catégorie : {data.category}</p>}
          {data.competitionDate && <p className="text-xs text-gray-500">Date : {data.competitionDate}</p>}
          {data.location && <p className="text-xs text-gray-500">Lieu : {data.location}</p>}
        </>
      );
    }

    // tournament_participation
    return (
      <>
        <p className="text-sm mb-2" style={{ color: branding.primaryColor }}>
          a participé au tournoi
        </p>
        {data.tournamentName && <p className="font-800 text-base my-2" style={{ color: branding.primaryColor }}>{data.tournamentName}</p>}
        {data.discipline && <p className="text-xs text-gray-500">Discipline : {data.discipline}</p>}
        {data.clubName && <p className="text-xs text-gray-500">Club : {data.clubName}</p>}
        {data.participationDate && <p className="text-xs text-gray-500">Date : {data.participationDate}</p>}
        {data.tournamentLocation && <p className="text-xs text-gray-500">Lieu : {data.tournamentLocation}</p>}
      </>
    );
  };

  return (
    <div
      id="certificate-preview"
      className={`relative w-full bg-white rounded-xl overflow-hidden ${alignClass}`}
      style={{
        minHeight: 420,
        border: `3px solid ${branding.primaryColor}`,
        fontFamily: "'Plus Jakarta Sans', 'DM Sans', sans-serif",
      }}
    >
      <p className="text-red-700 font-bold text-center py-1">BROUILLON NON CERTIFIÉ</p>
      {/* Top accent bar */}
      <div className="h-2 w-full" style={{ background: `linear-gradient(90deg, ${branding.primaryColor}, ${branding.accentColor})` }} />

      {/* Corner decorations */}
      <div className="absolute top-4 left-4 w-8 h-8 border-t-2 border-l-2 opacity-30" style={{ borderColor: branding.accentColor }} />
      <div className="absolute top-4 right-4 w-8 h-8 border-t-2 border-r-2 opacity-30" style={{ borderColor: branding.accentColor }} />
      <div className="absolute bottom-4 left-4 w-8 h-8 border-b-2 border-l-2 opacity-30" style={{ borderColor: branding.accentColor }} />
      <div className="absolute bottom-4 right-4 w-8 h-8 border-b-2 border-r-2 opacity-30" style={{ borderColor: branding.accentColor }} />

      <div className="px-10 py-8">
        {/* Header */}
        <div className={`mb-6 ${alignClass}`}>
          <div className="inline-flex items-center gap-2 mb-2">
            <div className="w-8 h-8 rounded-lg flex items-center justify-center text-white text-xs font-800" style={{ backgroundColor: branding.primaryColor }}>
              {branding.logoText.slice(0, 3)}
            </div>
            <span className="text-xs font-700 tracking-widest uppercase" style={{ color: branding.primaryColor }}>
              {branding.federationName}
            </span>
          </div>
          <div className="w-16 h-0.5 mx-auto my-2" style={{ backgroundColor: branding.accentColor }} />
          <h1 className="text-xl font-800 tracking-wide uppercase" style={{ color: branding.primaryColor }}>
            Certificat
          </h1>
          <p className="text-xs font-600 tracking-widest uppercase mt-0.5" style={{ color: branding.accentColor }}>
            {CERT_TYPE_LABELS[data.certType]}
          </p>
        </div>

        {/* Body */}
        <div className={`my-4 ${alignClass}`}>
          <p className="text-xs text-gray-400 uppercase tracking-widest mb-1">Décerné à</p>
          <p className="text-2xl font-800 mb-3" style={{ color: branding.primaryColor }}>
            {data.recipientName || 'Nom du Récipiendaire'}
          </p>
          {renderBody()}
        </div>

        {/* Divider */}
        <div className="my-5 border-t border-dashed" style={{ borderColor: `${branding.primaryColor}30` }} />

        {/* Footer */}
        <div data-preserve-small-type className={`${alignClass}`}>
          <p className="text-[10px] text-gray-400 italic mb-4 max-w-xs mx-auto">{withStandardFooterText(branding.footerText)}</p>
          <div className="flex items-end justify-center gap-12 mt-2">
            <div className="text-center">
              <div className="w-24 border-t border-gray-300 mb-1" />
              <p className="text-[10px] font-600" style={{ color: branding.primaryColor }}>{branding.signatureName}</p>
              <p className="text-[9px] text-gray-400">{branding.signatureTitle}</p>
            </div>
            <div className="text-center">
              <div className="w-24 border-t border-gray-300 mb-1" />
              <p className="text-[10px] font-600 text-gray-500">Date d'émission</p>
              <p className="text-[9px] text-gray-400">{new Date().toLocaleDateString('fr-FR')}</p>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom accent bar */}
      <div className="h-1.5 w-full" style={{ background: `linear-gradient(90deg, ${branding.accentColor}, ${branding.primaryColor})` }} />
    </div>
  );
}

// ─── Main Page ─────────────────────────────────────────────────────────────────

export default function CertificateGeneratorPage() {
  const { isAuthorized, isLoading } = useStaffGuard();
  const { toasts, addToast, removeToast } = useToast();

  const [activeTab, setActiveTab] = useState<CertType>('belt_promotion');
  const [branding, setBranding] = useState<BrandingConfig>(DEFAULT_BRANDING);
  const [certData, setCertData] = useState<CertificateData>({
    recipientName: '',
    certType: 'belt_promotion',
    fromBelt: 'Blanche',
    toBelt: 'Jaune',
    promotionDate: new Date().toISOString().split('T')[0],
    dojang: '',
    competitionName: '',
    category: '',
    rank: '1ère place',
    medalType: 'Or',
    competitionDate: new Date().toISOString().split('T')[0],
    location: '',
    tournamentName: '',
    discipline: 'Kyorugi',
    participationDate: new Date().toISOString().split('T')[0],
    tournamentLocation: '',
    clubName: '',
  });
  const [showPreview, setShowPreview] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const previewRef = useRef<HTMLDivElement>(null);

  const updateCert = useCallback((field: keyof CertificateData, value: string) => {
    setCertData(prev => ({ ...prev, [field]: value }));
  }, []);

  const updateBranding = useCallback((field: keyof BrandingConfig, value: string) => {
    setBranding(prev => ({ ...prev, [field]: value }));
  }, []);

  const handleTabChange = (tab: CertType) => {
    setActiveTab(tab);
    setCertData(prev => ({ ...prev, certType: tab }));
    setShowPreview(false);
  };

  const handlePreview = () => {
    if (!certData.recipientName.trim()) {
      addToast('Veuillez saisir le nom du récipiendaire.', 'error');
      return;
    }
    setShowPreview(true);
  };

  const handleDownload = async () => {
    if (!certData.recipientName.trim()) {
      addToast('Veuillez saisir le nom du récipiendaire.', 'error');
      return;
    }
    setDownloading(true);
    setShowPreview(true);

    try {
      await generateCertificatePDF(certData, branding);
      addToast('Certificat PDF téléchargé avec succès.', 'success');
    } catch (err) {
      console.error('PDF generation error:', err);
      // Fallback to print window
      await new Promise(r => setTimeout(r, 300));
      try {
        const printWindow = window.open('', '_blank');
        if (!printWindow) {
          addToast('Impossible d\'ouvrir la fenêtre d\'impression. Vérifiez les popups.', 'error');
          setDownloading(false);
          return;
        }
        const previewEl = document.getElementById('certificate-preview');
        if (!previewEl) {
          addToast('Erreur lors de la génération du certificat.', 'error');
          setDownloading(false);
          return;
        }
        const htmlContent = `<!DOCTYPE html><html><head><meta charset="utf-8" /><title>Certificat — brouillon</title><link href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap" rel="stylesheet" /><style>* { margin: 0; padding: 0; box-sizing: border-box; } body { font-family: 'Plus Jakarta Sans', sans-serif; background: white; } @media print { body { -webkit-print-color-adjust: exact; print-color-adjust: exact; } @page { size: A4 landscape; margin: 1cm; } }</style></head><body>${previewEl.outerHTML}<script>window.onload = function() { window.print(); window.close(); }<\/script></body></html>`;
        printWindow.document.write(htmlContent);
        printWindow.document.close();
        addToast('Certificat envoyé à l\'impression.', 'success');
      } catch {
        addToast('Erreur lors du téléchargement.', 'error');
      }
    } finally {
      setDownloading(false);
    }
  };

  const handleReset = () => {
    setBranding(DEFAULT_BRANDING);
    setCertData({
      recipientName: '',
      certType: activeTab,
      fromBelt: 'Blanche',
      toBelt: 'Jaune',
      promotionDate: new Date().toISOString().split('T')[0],
      dojang: '',
      competitionName: '',
      category: '',
      rank: '1ère place',
      medalType: 'Or',
      competitionDate: new Date().toISOString().split('T')[0],
      location: '',
      tournamentName: '',
      discipline: 'Kyorugi',
      participationDate: new Date().toISOString().split('T')[0],
      tournamentLocation: '',
      clubName: '',
    });
    setShowPreview(false);
    addToast('Formulaire réinitialisé.', 'success');
  };

  if (isLoading) {
    return (
      <div className="min-h-screen bg-navy-50 flex items-center justify-center">
        <Loader2 size={32} className="animate-spin text-primary-500" />
      </div>
    );
  }

  if (!isAuthorized) return null;

  const tabs: { key: CertType; label: string; icon: React.ReactNode }[] = [
    { key: 'belt_promotion', label: 'Promotion de Ceinture', icon: <Award size={16} /> },
    { key: 'competition_medal', label: 'Médaille Compétition', icon: <Medal size={16} /> },
    { key: 'tournament_participation', label: 'Participation Tournoi', icon: <Users size={16} /> },
  ];

  return (
    <div className="min-h-screen bg-navy-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Page Header */}
        <div className="mb-8">
          <div className="flex items-center gap-3 mb-2">
            <div className="w-10 h-10 rounded-xl gradient-orange flex items-center justify-center">
              <Trophy size={20} className="text-white" />
            </div>
            <div>
              <h1 className="text-2xl font-800 text-navy-900">Générateur de Certificats</h1>
              <p className="text-sm text-navy-500">Créez, prévisualisez et téléchargez des certificats numériques personnalisés</p>
            </div>
          </div>
        </div>

        <a className="block mb-4 text-orange-700 underline" href="/institutional-registry">Émettre ou consulter un document institutionnel certifié</a>
        {/* Certificate Type Tabs */}
        <div className="flex gap-2 mb-6 flex-wrap">
          {tabs.map(tab => (
            <button
              key={tab.key}
              onClick={() => handleTabChange(tab.key)}
              className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-600 transition-all duration-150 ${
                activeTab === tab.key
                  ? 'gradient-orange text-white shadow-sm'
                  : 'bg-white text-navy-600 border border-navy-200 hover:border-primary-300 hover:text-primary-600'
              }`}
            >
              {tab.icon}
              {tab.label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
          {/* Left: Form Panel */}
          <div className="space-y-5">
            {/* Recipient */}
            <div className="bg-white rounded-xl border border-navy-200 p-5">
              <h2 className="text-sm font-700 text-navy-800 mb-4 flex items-center gap-2">
                <Shield size={15} className="text-primary-500" />
                Informations du Récipiendaire
              </h2>
              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5">Nom complet *</label>
                <input
                  type="text"
                  value={certData.recipientName}
                  onChange={e => updateCert('recipientName', e.target.value)}
                  placeholder="Ex: Ahmed Ben Ali"
                  className="w-full px-3 py-2.5 rounded-lg border border-navy-200 text-sm text-navy-800 focus:outline-none focus:border-primary-400 focus:ring-1 focus:ring-primary-100"
                />
              </div>
            </div>

            {/* Certificate-specific fields */}
            <div className="bg-white rounded-xl border border-navy-200 p-5">
              <h2 className="text-sm font-700 text-navy-800 mb-4 flex items-center gap-2">
                {CERT_TYPE_ICONS[activeTab]}
                Détails du Certificat
              </h2>

              {activeTab === 'belt_promotion' && (
                <div className="space-y-3">
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-600 text-navy-600 mb-1.5">Ceinture actuelle</label>
                      <select
                        value={certData.fromBelt}
                        onChange={e => updateCert('fromBelt', e.target.value)}
                        className="w-full px-3 py-2.5 rounded-lg border border-navy-200 text-sm text-navy-800 focus:outline-none focus:border-primary-400"
                      >
                        {BELTS.map(b => <option key={b} value={b}>{b}</option>)}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-600 text-navy-600 mb-1.5">Nouvelle ceinture</label>
                      <select
                        value={certData.toBelt}
                        onChange={e => updateCert('toBelt', e.target.value)}
                        className="w-full px-3 py-2.5 rounded-lg border border-navy-200 text-sm text-navy-800 focus:outline-none focus:border-primary-400"
                      >
                        {BELTS.map(b => <option key={b} value={b}>{b}</option>)}
                      </select>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-600 text-navy-600 mb-1.5">Date de promotion</label>
                      <input
                        type="date"
                        value={certData.promotionDate}
                        onChange={e => updateCert('promotionDate', e.target.value)}
                        className="w-full px-3 py-2.5 rounded-lg border border-navy-200 text-sm text-navy-800 focus:outline-none focus:border-primary-400"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-600 text-navy-600 mb-1.5">Dojang</label>
                      <input
                        type="text"
                        value={certData.dojang}
                        onChange={e => updateCert('dojang', e.target.value)}
                        placeholder="Nom du dojang"
                        className="w-full px-3 py-2.5 rounded-lg border border-navy-200 text-sm text-navy-800 focus:outline-none focus:border-primary-400"
                      />
                    </div>
                  </div>
                </div>
              )}

              {activeTab === 'competition_medal' && (
                <div className="space-y-3">
                  <div>
                    <label className="block text-xs font-600 text-navy-600 mb-1.5">Nom de la compétition</label>
                    <input
                      type="text"
                      value={certData.competitionName}
                      onChange={e => updateCert('competitionName', e.target.value)}
                      placeholder="Ex: Championnat National 2026"
                      className="w-full px-3 py-2.5 rounded-lg border border-navy-200 text-sm text-navy-800 focus:outline-none focus:border-primary-400"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-600 text-navy-600 mb-1.5">Type de médaille</label>
                      <select
                        value={certData.medalType}
                        onChange={e => updateCert('medalType', e.target.value)}
                        className="w-full px-3 py-2.5 rounded-lg border border-navy-200 text-sm text-navy-800 focus:outline-none focus:border-primary-400"
                      >
                        {MEDAL_TYPES.map(m => <option key={m} value={m}>{m}</option>)}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-600 text-navy-600 mb-1.5">Classement</label>
                      <select
                        value={certData.rank}
                        onChange={e => updateCert('rank', e.target.value)}
                        className="w-full px-3 py-2.5 rounded-lg border border-navy-200 text-sm text-navy-800 focus:outline-none focus:border-primary-400"
                      >
                        {RANKS.map(r => <option key={r} value={r}>{r}</option>)}
                      </select>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-600 text-navy-600 mb-1.5">Catégorie</label>
                      <input
                        type="text"
                        value={certData.category}
                        onChange={e => updateCert('category', e.target.value)}
                        placeholder="Ex: -68kg Senior"
                        className="w-full px-3 py-2.5 rounded-lg border border-navy-200 text-sm text-navy-800 focus:outline-none focus:border-primary-400"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-600 text-navy-600 mb-1.5">Date</label>
                      <input
                        type="date"
                        value={certData.competitionDate}
                        onChange={e => updateCert('competitionDate', e.target.value)}
                        className="w-full px-3 py-2.5 rounded-lg border border-navy-200 text-sm text-navy-800 focus:outline-none focus:border-primary-400"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-600 text-navy-600 mb-1.5">Lieu</label>
                    <input
                      type="text"
                      value={certData.location}
                      onChange={e => updateCert('location', e.target.value)}
                      placeholder="Ex: Paris, France"
                      className="w-full px-3 py-2.5 rounded-lg border border-navy-200 text-sm text-navy-800 focus:outline-none focus:border-primary-400"
                    />
                  </div>
                </div>
              )}

              {activeTab === 'tournament_participation' && (
                <div className="space-y-3">
                  <div>
                    <label className="block text-xs font-600 text-navy-600 mb-1.5">Nom du tournoi</label>
                    <input
                      type="text"
                      value={certData.tournamentName}
                      onChange={e => updateCert('tournamentName', e.target.value)}
                      placeholder="Ex: Open International de Paris"
                      className="w-full px-3 py-2.5 rounded-lg border border-navy-200 text-sm text-navy-800 focus:outline-none focus:border-primary-400"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-600 text-navy-600 mb-1.5">Discipline</label>
                      <select
                        value={certData.discipline}
                        onChange={e => updateCert('discipline', e.target.value)}
                        className="w-full px-3 py-2.5 rounded-lg border border-navy-200 text-sm text-navy-800 focus:outline-none focus:border-primary-400"
                      >
                        {DISCIPLINES.map(d => <option key={d} value={d}>{d === 'Cassé' ? 'Casse' : d}</option>)}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-600 text-navy-600 mb-1.5">Date</label>
                      <input
                        type="date"
                        value={certData.participationDate}
                        onChange={e => updateCert('participationDate', e.target.value)}
                        className="w-full px-3 py-2.5 rounded-lg border border-navy-200 text-sm text-navy-800 focus:outline-none focus:border-primary-400"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-600 text-navy-600 mb-1.5">Club</label>
                      <input
                        type="text"
                        value={certData.clubName}
                        onChange={e => updateCert('clubName', e.target.value)}
                        placeholder="Nom du club"
                        className="w-full px-3 py-2.5 rounded-lg border border-navy-200 text-sm text-navy-800 focus:outline-none focus:border-primary-400"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-600 text-navy-600 mb-1.5">Lieu</label>
                      <input
                        type="text"
                        value={certData.tournamentLocation}
                        onChange={e => updateCert('tournamentLocation', e.target.value)}
                        placeholder="Ville, Pays"
                        className="w-full px-3 py-2.5 rounded-lg border border-navy-200 text-sm text-navy-800 focus:outline-none focus:border-primary-400"
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Branding */}
            <div className="bg-white rounded-xl border border-navy-200 p-5">
              <h2 className="text-sm font-700 text-navy-800 mb-4 flex items-center gap-2">
                <Palette size={15} className="text-primary-500" />
                Personnalisation de la Marque
              </h2>
              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-600 text-navy-600 mb-1.5">Nom de la fédération</label>
                  <input
                    type="text"
                    value={branding.federationName}
                    onChange={e => updateBranding('federationName', e.target.value)}
                    className="w-full px-3 py-2.5 rounded-lg border border-navy-200 text-sm text-navy-800 focus:outline-none focus:border-primary-400"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-600 text-navy-600 mb-1.5">Couleur principale</label>
                    <div className="flex items-center gap-2">
                      <input
                        type="color"
                        value={branding.primaryColor}
                        onChange={e => updateBranding('primaryColor', e.target.value)}
                        className="w-10 h-9 rounded-lg border border-navy-200 cursor-pointer p-0.5"
                      />
                      <input
                        type="text"
                        value={branding.primaryColor}
                        onChange={e => updateBranding('primaryColor', e.target.value)}
                        className="flex-1 px-3 py-2.5 rounded-lg border border-navy-200 text-sm text-navy-800 focus:outline-none focus:border-primary-400 font-mono"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-600 text-navy-600 mb-1.5">Couleur accent</label>
                    <div className="flex items-center gap-2">
                      <input
                        type="color"
                        value={branding.accentColor}
                        onChange={e => updateBranding('accentColor', e.target.value)}
                        className="w-10 h-9 rounded-lg border border-navy-200 cursor-pointer p-0.5"
                      />
                      <input
                        type="text"
                        value={branding.accentColor}
                        onChange={e => updateBranding('accentColor', e.target.value)}
                        className="flex-1 px-3 py-2.5 rounded-lg border border-navy-200 text-sm text-navy-800 focus:outline-none focus:border-primary-400 font-mono"
                      />
                    </div>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-600 text-navy-600 mb-1.5">Nom signataire</label>
                    <input
                      type="text"
                      value={branding.signatureName}
                      onChange={e => updateBranding('signatureName', e.target.value)}
                      className="w-full px-3 py-2.5 rounded-lg border border-navy-200 text-sm text-navy-800 focus:outline-none focus:border-primary-400"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-600 text-navy-600 mb-1.5">Titre signataire</label>
                    <input
                      type="text"
                      value={branding.signatureTitle}
                      onChange={e => updateBranding('signatureTitle', e.target.value)}
                      className="w-full px-3 py-2.5 rounded-lg border border-navy-200 text-sm text-navy-800 focus:outline-none focus:border-primary-400"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-600 text-navy-600 mb-1.5">Texte de pied de page</label>
                  <textarea
                    value={branding.footerText}
                    onChange={e => updateBranding('footerText', e.target.value)}
                    rows={2}
                    className="w-full px-3 py-2.5 rounded-lg border border-navy-200 text-sm text-navy-800 focus:outline-none focus:border-primary-400 resize-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-600 text-navy-600 mb-1.5">Alignement du texte</label>
                  <div className="flex gap-2">
                    {(['left', 'center', 'right'] as const).map(align => (
                      <button
                        key={align}
                        onClick={() => updateBranding('textAlign', align)}
                        className={`flex-1 flex items-center justify-center py-2 rounded-lg border text-sm transition-all ${
                          branding.textAlign === align
                            ? 'border-primary-400 bg-primary-50 text-primary-700' :'border-navy-200 text-navy-500 hover:border-navy-300'
                        }`}
                      >
                        {align === 'left' ? <AlignLeft size={15} /> : align === 'center' ? <AlignCenter size={15} /> : <AlignRight size={15} />}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {/* Actions */}
            <div className="flex gap-3">
              <button
                onClick={handlePreview}
                className="flex-1 flex items-center justify-center gap-2 px-4 py-3 rounded-xl border border-primary-300 text-primary-700 bg-primary-50 hover:bg-primary-100 text-sm font-600 transition-all"
              >
                <Eye size={16} />
                Prévisualiser
              </button>
              <button
                onClick={handleDownload}
                disabled={downloading || !certData.recipientName.trim()}
                className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-primary-600 text-white text-sm font-700 hover:bg-primary-700 disabled:opacity-50 disabled:cursor-not-allowed transition-all"
              >
                {downloading ? <Loader2 size={16} className="animate-spin" /> : <FileDown size={16} />}
                {downloading ? 'Génération PDF…' : 'Télécharger PDF'}
              </button>
              <button
                onClick={handleReset}
                className="px-4 py-3 rounded-xl border border-navy-200 text-navy-500 hover:bg-navy-50 text-sm font-600 transition-all"
                title="Réinitialiser"
              >
                <RefreshCw size={16} />
              </button>
            </div>
          </div>

          {/* Right: Preview Panel */}
          <div className="space-y-4">
            <div className="bg-white rounded-xl border border-navy-200 p-5">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-sm font-700 text-navy-800 flex items-center gap-2">
                  <Eye size={15} className="text-primary-500" />
                  Aperçu du Certificat
                </h2>
                {showPreview && (
                  <span className="text-xs font-600 text-green-600 bg-green-50 px-2 py-1 rounded-lg flex items-center gap-1">
                    <CheckCircle2 size={12} />
                    Prêt
                  </span>
                )}
              </div>

              {showPreview ? (
                <div ref={previewRef}>
                  <CertificatePreview data={certData} branding={branding} />
                </div>
              ) : (
                <div className="flex flex-col items-center justify-center py-16 text-center">
                  <div className="w-16 h-16 rounded-2xl bg-navy-100 flex items-center justify-center mb-4">
                    <Trophy size={28} className="text-navy-400" />
                  </div>
                  <p className="text-sm font-600 text-navy-600 mb-1">Aperçu non généré</p>
                  <p className="text-xs text-navy-400 max-w-xs">
                    Remplissez le formulaire et cliquez sur <strong>Prévisualiser</strong> pour voir le certificat.
                  </p>
                  <button
                    onClick={handlePreview}
                    className="mt-4 flex items-center gap-2 px-4 py-2.5 rounded-xl gradient-orange text-white text-sm font-600 hover:opacity-90 transition-all"
                  >
                    <Eye size={15} />
                    Générer l'aperçu
                  </button>
                </div>
              )}
            </div>

            {/* Quick Tips */}
            <div className="bg-navy-50 rounded-xl border border-navy-200 p-4">
              <h3 className="text-xs font-700 text-navy-700 mb-3 uppercase tracking-wide">Conseils d'utilisation</h3>
              <ul className="space-y-2">
                {[
                  'Saisissez le nom complet du récipiendaire pour un certificat professionnel.',
                  'Personnalisez les couleurs pour correspondre à l\'identité visuelle de votre fédération.',
                  'Le téléchargement PDF utilise la fonction d\'impression du navigateur.',
                  'Modifiez le texte de pied de page pour ajouter des mentions légales.',
                ].map((tip, i) => (
                  <li key={i} className="flex items-start gap-2 text-xs text-navy-600">
                    <Star size={10} className="text-primary-400 mt-0.5 shrink-0" />
                    {tip}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
