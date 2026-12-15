'use client';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import type { FederationRole } from '@/contexts/AuthContext';
import { useStaffGuard } from '@/hooks/useStaffGuard';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { logAuditEvent } from '@/lib/auditLogger';
import DocumentPreviewModal from '@/components/DocumentPreviewModal';
import { Shield, Users, Search, RefreshCw, Save, ChevronDown, ChevronUp, X, UserCog, Edit2, Eye, CheckCircle2, XCircle, FileText, User, Loader2, CheckCheck, ExternalLink, Info, Plus, Calendar, MapPin, Trophy, Swords, Star, Zap, Trash2, Upload, RotateCcw, ArrowRight, BookOpen, Award, Bell, DollarSign, MessageSquare, GraduationCap, List } from 'lucide-react';
import Icon from '@/components/ui/AppIcon';


// ─── Types ────────────────────────────────────────────────────────────────────

type PanelTab = 'inscriptions' | 'competitions' | 'roles' | 'athletes' | 'formations' | 'notifications';

// ── Inscriptions ──
type ApprovalStatus = 'pending' | 'approved' | 'rejected';
type WeighInStatus = 'not_required' | 'pending' | 'passed' | 'failed' | 'absent';

interface RegistrationEntry {
  id: string;
  athlete_id: string;
  competition_id: string | null;
  competition_name: string;
  competition_date: string | null;
  discipline: string | null;
  category: string | null;
  category_name: string | null;
  weight_category: string | null;
  belt_category: string | null;
  entry_status: string;
  admin_approval_status: string;
  admin_notes: string | null;
  rejection_reason: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  submitted_at: string;
  created_at: string;
  licence_url: string | null;
  licence_status: string | null;
  medical_cert_url: string | null;
  medical_cert_status: string | null;
  payment_proof_url: string | null;
  payment_proof_status: string | null;
  weigh_in_status: WeighInStatus | null;
  weigh_in_id: string | null;
  weigh_in_measured_weight: number | null;
  weigh_in_declared_weight: number | null;
  weigh_in_category_confirmed: string | null;
  weigh_in_at: string | null;
  athlete_name?: string;
  athlete_license?: string;
  athlete_belt?: string;
  athlete_club?: string;
}

// ── Competitions ──
type CompType = 'Kyorugi' | 'Poomsae' | 'Casse';
type CompStatus = 'à venir' | 'en cours' | 'terminée';

interface Competition {
  id: string;
  name: string;
  comp_type: CompType;
  status: CompStatus;
  date_start: string;
  date_end: string;
  location: string;
  city: string;
  capacity: number;
  athlete_limit: number | null;
  registration_deadline: string;
  organizer: string;
  organizer_level: string;
  level: string;
  published: boolean;
  published_at: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  entry_fee: number;
}

interface CompForm {
  name: string;
  comp_type: CompType;
  status: CompStatus;
  date_start: string;
  date_end: string;
  location: string;
  city: string;
  capacity: number;
  athlete_limit: number | '';
  registration_deadline: string;
  organizer: string;
  organizer_level: string;
  level: string;
  entry_fee: number;
}

// ── Roles ──
interface RolePermission {
  id: string;
  role: FederationRole;
  can_manage_users: boolean;
  can_manage_events: boolean;
  can_manage_competitions: boolean;
  can_manage_grades: boolean;
  can_manage_athletes: boolean;
  can_manage_clubs: boolean;
  can_manage_formations: boolean;
  can_manage_documents: boolean;
  can_view_reports: boolean;
  can_export_data: boolean;
  can_send_notifications: boolean;
  can_manage_designations: boolean;
  description: string | null;
  updated_at: string;
}

interface UserProfile {
  id: string;
  email: string;
  full_name: string;
  tkd_code: string | null;
  role: FederationRole;
  ligue_id: string | null;
  club_id: string | null;
  is_active: boolean;
  created_at: string;
}

type PermissionKey = keyof Omit<RolePermission, 'id' | 'role' | 'description' | 'updated_at'>;

// ── Athletes ──
type ImportStatus = 'idle' | 'parsing' | 'dry_run' | 'importing' | 'done';
type RowStatus = 'ok' | 'conflict' | 'error' | 'duplicate';
type ConflictResolution = 'skip' | 'overwrite' | 'merge';

interface CSVRow {
  rowIndex: number;
  raw: Record<string, string>;
  name: string;
  license_no: string;
  club: string;
  belt: string;
  category: string;
  gender: string;
  birth_date: string;
  email: string;
  phone: string;
  status: RowStatus;
  conflicts: string[];
  existingId?: string;
  resolution: ConflictResolution;
  selected: boolean;
}

interface ImportSummary {
  total: number;
  ok: number;
  conflicts: number;
  errors: number;
  duplicates: number;
}

// ── Formations ──
type FormationStatus = 'planifiée' | 'en cours' | 'terminée' | 'annulée';
type FormationType = 'Arbitrage' | 'Coaching' | 'Poomsae' | 'Kyorugi' | 'Casse' | 'Maître';
type FormationDiscipline = 'Kyorugi' | 'Poomsae' | 'Casse' | 'Toutes';
type FormationLevel = 'Régional' | 'National' | 'International' | 'Tous';
type AttendeeStatus = 'inscrit' | 'confirmé' | 'présent' | 'absent' | 'en attente';

interface Formation {
  id: string;
  title: string;
  type: FormationType;
  discipline: FormationDiscipline;
  level: FormationLevel;
  status: FormationStatus;
  startDate: string;
  endDate: string;
  location: string;
  ligue: string;
  organizer: string;
  maxAttendees: number;
  attendees: { id: string; name: string; status: AttendeeStatus }[];
  description: string;
  instructor: string;
}

// ── Notifications ──
type NotifType = 'match_result' | 'event_update' | 'certification' | 'role_action' | 'designation' | 'formation' | 'competition' | 'grade' | 'fee_alert' | 'message';
type NotifPriority = 'high' | 'medium' | 'low';

interface Notification {
  id: string;
  userId: string;
  type: NotifType;
  priority: NotifPriority;
  title: string;
  message: string;
  meta?: string | null;
  actionUrl?: string | null;
  actionLabel?: string | null;
  isRead: boolean;
  isDismissed: boolean;
  isArchived: boolean;
  createdAt: string;
}

// ─── Constants ────────────────────────────────────────────────────────────────

const COMP_TYPES: CompType[] = ['Kyorugi', 'Poomsae', 'Casse'];
const COMP_STATUSES: CompStatus[] = ['à venir', 'en cours', 'terminée'];
const LEVELS = ['Régional', 'National', 'International'];
const ORGANIZER_LEVELS = ['Fédération', 'Ligue', 'Club'];

const COMP_TYPE_CONFIG: Record<CompType, { label: string; color: string; bg: string; border: string; icon: React.ElementType; accent: string }> = {
  Kyorugi: { label: 'Kyorugi', color: 'text-red-700', bg: 'bg-red-50', border: 'border-red-200', icon: Swords, accent: 'bg-red-600' },
  Poomsae: { label: 'Poomsae', color: 'text-violet-700', bg: 'bg-violet-50', border: 'border-violet-200', icon: Star, accent: 'bg-violet-600' },
  Casse:   { label: 'Casse',   color: 'text-amber-700', bg: 'bg-amber-50', border: 'border-amber-200', icon: Zap, accent: 'bg-amber-500' },
};

const COMP_STATUS_CONFIG: Record<CompStatus, { label: string; color: string }> = {
  'à venir':  { label: 'À venir',   color: 'text-blue-700 bg-blue-50 border-blue-200' },
  'en cours': { label: 'En cours',  color: 'text-emerald-700 bg-emerald-50 border-emerald-200' },
  'terminée': { label: 'Terminée',  color: 'text-slate-600 bg-slate-100 border-slate-200' },
};

const EMPTY_COMP_FORM: CompForm = {
  name: '', comp_type: 'Kyorugi', status: 'à venir',
  date_start: '', date_end: '', location: '', city: '',
  capacity: 100, athlete_limit: '', registration_deadline: '',
  organizer: '', organizer_level: 'Fédération', level: 'National', entry_fee: 0,
};

const ROLE_OPTIONS: { value: FederationRole; label: string; color: string }[] = [
  { value: 'federation', label: 'Fédération', color: 'bg-primary-100 text-primary-700 border-primary-200' },
  { value: 'ligue', label: 'Ligue', color: 'bg-blue-100 text-blue-700 border-blue-200' },
  { value: 'club', label: 'Club', color: 'bg-secondary-100 text-secondary-700 border-secondary-200' },
  { value: 'coach', label: 'Coach', color: 'bg-purple-100 text-purple-700 border-purple-200' },
  { value: 'arbitre', label: 'Arbitre', color: 'bg-amber-100 text-amber-700 border-amber-200' },
  { value: 'maitre', label: 'Maître', color: 'bg-red-100 text-red-700 border-red-200' },
  { value: 'athlete', label: 'Athlète', color: 'bg-navy-100 text-navy-700 border-navy-200' },
];

const PERMISSION_LABELS: { key: PermissionKey; label: string; category: string }[] = [
  { key: 'can_manage_users', label: 'Gérer les utilisateurs', category: 'Administration' },
  { key: 'can_manage_clubs', label: 'Gérer les clubs & ligues', category: 'Administration' },
  { key: 'can_send_notifications', label: 'Envoyer des notifications', category: 'Administration' },
  { key: 'can_manage_events', label: 'Gérer les événements', category: 'Compétitions' },
  { key: 'can_manage_competitions', label: 'Gérer les compétitions', category: 'Compétitions' },
  { key: 'can_manage_designations', label: 'Gérer les désignations', category: 'Compétitions' },
  { key: 'can_manage_athletes', label: 'Gérer les athlètes', category: 'Athlètes & Grades' },
  { key: 'can_manage_grades', label: 'Gérer les grades', category: 'Athlètes & Grades' },
  { key: 'can_manage_formations', label: 'Gérer les formations', category: 'Athlètes & Grades' },
  { key: 'can_manage_documents', label: 'Gérer les documents', category: 'Données' },
  { key: 'can_view_reports', label: 'Voir les rapports', category: 'Données' },
  { key: 'can_export_data', label: 'Exporter les données', category: 'Données' },
];

const PERM_CATEGORIES = ['Administration', 'Compétitions', 'Athlètes & Grades', 'Données'];

