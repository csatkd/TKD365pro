'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import Link from '@/lib/next-compat/link';
import { useAuth } from '@/contexts/AuthContext';
import { useStaffGuard } from '@/hooks/useStaffGuard';
import { createClient } from '@/lib/supabase/client';
import { Award, BookOpen, Users, Calendar, TrendingUp, ChevronRight, RefreshCw, Shield, Star, GraduationCap, CheckCircle2, Clock, Layers, UserCheck, Activity } from 'lucide-react';
import Icon from '@/components/ui/AppIcon';


// ─── Types ────────────────────────────────────────────────────────────────────

interface DashboardStats {
  totalBelts: number;
  activeBelts: number;
  gradingRules: number;
  totalFormations: number;
  activeFormations: number;
  upcomingFormations: number;
  totalAthletes: number;
  pendingGrades: number;
}

interface RecentFormation {
  id: string;
  title: string;
  status: string;
  start_date: string | null;
  location: string | null;
  formation_type: string | null;
}

interface RecentBelt {
  id: string;
  label: string;
  category: string;
  hex_color: string;
  text_hex: string;
  border_hex: string;
  is_active: boolean;
  dan_level: number | null;
}

// ─── Quick Action Card ────────────────────────────────────────────────────────

function QuickActionCard({
  href,
  icon: Icon,
  title,
  description,
  badge,
  badgeColor,
}: {
  href: string;
  icon: React.ElementType;
  title: string;
  description: string;
  badge?: string | number;
  badgeColor?: string;
}) {
  return (
    <Link
      href={href}
      className="group flex items-center gap-4 bg-white border border-navy-100 rounded-2xl p-4 hover:border-primary-300 hover:shadow-md transition-all duration-200"
    >
      <div className="w-11 h-11 rounded-xl bg-primary-50 flex items-center justify-center flex-shrink-0 group-hover:bg-primary-100 transition-colors">
        <Icon size={20} className="text-primary-600" />
      </div>
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2">
          <p className="text-sm font-700 text-navy-800 truncate">{title}</p>
          {badge !== undefined && (
            <span className={`px-2 py-0.5 rounded-full text-xs font-700 ${badgeColor ?? 'bg-primary-100 text-primary-700'}`}>
              {badge}
            </span>
          )}
        </div>
        <p className="text-xs text-navy-400 mt-0.5 truncate">{description}</p>
      </div>
      <ChevronRight size={16} className="text-navy-300 group-hover:text-primary-500 flex-shrink-0 transition-colors" />
    </Link>
  );
}

// ─── Stat Card ────────────────────────────────────────────────────────────────

function StatCard({
  label,
  value,
  icon: Icon,
  color,
  bg,
  sub,
}: {
  label: string;
  value: number | string;
  icon: React.ElementType;
  color: string;
  bg: string;
  sub?: string;
}) {
  return (
    <div className={`${bg} rounded-2xl p-4 border border-white/60`}>
      <div className="flex items-center gap-3 mb-2">
        <div className="p-2 bg-white/70 rounded-xl">
          <Icon size={16} className={color} />
        </div>
        <p className="text-xs font-600 text-navy-600">{label}</p>
      </div>
      <p className={`text-2xl font-800 ${color}`}>{value}</p>
      {sub && <p className="text-xs text-navy-400 mt-0.5">{sub}</p>}
    </div>
  );
}

// ─── Belt Badge ───────────────────────────────────────────────────────────────

function BeltBadge({ belt }: { belt: RecentBelt }) {
  return (
    <span
      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-600 border"
      style={{ backgroundColor: belt.hex_color, color: belt.text_hex, borderColor: belt.border_hex }}
    >
      {belt.category === 'noire' && belt.dan_level && (
        <span className="flex gap-0.5">
          {Array.from({ length: Math.min(belt.dan_level, 3) }).map((_, i) => (
            <Star key={i} size={7} className="fill-current" />
          ))}
        </span>
      )}
      {belt.label}
    </span>
  );
}

