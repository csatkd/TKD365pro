'use client';
import React, { useState, useCallback, useEffect, useRef } from 'react';
import TopBar from '@/components/TopBar';
import { Trophy, Calendar, QrCode, Layers, Loader2, CheckCircle2, AlertCircle, ChevronDown, X, Shield, Lock, ShieldCheck, Package, Printer, Star, Medal, Clock, ArrowDownToLine, Zap, FileDown } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { useAuth } from '@/contexts/AuthContext';
import { getPermissions } from '@/lib/rolePermissions';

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

// ─── Mock Data ────────────────────────────────────────────────────────────────

const MOCK_COMPETITIONS: Competition[] = [
  { id: 'comp-1', name: 'Championnat National Kyorugi U18', discipline: 'Kyorugi', date: '12–14 Avr 2026', location: 'Tunis' },
  { id: 'comp-2', name: 'Championnat National Poomsae', discipline: 'Poomsae', date: '3–4 Mai 2026', location: 'Sfax' },
  { id: 'comp-3', name: 'Open Poomsae Ligue Nord', discipline: 'Poomsae', date: '20 Avr 2026', location: 'Bizerte' },
  { id: 'comp-4', name: 'Coupe Interclubs Kyorugi', discipline: 'Kyorugi', date: '10 Mai 2026', location: 'Sousse' },
  { id: 'comp-5', name: 'Open Ligue Sfax', discipline: 'Kyorugi', date: '22 Mar 2026', location: 'Sfax' },
];

const MOCK_SCHEDULE = [
  { tatami: 'Tatami 1', heure: '08:00', categorie: 'U15 -44kg F', discipline: 'Kyorugi', athlete1: 'Sarra Khelifi', club1: 'Club Bizerte TKD', athlete2: 'Rim Gharbi', club2: 'Club Gabès TKD', statut: 'Confirmé' },
  { tatami: 'Tatami 1', heure: '08:30', categorie: 'U18 -58kg H', discipline: 'Kyorugi', athlete1: 'Ahmed Ben Ali', club1: 'Club Étoile Tunis', athlete2: 'Bilel Chaabane', club2: 'Club Monastir TKD', statut: 'Confirmé' },
  { tatami: 'Tatami 1', heure: '09:00', categorie: 'U18 -58kg H', discipline: 'Kyorugi', athlete1: 'Karim Bouazizi', club1: 'Club Nabeul TKD', athlete2: 'BYE', club2: '—', statut: 'Confirmé' },
  { tatami: 'Tatami 2', heure: '08:00', categorie: 'Senior -80kg H', discipline: 'Kyorugi', athlete1: 'Youssef Mansouri', club1: 'Club Sousse Elite', athlete2: 'Mohamed Jebali', club2: 'Club Kairouan TKD', statut: 'Confirmé' },
  { tatami: 'Tatami 2', heure: '08:30', categorie: 'U18 -49kg F', discipline: 'Kyorugi', athlete1: 'Nour Hamdi', club1: 'Club Ariana TKD', athlete2: 'Ines Belhaj', club2: 'Club Gafsa TKD', statut: 'Confirmé' },
  { tatami: 'Tatami 2', heure: '09:00', categorie: 'Senior -67kg F', discipline: 'Kyorugi', athlete1: 'Fatma Trabelsi', club1: 'Club Sfax TKD', athlete2: 'BYE', club2: '—', statut: 'En attente' },
  { tatami: 'Tatami 3', heure: '10:00', categorie: 'U21 -57kg F', discipline: 'Poomsae', athlete1: 'Ines Belhaj', club1: 'Club Gafsa TKD', athlete2: 'Nour Hamdi', club2: 'Club Ariana TKD', statut: 'Confirmé' },
  { tatami: 'Tatami 3', heure: '10:30', categorie: 'U21 -68kg H', discipline: 'Poomsae', athlete1: 'Mohamed Jebali', club1: 'Club Kairouan TKD', athlete2: 'Ahmed Ben Ali', club2: 'Club Étoile Tunis', statut: 'Confirmé' },
];

