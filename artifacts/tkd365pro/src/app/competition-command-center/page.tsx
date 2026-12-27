'use client';
import { useEffect, useMemo, useState } from 'react';
import TopBar from '@/components/TopBar';
import CompetitionAssistantPanel from '@/components/CompetitionAssistantPanel';
import CompetitionSupervisionPanel from '@/components/CompetitionSupervisionPanel';
import Link from '@/lib/next-compat/link';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useStaffGuard } from '@/hooks/useStaffGuard';
import { useCompetitionCommandData } from '@/hooks/useCompetitionCommandData';
import { useCompetitionLocalIntegrity } from '@/hooks/useCompetitionLocalIntegrity';
import { competitionIntegrityVerdict, integrityMessage } from '@/lib/competitionReleaseIntegrity';
import {
  commandProgress, commandSchedule, commandTime, readCommandRows, commandCatalogueForOwner,
  type CommandRead, type CommandSession,
} from '@/lib/competitionCommandCenter';
import { Monitor, AlertTriangle, Activity, Wifi, WifiOff, RefreshCw, Clock, Trophy, PauseCircle,
  CheckCircle2, BarChart3, Radio, ArrowUpRight, Shield } from 'lucide-react';

export const dynamic = 'force-dynamic';
type Competition = { id: string; name: string; date_start: string; status: string };
type StatusFilter = 'all' | CommandSession['tatami_status'];
const statusConfig = {
  idle: { label: 'Inactif', color: 'text-slate-500', bg: 'bg-slate-100', border: 'border-slate-200', dot: 'bg-slate-400' },
  active: { label: 'En cours', color: 'text-emerald-700', bg: 'bg-emerald-50', border: 'border-emerald-300', dot: 'bg-emerald-500' },
  break: { label: 'Pause', color: 'text-amber-700', bg: 'bg-amber-50', border: 'border-amber-300', dot: 'bg-amber-500' },
  closed: { label: 'Fermé', color: 'text-rose-700', bg: 'bg-rose-50', border: 'border-rose-300', dot: 'bg-rose-500' },
};
const disciplineLabels = { kyorugi: 'Kyorugi', poomsae: 'Poomsae', casse: 'Casse', unknown: 'Non identifiée' };
const disciplineColors = { kyorugi: 'bg-orange-500', poomsae: 'bg-blue-500', casse: 'bg-emerald-500', unknown: 'bg-slate-400' };
const panel = 'bg-slate-800 rounded-2xl border border-slate-700 p-4';
const control = 'bg-slate-800 border border-slate-700 text-white text-sm rounded-xl px-3 py-2 focus:outline-none focus:ring-2 focus:ring-orange-500';
const number = (value: unknown) => typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : '—';
const data = <T,>(source: CommandRead<T> | undefined): T | null => source?.ok ? source.data : null;
function localTime(value: unknown, withDate = false) {
  const time = commandTime(value);
  if (!Number.isFinite(time)) return '—';
  return new Intl.DateTimeFormat('fr-CI', { timeZone: 'Africa/Abidjan', hour: '2-digit', minute: '2-digit',
    ...(withDate ? { day: '2-digit', month: '2-digit' } : {}) }).format(new Date(time));
}
function remaining(seconds: unknown) {
  if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds < 0) return '—';
  const rounded = Math.floor(seconds);
  return String(Math.floor(rounded / 60)).padStart(2, '0') + ':' + String(rounded % 60).padStart(2, '0');
}

