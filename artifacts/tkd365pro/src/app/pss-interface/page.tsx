'use client';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import TopBar from '@/components/TopBar';
import { Wifi, WifiOff, Plus, X, Save, RefreshCw, Zap, Activity, Settings, Database, Radio } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { canEnterMatchScores } from '@/lib/routeAccess';
import { useRefereeGuard } from '@/hooks/useRefereeGuard';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { beginManualPssAttempt, finishManualPssAttempt, manualPssJournalKey, readManualPssAttempt, type ManualPssAttempt } from '@/lib/manualPssJournal';
import { selectPssTarget, buildManualPssPayload, classifyManualPssOutcome, type PssTarget } from '@/lib/pssManualSubmission';

type PssSource = 'daedo' | 'kpnp' | 'manual';

interface PssFeed {
  id: string;
  competition_id: string;
  tatami_number: number | null;
  pss_source: PssSource;
  red_score: number;
  red_gam_jeom: number;
  blue_score: number;
  blue_gam_jeom: number;
  time_remaining_secs: number | null;
  round_number: number;
  is_active: boolean;
  received_at: string;
}

interface Competition {
  id: string;
  name: string;
}

interface PssConfig {
  source: PssSource;
  endpoint: string;
  api_key: string;
  tatami_mapping: string;
  polling_interval: number;
  is_enabled: boolean;
}

const sourceConfig: Record<PssSource, { label: string; color: string; bg: string; description: string; logo: string }> = {
  daedo: { label: 'PSS Daedo', color: 'text-blue-700', bg: 'bg-blue-50', description: 'Système de score électronique Daedo — protecteurs de tronc et casques connectés', logo: '🔵' },
  kpnp:  { label: 'KPNP',     color: 'text-red-700',  bg: 'bg-red-50',  description: 'Korea Protector & Scoring System — système officiel WT pour les compétitions internationales', logo: '🔴' },
  manual:{ label: 'Manuel',   color: 'text-navy-700', bg: 'bg-navy-50', description: 'Saisie manuelle des scores par les opérateurs de tatami', logo: '⚪' },
};