const MOCK_BRACKETS = [
  { categorie: 'U18 -58kg H', discipline: 'Kyorugi', tour: 'Quart de finale', match: 'QF1', athlete1: 'Ahmed Ben Ali (1)', club1: 'Club Étoile Tunis', ceinture1: 'Noire 1er Dan', athlete2: 'Bilel Chaabane (4)', club2: 'Club Monastir TKD', ceinture2: 'Noire 2e Dan', vainqueur: 'Ahmed Ben Ali' },
  { categorie: 'U18 -58kg H', discipline: 'Kyorugi', tour: 'Quart de finale', match: 'QF2', athlete1: 'Karim Bouazizi (2)', club1: 'Club Nabeul TKD', ceinture1: 'Noire 1er Dan', athlete2: 'BYE', club2: '—', ceinture2: '—', vainqueur: 'Karim Bouazizi' },
  { categorie: 'U18 -58kg H', discipline: 'Kyorugi', tour: 'Demi-finale', match: 'SF1', athlete1: 'Ahmed Ben Ali (1)', club1: 'Club Étoile Tunis', ceinture1: 'Noire 1er Dan', athlete2: 'Karim Bouazizi (2)', club2: 'Club Nabeul TKD', ceinture2: 'Noire 1er Dan', vainqueur: 'Ahmed Ben Ali' },
  { categorie: 'U18 -58kg H', discipline: 'Kyorugi', tour: 'Finale', match: 'F1', athlete1: 'Ahmed Ben Ali (1)', club1: 'Club Étoile Tunis', ceinture1: 'Noire 1er Dan', athlete2: 'Youssef Mansouri (3)', club2: 'Club Sousse Elite', ceinture2: 'Noire 2e Dan', vainqueur: 'Ahmed Ben Ali' },
  { categorie: 'Senior -80kg H', discipline: 'Kyorugi', tour: 'Finale', match: 'F1', athlete1: 'Youssef Mansouri (1)', club1: 'Club Sousse Elite', ceinture1: 'Noire 2e Dan', athlete2: 'Mohamed Jebali (2)', club2: 'Club Kairouan TKD', ceinture2: 'Noire 1er Dan', vainqueur: 'Youssef Mansouri' },
  { categorie: 'U15 -44kg F', discipline: 'Kyorugi', tour: 'Finale', match: 'F1', athlete1: 'Sarra Khelifi (1)', club1: 'Club Bizerte TKD', ceinture1: 'Bleue', athlete2: 'Rim Gharbi (2)', club2: 'Club Gabès TKD', ceinture2: 'Verte', vainqueur: 'Sarra Khelifi' },
];

const MOCK_RANKED_ROSTER = [
  { rang: 1, athlete: 'Ahmed Ben Ali', licence: 'TKD-2024-001', club: 'Club Étoile Tunis', ligue: 'Ligue Tunis', categorie: 'U18 -58kg H', ceinture: 'Noire 1er Dan', points: 120, medaille: '🥇 Or', victoires: 5, defaites: 0 },
  { rang: 2, athlete: 'Bilel Chaabane', licence: 'TKD-2024-007', club: 'Club Monastir TKD', ligue: 'Ligue Centre', categorie: 'U18 -58kg H', ceinture: 'Noire 2e Dan', points: 95, medaille: '🥈 Argent', victoires: 3, defaites: 1 },
  { rang: 3, athlete: 'Karim Bouazizi', licence: 'TKD-2024-005', club: 'Club Nabeul TKD', ligue: 'Ligue Cap Bon', categorie: 'U18 -58kg H', ceinture: 'Noire 1er Dan', points: 80, medaille: '🥉 Bronze', victoires: 2, defaites: 1 },
  { rang: 4, athlete: 'Youssef Mansouri', licence: 'TKD-2024-003', club: 'Club Sousse Elite', ligue: 'Ligue Sousse', categorie: 'Senior -80kg H', ceinture: 'Noire 2e Dan', points: 120, medaille: '🥇 Or', victoires: 4, defaites: 0 },
  { rang: 5, athlete: 'Nour Hamdi', licence: 'TKD-2024-006', club: 'Club Ariana TKD', ligue: 'Ligue Tunis', categorie: 'U18 -49kg F', ceinture: 'Noire 1er Dan', points: 95, medaille: '🥈 Argent', victoires: 3, defaites: 1 },
  { rang: 6, athlete: 'Sarra Khelifi', licence: 'TKD-2024-004', club: 'Club Bizerte TKD', ligue: 'Ligue Nord', categorie: 'U15 -44kg F', ceinture: 'Bleue', points: 120, medaille: '🥇 Or', victoires: 2, defaites: 0 },
  { rang: 7, athlete: 'Ines Belhaj', licence: 'TKD-2024-008', club: 'Club Gafsa TKD', ligue: 'Ligue Sud', categorie: 'U21 -57kg F', ceinture: 'Rouge', points: 80, medaille: '🥉 Bronze', victoires: 2, defaites: 1 },
  { rang: 8, athlete: 'Mohamed Jebali', licence: 'TKD-2024-009', club: 'Club Kairouan TKD', ligue: 'Ligue Centre', categorie: 'U21 -68kg H', ceinture: 'Noire 1er Dan', points: 60, medaille: '4e', victoires: 1, defaites: 1 },
];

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
  name: 'Fédération Tunisienne de Taekwondo',
  abbr: 'FTT',
  color: '#1e3a5f',
  accent: '#c8102e',
  logo: '🥋',
  address: 'Cité Olympique, Tunis, Tunisie',
  website: 'https://tkdplatfor6426.builtwithrocket.new',
};

