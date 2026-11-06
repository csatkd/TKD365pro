'use client';
import React, { useState, useEffect, useCallback, useMemo } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { createClient as createSbClient } from '@supabase/supabase-js';
import { useAuth } from '@/contexts/AuthContext';
import { useStaffGuard } from '@/hooks/useStaffGuard';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import {
  Users, Search, RefreshCw, Plus, Edit3, X, UserCheck, UserX, Shield, Trophy, Trash2,
  Mail, Phone, Building2, Eye, EyeOff, Save, Crown, GraduationCap,
} from 'lucide-react';

// ─── Types ────────────────────────────────────────────────────────────────────

type CoachRole = 'coach' | 'club' | 'maitre' | 'arbitre';
type TabKey = 'coaches' | 'assignments';
type StatusFilter = 'all' | 'active' | 'inactive';

interface Coach {
  id: string;
  email: string;
  fullName: string;
  phone: string | null;
  role: string;
  isActive: boolean;
  clubId: string | null;
  city: string | null;
  createdAt: string;
}

interface CompetitionOption {
  id: string;
  name: string;
  compType: string | null;
  status: string | null;
}

interface ClubOption {
  id: string;
  name: string;
}

interface Assignment {
  id: string;
  coachId: string;
  competitionId: string;
  clubId: string | null;
  teamName: string;
  teamRole: string;
  isActive: boolean;
  notes: string | null;
  createdAt: string;
}

interface CoachFormState {
  id: string | null;
  fullName: string;
  email: string;
  phone: string;
  password: string;
  clubId: string;
  role: CoachRole;
}

interface AssignFormState {
  coachId: string;
  competitionId: string;
  clubId: string;
  teamName: string;
  teamRole: string;
  notes: string;
}

// ─── Constants ────────────────────────────────────────────────────────────────

const ROLE_LABELS: Record<CoachRole, string> = {
  coach: 'Coach',
  club: 'Gestionnaire Club',
  maitre: 'Maître',
  arbitre: 'Arbitre',
};

const TEAM_ROLES: { value: string; label: string }[] = [
  { value: 'coach_principal', label: 'Coach principal' },
  { value: 'coach_adjoint', label: 'Coach adjoint' },
  { value: 'entraineur', label: 'Entraîneur' },
  { value: 'preparateur_physique', label: 'Préparateur physique' },
  { value: 'responsable_technique', label: 'Responsable technique' },
];

const EMPTY_COACH_FORM: CoachFormState = {
  id: null, fullName: '', email: '', phone: '', password: '', clubId: '', role: 'coach',
};

const EMPTY_ASSIGN_FORM: AssignFormState = {
  coachId: '', competitionId: '', clubId: '', teamName: '', teamRole: 'coach_principal', notes: '',
};

const ALLOWED_STAFF_ROLES: ('federation' | 'ligue')[] = ['federation', 'ligue'];

// ─── Helpers ──────────────────────────────────────────────────────────────────

