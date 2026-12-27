'use client';
import { withStandardFooterText } from '@/lib/footerBranding';
import React, { useState, useEffect, useRef } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { Printer, RefreshCw, ChevronDown, Search, FileText } from 'lucide-react';

// ─── Types ────────────────────────────────────────────────────────────────────

interface Competition {
  id: string;
  name: string;
  date_start: string | null;
  city: string | null;
  venue?: string | null;
}

interface MatchSlot {
  id: string;
  competition_id: string;
  category_name: string;
  match_id: string;
  red_athlete: string;
  blue_athlete: string;
  round_name: string;
  tatami_number: number;
  scheduled_time: string;
  slot_status: string;
  bracket_id: string;
}

interface MatchSheetData {
  competition: Competition | null;
  match: MatchSlot | null;
  // Manual overrides
  redName: string;
  redClub: string;
  redWeight: string;
  redNationality: string;
  blueName: string;
  blueClub: string;
  blueWeight: string;
  blueNationality: string;
  category: string;
  tatami: string;
  round: string;
  matchNumber: string;
  date: string;
  venue: string;
  refereeName: string;
  judgeA: string;
  judgeB: string;
  judgeC: string;
}

// ─── Print Styles ─────────────────────────────────────────────────────────────

const PrintStyles = () => (
  <style>{`
    @media print {
      body * { visibility: hidden !important; }
      #match-sheet-print, #match-sheet-print * { visibility: visible !important; }
      #match-sheet-print { 
        position: fixed !important; 
        top: 0 !important; 
        left: 0 !important; 
        width: 210mm !important;
        min-height: 297mm !important;
        padding: 10mm !important;
        background: white !important;
        font-family: 'Arial', sans-serif !important;
      }
      .no-print { display: none !important; }
    }
    @page { size: A4 portrait; margin: 10mm; }
  `}</style>
);

// ─── Score Row Component ──────────────────────────────────────────────────────

function ScoreRow({ round, isTotal = false }: { round: string; isTotal?: boolean }) {
  const base = isTotal
    ? 'bg-gray-100 font-bold text-sm' :'bg-white text-sm';
  return (
    <tr className={base}>
      <td className="border border-gray-400 px-2 py-1.5 text-center font-medium w-24">{round}</td>
      {/* Red scores */}
      <td className="border border-gray-400 px-1 py-1.5 text-center w-12 print:bg-red-50">&nbsp;</td>
      <td className="border border-gray-400 px-1 py-1.5 text-center w-12 print:bg-red-50">&nbsp;</td>
      <td className="border border-gray-400 px-1 py-1.5 text-center w-12 print:bg-red-50">&nbsp;</td>
      <td className="border border-gray-400 px-1 py-1.5 text-center w-16 bg-red-50 font-semibold">&nbsp;</td>
      {/* Blue scores */}
      <td className="border border-gray-400 px-1 py-1.5 text-center w-16 bg-blue-50 font-semibold">&nbsp;</td>
      <td className="border border-gray-400 px-1 py-1.5 text-center w-12 print:bg-blue-50">&nbsp;</td>
      <td className="border border-gray-400 px-1 py-1.5 text-center w-12 print:bg-blue-50">&nbsp;</td>
      <td className="border border-gray-400 px-1 py-1.5 text-center w-12 print:bg-blue-50">&nbsp;</td>
    </tr>
  );
}

// ─── Match Sheet Document ─────────────────────────────────────────────────────

