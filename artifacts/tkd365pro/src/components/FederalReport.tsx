import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Download, FileText, Loader2, RefreshCw } from 'lucide-react';
import TopBar from '@/components/TopBar';
import { useAuth } from '@/contexts/AuthContext';
import { getAnnualSeasonLabel, getAnnualSeasonOptions, useCurrentSeasonYear } from '@/lib/annualSeason';
import { COUNTRY_PROFILE, formatCurrencyXOF, formatDateCI, formatNumberCI } from '@/lib/countryProfile';
import { runGuardedExport } from '@/lib/exportGuard';
import {
  ALL_SEASONS, buildFederalReport, toCsv,
  type Cell, type Dataset, type DatasetId, type Kpi, type KpiId, type Sources,
} from '@/lib/federalReporting';
import { loadFederalSources } from '@/lib/federalReportingSources';

const PREVIEW_ROWS = 50;

function formatCell(dataset: Dataset, value: Cell, column: number): string {
  if (typeof value !== 'number') return value;
  return dataset.money?.includes(column) ? formatCurrencyXOF(value) : formatNumberCI(value);
}

function formatKpi(kpi: Kpi): string {
  if (kpi.value === null) return '—';
  if (kpi.format === 'money') return formatCurrencyXOF(kpi.value);
  return kpi.format === 'percent' ? `${kpi.value} %` : formatNumberCI(kpi.value);
}

const fileName = (dataset: Dataset, season: string, extension: string) =>
  `fitkd-${dataset.id}-${season === ALL_SEASONS ? 'toutes-saisons' : season}.${extension}`;

