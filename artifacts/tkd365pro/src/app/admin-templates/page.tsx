'use client';
import { withStandardFooterText } from '@/lib/footerBranding';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { COUNTRY_PROFILE } from '@/lib/countryProfile';
import { generateCredentialBatchHTML, generateCredentialHTML, type CredentialDocumentRecipient, type CredentialDocumentTemplate, type CredentialDocumentType } from '@/lib/credentialDocuments';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { useAuth } from '@/contexts/AuthContext';
import { CreditCard, Award, Plus, Edit2, Trash2, Eye, Save, X, RefreshCw, Printer, Check, AlertCircle, Users, Tag, ToggleLeft, ToggleRight, Star, Layers, Download, Mail, FileText, Zap, ChevronDown, ChevronUp, Settings2, Database, Play, CheckCircle2, Calendar, Clock, Repeat, Bell, BarChart2, Pause, StopCircle, AlarmClock, Send } from 'lucide-react';
import { PRINT_BLOCKED_MESSAGE } from '@/lib/printWindow';

// ─── Types ────────────────────────────────────────────────────────────────────

interface CredentialTemplate {
  id: string;
  name: string;
  template_type: CredentialDocumentType;
  format: 'A6' | 'A4' | 'CR80';
  target_roles: string[];
  layout_config: any;
  background_color: string;
  accent_color: string;
  logo_url: string | null;
  header_text: string | null;
  footer_text: string | null;
  show_photo: boolean;
  show_qr_code: boolean;
  show_barcode: boolean;
  is_active: boolean;
  is_default: boolean;
  created_at: string;
}

interface TemplateFormData {
  name: string;
  template_type: CredentialDocumentType;
  format: 'A6' | 'A4' | 'CR80';
  target_roles: string[];
  background_color: string;
  accent_color: string;
  header_text: string;
  footer_text: string;
  show_photo: boolean;
  show_qr_code: boolean;
  show_barcode: boolean;
  is_active: boolean;
}

interface RecipientRecord {
  id: string;
  full_name: string;
  role: string;
  club: string;
  category: string;
  email: string;
  date: string;
  event: string;
  license_number: string;
  club_id: string | null;
  qr_token?: string;
  discipline?: string | null;
  belt_grade?: string | null;
  gender?: string | null;
  license_status?: string | null;
  valid_until?: string | null;
}

interface GenerationJob {
  id: string;
  template_id: string;
  template_name: string;
  recipient_count: number;
  mode: 'download' | 'email';
  status: 'pending' | 'running' | 'done' | 'error';
  created_at: string;
  files_ready: number;
}

// ─── Constants ────────────────────────────────────────────────────────────────

const TEMPLATE_TYPES = [
  { value: 'accreditation', label: 'Accréditation', format: 'A6', displayFormat: 'A6 · recto verso', color: 'bg-blue-50 text-blue-700 border-blue-200', desc: 'A6 (105×148 mm), recto verso — Athlètes, Coachs, Comité, Bénévoles, VIP' },
  { value: 'badge', label: 'Badge', format: 'A6', displayFormat: 'A6 · recto verso', color: 'bg-amber-50 text-amber-700 border-amber-200', desc: 'A6 (105×148 mm), recto verso — Compétiteurs, Officiels' },
  { value: 'license', label: 'Licence', format: 'CR80', displayFormat: 'CR80 · recto verso', color: 'bg-slate-50 text-slate-700 border-slate-200', desc: 'Carte CR80 (85,6 × 54 mm) — Recto verso' },
  { value: 'certificate', label: 'Certificat', format: 'A4', displayFormat: 'A4', color: 'bg-green-50 text-green-700 border-green-200', desc: 'Format A4 (210×297mm) — Participation, Récompense, Grade' },
];

const TARGET_ROLES = [
  { value: 'athlete', label: 'Athlète', color: 'bg-navy-100 text-navy-700' },
  { value: 'competitor', label: 'Compétiteur', color: 'bg-blue-100 text-blue-700' },
  { value: 'coach', label: 'Coach', color: 'bg-purple-100 text-purple-700' },
  { value: 'arbitre', label: 'Arbitre', color: 'bg-amber-100 text-amber-700' },
  { value: 'federation', label: "Comité d\'organisation", color: 'bg-primary-100 text-primary-700' },
  { value: 'benevole', label: 'Bénévole', color: 'bg-green-100 text-green-700' },
  { value: 'vip', label: 'VIP', color: 'bg-yellow-100 text-yellow-700' },
  { value: 'maitre', label: 'Maître', color: 'bg-red-100 text-red-700' },
  { value: 'ligue', label: 'Ligue', color: 'bg-indigo-100 text-indigo-700' },
  { value: 'presse', label: 'Presse / Média', color: 'bg-pink-100 text-pink-700' },
  { value: 'autre', label: 'Autre', color: 'bg-gray-100 text-gray-700' },
];

const ACCENT_PRESETS = [
  '#1e3a5f', '#f97316', '#3b82f6', '#8b5cf6', '#10b981',
  '#ef4444', '#f59e0b', '#06b6d4', '#ec4899', '#6366f1',
];

const EMPTY_FORM: TemplateFormData = {
  name: '',
  template_type: 'accreditation',
  format: 'A6',
  target_roles: [],
  background_color: '#FFFFFF',
  accent_color: '#1e3a5f',
  header_text: COUNTRY_PROFILE.federation.name,
  footer_text: '',
  show_photo: true,
  show_qr_code: false,
  show_barcode: false,
  is_active: true,
};

const LICENSE_TEMPLATE_PRESET: TemplateFormData = {
  name: 'Licence fédérale — CR80 recto verso',
  template_type: 'license',
  format: 'CR80',
  target_roles: ['athlete'],
  background_color: '#FFFFFF',
  accent_color: '#1e3a5f',
  header_text: COUNTRY_PROFILE.federation.name,
  footer_text: 'Licence fédérale — Présentation obligatoire lors des contrôles',
  show_photo: false,
  show_qr_code: false,
  show_barcode: false,
  is_active: true,
};

const DATA_FIELDS = [
  { key: 'full_name', label: 'Nom complet', example: 'Ahmed Ben Ali' },
  { key: 'role', label: 'Rôle', example: 'Athlète' },
  { key: 'club', label: 'Club', example: '[Nom du club affilié]' },
  { key: 'category', label: 'Catégorie', example: '-68kg Senior' },
  { key: 'email', label: 'Email', example: 'ahmed@example.com' },
  { key: 'date', label: 'Date', example: '15 Mai 2026' },
  { key: 'event', label: 'Événement', example: 'Championnat National 2026' },
  { key: 'license_number', label: 'N° Licence', example: 'TKD-2026-001' },
  { key: 'valid_until', label: 'Validité', example: '31 décembre 2026' },
  { key: 'license_status', label: 'Statut', example: 'Active' },
];

// ─── Scheduling Types ─────────────────────────────────────────────────────────

type ScheduleFrequency = 'once' | 'daily' | 'weekly' | 'monthly';
type JobStatus = 'pending' | 'running' | 'done' | 'paused' | 'error';

interface ScheduledJob {
  id: string;
  name: string;
  template_id: string;
  template_name: string;
  frequency: ScheduleFrequency;
  next_run: string;
  last_run?: string;
  recipient_count: number;
  mode: 'download' | 'email';
  status: JobStatus;
  progress: number;
  auto_email: boolean;
  email_subject?: string;
  created_at: string;
  runs_completed: number;
}

interface ExportQueueItem {
  id: string;
  template_name: string;
  recipient_count: number;
  format: string;
  queued_at: string;
  status: 'queued' | 'processing' | 'ready' | 'failed';
  progress: number;
  download_url?: string;
}

const PRINT_FALLBACK_MESSAGE = `${PRINT_BLOCKED_MESSAGE} Le document a été téléchargé au format HTML.`;

// ─── PDF Generation Utility ───────────────────────────────────────────────────

function downloadCredentialPDF(template: CredentialTemplate, recipient: RecipientRecord): boolean {
  const html = generateCredentialHTML(template as CredentialDocumentTemplate, recipient as CredentialDocumentRecipient);
  const blob = new Blob([html], { type: 'text/html' });
  const url = URL.createObjectURL(blob);
  const win = window.open(url, '_blank');
  if (win) {
    win.onload = () => { win.print(); };
  } else {
    const link = document.createElement('a');
    link.href = url;
    link.download = `${recipient.full_name.replace(/\s+/g, '_')}_${template.template_type}.html`;
    link.click();
  }
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  return win !== null;
}

