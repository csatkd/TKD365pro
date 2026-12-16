'use client';

import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import {
  AlertCircle, BadgeCheck, Camera, CameraOff, Check, Clock3, DoorOpen,
  History, KeyRound, LoaderCircle, MapPin, RefreshCw, ScanLine, ShieldAlert,
  ShieldCheck, UserRound, X,
} from 'lucide-react';
import TopBar from '@/components/TopBar';
import { useAuth } from '@/contexts/AuthContext';
import { createClient } from '@/lib/supabase/client';

type AccessLevel = 'athlete' | 'coach' | 'officiel' | 'staff' | 'volontaire' | 'media' | 'vip' | 'jury';
type ScanResult = 'granted' | 'denied';
type Badge = {
  id: string;
  holder_name: string;
  holder_email: string | null;
  access_level: AccessLevel;
  competition_id: string | null;
  competition_name: string | null;
  is_active: boolean;
  valid_from: string;
  valid_until: string | null;
  zone_access: string[] | null;
  scan_count: number;
  last_scanned_at: string | null;
  notes: string | null;
  category_name: string | null;
  tatami_number: number | null;
  schedule_time: string | null;
  athlete_license: string | null;
  club_name: string | null;
  club_id: string | null;
  club_link_status: 'verified' | 'unassigned' | 'needs_review';
};
type CompetitionOption = { id: string; name: string };
type ScanLog = {
  id: string;
  holder_name: string;
  access_level: AccessLevel;
  gate_name: string;
  scan_result: ScanResult | string;
  reason: string | null;
  scanned_at: string;
};
type Outcome = {
  kind: 'granted' | 'denied' | 'unknown' | 'error';
  title: string;
  detail: string;
  badge?: Badge;
  at: string;
};

const ACCESS_LABELS: Record<AccessLevel, string> = {
  athlete: 'Athlète', coach: 'Coach', officiel: 'Officiel', staff: 'Staff',
  volontaire: 'Volontaire', media: 'Média', vip: 'VIP', jury: 'Jury',
};
const BADGE_FIELDS = 'id, holder_name, holder_email, access_level, competition_id, competition_name, is_active, valid_from, valid_until, zone_access, scan_count, last_scanned_at, notes, category_name, tatami_number, schedule_time, athlete_license, club_name, club_id, club_link_status';
const dateTime = (value: string) => new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value));