function downloadCsv(dataset: Dataset, season: string, rows: readonly Cell[][]) {
  const blob = new Blob(['\uFEFF' + toCsv(dataset.columns, rows)], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName(dataset, season, 'csv');
  link.click();
  URL.revokeObjectURL(url);
}

async function downloadPdf(dataset: Dataset, season: string, period: string, rows: readonly Cell[][]) {
  const [{ default: jsPDF }, { default: autoTable }] = await Promise.all([import('jspdf'), import('jspdf-autotable')]);
  // Les polices PDF standard n'ont pas les espaces insécables fines des nombres français.
  const clean = (value: string) => value.replace(/[\u202f\u00a0]/g, ' ');
  const doc = new jsPDF({ orientation: dataset.columns.length > 5 ? 'landscape' : 'portrait' });
  doc.setFontSize(14);
  doc.text(clean(`${COUNTRY_PROFILE.federation.acronym} · ${dataset.title}`), 14, 15);
  doc.setFontSize(9);
  doc.text(clean(`${period} · Généré le ${formatDateCI(new Date(), { dateStyle: 'long', timeStyle: 'short' })}`), 14, 21);
  if (dataset.note) doc.text(clean(dataset.note), 14, 26);
  autoTable(doc, {
    startY: dataset.note ? 30 : 26,
    head: [dataset.columns.map(clean)],
    body: rows.map((row) => row.map((value, column) => clean(formatCell(dataset, value, column)))),
    styles: { fontSize: 8 },
    headStyles: { fillColor: [249, 115, 22] },
  });
  doc.save(fileName(dataset, season, 'pdf'));
}

function DatasetSection({ dataset, season, period }: { dataset: Dataset; season: string; period: string }) {
  const [expanded, setExpanded] = useState(false);
  const [message, setMessage] = useState('');
  const rows = dataset.rows;

  const exportAs = async (format: 'csv' | 'pdf') => {
    setMessage('');
    const failed = () => setMessage('La génération du fichier a échoué.');
    let generation: Promise<void> | undefined;
    runGuardedExport(rows ?? [], rows === null, (data) => {
      if (format === 'csv') downloadCsv(dataset, season, data);
      else generation = downloadPdf(dataset, season, period, data);
    }, {
      onUnavailable: () => setMessage('Export impossible : les données n’ont pas pu être chargées.'),
      onEmpty: () => setMessage('Aucune ligne à exporter.'),
      onError: failed,
    });
    await generation?.catch(failed);
  };

  const button = 'inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40';

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-semibold text-slate-900">
          {dataset.title}
          {rows && <span className="ml-2 text-sm font-normal text-slate-500">{formatNumberCI(rows.length)} ligne(s)</span>}
        </h2>
        <div className="flex gap-2">
          <button type="button" className={button} disabled={!rows?.length} onClick={() => exportAs('csv')}
            aria-label={`Exporter « ${dataset.title} » en CSV`}>
            <Download size={13} /> CSV
          </button>
          <button type="button" className={button} disabled={!rows?.length} onClick={() => exportAs('pdf')}
            aria-label={`Exporter « ${dataset.title} » en PDF`}>
            <FileText size={13} /> PDF
          </button>
        </div>
      </div>
      {dataset.note && <p className="mt-2 text-xs text-slate-500">{dataset.note}</p>}
      {message && <p role="alert" className="mt-2 text-sm text-red-700">{message}</p>}
      {rows === null ? (
        <p role="alert" className="mt-3 text-sm text-red-700">— Données indisponibles : une source n’a pas pu être chargée.</p>
      ) : rows.length === 0 ? (
        <p className="mt-3 text-sm text-slate-500">{dataset.empty}</p>
      ) : (
        <>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs uppercase text-slate-500">
                  {dataset.columns.map((column) => <th key={column} scope="col" className="whitespace-nowrap py-2 pr-4">{column}</th>)}
                </tr>
              </thead>
              <tbody>
                {(expanded ? rows : rows.slice(0, PREVIEW_ROWS)).map((row, index) => (
                  <tr key={index} className="border-b border-slate-100 last:border-0">
                    {row.map((value, column) => (
                      <td key={column} className="py-2 pr-4 text-slate-700">{formatCell(dataset, value, column)}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {rows.length > PREVIEW_ROWS && (
            <button type="button" className="mt-3 text-sm font-semibold text-orange-700" onClick={() => setExpanded(!expanded)}>
              {expanded ? 'Réduire' : `Afficher les ${formatNumberCI(rows.length)} lignes`}
            </button>
          )}
        </>
      )}
    </section>
  );
}

export default function FederalReport({ title, description, kpis: kpiIds, datasets: datasetIds }: {
  title: string;
  description: string;
  kpis: KpiId[];
  datasets: DatasetId[];
}) {
  const { user, profile, loading } = useAuth();
  // Le profil arrive après la session : ne pas annoncer un refus entre les deux.
  const authLoading = loading || (!!user && !profile);
  // Les politiques d'accès ne donnent qu'une vue partielle aux autres rôles :
  // leurs totaux ne seraient pas des chiffres fédéraux.
  const allowed = !!profile && profile.isActive !== false && (profile.isSuperAdmin || profile.role === 'federation');
  const currentYear = useCurrentSeasonYear();
  const [season, setSeason] = useState(String(currentYear));
  const [sources, setSources] = useState<Sources | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    setRefreshing(true);
    setSources(await loadFederalSources());
    setRefreshing(false);
  }, []);

  useEffect(() => {
    if (allowed) void load();
  }, [allowed, load]);

  const report = useMemo(
    () => sources && buildFederalReport(sources, season, new Date().toISOString().slice(0, 10)),
    [sources, season],
  );
  const period = season === ALL_SEASONS ? 'Toutes les saisons' : getAnnualSeasonLabel(season);
  const failed = sources ? Object.values(sources).some((rows) => rows === null) : false;

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <main className="mx-auto max-w-7xl px-4 py-8">
        <h1 className="text-2xl font-bold text-slate-900">{title}</h1>
        <p className="mt-1 text-sm text-slate-600">{description}</p>

        {authLoading ? (
          <p className="mt-6 flex items-center gap-2 text-sm text-slate-500"><Loader2 size={16} className="animate-spin" /> Chargement…</p>
        ) : !allowed ? (
          <p className="mt-6 rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900">
            Ces statistiques consolidées sont réservées aux comptes de la {COUNTRY_PROFILE.federation.acronym}.
          </p>
        ) : (
          <>
            <div className="mt-5 flex flex-wrap items-center gap-3">
              <label className="text-sm text-slate-700">
                Saison{' '}
                <select value={season} onChange={(event) => setSeason(event.target.value)}
                  className="ml-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm">
                  {getAnnualSeasonOptions(currentYear).map((year) => <option key={year} value={year}>{getAnnualSeasonLabel(year)}</option>)}
                  <option value={ALL_SEASONS}>Toutes les saisons</option>
                </select>
              </label>
              <button type="button" onClick={load} disabled={refreshing}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 disabled:opacity-50">
                <RefreshCw size={14} className={refreshing ? 'animate-spin' : ''} /> Actualiser
              </button>
            </div>

            {failed && (
              <p role="alert" className="mt-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">
                Certaines données n’ont pas pu être chargées. Les valeurs concernées affichent « — » et ne sont pas exportables.
              </p>
            )}

            {!report ? (
              <p className="mt-6 flex items-center gap-2 text-sm text-slate-500"><Loader2 size={16} className="animate-spin" /> Chargement des données…</p>
            ) : (
              <>
                {kpiIds.length > 0 && (
                  <dl className="mt-5 grid grid-cols-2 gap-3 md:grid-cols-4">
                    {kpiIds.map((id) => {
                      const kpi = report.kpis.find((item) => item.id === id)!;
                      return (
                        <div key={id} className="rounded-2xl border border-slate-200 bg-white p-4">
                          <dt className="text-xs font-medium text-slate-500">{kpi.label}</dt>
                          <dd className="mt-1 text-2xl font-bold text-slate-900">{formatKpi(kpi)}</dd>
                          {kpi.hint && <dd className="mt-1 text-xs text-slate-400">{kpi.hint}</dd>}
                        </div>
                      );
                    })}
                  </dl>
                )}
                <div className="mt-5 space-y-5">
                  {datasetIds.map((id) => (
                    <DatasetSection key={`${id}-${season}`} season={season} period={period}
                      dataset={report.datasets.find((item) => item.id === id)!} />
                  ))}
                </div>
              </>
            )}
          </>
        )}
      </main>
    </div>
  );
}