export default function PssInterfacePage() {
  const supabase = createClient();
  const { user, profile } = useAuth();
  const { isAuthorized, isLoading: guardLoading } = useRefereeGuard();
  const { toasts, addToast, removeToast } = useToast();
  const canScore = isAuthorized && canEnterMatchScores(profile ? {
    role: profile.role, is_active: profile.isActive,
    is_super_admin: profile.isSuperAdmin, is_independent_organizer: profile.isIndependentOrganizer,
  } : null);
  const operatorRef = useRef({ id: user?.id, canScore, isAuthorized });
  operatorRef.current = { id: user?.id, canScore, isAuthorized };

  const [feeds, setFeeds] = useState<PssFeed[]>([]);
  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [selectedComp, setSelectedComp] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [showConfigModal, setShowConfigModal] = useState(false);
  const [showManualModal, setShowManualModal] = useState(false);
  const [config, setConfig] = useState<PssConfig>({ source: 'daedo', endpoint: '', api_key: '', tatami_mapping: '', polling_interval: 500, is_enabled: false });
  const [manualFeed, setManualFeed] = useState<Partial<PssFeed>>({});
  const [manualTarget, setManualTarget] = useState<PssTarget | null>(null);
  const [targetLoading, setTargetLoading] = useState(false);
  const [targetVersion, refreshTarget] = useState(0);
  const [journal, setJournal] = useState<ManualPssAttempt | null>(null);
  const [journalOwner, setJournalOwner] = useState('');
  const [journalError, setJournalError] = useState(false);
  const currentAttempt = journal?.owner === user?.id && journal?.state === 'pending' ? journal : null;
  const submissionUncertain = journalOwner !== (user?.id ?? '') || journalError || !!currentAttempt;
  const submittingRef = useRef(false);
  const chosenCompetition = manualFeed.competition_id ?? selectedComp;
  const chosenTatami = manualFeed.tatami_number;
  useEffect(() => {
    setShowManualModal(false); setManualFeed({}); setManualTarget(null);
    const owner = user?.id ?? '';
    const read = () => {
      try { setJournal(owner ? readManualPssAttempt(window.localStorage, owner) : null); setJournalError(false); }
      catch { setJournal(null); setJournalError(true); }
      setJournalOwner(owner);
    };
    read();
    const onStorage = (event: StorageEvent) => {
      if (owner && (event.key === null || event.key === manualPssJournalKey(owner))) read();
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [user?.id]);
  const manualScope = { owner: user?.id ?? '', competition_id: chosenCompetition, tatami_number: chosenTatami };
  const [connectionStatus, setConnectionStatus] = useState<Record<PssSource, 'connected' | 'disconnected' | 'testing'>>({ daedo: 'disconnected', kpnp: 'disconnected', manual: 'connected' });

  const fetchData = useCallback(async () => {
    if (!isAuthorized || !user?.id) return;
    const operatorId = user.id;
    setLoading(true);
    const query = supabase.from('pss_data_feeds').select('id,competition_id,tatami_number,pss_source,red_score,red_gam_jeom,blue_score,blue_gam_jeom,time_remaining_secs,round_number,is_active,received_at').order('received_at', { ascending: false }).limit(50);
    if (selectedComp) query.eq('competition_id', selectedComp);
    const { data, error } = await query;
    if (operatorRef.current.id !== operatorId || !operatorRef.current.isAuthorized) return;
    if (error) addToast({ type: 'error', message: error.message });
    else setFeeds((data as PssFeed[]) || []);
    setLoading(false);
  }, [selectedComp, isAuthorized, user?.id]);

  useEffect(() => {
    if (!isAuthorized || !user?.id) return;
    const operatorId = user.id;
    const fetchComps = async () => {
      const { data } = await supabase.from('competitions').select('id, name').order('date_start', { ascending: false });
      if (data && operatorRef.current.id === operatorId && operatorRef.current.isAuthorized) setCompetitions(data as Competition[]);
    };
    fetchComps();
  }, [isAuthorized, user?.id]);

  useEffect(() => { fetchData(); }, [fetchData]);

  useEffect(() => {
    if (!isAuthorized || !user?.id) return;
    const ch = supabase.channel('pss-feeds-live')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'pss_data_feeds' }, fetchData)
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [isAuthorized, user?.id, fetchData]);

  const testConnection = async (source: PssSource) => {
    setConnectionStatus(prev => ({ ...prev, [source]: 'testing' }));
    await new Promise(r => setTimeout(r, 1500));
    setConnectionStatus(prev => ({ ...prev, [source]: source === 'manual' ? 'connected' : 'disconnected' }));
    addToast({ type: source === 'manual' ? 'success' : 'warning', message: source === 'manual' ? 'Mode manuel actif' : `${sourceConfig[source].label}: Aucun dispositif PSS détecté. Vérifiez la connexion réseau et l'adresse IP.` });
  };

  useEffect(() => {
    setManualTarget(null);
    setTargetLoading(false);
    if (!showManualModal || !canScore || !user?.id || !chosenCompetition ||
        typeof chosenTatami !== 'number' || !Number.isInteger(chosenTatami) || chosenTatami < 1) return;
    const scope = { owner: user.id, competition_id: chosenCompetition, tatami_number: chosenTatami };
    let cancelled = false;
    setTargetLoading(true);
    void (async () => {
      try {
        const { data, error } = await supabase.from('tatami_sessions')
          .select('id,competition_id,tatami_number,current_match_id,round_number,updated_at,red_athlete,blue_athlete')
          .eq('competition_id', scope.competition_id).eq('tatami_number', scope.tatami_number).limit(2);
        if (!cancelled && operatorRef.current.id === scope.owner && operatorRef.current.canScore) {
          setManualTarget(error ? null : selectPssTarget(scope, data));
        }
      } catch {
        if (!cancelled) setManualTarget(null);
      } finally {
        if (!cancelled) setTargetLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [showManualModal, canScore, user?.id, chosenCompetition, chosenTatami, targetVersion, supabase]);

  const manualPayload = buildManualPssPayload(manualScope, manualTarget, manualFeed);
  const saveManualFeed = async () => {
    if (!canScore || !user?.id || submittingRef.current || submissionUncertain || !manualPayload || targetLoading) return;
    const operatorId = user.id;
    submittingRef.current = true;
    setSaving(true);
    let attempt: ManualPssAttempt | null = null;
    try {
      const transmit = async () => {
        const { data: { session }, error } = await supabase.auth.getSession();
        if (error || !session?.access_token || session.user.id !== operatorId) {
          if (operatorRef.current.id === operatorId) addToast({ type: 'error', message: 'Session de saisie indisponible. Reconnectez-vous.' });
          return;
        }
        if (operatorRef.current.id !== operatorId || !operatorRef.current.canScore) return;
        // Durable write-ahead marker before sending any request. Use a browser
        // lock when available to prevent two tabs claiming the same account.
        const claim = () => {
          if (operatorRef.current.id !== operatorId || !operatorRef.current.canScore) return null;
          return beginManualPssAttempt(window.localStorage, operatorId, crypto.randomUUID(), manualPayload);
        };
        attempt = claim();
        if (!attempt) return;
        if (operatorRef.current.id !== operatorId || !operatorRef.current.canScore) return;
        setJournal(attempt);
        const response = await fetch('/api/pss/webhook', {
          method: 'POST', credentials: 'omit',
          headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + session.access_token },
          body: JSON.stringify(attempt.payload),
          signal: AbortSignal.timeout(20000),
        });
        const body: unknown = await response.json().catch(() => null);
        const outcome = classifyManualPssOutcome(response.status, body);
        // Record a definitive outcome for the original account even if the user
        // has switched accounts. Partial propagation and lost replies stay open.
        const settled = outcome === 'synchronized' || outcome === 'denied' || outcome === 'conflict'
          ? finishManualPssAttempt(window.localStorage, operatorId, attempt.id,
            outcome === 'synchronized' ? 'confirmed' : 'rejected') : attempt;
        if (operatorRef.current.id !== operatorId || !operatorRef.current.canScore) return;
        setJournal(settled);
        if (outcome === 'synchronized' || outcome === 'recorded') {
          addToast(outcome === 'synchronized'
            ? { type: 'success', message: 'Données PSS enregistrées et propagées au scoreboard' }
            : { type: 'warning', message: 'Flux enregistré ; propagation non confirmée. Vérification requise avant un nouvel envoi.' });
          setShowManualModal(false);
          setManualFeed({});
          fetchData();
        } else if (outcome === 'conflict') {
          addToast({ type: 'warning', message: 'Le combat, le round ou le score a changé. Vérifiez le scoreboard avant d’envoyer.' });
          setManualFeed(p => ({ competition_id: p.competition_id, tatami_number: p.tatami_number }));
          refreshTarget(v => v + 1);
        } else if (outcome === 'denied') {
          addToast({ type: 'error', message: 'Envoi refusé. Vérifiez la session, les droits et les valeurs saisies.' });
        } else {
          addToast({ type: 'warning', message: 'Résultat incertain. Le journal conserve la saisie ; aucune relance automatique.' });
        }
      };
      if (navigator.locks) {
        await navigator.locks.request(manualPssJournalKey(operatorId), { ifAvailable: true }, async lock => {
          if (!lock) throw new Error('Un autre onglet vérifie déjà cet envoi.');
          await transmit();
        });
      } else await transmit();
    } catch {
      if (operatorRef.current.id === operatorId && operatorRef.current.canScore) {
        try { setJournal(readManualPssAttempt(window.localStorage, operatorId)); }
        catch { setJournalError(true); }
        addToast({ type: 'warning', message: attempt
          ? 'Connexion ou confirmation interrompue. Vérifiez le flux et le scoreboard avant toute nouvelle saisie.'
          : 'Saisie non envoyée : le journal doit être disponible et sans envoi en attente.' });
      }
    } finally {
      submittingRef.current = false;
      setSaving(false);
    }
  };
  const acknowledgeManualReview = async () => {
    if (!canScore || !user?.id || !currentAttempt || saving || submittingRef.current) return;
    if (!navigator.onLine) {
      addToast({ type: 'warning', message: 'Reconnectez-vous et vérifiez le flux et le tableau de scores.' });
      return;
    }
    try {
      const owner = user.id;
      const review = async () => {
        if (operatorRef.current.id !== owner || !operatorRef.current.canScore) return null;
        // Confirm that the server is reachable and a current scoped session can
        // actually be read; this alone does not certify the historical score.
        const { data, error } = await supabase.from('tatami_sessions')
          .select('id,competition_id,tatami_number,updated_at')
          .eq('competition_id', currentAttempt.payload.competition_id)
          .eq('tatami_number', currentAttempt.payload.tatami_number).limit(2);
        if (error || data?.length !== 1 || typeof data[0].updated_at !== 'string'
            || !Number.isFinite(Date.parse(data[0].updated_at))) {
          addToast({ type: 'warning', message: 'Lecture du tableau impossible ou ambiguë. Le journal reste ouvert.' });
          return null;
        }
        if (operatorRef.current.id !== owner || !operatorRef.current.canScore) return null;
        return finishManualPssAttempt(window.localStorage, owner, currentAttempt.id, 'reviewed');
      };
      const reviewed = navigator.locks
        ? await navigator.locks.request(manualPssJournalKey(owner), { ifAvailable: true }, lock => lock ? review() : null)
        : await review();
      if (!reviewed || operatorRef.current.id !== owner) {
        addToast({ type: 'warning', message: 'Vérification non confirmée ; le journal reste ouvert.' });
        return;
      }
      setJournal(reviewed);
      // No retry, no substitution of the prior payload, no claim of synchronization.
      setManualFeed({ competition_id: reviewed.payload.competition_id, tatami_number: reviewed.payload.tatami_number });
      setManualTarget(null);
      refreshTarget(v => v + 1);
      addToast({ type: 'info', message: 'Vérification déclarée par l’opérateur. Relisez le combat avant une nouvelle saisie.' });
    } catch {
      setJournalError(true);
      addToast({ type: 'error', message: 'Le journal ne peut pas être modifié. Vérifiez le stockage local.' });
    }
  };

  const inputClass = 'w-full px-3.5 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 placeholder-navy-300 focus:outline-none focus:ring-2 focus:ring-primary-300 focus:border-primary-400 transition-all bg-white';

  if (guardLoading || !isAuthorized) {
    return <div className="min-h-screen grid place-items-center bg-slate-50 text-sm text-navy-500">Vérification des accès…</div>;
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <div className="gradient-navy relative overflow-hidden">
        <div className="absolute inset-0 opacity-10">
          <div className="absolute top-0 right-1/3 w-96 h-96 bg-cyan-500 rounded-full blur-3xl" />
        </div>
        <div className="relative max-w-screen-2xl mx-auto px-4 lg:px-8 xl:px-10 2xl:px-16 py-8">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <div className="flex items-center gap-3 mb-2">
                <div className="p-2 rounded-xl bg-cyan-500/20 border border-cyan-500/30">
                  <Radio size={20} className="text-cyan-300" />
                </div>
                <h1 className="text-2xl lg:text-3xl font-800 text-white">Interface PSS Daedo & KPNP</h1>
              </div>
              <p className="text-navy-300 text-sm">Récupération automatique des données de combat et scoring en direct depuis les systèmes PSS</p>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <select value={selectedComp} onChange={e => setSelectedComp(e.target.value)}
                className="px-3 py-2 rounded-xl border border-white/20 bg-white/10 text-white text-sm focus:outline-none min-w-[200px]">
                <option value="">Toutes les compétitions</option>
                {competitions.map(c => <option key={c.id} value={c.id} className="text-navy-800 bg-white">{c.name}</option>)}
              </select>
              {canScore && <button onClick={() => { setManualFeed({}); setManualTarget(null); setShowManualModal(true); }}
                className="flex items-center gap-2 px-4 py-2 rounded-xl bg-cyan-500 text-white text-sm font-600 hover:bg-cyan-600 transition-all">
                <Plus size={14} /> {submissionUncertain ? 'Vérifier la saisie PSS' : 'Saisie manuelle'}
              </button>}
              <button onClick={() => setShowConfigModal(true)}
                className="flex items-center gap-2 px-4 py-2 rounded-xl bg-white/10 border border-white/20 text-white text-sm font-600 hover:bg-white/20 transition-all">
                <Settings size={14} /> Configuration
              </button>
            </div>
          </div>
        </div>
      </div>

      <div className="max-w-screen-2xl mx-auto px-4 lg:px-8 xl:px-10 2xl:px-16 py-6 space-y-6">
        {/* PSS Source Status Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          {(Object.entries(sourceConfig) as [PssSource, typeof sourceConfig[PssSource]][]).map(([key, cfg]) => {
            const status = connectionStatus[key];
            return (
              <div key={key} className="bg-white rounded-2xl border border-navy-100 p-5">
                <div className="flex items-start justify-between mb-3">
                  <div className="flex items-center gap-3">
                    <span className="text-2xl">{cfg.logo}</span>
                    <div>
                      <h3 className="font-700 text-navy-800">{cfg.label}</h3>
                      <span className={`text-xs font-600 ${cfg.color}`}>{cfg.bg.replace('bg-', '').replace('-50', '')}</span>
                    </div>
                  </div>
                  <div className={`flex items-center gap-1.5 px-2 py-1 rounded-lg text-xs font-600 ${status === 'connected' ? 'bg-green-50 text-green-700' : status === 'testing' ? 'bg-amber-50 text-amber-700' : 'bg-red-50 text-red-600'}`}>
                    {status === 'connected' ? <><Wifi size={10} />Connecté</> : status === 'testing' ? <><Activity size={10} className="animate-pulse" />Test...</> : <><WifiOff size={10} />Déconnecté</>}
                  </div>
                </div>
                <p className="text-xs text-navy-500 mb-4">{cfg.description}</p>
                <button onClick={() => testConnection(key)}
                  className={`w-full py-2 rounded-xl text-xs font-600 transition-all ${cfg.bg} ${cfg.color} hover:opacity-80`}>
                  {status === 'testing' ? 'Test en cours...' : 'Tester la connexion'}
                </button>
              </div>
            );
          })}
        </div>

        {/* Integration Guide */}
        <div className="bg-white rounded-2xl border border-navy-100 p-6">
          <h3 className="font-700 text-navy-800 mb-4 flex items-center gap-2"><Database size={16} className="text-cyan-500" />Guide d'intégration PSS</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 text-sm">
            <div>
              <h4 className="font-700 text-navy-700 mb-2">🔵 PSS Daedo</h4>
              <ul className="space-y-1.5 text-navy-600">
                <li className="flex items-start gap-2"><span className="text-cyan-500 mt-0.5">•</span>Connectez le hub Daedo au réseau local de la salle</li>
                <li className="flex items-start gap-2"><span className="text-cyan-500 mt-0.5">•</span>Configurez l'adresse IP du serveur Daedo (ex: 192.168.1.100)</li>
                <li className="flex items-start gap-2"><span className="text-cyan-500 mt-0.5">•</span>Port par défaut: 8080 (API REST) ou 9090 (WebSocket)</li>
                <li className="flex items-start gap-2"><span className="text-cyan-500 mt-0.5">•</span>Activez le mode "External Score Output" dans les paramètres Daedo</li>
                <li className="flex items-start gap-2"><span className="text-cyan-500 mt-0.5">•</span>Format de données: JSON avec champs red_score, blue_score, gam_jeom, timer</li>
              </ul>
            </div>
            <div>
              <h4 className="font-700 text-navy-700 mb-2">🔴 KPNP</h4>
              <ul className="space-y-1.5 text-navy-600">
                <li className="flex items-start gap-2"><span className="text-red-500 mt-0.5">•</span>Système officiel World Taekwondo pour compétitions G1-G4 et Championnats</li>
                <li className="flex items-start gap-2"><span className="text-red-500 mt-0.5">•</span>Nécessite une licence KPNP et un accès au serveur central WT</li>
                <li className="flex items-start gap-2"><span className="text-red-500 mt-0.5">•</span>Adresse de l’API à obtenir auprès de World Taekwondo ou de KPNP selon votre licence</li>
                <li className="flex items-start gap-2"><span className="text-red-500 mt-0.5">•</span>Authentification par token Bearer (fourni par WT)</li>
                <li className="flex items-start gap-2"><span className="text-red-500 mt-0.5">•</span>Polling recommandé: 500ms pour les données en temps réel</li>
              </ul>
            </div>
          </div>
          <div className="mt-4 p-4 bg-amber-50 rounded-xl border border-amber-200">
            <p className="text-amber-700 text-xs font-600">⚠️ Note: L'intégration PSS nécessite un accès réseau direct aux dispositifs PSS. En mode démo, utilisez la saisie manuelle pour simuler les données de scoring.</p>
          </div>
        </div>

        {/* Recent PSS Data Feed */}
        <div className="bg-white rounded-2xl border border-navy-100 overflow-hidden">
          <div className="px-5 py-4 border-b border-navy-100 flex items-center justify-between">
            <h3 className="font-700 text-navy-800 flex items-center gap-2"><Activity size={16} className="text-cyan-500" />Flux de données PSS récents</h3>
            <button onClick={fetchData} className="flex items-center gap-2 px-3 py-1.5 rounded-xl border border-navy-200 text-xs text-navy-600 hover:bg-navy-50">
              <RefreshCw size={12} className={loading ? 'animate-spin' : ''} />Actualiser
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-navy-50 border-b border-navy-100">
                <tr>
                  {['Source', 'Tatami', 'Rouge', 'Bleu', 'GJ Rouge', 'GJ Bleu', 'Temps', 'Reçu le'].map(h => (
                    <th key={h} className="px-4 py-3 text-left text-xs font-700 text-navy-600 uppercase tracking-wide">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-navy-50">
                {loading ? (
                  <tr><td colSpan={8} className="px-4 py-12 text-center text-navy-400">Chargement...</td></tr>
                ) : feeds.length === 0 ? (
                  <tr><td colSpan={8} className="px-4 py-12 text-center">
                    <Radio size={32} className="text-navy-200 mx-auto mb-2" />
                    <p className="text-navy-400 text-sm">Aucune donnée PSS reçue</p>
                    <p className="text-navy-300 text-xs mt-1">Connectez un système PSS ou utilisez la saisie manuelle</p>
                  </td></tr>
                ) : feeds.map(feed => {
                  const sc = sourceConfig[feed.pss_source];
                  return (
                    <tr key={feed.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3">
                        <span className={`px-2 py-0.5 rounded-lg text-xs font-600 ${sc.bg} ${sc.color}`}>{sc.label}</span>
                      </td>
                      <td className="px-4 py-3 text-navy-600">{feed.tatami_number ? `T${feed.tatami_number}` : '—'}</td>
                      <td className="px-4 py-3 text-red-600 font-700">{feed.red_score}</td>
                      <td className="px-4 py-3 text-blue-600 font-700">{feed.blue_score}</td>
                      <td className="px-4 py-3 text-red-500 text-xs">{feed.red_gam_jeom}</td>
                      <td className="px-4 py-3 text-blue-500 text-xs">{feed.blue_gam_jeom}</td>
                      <td className="px-4 py-3 text-navy-600 font-mono text-xs">{feed.time_remaining_secs !== null ? `${Math.floor(feed.time_remaining_secs / 60)}:${String(feed.time_remaining_secs % 60).padStart(2, '0')}` : '—'}</td>
                      <td className="px-4 py-3 text-navy-400 text-xs">{new Date(feed.received_at).toLocaleTimeString('fr-FR')}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Manual Entry Modal */}
      {canScore && showManualModal && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg">
            <div className="flex items-center justify-between p-6 border-b border-navy-100">
              <h2 className="text-lg font-700 text-navy-800">Saisie manuelle PSS</h2>
              <button disabled={saving} onClick={() => setShowManualModal(false)} className="p-2 rounded-xl hover:bg-navy-50"><X size={18} className="text-navy-500" /></button>
            </div>
            <div className="p-6 grid grid-cols-2 gap-4">
              <div className="col-span-2">
                <label className="block text-xs font-600 text-navy-600 mb-1.5">Compétition</label>
                <select value={chosenCompetition} disabled={saving || submissionUncertain} onChange={e => setManualFeed(p => ({ competition_id: e.target.value, tatami_number: p.tatami_number }))} className={inputClass}>
                  <option value="">Sélectionner...</option>
                  {competitions.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5">N° Tatami</label>
                <input type="number" min={1} step={1} value={manualFeed.tatami_number ?? ''} disabled={saving || submissionUncertain} onChange={e => setManualFeed(p => ({ competition_id: p.competition_id, tatami_number: e.target.value === '' ? null : Number(e.target.value) }))} className={inputClass} placeholder="1" />
              </div>
              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5">Tour</label>
                <input type="number" value={manualPayload?.round_number ?? (manualTarget && manualTarget.competition_id === chosenCompetition && manualTarget.tatami_number === chosenTatami ? manualTarget.round_number : '')} readOnly className={inputClass} placeholder="1" />
              </div>
              <div className="col-span-2 rounded-xl border border-navy-100 bg-navy-50 p-3 text-xs text-navy-700" role="status">
                {targetLoading ? 'Vérification du combat en cours…' : manualTarget && manualTarget.owner === user?.id && manualTarget.competition_id === chosenCompetition && manualTarget.tatami_number === chosenTatami
                  ? `Combat vérifié : ${manualTarget.red_athlete || 'Rouge'} / ${manualTarget.blue_athlete || 'Bleu'} — round ${manualTarget.round_number}`
                  : 'Sélectionnez une compétition et un tatami avec un combat identifié et un round actif.'}
                {submissionUncertain && <div role="alert" className="mt-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-amber-800">
                  {journalError || !currentAttempt ? 'Journal local indisponible : aucune saisie ne sera envoyée.' : <>
                    <p className="font-medium">Envoi à vérifier — tatami {currentAttempt.payload.tatami_number}, round {currentAttempt.payload.round_number}</p>
                    <p>Score tenté : rouge {currentAttempt.payload.red_score} – bleu {currentAttempt.payload.blue_score}. Identifiant du combat : {currentAttempt.payload.match_id}.</p>
                    <p>Contrôlez le flux et le tableau du combat concerné. Cette action ne confirme pas une synchronisation et ne renvoie aucun score.</p>
                    <button type="button" disabled={saving} onClick={acknowledgeManualReview} className="mt-2 rounded-lg border border-amber-300 px-3 py-2 font-medium hover:bg-amber-100">J’ai vérifié le flux et le tableau</button>
                  </>}
                </div>}
              </div>
              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5">Score Rouge</label>
                <input type="number" min={0} step={1} disabled={saving || submissionUncertain} value={manualFeed.red_score ?? 0} onChange={e => setManualFeed(p => ({ ...p, red_score: e.target.value === '' ? 0 : Number(e.target.value) }))} className={inputClass} />
              </div>
              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5">Score Bleu</label>
                <input type="number" min={0} step={1} disabled={saving || submissionUncertain} value={manualFeed.blue_score ?? 0} onChange={e => setManualFeed(p => ({ ...p, blue_score: e.target.value === '' ? 0 : Number(e.target.value) }))} className={inputClass} />
              </div>
              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5">Gam-jeom Rouge</label>
                <input type="number" min={0} step={1} disabled={saving || submissionUncertain} value={manualFeed.red_gam_jeom ?? 0} onChange={e => setManualFeed(p => ({ ...p, red_gam_jeom: e.target.value === '' ? 0 : Number(e.target.value) }))} className={inputClass} />
              </div>
              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5">Gam-jeom Bleu</label>
                <input type="number" min={0} step={1} disabled={saving || submissionUncertain} value={manualFeed.blue_gam_jeom ?? 0} onChange={e => setManualFeed(p => ({ ...p, blue_gam_jeom: e.target.value === '' ? 0 : Number(e.target.value) }))} className={inputClass} />
              </div>
              <div className="col-span-2">
                <label className="block text-xs font-600 text-navy-600 mb-1.5">Temps restant (secondes)</label>
                <input type="number" min={0} step={1} disabled={saving || submissionUncertain} value={manualFeed.time_remaining_secs ?? ''} onChange={e => setManualFeed(p => ({ ...p, time_remaining_secs: e.target.value === '' ? null : Number(e.target.value) }))} className={inputClass} placeholder="120" />
              </div>
            </div>
            <div className="flex justify-end gap-3 p-6 border-t border-navy-100">
              <button disabled={saving} onClick={() => setShowManualModal(false)} className="px-4 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-600 hover:bg-navy-50">Annuler</button>
              <button onClick={saveManualFeed} disabled={saving || targetLoading || submissionUncertain || !manualPayload}
                className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-cyan-500 text-white text-sm font-600 hover:bg-cyan-600 disabled:opacity-60">
                <Zap size={14} />{saving ? 'Envoi...' : 'Envoyer au scoreboard'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Config Modal */}
      {showConfigModal && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg">
            <div className="flex items-center justify-between p-6 border-b border-navy-100">
              <h2 className="text-lg font-700 text-navy-800">Configuration PSS</h2>
              <button onClick={() => setShowConfigModal(false)} className="p-2 rounded-xl hover:bg-navy-50"><X size={18} className="text-navy-500" /></button>
            </div>
            <div className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5">Source PSS</label>
                <select value={config.source} onChange={e => setConfig(p => ({ ...p, source: e.target.value as PssSource }))} className={inputClass}>
                  <option value="daedo">PSS Daedo</option>
                  <option value="kpnp">KPNP</option>
                  <option value="manual">Manuel</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5">Endpoint API (URL)</label>
                <input value={config.endpoint} onChange={e => setConfig(p => ({ ...p, endpoint: e.target.value }))} className={inputClass} placeholder="http://192.168.1.100:8080/api/scores" />
              </div>
              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5">Clé API / Token</label>
                <input type="password" value={config.api_key} onChange={e => setConfig(p => ({ ...p, api_key: e.target.value }))} className={inputClass} placeholder="Bearer token ou clé API" />
              </div>
              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5">Mapping Tatamis (JSON)</label>
                <textarea value={config.tatami_mapping} onChange={e => setConfig(p => ({ ...p, tatami_mapping: e.target.value }))} rows={3} className={inputClass} placeholder={'{"tatami_1": "court_A", "tatami_2": "court_B"}'} />
              </div>
              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5">Intervalle de polling (ms)</label>
                <input type="number" value={config.polling_interval} onChange={e => setConfig(p => ({ ...p, polling_interval: parseInt(e.target.value) }))} className={inputClass} placeholder="500" />
              </div>
              <div className="flex items-center gap-3">
                <input type="checkbox" id="pss_enabled" checked={config.is_enabled} onChange={e => setConfig(p => ({ ...p, is_enabled: e.target.checked }))}
                  className="w-4 h-4 rounded border-navy-300 text-cyan-600" />
                <label htmlFor="pss_enabled" className="text-sm text-navy-700">Activer l'intégration PSS automatique</label>
              </div>
            </div>
            <div className="flex justify-end gap-3 p-6 border-t border-navy-100">
              <button onClick={() => setShowConfigModal(false)} className="px-4 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-600 hover:bg-navy-50">Fermer</button>
              <button onClick={() => { addToast({ type: 'success', message: 'Configuration locale de démonstration ; aucune connexion matérielle activée' }); setShowConfigModal(false); }}
                className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-cyan-500 text-white text-sm font-600 hover:bg-cyan-600">
                <Save size={14} />Sauvegarder
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
