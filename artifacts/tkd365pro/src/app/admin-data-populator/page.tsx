'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import {
  Database,
  Users,
  Calendar,
  Shield,
  FileText,
  Play,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  Clock,
  Trash2,
  ChevronDown,
  ChevronUp,
  Zap,
} from 'lucide-react';

// ─── Types ────────────────────────────────────────────────────────────────────

interface RunLog {
  id: string;
  run_type: string;
  records_count: number;
  status: 'success' | 'partial' | 'failed';
  notes: string | null;
  created_at: string;
}

interface PopulatorSection {
  key: 'credentials' | 'events' | 'athletes' | 'audit_logs';
  label: string;
  description: string;
  icon: React.ReactNode;
  color: string;
  bgColor: string;
  borderColor: string;
  count: number;
}

// ─── Constants ────────────────────────────────────────────────────────────────

const SECTIONS: PopulatorSection[] = [
  {
    key: 'credentials',
    label: 'Identifiants de test',
    description: 'Génère des comptes utilisateurs avec des rôles variés (athlète, coach, arbitre, fédération) et des mots de passe de test.',
    icon: <Users size={20} />,
    color: 'text-blue-700',
    bgColor: 'bg-blue-50',
    borderColor: 'border-blue-200',
    count: 8,
  },
  {
    key: 'events',
    label: 'Événements fictifs',
    description: 'Crée des compétitions, tournois et stages de formation avec dates, lieux et catégories.',
    icon: <Calendar size={20} />,
    color: 'text-purple-700',
    bgColor: 'bg-purple-50',
    borderColor: 'border-purple-200',
    count: 10,
  },
  {
    key: 'athletes',
    label: 'Dossiers athlètes',
    description: 'Insère des profils d\'athlètes avec historique de ceintures, performances et participations aux compétitions.',
    icon: <Shield size={20} />,
    color: 'text-green-700',
    bgColor: 'bg-green-50',
    borderColor: 'border-green-200',
    count: 15,
  },
  {
    key: 'audit_logs',
    label: 'Journaux d\'audit',
    description: 'Génère des entrées d\'audit couvrant les changements de permissions, éditions de modèles et publications de contenu.',
    icon: <FileText size={20} />,
    color: 'text-amber-700',
    bgColor: 'bg-amber-50',
    borderColor: 'border-amber-200',
    count: 20,
  },
];

const RUN_TYPE_LABELS: Record<string, string> = {
  credentials: 'Identifiants',
  events: 'Événements',
  athletes: 'Athlètes',
  audit_logs: 'Journaux d\'audit',
  full: 'Complet',
};

// ─── Helpers ──────────────────────────────────────────────────────────────────

function randomItem<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

