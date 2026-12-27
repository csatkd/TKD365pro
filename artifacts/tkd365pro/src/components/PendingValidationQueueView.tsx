'use client';

import { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowUpRight,
  BadgeCheck,
  Building2,
  CalendarClock,
  CheckCircle2,
  ChevronRight,
  CircleDollarSign,
  ClipboardList,
  FileCheck2,
  Filter,
  GraduationCap,
  Info,
  RefreshCw,
  Search,
  ShieldCheck,
  Trophy,
  UserRoundCheck,
} from 'lucide-react';

export type PendingValidationQueueItem = {
  id: string;
  source: 'registration' | 'payment' | 'grade' | 'club_event' | 'competition_workflow';
  title: string;
  scope: string;
  status: string;
  reason: string;
  checks: string[];
  createdAt: string | null;
  href: string;
  priority: 'urgent' | 'high' | 'normal';
};

type PendingValidationQueueViewProps = {
  items: PendingValidationQueueItem[];
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  onRefresh: () => void;
  roleLabel: string;
};

const SOURCE_LABELS: Record<PendingValidationQueueItem['source'], string> = {
  registration: 'Inscription',
  payment: 'Paiement',
  grade: 'Grade',
  club_event: 'Événement de club',
  competition_workflow: 'Résultats compétition',
};

const SOURCE_ICONS = {
  registration: UserRoundCheck,
  payment: CircleDollarSign,
  grade: GraduationCap,
  club_event: Building2,
  competition_workflow: Trophy,
};

const PRIORITY_STYLES: Record<PendingValidationQueueItem['priority'], string> = {
  urgent: 'border-rose-200 bg-rose-50 text-rose-800',
  high: 'border-amber-200 bg-amber-50 text-amber-800',
  normal: 'border-stone-200 bg-stone-50 text-stone-600',
};

const PRIORITY_LABELS: Record<PendingValidationQueueItem['priority'], string> = {
  urgent: 'Urgent',
  high: 'Prioritaire',
  normal: 'Standard',
};