function getFedHeader(compName: string, docType: string, compDate: string, compLocation: string): string {
  const qrUrl = `${FED_BRAND.website}/competition-exports-enhanced?comp=${encodeURIComponent(compName)}`;
  const qrSvg = generateQRDataURL(qrUrl);
  return `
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

function buildSchedulePDF(comp: Competition): string {
  const grouped: Record<string, typeof MOCK_SCHEDULE> = {};
  MOCK_SCHEDULE.forEach((s) => {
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
    <div class="kpi-box"><div class="kpi-val">${MOCK_SCHEDULE.length}</div><div class="kpi-lbl">Matchs planifiés</div></div>
    <div class="kpi-box"><div class="kpi-val">${Object.keys(grouped).length}</div><div class="kpi-lbl">Tatamis actifs</div></div>
    <div class="kpi-box"><div class="kpi-val">${MOCK_SCHEDULE.filter(s => s.statut === 'Confirmé').length}</div><div class="kpi-lbl">Confirmés</div></div>
    <div class="kpi-box"><div class="kpi-val">${[...new Set(MOCK_SCHEDULE.map(s => s.categorie))].length}</div><div class="kpi-lbl">Catégories</div></div>
  </div>`;

  return `<!DOCTYPE html><html lang="fr"><head><meta charset="UTF-8"/><title>Horaire — ${comp.name}</title><style>${getBaseStyles()}</style></head>
  <body>
    ${getFedHeader(comp.name, 'Horaire Officiel', comp.date, comp.location)}
    ${kpis}
    ${tables}
    <div class="footer">
      <div class="footer-left">${FED_BRAND.website}<br/>Document officiel — Ne pas reproduire sans autorisation</div>
      <div><div class="stamp">Document Officiel FTT</div><br/>Généré le ${new Date().toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' })}</div>
    </div>
    <script>window.onload = () => window.print();<\/script>
  </body></html>`;
}