const VALID_BELTS = ['blanche', 'jaune', 'orange', 'verte', 'bleue', 'rouge', '1dan', '2dan', '3dan', '4dan', '5dan', '6dan'];
const VALID_GENDERS = ['M', 'F', 'male', 'female', 'homme', 'femme'];

const FORMATION_STATUS_CONFIG: Record<FormationStatus, { label: string; color: string; bg: string }> = {
  planifiée: { label: 'Planifiée', color: 'text-blue-700', bg: 'bg-blue-50 border-blue-200' },
  'en cours': { label: 'En cours', color: 'text-emerald-700', bg: 'bg-emerald-50 border-emerald-200' },
  terminée: { label: 'Terminée', color: 'text-slate-600', bg: 'bg-slate-100 border-slate-200' },
  annulée: { label: 'Annulée', color: 'text-red-700', bg: 'bg-red-50 border-red-200' },
};

const TYPE_COLORS: Record<FormationType, string> = {
  Arbitrage: 'bg-purple-100 text-purple-700',
  Coaching: 'bg-orange-100 text-orange-700',
  Poomsae: 'bg-blue-100 text-blue-700',
  Kyorugi: 'bg-red-100 text-red-700',
  Casse: 'bg-yellow-100 text-yellow-700',
  Maître: 'bg-teal-100 text-teal-700',
};

const NOTIF_CATEGORY_CONFIG: Record<string, { label: string; icon: React.ElementType; color: string; bg: string }> = {
  all:          { label: 'Toutes',        icon: Bell,          color: 'text-navy-600',    bg: 'bg-navy-100' },
  match_result: { label: 'Résultats',     icon: Swords,        color: 'text-red-600',     bg: 'bg-red-100' },
  event_update: { label: 'Événements',    icon: Calendar,      color: 'text-blue-600',    bg: 'bg-blue-100' },
  certification:{ label: 'Certifications',icon: Award,         color: 'text-yellow-600',  bg: 'bg-yellow-100' },
  role_action:  { label: 'Rôles',         icon: UserCog,       color: 'text-purple-600',  bg: 'bg-purple-100' },
  designation:  { label: 'Désignations',  icon: Shield,        color: 'text-indigo-600',  bg: 'bg-indigo-100' },
  formation:    { label: 'Formations',    icon: BookOpen,      color: 'text-teal-600',    bg: 'bg-teal-100' },
  competition:  { label: 'Compétitions',  icon: Trophy,        color: 'text-primary-600', bg: 'bg-primary-100' },
  grade:        { label: 'Grades',        icon: Star,          color: 'text-orange-600',  bg: 'bg-orange-100' },
  fee_alert:    { label: 'Frais',         icon: DollarSign,    color: 'text-emerald-600', bg: 'bg-emerald-100' },
  message:      { label: 'Messages',      icon: MessageSquare, color: 'text-cyan-600',    bg: 'bg-cyan-100' },
};

const NOTIF_PRIORITY_BADGE: Record<NotifPriority, string> = {
  high:   'bg-red-100 text-red-600 border-red-200',
  medium: 'bg-orange-100 text-orange-600 border-orange-200',
  low:    'bg-green-100 text-green-600 border-green-200',
};

const NOTIF_PRIORITY_LABEL: Record<NotifPriority, string> = {
  high: 'Urgent', medium: 'Normal', low: 'Info',
};

// ─── Helpers ──────────────────────────────────────────────────────────────────