function formatDate(value: string | null): string {
  if (!value) return 'Date non renseignée';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Date non renseignée';
  return new Intl.DateTimeFormat('fr-FR', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

function formatAge(value: string | null): string {
  if (!value) return 'Ancienneté indisponible';
  const timestamp = new Date(value).getTime();
  if (Number.isNaN(timestamp)) return 'Ancienneté indisponible';
  const elapsed = Math.max(0, Date.now() - timestamp);
  const days = Math.floor(elapsed / 86_400_000);
  if (days === 0) {
    const hours = Math.floor(elapsed / 3_600_000);
    return hours < 1 ? 'Reçu il y a moins d’une heure' : `Reçu il y a ${hours} h`;
  }
  if (days === 1) return 'Reçu hier';
  if (days < 30) return `Reçu il y a ${days} jours`;
  const months = Math.floor(days / 30);
  if (months < 12) return `Reçu il y a ${months} mois`;
  const years = Math.floor(months / 12);
  return `Reçu il y a ${years} an${years > 1 ? 's' : ''}`;
}

function QueueSkeleton() {
  return (
    <div className="space-y-3" aria-label="Chargement des dossiers" data-testid="queue-loading">
      {[0, 1, 2].map((row) => (
        <div key={row} className="animate-pulse rounded-xl border border-stone-200 bg-white p-5">
          <div className="mb-4 flex items-center justify-between gap-4">
            <div className="h-3 w-24 rounded bg-stone-200" />
            <div className="h-6 w-20 rounded-full bg-stone-100" />
          </div>
          <div className="h-5 w-2/3 rounded bg-stone-200" />
          <div className="mt-3 h-3 w-1/3 rounded bg-stone-100" />
          <div className="mt-5 h-14 rounded-lg bg-stone-100" />
        </div>
      ))}
    </div>
  );
}

export default function PendingValidationQueueView({
  items,
  loading,
  error,
  onRetry,
  onRefresh,
  roleLabel,
}: PendingValidationQueueViewProps) {
  const [search, setSearch] = useState('');
  const [sourceFilter, setSourceFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');

  const statuses = useMemo(
    () => [...new Set(items.map((item) => item.status).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'fr')),
    [items],
  );

  const filteredItems = useMemo(() => {
    const query = search.trim().toLocaleLowerCase('fr');
    return items.filter((item) => {
      if (sourceFilter !== 'all' && item.source !== sourceFilter) return false;
      if (statusFilter !== 'all' && item.status !== statusFilter) return false;
      if (!query) return true;
      return [item.title, item.scope, item.status, item.reason, SOURCE_LABELS[item.source], item.id]
        .join(' ')
        .toLocaleLowerCase('fr')
        .includes(query);
    });
  }, [items, search, sourceFilter, statusFilter]);

  const hasActiveFilters = Boolean(search.trim()) || sourceFilter !== 'all' || statusFilter !== 'all';
  const clearFilters = () => {
    setSearch('');
    setSourceFilter('all');
    setStatusFilter('all');
  };

  return (
    <section className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 lg:px-8" data-testid="pending-validation-queue">
      <header className="mb-6 overflow-hidden rounded-2xl border border-[#d9e0dc] bg-[#f8faf7]">
        <div className="grid gap-6 p-5 sm:p-7 lg:grid-cols-[1fr_auto] lg:items-end">
          <div>
            <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-[#d8e4de] bg-white px-3 py-1.5 text-xs font-semibold tracking-wide text-[#45685b]">
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              FILE DE VALIDATION
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-[#20362f] sm:text-3xl" data-testid="queue-heading">
              Travaux en attente
            </h1>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-[#65766f]">
              Vue de suivi pour <span className="font-semibold text-[#3a554b]">{roleLabel}</span>. Retrouvez les dossiers à examiner dans votre périmètre.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 lg:justify-end">
            <div className="rounded-xl border border-[#dce4df] bg-white px-4 py-2.5" data-testid="queue-total">
              <p className="text-[11px] font-semibold uppercase tracking-[0.13em] text-[#75847e]">Dossiers visibles</p>
              <p className="mt-0.5 font-mono text-2xl font-semibold tabular-nums text-[#20362f]">{items.length}</p>
            </div>
            <button
              type="button"
              onClick={onRefresh}
              disabled={loading}
              className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-[#d4dfd9] bg-white px-4 text-sm font-semibold text-[#3e5d50] transition-colors hover:bg-[#f1f6f2] disabled:cursor-not-allowed disabled:opacity-60"
              data-testid="button-refresh-queue"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
              Actualiser
            </button>
          </div>
        </div>
        <div className="flex items-start gap-3 border-t border-[#dfe7e2] bg-[#f1f6f2] px-5 py-3.5 sm:px-7" data-testid="notice-human-review">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#557b6a]" aria-hidden="true" />
          <p className="text-xs leading-5 text-[#526b60]">
            <span className="font-semibold">Vue en lecture seule.</span> Les contrôles affichés sont indicatifs et déterministes ; toute décision sensible exige une revue humaine dans l’écran métier.
          </p>
        </div>
      </header>

      <div className="mb-5 rounded-2xl border border-[#e2e5df] bg-white p-4 shadow-[0_2px_8px_rgba(35,54,45,0.035)] sm:p-5">
        <div className="mb-3 flex items-center gap-2 text-xs font-bold uppercase tracking-[0.12em] text-[#78847d]">
          <Filter className="h-4 w-4" aria-hidden="true" />
          Affiner la liste
        </div>
        <div className="grid gap-3 md:grid-cols-[minmax(220px,1fr)_220px_220px_auto]">
          <label className="relative block">
            <span className="sr-only">Rechercher dans les dossiers</span>
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#89958e]" aria-hidden="true" />
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Rechercher un dossier, un motif…"
              className="min-h-11 w-full rounded-lg border border-[#dfe4df] bg-[#fcfdfb] pl-9 pr-3 text-sm text-[#293a33] outline-none transition focus:border-[#789888] focus:ring-2 focus:ring-[#789888]/20"
              data-testid="input-queue-search"
            />
          </label>
          <label>
            <span className="sr-only">Filtrer par source</span>
            <select
              value={sourceFilter}
              onChange={(event) => setSourceFilter(event.target.value)}
              className="min-h-11 w-full rounded-lg border border-[#dfe4df] bg-[#fcfdfb] px-3 text-sm text-[#34463e] outline-none focus:border-[#789888] focus:ring-2 focus:ring-[#789888]/20"
              data-testid="select-source-filter"
            >
              <option value="all">Toutes les sources</option>
              {Object.entries(SOURCE_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
          <label>
            <span className="sr-only">Filtrer par statut</span>
            <select
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value)}
              className="min-h-11 w-full rounded-lg border border-[#dfe4df] bg-[#fcfdfb] px-3 text-sm text-[#34463e] outline-none focus:border-[#789888] focus:ring-2 focus:ring-[#789888]/20"
              data-testid="select-status-filter"
            >
              <option value="all">Tous les statuts</option>
              {statuses.map((status) => <option key={status} value={status}>{status}</option>)}
            </select>
          </label>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={clearFilters}
              className="min-h-11 rounded-lg px-3 text-sm font-semibold text-[#537363] transition hover:bg-[#f2f6f3]"
              data-testid="button-clear-filters"
            >
              Effacer les filtres
            </button>
          )}
        </div>
        <div className="mt-3 flex items-center justify-between gap-3 border-t border-[#edf0ec] pt-3 text-xs text-[#77837c]">
          <span data-testid="queue-result-count">
            {filteredItems.length} résultat{filteredItems.length > 1 ? 's' : ''} sur {items.length}
          </span>
          <span className="hidden sm:inline" data-testid="queue-priority-rules">Urgent dès 7 jours · prioritaire dès 3 jours · standard avant 3 jours</span>
        </div>
      </div>

      {error && items.length > 0 && (
        <div className="mb-4 flex flex-col gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-amber-900 sm:flex-row sm:items-center sm:justify-between" role="status" data-testid="queue-partial-error">
          <div className="flex items-start gap-2.5">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <div>
              <p className="text-sm font-semibold">Chargement partiel</p>
              <p className="mt-0.5 text-xs leading-5">{error} Les dossiers déjà reçus restent consultables.</p>
            </div>
          </div>
          <button type="button" onClick={onRetry} className="min-h-10 shrink-0 rounded-lg border border-amber-300 bg-white px-3 text-sm font-semibold text-amber-900 hover:bg-amber-100" data-testid="button-retry-partial">
            Réessayer
          </button>
        </div>
      )}

      {loading ? (
        <QueueSkeleton />
      ) : error && items.length === 0 ? (
        <div className="rounded-2xl border border-rose-200 bg-[#fffafa] px-6 py-12 text-center" role="alert" data-testid="queue-error">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-50 text-rose-700">
            <AlertCircle className="h-6 w-6" aria-hidden="true" />
          </div>
          <h2 className="text-base font-bold text-[#3d302f]">La file n’a pas pu être chargée</h2>
          <p className="mx-auto mt-2 max-w-lg text-sm leading-6 text-[#786a68]">{error}</p>
          <button type="button" onClick={onRetry} className="mt-5 inline-flex min-h-11 items-center gap-2 rounded-lg bg-[#315c4a] px-4 text-sm font-semibold text-white transition hover:bg-[#254b3b]" data-testid="button-retry-queue">
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            Réessayer le chargement
          </button>
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-2xl border border-[#dfe5df] bg-white px-6 py-14 text-center" data-testid="queue-empty">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-[#eef5f0] text-[#557b67]">
            <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
          </div>
          <h2 className="text-base font-bold text-[#2b4036]">Aucun dossier en attente</h2>
          <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-[#748078]">La file de votre périmètre est vide pour le moment. Actualisez pour vérifier les dernières demandes.</p>
          <button type="button" onClick={onRefresh} className="mt-5 inline-flex min-h-11 items-center gap-2 rounded-lg border border-[#d3dfd7] bg-white px-4 text-sm font-semibold text-[#456653] hover:bg-[#f2f7f3]" data-testid="button-refresh-empty">
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            Actualiser la file
          </button>
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#d6dfd8] bg-[#fbfcfa] px-6 py-12 text-center" data-testid="queue-filtered-empty">
          <Search className="mx-auto mb-3 h-7 w-7 text-[#809187]" aria-hidden="true" />
          <h2 className="text-base font-bold text-[#344a3e]">Aucun résultat pour ces filtres</h2>
          <p className="mt-1 text-sm text-[#76837b]">Essayez une autre recherche ou réinitialisez les filtres.</p>
          <button type="button" onClick={clearFilters} className="mt-4 min-h-10 rounded-lg px-4 text-sm font-semibold text-[#47705a] hover:bg-[#edf4ef]" data-testid="button-reset-empty-filters">
            Réinitialiser les filtres
          </button>
        </div>
      ) : (
        <div className="space-y-3" data-testid="queue-list">
          {filteredItems.map((item) => {
            const SourceIcon = SOURCE_ICONS[item.source];
            return (
              <article key={item.id} className="overflow-hidden rounded-xl border border-[#dfe5df] bg-white shadow-[0_2px_8px_rgba(35,54,45,0.035)] transition-shadow hover:shadow-[0_5px_16px_rgba(35,54,45,0.075)]" data-testid={`queue-item-${item.id}`}>
                <div className="grid gap-4 p-4 sm:p-5 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-start">
                  <div className="min-w-0">
                    <div className="mb-3 flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1.5 rounded-md border border-[#dce6df] bg-[#f4f8f5] px-2 py-1 text-[11px] font-semibold uppercase tracking-wide text-[#4e6d5a]" data-testid={`source-${item.id}`}>
                        <SourceIcon className="h-3.5 w-3.5" aria-hidden="true" />
                        {SOURCE_LABELS[item.source]}
                      </span>
                      <span className={`rounded-md border px-2 py-1 text-[11px] font-semibold ${PRIORITY_STYLES[item.priority]}`} data-testid={`priority-${item.id}`}>
                        {PRIORITY_LABELS[item.priority]}
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-md border border-[#e3e6e2] bg-[#fafbf9] px-2 py-1 text-[11px] font-medium text-[#5e6d64]" data-testid={`status-${item.id}`}>
                        <BadgeCheck className="h-3.5 w-3.5" aria-hidden="true" />
                        {item.status}
                      </span>
                    </div>
                    <h2 className="truncate text-base font-bold leading-6 text-[#293d33] sm:text-lg" data-testid={`title-${item.id}`}>{item.title}</h2>
                    <p className="mt-1 flex items-center gap-1.5 text-sm text-[#66766d]" data-testid={`scope-${item.id}`}>
                      <Building2 className="h-3.5 w-3.5 shrink-0 text-[#829187]" aria-hidden="true" />
                      <span className="truncate">{item.scope}</span>
                    </p>
                    <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#7a867f]" data-testid={`age-${item.id}`}>
                      <span className="inline-flex items-center gap-1.5">
                        <CalendarClock className="h-3.5 w-3.5" aria-hidden="true" />
                        <time dateTime={item.createdAt ?? undefined}>{formatDate(item.createdAt)}</time>
                      </span>
                      <span className="font-medium text-[#617268]">{formatAge(item.createdAt)}</span>
                    </div>
                    <div className="mt-4 rounded-lg border-l-2 border-[#bdcfc2] bg-[#f7f9f6] px-3.5 py-3" data-testid={`reason-${item.id}`}>
                      <p className="mb-1 text-[10px] font-bold uppercase tracking-[0.12em] text-[#738078]">Motif de mise en attente</p>
                      <p className="text-sm leading-5 text-[#43554a]">{item.reason}</p>
                    </div>
                    <div className="mt-3" data-testid={`checks-${item.id}`}>
                      <p className="mb-2 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.1em] text-[#718078]">
                        <FileCheck2 className="h-3.5 w-3.5" aria-hidden="true" />
                        Contrôles à examiner
                      </p>
                      {item.checks.length > 0 ? (
                        <ul className="flex flex-wrap gap-2">
                          {item.checks.map((check, index) => (
                            <li key={`${item.id}-${index}`} className="inline-flex items-start gap-1.5 rounded-md border border-[#e4e9e4] bg-white px-2.5 py-1.5 text-xs leading-4 text-[#55665b]" data-testid={`check-${item.id}-${index}`}>
                              <ClipboardList className="mt-0.5 h-3 w-3 shrink-0 text-[#7b9483]" aria-hidden="true" />
                              {check}
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className="text-xs text-[#89938d]" data-testid={`checks-none-${item.id}`}>Aucun contrôle complémentaire indiqué.</p>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-3 border-t border-[#edf0ec] pt-3 lg:w-48 lg:flex-col lg:items-end lg:border-0 lg:pt-0">
                    <span className="font-mono text-[11px] text-[#929b95]" data-testid={`item-id-${item.id}`}>Réf. {item.id}</span>
                    <a
                      href={item.href}
                      className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-[#315c4a] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#254b3b] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#315c4a]"
                      data-testid={`link-open-${item.id}`}
                    >
                      Ouvrir le dossier
                      <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                    </a>
                  </div>
                </div>
                <div className="flex items-center gap-2 border-t border-[#edf0ec] bg-[#fbfcfa] px-4 py-2 text-[11px] text-[#7c8880] sm:px-5" data-testid={`review-reminder-${item.id}`}>
                  <Info className="h-3.5 w-3.5 shrink-0 text-[#799183]" aria-hidden="true" />
                  L’accès ouvre l’écran métier ; aucune décision n’est prise depuis cette file.
                  <ChevronRight className="ml-auto h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
