'use client';
import React, { useState, useEffect, useCallback, useRef, type FormEvent } from 'react';
import TopBar from '@/components/TopBar';
import { Scale, Plus, Search, X, Save, CheckCircle2, Clock, AlertCircle, RefreshCw, Pencil, Hash, Zap, Link2, FileText, Camera, CameraOff, QrCode, ScanLine, LoaderCircle } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useStaffGuard } from '@/hooks/useStaffGuard';
import { useToast, ToastContainer } from '@/components/ui/Toast';

type WeighInStatus = 'pending' | 'passed' | 'failed' | 'absent';
type AutoAssignmentStatus = 'none' | 'assigned' | 'no_match' | 'skipped';

interface WeighIn {
  id: string;
  competition_id: string;
  athlete_id?: string | null;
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
  gender: string;
  age_group: string;
  auto_assigned_category_id: string | null;
  auto_assigned_category_name: string;
  auto_assignment_status: AutoAssignmentStatus;
  auto_assigned_at: string | null;
  // Linked registration
  linked_entry_id?: string | null;
  linked_entry_status?: string | null;
}

interface Competition {
  id: string;
  name: string;
  comp_type: string;
}

// Registration entry linked to a weigh-in
interface LinkedEntry {
  id: string;
  athlete_name?: string;
  competition_name?: string;
  discipline?: string;
  category_name?: string;
  weight_category?: string;
  admin_approval_status?: string;
  weigh_in_status?: string;
}

const statusConfig: Record<WeighInStatus, { label: string; color: string; bg: string; icon: React.ElementType }> = {
  pending: { label: 'En attente', color: 'text-amber-700', bg: 'bg-amber-50 border border-amber-200', icon: Clock },
  passed:  { label: 'Validé',     color: 'text-green-700', bg: 'bg-green-50 border border-green-200', icon: CheckCircle2 },
  failed:  { label: 'Hors cat.', color: 'text-red-700',   bg: 'bg-red-50 border border-red-200',     icon: AlertCircle },
  absent:  { label: 'Absent',     color: 'text-navy-500',  bg: 'bg-navy-50 border border-navy-200',   icon: X },
};

const autoAssignConfig: Record<AutoAssignmentStatus, { label: string; color: string; bg: string } | null> = {
  none:     null,
  skipped:  null,
  assigned: { label: 'Bracket auto-assigné', color: 'text-emerald-700', bg: 'bg-emerald-50 border border-emerald-200' },
  no_match: { label: 'Aucun bracket trouvé', color: 'text-orange-700',  bg: 'bg-orange-50 border border-orange-200' },
};

const registrationStatusConfig: Record<string, { label: string; color: string; bg: string }> = {
  pending:  { label: 'Inscription en attente', color: 'text-amber-700', bg: 'bg-amber-50 border border-amber-200' },
  approved: { label: 'Inscription approuvée',  color: 'text-green-700', bg: 'bg-green-50 border border-green-200' },
  rejected: { label: 'Inscription rejetée',    color: 'text-red-700',   bg: 'bg-red-50 border border-red-200' },
};

const AGE_GROUPS = ['Poussin', 'Benjamin', 'Minime', 'Cadet', 'Junior', 'Senior', 'Vétéran'];

