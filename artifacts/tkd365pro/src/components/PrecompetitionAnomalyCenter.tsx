'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from '@/lib/next-compat/link';
import { AlertTriangle, ArrowUpRight, Bookmark, CheckCircle2, Clock3, Filter, ShieldAlert } from 'lucide-react';
import {
  activeAnomalies, anomalyBookKey, CHECK_CATALOG, emptyAnomalyBook, filterAnomalies,
  persistFollowed, readAnomalyBook, reconcileAnomalyBook, recordAnomalyObservation,
  sameValidationScope, type AnomalyBook, type AnomalyFilter, type AnomalySort,
  type PrecompetitionCheckId, type ValidationObservation,
} from '@/lib/precompetitionAnomalies';

const LABELS = {
  blocking: { label: 'Bloquante', className: 'border-rose-200 bg-rose-50 text-rose-800' },
  warning: { label: 'À surveiller', className: 'border-amber-200 bg-amber-50 text-amber-800' },
  unavailable: { label: 'Lecture indisponible', className: 'border-violet-200 bg-violet-50 text-violet-800' },
  cleared: { label: 'Levé par vérification', className: 'border-emerald-200 bg-emerald-50 text-emerald-800' },
};

function formatDate(value: string) {
  return new Intl.DateTimeFormat('fr-FR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Africa/Abidjan' }).format(new Date(value));
}

