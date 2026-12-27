'use client';
import { useEffect, useState } from 'react';
import { Activity, AlertTriangle, ClipboardCheck, Clock, Monitor, RefreshCw, Shield, ArrowUpRight } from 'lucide-react';
import Link from '@/lib/next-compat/link';
import { manualPssJournalKey } from '@/lib/manualPssJournal';
import { appendSupervisionHistory, buildCompetitionSupervision, inspectSupervisionJournal, type JournalReading, type SupervisionHistoryEntry } from '@/lib/competitionSupervision';
import type { CommandScope, CommandSnapshot } from '@/lib/competitionCommandCenter';
import type { LocalIntegrityState } from '@/lib/competitionReleaseIntegrity';

const frame = 'rounded-xl border border-slate-700 bg-slate-900/40 p-3';
const readingLabels = { checking: 'En attente', offline: 'Hors ligne', stale: 'À actualiser', partial: 'Partiel', fresh: 'Récent (sessions et créneaux)' };
const journalLabels = { checking: 'En attente', unavailable: 'Non vérifiable', clear: 'Aucun envoi ouvert détecté', pending: 'Envoi à vérifier', 'other-pending': 'Envoi ouvert sur le compte' };
const sessionLabels: Record<string, string> = { idle: 'Inactif', active: 'En cours', break: 'Pause', closed: 'Fermé', multiple: 'Sessions multiples' };
const observationLabels = { recent: 'Modification récente', old: 'Modification ancienne', 'old-running': 'Chronomètre à vérifier', unknown: 'Non vérifiable' };
const time = (at: number) => new Intl.DateTimeFormat('fr-CI', { timeZone: 'Africa/Abidjan', hour: '2-digit', minute: '2-digit', second: '2-digit' }).format(at);

type Props = {
  scope: CommandScope; snapshot: CommandSnapshot | null; local: LocalIntegrityState | null;
  online: boolean; realtime: boolean; refreshing: boolean; readWarning?: string; onRefresh: () => void;
};