function TatamiCard({ session }: { session: CommandSession }) {
  const config = statusConfig[session.tatami_status];
  const matchVisible = Boolean(session.current_match_id) && session.tatami_status !== 'closed';
  return <article className={'rounded-2xl bg-white text-slate-800 border-2 overflow-hidden shadow-sm ' + config.border}>
    <div className="flex justify-between items-center gap-2 px-4 py-3 bg-slate-50">
      <div className="font-black truncate">Tatami {session.tatami_number} {session.tatami_name ? '· ' + session.tatami_name : ''}</div>
      <span className={'rounded-full shrink-0 px-2 py-1 text-xs font-bold flex items-center gap-1 ' + config.bg + ' ' + config.color}>
        <span aria-hidden="true" className={'w-2 h-2 rounded-full ' + config.dot} />{config.label}
      </span>
    </div>
    {matchVisible ? <>
      <div className="px-3 py-2 text-xs text-slate-600 text-center">{session.category_name || 'Catégorie inconnue'} · {session.round_name || 'Tour non renseigné'}</div>
      <div className="grid grid-cols-2 gap-2 px-3">
        {[
          { label: 'Rouge', athlete: session.red_athlete, club: session.red_club, score: session.red_score, penalty: session.red_gam_jeom, style: 'bg-rose-600' },
          { label: 'Bleu', athlete: session.blue_athlete, club: session.blue_club, score: session.blue_score, penalty: session.blue_gam_jeom, style: 'bg-blue-600' },
        ].map(side => <div key={side.label} className={'rounded-xl text-white px-2 py-3 text-center ' + side.style}>
          <div className="text-[11px] opacity-90 uppercase font-semibold">{side.label}</div>
          <div className="text-xs font-semibold break-words">{side.athlete || '—'}</div>
          <div className="text-[10px] opacity-80 break-words">{side.club || '—'}</div>
          <div className="font-black text-3xl tabular-nums mt-1">{number(side.score)}</div>
          <div className="text-[11px]">GJ : {number(side.penalty)}</div>
        </div>)}
      </div>
      <div className="px-3 py-3 flex justify-between items-center gap-2 text-sm">
        <span>Round {number(session.round_number)}</span>
        <span className="font-mono font-black text-lg">{remaining(session.time_remaining_secs)}</span>
        <span className="text-xs">{session.is_running ? 'En marche' : 'Arrêté'}</span>
      </div>
    </> : <div className="p-8 text-center text-sm text-slate-500">Aucun match courant affichable</div>}
    <div className="border-t border-slate-100 p-3 flex justify-between gap-2 text-xs text-slate-500">
      <span>État serveur : {localTime(session.updated_at, true)}</span>
      <Link href="/live-tatami-dashboard" className="text-orange-700 font-semibold">Supervision <ArrowUpRight className="inline" size={11} /></Link>
    </div>
  </article>;
}
function Empty({ children }: { children: React.ReactNode }) {
  return <div className={panel + ' text-center text-sm text-slate-300 py-8'}>{children}</div>;
}