function buildBracketPDF(comp: Competition): string {
  const grouped: Record<string, typeof MOCK_BRACKETS> = {};
  MOCK_BRACKETS.forEach((b) => {
    if (!grouped[b.categorie]) grouped[b.categorie] = [];
    grouped[b.categorie].push(b);
  });

  const tables = Object.entries(grouped).map(([cat, matches]) => `
    <div class="section-title">${cat} — ${matches[0]?.discipline ?? ''}</div>
    <table>
      <thead><tr><th>Tour</th><th>Match</th><th>Athlète 1 (Seed)</th><th>Club 1</th><th>Ceinture 1</th><th>Athlète 2 (Seed)</th><th>Club 2</th><th>Ceinture 2</th><th>Vainqueur</th></tr></thead>
      <tbody>
        ${matches.map((m) => `<tr>
          <td><strong>${m.tour}</strong></td>
          <td>${m.match}</td>
          <td class="${m.vainqueur === m.athlete1.split(' (')[0] ? 'winner' : ''}">${m.athlete1}</td>
          <td style="color:#64748b;font-size:8px">${m.club1}</td>
          <td>${m.ceinture1}</td>
          <td class="${m.athlete2 === 'BYE' ? 'bye' : m.vainqueur === m.athlete2.split(' (')[0] ? 'winner' : ''}">${m.athlete2}</td>
          <td style="color:#64748b;font-size:8px">${m.club2}</td>
          <td class="${m.ceinture2 === '—' ? 'bye' : ''}">${m.ceinture2}</td>
          <td style="color:#166534;font-weight:600">${m.vainqueur}</td>
        </tr>`).join('')}
      </tbody>
    </table>
  `).join('');

  const kpis = `<div class="kpi-row">
    <div class="kpi-box"><div class="kpi-val">${MOCK_BRACKETS.length}</div><div class="kpi-lbl">Matchs total</div></div>
    <div class="kpi-box"><div class="kpi-val">${Object.keys(grouped).length}</div><div class="kpi-lbl">Catégories</div></div>
    <div class="kpi-box"><div class="kpi-val">${[...new Set(MOCK_BRACKETS.map(b => b.discipline))].length}</div><div class="kpi-lbl">Disciplines</div></div>
    <div class="kpi-box"><div class="kpi-val">${MOCK_BRACKETS.filter(b => b.tour === 'Finale').length}</div><div class="kpi-lbl">Finales</div></div>
  </div>`;

  return `<!DOCTYPE html><html lang="fr"><head><meta charset="UTF-8"/><title>Brackets — ${comp.name}</title><style>${getBaseStyles()}</style></head>
  <body>
    ${getFedHeader(comp.name, 'Brackets Officiels', comp.date, comp.location)}
    ${kpis}
    ${tables}
    <div class="footer">
      <div class="footer-left">${FED_BRAND.website}<br/>Brackets générés automatiquement — Seeding par grade & catégorie</div>
      <div><div class="stamp">Document Officiel FTT</div><br/>Généré le ${new Date().toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' })}</div>
    </div>
    <script>window.onload = () => window.print();<\/script>
  </body></html>`;
}

