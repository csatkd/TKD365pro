'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from '@/lib/next-compat/link';
import { useAuth } from '@/contexts/AuthContext';
import { getStandardFooterText } from '@/lib/footerBranding';
import { readOfflineCompetitionStatus, type OfflineCompetitionStatus, type OfflineQueueCounts } from '@/lib/competitionOfflineStatus';
import {
  Activity, AlertTriangle, ArrowUpRight, CheckCircle2, Clock3, CloudOff,
  Database, RefreshCw, ShieldCheck, Wifi, WifiOff,
} from 'lucide-react';

const emptyStatus: OfflineCompetitionStatus = {
  snapshots: [],
  scoreActions: { pending: 0, syncing: 0, failed: 0, conflict: 0 },
  slotScoreActions: { pending: 0, syncing: 0, failed: 0, conflict: 0 },
  tatamiActions: { pending: 0, syncing: 0, failed: 0, conflict: 0 },
  attendanceActions: { pending: 0, syncing: 0, failed: 0, conflict: 0 },
  checkinActions: { pending: 0, syncing: 0, failed: 0, conflict: 0 },
  hasUnassignedLegacyScores: false,
  legacyTatamiSessions: 0,
  warnings: [],
};

const queueKinds: { key: keyof Pick<OfflineCompetitionStatus, 'scoreActions' | 'slotScoreActions' | 'tatamiActions' | 'attendanceActions' | 'checkinActions'>; title: string; detail: string; href: string }[] = [
  { key: 'scoreActions', title: 'Scores de match', detail: 'Scores hors ligne à examiner', href: '/arbitre-live-scoring' },
  { key: 'slotScoreActions', title: 'Scores par créneau', detail: 'Créneaux attribués et scores', href: '/arbiter-score-submission' },
  { key: 'tatamiActions', title: 'Sessions tatami', detail: 'Scores et état des tatamis', href: '/tatami-scoring' },
  { key: 'attendanceActions', title: 'Présences', detail: 'Pointage de la journée de compétition', href: '/competition-day-execution' },
  { key: 'checkinActions', title: 'Check-in et pesées', detail: 'Contrôles d’accueil à examiner', href: '/unified-checkin' },
];

const statusLabels: { key: keyof OfflineQueueCounts; label: string; classes: string }[] = [
  { key: 'pending', label: 'En attente', classes: 'bg-amber-50 text-amber-800 border-amber-200' },
  { key: 'syncing', label: 'En traitement', classes: 'bg-sky-50 text-sky-800 border-sky-200' },
  { key: 'failed', label: 'Échec', classes: 'bg-rose-50 text-rose-800 border-rose-200' },
  { key: 'conflict', label: 'Conflit', classes: 'bg-orange-50 text-orange-900 border-orange-300' },
];

const scopeNames: Record<string, string> = {
  'competition-day-list': 'Liste des compétitions',
  'competition-day-data': 'Données de compétition',
  'unified-checkin-competitions': 'Compétitions — accueil',
  'unified-checkin-selection': 'Sélection d’accueil',
  'arbiter-score-competitions': 'Compétitions — arbitrage',
  'arbiter-score-slots': 'Créneaux d’arbitrage',
};

function formatDate(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Date inconnue';
  return new Intl.DateTimeFormat('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' }).format(date);
}

function formatTime(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit' }).format(date);
}