export default function WeighInPage() {
  const supabase = createClient();
  const { user, profile } = useAuth();
  const { isAuthorized, isLoading: guardLoading } = useStaffGuard();
  const { toasts, addToast, removeToast } = useToast();

  const [weighIns, setWeighIns] = useState<WeighIn[]>([]);
  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [selectedComp, setSelectedComp] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [showModal, setShowModal] = useState(false);
  const [editingWI, setEditingWI] = useState<Partial<WeighIn> | null>(null);
  const [lastAutoAssign, setLastAutoAssign] = useState<{ name: string; status: AutoAssignmentStatus } | null>(null);
  const [linkedEntries, setLinkedEntries] = useState<Record<string, LinkedEntry>>({});
  const [showQrScanner, setShowQrScanner] = useState(false);
  const [qrCameraActive, setQrCameraActive] = useState(false);
  const [qrCameraError, setQrCameraError] = useState('');
  const [qrLookupBusy, setQrLookupBusy] = useState(false);
  const [manualQrValue, setManualQrValue] = useState('');
  const qrVideoRef = useRef<HTMLVideoElement>(null);
  const qrCanvasRef = useRef<HTMLCanvasElement>(null);
  const qrStreamRef = useRef<MediaStream | null>(null);
  const qrFrameRef = useRef<number | null>(null);
  const qrCameraActiveRef = useRef(false);
  const qrLookupBusyRef = useRef(false);
  const canScanQr = profile?.role === 'federation' || profile?.role === 'ligue';

  // Fetch linked registration entries for the selected competition
  const fetchLinkedEntries = useCallback(async (compId: string) => {
    if (!isAuthorized || !compId) return;
    const { data } = await supabase
      .from('athlete_competition_entries')
      .select(`
        id,
        athlete_id,
        competition_name,
        discipline,
        category_name,
        weight_category,
        admin_approval_status,
        weigh_in_status,
        athletes!athlete_competition_entries_athlete_id_fkey ( license_no )
      `)
      .eq('competition_id', compId);
    if (data) {
      const map: Record<string, LinkedEntry> = {};
      (data as any[]).forEach(e => {
        const athlete = Array.isArray(e.athletes) ? e.athletes[0] : e.athletes;
        if (athlete?.license_no) map[athlete.license_no] = e;
        if (e.athlete_id) map[e.athlete_id] = e;
      });
      setLinkedEntries(map);
    }
  }, [isAuthorized]);

  const fetchData = useCallback(async () => {
    if (!isAuthorized) return;
    setLoading(true);
    const query = supabase.from('athlete_weigh_ins').select('*').order('created_at', { ascending: false });
    if (selectedComp) query.eq('competition_id', selectedComp);
    const { data, error } = await query;
    if (error) addToast({ type: 'error', message: error.message });
    else setWeighIns((data as WeighIn[]) || []);
    setLoading(false);
  }, [selectedComp, isAuthorized]);

  useEffect(() => {
    if (!isAuthorized) return;
    const fetchComps = async () => {
      const { data } = await supabase.from('competitions').select('id, name, comp_type').order('date_start', { ascending: false });
      if (data) setCompetitions(data as Competition[]);
    };
    fetchComps();
  }, [isAuthorized]);

  useEffect(() => { if (isAuthorized) fetchData(); }, [fetchData, isAuthorized]);

  useEffect(() => {
    if (isAuthorized && selectedComp) fetchLinkedEntries(selectedComp);
  }, [isAuthorized, selectedComp, fetchLinkedEntries]);

  useEffect(() => {
    if (!isAuthorized || !selectedComp) return;
    const ch = supabase.channel(`weigh-ins-${selectedComp}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'athlete_weigh_ins' }, fetchData)
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [isAuthorized, selectedComp, fetchData]);

  // Get linked registration for a weigh-in record
  const getLinkedEntry = (wi: WeighIn): LinkedEntry | null => {
    if (wi.athlete_id && linkedEntries[wi.athlete_id]) return linkedEntries[wi.athlete_id];
    if (wi.license_no && linkedEntries[wi.license_no]) return linkedEntries[wi.license_no];
    return null;
  };

  const saveWeighIn = async () => {
    if (!editingWI) return;
    setSaving(true);
    setLastAutoAssign(null);
    const payload = {
      competition_id: editingWI.competition_id || selectedComp || null,
      athlete_id: editingWI.athlete_id,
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
      gender: editingWI.gender || 'H',
      age_group: editingWI.age_group || '',
    };
    let err;
    let savedId: string | null = null;
    if (editingWI.id) {
      const { error } = await supabase.from('athlete_weigh_ins').update(payload).eq('id', editingWI.id);
      err = error;
      savedId = editingWI.id;
    } else {
      const { data, error } = await supabase.from('athlete_weigh_ins').insert(payload).select('id').single();
      err = error;
      savedId = data?.id || null;
    }
    setSaving(false);
    if (err) {
      addToast({ type: 'error', message: (err as any).message });
    } else {
      if (savedId && payload.weigh_in_status === 'passed' && payload.measured_weight) {
        const { data: saved } = await supabase
          .from('athlete_weigh_ins')
          .select('auto_assignment_status, auto_assigned_category_name, license_no, athlete_id')
          .eq('id', savedId)
          .single();
        if (saved) {
          const assignStatus = saved.auto_assignment_status as AutoAssignmentStatus;
          let registrationSyncError = '';

          if (assignStatus === 'assigned' && (!saved.auto_assigned_category_name || !payload.competition_id)) {
            registrationSyncError = 'Compétition ou catégorie assignée manquante.';
          }

          if (assignStatus === 'assigned' && saved.auto_assigned_category_name && payload.competition_id) {
            let athleteId = saved.athlete_id || editingWI.athlete_id || null;
            const licenseNo = saved.license_no || payload.license_no;
            if (!athleteId && licenseNo) {
              const { data: athlete, error: athleteLookupError } = await supabase
                .from('athletes')
                .select('id')
                .eq('license_no', licenseNo)
                .maybeSingle();
              if (athleteLookupError) registrationSyncError = athleteLookupError.message;
              else athleteId = athlete?.id || null;
            }

            if (!registrationSyncError && !athleteId) {
              registrationSyncError = 'Aucun dossier athlète lié à cette pesée.';
            } else if (!registrationSyncError && athleteId) {
              const { data: updatedEntries, error: entrySyncError } = await supabase
                .from('athlete_competition_entries')
                .update({ weight_category: saved.auto_assigned_category_name })
                .eq('competition_id', payload.competition_id)
                .eq('athlete_id', athleteId)
                .ilike('discipline', 'kyorugi')
                .select('id');
              if (entrySyncError) registrationSyncError = entrySyncError.message;
              else if (!updatedEntries?.length) {
                registrationSyncError = 'Aucune inscription Kyorugi accessible n’a été mise à jour.';
              }
            }
          }

          setLastAutoAssign({ name: saved.auto_assigned_category_name || '', status: assignStatus });
          if (assignStatus === 'assigned') {
            if (registrationSyncError) {
              addToast({ type: 'error', message: `Pesée enregistrée et bracket assigné, mais la catégorie d’inscription n’a pas été synchronisée : ${registrationSyncError}` });
            } else {
              addToast({ type: 'success', message: `Pesée validée — bracket assigné : ${saved.auto_assigned_category_name}. Catégorie d’inscription synchronisée.` });
            }
          } else if (assignStatus === 'no_match') {
            addToast({ type: 'error', message: '⚠️ Pesée validée — Aucun bracket correspondant trouvé pour ce poids/genre/catégorie d\'âge' });
          } else {
            addToast({ type: 'success', message: 'Pesée enregistrée' });
          }
        } else {
          addToast({ type: 'success', message: 'Pesée enregistrée' });
        }
      } else if (payload.weigh_in_status === 'failed') {
        addToast({ type: 'error', message: 'Pesée hors catégorie enregistrée. Le statut de l’inscription est synchronisé automatiquement.' });
      } else if (payload.weigh_in_status === 'absent') {
        addToast({ type: 'error', message: 'Absence enregistrée. Le statut de l’inscription est synchronisé automatiquement.' });
      } else {
        addToast({ type: 'success', message: 'Pesée enregistrée' });
      }
      setShowModal(false);
      setEditingWI(null);
      fetchData();
      if (selectedComp) fetchLinkedEntries(selectedComp);
    }
  };

  const stopQrCamera = useCallback(() => {
    qrCameraActiveRef.current = false;
    if (qrFrameRef.current !== null) cancelAnimationFrame(qrFrameRef.current);
    qrFrameRef.current = null;
    qrStreamRef.current?.getTracks().forEach(track => track.stop());
    qrStreamRef.current = null;
    if (qrVideoRef.current) qrVideoRef.current.srcObject = null;
    setQrCameraActive(false);
  }, []);

  const handleQrLookup = useCallback(async (rawValue: string) => {
    const raw = rawValue.trim();
    if (!raw || qrLookupBusyRef.current) return;
    if (!selectedComp) {
      setQrCameraError('Choisissez une compétition avant de scanner un athlète.');
      return;
    }

    qrLookupBusyRef.current = true;
    setQrLookupBusy(true);
    setQrCameraError('');
    try {
      let payload: Record<string, unknown> | null = null;
      try {
        const parsed: unknown = JSON.parse(raw);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          payload = parsed as Record<string, unknown>;
        }
      } catch {
        // Les QR de licence contiennent souvent directement le numéro.
      }

      const payloadText = (...keys: string[]) => {
        for (const key of keys) {
          const value = payload?.[key];
          if (typeof value === 'string' && value.trim()) return value.trim();
        }
        return '';
      };

      let licenseNo = payloadText('license_no', 'license', 'athlete_license', 'licenseNo');
      let athleteId = payloadText('athlete_id', 'athleteId', 'id');
      const badgeToken = payloadText('qr_token', 'token');
      let badgeMatched = false;

      if (badgeToken || (!licenseNo && !athleteId)) {
        const { data: badge, error: badgeError } = await supabase
          .from('accreditation_badges')
          .select('access_level, athlete_license, competition_id, is_active, valid_from, valid_until')
          .eq('qr_token', badgeToken || raw)
          .maybeSingle();
        if (badgeError) throw new Error(`Vérification du badge impossible : ${badgeError.message}`);
        if (badge) {
          badgeMatched = true;
          if (badge.access_level !== 'athlete') throw new Error('Ce QR appartient à un badge qui n’est pas celui d’un athlète.');
          if (!badge.is_active) throw new Error('Ce badge d’athlète est désactivé.');
          const now = Date.now();
          if (new Date(badge.valid_from).getTime() > now) throw new Error('Ce badge n’est pas encore valide.');
          if (badge.valid_until && new Date(badge.valid_until).getTime() < now) throw new Error('Ce badge d’athlète a expiré.');
          if (badge.competition_id && badge.competition_id !== selectedComp) {
            throw new Error('Ce badge est associé à une autre compétition.');
          }
          licenseNo = badge.athlete_license || '';
          if (!licenseNo) throw new Error('Ce badge n’est pas relié à un numéro de licence.');
        }
      }

      if (!licenseNo && !athleteId && !badgeMatched) licenseNo = raw;
      if (!licenseNo && !athleteId) throw new Error('Le QR ne contient ni numéro de licence ni identifiant d’athlète.');

      let athleteQuery = supabase
        .from('athletes')
        .select('id, name, license_no, club, gender, weight_category:category');
      athleteQuery = licenseNo
        ? athleteQuery.eq('license_no', licenseNo)
        : athleteQuery.eq('id', athleteId);
      const { data: athlete, error: athleteError } = await athleteQuery.maybeSingle();
      if (athleteError) throw new Error(`Recherche de l’athlète impossible : ${athleteError.message}`);
      if (!athlete) throw new Error(`Aucun athlète ne correspond à ${licenseNo || athleteId}.`);

      const { data: existingWeighIn, error: existingError } = await supabase
        .from('athlete_weigh_ins')
        .select('*')
        .eq('competition_id', selectedComp)
        .eq('license_no', athlete.license_no)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (existingError) throw new Error(`Vérification de la pesée existante impossible : ${existingError.message}`);

      const storedGender = String(existingWeighIn?.gender || athlete.gender || 'H').trim().toLocaleLowerCase('fr');
      const gender = ['f', 'femme', 'féminin', 'female'].includes(storedGender)
        ? 'F'
        : ['mixte', 'mixed'].includes(storedGender) ? 'Mixte' : 'H';
      setLastAutoAssign(null);
      setEditingWI({
        ...(existingWeighIn as Partial<WeighIn> | null),
        competition_id: selectedComp,
        athlete_id: athlete.id,
        athlete_name: athlete.name,
        license_no: athlete.license_no,
        club: athlete.club || '',
        category_name: existingWeighIn?.category_name || athlete.weight_category || '',
        gender,
        age_group: existingWeighIn?.age_group || '',
        declared_weight: existingWeighIn?.declared_weight ?? null,
        measured_weight: existingWeighIn?.measured_weight ?? null,
        weigh_in_status: existingWeighIn?.weigh_in_status || 'pending',
        weigh_in_time: existingWeighIn?.weigh_in_time || new Date().toISOString(),
        official_name: existingWeighIn?.official_name || user?.email || '',
        notes: existingWeighIn?.notes || '',
      });
      setManualQrValue('');
      stopQrCamera();
      setShowQrScanner(false);
      setShowModal(true);
      addToast({
        type: 'success',
        message: existingWeighIn
          ? `${athlete.name} identifié — pesée existante ouverte pour modification.`
          : `${athlete.name} identifié — saisissez son poids mesuré.`,
      });
    } catch (error) {
      setQrCameraError(error instanceof Error ? error.message : 'Le QR n’a pas pu être vérifié.');
    } finally {
      qrLookupBusyRef.current = false;
      setQrLookupBusy(false);
    }
  }, [addToast, selectedComp, stopQrCamera, supabase, user?.email]);

  const scanQrFrame = useCallback(() => {
    if (!qrCameraActiveRef.current || qrLookupBusyRef.current) return;
    const video = qrVideoRef.current;
    const canvas = qrCanvasRef.current;
    if (!video || !canvas || video.readyState < HTMLMediaElement.HAVE_ENOUGH_DATA) {
      qrFrameRef.current = requestAnimationFrame(scanQrFrame);
      return;
    }

    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) {
      qrFrameRef.current = requestAnimationFrame(scanQrFrame);
      return;
    }

    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    context.drawImage(video, 0, 0, canvas.width, canvas.height);
    const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
    import('jsqr').then(({ default: jsQR }) => {
      if (!qrCameraActiveRef.current || qrLookupBusyRef.current) return;
      const code = jsQR(pixels.data, pixels.width, pixels.height, { inversionAttempts: 'dontInvert' });
      if (code?.data) {
        stopQrCamera();
        void handleQrLookup(code.data);
      } else if (qrCameraActiveRef.current) {
        qrFrameRef.current = requestAnimationFrame(scanQrFrame);
      }
    }).catch(() => {
      if (qrCameraActiveRef.current) {
        setQrCameraError('Le lecteur QR n’a pas pu démarrer. Réessayez ou saisissez le code manuellement.');
        stopQrCamera();
      }
    });
  }, [handleQrLookup, stopQrCamera]);

  const startQrCamera = useCallback(async () => {
    setQrCameraError('');
    if (!selectedComp) {
      setQrCameraError('Choisissez une compétition avant de scanner un athlète.');
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      setQrCameraError('La caméra nécessite un navigateur compatible et une connexion sécurisée (HTTPS).');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: 'environment' } },
      });
      qrStreamRef.current = stream;
      if (!qrVideoRef.current) {
        stopQrCamera();
        setQrCameraError('La caméra n’est pas disponible dans cette fenêtre.');
        return;
      }
      qrVideoRef.current.srcObject = stream;
      await qrVideoRef.current.play();
      qrCameraActiveRef.current = true;
      setQrCameraActive(true);
      qrFrameRef.current = requestAnimationFrame(scanQrFrame);
    } catch (error) {
      stopQrCamera();
      setQrCameraError(error instanceof Error ? `Accès à la caméra refusé : ${error.message}` : 'Impossible d’accéder à la caméra. Vérifiez les permissions.');
    }
  }, [scanQrFrame, selectedComp, stopQrCamera]);

  useEffect(() => () => stopQrCamera(), [stopQrCamera]);

  const quickStatus = async (id: string, status: WeighInStatus) => {
    const { error } = await supabase.from('athlete_weigh_ins').update({ weigh_in_status: status, weigh_in_time: new Date().toISOString() }).eq('id', id);
    if (error) {
      addToast({ type: 'error', message: error.message });
    } else {
      if (status === 'passed') {
        const { data: updated } = await supabase
          .from('athlete_weigh_ins')
          .select('auto_assignment_status, auto_assigned_category_name')
          .eq('id', id)
          .single();
        if (updated?.auto_assignment_status === 'assigned') {
          addToast({ type: 'success', message: `✅ Bracket auto-assigné : ${updated.auto_assigned_category_name}. Inscription mise à jour.` });
        } else if (updated?.auto_assignment_status === 'no_match') {
          addToast({ type: 'error', message: '⚠️ Aucun bracket correspondant trouvé — vérifiez le poids et la catégorie d\'âge' });
        } else {
          addToast({ type: 'success', message: 'Pesée validée — inscription mise à jour' });
        }
      } else if (status === 'failed') {
        addToast({ type: 'error', message: '⚠️ Hors catégorie — inscription automatiquement rejetée.' });
      } else if (status === 'absent') {
        addToast({ type: 'error', message: '⚠️ Absent — inscription automatiquement rejetée.' });
      } else {
        addToast({ type: 'success', message: 'Statut mis à jour' });
      }
      fetchData();
      if (selectedComp) fetchLinkedEntries(selectedComp);
    }
  };

  const filtered = weighIns.filter(w => {
    const matchSearch = !search || w.athlete_name?.toLowerCase().includes(search.toLowerCase()) || w.license_no?.toLowerCase().includes(search.toLowerCase());
    const matchStatus = statusFilter === 'all' || w.weigh_in_status === statusFilter;
    return matchSearch && matchStatus;
  });

  const stats = {
    total: weighIns.length,
    passed: weighIns.filter(w => w.weigh_in_status === 'passed').length,
    failed: weighIns.filter(w => w.weigh_in_status === 'failed').length,
    pending: weighIns.filter(w => w.weigh_in_status === 'pending').length,
    absent: weighIns.filter(w => w.weigh_in_status === 'absent').length,
    autoAssigned: weighIns.filter(w => w.auto_assignment_status === 'assigned').length,
    linkedCount: weighIns.filter(w => getLinkedEntry(w) !== null).length,
  };

  const inputClass = 'w-full px-3.5 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 placeholder-navy-300 focus:outline-none focus:ring-2 focus:ring-primary-300 focus:border-primary-400 transition-all bg-white';

  if (guardLoading) {
    return <div className="min-h-screen bg-slate-50 flex items-center justify-center" role="status">Vérification des autorisations…</div>;
  }

  if (!isAuthorized) {
    return <div className="min-h-screen bg-slate-50 flex items-center justify-center"><p className="text-sm text-navy-600" role="alert">Accès réservé au personnel autorisé.</p></div>;
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <div className="gradient-navy relative overflow-hidden">
        <div className="absolute inset-0 opacity-10">
          <div className="absolute top-0 right-1/4 w-96 h-96 bg-secondary-500 rounded-full blur-3xl" />
        </div>
        <div className="relative max-w-screen-2xl mx-auto px-4 lg:px-8 xl:px-10 2xl:px-16 py-8">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <div className="flex items-center gap-3 mb-2">
                <div className="p-2 rounded-xl bg-secondary-500/20 border border-secondary-500/30">
                  <Scale size={20} className="text-secondary-300" />
                </div>
                <h1 className="text-2xl lg:text-3xl font-800 text-white">Module de Pesée</h1>
              </div>
              <p className="text-navy-300 text-sm">Saisie du poids réel · Validation/rejet automatique de l&apos;inscription · Affectation au bracket</p>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <select value={selectedComp} onChange={e => setSelectedComp(e.target.value)}
                className="px-3 py-2 rounded-xl border border-white/20 bg-white/10 text-white text-sm focus:outline-none min-w-[200px]">
                <option value="">Toutes les compétitions</option>
                {competitions.map(c => <option key={c.id} value={c.id} className="text-navy-800 bg-white">{c.name}</option>)}
              </select>
              {canScanQr && (
                <button
                  onClick={() => { setQrCameraError(''); setShowQrScanner(true); }}
                  disabled={!selectedComp}
                  title={!selectedComp ? 'Choisissez une compétition avant de scanner' : 'Identifier un athlète par QR'}
                  className="flex items-center gap-2 px-4 py-2 rounded-xl border border-white/25 text-white text-sm font-600 hover:bg-white/10 disabled:opacity-50 disabled:cursor-not-allowed transition-all"
                >
                  <QrCode size={14} /> Scanner QR
                </button>
              )}
              <button onClick={() => { setEditingWI({}); setShowModal(true); }}
                className="flex items-center gap-2 px-4 py-2 rounded-xl bg-secondary-500 text-white text-sm font-600 hover:bg-secondary-600 transition-all">
                <Plus size={14} /> Nouvelle pesée
              </button>
            </div>
          </div>
        </div>
      </div>

      <div className="max-w-screen-2xl mx-auto px-4 lg:px-8 xl:px-10 2xl:px-16 py-6 space-y-6">
        {/* Stats */}
        <div className="grid grid-cols-2 sm:grid-cols-7 gap-4">
          {[
            { label: 'Total', value: stats.total, color: 'text-navy-700', bg: 'bg-white' },
            { label: 'En attente', value: stats.pending, color: 'text-amber-700', bg: 'bg-amber-50' },
            { label: 'Validés', value: stats.passed, color: 'text-green-700', bg: 'bg-green-50' },
            { label: 'Hors catégorie', value: stats.failed, color: 'text-red-700', bg: 'bg-red-50' },
            { label: 'Absents', value: stats.absent, color: 'text-navy-500', bg: 'bg-navy-50' },
            { label: 'Brackets assignés', value: stats.autoAssigned, color: 'text-emerald-700', bg: 'bg-emerald-50' },
            { label: 'Inscriptions liées', value: stats.linkedCount, color: 'text-blue-700', bg: 'bg-blue-50' },
          ].map(s => (
            <div key={s.label} className={`${s.bg} rounded-2xl border border-navy-100 p-4 text-center`}>
              <div className={`text-2xl font-800 ${s.color}`}>{s.value}</div>
              <div className="text-xs text-navy-500 mt-1">{s.label}</div>
            </div>
          ))}
        </div>

        {/* Workflow info banner */}
        <div className="bg-blue-50 border border-blue-200 rounded-2xl p-4 space-y-2">
          <div className="flex items-start gap-3">
            <div className="p-1.5 rounded-lg bg-blue-100 flex-shrink-0 mt-0.5">
              <Link2 size={14} className="text-blue-600" />
            </div>
            <div>
              <p className="text-sm font-600 text-blue-800">Pesée intégrée dans la validation des inscriptions</p>
              <ul className="text-xs text-blue-700 mt-1 space-y-0.5 list-disc list-inside">
                <li><strong>Validé (✓)</strong> — l&apos;inscription reste en attente de validation finale par le staff</li>
                <li><strong>Hors catégorie (✗)</strong> — l&apos;inscription est automatiquement <strong>rejetée</strong> avec motif de pesée</li>
                <li><strong>Absent</strong> — l&apos;inscription est automatiquement <strong>rejetée</strong> pour absence à la pesée</li>
              </ul>
            </div>
          </div>
          <div className="flex items-start gap-3">
            <div className="p-1.5 rounded-lg bg-emerald-100 flex-shrink-0 mt-0.5">
              <Zap size={14} className="text-emerald-600" />
            </div>
            <div>
              <p className="text-sm font-600 text-emerald-800">Affectation automatique au bracket activée</p>
              <p className="text-xs text-emerald-600 mt-0.5">
                Lorsqu&apos;une pesée est validée avec un poids mesuré, l&apos;athlète est automatiquement placé dans la catégorie de bracket correspondante selon les templates officiels WT.
              </p>
            </div>
          </div>
        </div>

        {/* Filters */}
        <div className="bg-white rounded-2xl border border-navy-100 p-4 flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
            <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Rechercher par nom ou licence..."
              className="w-full pl-9 pr-4 py-2.5 rounded-xl border border-navy-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary-300" />
          </div>
          <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)}
            className="px-3 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-700 focus:outline-none">
            <option value="all">Tous</option>
            <option value="pending">En attente</option>
            <option value="passed">Validés</option>
            <option value="failed">Hors catégorie</option>
            <option value="absent">Absents</option>
          </select>
          <button onClick={fetchData} className="flex items-center gap-2 px-4 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-600 hover:bg-navy-50">
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} /> Actualiser
          </button>
        </div>

        {/* Table */}
        <div className="bg-white rounded-2xl border border-navy-100 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-navy-50 border-b border-navy-100">
                <tr>
                  {['Athlète', 'Club', 'Catégorie déclarée', 'Poids déclaré', 'Poids mesuré', 'Écart', 'Bracket assigné', 'Statut pesée', 'Inscription', 'Actions'].map(h => (
                    <th key={h} className="px-4 py-3 text-left text-xs font-700 text-navy-600 uppercase tracking-wide">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-navy-50">
                {loading ? (
                  <tr><td colSpan={10} className="px-4 py-12 text-center text-navy-400">Chargement...</td></tr>
                ) : filtered.length === 0 ? (
                  <tr><td colSpan={10} className="px-4 py-12 text-center">
                    <Scale size={32} className="text-navy-200 mx-auto mb-2" />
                    <p className="text-navy-400 text-sm">Aucune pesée enregistrée</p>
                  </td></tr>
                ) : filtered.map(wi => {
                  const sc = statusConfig[wi.weigh_in_status];
                  const StatusIcon = sc.icon;
                  const diff = wi.measured_weight && wi.declared_weight ? (wi.measured_weight - wi.declared_weight).toFixed(1) : null;
                  const diffColor = diff ? (parseFloat(diff) > 0.5 ? 'text-red-600' : parseFloat(diff) < -0.5 ? 'text-amber-600' : 'text-green-600') : 'text-navy-400';
                  const autoConf = wi.auto_assignment_status ? autoAssignConfig[wi.auto_assignment_status] : null;
                  const linkedEntry = getLinkedEntry(wi);
                  const regStatusCfg = linkedEntry?.admin_approval_status ? registrationStatusConfig[linkedEntry.admin_approval_status] : null;
                  return (
                    <tr key={wi.id} className="hover:bg-slate-50 transition-colors">
                      <td className="px-4 py-3">
                        <div className="font-600 text-navy-800">{wi.athlete_name}</div>
                        <div className="text-xs text-navy-400 flex items-center gap-1"><Hash size={10} />{wi.license_no || 'N/A'}</div>
                        {wi.gender && <div className="text-xs text-navy-400 mt-0.5">{wi.gender}{wi.age_group ? ` · ${wi.age_group}` : ''}</div>}
                      </td>
                      <td className="px-4 py-3 text-navy-600">{wi.club || '—'}</td>
                      <td className="px-4 py-3">
                        <span className="px-2 py-1 rounded-lg bg-primary-50 text-primary-700 text-xs font-600">{wi.category_name || '—'}</span>
                        {wi.category_confirmed && <span className="ml-1 text-green-600 text-xs">✓</span>}
                      </td>
                      <td className="px-4 py-3 text-navy-700 font-600">{wi.declared_weight ? `${wi.declared_weight} kg` : '—'}</td>
                      <td className="px-4 py-3 text-navy-700 font-700">{wi.measured_weight ? `${wi.measured_weight} kg` : '—'}</td>
                      <td className={`px-4 py-3 font-600 ${diffColor}`}>{diff ? `${parseFloat(diff) > 0 ? '+' : ''}${diff} kg` : '—'}</td>
                      <td className="px-4 py-3">
                        {autoConf ? (
                          <div className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-lg text-xs font-600 ${autoConf.bg} ${autoConf.color}`}>
                            {wi.auto_assignment_status === 'assigned' ? (
                              <><Zap size={10} /><span>{wi.auto_assigned_category_name || '—'}</span></>
                            ) : (
                              <><AlertCircle size={10} /><span>Aucun bracket</span></>
                            )}
                          </div>
                        ) : (
                          <span className="text-navy-300 text-xs">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <span className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-600 ${sc.bg} ${sc.color}`}>
                          <StatusIcon size={10} />{sc.label}
                        </span>
                      </td>
                      {/* Registration status column */}
                      <td className="px-4 py-3">
                        {linkedEntry ? (
                          <div className="space-y-1">
                            {regStatusCfg && (
                              <span className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-600 ${regStatusCfg.bg} ${regStatusCfg.color}`}>
                                <FileText size={10} />{regStatusCfg.label}
                              </span>
                            )}
                            {linkedEntry.discipline && (
                              <div className="text-xs text-navy-400">{linkedEntry.discipline}</div>
                            )}
                          </div>
                        ) : (
                          <span className="text-navy-300 text-xs italic">Aucune inscription liée</span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1">
                          {wi.weigh_in_status === 'pending' && (
                            <>
                              <button onClick={() => quickStatus(wi.id, 'passed')} title="Valider"
                                className="p-1.5 rounded-lg bg-green-50 text-green-600 hover:bg-green-100 transition-all">
                                <CheckCircle2 size={13} />
                              </button>
                              <button onClick={() => quickStatus(wi.id, 'failed')} title="Hors catégorie"
                                className="p-1.5 rounded-lg bg-red-50 text-red-600 hover:bg-red-100 transition-all">
                                <AlertCircle size={13} />
                              </button>
                              <button onClick={() => quickStatus(wi.id, 'absent')} title="Absent"
                                className="p-1.5 rounded-lg bg-navy-50 text-navy-500 hover:bg-navy-100 transition-all">
                                <X size={13} />
                              </button>
                            </>
                          )}
                          <button onClick={() => { setEditingWI(wi); setShowModal(true); }}
                            className="p-1.5 rounded-lg bg-navy-50 text-navy-600 hover:bg-navy-100 transition-all">
                            <Pencil size={13} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {showQrScanner && canScanQr && (
        <div className="fixed inset-0 z-[70] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <section className="bg-white rounded-2xl shadow-2xl w-full max-w-xl overflow-hidden">
            <div className="flex items-center justify-between p-5 border-b border-navy-100">
              <div>
                <h2 className="text-lg font-700 text-navy-800 flex items-center gap-2">
                  <QrCode size={19} className="text-primary-600" /> Identifier un athlète
                </h2>
                <p className="text-xs text-navy-500 mt-1">Compétition sélectionnée : {competitions.find(c => c.id === selectedComp)?.name || '—'}</p>
              </div>
              <button
                type="button"
                onClick={() => { stopQrCamera(); setShowQrScanner(false); }}
                aria-label="Fermer le scanner QR"
                className="p-2 rounded-lg text-navy-400 hover:bg-navy-50"
              >
                <X size={18} />
              </button>
            </div>

            <div className="p-5 space-y-4">
              {qrCameraError && (
                <div role="alert" className="flex items-start gap-2 p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm">
                  <AlertCircle size={15} className="mt-0.5 flex-shrink-0" />
                  <span>{qrCameraError}</span>
                </div>
              )}

              <div className="relative aspect-video rounded-xl overflow-hidden bg-navy-950">
                {!qrCameraActive && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-navy-300">
                    <QrCode size={42} className="opacity-60" />
                    <span className="text-sm">Démarrez la caméra ou saisissez le code</span>
                  </div>
                )}
                <video
                  ref={qrVideoRef}
                  playsInline
                  muted
                  className={`w-full h-full object-cover ${qrCameraActive ? 'block' : 'hidden'}`}
                />
                <canvas ref={qrCanvasRef} className="hidden" />
                {qrCameraActive && (
                  <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                    <div className="w-48 h-48 border-2 border-secondary-400 rounded-2xl shadow-[0_0_0_999px_rgba(4,12,28,0.3)]" />
                  </div>
                )}
              </div>

              {qrCameraActive && (
                <p className="text-center text-xs text-navy-500 flex items-center justify-center gap-1.5">
                  <ScanLine size={13} className="text-secondary-600 animate-pulse" />
                  Présentez le QR de la licence ou du badge d’accréditation
                </p>
              )}

              <div className="flex flex-col sm:flex-row gap-2">
                {qrCameraActive ? (
                  <button
                    type="button"
                    onClick={stopQrCamera}
                    className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-navy-200 text-navy-700 text-sm font-600 hover:bg-navy-50"
                  >
                    <CameraOff size={15} /> Arrêter la caméra
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void startQrCamera()}
                    disabled={qrLookupBusy}
                    className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-primary-600 text-white text-sm font-600 hover:bg-primary-700 disabled:opacity-60"
                  >
                    <Camera size={15} /> Démarrer la caméra
                  </button>
                )}
                {qrLookupBusy && (
                  <div className="flex items-center justify-center gap-2 px-4 py-2.5 text-sm text-navy-500">
                    <LoaderCircle size={15} className="animate-spin" /> Recherche de l’athlète…
                  </div>
                )}
              </div>

              <form
                onSubmit={(event: FormEvent<HTMLFormElement>) => {
                  event.preventDefault();
                  void handleQrLookup(manualQrValue);
                }}
                className="border-t border-navy-100 pt-4"
              >
                <label htmlFor="weigh-in-qr-manual" className="block text-xs font-600 text-navy-600 mb-1.5">
                  Saisie manuelle du code QR
                </label>
                <div className="flex gap-2">
                  <input
                    id="weigh-in-qr-manual"
                    value={manualQrValue}
                    onChange={event => setManualQrValue(event.target.value)}
                    placeholder="Numéro de licence ou jeton du badge"
                    className="flex-1 min-w-0 px-3.5 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 placeholder-navy-300 focus:outline-none focus:ring-2 focus:ring-primary-300"
                  />
                  <button
                    type="submit"
                    disabled={!manualQrValue.trim() || qrLookupBusy}
                    className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-secondary-500 text-white text-sm font-600 hover:bg-secondary-600 disabled:opacity-50"
                  >
                    {qrLookupBusy ? <LoaderCircle size={14} className="animate-spin" /> : <Search size={14} />}
                    Identifier
                  </button>
                </div>
              </form>
            </div>
          </section>
        </div>
      )}

      {/* Modal */}
      {showModal && editingWI !== null && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between p-6 border-b border-navy-100">
              <h2 className="text-lg font-700 text-navy-800">{editingWI.id ? 'Modifier la pesée' : 'Nouvelle pesée'}</h2>
              <button onClick={() => { setShowModal(false); setEditingWI(null); setLastAutoAssign(null); }} className="p-2 rounded-xl hover:bg-navy-50">
                <X size={18} className="text-navy-500" />
              </button>
            </div>

            {/* Auto-assignment result banner inside modal */}
            {lastAutoAssign && (
              <div className={`mx-6 mt-4 rounded-xl p-3 flex items-center gap-2 text-sm font-600 ${
                lastAutoAssign.status === 'assigned' ? 'bg-emerald-50 border border-emerald-200 text-emerald-700' : 'bg-orange-50 border border-orange-200 text-orange-700'
              }`}>
                {lastAutoAssign.status === 'assigned' ? (
                  <><Zap size={14} /><span>Bracket assigné : <strong>{lastAutoAssign.name}</strong></span></>
                ) : (
                  <><AlertCircle size={14} /><span>Aucun bracket correspondant trouvé — vérifiez le poids, le genre et la catégorie d&apos;âge</span></>
                )}
              </div>
            )}

            {/* Registration impact notice */}
            {(editingWI.weigh_in_status === 'failed' || editingWI.weigh_in_status === 'absent') && (
              <div className="mx-6 mt-4 rounded-xl p-3 flex items-start gap-2 bg-red-50 border border-red-200">
                <AlertCircle size={14} className="text-red-600 flex-shrink-0 mt-0.5" />
                <p className="text-xs text-red-700">
                  {editingWI.weigh_in_status === 'failed' ?'Statut "Hors catégorie" : l\'inscription de l\'athlète sera automatiquement rejetée avec le motif de pesée.'
                    : 'Statut "Absent" : l\'inscription de l\'athlète sera automatiquement rejetée pour absence à la pesée.'}
                </p>
              </div>
            )}

            <div className="p-6 grid grid-cols-2 gap-4">
              <div className="col-span-2">
                <label className="block text-xs font-600 text-navy-600 mb-1.5">Compétition</label>
                <select value={editingWI.competition_id || selectedComp || ''} onChange={e => setEditingWI(p => ({ ...p, competition_id: e.target.value }))} className={inputClass}>
                  <option value="">Sélectionner...</option>
                  {competitions.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5">Nom athlète *</label>
                <input value={editingWI.athlete_name || ''} onChange={e => setEditingWI(p => ({ ...p, athlete_name: e.target.value }))} className={inputClass} placeholder="Nom complet" />
              </div>
              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5">N° Licence</label>
                <input value={editingWI.license_no || ''} onChange={e => setEditingWI(p => ({ ...p, license_no: e.target.value }))} className={inputClass} placeholder="TKD-XXXX" />
              </div>
              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5">Club</label>
                <input value={editingWI.club || ''} onChange={e => setEditingWI(p => ({ ...p, club: e.target.value }))} className={inputClass} placeholder="Club" />
              </div>
              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5">Catégorie déclarée</label>
                <input value={editingWI.category_name || ''} onChange={e => setEditingWI(p => ({ ...p, category_name: e.target.value }))} className={inputClass} placeholder="Ex: U18 -63kg" />
              </div>

              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5">
                  Genre <span className="text-emerald-600 font-500">(pour bracket auto)</span>
                </label>
                <select value={editingWI.gender || 'H'} onChange={e => setEditingWI(p => ({ ...p, gender: e.target.value }))} className={inputClass}>
                  <option value="H">Homme (H)</option>
                  <option value="F">Femme (F)</option>
                  <option value="Mixte">Mixte</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5">
                  Catégorie d&apos;âge <span className="text-emerald-600 font-500">(pour bracket auto)</span>
                </label>
                <select value={editingWI.age_group || ''} onChange={e => setEditingWI(p => ({ ...p, age_group: e.target.value }))} className={inputClass}>
                  <option value="">Toutes catégories</option>
                  {AGE_GROUPS.map(ag => <option key={ag} value={ag}>{ag}</option>)}
                </select>
              </div>

              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5">Poids déclaré (kg)</label>
                <input type="number" step="0.1" value={editingWI.declared_weight || ''} onChange={e => setEditingWI(p => ({ ...p, declared_weight: parseFloat(e.target.value) }))} className={inputClass} placeholder="0.0" />
              </div>
              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5">
                  Poids mesuré (kg) <span className="text-emerald-600 font-500">*</span>
                </label>
                <input type="number" step="0.1" value={editingWI.measured_weight || ''} onChange={e => setEditingWI(p => ({ ...p, measured_weight: parseFloat(e.target.value) }))} className={inputClass} placeholder="0.0" />
              </div>
              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5">Statut</label>
                <select value={editingWI.weigh_in_status || 'pending'} onChange={e => setEditingWI(p => ({ ...p, weigh_in_status: e.target.value as WeighInStatus }))} className={inputClass}>
                  <option value="pending">En attente</option>
                  <option value="passed">✓ Validé — inscription maintenue, bracket auto-assigné</option>
                  <option value="failed">✗ Hors catégorie — inscription rejetée automatiquement</option>
                  <option value="absent">⊘ Absent — inscription rejetée automatiquement</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5">Officiel</label>
                <input value={editingWI.official_name || ''} onChange={e => setEditingWI(p => ({ ...p, official_name: e.target.value }))} className={inputClass} placeholder="Nom de l'officiel" />
              </div>
              <div className="col-span-2 flex items-center gap-3">
                <input type="checkbox" id="cat_conf" checked={editingWI.category_confirmed ?? false} onChange={e => setEditingWI(p => ({ ...p, category_confirmed: e.target.checked }))}
                  className="w-4 h-4 rounded border-navy-300 text-primary-600" />
                <label htmlFor="cat_conf" className="text-sm text-navy-700">Catégorie confirmée</label>
              </div>
              <div className="col-span-2">
                <label className="block text-xs font-600 text-navy-600 mb-1.5">Notes</label>
                <textarea value={editingWI.notes || ''} onChange={e => setEditingWI(p => ({ ...p, notes: e.target.value }))} rows={2} className={inputClass} placeholder="Remarques..." />
              </div>
            </div>
            <div className="flex justify-end gap-3 p-6 border-t border-navy-100">
              <button onClick={() => { setShowModal(false); setEditingWI(null); setLastAutoAssign(null); }} className="px-4 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-600 hover:bg-navy-50">Annuler</button>
              <button onClick={saveWeighIn} disabled={saving}
                className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-secondary-500 text-white text-sm font-600 hover:bg-secondary-600 disabled:opacity-60">
                <Save size={14} />{saving ? 'Sauvegarde...' : 'Sauvegarder'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
