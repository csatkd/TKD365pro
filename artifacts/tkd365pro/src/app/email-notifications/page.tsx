'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { useAuth } from '@/contexts/AuthContext';
import {
  Mail, AlertTriangle, Shield, CreditCard, RefreshCw, Send, Eye,
  CheckCircle2, Clock, XCircle, ChevronDown, ChevronUp, Bell, Calendar,
  Users, Building2, Loader2,
} from 'lucide-react';

// ─── Types ────────────────────────────────────────────────────────────────────
interface ExpiryItem {
  id: string;
  name: string;
  club: string;
  type: 'licence' | 'assurance';
  expiryDate: string;
  daysLeft: number;
}

interface NotifLog {
  id: string;
  athlete_name: string;
  club_name: string;
  notification_type: string;
  expiry_date: string;
  sent_to_email: string;
  sent_to_club_email: string;
  status: 'sent' | 'failed' | 'skipped';
  sent_at: string;
}

interface SummaryData {
  expiring30: number;
  expiring60: number;
  total: number;
}

interface PreviewData {
  summary: SummaryData;
  expiring30: ExpiryItem[];
  expiring60: ExpiryItem[];
  recentLogs: NotifLog[];
}

type SendStatus = 'idle' | 'loading' | 'success' | 'error';

// ─── Helpers ──────────────────────────────────────────────────────────────────
function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

function notifTypeLabel(type: string): string {
  const map: Record<string, string> = {
    license_30: 'Licence — 30 jours',
    license_60: 'Licence — 60 jours',
    insurance_30: 'Assurance — 30 jours',
    insurance_60: 'Assurance — 60 jours',
  };
  return map[type] ?? type;
}

