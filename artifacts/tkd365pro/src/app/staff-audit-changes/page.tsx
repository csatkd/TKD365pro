'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useStaffGuard } from '@/hooks/useStaffGuard';
import { Shield, Search, Filter, Download, RefreshCw, User, Award, Zap, FileText, Eye, ChevronLeft, ChevronRight, Info } from 'lucide-react';

type ChangeType = 'athlete_registration' | 'judge_assignment' | 'score_record' | 'certification';
type Severity = 'info' | 'warning' | 'critical';

interface SystemChange {
  id: string;
  timestamp: string;
  change_type: ChangeType;
  actor_name: string;
  actor_email: string;
  actor_role: string;
  target_entity: string;
  description: string;
  severity: Severity;
  ip_address: string;
}

const CHANGE_TYPE_CONFIG: Record<ChangeType, { label: string; icon: React.ReactNode; color: string; bg: string }> = {
  athlete_registration: { label: 'Inscription athlète', icon: <User size={13} />, color: 'text-blue-700', bg: 'bg-blue-50' },
  judge_assignment: { label: 'Désignation juge', icon: <Award size={13} />, color: 'text-purple-700', bg: 'bg-purple-50' },
  score_record: { label: 'Enregistrement score', icon: <Zap size={13} />, color: 'text-orange-700', bg: 'bg-orange-50' },
  certification: { label: 'Certification', icon: <FileText size={13} />, color: 'text-green-700', bg: 'bg-green-50' },
};

const SEVERITY_CONFIG: Record<Severity, { label: string; color: string; bg: string }> = {
  info: { label: 'Info', color: 'text-blue-700', bg: 'bg-blue-50' },
  warning: { label: 'Avertissement', color: 'text-amber-700', bg: 'bg-amber-50' },
  critical: { label: 'Critique', color: 'text-red-700', bg: 'bg-red-50' },
};

const PAGE_SIZE = 15;

function formatTimestamp(ts: string) {
  const d = new Date(ts);
  return {
    date: d.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' }),
    time: d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }),
  };
}

