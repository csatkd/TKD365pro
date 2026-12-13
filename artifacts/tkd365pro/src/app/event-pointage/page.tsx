'use client';
import React, { useState, useEffect, useRef, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { ToastContainer, useToast } from '@/components/ui/Toast';
import { QrCode, Search, CheckCircle2, XCircle, Clock, User, List, RefreshCw, CalendarDays, Loader2, AlertCircle, ScanLine, Scale, Plus, Save, Pencil, Camera, CameraOff, X, ClipboardList, Filter, UserCheck } from 'lucide-react';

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

interface Competition {
  id: string;
  name: string;
  comp_type: string;
}

interface Athlete {
  id: string;
  name: string;
  license_no: string;
  club: string;
  belt: string;
  status: string;
  weight_category?: string;
}

interface CheckinRecord {
  id: string;
  athlete_id: string | null;
  athlete_name: string;
  license_no: string;
  club: string | null;
  belt: string | null;
  checkin_method: string;
  checkin_at: string;
  checkout_at: string | null;
  session_label: string | null;
  notes: string | null;
  event_id: string | null;
}

type WeighInStatus = 'pending' | 'passed' | 'failed' | 'absent';

interface WeighIn {
  id: string;
  competition_id: string;
  athlete_name: string;
  license_no: string;
  club: string;
  declared_weight: number | null;
  measured_weight: number | null;
  category_name: string;
  category_confirmed: boolean;
  weigh_in_status: WeighInStatus;
  weigh_in_time: string | null;
  official_name: string;
  notes: string;
  created_at: string;
}

// ─── Constants ────────────────────────────────────────────────────────────────

const SESSION_LABELS = ['Pesée', 'Accréditation', 'Compétition', 'Formation', 'Passage de Grade', 'Général'];

const WEIGH_STATUS_CONFIG: Record<WeighInStatus, { label: string; color: string; bg: string; icon: React.ElementType }> = {
  pending: { label: 'En attente', color: 'text-amber-700', bg: 'bg-amber-50 border border-amber-200', icon: Clock },
  passed:  { label: 'Validé',     color: 'text-green-700', bg: 'bg-green-50 border border-green-200', icon: CheckCircle2 },
  failed:  { label: 'Hors cat.', color: 'text-red-700',   bg: 'bg-red-50 border border-red-200',     icon: AlertCircle },
  absent:  { label: 'Absent',     color: 'text-slate-500', bg: 'bg-slate-50 border border-slate-200', icon: X },
};

const BELT_COLORS: Record<string, string> = {
  blanche: 'bg-gray-100 text-gray-700',
  jaune: 'bg-yellow-100 text-yellow-700',
  orange: 'bg-orange-100 text-orange-700',
  verte: 'bg-green-100 text-green-700',
  bleue: 'bg-blue-100 text-blue-700',
  rouge: 'bg-red-100 text-red-700',
};

// ─── Main Component ───────────────────────────────────────────────────────────

export default function EventPointagePage() {
  const { user } = useAuth();
  const { toasts, removeToast, success: toastSuccess, error: toastError } = useToast();
  const supabase = createClient();

  // Active tab
  const [activeTab, setActiveTab] = useState<'pointage' | 'pesee' | 'log'>('pointage');

  // Event / competition selection
  const [events, setEvents] = useState<TkdEvent[]>([]);
  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [selectedEvent, setSelectedEvent] = useState<TkdEvent | null>(null);
  const [selectedComp, setSelectedComp] = useState<string>('');
  const [eventsLoading, setEventsLoading] = useState(true);
  const [sessionLabel, setSessionLabel] = useState('Pesée');

  // QR Scanner
  const [scannerActive, setScannerActive] = useState(false);
  const [scannerError, setScannerError] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const animFrameRef = useRef<number | null>(null);
  const scannerActiveRef = useRef(false);
  const scanCooldownRef = useRef(false);

  // Manual search
  const [manualQuery, setManualQuery] = useState('');
  const [searchResults, setSearchResults] = useState<Athlete[]>([]);
  const [searchLoading, setSearchLoading] = useState(false);

  // Verify modal
  const [verifyAthlete, setVerifyAthlete] = useState<Athlete | null>(null);
  const [verifyLoading, setVerifyLoading] = useState(false);
  const [verifyNotes, setVerifyNotes] = useState('');
  const [verifyWeightMode, setVerifyWeightMode] = useState(false);
  const [verifyWeight, setVerifyWeight] = useState('');

  // Checkins log
  const [checkins, setCheckins] = useState<CheckinRecord[]>([]);
  const [checkinsLoading, setCheckinsLoading] = useState(false);
  const [filterSession, setFilterSession] = useState('all');

  // Weigh-ins
  const [weighIns, setWeighIns] = useState<WeighIn[]>([]);
  const [weighLoading, setWeighLoading] = useState(false);
  const [weighSearch, setWeighSearch] = useState('');
  const [weighStatusFilter, setWeighStatusFilter] = useState<string>('all');
  const [showWeighModal, setShowWeighModal] = useState(false);
  const [editingWI, setEditingWI] = useState<Partial<WeighIn> | null>(null);
  const [savingWeigh, setSavingWeigh] = useState(false);

  // ─── Load data ──────────────────────────────────────────────────────────────

  useEffect(() => {
    loadEvents();
    loadCompetitions();
  }, []);

  const loadEvents = async () => {
    setEventsLoading(true);
    try {
      const { data } = await supabase
        .from('tkd_events')
        .select('id, title, event_type, date_start, venue, city')
        .in('event_status', ['publié', 'en cours'])
        .order('date_start', { ascending: true })
        .limit(20);
      setEvents(data || []);
    } finally {
      setEventsLoading(false);
    }
  };

  const loadCompetitions = async () => {
    const { data } = await supabase
      .from('competitions')
      .select('id, name, comp_type')
      .order('date_start', { ascending: false })
      .limit(30);
    if (data) setCompetitions(data as Competition[]);
  };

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
      const { data } = await query;
      setCheckins(data || []);
    } finally {
      setCheckinsLoading(false);
    }
  }, [selectedEvent, filterSession]);

  useEffect(() => { loadCheckins(); }, [loadCheckins]);

  const loadWeighIns = useCallback(async () => {
    setWeighLoading(true);
    let query = supabase.from('athlete_weigh_ins').select('*').order('created_at', { ascending: false });
    if (selectedComp) query = query.eq('competition_id', selectedComp);
    const { data, error } = await query;
    if (error) toastError(error.message);
    else setWeighIns((data as WeighIn[]) || []);
    setWeighLoading(false);
  }, [selectedComp]);

  useEffect(() => { loadWeighIns(); }, [loadWeighIns]);

  // ─── QR Scanner ─────────────────────────────────────────────────────────────

  const handleQRResult = useCallback(async (qrData: string) => {
    let licenseNo = qrData.trim();
    try {
      const parsed = JSON.parse(qrData);
      if (parsed?.license_no) licenseNo = parsed.license_no;
      else if (parsed?.id) licenseNo = parsed.id;
    } catch {}

    const { data, error } = await supabase
      .from('athletes')
      .select('id, name, license_no, club, belt, status, weight_category:category')
      .eq('license_no', licenseNo)
      .maybeSingle();

    if (error || !data) {
      toastError(`Athlète introuvable: ${licenseNo}`);
      return;
    }
    setVerifyAthlete(data);
    setVerifyNotes('');
    setVerifyWeight('');
    setVerifyWeightMode(sessionLabel === 'Pesée');
  }, [supabase, toastError, sessionLabel]);

  const scanFrame = useCallback(() => {
    if (!scannerActiveRef.current) return;
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || video.readyState !== video.HAVE_ENOUGH_DATA) {
      animFrameRef.current = requestAnimationFrame(scanFrame);
      return;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) { animFrameRef.current = requestAnimationFrame(scanFrame); return; }
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);

    import('jsqr').then(({ default: jsQR }) => {
      if (!scannerActiveRef.current) return;
      const code = jsQR(imageData.data, imageData.width, imageData.height, { inversionAttempts: 'dontInvert' });
      if (code && !scanCooldownRef.current) {
        scanCooldownRef.current = true;
        handleQRResult(code.data);
        setTimeout(() => { scanCooldownRef.current = false; }, 3000);
      }
      if (scannerActiveRef.current) animFrameRef.current = requestAnimationFrame(scanFrame);
    }).catch(() => {
      if (scannerActiveRef.current) animFrameRef.current = requestAnimationFrame(scanFrame);
    });
  }, [handleQRResult]);

  const startScanner = async () => {
    setScannerError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      scannerActiveRef.current = true;
      setScannerActive(true);
      animFrameRef.current = requestAnimationFrame(scanFrame);
    } catch {
      setScannerError('Impossible d\'accéder à la caméra. Vérifiez les permissions.');
    }
  };

  const stopScanner = useCallback(() => {
    scannerActiveRef.current = false;
    setScannerActive(false);
    if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
    if (streamRef.current) { streamRef.current.getTracks().forEach(t => t.stop()); streamRef.current = null; }
    if (videoRef.current) { videoRef.current.srcObject = null; }
  }, []);

  useEffect(() => () => stopScanner(), [stopScanner]);

  // ─── Manual search ───────────────────────────────────────────────────────────

  const handleManualSearch = async (q: string) => {
    setManualQuery(q);
    if (q.length < 2) { setSearchResults([]); return; }
    setSearchLoading(true);
    const { data } = await supabase
      .from('athletes')
      .select('id, name, license_no, club, belt, status, weight_category:category')
      .or(`name.ilike.%${q}%,license_no.ilike.%${q}%`)
      .limit(8);
    setSearchResults((data as Athlete[]) || []);
    setSearchLoading(false);
  };

  // ─── Confirm check-in ────────────────────────────────────────────────────────

  const confirmCheckin = async () => {
    if (!verifyAthlete || !selectedEvent) {
      toastError('Sélectionnez un événement d\'abord');
      return;
    }
    setVerifyLoading(true);
    try {
      const { error } = await supabase.from('event_checkins').insert({
        athlete_id: verifyAthlete.id,
        athlete_name: verifyAthlete.name,
        license_no: verifyAthlete.license_no,
        club: verifyAthlete.club,
        belt: verifyAthlete.belt,
        checkin_method: scannerActive ? 'qr_scan' : 'manual',
        checkin_at: new Date().toISOString(),
        session_label: sessionLabel,
        notes: verifyNotes || null,
        event_id: selectedEvent.id,
      });
      if (error) { toastError(error.message); return; }

      // If weigh-in mode, also record weight
      if (verifyWeightMode && verifyWeight) {
        const wVal = parseFloat(verifyWeight);
        if (!isNaN(wVal)) {
          await supabase.from('athlete_weigh_ins').insert({
            competition_id: selectedComp || null,
            athlete_name: verifyAthlete.name,
            license_no: verifyAthlete.license_no,
            club: verifyAthlete.club,
            measured_weight: wVal,
            category_name: verifyAthlete.weight_category || '',
            category_confirmed: false,
            weigh_in_status: 'pending',
            weigh_in_time: new Date().toISOString(),
            official_name: user?.email || '',
            notes: verifyNotes || '',
          });
        }
      }

      toastSuccess(`${verifyAthlete.name} — pointage enregistré ✓`);
      setVerifyAthlete(null);
      setManualQuery('');
      setSearchResults([]);
      loadCheckins();
      if (verifyWeightMode) loadWeighIns();
    } finally {
      setVerifyLoading(false);
    }
  };

  // ─── Weigh-in CRUD ───────────────────────────────────────────────────────────

  const saveWeighIn = async () => {
    if (!editingWI) return;
    setSavingWeigh(true);
    const payload = {
      competition_id: editingWI.competition_id || selectedComp || null,
      athlete_name: editingWI.athlete_name || '',
      license_no: editingWI.license_no || '',
      club: editingWI.club || '',
      declared_weight: editingWI.declared_weight || null,
      measured_weight: editingWI.measured_weight || null,
      category_name: editingWI.category_name || '',
      category_confirmed: editingWI.category_confirmed ?? false,
      weigh_in_status: editingWI.weigh_in_status || 'pending',
      weigh_in_time: editingWI.weigh_in_time || new Date().toISOString(),
      official_name: editingWI.official_name || (user?.email || ''),
      notes: editingWI.notes || '',
    };
    let saveError;
    if (editingWI.id) {
      const { error } = await supabase.from('athlete_weigh_ins').update(payload).eq('id', editingWI.id);
      saveError = error;
    } else {
      const { error } = await supabase.from('athlete_weigh_ins').insert(payload);
      saveError = error;
    }
    setSavingWeigh(false);
    if (saveError) toastError(saveError.message);
    else { toastSuccess('Pesée enregistrée'); setShowWeighModal(false); setEditingWI(null); loadWeighIns(); }
  };

  const quickWeighStatus = async (id: string, status: WeighInStatus) => {
    const { error } = await supabase.from('athlete_weigh_ins')
      .update({ weigh_in_status: status, weigh_in_time: new Date().toISOString() }).eq('id', id);
    if (error) toastError(error.message);
    else { toastSuccess('Statut mis à jour'); loadWeighIns(); }
  };

  // ─── Derived stats ───────────────────────────────────────────────────────────

  const checkinStats = {
    total: checkins.length,
    present: checkins.filter(c => !c.checkout_at).length,
    departed: checkins.filter(c => !!c.checkout_at).length,
    qr: checkins.filter(c => c.checkin_method === 'qr_scan').length,
  };

  const weighStats = {
    total: weighIns.length,
    passed: weighIns.filter(w => w.weigh_in_status === 'passed').length,
    failed: weighIns.filter(w => w.weigh_in_status === 'failed').length,
    pending: weighIns.filter(w => w.weigh_in_status === 'pending').length,
    absent: weighIns.filter(w => w.weigh_in_status === 'absent').length,
  };

  const filteredWeighIns = weighIns.filter(w => {
    const matchSearch = !weighSearch || w.athlete_name?.toLowerCase().includes(weighSearch.toLowerCase()) || w.license_no?.toLowerCase().includes(weighSearch.toLowerCase());
    const matchStatus = weighStatusFilter === 'all' || w.weigh_in_status === weighStatusFilter;
    return matchSearch && matchStatus;
  });

  const inputClass = 'w-full px-3.5 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 placeholder-navy-300 focus:outline-none focus:ring-2 focus:ring-primary-300 focus:border-primary-400 transition-all bg-white';

  // ─── Render ──────────────────────────────────────────────────────────────────

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      {/* Header */}
      <div className="gradient-navy relative overflow-hidden">
        <div className="absolute inset-0 opacity-10">
          <div className="absolute top-0 right-1/4 w-96 h-96 bg-secondary-500 rounded-full blur-3xl" />
          <div className="absolute bottom-0 left-1/3 w-64 h-64 bg-primary-400 rounded-full blur-3xl" />
        </div>
        <div className="relative max-w-screen-2xl mx-auto px-4 lg:px-8 xl:px-10 2xl:px-16 py-8">
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
            <div>
              <div className="flex items-center gap-3 mb-2">
                <div className="p-2 rounded-xl bg-secondary-500/20 border border-secondary-500/30">
                  <ScanLine size={20} className="text-secondary-300" />
                </div>
                <h1 className="text-2xl lg:text-3xl font-800 text-white">Pointage Événement</h1>
              </div>
              <p className="text-navy-300 text-sm">Scan QR · Présence · Gestion des pesées</p>
            </div>

            {/* Event selector */}
            <div className="flex flex-col sm:flex-row gap-3">
              <div className="relative">
                <CalendarDays size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-white/50" />
                {eventsLoading ? (
                  <div className="pl-9 pr-4 py-2 rounded-xl border border-white/20 bg-white/10 text-white/60 text-sm min-w-[220px]">Chargement…</div>
                ) : (
                  <select
                    value={selectedEvent?.id || ''}
                    onChange={e => {
                      const ev = events.find(ev => ev.id === e.target.value) || null;
                      setSelectedEvent(ev);
                    }}
                    className="pl-9 pr-8 py-2 rounded-xl border border-white/20 bg-white/10 text-white text-sm focus:outline-none min-w-[220px] appearance-none"
                  >
                    <option value="" className="text-navy-800 bg-white">— Sélectionner un événement —</option>
                    {events.map(ev => (
                      <option key={ev.id} value={ev.id} className="text-navy-800 bg-white">{ev.title}</option>
                    ))}
                  </select>
                )}
              </div>
              <select
                value={sessionLabel}
                onChange={e => setSessionLabel(e.target.value)}
                className="px-3 py-2 rounded-xl border border-white/20 bg-white/10 text-white text-sm focus:outline-none"
              >
                {SESSION_LABELS.map(s => <option key={s} value={s} className="text-navy-800 bg-white">{s}</option>)}
              </select>
            </div>
          </div>

          {/* KPI strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-6">
            {[
              { label: 'Présents', value: checkinStats.present, icon: UserCheck, color: 'text-green-300' },
              { label: 'Total pointés', value: checkinStats.total, icon: ClipboardList, color: 'text-blue-300' },
              { label: 'Scan QR', value: checkinStats.qr, icon: QrCode, color: 'text-purple-300' },
              { label: 'Pesées', value: weighStats.total, icon: Scale, color: 'text-amber-300' },
            ].map(k => (
              <div key={k.label} className="bg-white/10 border border-white/15 rounded-2xl p-4 flex items-center gap-3">
                <k.icon size={20} className={k.color} />
                <div>
                  <div className="text-xl font-800 text-white">{k.value}</div>
                  <div className="text-xs text-navy-300">{k.label}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="max-w-screen-2xl mx-auto px-4 lg:px-8 xl:px-10 2xl:px-16">
        <div className="flex gap-1 border-b border-navy-100 mt-2 tabs-scroll">
          {[
            { key: 'pointage', label: 'Pointage & Scan QR', icon: QrCode },
            { key: 'pesee', label: 'Gestion des Pesées', icon: Scale },
            { key: 'log', label: 'Journal de Présence', icon: List },
          ].map(tab => (
            <button
              key={tab.key}
              onClick={() => setActiveTab(tab.key as typeof activeTab)}
              className={`flex items-center gap-2 px-5 py-3 text-sm font-600 border-b-2 transition-all whitespace-nowrap ${
                activeTab === tab.key
                  ? 'border-primary-500 text-primary-600' :'border-transparent text-navy-500 hover:text-navy-700'
              }`}
            >
              <tab.icon size={15} />
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      <div className="max-w-screen-2xl mx-auto px-4 lg:px-8 xl:px-10 2xl:px-16 py-6 space-y-6">

        {/* ── TAB: POINTAGE ─────────────────────────────────────────────────── */}
        {activeTab === 'pointage' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">

            {/* QR Scanner panel */}
            <div className="bg-white rounded-2xl border border-navy-100 overflow-hidden">
              <div className="px-5 py-4 border-b border-navy-100 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <QrCode size={16} className="text-primary-500" />
                  <span className="font-700 text-navy-800 text-sm">Scanner QR Code</span>
                </div>
                <button
                  onClick={scannerActive ? stopScanner : startScanner}
                  className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-600 transition-all ${
                    scannerActive
                      ? 'bg-red-50 text-red-600 border border-red-200 hover:bg-red-100' :'bg-primary-500 text-white hover:bg-primary-600'
                  }`}
                >
                  {scannerActive ? <><CameraOff size={14} /> Arrêter</> : <><Camera size={14} /> Démarrer</>}
                </button>
              </div>

              <div className="p-5">
                {scannerError && (
                  <div className="flex items-center gap-2 p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm mb-4">
                    <AlertCircle size={14} />
                    {scannerError}
                  </div>
                )}

                <div className={`relative rounded-2xl overflow-hidden bg-navy-900 ${scannerActive ? 'aspect-video' : 'aspect-video flex items-center justify-center'}`}>
                  {!scannerActive && (
                    <div className="flex flex-col items-center gap-3 text-navy-400">
                      <QrCode size={48} className="opacity-30" />
                      <p className="text-sm">Cliquez sur "Démarrer" pour activer la caméra</p>
                    </div>
                  )}
                  <video ref={videoRef} className={`w-full h-full object-cover ${scannerActive ? 'block' : 'hidden'}`} playsInline muted />
                  <canvas ref={canvasRef} className="hidden" />
                  {scannerActive && (
                    <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                      <div className="w-48 h-48 border-2 border-secondary-400 rounded-2xl opacity-80">
                        <div className="absolute top-0 left-0 w-6 h-6 border-t-4 border-l-4 border-secondary-400 rounded-tl-lg" />
                        <div className="absolute top-0 right-0 w-6 h-6 border-t-4 border-r-4 border-secondary-400 rounded-tr-lg" />
                        <div className="absolute bottom-0 left-0 w-6 h-6 border-b-4 border-l-4 border-secondary-400 rounded-bl-lg" />
                        <div className="absolute bottom-0 right-0 w-6 h-6 border-b-4 border-r-4 border-secondary-400 rounded-br-lg" />
                      </div>
                    </div>
                  )}
                </div>

                {scannerActive && (
                  <p className="text-center text-xs text-navy-400 mt-3 flex items-center justify-center gap-1">
                    <ScanLine size={12} className="text-secondary-500 animate-pulse" />
                    Scan en cours — présentez le QR code de la licence
                  </p>
                )}
              </div>
            </div>

            {/* Manual search + verify */}
            <div className="space-y-4">
              <div className="bg-white rounded-2xl border border-navy-100 p-5">
                <div className="flex items-center gap-2 mb-4">
                  <Search size={16} className="text-primary-500" />
                  <span className="font-700 text-navy-800 text-sm">Recherche Manuelle</span>
                </div>
                <div className="relative">
                  <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
                  <input
                    value={manualQuery}
                    onChange={e => handleManualSearch(e.target.value)}
                    placeholder="Nom ou numéro de licence…"
                    className="w-full pl-9 pr-4 py-2.5 rounded-xl border border-navy-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary-300"
                  />
                  {searchLoading && <Loader2 size={14} className="absolute right-3 top-1/2 -translate-y-1/2 text-navy-400 animate-spin" />}
                </div>

                {searchResults.length > 0 && (
                  <div className="mt-3 space-y-2 max-h-64 overflow-y-auto">
                    {searchResults.map(a => (
                      <button
                        key={a.id}
                        onClick={() => { setVerifyAthlete(a); setVerifyNotes(''); setVerifyWeight(''); setVerifyWeightMode(sessionLabel === 'Pesée'); setManualQuery(''); setSearchResults([]); }}
                        className="w-full flex items-center gap-3 p-3 rounded-xl border border-navy-100 hover:border-primary-300 hover:bg-primary-50 transition-all text-left"
                      >
                        <div className="w-8 h-8 rounded-full bg-primary-100 flex items-center justify-center flex-shrink-0">
                          <User size={14} className="text-primary-600" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="font-600 text-navy-800 text-sm truncate">{a.name}</div>
                          <div className="text-xs text-navy-400">{a.license_no} · {a.club}</div>
                        </div>
                        <span className={`text-xs px-2 py-0.5 rounded-full font-500 ${BELT_COLORS[a.belt?.toLowerCase()] || 'bg-navy-100 text-navy-600'}`}>
                          {a.belt}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Verify / confirm panel */}
              {verifyAthlete && (
                <div className="bg-white rounded-2xl border-2 border-primary-300 p-5 shadow-lg">
                  <div className="flex items-center justify-between mb-4">
                    <span className="font-700 text-navy-800 text-sm flex items-center gap-2">
                      <UserCheck size={16} className="text-primary-500" />
                      Confirmer le pointage
                    </span>
                    <button onClick={() => setVerifyAthlete(null)} className="text-navy-400 hover:text-navy-600">
                      <X size={16} />
                    </button>
                  </div>

                  <div className="flex items-center gap-4 p-4 rounded-xl bg-navy-50 mb-4">
                    <div className="w-12 h-12 rounded-full bg-primary-100 flex items-center justify-center flex-shrink-0">
                      <User size={20} className="text-primary-600" />
                    </div>
                    <div>
                      <div className="font-700 text-navy-800">{verifyAthlete.name}</div>
                      <div className="text-sm text-navy-500">{verifyAthlete.license_no} · {verifyAthlete.club}</div>
                      <div className="flex items-center gap-2 mt-1">
                        <span className={`text-xs px-2 py-0.5 rounded-full font-500 ${BELT_COLORS[verifyAthlete.belt?.toLowerCase()] || 'bg-navy-100 text-navy-600'}`}>
                          {verifyAthlete.belt}
                        </span>
                        {verifyAthlete.weight_category && (
                          <span className="text-xs px-2 py-0.5 rounded-full bg-amber-100 text-amber-700 font-500">
                            {verifyAthlete.weight_category}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Weigh-in toggle */}
                  <div className="flex items-center gap-3 mb-3">
                    <button
                      onClick={() => setVerifyWeightMode(!verifyWeightMode)}
                      className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-600 border transition-all ${
                        verifyWeightMode ? 'bg-amber-50 border-amber-300 text-amber-700' : 'bg-navy-50 border-navy-200 text-navy-500'
                      }`}
                    >
                      <Scale size={12} />
                      {verifyWeightMode ? 'Pesée activée' : 'Ajouter pesée'}
                    </button>
                  </div>

                  {verifyWeightMode && (
                    <div className="mb-3">
                      <label className="text-xs font-600 text-navy-600 mb-1 block">Poids mesuré (kg)</label>
                      <input
                        type="number"
                        step="0.1"
                        value={verifyWeight}
                        onChange={e => setVerifyWeight(e.target.value)}
                        placeholder="ex: 68.5"
                        className={inputClass}
                      />
                    </div>
                  )}

                  <div className="mb-4">
                    <label className="text-xs font-600 text-navy-600 mb-1 block">Notes (optionnel)</label>
                    <input
                      value={verifyNotes}
                      onChange={e => setVerifyNotes(e.target.value)}
                      placeholder="Remarques…"
                      className={inputClass}
                    />
                  </div>

                  {!selectedEvent && (
                    <div className="flex items-center gap-2 p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-700 text-xs mb-3">
                      <AlertCircle size={12} />
                      Sélectionnez un événement dans l'en-tête pour enregistrer le pointage
                    </div>
                  )}

                  <div className="flex gap-2">
                    <button
                      onClick={() => setVerifyAthlete(null)}
                      className="flex-1 px-4 py-2.5 rounded-xl border border-navy-200 text-navy-600 text-sm font-600 hover:bg-navy-50 transition-all"
                    >
                      Annuler
                    </button>
                    <button
                      onClick={confirmCheckin}
                      disabled={verifyLoading || !selectedEvent}
                      className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-primary-500 text-white text-sm font-600 hover:bg-primary-600 disabled:opacity-50 transition-all"
                    >
                      {verifyLoading ? <Loader2 size={14} className="animate-spin" /> : <CheckCircle2 size={14} />}
                      Confirmer
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* ── TAB: PESÉE ────────────────────────────────────────────────────── */}
        {activeTab === 'pesee' && (
          <div className="space-y-5">
            {/* Weigh-in stats */}
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-4">
              {[
                { label: 'Total', value: weighStats.total, color: 'text-navy-700', bg: 'bg-white' },
                { label: 'En attente', value: weighStats.pending, color: 'text-amber-700', bg: 'bg-amber-50' },
                { label: 'Validés', value: weighStats.passed, color: 'text-green-700', bg: 'bg-green-50' },
                { label: 'Hors catégorie', value: weighStats.failed, color: 'text-red-700', bg: 'bg-red-50' },
                { label: 'Absents', value: weighStats.absent, color: 'text-slate-500', bg: 'bg-slate-50' },
              ].map(s => (
                <div key={s.label} className={`${s.bg} rounded-2xl border border-navy-100 p-4 text-center`}>
                  <div className={`text-2xl font-800 ${s.color}`}>{s.value}</div>
                  <div className="text-xs text-navy-500 mt-1">{s.label}</div>
                </div>
              ))}
            </div>

            {/* Filters + actions */}
            <div className="bg-white rounded-2xl border border-navy-100 p-4 flex flex-col sm:flex-row gap-3">
              <div className="relative flex-1">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
                <input
                  value={weighSearch}
                  onChange={e => setWeighSearch(e.target.value)}
                  placeholder="Rechercher par nom ou licence…"
                  className="w-full pl-9 pr-4 py-2.5 rounded-xl border border-navy-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary-300"
                />
              </div>
              <select
                value={selectedComp}
                onChange={e => setSelectedComp(e.target.value)}
                className="px-3 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-700 focus:outline-none min-w-[180px]"
              >
                <option value="">Toutes les compétitions</option>
                {competitions.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
              <select
                value={weighStatusFilter}
                onChange={e => setWeighStatusFilter(e.target.value)}
                className="px-3 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-700 focus:outline-none"
              >
                <option value="all">Tous les statuts</option>
                <option value="pending">En attente</option>
                <option value="passed">Validés</option>
                <option value="failed">Hors catégorie</option>
                <option value="absent">Absents</option>
              </select>
              <button
                onClick={() => { setEditingWI({}); setShowWeighModal(true); }}
                className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-secondary-500 text-white text-sm font-600 hover:bg-secondary-600 transition-all whitespace-nowrap"
              >
                <Plus size={14} /> Nouvelle pesée
              </button>
            </div>

            {/* Weigh-in table */}
            <div className="bg-white rounded-2xl border border-navy-100 overflow-hidden">
              {weighLoading ? (
                <div className="flex items-center justify-center py-16">
                  <Loader2 size={24} className="animate-spin text-primary-500" />
                </div>
              ) : filteredWeighIns.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-16 text-navy-400">
                  <Scale size={40} className="opacity-30 mb-3" />
                  <p className="text-sm">Aucune pesée enregistrée</p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[700px]">
                    <thead>
                      <tr className="border-b border-navy-100 bg-navy-50">
                        {['Athlète', 'Licence', 'Club', 'Catégorie', 'Déclaré', 'Mesuré', 'Statut', 'Actions'].map(h => (
                          <th key={h} className="px-4 py-3 text-left text-xs font-700 text-navy-500 uppercase tracking-wide">{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-navy-50">
                      {filteredWeighIns.map(w => {
                        const cfg = WEIGH_STATUS_CONFIG[w.weigh_in_status];
                        const StatusIcon = cfg.icon;
                        return (
                          <tr key={w.id} className="hover:bg-navy-50/50 transition-colors">
                            <td className="px-4 py-3 font-600 text-navy-800 text-sm">{w.athlete_name}</td>
                            <td className="px-4 py-3 text-navy-500 text-sm font-mono">{w.license_no}</td>
                            <td className="px-4 py-3 text-navy-500 text-sm hidden md:table-cell">{w.club}</td>
                            <td className="px-4 py-3 text-navy-600 text-sm hidden md:table-cell">{w.category_name || '—'}</td>
                            <td className="px-4 py-3 text-navy-600 text-sm">{w.declared_weight ? `${w.declared_weight} kg` : '—'}</td>
                            <td className="px-4 py-3 text-navy-800 font-600 text-sm">{w.measured_weight ? `${w.measured_weight} kg` : '—'}</td>
                            <td className="px-4 py-3">
                              <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-600 ${cfg.bg} ${cfg.color}`}>
                                <StatusIcon size={11} />
                                {cfg.label}
                              </span>
                            </td>
                            <td className="px-4 py-3">
                              <div className="flex items-center gap-1">
                                <button
                                  onClick={() => quickWeighStatus(w.id, 'passed')}
                                  title="Valider"
                                  className="p-1.5 rounded-lg hover:bg-green-50 text-green-600 transition-colors"
                                >
                                  <CheckCircle2 size={14} />
                                </button>
                                <button
                                  onClick={() => quickWeighStatus(w.id, 'failed')}
                                  title="Hors catégorie"
                                  className="p-1.5 rounded-lg hover:bg-red-50 text-red-500 transition-colors"
                                >
                                  <XCircle size={14} />
                                </button>
                                <button
                                  onClick={() => { setEditingWI(w); setShowWeighModal(true); }}
                                  title="Modifier"
                                  className="p-1.5 rounded-lg hover:bg-navy-100 text-navy-500 transition-colors"
                                >
                                  <Pencil size={14} />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}

        {/* ── TAB: LOG ──────────────────────────────────────────────────────── */}
        {activeTab === 'log' && (
          <div className="space-y-5">
            <div className="bg-white rounded-2xl border border-navy-100 p-4 flex flex-col sm:flex-row gap-3 items-center justify-between">
              <div className="flex items-center gap-3">
                <Filter size={14} className="text-navy-400" />
                <select
                  value={filterSession}
                  onChange={e => setFilterSession(e.target.value)}
                  className="px-3 py-2 rounded-xl border border-navy-200 text-sm text-navy-700 focus:outline-none"
                >
                  <option value="all">Toutes les sessions</option>
                  {SESSION_LABELS.map(s => <option key={s} value={s}>{s}</option>)}
                </select>
              </div>
              <button
                onClick={loadCheckins}
                className="flex items-center gap-2 px-3 py-2 rounded-xl border border-navy-200 text-navy-600 text-sm hover:bg-navy-50 transition-all"
              >
                <RefreshCw size={13} /> Actualiser
              </button>
            </div>

            <div className="bg-white rounded-2xl border border-navy-100 overflow-hidden">
              {checkinsLoading ? (
                <div className="flex items-center justify-center py-16">
                  <Loader2 size={24} className="animate-spin text-primary-500" />
                </div>
              ) : !selectedEvent ? (
                <div className="flex flex-col items-center justify-center py-16 text-navy-400">
                  <CalendarDays size={40} className="opacity-30 mb-3" />
                  <p className="text-sm">Sélectionnez un événement pour voir le journal</p>
                </div>
              ) : checkins.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-16 text-navy-400">
                  <ClipboardList size={40} className="opacity-30 mb-3" />
                  <p className="text-sm">Aucun pointage enregistré pour cet événement</p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[600px]">
                    <thead>
                      <tr className="border-b border-navy-100 bg-navy-50">
                        {['Athlète', 'Licence', 'Club', 'Session', 'Méthode', 'Heure', 'Statut'].map(h => (
                          <th key={h} className="px-4 py-3 text-left text-xs font-700 text-navy-500 uppercase tracking-wide">{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-navy-50">
                      {checkins.map(c => (
                        <tr key={c.id} className="hover:bg-navy-50/50 transition-colors">
                          <td className="px-4 py-3 font-600 text-navy-800 text-sm">{c.athlete_name}</td>
                          <td className="px-4 py-3 text-navy-500 text-sm font-mono">{c.license_no}</td>
                          <td className="px-4 py-3 text-navy-500 text-sm hidden md:table-cell">{c.club || '—'}</td>
                          <td className="px-4 py-3">
                            <span className="text-xs px-2 py-0.5 rounded-full bg-primary-50 text-primary-700 font-500">{c.session_label || 'Général'}</span>
                          </td>
                          <td className="px-4 py-3">
                            <span className={`text-xs px-2 py-0.5 rounded-full font-500 ${c.checkin_method === 'qr_scan' ? 'bg-purple-50 text-purple-700' : 'bg-navy-100 text-navy-600'}`}>
                              {c.checkin_method === 'qr_scan' ? 'QR Scan' : 'Manuel'}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-navy-600 text-sm hidden lg:table-cell">
                            {new Date(c.checkin_at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}
                          </td>
                          <td className="px-4 py-3">
                            {c.checkout_at ? (
                              <span className="inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 font-500">
                                <LogOutIcon size={10} /> Parti
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full bg-green-50 text-green-700 font-500">
                                <CheckCircle2 size={10} /> Présent
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* ── Weigh-in Modal ──────────────────────────────────────────────────── */}
      {showWeighModal && editingWI !== null && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between px-6 py-4 border-b border-navy-100">
              <h3 className="font-700 text-navy-800 flex items-center gap-2">
                <Scale size={16} className="text-secondary-500" />
                {editingWI.id ? 'Modifier la pesée' : 'Nouvelle pesée'}
              </h3>
              <button onClick={() => { setShowWeighModal(false); setEditingWI(null); }} className="text-navy-400 hover:text-navy-600">
                <X size={18} />
              </button>
            </div>
            <div className="p-6 space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="text-xs font-600 text-navy-600 mb-1 block">Nom de l'athlète *</label>
                  <input value={editingWI.athlete_name || ''} onChange={e => setEditingWI(p => ({ ...p!, athlete_name: e.target.value }))} className={inputClass} placeholder="Nom complet" />
                </div>
                <div>
                  <label className="text-xs font-600 text-navy-600 mb-1 block">N° Licence</label>
                  <input value={editingWI.license_no || ''} onChange={e => setEditingWI(p => ({ ...p!, license_no: e.target.value }))} className={inputClass} placeholder="TKD-XXXXX" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="text-xs font-600 text-navy-600 mb-1 block">Club</label>
                  <input value={editingWI.club || ''} onChange={e => setEditingWI(p => ({ ...p!, club: e.target.value }))} className={inputClass} placeholder="Nom du club" />
                </div>
                <div>
                  <label className="text-xs font-600 text-navy-600 mb-1 block">Catégorie</label>
                  <input value={editingWI.category_name || ''} onChange={e => setEditingWI(p => ({ ...p!, category_name: e.target.value }))} className={inputClass} placeholder="ex: -68 kg" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="text-xs font-600 text-navy-600 mb-1 block">Poids déclaré (kg)</label>
                  <input type="number" step="0.1" value={editingWI.declared_weight || ''} onChange={e => setEditingWI(p => ({ ...p!, declared_weight: parseFloat(e.target.value) || null }))} className={inputClass} placeholder="0.0" />
                </div>
                <div>
                  <label className="text-xs font-600 text-navy-600 mb-1 block">Poids mesuré (kg)</label>
                  <input type="number" step="0.1" value={editingWI.measured_weight || ''} onChange={e => setEditingWI(p => ({ ...p!, measured_weight: parseFloat(e.target.value) || null }))} className={inputClass} placeholder="0.0" />
                </div>
              </div>
              <div>
                <label className="text-xs font-600 text-navy-600 mb-1 block">Statut</label>
                <select value={editingWI.weigh_in_status || 'pending'} onChange={e => setEditingWI(p => ({ ...p!, weigh_in_status: e.target.value as WeighInStatus }))} className={inputClass}>
                  <option value="pending">En attente</option>
                  <option value="passed">Validé</option>
                  <option value="failed">Hors catégorie</option>
                  <option value="absent">Absent</option>
                </select>
              </div>
              <div>
                <label className="text-xs font-600 text-navy-600 mb-1 block">Notes</label>
                <textarea value={editingWI.notes || ''} onChange={e => setEditingWI(p => ({ ...p!, notes: e.target.value }))} rows={2} className={`${inputClass} resize-none`} placeholder="Remarques…" />
              </div>
            </div>
            <div className="flex gap-3 px-6 pb-6">
              <button onClick={() => { setShowWeighModal(false); setEditingWI(null); }} className="flex-1 px-4 py-2.5 rounded-xl border border-navy-200 text-navy-600 text-sm font-600 hover:bg-navy-50 transition-all">
                Annuler
              </button>
              <button onClick={saveWeighIn} disabled={savingWeigh} className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-secondary-500 text-white text-sm font-600 hover:bg-secondary-600 disabled:opacity-50 transition-all">
                {savingWeigh ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                Enregistrer
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// Small inline icon to avoid import conflict
function LogOutIcon({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
      <polyline points="16 17 21 12 16 7" />
      <line x1="21" y1="12" x2="9" y2="12" />
    </svg>
  );
}
