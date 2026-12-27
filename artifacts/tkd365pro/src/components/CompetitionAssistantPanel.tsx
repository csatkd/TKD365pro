'use client';
import { useEffect, useMemo, useState } from 'react';
import { Activity, ArrowUpRight, AlertTriangle, Clock, Copy, Gauge, Search, ChevronDown } from 'lucide-react';
import Link from '@/lib/next-compat/link';
import type { CommandSnapshot } from '@/lib/competitionCommandCenter';
import { inspectCompetitionLocalQueues } from '@/lib/offlineQueueIntegrity';
import {
  assistantBrief, assistantDateTime, assistantSnapshotFresh, buildCompetitionAssistant, compareAssistantScenarios,
  BUFFER_OPTIONS, type BufferMinutes,
} from '@/lib/competitionAssistant';

const field = 'bg-slate-900 border border-slate-600 text-white text-sm rounded-xl px-3 py-2 focus:outline-none focus:ring-2 focus:ring-orange-400';
const valueStyle = 'text-2xl font-black tabular-nums text-white';
const normalize = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

export default function CompetitionAssistantPanel({
  snapshot, competitionName, online, refreshing, integrityBlockedReason,
}: { snapshot: CommandSnapshot | null; competitionName: string; online: boolean; refreshing: boolean; integrityBlockedReason?: string }) {
  const [buffer, setBuffer] = useState<BufferMinutes>(2);
  const [now, setNow] = useState(() => Date.now());
  const [expanded, setExpanded] = useState(true);
  const [query, setQuery] = useState('');
  const [tatami, setTatami] = useState('all');
  const [limit, setLimit] = useState(12);
  const [briefKind, setBriefKind] = useState<'report' | 'coordination'>('report');
  const [copyStatus, setCopyStatus] = useState('');
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 5000);
    return () => window.clearInterval(timer);
  }, []);
  useEffect(() => { setNow(Date.now()); }, [snapshot?.observedAt, online]);
  const model = useMemo(() => snapshot ? buildCompetitionAssistant(snapshot, buffer) : null, [snapshot, buffer]);
  const scenarios = useMemo(() => snapshot ? compareAssistantScenarios(snapshot) : null, [snapshot]);
  const fresh = snapshot ? assistantSnapshotFresh(snapshot.observedAt, now, online) : false;
  const usable = fresh && model !== null && model.status !== 'unavailable';
  useEffect(() => {
    if (tatami !== 'all' && model && !model.tatamis.some(row => String(row.tatamiNumber) === tatami)) {
      setTatami('all');
      setLimit(12);
    }
  }, [model, tatami]);
  const candidates = useMemo(() => model?.forecasts.filter(row =>
    (tatami === 'all' || String(row.tatamiNumber) === tatami) &&
    (!normalize(query) || normalize(row.redAthlete + ' ' + row.blueAthlete + ' ' + row.category).includes(normalize(query)))) ?? [],
  [model, query, tatami]);
  const brief = usable ? assistantBrief(model, competitionName, briefKind) : '';
  useEffect(() => { setCopyStatus(''); }, [brief]);

  async function copyBrief() {
    // Revalidate the age at the click, independently from the display timer.
    if (!snapshot || !brief || refreshing || !assistantSnapshotFresh(snapshot.observedAt, Date.now(), online && navigator.onLine)) {
      setCopyStatus('Relevé à actualiser avant de copier.');
      return;
    }
    // Re-read current-account storage on the actual copy gesture; do not
    // transmit even a locally generated brief when unresolved actions appear.
    if (inspectCompetitionLocalQueues(snapshot.ownerId, snapshot.competitionId).status !== 'clear') {
      setCopyStatus('Actions locales non résolues ou illisibles. Vérifiez le centre hors ligne avant de copier.');
      return;
    }
    try {
      await navigator.clipboard.writeText(brief);
      setCopyStatus('Texte copié. Relisez et validez avant transmission.');
    } catch {
      setCopyStatus('Copie automatique indisponible. Sélectionnez le texte pour le copier manuellement.');
    }
  }

  const pending = model?.progress?.total.pending ?? 0;
  const projected = model?.forecasts.length ?? 0;
  const shiftMinutes = model?.projectedFinish != null && model.baselineFinish != null
    ? Math.ceil((model.projectedFinish - model.baselineFinish) / 60000) : null;

  return <section className="bg-slate-800 border border-orange-500/40 rounded-2xl p-4 sm:p-5 space-y-4" aria-labelledby="smart-assistant-heading">
    <header className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-orange-500 to-rose-600 flex items-center justify-center shrink-0"><Gauge size={20} /></div>
        <div><h2 id="smart-assistant-heading" className="text-lg font-black">Assistant intelligent de compétition</h2>
          <p className="text-xs text-slate-300">Projection du planning · aide à la décision · aucune action automatique</p>
        </div>
      </div>
      <div className="flex gap-2 flex-wrap items-center">
        <span className="text-xs text-slate-300">Intervalle simulé</span>
        <select aria-label="Intervalle entre les créneaux" value={buffer} className={field}
          onChange={e => { const v = Number(e.target.value) as BufferMinutes; if (BUFFER_OPTIONS.includes(v)) setBuffer(v); }}>
          {BUFFER_OPTIONS.map(n => <option key={n} value={n}>{n} min</option>)}
        </select>
        <button type="button" aria-expanded={expanded} aria-controls="smart-assistant-details" onClick={() => setExpanded(v => !v)}
          className={field + ' inline-flex items-center gap-2'}>{expanded ? 'Réduire' : 'Afficher les détails'} <ChevronDown size={14} className={expanded ? 'rotate-180' : ''} /></button>
      </div>
    </header>

    {!usable ? <div role="status" className="rounded-xl bg-slate-900/70 border border-slate-700 p-4 text-sm text-slate-300">
      {!snapshot ? (integrityBlockedReason || 'En attente d’un relevé serveur.') : !fresh ? 'Relevé trop ancien ou connexion interrompue. Actualisez avant de consulter ou communiquer des projections.' : 'Créneaux non vérifiables : projection indisponible.'}
    </div> : <>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-xl bg-slate-900/60 border border-slate-700 p-3"><p className="text-xs text-slate-300">Passages estimés</p><div className={valueStyle}>{projected}<span className="text-sm font-semibold text-slate-400"> / {pending}</span></div></div>
        <div className="rounded-xl bg-slate-900/60 border border-slate-700 p-3"><p className="text-xs text-slate-300">Fin projetée des créneaux restants</p><div className="text-lg font-black tabular-nums">{assistantDateTime(model.projectedFinish)}</div><p className="text-xs text-slate-400">{model.status === 'partial' ? 'Projection globale bloquée' : model.status === 'no_remaining' ? 'Aucun créneau ouvert visible' : 'Heure indicative (Abidjan)'}</p></div>
        <div className="rounded-xl bg-slate-900/60 border border-slate-700 p-3"><p className="text-xs text-slate-300">Effet de l’intervalle</p><div className={valueStyle}>{shiftMinutes === null ? '—' : '+' + shiftMinutes + ' min'}</div><p className="text-xs text-slate-400">Face au scénario sans intervalle</p></div>
        <div className="rounded-xl bg-slate-900/60 border border-slate-700 p-3"><p className="text-xs text-slate-300">Tatamis à vérifier</p><div className={valueStyle + (model.blockedTatamis ? ' text-amber-300' : '')}>{model.blockedTatamis}</div><p className="text-xs text-slate-400">{model.overlaps} recouvrement(s) de créneaux</p></div>
      </div>
      {model.reasons.length > 0 && <div role="status" className="bg-amber-950/30 border border-amber-700 rounded-xl p-3 text-sm text-amber-200">
        <p className="font-bold flex items-center gap-2"><AlertTriangle size={16} /> Projection partielle : ne pas communiquer comme planning officiel.</p>
        <ul className="list-disc pl-5 mt-2 text-xs space-y-1">{model.reasons.map(reason => <li key={reason}>{reason}</li>)}</ul>
      </div>}
      {expanded && <div id="smart-assistant-details" className="space-y-4">
        {scenarios && model.status === 'forecast' && <section className="rounded-xl bg-slate-900/60 border border-slate-700 p-4" aria-label="Comparaison des scénarios">
          <h3 className="font-bold flex items-center gap-2"><Gauge size={16} className="text-orange-300" /> Comparer les intervalles de planning</h3>
          <p className="text-xs text-slate-400 mt-1">Même relevé, mêmes créneaux, quatre hypothèses. Choisir l’intervalle simulé en haut ; aucune modification du planning.</p>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 mt-3">
            {scenarios.map(scenario => <article key={scenario.buffer} className={'rounded-lg border p-3 min-w-0 ' + (scenario.buffer === buffer ? 'border-orange-500 bg-orange-950/20' : 'border-slate-700 bg-slate-800/60')}>
              <p className="text-xs font-semibold text-slate-300">{scenario.buffer} min{scenario.buffer === buffer ? ' · Sélectionné' : ''}</p>
              <p className="text-sm sm:text-base font-bold tabular-nums mt-1">{assistantDateTime(scenario.projectedFinish)}</p>
              <p className="text-xs text-slate-400 mt-1">+{scenario.shiftMinutes} min vs 0 min</p>
              <p className="text-xs text-slate-300 mt-1">{scenario.delayedAtLeast10} départ(s) décalé(s) d’au moins 10 min</p>
            </article>)}
          </div>
          <p className="text-xs text-slate-400 mt-3">Comparer les impacts avant toute décision. Respecter les règles de repos, les appels et les contraintes d’arbitrage ; le scénario le plus court n’est pas nécessairement admissible.</p>
        </section>}
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          <section className="rounded-xl bg-slate-900/60 border border-slate-700 p-4 min-w-0">
            <div className="flex items-center justify-between gap-2 flex-wrap mb-3">
              <h3 className="font-bold flex items-center gap-2"><Activity size={16} className="text-orange-300" /> Charge par tatami</h3>
              <Link href="/tatami-scheduling" className="text-xs text-orange-300 font-semibold">Planning officiel <ArrowUpRight size={12} className="inline" /></Link>
            </div>
            {!model.tatamis.length ? <p className="text-sm text-slate-400">Aucun tatami exploitable dans le relevé.</p> : <div className="space-y-3 max-h-80 overflow-y-auto pr-1">
              {model.tatamis.map(row => <article key={row.tatamiNumber} className="border border-slate-700 rounded-lg p-3">
                <div className="flex justify-between items-center gap-2 text-sm"><strong>Tatami {row.tatamiNumber}</strong><span className="text-slate-300">{row.pending} à passer · {row.active} en cours</span></div>
                {row.reason ? <p className="mt-1 text-xs text-amber-300">{row.reason}</p> : <>
                  <p className="mt-1 text-xs text-slate-300">Durée planifiée restante : {row.plannedMinutes == null ? '—' : row.plannedMinutes + ' min'} · Fin indicative : {assistantDateTime(row.projectedFinish)}</p>
                  <div className="h-2 bg-slate-700 rounded-full mt-2 overflow-hidden" aria-hidden="true"><div className="h-full bg-gradient-to-r from-orange-500 to-rose-500" style={{ width: Math.min(100, 100 * row.pending / Math.max(1, pending)) + '%' }} /></div>
                </>}
                {row.overlaps > 0 && <p className="text-xs text-amber-300 mt-2">{row.overlaps} début(s) planifié(s) chevauchant un créneau ouvert antérieur.</p>}
              </article>)}
            </div>}
            {model.loadReview && <div className="text-xs mt-3 text-orange-200 rounded-lg border border-orange-600/50 p-3">
              <strong>Revue de charge conseillée.</strong> Le tatami {model.loadReview.busyTatami} a {model.loadReview.pendingGap} créneau(x) planifié(s) de plus que le tatami {model.loadReview.lightTatami}. Vérifier discipline, arbitres, repos, tableaux et autorisations avant d'envisager une réorganisation. Aucun transfert proposé automatiquement.
            </div>}
          </section>
          <section className="rounded-xl bg-slate-900/60 border border-slate-700 p-4 min-w-0">
            <h3 className="font-bold flex items-center gap-2 mb-3"><Clock size={16} className="text-orange-300" /> Projections par athlète ou catégorie</h3>
            <div className="flex flex-wrap items-center gap-2 mb-3">
              <div className="relative min-w-0 flex-1"><Search size={14} className="absolute left-3 top-3 text-slate-400" /><input className={field + ' w-full pl-9'} aria-label="Rechercher un athlète ou une catégorie" placeholder="Athlète ou catégorie" value={query} onChange={e => { setQuery(e.target.value); setLimit(12); }} /></div>
              <select aria-label="Filtrer le tatami" className={field} value={tatami} onChange={e => { setTatami(e.target.value); setLimit(12); }}>
                <option value="all">Tous les tatamis</option>{model.tatamis.map(row => <option key={row.tatamiNumber} value={String(row.tatamiNumber)}>Tatami {row.tatamiNumber}</option>)}
              </select>
            </div>
            {candidates.length === 0 ? <p className="text-sm text-slate-400">Aucune estimation correspondant à ce filtre.</p> : <>
              <div className="max-h-80 overflow-auto">
                <table className="w-full text-xs text-left">
                  <thead className="text-slate-400 bg-slate-900 sticky top-0"><tr><th className="px-2 py-2">Passage</th><th className="px-2 py-2">Prévu</th><th className="px-2 py-2">Estimé</th></tr></thead>
                  <tbody>{candidates.slice(0, limit).map(row => <tr key={row.slotId} className="border-t border-slate-700">
                    <td className="px-2 py-2"><span className="font-semibold text-white break-words">{row.redAthlete || '—'} / {row.blueAthlete || '—'}</span><span className="block text-slate-400">T{row.tatamiNumber} · {row.category || 'Catégorie inconnue'}{row.called ? ' · Appelé' : ''}</span></td>
                    <td className="px-2 py-2 text-slate-300 whitespace-nowrap">{assistantDateTime(row.scheduledAt)}</td>
                    <td className="px-2 py-2 text-orange-200 whitespace-nowrap">{assistantDateTime(row.estimatedAt)}<span className="block text-slate-400">{row.delayMinutes ? '+' + row.delayMinutes + ' min' : 'Sans décalage'}</span></td>
                  </tr>)}</tbody>
                </table>
              </div>
              <div className="flex justify-between items-center gap-2 mt-3"><p className="text-xs text-slate-400">{Math.min(limit, candidates.length)} sur {candidates.length} estimations filtrées</p>{limit < candidates.length && <button type="button" onClick={() => setLimit(n => n + 12)} className={field}>Afficher plus</button>}</div>
            </>}
            <p className="text-xs text-slate-400 mt-3">Les estimations ne peuvent pas avancer un créneau avant son horaire prévu. L'ordre d'appel connu est conservé, mais les dépendances de tableaux et contraintes de repos doivent être contrôlées dans le planning officiel.</p>
          </section>
        </div>
        <section className="rounded-xl bg-slate-900/60 border border-slate-700 p-4">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
            <div><h3 className="font-bold">Bilan et communication</h3><p className="text-xs text-slate-400">Texte agrégé, sans noms d’athlètes, à vérifier avant transmission.</p></div>
            <div className="flex gap-2 flex-wrap">
              <select aria-label="Type de texte" className={field} value={briefKind} onChange={e => { if (e.target.value === 'report' || e.target.value === 'coordination') setBriefKind(e.target.value); }}>
                <option value="report">Bilan opérationnel</option><option value="coordination">Message de coordination</option>
              </select>
              <button type="button" className={field + ' inline-flex items-center gap-2 disabled:opacity-50'} disabled={refreshing} onClick={() => void copyBrief()}><Copy size={14} /> Copier</button>
            </div>
          </div>
          <textarea aria-label="Texte de bilan ou de coordination" className={field + ' w-full resize-y min-h-[128px] text-xs'} rows={7} readOnly value={brief} />
          {copyStatus && <p role="status" className="text-xs mt-2 text-slate-300">{copyStatus}</p>}
        </section>
        <p className="text-xs text-slate-400">Hypothèses : durées enregistrées, intervalle choisi et durée entière réservée à partir du relevé pour un match déjà en cours (le chronomètre concerne un round, pas nécessairement le match entier). Les données proviennent des lignes visibles selon vos droits. Aucune estimation n'est un engagement d'heure de passage.</p>
      </div>}
    </>}
  </section>;
}