// Mounted with an account+competition key by the guarded command center.
// This history deliberately lasts only while this view is open.
export default function CompetitionSupervisionPanel({ scope, snapshot, local, online, realtime, refreshing, readWarning, onRefresh }: Props) {
  const { ownerId, competitionId } = scope;
  const [now, setNow] = useState<number | null>(null);
  const [journal, setJournal] = useState<JournalReading | null>(null);
  const [history, setHistory] = useState<SupervisionHistoryEntry[]>([]);
  useEffect(() => {
    const selected = { ownerId, competitionId };
    const inspect = () => {
      const at = Date.now();
      setNow(at);
      try { setJournal(inspectSupervisionJournal(window.localStorage, selected, at)); }
      catch { setJournal({ scope: selected, checkedAt: at, status: 'unavailable' }); }
    };
    const onStorage = (event: StorageEvent) => {
      if (event.key === null || event.key === manualPssJournalKey(ownerId)) inspect();
    };
    inspect();
    const timer = window.setInterval(inspect, 5000);
    window.addEventListener('storage', onStorage);
    window.addEventListener('focus', inspect);
    window.addEventListener('online', inspect);
    window.addEventListener('offline', inspect);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('focus', inspect);
      window.removeEventListener('online', inspect);
      window.removeEventListener('offline', inspect);
    };
  }, [ownerId, competitionId]);

  // Compare with current wall time; a new snapshot/check can arrive between timer ticks.
  const observedNow = now === null ? NaN : Math.max(now, Date.now());
  const report = buildCompetitionSupervision({ scope, snapshot, local, journal, online, realtime, readWarning, now: observedNow });
  const observation = readingLabels[report.reading] + ' · ' + report.signals.length + ' signalement(s) technique(s) · PSS : ' + journalLabels[report.journal]
    + (report.signals.length ? ' · ' + report.signals.map(signal => signal.title).slice(0, 3).join(' ; ') + (report.signals.length > 3 ? '…' : '') : '');
  useEffect(() => {
    if (now === null) return;
    setHistory(previous => appendSupervisionHistory(previous, { kind: 'observation', label: observation, at: Date.now() }));
  }, [now, observation]);
  const recordAction = (label: string) => setHistory(previous => appendSupervisionHistory(previous, { kind: 'operator', label, at: Date.now() }));

  return <section aria-labelledby="technical-supervision-title" className="bg-slate-800 rounded-2xl border border-slate-700 p-4 space-y-4">
    <div className="flex flex-wrap justify-between items-start gap-3">
      <div>
        <h2 id="technical-supervision-title" className="font-bold flex items-center gap-2"><Activity size={18} className="text-orange-400" /> Supervision technique et reprise</h2>
        <p className="text-xs text-slate-400 mt-1">Contrôles locaux · Compétition sélectionnée · Aucun diagnostic matériel automatique</p>
      </div>
      <button type="button" disabled={refreshing || !online} onClick={() => { recordAction('Actualisation demandée'); onRefresh(); }}
        className="flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-semibold border border-slate-600 text-slate-200 disabled:opacity-50">
        <RefreshCw size={14} className={refreshing ? 'animate-spin' : ''} /> Relire le serveur
      </button>
    </div>
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
      <div className={frame}><p className="text-xs text-slate-400">Relevé serveur</p><p className={'font-semibold text-sm mt-1 ' + (report.reading === 'fresh' ? 'text-emerald-300' : 'text-amber-300')}>{readingLabels[report.reading]}</p>
        <p className="text-xs text-slate-400 mt-1">{report.snapshotAgeSeconds === null ? 'Âge inconnu' : 'Il y a ' + report.snapshotAgeSeconds + ' s'} · {report.transport === 'realtime' ? 'Canal actif' : report.transport === 'polling' ? 'Lecture périodique' : 'Navigateur hors ligne'}</p></div>
      <div className={frame}><p className="text-xs text-slate-400">Actions locales ouvertes</p><p className="text-lg font-black mt-1">{report.queueCounts ? Object.values(report.queueCounts).reduce((sum, n) => sum + n, 0) : '—'}</p>
        <p className="text-xs text-slate-400">{report.queueCounts ? report.queueCounts.pending + ' attente · ' + report.queueCounts.syncing + ' synchro · ' + report.queueCounts.failed + ' erreur · ' + report.queueCounts.conflict + ' conflit' : 'Files non vérifiables'}</p></div>
      <div className={frame}><p className="text-xs text-slate-400">Journal manuel PSS (compte)</p><p className={'font-semibold text-sm mt-1 ' + (report.journal === 'clear' ? 'text-slate-200' : 'text-amber-300')}>{journalLabels[report.journal]}</p><p className="text-xs text-slate-400 mt-1">Dernière tentative sur cet appareil</p></div>
      <div className={frame}><p className="text-xs text-slate-400">Matériel électronique</p><p className="font-semibold text-sm mt-1 text-slate-300">Non mesuré</p><p className="text-xs text-slate-400 mt-1">PSS, plastrons et capteurs : contrôle terrain</p></div>
    </div>
    <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
      <div className={frame}>
        <h3 className="font-semibold text-sm flex items-center gap-2"><Monitor size={16} /> Dernières modifications des sessions</h3>
        <p className="text-xs text-slate-400 mt-1">Seuil indicatif : état en marche non modifié depuis plus de 120 s. Ce n’est pas un signal de vie matériel.</p>
        {report.reading !== 'fresh' ? <p className="text-xs text-amber-300 mt-3">Rapprochement suspendu tant que les deux sources ne sont pas récentes et lisibles.</p>
          : !report.rows.length ? <p className="text-xs text-slate-400 mt-3">Aucune session visible.</p>
          : <ul className="mt-2 divide-y divide-slate-700 max-h-64 overflow-auto">
            {report.rows.map(row => <li key={row.number} className="py-2 flex flex-wrap justify-between items-start gap-2 text-xs">
              <span className="font-semibold">Tatami {row.number} · {sessionLabels[row.state] ?? 'Non vérifiable'}</span>
              <span className={row.observation === 'old-running' || row.observation === 'unknown' ? 'text-amber-300' : 'text-slate-300'}>
                {observationLabels[row.observation]}{row.ageSeconds !== null ? ' · ' + row.ageSeconds + ' s' : ''}</span>
            </li>)}
          </ul>}
      </div>
      <div className={frame}>
        <h3 className="font-semibold text-sm flex items-center gap-2"><AlertTriangle size={16} className="text-orange-400" /> Signalements techniques ({report.signals.length})</h3>
        <p className="text-xs text-slate-400 mt-1">Complète les alertes de planning existantes ; ne valide aucun résultat.</p>
        {!report.signals.length ? <p className="text-xs text-slate-300 mt-3">Aucun signalement dans les contrôles disponibles ; aucune garantie pour les autres appareils.</p>
          : <ul className="space-y-2 mt-3 max-h-64 overflow-auto">{report.signals.map(signal => <li key={signal.id} className={'rounded-lg border p-2 text-xs ' + (signal.severity === 'critical' ? 'border-rose-700 bg-rose-950/30' : 'border-amber-700 bg-amber-950/20')}>
            <p className={'font-semibold ' + (signal.severity === 'critical' ? 'text-rose-300' : 'text-amber-300')}>{signal.title}</p>
            <p className="text-slate-300 mt-1">{signal.detail}</p>
            <Link className="inline-block text-orange-300 font-semibold mt-1" href={signal.href}>Vérifier <ArrowUpRight size={11} className="inline" /></Link>
          </li>)}</ul>}
      </div>
      <div className={frame}>
        <h3 className="font-semibold text-sm flex items-center gap-2"><Shield size={16} /> Procédure de reprise</h3>
        <ol className="text-xs text-slate-300 list-decimal pl-5 mt-2 space-y-2">
          <li>Contacter l’arbitre et le responsable du tatami ; comparer le matériel et le dernier résultat officiel.</li>
          <li>Préserver les données dans le <Link className="text-orange-300" href="/offline">centre hors ligne</Link> et traiter les conflits dans leurs modules.</li>
          <li>Si une saisie PSS reste incertaine, vérifier le journal dans l’<Link className="text-orange-300" href="/pss-interface">interface PSS</Link> ; aucune relance automatique.</li>
          <li>Relire le serveur et faire confirmer la reprise par les responsables habilités après comparaison des données.</li>
        </ol>
        <p className="text-xs text-slate-400 mt-2">Sélectionnez la même compétition dans le module cible.</p>
        <button type="button" onClick={() => recordAction('Prise en charge déclarée par l’opérateur (sans résolution automatique)')}
          className="mt-3 flex items-center gap-2 rounded-lg border border-slate-600 px-3 py-2 text-xs text-slate-200 font-semibold"><ClipboardCheck size={15} /> Noter la prise en charge</button>
      </div>
      <div className={frame}>
        <h3 className="font-semibold text-sm flex items-center gap-2"><Clock size={16} /> Historique local de cette vue</h3>
        <p className="text-xs text-slate-400 mt-1">30 dernières observations ou interventions déclarées, heure d’Abidjan. Effacé en quittant la vue ; ni audit serveur, ni preuve de résolution.</p>
        {history.length === 0 ? <p className="text-xs text-slate-400 mt-3">En attente du premier contrôle.</p> :
          <ol className="mt-2 divide-y divide-slate-700 max-h-48 overflow-auto">{history.map((entry, index) => <li key={entry.at + ':' + index} className="py-2 text-xs text-slate-300 break-words">
            <span className="font-mono text-slate-400">{time(entry.at)}</span> · <span className="font-semibold">{entry.kind === 'operator' ? 'Opérateur' : 'Observation'}</span> · {entry.label}
          </li>)}</ol>}
      </div>
    </div>
  </section>;
}
