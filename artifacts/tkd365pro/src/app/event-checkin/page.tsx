'use client';
import React, { useState, useEffect, useRef, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { ToastContainer, useToast } from '@/components/ui/Toast';
import { QRCodeSVG } from 'qrcode.react';
import {
  QrCode, Camera, CameraOff, Search, CheckCircle2, XCircle, Clock,
  User, Hash, Building2, Award, LogOut, List, RefreshCw,
  ChevronDown, CalendarDays, Loader2, AlertCircle, ScanLine, UserCheck,
  Filter
} from 'lucide-react';

export const dynamic = 'force-dynamic';

// ─── Types ────────────────────────────────────────────────────────────────────

interface TkdEvent {
  id: string;
  title: string;
  event_type: string;
  date_start: string;
  venue?: string;
  city?: string;
}

interface Athlete {
  id: string;
  name: string;
  license_no: string;
  club: string;
  belt: string;
  status: string;
}

type CheckinRole = 'athlete' | 'coach' | 'officiel';

interface CheckinHolder {
  id: string | null;
  name: string;
  license_no: string | null;
  club: string | null;
  belt: string | null;
  status: string | null;
  holder_role: CheckinRole;
  badge_id: string | null;
}

interface CheckinRecord {
  id: string;
  athlete_id: string | null;
  athlete_name: string;
  license_no: string | null;
  club: string | null;
  belt: string | null;
  holder_role: CheckinRole;
  badge_id: string | null;
  checkin_method: string;
  checkin_at: string;
  checkout_at: string | null;
  session_label: string | null;
  notes: string | null;
  event_id: string | null;
}

const SESSION_LABELS = ['Pesée', 'Accréditation', 'Compétition', 'Formation', 'Passage de Grade', 'Général'];

const BELT_COLORS: Record<string, string> = {
  blanche: 'bg-gray-100 text-gray-700',
  jaune: 'bg-yellow-100 text-yellow-700',
  orange: 'bg-orange-100 text-orange-700',
  verte: 'bg-green-100 text-green-700',
  bleue: 'bg-blue-100 text-blue-700',
  rouge: 'bg-red-100 text-red-700',
  '1dan': 'bg-gray-900 text-white',
  '2dan': 'bg-gray-900 text-white',
  '3dan': 'bg-gray-900 text-white',
  '4dan': 'bg-gray-900 text-white',
  '5dan': 'bg-gray-900 text-white',
  '6dan': 'bg-gray-900 text-white',
};

// ─── Component ────────────────────────────────────────────────────────────────

export default function EventCheckinPage() {
  const { user } = useAuth();
  const { toasts, removeToast, success: toastSuccess, error: toastError } = useToast();
  const supabase = createClient();

  // Event selection
  const [events, setEvents] = useState<TkdEvent[]>([]);
  const [selectedEvent, setSelectedEvent] = useState<TkdEvent | null>(null);
  const [sessionLabel, setSessionLabel] = useState('Général');
  const [eventsLoading, setEventsLoading] = useState(true);

  // Scanner state
  const [scannerActive, setScannerActive] = useState(false);
  const [scannerError, setScannerError] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const animFrameRef = useRef<number | null>(null);
  const scanCooldownRef = useRef(false);
  const scannerActiveRef = useRef(false);

  // Manual search
  const [manualQuery, setManualQuery] = useState('');
  const [searchResults, setSearchResults] = useState<Athlete[]>([]);
  const [searchLoading, setSearchLoading] = useState(false);

  // Verification modal
  const [verifyHolder, setVerifyHolder] = useState<CheckinHolder | null>(null);
  const [verifyMethod, setVerifyMethod] = useState<'qr' | 'manual'>('manual');
  const [verifyLoading, setVerifyLoading] = useState(false);
  const [verifyNotes, setVerifyNotes] = useState('');

  // Attendance log
  const [checkins, setCheckins] = useState<CheckinRecord[]>([]);
  const [checkinsLoading, setCheckinsLoading] = useState(false);
  const [activeTab, setActiveTab] = useState<'scanner' | 'log'>('scanner');
  const [filterSession, setFilterSession] = useState('all');

  // ─── Load events ────────────────────────────────────────────────────────────

  useEffect(() => {
    loadEvents();
  }, []);

  const loadEvents = async () => {
    setEventsLoading(true);
    try {
      const { data, error } = await supabase
        .from('tkd_events')
        .select('id, title, event_type, date_start, venue, city')
        .in('event_status', ['publié', 'en cours'])
        .order('date_start', { ascending: true })
        .limit(20);
      if (error) { console.log('Events load error:', error.message); return; }
      setEvents(data || []);
    } finally {
      setEventsLoading(false);
    }
  };

  // ─── Load checkins ───────────────────────────────────────────────────────────

  const loadCheckins = useCallback(async () => {
    if (!selectedEvent) return;
    setCheckinsLoading(true);
    try {
      let query = supabase
        .from('event_checkins')
        .select('*')
        .eq('event_id', selectedEvent.id)
        .order('checkin_at', { ascending: false })
        .limit(100);
      if (filterSession !== 'all') query = query.eq('session_label', filterSession);
      const { data, error } = await query;
      if (error) { console.log('Checkins load error:', error.message); return; }
      setCheckins(data || []);
    } finally {
      setCheckinsLoading(false);
    }
  }, [selectedEvent, filterSession]);

  useEffect(() => {
    loadCheckins();
  }, [loadCheckins]);

  // ─── QR Scanner ─────────────────────────────────────────────────────────────

  const stopScanner = useCallback(() => {
    scannerActiveRef.current = false;
    scanCooldownRef.current = false;
    if (animFrameRef.current !== null) {
      cancelAnimationFrame(animFrameRef.current);
      animFrameRef.current = null;
    }
    streamRef.current?.getTracks().forEach(track => track.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    setScannerActive(false);
  }, []);

  const handleQRResult = useCallback(async (qrData: string) => {
    const raw = qrData.trim();
    if (!raw) return;

    stopScanner();
    let licenseNo = '';
    let athleteId = '';
    let badgeToken = '';
    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        licenseNo = parsed.license_no || parsed.license || parsed.athlete_license || parsed.licenseNo || '';
        athleteId = parsed.athlete_id || parsed.athleteId || parsed.id || '';
        badgeToken = parsed.qr_token || parsed.token || '';
      }
    } catch {
      // Un QR de licence peut contenir directement le numéro.
    }

    if (badgeToken || (!licenseNo && !athleteId)) {
      const { data: badge, error: badgeError } = await supabase
        .from('accreditation_badges')
        .select('access_level, is_active, valid_from, valid_until')
        .eq('qr_token', badgeToken || raw)
        .maybeSingle();
      if (badgeError) {
        toastError(`Vérification du badge impossible : ${badgeError.message}`);
        return;
      }
      if (badge) {
        if (!['athlete', 'coach', 'officiel'].includes(badge.access_level)) {
          toastError('Seuls les badges d’athlète, de coach et d’officiel peuvent être pointés ici.');
          return;
        }
        if (!badge.is_active) {
          toastError('Ce badge est désactivé.');
          return;
        }
        const now = Date.now();
        if (new Date(badge.valid_from).getTime() > now) {
          toastError('Ce badge n’est pas encore valide.');
          return;
        }
        if (badge.valid_until && new Date(badge.valid_until).getTime() < now) {
          toastError('Ce badge a expiré.');
          return;
        }
        // Live schema check: tkd_events has no competition_id column or FK to
        // competitions, so this event cannot be matched to the badge scope.
        toastError(`Impossible de vérifier ce badge pour « ${selectedEvent?.title || 'cet événement'} » : les événements ne sont pas reliés aux compétitions dans la base. Scannez un QR de licence ou utilisez la recherche manuelle.`);
        return;
      } else if (badgeToken) {
        toastError('Badge d’accréditation introuvable.');
        return;
      }
    }

    if (!licenseNo && !athleteId) licenseNo = raw;

    let athleteQuery = supabase
      .from('athletes')
      .select('id, name, license_no, club, belt, status');
    athleteQuery = licenseNo
      ? athleteQuery.eq('license_no', licenseNo)
      : athleteQuery.eq('id', athleteId);
    let athleteResult = await athleteQuery.maybeSingle();
    if (!athleteResult.error && !athleteResult.data && athleteId && !licenseNo) {
      athleteResult = await supabase
        .from('athletes')
        .select('id, name, license_no, club, belt, status')
        .eq('license_no', athleteId)
        .maybeSingle();
    }
    const { data, error } = athleteResult;

    if (error) {
      toastError(`Recherche de l’athlète impossible : ${error.message}`);
      return;
    }
    if (!data) {
      toastError(`Aucun athlète ni badge valide ne correspond à ${licenseNo || athleteId}.`);
      return;
    }
    if (data.status !== 'actif') {
      toastError(`${data.name} n’est pas actif et ne peut pas être pointé.`);
      return;
    }
    setVerifyHolder({
      id: data.id,
      name: data.name,
      license_no: data.license_no,
      club: data.club,
      belt: data.belt,
      status: data.status,
      holder_role: 'athlete',
      badge_id: null,
    });
    setVerifyMethod('qr');
  }, [stopScanner, supabase, toastError]);

  const scanFrame = useCallback(() => {
    if (!scannerActiveRef.current) return;
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || video.readyState !== video.HAVE_ENOUGH_DATA) {
      animFrameRef.current = requestAnimationFrame(scanFrame);
      return;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      animFrameRef.current = requestAnimationFrame(scanFrame);
      return;
    }
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);

    import('jsqr').then(({ default: jsQR }) => {
      if (!scannerActiveRef.current) return;
      const code = jsQR(imageData.data, imageData.width, imageData.height, {
        inversionAttempts: 'dontInvert'
      });
      if (code?.data && !scanCooldownRef.current) {
        scanCooldownRef.current = true;
        handleQRResult(code.data);
        setTimeout(() => { scanCooldownRef.current = false; }, 3000);
      }
      if (scannerActiveRef.current) {
        animFrameRef.current = requestAnimationFrame(scanFrame);
      }
    }).catch(() => {
      if (scannerActiveRef.current) {
        animFrameRef.current = requestAnimationFrame(scanFrame);
      }
    });
  }, [handleQRResult]);

  const startScanner = useCallback(async () => {
    setScannerError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } }
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      scannerActiveRef.current = true;
      setScannerActive(true);
      animFrameRef.current = requestAnimationFrame(scanFrame);
    } catch {
      setScannerError("Impossible d'accéder à la caméra. Vérifiez les permissions.");
      setScannerActive(false);
    }
  }, [scanFrame]);

  useEffect(() => {
    return () => { stopScanner(); };
  }, [stopScanner]);

  // ─── Manual Search ───────────────────────────────────────────────────────────

  const handleManualSearch = async () => {
    if (!manualQuery.trim()) return;
    setSearchLoading(true);
    setSearchResults([]);
    try {
      const { data, error } = await supabase
        .from('athletes')
        .select('id, name, license_no, club, belt, status')
        .or(`name.ilike.%${manualQuery}%,license_no.ilike.%${manualQuery}%`)
        .eq('status', 'actif')
        .limit(10);
      if (error) { console.log('Search error:', error.message); return; }
      setSearchResults(data || []);
    } finally {
      setSearchLoading(false);
    }
  };

  // ─── Check-in Submission ─────────────────────────────────────────────────────

  const handleCheckin = async (holder: CheckinHolder, method: 'qr' | 'manual') => {
    if (!selectedEvent) {
      toastError("Veuillez sélectionner un événement d'abord.");
      return;
    }
    setVerifyLoading(true);
    try {
      let duplicateQuery = supabase
        .from('event_checkins')
        .select('id')
        .eq('event_id', selectedEvent.id)
        .eq('session_label', sessionLabel)
        .is('checkout_at', null);
      duplicateQuery = holder.holder_role === 'athlete'
        ? duplicateQuery.eq('license_no', holder.license_no || '')
        : duplicateQuery.eq('badge_id', holder.badge_id || '');
      const { data: activeCheckin, error: duplicateCheckError } = await duplicateQuery
        .limit(1)
        .maybeSingle();
      if (duplicateCheckError) {
        toastError(`Vérification du pointage impossible : ${duplicateCheckError.message}`);
        return;
      }
      if (activeCheckin) {
        toastError(`${holder.name} est déjà présent(e) pour la session « ${sessionLabel} ».`);
        setVerifyHolder(null);
        setVerifyNotes('');
        return;
      }

      const { error } = await supabase.from('event_checkins').insert({
        event_id: selectedEvent.id,
        athlete_id: holder.id,
        license_no: holder.license_no,
        athlete_name: holder.name,
        club: holder.club,
        belt: holder.belt,
        holder_role: holder.holder_role,
        badge_id: holder.badge_id,
        checkin_method: method,
        checkin_at: new Date().toISOString(),
        session_label: sessionLabel,
        notes: verifyNotes || null,
        verified_by: user?.id || null,
      });
      if (error) {
        if (error.code === '23505') {
          toastError(`${holder.name} vient d’être enregistré(e) depuis un autre poste pour la session « ${sessionLabel} ».`);
          setVerifyHolder(null);
          setVerifyNotes('');
          loadCheckins();
          return;
        }
        toastError('Erreur lors de l\'enregistrement: ' + error.message);
        return;
      }
      toastSuccess(`${holder.name} enregistré(e) — ${sessionLabel}`);
      setVerifyHolder(null);
      setVerifyNotes('');
      setManualQuery('');
      setSearchResults([]);
      loadCheckins();
    } finally {
      setVerifyLoading(false);
    }
  };

  // ─── Checkout ────────────────────────────────────────────────────────────────

  const handleCheckout = async (checkinId: string, athleteName: string) => {
    const { error } = await supabase
      .from('event_checkins')
      .update({ checkout_at: new Date().toISOString() })
      .eq('id', checkinId);
    if (error) { toastError('Erreur checkout: ' + error.message); return; }
    toastSuccess(`Départ enregistré pour ${athleteName}`);
    loadCheckins();
  };

  // ─── Helpers ─────────────────────────────────────────────────────────────────

  const formatTime = (iso: string) =>
    new Date(iso).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });

  const formatDate = (iso: string) =>
    new Date(iso).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' });

  const presentCount = checkins.filter(c => !c.checkout_at).length;

  // ─── Render ──────────────────────────────────────────────────────────────────

  return (
    <div className="min-h-screen bg-gray-50">
      <TopBar />
      <ToastContainer toasts={toasts} onRemove={removeToast} />

      <div className="max-w-5xl mx-auto px-4 py-6 space-y-6">

        {/* ── Header ── */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
              <QrCode className="w-7 h-7 text-primary-600" />
              Pointage Événement
            </h1>
            <p className="text-sm text-gray-500 mt-0.5">Scan QR ou recherche manuelle pour valider les présences</p>
          </div>
          {selectedEvent && (
            <div className="flex items-center gap-2 bg-primary-50 border border-primary-200 rounded-lg px-3 py-2">
              <UserCheck className="w-4 h-4 text-primary-600 shrink-0" />
              <span className="text-sm font-medium text-primary-700">{presentCount} présent{presentCount !== 1 ? 's' : ''}</span>
              <span className="text-primary-300">|</span>
              <span className="text-sm text-primary-600">{checkins.length} total</span>
            </div>
          )}
        </div>

        {/* ── Event + Session Selector ── */}
        <div className="bg-white rounded-xl border border-gray-200 p-4 space-y-4">
          <h2 className="text-sm font-semibold text-gray-700 uppercase tracking-wide">Configuration</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">Événement *</label>
              {eventsLoading ? (
                <div className="flex items-center gap-2 text-gray-400 text-sm py-2">
                  <Loader2 className="w-4 h-4 animate-spin" /> Chargement…
                </div>
              ) : (
                <div className="relative">
                  <select
                    value={selectedEvent?.id || ''}
                    onChange={e => {
                      const ev = events.find(x => x.id === e.target.value) || null;
                      setSelectedEvent(ev);
                    }}
                    className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm bg-white appearance-none pr-8 focus:outline-none focus:ring-2 focus:ring-primary-500"
                  >
                    <option value="">— Sélectionner un événement —</option>
                    {events.map(ev => (
                      <option key={ev.id} value={ev.id}>
                        {ev.title} ({ev.event_type}) — {ev.date_start ? new Date(ev.date_start).toLocaleDateString('fr-FR') : ''}
                      </option>
                    ))}
                  </select>
                  <ChevronDown className="absolute right-2 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400 pointer-events-none" />
                </div>
              )}
              {events.length === 0 && !eventsLoading && (
                <p className="text-xs text-amber-600 mt-1 flex items-center gap-1">
                  <AlertCircle className="w-3 h-3" /> Aucun événement publié ou en cours
                </p>
              )}
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">Session / Type de pointage</label>
              <div className="relative">
                <select
                  value={sessionLabel}
                  onChange={e => setSessionLabel(e.target.value)}
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm bg-white appearance-none pr-8 focus:outline-none focus:ring-2 focus:ring-primary-500"
                >
                  {SESSION_LABELS.map(s => <option key={s} value={s}>{s}</option>)}
                </select>
                <ChevronDown className="absolute right-2 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400 pointer-events-none" />
              </div>
            </div>
          </div>
          {selectedEvent && (
            <>
              <div className="flex items-center gap-2 text-xs text-gray-500 bg-gray-50 rounded-lg px-3 py-2">
                <CalendarDays className="w-3.5 h-3.5" />
                <span>{selectedEvent.venue || 'Lieu non précisé'}{selectedEvent.city ? ` — ${selectedEvent.city}` : ''}</span>
              </div>
              <div
                role="status"
                data-testid="status-badge-event-mapping"
                className="flex items-start gap-2 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>
                  Cet événement n’est relié à aucune compétition dans la base actuelle. Les badges d’accréditation ne peuvent pas être vérifiés ici; utilisez un QR de licence ou la recherche manuelle.
                </span>
              </div>
            </>
          )}
        </div>

        {/* ── Tabs ── */}
        <div className="flex gap-1 bg-gray-100 rounded-lg p-1 w-fit">
          {(['scanner', 'log'] as const).map(tab => (
            <button
              key={tab}
              onClick={() => setActiveTab(tab)}
              className={`px-4 py-1.5 rounded-md text-sm font-medium transition-colors ${
                activeTab === tab ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500 hover:text-gray-700'
              }`}
            >
              {tab === 'scanner' ? (
                <span className="flex items-center gap-1.5"><ScanLine className="w-4 h-4" />Scanner</span>
              ) : (
                <span className="flex items-center gap-1.5"><List className="w-4 h-4" />Journal ({checkins.length})</span>
              )}
            </button>
          ))}
        </div>

        {/* ── Scanner Tab ── */}
        {activeTab === 'scanner' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">

            {/* Camera QR Scanner */}
            <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
              <div className="px-4 py-3 border-b border-gray-100 flex items-center justify-between">
                <h3 className="font-semibold text-gray-800 flex items-center gap-2">
                  <Camera className="w-4 h-4 text-primary-600" /> Scanner QR Code
                </h3>
                <button
                  onClick={scannerActive ? stopScanner : startScanner}
                  disabled={!selectedEvent}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium transition-colors ${
                    !selectedEvent
                      ? 'bg-gray-100 text-gray-400 cursor-not-allowed'
                      : scannerActive
                        ? 'bg-red-50 text-red-600 hover:bg-red-100 border border-red-200' :'bg-primary-600 text-white hover:bg-primary-700'
                  }`}
                >
                  {scannerActive ? (
                    <><CameraOff className="w-3.5 h-3.5" />Arrêter</>
                  ) : (
                    <><Camera className="w-3.5 h-3.5" />Démarrer</>
                  )}
                </button>
              </div>

              <div className="relative bg-gray-900 aspect-video flex items-center justify-center">
                <video
                  ref={videoRef}
                  className={`w-full h-full object-cover ${scannerActive ? 'block' : 'hidden'}`}
                  playsInline
                  muted
                />
                <canvas ref={canvasRef} className="hidden" />

                {!scannerActive && (
                  <div className="flex flex-col items-center gap-3 text-gray-400">
                    <QrCode className="w-16 h-16 opacity-30" />
                    <p className="text-sm">{!selectedEvent ? 'Sélectionnez un événement' : 'Cliquez sur Démarrer'}</p>
                  </div>
                )}

                {scannerActive && (
                  <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                    <div className="w-48 h-48 border-2 border-primary-400 rounded-lg relative">
                      <div className="absolute top-0 left-0 w-6 h-6 border-t-4 border-l-4 border-primary-400 rounded-tl" />
                      <div className="absolute top-0 right-0 w-6 h-6 border-t-4 border-r-4 border-primary-400 rounded-tr" />
                      <div className="absolute bottom-0 left-0 w-6 h-6 border-b-4 border-l-4 border-primary-400 rounded-bl" />
                      <div className="absolute bottom-0 right-0 w-6 h-6 border-b-4 border-r-4 border-primary-400 rounded-br" />
                      <div className="absolute top-1/2 left-0 right-0 h-0.5 bg-primary-400 opacity-70 animate-pulse" />
                    </div>
                  </div>
                )}
              </div>

              {scannerError && (
                <div className="px-4 py-3 bg-red-50 border-t border-red-100 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 text-red-500 shrink-0 mt-0.5" />
                  <p className="text-sm text-red-600">{scannerError}</p>
                </div>
              )}

              {scannerActive && (
                <div className="px-4 py-2 bg-primary-50 border-t border-primary-100">
                  <p className="text-xs text-primary-600 flex items-center gap-1.5">
                    <ScanLine className="w-3.5 h-3.5 animate-pulse" />
                    Pointez la caméra vers le QR du badge d’accréditation ou de la licence
                  </p>
                </div>
              )}
            </div>

            {/* Manual Search */}
            <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
              <div className="px-4 py-3 border-b border-gray-100">
                <h3 className="font-semibold text-gray-800 flex items-center gap-2">
                  <Search className="w-4 h-4 text-primary-600" /> Recherche Manuelle
                </h3>
              </div>
              <div className="p-4 space-y-3">
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={manualQuery}
                    onChange={e => setManualQuery(e.target.value)}
                    onKeyDown={e => e.key === 'Enter' && handleManualSearch()}
                    placeholder="Nom ou numéro de licence…"
                    disabled={!selectedEvent}
                    className="flex-1 border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary-500 disabled:bg-gray-50 disabled:text-gray-400"
                  />
                  <button
                    onClick={handleManualSearch}
                    disabled={!selectedEvent || !manualQuery.trim() || searchLoading}
                    className="px-3 py-2 bg-primary-600 text-white rounded-lg hover:bg-primary-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                  >
                    {searchLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
                  </button>
                </div>

                <div className="space-y-2 max-h-80 overflow-y-auto">
                  {searchResults.length === 0 && manualQuery && !searchLoading && (
                    <p className="text-sm text-gray-400 text-center py-4">Aucun résultat</p>
                  )}
                  {searchResults.map(athlete => (
                    <div
                      key={athlete.id}
                      className="flex items-center justify-between p-3 border border-gray-100 rounded-lg hover:border-primary-200 hover:bg-primary-50 transition-colors"
                    >
                      <div className="min-w-0">
                        <p className="font-medium text-gray-900 text-sm truncate">{athlete.name}</p>
                        <div className="flex items-center gap-2 mt-0.5">
                          <span className="text-xs text-gray-500 flex items-center gap-1">
                            <Hash className="w-3 h-3" />{athlete.license_no}
                          </span>
                          <span className="text-xs text-gray-400">·</span>
                          <span className="text-xs text-gray-500 flex items-center gap-1">
                            <Building2 className="w-3 h-3" />{athlete.club || '—'}
                          </span>
                        </div>
                        {/* Inline mini QR for quick scan reference */}
                        <div className="mt-2 flex items-center gap-2">
                          <div className="p-1 bg-white rounded border border-gray-200 shadow-sm">
                            <QRCodeSVG
                              value={JSON.stringify({ license: athlete.license_no, athlete: athlete.name })}
                              size={48}
                              level="L"
                              includeMargin={false}
                              fgColor="#1e293b"
                            />
                          </div>
                          <span className="text-xs text-gray-400 italic">QR de référence</span>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0 ml-2">
                        <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${BELT_COLORS[athlete.belt] || 'bg-gray-100 text-gray-600'}`}>
                          {athlete.belt}
                        </span>
                        <button
                          onClick={() => {
                            stopScanner();
                            setVerifyMethod('manual');
                            setVerifyHolder({
                              id: athlete.id,
                              name: athlete.name,
                              license_no: athlete.license_no,
                              club: athlete.club,
                              belt: athlete.belt,
                              status: athlete.status,
                              holder_role: 'athlete',
                              badge_id: null,
                            });
                          }}
                          className="px-2.5 py-1 bg-primary-600 text-white text-xs rounded-lg hover:bg-primary-700 transition-colors"
                        >
                          Pointer
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ── Log Tab ── */}
        {activeTab === 'log' && (
          <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
            <div className="px-4 py-3 border-b border-gray-100 flex flex-col sm:flex-row sm:items-center gap-3">
              <h3 className="font-semibold text-gray-800 flex items-center gap-2 flex-1">
                <List className="w-4 h-4 text-primary-600" /> Journal de Présences
              </h3>
              <div className="flex items-center gap-2">
                <Filter className="w-3.5 h-3.5 text-gray-400" />
                <select
                  value={filterSession}
                  onChange={e => setFilterSession(e.target.value)}
                  className="border border-gray-200 rounded-lg px-2 py-1 text-xs bg-white focus:outline-none focus:ring-1 focus:ring-primary-500"
                >
                  <option value="all">Toutes sessions</option>
                  {SESSION_LABELS.map(s => <option key={s} value={s}>{s}</option>)}
                </select>
                <button
                  onClick={loadCheckins}
                  className="p-1.5 text-gray-400 hover:text-primary-600 hover:bg-primary-50 rounded-lg transition-colors"
                  title="Actualiser"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {checkinsLoading ? (
              <div className="flex items-center justify-center py-12 text-gray-400">
                <Loader2 className="w-5 h-5 animate-spin mr-2" /> Chargement…
              </div>
            ) : !selectedEvent ? (
              <div className="flex flex-col items-center justify-center py-12 text-gray-400">
                <CalendarDays className="w-10 h-10 mb-2 opacity-30" />
                <p className="text-sm">Sélectionnez un événement pour voir le journal</p>
              </div>
            ) : checkins.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-12 text-gray-400">
                <UserCheck className="w-10 h-10 mb-2 opacity-30" />
                <p className="text-sm">Aucun pointage enregistré</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-gray-50 border-b border-gray-100">
                    <tr>
                      <th className="text-left px-4 py-2.5 text-xs font-semibold text-gray-500 uppercase tracking-wide">Titulaire</th>
                      <th className="text-left px-4 py-2.5 text-xs font-semibold text-gray-500 uppercase tracking-wide hidden sm:table-cell">Licence</th>
                      <th className="text-left px-4 py-2.5 text-xs font-semibold text-gray-500 uppercase tracking-wide hidden md:table-cell">Club</th>
                      <th className="text-left px-4 py-2.5 text-xs font-semibold text-gray-500 uppercase tracking-wide">Session</th>
                      <th className="text-left px-4 py-2.5 text-xs font-semibold text-gray-500 uppercase tracking-wide">Arrivée</th>
                      <th className="text-left px-4 py-2.5 text-xs font-semibold text-gray-500 uppercase tracking-wide hidden sm:table-cell">Départ</th>
                      <th className="text-left px-4 py-2.5 text-xs font-semibold text-gray-500 uppercase tracking-wide">Méthode</th>
                      <th className="px-4 py-2.5"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-50">
                    {checkins.map(c => (
                      <tr key={c.id} className="hover:bg-gray-50 transition-colors">
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2">
                            <div className="w-7 h-7 rounded-full bg-primary-100 flex items-center justify-center shrink-0">
                              <User className="w-3.5 h-3.5 text-primary-600" />
                            </div>
                            <div>
                              <p className="font-medium text-gray-900">{c.athlete_name}</p>
                              <span data-testid={`text-holder-role-${c.id}`} className="text-xs text-gray-500">
                                {c.holder_role === 'coach' ? 'Coach' : c.holder_role === 'officiel' ? 'Officiel' : 'Athlète'}
                              </span>
                              {c.belt && (
                                <span className={`text-xs px-1.5 py-0.5 rounded-full ${BELT_COLORS[c.belt] || 'bg-gray-100 text-gray-600'}`}>
                                  {c.belt}
                                </span>
                              )}
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3 text-gray-500 hidden sm:table-cell">
                          {c.license_no ? (
                            <span className="flex items-center gap-1"><Hash className="w-3 h-3" />{c.license_no}</span>
                          ) : '—'}
                        </td>
                        <td className="px-4 py-3 text-gray-500 hidden md:table-cell">{c.club || '—'}</td>
                        <td className="px-4 py-3">
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-blue-50 text-blue-700 border border-blue-100">
                            {c.session_label || 'Général'}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-gray-700">
                          <div className="flex items-center gap-1">
                            <Clock className="w-3 h-3 text-green-500" />
                            <span className="font-medium">{formatTime(c.checkin_at)}</span>
                          </div>
                          <p className="text-xs text-gray-400">{formatDate(c.checkin_at)}</p>
                        </td>
                        <td className="px-4 py-3 hidden sm:table-cell">
                          {c.checkout_at ? (
                            <div className="flex items-center gap-1 text-gray-500">
                              <LogOut className="w-3 h-3 text-orange-400" />
                              <span>{formatTime(c.checkout_at)}</span>
                            </div>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-xs text-green-600 font-medium">
                              <div className="w-1.5 h-1.5 rounded-full bg-green-500 animate-pulse" />
                              Présent
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <span className={`inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full ${
                            c.checkin_method === 'qr' ?'bg-purple-50 text-purple-700 border border-purple-100' :'bg-gray-50 text-gray-600 border border-gray-100'
                          }`}>
                            {c.checkin_method === 'qr' ? <QrCode className="w-3 h-3" /> : <Search className="w-3 h-3" />}
                            {c.checkin_method === 'qr' ? 'QR' : 'Manuel'}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          {!c.checkout_at && (
                            <button
                              onClick={() => handleCheckout(c.id, c.athlete_name)}
                              className="text-xs text-orange-600 hover:text-orange-700 hover:bg-orange-50 px-2 py-1 rounded-lg transition-colors flex items-center gap-1"
                              title="Enregistrer le départ"
                            >
                              <LogOut className="w-3 h-3" />
                              <span className="hidden sm:inline">Départ</span>
                            </button>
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
      </div>

      {/* ── Verification Modal ── */}
      {verifyHolder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md overflow-hidden">
            <div className="bg-primary-600 px-6 py-4 flex items-center justify-between">
              <h3 className="text-white font-semibold flex items-center gap-2">
                <UserCheck className="w-5 h-5" /> Vérification {verifyHolder.holder_role === 'coach' ? 'Coach' : verifyHolder.holder_role === 'officiel' ? 'Officiel' : 'Athlète'}
              </h3>
              <button onClick={() => { setVerifyHolder(null); setVerifyNotes(''); }} className="text-primary-200 hover:text-white transition-colors">
                <XCircle className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-4">
              <div className="flex items-start gap-4">
                <div className="w-14 h-14 rounded-full bg-primary-100 flex items-center justify-center shrink-0">
                  <User className="w-7 h-7 text-primary-600" />
                </div>
                <div className="flex-1 min-w-0">
                  <h4 className="text-xl font-bold text-gray-900">{verifyHolder.name}</h4>
                  <div className="flex flex-wrap gap-2 mt-1">
                    <span className="text-xs px-2 py-0.5 rounded-full font-medium bg-indigo-100 text-indigo-700">
                      {verifyHolder.holder_role === 'coach' ? 'Coach' : verifyHolder.holder_role === 'officiel' ? 'Officiel' : 'Athlète'}
                    </span>
                    {verifyHolder.belt && (
                      <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${BELT_COLORS[verifyHolder.belt] || 'bg-gray-100 text-gray-600'}`}>
                        {verifyHolder.belt}
                      </span>
                    )}
                    {verifyHolder.status && (
                      <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${
                        verifyHolder.status === 'actif' ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'
                      }`}>
                        {verifyHolder.status}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <div className={`grid ${verifyHolder.license_no ? 'grid-cols-2' : 'grid-cols-1'} gap-3 bg-gray-50 rounded-xl p-4`}>
                {verifyHolder.license_no && (
                <div>
                  <p className="text-xs text-gray-500 flex items-center gap-1 mb-0.5"><Hash className="w-3 h-3" />Licence</p>
                  <p className="text-sm font-semibold text-gray-900">{verifyHolder.license_no}</p>
                </div>
                )}
                <div>
                  <p className="text-xs text-gray-500 flex items-center gap-1 mb-0.5"><Building2 className="w-3 h-3" />Club</p>
                  <p className="text-sm font-semibold text-gray-900">{verifyHolder.club || '—'}</p>
                </div>
                <div>
                  <p className="text-xs text-gray-500 flex items-center gap-1 mb-0.5"><Award className="w-3 h-3" />Session</p>
                  <p className="text-sm font-semibold text-gray-900">{sessionLabel}</p>
                </div>
                <div>
                  <p className="text-xs text-gray-500 flex items-center gap-1 mb-0.5"><Clock className="w-3 h-3" />Heure</p>
                  <p className="text-sm font-semibold text-gray-900">{new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}</p>
                </div>
              </div>

              {verifyHolder.holder_role === 'athlete' && verifyHolder.status !== 'actif' && (
                <div className="flex items-start gap-2 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                  <AlertCircle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                  <p className="text-sm text-amber-700">Athlète non actif — statut: <strong>{verifyHolder.status}</strong></p>
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">Notes (optionnel)</label>
                <input
                  type="text"
                  value={verifyNotes}
                  onChange={e => setVerifyNotes(e.target.value)}
                  placeholder="Ex: Pesée validée, dossard 42…"
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
                />
              </div>

              <div className="flex gap-3 pt-2">
                <button
                  onClick={() => { setVerifyHolder(null); setVerifyNotes(''); }}
                  className="flex-1 px-4 py-2.5 border border-gray-300 text-gray-700 rounded-xl font-medium hover:bg-gray-50 transition-colors"
                >
                  Annuler
                </button>
                <button
                  onClick={() => handleCheckin(verifyHolder, verifyMethod)}
                  disabled={verifyLoading}
                  className="flex-1 px-4 py-2.5 bg-primary-600 text-white rounded-xl font-semibold hover:bg-primary-700 disabled:opacity-50 transition-colors flex items-center justify-center gap-2"
                >
                  {verifyLoading ? (
                    <><Loader2 className="w-4 h-4 animate-spin" />Enregistrement…</>
                  ) : (
                    <><CheckCircle2 className="w-4 h-4" />Confirmer Présence</>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
