'use client';
import { withStandardFooterText } from '@/lib/footerBranding';
import React, { useState, useCallback } from 'react';
import { Copy, CheckCheck, Loader2, FileText } from 'lucide-react';

// ─── Types ────────────────────────────────────────────────────────────────────

export interface ExportColumn {
  header: string;
  key: string;
  width?: number;
}

export interface ExportRow {
  [key: string]: string | number | null | undefined;
}

export interface ExportShareButtonsProps {
  /** Title shown in the PDF header and clipboard text */
  title: string;
  /** Optional subtitle / competition name */
  subtitle?: string;
  /** Event or competition name shown separately in generated documents */
  eventName?: string;
  /** Table columns definition */
  columns: ExportColumn[];
  /** Table rows data */
  rows: ExportRow[];
  /** Filename prefix (without extension) */
  filename?: string;
  /** Extra CSS classes for the wrapper */
  className?: string;
  /** Button size variant */
  size?: 'sm' | 'md';
  /** Called when an export or copy is requested without rows */
  onEmptyRows?: () => void;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function buildClipboardText(
  title: string,
  subtitle: string | undefined,
  eventName: string | undefined,
  columns: ExportColumn[],
  rows: ExportRow[],
): string {
  const lines: string[] = [];
  lines.push(`=== ${title} ===`);
  if (eventName) lines.push(`Événement : ${eventName}`);
  if (subtitle) lines.push(subtitle);
  lines.push(`Généré le : ${new Date().toLocaleString('fr-FR')}`);
  lines.push('');

  // Header row
  lines.push(columns.map(c => c.header).join(' | '));
  lines.push(columns.map(c => '-'.repeat(c.header.length + 2)).join('-+-'));

  // Data rows
  rows.forEach(row => {
    lines.push(columns.map(c => String(row[c.key] ?? '—')).join(' | '));
  });

  lines.push('');
  lines.push('— TKD365 pro — Document officiel');
  return lines.join('\n');
}

// ─── Component ────────────────────────────────────────────────────────────────

export default function ExportShareButtons({
  title,
  subtitle,
  eventName,
  columns,
  rows,
  filename = 'export',
  className = '',
  size = 'md',
  onEmptyRows,
}: ExportShareButtonsProps) {
  const [pdfLoading, setPdfLoading] = useState(false);
  const [copied, setCopied] = useState(false);

  // ── PDF Export ──────────────────────────────────────────────────────────────
  const handleExportPDF = useCallback(async () => {
    if (rows.length === 0) {
      onEmptyRows?.();
      return;
    }
    if (pdfLoading) return;
    setPdfLoading(true);
    try {
      const { default: jsPDF } = await import('jspdf');
      const { default: autoTable } = await import('jspdf-autotable');

      const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
      const pageW = doc.internal.pageSize.getWidth();

      // ── Header bar ──
      doc.setFillColor(15, 23, 42);
      doc.rect(0, 0, pageW, eventName ? 44 : 36, 'F');

      doc.setTextColor(255, 255, 255);
      doc.setFontSize(15);
      doc.setFont('helvetica', 'bold');
      doc.text('TKD365 pro', pageW / 2, 12, { align: 'center' });

      doc.setFontSize(11);
      doc.setFont('helvetica', 'normal');
      doc.text(title, 14, 21);

      let headerContentY = 29;
      if (eventName) {
        doc.setFontSize(9);
        doc.setTextColor(203, 213, 225);
        doc.text(`Événement : ${eventName}`, 14, 29);
        headerContentY = 37;
      }
      if (subtitle) {
        doc.setFontSize(9);
        doc.setTextColor(148, 163, 184);
        doc.text(subtitle, 14, headerContentY);
      }

      // Date top-right
      doc.setFontSize(8);
      doc.setTextColor(203, 213, 225);
      doc.text(
        `Généré le ${new Date().toLocaleDateString('fr-FR')} à ${new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`,
        pageW - 14,
        12,
        { align: 'right' },
      );
      doc.text('Document Officiel — Archives Fédérales', pageW - 14, 20, { align: 'right' });

      // ── Table ──
      autoTable(doc, {
        startY: eventName ? 50 : 44,
        head: [columns.map(c => c.header)],
        body: rows.map(row => columns.map(c => String(row[c.key] ?? '—'))),
        styles: { fontSize: 8, cellPadding: 2.5, textColor: [15, 23, 42] },
        headStyles: {
          fillColor: [15, 23, 42],
          textColor: [255, 255, 255],
          fontStyle: 'bold',
          fontSize: 8,
        },
        alternateRowStyles: { fillColor: [248, 250, 252] },
        columnStyles: columns.reduce((acc, col, idx) => {
          if (col.width) acc[idx] = { cellWidth: col.width };
          return acc;
        }, {} as Record<number, { cellWidth: number }>),
        margin: { left: 14, right: 14 },
      });

      // ── Footer ──
      const pageH = doc.internal.pageSize.getHeight();
      doc.setFillColor(248, 250, 252);
      doc.rect(0, pageH - 12, pageW, 12, 'F');
      doc.setFontSize(7);
      doc.setTextColor(100, 116, 139);
      doc.text(
        withStandardFooterText('Document officiel généré automatiquement. Valide pour archives fédérales.'),
        pageW / 2,
        pageH - 4,
        { align: 'center' },
      );
      doc.text(`Page 1`, pageW - 14, pageH - 4, { align: 'right' });

      doc.save(`${filename}-${new Date().toISOString().slice(0, 10)}.pdf`);
    } catch (err) {
      console.error('PDF export error:', err);
    } finally {
      setPdfLoading(false);
    }
  }, [pdfLoading, title, subtitle, eventName, columns, rows, filename, onEmptyRows]);

  // ── Copy to Clipboard ───────────────────────────────────────────────────────
  const handleCopy = useCallback(async () => {
    if (rows.length === 0) {
      onEmptyRows?.();
      return;
    }
    if (copied) return;
    try {
      const text = buildClipboardText(title, subtitle, eventName, columns, rows);
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch (err) {
      console.error('Clipboard error:', err);
    }
  }, [copied, title, subtitle, eventName, columns, rows, onEmptyRows]);

  // ── Styles ──────────────────────────────────────────────────────────────────
  const base =
    size === 'sm' ?'flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-600 transition-all border' :'flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-600 transition-all border';

  return (
    <div className={`flex items-center gap-2 ${className}`}>
      {/* Export PDF */}
      <button
        onClick={handleExportPDF}
        disabled={pdfLoading || (rows.length === 0 && !onEmptyRows)}
        title="Exporter en PDF"
        className={`${base} bg-white border-navy-200 text-navy-700 hover:bg-navy-50 hover:border-navy-300 disabled:opacity-40 disabled:cursor-not-allowed`}
      >
        {pdfLoading ? (
          <Loader2 size={size === 'sm' ? 12 : 14} className="animate-spin" />
        ) : (
          <FileText size={size === 'sm' ? 12 : 14} className="text-red-500" />
        )}
        {pdfLoading ? 'Export…' : 'PDF'}
      </button>

      {/* Copy to clipboard */}
      <button
        onClick={handleCopy}
        disabled={rows.length === 0 && !onEmptyRows}
        title="Copier dans le presse-papiers"
        className={`${base} ${
          copied
            ? 'bg-green-50 border-green-300 text-green-700' :'bg-white border-navy-200 text-navy-700 hover:bg-navy-50 hover:border-navy-300'
        } disabled:opacity-40 disabled:cursor-not-allowed`}
      >
        {copied ? (
          <CheckCheck size={size === 'sm' ? 12 : 14} className="text-green-600" />
        ) : (
          <Copy size={size === 'sm' ? 12 : 14} />
        )}
        {copied ? 'Copié !' : 'Copier'}
      </button>
    </div>
  );
}
