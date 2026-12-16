'use client';
import React, { useState, useEffect, useCallback } from 'react';
import Link from '@/lib/next-compat/link';
import { createClient } from '@/lib/supabase/client';
import { Shield, Search, Download, Printer, RefreshCw, Filter, CheckCircle, XCircle, Clock, AlertTriangle, ChevronDown, FileText, Award, ArrowLeft } from 'lucide-react';

// ─── Types ────────────────────────────────────────────────────────────────────
interface LicenseRecord {
  id: string;
  registration_id: string | null;
  athlete_name: string;
  athlete_email: string;
  license_number: string;
  discipline: string | null;
  category: string | null;
  belt_grade: string | null;
  club_name: string | null;
  gender: string | null;
  date_of_birth: string | null;
  issued_at: string;
  valid_until: string | null;
  license_status: 'active' | 'suspended' | 'expired' | 'revoked';
  pdf_generated: boolean;
  pdf_generated_at: string | null;
  notes: string | null;
}

const STATUS_CONFIG = {
  active: { label: 'Active', icon: CheckCircle, color: 'text-green-600', bg: 'bg-green-50 border-green-200' },
  suspended: { label: 'Suspendue', icon: AlertTriangle, color: 'text-amber-600', bg: 'bg-amber-50 border-amber-200' },
  expired: { label: 'Expirée', icon: Clock, color: 'text-gray-500', bg: 'bg-gray-50 border-gray-200' },
  revoked: { label: 'Révoquée', icon: XCircle, color: 'text-red-600', bg: 'bg-red-50 border-red-200' },
};

const DISCIPLINE_COLORS: Record<string, string> = {
  'Kyorugi': 'bg-orange-100 text-orange-700 border-orange-200',
  'Poomsae': 'bg-purple-100 text-purple-700 border-purple-200',
  'Casse': 'bg-red-100 text-red-700 border-red-200',
  'Démonstration': 'bg-blue-100 text-blue-700 border-blue-200',
  'Formation': 'bg-teal-100 text-teal-700 border-teal-200',
};