export default function AccreditationScanPage() {
  const { user } = useAuth();
  const supabase = createClient();
  const [cameraOn, setCameraOn] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [manualToken, setManualToken] = useState('');
  const [gateName, setGateName] = useState('Entrée principale');
  const [zoneName, setZoneName] = useState('Entrée principale');
  const [competitionId, setCompetitionId] = useState('');
  const [competitions, setCompetitions] = useState<CompetitionOption[]>([]);
  const [competitionsError, setCompetitionsError] = useState('');
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [logs, setLogs] = useState<ScanLog[]>([]);
  const [logsLoading, setLogsLoading] = useState(true);
  const [logsError, setLogsError] = useState('');
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const trackEndedCleanupRef = useRef<(() => void) | null>(null);
  const frameRef = useRef<number | null>(null);
  const activeRef = useRef(false);
  const busyRef = useRef(false);
  const lastTokenRef = useRef({ token: '', at: 0 });
  const scanContextRef = useRef({ gateName, zoneName, competitionId });
  scanContextRef.current = { gateName, zoneName, competitionId };

  const loadLogs = useCallback(async () => {
    setLogsLoading(true);
    setLogsError('');
    const { data, error } = await supabase
      .from('accreditation_scan_logs')
      .select('id, holder_name, access_level, gate_name, scan_result, reason, scanned_at')
      .order('scanned_at', { ascending: false })
      .limit(12);
    if (error) {
      setLogsError(`Impossible de charger l’historique : ${error.message}`);
    } else {
      setLogs((data || []) as ScanLog[]);
    }
    setLogsLoading(false);
  }, [supabase]);

  useEffect(() => { void loadLogs(); }, [loadLogs]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const { data, error } = await supabase
        .from('competitions')
        .select('id, name')
        .order('date_start', { ascending: false })
        .limit(100);
      if (cancelled) return;
      if (error) setCompetitionsError(`Impossible de charger les compétitions : ${error.message}`);
      else setCompetitions((data || []) as CompetitionOption[]);
    })();
    return () => { cancelled = true; };
  }, [supabase]);

  const validateAndRecord = useCallback(async (rawToken: string) => {
    const token = rawToken.trim();
    if (!token || busyRef.current) return;
    const nowMs = Date.now();
    if (lastTokenRef.current.token === token && nowMs - lastTokenRef.current.at < 3500) return;
    busyRef.current = true;
    setBusy(true);
    lastTokenRef.current = { token, at: nowMs };
    const scannedAt = new Date().toISOString();
    const scanContext = scanContextRef.current;
    try {
      const { data: badge, error: lookupError } = await supabase
        .from('accreditation_badges')
        .select(BADGE_FIELDS)
        .eq('qr_token', token)
        .maybeSingle();
      if (lookupError) {
        setOutcome({ kind: 'error', title: 'Vérification impossible', detail: `Erreur de lecture : ${lookupError.message}`, at: scannedAt });
        return;
      }
      if (!badge) {
        setOutcome({ kind: 'unknown', title: 'Badge inconnu', detail: 'Aucune accréditation ne correspond à ce QR. Aucun accès accordé et aucun badge créé.', at: scannedAt });
        return;
      }

      const recognized = badge as Badge;
      const now = Date.now();
      let reason = '';
      if (!recognized.is_active) reason = 'Accréditation désactivée';
      else if (new Date(recognized.valid_from).getTime() > now) reason = `Valide à partir du ${dateTime(recognized.valid_from)}`;
      else if (recognized.valid_until && new Date(recognized.valid_until).getTime() < now) reason = `Accréditation expirée le ${dateTime(recognized.valid_until)}`;
      else if (recognized.competition_id && recognized.competition_id !== scanContext.competitionId) {
        reason = recognized.competition_name
          ? `Badge réservé à la compétition « ${recognized.competition_name} »`
          : 'Badge réservé à une autre compétition';
      } else if ((recognized.zone_access || []).length > 0 && !(recognized.zone_access || []).some((zone) => zone.trim().toLocaleLowerCase('fr') === scanContext.zoneName.trim().toLocaleLowerCase('fr'))) {
        reason = scanContext.zoneName.trim() ? `Zone non autorisée : ${scanContext.zoneName.trim()}` : 'Zone à vérifier';
      }
      const result: ScanResult = reason ? 'denied' : 'granted';
      const { error: logError } = await supabase.from('accreditation_scan_logs').insert({
        badge_id: recognized.id,
        holder_name: recognized.holder_name,
        access_level: recognized.access_level,
        gate_name: scanContext.gateName.trim() || 'Entrée principale',
        scan_result: result,
        reason: reason || null,
        scanned_by: user?.id || null,
        scanned_at: scannedAt,
      });
      if (logError) {
        setOutcome({
          kind: 'error',
          title: 'Décision non enregistrée',
          detail: `${reason || 'Le badge est valide pour cette zone.'} Aucun accès ne peut être confirmé : impossible d’écrire dans l’historique (${logError.message}).`,
          badge: recognized,
          at: scannedAt,
        });
        return;
      }

      const { data: updatedBadge, error: updateError } = await supabase.from('accreditation_badges')
        .update({ scan_count: (recognized.scan_count || 0) + 1, last_scanned_at: scannedAt })
        .eq('id', recognized.id)
        .select('id')
        .maybeSingle();

      const writeProblems = [
        !updatedBadge && !updateError ? 'Aucun badge mis à jour' : '',
        updateError ? `Compteur : ${updateError.message}` : '',
      ].filter(Boolean);
      setOutcome({
        kind: result,
        title: result === 'granted' ? 'Accès autorisé' : 'Accès refusé',
        detail: writeProblems.length ? `${reason || 'Accès autorisé.'} Enregistrement incomplet — ${writeProblems.join(' · ')}` : reason || 'Badge valide pour cette zone.',
        badge: recognized,
        at: scannedAt,
      });
      void loadLogs();
    } catch (error) {
      setOutcome({
        kind: 'error',
        title: 'Erreur de vérification',
        detail: error instanceof Error ? error.message : 'Une erreur inattendue est survenue.',
        at: scannedAt,
      });
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }, [loadLogs, supabase, user?.id]);

  const scanFrame = useCallback(() => {
    if (!activeRef.current) return;
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || video.readyState < HTMLMediaElement.HAVE_ENOUGH_DATA) {
      frameRef.current = requestAnimationFrame(scanFrame);
      return;
    }
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) {
      frameRef.current = requestAnimationFrame(scanFrame);
      return;
    }
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    context.drawImage(video, 0, 0, canvas.width, canvas.height);
    const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
    import('jsqr').then(({ default: jsQR }) => {
      if (!activeRef.current) return;
      const code = jsQR(pixels.data, pixels.width, pixels.height, { inversionAttempts: 'dontInvert' });
      if (code?.data && !busyRef.current) void validateAndRecord(code.data);
      if (activeRef.current) frameRef.current = requestAnimationFrame(scanFrame);
    }).catch(() => {
      if (activeRef.current) frameRef.current = requestAnimationFrame(scanFrame);
    });
  }, [validateAndRecord]);

  const stopCamera = useCallback(() => {
    activeRef.current = false;
    if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
    frameRef.current = null;
    trackEndedCleanupRef.current?.();
    trackEndedCleanupRef.current = null;
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    setCameraOn(false);
  }, []);

  const startCamera = useCallback(async () => {
    setCameraError('');
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError('La caméra nécessite un navigateur compatible et une connexion sécurisée (HTTPS).');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
      });
      streamRef.current = stream;
      const videoTrack = stream.getVideoTracks()[0];
      if (videoTrack) {
        const handleTrackEnded = () => {
          stopCamera();
          setCameraError('La caméra s’est arrêtée. Réactivez-la pour reprendre le scan.');
        };
        videoTrack.addEventListener('ended', handleTrackEnded, { once: true });
        trackEndedCleanupRef.current = () => videoTrack.removeEventListener('ended', handleTrackEnded);
      }
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      activeRef.current = true;
      setCameraOn(true);
      frameRef.current = requestAnimationFrame(scanFrame);
    } catch (error) {
      trackEndedCleanupRef.current?.();
      trackEndedCleanupRef.current = null;
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
      if (videoRef.current) videoRef.current.srcObject = null;
      const named = error instanceof Error ? error.name : '';
      setCameraError(named === 'NotAllowedError' || named === 'SecurityError'
        ? 'Accès caméra refusé. Autorisez la caméra dans les réglages du navigateur ou saisissez le code manuellement.'
        : named === 'NotFoundError'
          ? 'Aucune caméra détectée sur cet appareil.'
          : 'Impossible de démarrer la caméra. Vérifiez les permissions et réessayez.');
      setCameraOn(false);
    }
  }, [scanFrame, stopCamera]);

  useEffect(() => () => {
    activeRef.current = false;
    if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
    trackEndedCleanupRef.current?.();
    streamRef.current?.getTracks().forEach((track) => track.stop());
  }, []);

  const onManualSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (manualToken.trim()) {
      void validateAndRecord(manualToken);
      setManualToken('');
    }
  };

  const outcomeStyle = outcome?.kind === 'granted'
    ? 'border-emerald-300 bg-emerald-50 text-emerald-950'
    : outcome?.kind === 'denied' || outcome?.kind === 'unknown'
      ? 'border-rose-300 bg-rose-50 text-rose-950'
      : 'border-amber-300 bg-amber-50 text-amber-950';

  return (
    <div className="min-h-[100dvh] bg-slate-100 text-slate-900">
      <TopBar />
      <main className="mx-auto max-w-7xl px-4 pb-10 pt-5 sm:px-6 lg:px-8">
        <header className="mb-6 flex flex-col justify-between gap-4 border-b border-slate-200 pb-5 sm:flex-row sm:items-end">
          <div>
            <div className="mb-2 flex items-center gap-2 text-xs font-bold uppercase tracking-[0.18em] text-orange-700">
              <ScanLine size={15} aria-hidden="true" /> Contrôle d’accès · Jour J
            </div>
            <h1 className="text-2xl font-extrabold tracking-tight sm:text-3xl">Scanner les accréditations</h1>
            <p className="mt-1 max-w-xl text-sm text-slate-600">Vérifiez un badge, confirmez la zone et consignez chaque décision.</p>
          </div>
          <div className="inline-flex w-fit items-center gap-2 rounded-full border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-600">
            <span className={`h-2 w-2 rounded-full ${cameraOn ? 'bg-emerald-500' : 'bg-slate-300'}`} />
            {cameraOn ? 'Scanner actif' : 'Scanner en pause'}
          </div>
        </header>

        <div className="grid gap-5 lg:grid-cols-[minmax(0,1.35fr)_minmax(330px,0.85fr)]">
          <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm" aria-labelledby="scan-title">
            <div className="flex items-center justify-between border-b border-slate-200 px-4 py-4 sm:px-5">
              <div>
                <h2 id="scan-title" className="font-bold">Contrôle au point d’entrée</h2>
                <p className="mt-0.5 text-xs text-slate-500">Caméra arrière ou saisie du jeton QR</p>
              </div>
              <div className="rounded-lg bg-orange-50 p-2 text-orange-700"><ShieldCheck size={20} aria-hidden="true" /></div>
            </div>

            <div className="grid gap-4 p-4 sm:p-5">
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                <label className="block text-xs font-bold text-slate-700">
                  <span className="mb-1.5 flex items-center gap-1.5"><DoorOpen size={14} /> Point d’entrée / portail</span>
                  <input data-testid="input-gate-name" value={gateName} onChange={(e) => setGateName(e.target.value)} maxLength={80} className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2.5 text-sm font-medium outline-none transition focus:border-orange-500 focus:ring-2 focus:ring-orange-100" aria-label="Nom du point d’entrée" />
                </label>
                <label className="block text-xs font-bold text-slate-700">
                  <span className="mb-1.5 flex items-center gap-1.5"><BadgeCheck size={14} /> Compétition</span>
                  <select data-testid="select-competition" value={competitionId} onChange={(e) => setCompetitionId(e.target.value)} className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2.5 text-sm font-medium outline-none transition focus:border-orange-500 focus:ring-2 focus:ring-orange-100" aria-label="Compétition en cours">
                    <option value="">Badge général ou choisir une compétition</option>
                    {competitions.map((competition) => <option key={competition.id} value={competition.id}>{competition.name}</option>)}
                  </select>
                </label>
                <label className="block text-xs font-bold text-slate-700">
                  <span className="mb-1.5 flex items-center gap-1.5"><MapPin size={14} /> Zone contrôlée</span>
                  <input data-testid="input-zone-name" value={zoneName} onChange={(e) => setZoneName(e.target.value)} maxLength={80} className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2.5 text-sm font-medium outline-none transition focus:border-orange-500 focus:ring-2 focus:ring-orange-100" aria-label="Zone contrôlée pour validation" />
                </label>
              </div>
              {competitionsError && <p role="alert" className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">{competitionsError}</p>}

              <div className="relative flex min-h-[220px] items-center justify-center overflow-hidden rounded-xl bg-slate-950 sm:min-h-[290px]">
                <video ref={videoRef} muted playsInline aria-label="Aperçu caméra pour scanner un badge QR" className={`absolute inset-0 h-full w-full object-cover ${cameraOn ? 'block' : 'hidden'}`} />
                <canvas ref={canvasRef} className="hidden" aria-hidden="true" />
                {!cameraOn && (
                  <div className="relative z-10 flex max-w-xs flex-col items-center px-5 text-center text-white">
                    <div className="mb-3 rounded-2xl border border-white/15 bg-white/10 p-4 text-orange-300"><Camera size={27} aria-hidden="true" /></div>
                    <p className="font-bold">Caméra prête à démarrer</p>
                    <p className="mt-1 text-xs leading-relaxed text-slate-300">Placez le QR dans le cadre. Le résultat apparaît dès la lecture.</p>
                  </div>
                )}
                {cameraOn && <div className="pointer-events-none absolute inset-[14%] z-10 rounded-2xl border-2 border-orange-400/90 shadow-[0_0_0_999px_rgba(2,6,23,0.24)]"><span className="absolute left-1/2 top-0 -translate-x-1/2 -translate-y-1/2 rounded-full bg-orange-500 px-3 py-1 text-[10px] font-bold uppercase tracking-widest text-white">Aligner le QR</span></div>}
                {busy && <div className="absolute inset-0 z-20 flex items-center justify-center bg-slate-950/65 text-white"><LoaderCircle className="animate-spin" size={24} /><span className="ml-2 text-sm font-semibold">Vérification…</span></div>}
              </div>

              <div className="flex flex-col gap-2 sm:flex-row">
                {cameraOn ? (
                  <button type="button" data-testid="button-stop-camera" onClick={stopCamera} className="inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 text-sm font-bold text-slate-700 transition hover:bg-slate-50">
                    <CameraOff size={17} /> Arrêter la caméra
                  </button>
                ) : (
                  <button type="button" data-testid="button-start-camera" onClick={() => void startCamera()} disabled={busy} className="inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 text-sm font-bold text-white transition hover:bg-slate-800 disabled:opacity-50">
                    <Camera size={17} /> Activer la caméra
                  </button>
                )}
                <form onSubmit={onManualSubmit} className="flex flex-1 gap-2">
                  <label className="sr-only" htmlFor="manual-token">Jeton QR</label>
                  <input id="manual-token" data-testid="input-manual-token" value={manualToken} onChange={(e) => setManualToken(e.target.value)} placeholder="Saisir le jeton QR" autoComplete="off" className="min-w-0 flex-1 rounded-xl border border-slate-300 bg-slate-50 px-3 text-sm outline-none focus:border-orange-500 focus:ring-2 focus:ring-orange-100" />
                  <button type="submit" data-testid="button-validate-token" disabled={busy || !manualToken.trim()} aria-label="Vérifier le jeton QR" className="inline-flex min-h-12 min-w-12 items-center justify-center gap-2 rounded-xl bg-orange-600 px-4 text-sm font-bold text-white transition hover:bg-orange-700 disabled:cursor-not-allowed disabled:opacity-50">
                    <KeyRound size={16} /><span className="hidden sm:inline">Vérifier</span>
                  </button>
                </form>
              </div>
              {cameraError && <p role="alert" data-testid="status-camera-error" className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900"><AlertCircle size={17} className="mt-0.5 shrink-0" />{cameraError}</p>}
            </div>
          </section>

          <section className="flex flex-col gap-5" aria-label="Résultat et historique de contrôle">
            <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
              <div className="flex items-center justify-between border-b border-slate-200 px-4 py-4">
                <div>
                  <h2 className="font-bold">Dernier contrôle</h2>
                  <p className="mt-0.5 text-xs text-slate-500">Retour immédiat pour l’équipe d’accueil</p>
                </div>
                <span className="rounded-lg bg-slate-100 p-2 text-slate-600"><Clock3 size={18} /></span>
              </div>
              <div aria-live="assertive" aria-atomic="true" data-testid="status-scan-outcome" className="p-4">
                {!outcome ? (
                  <div className="flex min-h-36 flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-slate-50 px-5 text-center">
                    <ScanLine className="mb-2 text-slate-400" size={24} />
                    <p className="text-sm font-semibold text-slate-700">En attente d’un badge</p>
                    <p className="mt-1 text-xs text-slate-500">Le statut sera affiché ici, clairement et sans délai.</p>
                  </div>
                ) : (
                  <div className={`rounded-xl border p-4 ${outcomeStyle}`}>
                    <div className="flex items-start gap-3">
                      <span className="rounded-full bg-white/75 p-2">
                        {outcome.kind === 'granted' ? <Check size={21} /> : outcome.kind === 'denied' || outcome.kind === 'unknown' ? <X size={21} /> : <AlertCircle size={21} />}
                      </span>
                      <div className="min-w-0 flex-1">
                        <h3 className="text-lg font-extrabold leading-tight">{outcome.title}</h3>
                        <p className="mt-1 text-sm leading-relaxed">{outcome.detail}</p>
                      </div>
                    </div>
                    {outcome.badge && (
                      <div className="mt-4 border-t border-current/15 pt-3">
                        <div className="flex items-center gap-2">
                          <UserRound size={17} />
                          <p className="truncate font-bold">{outcome.badge.holder_name}</p>
                        </div>
                        <p className="mt-1 pl-6 text-sm font-semibold">{ACCESS_LABELS[outcome.badge.access_level] || outcome.badge.access_level}</p>
                        <div className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2 text-xs">
                          {outcome.badge.competition_name && <p className="col-span-2"><span className="font-bold">Compétition</span> · {outcome.badge.competition_name}</p>}
                          {outcome.badge.club_name && <p className="col-span-2"><span className="font-bold">Club</span> · {outcome.badge.club_name}</p>}
                          {outcome.badge.athlete_license && <p><span className="font-bold">Licence</span> · {outcome.badge.athlete_license}</p>}
                          {outcome.badge.category_name && <p><span className="font-bold">Catégorie</span> · {outcome.badge.category_name}</p>}
                          {outcome.badge.tatami_number !== null && <p><span className="font-bold">Tatami</span> · {outcome.badge.tatami_number}</p>}
                          {outcome.badge.schedule_time && <p><span className="font-bold">Horaire</span> · {outcome.badge.schedule_time}</p>}
                        </div>
                        {outcome.badge.club_link_status !== 'verified' && (
                          <p className="mt-3 rounded-lg border border-amber-300/50 bg-amber-100/60 px-3 py-2 text-xs font-semibold">
                            {outcome.badge.club_link_status === 'unassigned'
                              ? 'Badge explicitement classé sans club.'
                              : 'Rattachement au club à vérifier. Ce badge reste inaccessible aux comptes club.'}
                          </p>
                        )}
                      </div>
                    )}
                    <p className="mt-3 text-[11px] font-medium opacity-75">{dateTime(outcome.at)}</p>
                  </div>
                )}
              </div>
            </div>

            <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
              <div className="flex items-center justify-between border-b border-slate-200 px-4 py-4">
                <div className="flex items-center gap-2">
                  <History size={17} className="text-slate-500" />
                  <div><h2 className="font-bold">Contrôles récents</h2><p className="mt-0.5 text-xs text-slate-500">Derniers passages enregistrés</p></div>
                </div>
                <button type="button" data-testid="button-refresh-logs" onClick={() => void loadLogs()} disabled={logsLoading} aria-label="Actualiser l’historique" className="inline-flex min-h-10 min-w-10 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 disabled:opacity-50">
                  <RefreshCw size={16} className={logsLoading ? 'animate-spin' : ''} />
                </button>
              </div>
              <div className="divide-y divide-slate-100">
                {logsLoading ? (
                  <div className="space-y-3 p-4" aria-label="Chargement de l’historique">
                    {[1, 2, 3].map((item) => <div key={item} className="h-11 animate-pulse rounded-lg bg-slate-100" />)}
                  </div>
                ) : logsError ? (
                  <div className="p-4">
                    <p role="alert" className="flex gap-2 text-sm text-rose-700"><AlertCircle size={16} className="shrink-0" />{logsError}</p>
                    <button type="button" onClick={() => void loadLogs()} className="mt-2 text-xs font-bold text-orange-700 underline underline-offset-2">Réessayer</button>
                  </div>
                ) : logs.length === 0 ? (
                  <div className="flex min-h-24 flex-col items-center justify-center px-4 py-5 text-center">
                    <BadgeCheck size={21} className="mb-1 text-slate-400" />
                    <p className="text-sm font-semibold text-slate-700">Aucun contrôle enregistré</p>
                    <p className="mt-1 text-xs text-slate-500">Les décisions prises à ce point d’entrée apparaîtront ici.</p>
                  </div>
                ) : logs.map((log) => {
                  const allowed = log.scan_result === 'granted';
                  return (
                    <div key={log.id} data-testid={`row-scan-log-${log.id}`} className="flex items-start gap-3 px-4 py-3">
                      <span className={`mt-0.5 rounded-full p-1.5 ${allowed ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-700'}`}>
                        {allowed ? <Check size={14} /> : <ShieldAlert size={14} />}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5">
                          <p className="truncate text-sm font-bold">{log.holder_name}</p>
                          <span className={`text-[10px] font-extrabold uppercase tracking-wider ${allowed ? 'text-emerald-700' : 'text-rose-700'}`}>{allowed ? 'Autorisé' : 'Refusé'}</span>
                        </div>
                        <p className="mt-0.5 truncate text-xs text-slate-500">{ACCESS_LABELS[log.access_level] || log.access_level} · {log.gate_name}</p>
                        <p className="mt-1 text-[11px] text-slate-400">{dateTime(log.scanned_at)}{log.reason ? ` · ${log.reason}` : ''}</p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}