function formatDate(d: string) {
  if (!d) return '—';
  const parts = d.split('-');
  if (parts.length !== 3) return d;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

function timeAgo(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'à l\'instant';
  if (mins < 60) return `il y a ${mins} min`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `il y a ${hrs}h`;
  const days = Math.floor(hrs / 24);
  if (days === 1) return 'hier';
  return `il y a ${days} jours`;
}

function parseCSV(text: string): { headers: string[]; rows: Record<string, string>[] } {
  const lines = text.trim().split('\n').filter(Boolean);
  if (lines.length < 2) return { headers: [], rows: [] };
  const headers = lines[0].split(',').map(h => h.trim().toLowerCase().replace(/\s+/g, '_').replace(/[^a-z0-9_]/g, ''));
  const rows = lines.slice(1).map(line => {
    const vals = line.split(',').map(v => v.trim().replace(/^"|"$/g, ''));
    const obj: Record<string, string> = {};
    headers.forEach((h, i) => { obj[h] = vals[i] ?? ''; });
    return obj;
  });
  return { headers, rows };
}

function validateRow(raw: Record<string, string>, index: number, existingLicenses: Set<string>): CSVRow {
  const conflicts: string[] = [];
  let status: RowStatus = 'ok';
  const name = raw['name'] || raw['nom'] || '';
  const license_no = raw['license_no'] || raw['licence'] || raw['license'] || '';
  const club = raw['club'] || '';
  const belt = (raw['belt'] || raw['ceinture'] || '').toLowerCase();
  const category = raw['category'] || raw['categorie'] || '';
  const gender = raw['gender'] || raw['genre'] || raw['sexe'] || '';
  const birth_date = raw['birth_date'] || raw['date_naissance'] || '';
  const email = raw['email'] || '';
  const phone = raw['phone'] || raw['telephone'] || '';
  if (!name) conflicts.push('Nom manquant');
  if (!license_no) conflicts.push('Numéro de licence manquant');
  if (!club) conflicts.push('Club manquant');
  if (!belt) conflicts.push('Ceinture manquante');
  else if (!VALID_BELTS.includes(belt)) conflicts.push(`Ceinture invalide: "${belt}"`);
  if (!category) conflicts.push('Catégorie manquante');
  if (!gender) conflicts.push('Genre manquant');
  else if (!VALID_GENDERS.includes(gender.toLowerCase())) conflicts.push(`Genre invalide: "${gender}"`);
  if (conflicts.length > 0) status = 'error';
  else if (existingLicenses.has(license_no)) { status = 'conflict'; conflicts.push(`Licence "${license_no}" déjà existante`); }
  return { rowIndex: index, raw, name, license_no, club, belt, category, gender, birth_date, email, phone, status, conflicts, resolution: 'skip', selected: status === 'ok' };
}

function mapNotifRow(row: any): Notification {
  return {
    id: row.id, userId: row.user_id, type: row.type as NotifType,
    priority: row.priority as NotifPriority, title: row.title, message: row.message,
    meta: row.meta, actionUrl: row.action_url, actionLabel: row.action_label,
    isRead: row.is_read, isDismissed: row.is_dismissed,
    isArchived: row.is_archived ?? row.is_dismissed ?? false, createdAt: row.created_at,
  };
}

// ─── Sub-components ───────────────────────────────────────────────────────────

function PermToggle({ value, onChange, disabled }: { value: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <button
      onClick={() => !disabled && onChange(!value)}
      disabled={disabled}
      className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors duration-200 focus:outline-none ${disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'} ${value ? 'bg-primary-500' : 'bg-navy-200'}`}
    >
      <span className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform duration-200 ${value ? 'translate-x-4.5' : 'translate-x-0.5'}`} />
    </button>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function StaffPanelPage() {
  const { user, profile } = useAuth();
  const { isAuthorized, isLoading: guardLoading } = useStaffGuard(['federation', 'ligue', 'maitre']);
  const { toasts, addToast, removeToast, success, error: toastError } = useToast();
  const supabase = createClient();

  const [activeTab, setActiveTab] = useState<PanelTab>('inscriptions');

  // ── Inscriptions state ─────────────────────────────────────────────────────
  const [regEntries, setRegEntries] = useState<RegistrationEntry[]>([]);
  const [regLoading, setRegLoading] = useState(false);
  const [regSearch, setRegSearch] = useState('');
  const [regStatusFilter, setRegStatusFilter] = useState<ApprovalStatus | 'all'>('pending');
  const [regDisciplineFilter, setRegDisciplineFilter] = useState('all');
  const [regCompFilter, setRegCompFilter] = useState('all');
  const [regCompetitions, setRegCompetitions] = useState<{ id: string; name: string }[]>([]);
  const [regExpandedId, setRegExpandedId] = useState<string | null>(null);
  const [regSubmitting, setRegSubmitting] = useState<string | null>(null);
  const [regRejectionReasons, setRegRejectionReasons] = useState<Record<string, string>>({});
  const [regAdminNotes, setRegAdminNotes] = useState<Record<string, string>>({});
  const [previewModal, setPreviewModal] = useState<{ url: string; label: string } | null>(null);

  // ── Competitions state ─────────────────────────────────────────────────────
  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [compLoading, setCompLoading] = useState(false);
  const [compSearch, setCompSearch] = useState('');
  const [compTypeFilter, setCompTypeFilter] = useState<CompType | 'all'>('all');
  const [compStatusFilter, setCompStatusFilter] = useState<CompStatus | 'all'>('all');
  const [compFormVisible, setCompFormVisible] = useState(false);
  const [compForm, setCompForm] = useState<CompForm>(EMPTY_COMP_FORM);
  const [compEditId, setCompEditId] = useState<string | null>(null);
  const [compSaving, setCompSaving] = useState(false);
  const [compDeleteTarget, setCompDeleteTarget] = useState<Competition | null>(null);
  const [compDeleting, setCompDeleting] = useState(false);

  // ── Roles state ────────────────────────────────────────────────────────────
  const [rolePermissions, setRolePermissions] = useState<RolePermission[]>([]);
  const [roleUsers, setRoleUsers] = useState<UserProfile[]>([]);
  const [rolesLoading, setRolesLoading] = useState(false);
  const [rolesSearch, setRolesSearch] = useState('');
  const [rolesRoleFilter, setRolesRoleFilter] = useState<FederationRole | 'all'>('all');
  const [rolesActiveTab, setRolesActiveTab] = useState<'permissions' | 'users'>('permissions');
  const [editingPerm, setEditingPerm] = useState<RolePermission | null>(null);
  const [permSaving, setPermSaving] = useState(false);
  const [editUserModal, setEditUserModal] = useState<UserProfile | null>(null);
  const [editUserRole, setEditUserRole] = useState<FederationRole>('athlete');
  const [editUserActive, setEditUserActive] = useState(true);
  const [editUserSaving, setEditUserSaving] = useState(false);

  // ── Athletes state ─────────────────────────────────────────────────────────
  const [importStatus, setImportStatus] = useState<ImportStatus>('idle');
  const [csvRows, setCsvRows] = useState<CSVRow[]>([]);
  const [importSummary, setImportSummary] = useState<ImportSummary | null>(null);
  const [athleteSearch, setAthleteSearch] = useState('');
  const [athleteSubTab, setAthleteSubTab] = useState<'csv_import' | 'bulk_approval'>('csv_import');
  const [bulkAthletes, setBulkAthletes] = useState<any[]>([]);
  const [bulkLoading, setBulkLoading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // ── Formations state ───────────────────────────────────────────────────────
  const [formations, setFormations] = useState<Formation[]>([]);
  const [formationsLoading, setFormationsLoading] = useState(false);
  const [formationSearch, setFormationSearch] = useState('');
  const [formationStatusFilter, setFormationStatusFilter] = useState<FormationStatus | 'all'>('all');
  const [selectedFormation, setSelectedFormation] = useState<Formation | null>(null);

  // ── Notifications state ────────────────────────────────────────────────────
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [notifLoading, setNotifLoading] = useState(false);
  const [notifCategory, setNotifCategory] = useState<string>('all');
  const [notifSearch, setNotifSearch] = useState('');
  const [notifStatusFilter, setNotifStatusFilter] = useState<'all' | 'unread' | 'read'>('all');
  const [selectedNotif, setSelectedNotif] = useState<Notification | null>(null);

  // ─── Data fetching ─────────────────────────────────────────────────────────

  const fetchRegistrations = useCallback(async () => {
    setRegLoading(true);
    try {
      let query = supabase
        .from('athlete_competition_entries')
        .select(`id, athlete_id, competition_id, competition_name, competition_date, discipline, category, category_name, weight_category, belt_category, entry_status, admin_approval_status, admin_notes, rejection_reason, reviewed_by, reviewed_at, submitted_at, created_at, licence_url, licence_status, medical_cert_url, medical_cert_status, payment_proof_url, payment_proof_status, weigh_in_status, weigh_in_id, weigh_in_measured_weight, weigh_in_declared_weight, weigh_in_category_confirmed, weigh_in_at, athletes!athlete_competition_entries_athlete_id_fkey(id, user_id, user_profiles!athletes_created_by_fkey(full_name, role), belt_config(name:label), clubs(name))`)
        .order('submitted_at', { ascending: false })
        .limit(200);
      if (regStatusFilter !== 'all') query = query.eq('admin_approval_status', regStatusFilter);
      if (regDisciplineFilter !== 'all') query = query.eq('discipline', regDisciplineFilter);
      if (regCompFilter !== 'all') query = query.eq('competition_id', regCompFilter);
      const { data, error } = await query;
      if (error) throw error;
      const mapped: RegistrationEntry[] = (data ?? []).map((row: any) => ({
        ...row,
        athlete_name: row.athletes?.user_profiles?.full_name ?? 'Athlète inconnu',
        athlete_license: row.athletes?.license_no ?? '',
        athlete_belt: row.athletes?.belt_config?.name ?? '',
        athlete_club: row.athletes?.clubs?.name ?? '',
      }));
      setRegEntries(mapped);
    } catch (e) { /* silent */ }
    setRegLoading(false);
  }, [regStatusFilter, regDisciplineFilter, regCompFilter]);

  const fetchCompetitions = useCallback(async () => {
    setCompLoading(true);
    try {
      let query = supabase.from('competitions').select('*').order('date_start', { ascending: false }).limit(100);
      if (compTypeFilter !== 'all') query = query.eq('comp_type', compTypeFilter);
      if (compStatusFilter !== 'all') query = query.eq('status', compStatusFilter);
      const { data, error } = await query;
      if (error) throw error;
      setCompetitions(data ?? []);
    } catch (e) { /* silent */ }
    setCompLoading(false);
  }, [compTypeFilter, compStatusFilter]);

  const fetchRoles = useCallback(async () => {
    setRolesLoading(true);
    try {
      const [permRes, usersRes] = await Promise.all([
        supabase.from('role_permissions').select('*').order('role'),
        supabase.from('user_profiles').select('id, email, full_name, tkd_code, role, ligue_id, club_id, is_active, created_at').order('full_name').limit(200),
      ]);
      setRolePermissions(permRes.data ?? []);
      setRoleUsers(usersRes.data ?? []);
    } catch (e) { /* silent */ }
    setRolesLoading(false);
  }, []);

  const fetchFormations = useCallback(async () => {
    setFormationsLoading(true);
    try {
      const { data, error } = await supabase.from('formations').select('*').order('start_date', { ascending: false }).limit(100);
      if (!error && data) {
        setFormations(data.map((f: any) => ({
          id: f.id, title: f.title, type: f.type, discipline: f.discipline ?? 'Toutes',
          level: f.level ?? 'Régional', status: f.status, startDate: f.start_date,
          endDate: f.end_date, location: f.location ?? '', ligue: f.ligue ?? '',
          organizer: f.organizer ?? '', maxAttendees: f.max_attendees ?? 0,
          attendees: [], description: f.description ?? '', instructor: f.instructor ?? '',
        })));
      }
    } catch (e) { /* silent */ }
    setFormationsLoading(false);
  }, []);

  const fetchNotifications = useCallback(async () => {
    if (!user) return;
    setNotifLoading(true);
    try {
      const { data, error } = await supabase.from('notifications').select('*').eq('user_id', user.id).eq('is_dismissed', false).order('created_at', { ascending: false }).limit(100);
      if (!error && data) setNotifications(data.map(mapNotifRow));
    } catch (e) { /* silent */ }
    setNotifLoading(false);
  }, [user]);

  // Load data when tab changes
  useEffect(() => {
    if (!isAuthorized) return;
    if (activeTab === 'inscriptions') {
      fetchRegistrations();
      supabase.from('competitions').select('id, name').order('name').then(({ data }) => setRegCompetitions(data ?? []));
    } else if (activeTab === 'competitions') {
      fetchCompetitions();
    } else if (activeTab === 'roles') {
      fetchRoles();
    } else if (activeTab === 'athletes') {
      fetchBulkAthletes();
    } else if (activeTab === 'formations') {
      fetchFormations();
    } else if (activeTab === 'notifications') {
      fetchNotifications();
    }
  }, [activeTab, isAuthorized]);

  useEffect(() => {
    if (activeTab === 'inscriptions' && isAuthorized) fetchRegistrations();
  }, [regStatusFilter, regDisciplineFilter, regCompFilter]);

  useEffect(() => {
    if (activeTab === 'competitions' && isAuthorized) fetchCompetitions();
  }, [compTypeFilter, compStatusFilter]);

  // ── Bulk athletes ──────────────────────────────────────────────────────────
  const fetchBulkAthletes = async () => {
    setBulkLoading(true);
    try {
      const { data } = await supabase.from('athletes').select('id, user_profiles!athletes_created_by_fkey(full_name), license_no, clubs(name), belt_config(name:label), approval_status:status').order('created_at', { ascending: false }).limit(100);
      setBulkAthletes((data ?? []).map((a: any) => ({
        id: a.id,
        name: a.user_profiles?.full_name ?? 'Inconnu',
        license_no: a.license_no ?? '',
        club: a.clubs?.name ?? '',
        belt: a.belt_config?.name ?? '',
        approval_status: a.approval_status ?? 'pending',
        selected: false,
      })));
    } catch (e) { /* silent */ }
    setBulkLoading(false);
  };

  // ── Registration actions ───────────────────────────────────────────────────
  const handleRegAction = async (entry: RegistrationEntry, action: 'approved' | 'rejected') => {
    setRegSubmitting(entry.id);
    try {
      const { error } = await supabase.from('athlete_competition_entries').update({
        admin_approval_status: action,
        admin_notes: regAdminNotes[entry.id] ?? null,
        rejection_reason: action === 'rejected' ? (regRejectionReasons[entry.id] ?? null) : null,
        reviewed_by: user?.id,
        reviewed_at: new Date().toISOString(),
      }).eq('id', entry.id);
      if (error) throw error;
      addToast({ type: 'success', message: action === 'approved' ? 'Inscription approuvée' : 'Inscription rejetée' });
      fetchRegistrations();
      setRegExpandedId(null);
    } catch (e) {
      addToast({ type: 'error', message: 'Erreur lors de la mise à jour' });
    }
    setRegSubmitting(null);
  };

  // ── Competition actions ────────────────────────────────────────────────────
  const handleCompSave = async () => {
    if (!compForm.name.trim() || !compForm.date_start) {
      addToast({ type: 'error', message: 'Nom et date de début requis' });
      return;
    }
    setCompSaving(true);
    try {
      const payload = { ...compForm, athlete_limit: compForm.athlete_limit === '' ? null : Number(compForm.athlete_limit) };
      if (compEditId) {
        const { error } = await supabase.from('competitions').update(payload).eq('id', compEditId);
        if (error) throw error;
        addToast({ type: 'success', message: 'Compétition mise à jour' });
      } else {
        const { error } = await supabase.from('competitions').insert({ ...payload, created_by: user?.id });
        if (error) throw error;
        addToast({ type: 'success', message: 'Compétition créée' });
      }
      setCompFormVisible(false);
      setCompEditId(null);
      setCompForm(EMPTY_COMP_FORM);
      fetchCompetitions();
    } catch (e) {
      addToast({ type: 'error', message: 'Erreur lors de la sauvegarde' });
    }
    setCompSaving(false);
  };

  const handleCompDelete = async () => {
    if (!compDeleteTarget) return;
    setCompDeleting(true);
    try {
      const { error } = await supabase.from('competitions').delete().eq('id', compDeleteTarget.id);
      if (error) throw error;
      addToast({ type: 'success', message: 'Compétition supprimée' });
      setCompDeleteTarget(null);
      fetchCompetitions();
    } catch (e) {
      addToast({ type: 'error', message: 'Erreur lors de la suppression' });
    }
    setCompDeleting(false);
  };

  // ── Permission actions ─────────────────────────────────────────────────────
  const handlePermSave = async () => {
    if (!editingPerm) return;
    setPermSaving(true);
    try {
      const { id, role, description, updated_at, ...perms } = editingPerm;
      const { error } = await supabase.from('role_permissions').update({ ...perms, updated_at: new Date().toISOString() }).eq('id', id);
      if (error) throw error;
      addToast({ type: 'success', message: 'Permissions mises à jour' });
      setEditingPerm(null);
      fetchRoles();
    } catch (e) {
      addToast({ type: 'error', message: 'Erreur lors de la sauvegarde' });
    }
    setPermSaving(false);
  };

  const handleUserRoleSave = async () => {
    if (!editUserModal) return;
    setEditUserSaving(true);
    try {
      const { error } = await supabase.from('user_profiles').update({ role: editUserRole, is_active: editUserActive }).eq('id', editUserModal.id);
      if (error) throw error;
      await logAuditEvent({
        action_type: 'role_assigned', severity: 'critical',
        actor_name: profile?.fullName ?? 'Admin', actor_email: profile?.email ?? '',
        actor_role: profile?.role ?? 'federation',
        target: `${editUserModal.full_name} (${editUserModal.email})`,
        description: `Rôle modifié : ${editUserModal.role} → ${editUserRole}`,
        metadata: { user_id: editUserModal.id, old_role: editUserModal.role, new_role: editUserRole },
      });
      addToast({ type: 'success', message: 'Rôle mis à jour' });
      setEditUserModal(null);
      fetchRoles();
    } catch (e) {
      addToast({ type: 'error', message: 'Erreur lors de la mise à jour' });
    }
    setEditUserSaving(false);
  };

  // ── CSV import ─────────────────────────────────────────────────────────────
  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportStatus('parsing');
    const text = await file.text();
    const { rows } = parseCSV(text);
    const { data: existing } = await supabase.from('athletes').select('license_no');
    const existingLicenses = new Set<string>(((existing as Array<{ license_no: string }> | null) ?? []).map((a) => a.license_no));
    const parsed = rows.map((r, i) => validateRow(r, i, existingLicenses));
    setCsvRows(parsed);
    setImportSummary({
      total: parsed.length,
      ok: parsed.filter(r => r.status === 'ok').length,
      conflicts: parsed.filter(r => r.status === 'conflict').length,
      errors: parsed.filter(r => r.status === 'error').length,
      duplicates: parsed.filter(r => r.status === 'duplicate').length,
    });
    setImportStatus('dry_run');
  };

  const handleImport = async () => {
    const toImport = csvRows.filter(r => r.selected && (r.status === 'ok' || (r.status === 'conflict' && r.resolution === 'overwrite')));
    if (!toImport.length) { addToast({ type: 'error', message: 'Aucune ligne sélectionnée' }); return; }
    setImportStatus('importing');
    let imported = 0;
    for (const row of toImport) {
      try {
        await supabase.from('athletes').upsert({ license_no: row.license_no, belt: row.belt, category: row.category, gender: row.gender, date_of_birth: row.birth_date || null }, { onConflict: 'license_no' });
        imported++;
      } catch (e) { /* skip */ }
    }
    addToast({ type: 'success', message: `${imported} athlète(s) importé(s)` });
    setImportStatus('done');
  };

  // ── Notification actions ───────────────────────────────────────────────────
  const markNotifRead = async (id: string) => {
    await supabase.from('notifications').update({ is_read: true }).eq('id', id);
    setNotifications(prev => prev.map(n => n.id === id ? { ...n, isRead: true } : n));
  };

  const markAllNotifRead = async () => {
    if (!user) return;
    await supabase.from('notifications').update({ is_read: true }).eq('user_id', user.id).eq('is_read', false);
    setNotifications(prev => prev.map(n => ({ ...n, isRead: true })));
    addToast({ type: 'success', message: 'Toutes les notifications marquées comme lues' });
  };

  // ─── Filtered data ─────────────────────────────────────────────────────────

  const filteredRegEntries = regEntries.filter(e => {
    if (regSearch) {
      const q = regSearch.toLowerCase();
      if (!(e.athlete_name?.toLowerCase().includes(q) || e.competition_name?.toLowerCase().includes(q) || e.athlete_license?.toLowerCase().includes(q))) return false;
    }
    return true;
  });

  const filteredCompetitions = competitions.filter(c => {
    if (compSearch) {
      const q = compSearch.toLowerCase();
      if (!(c.name.toLowerCase().includes(q) || c.city?.toLowerCase().includes(q) || c.organizer?.toLowerCase().includes(q))) return false;
    }
    return true;
  });

  const filteredRoleUsers = roleUsers.filter(u => {
    if (rolesSearch) {
      const q = rolesSearch.toLowerCase();
      if (!(u.full_name?.toLowerCase().includes(q) || u.email?.toLowerCase().includes(q))) return false;
    }
    if (rolesRoleFilter !== 'all' && u.role !== rolesRoleFilter) return false;
    return true;
  });

  const filteredFormations = formations.filter(f => {
    if (formationSearch) {
      const q = formationSearch.toLowerCase();
      if (!(f.title.toLowerCase().includes(q) || f.location.toLowerCase().includes(q))) return false;
    }
    if (formationStatusFilter !== 'all' && f.status !== formationStatusFilter) return false;
    return true;
  });

  const filteredNotifications = notifications.filter(n => {
    if (notifCategory !== 'all' && n.type !== notifCategory) return false;
    if (notifStatusFilter === 'unread' && n.isRead) return false;
    if (notifStatusFilter === 'read' && !n.isRead) return false;
    if (notifSearch) {
      const q = notifSearch.toLowerCase();
      if (!(n.title.toLowerCase().includes(q) || n.message.toLowerCase().includes(q))) return false;
    }
    return true;
  });

  // ─── Guard ─────────────────────────────────────────────────────────────────

  if (guardLoading) {
    return (
      <div className="min-h-screen bg-navy-50 flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-primary-600" />
      </div>
    );
  }

  if (!isAuthorized) return null;

  // ─── Tab definitions ───────────────────────────────────────────────────────

  const TABS: { key: PanelTab; label: string; icon: React.ElementType; badge?: number }[] = [
    { key: 'inscriptions', label: 'Inscriptions', icon: FileText, badge: regEntries.filter(e => e.admin_approval_status === 'pending').length || undefined },
    { key: 'competitions', label: 'Compétitions', icon: Trophy },
    { key: 'roles', label: 'Rôles & Permissions', icon: Shield },
    { key: 'athletes', label: 'Athlètes', icon: Users },
    { key: 'formations', label: 'Formations', icon: BookOpen },
    { key: 'notifications', label: 'Notifications', icon: Bell, badge: notifications.filter(n => !n.isRead).length || undefined },
  ];

  // ─── Render ────────────────────────────────────────────────────────────────

  return (
    <div className="min-h-screen bg-navy-50">
      <TopBar />
      <ToastContainer toasts={toasts} onRemove={removeToast} />

      {/* Document preview modal */}
      {previewModal && (
        <DocumentPreviewModal
          isOpen={true}
          url={previewModal.url}
          label={previewModal.label}
          onClose={() => setPreviewModal(null)}
        />
      )}

      {/* Edit user role modal */}
      {editUserModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-semibold text-navy-900">Modifier le rôle</h3>
              <button onClick={() => setEditUserModal(null)} className="p-1 rounded-lg hover:bg-navy-100"><X size={18} /></button>
            </div>
            <p className="text-sm text-navy-600 mb-4">{editUserModal.full_name} — {editUserModal.email}</p>
            <div className="mb-4">
              <label className="block text-xs font-medium text-navy-700 mb-1">Rôle</label>
              <select value={editUserRole} onChange={e => setEditUserRole(e.target.value as FederationRole)} className="w-full border border-navy-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary-400">
                {ROLE_OPTIONS.map(r => <option key={r.value} value={r.value}>{r.label}</option>)}
              </select>
            </div>
            <div className="flex items-center gap-3 mb-6">
              <PermToggle value={editUserActive} onChange={setEditUserActive} />
              <span className="text-sm text-navy-700">{editUserActive ? 'Compte actif' : 'Compte désactivé'}</span>
            </div>
            <div className="flex gap-3 justify-end">
              <button onClick={() => setEditUserModal(null)} className="px-4 py-2 text-sm rounded-lg border border-navy-200 text-navy-700 hover:bg-navy-50">Annuler</button>
              <button onClick={handleUserRoleSave} disabled={editUserSaving} className="px-4 py-2 text-sm rounded-lg bg-primary-600 text-white hover:bg-primary-700 disabled:opacity-50 flex items-center gap-2">
                {editUserSaving && <Loader2 size={14} className="animate-spin" />} Enregistrer
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete competition modal */}
      {compDeleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md p-6">
            <div className="flex items-center gap-3 mb-4">
              <div className="w-10 h-10 rounded-full bg-red-100 flex items-center justify-center"><Trash2 className="w-5 h-5 text-red-600" /></div>
              <div>
                <h3 className="text-base font-semibold text-navy-900">Supprimer la compétition</h3>
                <p className="text-sm text-navy-500">Cette action est irréversible.</p>
              </div>
            </div>
            <p className="text-sm text-navy-700 mb-6">Voulez-vous vraiment supprimer <span className="font-semibold">«&nbsp;{compDeleteTarget.name}&nbsp;»</span> ?</p>
            <div className="flex gap-3 justify-end">
              <button onClick={() => setCompDeleteTarget(null)} className="px-4 py-2 text-sm rounded-lg border border-navy-200 text-navy-700 hover:bg-navy-50">Annuler</button>
              <button onClick={handleCompDelete} disabled={compDeleting} className="px-4 py-2 text-sm rounded-lg bg-red-600 text-white hover:bg-red-700 disabled:opacity-50 flex items-center gap-2">
                {compDeleting && <Loader2 size={14} className="animate-spin" />} Supprimer
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
        {/* Header */}
        <div className="mb-6">
          <h1 className="text-2xl font-bold text-navy-900">Panneau Staff</h1>
          <p className="text-sm text-navy-500 mt-1">Gestion centralisée — Inscriptions, Compétitions, Rôles, Athlètes, Formations & Notifications</p>
        </div>

        {/* Tabs */}
        <div className="bg-white rounded-2xl shadow-sm border border-navy-100 overflow-hidden">
          <div className="flex overflow-x-auto border-b border-navy-100 scrollbar-hide">
            {TABS.map(tab => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.key;
              return (
                <button
                  key={tab.key}
                  onClick={() => setActiveTab(tab.key)}
                  className={`flex items-center gap-2 px-5 py-4 text-sm font-medium whitespace-nowrap transition-colors relative flex-shrink-0 ${isActive ? 'text-primary-700 border-b-2 border-primary-600 bg-primary-50/50' : 'text-navy-500 hover:text-navy-800 hover:bg-navy-50'}`}
                >
                  <Icon size={16} />
                  {tab.label}
                  {tab.badge ? (
                    <span className="ml-1 min-w-[18px] h-[18px] flex items-center justify-center rounded-full bg-red-500 text-white text-[10px] font-bold px-1">
                      {tab.badge > 99 ? '99+' : tab.badge}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>

          <div className="p-6">

            {/* ── INSCRIPTIONS TAB ─────────────────────────────────────────── */}
            {activeTab === 'inscriptions' && (
              <div>
                {/* Filters */}
                <div className="flex flex-wrap gap-3 mb-5">
                  <div className="relative flex-1 min-w-[200px]">
                    <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
                    <input value={regSearch} onChange={e => setRegSearch(e.target.value)} placeholder="Rechercher athlète, compétition..." className="w-full pl-9 pr-3 py-2 text-sm border border-navy-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-400" />
                  </div>
                  <select value={regStatusFilter} onChange={e => setRegStatusFilter(e.target.value as any)} className="border border-navy-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary-400">
                    <option value="all">Tous statuts</option>
                    <option value="pending">En attente</option>
                    <option value="approved">Approuvés</option>
                    <option value="rejected">Rejetés</option>
                  </select>
                  <select value={regDisciplineFilter} onChange={e => setRegDisciplineFilter(e.target.value)} className="border border-navy-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary-400">
                    <option value="all">Toutes disciplines</option>
                    <option value="Kyorugi">Kyorugi</option>
                    <option value="Poomsae">Poomsae</option>
                    <option value="Casse">Casse</option>
                  </select>
                  <select value={regCompFilter} onChange={e => setRegCompFilter(e.target.value)} className="border border-navy-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary-400">
                    <option value="all">Toutes compétitions</option>
                    {regCompetitions.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                  <button onClick={fetchRegistrations} className="p-2 rounded-lg border border-navy-200 text-navy-600 hover:bg-navy-50">
                    <RefreshCw size={15} className={regLoading ? 'animate-spin' : ''} />
                  </button>
                </div>

                {/* Stats */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-5">
                  {[
                    { label: 'Total', value: regEntries.length, color: 'text-navy-700', bg: 'bg-navy-50' },
                    { label: 'En attente', value: regEntries.filter(e => e.admin_approval_status === 'pending').length, color: 'text-amber-700', bg: 'bg-amber-50' },
                    { label: 'Approuvés', value: regEntries.filter(e => e.admin_approval_status === 'approved').length, color: 'text-emerald-700', bg: 'bg-emerald-50' },
                    { label: 'Rejetés', value: regEntries.filter(e => e.admin_approval_status === 'rejected').length, color: 'text-red-700', bg: 'bg-red-50' },
                  ].map(s => (
                    <div key={s.label} className={`${s.bg} rounded-xl p-3 text-center`}>
                      <div className={`text-2xl font-bold ${s.color}`}>{s.value}</div>
                      <div className="text-xs text-navy-500 mt-0.5">{s.label}</div>
                    </div>
                  ))}
                </div>

                {/* List */}
                {regLoading ? (
                  <div className="flex items-center justify-center py-12"><Loader2 className="w-6 h-6 animate-spin text-primary-600" /></div>
                ) : filteredRegEntries.length === 0 ? (
                  <div className="text-center py-12 text-navy-400">
                    <FileText size={40} className="mx-auto mb-3 opacity-30" />
                    <p className="text-sm">Aucune inscription trouvée</p>
                  </div>
                ) : (
                  <div className="space-y-2">
                    {filteredRegEntries.map(entry => {
                      const isExpanded = regExpandedId === entry.id;
                      const statusCfg = { pending: { label: 'En attente', color: 'text-amber-700', bg: 'bg-amber-50 border-amber-200' }, approved: { label: 'Approuvé', color: 'text-emerald-700', bg: 'bg-emerald-50 border-emerald-200' }, rejected: { label: 'Rejeté', color: 'text-red-700', bg: 'bg-red-50 border-red-200' } }[entry.admin_approval_status as ApprovalStatus] ?? { label: entry.admin_approval_status, color: 'text-navy-600', bg: 'bg-navy-50 border-navy-200' };
                      return (
                        <div key={entry.id} className="border border-navy-100 rounded-xl overflow-hidden">
                          <div className="flex items-center gap-3 p-3 hover:bg-navy-50 cursor-pointer" onClick={() => setRegExpandedId(isExpanded ? null : entry.id)}>
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="font-medium text-sm text-navy-900">{entry.athlete_name}</span>
                                {entry.athlete_club && <span className="text-xs text-navy-400">{entry.athlete_club}</span>}
                                <span className={`text-xs px-2 py-0.5 rounded-full border font-medium ${statusCfg.bg} ${statusCfg.color}`}>{statusCfg.label}</span>
                                {entry.discipline && <span className="text-xs px-2 py-0.5 rounded-full bg-navy-100 text-navy-600">{entry.discipline}</span>}
                              </div>
                              <div className="text-xs text-navy-400 mt-0.5">{entry.competition_name} {entry.competition_date ? `· ${formatDate(entry.competition_date)}` : ''}</div>
                            </div>
                            <div className="flex items-center gap-2">
                              <span className="text-xs text-navy-400 hidden sm:block">{timeAgo(entry.submitted_at)}</span>
                              {isExpanded ? <ChevronUp size={16} className="text-navy-400" /> : <ChevronDown size={16} className="text-navy-400" />}
                            </div>
                          </div>
                          {isExpanded && (
                            <div className="border-t border-navy-100 p-4 bg-navy-50/50">
                              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 mb-4 text-xs">
                                {[
                                  { label: 'Catégorie', value: entry.category_name ?? entry.category },
                                  { label: 'Ceinture', value: entry.belt_category },
                                  { label: 'Poids', value: entry.weight_category },
                                  { label: 'Licence', value: entry.athlete_license },
                                  { label: 'Soumis le', value: formatDate(entry.submitted_at?.split('T')[0]) },
                                ].filter(f => f.value).map(f => (
                                  <div key={f.label}>
                                    <span className="text-navy-400">{f.label}: </span>
                                    <span className="text-navy-700 font-medium">{f.value}</span>
                                  </div>
                                ))}
                              </div>
                              {/* Documents */}
                              <div className="flex flex-wrap gap-2 mb-4">
                                {[
                                  { url: entry.licence_url, label: 'Licence', status: entry.licence_status },
                                  { url: entry.medical_cert_url, label: 'Certificat médical', status: entry.medical_cert_status },
                                  { url: entry.payment_proof_url, label: 'Preuve de paiement', status: entry.payment_proof_status },
                                ].filter(d => d.url).map(d => (
                                  <button key={d.label} onClick={() => setPreviewModal({ url: d.url!, label: d.label })} className="flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-lg bg-white border border-navy-200 text-navy-700 hover:bg-navy-50">
                                    <Eye size={12} /> {d.label}
                                    {d.status && <span className={`ml-1 px-1.5 py-0.5 rounded-full text-[10px] font-medium ${d.status === 'approved' ? 'bg-emerald-100 text-emerald-700' : d.status === 'rejected' ? 'bg-red-100 text-red-700' : 'bg-amber-100 text-amber-700'}`}>{d.status === 'approved' ? '✓' : d.status === 'rejected' ? '✗' : '…'}</span>}
                                  </button>
                                ))}
                              </div>
                              {/* Notes */}
                              <div className="mb-3">
                                <label className="block text-xs font-medium text-navy-600 mb-1">Notes admin</label>
                                <textarea value={regAdminNotes[entry.id] ?? entry.admin_notes ?? ''} onChange={e => setRegAdminNotes(prev => ({ ...prev, [entry.id]: e.target.value }))} rows={2} className="w-full text-xs border border-navy-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-primary-400 resize-none" placeholder="Notes internes..." />
                              </div>
                              {entry.admin_approval_status === 'pending' && (
                                <div className="mb-3">
                                  <label className="block text-xs font-medium text-navy-600 mb-1">Motif de rejet (si applicable)</label>
                                  <input value={regRejectionReasons[entry.id] ?? ''} onChange={e => setRegRejectionReasons(prev => ({ ...prev, [entry.id]: e.target.value }))} className="w-full text-xs border border-navy-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-primary-400" placeholder="Motif de rejet..." />
                                </div>
                              )}
                              {entry.admin_approval_status === 'pending' && (
                                <div className="flex gap-2">
                                  <button onClick={() => handleRegAction(entry, 'approved')} disabled={regSubmitting === entry.id} className="flex items-center gap-1.5 px-4 py-2 text-xs rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50">
                                    {regSubmitting === entry.id ? <Loader2 size={12} className="animate-spin" /> : <CheckCircle2 size={12} />} Approuver
                                  </button>
                                  <button onClick={() => handleRegAction(entry, 'rejected')} disabled={regSubmitting === entry.id} className="flex items-center gap-1.5 px-4 py-2 text-xs rounded-lg bg-red-600 text-white hover:bg-red-700 disabled:opacity-50">
                                    {regSubmitting === entry.id ? <Loader2 size={12} className="animate-spin" /> : <XCircle size={12} />} Rejeter
                                  </button>
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* ── COMPETITIONS TAB ──────────────────────────────────────────── */}
            {activeTab === 'competitions' && (
              <div>
                <div className="flex flex-wrap gap-3 mb-5">
                  <div className="relative flex-1 min-w-[200px]">
                    <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
                    <input value={compSearch} onChange={e => setCompSearch(e.target.value)} placeholder="Rechercher compétition..." className="w-full pl-9 pr-3 py-2 text-sm border border-navy-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-400" />
                  </div>
                  <select value={compTypeFilter} onChange={e => setCompTypeFilter(e.target.value as any)} className="border border-navy-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary-400">
                    <option value="all">Tous types</option>
                    {COMP_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
                  </select>
                  <select value={compStatusFilter} onChange={e => setCompStatusFilter(e.target.value as any)} className="border border-navy-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary-400">
                    <option value="all">Tous statuts</option>
                    {COMP_STATUSES.map(s => <option key={s} value={s}>{s}</option>)}
                  </select>
                  <button onClick={fetchCompetitions} className="p-2 rounded-lg border border-navy-200 text-navy-600 hover:bg-navy-50">
                    <RefreshCw size={15} className={compLoading ? 'animate-spin' : ''} />
                  </button>
                  <button onClick={() => { setCompFormVisible(true); setCompEditId(null); setCompForm(EMPTY_COMP_FORM); }} className="flex items-center gap-2 px-4 py-2 text-sm rounded-lg bg-primary-600 text-white hover:bg-primary-700">
                    <Plus size={15} /> Nouvelle compétition
                  </button>
                </div>

                {/* Form */}
                {compFormVisible && (
                  <div className="bg-navy-50 border border-navy-200 rounded-xl p-5 mb-5">
                    <div className="flex items-center justify-between mb-4">
                      <h3 className="font-semibold text-navy-900 text-sm">{compEditId ? 'Modifier la compétition' : 'Nouvelle compétition'}</h3>
                      <button onClick={() => setCompFormVisible(false)} className="p-1 rounded-lg hover:bg-navy-200"><X size={16} /></button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                      {[
                        { label: 'Nom *', field: 'name', type: 'text', placeholder: 'Nom de la compétition' },
                        { label: 'Lieu', field: 'location', type: 'text', placeholder: 'Salle / Complexe' },
                        { label: 'Ville', field: 'city', type: 'text', placeholder: 'Ville' },
                        { label: 'Organisateur', field: 'organizer', type: 'text', placeholder: 'Nom organisateur' },
                        { label: 'Date début *', field: 'date_start', type: 'date', placeholder: '' },
                        { label: 'Date fin', field: 'date_end', type: 'date', placeholder: '' },
                        { label: 'Clôture inscriptions', field: 'registration_deadline', type: 'date', placeholder: '' },
                        { label: 'Capacité', field: 'capacity', type: 'number', placeholder: '100' },
                        { label: 'Frais (FCFA)', field: 'entry_fee', type: 'number', placeholder: '0' },
                      ].map(f => (
                        <div key={f.field}>
                          <label className="block text-xs font-medium text-navy-700 mb-1">{f.label}</label>
                          <input type={f.type} value={(compForm as any)[f.field]} onChange={e => setCompForm(prev => ({ ...prev, [f.field]: f.type === 'number' ? Number(e.target.value) : e.target.value }))} placeholder={f.placeholder} className="w-full border border-navy-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary-400" />
                        </div>
                      ))}
                      {[
                        { label: 'Type', field: 'comp_type', options: COMP_TYPES },
                        { label: 'Statut', field: 'status', options: COMP_STATUSES },
                        { label: 'Niveau', field: 'level', options: LEVELS },
                        { label: 'Niveau organisateur', field: 'organizer_level', options: ORGANIZER_LEVELS },
                      ].map(f => (
                        <div key={f.field}>
                          <label className="block text-xs font-medium text-navy-700 mb-1">{f.label}</label>
                          <select value={(compForm as any)[f.field]} onChange={e => setCompForm(prev => ({ ...prev, [f.field]: e.target.value }))} className="w-full border border-navy-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary-400">
                            {f.options.map(o => <option key={o} value={o}>{o}</option>)}
                          </select>
                        </div>
                      ))}
                    </div>
                    <div className="flex gap-3 mt-4 justify-end">
                      <button onClick={() => setCompFormVisible(false)} className="px-4 py-2 text-sm rounded-lg border border-navy-200 text-navy-700 hover:bg-navy-100">Annuler</button>
                      <button onClick={handleCompSave} disabled={compSaving} className="flex items-center gap-2 px-4 py-2 text-sm rounded-lg bg-primary-600 text-white hover:bg-primary-700 disabled:opacity-50">
                        {compSaving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />} Enregistrer
                      </button>
                    </div>
                  </div>
                )}

                {/* List */}
                {compLoading ? (
                  <div className="flex items-center justify-center py-12"><Loader2 className="w-6 h-6 animate-spin text-primary-600" /></div>
                ) : filteredCompetitions.length === 0 ? (
                  <div className="text-center py-12 text-navy-400">
                    <Trophy size={40} className="mx-auto mb-3 opacity-30" />
                    <p className="text-sm">Aucune compétition trouvée</p>
                  </div>
                ) : (
                  <div className="space-y-2">
                    {filteredCompetitions.map(comp => {
                      const typeCfg = COMP_TYPE_CONFIG[comp.comp_type] ?? COMP_TYPE_CONFIG['Kyorugi'];
                      const TypeIcon = typeCfg.icon;
                      const statusCfg = COMP_STATUS_CONFIG[comp.status] ?? COMP_STATUS_CONFIG['à venir'];
                      return (
                        <div key={comp.id} className="flex items-center gap-3 p-3 border border-navy-100 rounded-xl hover:bg-navy-50">
                          <div className={`w-9 h-9 rounded-lg flex items-center justify-center flex-shrink-0 ${typeCfg.bg} ${typeCfg.border} border`}>
                            <TypeIcon size={16} className={typeCfg.color} />
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-medium text-sm text-navy-900 truncate">{comp.name}</span>
                              <span className={`text-xs px-2 py-0.5 rounded-full border font-medium ${statusCfg.color}`}>{statusCfg.label}</span>
                              {comp.published && <span className="text-xs px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 border border-emerald-200">Publié</span>}
                            </div>
                            <div className="text-xs text-navy-400 mt-0.5 flex items-center gap-3">
                              {comp.city && <span className="flex items-center gap-1"><MapPin size={10} />{comp.city}</span>}
                              {comp.date_start && <span className="flex items-center gap-1"><Calendar size={10} />{formatDate(comp.date_start)}</span>}
                              {comp.organizer && <span>{comp.organizer}</span>}
                            </div>
                          </div>
                          <div className="flex items-center gap-1 flex-shrink-0">
                            <button onClick={() => { setCompEditId(comp.id); setCompForm({ name: comp.name, comp_type: comp.comp_type, status: comp.status, date_start: comp.date_start, date_end: comp.date_end, location: comp.location, city: comp.city, capacity: comp.capacity, athlete_limit: comp.athlete_limit ?? '', registration_deadline: comp.registration_deadline, organizer: comp.organizer, organizer_level: comp.organizer_level, level: comp.level, entry_fee: comp.entry_fee }); setCompFormVisible(true); }} className="p-1.5 rounded-lg text-navy-500 hover:bg-navy-100 hover:text-navy-700">
                              <Edit2 size={14} />
                            </button>
                            <button onClick={() => setCompDeleteTarget(comp)} className="p-1.5 rounded-lg text-navy-500 hover:bg-red-50 hover:text-red-600">
                              <Trash2 size={14} />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* ── ROLES & PERMISSIONS TAB ───────────────────────────────────── */}
            {activeTab === 'roles' && (
              <div>
                <div className="flex gap-2 mb-5">
                  <button onClick={() => setRolesActiveTab('permissions')} className={`px-4 py-2 text-sm rounded-lg font-medium transition-colors ${rolesActiveTab === 'permissions' ? 'bg-primary-600 text-white' : 'bg-navy-100 text-navy-700 hover:bg-navy-200'}`}>
                    Matrice des permissions
                  </button>
                  <button onClick={() => setRolesActiveTab('users')} className={`px-4 py-2 text-sm rounded-lg font-medium transition-colors ${rolesActiveTab === 'users' ? 'bg-primary-600 text-white' : 'bg-navy-100 text-navy-700 hover:bg-navy-200'}`}>
                    Utilisateurs & Rôles
                  </button>
                  <button onClick={fetchRoles} className="ml-auto p-2 rounded-lg border border-navy-200 text-navy-600 hover:bg-navy-50">
                    <RefreshCw size={15} className={rolesLoading ? 'animate-spin' : ''} />
                  </button>
                </div>

                {rolesLoading ? (
                  <div className="flex items-center justify-center py-12"><Loader2 className="w-6 h-6 animate-spin text-primary-600" /></div>
                ) : rolesActiveTab === 'permissions' ? (
                  <div>
                    {editingPerm ? (
                      <div className="bg-navy-50 border border-navy-200 rounded-xl p-5 mb-5">
                        <div className="flex items-center justify-between mb-4">
                          <h3 className="font-semibold text-navy-900 text-sm">Modifier permissions — {ROLE_OPTIONS.find(r => r.value === editingPerm.role)?.label}</h3>
                          <button onClick={() => setEditingPerm(null)} className="p-1 rounded-lg hover:bg-navy-200"><X size={16} /></button>
                        </div>
                        {PERM_CATEGORIES.map(cat => (
                          <div key={cat} className="mb-4">
                            <h4 className="text-xs font-semibold text-navy-500 uppercase tracking-wide mb-2">{cat}</h4>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                              {PERMISSION_LABELS.filter(p => p.category === cat).map(p => (
                                <div key={p.key} className="flex items-center justify-between bg-white rounded-lg px-3 py-2 border border-navy-100">
                                  <span className="text-sm text-navy-700">{p.label}</span>
                                  <PermToggle value={(editingPerm as any)[p.key]} onChange={v => setEditingPerm(prev => prev ? { ...prev, [p.key]: v } : null)} />
                                </div>
                              ))}
                            </div>
                          </div>
                        ))}
                        <div className="flex gap-3 justify-end mt-2">
                          <button onClick={() => setEditingPerm(null)} className="px-4 py-2 text-sm rounded-lg border border-navy-200 text-navy-700 hover:bg-navy-100">Annuler</button>
                          <button onClick={handlePermSave} disabled={permSaving} className="flex items-center gap-2 px-4 py-2 text-sm rounded-lg bg-primary-600 text-white hover:bg-primary-700 disabled:opacity-50">
                            {permSaving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />} Enregistrer
                          </button>
                        </div>
                      </div>
                    ) : null}
                    <div className="space-y-2">
                      {rolePermissions.map(perm => {
                        const roleCfg = ROLE_OPTIONS.find(r => r.value === perm.role);
                        const activePerms = PERMISSION_LABELS.filter(p => (perm as any)[p.key]).length;
                        return (
                          <div key={perm.id} className="flex items-center gap-3 p-3 border border-navy-100 rounded-xl hover:bg-navy-50">
                            <div className="flex-1">
                              <div className="flex items-center gap-2 mb-1">
                                <span className={`text-xs px-2 py-0.5 rounded-full border font-medium ${roleCfg?.color ?? 'bg-navy-100 text-navy-700 border-navy-200'}`}>{roleCfg?.label ?? perm.role}</span>
                                <span className="text-xs text-navy-400">{activePerms}/{PERMISSION_LABELS.length} permissions actives</span>
                              </div>
                              <div className="flex flex-wrap gap-1">
                                {PERMISSION_LABELS.filter(p => (perm as any)[p.key]).slice(0, 4).map(p => (
                                  <span key={p.key} className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-700">{p.label}</span>
                                ))}
                                {activePerms > 4 && <span className="text-[10px] px-1.5 py-0.5 rounded bg-navy-100 text-navy-500">+{activePerms - 4}</span>}
                              </div>
                            </div>
                            <button onClick={() => setEditingPerm({ ...perm })} className="p-1.5 rounded-lg text-navy-500 hover:bg-navy-100 hover:text-navy-700">
                              <Edit2 size={14} />
                            </button>
                          </div>
                        );
                      })}
                      {rolePermissions.length === 0 && (
                        <div className="text-center py-12 text-navy-400">
                          <Shield size={40} className="mx-auto mb-3 opacity-30" />
                          <p className="text-sm">Aucune permission configurée</p>
                        </div>
                      )}
                    </div>
                  </div>
                ) : (
                  <div>
                    <div className="flex flex-wrap gap-3 mb-4">
                      <div className="relative flex-1 min-w-[200px]">
                        <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
                        <input value={rolesSearch} onChange={e => setRolesSearch(e.target.value)} placeholder="Rechercher utilisateur..." className="w-full pl-9 pr-3 py-2 text-sm border border-navy-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-400" />
                      </div>
                      <select value={rolesRoleFilter} onChange={e => setRolesRoleFilter(e.target.value as any)} className="border border-navy-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary-400">
                        <option value="all">Tous rôles</option>
                        {ROLE_OPTIONS.map(r => <option key={r.value} value={r.value}>{r.label}</option>)}
                      </select>
                    </div>
                    <div className="space-y-2">
                      {filteredRoleUsers.map(u => {
                        const roleCfg = ROLE_OPTIONS.find(r => r.value === u.role);
                        return (
                          <div key={u.id} className="flex items-center gap-3 p-3 border border-navy-100 rounded-xl hover:bg-navy-50">
                            <div className="w-8 h-8 rounded-full bg-navy-100 flex items-center justify-center flex-shrink-0">
                              <User size={14} className="text-navy-500" />
                            </div>
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="font-medium text-sm text-navy-900">{u.full_name}</span>
                                <span className={`text-xs px-2 py-0.5 rounded-full border font-medium ${roleCfg?.color ?? 'bg-navy-100 text-navy-700 border-navy-200'}`}>{roleCfg?.label ?? u.role}</span>
                                <span className={`text-xs px-2 py-0.5 rounded-full ${u.is_active ? 'bg-emerald-100 text-emerald-700' : 'bg-red-100 text-red-700'}`}>{u.is_active ? 'Actif' : 'Inactif'}</span>
                              </div>
                              <div className="text-xs text-navy-400 mt-0.5">{u.email}</div>
                            </div>
                            <button onClick={() => { setEditUserModal(u); setEditUserRole(u.role); setEditUserActive(u.is_active); }} className="p-1.5 rounded-lg text-navy-500 hover:bg-navy-100 hover:text-navy-700">
                              <Edit2 size={14} />
                            </button>
                          </div>
                        );
                      })}
                      {filteredRoleUsers.length === 0 && (
                        <div className="text-center py-12 text-navy-400">
                          <Users size={40} className="mx-auto mb-3 opacity-30" />
                          <p className="text-sm">Aucun utilisateur trouvé</p>
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* ── ATHLETES TAB ──────────────────────────────────────────────── */}
            {activeTab === 'athletes' && (
              <div>
                <div className="flex gap-2 mb-5">
                  <button onClick={() => setAthleteSubTab('csv_import')} className={`px-4 py-2 text-sm rounded-lg font-medium transition-colors ${athleteSubTab === 'csv_import' ? 'bg-primary-600 text-white' : 'bg-navy-100 text-navy-700 hover:bg-navy-200'}`}>
                    Import CSV
                  </button>
                  <button onClick={() => setAthleteSubTab('bulk_approval')} className={`px-4 py-2 text-sm rounded-lg font-medium transition-colors ${athleteSubTab === 'bulk_approval' ? 'bg-primary-600 text-white' : 'bg-navy-100 text-navy-700 hover:bg-navy-200'}`}>
                    Approbation en masse
                  </button>
                </div>

                {athleteSubTab === 'csv_import' && (
                  <div>
                    {importStatus === 'idle' && (
                      <div className="border-2 border-dashed border-navy-200 rounded-xl p-10 text-center">
                        <Upload size={40} className="mx-auto mb-3 text-navy-300" />
                        <p className="text-sm font-medium text-navy-700 mb-1">Importer un fichier CSV</p>
                        <p className="text-xs text-navy-400 mb-4">Colonnes requises : name, license_no, club, belt, category, gender</p>
                        <button onClick={() => fileInputRef.current?.click()} className="px-4 py-2 text-sm rounded-lg bg-primary-600 text-white hover:bg-primary-700">
                          Choisir un fichier
                        </button>
                        <input ref={fileInputRef} type="file" accept=".csv" className="hidden" onChange={handleFileChange} />
                      </div>
                    )}
                    {importStatus === 'parsing' && (
                      <div className="flex items-center justify-center py-12"><Loader2 className="w-6 h-6 animate-spin text-primary-600" /><span className="ml-3 text-sm text-navy-600">Analyse en cours...</span></div>
                    )}
                    {(importStatus === 'dry_run' || importStatus === 'importing' || importStatus === 'done') && importSummary && (
                      <div>
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-5">
                          {[
                            { label: 'Total', value: importSummary.total, color: 'text-navy-700', bg: 'bg-navy-50' },
                            { label: 'Valides', value: importSummary.ok, color: 'text-emerald-700', bg: 'bg-emerald-50' },
                            { label: 'Conflits', value: importSummary.conflicts, color: 'text-amber-700', bg: 'bg-amber-50' },
                            { label: 'Erreurs', value: importSummary.errors, color: 'text-red-700', bg: 'bg-red-50' },
                          ].map(s => (
                            <div key={s.label} className={`${s.bg} rounded-xl p-3 text-center`}>
                              <div className={`text-2xl font-bold ${s.color}`}>{s.value}</div>
                              <div className="text-xs text-navy-500 mt-0.5">{s.label}</div>
                            </div>
                          ))}
                        </div>
                        <div className="flex gap-3 mb-4">
                          {importStatus !== 'done' && (
                            <button onClick={handleImport} disabled={importStatus === 'importing'} className="flex items-center gap-2 px-4 py-2 text-sm rounded-lg bg-primary-600 text-white hover:bg-primary-700 disabled:opacity-50">
                              {importStatus === 'importing' ? <Loader2 size={14} className="animate-spin" /> : <ArrowRight size={14} />} Importer les valides
                            </button>
                          )}
                          <button onClick={() => { setImportStatus('idle'); setCsvRows([]); setImportSummary(null); if (fileInputRef.current) fileInputRef.current.value = ''; }} className="flex items-center gap-2 px-4 py-2 text-sm rounded-lg border border-navy-200 text-navy-700 hover:bg-navy-50">
                            <RotateCcw size={14} /> Réinitialiser
                          </button>
                        </div>
                        <div className="space-y-1 max-h-80 overflow-y-auto">
                          {csvRows.map(row => (
                            <div key={row.rowIndex} className={`flex items-center gap-3 p-2.5 rounded-lg text-xs ${row.status === 'ok' ? 'bg-emerald-50' : row.status === 'error' ? 'bg-red-50' : 'bg-amber-50'}`}>
                              <input type="checkbox" checked={row.selected} onChange={e => setCsvRows(prev => prev.map(r => r.rowIndex === row.rowIndex ? { ...r, selected: e.target.checked } : r))} className="rounded" />
                              <span className="font-medium text-navy-800 w-32 truncate">{row.name}</span>
                              <span className="text-navy-500 w-24 truncate">{row.license_no}</span>
                              <span className="text-navy-500 w-20 truncate">{row.club}</span>
                              <span className={`px-1.5 py-0.5 rounded font-medium ${row.status === 'ok' ? 'bg-emerald-100 text-emerald-700' : row.status === 'error' ? 'bg-red-100 text-red-700' : 'bg-amber-100 text-amber-700'}`}>
                                {row.status === 'ok' ? 'Valide' : row.status === 'error' ? 'Erreur' : 'Conflit'}
                              </span>
                              {row.conflicts.length > 0 && <span className="text-red-600 truncate flex-1">{row.conflicts[0]}</span>}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {athleteSubTab === 'bulk_approval' && (
                  <div>
                    <div className="flex items-center gap-3 mb-4">
                      <div className="relative flex-1">
                        <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
                        <input value={athleteSearch} onChange={e => setAthleteSearch(e.target.value)} placeholder="Rechercher athlète..." className="w-full pl-9 pr-3 py-2 text-sm border border-navy-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-400" />
                      </div>
                      <button onClick={fetchBulkAthletes} className="p-2 rounded-lg border border-navy-200 text-navy-600 hover:bg-navy-50">
                        <RefreshCw size={15} className={bulkLoading ? 'animate-spin' : ''} />
                      </button>
                    </div>
                    {bulkLoading ? (
                      <div className="flex items-center justify-center py-12"><Loader2 className="w-6 h-6 animate-spin text-primary-600" /></div>
                    ) : (
                      <div className="space-y-2">
                        {bulkAthletes.filter(a => !athleteSearch || a.name.toLowerCase().includes(athleteSearch.toLowerCase()) || a.license_no.toLowerCase().includes(athleteSearch.toLowerCase())).map((athlete: any) => (
                          <div key={athlete.id} className="flex items-center gap-3 p-3 border border-navy-100 rounded-xl hover:bg-navy-50">
                            <div className="w-8 h-8 rounded-full bg-navy-100 flex items-center justify-center flex-shrink-0">
                              <User size={14} className="text-navy-500" />
                            </div>
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="font-medium text-sm text-navy-900">{athlete.name}</span>
                                <span className="text-xs text-navy-400">{athlete.license_no}</span>
                                {athlete.club && <span className="text-xs text-navy-400">{athlete.club}</span>}
                              </div>
                              <div className="text-xs text-navy-400 mt-0.5">{athlete.belt}</div>
                            </div>
                            <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${athlete.approval_status === 'approved' ? 'bg-emerald-100 text-emerald-700' : athlete.approval_status === 'rejected' ? 'bg-red-100 text-red-700' : 'bg-amber-100 text-amber-700'}`}>
                              {athlete.approval_status === 'approved' ? 'Approuvé' : athlete.approval_status === 'rejected' ? 'Rejeté' : 'En attente'}
                            </span>
                            {athlete.approval_status === 'pending' && (
                              <div className="flex gap-1">
                                <button onClick={async () => { await supabase.from('athletes').update({ status: 'actif' }).eq('id', athlete.id); fetchBulkAthletes(); addToast({ type: 'success', message: 'Athlète approuvé' }); }} className="p-1.5 rounded-lg bg-emerald-100 text-emerald-700 hover:bg-emerald-200">
                                  <CheckCircle2 size={14} />
                                </button>
                                <button onClick={async () => { await supabase.from('athletes').update({ status: 'suspendu' }).eq('id', athlete.id); fetchBulkAthletes(); addToast({ type: 'error', message: 'Athlète rejeté' }); }} className="p-1.5 rounded-lg bg-red-100 text-red-700 hover:bg-red-200">
                                  <XCircle size={14} />
                                </button>
                              </div>
                            )}
                          </div>
                        ))}
                        {bulkAthletes.length === 0 && (
                          <div className="text-center py-12 text-navy-400">
                            <Users size={40} className="mx-auto mb-3 opacity-30" />
                            <p className="text-sm">Aucun athlète trouvé</p>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* ── FORMATIONS TAB ────────────────────────────────────────────── */}
            {activeTab === 'formations' && (
              <div>
                <div className="flex flex-wrap gap-3 mb-5">
                  <div className="relative flex-1 min-w-[200px]">
                    <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
                    <input value={formationSearch} onChange={e => setFormationSearch(e.target.value)} placeholder="Rechercher formation..." className="w-full pl-9 pr-3 py-2 text-sm border border-navy-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-400" />
                  </div>
                  <select value={formationStatusFilter} onChange={e => setFormationStatusFilter(e.target.value as any)} className="border border-navy-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary-400">
                    <option value="all">Tous statuts</option>
                    <option value="planifiée">Planifiée</option>
                    <option value="en cours">En cours</option>
                    <option value="terminée">Terminée</option>
                    <option value="annulée">Annulée</option>
                  </select>
                  <button onClick={fetchFormations} className="p-2 rounded-lg border border-navy-200 text-navy-600 hover:bg-navy-50">
                    <RefreshCw size={15} className={formationsLoading ? 'animate-spin' : ''} />
                  </button>
                </div>

                {formationsLoading ? (
                  <div className="flex items-center justify-center py-12"><Loader2 className="w-6 h-6 animate-spin text-primary-600" /></div>
                ) : filteredFormations.length === 0 ? (
                  <div className="text-center py-12 text-navy-400">
                    <BookOpen size={40} className="mx-auto mb-3 opacity-30" />
                    <p className="text-sm">Aucune formation trouvée</p>
                    <p className="text-xs mt-1">Les formations créées apparaîtront ici</p>
                  </div>
                ) : (
                  <div className="space-y-2">
                    {filteredFormations.map(f => {
                      const statusCfg = FORMATION_STATUS_CONFIG[f.status] ?? FORMATION_STATUS_CONFIG['planifiée'];
                      const isSelected = selectedFormation?.id === f.id;
                      return (
                        <div key={f.id} className="border border-navy-100 rounded-xl overflow-hidden">
                          <div className="flex items-center gap-3 p-3 hover:bg-navy-50 cursor-pointer" onClick={() => setSelectedFormation(isSelected ? null : f)}>
                            <div className={`w-9 h-9 rounded-lg flex items-center justify-center flex-shrink-0 ${TYPE_COLORS[f.type] ?? 'bg-navy-100 text-navy-600'}`}>
                              <GraduationCap size={16} />
                            </div>
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="font-medium text-sm text-navy-900">{f.title}</span>
                                <span className={`text-xs px-2 py-0.5 rounded-full border font-medium ${statusCfg.bg} ${statusCfg.color}`}>{statusCfg.label}</span>
                                <span className={`text-xs px-2 py-0.5 rounded-full ${TYPE_COLORS[f.type] ?? 'bg-navy-100 text-navy-600'}`}>{f.type}</span>
                              </div>
                              <div className="text-xs text-navy-400 mt-0.5 flex items-center gap-3">
                                {f.location && <span className="flex items-center gap-1"><MapPin size={10} />{f.location}</span>}
                                {f.startDate && <span className="flex items-center gap-1"><Calendar size={10} />{formatDate(f.startDate)}</span>}
                                {f.instructor && <span>{f.instructor}</span>}
                              </div>
                            </div>
                            <div className="flex items-center gap-2">
                              <span className="text-xs text-navy-400 hidden sm:flex items-center gap-1"><Users size={11} />{f.maxAttendees}</span>
                              {isSelected ? <ChevronUp size={16} className="text-navy-400" /> : <ChevronDown size={16} className="text-navy-400" />}
                            </div>
                          </div>
                          {isSelected && (
                            <div className="border-t border-navy-100 p-4 bg-navy-50/50">
                              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
                                {[
                                  { label: 'Discipline', value: f.discipline },
                                  { label: 'Niveau', value: f.level },
                                  { label: 'Ligue', value: f.ligue },
                                  { label: 'Organisateur', value: f.organizer },
                                  { label: 'Date fin', value: f.endDate ? formatDate(f.endDate) : null },
                                  { label: 'Max participants', value: String(f.maxAttendees) },
                                ].filter(d => d.value).map(d => (
                                  <div key={d.label}>
                                    <span className="text-navy-400">{d.label}: </span>
                                    <span className="text-navy-700 font-medium">{d.value}</span>
                                  </div>
                                ))}
                              </div>
                              {f.description && <p className="text-xs text-navy-600 mt-3 leading-relaxed">{f.description}</p>}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* ── NOTIFICATIONS TAB ─────────────────────────────────────────── */}
            {activeTab === 'notifications' && (
              <div>
                <div className="flex flex-wrap gap-3 mb-5">
                  <div className="relative flex-1 min-w-[200px]">
                    <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
                    <input value={notifSearch} onChange={e => setNotifSearch(e.target.value)} placeholder="Rechercher notification..." className="w-full pl-9 pr-3 py-2 text-sm border border-navy-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-400" />
                  </div>
                  <select value={notifCategory} onChange={e => setNotifCategory(e.target.value)} className="border border-navy-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary-400">
                    {Object.entries(NOTIF_CATEGORY_CONFIG).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
                  </select>
                  <select value={notifStatusFilter} onChange={e => setNotifStatusFilter(e.target.value as any)} className="border border-navy-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary-400">
                    <option value="all">Toutes</option>
                    <option value="unread">Non lues</option>
                    <option value="read">Lues</option>
                  </select>
                  <button onClick={fetchNotifications} className="p-2 rounded-lg border border-navy-200 text-navy-600 hover:bg-navy-50">
                    <RefreshCw size={15} className={notifLoading ? 'animate-spin' : ''} />
                  </button>
                  {notifications.some(n => !n.isRead) && (
                    <button onClick={markAllNotifRead} className="flex items-center gap-2 px-3 py-2 text-sm rounded-lg border border-navy-200 text-navy-700 hover:bg-navy-50">
                      <CheckCheck size={14} /> Tout marquer lu
                    </button>
                  )}
                </div>

                {/* Unread count */}
                {notifications.filter(n => !n.isRead).length > 0 && (
                  <div className="flex items-center gap-2 mb-4 px-3 py-2 bg-primary-50 border border-primary-200 rounded-lg">
                    <Bell size={14} className="text-primary-600" />
                    <span className="text-sm text-primary-700 font-medium">{notifications.filter(n => !n.isRead).length} notification(s) non lue(s)</span>
                  </div>
                )}

                {notifLoading ? (
                  <div className="flex items-center justify-center py-12"><Loader2 className="w-6 h-6 animate-spin text-primary-600" /></div>
                ) : filteredNotifications.length === 0 ? (
                  <div className="text-center py-12 text-navy-400">
                    <Bell size={40} className="mx-auto mb-3 opacity-30" />
                    <p className="text-sm">Aucune notification</p>
                  </div>
                ) : (
                  <div className="space-y-2">
                    {filteredNotifications.map(notif => {
                      const catCfg = NOTIF_CATEGORY_CONFIG[notif.type] ?? NOTIF_CATEGORY_CONFIG['all'];
                      const CatIcon = catCfg.icon;
                      const isSelected = selectedNotif?.id === notif.id;
                      return (
                        <div key={notif.id} className={`border rounded-xl overflow-hidden transition-colors ${notif.isRead ? 'border-navy-100' : 'border-primary-200 bg-primary-50/30'}`}>
                          <div className="flex items-start gap-3 p-3 cursor-pointer hover:bg-navy-50/50" onClick={() => { setSelectedNotif(isSelected ? null : notif); if (!notif.isRead) markNotifRead(notif.id); }}>
                            <div className={`w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0 ${catCfg.bg}`}>
                              <CatIcon size={14} className={catCfg.color} />
                            </div>
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className={`text-sm font-medium ${notif.isRead ? 'text-navy-700' : 'text-navy-900'}`}>{notif.title}</span>
                                <span className={`text-[10px] px-1.5 py-0.5 rounded-full border font-medium ${NOTIF_PRIORITY_BADGE[notif.priority]}`}>{NOTIF_PRIORITY_LABEL[notif.priority]}</span>
                                {!notif.isRead && <span className="w-2 h-2 rounded-full bg-primary-500 flex-shrink-0" />}
                              </div>
                              <p className="text-xs text-navy-500 mt-0.5 line-clamp-1">{notif.message}</p>
                              <span className="text-[10px] text-navy-400">{timeAgo(notif.createdAt)}</span>
                            </div>
                            {isSelected ? <ChevronUp size={14} className="text-navy-400 flex-shrink-0 mt-1" /> : <ChevronDown size={14} className="text-navy-400 flex-shrink-0 mt-1" />}
                          </div>
                          {isSelected && (
                            <div className="border-t border-navy-100 p-4 bg-navy-50/50">
                              <p className="text-sm text-navy-700 leading-relaxed">{notif.message}</p>
                              {notif.meta && <p className="text-xs text-navy-400 mt-2">{notif.meta}</p>}
                              {notif.actionUrl && (
                                <a href={notif.actionUrl} className="inline-flex items-center gap-1.5 mt-3 px-3 py-1.5 text-xs rounded-lg bg-primary-600 text-white hover:bg-primary-700">
                                  {notif.actionLabel ?? 'Voir'} <ExternalLink size={11} />
                                </a>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

          </div>
        </div>
      </div>
    </div>
  );
}