function teamRoleLabel(v: string): string {
  return TEAM_ROLES.find((r) => r.value === v)?.label ?? v;
}

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function FederationCoachManagementPage() {
  const { isAuthorized, isLoading: guardLoading } = useStaffGuard(ALLOWED_STAFF_ROLES);
  const { user, isSuperAdmin } = useAuth();
  const { toasts, removeToast, success, error: toastError } = useToast();
  const supabase = useMemo(() => createClient(), []);

  const [tab, setTab] = useState<TabKey>('coaches');
  const [loading, setLoading] = useState(true);
  const [coaches, setCoaches] = useState<Coach[]>([]);
  const [competitions, setCompetitions] = useState<CompetitionOption[]>([]);
  const [clubs, setClubs] = useState<ClubOption[]>([]);
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [competitionFilter, setCompetitionFilter] = useState('');

  const [coachForm, setCoachForm] = useState<CoachFormState | null>(null);
  const [assignForm, setAssignForm] = useState<AssignFormState | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [saving, setSaving] = useState(false);
  const [confirmDeactivate, setConfirmDeactivate] = useState<Coach | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [coachRes, compRes, clubRes, assignRes] = await Promise.all([
        supabase
          .from('user_profiles')
          .select('id, email, full_name, phone, role, is_active, club_id, city, created_at')
          .eq('role', 'coach')
          .order('full_name', { ascending: true }),
        supabase
          .from('competitions')
          .select('id, name, comp_type, status')
          .order('name', { ascending: true }),
        supabase.from('clubs').select('id, name').order('name', { ascending: true }),
        supabase
          .from('coach_team_assignments')
          .select('id, coach_id, competition_id, club_id, team_name, team_role, is_active, notes, created_at')
          .order('created_at', { ascending: false }),
      ]);

      if (coachRes.error) throw coachRes.error;
      if (compRes.error) throw compRes.error;
      if (clubRes.error) throw clubRes.error;
      if (assignRes.error) throw assignRes.error;

      setCoaches(
        (coachRes.data ?? []).map((r: any) => ({
          id: r.id,
          email: r.email,
          fullName: r.full_name ?? '',
          phone: r.phone ?? null,
          role: r.role,
          isActive: r.is_active ?? true,
          clubId: r.club_id ?? null,
          city: r.city ?? null,
          createdAt: r.created_at,
        }))
      );
      setCompetitions(
        (compRes.data ?? []).map((r: any) => ({
          id: r.id, name: r.name, compType: r.comp_type ?? null, status: r.status ?? null,
        }))
      );
      setClubs((clubRes.data ?? []).map((r: any) => ({ id: r.id, name: r.name })));
      setAssignments(
        (assignRes.data ?? []).map((r: any) => ({
          id: r.id,
          coachId: r.coach_id,
          competitionId: r.competition_id,
          clubId: r.club_id ?? null,
          teamName: r.team_name ?? '',
          teamRole: r.team_role ?? 'coach_principal',
          isActive: r.is_active ?? true,
          notes: r.notes ?? null,
          createdAt: r.created_at,
        }))
      );
    } catch (err: any) {
      toastError(err?.message || 'Erreur lors du chargement des données.');
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [supabase]);

  useEffect(() => {
    if (isAuthorized) loadData();
  }, [isAuthorized, loadData]);

  const coachById = useMemo(() => {
    const m = new Map<string, Coach>();
    coaches.forEach((c) => m.set(c.id, c));
    return m;
  }, [coaches]);

  const competitionById = useMemo(() => {
    const m = new Map<string, CompetitionOption>();
    competitions.forEach((c) => m.set(c.id, c));
    return m;
  }, [competitions]);

  const clubById = useMemo(() => {
    const m = new Map<string, ClubOption>();
    clubs.forEach((c) => m.set(c.id, c));
    return m;
  }, [clubs]);

  const assignmentCountByCoach = useMemo(() => {
    const m = new Map<string, number>();
    assignments.filter((a) => a.isActive).forEach((a) => m.set(a.coachId, (m.get(a.coachId) ?? 0) + 1));
    return m;
  }, [assignments]);

  const filteredCoaches = useMemo(() => {
    const q = search.trim().toLowerCase();
    return coaches.filter((c) => {
      if (statusFilter === 'active' && !c.isActive) return false;
      if (statusFilter === 'inactive' && c.isActive) return false;
      if (!q) return true;
      return c.fullName.toLowerCase().includes(q) || c.email.toLowerCase().includes(q);
    });
  }, [coaches, search, statusFilter]);

  const filteredAssignments = useMemo(() => {
    const q = search.trim().toLowerCase();
    return assignments.filter((a) => {
      if (competitionFilter && a.competitionId !== competitionFilter) return false;
      if (!q) return true;
      const coach = coachById.get(a.coachId);
      return (
        a.teamName.toLowerCase().includes(q) ||
        (coach?.fullName ?? '').toLowerCase().includes(q)
      );
    });
  }, [assignments, search, competitionFilter, coachById]);

  const logAudit = async (action: string, targetId: string, notes: string) => {
    const actionType =
      action === 'coach_created' ? 'create'
      : action === 'coach_assigned' ? 'assign'
      : action === 'coach_unassigned' ? 'delete'
      : 'update';
    try {
      await supabase.from('audit_logs').insert({
        user_id: user?.id ?? null,
        user_name: user?.user_metadata?.full_name ?? user?.email ?? '',
        user_role: isSuperAdmin ? 'super_admin' : 'federation',
        action_type: actionType,
        entity_type: 'user',
        entity_name: 'coach',
        entity_id: targetId,
        description: notes,
        status: 'success',
        details: { action },
      });
    } catch {
      // audit logging is best-effort
    }
  };

  // ── Coach CRUD ──────────────────────────────────────────────────────────────

  const openCreateCoach = () => {
    setShowPassword(false);
    setCoachForm({ ...EMPTY_COACH_FORM });
  };

  const openEditCoach = (c: Coach) => {
    setShowPassword(false);
    setCoachForm({
      id: c.id,
      fullName: c.fullName,
      email: c.email,
      phone: c.phone ?? '',
      password: '',
      clubId: c.clubId ?? '',
      role: (c.role as CoachRole) ?? 'coach',
    });
  };

  const handleSaveCoach = async () => {
    if (!coachForm) return;
    const fullName = coachForm.fullName.trim();
    const email = coachForm.email.trim().toLowerCase();
    if (!fullName) { toastError('Le nom complet est obligatoire.'); return; }

    setSaving(true);
    try {
      if (coachForm.id) {
        const { error } = await supabase
          .from('user_profiles')
          .update({
            full_name: fullName,
            phone: coachForm.phone.trim() || null,
            club_id: coachForm.clubId || null,
            role: coachForm.role,
          })
          .eq('id', coachForm.id);
        if (error) throw error;
        await logAudit('coach_updated', coachForm.id, `Coach modifié: ${fullName} (${coachForm.role})`);
        success('Coach mis à jour.');
      } else {
        if (!email || !/^\S+@\S+\.\S+$/.test(email)) { toastError('Adresse e-mail invalide.'); setSaving(false); return; }
        if (coachForm.password.length < 8) { toastError('Le mot de passe doit contenir au moins 8 caractères.'); setSaving(false); return; }

        // Isolated, non-persistent client so the admin session is not replaced.
        const isolated = createSbClient(
          process.env.NEXT_PUBLIC_SUPABASE_URL!,
          process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
          { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } }
        );
        const { data: signUpData, error: signUpErr } = await isolated.auth.signUp({
          email,
          password: coachForm.password,
          options: { data: { full_name: fullName, role: 'coach' } },
        });
        if (signUpErr) throw signUpErr;
        const newId = signUpData.user?.id;
        if (!newId) throw new Error("Création du compte impossible. Vérifiez que l'e-mail n'est pas déjà utilisé.");

        // Profile is created by the auth trigger; complete extra fields.
        let updated = false;
        for (let attempt = 0; attempt < 4 && !updated; attempt++) {
          const { data: upd, error: updErr } = await supabase
            .from('user_profiles')
            .update({
              full_name: fullName,
              phone: coachForm.phone.trim() || null,
              club_id: coachForm.clubId || null,
              role: coachForm.role,
              is_active: true,
            })
            .eq('id', newId)
            .select('id');
          if (updErr) throw updErr;
          if (upd && upd.length > 0) updated = true;
          else await new Promise((r) => setTimeout(r, 400));
        }
        await logAudit('coach_created', newId, `Coach créé: ${fullName} <${email}>`);
        success('Coach ajouté avec succès.');
      }
      setCoachForm(null);
      await loadData();
    } catch (err: any) {
      toastError(err?.message || "Erreur lors de l'enregistrement du coach.");
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (c: Coach) => {
    setSaving(true);
    try {
      const next = !c.isActive;
      const { error } = await supabase.from('user_profiles').update({ is_active: next }).eq('id', c.id);
      if (error) throw error;
      if (!next) {
        const { error: aErr } = await supabase
          .from('coach_team_assignments')
          .update({ is_active: false })
          .eq('coach_id', c.id);
        if (aErr) throw aErr;
      }
      await logAudit(next ? 'coach_activated' : 'coach_deactivated', c.id, `${next ? 'Activé' : 'Désactivé'}: ${c.fullName}`);
      success(next ? `${c.fullName} réactivé.` : `${c.fullName} désactivé.`);
      setConfirmDeactivate(null);
      await loadData();
    } catch (err: any) {
      toastError(err?.message || 'Erreur lors du changement de statut.');
    } finally {
      setSaving(false);
    }
  };

  // ── Assignment CRUD ─────────────────────────────────────────────────────────

  const openAssign = (coachId?: string) => {
    setAssignForm({ ...EMPTY_ASSIGN_FORM, coachId: coachId ?? '' });
  };

  const handleSaveAssignment = async () => {
    if (!assignForm) return;
    if (!assignForm.coachId) { toastError('Sélectionnez un coach.'); return; }
    if (!assignForm.competitionId) { toastError('Sélectionnez une compétition.'); return; }
    const coach = coachById.get(assignForm.coachId);
    if (coach && !coach.isActive) { toastError('Ce coach est désactivé et ne peut pas être affecté.'); return; }

    const teamName =
      assignForm.teamName.trim() ||
      clubById.get(assignForm.clubId)?.name ||
      'Équipe';

    setSaving(true);
    try {
      const { error } = await supabase.from('coach_team_assignments').insert({
        coach_id: assignForm.coachId,
        competition_id: assignForm.competitionId,
        club_id: assignForm.clubId || null,
        team_name: teamName,
        team_role: assignForm.teamRole,
        notes: assignForm.notes.trim() || null,
        assigned_by: user?.id ?? null,
        is_active: true,
      });
      if (error) {
        if (error.code === '23505') throw new Error('Ce coach est déjà affecté à cette équipe pour cette compétition.');
        throw error;
      }
      await logAudit('coach_assigned', assignForm.coachId, `Affecté à ${teamName} (${competitionById.get(assignForm.competitionId)?.name ?? ''})`);
      success('Affectation enregistrée.');
      setAssignForm(null);
      await loadData();
    } catch (err: any) {
      toastError(err?.message || "Erreur lors de l'affectation.");
    } finally {
      setSaving(false);
    }
  };

  const handleToggleAssignment = async (a: Assignment) => {
    try {
      const coach = coachById.get(a.coachId);
      if (!a.isActive && coach && !coach.isActive) {
        toastError("Réactivez d'abord le coach avant de réactiver son affectation.");
        return;
      }
      const { error } = await supabase
        .from('coach_team_assignments')
        .update({ is_active: !a.isActive })
        .eq('id', a.id);
      if (error) throw error;
      success(a.isActive ? 'Affectation suspendue.' : 'Affectation réactivée.');
      await loadData();
    } catch (err: any) {
      toastError(err?.message || 'Erreur lors de la mise à jour.');
    }
  };

  const handleDeleteAssignment = async (a: Assignment) => {
    try {
      const { error } = await supabase.from('coach_team_assignments').delete().eq('id', a.id);
      if (error) throw error;
      await logAudit('coach_unassigned', a.coachId, `Affectation retirée: ${a.teamName}`);
      success('Affectation supprimée.');
      await loadData();
    } catch (err: any) {
      toastError(err?.message || 'Erreur lors de la suppression.');
    }
  };

  // ── Render ──────────────────────────────────────────────────────────────────

  if (guardLoading || !isAuthorized) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <RefreshCw className="animate-spin text-gray-400" size={24} />
      </div>
    );
  }

  const activeCount = coaches.filter((c) => c.isActive).length;

  return (
    <div className="min-h-screen bg-gray-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />
      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
              <GraduationCap size={26} className="text-purple-600" />
              Gestion des Coachs
            </h1>
            <p className="text-sm text-gray-500 mt-1">
              Ajouter, modifier et désactiver les coachs, puis les affecter aux équipes de toutes les compétitions.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={loadData}
              className="inline-flex items-center gap-2 px-3 py-2 text-sm rounded-lg border border-gray-200 bg-white hover:bg-gray-50"
            >
              <RefreshCw size={14} className={loading ? 'animate-spin' : ''} /> Actualiser
            </button>
            <button
              onClick={() => openAssign()}
              className="inline-flex items-center gap-2 px-3 py-2 text-sm rounded-lg border border-purple-200 text-purple-700 bg-purple-50 hover:bg-purple-100"
            >
              <Trophy size={14} /> Affecter à une équipe
            </button>
            <button
              onClick={openCreateCoach}
              className="inline-flex items-center gap-2 px-3 py-2 text-sm rounded-lg bg-purple-600 text-white hover:bg-purple-700"
            >
              <Plus size={14} /> Nouveau coach
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <StatCard label="Coachs" value={coaches.length} icon={<Users size={18} />} />
          <StatCard label="Actifs" value={activeCount} icon={<UserCheck size={18} />} />
          <StatCard label="Désactivés" value={coaches.length - activeCount} icon={<UserX size={18} />} />
          <StatCard label="Affectations actives" value={assignments.filter((a) => a.isActive).length} icon={<Trophy size={18} />} />
        </div>

        <div className="bg-white rounded-xl border border-gray-200">
          <div className="flex flex-col md:flex-row md:items-center gap-3 p-4 border-b border-gray-100">
            <div className="flex gap-1 bg-gray-100 rounded-lg p-1">
              {([
                ['coaches', 'Coachs'],
                ['assignments', 'Affectations équipes'],
              ] as [TabKey, string][]).map(([k, label]) => (
                <button
                  key={k}
                  onClick={() => setTab(k)}
                  className={`px-3 py-1.5 text-sm rounded-md transition-colors ${tab === k ? 'bg-white shadow text-gray-900 font-medium' : 'text-gray-500 hover:text-gray-700'}`}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="relative flex-1">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={tab === 'coaches' ? 'Rechercher un coach (nom, e-mail)…' : 'Rechercher (coach, équipe)…'}
                className="w-full pl-9 pr-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-purple-200"
              />
            </div>
            {tab === 'coaches' ? (
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
                className="px-3 py-2 text-sm border border-gray-200 rounded-lg bg-white"
              >
                <option value="all">Tous les statuts</option>
                <option value="active">Actifs</option>
                <option value="inactive">Désactivés</option>
              </select>
            ) : (
              <select
                value={competitionFilter}
                onChange={(e) => setCompetitionFilter(e.target.value)}
                className="px-3 py-2 text-sm border border-gray-200 rounded-lg bg-white max-w-[260px]"
              >
                <option value="">Toutes les compétitions</option>
                {competitions.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            )}
          </div>

          {loading ? (
            <div className="p-10 flex justify-center"><RefreshCw className="animate-spin text-gray-400" size={22} /></div>
          ) : tab === 'coaches' ? (
            <CoachTable
              coaches={filteredCoaches}
              clubById={clubById}
              counts={assignmentCountByCoach}
              onEdit={openEditCoach}
              onAssign={(c) => openAssign(c.id)}
              onToggle={(c) => (c.isActive ? setConfirmDeactivate(c) : handleToggleActive(c))}
            />
          ) : (
            <AssignmentTable
              assignments={filteredAssignments}
              coachById={coachById}
              competitionById={competitionById}
              clubById={clubById}
              onToggle={handleToggleAssignment}
              onDelete={handleDeleteAssignment}
            />
          )}
        </div>

        <p className="text-xs text-gray-400 flex items-center gap-1">
          <Shield size={12} />
          {isSuperAdmin ? 'Accès Super Admin' : 'Accès administrateur fédéral'} — seules les fédérations et ligues peuvent modifier les coachs et leurs affectations.
        </p>
      </main>

      {coachForm && (
        <Modal title={coachForm.id ? 'Modifier le coach' : 'Nouveau coach'} onClose={() => setCoachForm(null)}>
          <div className="space-y-4">
            <Field label="Nom complet *">
              <input
                value={coachForm.fullName}
                onChange={(e) => setCoachForm({ ...coachForm, fullName: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg"
              />
            </Field>
            <Field label="E-mail *">
              <input
                type="email"
                value={coachForm.email}
                disabled={!!coachForm.id}
                onChange={(e) => setCoachForm({ ...coachForm, email: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg disabled:bg-gray-50 disabled:text-gray-500"
              />
            </Field>
            {!coachForm.id && (
              <Field label="Mot de passe initial * (8 caractères min.)">
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={coachForm.password}
                    onChange={(e) => setCoachForm({ ...coachForm, password: e.target.value })}
                    className="w-full px-3 py-2 pr-10 text-sm border border-gray-200 rounded-lg"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((s) => !s)}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                  >
                    {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </Field>
            )}
            <Field label="Téléphone">
              <input
                value={coachForm.phone}
                onChange={(e) => setCoachForm({ ...coachForm, phone: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg"
              />
            </Field>
            <Field label="Club de rattachement">
              <select
                value={coachForm.clubId}
                onChange={(e) => setCoachForm({ ...coachForm, clubId: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg bg-white"
              >
                <option value="">— Aucun —</option>
                {clubs.map((c) => (<option key={c.id} value={c.id}>{c.name}</option>))}
              </select>
            </Field>
            <Field label="Rôle">
              <select
                value={coachForm.role}
                onChange={(e) => setCoachForm({ ...coachForm, role: e.target.value as CoachRole })}
                className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg bg-white"
              >
                {(Object.keys(ROLE_LABELS) as CoachRole[]).map((r) => (
                  <option key={r} value={r}>{ROLE_LABELS[r]}</option>
                ))}
              </select>
              <p className="text-xs text-gray-400 mt-1">
                Un changement de rôle retire le profil de cette liste et ajuste ses accès.
              </p>
            </Field>
          </div>
          <ModalActions
            saving={saving}
            onCancel={() => setCoachForm(null)}
            onConfirm={handleSaveCoach}
            confirmLabel={coachForm.id ? 'Enregistrer' : 'Créer le coach'}
          />
        </Modal>
      )}

      {assignForm && (
        <Modal title="Affecter un coach à une équipe" onClose={() => setAssignForm(null)}>
          <div className="space-y-4">
            <Field label="Coach *">
              <select
                value={assignForm.coachId}
                onChange={(e) => setAssignForm({ ...assignForm, coachId: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg bg-white"
              >
                <option value="">— Sélectionner —</option>
                {coaches.filter((c) => c.isActive).map((c) => (
                  <option key={c.id} value={c.id}>{c.fullName || c.email}</option>
                ))}
              </select>
            </Field>
            <Field label="Compétition *">
              <select
                value={assignForm.competitionId}
                onChange={(e) => setAssignForm({ ...assignForm, competitionId: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg bg-white"
              >
                <option value="">— Sélectionner —</option>
                {competitions.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}{c.compType ? ` · ${c.compType}` : ''}</option>
                ))}
              </select>
            </Field>
            <Field label="Club / équipe">
              <select
                value={assignForm.clubId}
                onChange={(e) => setAssignForm({ ...assignForm, clubId: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg bg-white"
              >
                <option value="">— Aucun club —</option>
                {clubs.map((c) => (<option key={c.id} value={c.id}>{c.name}</option>))}
              </select>
            </Field>
            <Field label="Nom de l'équipe">
              <input
                value={assignForm.teamName}
                onChange={(e) => setAssignForm({ ...assignForm, teamName: e.target.value })}
                placeholder="Par défaut : nom du club"
                className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg"
              />
            </Field>
            <Field label="Fonction dans l'équipe">
              <select
                value={assignForm.teamRole}
                onChange={(e) => setAssignForm({ ...assignForm, teamRole: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg bg-white"
              >
                {TEAM_ROLES.map((r) => (<option key={r.value} value={r.value}>{r.label}</option>))}
              </select>
            </Field>
            <Field label="Notes">
              <textarea
                rows={2}
                value={assignForm.notes}
                onChange={(e) => setAssignForm({ ...assignForm, notes: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg"
              />
            </Field>
          </div>
          <ModalActions
            saving={saving}
            onCancel={() => setAssignForm(null)}
            onConfirm={handleSaveAssignment}
            confirmLabel="Affecter"
          />
        </Modal>
      )}

      {confirmDeactivate && (
        <Modal title="Désactiver ce coach ?" onClose={() => setConfirmDeactivate(null)}>
          <p className="text-sm text-gray-600">
            <strong>{confirmDeactivate.fullName || confirmDeactivate.email}</strong> ne pourra plus accéder à
            la plateforme et ses affectations d&apos;équipe seront suspendues. Vous pourrez le réactiver à tout moment.
          </p>
          <ModalActions
            saving={saving}
            onCancel={() => setConfirmDeactivate(null)}
            onConfirm={() => handleToggleActive(confirmDeactivate)}
            confirmLabel="Désactiver"
            danger
          />
        </Modal>
      )}
    </div>
  );
}

// ─── Sub-components ───────────────────────────────────────────────────────────

function StatCard({ label, value, icon }: { label: string; value: number; icon: React.ReactNode }) {
  return (
    <div className="bg-white rounded-xl border border-gray-200 p-4 flex items-center gap-3">
      <div className="w-10 h-10 rounded-lg bg-purple-50 text-purple-600 flex items-center justify-center">{icon}</div>
      <div>
        <p className="text-xs text-gray-500">{label}</p>
        <p className="text-xl font-semibold text-gray-900">{value}</p>
      </div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="block text-xs font-medium text-gray-600 mb-1.5">{label}</label>
      {children}
    </div>
  );
}

function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100">
          <h2 className="text-base font-semibold text-gray-900">{title}</h2>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-gray-100 text-gray-400">
            <X size={18} />
          </button>
        </div>
        <div className="px-6 py-5">{children}</div>
      </div>
    </div>
  );
}

function ModalActions({
  saving, onCancel, onConfirm, confirmLabel, danger,
}: {
  saving: boolean; onCancel: () => void; onConfirm: () => void; confirmLabel: string; danger?: boolean;
}) {
  return (
    <div className="flex justify-end gap-2 mt-6">
      <button onClick={onCancel} className="px-4 py-2 text-sm rounded-lg border border-gray-200 hover:bg-gray-50">
        Annuler
      </button>
      <button
        onClick={onConfirm}
        disabled={saving}
        className={`inline-flex items-center gap-2 px-4 py-2 text-sm rounded-lg text-white disabled:opacity-60 ${danger ? 'bg-red-600 hover:bg-red-700' : 'bg-purple-600 hover:bg-purple-700'}`}
      >
        {saving ? <RefreshCw size={14} className="animate-spin" /> : <Save size={14} />}
        {confirmLabel}
      </button>
    </div>
  );
}

function CoachTable({
  coaches, clubById, counts, onEdit, onAssign, onToggle,
}: {
  coaches: Coach[];
  clubById: Map<string, ClubOption>;
  counts: Map<string, number>;
  onEdit: (c: Coach) => void;
  onAssign: (c: Coach) => void;
  onToggle: (c: Coach) => void;
}) {
  if (coaches.length === 0) {
    return <div className="p-10 text-center text-sm text-gray-500">Aucun coach trouvé.</div>;
  }
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-xs text-gray-500 border-b border-gray-100">
            <th className="px-4 py-3 font-medium">Coach</th>
            <th className="px-4 py-3 font-medium">Contact</th>
            <th className="px-4 py-3 font-medium">Club</th>
            <th className="px-4 py-3 font-medium">Équipes</th>
            <th className="px-4 py-3 font-medium">Statut</th>
            <th className="px-4 py-3 font-medium text-right">Actions</th>
          </tr>
        </thead>
        <tbody>
          {coaches.map((c) => (
            <tr key={c.id} className="border-b border-gray-50 hover:bg-gray-50/60">
              <td className="px-4 py-3">
                <div className="font-medium text-gray-900 flex items-center gap-1.5">
                  {c.fullName || '—'}
                  {c.role === 'coach' ? null : <Crown size={12} className="text-amber-500" />}
                </div>
                <div className="text-xs text-gray-400">{ROLE_LABELS[c.role as CoachRole] ?? c.role}</div>
              </td>
              <td className="px-4 py-3 text-gray-600">
                <div className="flex items-center gap-1.5"><Mail size={12} className="text-gray-400" />{c.email}</div>
                {c.phone ? (
                  <div className="flex items-center gap-1.5 text-xs mt-0.5"><Phone size={12} className="text-gray-400" />{c.phone}</div>
                ) : null}
              </td>
              <td className="px-4 py-3 text-gray-600">
                {c.clubId && clubById.get(c.clubId) ? (
                  <span className="inline-flex items-center gap-1.5"><Building2 size={12} className="text-gray-400" />{clubById.get(c.clubId)?.name}</span>
                ) : '—'}
              </td>
              <td className="px-4 py-3 text-gray-600">{counts.get(c.id) ?? 0}</td>
              <td className="px-4 py-3">
                <span className={`inline-flex px-2 py-0.5 rounded-full text-xs font-medium border ${c.isActive ? 'bg-green-50 text-green-700 border-green-200' : 'bg-gray-100 text-gray-600 border-gray-200'}`}>
                  {c.isActive ? 'Actif' : 'Désactivé'}
                </span>
              </td>
              <td className="px-4 py-3">
                <div className="flex justify-end gap-1">
                  <IconBtn title="Affecter à une équipe" onClick={() => onAssign(c)} disabled={!c.isActive}><Trophy size={15} /></IconBtn>
                  <IconBtn title="Modifier" onClick={() => onEdit(c)}><Edit3 size={15} /></IconBtn>
                  <IconBtn title={c.isActive ? 'Désactiver' : 'Réactiver'} onClick={() => onToggle(c)}>
                    {c.isActive ? <UserX size={15} className="text-red-500" /> : <UserCheck size={15} className="text-green-600" />}
                  </IconBtn>
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function AssignmentTable({
  assignments, coachById, competitionById, clubById, onToggle, onDelete,
}: {
  assignments: Assignment[];
  coachById: Map<string, Coach>;
  competitionById: Map<string, CompetitionOption>;
  clubById: Map<string, ClubOption>;
  onToggle: (a: Assignment) => void;
  onDelete: (a: Assignment) => void;
}) {
  if (assignments.length === 0) {
    return <div className="p-10 text-center text-sm text-gray-500">Aucune affectation d&apos;équipe.</div>;
  }
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-xs text-gray-500 border-b border-gray-100">
            <th className="px-4 py-3 font-medium">Coach</th>
            <th className="px-4 py-3 font-medium">Compétition</th>
            <th className="px-4 py-3 font-medium">Équipe</th>
            <th className="px-4 py-3 font-medium">Fonction</th>
            <th className="px-4 py-3 font-medium">Statut</th>
            <th className="px-4 py-3 font-medium text-right">Actions</th>
          </tr>
        </thead>
        <tbody>
          {assignments.map((a) => (
            <tr key={a.id} className="border-b border-gray-50 hover:bg-gray-50/60">
              <td className="px-4 py-3 font-medium text-gray-900">{coachById.get(a.coachId)?.fullName || '—'}</td>
              <td className="px-4 py-3 text-gray-600">{competitionById.get(a.competitionId)?.name ?? '—'}</td>
              <td className="px-4 py-3 text-gray-600">
                {a.teamName}
                {a.clubId && clubById.get(a.clubId) ? <span className="text-xs text-gray-400"> · {clubById.get(a.clubId)?.name}</span> : null}
              </td>
              <td className="px-4 py-3 text-gray-600">{teamRoleLabel(a.teamRole)}</td>
              <td className="px-4 py-3">
                <span className={`inline-flex px-2 py-0.5 rounded-full text-xs font-medium border ${a.isActive ? 'bg-green-50 text-green-700 border-green-200' : 'bg-gray-100 text-gray-600 border-gray-200'}`}>
                  {a.isActive ? 'Active' : 'Suspendue'}
                </span>
              </td>
              <td className="px-4 py-3">
                <div className="flex justify-end gap-1">
                  <IconBtn title={a.isActive ? 'Suspendre' : 'Réactiver'} onClick={() => onToggle(a)}>
                    {a.isActive ? <UserX size={15} className="text-amber-600" /> : <UserCheck size={15} className="text-green-600" />}
                  </IconBtn>
                  <IconBtn title="Supprimer" onClick={() => onDelete(a)}><Trash2 size={15} className="text-red-500" /></IconBtn>
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function IconBtn({
  title, onClick, children, disabled,
}: { title: string; onClick: () => void; children: React.ReactNode; disabled?: boolean }) {
  return (
    <button
      title={title}
      onClick={onClick}
      disabled={disabled}
      className="p-2 rounded-lg text-gray-500 hover:bg-gray-100 hover:text-gray-800 disabled:opacity-40 disabled:cursor-not-allowed"
    >
      {children}
    </button>
  );
}