function MatchSheetDocument({ data }: { data: MatchSheetData }) {
  const today = data.date || new Date().toLocaleDateString('fr-FR');

  return (
    <div id="match-sheet-print" className="bg-white border-2 border-gray-800 p-6 font-sans text-gray-900 max-w-[210mm] mx-auto">
      {/* Header */}
      <div className="border-b-2 border-gray-800 pb-3 mb-4">
        <div className="flex items-start justify-between">
          <div>
            <div className="text-xs text-gray-500 uppercase tracking-widest font-semibold mb-0.5">Fédération Ivoirienne de Taekwondo</div>
            <h1 className="text-xl font-black uppercase tracking-wide text-gray-900">Feuille de Match Officielle</h1>
            <div className="text-xs text-gray-500 mt-0.5">Document officiel — Kyorugi</div>
          </div>
          <div className="text-right text-xs text-gray-600 space-y-0.5">
            <div className="font-semibold text-sm text-gray-800">{data.competition?.name || '___________________________'}</div>
            <div>{data.venue || data.competition?.city || '___________________________'}</div>
            <div>{today}</div>
          </div>
        </div>
      </div>

      {/* Match Info Bar */}
      <div className="grid grid-cols-4 gap-2 mb-4 text-xs">
        <div className="border border-gray-400 rounded p-2">
          <div className="text-gray-500 uppercase font-semibold mb-0.5">Catégorie</div>
          <div className="font-bold text-sm text-gray-900">{data.category || '___________'}</div>
        </div>
        <div className="border border-gray-400 rounded p-2">
          <div className="text-gray-500 uppercase font-semibold mb-0.5">Tatami</div>
          <div className="font-bold text-sm text-gray-900">{data.tatami ? `Tatami ${data.tatami}` : '___________'}</div>
        </div>
        <div className="border border-gray-400 rounded p-2">
          <div className="text-gray-500 uppercase font-semibold mb-0.5">Tour</div>
          <div className="font-bold text-sm text-gray-900">{data.round || '___________'}</div>
        </div>
        <div className="border border-gray-400 rounded p-2">
          <div className="text-gray-500 uppercase font-semibold mb-0.5">N° Combat</div>
          <div className="font-bold text-sm text-gray-900">{data.matchNumber || '___________'}</div>
        </div>
      </div>

      {/* Fighters */}
      <div className="grid grid-cols-2 gap-3 mb-4">
        {/* Red Corner */}
        <div className="border-2 border-red-500 rounded-lg p-3 bg-red-50">
          <div className="flex items-center gap-2 mb-2">
            <div className="w-4 h-4 rounded-full bg-red-500 flex-shrink-0"></div>
            <span className="text-xs font-black uppercase tracking-widest text-red-700">Coin Rouge</span>
          </div>
          <div className="space-y-1.5 text-xs">
            <div>
              <span className="text-gray-500">Nom & Prénom :</span>
              <div className="border-b border-gray-400 mt-0.5 pb-0.5 font-bold text-sm text-gray-900 min-h-[20px]">
                {data.redName || ''}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <span className="text-gray-500">Club :</span>
                <div className="border-b border-gray-400 mt-0.5 pb-0.5 font-medium min-h-[18px]">{data.redClub || ''}</div>
              </div>
              <div>
                <span className="text-gray-500">Nationalité :</span>
                <div className="border-b border-gray-400 mt-0.5 pb-0.5 font-medium min-h-[18px]">{data.redNationality || ''}</div>
              </div>
            </div>
            <div>
              <span className="text-gray-500">Poids (kg) :</span>
              <div className="border-b border-gray-400 mt-0.5 pb-0.5 font-medium min-h-[18px]">{data.redWeight || ''}</div>
            </div>
          </div>
        </div>

        {/* Blue Corner */}
        <div className="border-2 border-blue-500 rounded-lg p-3 bg-blue-50">
          <div className="flex items-center gap-2 mb-2">
            <div className="w-4 h-4 rounded-full bg-blue-500 flex-shrink-0"></div>
            <span className="text-xs font-black uppercase tracking-widest text-blue-700">Coin Bleu</span>
          </div>
          <div className="space-y-1.5 text-xs">
            <div>
              <span className="text-gray-500">Nom & Prénom :</span>
              <div className="border-b border-gray-400 mt-0.5 pb-0.5 font-bold text-sm text-gray-900 min-h-[20px]">
                {data.blueName || ''}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <span className="text-gray-500">Club :</span>
                <div className="border-b border-gray-400 mt-0.5 pb-0.5 font-medium min-h-[18px]">{data.blueClub || ''}</div>
              </div>
              <div>
                <span className="text-gray-500">Nationalité :</span>
                <div className="border-b border-gray-400 mt-0.5 pb-0.5 font-medium min-h-[18px]">{data.blueNationality || ''}</div>
              </div>
            </div>
            <div>
              <span className="text-gray-500">Poids (kg) :</span>
              <div className="border-b border-gray-400 mt-0.5 pb-0.5 font-medium min-h-[18px]">{data.blueWeight || ''}</div>
            </div>
          </div>
        </div>
      </div>

      {/* Score Table */}
      <div className="mb-4">
        <div className="text-xs font-black uppercase tracking-widest text-gray-700 mb-1.5 flex items-center gap-1">
          <span>Tableau des Scores</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-xs">
            <thead>
              <tr className="bg-gray-800 text-white">
                <th className="border border-gray-600 px-2 py-1.5 text-center" rowSpan={2}>Round</th>
                <th className="border border-gray-600 px-1 py-1 text-center bg-red-700" colSpan={4}>ROUGE</th>
                <th className="border border-gray-600 px-1 py-1 text-center bg-blue-700" colSpan={4}>BLEU</th>
              </tr>
              <tr className="bg-gray-700 text-white text-xs">
                <th className="border border-gray-600 px-1 py-1 text-center bg-red-800">Corps</th>
                <th className="border border-gray-600 px-1 py-1 text-center bg-red-800">Tête</th>
                <th className="border border-gray-600 px-1 py-1 text-center bg-red-800">Pén.</th>
                <th className="border border-gray-600 px-1 py-1 text-center bg-red-600 font-bold">Total</th>
                <th className="border border-gray-600 px-1 py-1 text-center bg-blue-600 font-bold">Total</th>
                <th className="border border-gray-600 px-1 py-1 text-center bg-blue-800">Corps</th>
                <th className="border border-gray-600 px-1 py-1 text-center bg-blue-800">Tête</th>
                <th className="border border-gray-600 px-1 py-1 text-center bg-blue-800">Pén.</th>
              </tr>
            </thead>
            <tbody>
              <ScoreRow round="Round 1" />
              <ScoreRow round="Round 2" />
              <ScoreRow round="Round 3" />
              <ScoreRow round="Prolongation" />
              <ScoreRow round="TOTAL" isTotal />
            </tbody>
          </table>
        </div>
      </div>

      {/* Penalties & Warnings */}
      <div className="grid grid-cols-2 gap-3 mb-4 text-xs">
        <div className="border border-gray-400 rounded p-2">
          <div className="font-black uppercase text-gray-700 mb-2 text-xs tracking-wide">Avertissements — Rouge</div>
          <div className="grid grid-cols-5 gap-1">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="border-2 border-red-300 rounded h-7 w-full bg-red-50"></div>
            ))}
          </div>
          <div className="mt-1.5 text-gray-500">Gam-jeom : <span className="border-b border-gray-400 inline-block w-16">&nbsp;</span></div>
        </div>
        <div className="border border-gray-400 rounded p-2">
          <div className="font-black uppercase text-gray-700 mb-2 text-xs tracking-wide">Avertissements — Bleu</div>
          <div className="grid grid-cols-5 gap-1">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="border-2 border-blue-300 rounded h-7 w-full bg-blue-50"></div>
            ))}
          </div>
          <div className="mt-1.5 text-gray-500">Gam-jeom : <span className="border-b border-gray-400 inline-block w-16">&nbsp;</span></div>
        </div>
      </div>

      {/* Decision */}
      <div className="border-2 border-gray-800 rounded-lg p-3 mb-4">
        <div className="font-black uppercase text-gray-800 mb-2 text-xs tracking-widest">Décision Officielle</div>
        <div className="grid grid-cols-3 gap-3 text-xs mb-3">
          <label className="flex items-center gap-2 cursor-pointer">
            <div className="w-4 h-4 border-2 border-gray-600 rounded flex-shrink-0"></div>
            <span className="font-medium">Victoire aux points</span>
          </label>
          <label className="flex items-center gap-2 cursor-pointer">
            <div className="w-4 h-4 border-2 border-gray-600 rounded flex-shrink-0"></div>
            <span className="font-medium">KO / RSC</span>
          </label>
          <label className="flex items-center gap-2 cursor-pointer">
            <div className="w-4 h-4 border-2 border-gray-600 rounded flex-shrink-0"></div>
            <span className="font-medium">Disqualification</span>
          </label>
          <label className="flex items-center gap-2 cursor-pointer">
            <div className="w-4 h-4 border-2 border-gray-600 rounded flex-shrink-0"></div>
            <span className="font-medium">Abandon</span>
          </label>
          <label className="flex items-center gap-2 cursor-pointer">
            <div className="w-4 h-4 border-2 border-gray-600 rounded flex-shrink-0"></div>
            <span className="font-medium">Supériorité</span>
          </label>
          <label className="flex items-center gap-2 cursor-pointer">
            <div className="w-4 h-4 border-2 border-gray-600 rounded flex-shrink-0"></div>
            <span className="font-medium">Autre</span>
          </label>
        </div>
        <div className="grid grid-cols-2 gap-4 text-xs">
          <div className="border-2 border-red-400 rounded p-2 bg-red-50 text-center">
            <div className="text-red-700 font-black uppercase text-xs mb-1">Vainqueur — Coin Rouge</div>
            <div className="w-5 h-5 border-2 border-red-500 rounded mx-auto"></div>
          </div>
          <div className="border-2 border-blue-400 rounded p-2 bg-blue-50 text-center">
            <div className="text-blue-700 font-black uppercase text-xs mb-1">Vainqueur — Coin Bleu</div>
            <div className="w-5 h-5 border-2 border-blue-500 rounded mx-auto"></div>
          </div>
        </div>
      </div>

      {/* Officials */}
      <div className="grid grid-cols-4 gap-2 mb-4 text-xs">
        <div>
          <div className="text-gray-500 uppercase font-semibold mb-0.5">Arbitre Central</div>
          <div className="border-b border-gray-400 pb-0.5 min-h-[18px] font-medium">{data.refereeName || ''}</div>
        </div>
        <div>
          <div className="text-gray-500 uppercase font-semibold mb-0.5">Juge A</div>
          <div className="border-b border-gray-400 pb-0.5 min-h-[18px] font-medium">{data.judgeA || ''}</div>
        </div>
        <div>
          <div className="text-gray-500 uppercase font-semibold mb-0.5">Juge B</div>
          <div className="border-b border-gray-400 pb-0.5 min-h-[18px] font-medium">{data.judgeB || ''}</div>
        </div>
        <div>
          <div className="text-gray-500 uppercase font-semibold mb-0.5">Juge C</div>
          <div className="border-b border-gray-400 pb-0.5 min-h-[18px] font-medium">{data.judgeC || ''}</div>
        </div>
      </div>

      {/* Signatures */}
      <div className="grid grid-cols-3 gap-4 text-xs border-t border-gray-400 pt-3">
        <div>
          <div className="text-gray-500 uppercase font-semibold mb-1">Signature Arbitre Central</div>
          <div className="border-b border-gray-400 h-10"></div>
        </div>
        <div>
          <div className="text-gray-500 uppercase font-semibold mb-1">Signature Responsable Tatami</div>
          <div className="border-b border-gray-400 h-10"></div>
        </div>
        <div>
          <div className="text-gray-500 uppercase font-semibold mb-1">Cachet Officiel</div>
          <div className="border border-dashed border-gray-400 h-10 rounded flex items-center justify-center text-gray-300 text-xs">Cachet</div>
        </div>
      </div>

      {/* Footer */}
      <div className="mt-3 pt-2 border-t border-gray-300 flex justify-between text-xs text-gray-400">
        <span>Document officiel — Fédération Ivoirienne de Taekwondo</span>
        <span>Match ID : {data.match?.match_id || '___________'}</span>
      </div>
    </div>
  );
}

