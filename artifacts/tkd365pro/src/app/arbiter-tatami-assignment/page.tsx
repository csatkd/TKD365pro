'use client';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import TopBar from '@/components/TopBar';
import { ToastContainer, useToast } from '@/components/ui/Toast';
import { useAuth } from '@/contexts/AuthContext';
import { createClient } from '@/lib/supabase/client';
import { useStaffGuard } from '@/hooks/useStaffGuard';
import { Shield, AlertTriangle, CheckCircle2, XCircle, Loader2, RefreshCw, Calendar, Clock, Search, Filter, ChevronLeft, ChevronRight, User, Users, MapPin, Star, AlertCircle, Check, X, Plus, Trash2, Info, Zap } from 'lucide-react';
import Icon from '@/components/ui/AppIcon';


// ─── Types ────────────────────────────────────────────────────────────────────

type AvailabilityStatus = 'disponible' | 'indisponible' | 'sous_reserve';
type ConflictType = 'club' | 'ligue' | 'family' | 'personal' | 'other';
type AssignmentStatus = 'en_attente' | 'confirmé' | 'refusé' | 'terminé';

interface Competition {
  id: string;
  name: string;
  comp_type: string;
  status: string;
  date_start: string | null;
  date_end: string | null;
  city: string | null;
}

interface Arbiter {
  id: string;
  full_name: string;
  email: string | null;
  phone: string | null;
  license_no: string | null;
  certification_level: string | null;
  club_name: string | null;
  ligue_name?: string | null;
  specialties: string[];
  availability_status: AvailabilityStatus;
  notes: string | null;
}

interface ArbiterAvailabilitySlot {
  id: string;
  arbiter_id: string;
  competition_id: string | null;
  tatami_number: number | null;
  date_start: string;
  date_end: string;
  status: AvailabilityStatus;
  notes: string | null;
}

interface ArbiterConflict {
  id: string;
  arbiter_id: string;
  athlete_name: string;
  athlete_club: string | null;
  athlete_ligue: string | null;
  conflict_type: ConflictType;
  competition_id: string | null;
  is_active: boolean;
  resolution_notes: string | null;
}

interface TatamiSlot {
  id: string;
  competition_id: string;
  tatami_number: number;
  time_start: string | null;
  time_end: string | null;
  category_name: string | null;
  match_id: string | null;
  red_athlete?: string | null;
  blue_athlete?: string | null;
  red_club?: string | null;
  blue_club?: string | null;
  red_ligue?: string | null;
  blue_ligue?: string | null;
  assigned_arbiter_id?: string | null;
  assigned_arbiter_name?: string | null;
  assignment_status?: AssignmentStatus | null;
  conflict_detected?: boolean;
  conflict_reason?: string | null;
}

interface ArbiterWithConflict extends Arbiter {
  hasConflict: boolean;
  conflictReason: string | null;
  isAvailable: boolean;
  availabilityNote: string | null;
  certificationMatch: boolean;
}

interface CalendarDay {
  date: Date;
  isCurrentMonth: boolean;
  slots: ArbiterAvailabilitySlot[];
}

// ─── Certification levels ─────────────────────────────────────────────────────
const CERTIFICATION_LEVELS = [
  { value: '', label: 'Tous niveaux' },
  { value: 'G1', label: 'G1 — Arbitre Club' },
  { value: 'G2', label: 'G2 — Arbitre Régional' },
  { value: 'G3', label: 'G3 — Arbitre National' },
  { value: 'G4', label: 'G4 — Arbitre International' },
  { value: 'WT', label: 'WT — World Taekwondo' },
];

const CERT_ORDER: Record<string, number> = { G1: 1, G2: 2, G3: 3, G4: 4, WT: 5 };

function certMeetsMinimum(arbiterLevel: string | null, minLevel: string): boolean {
  if (!minLevel) return true;
  if (!arbiterLevel) return false;
  return (CERT_ORDER[arbiterLevel] ?? 0) >= (CERT_ORDER[minLevel] ?? 0);
}

// ─── Helpers ──────────────────────────────────────────────────────────────────
function formatDateTime(iso: string | null): string {
  if (!iso) return '—';
  let d = new Date(iso);
  return d.toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

function formatDate(iso: string | null): string {
  if (!iso) return '—';
  let d = new Date(iso);
  return d.toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' });
}

function statusBadge(status: AvailabilityStatus) {
  const map: Record<AvailabilityStatus, { label: string; cls: string }> = {
    disponible: { label: 'Disponible', cls: 'bg-emerald-100 text-emerald-700' },
    indisponible: { label: 'Indisponible', cls: 'bg-red-100 text-red-700' },
    sous_reserve: { label: 'Sous réserve', cls: 'bg-amber-100 text-amber-700' },
  };
  const s = map[status] ?? { label: status, cls: 'bg-gray-100 text-gray-600' };
  return <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${s.cls}`}>{s.label}</span>;
}

function conflictTypeBadge(type: ConflictType) {
  const map: Record<ConflictType, { label: string; cls: string }> = {
    club: { label: 'Même club', cls: 'bg-orange-100 text-orange-700' },
    ligue: { label: 'Même ligue', cls: 'bg-yellow-100 text-yellow-700' },
    family: { label: 'Familial', cls: 'bg-purple-100 text-purple-700' },
    personal: { label: 'Personnel', cls: 'bg-pink-100 text-pink-700' },
    other: { label: 'Autre', cls: 'bg-gray-100 text-gray-600' },
  };
  const s = map[type] ?? { label: type, cls: 'bg-gray-100 text-gray-600' };
  return <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${s.cls}`}>{s.label}</span>;
}