function randomInt(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function generateTkdCode(role: string): string {
  const prefix: Record<string, string> = {
    federation: 'FED', ligue: 'LIG', club: 'CLB',
    coach: 'COA', arbitre: 'ARB', maitre: 'MAI', athlete: 'ATH',
  };
  return `${prefix[role] || 'USR'}-${randomInt(1000, 9999)}`;
}

// ─── Data generators ──────────────────────────────────────────────────────────

async function generateCredentials(supabase: ReturnType<typeof createClient>, actorId: string | null) {
  const roles = ['athlete', 'coach', 'arbitre', 'club', 'ligue', 'federation', 'maitre', 'athlete'];
  const firstNames = ['Karim', 'Yasmine', 'Mehdi', 'Fatima', 'Amine', 'Nadia', 'Omar', 'Leila'];
  const lastNames = ['Benali', 'Tazi', 'Cherkaoui', 'Mansouri', 'Idrissi', 'Bouzid', 'Hamidi', 'Saidi'];
  const orgs = ['Club Atlas', 'Ligue Nord', 'Fédération TKD', 'Club Étoile', 'Club Horizon', 'Ligue Sud', 'Club Victoire', 'Club Champion'];

  const rows = roles.map((role, i) => ({
    email: `test.${role}.${randomInt(100, 999)}@tkd-demo.ci`,
    full_name: `${firstNames[i]} ${lastNames[i]}`,
    tkd_code: generateTkdCode(role),
    role,
    org_type: role === 'federation' ? 'federation' : role === 'ligue' ? 'ligue' : 'club',
    org_name: orgs[i],
    is_active: true,
    is_super_admin: false,
    generated_by: actorId,
    notes: `Compte de test généré pour démonstration — rôle ${role}`,
  }));

  const { error, count } = await supabase
    .from('generated_credentials')
    .insert(rows, { count: 'exact' });

  if (error) throw new Error(error.message);
  return count ?? rows.length;
}

async function generateEvents(supabase: ReturnType<typeof createClient>) {
  const eventNames = [
    'Championnat National Kyorugi 2026',
    'Tournoi Régional Poomsae',
    'Stage de Formation Arbitres',
    'Coupe du Président TKD',
    'Open International Côte d’Ivoire',
    'Championnat Jeunes — Catégorie Cadet',
    'Tournoi Interclubs Printemps',
    'Grand Prix Fédéral',
    'Stage Technique Maîtres',
    'Compétition Scolaire TKD',
  ];
  const locations = ['ABIDJAN', 'YAMOUSSOUKRO', 'BOUAKE', 'SAN PEDRO', 'KORHOGO', 'DALOA', 'MAN', 'GAGNOA', 'ABENGOUROU', 'BONDOUKOU'];
  const types = ['competition', 'tournament', 'training', 'seminar', 'championship'];

  const now = new Date();
  const rows = eventNames.map((name, i) => {
    const startDate = new Date(now);
    startDate.setDate(now.getDate() + randomInt(-30, 90));
    const endDate = new Date(startDate);
    endDate.setDate(startDate.getDate() + randomInt(1, 3));
    return {
      title: name,
      description: `Événement de démonstration — ${name}. Organisé par la Fédération Ivoirienne de Taekwondo (FITKD).`,
      location: locations[i],
      event_type: randomItem(types),
      start_date: startDate.toISOString(),
      end_date: endDate.toISOString(),
      max_participants: randomInt(50, 500),
      registration_deadline: new Date(startDate.getTime() - 7 * 24 * 60 * 60 * 1000).toISOString(),
      status: startDate < now ? 'completed' : 'upcoming',
      is_public: true,
    };
  });

  const { error, count } = await supabase
    .from('tkd_events')
    .insert(rows, { count: 'exact' });

  if (error) throw new Error(error.message);
  return count ?? rows.length;
}

async function generateAthletes(supabase: ReturnType<typeof createClient>) {
  const firstNames = ['Youssef', 'Hajar', 'Rachid', 'Samira', 'Bilal', 'Khadija', 'Tariq', 'Zineb', 'Hamza', 'Meryem', 'Adil', 'Soukaina', 'Khalid', 'Rim', 'Saad'];
  const lastNames = ['Alaoui', 'Bensouda', 'Chraibi', 'Douiri', 'El Fassi', 'Ghazi', 'Hajji', 'Iraki', 'Jalil', 'Kettani', 'Lahlou', 'Mrani', 'Naciri', 'Ouali', 'Piro'];
  const belts = ['blanche', 'jaune', 'orange', 'verte', 'bleue', 'rouge', 'noire'];
  const clubs = ['Club Atlas', 'Club Étoile', 'Club Horizon', 'Club Victoire', 'Club Champion', 'Club Espoir'];
  const categories = ['Poussin', 'Benjamin', 'Minime', 'Cadet', 'Junior', 'Senior', 'Vétéran'];
  const genders = ['M', 'F'];

  const rows = firstNames.map((fn, i) => ({
    first_name: fn,
    last_name: lastNames[i],
    date_of_birth: new Date(
      randomInt(1990, 2012),
      randomInt(0, 11),
      randomInt(1, 28)
    ).toISOString().split('T')[0],
    gender: randomItem(genders),
    belt_level: randomItem(belts),
    club_name: randomItem(clubs),
    category: randomItem(categories),
    weight_category: `${randomInt(45, 87)}kg`,
    nationality: 'Ivoirienne',
    license_number: `LIC-${randomInt(10000, 99999)}`,
    is_active: true,
    ranking_points: randomInt(0, 1500),
  }));

  const { error, count } = await supabase
    .from('athletes')
    .insert(rows, { count: 'exact' });

  if (error) throw new Error(error.message);
  return count ?? rows.length;
}

async function generateAuditLogs(supabase: ReturnType<typeof createClient>, actorId: string | null, actorName: string, actorEmail: string) {
  const actionTypes = ['permission_changed', 'template_edited', 'credential_generated', 'content_published', 'user_created', 'role_assigned', 'settings_changed'];
  const severities = ['info', 'warning', 'critical'];
  const targets = [
    'Modèle Accréditation Athlète', 'Permission Coach — Kyorugi', 'Compte test.athlete@tkd.ci',
    'Page d\'accueil publique', 'Utilisateur Karim Benali', 'Rôle Arbitre National',
    'Paramètre Délai Inscription', 'Modèle Email Bienvenue', 'Permission Admin Contenu',
    'Compte test.coach@tkd.ci', 'Résultats Compétition Nationale', 'Paramètre Quota Clubs',
    'Modèle Certificat Grade', 'Permission Ligue — Rapports', 'Compte test.ligue@tkd.ci',
    'Page Résultats Publics', 'Rôle Maître Technique', 'Paramètre Frais Inscription',
    'Modèle Notification Push', 'Permission Fédération — Export',
  ];
  const descriptions = [
    'Modification des droits d\'accès au module Kyorugi',
    'Mise à jour du modèle d\'accréditation officiel',
    'Génération d\'identifiants de test pour démonstration',
    'Publication du contenu de la page d\'accueil',
    'Création d\'un nouveau compte utilisateur',
    'Attribution du rôle arbitre national',
    'Modification du délai d\'inscription aux événements',
    'Édition du modèle d\'email de bienvenue',
    'Révocation des permissions d\'administration de contenu',
    'Réinitialisation du quota d\'inscription par club',
  ];

  const now = new Date();
  const rows = Array.from({ length: 20 }, (_, i) => {
    const ts = new Date(now);
    ts.setMinutes(now.getMinutes() - randomInt(1, 10080)); // up to 7 days ago
    return {
      action_type: randomItem(actionTypes),
      severity: randomItem(severities),
      actor_id: actorId,
      actor_name: actorName,
      actor_email: actorEmail,
      actor_role: 'federation',
      target: targets[i % targets.length],
      description: descriptions[i % descriptions.length],
      ip_address: `192.168.${randomInt(1, 10)}.${randomInt(1, 254)}`,
      metadata: { source: 'data_populator', batch: `demo-${Date.now()}` },
      created_at: ts.toISOString(),
    };
  });

  const { error, count } = await supabase
    .from('admin_audit_events')
    .insert(rows, { count: 'exact' });

  if (error) throw new Error(error.message);
  return count ?? rows.length;
}

// ─── Component ────────────────────────────────────────────────────────────────

export default function AdminDataPopulatorPage() {
  const { user, profile } = useAuth();
  const toast = useToast();
  const supabase = createClient();

  const [runLogs, setRunLogs] = useState<RunLog[]>([]);
  const [loadingLogs, setLoadingLogs] = useState(true);
  const [running, setRunning] = useState<Record<string, boolean>>({});
  const [runningFull, setRunningFull] = useState(false);
  const [logsExpanded, setLogsExpanded] = useState(true);
  const [stats, setStats] = useState<Record<string, number>>({
    credentials: 0, events: 0, athletes: 0, audit_logs: 0,
  });

  const actorId = user?.id ?? null;
  const actorName = profile?.fullName ?? user?.email ?? 'Admin';
  const actorEmail = user?.email ?? '';

  // ── Fetch run logs ──────────────────────────────────────────────────────────
  const fetchLogs = useCallback(async () => {
    setLoadingLogs(true);
    const { data } = await supabase
      .from('populator_run_logs')
      .select('id, run_type, records_count, status, notes, created_at')
      .order('created_at', { ascending: false })
      .limit(30);
    if (data) setRunLogs(data as RunLog[]);
    setLoadingLogs(false);
  }, []);

  // ── Fetch table counts ──────────────────────────────────────────────────────
  const fetchStats = useCallback(async () => {
    const [cred, evts, ath, audit] = await Promise.all([
      supabase.from('generated_credentials').select('id', { count: 'exact', head: true }),
      supabase.from('tkd_events').select('id', { count: 'exact', head: true }),
      supabase.from('athletes').select('id', { count: 'exact', head: true }),
      supabase.from('admin_audit_events').select('id', { count: 'exact', head: true }),
    ]);
    setStats({
      credentials: cred.count ?? 0,
      events: evts.count ?? 0,
      athletes: ath.count ?? 0,
      audit_logs: audit.count ?? 0,
    });
  }, []);

  useEffect(() => {
    fetchLogs();
    fetchStats();
  }, [fetchLogs, fetchStats]);

  // ── Log a run ───────────────────────────────────────────────────────────────
  const logRun = async (runType: string, count: number, status: 'success' | 'partial' | 'failed', notes?: string) => {
    await supabase.from('populator_run_logs').insert({
      run_type: runType,
      records_count: count,
      status,
      notes: notes ?? null,
      created_by: actorId,
    });
  };

  // ── Run single section ──────────────────────────────────────────────────────
  const runSection = async (key: PopulatorSection['key']) => {
    setRunning((prev) => ({ ...prev, [key]: true }));
    try {
      let count = 0;
      if (key === 'credentials') count = await generateCredentials(supabase, actorId);
      else if (key === 'events') count = await generateEvents(supabase);
      else if (key === 'athletes') count = await generateAthletes(supabase);
      else if (key === 'audit_logs') count = await generateAuditLogs(supabase, actorId, actorName, actorEmail);

      await logRun(key, count, 'success');
      toast.success(`${count} enregistrements générés avec succès.`);
      fetchLogs();
      fetchStats();
    } catch (err: any) {
      await logRun(key, 0, 'failed', err?.message);
      toast.error(`Erreur : ${err?.message ?? 'Échec de la génération'}`);
    } finally {
      setRunning((prev) => ({ ...prev, [key]: false }));
    }
  };

  // ── Run all sections ────────────────────────────────────────────────────────
  const runAll = async () => {
    setRunningFull(true);
    let total = 0;
    let failed = 0;
    const keys: PopulatorSection['key'][] = ['credentials', 'events', 'athletes', 'audit_logs'];
    for (const key of keys) {
      try {
        let count = 0;
        if (key === 'credentials') count = await generateCredentials(supabase, actorId);
        else if (key === 'events') count = await generateEvents(supabase);
        else if (key === 'athletes') count = await generateAthletes(supabase);
        else if (key === 'audit_logs') count = await generateAuditLogs(supabase, actorId, actorName, actorEmail);
        total += count;
      } catch {
        failed++;
      }
    }
    const status = failed === 0 ? 'success' : failed < keys.length ? 'partial' : 'failed';
    await logRun('full', total, status, failed > 0 ? `${failed} section(s) en échec` : undefined);
    if (status === 'success') toast.success(`Population complète : ${total} enregistrements créés.`);
    else if (status === 'partial') toast.error(`Population partielle : ${total} enregistrements, ${failed} erreur(s).`);
    else toast.error('Échec de la population complète.');
    fetchLogs();
    fetchStats();
    setRunningFull(false);
  };

  // ── Clear logs ──────────────────────────────────────────────────────────────
  const clearLogs = async () => {
    const { error } = await supabase.from('populator_run_logs').delete().neq('id', '00000000-0000-0000-0000-000000000000');
    if (error) { toast.error('Impossible de vider les journaux.'); return; }
    toast.success('Journaux d\'exécution effacés.');
    setRunLogs([]);
  };

  // ─── Render ─────────────────────────────────────────────────────────────────
  return (
    <div className="min-h-screen bg-gray-50">
      <TopBar />
      <ToastContainer toasts={toast.toasts} removeToast={toast.removeToast} />

      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-6 sm:py-8">
        {/* Header */}
        <div className="mb-6 sm:mb-8">
          <div className="flex items-center gap-3 mb-2">
            <div className="w-10 h-10 rounded-xl bg-primary-600 flex items-center justify-center shrink-0">
              <Database size={20} className="text-white" />
            </div>
            <div>
              <h1 className="text-xl sm:text-2xl font-bold text-gray-900">Populateur de données admin</h1>
              <p className="text-xs sm:text-sm text-gray-500">Génération de données de test pour le développement et la démonstration</p>
            </div>
          </div>
          <div className="mt-4 p-3 bg-amber-50 border border-amber-200 rounded-lg flex items-start gap-2">
            <AlertTriangle size={16} className="text-amber-600 mt-0.5 flex-shrink-0" />
            <p className="text-xs text-amber-700">
              <strong>Environnement de développement uniquement.</strong> Les données générées sont fictives et destinées aux tests et démonstrations. Ne pas utiliser en production.
            </p>
          </div>
        </div>

        {/* Stats row */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4 mb-6 sm:mb-8">
          {SECTIONS.map((s) => (
            <div key={s.key} className={`rounded-xl border ${s.borderColor} ${s.bgColor} p-3 sm:p-4`}>
              <div className={`${s.color} mb-1`}>{s.icon}</div>
              <div className="text-xl sm:text-2xl font-bold text-gray-900">{stats[s.key]}</div>
              <div className="text-xs text-gray-500 mt-0.5 leading-tight">{s.label}</div>
            </div>
          ))}
        </div>

        {/* Run All button */}
        <div className="mb-5 sm:mb-6">
          <button
            onClick={runAll}
            disabled={runningFull}
            className="w-full flex items-center justify-center gap-2 px-6 py-3.5 bg-primary-600 hover:bg-primary-700 disabled:opacity-60 text-white font-semibold rounded-xl transition-colors min-h-[52px]"
          >
            {runningFull ? (
              <><RefreshCw size={18} className="animate-spin" /> Population complète en cours…</>
            ) : (
              <><Zap size={18} /> Tout générer (population complète)</>
            )}
          </button>
        </div>

        {/* Section cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-5 mb-6 sm:mb-8">
          {SECTIONS.map((section) => (
            <div key={section.key} className="bg-white rounded-xl border border-gray-200 shadow-sm p-4 sm:p-5">
              <div className="flex items-start justify-between mb-3">
                <div className="flex items-center gap-3">
                  <div className={`w-9 h-9 rounded-lg ${section.bgColor} ${section.color} flex items-center justify-center shrink-0`}>
                    {section.icon}
                  </div>
                  <div>
                    <h3 className="font-semibold text-gray-900 text-sm">{section.label}</h3>
                    <span className={`text-xs font-medium ${section.color}`}>{section.count} enregistrements</span>
                  </div>
                </div>
                <button
                  onClick={() => runSection(section.key)}
                  disabled={running[section.key] || runningFull}
                  className={`flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border transition-colors min-h-[36px]
                    ${section.borderColor} ${section.bgColor} ${section.color}
                    hover:opacity-80 disabled:opacity-50`}
                >
                  {running[section.key] ? (
                    <><RefreshCw size={13} className="animate-spin" /> En cours…</>
                  ) : (
                    <><Play size={13} /> Générer</>
                  )}
                </button>
              </div>
              <p className="text-xs text-gray-500 leading-relaxed">{section.description}</p>
            </div>
          ))}
        </div>

        {/* Run logs */}
        <div className="bg-white rounded-xl border border-gray-200 shadow-sm">
          <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100">
            <button
              onClick={() => setLogsExpanded((v) => !v)}
              className="flex items-center gap-2 text-sm font-semibold text-gray-800 hover:text-gray-900"
            >
              <Clock size={16} className="text-gray-400" />
              Historique des exécutions
              {logsExpanded ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
            </button>
            <div className="flex items-center gap-2">
              <button
                onClick={fetchLogs}
                className="p-1.5 text-gray-400 hover:text-gray-600 rounded-lg hover:bg-gray-100 transition-colors"
                title="Actualiser"
              >
                <RefreshCw size={14} />
              </button>
              {runLogs.length > 0 && (
                <button
                  onClick={clearLogs}
                  className="p-1.5 text-red-400 hover:text-red-600 rounded-lg hover:bg-red-50 transition-colors"
                  title="Vider les journaux"
                >
                  <Trash2 size={14} />
                </button>
              )}
            </div>
          </div>

          {logsExpanded && (
            <div className="divide-y divide-gray-50">
              {loadingLogs ? (
                <div className="flex items-center justify-center py-10 text-gray-400 text-sm gap-2">
                  <RefreshCw size={16} className="animate-spin" /> Chargement…
                </div>
              ) : runLogs.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-12 text-gray-400">
                  <Database size={32} className="mb-2 opacity-30" />
                  <p className="text-sm">Aucune exécution enregistrée</p>
                  <p className="text-xs mt-1">Lancez une génération pour voir l&apos;historique</p>
                </div>
              ) : (
                runLogs.map((log) => {
                  const d = new Date(log.created_at);
                  const dateStr = d.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' });
                  const timeStr = d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
                  return (
                    <div key={log.id} className="flex items-center gap-4 px-5 py-3 hover:bg-gray-50 transition-colors">
                      <div className="flex-shrink-0">
                        {log.status === 'success' ? (
                          <CheckCircle2 size={16} className="text-green-500" />
                        ) : log.status === 'partial' ? (
                          <AlertTriangle size={16} className="text-amber-500" />
                        ) : (
                          <AlertTriangle size={16} className="text-red-500" />
                        )}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-medium text-gray-800">
                            {RUN_TYPE_LABELS[log.run_type] ?? log.run_type}
                          </span>
                          <span className={`text-xs px-2 py-0.5 rounded-full font-medium
                            ${log.status === 'success' ? 'bg-green-50 text-green-700 border border-green-200' :
                              log.status === 'partial'? 'bg-amber-50 text-amber-700 border border-amber-200' : 'bg-red-50 text-red-700 border border-red-200'}`}>
                            {log.status === 'success' ? 'Succès' : log.status === 'partial' ? 'Partiel' : 'Échec'}
                          </span>
                        </div>
                        {log.notes && <p className="text-xs text-gray-400 mt-0.5 truncate">{log.notes}</p>}
                      </div>
                      <div className="flex-shrink-0 text-right">
                        <div className="text-xs font-semibold text-gray-700">{log.records_count} enreg.</div>
                        <div className="text-xs text-gray-400">{dateStr} {timeStr}</div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
