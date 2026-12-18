'use client';

import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import {
  AlertCircle, ArrowLeft, Camera, CameraOff, Check, Clock3, DoorOpen,
  History, LoaderCircle, QrCode, ScanLine, ShieldAlert, ShieldCheck,
} from 'lucide-react';
import TopBar from '@/components/TopBar';
import { useAuth } from '@/contexts/AuthContext';
import type { FederationRole } from '@/contexts/AuthContext';
import { useClubGuard } from '@/hooks/useClubGuard';
import { createClient } from '@/lib/supabase/client';

type AccessDecision = 'granted' | 'denied' | 'unknown' | 'error';
type AccessResult = {
  kind: AccessDecision;
  title: string;
  detail: string;
  holderName?: string | null;
  scannedAt: string;
};
type ScanLog = {
  id: string;
  holder_name: string;
  gate_name: string;
  decision: 'granted' | 'denied';
  reason: string | null;
  scanned_at: string;
};
type RpcResult = {
  decision: 'granted' | 'denied';
  title: string;
  detail: string;
  holder_name?: string | null;
  scanned_at: string;
};

const CLUB_ONLY_ROLES: FederationRole[] = ['club'];
const dateTime = (value: string) => new Intl.DateTimeFormat('fr-FR', {
  day: '2-digit',
  month: 'long',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
}).format(new Date(value));