// ─── Main Component ───────────────────────────────────────────────────────────
export default function ArbiterTatamiAssignmentPage() {
  const { user } = useAuth();
  const { guardLoading } = useStaffGuard();
  const supabase = createClient();
  const { toasts, addToast, removeToast } = useToast();

  // ── State ──────────────────────────────────────────────────────────────────
  const [activeTab, setActiveTab] = useState<'assignment' | 'availability' | 'conflicts'>('assignment');
  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [selectedCompetition, setSelectedCompetition] = useState<Competition | null>(null);
  const [tatamiSlots, setTatamiSlots] = useState<TatamiSlot[]>([]);
  const [arbiters, setArbiters] = useState<Arbiter[]>([]);
  const [availabilitySlots, setAvailabilitySlots] = useState<ArbiterAvailabilitySlot[]>([]);
  const [conflicts, setConflicts] = useState<ArbiterConflict[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState<string | null>(null);

  // Filters
  const [searchArbiters, setSearchArbiters] = useState('');
  const [certFilter, setCertFilter] = useState('');
  const [availFilter, setAvailFilter] = useState<AvailabilityStatus | ''>('');
  const [selectedTatamiSlot, setSelectedTatamiSlot] = useState<TatamiSlot | null>(null);
  const [showAssignPanel, setShowAssignPanel] = useState(false);

  // Calendar
  const [calendarMonth, setCalendarMonth] = useState(new Date());
  const [selectedArbiterForCalendar, setSelectedArbiterForCalendar] = useState<Arbiter | null>(null);

  // Conflict detection
  const [detectedConflicts, setDetectedConflicts] = useState<Map<string, ArbiterWithConflict>>(new Map());
  const [realtimeConflictCheck, setRealtimeConflictCheck] = useState(false);

  // New availability slot form
  const [showAvailForm, setShowAvailForm] = useState(false);
  const [availForm, setAvailForm] = useState({
    arbiter_id: '',
    tatami_number: '',
    date_start: '',
    date_end: '',
    status: 'disponible' as AvailabilityStatus,
    notes: '',
  });

  // New conflict form
  const [showConflictForm, setShowConflictForm] = useState(false);
  const [conflictForm, setConflictForm] = useState({
    arbiter_id: '',
    athlete_name: '',
    athlete_club: '',
    athlete_ligue: '',
    conflict_type: 'club' as ConflictType,
    resolution_notes: '',
  });

  // ── Load competitions ──────────────────────────────────────────────────────
  const loadCompetitions = useCallback(async () => {
    const { data } = await supabase
      .from('competitions')
      .select('id, name, comp_type, status, date_start, date_end, city')
      .in('status', ['brouillon', 'publié', 'inscriptions_ouvertes', 'en_cours', 'terminé'])
      .order('date_start', { ascending: false })
      .limit(50);
    setCompetitions(data ?? []);
    if (data && data.length > 0 && !selectedCompetition) {
      setSelectedCompetition(data[0]);
    }
  }, [supabase, selectedCompetition]);

  // ── Load arbiters ──────────────────────────────────────────────────────────
  const loadArbiters = useCallback(async () => {
    const { data } = await supabase
      .from('arbiters')
      .select('id, full_name, email, phone, license_no, certification_level, club_name, specialties, availability_status, notes')
      .order('full_name');
    setArbiters(data ?? []);
  }, [supabase]);

  // ── Load tatami slots ──────────────────────────────────────────────────────
  const loadTatamiSlots = useCallback(async (competitionId: string) => {
    setLoading(true);
    try {
      // Load match slots from tatami_match_slots
      const { data: slots } = await supabase
        .from('tatami_match_slots')
        .select('*')
        .eq('competition_id', competitionId)
        .order('tatami_number')
        .order('time_start');

      // Load arbiter assignments from arbiter_availability_slots
      const { data: arbiterSlots } = await supabase
        .from('arbiter_availability_slots')
        .select('*, arbiters(full_name)')
        .eq('competition_id', competitionId);

      // Merge assignment info into tatami slots
      const assignmentMap = new Map<number, { arbiter_id: string; arbiter_name: string; status: AvailabilityStatus }>();
      (arbiterSlots ?? []).forEach((as: any) => {
        if (as.tatami_number) {
          assignmentMap.set(as.tatami_number, {
            arbiter_id: as.arbiter_id,
            arbiter_name: as.arbiters?.full_name ?? 'Inconnu',
            status: as.status,
          });
        }
      });

      const enriched: TatamiSlot[] = (slots ?? []).map((s: any) => {
        const assignment = assignmentMap.get(s.tatami_number);
        return {
          id: s.id,
          competition_id: s.competition_id,
          tatami_number: s.tatami_number,
          time_start: s.time_start,
          time_end: s.time_end,
          category_name: s.category_name,
          match_id: s.match_id,
          red_athlete: s.red_athlete,
          blue_athlete: s.blue_athlete,
          red_club: s.red_club,
          blue_club: s.blue_club,
          red_ligue: s.red_ligue,
          blue_ligue: s.blue_ligue,
          assigned_arbiter_id: assignment?.arbiter_id ?? null,
          assigned_arbiter_name: assignment?.arbiter_name ?? null,
          assignment_status: assignment ? (assignment.status === 'disponible' ? 'confirmé' : 'en_attente') : null,
          conflict_detected: false,
          conflict_reason: null,
        };
      });

      setTatamiSlots(enriched);
    } finally {
      setLoading(false);
    }
  }, [supabase]);

  // ── Load availability slots ────────────────────────────────────────────────
  const loadAvailabilitySlots = useCallback(async () => {
    const query = supabase
      .from('arbiter_availability_slots')
      .select('*')
      .order('date_start', { ascending: false });
    if (selectedCompetition) {
      query.eq('competition_id', selectedCompetition.id);
    }
    const { data } = await query.limit(200);
    setAvailabilitySlots(data ?? []);
  }, [supabase, selectedCompetition]);

  // ── Load conflicts ─────────────────────────────────────────────────────────
  const loadConflicts = useCallback(async () => {
    const query = supabase
      .from('arbiter_conflicts')
      .select('*')
      .eq('is_active', true)
      .order('created_at', { ascending: false });
    if (selectedCompetition) {
      query.or(`competition_id.eq.${selectedCompetition.id},competition_id.is.null`);
    }
    const { data } = await query.limit(200);
    setConflicts(data ?? []);
  }, [supabase, selectedCompetition]);

  // ── Real-time conflict detection ───────────────────────────────────────────
  const detectConflictsForSlot = useCallback((slot: TatamiSlot, arbiterList: Arbiter[], conflictList: ArbiterConflict[]): Map<string, ArbiterWithConflict> => {
    const result = new Map<string, ArbiterWithConflict>();
    arbiterList.forEach(arbiter => {
      let hasConflict = false;
      let conflictReason: string | null = null;

      // Check registered conflicts
      const registeredConflict = conflictList.find(c =>
        c.arbiter_id === arbiter.id && c.is_active &&
        (!c.competition_id || c.competition_id === slot.competition_id)
      );
      if (registeredConflict) {
        hasConflict = true;
        conflictReason = `Conflit enregistré: ${registeredConflict.athlete_name} (${registeredConflict.conflict_type})`;
      }

      // Check club conflict: arbiter's club matches athlete's club
      if (!hasConflict && arbiter.club_name) {
        const clubConflict =
          (slot.red_club && slot.red_club.toLowerCase() === arbiter.club_name.toLowerCase()) ||
          (slot.blue_club && slot.blue_club.toLowerCase() === arbiter.club_name.toLowerCase());
        if (clubConflict) {
          hasConflict = true;
          conflictReason = `Même club que l'athlète: ${arbiter.club_name}`;
        }
      }

      // Check ligue conflict
      if (!hasConflict && arbiter.ligue_name) {
        const ligueConflict =
          (slot.red_ligue && slot.red_ligue.toLowerCase() === arbiter.ligue_name.toLowerCase()) ||
          (slot.blue_ligue && slot.blue_ligue.toLowerCase() === arbiter.ligue_name.toLowerCase());
        if (ligueConflict) {
          hasConflict = true;
          conflictReason = `Même ligue que l'athlète: ${arbiter.ligue_name}`;
        }
      }

      // Check availability
      const isAvailable = arbiter.availability_status === 'disponible';
      const availabilityNote = arbiter.availability_status !== 'disponible'
        ? `Statut: ${arbiter.availability_status}`
        : null;

      // Check certification
      const certificationMatch = certMeetsMinimum(arbiter.certification_level, certFilter);

      result.set(arbiter.id, {
        ...arbiter,
        hasConflict,
        conflictReason,
        isAvailable,
        availabilityNote,
        certificationMatch,
      });
    });
    return result;
  }, [certFilter]);

  // ── Effects ────────────────────────────────────────────────────────────────
  useEffect(() => {
    loadCompetitions();
    loadArbiters();
  }, []);

  useEffect(() => {
    if (selectedCompetition) {
      loadTatamiSlots(selectedCompetition.id);
      loadAvailabilitySlots();
      loadConflicts();
    }
  }, [selectedCompetition]);

  useEffect(() => {
    if (selectedTatamiSlot) {
      setRealtimeConflictCheck(true);
      const map = detectConflictsForSlot(selectedTatamiSlot, arbiters, conflicts);
      setDetectedConflicts(map);
      setTimeout(() => setRealtimeConflictCheck(false), 600);
    }
  }, [selectedTatamiSlot, arbiters, conflicts, certFilter]);

  // ── Realtime subscription ──────────────────────────────────────────────────
  useEffect(() => {
    if (!selectedCompetition) return;
    const channel = supabase
      .channel('arbiter-assignment-realtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'arbiter_availability_slots' }, () => {
        loadAvailabilitySlots();
        if (selectedCompetition) loadTatamiSlots(selectedCompetition.id);
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'arbiter_conflicts' }, () => {
        loadConflicts();
      })
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [selectedCompetition]);

  // ── Assign arbiter to tatami slot ──────────────────────────────────────────
  const assignArbiter = async (arbiter: ArbiterWithConflict, slot: TatamiSlot) => {
    if (arbiter.hasConflict) {
      addToast(`Conflit détecté: ${arbiter.conflictReason}. Assignation bloquée.`, 'error');
      return;
    }
    if (!arbiter.isAvailable) {
      addToast(`L'arbitre n'est pas disponible: ${arbiter.availabilityNote}`, 'warning');
      return;
    }
    setSaving(arbiter.id);
    try {
      // Upsert availability slot as assignment
      const { error } = await supabase
        .from('arbiter_availability_slots')
        .upsert({
          arbiter_id: arbiter.id,
          competition_id: slot.competition_id,
          tatami_number: slot.tatami_number,
          date_start: slot.time_start ?? new Date().toISOString(),
          date_end: slot.time_end ?? new Date().toISOString(),
          status: 'disponible',
          notes: `Assigné au tatami ${slot.tatami_number} — ${slot.category_name ?? ''}`,
          updated_at: new Date().toISOString(),
        }, { onConflict: 'arbiter_id,competition_id,tatami_number' });

      if (error) throw error;

      // ── Also write to scheduler_assignments so useArbiterScope can read it ──
      await supabase
        .from('scheduler_assignments')
        .upsert({
          competition_id: slot.competition_id,
          arbiter_id: arbiter.id,
          tatami_number: slot.tatami_number,
          discipline: selectedCompetition?.comp_type?.toLowerCase() ?? 'kyorugi',
          status: 'confirmé',
          assigned_by: user?.id ?? null,
          updated_at: new Date().toISOString(),
        }, { onConflict: 'competition_id,arbiter_id,tatami_number' });

      addToast(`${arbiter.full_name} assigné au Tatami ${slot.tatami_number}`, 'success');
      setShowAssignPanel(false);
      setSelectedTatamiSlot(null);
      await loadTatamiSlots(slot.competition_id);

      // ── Send tatami assignment email alert to arbiter ──────────────────────
      if (arbiter.email) {
        fetch('/api/email/tatami-assignment', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            arbiterName: arbiter.full_name,
            arbiterEmail: arbiter.email,
            competitionName: selectedCompetition?.name ?? 'Compétition',
            tatamiNumber: slot.tatami_number,
            categoryName: slot.category_name ?? undefined,
            timeStart: slot.time_start ?? undefined,
            timeEnd: slot.time_end ?? undefined,
            assignedBy: user?.email ?? 'Staff fédéral',
          }),
        }).catch(() => {}); // non-blocking
      }
    } catch (err: any) {
      addToast(`Erreur: ${err.message}`, 'error');
    } finally {
      setSaving(null);
    }
  };

  // ── Remove assignment ──────────────────────────────────────────────────────
  const removeAssignment = async (slot: TatamiSlot) => {
    if (!slot.assigned_arbiter_id) return;
    setSaving(slot.id);
    try {
      const { error } = await supabase
        .from('arbiter_availability_slots')
        .delete()
        .eq('arbiter_id', slot.assigned_arbiter_id)
        .eq('competition_id', slot.competition_id)
        .eq('tatami_number', slot.tatami_number);
      if (error) throw error;

      // ── Also remove from scheduler_assignments ─────────────────────────────
      await supabase
        .from('scheduler_assignments')
        .delete()
        .eq('arbiter_id', slot.assigned_arbiter_id)
        .eq('competition_id', slot.competition_id)
        .eq('tatami_number', slot.tatami_number);

      addToast('Assignation supprimée', 'success');
      await loadTatamiSlots(slot.competition_id);
    } catch (err: any) {
      addToast(`Erreur: ${err.message}`, 'error');
    } finally {
      setSaving(null);
    }
  };

  // ── Save availability slot ─────────────────────────────────────────────────
  const saveAvailabilitySlot = async () => {
    if (!availForm.arbiter_id || !availForm.date_start || !availForm.date_end) {
      addToast('Veuillez remplir tous les champs obligatoires', 'error');
      return;
    }
    setSaving('avail');
    try {
      const { error } = await supabase.from('arbiter_availability_slots').insert({
        arbiter_id: availForm.arbiter_id,
        competition_id: selectedCompetition?.id ?? null,
        tatami_number: availForm.tatami_number ? parseInt(availForm.tatami_number) : null,
        date_start: availForm.date_start,
        date_end: availForm.date_end,
        status: availForm.status,
        notes: availForm.notes || null,
      });
      if (error) throw error;
      addToast('Créneau de disponibilité enregistré', 'success');
      setShowAvailForm(false);
      setAvailForm({ arbiter_id: '', tatami_number: '', date_start: '', date_end: '', status: 'disponible', notes: '' });
      await loadAvailabilitySlots();
    } catch (err: any) {
      addToast(`Erreur: ${err.message}`, 'error');
    } finally {
      setSaving(null);
    }
  };

  // ── Save conflict ──────────────────────────────────────────────────────────
  const saveConflict = async () => {
    if (!conflictForm.arbiter_id || !conflictForm.athlete_name) {
      addToast('Arbitre et nom de l\'athlète requis', 'error');
      return;
    }
    setSaving('conflict');
    try {
      const { error } = await supabase.from('arbiter_conflicts').insert({
        arbiter_id: conflictForm.arbiter_id,
        athlete_name: conflictForm.athlete_name,
        athlete_club: conflictForm.athlete_club || null,
        athlete_ligue: conflictForm.athlete_ligue || null,
        conflict_type: conflictForm.conflict_type,
        competition_id: selectedCompetition?.id ?? null,
        is_active: true,
        resolution_notes: conflictForm.resolution_notes || null,
      });
      if (error) throw error;
      addToast('Conflit enregistré', 'success');
      setShowConflictForm(false);
      setConflictForm({ arbiter_id: '', athlete_name: '', athlete_club: '', athlete_ligue: '', conflict_type: 'club', resolution_notes: '' });
      await loadConflicts();
    } catch (err: any) {
      addToast(`Erreur: ${err.message}`, 'error');
    } finally {
      setSaving(null);
    }
  };

  // ── Resolve conflict ───────────────────────────────────────────────────────
  const resolveConflict = async (conflictId: string) => {
    const { error } = await supabase
      .from('arbiter_conflicts')
      .update({ is_active: false, updated_at: new Date().toISOString() })
      .eq('id', conflictId);
    if (!error) {
      addToast('Conflit résolu', 'success');
      await loadConflicts();
    }
  };

  // ── Calendar helpers ───────────────────────────────────────────────────────
  const getCalendarDays = (): CalendarDay[] => {
    const year = calendarMonth.getFullYear();
    const month = calendarMonth.getMonth();
    const firstDay = new Date(year, month, 1);
    const lastDay = new Date(year, month + 1, 0);
    const days: CalendarDay[] = [];

    // Pad start
    const startPad = (firstDay.getDay() + 6) % 7;
    for (let i = startPad - 1; i >= 0; i--) {
      let d = new Date(year, month, -i);
      days.push({ date: d, isCurrentMonth: false, slots: [] });
    }

    // Current month
    for (let d = 1; d <= lastDay.getDate(); d++) {
      const date = new Date(year, month, d);
      const daySlots = availabilitySlots.filter(s => {
        if (selectedArbiterForCalendar && s.arbiter_id !== selectedArbiterForCalendar.id) return false;
        const start = new Date(s.date_start);
        const end = new Date(s.date_end);
        return date >= new Date(start.getFullYear(), start.getMonth(), start.getDate()) &&
          date <= new Date(end.getFullYear(), end.getMonth(), end.getDate());
      });
      days.push({ date, isCurrentMonth: true, slots: daySlots });
    }

    // Pad end
    const endPad = 42 - days.length;
    for (let i = 1; i <= endPad; i++) {
      let d = new Date(year, month + 1, i);
      days.push({ date: d, isCurrentMonth: false, slots: [] });
    }
    return days;
  };

  // ── Filtered arbiters for assignment panel ─────────────────────────────────
  const filteredArbiters = (): ArbiterWithConflict[] => {
    if (!selectedTatamiSlot) return [];
    return Array.from(detectedConflicts.values()).filter(a => {
      const matchSearch = !searchArbiters ||
        a.full_name.toLowerCase().includes(searchArbiters.toLowerCase()) ||
        (a.club_name ?? '').toLowerCase().includes(searchArbiters.toLowerCase()) ||
        (a.license_no ?? '').toLowerCase().includes(searchArbiters.toLowerCase());
      const matchCert = !certFilter || certMeetsMinimum(a.certification_level, certFilter);
      const matchAvail = !availFilter || a.availability_status === availFilter;
      return matchSearch && matchCert && matchAvail;
    }).sort((a, b) => {
      // Sort: no conflict + available first
      const scoreA = (a.hasConflict ? 2 : 0) + (a.isAvailable ? 0 : 1);
      const scoreB = (b.hasConflict ? 2 : 0) + (b.isAvailable ? 0 : 1);
      return scoreA - scoreB || a.full_name.localeCompare(b.full_name);
    });
  };

  // ── Tatami summary ─────────────────────────────────────────────────────────
  const tatamiNumbers = [...new Set(tatamiSlots.map(s => s.tatami_number))].sort((a, b) => a - b);
  const assignedCount = tatamiSlots.filter(s => s.assigned_arbiter_id).length;
  const conflictCount = tatamiSlots.filter(s => s.conflict_detected).length;
  const activeConflicts = conflicts.filter(c => c.is_active).length;

  if (guardLoading) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-blue-600" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <div className="max-w-7xl mx-auto px-4 py-6">
        {/* ── Header ── */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-6">
          <div>
            <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
              <Shield className="w-7 h-7 text-blue-600" />
              Assignation Arbitres — Tatamis
            </h1>
            <p className="text-sm text-gray-500 mt-1">
              Détection de conflits en temps réel · Calendrier de disponibilité · Filtrage par certification
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => { loadArbiters(); if (selectedCompetition) loadTatamiSlots(selectedCompetition.id); loadAvailabilitySlots(); loadConflicts(); }}
              className="flex items-center gap-1.5 px-3 py-2 text-sm bg-white border border-gray-200 rounded-lg hover:bg-gray-50 text-gray-600"
            >
              <RefreshCw className="w-4 h-4" /> Actualiser
            </button>
          </div>
        </div>

        {/* ── Competition selector ── */}
        <div className="bg-white rounded-xl border border-gray-200 p-4 mb-6">
          <div className="flex flex-col sm:flex-row gap-3 items-start sm:items-center">
            <label className="text-sm font-medium text-gray-700 whitespace-nowrap">Compétition :</label>
            <select
              value={selectedCompetition?.id ?? ''}
              onChange={e => {
                const comp = competitions.find(c => c.id === e.target.value) ?? null;
                setSelectedCompetition(comp);
              }}
              className="flex-1 border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="">— Sélectionner une compétition —</option>
              {competitions.map(c => (
                <option key={c.id} value={c.id}>
                  {c.name} {c.date_start ? `(${formatDate(c.date_start)})` : ''} — {c.city ?? ''}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* ── KPI Cards ── */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-6">
          {[
            { label: 'Tatamis planifiés', value: tatamiSlots.length, icon: MapPin, color: 'blue' },
            { label: 'Assignations actives', value: assignedCount, icon: CheckCircle2, color: 'emerald' },
            { label: 'Conflits tatami', value: conflictCount, icon: AlertTriangle, color: 'orange' },
            { label: 'Conflits actifs', value: activeConflicts, icon: XCircle, color: 'red' },
          ].map(({ label, value, icon: Icon, color }) => (
            <div key={label} className="bg-white rounded-xl border border-gray-200 p-4">
              <div className={`w-9 h-9 rounded-lg flex items-center justify-center mb-2 bg-${color}-50`}>
                <Icon className={`w-5 h-5 text-${color}-600`} />
              </div>
              <p className="text-2xl font-bold text-gray-900">{value}</p>
              <p className="text-xs text-gray-500 mt-0.5">{label}</p>
            </div>
          ))}
        </div>

        {/* ── Tabs ── */}
        <div className="flex gap-1 bg-gray-100 rounded-xl p-1 mb-6 w-fit">
          {[
            { key: 'assignment', label: 'Assignation Tatamis', icon: MapPin },
            { key: 'availability', label: 'Calendrier Disponibilités', icon: Calendar },
            { key: 'conflicts', label: 'Conflits d\'Intérêt', icon: AlertTriangle },
          ].map(({ key, label, icon: Icon }) => (
            <button
              key={key}
              onClick={() => setActiveTab(key as typeof activeTab)}
              className={`flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-medium transition-all ${
                activeTab === key ? 'bg-white text-blue-700 shadow-sm' : 'text-gray-600 hover:text-gray-800'
              }`}
            >
              <Icon className="w-4 h-4" />
              {label}
            </button>
          ))}
        </div>

        {/* ══════════════════════════════════════════════════════════════════════
            TAB 1: ASSIGNMENT
        ══════════════════════════════════════════════════════════════════════ */}
        {activeTab === 'assignment' && (
          <div className="flex gap-6">
            {/* Tatami slots list */}
            <div className={`flex-1 ${showAssignPanel ? 'hidden lg:block' : ''}`}>
              {/* Cert filter bar */}
              <div className="bg-white rounded-xl border border-gray-200 p-4 mb-4 flex flex-wrap gap-3 items-center">
                <div className="flex items-center gap-2">
                  <Filter className="w-4 h-4 text-gray-400" />
                  <span className="text-sm font-medium text-gray-700">Filtres arbitres :</span>
                </div>
                <select
                  value={certFilter}
                  onChange={e => setCertFilter(e.target.value)}
                  className="border border-gray-200 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  {CERTIFICATION_LEVELS.map(l => (
                    <option key={l.value} value={l.value}>{l.label}</option>
                  ))}
                </select>
                <select
                  value={availFilter}
                  onChange={e => setAvailFilter(e.target.value as AvailabilityStatus | '')}
                  className="border border-gray-200 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <option value="">Toutes disponibilités</option>
                  <option value="disponible">Disponible</option>
                  <option value="sous_reserve">Sous réserve</option>
                  <option value="indisponible">Indisponible</option>
                </select>
                {certFilter && (
                  <span className="inline-flex items-center gap-1 px-2 py-1 bg-blue-50 text-blue-700 rounded-full text-xs font-medium">
                    <Star className="w-3 h-3" /> Min. {certFilter}
                    <button onClick={() => setCertFilter('')}><X className="w-3 h-3" /></button>
                  </span>
                )}
              </div>

              {loading ? (
                <div className="flex items-center justify-center py-16">
                  <Loader2 className="w-8 h-8 animate-spin text-blue-600" />
                </div>
              ) : tatamiSlots.length === 0 ? (
                <div className="bg-white rounded-xl border border-gray-200 p-12 text-center">
                  <MapPin className="w-12 h-12 text-gray-300 mx-auto mb-3" />
                  <p className="text-gray-500 font-medium">Aucun créneau tatami trouvé</p>
                  <p className="text-sm text-gray-400 mt-1">Sélectionnez une compétition avec des créneaux planifiés</p>
                </div>
              ) : (
                <div className="space-y-3">
                  {tatamiNumbers.map(tatamiNum => {
                    const slots = tatamiSlots.filter(s => s.tatami_number === tatamiNum);
                    return (
                      <div key={tatamiNum} className="bg-white rounded-xl border border-gray-200 overflow-hidden">
                        <div className="flex items-center justify-between px-4 py-3 bg-gray-50 border-b border-gray-200">
                          <div className="flex items-center gap-2">
                            <div className="w-8 h-8 rounded-lg bg-blue-600 text-white flex items-center justify-center font-bold text-sm">
                              {tatamiNum}
                            </div>
                            <span className="font-semibold text-gray-800">Tatami {tatamiNum}</span>
                            <span className="text-xs text-gray-500">({slots.length} créneau{slots.length > 1 ? 'x' : ''})</span>
                          </div>
                        </div>
                        <div className="divide-y divide-gray-100">
                          {slots.map(slot => (
                            <div
                              key={slot.id}
                              className={`p-4 hover:bg-gray-50 transition-colors ${
                                selectedTatamiSlot?.id === slot.id ? 'bg-blue-50 border-l-4 border-blue-500' : ''
                              }`}
                            >
                              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                                <div className="flex-1">
                                  <div className="flex items-center gap-2 mb-1">
                                    <span className="font-medium text-gray-800 text-sm">
                                      {slot.category_name ?? `Match ${slot.match_id ?? slot.id.slice(0, 8)}`}
                                    </span>
                                    {slot.conflict_detected && (
                                      <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-red-100 text-red-700 rounded-full text-xs">
                                        <AlertTriangle className="w-3 h-3" /> Conflit
                                      </span>
                                    )}
                                  </div>
                                  <div className="flex flex-wrap gap-3 text-xs text-gray-500">
                                    {slot.time_start && (
                                      <span className="flex items-center gap-1">
                                        <Clock className="w-3 h-3" />
                                        {formatDateTime(slot.time_start)}
                                        {slot.time_end && ` → ${formatDateTime(slot.time_end)}`}
                                      </span>
                                    )}
                                    {(slot.red_athlete || slot.blue_athlete) && (
                                      <span className="flex items-center gap-1">
                                        <Users className="w-3 h-3" />
                                        {slot.red_athlete ?? '?'} vs {slot.blue_athlete ?? '?'}
                                        {(slot.red_club || slot.blue_club) && (
                                          <span className="text-gray-400">
                                            ({slot.red_club ?? '—'} / {slot.blue_club ?? '—'})
                                          </span>
                                        )}
                                      </span>
                                    )}
                                  </div>
                                </div>
                                <div className="flex items-center gap-2">
                                  {slot.assigned_arbiter_id ? (
                                    <div className="flex items-center gap-2">
                                      <div className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-50 border border-emerald-200 rounded-lg text-sm">
                                        <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                                        <span className="text-emerald-700 font-medium">{slot.assigned_arbiter_name}</span>
                                      </div>
                                      <button
                                        onClick={() => removeAssignment(slot)}
                                        disabled={saving === slot.id}
                                        className="p-1.5 text-red-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                                        title="Retirer l'assignation"
                                      >
                                        {saving === slot.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
                                      </button>
                                    </div>
                                  ) : (
                                    <button
                                      onClick={() => {
                                        setSelectedTatamiSlot(slot);
                                        setShowAssignPanel(true);
                                        const map = detectConflictsForSlot(slot, arbiters, conflicts);
                                        setDetectedConflicts(map);
                                      }}
                                      className="flex items-center gap-1.5 px-3 py-1.5 bg-blue-600 text-white rounded-lg text-sm hover:bg-blue-700 transition-colors"
                                    >
                                      <Plus className="w-4 h-4" /> Assigner
                                    </button>
                                  )}
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Assignment panel */}
            {showAssignPanel && selectedTatamiSlot && (
              <div className="w-full lg:w-96 flex-shrink-0">
                <div className="bg-white rounded-xl border border-gray-200 sticky top-4">
                  {/* Panel header */}
                  <div className="flex items-center justify-between p-4 border-b border-gray-200">
                    <div>
                      <h3 className="font-semibold text-gray-900 text-sm">Assigner un arbitre</h3>
                      <p className="text-xs text-gray-500 mt-0.5">
                        Tatami {selectedTatamiSlot.tatami_number} — {selectedTatamiSlot.category_name ?? 'Catégorie'}
                      </p>
                    </div>
                    <button
                      onClick={() => { setShowAssignPanel(false); setSelectedTatamiSlot(null); }}
                      className="p-1.5 text-gray-400 hover:text-gray-600 hover:bg-gray-100 rounded-lg"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  {/* Slot info */}
                  <div className="p-4 bg-blue-50 border-b border-blue-100">
                    <div className="text-xs text-blue-700 space-y-1">
                      {selectedTatamiSlot.red_athlete && (
                        <div className="flex items-center gap-1">
                          <Users className="w-3 h-3" />
                          <span className="font-medium">{selectedTatamiSlot.red_athlete}</span>
                          {selectedTatamiSlot.red_club && <span className="text-blue-500">({selectedTatamiSlot.red_club})</span>}
                        </div>
                      )}
                      {selectedTatamiSlot.blue_athlete && (
                        <div className="flex items-center gap-1">
                          <Users className="w-3 h-3" />
                          <span className="font-medium">{selectedTatamiSlot.blue_athlete}</span>
                          {selectedTatamiSlot.blue_club && <span className="text-blue-500">({selectedTatamiSlot.blue_club})</span>}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Conflict detection indicator */}
                  <div className="px-4 py-2 border-b border-gray-100 flex items-center gap-2">
                    {realtimeConflictCheck ? (
                      <div className="flex items-center gap-2 text-xs text-blue-600">
                        <Zap className="w-3.5 h-3.5 animate-pulse" /> Détection conflits en cours…
                      </div>
                    ) : (
                      <div className="flex items-center gap-2 text-xs text-emerald-600">
                        <CheckCircle2 className="w-3.5 h-3.5" /> Détection conflits active
                      </div>
                    )}
                  </div>

                  {/* Search */}
                  <div className="p-3 border-b border-gray-100">
                    <div className="relative">
                      <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                      <input
                        type="text"
                        placeholder="Rechercher un arbitre…"
                        value={searchArbiters}
                        onChange={e => setSearchArbiters(e.target.value)}
                        className="w-full pl-9 pr-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                      />
                    </div>
                  </div>

                  {/* Arbiters list */}
                  <div className="overflow-y-auto max-h-[500px]">
                    {filteredArbiters().length === 0 ? (
                      <div className="p-6 text-center text-sm text-gray-400">Aucun arbitre trouvé</div>
                    ) : (
                      filteredArbiters().map(arbiter => (
                        <div
                          key={arbiter.id}
                          className={`p-3 border-b border-gray-100 last:border-0 ${
                            arbiter.hasConflict ? 'bg-red-50' : arbiter.isAvailable ? 'hover:bg-gray-50' : 'bg-amber-50'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="font-medium text-gray-900 text-sm truncate">{arbiter.full_name}</span>
                                {arbiter.certification_level && (
                                  <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 bg-blue-100 text-blue-700 rounded text-xs font-medium">
                                    <Star className="w-2.5 h-2.5" /> {arbiter.certification_level}
                                  </span>
                                )}
                              </div>
                              <div className="text-xs text-gray-500 mt-0.5 truncate">
                                {arbiter.club_name ?? 'Club non renseigné'}
                                {arbiter.license_no && ` · ${arbiter.license_no}`}
                              </div>
                              {/* Status indicators */}
                              <div className="flex flex-wrap gap-1 mt-1.5">
                                {statusBadge(arbiter.availability_status)}
                                {arbiter.hasConflict && (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-red-100 text-red-700 rounded-full text-xs font-medium">
                                    <AlertTriangle className="w-3 h-3" /> Conflit
                                  </span>
                                )}
                                {!arbiter.certificationMatch && certFilter && (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-gray-100 text-gray-500 rounded-full text-xs">
                                    <XCircle className="w-3 h-3" /> Cert. insuffisante
                                  </span>
                                )}
                              </div>
                              {arbiter.hasConflict && arbiter.conflictReason && (
                                <p className="text-xs text-red-600 mt-1 flex items-start gap-1">
                                  <AlertCircle className="w-3 h-3 mt-0.5 flex-shrink-0" />
                                  {arbiter.conflictReason}
                                </p>
                              )}
                            </div>
                            <button
                              onClick={() => assignArbiter(arbiter, selectedTatamiSlot)}
                              disabled={arbiter.hasConflict || saving === arbiter.id}
                              className={`flex-shrink-0 flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                                arbiter.hasConflict
                                  ? 'bg-gray-100 text-gray-400 cursor-not-allowed' :'bg-blue-600 text-white hover:bg-blue-700'
                              }`}
                            >
                              {saving === arbiter.id ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : arbiter.hasConflict ? (
                                <><XCircle className="w-3.5 h-3.5" /> Bloqué</>
                              ) : (
                                <><Check className="w-3.5 h-3.5" /> Assigner</>
                              )}
                            </button>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ══════════════════════════════════════════════════════════════════════
            TAB 2: AVAILABILITY CALENDAR
        ══════════════════════════════════════════════════════════════════════ */}
        {activeTab === 'availability' && (
          <div className="space-y-6">
            {/* Controls */}
            <div className="bg-white rounded-xl border border-gray-200 p-4 flex flex-wrap gap-4 items-center justify-between">
              <div className="flex items-center gap-3">
                <label className="text-sm font-medium text-gray-700">Arbitre :</label>
                <select
                  value={selectedArbiterForCalendar?.id ?? ''}
                  onChange={e => {
                    const a = arbiters.find(x => x.id === e.target.value) ?? null;
                    setSelectedArbiterForCalendar(a);
                  }}
                  className="border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <option value="">Tous les arbitres</option>
                  {arbiters.map(a => (
                    <option key={a.id} value={a.id}>{a.full_name} {a.certification_level ? `(${a.certification_level})` : ''}</option>
                  ))}
                </select>
              </div>
              <button
                onClick={() => setShowAvailForm(true)}
                className="flex items-center gap-1.5 px-4 py-2 bg-blue-600 text-white rounded-lg text-sm hover:bg-blue-700 transition-colors"
              >
                <Plus className="w-4 h-4" /> Ajouter créneau
              </button>
            </div>

            {/* Calendar */}
            <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
              {/* Calendar nav */}
              <div className="flex items-center justify-between px-6 py-4 border-b border-gray-200">
                <button
                  onClick={() => setCalendarMonth(new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() - 1))}
                  className="p-2 hover:bg-gray-100 rounded-lg transition-colors"
                >
                  <ChevronLeft className="w-5 h-5 text-gray-600" />
                </button>
                <h3 className="font-semibold text-gray-900 capitalize">
                  {calendarMonth.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' })}
                </h3>
                <button
                  onClick={() => setCalendarMonth(new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() + 1))}
                  className="p-2 hover:bg-gray-100 rounded-lg transition-colors"
                >
                  <ChevronRight className="w-5 h-5 text-gray-600" />
                </button>
              </div>

              {/* Day headers */}
              <div className="grid grid-cols-7 border-b border-gray-200">
                {['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'].map(d => (
                  <div key={d} className="py-2 text-center text-xs font-medium text-gray-500">{d}</div>
                ))}
              </div>

              {/* Calendar grid */}
              <div className="grid grid-cols-7">
                {getCalendarDays().map((day, i) => {
                  const isToday = day.date.toDateString() === new Date().toDateString();
                  const hasAvail = day.slots.some(s => s.status === 'disponible');
                  const hasUnavail = day.slots.some(s => s.status === 'indisponible');
                  const hasReserve = day.slots.some(s => s.status === 'sous_reserve');
                  return (
                    <div
                      key={i}
                      className={`min-h-[80px] p-2 border-b border-r border-gray-100 ${
                        !day.isCurrentMonth ? 'bg-gray-50' : ''
                      } ${isToday ? 'bg-blue-50' : ''}`}
                    >
                      <div className={`text-sm font-medium mb-1 w-7 h-7 flex items-center justify-center rounded-full ${
                        isToday ? 'bg-blue-600 text-white' : day.isCurrentMonth ? 'text-gray-800' : 'text-gray-300'
                      }`}>
                        {day.date.getDate()}
                      </div>
                      <div className="space-y-0.5">
                        {hasAvail && (
                          <div className="w-full h-1.5 rounded-full bg-emerald-400" title="Disponible" />
                        )}
                        {hasReserve && (
                          <div className="w-full h-1.5 rounded-full bg-amber-400" title="Sous réserve" />
                        )}
                        {hasUnavail && (
                          <div className="w-full h-1.5 rounded-full bg-red-400" title="Indisponible" />
                        )}
                        {day.slots.length > 0 && (
                          <p className="text-xs text-gray-400">{day.slots.length} créneau{day.slots.length > 1 ? 'x' : ''}</p>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Legend */}
              <div className="flex items-center gap-4 px-6 py-3 border-t border-gray-200 bg-gray-50">
                {[
                  { color: 'bg-emerald-400', label: 'Disponible' },
                  { color: 'bg-amber-400', label: 'Sous réserve' },
                  { color: 'bg-red-400', label: 'Indisponible' },
                ].map(({ color, label }) => (
                  <div key={label} className="flex items-center gap-1.5 text-xs text-gray-600">
                    <div className={`w-3 h-3 rounded-full ${color}`} />
                    {label}
                  </div>
                ))}
              </div>
            </div>

            {/* Availability slots list */}
            <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
              <div className="px-4 py-3 border-b border-gray-200 flex items-center justify-between">
                <h3 className="font-semibold text-gray-900 text-sm">Créneaux de disponibilité</h3>
                <span className="text-xs text-gray-500">{availabilitySlots.length} créneau{availabilitySlots.length > 1 ? 'x' : ''}</span>
              </div>
              {availabilitySlots.length === 0 ? (
                <div className="p-8 text-center text-sm text-gray-400">Aucun créneau enregistré</div>
              ) : (
                <div className="divide-y divide-gray-100">
                  {availabilitySlots.map(slot => {
                    const arbiter = arbiters.find(a => a.id === slot.arbiter_id);
                    return (
                      <div key={slot.id} className="flex items-center justify-between p-4 hover:bg-gray-50">
                        <div className="flex items-center gap-3">
                          <div className="w-9 h-9 rounded-full bg-blue-100 flex items-center justify-center">
                            <User className="w-4 h-4 text-blue-600" />
                          </div>
                          <div>
                            <p className="text-sm font-medium text-gray-900">{arbiter?.full_name ?? 'Arbitre inconnu'}</p>
                            <p className="text-xs text-gray-500">
                              {formatDateTime(slot.date_start)} → {formatDateTime(slot.date_end)}
                              {slot.tatami_number && ` · Tatami ${slot.tatami_number}`}
                            </p>
                            {slot.notes && <p className="text-xs text-gray-400 italic mt-0.5">{slot.notes}</p>}
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          {statusBadge(slot.status)}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {/* ══════════════════════════════════════════════════════════════════════
            TAB 3: CONFLICTS
        ══════════════════════════════════════════════════════════════════════ */}
        {activeTab === 'conflicts' && (
          <div className="space-y-6">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm text-gray-600">
                <AlertTriangle className="w-4 h-4 text-orange-500" />
                <span>{activeConflicts} conflit{activeConflicts > 1 ? 's' : ''} actif{activeConflicts > 1 ? 's' : ''}</span>
              </div>
              <button
                onClick={() => setShowConflictForm(true)}
                className="flex items-center gap-1.5 px-4 py-2 bg-orange-600 text-white rounded-lg text-sm hover:bg-orange-700 transition-colors"
              >
                <Plus className="w-4 h-4" /> Déclarer un conflit
              </button>
            </div>

            {/* Info banner */}
            <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex gap-3">
              <Info className="w-5 h-5 text-amber-600 flex-shrink-0 mt-0.5" />
              <div className="text-sm text-amber-800">
                <p className="font-medium mb-1">Détection automatique de conflits</p>
                <p className="text-amber-700">
                  Lors de l'assignation, le système détecte automatiquement les conflits de club et de ligue en comparant les affiliations de l'arbitre avec celles des athlètes du créneau. Les conflits manuels ci-dessous bloquent également l'assignation.
                </p>
              </div>
            </div>

            {conflicts.length === 0 ? (
              <div className="bg-white rounded-xl border border-gray-200 p-12 text-center">
                <CheckCircle2 className="w-12 h-12 text-emerald-300 mx-auto mb-3" />
                <p className="text-gray-500 font-medium">Aucun conflit actif</p>
                <p className="text-sm text-gray-400 mt-1">Tous les arbitres sont éligibles pour cette compétition</p>
              </div>
            ) : (
              <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
                <div className="divide-y divide-gray-100">
                  {conflicts.map(conflict => {
                    const arbiter = arbiters.find(a => a.id === conflict.arbiter_id);
                    return (
                      <div key={conflict.id} className="p-4 hover:bg-gray-50">
                        <div className="flex items-start justify-between gap-4">
                          <div className="flex items-start gap-3">
                            <div className="w-9 h-9 rounded-full bg-red-100 flex items-center justify-center flex-shrink-0">
                              <AlertTriangle className="w-4 h-4 text-red-600" />
                            </div>
                            <div>
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="font-medium text-gray-900 text-sm">
                                  {arbiter?.full_name ?? 'Arbitre inconnu'}
                                </span>
                                <span className="text-gray-400 text-xs">↔</span>
                                <span className="font-medium text-gray-900 text-sm">{conflict.athlete_name}</span>
                                {conflictTypeBadge(conflict.conflict_type)}
                              </div>
                              <div className="flex flex-wrap gap-3 mt-1 text-xs text-gray-500">
                                {conflict.athlete_club && (
                                  <span className="flex items-center gap-1">
                                    <Building2Icon /> Club: {conflict.athlete_club}
                                  </span>
                                )}
                                {conflict.athlete_ligue && (
                                  <span>Ligue: {conflict.athlete_ligue}</span>
                                )}
                              </div>
                              {conflict.resolution_notes && (
                                <p className="text-xs text-gray-400 italic mt-1">{conflict.resolution_notes}</p>
                              )}
                            </div>
                          </div>
                          <button
                            onClick={() => resolveConflict(conflict.id)}
                            className="flex-shrink-0 flex items-center gap-1 px-3 py-1.5 bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-lg text-xs hover:bg-emerald-100 transition-colors"
                          >
                            <Check className="w-3.5 h-3.5" /> Résoudre
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* ══ Modal: Add availability slot ══ */}
      {showAvailForm && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-md">
            <div className="flex items-center justify-between p-5 border-b border-gray-200">
              <h3 className="font-semibold text-gray-900">Ajouter un créneau de disponibilité</h3>
              <button onClick={() => setShowAvailForm(false)} className="p-1.5 hover:bg-gray-100 rounded-lg">
                <X className="w-5 h-5 text-gray-500" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Arbitre *</label>
                <select
                  value={availForm.arbiter_id}
                  onChange={e => setAvailForm(f => ({ ...f, arbiter_id: e.target.value }))}
                  className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <option value="">— Sélectionner —</option>
                  {arbiters.map(a => (
                    <option key={a.id} value={a.id}>{a.full_name} {a.certification_level ? `(${a.certification_level})` : ''}</option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Début *</label>
                  <input
                    type="datetime-local"
                    value={availForm.date_start}
                    onChange={e => setAvailForm(f => ({ ...f, date_start: e.target.value }))}
                    className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Fin *</label>
                  <input
                    type="datetime-local"
                    value={availForm.date_end}
                    onChange={e => setAvailForm(f => ({ ...f, date_end: e.target.value }))}
                    className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Tatami n°</label>
                  <input
                    type="number"
                    min="1"
                    value={availForm.tatami_number}
                    onChange={e => setAvailForm(f => ({ ...f, tatami_number: e.target.value }))}
                    placeholder="Optionnel"
                    className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Statut</label>
                  <select
                    value={availForm.status}
                    onChange={e => setAvailForm(f => ({ ...f, status: e.target.value as AvailabilityStatus }))}
                    className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    <option value="disponible">Disponible</option>
                    <option value="sous_reserve">Sous réserve</option>
                    <option value="indisponible">Indisponible</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Notes</label>
                <textarea
                  value={availForm.notes}
                  onChange={e => setAvailForm(f => ({ ...f, notes: e.target.value }))}
                  rows={2}
                  className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none"
                  placeholder="Remarques optionnelles…"
                />
              </div>
            </div>
            <div className="flex gap-3 p-5 border-t border-gray-200">
              <button
                onClick={() => setShowAvailForm(false)}
                className="flex-1 px-4 py-2 border border-gray-200 rounded-lg text-sm text-gray-600 hover:bg-gray-50"
              >
                Annuler
              </button>
              <button
                onClick={saveAvailabilitySlot}
                disabled={saving === 'avail'}
                className="flex-1 flex items-center justify-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg text-sm hover:bg-blue-700 disabled:opacity-50"
              >
                {saving === 'avail' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
                Enregistrer
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ══ Modal: Declare conflict ══ */}
      {showConflictForm && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-md">
            <div className="flex items-center justify-between p-5 border-b border-gray-200">
              <h3 className="font-semibold text-gray-900">Déclarer un conflit d'intérêt</h3>
              <button onClick={() => setShowConflictForm(false)} className="p-1.5 hover:bg-gray-100 rounded-lg">
                <X className="w-5 h-5 text-gray-500" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Arbitre *</label>
                <select
                  value={conflictForm.arbiter_id}
                  onChange={e => setConflictForm(f => ({ ...f, arbiter_id: e.target.value }))}
                  className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <option value="">— Sélectionner —</option>
                  {arbiters.map(a => (
                    <option key={a.id} value={a.id}>{a.full_name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Nom de l'athlète *</label>
                <input
                  type="text"
                  value={conflictForm.athlete_name}
                  onChange={e => setConflictForm(f => ({ ...f, athlete_name: e.target.value }))}
                  className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  placeholder="Nom complet de l'athlète"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Club athlète</label>
                  <input
                    type="text"
                    value={conflictForm.athlete_club}
                    onChange={e => setConflictForm(f => ({ ...f, athlete_club: e.target.value }))}
                    className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                    placeholder="Optionnel"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Ligue athlète</label>
                  <input
                    type="text"
                    value={conflictForm.athlete_ligue}
                    onChange={e => setConflictForm(f => ({ ...f, athlete_ligue: e.target.value }))}
                    className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                    placeholder="Optionnel"
                  />
                </div>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Type de conflit</label>
                <select
                  value={conflictForm.conflict_type}
                  onChange={e => setConflictForm(f => ({ ...f, conflict_type: e.target.value as ConflictType }))}
                  className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <option value="club">Même club</option>
                  <option value="ligue">Même ligue</option>
                  <option value="family">Lien familial</option>
                  <option value="personal">Relation personnelle</option>
                  <option value="other">Autre</option>
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Notes de résolution</label>
                <textarea
                  value={conflictForm.resolution_notes}
                  onChange={e => setConflictForm(f => ({ ...f, resolution_notes: e.target.value }))}
                  rows={2}
                  className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none"
                  placeholder="Contexte ou instructions de résolution…"
                />
              </div>
            </div>
            <div className="flex gap-3 p-5 border-t border-gray-200">
              <button
                onClick={() => setShowConflictForm(false)}
                className="flex-1 px-4 py-2 border border-gray-200 rounded-lg text-sm text-gray-600 hover:bg-gray-50"
              >
                Annuler
              </button>
              <button
                onClick={saveConflict}
                disabled={saving === 'conflict'}
                className="flex-1 flex items-center justify-center gap-2 px-4 py-2 bg-orange-600 text-white rounded-lg text-sm hover:bg-orange-700 disabled:opacity-50"
              >
                {saving === 'conflict' ? <Loader2 className="w-4 h-4 animate-spin" /> : <AlertTriangle className="w-4 h-4" />}
                Déclarer
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// Small inline icon component to avoid import issues
function Building2Icon() {
  return (
    <svg className="w-3 h-3 inline" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" />
    </svg>
  );
}