function formatDate(dateStr: string | null): string {
  if (!dateStr) return '—';
  const d = new Date(dateStr);
  return d.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

function isExpiringSoon(validUntil: string | null): boolean {
  if (!validUntil) return false;
  const diff = new Date(validUntil).getTime() - Date.now();
  return diff > 0 && diff < 30 * 24 * 60 * 60 * 1000;
}

// ─── License Card ─────────────────────────────────────────────────────────────
function LicenseCard({ license, onReprint }: { license: LicenseRecord; onReprint: (l: LicenseRecord) => void }) {
  const status = STATUS_CONFIG[license.license_status] ?? STATUS_CONFIG.active;
  const StatusIcon = status.icon;
  const expiring = isExpiringSoon(license.valid_until);

  return (
    <div className="bg-white border border-gray-200 rounded-2xl overflow-hidden hover:shadow-md transition-shadow">
      {/* Header strip */}
      <div className="bg-gradient-to-r from-slate-800 to-slate-700 px-5 py-3 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Shield className="w-4 h-4 text-orange-400" />
          <span className="text-xs font-mono font-bold text-orange-300 tracking-wider">{license.license_number}</span>
        </div>
        <span className={`inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-full border ${status.bg} ${status.color}`}>
          <StatusIcon className="w-3 h-3" />
          {status.label}
        </span>
      </div>

      {/* Body */}
      <div className="p-5 space-y-4">
        {/* Athlete info */}
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="font-bold text-gray-900 text-base">{license.athlete_name}</h3>
            <p className="text-xs text-gray-500 mt-0.5">{license.athlete_email}</p>
          </div>
          {license.discipline && (
            <span className={`text-xs font-semibold px-2.5 py-1 rounded-full border shrink-0 ${DISCIPLINE_COLORS[license.discipline] ?? 'bg-gray-100 text-gray-600 border-gray-200'}`}>
              {license.discipline}
            </span>
          )}
        </div>

        {/* Details grid */}
        <div className="grid grid-cols-2 gap-3 text-xs">
          {license.club_name && (
            <div>
              <span className="text-gray-400 block mb-0.5">Club</span>
              <span className="font-semibold text-gray-700">{license.club_name}</span>
            </div>
          )}
          {license.belt_grade && (
            <div>
              <span className="text-gray-400 block mb-0.5">Grade</span>
              <span className="font-semibold text-gray-700">{license.belt_grade}</span>
            </div>
          )}
          {license.category && (
            <div>
              <span className="text-gray-400 block mb-0.5">Catégorie</span>
              <span className="font-semibold text-gray-700">{license.category}</span>
            </div>
          )}
          {license.gender && (
            <div>
              <span className="text-gray-400 block mb-0.5">Genre</span>
              <span className="font-semibold text-gray-700">{license.gender === 'M' ? 'Masculin' : license.gender === 'F' ? 'Féminin' : license.gender}</span>
            </div>
          )}
        </div>

        {/* Dates */}
        <div className="flex items-center justify-between bg-gray-50 rounded-xl px-4 py-2.5 text-xs">
          <div>
            <span className="text-gray-400 block">Émise le</span>
            <span className="font-semibold text-gray-700">{formatDate(license.issued_at)}</span>
          </div>
          <div className="w-px h-8 bg-gray-200" />
          <div className="text-right">
            <span className="text-gray-400 block">Valide jusqu'au</span>
            <span className={`font-semibold ${expiring ? 'text-amber-600' : 'text-gray-700'}`}>
              {formatDate(license.valid_until)}
              {expiring && <span className="ml-1 text-amber-500">⚠</span>}
            </span>
          </div>
        </div>

        {/* Actions */}
        <div className="flex gap-2 pt-1">
          <button
            onClick={() => onReprint(license)}
            className="flex-1 inline-flex items-center justify-center gap-1.5 text-xs font-semibold text-white bg-slate-700 hover:bg-slate-800 px-3 py-2 rounded-lg transition-colors"
          >
            <Printer className="w-3.5 h-3.5" />
            Réimprimer
          </button>
          <button
            onClick={() => onReprint(license)}
            className="flex-1 inline-flex items-center justify-center gap-1.5 text-xs font-semibold text-orange-700 bg-orange-50 hover:bg-orange-100 border border-orange-200 px-3 py-2 rounded-lg transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
            Exporter PDF
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Print/Export Modal ───────────────────────────────────────────────────────
function LicensePrintModal({ license, onClose }: { license: LicenseRecord; onClose: () => void }) {
  const handlePrint = () => {
    const printContent = document.getElementById('license-print-content');
    if (!printContent) return;
    const w = window.open('', '_blank');
    if (!w) return;
    w.document.write(`
      <html><head><title>Licence TKD — ${license.license_number}</title>
      <style>
        body { font-family: Arial, sans-serif; margin: 0; padding: 20px; background: #fff; }
        .card { border: 3px solid #1e293b; border-radius: 16px; overflow: hidden; max-width: 600px; margin: 0 auto; }
        .header { background: linear-gradient(135deg, #1e293b, #334155); color: white; padding: 20px 24px; display: flex; justify-content: space-between; align-items: center; }
        .logo { font-size: 24px; font-weight: 900; } .logo span { color: #fb923c; }
        .license-num { font-family: monospace; font-size: 13px; color: #fb923c; font-weight: bold; }
        .body { padding: 24px; }
        .name { font-size: 22px; font-weight: 800; color: #0f172a; margin-bottom: 4px; }
        .email { font-size: 12px; color: #64748b; margin-bottom: 16px; }
        .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-bottom: 16px; }
        .field label { font-size: 10px; color: #94a3b8; text-transform: uppercase; letter-spacing: 0.05em; display: block; }
        .field span { font-size: 13px; font-weight: 700; color: #1e293b; }
        .dates { background: #f8fafc; border-radius: 10px; padding: 12px 16px; display: flex; justify-content: space-between; }
        .status { display: inline-block; padding: 4px 12px; border-radius: 20px; font-size: 11px; font-weight: 700; background: #dcfce7; color: #16a34a; border: 1px solid #bbf7d0; }
        .footer { background: #f1f5f9; padding: 12px 24px; font-size: 10px; color: #94a3b8; text-align: center; }
      </style></head><body>
      <div class="card">
        <div class="header">
          <div class="logo">TKD<span>365</span><div style="font-size:10px;font-weight:400;color:#94a3b8;margin-top:2px">Fédération Nationale de Taekwondo</div></div>
          <div style="text-align:right"><div style="font-size:10px;color:#94a3b8;margin-bottom:4px">N° LICENCE</div><div class="license-num">${license.license_number}</div></div>
        </div>
        <div class="body">
          <div class="name">${license.athlete_name}</div>
          <div class="email">${license.athlete_email}</div>
          <div class="grid">
            ${license.club_name ? `<div class="field"><label>Club</label><span>${license.club_name}</span></div>` : ''}
            ${license.discipline ? `<div class="field"><label>Discipline</label><span>${license.discipline}</span></div>` : ''}
            ${license.belt_grade ? `<div class="field"><label>Grade</label><span>${license.belt_grade}</span></div>` : ''}
            ${license.category ? `<div class="field"><label>Catégorie</label><span>${license.category}</span></div>` : ''}
            ${license.gender ? `<div class="field"><label>Genre</label><span>${license.gender === 'M' ? 'Masculin' : 'Féminin'}</span></div>` : ''}
          </div>
          <div class="dates">
            <div class="field"><label>Date d'émission</label><span>${formatDate(license.issued_at)}</span></div>
            <div class="field" style="text-align:right"><label>Valide jusqu'au</label><span>${formatDate(license.valid_until)}</span></div>
          </div>
          <div style="margin-top:12px"><span class="status">✓ ${license.license_status === 'active' ? 'LICENCE ACTIVE' : license.license_status.toUpperCase()}</span></div>
        </div>
        <div class="footer">Document officiel — TKD365 · Généré le ${new Date().toLocaleDateString('fr-FR')} · Archives fédérales</div>
      </div>
      </body></html>
    `);
    w.document.close();
    w.focus();
    setTimeout(() => { w.print(); }, 300);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md">
        <div className="flex items-center justify-between p-5 border-b border-gray-100">
          <h2 className="font-bold text-gray-900 text-lg">Licence — {license.license_number}</h2>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600 transition-colors">
            <XCircle className="w-5 h-5" />
          </button>
        </div>
        <div id="license-print-content" className="p-5 space-y-3">
          <div className="bg-slate-800 rounded-xl p-4 text-center">
            <div className="text-white font-black text-xl">TKD<span className="text-orange-400">365</span></div>
            <div className="text-orange-300 font-mono text-sm mt-1">{license.license_number}</div>
          </div>
          <div className="space-y-2 text-sm">
            <div className="flex justify-between"><span className="text-gray-500">Athlète</span><span className="font-semibold text-gray-900">{license.athlete_name}</span></div>
            {license.club_name && <div className="flex justify-between"><span className="text-gray-500">Club</span><span className="font-semibold text-gray-900">{license.club_name}</span></div>}
            {license.discipline && <div className="flex justify-between"><span className="text-gray-500">Discipline</span><span className="font-semibold text-gray-900">{license.discipline}</span></div>}
            {license.belt_grade && <div className="flex justify-between"><span className="text-gray-500">Grade</span><span className="font-semibold text-gray-900">{license.belt_grade}</span></div>}
            <div className="flex justify-between"><span className="text-gray-500">Émise le</span><span className="font-semibold text-gray-900">{formatDate(license.issued_at)}</span></div>
            <div className="flex justify-between"><span className="text-gray-500">Valide jusqu'au</span><span className="font-semibold text-gray-900">{formatDate(license.valid_until)}</span></div>
          </div>
        </div>
        <div className="flex gap-3 p-5 border-t border-gray-100">
          <button onClick={onClose} className="flex-1 text-sm font-semibold text-gray-600 bg-gray-100 hover:bg-gray-200 px-4 py-2.5 rounded-xl transition-colors">
            Fermer
          </button>
          <button onClick={handlePrint} className="flex-1 inline-flex items-center justify-center gap-2 text-sm font-semibold text-white bg-slate-800 hover:bg-slate-900 px-4 py-2.5 rounded-xl transition-colors">
            <Printer className="w-4 h-4" />
            Imprimer / PDF
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────
export default function LicenseRegistryPage() {
  const supabase = createClient();
  const [licenses, setLicenses] = useState<LicenseRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [disciplineFilter, setDisciplineFilter] = useState<string>('all');
  const [selectedLicense, setSelectedLicense] = useState<LicenseRecord | null>(null);
  const [totalCount, setTotalCount] = useState(0);

  const fetchLicenses = useCallback(async () => {
    setLoading(true);
    try {
      let query = supabase
        .from('license_registry')
        .select('*', { count: 'exact' })
        .order('issued_at', { ascending: false });

      if (statusFilter !== 'all') query = query.eq('license_status', statusFilter);
      if (disciplineFilter !== 'all') query = query.eq('discipline', disciplineFilter);
      if (search.trim()) {
        query = query.or(
          `athlete_name.ilike.%${search}%,athlete_email.ilike.%${search}%,license_number.ilike.%${search}%,club_name.ilike.%${search}%`
        );
      }

      const { data, error, count } = await query.limit(100);
      if (error) throw error;
      setLicenses((data as LicenseRecord[]) ?? []);
      setTotalCount(count ?? 0);
    } catch (err) {
      console.error('Error fetching licenses:', err);
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter, disciplineFilter]);

  useEffect(() => {
    fetchLicenses();
  }, [fetchLicenses]);

  // KPI counts
  const kpis = {
    total: totalCount,
    active: licenses.filter(l => l.license_status === 'active').length,
    expiringSoon: licenses.filter(l => isExpiringSoon(l.valid_until)).length,
    expired: licenses.filter(l => l.license_status === 'expired').length,
  };

  const handleExportCSV = () => {
    const headers = ['N° Licence', 'Athlète', 'Email', 'Club', 'Discipline', 'Grade', 'Catégorie', 'Genre', 'Émise le', 'Valide jusqu\'au', 'Statut'];
    const rows = licenses.map(l => [
      l.license_number, l.athlete_name, l.athlete_email, l.club_name ?? '', l.discipline ?? '',
      l.belt_grade ?? '', l.category ?? '', l.gender ?? '',
      formatDate(l.issued_at), formatDate(l.valid_until), l.license_status
    ]);
    const csv = [headers, ...rows].map(r => r.map(v => `"${v}"`).join(',')).join('\n');
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `licences-tkd-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Header */}
      <div className="bg-white border-b border-gray-200 sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <Link href="/federation-registration-review" className="text-gray-400 hover:text-gray-600 transition-colors">
                <ArrowLeft className="w-5 h-5" />
              </Link>
              <div className="w-10 h-10 rounded-xl bg-slate-800 flex items-center justify-center">
                <Shield className="w-5 h-5 text-orange-400" />
              </div>
              <div>
                <h1 className="text-lg font-bold text-gray-900">Registre des Licences TKD</h1>
                <p className="text-xs text-gray-500">Archives fédérales — Toutes les licences générées</p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={fetchLicenses}
                className="inline-flex items-center gap-1.5 text-sm font-medium text-gray-600 bg-gray-100 hover:bg-gray-200 px-3 py-2 rounded-lg transition-colors"
              >
                <RefreshCw className="w-4 h-4" />
                <span className="hidden sm:inline">Actualiser</span>
              </button>
              <button
                onClick={handleExportCSV}
                className="inline-flex items-center gap-1.5 text-sm font-semibold text-white bg-slate-800 hover:bg-slate-900 px-4 py-2 rounded-lg transition-colors"
              >
                <Download className="w-4 h-4" />
                <span className="hidden sm:inline">Exporter CSV</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
        {/* KPIs */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          {[
            { label: 'Total Licences', value: kpis.total, icon: FileText, color: 'text-slate-700', bg: 'bg-slate-50 border-slate-200' },
            { label: 'Actives', value: kpis.active, icon: CheckCircle, color: 'text-green-600', bg: 'bg-green-50 border-green-200' },
            { label: 'Expirent bientôt', value: kpis.expiringSoon, icon: AlertTriangle, color: 'text-amber-600', bg: 'bg-amber-50 border-amber-200' },
            { label: 'Expirées', value: kpis.expired, icon: Clock, color: 'text-gray-500', bg: 'bg-gray-50 border-gray-200' },
          ].map((kpi, i) => {
            const KpiIcon = kpi.icon;
            return (
              <div key={i} className={`${kpi.bg} border rounded-2xl p-4 flex items-center gap-3`}>
                <div className={`w-10 h-10 rounded-xl bg-white flex items-center justify-center ${kpi.color} shadow-sm`}>
                  <KpiIcon className="w-5 h-5" />
                </div>
                <div>
                  <div className={`text-2xl font-black ${kpi.color}`}>{kpi.value}</div>
                  <div className="text-xs text-gray-500 font-medium">{kpi.label}</div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Filters */}
        <div className="bg-white border border-gray-200 rounded-2xl p-4">
          <div className="flex flex-col sm:flex-row gap-3">
            {/* Search */}
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
              <input
                type="text"
                placeholder="Rechercher par nom, email, numéro de licence, club..."
                value={search}
                onChange={e => setSearch(e.target.value)}
                className="w-full pl-9 pr-4 py-2.5 text-sm border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-slate-300 bg-gray-50"
              />
            </div>

            {/* Status filter */}
            <div className="relative">
              <Filter className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
              <select
                value={statusFilter}
                onChange={e => setStatusFilter(e.target.value)}
                className="pl-9 pr-8 py-2.5 text-sm border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-slate-300 bg-gray-50 appearance-none cursor-pointer"
              >
                <option value="all">Tous les statuts</option>
                <option value="active">Active</option>
                <option value="suspended">Suspendue</option>
                <option value="expired">Expirée</option>
                <option value="revoked">Révoquée</option>
              </select>
              <ChevronDown className="absolute right-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400 pointer-events-none" />
            </div>

            {/* Discipline filter */}
            <div className="relative">
              <Award className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
              <select
                value={disciplineFilter}
                onChange={e => setDisciplineFilter(e.target.value)}
                className="pl-9 pr-8 py-2.5 text-sm border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-slate-300 bg-gray-50 appearance-none cursor-pointer"
              >
                <option value="all">Toutes disciplines</option>
                <option value="Kyorugi">Kyorugi</option>
                <option value="Poomsae">Poomsae</option>
                <option value="Casse">Casse</option>
                <option value="Démonstration">Démonstration</option>
                <option value="Formation">Formation</option>
              </select>
              <ChevronDown className="absolute right-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400 pointer-events-none" />
            </div>
          </div>
        </div>

        {/* Results count */}
        <div className="flex items-center justify-between">
          <p className="text-sm text-gray-500">
            {loading ? 'Chargement...' : `${licenses.length} licence${licenses.length !== 1 ? 's' : ''} affichée${licenses.length !== 1 ? 's' : ''}`}
          </p>
        </div>

        {/* Grid */}
        {loading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="bg-white border border-gray-200 rounded-2xl overflow-hidden animate-pulse">
                <div className="h-12 bg-slate-200" />
                <div className="p-5 space-y-3">
                  <div className="h-4 bg-gray-200 rounded w-3/4" />
                  <div className="h-3 bg-gray-100 rounded w-1/2" />
                  <div className="h-16 bg-gray-100 rounded-xl" />
                  <div className="flex gap-2">
                    <div className="flex-1 h-8 bg-gray-200 rounded-lg" />
                    <div className="flex-1 h-8 bg-orange-100 rounded-lg" />
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : licenses.length === 0 ? (
          <div className="bg-white border border-gray-200 rounded-2xl p-16 text-center">
            <Shield className="w-12 h-12 text-gray-300 mx-auto mb-4" />
            <h3 className="text-lg font-bold text-gray-700 mb-2">Aucune licence trouvée</h3>
            <p className="text-sm text-gray-400">
              {search || statusFilter !== 'all' || disciplineFilter !== 'all' ?'Aucun résultat pour ces critères de recherche.' :'Les licences générées depuis le tableau de validation apparaîtront ici.'}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {licenses.map(license => (
              <LicenseCard key={license.id} license={license} onReprint={setSelectedLicense} />
            ))}
          </div>
        )}
      </div>

      {/* Print Modal */}
      {selectedLicense && (
        <LicensePrintModal license={selectedLicense} onClose={() => setSelectedLicense(null)} />
      )}
    </div>
  );
}