// ─── PDF Export for Match Sheet ───────────────────────────────────────────────
async function exportMatchSheetToPDF(data: MatchSheetData) {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();
  const margin = 12;

  // ── Header ──
  doc.setFillColor(30, 58, 95);
  doc.rect(0, 0, pageW, 28, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(7);
  doc.setFont('helvetica', 'bold');
  doc.text('TKD365 pro', pageW / 2, 6, { align: 'center' });
  doc.setFontSize(12);
  doc.setFont('helvetica', 'bold');
  doc.text('FEUILLE DE MATCH OFFICIELLE — KYORUGI', pageW / 2, 13, { align: 'center' });
  doc.setFontSize(9);
  doc.setFont('helvetica', 'normal');
  doc.text('Fédération Ivoirienne de Taekwondo', pageW / 2, 19, { align: 'center' });
  doc.setFontSize(8);
  const compName = data.competition?.name || '___________________________';
  const venue = data.venue || data.competition?.city || '___________________________';
  const dateStr = data.date || new Date().toLocaleDateString('fr-FR');
  doc.text(`${compName}  |  ${venue}  |  ${dateStr}`, pageW / 2, 25, { align: 'center' });

  // ── Match info bar ──
  let y = 34;
  doc.setFillColor(248, 250, 252);
  doc.rect(margin, y, pageW - margin * 2, 14, 'F');
  doc.setDrawColor(200, 200, 200);
  doc.rect(margin, y, pageW - margin * 2, 14, 'S');
  doc.setTextColor(30, 58, 95);
  doc.setFontSize(8);
  doc.setFont('helvetica', 'bold');
  const infoItems = [
    `Catégorie: ${data.category || '___________'}`,
    `Tatami: ${data.tatami ? 'Tatami ' + data.tatami : '___________'}`,
    `Tour: ${data.round || '___________'}`,
    `N° Combat: ${data.matchNumber || '___________'}`,
  ];
  const colW = (pageW - margin * 2) / 4;
  infoItems.forEach((item, i) => {
    doc.text(item, margin + i * colW + 3, y + 9);
  });

  // ── Fighters ──
  y += 20;
  const halfW = (pageW - margin * 2 - 6) / 2;

  // Red corner
  doc.setFillColor(254, 242, 242);
  doc.setDrawColor(239, 68, 68);
  doc.rect(margin, y, halfW, 36, 'FD');
  doc.setFillColor(239, 68, 68);
  doc.rect(margin, y, halfW, 7, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(8);
  doc.setFont('helvetica', 'bold');
  doc.text('● COIN ROUGE', margin + 3, y + 5);
  doc.setTextColor(30, 41, 59);
  doc.setFontSize(9);
  doc.setFont('helvetica', 'bold');
  doc.text(data.redName || '___________________________', margin + 3, y + 14);
  doc.setFontSize(8);
  doc.setFont('helvetica', 'normal');
  doc.text(`Club: ${data.redClub || '_______________'}`, margin + 3, y + 21);
  doc.text(`Poids: ${data.redWeight ? data.redWeight + ' kg' : '______'}`, margin + 3, y + 27);
  doc.text(`Nationalité: ${data.redNationality || '______'}`, margin + 3, y + 33);

  // Blue corner
  const blueX = margin + halfW + 6;
  doc.setFillColor(239, 246, 255);
  doc.setDrawColor(59, 130, 246);
  doc.rect(blueX, y, halfW, 36, 'FD');
  doc.setFillColor(59, 130, 246);
  doc.rect(blueX, y, halfW, 7, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(8);
  doc.setFont('helvetica', 'bold');
  doc.text('● COIN BLEU', blueX + 3, y + 5);
  doc.setTextColor(30, 41, 59);
  doc.setFontSize(9);
  doc.setFont('helvetica', 'bold');
  doc.text(data.blueName || '___________________________', blueX + 3, y + 14);
  doc.setFontSize(8);
  doc.setFont('helvetica', 'normal');
  doc.text(`Club: ${data.blueClub || '_______________'}`, blueX + 3, y + 21);
  doc.text(`Poids: ${data.blueWeight ? data.blueWeight + ' kg' : '______'}`, blueX + 3, y + 27);
  doc.text(`Nationalité: ${data.blueNationality || '______'}`, blueX + 3, y + 33);

  // ── Score table ──
  y += 42;
  doc.setTextColor(30, 58, 95);
  doc.setFontSize(9);
  doc.setFont('helvetica', 'bold');
  doc.text('TABLEAU DES SCORES', margin, y);
  y += 4;

  const autoTable = (await import('jspdf-autotable')).default;
  autoTable(doc, {
    startY: y,
    head: [['Round', 'Corps (R)', 'Tête (R)', 'Pén. (R)', 'Total R', 'Total B', 'Corps (B)', 'Tête (B)', 'Pén. (B)']],
    body: [
      ['Round 1', '', '', '', '', '', '', '', ''],
      ['Round 2', '', '', '', '', '', '', '', ''],
      ['Round 3', '', '', '', '', '', '', '', ''],
      ['Prolongation', '', '', '', '', '', '', '', ''],
      ['TOTAL', '', '', '', '', '', '', '', ''],
    ],
    theme: 'grid',
    headStyles: { fillColor: [30, 58, 95], textColor: 255, fontSize: 7, fontStyle: 'bold', halign: 'center' },
    bodyStyles: { fontSize: 8, minCellHeight: 8, halign: 'center' },
    columnStyles: {
      0: { cellWidth: 22, halign: 'left', fontStyle: 'bold' },
      4: { fillColor: [254, 242, 242], fontStyle: 'bold' },
      5: { fillColor: [239, 246, 255], fontStyle: 'bold' },
    },
    margin: { left: margin, right: margin },
  });

  y = (doc as any).lastAutoTable.finalY + 8;

  // ── Gam-Jeom section ──
  doc.setTextColor(30, 58, 95);
  doc.setFontSize(9);
  doc.setFont('helvetica', 'bold');
  doc.text('GAM-JEOM (Avertissements)', margin, y);
  y += 4;

  const gamW = (pageW - margin * 2 - 6) / 2;
  doc.setFillColor(254, 242, 242);
  doc.setDrawColor(239, 68, 68);
  doc.rect(margin, y, gamW, 14, 'FD');
  doc.setFillColor(239, 246, 255);
  doc.setDrawColor(59, 130, 246);
  doc.rect(margin + gamW + 6, y, gamW, 14, 'FD');

  doc.setFontSize(7);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(185, 28, 28);
  doc.text('ROUGE — Gam-Jeom: _____ / 10 (DQ)', margin + 3, y + 6);
  doc.setFontSize(6);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(120, 120, 120);
  doc.text('Chaque 2 Gam-Jeom = +1 point adverse', margin + 3, y + 11);

  doc.setFontSize(7);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(29, 78, 216);
  doc.text('BLEU — Gam-Jeom: _____ / 10 (DQ)', margin + gamW + 9, y + 6);
  doc.setFontSize(6);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(120, 120, 120);
  doc.text('Supériorité technique: écart ≥ 12 pts', margin + gamW + 9, y + 11);

  y += 20;

  // ── Decision ──
  doc.setTextColor(30, 58, 95);
  doc.setFontSize(9);
  doc.setFont('helvetica', 'bold');
  doc.text('DÉCISION OFFICIELLE', margin, y);
  y += 4;

  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(30, 58, 95);
  doc.setLineWidth(1.5);
  doc.rect(margin, y, pageW - margin * 2, 18, 'FD');
  doc.setLineWidth(0.5);

  const decisions = ['Victoire aux points', 'KO / RSC', 'Disqualification (10 GJ)', 'Abandon', 'Supériorité (12 pts)', 'Autre'];
  const decColW = (pageW - margin * 2) / 3;
  doc.setFontSize(7);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(30, 41, 59);
  decisions.forEach((d, i) => {
    const col = i % 3;
    const row = Math.floor(i / 3);
    const dx = margin + col * decColW + 3;
    const dy = y + 5 + row * 7;
    doc.rect(dx, dy - 3, 4, 4, 'S');
    doc.text(d, dx + 6, dy);
  });

  y += 24;

  // ── Winner ──
  const winHalf = (pageW - margin * 2 - 6) / 2;
  doc.setFillColor(254, 242, 242);
  doc.setDrawColor(239, 68, 68);
  doc.setLineWidth(1.5);
  doc.rect(margin, y, winHalf, 14, 'FD');
  doc.setFillColor(239, 246, 255);
  doc.setDrawColor(59, 130, 246);
  doc.rect(margin + winHalf + 6, y, winHalf, 14, 'FD');
  doc.setLineWidth(0.5);

  doc.setFontSize(8);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(185, 28, 28);
  doc.text('VAINQUEUR — COIN ROUGE', margin + winHalf / 2, y + 6, { align: 'center' });
  doc.rect(margin + winHalf / 2 - 3, y + 8, 6, 4, 'S');

  doc.setTextColor(29, 78, 216);
  doc.text('VAINQUEUR — COIN BLEU', margin + winHalf + 6 + winHalf / 2, y + 6, { align: 'center' });
  doc.rect(margin + winHalf + 6 + winHalf / 2 - 3, y + 8, 6, 4, 'S');

  y += 20;

  // ── Officials ──
  doc.setTextColor(30, 58, 95);
  doc.setFontSize(9);
  doc.setFont('helvetica', 'bold');
  doc.text('OFFICIELS', margin, y);
  y += 4;

  const officials = [
    `Arbitre Central: ${data.refereeName || '___________________________'}`,
    `Juge A: ${data.judgeA || '_______________'}`,
    `Juge B: ${data.judgeB || '_______________'}`,
    `Juge C: ${data.judgeC || '_______________'}`,
  ];
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(30, 41, 59);
  const offColW = (pageW - margin * 2) / 4;
  officials.forEach((o, i) => {
    doc.text(o, margin + i * offColW, y + 5);
  });

  // ── Signatures ──
  y += 14;
  doc.setDrawColor(180, 180, 180);
  const sigW = (pageW - margin * 2 - 12) / 3;
  const sigLabels = ['Signature Arbitre Central', 'Signature Resp. Tatami', 'Cachet Officiel'];
  sigLabels.forEach((label, i) => {
    const sx = margin + i * (sigW + 6);
    doc.setFontSize(7);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(100, 116, 139);
    doc.text(label.toUpperCase(), sx, y);
    doc.rect(sx, y + 2, sigW, 14, 'S');
  });

  // ── Footer ──
  const footerY = doc.internal.pageSize.getHeight() - 8;
  doc.setFontSize(7);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(150, 150, 150);
  doc.text(withStandardFooterText('Document officiel — Fédération Ivoirienne de Taekwondo'), margin, footerY);
  doc.text(`Match ID : ${data.match?.match_id || '___________'}`, pageW - margin, footerY, { align: 'right' });

  const filename = `feuille_match_${data.category || 'combat'}_${data.matchNumber || Date.now()}.pdf`;
  doc.save(filename);
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function FeuilleDeMatchPage() {
  const supabase = createClient();

  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [matchSlots, setMatchSlots] = useState<MatchSlot[]>([]);
  const [selectedCompId, setSelectedCompId] = useState('');
  const [selectedMatchId, setSelectedMatchId] = useState('');
  const [loadingComps, setLoadingComps] = useState(true);
  const [loadingMatches, setLoadingMatches] = useState(false);
  const [searchMatch, setSearchMatch] = useState('');
  const [showPreview, setShowPreview] = useState(false);
  const [pdfLoading, setPdfLoading] = useState(false);

  const [sheetData, setSheetData] = useState<MatchSheetData>({
    competition: null,
    match: null,
    redName: '',
    redClub: '',
    redWeight: '',
    redNationality: '',
    blueName: '',
    blueClub: '',
    blueWeight: '',
    blueNationality: '',
    category: '',
    tatami: '',
    round: '',
    matchNumber: '',
    date: new Date().toLocaleDateString('fr-FR'),
    venue: '',
    refereeName: '',
    judgeA: '',
    judgeB: '',
    judgeC: '',
  });

  // Fetch competitions
  useEffect(() => {
    const fetchComps = async () => {
      setLoadingComps(true);
      const { data } = await supabase
        .from('competitions')
        .select('id, name, date_start, city')
        .order('date_start', { ascending: false })
        .limit(30);
      setCompetitions(data || []);
      setLoadingComps(false);
    };
    fetchComps();
  }, []);

  // Fetch match slots when competition changes
  useEffect(() => {
    if (!selectedCompId) {
      setMatchSlots([]);
      return;
    }
    const fetchMatches = async () => {
      setLoadingMatches(true);
      const { data } = await supabase
        .from('tatami_match_slots')
        .select('*')
        .eq('competition_id', selectedCompId)
        .order('scheduled_time', { ascending: true });
      setMatchSlots(data || []);
      setLoadingMatches(false);
    };
    fetchMatches();
  }, [selectedCompId]);

  // When competition changes, update sheet
  const handleCompChange = (compId: string) => {
    setSelectedCompId(compId);
    setSelectedMatchId('');
    const comp = competitions.find((c) => c.id === compId) || null;
    setSheetData((prev) => ({
      ...prev,
      competition: comp,
      venue: comp?.city || '',
      date: comp?.date_start
        ? new Date(comp.date_start).toLocaleDateString('fr-FR')
        : new Date().toLocaleDateString('fr-FR'),
      match: null,
      redName: '',
      blueName: '',
      category: '',
      tatami: '',
      round: '',
      matchNumber: '',
    }));
  };

  // When match changes, populate fields
  const handleMatchChange = (matchSlotId: string) => {
    setSelectedMatchId(matchSlotId);
    const slot = matchSlots.find((m) => m.id === matchSlotId) || null;
    if (!slot) return;
    setSheetData((prev) => ({
      ...prev,
      match: slot,
      redName: slot.red_athlete || '',
      blueName: slot.blue_athlete || '',
      category: slot.category_name || '',
      tatami: String(slot.tatami_number),
      round: slot.round_name || '',
      matchNumber: slot.match_id || '',
    }));
  };

  const handleFieldChange = (field: keyof MatchSheetData, value: string) => {
    setSheetData((prev) => ({ ...prev, [field]: value }));
  };

  const handlePrint = () => {
    window.print();
  };

  const handleExportPDF = async () => {
    setPdfLoading(true);
    try {
      await exportMatchSheetToPDF(sheetData);
    } catch (err) {
      console.error('PDF export error:', err);
    } finally {
      setPdfLoading(false);
    }
  };

  const filteredMatches = matchSlots.filter(
    (m) =>
      !searchMatch ||
      m.red_athlete?.toLowerCase().includes(searchMatch.toLowerCase()) ||
      m.blue_athlete?.toLowerCase().includes(searchMatch.toLowerCase()) ||
      m.category_name?.toLowerCase().includes(searchMatch.toLowerCase()) ||
      m.match_id?.toLowerCase().includes(searchMatch.toLowerCase())
  );

  return (
    <>
      <PrintStyles />
      <div className="min-h-screen bg-gray-50">
        <TopBar />
        <div className="max-w-7xl mx-auto px-4 py-6 no-print">
          {/* Page Header */}
          <div className="flex items-center justify-between mb-6">
            <div>
              <h1 className="text-2xl font-black text-gray-900 flex items-center gap-2">
                <FileText className="w-6 h-6 text-orange-600" />
                Feuille de Match — Officielle
              </h1>
              <p className="text-sm text-gray-500 mt-0.5">Document imprimable par combat pour les arbitres — Kyorugi</p>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={handleExportPDF}
                className="flex items-center gap-2 bg-slate-800 hover:bg-slate-900 text-white px-5 py-2.5 rounded-lg font-semibold text-sm transition-colors shadow-sm"
              >
                <FileText className="w-4 h-4" />
                Exporter PDF
              </button>
              <button
                onClick={handlePrint}
                className="flex items-center gap-2 bg-orange-600 hover:bg-orange-700 text-white px-5 py-2.5 rounded-lg font-semibold text-sm transition-colors shadow-sm"
              >
                <Printer className="w-4 h-4" />
                Imprimer
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Left: Configuration Panel */}
            <div className="lg:col-span-1 space-y-4">
              {/* Competition & Match Selection */}
              <div className="bg-white rounded-xl border border-gray-200 p-4 shadow-sm">
                <h2 className="text-sm font-black uppercase tracking-wide text-gray-700 mb-3">Sélection du Combat</h2>

                <div className="space-y-3">
                  <div>
                    <label className="block text-xs font-semibold text-gray-600 mb-1">Compétition</label>
                    <div className="relative">
                      <select
                        value={selectedCompId}
                        onChange={(e) => handleCompChange(e.target.value)}
                        className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm appearance-none pr-8 focus:outline-none focus:ring-2 focus:ring-orange-400"
                        disabled={loadingComps}
                      >
                        <option value="">— Choisir une compétition —</option>
                        {competitions.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name} {c.date_start ? `(${new Date(c.date_start).toLocaleDateString('fr-FR')})` : ''}
                          </option>
                        ))}
                      </select>
                      <ChevronDown className="absolute right-2 top-2.5 w-4 h-4 text-gray-400 pointer-events-none" />
                    </div>
                  </div>

                  {selectedCompId && (
                    <div>
                      <label className="block text-xs font-semibold text-gray-600 mb-1">Combat planifié</label>
                      <div className="relative mb-1.5">
                        <Search className="absolute left-2.5 top-2 w-3.5 h-3.5 text-gray-400" />
                        <input
                          type="text"
                          placeholder="Rechercher athlète, catégorie..."
                          value={searchMatch}
                          onChange={(e) => setSearchMatch(e.target.value)}
                          className="w-full border border-gray-300 rounded-lg pl-8 pr-3 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-orange-400"
                        />
                      </div>
                      {loadingMatches ? (
                        <div className="flex items-center gap-2 text-xs text-gray-400 py-2">
                          <RefreshCw className="w-3.5 h-3.5 animate-spin" /> Chargement...
                        </div>
                      ) : (
                        <div className="max-h-40 overflow-y-auto border border-gray-200 rounded-lg divide-y divide-gray-100">
                          {filteredMatches.length === 0 ? (
                            <div className="text-xs text-gray-400 p-3 text-center">Aucun combat planifié</div>
                          ) : (
                            filteredMatches.map((m) => (
                              <button
                                key={m.id}
                                onClick={() => handleMatchChange(m.id)}
                                className={`w-full text-left px-3 py-2 text-xs hover:bg-orange-50 transition-colors ${selectedMatchId === m.id ? 'bg-orange-100 font-semibold' : ''}`}
                              >
                                <div className="font-medium text-gray-800">{m.category_name} — {m.round_name}</div>
                                <div className="text-gray-500 flex gap-1 mt-0.5">
                                  <span className="text-red-600">{m.red_athlete}</span>
                                  <span>vs</span>
                                  <span className="text-blue-600">{m.blue_athlete}</span>
                                </div>
                                <div className="text-gray-400">Tatami {m.tatami_number} · {m.scheduled_time?.slice(0, 5)}</div>
                              </button>
                            ))
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>

              {/* Manual Fields */}
              <div className="bg-white rounded-xl border border-gray-200 p-4 shadow-sm">
                <h2 className="text-sm font-black uppercase tracking-wide text-gray-700 mb-3">Informations du Combat</h2>
                <div className="space-y-2.5 text-xs">
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block font-semibold text-gray-600 mb-0.5">Catégorie</label>
                      <input type="text" value={sheetData.category} onChange={(e) => handleFieldChange('category', e.target.value)} className="w-full border border-gray-300 rounded px-2 py-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-orange-400" placeholder="ex: -68kg Senior H" />
                    </div>
                    <div>
                      <label className="block font-semibold text-gray-600 mb-0.5">Tatami N°</label>
                      <input type="text" value={sheetData.tatami} onChange={(e) => handleFieldChange('tatami', e.target.value)} className="w-full border border-gray-300 rounded px-2 py-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-orange-400" placeholder="1" />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block font-semibold text-gray-600 mb-0.5">Tour</label>
                      <input type="text" value={sheetData.round} onChange={(e) => handleFieldChange('round', e.target.value)} className="w-full border border-gray-300 rounded px-2 py-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-orange-400" placeholder="Quart de finale" />
                    </div>
                    <div>
                      <label className="block font-semibold text-gray-600 mb-0.5">N° Combat</label>
                      <input type="text" value={sheetData.matchNumber} onChange={(e) => handleFieldChange('matchNumber', e.target.value)} className="w-full border border-gray-300 rounded px-2 py-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-orange-400" placeholder="M-001" />
                    </div>
                  </div>
                  <div>
                    <label className="block font-semibold text-gray-600 mb-0.5">Lieu / Salle</label>
                    <input type="text" value={sheetData.venue} onChange={(e) => handleFieldChange('venue', e.target.value)} className="w-full border border-gray-300 rounded px-2 py-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-orange-400" placeholder="Palais des Sports..." />
                  </div>
                  <div>
                    <label className="block font-semibold text-gray-600 mb-0.5">Date</label>
                    <input type="text" value={sheetData.date} onChange={(e) => handleFieldChange('date', e.target.value)} className="w-full border border-gray-300 rounded px-2 py-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-orange-400" />
                  </div>
                </div>
              </div>

              {/* Fighters */}
              <div className="bg-white rounded-xl border border-gray-200 p-4 shadow-sm">
                <h2 className="text-sm font-black uppercase tracking-wide text-gray-700 mb-3">Combattants</h2>
                <div className="space-y-3 text-xs">
                  {/* Red */}
                  <div className="border border-red-200 rounded-lg p-2.5 bg-red-50">
                    <div className="text-red-700 font-black uppercase text-xs mb-2">Coin Rouge</div>
                    <div className="space-y-1.5">
                      <input type="text" value={sheetData.redName} onChange={(e) => handleFieldChange('redName', e.target.value)} placeholder="Nom & Prénom" className="w-full border border-red-200 rounded px-2 py-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-red-400 bg-white" />
                      <div className="grid grid-cols-2 gap-1.5">
                        <input type="text" value={sheetData.redClub} onChange={(e) => handleFieldChange('redClub', e.target.value)} placeholder="Club" className="border border-red-200 rounded px-2 py-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-red-400 bg-white" />
                        <input type="text" value={sheetData.redWeight} onChange={(e) => handleFieldChange('redWeight', e.target.value)} placeholder="Poids (kg)" className="border border-red-200 rounded px-2 py-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-red-400 bg-white" />
                      </div>
                      <input type="text" value={sheetData.redNationality} onChange={(e) => handleFieldChange('redNationality', e.target.value)} placeholder="Nationalité" className="w-full border border-red-200 rounded px-2 py-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-red-400 bg-white" />
                    </div>
                  </div>
                  {/* Blue */}
                  <div className="border border-blue-200 rounded-lg p-2.5 bg-blue-50">
                    <div className="text-blue-700 font-black uppercase text-xs mb-2">Coin Bleu</div>
                    <div className="space-y-1.5">
                      <input type="text" value={sheetData.blueName} onChange={(e) => handleFieldChange('blueName', e.target.value)} placeholder="Nom & Prénom" className="w-full border border-blue-200 rounded px-2 py-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-blue-400 bg-white" />
                      <div className="grid grid-cols-2 gap-1.5">
                        <input type="text" value={sheetData.blueClub} onChange={(e) => handleFieldChange('blueClub', e.target.value)} placeholder="Club" className="border border-blue-200 rounded px-2 py-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-blue-400 bg-white" />
                        <input type="text" value={sheetData.blueWeight} onChange={(e) => handleFieldChange('blueWeight', e.target.value)} placeholder="Poids (kg)" className="border border-blue-200 rounded px-2 py-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-blue-400 bg-white" />
                      </div>
                      <input type="text" value={sheetData.blueNationality} onChange={(e) => handleFieldChange('blueNationality', e.target.value)} placeholder="Nationalité" className="w-full border border-blue-200 rounded px-2 py-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-blue-400 bg-white" />
                    </div>
                  </div>
                </div>
              </div>

              {/* Officials */}
              <div className="bg-white rounded-xl border border-gray-200 p-4 shadow-sm">
                <h2 className="text-sm font-black uppercase tracking-wide text-gray-700 mb-3">Officiels</h2>
                <div className="space-y-2 text-xs">
                  <div>
                    <label className="block font-semibold text-gray-600 mb-0.5">Arbitre Central</label>
                    <input type="text" value={sheetData.refereeName} onChange={(e) => handleFieldChange('refereeName', e.target.value)} className="w-full border border-gray-300 rounded px-2 py-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-orange-400" placeholder="Nom de l'arbitre" />
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    <div>
                      <label className="block font-semibold text-gray-600 mb-0.5">Juge A</label>
                      <input type="text" value={sheetData.judgeA} onChange={(e) => handleFieldChange('judgeA', e.target.value)} className="w-full border border-gray-300 rounded px-2 py-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-orange-400" />
                    </div>
                    <div>
                      <label className="block font-semibold text-gray-600 mb-0.5">Juge B</label>
                      <input type="text" value={sheetData.judgeB} onChange={(e) => handleFieldChange('judgeB', e.target.value)} className="w-full border border-gray-300 rounded px-2 py-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-orange-400" />
                    </div>
                    <div>
                      <label className="block font-semibold text-gray-600 mb-0.5">Juge C</label>
                      <input type="text" value={sheetData.judgeC} onChange={(e) => handleFieldChange('judgeC', e.target.value)} className="w-full border border-gray-300 rounded px-2 py-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-orange-400" />
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Right: Preview */}
            <div className="lg:col-span-2">
              <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-4">
                <div className="flex items-center justify-between mb-4">
                  <h2 className="text-sm font-black uppercase tracking-wide text-gray-700">Aperçu — Document Officiel</h2>
                  <div className="flex items-center gap-2">
                  <button
                    onClick={handleExportPDF}
                    className="flex items-center gap-1.5 bg-slate-800 hover:bg-slate-900 text-white px-4 py-2 rounded-lg font-semibold text-xs transition-colors"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    PDF
                  </button>
                  <button
                    onClick={handlePrint}
                    className="flex items-center gap-1.5 bg-orange-600 hover:bg-orange-700 text-white px-4 py-2 rounded-lg font-semibold text-xs transition-colors"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    Imprimer
                  </button>
                </div>
                </div>
              <div className="overflow-auto">
                <MatchSheetDocument data={sheetData} />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
    </>
  );
}