/** Mounted with an account+competition key. Never writes an official status. */
export default function PrecompetitionAnomalyCenter({
  ownerId, competitionId, competitionName, observation, validating, onRecheck,
}: {
  ownerId: string;
  competitionId: string;
  competitionName: string;
  observation: ValidationObservation | null;
  validating: boolean;
  onRecheck: () => void;
}) {
  const scope = useMemo(() => ({ ownerId, competitionId }), [ownerId, competitionId]);
  const [book, setBook] = useState<AnomalyBook | null>(null);
  const [storageError, setStorageError] = useState('');
  const [filter, setFilter] = useState<AnomalyFilter>('all');
  const [sort, setSort] = useState<AnomalySort>('priority');

  useEffect(() => {
    function refresh() {
      try { setBook(readAnomalyBook(scope)); setStorageError(''); }
      catch (error) {
        setStorageError(error instanceof Error ? error.message : 'Suivi personnel indisponible.');
      }
    }
    refresh();
    function onStorage(event: StorageEvent) {
      if (event.key === null || event.key === anomalyBookKey(scope)) refresh();
    }
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [scope]);

  useEffect(() => {
    if (!observation || !sameValidationScope(observation, scope)) return;
    try {
      setBook(recordAnomalyObservation(observation));
      setStorageError('');
    } catch (error) {
      // Current verification remains informative even when its personal log
      // cannot be stored. Preserve the original local value.
      setBook(reconcileAnomalyBook(emptyAnomalyBook(scope), observation));
      setStorageError(error instanceof Error ? error.message : 'Suivi personnel indisponible.');
    }
  }, [observation, scope]);

  const currentBook = sameValidationScope(book, scope) ? book : null;
  const readyBook = currentBook ?? emptyAnomalyBook(scope);
  const active = activeAnomalies(readyBook);
  const mine = active.filter(record => record.followed).length;
  const blocked = active.filter(record => record.state === 'blocking').length;
  const unavailable = active.filter(record => record.state === 'unavailable').length;
  const warnings = active.filter(record => record.state === 'warning').length;
  const visible = filterAnomalies(readyBook, filter, sort);
  const live = Boolean(!validating && observation && sameValidationScope(observation, scope) && readyBook.checkedAt === observation.checkedAt);

  const toggleFollow = (id: PrecompetitionCheckId, followed: boolean) => {
    try {
      setBook(persistFollowed(scope, id, followed));
      setStorageError('');
    } catch (error) {
      setStorageError(error instanceof Error ? error.message : 'Suivi personnel indisponible.');
    }
  };

  return (
    <section className="mb-6 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-sm" aria-labelledby="precomp-anomalies-title" data-testid="precompetition-anomaly-center">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <div className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-indigo-50 text-indigo-700">
            <ShieldAlert className="h-5 w-5" />
          </div>
          <div>
            <h2 id="precomp-anomalies-title" className="text-lg font-bold text-slate-900">Centre des anomalies</h2>
            <p className="text-xs text-slate-500">{competitionName}</p>
          </div>
        </div>
        <button type="button" onClick={onRecheck} disabled={validating}
          className="min-h-10 rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 disabled:opacity-50">
          {validating ? 'Vérification…' : 'Revérifier les contrôles'}
        </button>
      </div>

      {storageError && <p className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900" role="alert">
        {storageError} Le suivi personnel ne peut pas être modifié tant que le stockage n’est pas accessible.
      </p>}
      <div className="mt-3 flex flex-wrap items-start gap-2 text-xs text-slate-600" role="status">
        <Clock3 className="h-4 w-4 shrink-0 text-slate-400" />
        {validating ? 'Nouvelle vérification en cours. Les observations précédentes restent indicatives.'
          : readyBook.checkedAt ? `${live ? 'Contrôles effectués' : 'Dernière observation locale (à revérifier)'} le ${formatDate(readyBook.checkedAt)}`
          : storageError ? 'Historique local indisponible — lancer une vérification pour consulter les contrôles.'
          : 'Lancez une validation pour détecter les anomalies de cette compétition.'}
      </div>

      {readyBook.checkedAt && (
        <>
          <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {[
              { name: 'Bloquantes', value: blocked, color: 'text-rose-700' },
              { name: 'À surveiller', value: warnings, color: 'text-amber-700' },
              { name: 'Lecture impossible', value: unavailable, color: 'text-violet-700' },
              { name: 'Suivies par moi', value: mine, color: 'text-indigo-700' },
            ].map(item => (
              <div key={item.name} className="rounded-xl border border-slate-100 bg-slate-50 p-3">
                <p className={`text-xl font-bold tabular-nums ${item.color}`}>{item.value}</p>
                <p className="text-xs font-medium text-slate-600">{item.name}</p>
              </div>
            ))}
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-2">
            <button type="button" aria-pressed={filter === 'all'} onClick={() => setFilter('all')}
              className={`min-h-10 rounded-xl border px-3 py-2 text-xs font-semibold ${filter === 'all' ? 'border-indigo-200 bg-indigo-50 text-indigo-700' : 'border-slate-200 text-slate-700 hover:bg-slate-50'}`}>
              Toutes ({active.length})
            </button>
            <button type="button" aria-pressed={filter === 'mine'} onClick={() => setFilter('mine')}
              className={`min-h-10 rounded-xl border px-3 py-2 text-xs font-semibold ${filter === 'mine' ? 'border-indigo-200 bg-indigo-50 text-indigo-700' : 'border-slate-200 text-slate-700 hover:bg-slate-50'}`}>
              Mes anomalies en cours ({mine})
            </button>
            <label className="flex min-h-10 items-center gap-1.5 text-xs text-slate-600">
              <Filter className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="sr-only">Filtrer par gravité</span>
              <select value={['blocking', 'warning', 'unavailable'].includes(filter) ? filter : ''} onChange={event => setFilter((event.target.value || 'all') as AnomalyFilter)}
                className="min-h-10 rounded-xl border border-slate-200 bg-white px-2 text-xs">
                <option value="">Toutes les gravités</option>
                <option value="blocking">Bloquantes</option>
                <option value="unavailable">Lecture impossible</option>
                <option value="warning">À surveiller</option>
              </select>
            </label>
            <label className="flex min-h-10 items-center gap-2 text-xs text-slate-600">
              Tri
              <select value={sort} onChange={event => setSort(event.target.value as AnomalySort)}
                className="min-h-10 max-w-full rounded-xl border border-slate-200 bg-white px-2">
                <option value="priority">Priorité</option>
                <option value="oldest-change">Plus ancienne mise à jour</option>
                <option value="oldest-open">Plus ancienne détection</option>
              </select>
            </label>
          </div>

          {visible.length === 0 && (
            <div className="mt-3 flex items-start gap-2 rounded-xl border border-slate-100 bg-slate-50 p-4 text-xs text-slate-600">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-slate-400" />
              {active.length === 0 ? (live ? 'Aucune anomalie parmi les six contrôles effectués.' : 'Aucune anomalie à la dernière observation locale; revérifiez avant le démarrage.') : 'Aucune anomalie ne correspond à ce filtre.'}
            </div>
          )}

          <ul className="mt-3 space-y-2">
            {visible.map(record => {
              const meta = CHECK_CATALOG[record.id];
              const badge = LABELS[record.state];
              const detail = live ? observation?.checks.find(check => check.id === record.id)?.detail : null;
              return (
                <li key={record.id} className="rounded-xl border border-slate-200 p-3 sm:p-4" data-testid={`precomp-anomaly-${record.id}`}>
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-slate-800">{meta.title}</p>
                      <p className={`mt-1 inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-semibold ${badge.className}`}>
                        <AlertTriangle className="h-3 w-3" />{badge.label}
                      </p>
                    </div>
                    <button type="button" aria-pressed={record.followed} disabled={Boolean(storageError)}
                      onClick={() => toggleFollow(record.id, !record.followed)}
                      className={`inline-flex min-h-10 items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold disabled:opacity-50 ${record.followed ? 'border-indigo-200 bg-indigo-50 text-indigo-700' : 'border-slate-200 text-slate-700 hover:bg-slate-50'}`}>
                      <Bookmark className={`h-3.5 w-3.5 ${record.followed ? 'fill-current' : ''}`} />{record.followed ? 'Suivie' : 'Suivre'}
                    </button>
                  </div>
                  {detail && <p className="mt-2 break-words text-xs text-slate-700">{detail}</p>}
                  <p className="mt-2 text-xs leading-relaxed text-slate-600">{record.state === 'unavailable' ? 'Rétablir la lecture des données puis relancer la vérification. ' : ''}{meta.action}</p>
                  <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500">
                    <span>Détectée ici le {formatDate(record.openedAt)}</span>
                    <span>Dernière évolution du statut : {formatDate(record.lastChangedAt)}</span>
                  </div>
                  <Link href={meta.href} className="mt-3 inline-flex min-h-10 items-center gap-1.5 text-xs font-bold text-indigo-700 hover:underline">
                    Ouvrir le module de correction <ArrowUpRight className="h-3.5 w-3.5" />
                  </Link>
                </li>
              );
            })}
          </ul>
        </>
      )}

      <p className="mt-4 border-t border-slate-100 pt-3 text-xs leading-5 text-slate-500">
        Le suivi est personnel à ce compte et à cet appareil. Sélectionnez la même compétition dans les modules de correction, selon vos droits. Seule une nouvelle vérification positive lève une anomalie ; ce centre ne valide ni ne modifie la compétition.
      </p>
    </section>
  );
}