export default function StaffAuditChangesPage() {
  const { user } = useAuth();
  const { isAuthorized, isLoading: guardLoading } = useStaffGuard();
  const [allChanges, setAllChanges] = useState<SystemChange[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterChangeType, setFilterChangeType] = useState<ChangeType | 'all'>('all');
  const [filterSeverity, setFilterSeverity] = useState<Severity | 'all'>('all');
  const [currentPage, setCurrentPage] = useState(1);
  const [showFilters, setShowFilters] = useState(false);

  const fetchChanges = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const supabase = createClient();
      const { data, error: fetchError } = await supabase
        .from('audit_timeline_events')
        .select('*')
        .in('event_type', ['athlete_registration', 'judge_assignment', 'score_record', 'certification'])
        .order('created_at', { ascending: false })
        .limit(500);

      if (fetchError) {
        setError(fetchError.message);
        return;
      }

      const mapped: SystemChange[] = (data || []).map((row: any) => ({
        id: row.id,
        timestamp: row.created_at,
        change_type: row.event_type as ChangeType,
        actor_name: row.actor_name || '',
        actor_email: row.actor_email || '',
        actor_role: row.actor_role || '',
        target_entity: row.target_type || '',
        description: row.description || '',
        severity: (row.severity || 'info') as Severity,
        ip_address: row.ip_address || '',
      }));

      setAllChanges(mapped);
    } catch (err: any) {
      setError(err?.message || 'Erreur de chargement');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchChanges();
  }, [fetchChanges]);

  const filtered = allChanges.filter((change) => {
    const matchesSearch = searchQuery === '' || change.description.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesType = filterChangeType === 'all' || change.change_type === filterChangeType;
    const matchesSeverity = filterSeverity === 'all' || change.severity === filterSeverity;
    return matchesSearch && matchesType && matchesSeverity;
  });

  const totalPages = Math.ceil(filtered.length / PAGE_SIZE);
  const paginatedChanges = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  const exportCSV = () => {
    const headers = ['ID', 'Horodatage', 'Type', 'Utilisateur', 'Description', 'Sévérité'];
    const rows = filtered.map((c) => [
      c.id.slice(0, 8),
      new Date(c.timestamp).toLocaleString('fr-FR'),
      CHANGE_TYPE_CONFIG[c.change_type].label,
      c.actor_name,
      c.description,
      SEVERITY_CONFIG[c.severity].label,
    ]);
    const csv = [headers, ...rows].map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `audit-changes-${new Date().toISOString().split('T')[0]}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <>
      <TopBar />
      <div className="min-h-screen bg-gradient-to-br from-gray-50 to-gray-100 p-6">
        <div className="max-w-7xl mx-auto">
          <div className="mb-8">
            <div className="flex items-center gap-3 mb-2">
              <div className="w-10 h-10 rounded-lg bg-primary-100 flex items-center justify-center">
                <Shield size={20} className="text-primary-700" />
              </div>
              <div>
                <h1 className="text-3xl font-bold text-gray-900">Audit des changements système</h1>
                <p className="text-sm text-gray-500 mt-1">Suivi complet: inscriptions, désignations, scores et certifications</p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-6">
            <div className="bg-white rounded-lg border border-gray-200 p-4">
              <p className="text-xs text-gray-500 uppercase">Total changements</p>
              <p className="text-2xl font-bold text-gray-900 mt-1">{allChanges.length}</p>
            </div>
            <div className="bg-white rounded-lg border border-gray-200 p-4">
              <p className="text-xs text-gray-500 uppercase">Filtrés</p>
              <p className="text-2xl font-bold text-gray-900 mt-1">{filtered.length}</p>
            </div>
            <div className="bg-white rounded-lg border border-gray-200 p-4">
              <p className="text-xs text-gray-500 uppercase">Critiques</p>
              <p className="text-2xl font-bold text-red-600 mt-1">{allChanges.filter((c) => c.severity === 'critical').length}</p>
            </div>
            <div className="bg-white rounded-lg border border-gray-200 p-4">
              <p className="text-xs text-gray-500 uppercase">Enregistrements</p>
              <p className="text-2xl font-bold text-gray-900 mt-1">{filtered.length}</p>
            </div>
          </div>

          <div className="bg-white rounded-lg border border-gray-200 p-4 mb-6">
            <div className="flex flex-col lg:flex-row gap-3 items-start lg:items-center">
              <div className="flex-1 relative">
                <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                <input
                  type="text"
                  placeholder="Rechercher..."
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setCurrentPage(1);
                  }}
                  className="w-full pl-9 pr-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
                />
              </div>
              <button
                onClick={() => setShowFilters(!showFilters)}
                className="px-3 py-2 border border-gray-300 rounded-lg hover:bg-gray-50 flex items-center gap-2 text-sm font-medium"
              >
                <Filter size={16} /> Filtres
              </button>
              <button
                onClick={fetchChanges}
                className="px-3 py-2 border border-gray-300 rounded-lg hover:bg-gray-50 flex items-center gap-2 text-sm font-medium"
              >
                <RefreshCw size={16} /> Actualiser
              </button>
              <button
                onClick={exportCSV}
                className="px-3 py-2 bg-primary-600 text-white rounded-lg hover:bg-primary-700 flex items-center gap-2 text-sm font-medium"
              >
                <Download size={16} /> Exporter
              </button>
            </div>

            {showFilters && (
              <div className="mt-4 pt-4 border-t border-gray-200 grid grid-cols-1 md:grid-cols-3 gap-3">
                <div>
                  <label className="text-xs font-semibold text-gray-600 uppercase block mb-1">Type</label>
                  <select
                    value={filterChangeType}
                    onChange={(e) => {
                      setFilterChangeType(e.target.value as ChangeType | 'all');
                      setCurrentPage(1);
                    }}
                    className="w-full px-2 py-1.5 border border-gray-300 rounded text-xs focus:outline-none focus:ring-2 focus:ring-primary-500"
                  >
                    <option value="all">Tous</option>
                    {Object.entries(CHANGE_TYPE_CONFIG).map(([key, cfg]) => (
                      <option key={key} value={key}>{cfg.label}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-xs font-semibold text-gray-600 uppercase block mb-1">Sévérité</label>
                  <select
                    value={filterSeverity}
                    onChange={(e) => {
                      setFilterSeverity(e.target.value as Severity | 'all');
                      setCurrentPage(1);
                    }}
                    className="w-full px-2 py-1.5 border border-gray-300 rounded text-xs focus:outline-none focus:ring-2 focus:ring-primary-500"
                  >
                    <option value="all">Tous</option>
                    {Object.entries(SEVERITY_CONFIG).map(([key, cfg]) => (
                      <option key={key} value={key}>{cfg.label}</option>
                    ))}
                  </select>
                </div>
              </div>
            )}
          </div>

          {loading ? (
            <div className="bg-white rounded-lg border border-gray-200 p-12 text-center">
              <div className="inline-block w-8 h-8 border-4 border-gray-300 border-t-primary-600 rounded-full animate-spin" />
              <p className="text-gray-600 mt-3">Chargement...</p>
            </div>
          ) : error ? (
            <div className="bg-red-50 border border-red-200 rounded-lg p-4 text-red-700">
              <p className="font-semibold">Erreur</p>
              <p className="text-sm mt-1">{error}</p>
            </div>
          ) : paginatedChanges.length === 0 ? (
            <div className="bg-white rounded-lg border border-gray-200 p-12 text-center">
              <Shield size={32} className="mx-auto text-gray-300 mb-3" />
              <p className="text-gray-600">Aucun changement trouvé</p>
            </div>
          ) : (
            <>
              <div className="bg-white rounded-lg border border-gray-200 overflow-hidden">
                <table className="w-full text-sm">
                  <thead className="bg-gray-50 border-b border-gray-200">
                    <tr>
                      <th className="px-4 py-3 text-left font-semibold text-gray-700">Horodatage</th>
                      <th className="px-4 py-3 text-left font-semibold text-gray-700">Type</th>
                      <th className="px-4 py-3 text-left font-semibold text-gray-700">Utilisateur</th>
                      <th className="px-4 py-3 text-left font-semibold text-gray-700">Description</th>
                      <th className="px-4 py-3 text-left font-semibold text-gray-700">Sévérité</th>
                      <th className="px-4 py-3 text-center font-semibold text-gray-700">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-200">
                    {paginatedChanges.map((change) => {
                      const { date, time } = formatTimestamp(change.timestamp);
                      return (
                        <tr key={change.id} className="hover:bg-gray-50">
                          <td className="px-4 py-3 text-gray-600 text-xs">
                            <div>{date}</div>
                            <div className="font-mono text-gray-400">{time}</div>
                          </td>
                          <td className="px-4 py-3">
                            <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${CHANGE_TYPE_CONFIG[change.change_type].bg}`}>
                              {CHANGE_TYPE_CONFIG[change.change_type].icon}
                              {CHANGE_TYPE_CONFIG[change.change_type].label}
                            </span>
                          </td>
                          <td className="px-4 py-3">
                            <div className="text-gray-900 font-medium">{change.actor_name}</div>
                          </td>
                          <td className="px-4 py-3 text-gray-600 max-w-xs truncate">{change.description}</td>
                          <td className="px-4 py-3">
                            <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${SEVERITY_CONFIG[change.severity].bg}`}>
                              {SEVERITY_CONFIG[change.severity].label}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-center">
                            <button className="inline-flex items-center gap-1 px-2 py-1 rounded bg-primary-50 text-primary-700 hover:bg-primary-100 text-xs font-medium">
                              <Eye size={13} /> Voir
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {totalPages > 1 && (
                <div className="mt-6 flex items-center justify-between">
                  <p className="text-sm text-gray-600">
                    Affichage {(currentPage - 1) * PAGE_SIZE + 1} à {Math.min(currentPage * PAGE_SIZE, filtered.length)} sur {filtered.length}
                  </p>
                  <div className="flex gap-2">
                    <button
                      onClick={() => setCurrentPage(Math.max(1, currentPage - 1))}
                      disabled={currentPage === 1}
                      className="px-3 py-2 border border-gray-300 rounded-lg hover:bg-gray-50 disabled:opacity-50"
                    >
                      <ChevronLeft size={16} />
                    </button>
                    {Array.from({ length: Math.min(totalPages, 5) }, (_, i) => currentPage - 2 + i).filter(p => p > 0 && p <= totalPages).map((page) => (
                      <button
                        key={page}
                        onClick={() => setCurrentPage(page)}
                        className={`px-3 py-2 rounded-lg ${currentPage === page ? 'bg-primary-600 text-white' : 'border border-gray-300 hover:bg-gray-50'}`}
                      >
                        {page}
                      </button>
                    ))}
                    <button
                      onClick={() => setCurrentPage(Math.min(totalPages, currentPage + 1))}
                      disabled={currentPage === totalPages}
                      className="px-3 py-2 border border-gray-300 rounded-lg hover:bg-gray-50 disabled:opacity-50"
                    >
                      <ChevronRight size={16} />
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </>
  );
}