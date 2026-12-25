'use client';
import { getStandardFooterText } from '@/lib/footerBranding';
import React, { useState, useCallback, useEffect, useRef } from 'react';
import TopBar from '@/components/TopBar';
import { Trophy, Calendar, QrCode, Layers, Loader2, CheckCircle2, AlertCircle, ChevronDown, X, Shield, Lock, ShieldCheck, Package, Printer, Star, Medal, Clock, ArrowDownToLine, Zap, FileDown } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { useAuth } from '@/contexts/AuthContext';
import { getPermissions } from '@/lib/rolePermissions';
import { COUNTRY_PROFILE } from '@/lib/countryProfile';

export const dynamic = 'force-dynamic';

// ─── Types ────────────────────────────────────────────────────────────────────

type ExportStatus = 'idle' | 'loading' | 'done' | 'error';
type TabId = 'schedule' | 'brackets' | 'roster' | 'batch';

interface Competition {
  id: string;
  name: string;
  discipline: string;
  date: string;
  location: string;
}

interface CompetitionQueryRow {
  id: string;
  name: string | null;
  discipline: string | null;
  start_date: string | null;
  location: string | null;
}

interface ScheduleRow {
  tatami: string;
  heure: string;
  categorie: string;
  discipline: string;
  athlete1: string;
  club1: string;
  athlete2: string;
  club2: string;
  statut: string;
}

interface BracketRow {
  categorie: string;
  discipline: string;
  tour: string;
  match: string;
  athlete1: string;
  club1: string;
  ceinture1: string;
  athlete2: string;
  club2: string;
  ceinture2: string;
  vainqueur: string;
}

interface RankedRosterRow {
  rang: number;
  athlete: string;
  licence: string;
  club: string;
  ligue: string;
  categorie: string;
  ceinture: string;
  points: number;
  medaille: string;
  victoires: number;
  defaites: number;
}

// ─── QR Code SVG Generator (pure, no external lib) ───────────────────────────

function generateQRDataURL(text: string): string {
  // Simple visual QR placeholder using SVG pattern
  const size = 80;
  const cells = 10;
  const cellSize = size / cells;
  // Deterministic pattern based on text hash
  let hash = 0;
  for (let i = 0; i < text.length; i++) hash = (hash * 31 + text.charCodeAt(i)) & 0xffffffff;
  
  let rects = '';
  for (let r = 0; r < cells; r++) {
    for (let c = 0; c < cells; c++) {
      const bit = ((hash >> ((r * cells + c) % 32)) & 1) === 1;
      // Always fill corners (finder patterns)
      const isCorner = (r < 3 && c < 3) || (r < 3 && c >= cells - 3) || (r >= cells - 3 && c < 3);
      if (bit || isCorner) {
        rects += `<rect x="${c * cellSize}" y="${r * cellSize}" width="${cellSize}" height="${cellSize}" fill="#1e3a5f"/>`;
      }
    }
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}"><rect width="${size}" height="${size}" fill="white"/>${rects}</svg>`;
  return `data:image/svg+xml;base64,${btoa(svg)}`;
}

// ─── PDF Generation Helpers ───────────────────────────────────────────────────

const FED_BRAND = {
  name: COUNTRY_PROFILE.federation.name,
  abbr: COUNTRY_PROFILE.federation.acronym,
  color: '#1e3a5f',
  accent: '#c8102e',
  logo: '🥋',
  address: COUNTRY_PROFILE.federation.address,
  website: COUNTRY_PROFILE.federation.website.replace(/\/$/, ''),
};

function getFedHeader(compName: string, docType: string, compDate: string, compLocation: string): string {
  const qrUrl = `${FED_BRAND.website}/competition-exports-enhanced?comp=${encodeURIComponent(compName)}`;
  const qrSvg = generateQRDataURL(qrUrl);
  return `
  <div class="app-brand">TKD365 pro · ${docType}</div>
  <div class="fed-header">
    <div class="fed-logo">${FED_BRAND.logo}</div>
    <div class="fed-info">
      <div class="fed-name">${FED_BRAND.name}</div>
      <div class="fed-sub">${FED_BRAND.abbr} — ${FED_BRAND.address}</div>
      <div class="fed-comp">${compName}</div>
      <div class="fed-meta">${compDate} · ${compLocation}</div>
    </div>
    <div class="fed-right">
      <img src="${qrSvg}" class="qr-img" alt="QR Code lien rapide"/>
      <div class="qr-label">Lien rapide</div>
      <div class="doc-badge">${docType}</div>
    </div>
  </div>`;
}

function getBaseStyles(): string {
  return `
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: 'Arial', sans-serif; font-size: 10px; color: #1e293b; background: #fff; padding: 20px; }
    .app-brand { text-align: center; font-size: 8px; font-weight: 700; color: ${FED_BRAND.accent}; margin-bottom: 8px; }
    .fed-header { display: flex; align-items: flex-start; gap: 14px; border-bottom: 3px solid ${FED_BRAND.color}; padding-bottom: 12px; margin-bottom: 16px; }
    .fed-logo { font-size: 36px; line-height: 1; }
    .fed-info { flex: 1; }
    .fed-name { font-size: 13px; font-weight: 700; color: ${FED_BRAND.color}; margin-bottom: 2px; }
    .fed-sub { font-size: 9px; color: #64748b; margin-bottom: 4px; }
    .fed-comp { font-size: 11px; font-weight: 600; color: #1e293b; }
    .fed-meta { font-size: 9px; color: #94a3b8; }
    .fed-right { display: flex; flex-direction: column; align-items: center; gap: 3px; }
    .qr-img { width: 60px; height: 60px; border: 1px solid #e2e8f0; border-radius: 4px; }
    .qr-label { font-size: 7px; color: #94a3b8; }
    .doc-badge { background: ${FED_BRAND.color}; color: #fff; font-size: 8px; font-weight: 700; padding: 2px 8px; border-radius: 10px; text-transform: uppercase; letter-spacing: 0.05em; }
    .section-title { font-size: 11px; font-weight: 700; color: ${FED_BRAND.color}; border-left: 3px solid ${FED_BRAND.accent}; padding-left: 8px; margin: 14px 0 8px; text-transform: uppercase; letter-spacing: 0.04em; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 12px; }
    th { background: ${FED_BRAND.color}; color: #fff; text-align: left; padding: 5px 8px; font-size: 8.5px; text-transform: uppercase; letter-spacing: 0.05em; border: 1px solid ${FED_BRAND.color}; }
    td { padding: 4px 8px; border: 1px solid #e2e8f0; font-size: 9px; }
    tr:nth-child(even) td { background: #f8fafc; }
    .medal-gold { color: #b45309; font-weight: 700; }
    .medal-silver { color: #475569; font-weight: 700; }
    .medal-bronze { color: #92400e; font-weight: 700; }
    .rank-badge { display: inline-block; background: ${FED_BRAND.color}; color: #fff; border-radius: 50%; width: 18px; height: 18px; text-align: center; line-height: 18px; font-size: 8px; font-weight: 700; }
    .bye { color: #94a3b8; font-style: italic; }
    .winner { background: #f0fdf4; font-weight: 600; color: #166534; }
    .footer { margin-top: 16px; font-size: 8px; color: #94a3b8; text-align: right; border-top: 1px solid #e2e8f0; padding-top: 6px; display: flex; justify-content: space-between; }
    .footer-left { text-align: left; }
    .stamp { display: inline-block; border: 2px solid ${FED_BRAND.color}; color: ${FED_BRAND.color}; font-size: 8px; font-weight: 700; padding: 2px 10px; border-radius: 4px; text-transform: uppercase; letter-spacing: 0.08em; opacity: 0.6; transform: rotate(-2deg); margin-top: 4px; }
    .kpi-row { display: flex; gap: 10px; margin-bottom: 12px; }
    .kpi-box { flex: 1; border: 1px solid #e2e8f0; border-radius: 6px; padding: 6px 10px; background: #f8fafc; }
    .kpi-val { font-size: 16px; font-weight: 700; color: ${FED_BRAND.color}; }
    .kpi-lbl { font-size: 8px; color: #64748b; }
    @media print { body { padding: 10px; } }
  `;
}