// ─── Main Component ───────────────────────────────────────────────────────────

export default function MaitreDashboardPage() {
  const { user, profile } = useAuth();
  const { isAuthorized, isLoading: guardLoading } = useStaffGuard(['federation', 'ligue', 'maitre']);

  const [stats, setStats] = useState<DashboardStats>({
    totalBelts: 0,
    activeBelts: 0,
    gradingRules: 0,
    totalFormations: 0,
    activeFormations: 0,
    upcomingFormations: 0,
    totalAthletes: 0,
    pendingGrades: 0,
  });
  const [recentFormations, setRecentFormations] = useState<RecentFormation[]>([]);
  const [recentBelts, setRecentBelts] = useState<RecentBelt[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchData = useCallback(async () => {
    if (!isAuthorized) return;
    setLoading(true);
    try {
      const supabase = createClient();

      const [beltsRes, rulesRes, formationsRes, athletesRes, gradesRes] = await Promise.all([
        supabase.from('belt_config').select('id, label, category, hex_color, text_hex, border_hex, is_active, dan_level').order('display_order'),
        supabase.from('belt_grading_rules').select('id, is_active', { count: 'exact', head: true }),
        supabase.from('formations').select('id, title, status, start_date, location, formation_type').order('created_at', { ascending: false }).limit(5),
        supabase.from('athletes').select('id', { count: 'exact', head: true }),
        supabase.from('grade_passages').select('id', { count: 'exact', head: true }).eq('exam_result', 'en attente'),
      ]);

      const belts = beltsRes.data ?? [];
      const formations = formationsRes.data ?? [];

      setStats({
        totalBelts: belts.length,
        activeBelts: belts.filter((b: any) => b.is_active).length,
        gradingRules: rulesRes.count ?? 0,
        totalFormations: formations.length,
        activeFormations: formations.filter((f: any) => f.status === 'en cours').length,
        upcomingFormations: formations.filter((f: any) => f.status === 'planifiée').length,
        totalAthletes: athletesRes.count ?? 0,
        pendingGrades: gradesRes.count ?? 0,
      });

      setRecentFormations(formations.slice(0, 4));
      setRecentBelts(belts.slice(0, 8));
    } catch {
      // silently fail — dashboard is informational
    } finally {
      setLoading(false);
    }
  }, [isAuthorized]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  if (guardLoading) {
    return (
      <div className="min-h-screen bg-navy-50">
        <TopBar />
        <div className="flex items-center justify-center h-64">
          <RefreshCw size={24} className="animate-spin text-primary-500" />
        </div>
      </div>
    );
  }

  if (!isAuthorized) {
    return (
      <div className="min-h-screen bg-navy-50">
        <TopBar />
        <div className="flex items-center justify-center h-64">
          <div className="text-center">
            <Shield size={48} className="text-red-400 mx-auto mb-3" />
            <p className="text-navy-700 font-semibold">Accès réservé aux maîtres</p>
            <p className="text-sm text-navy-400 mt-1">Rôles autorisés : Maître, Fédération, Ligue</p>
          </div>
        </div>
      </div>
    );
  }

  const STATUS_COLORS: Record<string, { bg: string; text: string; label: string }> = {
    planifiée: { bg: 'bg-blue-50', text: 'text-blue-700', label: 'Planifiée' },
    'en cours': { bg: 'bg-emerald-50', text: 'text-emerald-700', label: 'En cours' },
    terminée: { bg: 'bg-navy-50', text: 'text-navy-600', label: 'Terminée' },
    annulée: { bg: 'bg-red-50', text: 'text-red-700', label: 'Annulée' },
  };

  return (
    <div className="min-h-screen bg-navy-50">
      <TopBar />

      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-8 space-y-6">

        {/* ── Header ── */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-3 mb-1">
              <div className="p-2.5 rounded-xl bg-teal-100">
                <GraduationCap size={22} className="text-teal-700" />
              </div>
              <div>
                <h1 className="text-2xl font-800 text-navy-900">Tableau de Bord Maître</h1>
                <p className="text-sm text-navy-500">
                  Bienvenue, {profile?.full_name ?? 'Maître'} · Gestion des grades et formations
                </p>
              </div>
            </div>
          </div>
          <button
            onClick={fetchData}
            disabled={loading}
            className="flex items-center gap-2 px-4 py-2 rounded-xl border border-navy-200 text-sm font-600 text-navy-600 hover:bg-white transition-colors"
          >
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
            Actualiser
          </button>
        </div>

        {/* ── KPI Stats ── */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          <StatCard
            label="Ceintures actives"
            value={loading ? '…' : stats.activeBelts}
            icon={Award}
            color="text-primary-600"
            bg="bg-primary-50"
            sub={`${stats.totalBelts} total`}
          />
          <StatCard
            label="Règles de passage"
            value={loading ? '…' : stats.gradingRules}
            icon={Layers}
            color="text-indigo-600"
            bg="bg-indigo-50"
          />
          <StatCard
            label="Formations actives"
            value={loading ? '…' : stats.activeFormations}
            icon={BookOpen}
            color="text-emerald-600"
            bg="bg-emerald-50"
            sub={`${stats.upcomingFormations} planifiées`}
          />
          <StatCard
            label="Passages en attente"
            value={loading ? '…' : stats.pendingGrades}
            icon={Clock}
            color={stats.pendingGrades > 0 ? 'text-amber-600' : 'text-navy-500'}
            bg={stats.pendingGrades > 0 ? 'bg-amber-50' : 'bg-navy-50'}
          />
        </div>

        {/* ── Quick Actions ── */}
        <div>
          <h2 className="text-base font-700 text-navy-800 mb-3 flex items-center gap-2">
            <Activity size={16} className="text-primary-500" />
            Accès rapide
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <QuickActionCard
              href="/belt-management"
              icon={Award}
              title="Gestion des Ceintures"
              description="Configurer les couleurs, niveaux Dan et règles de passage"
              badge={stats.activeBelts}
              badgeColor="bg-primary-100 text-primary-700"
            />
            <QuickActionCard
              href="/formations"
              icon={BookOpen}
              title="Formations & Stages"
              description="Planifier et gérer les formations techniques"
              badge={stats.upcomingFormations > 0 ? `${stats.upcomingFormations} à venir` : undefined}
              badgeColor="bg-blue-100 text-blue-700"
            />
            <QuickActionCard
              href="/passage-grades"
              icon={TrendingUp}
              title="Passages de Grades"
              description="Valider les demandes de passage de grade des athlètes"
              badge={stats.pendingGrades > 0 ? stats.pendingGrades : undefined}
              badgeColor="bg-amber-100 text-amber-700"
            />
            <QuickActionCard
              href="/belt-exam-scheduling"
              icon={Calendar}
              title="Examens de Ceinture"
              description="Planifier les sessions d'examen de grade"
            />
            <QuickActionCard
              href="/belt-exam-results"
              icon={CheckCircle2}
              title="Résultats d'Examens"
              description="Consulter et publier les résultats d'examens de ceinture"
            />
            <QuickActionCard
              href="/athletes-directory"
              icon={Users}
              title="Annuaire des Athlètes"
              description="Consulter les profils et niveaux de ceinture des athlètes"
              badge={stats.totalAthletes > 0 ? stats.totalAthletes : undefined}
              badgeColor="bg-navy-100 text-navy-700"
            />
          </div>
        </div>

        {/* ── Recent Formations + Belt Overview ── */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">

          {/* Recent Formations */}
          <div className="bg-white rounded-2xl border border-navy-100 overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-navy-50">
              <h3 className="text-sm font-700 text-navy-800 flex items-center gap-2">
                <BookOpen size={15} className="text-emerald-500" />
                Formations récentes
              </h3>
              <Link href="/formations" className="text-xs text-primary-600 hover:text-primary-700 font-600 flex items-center gap-1">
                Voir tout <ChevronRight size={12} />
              </Link>
            </div>
            <div className="divide-y divide-navy-50">
              {loading ? (
                <div className="flex items-center justify-center py-10">
                  <RefreshCw size={18} className="animate-spin text-navy-300" />
                </div>
              ) : recentFormations.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-10 text-navy-300">
                  <BookOpen size={28} className="mb-2 opacity-40" />
                  <p className="text-sm">Aucune formation enregistrée</p>
                </div>
              ) : (
                recentFormations.map(f => {
                  const cfg = STATUS_COLORS[f.status] ?? STATUS_COLORS.planifiée;
                  return (
                    <div key={f.id} className="flex items-center gap-3 px-5 py-3 hover:bg-navy-50/30 transition-colors">
                      <div className="w-8 h-8 rounded-lg bg-emerald-50 flex items-center justify-center flex-shrink-0">
                        <BookOpen size={14} className="text-emerald-600" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-600 text-navy-800 truncate">{f.title}</p>
                        <p className="text-xs text-navy-400 truncate">
                          {f.location ?? '—'} · {f.start_date ? new Date(f.start_date).toLocaleDateString('fr-FR') : '—'}
                        </p>
                      </div>
                      <span className={`px-2 py-0.5 rounded-full text-xs font-600 ${cfg.bg} ${cfg.text}`}>
                        {cfg.label}
                      </span>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Belt Overview */}
          <div className="bg-white rounded-2xl border border-navy-100 overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-navy-50">
              <h3 className="text-sm font-700 text-navy-800 flex items-center gap-2">
                <Award size={15} className="text-primary-500" />
                Aperçu des ceintures
              </h3>
              <Link href="/belt-management" className="text-xs text-primary-600 hover:text-primary-700 font-600 flex items-center gap-1">
                Gérer <ChevronRight size={12} />
              </Link>
            </div>
            <div className="px-5 py-4">
              {loading ? (
                <div className="flex items-center justify-center py-10">
                  <RefreshCw size={18} className="animate-spin text-navy-300" />
                </div>
              ) : recentBelts.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-10 text-navy-300">
                  <Award size={28} className="mb-2 opacity-40" />
                  <p className="text-sm">Aucune ceinture configurée</p>
                </div>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {recentBelts.map(belt => (
                    <BeltBadge key={belt.id} belt={belt} />
                  ))}
                  {stats.totalBelts > 8 && (
                    <Link
                      href="/belt-management"
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-600 bg-navy-100 text-navy-600 border border-navy-200 hover:bg-navy-200 transition-colors"
                    >
                      +{stats.totalBelts - 8} autres
                    </Link>
                  )}
                </div>
              )}
            </div>

            {/* Grade stats */}
            <div className="px-5 pb-4 grid grid-cols-2 gap-3">
              <div className="bg-navy-50 rounded-xl p-3 text-center">
                <p className="text-lg font-800 text-navy-700">{stats.activeBelts}</p>
                <p className="text-xs text-navy-400">Ceintures actives</p>
              </div>
              <div className="bg-amber-50 rounded-xl p-3 text-center">
                <p className={`text-lg font-800 ${stats.pendingGrades > 0 ? 'text-amber-600' : 'text-navy-400'}`}>
                  {stats.pendingGrades}
                </p>
                <p className="text-xs text-navy-400">Passages en attente</p>
              </div>
            </div>
          </div>
        </div>

        {/* ── Role Info Banner ── */}
        <div className="bg-teal-50 border border-teal-200 rounded-2xl p-4 flex items-start gap-3">
          <UserCheck size={18} className="text-teal-600 flex-shrink-0 mt-0.5" />
          <div>
            <p className="text-sm font-700 text-teal-800">Rôle Maître — Accès dédié</p>
            <p className="text-xs text-teal-700 mt-0.5">
              En tant que Maître, vous avez accès à la gestion des ceintures, des règles de passage de grade,
              des formations techniques et à la validation des examens. Pour toute modification des permissions,
              contactez l&apos;administration fédérale.
            </p>
          </div>
        </div>

      </main>
    </div>
  );
}