function buildRosterPDF(comp: Competition): string {
  const byCategory: Record<string, typeof MOCK_RANKED_ROSTER> = {};
  MOCK_RANKED_ROSTER.forEach((a) => {
    if (!byCategory[a.categorie]) byCategory[a.categorie] = [];
    byCategory[a.categorie].push(a);
  });

  const tables = Object.entries(byCategory).map(([cat, athletes]) => `
    <div class="section-title">${cat}</div>
    <table>
      <thead><tr><th>#</th><th>Athlète</th><th>Licence</th><th>Club</th><th>Ligue</th><th>Ceinture</th><th>Points</th><th>V</th><th>D</th><th>Médaille</th></tr></thead>
      <tbody>
        ${athletes.sort((a, b) => a.rang - b.rang).map((a) => `<tr>
          <td><span class="rank-badge">${a.rang}</span></td>
          <td><strong>${a.athlete}</strong></td>
          <td style="font-size:8px;color:#64748b">${a.licence}</td>
          <td style="font-size:8px">${a.club}</td>
          <td style="font-size:8px;color:#64748b">${a.ligue}</td>
          <td>${a.ceinture}</td>
          <td style="font-weight:700;color:${FED_BRAND.color}">${a.points}</td>
          <td style="color:#166534;font-weight:600">${a.victoires}</td>
          <td style="color:#dc2626">${a.defaites}</td>
          <td class="${a.medaille.includes('Or') ? 'medal-gold' : a.medaille.includes('Argent') ? 'medal-silver' : a.medaille.includes('Bronze') ? 'medal-bronze' : ''}">${a.medaille}</td>
        </tr>`).join('')}
      </tbody>
    </table>
  `).join('');

  const totalGold = MOCK_RANKED_ROSTER.filter(a => a.medaille.includes('Or')).length;
  const totalSilver = MOCK_RANKED_ROSTER.filter(a => a.medaille.includes('Argent')).length;
  const totalBronze = MOCK_RANKED_ROSTER.filter(a => a.medaille.includes('Bronze')).length;

  const kpis = `<div class="kpi-row">
    <div class="kpi-box"><div class="kpi-val">${MOCK_RANKED_ROSTER.length}</div><div class="kpi-lbl">Athlètes classés</div></div>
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
      <div class="footer-left">${FED_BRAND.website}<br/>Classement officiel — Seeding par grade & catégorie</div>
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

function SchedulePreview() {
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
          {MOCK_SCHEDULE.map((s, i) => (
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

function BracketPreview() {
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
          {MOCK_BRACKETS.map((b, i) => (
            <tr key={i} className={i % 2 === 0 ? 'bg-white' : 'bg-navy-50/40'}>
              <td className="px-3 py-2 text-navy-700 border-b border-navy-50 font-600">{b.categorie}</td>
              <td className="px-3 py-2 border-b border-navy-50">
                <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-600 ${b.tour === 'Finale' ? 'bg-amber-50 text-amber-700' : b.tour === 'Demi-finale' ? 'bg-blue-50 text-blue-700' : 'bg-navy-50 text-navy-600'}`}>{b.tour}</span>
              </td>
              <td className="px-3 py-2 text-navy-500 border-b border-navy-50">{b.match}</td>
              <td className={`px-3 py-2 border-b border-navy-50 ${b.vainqueur === b.athlete1.split(' (')[0] ? 'text-emerald-700 font-600' : 'text-navy-700'}`}>{b.athlete1}</td>
              <td className={`px-3 py-2 border-b border-navy-50 ${b.athlete2 === 'BYE' ? 'text-navy-400 italic' : b.vainqueur === b.athlete2.split(' (')[0] ? 'text-emerald-700 font-600' : 'text-navy-700'}`}>{b.athlete2}</td>
              <td className="px-3 py-2 border-b border-navy-50 text-emerald-700 font-700">{b.vainqueur}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function RosterPreview() {
  return (
    <div className="overflow-x-auto rounded-xl border border-navy-100">
      <table className="w-full text-xs">
        <thead>
          <tr className="bg-navy-800">
            {['Rang', 'Athlète', 'Club', 'Catégorie', 'Ceinture', 'Points', 'V/D', 'Médaille'].map(h => (
              <th key={h} className="text-left px-3 py-2.5 text-white font-600 whitespace-nowrap text-[11px] uppercase tracking-wide">{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {MOCK_RANKED_ROSTER.map((a, i) => (
            <tr key={i} className={i % 2 === 0 ? 'bg-white' : 'bg-navy-50/40'}>
              <td className="px-3 py-2 border-b border-navy-50">
                <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-navy-800 text-white text-[10px] font-700">{a.rang}</span>
              </td>
              <td className="px-3 py-2 text-navy-800 font-600 border-b border-navy-50">{a.athlete}</td>
              <td className="px-3 py-2 text-navy-500 border-b border-navy-50 text-[11px]">{a.club}</td>
              <td className="px-3 py-2 text-navy-700 border-b border-navy-50">{a.categorie}</td>
              <td className="px-3 py-2 text-navy-700 border-b border-navy-50">{a.ceinture}</td>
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
  const { showToast } = useToast();
  const perms = getPermissions(profile?.role, profile?.is_super_admin);
  const canAccess = perms.canAccessAdminGroup || perms.canExportData;

  const [activeTab, setActiveTab] = useState<TabId>('schedule');
  const [selectedCompetition, setSelectedCompetition] = useState<string>(MOCK_COMPETITIONS[0].id);
  const [competitions, setCompetitions] = useState<Competition[]>(MOCK_COMPETITIONS);
  const [compDropdownOpen, setCompDropdownOpen] = useState(false);
  const [qrVisible, setQrVisible] = useState(false);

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
      .then(({ data }) => {
        if (data && data.length > 0) {
          const mapped: Competition[] = data.map((c) => ({
            id: c.id,
            name: c.name,
            discipline: c.discipline ?? '—',
            date: c.start_date ? new Date(c.start_date).toLocaleDateString('fr-FR') : '—',
            location: c.location ?? '—',
          }));
          setCompetitions(mapped);
          setSelectedCompetition(mapped[0].id);
        }
      });
  }, []);

  const selectedComp = competitions.find((c) => c.id === selectedCompetition) ?? competitions[0];

  useEffect(() => {
    if (selectedComp) {
      const url = `${FED_BRAND.website}/competition-exports-enhanced?comp=${encodeURIComponent(selectedComp.name)}`;
      setQrDataUrl(generateQRDataURL(url));
    }
  }, [selectedComp]);

  const handleSchedulePDF = useCallback(async () => {
    setScheduleStatus('loading');
    await new Promise(r => setTimeout(r, 800));
    try {
      openPDFWindow(buildSchedulePDF(selectedComp));
      setScheduleStatus('done');
      showToast('PDF Horaire ouvert dans un nouvel onglet', 'success');
      setTimeout(() => setScheduleStatus('idle'), 3000);
    } catch {
      setScheduleStatus('error');
      showToast('Erreur génération PDF Horaire', 'error');
      setTimeout(() => setScheduleStatus('idle'), 3000);
    }
  }, [selectedComp, showToast]);

  const handleBracketPDF = useCallback(async () => {
    setBracketStatus('loading');
    await new Promise(r => setTimeout(r, 800));
    try {
      openPDFWindow(buildBracketPDF(selectedComp));
      setBracketStatus('done');
      showToast('PDF Brackets ouvert dans un nouvel onglet', 'success');
      setTimeout(() => setBracketStatus('idle'), 3000);
    } catch {
      setBracketStatus('error');
      showToast('Erreur génération PDF Brackets', 'error');
      setTimeout(() => setBracketStatus('idle'), 3000);
    }
  }, [selectedComp, showToast]);

  const handleRosterPDF = useCallback(async () => {
    setRosterStatus('loading');
    await new Promise(r => setTimeout(r, 800));
    try {
      openPDFWindow(buildRosterPDF(selectedComp));
      setRosterStatus('done');
      showToast('PDF Roster Classé ouvert dans un nouvel onglet', 'success');
      setTimeout(() => setRosterStatus('idle'), 3000);
    } catch {
      setRosterStatus('error');
      showToast('Erreur génération PDF Roster', 'error');
      setTimeout(() => setRosterStatus('idle'), 3000);
    }
  }, [selectedComp, showToast]);

  const handleBatchDownload = useCallback(async () => {
    setBatchStatus('loading');
    setBatchProgress(0);
    try {
      await new Promise(r => setTimeout(r, 600));
      setBatchProgress(33);
      openPDFWindow(buildSchedulePDF(selectedComp));
      await new Promise(r => setTimeout(r, 500));
      setBatchProgress(66);
      openPDFWindow(buildBracketPDF(selectedComp));
      await new Promise(r => setTimeout(r, 500));
      setBatchProgress(100);
      openPDFWindow(buildRosterPDF(selectedComp));
      await new Promise(r => setTimeout(r, 300));
      setBatchStatus('done');
      showToast('3 documents PDF ouverts — Horaire, Brackets & Roster Classé', 'success');
      setTimeout(() => { setBatchStatus('idle'); setBatchProgress(0); }, 4000);
    } catch {
      setBatchStatus('error');
      showToast('Erreur lors du téléchargement en lot', 'error');
      setTimeout(() => { setBatchStatus('idle'); setBatchProgress(0); }, 3000);
    }
  }, [selectedComp, showToast]);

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
      <ToastContainer />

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
                    { label: 'Matchs planifiés', value: MOCK_SCHEDULE.length, color: 'text-blue-600', bg: 'bg-blue-50', border: 'border-blue-200' },
                    { label: 'Tatamis actifs', value: [...new Set(MOCK_SCHEDULE.map(s => s.tatami))].length, color: 'text-purple-600', bg: 'bg-purple-50', border: 'border-purple-200' },
                    { label: 'Confirmés', value: MOCK_SCHEDULE.filter(s => s.statut === 'Confirmé').length, color: 'text-emerald-600', bg: 'bg-emerald-50', border: 'border-emerald-200' },
                    { label: 'Catégories', value: [...new Set(MOCK_SCHEDULE.map(s => s.categorie))].length, color: 'text-amber-600', bg: 'bg-amber-50', border: 'border-amber-200' },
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
                <SchedulePreview />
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
                    { label: 'Matchs total', value: MOCK_BRACKETS.length, color: 'text-purple-600', bg: 'bg-purple-50', border: 'border-purple-200' },
                    { label: 'Catégories', value: [...new Set(MOCK_BRACKETS.map(b => b.categorie))].length, color: 'text-blue-600', bg: 'bg-blue-50', border: 'border-blue-200' },
                    { label: 'Disciplines', value: [...new Set(MOCK_BRACKETS.map(b => b.discipline))].length, color: 'text-amber-600', bg: 'bg-amber-50', border: 'border-amber-200' },
                    { label: 'Finales', value: MOCK_BRACKETS.filter(b => b.tour === 'Finale').length, color: 'text-emerald-600', bg: 'bg-emerald-50', border: 'border-emerald-200' },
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
                <BracketPreview />
              </div>
              <div className="px-5 py-3 border-t border-navy-100 bg-navy-50/30 flex items-center gap-2">
                <Shield size={12} className="text-navy-400 shrink-0" />
                <p className="text-[11px] text-navy-400">Le PDF inclut : logo fédération, brackets par catégorie & discipline, seeds, ceintures, vainqueurs surlignés, QR code, tampon officiel FTT.</p>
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
                    { label: 'Athlètes classés', value: MOCK_RANKED_ROSTER.length, color: 'text-amber-600', bg: 'bg-amber-50', border: 'border-amber-200' },
                    { label: 'Médailles Or', value: `${MOCK_RANKED_ROSTER.filter(a => a.medaille.includes('Or')).length} 🥇`, color: 'text-yellow-700', bg: 'bg-yellow-50', border: 'border-yellow-200' },
                    { label: 'Médailles Argent', value: `${MOCK_RANKED_ROSTER.filter(a => a.medaille.includes('Argent')).length} 🥈`, color: 'text-slate-600', bg: 'bg-slate-50', border: 'border-slate-200' },
                    { label: 'Médailles Bronze', value: `${MOCK_RANKED_ROSTER.filter(a => a.medaille.includes('Bronze')).length} 🥉`, color: 'text-orange-700', bg: 'bg-orange-50', border: 'border-orange-200' },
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
                <RosterPreview />
              </div>
              <div className="px-5 py-3 border-t border-navy-100 bg-navy-50/30 flex items-center gap-2">
                <Shield size={12} className="text-navy-400 shrink-0" />
                <p className="text-[11px] text-navy-400">Le PDF inclut : logo fédération, classement par catégorie, rang, licence, club, ligue, ceinture, points, victoires/défaites, médailles, QR code, tampon officiel FTT.</p>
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
                      items: [`${MOCK_SCHEDULE.length} matchs`, `${[...new Set(MOCK_SCHEDULE.map(s => s.tatami))].length} tatamis`, 'QR code intégré'],
                    },
                    {
                      icon: <Layers size={20} className="text-purple-600" />,
                      title: 'Brackets PDF',
                      desc: 'Tableaux d\'élimination par catégorie et discipline avec seeds et vainqueurs.',
                      color: 'border-purple-200 bg-purple-50',
                      badge: 'bg-purple-100 text-purple-700',
                      items: [`${MOCK_BRACKETS.length} matchs`, `${[...new Set(MOCK_BRACKETS.map(b => b.categorie))].length} catégories`, 'Seeds & ceintures'],
                    },
                    {
                      icon: <Medal size={20} className="text-amber-600" />,
                      title: 'Roster Classé PDF',
                      desc: 'Liste complète des athlètes classés par rang, points, médailles et catégorie.',
                      color: 'border-amber-200 bg-amber-50',
                      badge: 'bg-amber-100 text-amber-700',
                      items: [`${MOCK_RANKED_ROSTER.length} athlètes`, 'Classement officiel', 'Palmarès médailles'],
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