export default function OfflinePage() {
  const { user, loading: authLoading } = useAuth();
  const userId = user?.id ? String(user.id) : '';
  const [isOnline, setIsOnline] = useState(true);
  const [inventory, setInventory] = useState<OfflineCompetitionStatus | null>(null);
  const [readError, setReadError] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [refreshedAt, setRefreshedAt] = useState('');

  useEffect(() => {
    const update = () => setIsOnline(navigator.onLine);
    update();
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, []);

  const refreshInventory = useCallback(() => {
    if (authLoading) return;
    if (!userId) {
      setInventory(null);
      setReadError('');
      setRefreshing(false);
      return;
    }
    setRefreshing(true);
    try {
      setInventory(readOfflineCompetitionStatus(userId));
      setReadError('');
      setRefreshedAt(new Date().toISOString());
    } catch {
      setReadError('L’inventaire local ne peut pas être lu pour le moment.');
    } finally {
      setRefreshing(false);
    }
  }, [authLoading, userId]);

  useEffect(() => {
    refreshInventory();
  }, [refreshInventory, isOnline]);

  useEffect(() => {
    const onFocus = () => refreshInventory();
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [refreshInventory]);

  const status = inventory ?? emptyStatus;
  const actionTotal = queueKinds.reduce((sum, kind) => {
    const counts = status[kind.key];
    return sum + counts.pending + counts.syncing + counts.failed + counts.conflict;
  }, 0);
  const conflictTotal = queueKinds.reduce((sum, kind) => sum + status[kind.key].conflict, 0);

  return (
    <main className="min-h-[100dvh] bg-[#f4f6f4] text-slate-900">
      <div className="mx-auto max-w-7xl px-4 py-7 sm:px-6 sm:py-10 lg:px-8">
        <header className="mb-8 flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3" data-testid="brand-tkd365pro">
            <div className="grid h-11 w-11 place-items-center rounded-xl bg-[#102c27] text-white shadow-sm">
              <span className="text-sm font-black tracking-tight">TKD</span>
            </div>
            <div>
              <p className="text-sm font-extrabold tracking-[0.12em] text-[#173c35]">TKD365 PRO</p>
              <p className="text-xs text-slate-500">Fédération Ivoirienne de Taekwondo</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <div
              className={`inline-flex items-center gap-2 rounded-full border px-3.5 py-2 text-sm font-semibold ${isOnline ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-amber-200 bg-amber-50 text-amber-900'}`}
              role="status"
              aria-live="polite"
              data-testid="status-connection"
            >
              {isOnline ? <Wifi className="h-4 w-4" /> : <WifiOff className="h-4 w-4" />}
              {isOnline ? 'Connexion disponible' : 'Hors connexion'}
            </div>
            {userId && (
              <button
                type="button"
                onClick={refreshInventory}
                disabled={refreshing || authLoading}
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 shadow-sm transition hover:border-slate-400 hover:bg-slate-50 disabled:cursor-wait disabled:opacity-60"
                data-testid="button-refresh-inventory"
              >
                <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} aria-hidden="true" />
                Actualiser l’inventaire
              </button>
            )}
          </div>
        </header>

        <section className="relative overflow-hidden rounded-[1.75rem] bg-[#102c27] px-6 py-8 text-white shadow-[0_20px_55px_rgba(16,44,39,0.16)] sm:px-9 sm:py-10">
          <div className="absolute -right-12 -top-24 h-72 w-72 rounded-full border border-white/10" />
          <div className="absolute -right-2 -top-14 h-52 w-52 rounded-full border border-white/10" />
          <div className="relative grid gap-8 lg:grid-cols-[1fr_auto] lg:items-end">
            <div className="max-w-3xl">
              <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-semibold uppercase tracking-[0.16em] text-emerald-100">
                <ShieldCheck className="h-3.5 w-3.5" />
                Centre de préparation terrain
              </div>
              <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">Prêt pour le tatami, même sans réseau.</h1>
              <p className="mt-4 max-w-2xl text-sm leading-6 text-emerald-50/80 sm:text-base">
                Vérifiez ce qui est disponible sur cet appareil et repérez les actions qui demandent votre attention. Rien ne sera envoyé ni modifié depuis cet écran.
              </p>
            </div>
            <div className="flex items-center gap-3 rounded-2xl border border-white/15 bg-white/[0.07] px-4 py-3">
              <div className="grid h-10 w-10 place-items-center rounded-xl bg-white/10">
                {isOnline ? <Activity className="h-5 w-5 text-emerald-200" /> : <CloudOff className="h-5 w-5 text-amber-200" />}
              </div>
              <div>
                <p className="text-xs text-emerald-50/70">État de l’appareil</p>
                <p className="text-sm font-bold" data-testid="text-device-connectivity">{isOnline ? 'Réseau détecté' : 'Mode hors connexion'}</p>
              </div>
            </div>
          </div>
        </section>

        {!authLoading && !userId && (
          <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm" data-testid="notice-signed-out">
            <div className="flex gap-4">
              <div className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-slate-100 text-slate-600"><ShieldCheck className="h-5 w-5" /></div>
              <div>
                <h2 className="font-bold">Connectez-vous pour consulter votre inventaire</h2>
                <p className="mt-1 text-sm leading-6 text-slate-600">Aucune file ni copie liée à un compte n’a été inspectée. Les données locales restent associées à leur compte.</p>
              </div>
            </div>
          </section>
        )}

        {authLoading && (
          <div className="mt-6 space-y-4" aria-label="Chargement de la session">
            <div className="h-24 animate-pulse rounded-2xl bg-white" />
            <div className="h-48 animate-pulse rounded-2xl bg-white" />
          </div>
        )}

        {userId && (
          <>
            <section className="mt-6 grid gap-4 sm:grid-cols-3" aria-label="Résumé de préparation">
              <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm" data-testid="metric-cached-resources">
                <div className="flex items-start justify-between"><span className="text-sm font-medium text-slate-600">Ressources en cache</span><Database className="h-4 w-4 text-[#376d61]" /></div>
                <p className="mt-3 text-3xl font-extrabold tracking-tight text-[#173c35]">{inventory ? status.snapshots.length : '—'}</p>
                <p className="mt-1 text-xs text-slate-500">Copies locales associées à ce compte</p>
              </div>
              <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm" data-testid="metric-open-actions">
                <div className="flex items-start justify-between"><span className="text-sm font-medium text-slate-600">Actions non résolues</span><Clock3 className="h-4 w-4 text-amber-700" /></div>
                <p className="mt-3 text-3xl font-extrabold tracking-tight text-[#173c35]">{inventory ? actionTotal : '—'}</p>
                <p className="mt-1 text-xs text-slate-500">Aucune synchronisation automatique ici</p>
              </div>
              <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm" data-testid="metric-conflicts">
                <div className="flex items-start justify-between"><span className="text-sm font-medium text-slate-600">Conflits à examiner</span><AlertTriangle className="h-4 w-4 text-orange-700" /></div>
                <p className="mt-3 text-3xl font-extrabold tracking-tight text-[#173c35]">{inventory ? conflictTotal : '—'}</p>
                <p className="mt-1 text-xs text-slate-500">Un résultat serveur ne sera jamais remplacé en silence</p>
              </div>
            </section>

            <div className="mt-8 grid gap-8 lg:grid-cols-[minmax(0,1.3fr)_minmax(300px,0.7fr)]">
              <section aria-labelledby="snapshots-heading">
                <div className="mb-4 flex items-end justify-between gap-3">
                  <div>
                    <p className="text-xs font-bold uppercase tracking-[0.15em] text-[#49756b]">Préparation locale</p>
                    <h2 id="snapshots-heading" className="mt-1 text-xl font-extrabold tracking-tight">Ressources enregistrées</h2>
                  </div>
                  <span className="text-xs text-slate-500" data-testid="text-last-inventory-refresh">
                    {refreshedAt ? `Inventaire vérifié à ${formatTime(refreshedAt)}` : 'Inventaire en attente'}
                  </span>
                </div>
                <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
                  {readError ? (
                    <div className="flex gap-3 p-5 text-sm text-rose-800" role="alert" data-testid="status-inventory-error">
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />{readError}
                    </div>
                  ) : !inventory ? (
                    <div className="p-8 text-center text-sm text-slate-500" data-testid="status-inventory-loading">Lecture de l’inventaire local…</div>
                  ) : status.snapshots.length === 0 ? (
                    <div className="p-8 text-center" data-testid="status-snapshots-empty">
                      <div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-[#eff5f2] text-[#376d61]"><Database className="h-5 w-5" /></div>
                      <p className="mt-3 text-sm font-bold text-slate-800">Aucune copie de compétition enregistrée</p>
                      <p className="mt-1 text-sm text-slate-500">Les ressources apparaîtront ici lorsqu’elles auront été mises en cache depuis leur parcours habituel.</p>
                    </div>
                  ) : (
                    <ul className="divide-y divide-slate-100">
                      {status.snapshots.map((snapshot, index) => (
                        <li key={`${snapshot.scope}-${snapshot.competitionId}`} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:px-5" data-testid={`row-snapshot-${index}`}>
                          <div className="flex min-w-0 items-start gap-3">
                            <div className="mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-[#eff5f2] text-[#376d61]"><Database className="h-4 w-4" /></div>
                            <div className="min-w-0">
                              <p className="truncate text-sm font-bold text-slate-800">{scopeNames[snapshot.scope] ?? 'Ressource de compétition'}</p>
                              <p className="mt-1 text-xs text-slate-500">Compétition {snapshot.competitionId} · Enregistré le {formatDate(snapshot.savedAt)} à {formatTime(snapshot.savedAt)}</p>
                            </div>
                          </div>
                          <span className={`inline-flex w-fit items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold ${snapshot.stale ? 'border-amber-200 bg-amber-50 text-amber-900' : 'border-emerald-200 bg-emerald-50 text-emerald-800'}`} data-testid={`status-snapshot-${index}`}>
                            {snapshot.stale ? <AlertTriangle className="h-3.5 w-3.5" /> : <CheckCircle2 className="h-3.5 w-3.5" />}
                            {snapshot.stale ? 'Copie ancienne — actualité non garantie' : 'Copie récente'}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </section>

              <aside className="space-y-5">
                <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm" aria-labelledby="safety-heading">
                  <div className="flex items-center gap-2"><ShieldCheck className="h-5 w-5 text-[#376d61]" /><h2 id="safety-heading" className="font-extrabold">Règle de sécurité</h2></div>
                  <p className="mt-3 text-sm leading-6 text-slate-600" data-testid="text-local-data-safety">
                    Les scores et check-ins locaux restent enregistrés jusqu’à leur résolution explicite. Cette page ne modifie, n’adopte, ne supprime et ne synchronise aucune action.
                  </p>
                  <p className="mt-3 border-t border-slate-100 pt-3 text-xs leading-5 text-slate-500">Une copie marquée ancienne peut différer des informations serveur. Ne considérez pas un calendrier ou une inscription ancienne comme à jour.</p>
                </section>

                {inventory && (status.hasUnassignedLegacyScores || status.legacyTatamiSessions > 0 || status.warnings.length > 0 || readError) && (
                  <section className="rounded-2xl border border-amber-200 bg-amber-50/80 p-5" aria-labelledby="warnings-heading" data-testid="panel-offline-warnings">
                    <div className="flex items-center gap-2 text-amber-950"><AlertTriangle className="h-5 w-5" /><h2 id="warnings-heading" className="font-extrabold">Points de vigilance</h2></div>
                    <ul className="mt-3 space-y-3 text-sm leading-5 text-amber-950">
                      {status.hasUnassignedLegacyScores && <li data-testid="warning-legacy-scores">Une ancienne file de scores n’est pas liée à un compte. Elle ne sera pas synchronisée automatiquement.</li>}
                      {status.legacyTatamiSessions > 0 && <li data-testid="warning-legacy-tatami">Une ancienne file contient {status.legacyTatamiSessions} session(s) tatami sans compte associé. Elle est conservée et ne sera pas synchronisée automatiquement.</li>}
                      {status.warnings.map((warning, index) => <li key={`${index}-${warning}`} data-testid={`warning-storage-${index}`}>{warning}</li>)}
                      {readError && <li data-testid="warning-inventory-read">{readError}</li>}
                    </ul>
                  </section>
                )}
              </aside>
            </div>

            <section className="mt-9" aria-labelledby="actions-heading">
              <div className="mb-4">
                <p className="text-xs font-bold uppercase tracking-[0.15em] text-[#49756b]">À examiner dans les parcours prévus</p>
                <h2 id="actions-heading" className="mt-1 text-xl font-extrabold tracking-tight">Actions hors ligne non résolues</h2>
                <p className="mt-1 text-sm text-slate-600">Les liens ouvrent les parcours existants de résolution. Rien n’est traité depuis cet inventaire.</p>
              </div>
              <div className="grid gap-3 md:grid-cols-2">
                {queueKinds.map((kind) => {
                  const counts = status[kind.key];
                  const total = counts.pending + counts.syncing + counts.failed + counts.conflict;
                  return (
                    <article key={kind.key} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm" data-testid={`card-queue-${kind.key}`}>
                      <div className="flex items-start justify-between gap-4">
                        <div>
                          <h3 className="font-bold text-slate-900">{kind.title}</h3>
                          <p className="mt-1 text-xs text-slate-500">{kind.detail}</p>
                        </div>
                        <span className="rounded-lg bg-[#eff5f2] px-2.5 py-1 text-sm font-bold tabular-nums text-[#234f45]" data-testid={`count-queue-${kind.key}`}>{total}</span>
                      </div>
                      <div className="mt-4 flex flex-wrap gap-2" aria-label={`Statuts des ${kind.title.toLowerCase()}`} data-testid={`statuses-queue-${kind.key}`}>
                        {statusLabels.map(({ key, label, classes }) => (
                          <span key={key} className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold ${classes}`} data-testid={`status-${kind.key}-${key}`}>
                            {label}<span className="tabular-nums">{counts[key]}</span>
                          </span>
                        ))}
                      </div>
                      <Link href={kind.href} className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-lg text-sm font-bold text-[#22594e] transition hover:text-[#123a32] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#22594e]" data-testid={`link-resolve-${kind.key}`}>
                        Ouvrir le parcours de résolution <ArrowUpRight className="h-4 w-4" />
                      </Link>
                    </article>
                  );
                })}
              </div>
            </section>
          </>
        )}

        <footer className="mt-10 flex flex-col gap-2 border-t border-slate-200 pt-5 text-xs text-slate-500 sm:flex-row sm:items-center sm:justify-between">
          <span>Opérations de compétition en Côte d’Ivoire · {getStandardFooterText()}</span>
          <span data-testid="text-offline-inventory-disclaimer">Inventaire local uniquement — aucune synchronisation déclenchée</span>
        </footer>
      </div>
    </main>
  );
}