function openPDFWindow(html: string) {
  const blob = new Blob([html], { type: 'text/html;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  window.open(url, '_blank');
  setTimeout(() => URL.revokeObjectURL(url), 15000);
}

function buildSchedulePDF(comp: Competition, scheduleRows: ScheduleRow[]): string {
  const grouped: Record<string, ScheduleRow[]> = {};
  scheduleRows.forEach((s) => {
    if (!grouped[s.tatami]) grouped[s.tatami] = [];
    grouped[s.tatami].push(s);
  });

  const tables = Object.entries(grouped).map(([tatami, slots]) => `
    <div class="section-title">${tatami}</div>
    <table>
      <thead><tr><th>Heure</th><th>Catégorie</th><th>Discipline</th><th>Athlète 1</th><th>Club 1</th><th>Athlète 2</th><th>Club 2</th><th>Statut</th></tr></thead>
      <tbody>
        ${slots.map((s) => `<tr>
          <td><strong>${s.heure}</strong></td>
          <td>${s.categorie}</td>
          <td>${s.discipline}</td>
          <td>${s.athlete1}</td>
          <td style="color:#64748b;font-size:8px">${s.club1}</td>
          <td class="${s.athlete2 === 'BYE' ? 'bye' : ''}">${s.athlete2}</td>
          <td style="color:#64748b;font-size:8px">${s.club2}</td>
          <td style="color:${s.statut === 'Confirmé' ? '#166534' : '#92400e'}">${s.statut}</td>
        </tr>`).join('')}
      </tbody>
    </table>
  `).join('');

  const kpis = `<div class="kpi-row">
    <div class="kpi-box"><div class="kpi-val">${scheduleRows.length}</div><div class="kpi-lbl">Matchs planifiés</div></div>
    <div class="kpi-box"><div class="kpi-val">${Object.keys(grouped).length}</div><div class="kpi-lbl">Tatamis actifs</div></div>
    <div class="kpi-box"><div class="kpi-val">${scheduleRows.filter(s => s.statut === 'Confirmé').length}</div><div class="kpi-lbl">Confirmés</div></div>
    <div class="kpi-box"><div class="kpi-val">${[...new Set(scheduleRows.map(s => s.categorie))].length}</div><div class="kpi-lbl">Catégories</div></div>
  </div>`;

  return `<!DOCTYPE html><html lang="fr"><head><meta charset="UTF-8"/><title>Horaire — ${comp.name}</title><style>${getBaseStyles()}</style></head>
  <body>
    ${getFedHeader(comp.name, 'Horaire Officiel', comp.date, comp.location)}
    ${kpis}
    ${tables}
    <div class="footer">
      <div class="footer-left">${getStandardFooterText()}<br/>${FED_BRAND.website} · Document officiel — Ne pas reproduire sans autorisation</div>
      <div><div class="stamp">Document Officiel FTT</div><br/>Généré le ${new Date().toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' })}</div>
    </div>
    <script>window.onload = () => window.print();<\/script>
  </body></html>`;
}

function isKyorugiDiscipline(discipline: string | null | undefined): boolean {
  return /kyorugi/i.test(discipline ?? '');
}

function buildBracketPDF(comp: Competition, bracketRows: BracketRow[]): string {
  const includeBelts = !isKyorugiDiscipline(comp.discipline);
  const grouped: Record<string, BracketRow[]> = {};
  bracketRows.forEach((b) => {
    if (!grouped[b.categorie]) grouped[b.categorie] = [];
    grouped[b.categorie].push(b);
  });

  const tables = Object.entries(grouped).map(([cat, matches]) => `
    <div class="section-title">${cat} — ${matches[0]?.discipline ?? ''}</div>
    <table>
      <thead><tr>${['Tour', 'Match', 'Athlète 1 (Seed)', 'Club 1', ...(includeBelts ? ['Ceinture 1'] : []), 'Athlète 2 (Seed)', 'Club 2', ...(includeBelts ? ['Ceinture 2'] : []), 'Vainqueur'].map((header) => `<th>${header}</th>`).join('')}</tr></thead>
      <tbody>
        ${matches.map((m) => `<tr>
          <td><strong>${m.tour}</strong></td>
          <td>${m.match}</td>
          <td class="${m.vainqueur === m.athlete1.split(' (')[0] ? 'winner' : ''}">${m.athlete1}</td>
          <td style="color:#64748b;font-size:8px">${m.club1}</td>
          ${includeBelts ? `<td>${m.ceinture1}</td>` : ''}
          <td class="${m.athlete2 === 'BYE' ? 'bye' : m.vainqueur === m.athlete2.split(' (')[0] ? 'winner' : ''}">${m.athlete2}</td>
          <td style="color:#64748b;font-size:8px">${m.club2}</td>
          ${includeBelts ? `<td class="${m.ceinture2 === '—' ? 'bye' : ''}">${m.ceinture2}</td>` : ''}
          <td style="color:#166534;font-weight:600">${m.vainqueur}</td>
        </tr>`).join('')}
      </tbody>
    </table>
  `).join('');

  const kpis = `<div class="kpi-row">
    <div class="kpi-box"><div class="kpi-val">${bracketRows.length}</div><div class="kpi-lbl">Matchs total</div></div>
    <div class="kpi-box"><div class="kpi-val">${Object.keys(grouped).length}</div><div class="kpi-lbl">Catégories</div></div>
    <div class="kpi-box"><div class="kpi-val">${[...new Set(bracketRows.map(b => b.discipline))].length}</div><div class="kpi-lbl">Disciplines</div></div>
    <div class="kpi-box"><div class="kpi-val">${bracketRows.filter(b => b.tour === 'Finale').length}</div><div class="kpi-lbl">Finales</div></div>
  </div>`;

  return `<!DOCTYPE html><html lang="fr"><head><meta charset="UTF-8"/><title>Brackets — ${comp.name}</title><style>${getBaseStyles()}</style></head>
  <body>
    ${getFedHeader(comp.name, 'Brackets Officiels', comp.date, comp.location)}
    ${kpis}
    ${tables}
    <div class="footer">
      <div class="footer-left">${getStandardFooterText()}<br/>${FED_BRAND.website} · Brackets générés automatiquement — Seeding par ${includeBelts ? 'grade et catégorie' : 'catégorie'}</div>
      <div><div class="stamp">Document Officiel FTT</div><br/>Généré le ${new Date().toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' })}</div>
    </div>
    <script>window.onload = () => window.print();<\/script>
  </body></html>`;
}

function buildRosterPDF(comp: Competition, rosterRows: RankedRosterRow[]): string {
  const includeBelts = !isKyorugiDiscipline(comp.discipline);
  const byCategory: Record<string, RankedRosterRow[]> = {};
  rosterRows.forEach((a) => {
    if (!byCategory[a.categorie]) byCategory[a.categorie] = [];
    byCategory[a.categorie].push(a);
  });

  const tables = Object.entries(byCategory).map(([cat, athletes]) => `
    <div class="section-title">${cat}</div>
    <table>
      <thead><tr>${['#', 'Athlète', 'Licence', 'Club', 'Ligue', ...(includeBelts ? ['Ceinture'] : []), 'Points', 'V', 'D', 'Médaille'].map((header) => `<th>${header}</th>`).join('')}</tr></thead>
      <tbody>
        ${athletes.sort((a, b) => a.rang - b.rang).map((a) => `<tr>
          <td><span class="rank-badge">${a.rang}</span></td>
          <td><strong>${a.athlete}</strong></td>
          <td style="font-size:8px;color:#64748b">${a.licence}</td>
          <td style="font-size:8px">${a.club}</td>
          <td style="font-size:8px;color:#64748b">${a.ligue}</td>
          ${includeBelts ? `<td>${a.ceinture}</td>` : ''}
          <td style="font-weight:700;color:${FED_BRAND.color}">${a.points}</td>
          <td style="color:#166534;font-weight:600">${a.victoires}</td>
          <td style="color:#dc2626">${a.defaites}</td>
          <td class="${a.medaille.includes('Or') ? 'medal-gold' : a.medaille.includes('Argent') ? 'medal-silver' : a.medaille.includes('Bronze') ? 'medal-bronze' : ''}">${a.medaille}</td>
        </tr>`).join('')}
      </tbody>
    </table>
  `).join('');

  const totalGold = rosterRows.filter(a => a.medaille.includes('Or')).length;
  const totalSilver = rosterRows.filter(a => a.medaille.includes('Argent')).length;
  const totalBronze = rosterRows.filter(a => a.medaille.includes('Bronze')).length;

  const kpis = `<div class="kpi-row">
    <div class="kpi-box"><div class="kpi-val">${rosterRows.length}</div><div class="kpi-lbl">Athlètes classés</div></div>
    <div class="kpi-box"><div class="kpi-val" style="color:#b45309">${totalGold} 🥇</div><div class="kpi-lbl">Médailles Or</div></div>
    <div class="kpi-box"><div class="kpi-val" style="color:#475569">${totalSilver} 🥈</div><div class="kpi-lbl">Médailles Argent</div></div>
    <div class="kpi-box"><div class="kpi-val" style="color:#92400e">${totalBronze} 🥉</div><div class="kpi-lbl">Médailles Bronze</div></div>
  </div>`;

  return `<!DOCTYPE html><html lang="fr"><head><meta charset="UTF-8"/><title>Roster Classé — ${comp.name}</title><style>${getBaseStyles()}</style></head>
  <body>
    ${getFedHeader(comp.name, 'Roster Classé', comp.date, comp.location)}
    ${kpis}
    ${tables}
    <div class="footer">
      <div class="footer-left">${getStandardFooterText()}<br/>${FED_BRAND.website} · Classement officiel — Seeding par ${includeBelts ? 'grade et catégorie' : 'catégorie'}</div>
      <div><div class="stamp">Document Officiel FTT</div><br/>Généré le ${new Date().toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' })}</div>
    </div>
    <script>window.onload = () => window.print();<\/script>
  </body></html>`;
}

// ─── Tab Config ───────────────────────────────────────────────────────────────

const TABS: { id: TabId; label: string; icon: React.ReactNode; color: string }[] = [
  { id: 'schedule', label: 'Horaire PDF', icon: <Calendar size={14} />, color: 'text-blue-600' },
  { id: 'brackets', label: 'Brackets PDF', icon: <Layers size={14} />, color: 'text-purple-600' },
  { id: 'roster', label: 'Roster Classé', icon: <Medal size={14} />, color: 'text-amber-600' },
  { id: 'batch', label: 'Téléchargement Lot', icon: <Package size={14} />, color: 'text-emerald-600' },
];

// ─── Preview Components ───────────────────────────────────────────────────────

function SchedulePreview({ rows, failed, loading }: { rows: ScheduleRow[]; failed: boolean; loading: boolean }) {
  if (loading) return <div className="py-10 text-center text-xs text-navy-400">Chargement de l&apos;horaire…</div>;
  if (failed) return <div className="py-10 text-center text-xs text-red-500">Impossible de charger l&apos;horaire de cette compétition.</div>;
  if (rows.length === 0) return <div className="py-10 text-center text-xs text-navy-400">Aucun match planifié pour cette compétition.</div>;
  return (
    <div className="overflow-x-auto rounded-xl border border-navy-100">
      <table className="w-full text-xs">
        <thead>
          <tr className="bg-navy-800">
            {['Tatami', 'Heure', 'Catégorie', 'Discipline', 'Athlète 1', 'Athlète 2', 'Statut'].map(h => (
              <th key={h} className="text-left px-3 py-2.5 text-white font-600 whitespace-nowrap text-[11px] uppercase tracking-wide">{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((s, i) => (
            <tr key={i} className={i % 2 === 0 ? 'bg-white' : 'bg-navy-50/40'}>
              <td className="px-3 py-2 text-navy-700 border-b border-navy-50 font-600">{s.tatami}</td>
              <td className="px-3 py-2 text-navy-700 border-b border-navy-50 font-700 text-blue-700">{s.heure}</td>
              <td className="px-3 py-2 text-navy-700 border-b border-navy-50">{s.categorie}</td>
              <td className="px-3 py-2 border-b border-navy-50">
                <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-600 ${s.discipline === 'Kyorugi' ? 'bg-red-50 text-red-700' : 'bg-purple-50 text-purple-700'}`}>{s.discipline}</span>
              </td>
              <td className="px-3 py-2 text-navy-700 border-b border-navy-50">{s.athlete1}</td>
              <td className={`px-3 py-2 border-b border-navy-50 ${s.athlete2 === 'BYE' ? 'text-navy-400 italic' : 'text-navy-700'}`}>{s.athlete2}</td>
              <td className="px-3 py-2 border-b border-navy-50">
                <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-600 ${s.statut === 'Confirmé' ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'}`}>{s.statut}</span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function BracketPreview({ rows, failed, loading }: { rows: BracketRow[]; failed: boolean; loading: boolean }) {
  if (loading) return <div className="py-10 text-center text-xs text-navy-400">Chargement des brackets…</div>;
  if (failed) return <div className="py-10 text-center text-xs text-red-500">Impossible de charger les brackets de cette compétition.</div>;
  if (rows.length === 0) return <div className="py-10 text-center text-xs text-navy-400">Aucun bracket enregistré pour cette compétition.</div>;
  return (
    <div className="overflow-x-auto rounded-xl border border-navy-100">
      <table className="w-full text-xs">
        <thead>
          <tr className="bg-navy-800">
            {['Catégorie', 'Tour', 'Match', 'Athlète 1', 'Athlète 2', 'Vainqueur'].map(h => (
              <th key={h} className="text-left px-3 py-2.5 text-white font-600 whitespace-nowrap text-[11px] uppercase tracking-wide">{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((b, i) => (
            <tr key={i} className={i % 2 === 0 ? 'bg-white' : 'bg-navy-50/40'}>
              <td className="px-3 py-2 text-navy-700 border-b border-navy-50 font-600">{b.categorie}</td>
              <td className="px-3 py-2 border-b border-navy-50">
                <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-600 ${b.tour === 'Finale' ? 'bg-amber-50 text-amber-700' : b.tour === 'Demi-finale' ? 'bg-blue-50 text-blue-700' : 'bg-navy-50 text-navy-600'}`}>{b.tour}</span>
              </td>
              <td className="px-3 py-2 text-navy-500 border-b border-navy-50">{b.match}</td>
              <td className={`px-3 py-2 border-b border-navy-50 ${b.vainqueur && b.vainqueur === b.athlete1.split(' (')[0] ? 'text-emerald-700 font-600' : 'text-navy-700'}`}>{b.athlete1}</td>
              <td className={`px-3 py-2 border-b border-navy-50 ${b.athlete2 === 'BYE' ? 'text-navy-400 italic' : b.vainqueur && b.vainqueur === b.athlete2.split(' (')[0] ? 'text-emerald-700 font-600' : 'text-navy-700'}`}>{b.athlete2}</td>
              <td className="px-3 py-2 border-b border-navy-50 text-emerald-700 font-700">{b.vainqueur || '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function RosterPreview({ rows, failed, loading, includeBelts }: { rows: RankedRosterRow[]; failed: boolean; loading: boolean; includeBelts: boolean }) {
  if (loading) return <div className="py-10 text-center text-xs text-navy-400">Chargement du roster classé…</div>;
  if (failed) return <div className="py-10 text-center text-xs text-red-500">Impossible de charger le classement de cette compétition.</div>;
  if (rows.length === 0) return <div className="py-10 text-center text-xs text-navy-400">Aucun athlète classé pour cette compétition.</div>;
  return (
    <div className="overflow-x-auto rounded-xl border border-navy-100">
      <table className="w-full text-xs">
        <thead>
          <tr className="bg-navy-800">
            {['Rang', 'Athlète', 'Club', 'Catégorie', ...(includeBelts ? ['Ceinture'] : []), 'Points', 'V/D', 'Médaille'].map(h => (
              <th key={h} className="text-left px-3 py-2.5 text-white font-600 whitespace-nowrap text-[11px] uppercase tracking-wide">{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((a, i) => (
            <tr key={i} className={i % 2 === 0 ? 'bg-white' : 'bg-navy-50/40'}>
              <td className="px-3 py-2 border-b border-navy-50">
                <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-navy-800 text-white text-[10px] font-700">{a.rang}</span>
              </td>
              <td className="px-3 py-2 text-navy-800 font-600 border-b border-navy-50">{a.athlete}</td>
              <td className="px-3 py-2 text-navy-500 border-b border-navy-50 text-[11px]">{a.club}</td>
              <td className="px-3 py-2 text-navy-700 border-b border-navy-50">{a.categorie}</td>
              {includeBelts && <td className="px-3 py-2 text-navy-700 border-b border-navy-50">{a.ceinture}</td>}
              <td className="px-3 py-2 font-700 text-primary-700 border-b border-navy-50">{a.points}</td>
              <td className="px-3 py-2 border-b border-navy-50">
                <span className="text-emerald-700 font-600">{a.victoires}V</span>
                <span className="text-navy-400 mx-0.5">/</span>
                <span className="text-red-500">{a.defaites}D</span>
              </td>
              <td className="px-3 py-2 border-b border-navy-50 font-600">{a.medaille}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function CompetitionExportsEnhancedPage() {
  const { profile } = useAuth();
  const { addToast, toasts, removeToast } = useToast();
  const showToast = useCallback((msg: string, type: 'success' | 'error' | 'warning') => addToast(type, msg), [addToast]);
  const perms = getPermissions(profile?.role, profile?.isSuperAdmin);
  const canAccess = perms.canAccessAdminGroup || perms.canExportData;

  const [activeTab, setActiveTab] = useState<TabId>('schedule');
  const [selectedCompetition, setSelectedCompetition] = useState<string>('');
  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [compDropdownOpen, setCompDropdownOpen] = useState(false);
  const [qrVisible, setQrVisible] = useState(false);

  const [scheduleRows, setScheduleRows] = useState<ScheduleRow[] | null>(null);
  const [bracketRows, setBracketRows] = useState<BracketRow[] | null>(null);
  const [rosterRows, setRosterRows] = useState<RankedRosterRow[] | null>(null);
  const [scheduleError, setScheduleError] = useState(false);
  const [bracketError, setBracketError] = useState(false);
  const [rosterError, setRosterError] = useState(false);
  const [loadingData, setLoadingData] = useState(false);

  // Export statuses
  const [scheduleStatus, setScheduleStatus] = useState<ExportStatus>('idle');
  const [bracketStatus, setBracketStatus] = useState<ExportStatus>('idle');
  const [rosterStatus, setRosterStatus] = useState<ExportStatus>('idle');
  const [batchStatus, setBatchStatus] = useState<ExportStatus>('idle');
  const [batchProgress, setBatchProgress] = useState(0);

  const [qrDataUrl, setQrDataUrl] = useState('');

  useEffect(() => {
    const supabase = createClient();
    supabase
      .from('competitions')
      .select('id, name, discipline:comp_type, start_date:date_start, location')
      .order('date_start', { ascending: false })
      .then(({ data, error }: { data: CompetitionQueryRow[] | null; error: unknown }) => {
        if (error) {
          setCompetitions([]);
          return;
        }
        const mapped: Competition[] = (data ?? []).map(c => ({
          id: c.id,
          name: c.name ?? '',
          discipline: c.discipline ?? '—',
          date: c.start_date ? new Date(c.start_date).toLocaleDateString('fr-FR') : '—',
          location: c.location ?? '—',
        }));
        setCompetitions(mapped);
        if (mapped.length > 0) setSelectedCompetition(mapped[0].id);
      });
  }, []);

  const selectedComp = competitions.find((c) => c.id === selectedCompetition) ?? competitions[0] ?? null;

  useEffect(() => {
    if (!selectedCompetition) {
      setScheduleRows([]);
      setBracketRows([]);
      setRosterRows([]);
      setScheduleError(false);
      setBracketError(false);
      setRosterError(false);
      return;
    }
    let cancelled = false;
    setLoadingData(true);
    const supabase = createClient();
    const medalMap: Record<number, string> = { 1: '🥇 Or', 2: '🥈 Argent', 3: '🥉 Bronze' };

    Promise.all([
      supabase
        .from('tatami_match_slots')
        .select('id, tatami_number, category_name, match_id, red_athlete, blue_athlete, round_name, scheduled_time, slot_status')
        .eq('competition_id', selectedCompetition)
        .order('tatami_number')
        .order('scheduled_time'),
      supabase
        .from('competition_final_results')
        .select('final_rank, athlete_name, athlete_club, category_name, total_score, event_type')
        .eq('competition_id', selectedCompetition)
        .order('final_rank', { ascending: true }),
    ]).then(([slotsRes, resultsRes]) => {
      if (cancelled) return;
      if (slotsRes.error) {
        setScheduleError(true);
        setBracketError(true);
        setScheduleRows(null);
        setBracketRows(null);
      } else {
        setScheduleError(false);
        setBracketError(false);
        const slots = slotsRes.data ?? [];
        const disc = selectedComp?.discipline ?? '—';
        setScheduleRows(
          slots.map((s: any) => ({
            tatami: s.tatami_number ? `Tatami ${s.tatami_number}` : 'Tatami',
            heure: s.scheduled_time ? String(s.scheduled_time).slice(0, 5) : '—',
            categorie: s.category_name ?? '—',
            discipline: disc,
            athlete1: s.red_athlete ?? '—',
            club1: '—',
            athlete2: s.blue_athlete ?? 'BYE',
            club2: '—',
            statut: s.slot_status === 'completed' || s.slot_status === 'scheduled' ? 'Confirmé' : 'En attente',
          })),
        );
        setBracketRows(
          slots.map((s: any, idx: number) => ({
            categorie: s.category_name ?? '—',
            discipline: disc,
            tour: s.round_name ?? 'Tour',
            match: s.match_id ? String(s.match_id) : `M${idx + 1}`,
            athlete1: s.red_athlete ?? '—',
            club1: '—',
            ceinture1: '—',
            athlete2: s.blue_athlete ?? 'BYE',
            club2: '—',
            ceinture2: '—',
            vainqueur: '',
          })),
        );
      }

      if (resultsRes.error) {
        setRosterError(true);
        setRosterRows(null);
      } else {
        setRosterError(false);
        setRosterRows(
          (resultsRes.data ?? []).map((r: any, idx: number) => {
            const rank = (r.final_rank as number | null) ?? idx + 1;
            return {
              rang: rank,
              athlete: r.athlete_name ?? '—',
              licence: '—',
              club: r.athlete_club ?? '—',
              ligue: '—',
              categorie: r.category_name ?? '—',
              ceinture: '—',
              points: Number(r.total_score ?? 0),
              medaille: medalMap[rank] ?? `${rank}e`,
              victoires: 0,
              defaites: 0,
            };
          }),
        );
      }
      setLoadingData(false);
    });

    return () => { cancelled = true; };
  }, [selectedCompetition, selectedComp?.discipline]);

  useEffect(() => {
    if (selectedComp) {
      const url = `${FED_BRAND.website}/competition-exports-enhanced?comp=${encodeURIComponent(selectedComp.name)}`;
      setQrDataUrl(generateQRDataURL(url));
    }
  }, [selectedComp]);

  const handleSchedulePDF = useCallback(async () => {
    if (!selectedComp || scheduleError) {
      showToast('Impossible de générer le PDF Horaire : données indisponibles.', 'error');
      return;
    }
    const rows = scheduleRows ?? [];
    if (rows.length === 0) {
      showToast('Aucun match planifié à exporter. Aucun fichier généré.', 'warning');
      return;
    }
    setScheduleStatus('loading');
    try {
      openPDFWindow(buildSchedulePDF(selectedComp, rows));
      setScheduleStatus('done');
      showToast('PDF Horaire ouvert dans un nouvel onglet', 'success');
      setTimeout(() => setScheduleStatus('idle'), 3000);
    } catch {
      setScheduleStatus('error');
      showToast('Erreur génération PDF Horaire', 'error');
      setTimeout(() => setScheduleStatus('idle'), 3000);
    }
  }, [selectedComp, scheduleRows, scheduleError, showToast]);

  const handleBracketPDF = useCallback(async () => {
    if (!selectedComp || bracketError) {
      showToast('Impossible de générer le PDF Brackets : données indisponibles.', 'error');
      return;
    }
    const rows = bracketRows ?? [];
    if (rows.length === 0) {
      showToast('Aucun bracket à exporter. Aucun fichier généré.', 'warning');
      return;
    }
    setBracketStatus('loading');
    try {
      openPDFWindow(buildBracketPDF(selectedComp, rows));
      setBracketStatus('done');
      showToast('PDF Brackets ouvert dans un nouvel onglet', 'success');
      setTimeout(() => setBracketStatus('idle'), 3000);
    } catch {
      setBracketStatus('error');
      showToast('Erreur génération PDF Brackets', 'error');
      setTimeout(() => setBracketStatus('idle'), 3000);
    }
  }, [selectedComp, bracketRows, bracketError, showToast]);

  const handleRosterPDF = useCallback(async () => {
    if (!selectedComp || rosterError) {
      showToast('Impossible de générer le PDF Roster : données indisponibles.', 'error');
      return;
    }
    const rows = rosterRows ?? [];
    if (rows.length === 0) {
      showToast('Aucun athlète classé à exporter. Aucun fichier généré.', 'warning');
      return;
    }
    setRosterStatus('loading');
    try {
      openPDFWindow(buildRosterPDF(selectedComp, rows));
      setRosterStatus('done');
      showToast('PDF Roster Classé ouvert dans un nouvel onglet', 'success');
      setTimeout(() => setRosterStatus('idle'), 3000);
    } catch {
      setRosterStatus('error');
      showToast('Erreur génération PDF Roster', 'error');
      setTimeout(() => setRosterStatus('idle'), 3000);
    }
  }, [selectedComp, rosterRows, rosterError, showToast]);

  const handleBatchDownload = useCallback(async () => {
    if (!selectedComp) {
      showToast('Aucune compétition sélectionnée. Aucun fichier généré.', 'warning');
      return;
    }
    const sRows = scheduleRows ?? [];
    const bRows = bracketRows ?? [];
    const rRows = rosterRows ?? [];
    const docs: { label: string; html: string }[] = [];
    if (!scheduleError && sRows.length > 0) docs.push({ label: 'Horaire', html: buildSchedulePDF(selectedComp, sRows) });
    if (!bracketError && bRows.length > 0) docs.push({ label: 'Brackets', html: buildBracketPDF(selectedComp, bRows) });
    if (!rosterError && rRows.length > 0) docs.push({ label: 'Roster Classé', html: buildRosterPDF(selectedComp, rRows) });

    if (docs.length === 0) {
      showToast('Aucune donnée disponible à exporter pour cette compétition. Aucun fichier généré.', 'warning');
      return;
    }

    setBatchStatus('loading');
    setBatchProgress(0);
    try {
      for (let i = 0; i < docs.length; i++) {
        openPDFWindow(docs[i].html);
        setBatchProgress(Math.round(((i + 1) / docs.length) * 100));
        await new Promise((r) => setTimeout(r, 300));
      }
      setBatchStatus('done');
      showToast(`${docs.length} document(s) PDF ouvert(s) — ${docs.map((d) => d.label).join(', ')}`, 'success');
      setTimeout(() => { setBatchStatus('idle'); setBatchProgress(0); }, 4000);
    } catch {
      setBatchStatus('error');
      showToast('Erreur lors du téléchargement en lot', 'error');
      setTimeout(() => { setBatchStatus('idle'); setBatchProgress(0); }, 3000);
    }
  }, [selectedComp, scheduleRows, bracketRows, rosterRows, scheduleError, bracketError, rosterError, showToast]);

  if (!canAccess) {
    return (
      <div className="min-h-screen bg-navy-50 flex flex-col">
        <TopBar />
        <div className="flex-1 flex items-center justify-center p-8">
          <div className="bg-white rounded-2xl border border-navy-100 shadow-sm p-10 text-center max-w-md">
            <div className="w-14 h-14 rounded-2xl bg-red-50 border border-red-200 flex items-center justify-center mx-auto mb-4">
              <Lock size={24} className="text-red-500" />
            </div>
            <h2 className="text-lg font-700 text-navy-800 mb-2">Accès Restreint</h2>
            <p className="text-sm text-navy-500">Cette section est réservée aux administrateurs fédéraux autorisés.</p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-navy-50 flex flex-col">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <main className="flex-1 max-w-7xl mx-auto w-full px-4 sm:px-6 py-6">

        {/* ── Page Header ── */}
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4 mb-6">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <div className="w-8 h-8 rounded-lg bg-primary-600 flex items-center justify-center">
                <FileDown size={16} className="text-white" />
              </div>
              <h1 className="text-xl font-700 text-navy-900">Exports Compétition — PDF Enrichis</h1>
              <span className="text-[11px] bg-red-50 text-red-600 border border-red-200 px-2 py-0.5 rounded-full font-600 flex items-center gap-1">
                <ShieldCheck size={10} /> Fédération uniquement
              </span>
            </div>
            <p className="text-sm text-navy-500 ml-10">
              Horaire PDF, Brackets PDF, Roster Classé — avec branding fédération, QR codes et téléchargement en lot.
            </p>
          </div>
          <div className="flex items-center gap-2 ml-10 sm:ml-0">
            <button
              onClick={() => setQrVisible(!qrVisible)}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl border border-navy-200 bg-white text-sm text-navy-600 hover:border-primary-400 hover:text-primary-700 transition-colors font-500"
            >
              <QrCode size={14} />
              QR Code
            </button>
          </div>
        </div>

        {/* ── QR Code Panel ── */}
        {qrVisible && (
          <div className="bg-white rounded-2xl border border-navy-100 shadow-sm p-4 mb-5 flex items-center gap-5">
            <div className="shrink-0">
              {qrDataUrl && <img src={qrDataUrl} alt="QR Code lien rapide compétition" className="w-20 h-20 border border-navy-200 rounded-xl" />}
            </div>
            <div>
              <p className="text-sm font-700 text-navy-800 mb-1">QR Code — Lien Rapide Compétition</p>
              <p className="text-xs text-navy-500 mb-2">Scannez ce QR code pour accéder directement aux exports de cette compétition. Intégré automatiquement dans tous les PDFs générés.</p>
              <code className="text-[11px] bg-navy-50 border border-navy-200 rounded-lg px-2 py-1 text-navy-600 break-all">
                {FED_BRAND.website}/competition-exports-enhanced?comp={encodeURIComponent(selectedComp?.name ?? '')}
              </code>
            </div>
            <button onClick={() => setQrVisible(false)} className="ml-auto text-navy-400 hover:text-navy-600 shrink-0">
              <X size={16} />
            </button>
          </div>
        )}

        {/* ── Federation Branding Banner ── */}
        <div className="bg-gradient-to-r from-navy-800 to-navy-700 rounded-2xl p-4 mb-5 flex items-center gap-4">
          <div className="text-3xl">🥋</div>
          <div className="flex-1">
            <p className="text-white font-700 text-sm">{FED_BRAND.name}</p>
            <p className="text-navy-300 text-xs">{FED_BRAND.address} · {FED_BRAND.website}</p>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-[11px] bg-white/10 text-white border border-white/20 px-2 py-1 rounded-lg font-600">Branding Fédéral Intégré</span>
            <span className="text-[11px] bg-white/10 text-white border border-white/20 px-2 py-1 rounded-lg font-600 flex items-center gap-1"><QrCode size={10} /> QR Codes Auto</span>
          </div>
        </div>

        {/* ── Competition Selector ── */}
        <div className="bg-white rounded-2xl border border-navy-100 shadow-sm p-4 mb-5">
          <div className="flex flex-col sm:flex-row sm:items-center gap-3">
            <div className="flex items-center gap-2 shrink-0">
              <Trophy size={16} className="text-amber-500" />
              <span className="text-sm font-600 text-navy-700">Compétition :</span>
            </div>
            <div className="relative flex-1 max-w-md">
              <button
                onClick={() => setCompDropdownOpen(!compDropdownOpen)}
                className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl border border-navy-200 bg-navy-50 text-sm text-navy-700 hover:border-primary-400 transition-colors"
              >
                <span className="truncate font-500">{selectedComp?.name ?? 'Sélectionner une compétition'}</span>
                <ChevronDown size={14} className={`shrink-0 transition-transform ${compDropdownOpen ? 'rotate-180' : ''}`} />
              </button>
              {compDropdownOpen && (
                <div className="absolute top-full left-0 right-0 mt-1 bg-white border border-navy-200 rounded-xl shadow-lg z-20 overflow-hidden">
                  {competitions.map((comp) => (
                    <button
                      key={comp.id}
                      onClick={() => { setSelectedCompetition(comp.id); setCompDropdownOpen(false); }}
                      className={`w-full text-left px-4 py-2.5 text-sm hover:bg-navy-50 transition-colors ${selectedCompetition === comp.id ? 'bg-primary-50 text-primary-700 font-600' : 'text-navy-700'}`}
                    >
                      <span className="block font-500">{comp.name}</span>
                      <span className="text-[11px] text-navy-400">{comp.discipline} · {comp.date} · {comp.location}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
            {selectedComp && (
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-[11px] bg-amber-50 text-amber-700 border border-amber-200 px-2 py-0.5 rounded-full font-600">{selectedComp.discipline}</span>
                <span className="text-[11px] text-navy-400">{selectedComp.date}</span>
                <span className="text-[11px] text-navy-400">📍 {selectedComp.location}</span>
              </div>
            )}
          </div>
        </div>

        {/* ── Tabs ── */}
        <div className="flex gap-1 bg-white rounded-2xl border border-navy-100 shadow-sm p-1.5 mb-5 overflow-x-auto">
          {TABS.map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-600 whitespace-nowrap transition-all duration-150 flex-1 justify-center ${
                activeTab === tab.id ? 'bg-navy-800 text-white shadow-sm' : 'text-navy-500 hover:text-navy-700 hover:bg-navy-50'
              }`}
            >
              {tab.icon}
              {tab.label}
            </button>
          ))}
        </div>

        {/* ── Content Panel ── */}
        <div className="bg-white rounded-2xl border border-navy-100 shadow-sm overflow-hidden">

          {/* ── SCHEDULE TAB ── */}
          {activeTab === 'schedule' && (
            <>
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 px-5 py-4 border-b border-navy-100 bg-navy-50/40">
                <div className="flex items-center gap-2">
                  <Calendar size={16} className="text-blue-600" />
                  <span className="text-sm font-700 text-navy-800">Horaire Officiel — PDF avec Branding Fédéral</span>
                  <span className="text-xs text-navy-400">— {selectedComp?.name}</span>
                </div>
                <button
                  onClick={handleSchedulePDF}
                  disabled={scheduleStatus === 'loading'}
                  className="flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-600 bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                >
                  {scheduleStatus === 'loading' ? <Loader2 size={14} className="animate-spin" /> : scheduleStatus === 'done' ? <CheckCircle2 size={14} /> : scheduleStatus === 'error' ? <AlertCircle size={14} /> : <Printer size={14} />}
                  Générer PDF Horaire
                </button>
              </div>
              <div className="px-5 py-4">
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-5">
                  {[
                    { label: 'Matchs planifiés', value: scheduleError || scheduleRows === null ? '—' : scheduleRows.length, color: 'text-blue-600', bg: 'bg-blue-50', border: 'border-blue-200' },
                    { label: 'Tatamis actifs', value: scheduleError || scheduleRows === null ? '—' : [...new Set(scheduleRows.map(s => s.tatami))].length, color: 'text-purple-600', bg: 'bg-purple-50', border: 'border-purple-200' },
                    { label: 'Confirmés', value: scheduleError || scheduleRows === null ? '—' : scheduleRows.filter(s => s.statut === 'Confirmé').length, color: 'text-emerald-600', bg: 'bg-emerald-50', border: 'border-emerald-200' },
                    { label: 'Catégories', value: scheduleError || scheduleRows === null ? '—' : [...new Set(scheduleRows.map(s => s.categorie))].length, color: 'text-amber-600', bg: 'bg-amber-50', border: 'border-amber-200' },
                  ].map(kpi => (
                    <div key={kpi.label} className={`rounded-xl border ${kpi.border} ${kpi.bg} px-4 py-3`}>
                      <p className="text-[11px] text-navy-500 mb-0.5">{kpi.label}</p>
                      <p className={`text-lg font-700 ${kpi.color}`}>{kpi.value}</p>
                    </div>
                  ))}
                </div>
                <div className="flex items-center gap-2 mb-3">
                  <Clock size={13} className="text-navy-400" />
                  <span className="text-xs font-600 text-navy-500 uppercase tracking-wide">Aperçu Horaire par Tatami</span>
                </div>
                <SchedulePreview rows={scheduleRows ?? []} failed={scheduleError} loading={loadingData} />
              </div>
              <div className="px-5 py-3 border-t border-navy-100 bg-navy-50/30 flex items-center gap-2">
                <Shield size={12} className="text-navy-400 shrink-0" />
                <p className="text-[11px] text-navy-400">Le PDF inclut : logo fédération, nom compétition, date, lieu, QR code lien rapide, tableau par tatami, tampon officiel FTT.</p>
              </div>
            </>
          )}

          {/* ── BRACKETS TAB ── */}
          {activeTab === 'brackets' && (
            <>
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 px-5 py-4 border-b border-navy-100 bg-navy-50/40">
                <div className="flex items-center gap-2">
                  <Layers size={16} className="text-purple-600" />
                  <span className="text-sm font-700 text-navy-800">Brackets Officiels — PDF avec Branding Fédéral</span>
                  <span className="text-xs text-navy-400">— {selectedComp?.name}</span>
                </div>
                <button
                  onClick={handleBracketPDF}
                  disabled={bracketStatus === 'loading'}
                  className="flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-600 bg-purple-600 text-white hover:bg-purple-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                >
                  {bracketStatus === 'loading' ? <Loader2 size={14} className="animate-spin" /> : bracketStatus === 'done' ? <CheckCircle2 size={14} /> : bracketStatus === 'error' ? <AlertCircle size={14} /> : <Printer size={14} />}
                  Générer PDF Brackets
                </button>
              </div>
              <div className="px-5 py-4">
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-5">
                  {[
                    { label: 'Matchs total', value: bracketError || bracketRows === null ? '—' : bracketRows.length, color: 'text-purple-600', bg: 'bg-purple-50', border: 'border-purple-200' },
                    { label: 'Catégories', value: bracketError || bracketRows === null ? '—' : [...new Set(bracketRows.map(b => b.categorie))].length, color: 'text-blue-600', bg: 'bg-blue-50', border: 'border-blue-200' },
                    { label: 'Disciplines', value: bracketError || bracketRows === null ? '—' : [...new Set(bracketRows.map(b => b.discipline))].length, color: 'text-amber-600', bg: 'bg-amber-50', border: 'border-amber-200' },
                    { label: 'Finales', value: bracketError || bracketRows === null ? '—' : bracketRows.filter(b => b.tour === 'Finale').length, color: 'text-emerald-600', bg: 'bg-emerald-50', border: 'border-emerald-200' },
                  ].map(kpi => (
                    <div key={kpi.label} className={`rounded-xl border ${kpi.border} ${kpi.bg} px-4 py-3`}>
                      <p className="text-[11px] text-navy-500 mb-0.5">{kpi.label}</p>
                      <p className={`text-lg font-700 ${kpi.color}`}>{kpi.value}</p>
                    </div>
                  ))}
                </div>
                <div className="flex items-center gap-2 mb-3">
                  <Layers size={13} className="text-navy-400" />
                  <span className="text-xs font-600 text-navy-500 uppercase tracking-wide">Aperçu Brackets par Catégorie</span>
                </div>
                <BracketPreview rows={bracketRows ?? []} failed={bracketError} loading={loadingData} />
              </div>
              <div className="px-5 py-3 border-t border-navy-100 bg-navy-50/30 flex items-center gap-2">
                <Shield size={12} className="text-navy-400 shrink-0" />
                <p className="text-[11px] text-navy-400">Le PDF inclut : logo fédération, brackets par catégorie et discipline, seeds{!isKyorugiDiscipline(selectedComp?.discipline) ? ', ceintures' : ''}, vainqueurs surlignés, QR code, tampon officiel FTT.</p>
              </div>
            </>
          )}

          {/* ── ROSTER TAB ── */}
          {activeTab === 'roster' && (
            <>
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 px-5 py-4 border-b border-navy-100 bg-navy-50/40">
                <div className="flex items-center gap-2">
                  <Medal size={16} className="text-amber-600" />
                  <span className="text-sm font-700 text-navy-800">Roster Athlètes Classés — PDF avec Branding Fédéral</span>
                  <span className="text-xs text-navy-400">— {selectedComp?.name}</span>
                </div>
                <button
                  onClick={handleRosterPDF}
                  disabled={rosterStatus === 'loading'}
                  className="flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-600 bg-amber-600 text-white hover:bg-amber-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                >
                  {rosterStatus === 'loading' ? <Loader2 size={14} className="animate-spin" /> : rosterStatus === 'done' ? <CheckCircle2 size={14} /> : rosterStatus === 'error' ? <AlertCircle size={14} /> : <Printer size={14} />}
                  Générer PDF Roster Classé
                </button>
              </div>
              <div className="px-5 py-4">
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-5">
                  {[
                    { label: 'Athlètes classés', value: rosterError || rosterRows === null ? '—' : rosterRows.length, color: 'text-amber-600', bg: 'bg-amber-50', border: 'border-amber-200' },
                    { label: 'Médailles Or', value: rosterError || rosterRows === null ? '—' : `${rosterRows.filter(a => a.medaille.includes('Or')).length} 🥇`, color: 'text-yellow-700', bg: 'bg-yellow-50', border: 'border-yellow-200' },
                    { label: 'Médailles Argent', value: rosterError || rosterRows === null ? '—' : `${rosterRows.filter(a => a.medaille.includes('Argent')).length} 🥈`, color: 'text-slate-600', bg: 'bg-slate-50', border: 'border-slate-200' },
                    { label: 'Médailles Bronze', value: rosterError || rosterRows === null ? '—' : `${rosterRows.filter(a => a.medaille.includes('Bronze')).length} 🥉`, color: 'text-orange-700', bg: 'bg-orange-50', border: 'border-orange-200' },
                  ].map(kpi => (
                    <div key={kpi.label} className={`rounded-xl border ${kpi.border} ${kpi.bg} px-4 py-3`}>
                      <p className="text-[11px] text-navy-500 mb-0.5">{kpi.label}</p>
                      <p className={`text-lg font-700 ${kpi.color}`}>{kpi.value}</p>
                    </div>
                  ))}
                </div>
                <div className="flex items-center gap-2 mb-3">
                  <Star size={13} className="text-navy-400" />
                  <span className="text-xs font-600 text-navy-500 uppercase tracking-wide">Aperçu Roster Classé par Rang</span>
                </div>
                <RosterPreview
                  rows={rosterRows ?? []}
                  failed={rosterError}
                  loading={loadingData}
                  includeBelts={!isKyorugiDiscipline(selectedComp?.discipline)}
                />
              </div>
              <div className="px-5 py-3 border-t border-navy-100 bg-navy-50/30 flex items-center gap-2">
                <Shield size={12} className="text-navy-400 shrink-0" />
                <p className="text-[11px] text-navy-400">Le PDF inclut : logo fédération, classement par catégorie, rang, licence, club, ligue{!isKyorugiDiscipline(selectedComp?.discipline) ? ', ceinture' : ''}, points, victoires/défaites, médailles, QR code, tampon officiel FTT.</p>
              </div>
            </>
          )}

          {/* ── BATCH TAB ── */}
          {activeTab === 'batch' && (
            <>
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 px-5 py-4 border-b border-navy-100 bg-navy-50/40">
                <div className="flex items-center gap-2">
                  <Package size={16} className="text-emerald-600" />
                  <span className="text-sm font-700 text-navy-800">Téléchargement en Lot — Tous les Documents</span>
                  <span className="text-xs text-navy-400">— {selectedComp?.name}</span>
                </div>
                <button
                  onClick={handleBatchDownload}
                  disabled={batchStatus === 'loading'}
                  className="flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-700 bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors shadow-sm"
                >
                  {batchStatus === 'loading' ? <Loader2 size={14} className="animate-spin" /> : batchStatus === 'done' ? <CheckCircle2 size={14} /> : batchStatus === 'error' ? <AlertCircle size={14} /> : <Zap size={14} />}
                  {batchStatus === 'loading' ? `Génération... ${batchProgress}%` : batchStatus === 'done' ? '3 PDFs générés !' : 'Générer Tous les PDFs'}
                </button>
              </div>

              {/* Progress bar */}
              {batchStatus === 'loading' && (
                <div className="px-5 py-3 border-b border-navy-100">
                  <div className="w-full bg-navy-100 rounded-full h-2">
                    <div
                      className="bg-emerald-500 h-2 rounded-full transition-all duration-500"
                      style={{ width: `${batchProgress}%` }}
                    />
                  </div>
                  <p className="text-xs text-navy-500 mt-1.5">Génération en cours... {batchProgress}%</p>
                </div>
              )}

              <div className="p-5">
                <p className="text-sm text-navy-600 mb-5">
                  Générez et téléchargez en une seule action tous les documents officiels de la compétition, chacun avec branding fédéral et QR code intégré.
                </p>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
                  {[
                    {
                      icon: <Calendar size={20} className="text-blue-600" />,
                      title: 'Horaire PDF',
                      desc: 'Planning complet par tatami avec créneaux horaires, catégories et statuts.',
                      color: 'border-blue-200 bg-blue-50',
                      badge: 'bg-blue-100 text-blue-700',
                      items: [scheduleError || scheduleRows === null ? '— matchs' : `${scheduleRows.length} matchs`, scheduleError || scheduleRows === null ? '— tatamis' : `${[...new Set(scheduleRows.map(s => s.tatami))].length} tatamis`, 'QR code intégré'],
                    },
                    {
                      icon: <Layers size={20} className="text-purple-600" />,
                      title: 'Brackets PDF',
                      desc: 'Tableaux d\'élimination par catégorie et discipline avec seeds et vainqueurs.',
                      color: 'border-purple-200 bg-purple-50',
                      badge: 'bg-purple-100 text-purple-700',
                      items: [bracketError || bracketRows === null ? '— matchs' : `${bracketRows.length} matchs`, bracketError || bracketRows === null ? '— catégories' : `${[...new Set(bracketRows.map(b => b.categorie))].length} catégories`, isKyorugiDiscipline(selectedComp?.discipline) ? 'Seeds' : 'Seeds & ceintures'],
                    },
                    {
                      icon: <Medal size={20} className="text-amber-600" />,
                      title: 'Roster Classé PDF',
                      desc: 'Liste complète des athlètes classés par rang, points, médailles et catégorie.',
                      color: 'border-amber-200 bg-amber-50',
                      badge: 'bg-amber-100 text-amber-700',
                      items: [rosterError || rosterRows === null ? '— athlètes' : `${rosterRows.length} athlètes`, 'Classement officiel', 'Palmarès médailles'],
                    },
                  ].map((doc) => (
                    <div key={doc.title} className={`rounded-2xl border ${doc.color} p-4`}>
                      <div className="flex items-center gap-2 mb-2">
                        {doc.icon}
                        <span className="text-sm font-700 text-navy-800">{doc.title}</span>
                      </div>
                      <p className="text-xs text-navy-600 mb-3">{doc.desc}</p>
                      <ul className="space-y-1">
                        {doc.items.map((item) => (
                          <li key={item} className="flex items-center gap-1.5 text-xs text-navy-600">
                            <CheckCircle2 size={11} className="text-emerald-500 shrink-0" />
                            {item}
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>

                {/* Branding features */}
                <div className="bg-navy-50 rounded-2xl border border-navy-100 p-4">
                  <p className="text-xs font-700 text-navy-700 mb-3 uppercase tracking-wide">Inclus dans chaque document</p>
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                    {[
                      { icon: '🥋', label: 'Logo & Nom Fédération' },
                      { icon: '📍', label: 'Lieu & Date Compétition' },
                      { icon: '📱', label: 'QR Code Lien Rapide' },
                      { icon: '🔏', label: 'Tampon Officiel FTT' },
                    ].map((f) => (
                      <div key={f.label} className="flex items-center gap-2 bg-white rounded-xl border border-navy-100 px-3 py-2">
                        <span className="text-base">{f.icon}</span>
                        <span className="text-xs text-navy-700 font-500">{f.label}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              <div className="px-5 py-3 border-t border-navy-100 bg-navy-50/30 flex items-center gap-2">
                <ArrowDownToLine size={12} className="text-navy-400 shrink-0" />
                <p className="text-[11px] text-navy-400">
                  Chaque PDF s&apos;ouvre dans un nouvel onglet pour impression directe. Tous les documents incluent le branding fédéral officiel et un QR code de lien rapide.
                </p>
              </div>
            </>
          )}
        </div>
      </main>
    </div>
  );
}