export default function CompetitionCommandCenter() {
  const { user } = useAuth();
  const { isAuthorized, isLoading } = useStaffGuard();
  const ownerId = isAuthorized ? user?.id : undefined;
  const [catalogue, setCatalogue] = useState<{ ownerId: string; result: CommandRead<Competition[]> } | null>(null);
  const [selection, setSelection] = useState<{ ownerId: string; id: string } | null>(null);
  const [catalogueRefresh, setCatalogueRefresh] = useState(0);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [threshold, setThreshold] = useState(10);
  const [severity, setSeverity] = useState<'all' | 'critical' | 'warning'>('all');
  useEffect(() => {
    if (!ownerId) return;
    let current = true;
    const controller = new AbortController();
    const client = createClient();
    setCatalogue(null);
    void readCommandRows<Competition>((from, to) => client.from('competitions')
      .select('id,name,date_start,status', { count: 'exact' }).eq('status', 'en cours').order('id').range(from, to).abortSignal(controller.signal),
      row => row.status === 'en cours' && typeof row.name === 'string')
      .then(result => {
        if (!current) return;
        if (result.ok) result.data.sort((a, b) => String(b.date_start ?? '').localeCompare(String(a.date_start ?? '')) || a.id.localeCompare(b.id));
        setCatalogue({ ownerId, result });
      });
    return () => { current = false; controller.abort(); };
  }, [ownerId, catalogueRefresh]);

  const catalog = commandCatalogueForOwner(ownerId, catalogue);
  const competitions = catalog?.ok ? catalog.data : [];
  const selected = competitions.find(c => selection?.ownerId === ownerId && c.id === selection?.id) ?? competitions[0];
  const scope = ownerId && selected ? { ownerId, competitionId: selected.id } : null;
  const localIntegrity = useCompetitionLocalIntegrity(scope);
  const { snapshot, online, realtime, refreshing, readWarning, refresh } = useCompetitionCommandData(scope);
  const integrityVerdict = competitionIntegrityVerdict(scope, localIntegrity, snapshot?.readStartedAt);
  const sessions = data(snapshot?.sessions);
  const slots = data(snapshot?.slots);
  const categories = data(snapshot?.categories);
  const medical = data(snapshot?.medicalOpen);
  const protests = data(snapshot?.protestsOpen);
  const progress = useMemo(() => slots ? commandProgress(slots, categories) : null, [slots, categories]);
  const schedule = useMemo(() => snapshot && slots ? commandSchedule(slots, sessions, snapshot.observedAt, threshold) : null, [snapshot, slots, sessions, threshold]);
  const filteredSessions = (sessions ?? []).filter(s => statusFilter === 'all' || s.tatami_status === statusFilter)
    .sort((a, b) => a.tatami_number - b.tatami_number);
  const sources = [
    { name: 'Sessions tatamis', source: snapshot?.sessions },
    { name: 'Créneaux', source: snapshot?.slots },
    { name: 'Catégories', source: snapshot?.categories },
    { name: 'Incidents médicaux', source: snapshot?.medicalOpen },
    { name: 'Réclamations', source: snapshot?.protestsOpen },
  ];
  const unavailableSources = sources.filter(s => s.source && !s.source.ok);
  const alerts = schedule?.alerts.filter(a => severity === 'all' || a.severity === severity) ?? [];
  const combined = medical !== null && protests !== null ? medical + protests : null;

  return <div className="min-h-screen bg-slate-950 font-sans text-white">
    <TopBar />
    <main className="max-w-screen-2xl mx-auto px-4 py-6 space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-orange-500 to-rose-600 flex items-center justify-center shadow-lg"><Radio size={20} /></div>
          <div><h1 className="text-2xl font-black tracking-tight">Centre de Commandement</h1><p className="text-slate-400 text-sm">Supervision opérationnelle · Jour J</p></div>
        </div>
        {ownerId && <div className="flex gap-2 flex-wrap items-center">
          {competitions.length > 0 && <select aria-label="Compétition" value={selected?.id ?? ''}
            onChange={e => { setSelection({ ownerId, id: e.target.value }); setStatusFilter('all'); setSeverity('all'); }} className={control}>
            {competitions.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>}
          {scope && <span className={'flex gap-1.5 items-center text-xs font-semibold px-3 py-2 rounded-xl border ' + (!online ? 'bg-rose-900/40 border-rose-700 text-rose-300' : realtime ? 'bg-emerald-900/40 border-emerald-700 text-emerald-300' : 'bg-slate-800 border-slate-700 text-slate-300')}>
            {online ? <Wifi size={13} /> : <WifiOff size={13} />}{!online ? 'Hors ligne' : realtime ? 'Canal temps réel actif' : 'Lecture périodique'}
          </span>}
          <button className={control + ' flex items-center gap-2'} disabled={refreshing || (!!scope && !online)}
            onClick={() => scope ? refresh() : setCatalogueRefresh(n => n + 1)}>
            <RefreshCw size={14} className={refreshing ? 'animate-spin' : ''} />Actualiser
          </button>
        </div>}
      </header>
      {isLoading ? <Empty>Vérification des droits…</Empty> : !ownerId ? <Empty>Accès réservé au personnel autorisé.</Empty> :
        !catalog ? <Empty>Chargement des compétitions…</Empty> : !catalog.ok ? <Empty>Impossible de lire les compétitions. Réessayez avec Actualiser.</Empty> :
        !scope ? <Empty><Trophy size={32} className="mx-auto mb-3 text-slate-500" />Aucune compétition en cours visible avec vos droits.</Empty> :
        <>
          <div role="status" className="text-xs text-slate-300 flex flex-wrap gap-2 items-center">
            <Clock size={14} /> {snapshot ? 'Dernier relevé : ' + localTime(snapshot.observedAt, true) + ' (Abidjan)' : 'En attente de la première lecture'}
            {(!online || readWarning) && <span className="text-amber-300">· {readWarning || "État conservé non actualisé."} Ne pas l’utiliser comme score officiel.</span>}
            {refreshing && <span>· Actualisation en cours</span>}
            <span className="text-slate-400">· Lecture seule · Vérification périodique toutes les 30 s</span>
          </div>
          {unavailableSources.length > 0 && <div role="status" className="rounded-xl border border-amber-700 bg-amber-950/40 p-4 text-amber-200 text-sm">
            <strong>Sources non vérifiables</strong>
            <ul className="mt-1 list-disc pl-5">{unavailableSources.map(({ name, source }) => <li key={name}>{name} : {source && !source.ok ? source.reason : ''}</li>)}</ul>
            <p className="mt-1">Les valeurs concernées restent indisponibles (—), pas égales à zéro.</p>
          </div>}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            {[
              { label: 'Sessions actives', value: sessions ? sessions.filter(s => s.tatami_status === 'active').length : '—', sub: sessions ? '/ ' + sessions.length + ' sessions' : 'Sessions indisponibles', icon: Monitor, color: 'bg-emerald-500' },
              { label: 'En pause', value: sessions ? sessions.filter(s => s.tatami_status === 'break').length : '—', sub: sessions ? sessions.filter(s => s.tatami_status === 'idle').length + ' inactifs' : 'Non vérifiable', icon: PauseCircle, color: 'bg-amber-500' },
              { label: 'Matchs terminés', value: progress?.total.completed ?? '—', sub: progress ? '/ ' + progress.total.total + ' non annulés' : 'Créneaux indisponibles', icon: CheckCircle2, color: 'bg-blue-500' },
              { label: 'Dossiers non clos', value: combined ?? '—', sub: 'Médicaux + réclamations', icon: AlertTriangle, color: 'bg-rose-500' },
              { label: 'Matchs en cours', value: progress?.total.inProgress ?? '—', sub: 'Créneaux en cours', icon: Activity, color: 'bg-violet-500' },
              { label: 'Progression', value: progress?.completionPercent != null ? progress.completionPercent + '%' : '—', sub: 'Créneaux visibles', icon: BarChart3, color: 'bg-teal-500' },
            ].map(kpi => <div key={kpi.label} className="bg-slate-800 rounded-xl border border-slate-700 p-3.5 flex items-center gap-3">
              <div className={'w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ' + kpi.color}><kpi.icon size={16} /></div>
              <div className="min-w-0"><div className="text-xl font-black leading-none">{kpi.value}</div><div className="text-xs text-slate-300 mt-1">{kpi.label}</div><div className="text-xs text-slate-400">{kpi.sub}</div></div>
            </div>)}
          </div>
          <div role="status" className={'rounded-xl border px-4 py-3 text-sm flex flex-wrap items-center justify-between gap-2 ' + (integrityVerdict === 'ready' ? 'bg-slate-800 border-slate-700 text-slate-300' : 'bg-amber-950/40 border-amber-700 text-amber-200')}>
            <span>{integrityMessage(integrityVerdict, localIntegrity)} <span className="text-xs">Ce contrôle ne couvre pas les autres appareils.</span></span>
            <Link href="/offline" className="text-sm font-semibold text-orange-300">Centre hors ligne <ArrowUpRight size={13} className="inline" /></Link>
          </div>
          <CompetitionSupervisionPanel key={'supervision:' + scope.ownerId + ':' + scope.competitionId}
            scope={scope} snapshot={snapshot} local={localIntegrity} online={online} realtime={realtime}
            refreshing={refreshing} readWarning={readWarning} onRefresh={refresh} />
          <CompetitionAssistantPanel key={scope.ownerId + ':' + scope.competitionId}
            snapshot={integrityVerdict === 'ready' && !readWarning ? snapshot : null} competitionName={selected?.name ?? ''} online={online} refreshing={refreshing}
            integrityBlockedReason={readWarning || (integrityVerdict !== 'ready' ? integrityMessage(integrityVerdict, localIntegrity) : '')} />
          <div className="grid grid-cols-1 xl:grid-cols-[1fr_360px] gap-6">
            <section className="space-y-4 min-w-0">
              <div className="flex flex-wrap items-center gap-2 justify-between">
                <h2 className="font-bold flex items-center gap-2"><Monitor size={17} /> Tatamis</h2>
                <div className="flex gap-1.5 flex-wrap">
                  {(['all', 'active', 'break', 'idle', 'closed'] as const).map(f => <button key={f} aria-pressed={statusFilter === f}
                    onClick={() => setStatusFilter(f)} className={'px-3 py-1 rounded-lg text-xs font-semibold border ' + (statusFilter === f ? 'bg-orange-500 border-orange-500 text-white' : 'bg-slate-800 border-slate-700 text-slate-300')}>
                    {f === 'all' ? 'Tous' : statusConfig[f].label}{sessions ? ' (' + sessions.filter(s => f === 'all' || s.tatami_status === f).length + ')' : ''}
                  </button>)}
                </div>
              </div>
              {sessions === null ? <Empty>Sessions non disponibles.</Empty> : filteredSessions.length === 0 ? <Empty>{sessions.length ? 'Aucune session dans ce statut.' : 'Aucune session tatami visible.'}</Empty> :
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">{filteredSessions.map(session => <TatamiCard key={session.id} session={session} />)}</div>}
              <section className={panel}>
                <div className="flex justify-between items-center gap-2 mb-4"><h2 className="font-bold">File d'appel par tatami</h2><Link href="/live-tatami-dashboard" className="text-orange-300 text-xs font-semibold">Ouvrir la supervision <ArrowUpRight size={12} className="inline" /></Link></div>
                {!schedule ? <p className="text-slate-400 text-sm">File non vérifiable.</p> : schedule.queues.length === 0 ? <p className="text-slate-400 text-sm">Aucun créneau associé à un tatami.</p> :
                  <div className="grid sm:grid-cols-2 gap-3">{schedule.queues.map(q => <article key={q.tatamiNumber} className={'rounded-xl border p-3 ' + (q.conflict ? 'border-rose-500 bg-rose-950/30' : 'border-slate-600 bg-slate-900/40')}>
                    <div className="flex flex-wrap items-center justify-between gap-2 font-bold text-sm">Tatami {q.tatamiNumber}
                      {q.conflict && <span className="text-rose-300 text-xs">Conflit à vérifier</span>}</div>
                    {([{ label: 'En cours', slot: q.active }, { label: 'Appelé', slot: q.called }, { label: 'Prochain', slot: q.next && q.next.id !== q.called?.id ? q.next : null }]).map(({ label, slot }) => <div key={label} className="text-xs mt-2">
                      <span className="text-slate-400">{label} : </span>{q.conflict || (label !== 'En cours' && !q.callDataKnown) || (label === 'Prochain' && q.invalidTime > 0) ? 'Non vérifiable' : slot ? (slot.red_athlete || '—') + ' / ' + (slot.blue_athlete || '—') : '—'}
                    </div>)}
                    <p className="text-xs mt-3 text-slate-300">{q.callDataKnown && !q.conflict && q.invalidTime === 0 ? q.waiting.length + ' en attente' : 'File à vérifier'} · {q.delayed} en retard{q.invalidTime > 0 ? ' · ' + q.invalidTime + ' sans horaire lisible' : ''}</p>
                  </article>)}</div>}
                {schedule && !schedule.callDataKnown && <p className="text-xs text-amber-300 mt-3">Données d'appel incomplètes : ordre de passage à vérifier dans le module officiel.</p>}
              </section>
              <section className={panel}>
                <h2 className="font-bold mb-4 flex items-center gap-2"><BarChart3 size={17} /> Progression par discipline</h2>
                {!progress ? <p className="text-slate-400 text-sm">Progression non vérifiable.</p> : <div className="space-y-4">
                  {progress.disciplines.map(d => <div key={d.discipline}>
                    <div className="flex justify-between text-sm"><span>{disciplineLabels[d.discipline]}</span><strong>{d.completed} / {d.total}</strong></div>
                    <div className="h-2.5 rounded-full bg-slate-700 overflow-hidden mt-2"><div className={'h-full rounded-full ' + disciplineColors[d.discipline]} style={{ width: (d.total ? 100 * d.completed / d.total : 0) + '%' }} /></div>
                    <p className="text-xs text-slate-400 mt-1">{d.inProgress} en cours · {d.pending} planifiés · {d.cancelled} annulés (hors total)</p>
                  </div>)}
                  {!categories && <p className="text-xs text-amber-300">Catégories indisponibles : les créneaux sont classés « Non identifiée ».</p>}
                </div>}
              </section>
            </section>
            <aside className="space-y-4 min-w-0">
              <section className={panel}>
                <h2 className="font-bold flex items-center gap-2"><AlertTriangle size={17} className="text-orange-400" /> Alertes opérationnelles</h2>
                <div className="my-3 flex items-center flex-wrap gap-2">
                  <label className="text-xs text-slate-300">Seuil de retard <select aria-label="Seuil de retard" className={control + ' ml-1'} value={threshold} onChange={e => setThreshold(Number(e.target.value))}>{[5, 10, 15, 30].map(n => <option key={n} value={n}>{n} min</option>)}</select></label>
                  <select aria-label="Gravité des alertes" className={control} value={severity} onChange={e => { const v = e.target.value; if (v === 'all' || v === 'critical' || v === 'warning') setSeverity(v); }}><option value="all">Toutes</option><option value="critical">Critiques</option><option value="warning">À vérifier</option></select>
                </div>
                <p className="text-xs text-slate-400 mb-3">Créneaux encore planifiés après leur horaire prévu : <strong className="text-white">{schedule?.delayed.length ?? '—'}</strong>. Calcul au dernier relevé.</p>
                {!schedule ? <p className="text-sm text-slate-300">Alertes non vérifiables.</p> : <>
                  {!sessions && <p className="text-xs text-amber-300 mb-2">Contrôles des sessions non vérifiables.</p>}
                  {alerts.length === 0 ? <p className="text-sm text-slate-300">{schedule.alerts.length ? 'Aucune alerte dans ce filtre.' : 'Aucune alerte détectée dans les données lues.'}</p> :
                    <div className="space-y-2">{alerts.map(a => <div key={a.id} className={'p-3 rounded-xl border ' + (a.severity === 'critical' ? 'border-rose-700 bg-rose-950/40' : 'border-amber-700 bg-amber-950/30')}>
                      <p className={'text-xs font-bold ' + (a.severity === 'critical' ? 'text-rose-300' : 'text-amber-300')}>{a.severity === 'critical' ? 'Critique' : 'À vérifier'} · {a.title}</p>
                      <p className="text-xs text-slate-300 mt-1">{a.detail}</p><Link className="text-xs text-orange-300 font-semibold inline-block mt-2" href={a.href}>Vérifier dans le module <ArrowUpRight className="inline" size={12} /></Link>
                    </div>)}</div>}
                </>}
              </section>
              <section className={panel}>
                <h2 className="font-bold flex items-center gap-2 mb-3"><Shield size={17} /> Dossiers enregistrés non clos</h2>
                {[{ label: 'Médicaux', value: medical, href: '/staff-medical-incident' }, { label: 'Réclamations', value: protests, href: '/protests-claims' }].map(item => <div key={item.label} className="flex items-center justify-between gap-2 border-b border-slate-700 py-2.5 text-sm">
                  <Link href={item.href} className="text-orange-300">{item.label} <ArrowUpRight size={12} className="inline" /></Link><strong>{item.value ?? '—'}</strong></div>)}
                <p className="text-xs text-slate-400 mt-3">Comptages visibles avec vos droits. Aucun détail médical n'est chargé.</p>
              </section>
              <section className={panel}>
                <div className="flex justify-between items-center gap-2 mb-3"><h2 className="font-bold flex items-center gap-2"><Clock size={16} /> Créneaux planifiés</h2><Link className="text-orange-300 text-xs" href="/tatami-scheduling">Planning <ArrowUpRight size={12} className="inline" /></Link></div>
                {!schedule ? <p className="text-sm text-slate-400">Planning non vérifiable.</p> : !schedule.upcoming.length ? <p className="text-sm text-slate-400">Aucun créneau planifié visible.</p> :
                  <div className="space-y-2">{schedule.upcoming.slice(0, 8).map(slot => <div key={slot.id} className="border-b border-slate-700 pb-2 text-xs">
                    <p className="font-semibold">{slot.red_athlete || '—'} / {slot.blue_athlete || '—'}</p>
                    <p className="text-slate-400 mt-1">{localTime(slot.scheduled_time, true)} · Tatami {slot.tatami_number ?? '—'} · {slot.category_name || '—'}</p>
                  </div>)}<p className="text-xs text-slate-400">{Math.min(8, schedule.upcoming.length)} sur {schedule.upcoming.length} · Tous les horaires dans le planning.</p></div>}
              </section>
              <p className="text-xs text-slate-400">Les liens ouvrent les modules officiels : sélectionnez la même compétition pour toute action. Le centre ne modifie ni scores, ni files, ni dossiers.</p>
            </aside>
          </div>
        </>}
    </main>
  </div>;
}
