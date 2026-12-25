'use client';
import React, { useState, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { ToastContainer, useToast } from '@/components/ui/Toast';
import { useStaffGuard } from '@/hooks/useStaffGuard';
import { Award, Sliders, LayoutGrid, Globe, Save, Plus, Trash2, Edit3, Check, X, AlertCircle, Shield, ToggleLeft, ToggleRight, RefreshCw, Info, Star, Lock, Users,  } from 'lucide-react';
import Icon from '@/components/ui/AppIcon';


export const dynamic = 'force-dynamic';

// ─── Types ────────────────────────────────────────────────────────────────────

type Tab = 'certification' | 'scoring' | 'tatami' | 'policies';

interface CertificationLevel {
  id: string;
  code: string;
  label: string;
  description: string;
  minAge: number;
  minExperience: number; // months
  requiredExams: string[];
  canJudge: boolean;
  canReferee: boolean;
  canCoach: boolean;
  color: string;
  order: number;
}

interface ScoringRule {
  id: string;
  discipline: 'Kyorugi' | 'Poomsae' | 'Casse';
  ruleKey: string;
  label: string;
  description: string;
  value: number | boolean | string;
  type: 'number' | 'boolean' | 'select';
  options?: string[];
  unit?: string;
  category: string;
}

interface TatamiConfig {
  id: string;
  name: string;
  discipline: 'Kyorugi' | 'Poomsae' | 'Casse' | 'Multi';
  minJudges: number;
  maxJudges: number;
  minArbiters: number;
  scoringSystem: string;
  videoReview: boolean;
  pssEnabled: boolean;
  notes: string;
}

interface FederationPolicy {
  id: string;
  category: string;
  key: string;
  label: string;
  description: string;
  type: 'toggle' | 'number' | 'select' | 'text';
  value: boolean | number | string;
  options?: string[];
  unit?: string;
  locked: boolean;
}

// ─── Mock Data ────────────────────────────────────────────────────────────────

const INITIAL_CERTIFICATIONS: CertificationLevel[] = [
  {
    id: 'cert-1', code: 'G1', label: 'Grade 1 — Arbitre Régional', description: 'Arbitre habilité pour les compétitions régionales et départementales',
    minAge: 18, minExperience: 12, requiredExams: ['Théorie Arbitrage', 'Pratique Régionale'],
    canJudge: true, canReferee: false, canCoach: false, color: '#0369a1', order: 1,
  },
  {
    id: 'cert-2', code: 'G2', label: 'Grade 2 — Arbitre National', description: 'Arbitre habilité pour les compétitions nationales',
    minAge: 20, minExperience: 24, requiredExams: ['Théorie Arbitrage', 'Pratique Nationale', 'Anglais Technique'],
    canJudge: true, canReferee: true, canCoach: false, color: '#0f766e', order: 2,
  },
  {
    id: 'cert-3', code: 'G3', label: 'Grade 3 — Arbitre International', description: 'Arbitre habilité pour les compétitions internationales (WTF/WT)',
    minAge: 25, minExperience: 48, requiredExams: ['Théorie Arbitrage', 'Pratique Internationale', 'Anglais Technique', 'Examen WT'],
    canJudge: true, canReferee: true, canCoach: false, color: '#7c3aed', order: 3,
  },
  {
    id: 'cert-4', code: 'WT', label: 'WT — World Taekwondo', description: 'Certification World Taekwondo — niveau élite international',
    minAge: 28, minExperience: 72, requiredExams: ['Examen WT Officiel', 'Stage International', 'Évaluation Terrain'],
    canJudge: true, canReferee: true, canCoach: true, color: '#b45309', order: 4,
  },
];

const INITIAL_SCORING_RULES: ScoringRule[] = [
  // Kyorugi
  { id: 'sr-1', discipline: 'Kyorugi', ruleKey: 'round_duration', label: 'Durée d\'un round', description: 'Durée en secondes de chaque round de combat', value: 120, type: 'number', unit: 'secondes', category: 'Temps' },
  { id: 'sr-2', discipline: 'Kyorugi', ruleKey: 'num_rounds', label: 'Nombre de rounds', description: 'Nombre de rounds par combat', value: 3, type: 'number', unit: 'rounds', category: 'Temps' },
  { id: 'sr-3', discipline: 'Kyorugi', ruleKey: 'break_duration', label: 'Pause entre rounds', description: 'Durée de la pause entre chaque round', value: 60, type: 'number', unit: 'secondes', category: 'Temps' },
  { id: 'sr-4', discipline: 'Kyorugi', ruleKey: 'body_kick_points', label: 'Points — Coup de pied corps', description: 'Profil WT Kyorugi actuel : coup de pied au corps', value: 2, type: 'number', unit: 'pts', category: 'Scoring' },
  { id: 'sr-5', discipline: 'Kyorugi', ruleKey: 'head_kick_points', label: 'Points — Coup de pied tête', description: 'Points attribués pour un coup de pied à la tête', value: 3, type: 'number', unit: 'pts', category: 'Scoring' },
  { id: 'sr-6', discipline: 'Kyorugi', ruleKey: 'spinning_body_kick_points', label: 'Points — Coup de pied tournant corps', description: 'Profil WT Kyorugi actuel : coup de pied tournant au corps', value: 4, type: 'number', unit: 'pts', category: 'Scoring' },
  { id: 'sr-7', discipline: 'Kyorugi', ruleKey: 'spinning_head_kick_points', label: 'Points — Coup de pied tournant tête', description: 'Profil WT Kyorugi actuel : coup de pied tournant à la tête', value: 6, type: 'number', unit: 'pts', category: 'Scoring' },
  { id: 'sr-8', discipline: 'Kyorugi', ruleKey: 'gam_jeom_threshold', label: 'Point accordé par Gam-Jeom', description: 'Un Gam-Jeom standard accorde un point à l’adversaire; certains cas dans les dix dernières secondes en accordent deux.', value: 1, type: 'number', unit: 'pt / Gam-Jeom', category: 'Pénalités' },
  { id: 'sr-9', discipline: 'Kyorugi', ruleKey: 'pss_enabled', label: 'Système PSS activé', description: 'Activer le système de scoring électronique PSS (Daedo/KPNP)', value: true, type: 'boolean', category: 'Équipement' },
  { id: 'sr-10', discipline: 'Kyorugi', ruleKey: 'video_review_enabled', label: 'Vidéo-arbitrage activé', description: 'Autoriser les demandes de vidéo-arbitrage', value: true, type: 'boolean', category: 'Équipement' },
  // Poomsae
  { id: 'sr-11', discipline: 'Poomsae', ruleKey: 'num_judges', label: 'Nombre de juges', description: 'Nombre de juges pour l\'évaluation Poomsae', value: 5, type: 'number', unit: 'juges', category: 'Jury' },
  { id: 'sr-12', discipline: 'Poomsae', ruleKey: 'accuracy_max', label: 'Note max — Précision (reconnu)', description: 'Barème WT pour le Poomsae reconnu.', value: 4.0, type: 'number', unit: '/4.0', category: 'Notation' },
  { id: 'sr-13', discipline: 'Poomsae', ruleKey: 'presentation_max', label: 'Note max — Présentation (reconnu)', description: 'Barème WT pour le Poomsae reconnu.', value: 6.0, type: 'number', unit: '/6.0', category: 'Notation' },
  { id: 'sr-17', discipline: 'Poomsae', ruleKey: 'freestyle_technique_max', label: 'Note max — Technique (freestyle)', description: 'Barème WT pour les compétences techniques en freestyle.', value: 6.0, type: 'number', unit: '/6.0', category: 'Notation freestyle' },
  { id: 'sr-18', discipline: 'Poomsae', ruleKey: 'freestyle_presentation_max', label: 'Note max — Présentation (freestyle)', description: 'Barème WT pour la présentation en freestyle.', value: 4.0, type: 'number', unit: '/4.0', category: 'Notation freestyle' },
  { id: 'sr-14', discipline: 'Poomsae', ruleKey: 'drop_highest_lowest', label: 'Supprimer min/max', description: 'Supprimer la note la plus haute et la plus basse avant calcul', value: true, type: 'boolean', category: 'Calcul' },
  // Casse
  { id: 'sr-15', discipline: 'Casse', ruleKey: 'max_attempts', label: 'Tentatives max', description: 'Nombre maximum de tentatives par brise', value: 3, type: 'number', unit: 'tentatives', category: 'Règles' },
  { id: 'sr-16', discipline: 'Casse', ruleKey: 'difficulty_multiplier', label: 'Multiplicateur difficulté', description: 'Coefficient appliqué selon le niveau de difficulté', value: 1.5, type: 'number', unit: 'x', category: 'Scoring' },
];

const INITIAL_TATAMIS: TatamiConfig[] = [
  { id: 'tat-1', name: 'Tatami A — Kyorugi Principal', discipline: 'Kyorugi', minJudges: 1, maxJudges: 3, minArbiters: 1, scoringSystem: 'PSS Daedo', videoReview: true, pssEnabled: true, notes: 'Tatami principal avec PSS et vidéo-arbitrage' },
  { id: 'tat-2', name: 'Tatami B — Kyorugi Secondaire', discipline: 'Kyorugi', minJudges: 1, maxJudges: 2, minArbiters: 1, scoringSystem: 'PSS KPNP', videoReview: false, pssEnabled: true, notes: 'Tatami secondaire pour catégories juniors' },
  { id: 'tat-3', name: 'Tatami C — Poomsae', discipline: 'Poomsae', minJudges: 5, maxJudges: 7, minArbiters: 0, scoringSystem: 'Manuel', videoReview: false, pssEnabled: false, notes: 'Tatami dédié aux épreuves Poomsae' },
  { id: 'tat-4', name: 'Tatami D — Polyvalent', discipline: 'Multi', minJudges: 3, maxJudges: 5, minArbiters: 1, scoringSystem: 'Manuel', videoReview: false, pssEnabled: false, notes: 'Tatami polyvalent pour Casse et démonstrations' },
];

const INITIAL_POLICIES: FederationPolicy[] = [
  // Licences
  { id: 'pol-1', category: 'Licences', key: 'license_validity_months', label: 'Durée de validité licence', description: 'Durée en mois d\'une licence athlète standard', type: 'number', value: 12, unit: 'mois', locked: false },
  { id: 'pol-2', category: 'Licences', key: 'license_renewal_reminder_days', label: 'Rappel renouvellement (jours avant)', description: 'Nombre de jours avant expiration pour envoyer le rappel', type: 'number', value: 30, unit: 'jours', locked: false },
  { id: 'pol-3', category: 'Licences', key: 'auto_license_on_approval', label: 'Génération automatique licence', description: 'Générer automatiquement la licence à l\'approbation du dossier', type: 'toggle', value: true, locked: false },
  // Inscriptions
  { id: 'pol-4', category: 'Inscriptions', key: 'max_categories_per_athlete', label: 'Catégories max par athlète', description: 'Nombre maximum de catégories auxquelles un athlète peut s\'inscrire par compétition', type: 'number', value: 2, unit: 'catégories', locked: false },
  { id: 'pol-5', category: 'Inscriptions', key: 'registration_deadline_days', label: 'Délai clôture inscriptions', description: 'Nombre de jours avant la compétition pour clôturer les inscriptions', type: 'number', value: 7, unit: 'jours', locked: false },
  { id: 'pol-6', category: 'Inscriptions', key: 'require_medical_cert', label: 'Certificat médical obligatoire', description: 'Exiger un certificat médical valide pour toute inscription en compétition', type: 'toggle', value: true, locked: false },
  { id: 'pol-7', category: 'Inscriptions', key: 'allow_late_registration', label: 'Inscriptions tardives autorisées', description: 'Autoriser les inscriptions après la date limite (avec frais supplémentaires)', type: 'toggle', value: false, locked: false },
  // Compétitions
  { id: 'pol-8', category: 'Compétitions', key: 'min_athletes_per_category', label: 'Athlètes min par catégorie', description: 'Nombre minimum d\'athlètes pour maintenir une catégorie', type: 'number', value: 3, unit: 'athlètes', locked: false },
  { id: 'pol-9', category: 'Compétitions', key: 'bracket_auto_generate', label: 'Génération automatique tableaux', description: 'Générer automatiquement les tableaux après clôture des inscriptions', type: 'toggle', value: false, locked: false },
  { id: 'pol-10', category: 'Compétitions', key: 'result_publish_delay_hours', label: 'Délai publication résultats', description: 'Délai en heures avant publication automatique des résultats', type: 'number', value: 24, unit: 'heures', locked: false },
  { id: 'pol-11', category: 'Compétitions', key: 'protest_window_minutes', label: 'Fenêtre de réclamation', description: 'Durée en minutes pour déposer une réclamation après un résultat', type: 'number', value: 15, unit: 'minutes', locked: false },
  // Sécurité
  { id: 'pol-12', category: 'Sécurité', key: 'two_factor_required', label: 'Double authentification obligatoire', description: 'Exiger la 2FA pour tous les comptes staff et admin', type: 'toggle', value: false, locked: true },
  { id: 'pol-13', category: 'Sécurité', key: 'session_timeout_minutes', label: 'Expiration session', description: 'Durée d\'inactivité avant déconnexion automatique', type: 'number', value: 60, unit: 'minutes', locked: false },
  { id: 'pol-14', category: 'Sécurité', key: 'audit_log_retention_days', label: 'Rétention journaux d\'audit', description: 'Durée de conservation des journaux d\'audit en jours', type: 'number', value: 365, unit: 'jours', locked: true },
  { id: 'pol-15', category: 'Sécurité', key: 'ip_restriction_enabled', label: 'Restriction IP admin', description: 'Restreindre l\'accès admin à des plages IP autorisées', type: 'toggle', value: false, locked: false },
];

// ─── Sub-components ────────────────────────────────────────────────────────────

function TabButton({ active, onClick, icon: Icon, label, count }: {
  active: boolean; onClick: () => void; icon: React.ElementType; label: string; count?: number;
}) {
  return (
    <button
      onClick={onClick}
      className={`flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm font-medium transition-all ${
        active
          ? 'bg-[#1e3a5f] text-white shadow-sm'
          : 'text-slate-600 hover:bg-slate-100 hover:text-slate-800'
      }`}
    >
      <Icon size={15} />
      <span>{label}</span>
      {count !== undefined && (
        <span className={`text-xs px-1.5 py-0.5 rounded-full font-semibold ${active ? 'bg-white/20 text-white' : 'bg-slate-200 text-slate-600'}`}>
          {count}
        </span>
      )}
    </button>
  );
}

function SectionCard({ title, icon: Icon, children, accent = 'blue' }: {
  title: string; icon: React.ElementType; children: React.ReactNode; accent?: string;
}) {
  const accentMap: Record<string, string> = {
    blue: 'border-l-[#1e3a5f] bg-blue-50/30',
    orange: 'border-l-orange-500 bg-orange-50/30',
    violet: 'border-l-violet-500 bg-violet-50/30',
    teal: 'border-l-teal-500 bg-teal-50/30',
    red: 'border-l-red-500 bg-red-50/30',
  };
  return (
    <div className={`border border-slate-200 rounded-xl border-l-4 ${accentMap[accent] || accentMap.blue} overflow-hidden`}>
      <div className="flex items-center gap-2 px-5 py-3.5 border-b border-slate-200/60">
        <Icon size={16} className="text-slate-600" />
        <h3 className="text-sm font-semibold text-slate-700">{title}</h3>
      </div>
      <div className="p-5">{children}</div>
    </div>
  );
}

// ─── Certification Tab ─────────────────────────────────────────────────────────

function CertificationTab({ certs, setCerts }: {
  certs: CertificationLevel[];
  setCerts: React.Dispatch<React.SetStateAction<CertificationLevel[]>>;
}) {
  const [editId, setEditId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState<Partial<CertificationLevel>>({});
  const [showAdd, setShowAdd] = useState(false);
  const [newForm, setNewForm] = useState<Partial<CertificationLevel>>({
    code: '', label: '', description: '', minAge: 18, minExperience: 12,
    requiredExams: [], canJudge: false, canReferee: false, canCoach: false, color: '#1e3a5f', order: certs.length + 1,
  });

  const startEdit = (cert: CertificationLevel) => {
    setEditId(cert.id);
    setEditForm({ ...cert });
  };

  const saveEdit = () => {
    setCerts(prev => prev.map(c => c.id === editId ? { ...c, ...editForm } as CertificationLevel : c));
    setEditId(null);
  };

  const deleteCert = (id: string) => setCerts(prev => prev.filter(c => c.id !== id));

  const addCert = () => {
    if (!newForm.code || !newForm.label) return;
    setCerts(prev => [...prev, { ...newForm, id: `cert-${Date.now()}` } as CertificationLevel]);
    setShowAdd(false);
    setNewForm({ code: '', label: '', description: '', minAge: 18, minExperience: 12, requiredExams: [], canJudge: false, canReferee: false, canCoach: false, color: '#1e3a5f', order: certs.length + 2 });
  };

  const capabilityBadge = (label: string, active: boolean) => (
    <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${active ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-400'}`}>
      {label}
    </span>
  );

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-sm text-slate-500">Définissez les niveaux de certification des arbitres et officiels — codes, prérequis, habilitations.</p>
        <button onClick={() => setShowAdd(true)} className="flex items-center gap-1.5 px-3 py-1.5 bg-[#1e3a5f] text-white rounded-lg text-sm font-medium hover:bg-[#0f2340] transition-colors">
          <Plus size={14} /> Nouveau niveau
        </button>
      </div>

      {showAdd && (
        <div className="border border-blue-200 rounded-xl bg-blue-50/40 p-4 space-y-3">
          <p className="text-xs font-semibold text-blue-700 uppercase tracking-wide">Nouveau niveau de certification</p>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs text-slate-500 mb-1 block">Code</label>
              <input value={newForm.code || ''} onChange={e => setNewForm(p => ({ ...p, code: e.target.value }))} className="w-full border border-slate-200 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-300" placeholder="ex: G1" />
            </div>
            <div>
              <label className="text-xs text-slate-500 mb-1 block">Libellé</label>
              <input value={newForm.label || ''} onChange={e => setNewForm(p => ({ ...p, label: e.target.value }))} className="w-full border border-slate-200 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-300" placeholder="ex: Grade 1 — Arbitre Régional" />
            </div>
            <div className="col-span-2">
              <label className="text-xs text-slate-500 mb-1 block">Description</label>
              <input value={newForm.description || ''} onChange={e => setNewForm(p => ({ ...p, description: e.target.value }))} className="w-full border border-slate-200 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-300" placeholder="Description du niveau" />
            </div>
            <div>
              <label className="text-xs text-slate-500 mb-1 block">Âge minimum</label>
              <input type="number" value={newForm.minAge || 18} onChange={e => setNewForm(p => ({ ...p, minAge: +e.target.value }))} className="w-full border border-slate-200 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-300" />
            </div>
            <div>
              <label className="text-xs text-slate-500 mb-1 block">Expérience min (mois)</label>
              <input type="number" value={newForm.minExperience || 12} onChange={e => setNewForm(p => ({ ...p, minExperience: +e.target.value }))} className="w-full border border-slate-200 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-300" />
            </div>
          </div>
          <div className="flex items-center gap-4">
            {(['canJudge', 'canReferee', 'canCoach'] as const).map(cap => (
              <label key={cap} className="flex items-center gap-1.5 text-sm text-slate-600 cursor-pointer">
                <input type="checkbox" checked={!!newForm[cap]} onChange={e => setNewForm(p => ({ ...p, [cap]: e.target.checked }))} className="rounded" />
                {cap === 'canJudge' ? 'Juge' : cap === 'canReferee' ? 'Arbitre' : 'Coach'}
              </label>
            ))}
          </div>
          <div className="flex gap-2 justify-end">
            <button onClick={() => setShowAdd(false)} className="px-3 py-1.5 text-sm text-slate-600 hover:bg-slate-100 rounded-lg transition-colors">Annuler</button>
            <button onClick={addCert} className="px-3 py-1.5 text-sm bg-[#1e3a5f] text-white rounded-lg hover:bg-[#0f2340] transition-colors">Créer</button>
          </div>
        </div>
      )}

      <div className="space-y-3">
        {certs.sort((a, b) => a.order - b.order).map(cert => (
          <div key={cert.id} className="border border-slate-200 rounded-xl bg-white overflow-hidden">
            {editId === cert.id ? (
              <div className="p-4 space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs text-slate-500 mb-1 block">Code</label>
                    <input value={editForm.code || ''} onChange={e => setEditForm(p => ({ ...p, code: e.target.value }))} className="w-full border border-slate-200 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-300" />
                  </div>
                  <div>
                    <label className="text-xs text-slate-500 mb-1 block">Libellé</label>
                    <input value={editForm.label || ''} onChange={e => setEditForm(p => ({ ...p, label: e.target.value }))} className="w-full border border-slate-200 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-300" />
                  </div>
                  <div className="col-span-2">
                    <label className="text-xs text-slate-500 mb-1 block">Description</label>
                    <input value={editForm.description || ''} onChange={e => setEditForm(p => ({ ...p, description: e.target.value }))} className="w-full border border-slate-200 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-300" />
                  </div>
                  <div>
                    <label className="text-xs text-slate-500 mb-1 block">Âge minimum</label>
                    <input type="number" value={editForm.minAge || 18} onChange={e => setEditForm(p => ({ ...p, minAge: +e.target.value }))} className="w-full border border-slate-200 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-300" />
                  </div>
                  <div>
                    <label className="text-xs text-slate-500 mb-1 block">Expérience min (mois)</label>
                    <input type="number" value={editForm.minExperience || 12} onChange={e => setEditForm(p => ({ ...p, minExperience: +e.target.value }))} className="w-full border border-slate-200 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-300" />
                  </div>
                </div>
                <div className="flex items-center gap-4">
                  {(['canJudge', 'canReferee', 'canCoach'] as const).map(cap => (
                    <label key={cap} className="flex items-center gap-1.5 text-sm text-slate-600 cursor-pointer">
                      <input type="checkbox" checked={!!editForm[cap]} onChange={e => setEditForm(p => ({ ...p, [cap]: e.target.checked }))} className="rounded" />
                      {cap === 'canJudge' ? 'Juge' : cap === 'canReferee' ? 'Arbitre' : 'Coach'}
                    </label>
                  ))}
                </div>
                <div className="flex gap-2 justify-end">
                  <button onClick={() => setEditId(null)} className="px-3 py-1.5 text-sm text-slate-600 hover:bg-slate-100 rounded-lg transition-colors flex items-center gap-1"><X size={13} /> Annuler</button>
                  <button onClick={saveEdit} className="px-3 py-1.5 text-sm bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 transition-colors flex items-center gap-1"><Check size={13} /> Enregistrer</button>
                </div>
              </div>
            ) : (
              <div className="flex items-start gap-4 p-4">
                <div className="flex-shrink-0 w-12 h-12 rounded-xl flex items-center justify-center text-white font-bold text-sm" style={{ backgroundColor: cert.color }}>
                  {cert.code}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-1">
                    <span className="font-semibold text-slate-800 text-sm">{cert.label}</span>
                  </div>
                  <p className="text-xs text-slate-500 mb-2">{cert.description}</p>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs text-slate-500">Âge min: <strong>{cert.minAge} ans</strong></span>
                    <span className="text-slate-300">·</span>
                    <span className="text-xs text-slate-500">Expérience: <strong>{cert.minExperience} mois</strong></span>
                    <span className="text-slate-300">·</span>
                    {capabilityBadge('Juge', cert.canJudge)}
                    {capabilityBadge('Arbitre', cert.canReferee)}
                    {capabilityBadge('Coach', cert.canCoach)}
                  </div>
                  {cert.requiredExams.length > 0 && (
                    <div className="flex flex-wrap gap-1 mt-2">
                      {cert.requiredExams.map(exam => (
                        <span key={exam} className="text-xs bg-slate-100 text-slate-600 px-2 py-0.5 rounded-full">{exam}</span>
                      ))}
                    </div>
                  )}
                </div>
                <div className="flex items-center gap-1 flex-shrink-0">
                  <button onClick={() => startEdit(cert)} className="p-1.5 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"><Edit3 size={14} /></button>
                  <button onClick={() => deleteCert(cert.id)} className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"><Trash2 size={14} /></button>
                </div>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

// ─── Scoring Tab ───────────────────────────────────────────────────────────────

function ScoringTab({ rules, setRules }: {
  rules: ScoringRule[];
  setRules: React.Dispatch<React.SetStateAction<ScoringRule[]>>;
}) {
  const [activeDiscipline, setActiveDiscipline] = useState<'Kyorugi' | 'Poomsae' | 'Casse'>('Kyorugi');

  const disciplineRules = rules.filter(r => r.discipline === activeDiscipline);
  const categories = [...new Set(disciplineRules.map(r => r.category))];

  const updateRule = (id: string, value: number | boolean | string) => {
    setRules(prev => prev.map(r => r.id === id ? { ...r, value } : r));
  };

  const disciplineColors: Record<string, string> = {
    Kyorugi: 'bg-orange-500',
    Poomsae: 'bg-violet-500',
    Casse: 'bg-teal-500',
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-sm text-slate-500">Configurez les règles de scoring par discipline — durées, points, pénalités et équipements.</p>
        <div className="flex gap-1 bg-slate-100 p-1 rounded-lg">
          {(['Kyorugi', 'Poomsae', 'Casse'] as const).map(d => (
            <button key={d} onClick={() => setActiveDiscipline(d)}
              className={`px-3 py-1.5 rounded-md text-sm font-medium transition-all ${activeDiscipline === d ? `${disciplineColors[d]} text-white shadow-sm` : 'text-slate-600 hover:text-slate-800'}`}>
              {d}
            </button>
          ))}
        </div>
      </div>

      {categories.map(cat => (
        <SectionCard key={cat} title={cat} icon={Sliders} accent={activeDiscipline === 'Kyorugi' ? 'orange' : activeDiscipline === 'Poomsae' ? 'violet' : 'teal'}>
          <div className="space-y-3">
            {disciplineRules.filter(r => r.category === cat).map(rule => (
              <div key={rule.id} className="flex items-center justify-between gap-4 py-2 border-b border-slate-100 last:border-0">
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-slate-700">{rule.label}</p>
                  <p className="text-xs text-slate-400 mt-0.5">{rule.description}</p>
                </div>
                <div className="flex-shrink-0">
                  {rule.type === 'boolean' ? (
                    <button onClick={() => updateRule(rule.id, !rule.value)}
                      className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${rule.value ? 'bg-emerald-100 text-emerald-700 hover:bg-emerald-200' : 'bg-slate-100 text-slate-500 hover:bg-slate-200'}`}>
                      {rule.value ? <ToggleRight size={14} /> : <ToggleLeft size={14} />}
                      {rule.value ? 'Activé' : 'Désactivé'}
                    </button>
                  ) : rule.type === 'select' ? (
                    <select value={rule.value as string} onChange={e => updateRule(rule.id, e.target.value)}
                      className="border border-slate-200 rounded-lg px-2 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-300">
                      {rule.options?.map(o => <option key={o} value={o}>{o}</option>)}
                    </select>
                  ) : (
                    <div className="flex items-center gap-1.5">
                      <input type="number" value={rule.value as number} onChange={e => updateRule(rule.id, +e.target.value)}
                        className="w-20 border border-slate-200 rounded-lg px-2 py-1.5 text-sm text-center focus:outline-none focus:ring-2 focus:ring-blue-300" />
                      {rule.unit && <span className="text-xs text-slate-400 whitespace-nowrap">{rule.unit}</span>}
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        </SectionCard>
      ))}
    </div>
  );
}

// ─── Tatami Tab ────────────────────────────────────────────────────────────────

function TatamiTab({ tatamis, setTatamis }: {
  tatamis: TatamiConfig[];
  setTatamis: React.Dispatch<React.SetStateAction<TatamiConfig[]>>;
}) {
  const [editId, setEditId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState<Partial<TatamiConfig>>({});
  const [showAdd, setShowAdd] = useState(false);
  const [newForm, setNewForm] = useState<Partial<TatamiConfig>>({
    name: '', discipline: 'Kyorugi', minJudges: 1, maxJudges: 3, minArbiters: 1,
    scoringSystem: 'Manuel', videoReview: false, pssEnabled: false, notes: '',
  });

  const disciplineColors: Record<string, string> = {
    Kyorugi: 'bg-orange-100 text-orange-700',
    Poomsae: 'bg-violet-100 text-violet-700',
    Casse: 'bg-teal-100 text-teal-700',
    Multi: 'bg-slate-100 text-slate-700',
  };

  const startEdit = (t: TatamiConfig) => { setEditId(t.id); setEditForm({ ...t }); };
  const saveEdit = () => {
    setTatamis(prev => prev.map(t => t.id === editId ? { ...t, ...editForm } as TatamiConfig : t));
    setEditId(null);
  };
  const deleteTatami = (id: string) => setTatamis(prev => prev.filter(t => t.id !== id));
  const addTatami = () => {
    if (!newForm.name) return;
    setTatamis(prev => [...prev, { ...newForm, id: `tat-${Date.now()}` } as TatamiConfig]);
    setShowAdd(false);
    setNewForm({ name: '', discipline: 'Kyorugi', minJudges: 1, maxJudges: 3, minArbiters: 1, scoringSystem: 'Manuel', videoReview: false, pssEnabled: false, notes: '' });
  };

  const TatamiForm = ({ form, setForm, onSave, onCancel, saveLabel }: {
    form: Partial<TatamiConfig>;
    setForm: React.Dispatch<React.SetStateAction<Partial<TatamiConfig>>>;
    onSave: () => void;
    onCancel: () => void;
    saveLabel: string;
  }) => (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3">
        <div className="col-span-2">
          <label className="text-xs text-slate-500 mb-1 block">Nom du tatami</label>
          <input value={form.name || ''} onChange={e => setForm(p => ({ ...p, name: e.target.value }))} className="w-full border border-slate-200 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-300" placeholder="ex: Tatami A — Kyorugi Principal" />
        </div>
        <div>
          <label className="text-xs text-slate-500 mb-1 block">Discipline</label>
          <select value={form.discipline || 'Kyorugi'} onChange={e => setForm(p => ({ ...p, discipline: e.target.value as TatamiConfig['discipline'] }))} className="w-full border border-slate-200 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-300">
            {['Kyorugi', 'Poomsae', 'Casse', 'Multi'].map(d => <option key={d} value={d}>{d}</option>)}
          </select>
        </div>
        <div>
          <label className="text-xs text-slate-500 mb-1 block">Système de scoring</label>
          <select value={form.scoringSystem || 'Manuel'} onChange={e => setForm(p => ({ ...p, scoringSystem: e.target.value }))} className="w-full border border-slate-200 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-300">
            {['Manuel', 'PSS Daedo', 'PSS KPNP', 'Hybride'].map(s => <option key={s} value={s}>{s}</option>)}
          </select>
        </div>
        <div>
          <label className="text-xs text-slate-500 mb-1 block">Juges min</label>
          <input type="number" value={form.minJudges || 1} onChange={e => setForm(p => ({ ...p, minJudges: +e.target.value }))} className="w-full border border-slate-200 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-300" />
        </div>
        <div>
          <label className="text-xs text-slate-500 mb-1 block">Juges max</label>
          <input type="number" value={form.maxJudges || 3} onChange={e => setForm(p => ({ ...p, maxJudges: +e.target.value }))} className="w-full border border-slate-200 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-300" />
        </div>
        <div>
          <label className="text-xs text-slate-500 mb-1 block">Arbitres min</label>
          <input type="number" value={form.minArbiters || 1} onChange={e => setForm(p => ({ ...p, minArbiters: +e.target.value }))} className="w-full border border-slate-200 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-300" />
        </div>
        <div className="col-span-2">
          <label className="text-xs text-slate-500 mb-1 block">Notes</label>
          <input value={form.notes || ''} onChange={e => setForm(p => ({ ...p, notes: e.target.value }))} className="w-full border border-slate-200 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-300" placeholder="Notes optionnelles" />
        </div>
      </div>
      <div className="flex items-center gap-4">
        <label className="flex items-center gap-1.5 text-sm text-slate-600 cursor-pointer">
          <input type="checkbox" checked={!!form.pssEnabled} onChange={e => setForm(p => ({ ...p, pssEnabled: e.target.checked }))} className="rounded" />
          PSS activé
        </label>
        <label className="flex items-center gap-1.5 text-sm text-slate-600 cursor-pointer">
          <input type="checkbox" checked={!!form.videoReview} onChange={e => setForm(p => ({ ...p, videoReview: e.target.checked }))} className="rounded" />
          Vidéo-arbitrage
        </label>
      </div>
      <div className="flex gap-2 justify-end">
        <button onClick={onCancel} className="px-3 py-1.5 text-sm text-slate-600 hover:bg-slate-100 rounded-lg transition-colors flex items-center gap-1"><X size={13} /> Annuler</button>
        <button onClick={onSave} className="px-3 py-1.5 text-sm bg-[#1e3a5f] text-white rounded-lg hover:bg-[#0f2340] transition-colors flex items-center gap-1"><Check size={13} /> {saveLabel}</button>
      </div>
    </div>
  );

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-sm text-slate-500">Configurez les tatamis fédéraux — discipline, nombre de juges/arbitres, systèmes de scoring et équipements.</p>
        <button onClick={() => setShowAdd(true)} className="flex items-center gap-1.5 px-3 py-1.5 bg-[#1e3a5f] text-white rounded-lg text-sm font-medium hover:bg-[#0f2340] transition-colors">
          <Plus size={14} /> Nouveau tatami
        </button>
      </div>

      {showAdd && (
        <div className="border border-blue-200 rounded-xl bg-blue-50/40 p-4">
          <p className="text-xs font-semibold text-blue-700 uppercase tracking-wide mb-3">Nouveau tatami</p>
          <TatamiForm form={newForm} setForm={setNewForm as React.Dispatch<React.SetStateAction<Partial<TatamiConfig>>>} onSave={addTatami} onCancel={() => setShowAdd(false)} saveLabel="Créer" />
        </div>
      )}

      <div className="grid grid-cols-1 gap-3">
        {tatamis.map(tatami => (
          <div key={tatami.id} className="border border-slate-200 rounded-xl bg-white overflow-hidden">
            {editId === tatami.id ? (
              <div className="p-4">
                <TatamiForm form={editForm} setForm={setEditForm as React.Dispatch<React.SetStateAction<Partial<TatamiConfig>>>} onSave={saveEdit} onCancel={() => setEditId(null)} saveLabel="Enregistrer" />
              </div>
            ) : (
              <div className="p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-2">
                      <LayoutGrid size={15} className="text-slate-500" />
                      <span className="font-semibold text-slate-800 text-sm">{tatami.name}</span>
                      <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${disciplineColors[tatami.discipline]}`}>{tatami.discipline}</span>
                    </div>
                    <div className="flex flex-wrap gap-3 text-xs text-slate-500">
                      <span>Juges: <strong>{tatami.minJudges}–{tatami.maxJudges}</strong></span>
                      <span>Arbitres min: <strong>{tatami.minArbiters}</strong></span>
                      <span>Scoring: <strong>{tatami.scoringSystem}</strong></span>
                      {tatami.pssEnabled && <span className="text-orange-600 font-medium">● PSS</span>}
                      {tatami.videoReview && <span className="text-blue-600 font-medium">● Vidéo</span>}
                    </div>
                    {tatami.notes && <p className="text-xs text-slate-400 mt-1.5 italic">{tatami.notes}</p>}
                  </div>
                  <div className="flex items-center gap-1">
                    <button onClick={() => startEdit(tatami)} className="p-1.5 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"><Edit3 size={14} /></button>
                    <button onClick={() => deleteTatami(tatami.id)} className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"><Trash2 size={14} /></button>
                  </div>
                </div>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

// ─── Policies Tab ──────────────────────────────────────────────────────────────

function PoliciesTab({ policies, setPolicies }: {
  policies: FederationPolicy[];
  setPolicies: React.Dispatch<React.SetStateAction<FederationPolicy[]>>;
}) {
  const categories = [...new Set(policies.map(p => p.category))];

  const updatePolicy = (id: string, value: boolean | number | string) => {
    setPolicies(prev => prev.map(p => p.id === id ? { ...p, value } : p));
  };

  const categoryIcons: Record<string, React.ElementType> = {
    Licences: Award,
    Inscriptions: Users,
    Compétitions: Star,
    Sécurité: Lock,
  };

  const categoryAccents: Record<string, string> = {
    Licences: 'blue',
    Inscriptions: 'teal',
    Compétitions: 'orange',
    Sécurité: 'red',
  };

  return (
    <div className="space-y-4">
      <p className="text-sm text-slate-500">Politiques globales de la fédération — licences, inscriptions, compétitions et sécurité.</p>
      {categories.map(cat => (
        <SectionCard key={cat} title={cat} icon={categoryIcons[cat] || Globe} accent={categoryAccents[cat] || 'blue'}>
          <div className="space-y-3">
            {policies.filter(p => p.category === cat).map(policy => (
              <div key={policy.id} className={`flex items-center justify-between gap-4 py-2.5 border-b border-slate-100 last:border-0 ${policy.locked ? 'opacity-60' : ''}`}>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-1.5">
                    <p className="text-sm font-medium text-slate-700">{policy.label}</p>
                    {policy.locked && <Lock size={11} className="text-slate-400" />}
                  </div>
                  <p className="text-xs text-slate-400 mt-0.5">{policy.description}</p>
                </div>
                <div className="flex-shrink-0">
                  {policy.type === 'toggle' ? (
                    <button
                      disabled={policy.locked}
                      onClick={() => !policy.locked && updatePolicy(policy.id, !policy.value)}
                      className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${policy.locked ? 'cursor-not-allowed' : 'cursor-pointer'} ${policy.value ? 'bg-emerald-100 text-emerald-700 hover:bg-emerald-200' : 'bg-slate-100 text-slate-500 hover:bg-slate-200'}`}>
                      {policy.value ? <ToggleRight size={14} /> : <ToggleLeft size={14} />}
                      {policy.value ? 'Activé' : 'Désactivé'}
                    </button>
                  ) : policy.type === 'select' ? (
                    <select disabled={policy.locked} value={policy.value as string} onChange={e => updatePolicy(policy.id, e.target.value)}
                      className="border border-slate-200 rounded-lg px-2 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-300 disabled:opacity-60 disabled:cursor-not-allowed">
                      {policy.options?.map(o => <option key={o} value={o}>{o}</option>)}
                    </select>
                  ) : (
                    <div className="flex items-center gap-1.5">
                      <input type="number" disabled={policy.locked} value={policy.value as number} onChange={e => updatePolicy(policy.id, +e.target.value)}
                        className="w-20 border border-slate-200 rounded-lg px-2 py-1.5 text-sm text-center focus:outline-none focus:ring-2 focus:ring-blue-300 disabled:opacity-60 disabled:cursor-not-allowed" />
                      {policy.unit && <span className="text-xs text-slate-400 whitespace-nowrap">{policy.unit}</span>}
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        </SectionCard>
      ))}
    </div>
  );
}

// ─── Main Page ─────────────────────────────────────────────────────────────────

export default function AdminFederationConfigPage() {
  useStaffGuard();
  const { showToast, toasts, removeToast } = useToast();
  const [activeTab, setActiveTab] = useState<Tab>('certification');
  const [saving, setSaving] = useState(false);

  const [certifications, setCertifications] = useState<CertificationLevel[]>(INITIAL_CERTIFICATIONS);
  const [scoringRules, setScoringRules] = useState<ScoringRule[]>(INITIAL_SCORING_RULES);
  const [tatamis, setTatamis] = useState<TatamiConfig[]>(INITIAL_TATAMIS);
  const [policies, setPolicies] = useState<FederationPolicy[]>(INITIAL_POLICIES);

  const handleSave = useCallback(async () => {
    setSaving(true);
    await new Promise(r => setTimeout(r, 800));
    setSaving(false);
    showToast('Configuration enregistrée avec succès', 'success');
  }, [showToast]);

  const tabs: { key: Tab; label: string; icon: React.ElementType; count?: number }[] = [
    { key: 'certification', label: 'Niveaux de Certification', icon: Award, count: certifications.length },
    { key: 'scoring', label: 'Règles de Scoring', icon: Sliders, count: scoringRules.length },
    { key: 'tatami', label: 'Configuration Tatamis', icon: LayoutGrid, count: tatamis.length },
    { key: 'policies', label: 'Politiques Fédérales', icon: Globe, count: policies.length },
  ];

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <div className="max-w-5xl mx-auto px-4 py-6">
        {/* Header */}
        <div className="flex items-start justify-between mb-6">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <div className="w-8 h-8 rounded-lg bg-[#1e3a5f] flex items-center justify-center">
                <Shield size={16} className="text-white" />
              </div>
              <h1 className="text-xl font-bold text-slate-800">Configuration Admin — Fédération</h1>
            </div>
            <p className="text-sm text-slate-500 ml-10">Niveaux de certification · Règles de scoring · Tatamis · Politiques fédérales</p>
          </div>
          <button
            onClick={handleSave}
            disabled={saving}
            className="flex items-center gap-2 px-4 py-2 bg-[#1e3a5f] text-white rounded-lg text-sm font-medium hover:bg-[#0f2340] transition-colors disabled:opacity-60"
          >
            {saving ? <RefreshCw size={14} className="animate-spin" /> : <Save size={14} />}
            {saving ? 'Enregistrement…' : 'Enregistrer tout'}
          </button>
        </div>

        {/* Info banner */}
        <div className="flex items-start gap-2.5 bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 mb-5">
          <AlertCircle size={15} className="text-amber-600 mt-0.5 flex-shrink-0" />
          <p className="text-xs text-amber-700">
            Ces paramètres s&apos;appliquent à l&apos;ensemble de la fédération. Certaines politiques marquées <Lock size={10} className="inline" /> sont verrouillées pour des raisons de conformité réglementaire.
          </p>
        </div>

        {/* Tabs */}
        <div className="flex flex-wrap gap-1.5 mb-5 bg-white border border-slate-200 rounded-xl p-1.5">
          {tabs.map(tab => (
            <TabButton key={tab.key} active={activeTab === tab.key} onClick={() => setActiveTab(tab.key)} icon={tab.icon} label={tab.label} count={tab.count} />
          ))}
        </div>

        {/* Tab content */}
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          {activeTab === 'certification' && <CertificationTab certs={certifications} setCerts={setCertifications} />}
          {activeTab === 'scoring' && <ScoringTab rules={scoringRules} setRules={setScoringRules} />}
          {activeTab === 'tatami' && <TatamiTab tatamis={tatamis} setTatamis={setTatamis} />}
          {activeTab === 'policies' && <PoliciesTab policies={policies} setPolicies={setPolicies} />}
        </div>
      </div>
    </div>
  );
}