export default function ClubAccessScanPage() {
  const { user, profile, loading: authLoading } = useAuth();
  const { isAuthorized, isLoading: guardLoading } = useClubGuard(CLUB_ONLY_ROLES);
  const supabase = createClient();
  const userId = user?.id ?? null;
  const hasUser = userId !== null;
  const [cameraOn, setCameraOn] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [manualToken, setManualToken] = useState('');
  const [gateName, setGateName] = useState('Entrée du club');
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<AccessResult | null>(null);
  const [logs, setLogs] = useState<ScanLog[]>([]);
  const [logsLoading, setLogsLoading] = useState(true);
  const [logsError, setLogsError] = useState('');
  const [clubName, setClubName] = useState('');
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const frameRef = useRef<number | null>(null);
  const trackEndedCleanupRef = useRef<(() => void) | null>(null);
  const activeRef = useRef(false);
  const busyRef = useRef(false);
  const lastTokenRef = useRef({ token: '', at: 0 });
  const gateRef = useRef(gateName);
  const sessionKey = `${userId ?? ''}:${profile?.clubId ?? ''}:${profile?.role ?? ''}`;
  const sessionKeyRef = useRef(sessionKey);
  gateRef.current = gateName;

  const loadLogs = useCallback(async () => {
    const requestSessionKey = sessionKeyRef.current;
    setLogsLoading(true);
    setLogsError('');
    try {
      const { data, error } = await supabase
        .from('club_member_access_badge_scans')
        .select('id,holder_name,gate_name,decision,reason,scanned_at')
        .order('scanned_at', { ascending: false })
        .limit(15);
      if (sessionKeyRef.current !== requestSessionKey) return;
      if (error) {
        setLogs([]);
        setLogsError(`Impossible de charger l’historique des scans : ${error.message}`);
      } else {
        setLogs((data || []) as ScanLog[]);
      }
    } catch (cause) {
      if (sessionKeyRef.current !== requestSessionKey) return;
      setLogs([]);
      setLogsError(cause instanceof Error
        ? `Impossible de charger l’historique des scans : ${cause.message}`
        : 'Impossible de charger l’historique des scans.');
    } finally {
      if (sessionKeyRef.current === requestSessionKey) setLogsLoading(false);
    }
  }, [supabase]);

  const validateAndRecord = useCallback(async (rawToken: string) => {
    const token = rawToken.trim();
    if (!token || busyRef.current) return;
    const requestSessionKey = sessionKeyRef.current;
    const now = Date.now();
    if (lastTokenRef.current.token === token && now - lastTokenRef.current.at < 3500) return;
    busyRef.current = true;
    setBusy(true);
    lastTokenRef.current = { token, at: now };
    try {
      const { data, error } = await supabase.rpc('ap_check_club_member_access_badge', {
        p_qr_token: token,
        p_gate_name: gateRef.current.trim() || 'Entrée du club',
      });
      if (error) throw error;
      if (sessionKeyRef.current !== requestSessionKey) return;
      const result = data as RpcResult;
      if (!result || !['granted', 'denied'].includes(result.decision)) {
        throw new Error('Le serveur a renvoyé une décision invalide.');
      }
      const kind: AccessDecision = result.decision === 'granted'
        ? 'granted'
        : result.title?.toLocaleLowerCase('fr').includes('inconnu') ? 'unknown' : 'denied';
      setOutcome({
        kind,
        title: result.title || (kind === 'granted' ? 'Accès autorisé' : 'Accès refusé'),
        detail: result.detail || 'Aucun accès confirmé.',
        holderName: result.holder_name || null,
        scannedAt: result.scanned_at || new Date().toISOString(),
      });
      void loadLogs();
    } catch (cause) {
      if (sessionKeyRef.current !== requestSessionKey) return;
      setOutcome({
        kind: 'error',
        title: 'Vérification impossible',
        detail: cause instanceof Error
          ? `${cause.message} Aucun accès ne peut être confirmé.`
          : 'Erreur inattendue. Aucun accès ne peut être confirmé.',
        scannedAt: new Date().toISOString(),
      });
    } finally {
      if (sessionKeyRef.current === requestSessionKey) {
        busyRef.current = false;
        setBusy(false);
      }
    }
  }, [loadLogs, supabase]);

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

  useEffect(() => {
    if (sessionKeyRef.current === sessionKey) return;
    sessionKeyRef.current = sessionKey;
    stopCamera();
    busyRef.current = false;
    lastTokenRef.current = { token: '', at: 0 };
    setBusy(false);
    setCameraError('');
    setManualToken('');
    setOutcome(null);
    setLogs([]);
    setLogsError('');
    setClubName('');
    setLogsLoading(hasUser);
  }, [hasUser, sessionKey, stopCamera]);

  useEffect(() => {
    if (authLoading || guardLoading) return;
    if (!userId) {
      setLogsLoading(false);
      return;
    }

    const requestSessionKey = sessionKeyRef.current;
    void loadLogs();
    void (async () => {
      try {
        const result = profile?.clubId
          ? await supabase.from('clubs').select('name').eq('id', profile.clubId).maybeSingle()
          : await supabase.from('clubs').select('name').eq('created_by', userId).limit(2);
        if (sessionKeyRef.current !== requestSessionKey) return;
        if (result.error || !result.data) {
          setClubName('');
        } else {
          setClubName(Array.isArray(result.data)
            ? result.data.length === 1 ? result.data[0].name : ''
            : result.data.name || '');
        }
      } catch {
        if (sessionKeyRef.current !== requestSessionKey) return;
        setClubName('');
      }
    })();
  }, [authLoading, guardLoading, loadLogs, profile?.clubId, supabase, userId]);

  const startCamera = useCallback(async () => {
    const requestSessionKey = sessionKeyRef.current;
    let requestedStream: MediaStream | null = null;
    setCameraError('');
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError('La caméra nécessite un navigateur compatible et une connexion sécurisée (HTTPS).');
      return;
    }
    try {
      requestedStream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
      });
      if (sessionKeyRef.current !== requestSessionKey) {
        requestedStream.getTracks().forEach((track) => track.stop());
        return;
      }
      streamRef.current = requestedStream;
      const track = requestedStream.getVideoTracks()[0];
      if (track) {
        const handleEnded = () => {
          stopCamera();
          setCameraError('La caméra s’est arrêtée. Réactivez-la pour reprendre le scan.');
        };
        track.addEventListener('ended', handleEnded, { once: true });
        trackEndedCleanupRef.current = () => track.removeEventListener('ended', handleEnded);
      }
      if (videoRef.current) {
        videoRef.current.srcObject = requestedStream;
        await videoRef.current.play();
      }
      if (sessionKeyRef.current !== requestSessionKey) {
        if (streamRef.current === requestedStream) stopCamera();
        return;
      }
      activeRef.current = true;
      setCameraOn(true);
      frameRef.current = requestAnimationFrame(scanFrame);
    } catch (cause) {
      if (requestedStream && streamRef.current === requestedStream) {
        trackEndedCleanupRef.current?.();
        trackEndedCleanupRef.current = null;
        requestedStream.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
        if (videoRef.current?.srcObject === requestedStream) videoRef.current.srcObject = null;
      }
      if (sessionKeyRef.current !== requestSessionKey) return;
      const errorName = cause instanceof Error ? cause.name : '';
      setCameraError(errorName === 'NotAllowedError' || errorName === 'SecurityError'
        ? 'Accès caméra refusé. Autorisez la caméra ou saisissez le code du QR manuellement.'
        : errorName === 'NotFoundError'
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
    if (!manualToken.trim()) return;
    void validateAndRecord(manualToken);
    setManualToken('');
  };

  if (authLoading || guardLoading) {
    return <div className="min-h-screen bg-slate-50"><TopBar /><div className="flex min-h-[50vh] items-center justify-center"><LoaderCircle className="h-8 w-8 animate-spin text-primary" /></div></div>;
  }
  if (!isAuthorized) return null;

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
            <a href="/club-access-badges" className="mb-2 inline-flex items-center gap-1.5 text-xs font-bold text-slate-500 hover:text-primary"><ArrowLeft size={14} /> Gestion des badges</a>
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.18em] text-orange-700"><ScanLine size={15} /> Contrôle d’accès club</div>
            <h1 className="mt-1 text-2xl font-extrabold tracking-tight sm:text-3xl">Scanner un badge membre</h1>
            <p className="mt-1 max-w-xl text-sm text-slate-600">{clubName || 'Votre club'} · Décision basée sur le statut d’adhésion actuel.</p>
          </div>
          <div className="inline-flex w-fit items-center gap-2 rounded-full border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-600">
            <span className={`h-2 w-2 rounded-full ${cameraOn ? 'bg-emerald-500' : 'bg-slate-300'}`} />
            {cameraOn ? 'Caméra active' : 'Caméra en pause'}
          </div>
        </header>

        <div className="grid gap-5 lg:grid-cols-[minmax(0,1.35fr)_minmax(330px,0.85fr)]">
          <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="flex items-center justify-between border-b border-slate-200 px-4 py-4 sm:px-5">
              <div><h2 className="font-bold">Contrôle au point d’entrée</h2><p className="mt-0.5 text-xs text-slate-500">Scannez le QR du badge A6 ou saisissez son code.</p></div>
              <span className="rounded-full bg-primary-50 px-2.5 py-1 text-xs font-bold text-primary">Membres du club</span>
            </div>
            <div className="grid gap-5 p-4 sm:p-5">
              <div className="relative overflow-hidden rounded-2xl bg-slate-950">
                <video ref={videoRef} className={`aspect-video w-full object-cover ${cameraOn ? '' : 'hidden'}`} muted playsInline />
                {!cameraOn && <div className="flex aspect-video flex-col items-center justify-center gap-3 text-slate-400"><Camera size={34} /><p className="text-sm">Activez la caméra pour scanner un badge</p></div>}
                <canvas ref={canvasRef} className="hidden" />
                {cameraOn && <div className="pointer-events-none absolute inset-0 grid place-items-center"><div className="h-44 w-44 rounded-2xl border-2 border-emerald-400 shadow-[0_0_0_999px_rgba(0,0,0,0.24)]" /></div>}
              </div>
              <div className="flex flex-wrap gap-2">
                {!cameraOn
                  ? <button type="button" onClick={() => void startCamera()} className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-white hover:bg-primary-600"><Camera size={17} /> Activer la caméra</button>
                  : <button type="button" onClick={stopCamera} className="inline-flex items-center gap-2 rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-bold text-slate-700 hover:bg-slate-50"><CameraOff size={17} /> Arrêter le scan</button>}
                {busy && <span className="inline-flex items-center gap-2 text-sm font-semibold text-slate-500"><LoaderCircle size={16} className="animate-spin" /> Vérification…</span>}
              </div>
              {cameraError && <p role="alert" className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900"><AlertCircle size={17} className="mt-0.5 shrink-0" />{cameraError}</p>}

              <form onSubmit={onManualSubmit} className="grid gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
                <label className="text-xs font-semibold text-slate-700">Code QR
                  <input value={manualToken} onChange={(event) => setManualToken(event.target.value)} placeholder="Collez ou saisissez le jeton" autoComplete="off" className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm font-mono" />
                </label>
                <label className="text-xs font-semibold text-slate-700">Point d’entrée
                  <input value={gateName} onChange={(event) => setGateName(event.target.value)} maxLength={80} className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm" />
                </label>
                <button type="submit" disabled={busy || !manualToken.trim()} className="inline-flex items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-bold text-white hover:bg-slate-700 disabled:opacity-50"><QrCode size={16} /> Vérifier</button>
              </form>

              {outcome && (
                <div role="status" aria-live="polite" className={`rounded-2xl border p-4 ${outcomeStyle}`}>
                  <div className="flex items-start gap-3">
                    {outcome.kind === 'granted' ? <ShieldCheck size={22} className="mt-0.5 shrink-0" /> : <ShieldAlert size={22} className="mt-0.5 shrink-0" />}
                    <div className="min-w-0 flex-1">
                      <p className="font-extrabold">{outcome.title}</p>
                      {outcome.holderName && <p className="mt-1 font-semibold">{outcome.holderName}</p>}
                      <p className="mt-1 text-sm">{outcome.detail}</p>
                      <p className="mt-2 text-xs opacity-70">{dateTime(outcome.scannedAt)}</p>
                    </div>
                    {outcome.kind === 'granted' ? <Check size={20} /> : <DoorOpen size={20} />}
                  </div>
                </div>
              )}
            </div>
          </section>

          <aside className="space-y-5">
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="mb-3 flex items-center gap-2"><History size={18} className="text-primary" /><h2 className="font-bold">Scans récents</h2></div>
              {logsError ? <p role="alert" className="text-sm text-rose-700">{logsError}</p>
                : logsLoading ? <div className="flex justify-center py-8"><LoaderCircle className="animate-spin text-primary" /></div>
                  : logs.length === 0 ? <p className="py-6 text-center text-sm text-slate-500">Aucun scan enregistré.</p>
                    : <ul className="divide-y divide-slate-100">{logs.map((log) => (
                      <li key={log.id} className="flex items-start gap-3 py-3">
                        <span className={`mt-0.5 rounded-full p-1.5 ${log.decision === 'granted' ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-700'}`}>
                          {log.decision === 'granted' ? <ShieldCheck size={15} /> : <ShieldAlert size={15} />}
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-bold text-slate-800">{log.holder_name}</p>
                          <p className="mt-0.5 text-xs text-slate-500">{log.gate_name}{log.reason ? ` · ${log.reason}` : ''}</p>
                          <p className="mt-1 flex items-center gap-1 text-[10px] text-slate-400"><Clock3 size={11} />{dateTime(log.scanned_at)}</p>
                        </div>
                        <span className={`text-[10px] font-extrabold uppercase ${log.decision === 'granted' ? 'text-emerald-700' : 'text-rose-700'}`}>{log.decision === 'granted' ? 'Autorisé' : 'Refusé'}</span>
                      </li>
                    ))}</ul>}
              {!logsLoading && !logsError && <button type="button" onClick={() => void loadLogs()} className="mt-3 w-full rounded-lg border border-slate-200 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50">Actualiser l’historique</button>}
            </section>
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <h2 className="font-bold text-slate-900">Règles de décision</h2>
              <ul className="mt-3 space-y-2.5 text-sm text-slate-600">
                <li className="flex gap-2"><Check size={16} className="mt-0.5 shrink-0 text-emerald-600" />Seule une adhésion active du club est autorisée.</li>
                <li className="flex gap-2"><ShieldAlert size={16} className="mt-0.5 shrink-0 text-rose-600" />Un QR inconnu, révoqué ou appartenant à un autre club est refusé.</li>
                <li className="flex gap-2"><History size={16} className="mt-0.5 shrink-0 text-slate-500" />Chaque décision est inscrite dans l’historique séparé du club.</li>
              </ul>
            </section>
          </aside>
        </div>
      </main>
    </div>
  );
}