function downloadBatchHTML(template: CredentialTemplate, recipients: RecipientRecord[]) {
  const pages = generateCredentialBatchHTML(template as CredentialDocumentTemplate, recipients as CredentialDocumentRecipient[]);
  const blob = new Blob([pages], { type: 'text/html' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${template.name.replace(/\s+/g, '_')}_batch_${recipients.length}.html`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

// ─── Preview Component ────────────────────────────────────────────────────────

function TemplatePreview({ template, sampleData }: { template: CredentialTemplate | TemplateFormData; sampleData: Record<string, string> }) {
  const isA4 = template.format === 'A4';
  const isCert = template.template_type === 'certificate';
  const isLicense = template.template_type === 'license';
  const documentTitle = template.template_type === 'accreditation'
    ? 'ACCRÉDITATION OFFICIELLE'
    : template.template_type === 'badge'
      ? 'BADGE OFFICIEL'
      : isLicense
        ? 'LICENCE SPORTIVE OFFICIELLE'
        : 'CERTIFICAT OFFICIEL';

  const previewStyle: React.CSSProperties = isA4
    ? { width: '210mm', minHeight: '297mm', maxWidth: '100%' }
    : isLicense
      ? { width: '85.6mm', minHeight: '54mm', maxWidth: '100%' }
      : { width: '105mm', minHeight: '148mm', maxWidth: '100%' };

  if (isLicense) {
    const cardStyle: React.CSSProperties = {
      width: '85.6mm',
      height: '54mm',
      maxWidth: '100%',
      backgroundColor: template.background_color,
      borderColor: template.accent_color,
      fontFamily: 'Arial, sans-serif',
    };
    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-start">
        <div>
          <p className="mb-1 text-[10px] font-bold tracking-widest text-slate-500">RECTO</p>
          <div className="relative mx-auto overflow-hidden rounded-xl border shadow-lg" style={cardStyle}>
            <div className="h-1.5 w-full" style={{ backgroundColor: template.accent_color }} />
            <div className="flex items-center gap-2 px-3 pt-2">
              <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[8px] font-black text-white" style={{ backgroundColor: template.accent_color }}>TKD</div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[8px] font-bold uppercase tracking-wide" style={{ color: template.accent_color }}>{template.header_text || COUNTRY_PROFILE.federation.name}</p>
                <p className="text-[7px] font-semibold tracking-widest text-slate-500">LICENCE SPORTIVE</p>
              </div>
            </div>
            <div className="flex items-center gap-2 px-3 pt-2">
              {template.show_photo && <div className="flex h-10 w-8 shrink-0 items-center justify-center rounded border text-[6px] text-slate-400" style={{ borderColor: template.accent_color }}>PHOTO</div>}
              <div className="min-w-0">
                <p className="truncate text-[11px] font-black uppercase text-slate-900">{sampleData.full_name || 'Ahmed Ben Ali'}</p>
                <p className="font-mono text-[8px] font-bold" style={{ color: template.accent_color }}>N° {sampleData.license_number || 'TKD-2026-001'}</p>
                <span className="inline-block rounded-full px-2 py-0.5 text-[6px] font-bold uppercase text-white" style={{ backgroundColor: template.accent_color }}>{sampleData.license_status || 'Active'}</span>
              </div>
            </div>
            <div className="absolute bottom-2 left-3 right-3 flex justify-between gap-1 border-t border-slate-200 pt-1 text-[6px] font-bold text-slate-600">
              <span className="truncate">{sampleData.discipline || 'Taekwondo'}</span>
              <span className="truncate">{sampleData.belt_grade || sampleData.category || 'Grade'}</span>
              <span className="truncate">{sampleData.club || 'Club'}</span>
            </div>
          </div>
        </div>
        <div>
          <p className="mb-1 text-[10px] font-bold tracking-widest text-slate-500">VERSO</p>
          <div className="relative mx-auto overflow-hidden rounded-xl border shadow-lg" style={cardStyle}>
            <div className="h-1.5 w-full" style={{ backgroundColor: template.accent_color }} />
            <div className="flex items-center justify-between border-b px-3 py-2" style={{ borderColor: `${template.accent_color}33` }}>
              <p className="text-[8px] font-bold uppercase tracking-wide" style={{ color: template.accent_color }}>Informations du titulaire</p>
              <span className="font-mono text-[7px] font-bold text-slate-500">{sampleData.license_number || 'TKD-2026-001'}</span>
            </div>
            <div className="grid grid-cols-2 gap-x-3 gap-y-1 px-3 pt-2 text-[7px]">
              {[
                ['Club', sampleData.club || 'Club affilié'],
                ['Discipline', sampleData.discipline || 'Kyorugi'],
                ['Grade', sampleData.belt_grade || 'Ceinture noire'],
                ['Catégorie', sampleData.category || '-68kg Senior'],
                ['Genre', sampleData.gender || 'Masculin'],
                ['Émise le', sampleData.date || '15 Mai 2026'],
                ['Valide jusqu’au', sampleData.valid_until || '31 décembre 2026'],
                ['Statut', sampleData.license_status || 'Active'],
              ].map(([label, value]) => (
                <div key={label} className="min-w-0">
                  <span className="block uppercase tracking-wide text-slate-400">{label}</span>
                  <strong className="block truncate text-slate-700">{value}</strong>
                </div>
              ))}
            </div>
            <p data-preserve-small-type className="absolute bottom-1 left-3 right-3 truncate border-t border-slate-200 pt-1 text-center text-[5px] text-slate-500">{withStandardFooterText(template.footer_text || 'Document officiel — Présenter en cas de contrôle.')}</p>
          </div>
        </div>
      </div>
    );
  }

  const isDuplexCredential = template.template_type === 'accreditation' || template.template_type === 'badge';
  if (isDuplexCredential) {
    const faceStyle: React.CSSProperties = {
      width: '105mm',
      height: '148mm',
      maxWidth: '100%',
      backgroundColor: template.background_color,
      fontFamily: 'Georgia, serif',
    };
    const qrPreview = <QRCodeSVG value="TKD365-APERÇU" size={68} level="M" />;
    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-start">
        <div>
          <p className="mb-1 text-[10px] font-bold tracking-widest text-slate-500">RECTO</p>
          <div className="relative mx-auto overflow-hidden rounded-xl border border-gray-200 shadow-lg" style={faceStyle}>
            <div className="h-3 w-full" style={{ backgroundColor: template.accent_color }} />
            <div className="border-b px-6 pt-4 pb-2 text-center" style={{ borderColor: `${template.accent_color}33` }}>
              <div className="mb-1 flex items-center justify-center gap-2">
                <div className="flex h-8 w-8 items-center justify-center rounded-full text-xs font-bold text-white" style={{ backgroundColor: template.accent_color }}>TKD</div>
                <p className="text-[9px] font-bold uppercase tracking-widest" style={{ color: template.accent_color }}>{template.header_text || COUNTRY_PROFILE.federation.name}</p>
              </div>
              <p className="text-[8px] uppercase tracking-wider text-gray-500">{documentTitle} — RECTO</p>
            </div>
            <div className="flex flex-col items-center gap-3 px-6 py-4">
              {template.show_photo && (
                <div className="flex h-20 w-16 items-center justify-center rounded-xl border-2 bg-gray-100" style={{ borderColor: template.accent_color }}>
                  <Users size={24} className="text-gray-300" />
                </div>
              )}
              <div className="text-center">
                <p className="text-sm font-bold text-gray-900">{sampleData.full_name || 'Ahmed Ben Ali'}</p>
                <span className="mt-1 inline-block rounded-full px-3 py-0.5 text-[9px] font-bold uppercase text-white" style={{ backgroundColor: template.accent_color }}>
                  {sampleData.role || 'Athlète'}
                </span>
              </div>
              <div className="w-full space-y-1.5">
                {[
                  ['Club', sampleData.club || '[Nom du club affilié]'],
                  ['Catégorie', sampleData.category || '-68kg Senior'],
                  ['N° Licence', sampleData.license_number || 'TKD-2026-001'],
                ].map(([label, value]) => (
                  <div key={label} className="flex justify-between border-b border-gray-100 pb-1 text-[9px]">
                    <span className="uppercase tracking-wider text-gray-400">{label}</span>
                    <span className="font-semibold text-gray-700">{value}</span>
                  </div>
                ))}
              </div>
            </div>
            <div data-preserve-small-type className="absolute bottom-0 left-0 right-0">
              <p className="px-4 py-2 text-center text-[8px] text-gray-400">{withStandardFooterText(template.footer_text || 'Document officiel — Non transférable')}</p>
              <div className="h-2 w-full" style={{ backgroundColor: template.accent_color }} />
            </div>
          </div>
        </div>
        <div>
          <p className="mb-1 text-[10px] font-bold tracking-widest text-slate-500">VERSO</p>
          <div className="relative mx-auto overflow-hidden rounded-xl border border-gray-200 shadow-lg" style={faceStyle}>
            <div className="h-3 w-full" style={{ backgroundColor: template.accent_color }} />
            <div className="border-b px-6 pt-4 pb-2 text-center" style={{ borderColor: `${template.accent_color}33` }}>
              <p className="text-[9px] font-bold uppercase tracking-widest" style={{ color: template.accent_color }}>{template.header_text || COUNTRY_PROFILE.federation.name}</p>
              <p className="mt-1 text-[8px] uppercase tracking-wider text-gray-500">{documentTitle} — VERSO</p>
            </div>
            <div className="flex flex-col items-center gap-2 px-6 py-4">
              <p className="text-center text-xs font-bold text-gray-900">{sampleData.full_name || 'Ahmed Ben Ali'}</p>
              <div className="w-full space-y-1.5">
                {[
                  ['Rôle', sampleData.role || 'Athlète'],
                  ['Club', sampleData.club || '[Nom du club affilié]'],
                  ['Catégorie', sampleData.category || '-68kg Senior'],
                  ['N° Licence', sampleData.license_number || 'TKD-2026-001'],
                  ['Événement', sampleData.event || 'Événement fédéral'],
                  ['Date', sampleData.date || '15 Mai 2026'],
                ].map(([label, value]) => (
                  <div key={label} className="flex justify-between border-b border-gray-100 pb-1 text-[8px]">
                    <span className="uppercase tracking-wider text-gray-400">{label}</span>
                    <span className="font-semibold text-gray-700">{value}</span>
                  </div>
                ))}
              </div>
              {template.show_qr_code && <div className="rounded border border-gray-200 bg-white p-1">{qrPreview}</div>}
            </div>
            <div data-preserve-small-type className="absolute bottom-0 left-0 right-0">
              <p className="px-4 py-2 text-center text-[8px] text-gray-400">{template.show_qr_code ? withStandardFooterText(template.footer_text || 'QR de vérification au verso') : withStandardFooterText(template.footer_text || 'Document officiel — Non transférable')}</p>
              <div className="h-2 w-full" style={{ backgroundColor: template.accent_color }} />
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className="relative rounded-xl overflow-hidden shadow-2xl border border-gray-200 mx-auto"
      style={{ ...previewStyle, backgroundColor: template.background_color, fontFamily: 'Georgia, serif' }}
    >
      <div className="h-3 w-full" style={{ backgroundColor: template.accent_color }} />
      <div className="px-6 pt-4 pb-2 text-center border-b" style={{ borderColor: template.accent_color + '33' }}>
        <div className="flex items-center justify-center gap-2 mb-1">
          <div className="w-8 h-8 rounded-full flex items-center justify-center text-white text-xs font-bold" style={{ backgroundColor: template.accent_color }}>
            TKD
          </div>
          <p className="text-[9px] font-bold uppercase tracking-widest" style={{ color: template.accent_color }}>
            {template.header_text || COUNTRY_PROFILE.federation.name}
          </p>
        </div>
        <p className="text-[8px] text-gray-500 uppercase tracking-wider">
          {documentTitle}
        </p>
      </div>
      <div className={`px-6 ${isCert ? 'py-8' : 'py-4'} flex flex-col items-center gap-3`}>
        {template.show_photo && (
          <div className="rounded-xl overflow-hidden border-2 flex items-center justify-center bg-gray-100" style={{ borderColor: template.accent_color, width: isCert ? '80px' : '64px', height: isCert ? '96px' : '80px' }}>
            <Users size={isCert ? 32 : 24} className="text-gray-300" />
          </div>
        )}
        <div className="text-center">
          <p className={`font-bold text-gray-900 ${isCert ? 'text-lg' : 'text-sm'}`}>{sampleData.full_name || 'Ahmed Ben Ali'}</p>
          <div className="mt-1 px-3 py-0.5 rounded-full text-[9px] font-bold uppercase tracking-wider text-white inline-block" style={{ backgroundColor: template.accent_color }}>
            {isLicense ? (sampleData.license_status || 'Active') : (sampleData.role || 'Athlète')}
          </div>
        </div>
        <div className="w-full space-y-1.5">
          {[
            { label: 'Club', value: sampleData.club || '[Nom du club affilié]' },
            ...(isLicense ? [
              { label: 'N° Licence', value: sampleData.license_number || 'TKD-2026-001' },
              { label: 'Discipline', value: sampleData.discipline || 'Kyorugi' },
              { label: 'Grade', value: sampleData.belt_grade || 'Ceinture noire' },
              { label: 'Catégorie', value: sampleData.category || '-68kg Senior' },
              { label: 'Genre', value: sampleData.gender || 'Masculin' },
              { label: 'Émise le', value: sampleData.date || '15 Mai 2026' },
              { label: 'Validité', value: sampleData.valid_until || '31 décembre 2026' },
            ] : [
              { label: isCert ? 'Événement' : 'Catégorie', value: sampleData.category || '-68kg Senior' },
            ]),
            ...(isCert ? [{ label: 'Date', value: sampleData.date || '15 Mai 2026' }] : []),
          ].map((item) => (
            <div key={item.label} className="flex justify-between items-center text-[9px] border-b border-gray-100 pb-1">
              <span className="text-gray-400 uppercase tracking-wider">{item.label}</span>
              <span className="font-semibold text-gray-700">{item.value}</span>
            </div>
          ))}
        </div>
        {isCert && (
          <div className="text-center mt-2 px-4">
            <p className="text-[10px] text-gray-500 italic leading-relaxed">
              Certifie que la personne susmentionnée a participé avec distinction à l&apos;événement officiel de la Fédération.
            </p>
          </div>
        )}
        {template.show_qr_code && !isCert && !isLicense && (
          <div className="mt-1 rounded border border-gray-200 bg-white p-1">
            <QRCodeSVG value="TKD365-APERÇU" size={48} level="M" />
          </div>
        )}
      </div>
      <div data-preserve-small-type className="absolute bottom-0 left-0 right-0">
        <div className="px-4 py-2 text-center">
          {isCert && (
            <div className="flex justify-around mb-3">
              {['Président', 'Secrétaire Général'].map((sig) => (
                <div key={sig} className="text-center">
                  <div className="w-16 border-b border-gray-400 mb-1 mx-auto" />
                  <p className="text-[8px] text-gray-500">{sig}</p>
                </div>
              ))}
            </div>
          )}
          <p className="text-[8px] text-gray-400">{withStandardFooterText(template.footer_text || 'Document officiel — Non transférable')}</p>
        </div>
        <div className="h-2 w-full" style={{ backgroundColor: template.accent_color }} />
      </div>
    </div>
  );
}

// ─── PDF Generation Engine Panel ─────────────────────────────────────────────

function PDFGenerationEngine({ templates }: { templates: CredentialTemplate[] }) {
  const { user } = useAuth();
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>('');
  const [recipients, setRecipients] = useState<RecipientRecord[]>([]);
  const [selectedRecipients, setSelectedRecipients] = useState<Set<string>>(new Set());
  const [loadingRecipients, setLoadingRecipients] = useState(true);
  const [recipientError, setRecipientError] = useState('');
  const [competitions, setCompetitions] = useState<{ id: string; name: string }[]>([]);
  const [selectedCompetitionId, setSelectedCompetitionId] = useState('');
  const [validFrom, setValidFrom] = useState(() => new Date().toISOString().slice(0, 10));
  const [validUntil, setValidUntil] = useState('');
  const [zoneAccessInput, setZoneAccessInput] = useState('');
  const { error: toastError, warning: toastWarning } = useToast();

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      setLoadingRecipients(true);
      setRecipientError('');
      setSelectedRecipients(new Set());
      setRecipients([]);
      try {
        const supabase = createClient();
        const documentType = templates.find((template) => template.id === selectedTemplateId)?.template_type;
        if (documentType === 'license') {
          const { data, error } = await supabase
            .from('license_registry')
            .select('id, athlete_name, athlete_email, license_number, discipline, category, belt_grade, club_name, gender, issued_at, valid_until, license_status')
            .order('issued_at', { ascending: false })
            .limit(200);
          if (error) throw error;
          if (cancelled) return;
          const statusLabels: Record<string, string> = {
            active: 'Active',
            suspended: 'Suspendue',
            expired: 'Expirée',
            revoked: 'Révoquée',
          };
          setRecipients((data ?? []).map((license: any) => ({
            id: String(license.id),
            full_name: license.athlete_name ?? '',
            role: statusLabels[license.license_status] ?? license.license_status ?? 'Licence',
            club: license.club_name ?? '—',
            category: license.category ?? '—',
            email: license.athlete_email ?? '',
            date: license.issued_at
              ? new Date(license.issued_at).toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' })
              : '—',
            event: 'Licence fédérale',
            license_number: license.license_number ?? '—',
            club_id: null,
            discipline: license.discipline,
            belt_grade: license.belt_grade,
            gender: license.gender,
            license_status: statusLabels[license.license_status] ?? license.license_status,
            valid_until: license.valid_until,
          })));
          return;
        }

        const { data, error } = await supabase
          .from('athletes')
          .select('id, name, club, club_id, category, email, license_no, created_at')
          .order('name')
          .limit(200);
        if (error) throw error;
        if (cancelled) return;
        setRecipients((data ?? []).map((athlete: any) => ({
          id: String(athlete.id),
          full_name: athlete.name ?? '',
          role: 'Athlète',
          club: athlete.club ?? '—',
          category: athlete.category ?? '—',
          email: athlete.email ?? '',
          date: new Date().toLocaleDateString('fr-FR'),
          event: 'Événement fédéral',
          license_number: athlete.license_no ?? '—',
          club_id: athlete.club_id ?? null,
        })));
      } catch (error) {
        if (!cancelled) {
          setRecipientError(error instanceof Error ? error.message : 'Impossible de charger les destinataires.');
        }
      } finally {
        if (!cancelled) setLoadingRecipients(false);
      }
    })();
    return () => { cancelled = true; };
  }, [selectedTemplateId, templates]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const { data } = await createClient()
        .from('competitions')
        .select('id, name')
        .order('date_start', { ascending: false })
        .limit(100);
      if (!cancelled && data) setCompetitions(data);
    })();
    return () => { cancelled = true; };
  }, []);
  const [mode, setMode] = useState<'download' | 'email'>('download');
  const [generating, setGenerating] = useState(false);
  const [jobs, setJobs] = useState<GenerationJob[]>([]);
  const [showDataFields, setShowDataFields] = useState(false);
  const [filterRole, setFilterRole] = useState('');
  const [emailSubject, setEmailSubject] = useState(`Votre document officiel — ${COUNTRY_PROFILE.federation.name}`);
  const [emailBody, setEmailBody] = useState(`Veuillez trouver ci-joint votre document officiel.\n\nCordialement,\n${COUNTRY_PROFILE.federation.name}`);

  const selectedTemplate = templates.find((t) => t.id === selectedTemplateId);
  const filteredRecipients = filterRole ? recipients.filter((r) => r.role.toLowerCase().includes(filterRole.toLowerCase())) : recipients;
  const allSelected = filteredRecipients.length > 0 && filteredRecipients.every((r) => selectedRecipients.has(r.id));

  function toggleSelectAll() {
    if (allSelected) {
      setSelectedRecipients(new Set());
    } else {
      setSelectedRecipients(new Set(filteredRecipients.map((r) => r.id)));
    }
  }

  function toggleRecipient(id: string) {
    setSelectedRecipients((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }

  async function handleGenerate() {
    if (!selectedTemplate) return;
    const targets = recipients.filter((r) => selectedRecipients.has(r.id));
    if (targets.length === 0) return;

    const shouldIssueQr = selectedTemplate.show_qr_code
      && (selectedTemplate.template_type === 'accreditation' || selectedTemplate.template_type === 'badge');
    if (shouldIssueQr && !validFrom) {
      toastError('La date de début de validité est obligatoire.');
      return;
    }
    if (shouldIssueQr && validUntil && validUntil < validFrom) {
      toastError('La date de fin doit être postérieure à la date de début.');
      return;
    }

    setGenerating(true);
    const jobId = `job-${Date.now()}`;
    const newJob: GenerationJob = {
      id: jobId,
      template_id: selectedTemplate.id,
      template_name: selectedTemplate.name,
      recipient_count: targets.length,
      mode,
      status: 'running',
      created_at: new Date().toISOString(),
      files_ready: 0,
    };
    setJobs((prev) => [newJob, ...prev]);

    await new Promise((res) => setTimeout(res, 800));

    let documents = targets;
    if (shouldIssueQr) {
      try {
        if (!globalThis.crypto?.randomUUID) throw new Error('Ce navigateur ne peut pas créer de jetons QR sécurisés.');
        const selectedCompetition = competitions.find((competition) => competition.id === selectedCompetitionId);
        const now = new Date().toISOString();
        const zones = zoneAccessInput.split(',').map((zone) => zone.trim()).filter(Boolean);
        const badges = targets.map((recipient) => ({
          holder_name: recipient.full_name,
          holder_email: recipient.email || null,
          access_level: 'athlete',
          club_id: recipient.club_id,
          club_link_status: recipient.club_id ? 'verified' : 'needs_review',
          competition_id: selectedCompetitionId || null,
          competition_name: selectedCompetition?.name ?? recipient.event ?? null,
          qr_token: globalThis.crypto.randomUUID(),
          is_active: true,
          valid_from: new Date(`${validFrom}T00:00:00`).toISOString(),
          valid_until: validUntil ? new Date(`${validUntil}T23:59:59.999`).toISOString() : null,
          zone_access: zones,
          scan_count: 0,
          athlete_license: recipient.license_number || null,
          club_name: recipient.club || null,
          category_name: recipient.category || null,
          created_by: user?.id ?? null,
          created_at: now,
          updated_at: now,
        }));
        const { error } = await createClient().from('accreditation_badges').insert(badges);
        if (error) throw error;
        documents = targets.map((recipient, index) => ({ ...recipient, qr_token: badges[index].qr_token }));
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Erreur inconnue';
        setJobs((prev) => prev.map((job) => job.id === jobId ? { ...job, status: 'error' } : job));
        setGenerating(false);
        toastError(`Impossible d’émettre les accréditations QR : ${message}`);
        return;
      }
    }

    if (mode === 'download') {
      if (documents.length === 1) {
        if (!downloadCredentialPDF(selectedTemplate, documents[0])) toastWarning(PRINT_FALLBACK_MESSAGE);
      } else {
        downloadBatchHTML(selectedTemplate, documents);
      }
    } else {
      documents.forEach((r) => {
        const html = generateCredentialHTML(selectedTemplate, r);
        const blob = new Blob([html], { type: 'text/html' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${r.full_name.replace(/\s+/g, '_')}_${selectedTemplate.template_type}.html`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 3000);
      });
    }

    setJobs((prev) => prev.map((j) => j.id === jobId ? { ...j, status: 'done', files_ready: documents.length } : j));
    setGenerating(false);
  }

  return (
    <div className="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden">
      <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100 bg-gradient-to-r from-primary-50 to-blue-50">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-primary-600 to-blue-600 flex items-center justify-center shadow">
            <Zap size={18} className="text-white" />
          </div>
          <div>
            <h2 className="text-base font-bold text-gray-900">Moteur de Génération PDF</h2>
            <p className="text-xs text-gray-500">Compilez, fusionnez et exportez vos documents</p>
          </div>
        </div>
        <button
          onClick={() => setShowDataFields(!showDataFields)}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-white text-gray-600 border border-gray-200 hover:bg-gray-50 transition-all"
        >
          <Database size={13} />
          Champs de données
          {showDataFields ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
        </button>
      </div>

      {showDataFields && (
        <div className="px-5 py-3 bg-gray-50 border-b border-gray-100">
          <p className="text-xs font-semibold text-gray-600 mb-2">Champs disponibles pour la fusion de données :</p>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
            {DATA_FIELDS.map((f) => (
              <div key={f.key} className="bg-white rounded-lg border border-gray-200 px-2.5 py-1.5">
                <p className="text-[10px] font-mono font-bold text-primary-600">{`{{${f.key}}}`}</p>
                <p className="text-[10px] text-gray-500">{f.label}</p>
                <p className="text-[10px] text-gray-400 italic truncate">{f.example}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="p-5 grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="space-y-4">
          <div>
            <div className="flex items-center gap-2 mb-2">
              <span className="w-5 h-5 rounded-full bg-primary-600 text-white text-[10px] font-bold flex items-center justify-center">1</span>
              <label className="text-sm font-semibold text-gray-700">Sélectionner un modèle</label>
            </div>
            <select
              value={selectedTemplateId}
              onChange={(e) => setSelectedTemplateId(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-gray-200 text-sm focus:ring-2 focus:ring-primary-500 focus:border-primary-500 bg-white"
            >
              <option value="">— Choisir un modèle actif —</option>
              {templates.filter((t) => t.is_active).map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name} ({t.template_type} · {t.template_type === 'license' ? 'CR80 recto verso' : t.template_type === 'accreditation' || t.template_type === 'badge' ? `${t.format} recto verso` : t.format})
                </option>
              ))}
            </select>
            {selectedTemplate && (
              <div className="mt-2 flex items-center gap-2 p-2 bg-primary-50 rounded-lg border border-primary-100">
                <div className="w-6 h-6 rounded-full flex items-center justify-center text-white text-[9px] font-bold" style={{ backgroundColor: selectedTemplate.accent_color }}>
                  TKD
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-semibold text-primary-800 truncate">{selectedTemplate.name}</p>
              <p className="text-[10px] text-primary-600">
                {selectedTemplate.template_type === 'license'
                  ? 'CR80 · recto verso'
                  : selectedTemplate.template_type === 'accreditation' || selectedTemplate.template_type === 'badge'
                    ? `${selectedTemplate.format} · recto verso`
                    : selectedTemplate.format}
                {' · '}{selectedTemplate.target_roles.length} rôles cibles
              </p>
                </div>
                <CheckCircle2 size={14} className="text-primary-600 flex-shrink-0" />
              </div>
            )}
            {selectedTemplate?.show_qr_code && selectedTemplate.template_type !== 'certificate' && (
              <div className="mt-3 space-y-3 rounded-xl border border-primary-100 bg-primary-50/60 p-3">
                <p className="text-xs font-semibold text-primary-800">
                  Chaque document émettra un QR individuel vérifiable au scan, imprimé au verso.
                </p>
                <label className="block text-[11px] font-medium text-gray-700">
                  Compétition associée
                  <select
                    value={selectedCompetitionId}
                    onChange={(e) => setSelectedCompetitionId(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-gray-200 bg-white px-2.5 py-2 text-xs"
                  >
                    <option value="">Sans compétition spécifique</option>
                    {competitions.map((competition) => (
                      <option key={competition.id} value={competition.id}>{competition.name}</option>
                    ))}
                  </select>
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <label className="block text-[11px] font-medium text-gray-700">
                    Valide à partir du
                    <input
                      type="date"
                      value={validFrom}
                      onChange={(e) => setValidFrom(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-gray-200 bg-white px-2.5 py-2 text-xs"
                    />
                  </label>
                  <label className="block text-[11px] font-medium text-gray-700">
                    Valide jusqu’au
                    <input
                      type="date"
                      value={validUntil}
                      onChange={(e) => setValidUntil(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-gray-200 bg-white px-2.5 py-2 text-xs"
                    />
                  </label>
                </div>
                <label className="block text-[11px] font-medium text-gray-700">
                  Zones autorisées
                  <input
                    type="text"
                    value={zoneAccessInput}
                    onChange={(e) => setZoneAccessInput(e.target.value)}
                    placeholder="Ex. Entrée principale, Tatami 1"
                    className="mt-1 w-full rounded-lg border border-gray-200 bg-white px-2.5 py-2 text-xs"
                  />
                  <span className="mt-1 block font-normal text-gray-500">Laisser vide pour autoriser toutes les zones.</span>
                </label>
              </div>
            )}
            {selectedTemplate && ['accreditation', 'badge', 'license'].includes(selectedTemplate.template_type) && (
              <p className="mt-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] text-slate-600">
                Chaque document comporte un recto et un verso. Activez l’impression recto verso dans les paramètres de l’imprimante.
              </p>
            )}
          </div>

          <div>
            <div className="flex items-center gap-2 mb-2">
              <span className="w-5 h-5 rounded-full bg-primary-600 text-white text-[10px] font-bold flex items-center justify-center">2</span>
              <label className="text-sm font-semibold text-gray-700">Mode de sortie</label>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {([
                { value: 'download', label: 'Téléchargement', desc: 'Fichiers HTML/PDF prêts à imprimer' },
                { value: 'email', label: 'Envoi Email', desc: 'Fichiers prêts pour envoi par lot' },
              ] as const).map((m) => (
                <button
                  key={m.value}
                  onClick={() => setMode(m.value)}
                  className={`flex flex-col items-start gap-1 p-3 rounded-xl border-2 text-left transition-all ${mode === m.value ? 'border-primary-500 bg-primary-50' : 'border-gray-200 hover:border-gray-300'}`}
                >
                  <div className={`flex items-center gap-1.5 text-sm font-semibold ${mode === m.value ? 'text-primary-700' : 'text-gray-700'}`}>
                    {m.value === 'download' ? <Download size={14} /> : <Mail size={14} />}
                    {m.label}
                  </div>
                  <p className="text-[10px] text-gray-500">{m.desc}</p>
                </button>
              ))}
            </div>
          </div>

          {mode === 'email' && (
            <div className="space-y-2 p-3 bg-blue-50 rounded-xl border border-blue-100">
              <p className="text-xs font-semibold text-blue-800 flex items-center gap-1.5"><Settings2 size={12} /> Options email</p>
              <div>
                <label className="block text-[11px] text-gray-600 mb-1">Objet</label>
                <input
                  type="text"
                  value={emailSubject}
                  onChange={(e) => setEmailSubject(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-blue-200 text-xs focus:ring-1 focus:ring-blue-400 bg-white"
                />
              </div>
              <div>
                <label className="block text-[11px] text-gray-600 mb-1">Corps du message</label>
                <textarea
                  value={emailBody}
                  onChange={(e) => setEmailBody(e.target.value)}
                  rows={3}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-blue-200 text-xs focus:ring-1 focus:ring-blue-400 bg-white resize-none"
                />
              </div>
            </div>
          )}

          <button
            onClick={handleGenerate}
            disabled={!selectedTemplate || selectedRecipients.size === 0 || generating}
            className="w-full flex items-center justify-center gap-2 px-4 py-3 rounded-xl text-sm font-bold bg-gradient-to-r from-primary-600 to-blue-600 text-white hover:from-primary-700 hover:to-blue-700 disabled:opacity-50 disabled:cursor-not-allowed transition-all shadow-sm"
          >
            {generating ? (
              <><RefreshCw size={15} className="animate-spin" /> Génération en cours...</>
            ) : (
              <><Play size={15} /> Générer {selectedRecipients.size > 0 ? `(${selectedRecipients.size} document${selectedRecipients.size > 1 ? 's' : ''})` : ''}</>
            )}
          </button>
        </div>

        <div>
          <div className="flex items-center gap-2 mb-2">
            <span className="w-5 h-5 rounded-full bg-primary-600 text-white text-[10px] font-bold flex items-center justify-center">3</span>
            <label className="text-sm font-semibold text-gray-700">Sélectionner les destinataires</label>
            <span className="ml-auto text-xs text-gray-500">{selectedRecipients.size}/{recipients.length} sélectionné(s)</span>
          </div>

          <div className="flex items-center gap-2 mb-2">
            <input
              type="text"
              placeholder={selectedTemplate?.template_type === 'license' ? 'Filtrer par statut...' : 'Filtrer par rôle...'}
              value={filterRole}
              onChange={(e) => setFilterRole(e.target.value)}
              className="flex-1 px-2.5 py-1.5 rounded-lg border border-gray-200 text-xs focus:ring-1 focus:ring-primary-400"
            />
            <button
              onClick={toggleSelectAll}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-gray-100 text-gray-700 hover:bg-gray-200 transition-all whitespace-nowrap"
            >
              {allSelected ? 'Désélectionner tout' : 'Tout sélectionner'}
            </button>
          </div>

          <div className="border border-gray-200 rounded-xl overflow-hidden max-h-64 overflow-y-auto">
            {loadingRecipients ? (
              <p className="px-3 py-6 text-center text-xs text-gray-500">Chargement des destinataires…</p>
            ) : recipientError ? (
              <p role="alert" className="px-3 py-6 text-center text-xs text-red-700">{recipientError}</p>
            ) : filteredRecipients.length === 0 ? (
              <p className="px-3 py-6 text-center text-xs text-gray-500">
                {selectedTemplate?.template_type === 'license' ? 'Aucune licence trouvée.' : 'Aucun athlète trouvé.'}
              </p>
            ) : filteredRecipients.map((r, idx) => (
              <label
                key={r.id}
                className={`flex items-center gap-3 px-3 py-2.5 cursor-pointer transition-colors ${selectedRecipients.has(r.id) ? 'bg-primary-50' : 'hover:bg-gray-50'} ${idx > 0 ? 'border-t border-gray-100' : ''}`}
              >
                <input
                  type="checkbox"
                  checked={selectedRecipients.has(r.id)}
                  onChange={() => toggleRecipient(r.id)}
                  className="rounded border-gray-300 text-primary-600 focus:ring-primary-500"
                />
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-semibold text-gray-800 truncate">{r.full_name}</p>
                  <p className="text-[10px] text-gray-500 truncate">{r.role} · {r.club}</p>
                </div>
                <div className="text-right flex-shrink-0">
                  <p className="text-[10px] text-gray-400 truncate max-w-[80px]">{r.email}</p>
                  <p className="text-[10px] font-mono text-gray-400">{r.license_number}</p>
                </div>
              </label>
            ))}
          </div>
          <p className="text-[10px] text-gray-400 mt-1.5 text-center">
            {selectedTemplate?.template_type === 'license'
              ? 'Les destinataires proviennent du registre fédéral des licences.'
              : 'Les destinataires proviennent des dossiers d’athlètes disponibles.'}
          </p>
        </div>
      </div>

      {jobs.length > 0 && (
        <div className="px-5 pb-5">
          <p className="text-xs font-semibold text-gray-600 mb-2 flex items-center gap-1.5"><FileText size={12} /> Historique des générations</p>
          <div className="space-y-2">
            {jobs.slice(0, 5).map((job) => (
              <div key={job.id} className={`flex items-center gap-3 p-2.5 rounded-lg border text-xs ${job.status === 'done' ? 'bg-green-50 border-green-200' : job.status === 'running' ? 'bg-blue-50 border-blue-200' : 'bg-red-50 border-red-200'}`}>
                <div className={`w-6 h-6 rounded-full flex items-center justify-center flex-shrink-0 ${job.status === 'done' ? 'bg-green-100' : job.status === 'running' ? 'bg-blue-100' : 'bg-red-100'}`}>
                  {job.status === 'done' ? <CheckCircle2 size={12} className="text-green-600" /> : job.status === 'running' ? <RefreshCw size={12} className="text-blue-600 animate-spin" /> : <AlertCircle size={12} className="text-red-600" />}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="font-semibold text-gray-800 truncate">{job.template_name}</p>
                  <p className="text-gray-500">{job.recipient_count} destinataire(s) · {job.mode === 'download' ? 'Téléchargement' : 'Email'}</p>
                </div>
                <div className="text-right flex-shrink-0">
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${job.status === 'done' ? 'bg-green-100 text-green-700' : job.status === 'running' ? 'bg-blue-100 text-blue-700' : 'bg-red-100 text-red-700'}`}>
                    {job.status === 'done' ? `${job.files_ready} fichier(s) prêt(s)` : job.status === 'running' ? 'En cours...' : 'Erreur'}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Batch Scheduling Panel ───────────────────────────────────────────────────

function BatchSchedulingPanel({ templates }: { templates: CredentialTemplate[] }) {
  const [jobs, setJobs] = useState<ScheduledJob[]>([]);
  const [exportQueue, setExportQueue] = useState<ExportQueueItem[]>([]);
  const [activeSubTab, setActiveSubTab] = useState<'jobs' | 'queue' | 'logs'>('jobs');
  const [showNewJobForm, setShowNewJobForm] = useState(false);
  const [newJob, setNewJob] = useState({
    name: '',
    template_id: '',
    frequency: 'weekly' as ScheduleFrequency,
    next_run: '',
    recipient_count: 10,
    mode: 'email' as 'download' | 'email',
    auto_email: true,
    email_subject: `Votre document officiel — ${COUNTRY_PROFILE.federation.name}`,
  });

  const freqOptions: { value: ScheduleFrequency; label: string }[] = [
    { value: 'once', label: 'Une fois' },
    { value: 'daily', label: 'Quotidien' },
    { value: 'weekly', label: 'Hebdomadaire' },
    { value: 'monthly', label: 'Mensuel' },
  ];

  const freqColors: Record<ScheduleFrequency, string> = {
    once: 'bg-gray-100 text-gray-600',
    daily: 'bg-blue-100 text-blue-700',
    weekly: 'bg-purple-100 text-purple-700',
    monthly: 'bg-amber-100 text-amber-700',
  };

  function toggleJobStatus(id: string) {
    setJobs((prev) => prev.map((j) => {
      if (j.id !== id) return j;
      const next: JobStatus = j.status === 'paused' ? 'pending' : j.status === 'pending' ? 'running' : 'paused';
      return { ...j, status: next };
    }));
  }

  function createJob() {
    if (!newJob.name || !newJob.template_id) return;
    const tpl = templates.find((t) => t.id === newJob.template_id);
    const job: ScheduledJob = {
      id: `sj${Date.now()}`,
      name: newJob.name,
      template_id: newJob.template_id,
      template_name: tpl?.name || 'Modèle inconnu',
      frequency: newJob.frequency,
      next_run: newJob.next_run || new Date(Date.now() + 86400000).toISOString(),
      recipient_count: newJob.recipient_count,
      mode: newJob.mode,
      status: 'pending',
      progress: 0,
      auto_email: newJob.auto_email,
      email_subject: newJob.email_subject,
      created_at: new Date().toISOString(),
      runs_completed: 0,
    };
    setJobs((prev) => [job, ...prev]);
    setShowNewJobForm(false);
    setNewJob({ name: '', template_id: '', frequency: 'weekly', next_run: '', recipient_count: 10, mode: 'email', auto_email: true, email_subject: `Votre document officiel — ${COUNTRY_PROFILE.federation.name}` });
  }

  function addToQueue() {
    const item: ExportQueueItem = {
      id: `eq${Date.now()}`,
      template_name: 'Nouveau lot',
      recipient_count: 50,
      format: 'A6 PDF',
      queued_at: new Date().toISOString(),
      status: 'queued',
      progress: 0,
    };
    setExportQueue((prev) => [item, ...prev]);
  }

  const queueStats = {
    total: exportQueue.length,
    ready: exportQueue.filter((e) => e.status === 'ready').length,
    processing: exportQueue.filter((e) => e.status === 'processing').length,
    queued: exportQueue.filter((e) => e.status === 'queued').length,
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {[
          { label: 'Jobs actifs', value: jobs.filter((j) => j.status !== 'paused').length, color: 'bg-blue-50 text-blue-700' },
          { label: 'En cours', value: jobs.filter((j) => j.status === 'running').length, color: 'bg-green-50 text-green-700' },
          { label: "File d'attente", value: queueStats.queued + queueStats.processing, color: 'bg-amber-50 text-amber-700' },
          { label: 'Prêts à télécharger', value: queueStats.ready, color: 'bg-purple-50 text-purple-700' },
        ].map((stat) => (
          <div key={stat.label} className="flex items-center gap-3 p-4 rounded-xl border bg-white shadow-sm border-gray-200">
            <div className={`w-9 h-9 rounded-xl flex items-center justify-center ${stat.color}`}>
              {stat.label === 'Jobs actifs' && <Repeat size={16} />}
              {stat.label === 'En cours' && <Play size={16} />}
              {stat.label === "File d'attente" && <BarChart2 size={16} />}
              {stat.label === 'Prêts à télécharger' && <Download size={16} />}
            </div>
            <div>
              <p className="text-xl font-bold text-gray-900">{stat.value}</p>
              <p className="text-xs text-gray-500">{stat.label}</p>
            </div>
          </div>
        ))}
      </div>

      <div className="flex items-center gap-1 bg-white rounded-xl border border-gray-200 p-1 w-fit shadow-sm">
        {([
          { value: 'jobs', label: 'Jobs récurrents' },
          { value: 'queue', label: "File d'exports" },
          { value: 'logs', label: 'Historique' },
        ] as const).map((tab) => (
          <button
            key={tab.value}
            onClick={() => setActiveSubTab(tab.value)}
            className={`flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-medium transition-all ${activeSubTab === tab.value ? 'bg-primary-600 text-white shadow-sm' : 'text-gray-600 hover:text-gray-800 hover:bg-gray-50'}`}
          >
            {tab.value === 'jobs' && <Repeat size={13} />}
            {tab.value === 'queue' && <BarChart2 size={13} />}
            {tab.value === 'logs' && <FileText size={13} />}
            {tab.label}
          </button>
        ))}
      </div>

      {activeSubTab === 'jobs' && (
        <div className="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden">
          <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100 bg-gradient-to-r from-blue-50 to-indigo-50">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-blue-600 to-indigo-600 flex items-center justify-center shadow">
                <Repeat size={17} className="text-white" />
              </div>
              <div>
                <h2 className="text-base font-bold text-gray-900">Jobs de Génération Récurrents</h2>
                <p className="text-xs text-gray-500">Automatisez la génération et l&apos;envoi de documents</p>
              </div>
            </div>
            <button
              onClick={() => setShowNewJobForm(!showNewJobForm)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-bold hover:bg-blue-700 transition-all shadow-sm"
            >
              <Plus size={13} /> Nouveau job
            </button>
          </div>

          {showNewJobForm && (
            <div className="p-5 border-b border-gray-100 bg-blue-50/50">
              <h3 className="text-sm font-bold text-gray-800 mb-4 flex items-center gap-2"><AlarmClock size={14} className="text-blue-600" /> Configurer un nouveau job récurrent</h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Nom du job *</label>
                  <input
                    type="text"
                    value={newJob.name}
                    onChange={(e) => setNewJob((p) => ({ ...p, name: e.target.value }))}
                    placeholder="Ex: Accréditations Championnat Mensuel"
                    className="w-full px-3 py-2 rounded-lg border border-gray-200 text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500 bg-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Modèle *</label>
                  <select
                    value={newJob.template_id}
                    onChange={(e) => setNewJob((p) => ({ ...p, template_id: e.target.value }))}
                    className="w-full px-3 py-2 rounded-lg border border-gray-200 text-sm focus:ring-2 focus:ring-blue-500 bg-white"
                  >
                    <option value="">— Choisir un modèle —</option>
                    {templates.filter((t) => t.is_active).map((t) => (
                      <option key={t.id} value={t.id}>{t.name} ({t.template_type})</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Fréquence</label>
                  <div className="grid grid-cols-4 gap-1">
                    {freqOptions.map((f) => (
                      <button
                        key={f.value}
                        onClick={() => setNewJob((p) => ({ ...p, frequency: f.value }))}
                        className={`flex flex-col items-center gap-0.5 p-2 rounded-lg border text-[10px] font-medium transition-all ${newJob.frequency === f.value ? 'border-blue-500 bg-blue-50 text-blue-700' : 'border-gray-200 bg-white text-gray-600 hover:bg-gray-50'}`}
                      >
                        {f.value === 'once' && <AlarmClock size={11} />}
                        {f.value === 'daily' && <Repeat size={11} />}
                        {f.value === 'weekly' && <Calendar size={11} />}
                        {f.value === 'monthly' && <Clock size={11} />}
                        {f.label}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Première exécution</label>
                  <input
                    type="datetime-local"
                    value={newJob.next_run}
                    onChange={(e) => setNewJob((p) => ({ ...p, next_run: e.target.value }))}
                    className="w-full px-3 py-2 rounded-lg border border-gray-200 text-sm focus:ring-2 focus:ring-blue-500 bg-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Nombre de destinataires</label>
                  <input
                    type="number"
                    value={newJob.recipient_count}
                    onChange={(e) => setNewJob((p) => ({ ...p, recipient_count: parseInt(e.target.value) || 0 }))}
                    min={1}
                    className="w-full px-3 py-2 rounded-lg border border-gray-200 text-sm focus:ring-2 focus:ring-blue-500 bg-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Mode de sortie</label>
                  <div className="grid grid-cols-2 gap-2">
                    {([
                      { value: 'email', label: 'Auto-email' },
                      { value: 'download', label: 'Téléchargement' },
                    ] as const).map((m) => (
                      <button
                        key={m.value}
                        onClick={() => setNewJob((p) => ({ ...p, mode: m.value }))}
                        className={`flex items-center gap-1.5 p-2 rounded-lg border text-xs font-medium transition-all ${newJob.mode === m.value ? 'border-blue-500 bg-blue-50 text-blue-700' : 'border-gray-200 bg-white text-gray-600 hover:bg-gray-50'}`}
                      >
                        {m.value === 'email' ? <Mail size={12} /> : <Download size={12} />}
                        {m.label}
                      </button>
                    ))}
                  </div>
                </div>
                {newJob.mode === 'email' && (
                  <div className="md:col-span-2">
                    <label className="block text-xs font-semibold text-gray-700 mb-1">Objet de l&apos;email automatique</label>
                    <input
                      type="text"
                      value={newJob.email_subject}
                      onChange={(e) => setNewJob((p) => ({ ...p, email_subject: e.target.value }))}
                      className="w-full px-3 py-2 rounded-lg border border-gray-200 text-sm focus:ring-2 focus:ring-blue-500 bg-white"
                    />
                  </div>
                )}
              </div>
              <div className="flex items-center justify-end gap-2 mt-4">
                <button onClick={() => setShowNewJobForm(false)} className="px-4 py-2 rounded-lg border border-gray-200 text-sm font-medium text-gray-600 hover:bg-gray-50 transition-all">
                  Annuler
                </button>
                <button
                  onClick={createJob}
                  disabled={!newJob.name || !newJob.template_id}
                  className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 text-white text-sm font-bold hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed transition-all shadow-sm"
                >
                  <CheckCircle2 size={14} /> Créer le job
                </button>
              </div>
            </div>
          )}

          <div className="divide-y divide-gray-100">
            {jobs.map((job) => (
              <div key={job.id} className="p-4 hover:bg-gray-50 transition-colors">
                <div className="flex items-start gap-3">
                  <div className={`w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0 ${job.status === 'running' ? 'bg-blue-100' : job.status === 'done' ? 'bg-green-100' : job.status === 'error' ? 'bg-red-100' : 'bg-gray-100'}`}>
                    {job.status === 'running' ? <RefreshCw size={16} className="text-blue-600 animate-spin" /> : job.status === 'done' ? <CheckCircle2 size={16} className="text-green-600" /> : job.status === 'error' ? <AlertCircle size={16} className="text-red-600" /> : <Clock size={16} className="text-gray-500" />}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-sm font-bold text-gray-900">{job.name}</p>
                        <p className="text-xs text-gray-500 mt-0.5">{job.template_name} · {job.recipient_count} destinataire(s)</p>
                      </div>
                      <div className="flex items-center gap-1.5 flex-shrink-0">
                        <span className={`flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                          job.status === 'pending' ? 'bg-gray-100 text-gray-600 border-gray-200' :
                          job.status === 'running' ? 'bg-blue-100 text-blue-700 border-blue-200' :
                          job.status === 'done' ? 'bg-green-100 text-green-700 border-green-200' :
                          job.status === 'paused'? 'bg-amber-100 text-amber-700 border-amber-200' : 'bg-red-100 text-red-600 border-red-200'
                        }`}>
                          {job.status === 'pending' && <Clock size={11} />}
                          {job.status === 'running' && <RefreshCw size={11} />}
                          {job.status === 'done' && <CheckCircle2 size={11} />}
                          {job.status === 'paused' && <Pause size={11} />}
                          {job.status === 'error' && <AlertCircle size={11} />}
                          {job.status === 'pending' ? 'En attente' : job.status === 'running' ? 'En cours' : job.status === 'done' ? 'Terminé' : job.status === 'paused' ? 'En pause' : 'Erreur'}
                        </span>
                        <span className={`flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium ${freqColors[job.frequency]}`}>
                          {job.frequency === 'once' && <AlarmClock size={11} />}
                          {job.frequency === 'daily' && <Repeat size={11} />}
                          {job.frequency === 'weekly' && <Calendar size={11} />}
                          {job.frequency === 'monthly' && <Clock size={11} />}
                          {freqOptions.find((f) => f.value === job.frequency)?.label}
                        </span>
                      </div>
                    </div>

                    {job.status === 'running' && (
                      <div className="mt-2">
                        <div className="flex items-center justify-between mb-1">
                          <span className="text-[10px] text-gray-500">Progression</span>
                          <span className="text-[10px] font-bold text-blue-600">{job.progress}%</span>
                        </div>
                        <div className="h-1.5 bg-gray-200 rounded-full overflow-hidden">
                          <div className="h-full bg-gradient-to-r from-blue-500 to-indigo-500 rounded-full transition-all duration-500" style={{ width: `${job.progress}%` }} />
                        </div>
                      </div>
                    )}

                    <div className="flex items-center gap-3 mt-2 flex-wrap">
                      <span className="text-[10px] text-gray-400 flex items-center gap-1">
                        <Calendar size={9} /> Prochain: {new Date(job.next_run).toLocaleString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}
                      </span>
                      {job.last_run && (
                        <span className="text-[10px] text-gray-400 flex items-center gap-1">
                          <Clock size={9} /> Dernier: {new Date(job.last_run).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' })}
                        </span>
                      )}
                      <span className="text-[10px] text-gray-400 flex items-center gap-1">
                        <CheckCircle2 size={9} /> {job.runs_completed} exécution(s)
                      </span>
                      {job.auto_email && (
                        <span className="text-[10px] text-blue-600 flex items-center gap-1">
                          <Bell size={9} /> Auto-email activé
                        </span>
                      )}
                      <span className={`text-[10px] flex items-center gap-1 ${job.mode === 'email' ? 'text-purple-600' : 'text-green-600'}`}>
                        {job.mode === 'email' ? <><Send size={9} /> Email</> : <><Download size={9} /> Téléchargement</>}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-1 flex-shrink-0">
                    <button
                      onClick={() => toggleJobStatus(job.id)}
                      className={`p-1.5 rounded-lg border text-xs font-medium transition-all ${job.status === 'paused' ? 'bg-green-50 text-green-700 border-green-200 hover:bg-green-100' : 'bg-amber-50 text-amber-700 border-amber-200 hover:bg-amber-100'}`}
                      title={job.status === 'paused' ? 'Reprendre' : 'Mettre en pause'}
                    >
                      {job.status === 'paused' ? <Play size={13} /> : <Pause size={13} />}
                    </button>
                    <button
                      onClick={() => setJobs((prev) => prev.filter((j) => j.id !== job.id))}
                      className="p-1.5 rounded-lg hover:bg-red-50 text-gray-400 hover:text-red-500 transition-all"
                      title="Supprimer"
                    >
                      <StopCircle size={13} />
                    </button>
                  </div>
                </div>
              </div>
            ))}
            {jobs.length === 0 && (
              <div className="py-12 text-center">
                <Repeat size={32} className="text-gray-300 mx-auto mb-2" />
                <p className="text-gray-500 text-sm">Aucun job planifié</p>
                <button onClick={() => setShowNewJobForm(true)} className="mt-2 text-blue-600 text-sm font-medium hover:underline">Créer le premier job</button>
              </div>
            )}
          </div>
        </div>
      )}

      {activeSubTab === 'queue' && (
        <div className="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden">
          <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100 bg-gradient-to-r from-amber-50 to-orange-50">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-amber-500 to-orange-500 flex items-center justify-center shadow">
                <BarChart2 size={17} className="text-white" />
              </div>
              <div>
                <h2 className="text-base font-bold text-gray-900">File d&apos;Exports en Lot</h2>
                <p className="text-xs text-gray-500">Gérez la file d&apos;attente des exports massifs</p>
              </div>
            </div>
            <button
              onClick={addToQueue}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-600 text-white text-xs font-bold hover:bg-amber-700 transition-all shadow-sm"
            >
              <Plus size={13} /> Ajouter à la file
            </button>
          </div>

          <div className="divide-y divide-gray-100">
            {exportQueue.map((item, idx) => {
              const statusColors: Record<string, string> = {
                queued: 'bg-gray-100 text-gray-600 border-gray-200',
                processing: 'bg-blue-100 text-blue-700 border-blue-200',
                ready: 'bg-green-100 text-green-700 border-green-200',
                failed: 'bg-red-100 text-red-600 border-red-200',
              };
              const statusLabels: Record<string, string> = {
                queued: 'En file',
                processing: 'Traitement...',
                ready: 'Prêt',
                failed: 'Échec',
              };
              return (
                <div key={item.id} className="p-4 hover:bg-gray-50 transition-colors">
                  <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-lg bg-gray-100 flex items-center justify-center flex-shrink-0 text-xs font-bold text-gray-500">
                      #{idx + 1}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <p className="text-sm font-semibold text-gray-800">{item.template_name}</p>
                        <span className={`flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border ${statusColors[item.status]}`}>
                          {item.status === 'processing' && <RefreshCw size={9} className="animate-spin" />}
                          {item.status === 'ready' && <CheckCircle2 size={9} />}
                          {item.status === 'failed' && <AlertCircle size={9} />}
                          {statusLabels[item.status]}
                        </span>
                      </div>
                      <div className="flex items-center gap-3 text-[10px] text-gray-400 mb-1.5">
                        <span>{item.recipient_count} destinataire(s)</span>
                        <span>{item.format}</span>
                        <span>Ajouté le {new Date(item.queued_at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}</span>
                      </div>
                      {(item.status === 'processing' || item.status === 'ready') && (
                        <div className="h-1.5 bg-gray-200 rounded-full overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all duration-500 ${item.status === 'ready' ? 'bg-green-500' : 'bg-blue-500'}`}
                            style={{ width: `${item.progress}%` }}
                          />
                        </div>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 flex-shrink-0">
                      {item.status === 'ready' && item.download_url && (
                        <a
                          href={item.download_url}
                          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-green-600 text-white text-xs font-bold hover:bg-green-700 transition-all shadow-sm"
                        >
                          <Download size={12} /> Télécharger
                        </a>
                      )}
                      {item.status === 'failed' && (
                        <button className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-50 text-red-600 border border-red-200 text-xs font-medium hover:bg-red-100 transition-all">
                          <RefreshCw size={12} /> Réessayer
                        </button>
                      )}
                      <button
                        onClick={() => setExportQueue((prev) => prev.filter((e) => e.id !== item.id))}
                        className="p-1.5 rounded-lg hover:bg-red-50 text-gray-400 hover:text-red-500 transition-all"
                      >
                        <X size={13} />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
            {exportQueue.length === 0 && (
              <div className="py-12 text-center">
                <BarChart2 size={32} className="text-gray-300 mx-auto mb-2" />
                <p className="text-gray-500 text-sm">File d&apos;attente vide</p>
              </div>
            )}
          </div>
        </div>
      )}

      {activeSubTab === 'logs' && (
        <div className="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden">
          <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100 bg-gradient-to-r from-gray-50 to-slate-50">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-gray-600 to-slate-600 flex items-center justify-center shadow">
                <FileText size={17} className="text-white" />
              </div>
              <div>
                <h2 className="text-base font-bold text-gray-900">Historique des Exécutions</h2>
                <p className="text-xs text-gray-500">Suivi des jobs et envois automatiques</p>
              </div>
            </div>
          </div>
          <div className="divide-y divide-gray-100">
            {[
              { time: '2026-04-11T16:30:00Z', job: 'Certificats Formations — Quotidien', status: 'done', count: 8, mode: 'email', duration: '12s' },
              { time: '2026-04-11T09:00:00Z', job: 'Badges Arbitres — Hebdomadaire', status: 'done', count: 12, mode: 'download', duration: '8s' },
              { time: '2026-04-10T16:30:00Z', job: 'Certificats Formations — Quotidien', status: 'done', count: 7, mode: 'email', duration: '10s' },
              { time: '2026-04-09T08:00:00Z', job: 'Accréditations Championnat Mensuel', status: 'error', count: 0, mode: 'email', duration: '—' },
              { time: '2026-04-09T16:30:00Z', job: 'Certificats Formations — Quotidien', status: 'done', count: 9, mode: 'email', duration: '14s' },
              { time: '2026-04-08T09:00:00Z', job: 'Badges Arbitres — Hebdomadaire', status: 'done', count: 12, mode: 'download', duration: '9s' },
            ].map((log, i) => (
              <div key={i} className="flex items-center gap-3 px-5 py-3 hover:bg-gray-50 transition-colors">
                <div className={`w-7 h-7 rounded-full flex items-center justify-center flex-shrink-0 ${log.status === 'done' ? 'bg-green-100' : 'bg-red-100'}`}>
                  {log.status === 'done' ? <CheckCircle2 size={13} className="text-green-600" /> : <AlertCircle size={13} className="text-red-600" />}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-gray-800 truncate">{log.job}</p>
                  <p className="text-[10px] text-gray-400">
                    {new Date(log.time).toLocaleString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}
                    {' · '}{log.count} doc(s) · {log.mode === 'email' ? 'Email' : 'Téléchargement'} · {log.duration}
                  </p>
                </div>
                <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${log.status === 'done' ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-600'}`}>
                  {log.status === 'done' ? 'Succès' : 'Échec'}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function AdminTemplatesPage() {
  const supabase = createClient();
  const { toasts, removeToast, success: toastSuccess, error: toastError, warning: toastWarning } = useToast();
  const { profile } = useAuth();

  const [templates, setTemplates] = useState<CredentialTemplate[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [activeType, setActiveType] = useState<string>('all');
  const [activeTab, setActiveTab] = useState<'templates' | 'generator' | 'scheduling'>('templates');
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [showPreview, setShowPreview] = useState(false);
  const [previewTemplate, setPreviewTemplate] = useState<CredentialTemplate | null>(null);
  const [form, setForm] = useState<TemplateFormData>(EMPTY_FORM);
  const [deleteConfirm, setDeleteConfirm] = useState<string | null>(null);

  const sampleData = {
    full_name: 'Ahmed Ben Ali',
    role: 'Athlète',
    club: '[Nom du club affilié]',
    category: '-68kg Senior',
    discipline: 'Kyorugi',
    belt_grade: 'Ceinture noire',
    gender: 'Masculin',
    license_status: 'Active',
    valid_until: '31 décembre 2026',
    date: '15 Mai 2026',
    event: 'Championnat National 2026',
    license_number: 'TKD-2026-001',
  };
  const previewRecipient: RecipientRecord = {
    id: 'preview',
    full_name: sampleData.full_name,
    role: sampleData.role,
    club: sampleData.club,
    category: sampleData.category,
    email: '',
    date: sampleData.date,
    event: sampleData.event,
    license_number: sampleData.license_number,
    club_id: null,
    qr_token: 'TKD365-APERÇU',
    discipline: sampleData.discipline,
    belt_grade: sampleData.belt_grade,
    gender: sampleData.gender,
    license_status: sampleData.license_status,
    valid_until: sampleData.valid_until,
  };

  const loadTemplates = useCallback(async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('credential_templates')
        .select('*')
        .order('template_type')
        .order('created_at', { ascending: false });
      if (error) throw error;
      setTemplates(data || []);
    } catch (err: any) {
      toastError(err.message || 'Erreur de chargement');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { loadTemplates(); }, [loadTemplates]);

  function openCreate() {
    setForm(EMPTY_FORM);
    setEditingId(null);
    setShowForm(true);
  }

  function openLicensePreset() {
    setForm({ ...LICENSE_TEMPLATE_PRESET });
    setEditingId(null);
    setShowForm(true);
    toastSuccess('Préréglage Licence chargé. Vérifiez les informations puis enregistrez le modèle.');
  }

  function openEdit(tpl: CredentialTemplate) {
    setForm({
      name: tpl.name,
      template_type: tpl.template_type,
      format: tpl.template_type === 'license' ? 'CR80' : tpl.format,
      target_roles: tpl.target_roles,
      background_color: tpl.background_color,
      accent_color: tpl.accent_color,
      header_text: tpl.header_text || '',
      footer_text: tpl.footer_text || '',
      show_photo: tpl.show_photo,
      show_qr_code: tpl.show_qr_code,
      show_barcode: tpl.show_barcode,
      is_active: tpl.is_active,
    });
    setEditingId(tpl.id);
    setShowForm(true);
  }

  async function handleSave() {
    if (!form.name.trim()) { toastError('Le nom du modèle est requis'); return; }
    setSaving(true);
    try {
      const payload = {
        name: form.name.trim(),
        template_type: form.template_type,
        format: form.template_type === 'certificate' ? 'A4' : form.template_type === 'license' ? 'CR80' : 'A6',
        target_roles: form.target_roles,
        background_color: form.background_color,
        accent_color: form.accent_color,
        header_text: form.header_text || null,
        footer_text: form.footer_text || null,
        show_photo: form.show_photo,
        show_qr_code: form.show_qr_code,
        show_barcode: form.show_barcode,
        is_active: form.is_active,
        layout_config: {},
        created_by: profile?.id || null,
      };
      if (editingId) {
        const { error } = await supabase.from('credential_templates').update(payload).eq('id', editingId);
        if (error) throw error;
        toastSuccess('Modèle mis à jour avec succès');
      } else {
        const { error } = await supabase.from('credential_templates').insert(payload);
        if (error) throw error;
        toastSuccess('Modèle créé avec succès');
      }
      setShowForm(false);
      setEditingId(null);
      loadTemplates();
    } catch (err: any) {
      toastError(err.message || 'Erreur lors de la sauvegarde');
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(id: string) {
    try {
      const { error } = await supabase.from('credential_templates').delete().eq('id', id);
      if (error) throw error;
      toastSuccess('Modèle supprimé');
      setDeleteConfirm(null);
      loadTemplates();
    } catch (err: any) {
      toastError(err.message || 'Erreur lors de la suppression');
    }
  }

  async function toggleActive(tpl: CredentialTemplate) {
    try {
      const { error } = await supabase.from('credential_templates').update({ is_active: !tpl.is_active }).eq('id', tpl.id);
      if (error) throw error;
      setTemplates((prev) => prev.map((t) => t.id === tpl.id ? { ...t, is_active: !t.is_active } : t));
    } catch (err: any) {
      toastError(err.message || 'Erreur');
    }
  }

  function toggleRole(role: string) {
    setForm((prev) => ({
      ...prev,
      target_roles: prev.target_roles.includes(role)
        ? prev.target_roles.filter((r) => r !== role)
        : [...prev.target_roles, role],
    }));
  }

  const filtered = activeType === 'all' ? templates : templates.filter((t) => t.template_type === activeType);

  const typeConfig: Record<string, { color: string; label: string }> = {
    accreditation: { color: 'bg-blue-50 text-blue-700 border-blue-200', label: 'Accréditation' },
    badge: { color: 'bg-amber-50 text-amber-700 border-amber-200', label: 'Badge' },
    license: { color: 'bg-slate-50 text-slate-700 border-slate-200', label: 'Licence' },
    certificate: { color: 'bg-green-50 text-green-700 border-green-200', label: 'Certificat' },
  };

  return (
    <div className="min-h-screen bg-gray-50">
      <TopBar />
      <ToastContainer toasts={toasts} onRemove={removeToast} />

      <div className="max-w-7xl mx-auto px-4 py-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-6">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-amber-500 to-orange-600 flex items-center justify-center shadow-md">
              <Layers size={20} className="text-white" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-gray-900">Modèles de Documents</h1>
              <p className="text-sm text-gray-500">Licences CR80, accréditations et badges A6 recto verso; certificats A4</p>
            </div>
            <span className="ml-2 px-2 py-0.5 bg-red-100 text-red-700 text-xs font-bold rounded-full border border-red-200">
              SUPER ADMIN
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={loadTemplates}
              disabled={loading}
              className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium bg-white text-gray-600 border border-gray-200 hover:bg-gray-50 transition-all"
            >
              <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
              Actualiser
            </button>
            {activeTab === 'templates' && (
              <>
                <button
                  onClick={openLicensePreset}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-semibold bg-white text-slate-700 border border-slate-200 hover:bg-slate-50 transition-all"
                >
                  <FileText size={14} />
                  Préréglage Licence
                </button>
                <button
                  onClick={openCreate}
                  className="flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-semibold bg-primary-600 text-white hover:bg-primary-700 transition-all shadow-sm"
                >
                  <Plus size={14} />
                  Nouveau modèle
                </button>
              </>
            )}
          </div>
        </div>

        <div className="flex gap-1 mb-6 bg-white rounded-xl p-1 border border-gray-200 w-fit shadow-sm">
          {([
            { value: 'templates', label: 'Modèles' },
            { value: 'generator', label: 'Génération PDF' },
            { value: 'scheduling', label: 'Planification & Automatisation' },
          ] as const).map((tab) => (
            <button
              key={tab.value}
              onClick={() => setActiveTab(tab.value)}
              className={`flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-medium transition-all ${activeTab === tab.value ? 'bg-primary-600 text-white shadow-sm' : 'text-gray-600 hover:text-gray-800 hover:bg-gray-50'}`}
            >
              {tab.value === 'templates' && <Layers size={14} />}
              {tab.value === 'generator' && <Zap size={14} />}
              {tab.value === 'scheduling' && <Calendar size={14} />}
              {tab.label}
            </button>
          ))}
        </div>

        {activeTab === 'generator' ? (
          <PDFGenerationEngine templates={templates} />
        ) : activeTab === 'scheduling' ? (
          <BatchSchedulingPanel templates={templates} />
        ) : (
          <>
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4 mb-6">
              {TEMPLATE_TYPES.map((type) => {
                const count = templates.filter((t) => t.template_type === type.value).length;
                return (
                  <div key={type.value} className="bg-white rounded-2xl border border-gray-200 p-4 flex items-start gap-3">
                    <div className={`w-10 h-10 rounded-xl flex items-center justify-center border ${type.color}`}>
                      {type.value === 'accreditation' && <CreditCard size={14} />}
                      {type.value === 'badge' && <Tag size={14} />}
                      {type.value === 'license' && <FileText size={14} />}
                      {type.value === 'certificate' && <Award size={14} />}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between">
                        <h3 className="font-semibold text-gray-900 text-sm">{type.label}</h3>
                        <span className="text-xs font-bold text-gray-500">{count} modèle{count !== 1 ? 's' : ''}</span>
                      </div>
                      <p className="text-[11px] text-gray-500 mt-0.5 leading-relaxed">{type.desc}</p>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="flex gap-1 mb-4 bg-white rounded-xl p-1 border border-gray-200 w-fit shadow-sm">
              {[{ value: 'all', label: 'Tous' }, ...TEMPLATE_TYPES.map((t) => ({ value: t.value, label: t.label }))].map((tab) => (
                <button
                  key={tab.value}
                  onClick={() => setActiveType(tab.value)}
                  className={`flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-medium transition-all ${activeType === tab.value ? 'bg-primary-600 text-white shadow-sm' : 'text-gray-600 hover:text-gray-800 hover:bg-gray-50'}`}
                >
                  {tab.value === 'all' && <Layers size={13} />}
                  {tab.value === 'accreditation' && <CreditCard size={13} />}
                  {tab.value === 'badge' && <Tag size={13} />}
                  {tab.value === 'license' && <FileText size={13} />}
                  {tab.value === 'certificate' && <Award size={13} />}
                  {tab.label}
                </button>
              ))}
            </div>

            {loading ? (
              <div className="flex items-center justify-center h-48">
                <RefreshCw size={24} className="animate-spin text-primary-500" />
              </div>
            ) : filtered.length === 0 ? (
              <div className="flex flex-col items-center justify-center h-48 bg-white rounded-2xl border border-dashed border-gray-300">
                <Layers size={32} className="text-gray-300 mb-2" />
                <p className="text-gray-500 text-sm">Aucun modèle trouvé</p>
                <button onClick={openCreate} className="mt-3 text-primary-600 text-sm font-medium hover:underline">
                  Créer le premier modèle
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {filtered.map((tpl) => {
                  const tc = typeConfig[tpl.template_type];
                  return (
                    <div key={tpl.id} className={`bg-white rounded-2xl border shadow-sm overflow-hidden transition-all hover:shadow-md ${tpl.is_active ? 'border-gray-200' : 'border-gray-100 opacity-70'}`}>
                      <div className="h-1.5 w-full" style={{ backgroundColor: tpl.accent_color }} />
                      <div className="p-4">
                        <div className="flex items-start justify-between gap-2 mb-3">
                          <div className="flex items-center gap-2 min-w-0">
                            <div className={`w-8 h-8 rounded-lg flex items-center justify-center border flex-shrink-0 ${tc.color}`}>
                              {tpl.template_type === 'accreditation' && <CreditCard size={14} />}
                              {tpl.template_type === 'badge' && <Tag size={14} />}
                              {tpl.template_type === 'license' && <FileText size={14} />}
                              {tpl.template_type === 'certificate' && <Award size={14} />}
                            </div>
                            <div className="min-w-0">
                              <h3 className="font-semibold text-gray-900 text-sm truncate">{tpl.name}</h3>
                              <div className="flex items-center gap-1.5 mt-0.5">
                                <span className={`text-[10px] px-1.5 py-0.5 rounded-full border font-medium ${tc.color}`}>{tc.label}</span>
                                <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-gray-100 text-gray-600 border border-gray-200 font-medium">
                                  {tpl.template_type === 'license' ? 'CR80 · recto verso' : tpl.template_type === 'accreditation' || tpl.template_type === 'badge' ? `${tpl.format} · recto verso` : tpl.format}
                                </span>
                                {tpl.is_default && (
                                  <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-yellow-50 text-yellow-700 border border-yellow-200 font-medium flex items-center gap-0.5">
                                    <Star size={8} /> Défaut
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                          <button onClick={() => toggleActive(tpl)} className={`flex-shrink-0 ${tpl.is_active ? 'text-green-600' : 'text-gray-400'}`} title={tpl.is_active ? 'Désactiver' : 'Activer'}>
                            {tpl.is_active ? <ToggleRight size={20} /> : <ToggleLeft size={20} />}
                          </button>
                        </div>

                        <div className="mb-3">
                          <p className="text-[10px] text-gray-400 uppercase tracking-wider mb-1.5">Rôles cibles</p>
                          <div className="flex flex-wrap gap-1">
                            {tpl.target_roles.slice(0, 4).map((role) => {
                              const roleInfo = TARGET_ROLES.find((r) => r.value === role);
                              return (
                                <span key={role} className={`text-[10px] px-1.5 py-0.5 rounded-full font-medium ${roleInfo?.color || 'bg-gray-100 text-gray-600'}`}>
                                  {roleInfo?.label || role}
                                </span>
                              );
                            })}
                            {tpl.target_roles.length > 4 && <span className="text-[10px] text-gray-400 italic">+{tpl.target_roles.length - 4}</span>}
                            {tpl.target_roles.length === 0 && <span className="text-[10px] text-gray-400 italic">Tous les rôles</span>}
                          </div>
                        </div>

                        <div className="flex gap-2 mb-3 text-[10px] text-gray-500">
                          {tpl.show_photo && <span>📷 Photo</span>}
                          {tpl.show_qr_code && <span>📱 QR Code</span>}
                          {tpl.show_barcode && <span>📊 Code-barres</span>}
                        </div>

                        <div className="flex gap-2 pt-3 border-t border-gray-100">
                          <button
                            onClick={() => { setPreviewTemplate(tpl); setShowPreview(true); }}
                            className="flex-1 flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-lg text-xs font-medium bg-gray-50 text-gray-600 border border-gray-200 hover:bg-gray-100 transition-all"
                          >
                            <Eye size={12} /> Aperçu
                          </button>
                          <button
                            onClick={() => { setActiveTab('generator'); }}
                            className="flex-1 flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-lg text-xs font-medium bg-green-50 text-green-700 border border-green-200 hover:bg-green-100 transition-all"
                          >
                            <Download size={12} /> Générer
                          </button>
                          <button
                            onClick={() => openEdit(tpl)}
                            className="flex items-center justify-center px-2 py-1.5 rounded-lg text-xs font-medium bg-primary-50 text-primary-700 border border-primary-200 hover:bg-primary-100 transition-all"
                          >
                            <Edit2 size={12} />
                          </button>
                          {!tpl.is_default && (
                            <button
                              onClick={() => setDeleteConfirm(tpl.id)}
                              className="flex items-center justify-center px-2 py-1.5 rounded-lg text-xs font-medium bg-red-50 text-red-600 border border-red-200 hover:bg-red-100 transition-all"
                            >
                              <Trash2 size={12} />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}
      </div>

      {showForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between p-5 border-b border-gray-200 sticky top-0 bg-white z-10">
              <h2 className="text-lg font-bold text-gray-900">{editingId ? 'Modifier le modèle' : 'Nouveau modèle'}</h2>
              <button onClick={() => setShowForm(false)} className="p-2 rounded-lg hover:bg-gray-100 text-gray-500"><X size={18} /></button>
            </div>
            <div className="p-5 space-y-5">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1.5">Nom du modèle *</label>
                <input type="text" value={form.name} onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))} placeholder="Ex: Accréditation Athlète Standard" className="w-full px-3 py-2 rounded-lg border border-gray-200 text-sm focus:ring-2 focus:ring-primary-500 focus:border-primary-500" />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1.5">Type de document</label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {TEMPLATE_TYPES.map((type) => (
                    <button key={type.value} onClick={() => setForm((p) => ({ ...p, template_type: type.value as any, format: type.format as any }))} className={`flex flex-col items-center gap-1.5 p-3 rounded-xl border-2 text-xs font-medium transition-all ${form.template_type === type.value ? 'border-primary-500 bg-primary-50 text-primary-700' : 'border-gray-200 text-gray-600 hover:border-gray-300'}`}>
                      {type.value === 'accreditation' && <CreditCard size={16} />}
                      {type.value === 'badge' && <Tag size={16} />}
                      {type.value === 'license' && <FileText size={16} />}
                      {type.value === 'certificate' && <Award size={16} />}
                      <span>{type.label}</span>
                      <span className="text-[10px] text-gray-400">{type.displayFormat}</span>
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1.5">Rôles cibles</label>
                <div className="flex flex-wrap gap-2">
                  {TARGET_ROLES.map((role) => (
                    <button key={role.value} onClick={() => toggleRole(role.value)} className={`flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium border transition-all ${form.target_roles.includes(role.value) ? `${role.color} border-current` : 'bg-gray-50 text-gray-500 border-gray-200 hover:bg-gray-100'}`}>
                      {form.target_roles.includes(role.value) && <Check size={10} />}{role.label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1.5">Couleur de fond</label>
                  <div className="flex items-center gap-2">
                    <input type="color" value={form.background_color} onChange={(e) => setForm((p) => ({ ...p, background_color: e.target.value }))} className="w-10 h-10 rounded-lg border border-gray-200 cursor-pointer" />
                    <input type="text" value={form.background_color} onChange={(e) => setForm((p) => ({ ...p, background_color: e.target.value }))} className="flex-1 px-3 py-2 rounded-lg border border-gray-200 text-sm font-mono" />
                  </div>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1.5">Couleur d&apos;accent</label>
                  <div className="flex items-center gap-2">
                    <input type="color" value={form.accent_color} onChange={(e) => setForm((p) => ({ ...p, accent_color: e.target.value }))} className="w-10 h-10 rounded-lg border border-gray-200 cursor-pointer" />
                    <input type="text" value={form.accent_color} onChange={(e) => setForm((p) => ({ ...p, accent_color: e.target.value }))} className="flex-1 px-3 py-2 rounded-lg border border-gray-200 text-sm font-mono" />
                  </div>
                  <div className="flex gap-1.5 mt-2 flex-wrap">
                    {ACCENT_PRESETS.map((color) => (
                      <button key={color} onClick={() => setForm((p) => ({ ...p, accent_color: color }))} className={`w-6 h-6 rounded-full border-2 transition-all ${form.accent_color === color ? 'border-gray-800 scale-110' : 'border-transparent hover:scale-105'}`} style={{ backgroundColor: color }} />
                    ))}
                  </div>
                </div>
              </div>
              <div className="grid grid-cols-1 gap-3">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1.5">Texte d&apos;en-tête</label>
                  <input type="text" value={form.header_text} onChange={(e) => setForm((p) => ({ ...p, header_text: e.target.value }))} placeholder={COUNTRY_PROFILE.federation.name} className="w-full px-3 py-2 rounded-lg border border-gray-200 text-sm focus:ring-2 focus:ring-primary-500 focus:border-primary-500" />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1.5">Texte de pied de page</label>
                  <input type="text" value={form.footer_text} onChange={(e) => setForm((p) => ({ ...p, footer_text: e.target.value }))} placeholder="Document officiel — Non transférable" className="w-full px-3 py-2 rounded-lg border border-gray-200 text-sm focus:ring-2 focus:ring-primary-500 focus:border-primary-500" />
                </div>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">Options d&apos;affichage</label>
                <div className="grid grid-cols-2 gap-2">
                  {[
                    { key: 'show_photo', label: '📷 Photo du titulaire' },
                    { key: 'show_qr_code', label: '📱 QR Code de vérification' },
                    { key: 'show_barcode', label: '📊 Code-barres' },
                    { key: 'is_active', label: '✅ Modèle actif' },
                  ].filter((opt) => form.template_type !== 'license' || opt.key !== 'show_qr_code').map((opt) => (
                    <label key={opt.key} className="flex items-center gap-2 cursor-pointer p-2.5 rounded-lg border border-gray-200 hover:bg-gray-50">
                      <input type="checkbox" checked={form[opt.key as keyof TemplateFormData] as boolean} onChange={(e) => setForm((p) => ({ ...p, [opt.key]: e.target.checked }))} className="rounded border-gray-300 text-primary-600 focus:ring-primary-500" />
                      <span className="text-sm text-gray-700">{opt.label}</span>
                    </label>
                  ))}
                </div>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">Aperçu en temps réel</label>
                <div className="bg-gray-100 rounded-xl p-4 flex justify-center overflow-auto">
                  <div style={{ transform: 'scale(0.5)', transformOrigin: 'top center', marginBottom: form.template_type === 'certificate' ? '-148mm' : form.template_type === 'license' ? '-33mm' : '-74mm' }}>
                    <TemplatePreview
                      template={{ ...form, id: '', format: form.template_type === 'certificate' ? 'A4' : form.template_type === 'license' ? 'CR80' : 'A6', logo_url: null, is_default: false, created_at: '' } as CredentialTemplate}
                      sampleData={sampleData}
                    />
                  </div>
                </div>
              </div>
            </div>
            <div className="flex justify-end gap-2 p-5 border-t border-gray-200 sticky bottom-0 bg-white">
              <button onClick={() => setShowForm(false)} className="px-4 py-2 rounded-lg text-sm font-medium bg-gray-100 text-gray-700 hover:bg-gray-200 transition-all">Annuler</button>
              <button onClick={handleSave} disabled={saving} className="flex items-center gap-1.5 px-5 py-2 rounded-lg text-sm font-semibold bg-primary-600 text-white hover:bg-primary-700 transition-all">
                <Save size={14} />
                {saving ? 'Sauvegarde...' : editingId ? 'Mettre à jour' : 'Créer le modèle'}
              </button>
            </div>
          </div>
        </div>
      )}

      {showPreview && previewTemplate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-3xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between p-4 border-b border-gray-200 sticky top-0 bg-white z-10">
              <div className="flex items-center gap-2">
                <h2 className="text-base font-bold text-gray-900">Aperçu — {previewTemplate.name}</h2>
                <span className="text-xs px-2 py-0.5 bg-gray-100 text-gray-600 rounded-full border border-gray-200">
                  {previewTemplate.template_type === 'license'
                    ? 'CR80 · recto verso'
                    : previewTemplate.template_type === 'accreditation' || previewTemplate.template_type === 'badge'
                      ? `${previewTemplate.format} · recto verso`
                      : `Format ${previewTemplate.format}`}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button onClick={() => { if (!downloadCredentialPDF(previewTemplate, previewRecipient)) toastWarning(PRINT_FALLBACK_MESSAGE); }} className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-gray-100 text-gray-700 hover:bg-gray-200 transition-all">
                  <Printer size={13} /> Imprimer{previewTemplate.template_type === 'certificate' ? '' : ' recto verso'}
                </button>
                <button
                  onClick={() => { if (!downloadCredentialPDF(previewTemplate, previewRecipient)) toastWarning(PRINT_FALLBACK_MESSAGE); }}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-primary-50 text-primary-700 border border-primary-200 hover:bg-primary-100 transition-all"
                >
                  <Download size={13} /> Télécharger
                </button>
                <button onClick={() => setShowPreview(false)} className="p-2 rounded-lg hover:bg-gray-100 text-gray-500"><X size={18} /></button>
              </div>
            </div>
            <div className="p-6 flex justify-center bg-gray-100 min-h-[400px]">
              <TemplatePreview template={previewTemplate} sampleData={sampleData} />
            </div>
            <div className="p-4 border-t border-gray-200 bg-gray-50 rounded-b-2xl">
              <p className="text-xs text-gray-500 text-center">
                Aperçu avec données d&apos;exemple — {previewTemplate.template_type === 'certificate'
                  ? 'Le certificat reste sur une seule face.'
                  : 'L’impression produit un recto et un verso; activez le recto verso sur l’imprimante.'}
              </p>
            </div>
          </div>
        </div>
      )}

      {deleteConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
          <div className="bg-white rounded-2xl shadow-2xl p-6 max-w-sm w-full">
            <div className="flex items-center gap-3 mb-4">
              <div className="w-10 h-10 rounded-xl bg-red-100 flex items-center justify-center">
                <AlertCircle size={20} className="text-red-600" />
              </div>
              <div>
                <h3 className="font-bold text-gray-900">Supprimer le modèle ?</h3>
                <p className="text-sm text-gray-500">Cette action est irréversible.</p>
              </div>
            </div>
            <div className="flex gap-2">
              <button onClick={() => setDeleteConfirm(null)} className="flex-1 px-4 py-2 rounded-lg text-sm font-medium bg-gray-100 text-gray-700 hover:bg-gray-200">Annuler</button>
              <button onClick={() => handleDelete(deleteConfirm)} className="flex-1 px-4 py-2 rounded-lg text-sm font-semibold bg-red-600 text-white hover:bg-red-700">Supprimer</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