// ─── Main Component ───────────────────────────────────────────────────────────
export default function ExpiryNotificationsPage() {
  const { user, loading: authLoading } = useAuth();

  const [preview, setPreview] = useState<PreviewData | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [previewError, setPreviewError] = useState('');

  const [sendStatus, setSendStatus] = useState<SendStatus>('idle');
  const [sendMessage, setSendMessage] = useState('');
  const [sendResult, setSendResult] = useState<{ sent: number; skipped: number } | null>(null);

  const [dryRunStatus, setDryRunStatus] = useState<SendStatus>('idle');
  const [dryRunResult, setDryRunResult] = useState<{ total: number; preview: { type: string; status: string }[] } | null>(null);

  const [windowDays, setWindowDays] = useState<30 | 60 | 'both'>('both');
  const [expanded30, setExpanded30] = useState(true);
  const [expanded60, setExpanded60] = useState(false);
  const [expandedLogs, setExpandedLogs] = useState(false);

  const fetchPreview = useCallback(async () => {
    setLoadingPreview(true);
    setPreviewError('');
    try {
      const res = await fetch('/api/email/expiry-notifications');
      const json = await res.json();
      if (json.success) {
        setPreview(json);
      } else {
        setPreviewError(json.error ?? 'Erreur lors du chargement.');
      }
    } catch {
      setPreviewError('Erreur réseau.');
    } finally {
      setLoadingPreview(false);
    }
  }, []);

  useEffect(() => {
    if (!authLoading && user) fetchPreview();
  }, [authLoading, user, fetchPreview]);

  const handleDryRun = async () => {
    setDryRunStatus('loading');
    setDryRunResult(null);
    try {
      const body: Record<string, unknown> = { dryRun: true };
      if (windowDays !== 'both') body.windowDays = windowDays;
      const res = await fetch('/api/email/expiry-notifications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const json = await res.json();
      if (json.success) {
        setDryRunStatus('success');
        setDryRunResult({ total: json.total, preview: json.preview ?? [] });
      } else {
        setDryRunStatus('error');
        setSendMessage(json.error ?? 'Erreur simulation.');
      }
    } catch {
      setDryRunStatus('error');
      setSendMessage('Erreur réseau.');
    }
  };

  const handleSend = async () => {
    setSendStatus('loading');
    setSendMessage('');
    setSendResult(null);
    try {
      const body: Record<string, unknown> = { dryRun: false };
      if (windowDays !== 'both') body.windowDays = windowDays;
      const res = await fetch('/api/email/expiry-notifications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const json = await res.json();
      if (json.success) {
        setSendStatus('success');
        setSendResult({ sent: json.sent, skipped: json.skipped });
        setSendMessage(`${json.sent} notification(s) envoyée(s), ${json.skipped} ignorée(s) (déjà envoyées).`);
        fetchPreview();
      } else {
        setSendStatus('error');
        setSendMessage(json.error ?? 'Erreur lors de l\'envoi.');
      }
    } catch {
      setSendStatus('error');
      setSendMessage('Erreur réseau.');
    }
    setTimeout(() => setSendStatus('idle'), 8000);
  };

  const urgencyColor = (days: number) => {
    if (days <= 7) return 'text-red-600 bg-red-50 border-red-200';
    if (days <= 15) return 'text-orange-600 bg-orange-50 border-orange-200';
    return 'text-amber-600 bg-amber-50 border-amber-200';
  };

  const typeIcon = (type: string) =>
    type === 'licence' ? <CreditCard className="w-4 h-4" /> : <Shield className="w-4 h-4" />;

  const typeColor = (type: string) =>
    type === 'licence' ? 'bg-blue-100 text-blue-700' : 'bg-purple-100 text-purple-700';

  return (
    <div className="min-h-screen bg-gray-50">
      <TopBar />
      <div className="max-w-6xl mx-auto px-4 py-8">

        {/* Header */}
        <div className="mb-8">
          <div className="flex items-center gap-3 mb-2">
            <div className="p-2.5 bg-primary-100 rounded-xl">
              <Bell className="w-6 h-6 text-primary-600" />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-navy-900">Notifications d'Expiration</h1>
              <p className="text-sm text-gray-500">Licences & Assurances — Alertes automatiques 30 / 60 jours</p>
            </div>
          </div>
        </div>

        {/* Summary Cards */}
        {preview && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-8">
            <div className="bg-white rounded-xl border border-red-200 p-5 flex items-center gap-4">
              <div className="p-3 bg-red-50 rounded-xl">
                <AlertTriangle className="w-6 h-6 text-red-500" />
              </div>
              <div>
                <p className="text-2xl font-bold text-red-600">{preview.summary.expiring30}</p>
                <p className="text-sm text-gray-500">Expirent dans 30 jours</p>
              </div>
            </div>
            <div className="bg-white rounded-xl border border-amber-200 p-5 flex items-center gap-4">
              <div className="p-3 bg-amber-50 rounded-xl">
                <Clock className="w-6 h-6 text-amber-500" />
              </div>
              <div>
                <p className="text-2xl font-bold text-amber-600">{preview.summary.expiring60}</p>
                <p className="text-sm text-gray-500">Expirent dans 60 jours</p>
              </div>
            </div>
            <div className="bg-white rounded-xl border border-gray-200 p-5 flex items-center gap-4">
              <div className="p-3 bg-gray-100 rounded-xl">
                <Users className="w-6 h-6 text-gray-500" />
              </div>
              <div>
                <p className="text-2xl font-bold text-gray-700">{preview.summary.total}</p>
                <p className="text-sm text-gray-500">Total à notifier</p>
              </div>
            </div>
          </div>
        )}

        {/* Controls */}
        <div className="bg-white rounded-xl border border-gray-200 p-6 mb-6">
          <h2 className="text-base font-semibold text-navy-900 mb-4 flex items-center gap-2">
            <Send className="w-4 h-4 text-primary-500" />
            Envoyer les notifications
          </h2>

          <div className="flex flex-wrap items-center gap-4 mb-5">
            <div>
              <label className="block text-xs font-medium text-gray-500 mb-1">Fenêtre temporelle</label>
              <div className="flex gap-2">
                {(['both', 30, 60] as const).map((w) => (
                  <button
                    key={w}
                    onClick={() => setWindowDays(w)}
                    className={`px-3 py-1.5 rounded-lg text-sm font-medium border transition-colors ${
                      windowDays === w
                        ? 'bg-primary-600 text-white border-primary-600' :'bg-white text-gray-600 border-gray-300 hover:border-primary-400'
                    }`}
                  >
                    {w === 'both' ? '30 & 60 jours' : `${w} jours`}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap gap-3">
            {/* Dry Run */}
            <button
              onClick={handleDryRun}
              disabled={dryRunStatus === 'loading'}
              className="flex items-center gap-2 px-4 py-2.5 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-lg text-sm font-medium transition-colors disabled:opacity-60"
            >
              {dryRunStatus === 'loading' ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Eye className="w-4 h-4" />
              )}
              Simulation (sans envoi)
            </button>

            {/* Send */}
            <button
              onClick={handleSend}
              disabled={sendStatus === 'loading'}
              className="flex items-center gap-2 px-4 py-2.5 bg-primary-600 hover:bg-primary-700 text-white rounded-lg text-sm font-medium transition-colors disabled:opacity-60"
            >
              {sendStatus === 'loading' ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Mail className="w-4 h-4" />
              )}
              Envoyer les notifications
            </button>

            {/* Refresh */}
            <button
              onClick={fetchPreview}
              disabled={loadingPreview}
              className="flex items-center gap-2 px-4 py-2.5 bg-white border border-gray-300 hover:border-gray-400 text-gray-600 rounded-lg text-sm font-medium transition-colors disabled:opacity-60"
            >
              <RefreshCw className={`w-4 h-4 ${loadingPreview ? 'animate-spin' : ''}`} />
              Actualiser
            </button>
          </div>

          {/* Status messages */}
          {sendStatus === 'success' && sendMessage && (
            <div className="mt-4 flex items-center gap-2 p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-sm text-emerald-700">
              <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
              {sendMessage}
            </div>
          )}
          {sendStatus === 'error' && sendMessage && (
            <div className="mt-4 flex items-center gap-2 p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">
              <XCircle className="w-4 h-4 flex-shrink-0" />
              {sendMessage}
            </div>
          )}

          {/* Dry run result */}
          {dryRunStatus === 'success' && dryRunResult && (
            <div className="mt-4 p-3 bg-blue-50 border border-blue-200 rounded-lg text-sm text-blue-700">
              <p className="font-semibold mb-1">
                <Eye className="w-4 h-4 inline mr-1" />
                Simulation : {dryRunResult.total} notification(s) seraient envoyées
              </p>
              <div className="flex flex-wrap gap-2 mt-2">
                {Object.entries(
                  dryRunResult.preview.reduce<Record<string, number>>((acc, r) => {
                    acc[r.type] = (acc[r.type] ?? 0) + 1;
                    return acc;
                  }, {})
                ).map(([type, count]) => (
                  <span key={type} className="px-2 py-0.5 bg-blue-100 rounded text-xs font-medium">
                    {notifTypeLabel(type)}: {count}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Expiring in 30 days */}
        {preview && preview.expiring30.length > 0 && (
          <div className="bg-white rounded-xl border border-red-200 mb-4 overflow-hidden">
            <button
              onClick={() => setExpanded30((v) => !v)}
              className="w-full flex items-center justify-between px-6 py-4 hover:bg-red-50 transition-colors"
            >
              <div className="flex items-center gap-3">
                <AlertTriangle className="w-5 h-5 text-red-500" />
                <span className="font-semibold text-red-700">Expirent dans 30 jours</span>
                <span className="px-2 py-0.5 bg-red-100 text-red-700 rounded-full text-xs font-bold">
                  {preview.expiring30.length}
                </span>
              </div>
              {expanded30 ? <ChevronUp className="w-4 h-4 text-gray-400" /> : <ChevronDown className="w-4 h-4 text-gray-400" />}
            </button>
            {expanded30 && (
              <div className="border-t border-red-100 divide-y divide-gray-100">
                {preview.expiring30.map((item) => (
                  <div key={`${item.id}-${item.type}`} className="flex items-center justify-between px-6 py-3">
                    <div className="flex items-center gap-3">
                      <span className={`flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${typeColor(item.type)}`}>
                        {typeIcon(item.type)}
                        {item.type === 'licence' ? 'Licence' : 'Assurance'}
                      </span>
                      <div>
                        <p className="text-sm font-medium text-gray-800">{item.name}</p>
                        <p className="text-xs text-gray-500 flex items-center gap-1">
                          <Building2 className="w-3 h-3" />
                          {item.club}
                        </p>
                      </div>
                    </div>
                    <div className="text-right">
                      <p className="text-xs text-gray-500 flex items-center gap-1 justify-end">
                        <Calendar className="w-3 h-3" />
                        {formatDate(item.expiryDate)}
                      </p>
                      <span className={`inline-block mt-0.5 px-2 py-0.5 rounded-full text-xs font-bold border ${urgencyColor(item.daysLeft)}`}>
                        J-{item.daysLeft}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Expiring in 60 days */}
        {preview && preview.expiring60.length > 0 && (
          <div className="bg-white rounded-xl border border-amber-200 mb-4 overflow-hidden">
            <button
              onClick={() => setExpanded60((v) => !v)}
              className="w-full flex items-center justify-between px-6 py-4 hover:bg-amber-50 transition-colors"
            >
              <div className="flex items-center gap-3">
                <Clock className="w-5 h-5 text-amber-500" />
                <span className="font-semibold text-amber-700">Expirent dans 60 jours</span>
                <span className="px-2 py-0.5 bg-amber-100 text-amber-700 rounded-full text-xs font-bold">
                  {preview.expiring60.length}
                </span>
              </div>
              {expanded60 ? <ChevronUp className="w-4 h-4 text-gray-400" /> : <ChevronDown className="w-4 h-4 text-gray-400" />}
            </button>
            {expanded60 && (
              <div className="border-t border-amber-100 divide-y divide-gray-100">
                {preview.expiring60.map((item) => (
                  <div key={`${item.id}-${item.type}`} className="flex items-center justify-between px-6 py-3">
                    <div className="flex items-center gap-3">
                      <span className={`flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${typeColor(item.type)}`}>
                        {typeIcon(item.type)}
                        {item.type === 'licence' ? 'Licence' : 'Assurance'}
                      </span>
                      <div>
                        <p className="text-sm font-medium text-gray-800">{item.name}</p>
                        <p className="text-xs text-gray-500 flex items-center gap-1">
                          <Building2 className="w-3 h-3" />
                          {item.club}
                        </p>
                      </div>
                    </div>
                    <div className="text-right">
                      <p className="text-xs text-gray-500 flex items-center gap-1 justify-end">
                        <Calendar className="w-3 h-3" />
                        {formatDate(item.expiryDate)}
                      </p>
                      <span className="inline-block mt-0.5 px-2 py-0.5 rounded-full text-xs font-bold border text-amber-600 bg-amber-50 border-amber-200">
                        J-{item.daysLeft}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Empty state */}
        {preview && preview.summary.total === 0 && (
          <div className="bg-white rounded-xl border border-gray-200 p-12 text-center">
            <CheckCircle2 className="w-12 h-12 text-emerald-400 mx-auto mb-3" />
            <p className="text-lg font-semibold text-gray-700">Aucune expiration imminente</p>
            <p className="text-sm text-gray-400 mt-1">Toutes les licences et assurances sont à jour pour les 60 prochains jours.</p>
          </div>
        )}

        {/* Loading state */}
        {loadingPreview && !preview && (
          <div className="bg-white rounded-xl border border-gray-200 p-12 text-center">
            <Loader2 className="w-8 h-8 text-primary-400 mx-auto mb-3 animate-spin" />
            <p className="text-sm text-gray-400">Chargement des données d'expiration...</p>
          </div>
        )}

        {/* Error state */}
        {previewError && (
          <div className="bg-red-50 border border-red-200 rounded-xl p-4 text-sm text-red-700 flex items-center gap-2">
            <XCircle className="w-4 h-4 flex-shrink-0" />
            {previewError}
          </div>
        )}

        {/* Recent Notification Logs */}
        {preview && preview.recentLogs.length > 0 && (
          <div className="bg-white rounded-xl border border-gray-200 mt-6 overflow-hidden">
            <button
              onClick={() => setExpandedLogs((v) => !v)}
              className="w-full flex items-center justify-between px-6 py-4 hover:bg-gray-50 transition-colors"
            >
              <div className="flex items-center gap-3">
                <Mail className="w-5 h-5 text-gray-400" />
                <span className="font-semibold text-gray-700">Historique des envois récents</span>
                <span className="px-2 py-0.5 bg-gray-100 text-gray-600 rounded-full text-xs font-bold">
                  {preview.recentLogs.length}
                </span>
              </div>
              {expandedLogs ? <ChevronUp className="w-4 h-4 text-gray-400" /> : <ChevronDown className="w-4 h-4 text-gray-400" />}
            </button>
            {expandedLogs && (
              <div className="border-t border-gray-100 overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-gray-50">
                    <tr>
                      <th className="text-left px-4 py-2.5 text-xs font-semibold text-gray-500">Athlète</th>
                      <th className="text-left px-4 py-2.5 text-xs font-semibold text-gray-500">Club</th>
                      <th className="text-left px-4 py-2.5 text-xs font-semibold text-gray-500">Type</th>
                      <th className="text-left px-4 py-2.5 text-xs font-semibold text-gray-500">Expiration</th>
                      <th className="text-left px-4 py-2.5 text-xs font-semibold text-gray-500">Envoyé le</th>
                      <th className="text-left px-4 py-2.5 text-xs font-semibold text-gray-500">Statut</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {preview.recentLogs.map((log) => (
                      <tr key={log.id} className="hover:bg-gray-50">
                        <td className="px-4 py-2.5 font-medium text-gray-800">{log.athlete_name ?? '—'}</td>
                        <td className="px-4 py-2.5 text-gray-500">{log.club_name ?? '—'}</td>
                        <td className="px-4 py-2.5">
                          <span className="px-2 py-0.5 bg-blue-50 text-blue-700 rounded text-xs font-medium">
                            {notifTypeLabel(log.notification_type)}
                          </span>
                        </td>
                        <td className="px-4 py-2.5 text-gray-500">{formatDate(log.expiry_date)}</td>
                        <td className="px-4 py-2.5 text-gray-400 text-xs">{formatDateTime(log.sent_at)}</td>
                        <td className="px-4 py-2.5">
                          {log.status === 'sent' ? (
                            <span className="flex items-center gap-1 text-emerald-600 text-xs font-medium">
                              <CheckCircle2 className="w-3.5 h-3.5" /> Envoyé
                            </span>
                          ) : log.status === 'failed' ? (
                            <span className="flex items-center gap-1 text-red-600 text-xs font-medium">
                              <XCircle className="w-3.5 h-3.5" /> Échec
                            </span>
                          ) : (
                            <span className="flex items-center gap-1 text-gray-400 text-xs font-medium">
                              <Clock className="w-3.5 h-3.5" /> Ignoré
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* Info box */}
        <div className="mt-6 p-4 bg-blue-50 border border-blue-200 rounded-xl text-sm text-blue-700">
          <p className="font-semibold mb-1">ℹ️ Fonctionnement des notifications</p>
          <ul className="list-disc list-inside space-y-1 text-blue-600">
            <li>Les emails sont envoyés via <strong>Resend</strong> à l'athlète, au club et au staff fédéral.</li>
            <li>Chaque notification est envoyée <strong>une seule fois</strong> par athlète / type / date d'expiration.</li>
            <li>Utilisez <strong>Simulation</strong> pour prévisualiser sans envoyer.</li>
            <li>La fenêtre de détection est de ±3 jours autour de 30 et 60 jours.</li>
          </ul>
        </div>
      </div>
    </div>
  );
}
