'use client';
import React, { useState, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { ToastContainer, useToast } from '@/components/ui/Toast';
import { useStaffGuard } from '@/hooks/useStaffGuard';
import { BookOpen, Award, Layers, Shield, Save, Plus, Trash2, Edit3, Check, X, ChevronDown, ChevronUp, ToggleLeft, ToggleRight, RefreshCw, Star, Swords, Activity, Settings2, Info, Lock,  } from 'lucide-react';
import Icon from '@/components/ui/AppIcon';
import CompetitionRuleProfilesPanel from '@/components/CompetitionRuleProfilesPanel';
import { WT_RULE_PROFILE_SEEDS } from '@/lib/competitionRuleProfiles';


export const dynamic = 'force-dynamic';

// ─── Types ────────────────────────────────────────────────────────────────────

type Tab = 'competition-rules' | 'wt-rules' | 'belt-grades' | 'disciplines' | 'refereeing';

interface CompetitionRule {
  id: string;
  category: string;
  title: string;
  description: string;
  discipline: 'Kyorugi' | 'Poomsae' | 'Casse' | 'Général';
  is_mandatory: boolean;
  applies_to: string[];
  order_index: number;
}

interface BeltGrade {
  id: string;
  code: string;
  label: string;
  color: string;
  hex: string;
  order: number;
  min_age: number;
  min_months_since_last: number;
  required_techniques: string[];
  exam_required: boolean;
  competition_eligible: boolean;
  description: string;
}

interface DisciplineCategory {
  id: string;
  discipline: 'Kyorugi' | 'Poomsae' | 'Casse';
  name: string;
  gender: 'Masculin' | 'Féminin' | 'Mixte';
  age_group: string;
  weight_min: number | null;
  weight_max: number | null;
  belt_min: string;
  belt_max: string;
  bracket_type: string;
  max_participants: number;
  is_active: boolean;
}

interface RefereeingParam {
  id: string;
  discipline: 'Kyorugi' | 'Poomsae' | 'Casse' | 'Général';
  category: string;
  key: string;
  label: string;
  description: string;
  type: 'number' | 'boolean' | 'select';
  value: number | boolean | string;
  unit?: string;
  options?: string[];
  locked: boolean;
}

// ─── Initial Data ─────────────────────────────────────────────────────────────

const INITIAL_RULES: CompetitionRule[] = [
  { id: 'r-1', category: 'Équipement', title: 'Protège-corps homologué obligatoire', description: 'Tout athlète Kyorugi doit porter un protège-corps homologué WT lors des combats officiels.', discipline: 'Kyorugi', is_mandatory: true, applies_to: ['Senior', 'Junior', 'Cadet'], order_index: 1 },
  { id: 'r-2', category: 'Équipement', title: 'Casque homologué obligatoire', description: 'Le casque doit être homologué World Taekwondo et en bon état.', discipline: 'Kyorugi', is_mandatory: true, applies_to: ['Senior', 'Junior', 'Cadet', 'Benjamin', 'Minime'], order_index: 2 },
  { id: 'r-3', category: 'Médical', title: 'Certificat médical de moins de 3 mois', description: 'Un certificat médical de non contre-indication à la pratique compétitive doit être fourni.', discipline: 'Général', is_mandatory: true, applies_to: ['Tous'], order_index: 3 },
  { id: 'r-4', category: 'Licence', title: 'Licence fédérale valide', description: 'L\'athlète doit être titulaire d\'une licence fédérale en cours de validité à la date de la compétition.', discipline: 'Général', is_mandatory: true, applies_to: ['Tous'], order_index: 4 },
  { id: 'r-5', category: 'Conduite', title: 'Respect du code de conduite', description: 'Tout comportement antisportif entraîne une disqualification immédiate.', discipline: 'Général', is_mandatory: true, applies_to: ['Tous'], order_index: 5 },
  { id: 'r-6', category: 'Technique', title: 'Tenue Dobok réglementaire', description: 'Le Dobok doit être blanc, propre et aux couleurs de la fédération ou du club affilié.', discipline: 'Poomsae', is_mandatory: true, applies_to: ['Tous'], order_index: 6 },
  { id: 'r-7', category: 'Inscription', title: 'Délai d\'inscription respecté', description: 'Toute inscription doit être soumise avant la date limite fixée par l\'organisateur.', discipline: 'Général', is_mandatory: true, applies_to: ['Tous'], order_index: 7 },
  { id: 'r-8', category: 'Équipement', title: 'Planches homologuées pour la Casse', description: 'Les planches utilisées doivent être homologuées par la fédération (épaisseur et matière conformes).', discipline: 'Casse', is_mandatory: true, applies_to: ['Tous'], order_index: 8 },
];

const INITIAL_BELTS: BeltGrade[] = [
  { id: 'b-1', code: '10e', label: '10e Kup — Ceinture Blanche', color: 'Blanche', hex: '#f8fafc', order: 1, min_age: 5, min_months_since_last: 0, required_techniques: ['Chagi de base', 'Chagi frontal'], exam_required: false, competition_eligible: false, description: 'Grade d\'entrée, découverte des bases du Taekwondo.' },
  { id: 'b-2', code: '9e', label: '9e Kup — Ceinture Jaune', color: 'Jaune', hex: '#fde047', order: 2, min_age: 6, min_months_since_last: 3, required_techniques: ['Taegeuk 1 Jang', 'Ap Chagi', 'Dollyo Chagi'], exam_required: true, competition_eligible: false, description: 'Première progression, introduction aux formes.' },
  { id: 'b-3', code: '8e', label: '8e Kup — Ceinture Orange', color: 'Orange', hex: '#fb923c', order: 3, min_age: 6, min_months_since_last: 3, required_techniques: ['Taegeuk 2 Jang', 'Yeop Chagi'], exam_required: true, competition_eligible: false, description: 'Consolidation des techniques de base.' },
  { id: 'b-4', code: '7e', label: '7e Kup — Ceinture Verte', color: 'Verte', hex: '#4ade80', order: 4, min_age: 7, min_months_since_last: 4, required_techniques: ['Taegeuk 3 Jang', 'Naeryo Chagi'], exam_required: true, competition_eligible: true, description: 'Éligible aux compétitions régionales.' },
  { id: 'b-5', code: '6e', label: '6e Kup — Ceinture Bleue', color: 'Bleue', hex: '#60a5fa', order: 5, min_age: 8, min_months_since_last: 4, required_techniques: ['Taegeuk 4 Jang', 'Bandal Chagi'], exam_required: true, competition_eligible: true, description: 'Maîtrise des techniques intermédiaires.' },
  { id: 'b-6', code: '5e', label: '5e Kup — Ceinture Bleue Foncée', color: 'Bleue Foncée', hex: '#3b82f6', order: 6, min_age: 9, min_months_since_last: 5, required_techniques: ['Taegeuk 5 Jang', 'Twio Chagi'], exam_required: true, competition_eligible: true, description: 'Progression vers les grades avancés.' },
  { id: 'b-7', code: '4e', label: '4e Kup — Ceinture Rouge', color: 'Rouge', hex: '#f87171', order: 7, min_age: 10, min_months_since_last: 5, required_techniques: ['Taegeuk 6 Jang', 'Huryeo Chagi'], exam_required: true, competition_eligible: true, description: 'Techniques avancées et combinaisons.' },
  { id: 'b-8', code: '3e', label: '3e Kup — Ceinture Rouge Foncée', color: 'Rouge Foncée', hex: '#dc2626', order: 8, min_age: 11, min_months_since_last: 6, required_techniques: ['Taegeuk 7 Jang', 'Momdollyo Chagi'], exam_required: true, competition_eligible: true, description: 'Préparation à la ceinture noire.' },
  { id: 'b-9', code: '2e', label: '2e Kup — Ceinture Noire & Rouge', color: 'Noire & Rouge', hex: '#7c3aed', order: 9, min_age: 12, min_months_since_last: 6, required_techniques: ['Taegeuk 8 Jang', 'Casse 1 planche'], exam_required: true, competition_eligible: true, description: 'Avant-dernier grade avant la ceinture noire.' },
  { id: 'b-10', code: '1er Dan', label: '1er Dan — Ceinture Noire', color: 'Noire', hex: '#1e293b', order: 10, min_age: 14, min_months_since_last: 12, required_techniques: ['Koryo', 'Casse 2 planches', 'Combat libre'], exam_required: true, competition_eligible: true, description: 'Premier Dan, grade de référence national.' },
  { id: 'b-11', code: '2e Dan', label: '2e Dan — Ceinture Noire', color: 'Noire 2 Dan', hex: '#0f172a', order: 11, min_age: 16, min_months_since_last: 24, required_techniques: ['Keumgang', 'Casse 3 planches', 'Poomsae imposé'], exam_required: true, competition_eligible: true, description: 'Deuxième Dan, accès aux compétitions seniors.' },
];

const INITIAL_CATEGORIES: DisciplineCategory[] = [
  { id: 'dc-1', discipline: 'Kyorugi', name: 'Pupille Masculin -25kg', gender: 'Masculin', age_group: 'Pupille', weight_min: null, weight_max: 25, belt_min: '7e', belt_max: '1er Dan', bracket_type: 'Élimination directe', max_participants: 16, is_active: true },
  { id: 'dc-2', discipline: 'Kyorugi', name: 'Cadet Masculin -45kg', gender: 'Masculin', age_group: 'Cadet', weight_min: null, weight_max: 45, belt_min: '5e', belt_max: '2e Dan', bracket_type: 'Élimination directe', max_participants: 32, is_active: true },
  { id: 'dc-3', discipline: 'Kyorugi', name: 'Senior Féminin -49kg', gender: 'Féminin', age_group: 'Senior', weight_min: null, weight_max: 49, belt_min: '1er Dan', belt_max: '9e Dan', bracket_type: 'Élimination directe', max_participants: 32, is_active: true },
  { id: 'dc-4', discipline: 'Poomsae', name: 'Individuel Junior Masculin', gender: 'Masculin', age_group: 'Junior', weight_min: null, weight_max: null, belt_min: '4e', belt_max: '9e Dan', bracket_type: 'Round Robin + Finale', max_participants: 24, is_active: true },
  { id: 'dc-5', discipline: 'Poomsae', name: 'Paire Mixte Senior', gender: 'Mixte', age_group: 'Senior', weight_min: null, weight_max: null, belt_min: '1er Dan', belt_max: '9e Dan', bracket_type: 'Round Robin + Finale', max_participants: 16, is_active: true },
  { id: 'dc-6', discipline: 'Casse', name: 'Casse Masculin Senior', gender: 'Masculin', age_group: 'Senior', weight_min: null, weight_max: null, belt_min: '1er Dan', belt_max: '9e Dan', bracket_type: 'Élimination directe', max_participants: 20, is_active: true },
];

const INITIAL_REFEREEING: RefereeingParam[] = [
  // Kyorugi — Temps
  { id: 'rp-1', discipline: 'Kyorugi', category: 'Temps', key: 'round_duration', label: 'Durée d\'un round', description: 'Durée en secondes de chaque round de combat Kyorugi.', type: 'number', value: 120, unit: 'sec', locked: false },
  { id: 'rp-2', discipline: 'Kyorugi', category: 'Temps', key: 'num_rounds', label: 'Nombre de rounds', description: 'Nombre de rounds par combat.', type: 'number', value: 3, unit: 'rounds', locked: false },
  { id: 'rp-3', discipline: 'Kyorugi', category: 'Temps', key: 'break_duration', label: 'Pause entre rounds', description: 'Durée de la pause entre chaque round.', type: 'number', value: 60, unit: 'sec', locked: false },
  // Kyorugi — Scoring
  { id: 'rp-4', discipline: 'Kyorugi', category: 'Scoring', key: 'body_kick_pts', label: 'Points — Coup corps', description: 'Profil WT actuel : coup de pied au corps.', type: 'number', value: 2, unit: 'pts', locked: false },
  { id: 'rp-5', discipline: 'Kyorugi', category: 'Scoring', key: 'head_kick_pts', label: 'Points — Coup tête', description: 'Points attribués pour un coup de pied à la tête.', type: 'number', value: 3, unit: 'pts', locked: false },
  { id: 'rp-6', discipline: 'Kyorugi', category: 'Scoring', key: 'spin_body_pts', label: 'Points — Tournant corps', description: 'Profil WT actuel : coup de pied tournant au corps.', type: 'number', value: 4, unit: 'pts', locked: false },
  { id: 'rp-7', discipline: 'Kyorugi', category: 'Scoring', key: 'spin_head_pts', label: 'Points — Tournant tête', description: 'Profil WT actuel : coup de pied tournant à la tête.', type: 'number', value: 6, unit: 'pts', locked: false },
  // Kyorugi — Pénalités
  { id: 'rp-8', discipline: 'Kyorugi', category: 'Pénalités', key: 'gam_jeom_threshold', label: 'Seuil Gam-Jeom → Point', description: 'Nombre de Gam-Jeom adverses pour obtenir un point.', type: 'number', value: 1, unit: 'GJ', locked: false },
  { id: 'rp-9', discipline: 'Kyorugi', category: 'Pénalités', key: 'kyong_go_threshold', label: 'Kyong-Go → Gam-Jeom', description: 'Nombre de Kyong-Go pour convertir en Gam-Jeom.', type: 'number', value: 2, unit: 'KG', locked: false },
  // Kyorugi — Équipement
  { id: 'rp-10', discipline: 'Kyorugi', category: 'Équipement', key: 'pss_enabled', label: 'Système PSS activé', description: 'Activer le scoring électronique PSS (Daedo/KPNP).', type: 'boolean', value: true, locked: false },
  { id: 'rp-11', discipline: 'Kyorugi', category: 'Équipement', key: 'video_review', label: 'Vidéo-arbitrage activé', description: 'Autoriser les demandes de vidéo-arbitrage.', type: 'boolean', value: true, locked: false },
  // Poomsae — Jury
  { id: 'rp-12', discipline: 'Poomsae', category: 'Jury', key: 'num_judges', label: 'Nombre de juges', description: 'Nombre de juges pour l\'évaluation Poomsae.', type: 'number', value: 5, unit: 'juges', locked: false },
  { id: 'rp-13', discipline: 'Poomsae', category: 'Jury', key: 'drop_min_max', label: 'Supprimer min/max', description: 'Supprimer la note la plus haute et la plus basse avant calcul.', type: 'boolean', value: true, locked: false },
  // Poomsae — Notation
  { id: 'rp-14', discipline: 'Poomsae', category: 'Notation', key: 'accuracy_max', label: 'Note max — Précision (reconnu)', description: 'Barème WT reconnu; le freestyle utilise un autre barème dans les profils WT.', type: 'number', value: 4.0, unit: '/4.0', locked: false },
  { id: 'rp-15', discipline: 'Poomsae', category: 'Notation', key: 'presentation_max', label: 'Note max — Présentation (reconnu)', description: 'Barème WT reconnu; le freestyle utilise un autre barème dans les profils WT.', type: 'number', value: 6.0, unit: '/6.0', locked: false },
  // Casse — Règles
  { id: 'rp-16', discipline: 'Casse', category: 'Règles', key: 'max_attempts', label: 'Tentatives max', description: 'Nombre maximum de tentatives par brise.', type: 'number', value: 3, unit: 'essais', locked: false },
  { id: 'rp-17', discipline: 'Casse', category: 'Règles', key: 'difficulty_multiplier', label: 'Multiplicateur difficulté', description: 'Coefficient appliqué selon le niveau de difficulté.', type: 'number', value: 1.5, unit: 'x', locked: false },
  // Général — Arbitres
  { id: 'rp-18', discipline: 'Général', category: 'Arbitres', key: 'min_referee_grade', label: 'Grade arbitre minimum', description: 'Grade minimum requis pour arbitrer en compétition officielle.', type: 'select', value: 'Grade 2', options: ['Grade 1', 'Grade 2', 'Grade 3', 'WT'], locked: false },
  { id: 'rp-19', discipline: 'Général', category: 'Arbitres', key: 'protest_window_min', label: 'Fenêtre de réclamation', description: 'Durée en minutes pour déposer une réclamation après un résultat.', type: 'number', value: 15, unit: 'min', locked: false },
  { id: 'rp-20', discipline: 'Général', category: 'Arbitres', key: 'max_protests_per_team', label: 'Réclamations max par équipe', description: 'Nombre maximum de réclamations par équipe par compétition.', type: 'number', value: 2, unit: 'réclamations', locked: false },
];

const DISCIPLINES = ['Kyorugi', 'Poomsae', 'Casse', 'Général'] as const;
const DISC_COLORS: Record<string, string> = {
  Kyorugi: 'bg-red-100 text-red-700 border-red-200',
  Poomsae: 'bg-blue-100 text-blue-700 border-blue-200',
  Casse: 'bg-amber-100 text-amber-700 border-amber-200',
  Général: 'bg-slate-100 text-slate-700 border-slate-200',
};
const DISC_DOT: Record<string, string> = {
  Kyorugi: 'bg-red-500',
  Poomsae: 'bg-blue-500',
  Casse: 'bg-amber-500',
  Général: 'bg-slate-400',
};

// ─── Shared UI ────────────────────────────────────────────────────────────────

function TabButton({ active, onClick, icon: Icon, label, count }: {
  active: boolean; onClick: () => void; icon: React.ElementType; label: string; count?: number;
}) {
  return (
    <button
      onClick={onClick}
      className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold transition-all ${
        active
          ? 'bg-[#1e3a5f] text-white shadow-md'
          : 'text-slate-500 hover:bg-slate-100 hover:text-slate-700'
      }`}
    >
      <Icon size={15} />
      <span>{label}</span>
      {count !== undefined && (
        <span className={`text-xs px-1.5 py-0.5 rounded-full font-bold ${active ? 'bg-white/20 text-white' : 'bg-slate-200 text-slate-500'}`}>
          {count}
        </span>
      )}
    </button>
  );
}

function SectionCard({ title, icon: Icon, children, accent = 'blue' }: {
  title: string; icon: React.ElementType; children: React.ReactNode; accent?: string;
}) {
  const map: Record<string, string> = {
    blue: 'border-l-[#1e3a5f]',
    red: 'border-l-red-500',
    amber: 'border-l-amber-500',
    violet: 'border-l-violet-500',
    teal: 'border-l-teal-500',
    slate: 'border-l-slate-400',
  };
  return (
    <div className={`bg-white rounded-2xl border border-slate-200 border-l-4 ${map[accent] || map.blue} shadow-sm overflow-hidden`}>
      <div className="flex items-center gap-2.5 px-5 py-3.5 border-b border-slate-100">
        <Icon size={16} className="text-slate-500" />
        <h3 className="text-sm font-semibold text-slate-700">{title}</h3>
      </div>
      <div className="p-5">{children}</div>
    </div>
  );
}

function DisciplineBadge({ discipline }: { discipline: string }) {
  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-semibold px-2 py-0.5 rounded-full border ${DISC_COLORS[discipline] || DISC_COLORS.Général}`}>
      <span className={`w-1.5 h-1.5 rounded-full ${DISC_DOT[discipline] || DISC_DOT.Général}`} />
      {discipline}
    </span>
  );
}

// ─── Competition Rules Tab ─────────────────────────────────────────────────────

function CompetitionRulesTab({ rules, setRules }: {
  rules: CompetitionRule[];
  setRules: React.Dispatch<React.SetStateAction<CompetitionRule[]>>;
}) {
  const [filterDisc, setFilterDisc] = useState<string>('Tous');
  const [filterCat, setFilterCat] = useState<string>('Tous');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [editId, setEditId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState<Partial<CompetitionRule>>({});
  const [showAdd, setShowAdd] = useState(false);
  const [newForm, setNewForm] = useState<Partial<CompetitionRule>>({
    discipline: 'Général', category: '', title: '', description: '', is_mandatory: true, applies_to: ['Tous'],
  });

  const categories = Array.from(new Set(rules.map(r => r.category)));
  const filtered = rules.filter(r =>
    (filterDisc === 'Tous' || r.discipline === filterDisc) &&
    (filterCat === 'Tous' || r.category === filterCat)
  );

  const startEdit = (rule: CompetitionRule) => {
    setEditId(rule.id);
    setEditForm({ ...rule });
  };
  const saveEdit = () => {
    setRules(prev => prev.map(r => r.id === editId ? { ...r, ...editForm } as CompetitionRule : r));
    setEditId(null);
  };
  const deleteRule = (id: string) => setRules(prev => prev.filter(r => r.id !== id));
  const addRule = () => {
    if (!newForm.title?.trim()) return;
    const rule: CompetitionRule = {
      id: `r-${Date.now()}`,
      category: newForm.category || 'Général',
      title: newForm.title || '',
      description: newForm.description || '',
      discipline: (newForm.discipline as CompetitionRule['discipline']) || 'Général',
      is_mandatory: newForm.is_mandatory ?? true,
      applies_to: newForm.applies_to || ['Tous'],
      order_index: rules.length + 1,
    };
    setRules(prev => [...prev, rule]);
    setShowAdd(false);
    setNewForm({ discipline: 'Général', category: '', title: '', description: '', is_mandatory: true, applies_to: ['Tous'] });
  };

  return (
    <div className="space-y-5">
      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-1.5 bg-white border border-slate-200 rounded-xl px-3 py-1.5">
          <span className="text-xs text-slate-400 font-medium">Discipline :</span>
          {['Tous', ...DISCIPLINES].map(d => (
            <button key={d} onClick={() => setFilterDisc(d)}
              className={`text-xs px-2.5 py-1 rounded-lg font-semibold transition-all ${filterDisc === d ? 'bg-[#1e3a5f] text-white' : 'text-slate-500 hover:bg-slate-100'}`}>
              {d}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-1.5 bg-white border border-slate-200 rounded-xl px-3 py-1.5">
          <span className="text-xs text-slate-400 font-medium">Catégorie :</span>
          {['Tous', ...categories].map(c => (
            <button key={c} onClick={() => setFilterCat(c)}
              className={`text-xs px-2.5 py-1 rounded-lg font-semibold transition-all ${filterCat === c ? 'bg-[#1e3a5f] text-white' : 'text-slate-500 hover:bg-slate-100'}`}>
              {c}
            </button>
          ))}
        </div>
        <button onClick={() => setShowAdd(true)}
          className="ml-auto flex items-center gap-1.5 bg-[#1e3a5f] text-white text-xs font-semibold px-3.5 py-2 rounded-xl hover:bg-[#162d4a] transition-colors">
          <Plus size={13} /> Ajouter une règle
        </button>
      </div>

      {/* Add form */}
      {showAdd && (
        <div className="bg-blue-50 border border-blue-200 rounded-2xl p-5 space-y-3">
          <p className="text-sm font-semibold text-[#1e3a5f]">Nouvelle règle</p>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs text-slate-500 font-medium mb-1 block">Titre *</label>
              <input value={newForm.title || ''} onChange={e => setNewForm(p => ({ ...p, title: e.target.value }))}
                className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-300" placeholder="Titre de la règle" />
            </div>
            <div>
              <label className="text-xs text-slate-500 font-medium mb-1 block">Catégorie</label>
              <input value={newForm.category || ''} onChange={e => setNewForm(p => ({ ...p, category: e.target.value }))}
                className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-300" placeholder="ex: Équipement, Médical…" />
            </div>
            <div>
              <label className="text-xs text-slate-500 font-medium mb-1 block">Discipline</label>
              <select value={newForm.discipline || 'Général'} onChange={e => setNewForm(p => ({ ...p, discipline: e.target.value as CompetitionRule['discipline'] }))}
                className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-300 bg-white">
                {DISCIPLINES.map(d => <option key={d} value={d}>{d}</option>)}
              </select>
            </div>
            <div className="flex items-center gap-2 pt-5">
              <button onClick={() => setNewForm(p => ({ ...p, is_mandatory: !p.is_mandatory }))}
                className={`transition-colors ${newForm.is_mandatory ? 'text-[#1e3a5f]' : 'text-slate-300'}`}>
                {newForm.is_mandatory ? <ToggleRight size={26} /> : <ToggleLeft size={26} />}
              </button>
              <span className="text-sm text-slate-600">Obligatoire</span>
            </div>
          </div>
          <div>
            <label className="text-xs text-slate-500 font-medium mb-1 block">Description</label>
            <textarea value={newForm.description || ''} onChange={e => setNewForm(p => ({ ...p, description: e.target.value }))} rows={2}
              className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-300 resize-none" placeholder="Description détaillée de la règle…" />
          </div>
          <div className="flex gap-2 justify-end">
            <button onClick={() => setShowAdd(false)} className="text-xs px-3 py-1.5 rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-50">Annuler</button>
            <button onClick={addRule} className="text-xs px-3 py-1.5 rounded-lg bg-[#1e3a5f] text-white hover:bg-[#162d4a] font-semibold">Ajouter</button>
          </div>
        </div>
      )}

      {/* Rules list */}
      <div className="space-y-2">
        {filtered.map(rule => (
          <div key={rule.id} className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            {editId === rule.id ? (
              <div className="p-4 space-y-3 bg-amber-50">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs text-slate-500 font-medium mb-1 block">Titre</label>
                    <input value={editForm.title || ''} onChange={e => setEditForm(p => ({ ...p, title: e.target.value }))}
                      className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-300" />
                  </div>
                  <div>
                    <label className="text-xs text-slate-500 font-medium mb-1 block">Catégorie</label>
                    <input value={editForm.category || ''} onChange={e => setEditForm(p => ({ ...p, category: e.target.value }))}
                      className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-300" />
                  </div>
                  <div>
                    <label className="text-xs text-slate-500 font-medium mb-1 block">Discipline</label>
                    <select value={editForm.discipline || 'Général'} onChange={e => setEditForm(p => ({ ...p, discipline: e.target.value as CompetitionRule['discipline'] }))}
                      className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-300 bg-white">
                      {DISCIPLINES.map(d => <option key={d} value={d}>{d}</option>)}
                    </select>
                  </div>
                  <div className="flex items-center gap-2 pt-5">
                    <button onClick={() => setEditForm(p => ({ ...p, is_mandatory: !p.is_mandatory }))}
                      className={`transition-colors ${editForm.is_mandatory ? 'text-[#1e3a5f]' : 'text-slate-300'}`}>
                      {editForm.is_mandatory ? <ToggleRight size={26} /> : <ToggleLeft size={26} />}
                    </button>
                    <span className="text-sm text-slate-600">Obligatoire</span>
                  </div>
                </div>
                <div>
                  <label className="text-xs text-slate-500 font-medium mb-1 block">Description</label>
                  <textarea value={editForm.description || ''} onChange={e => setEditForm(p => ({ ...p, description: e.target.value }))} rows={2}
                    className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-300 resize-none" />
                </div>
                <div className="flex gap-2 justify-end">
                  <button onClick={() => setEditId(null)} className="text-xs px-3 py-1.5 rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-50"><X size={12} className="inline mr-1" />Annuler</button>
                  <button onClick={saveEdit} className="text-xs px-3 py-1.5 rounded-lg bg-[#1e3a5f] text-white hover:bg-[#162d4a] font-semibold"><Check size={12} className="inline mr-1" />Enregistrer</button>
                </div>
              </div>
            ) : (
              <div>
                <div className="flex items-center gap-3 px-4 py-3 cursor-pointer hover:bg-slate-50 transition-colors"
                  onClick={() => setExpandedId(expandedId === rule.id ? null : rule.id)}>
                  <div className="flex-1 flex items-center gap-3 min-w-0">
                    <span className={`shrink-0 text-xs font-bold px-2 py-0.5 rounded-full ${rule.is_mandatory ? 'bg-red-100 text-red-600' : 'bg-slate-100 text-slate-500'}`}>
                      {rule.is_mandatory ? 'Obligatoire' : 'Recommandé'}
                    </span>
                    <DisciplineBadge discipline={rule.discipline} />
                    <span className="text-xs text-slate-400 font-medium shrink-0">{rule.category}</span>
                    <span className="text-sm font-semibold text-slate-800 truncate">{rule.title}</span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button onClick={e => { e.stopPropagation(); startEdit(rule); }}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-[#1e3a5f] hover:bg-blue-50 transition-colors"><Edit3 size={13} /></button>
                    <button onClick={e => { e.stopPropagation(); deleteRule(rule.id); }}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-red-500 hover:bg-red-50 transition-colors"><Trash2 size={13} /></button>
                    {expandedId === rule.id ? <ChevronUp size={14} className="text-slate-400" /> : <ChevronDown size={14} className="text-slate-400" />}
                  </div>
                </div>
                {expandedId === rule.id && (
                  <div className="px-4 pb-4 pt-1 border-t border-slate-100 bg-slate-50/50">
                    <p className="text-sm text-slate-600 leading-relaxed">{rule.description}</p>
                    {rule.applies_to.length > 0 && (
                      <div className="flex items-center gap-2 mt-2">
                        <span className="text-xs text-slate-400">S'applique à :</span>
                        {rule.applies_to.map(a => (
                          <span key={a} className="text-xs bg-slate-100 text-slate-600 px-2 py-0.5 rounded-full">{a}</span>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        ))}
        {filtered.length === 0 && (
          <div className="text-center py-10 text-slate-400">
            <BookOpen size={32} className="mx-auto mb-2 opacity-40" />
            <p className="text-sm">Aucune règle pour ces filtres.</p>
          </div>
        )}
      </div>
    </div>
  );
}

// ─── Belt Grades Tab ───────────────────────────────────────────────────────────

function BeltGradesTab({ belts, setBelts }: {
  belts: BeltGrade[];
  setBelts: React.Dispatch<React.SetStateAction<BeltGrade[]>>;
}) {
  const [editId, setEditId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState<Partial<BeltGrade>>({});

  const startEdit = (b: BeltGrade) => { setEditId(b.id); setEditForm({ ...b }); };
  const saveEdit = () => {
    setBelts(prev => prev.map(b => b.id === editId ? { ...b, ...editForm } as BeltGrade : b));
    setEditId(null);
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between mb-1">
        <p className="text-xs text-slate-500">Gérez les grades de ceinture, conditions de passage et éligibilité compétition.</p>
        <span className="text-xs text-slate-400 font-medium">{belts.length} grades configurés</span>
      </div>
      <div className="space-y-2">
        {belts.map(belt => (
          <div key={belt.id} className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            {editId === belt.id ? (
              <div className="p-4 space-y-3 bg-amber-50">
                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <label className="text-xs text-slate-500 font-medium mb-1 block">Code</label>
                    <input value={editForm.code || ''} onChange={e => setEditForm(p => ({ ...p, code: e.target.value }))}
                      className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-300" />
                  </div>
                  <div className="col-span-2">
                    <label className="text-xs text-slate-500 font-medium mb-1 block">Libellé</label>
                    <input value={editForm.label || ''} onChange={e => setEditForm(p => ({ ...p, label: e.target.value }))}
                      className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-300" />
                  </div>
                  <div>
                    <label className="text-xs text-slate-500 font-medium mb-1 block">Âge min</label>
                    <input type="number" value={editForm.min_age ?? ''} onChange={e => setEditForm(p => ({ ...p, min_age: +e.target.value }))}
                      className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-300" />
                  </div>
                  <div>
                    <label className="text-xs text-slate-500 font-medium mb-1 block">Délai min (mois)</label>
                    <input type="number" value={editForm.min_months_since_last ?? ''} onChange={e => setEditForm(p => ({ ...p, min_months_since_last: +e.target.value }))}
                      className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-300" />
                  </div>
                  <div>
                    <label className="text-xs text-slate-500 font-medium mb-1 block">Couleur hex</label>
                    <input type="color" value={editForm.hex || '#000000'} onChange={e => setEditForm(p => ({ ...p, hex: e.target.value }))}
                      className="w-full h-9 border border-slate-200 rounded-lg cursor-pointer" />
                  </div>
                </div>
                <div className="flex items-center gap-6">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input type="checkbox" checked={!!editForm.exam_required} onChange={e => setEditForm(p => ({ ...p, exam_required: e.target.checked }))}
                      className="rounded" />
                    <span className="text-sm text-slate-600">Examen requis</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input type="checkbox" checked={!!editForm.competition_eligible} onChange={e => setEditForm(p => ({ ...p, competition_eligible: e.target.checked }))}
                      className="rounded" />
                    <span className="text-sm text-slate-600">Éligible compétition</span>
                  </label>
                </div>
                <div>
                  <label className="text-xs text-slate-500 font-medium mb-1 block">Description</label>
                  <input value={editForm.description || ''} onChange={e => setEditForm(p => ({ ...p, description: e.target.value }))}
                    className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-300" />
                </div>
                <div className="flex gap-2 justify-end">
                  <button onClick={() => setEditId(null)} className="text-xs px-3 py-1.5 rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-50"><X size={12} className="inline mr-1" />Annuler</button>
                  <button onClick={saveEdit} className="text-xs px-3 py-1.5 rounded-lg bg-[#1e3a5f] text-white hover:bg-[#162d4a] font-semibold"><Check size={12} className="inline mr-1" />Enregistrer</button>
                </div>
              </div>
            ) : (
              <div className="flex items-center gap-4 px-4 py-3">
                <div className="w-8 h-8 rounded-full border-2 border-slate-200 shrink-0 shadow-sm" style={{ backgroundColor: belt.hex }} />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs font-bold text-slate-500 bg-slate-100 px-2 py-0.5 rounded-full">{belt.code}</span>
                    <span className="text-sm font-semibold text-slate-800 truncate">{belt.label}</span>
                  </div>
                  <div className="flex items-center gap-3 mt-1 flex-wrap">
                    <span className="text-xs text-slate-400">Âge min : <strong className="text-slate-600">{belt.min_age} ans</strong></span>
                    <span className="text-xs text-slate-400">Délai : <strong className="text-slate-600">{belt.min_months_since_last} mois</strong></span>
                    {belt.exam_required && <span className="text-xs bg-violet-100 text-violet-700 px-2 py-0.5 rounded-full font-medium">Examen requis</span>}
                    {belt.competition_eligible
                      ? <span className="text-xs bg-green-100 text-green-700 px-2 py-0.5 rounded-full font-medium">Compétition ✓</span>
                      : <span className="text-xs bg-slate-100 text-slate-500 px-2 py-0.5 rounded-full font-medium">Hors compétition</span>}
                  </div>
                </div>
                <button onClick={() => startEdit(belt)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-[#1e3a5f] hover:bg-blue-50 transition-colors shrink-0"><Edit3 size={14} /></button>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

// ─── Discipline Categories Tab ─────────────────────────────────────────────────

function DisciplineCategoriesTab({ categories, setCategories }: {
  categories: DisciplineCategory[];
  setCategories: React.Dispatch<React.SetStateAction<DisciplineCategory[]>>;
}) {
  const [filterDisc, setFilterDisc] = useState<string>('Tous');
  const [editId, setEditId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState<Partial<DisciplineCategory>>({});
  const [showAdd, setShowAdd] = useState(false);
  const [newForm, setNewForm] = useState<Partial<DisciplineCategory>>({
    discipline: 'Kyorugi', name: '', gender: 'Masculin', age_group: 'Senior',
    weight_min: null, weight_max: null, belt_min: '1er Dan', belt_max: '9e Dan',
    bracket_type: 'Élimination directe', max_participants: 32, is_active: true,
  });

  const filtered = categories.filter(c => filterDisc === 'Tous' || c.discipline === filterDisc);

  const startEdit = (c: DisciplineCategory) => { setEditId(c.id); setEditForm({ ...c }); };
  const saveEdit = () => {
    setCategories(prev => prev.map(c => c.id === editId ? { ...c, ...editForm } as DisciplineCategory : c));
    setEditId(null);
  };
  const toggleActive = (id: string) => setCategories(prev => prev.map(c => c.id === id ? { ...c, is_active: !c.is_active } : c));
  const deleteCategory = (id: string) => setCategories(prev => prev.filter(c => c.id !== id));
  const addCategory = () => {
    if (!newForm.name?.trim()) return;
    const cat: DisciplineCategory = {
      id: `dc-${Date.now()}`,
      discipline: (newForm.discipline as DisciplineCategory['discipline']) || 'Kyorugi',
      name: newForm.name || '',
      gender: (newForm.gender as DisciplineCategory['gender']) || 'Masculin',
      age_group: newForm.age_group || 'Senior',
      weight_min: newForm.weight_min ?? null,
      weight_max: newForm.weight_max ?? null,
      belt_min: newForm.belt_min || '1er Dan',
      belt_max: newForm.belt_max || '9e Dan',
      bracket_type: newForm.bracket_type || 'Élimination directe',
      max_participants: newForm.max_participants || 32,
      is_active: newForm.is_active ?? true,
    };
    setCategories(prev => [...prev, cat]);
    setShowAdd(false);
  };

  const AGE_GROUPS = ['Pupille', 'Benjamin', 'Minime', 'Cadet', 'Junior', 'Senior', 'Vétéran'];
  const BRACKET_TYPES = ['Élimination directe', 'Double élimination', 'Round Robin', 'Round Robin + Finale'];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-1.5 bg-white border border-slate-200 rounded-xl px-3 py-1.5">
          <span className="text-xs text-slate-400 font-medium">Discipline :</span>
          {['Tous', 'Kyorugi', 'Poomsae', 'Casse'].map(d => (
            <button key={d} onClick={() => setFilterDisc(d)}
              className={`text-xs px-2.5 py-1 rounded-lg font-semibold transition-all ${filterDisc === d ? 'bg-[#1e3a5f] text-white' : 'text-slate-500 hover:bg-slate-100'}`}>
              {d}
            </button>
          ))}
        </div>
        <button onClick={() => setShowAdd(true)}
          className="ml-auto flex items-center gap-1.5 bg-[#1e3a5f] text-white text-xs font-semibold px-3.5 py-2 rounded-xl hover:bg-[#162d4a] transition-colors">
          <Plus size={13} /> Ajouter une catégorie
        </button>
      </div>

      {showAdd && (
        <div className="bg-blue-50 border border-blue-200 rounded-2xl p-5 space-y-3">
          <p className="text-sm font-semibold text-[#1e3a5f]">Nouvelle catégorie</p>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="text-xs text-slate-500 font-medium mb-1 block">Nom *</label>
              <input value={newForm.name || ''} onChange={e => setNewForm(p => ({ ...p, name: e.target.value }))}
                className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-300" placeholder="ex: Senior Masculin -68kg" />
            </div>
            <div>
              <label className="text-xs text-slate-500 font-medium mb-1 block">Discipline</label>
              <select value={newForm.discipline || 'Kyorugi'} onChange={e => setNewForm(p => ({ ...p, discipline: e.target.value as DisciplineCategory['discipline'] }))}
                className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-300 bg-white">
                {['Kyorugi', 'Poomsae', 'Casse'].map(d => <option key={d} value={d}>{d}</option>)}
              </select>
            </div>
            <div>
              <label className="text-xs text-slate-500 font-medium mb-1 block">Genre</label>
              <select value={newForm.gender || 'Masculin'} onChange={e => setNewForm(p => ({ ...p, gender: e.target.value as DisciplineCategory['gender'] }))}
                className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-300 bg-white">
                {['Masculin', 'Féminin', 'Mixte'].map(g => <option key={g} value={g}>{g}</option>)}
              </select>
            </div>
            <div>
              <label className="text-xs text-slate-500 font-medium mb-1 block">Groupe d'âge</label>
              <select value={newForm.age_group || 'Senior'} onChange={e => setNewForm(p => ({ ...p, age_group: e.target.value }))}
                className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-300 bg-white">
                {AGE_GROUPS.map(a => <option key={a} value={a}>{a}</option>)}
              </select>
            </div>
            <div>
              <label className="text-xs text-slate-500 font-medium mb-1 block">Poids max (kg)</label>
              <input type="number" value={newForm.weight_max ?? ''} onChange={e => setNewForm(p => ({ ...p, weight_max: e.target.value ? +e.target.value : null }))}
                className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-300" placeholder="ex: 68" />
            </div>
            <div>
              <label className="text-xs text-slate-500 font-medium mb-1 block">Participants max</label>
              <input type="number" value={newForm.max_participants ?? 32} onChange={e => setNewForm(p => ({ ...p, max_participants: +e.target.value }))}
                className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-300" />
            </div>
            <div>
              <label className="text-xs text-slate-500 font-medium mb-1 block">Format bracket</label>
              <select value={newForm.bracket_type || 'Élimination directe'} onChange={e => setNewForm(p => ({ ...p, bracket_type: e.target.value }))}
                className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-300 bg-white">
                {BRACKET_TYPES.map(b => <option key={b} value={b}>{b}</option>)}
              </select>
            </div>
          </div>
          <div className="flex gap-2 justify-end">
            <button onClick={() => setShowAdd(false)} className="text-xs px-3 py-1.5 rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-50">Annuler</button>
            <button onClick={addCategory} className="text-xs px-3 py-1.5 rounded-lg bg-[#1e3a5f] text-white hover:bg-[#162d4a] font-semibold">Ajouter</button>
          </div>
        </div>
      )}

      <div className="space-y-2">
        {filtered.map(cat => (
          <div key={cat.id} className={`bg-white border rounded-xl overflow-hidden transition-all ${cat.is_active ? 'border-slate-200' : 'border-slate-100 opacity-60'}`}>
            {editId === cat.id ? (
              <div className="p-4 space-y-3 bg-amber-50">
                <div className="grid grid-cols-3 gap-3">
                  <div className="col-span-2">
                    <label className="text-xs text-slate-500 font-medium mb-1 block">Nom</label>
                    <input value={editForm.name || ''} onChange={e => setEditForm(p => ({ ...p, name: e.target.value }))}
                      className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-300" />
                  </div>
                  <div>
                    <label className="text-xs text-slate-500 font-medium mb-1 block">Participants max</label>
                    <input type="number" value={editForm.max_participants ?? ''} onChange={e => setEditForm(p => ({ ...p, max_participants: +e.target.value }))}
                      className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-300" />
                  </div>
                  <div>
                    <label className="text-xs text-slate-500 font-medium mb-1 block">Format bracket</label>
                    <select value={editForm.bracket_type || ''} onChange={e => setEditForm(p => ({ ...p, bracket_type: e.target.value }))}
                      className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-300 bg-white">
                      {BRACKET_TYPES.map(b => <option key={b} value={b}>{b}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="text-xs text-slate-500 font-medium mb-1 block">Ceinture min</label>
                    <input value={editForm.belt_min || ''} onChange={e => setEditForm(p => ({ ...p, belt_min: e.target.value }))}
                      className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-300" />
                  </div>
                  <div>
                    <label className="text-xs text-slate-500 font-medium mb-1 block">Ceinture max</label>
                    <input value={editForm.belt_max || ''} onChange={e => setEditForm(p => ({ ...p, belt_max: e.target.value }))}
                      className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-300" />
                  </div>
                </div>
                <div className="flex gap-2 justify-end">
                  <button onClick={() => setEditId(null)} className="text-xs px-3 py-1.5 rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-50"><X size={12} className="inline mr-1" />Annuler</button>
                  <button onClick={saveEdit} className="text-xs px-3 py-1.5 rounded-lg bg-[#1e3a5f] text-white hover:bg-[#162d4a] font-semibold"><Check size={12} className="inline mr-1" />Enregistrer</button>
                </div>
              </div>
            ) : (
              <div className="flex items-center gap-4 px-4 py-3">
                <DisciplineBadge discipline={cat.discipline} />
                <div className="flex-1 min-w-0">
                  <span className="text-sm font-semibold text-slate-800">{cat.name}</span>
                  <div className="flex items-center gap-3 mt-0.5 flex-wrap">
                    <span className="text-xs text-slate-400">{cat.gender} · {cat.age_group}</span>
                    {cat.weight_max && <span className="text-xs text-slate-400">≤ {cat.weight_max} kg</span>}
                    <span className="text-xs text-slate-400">Ceinture : {cat.belt_min} → {cat.belt_max}</span>
                    <span className="text-xs text-slate-400">{cat.bracket_type}</span>
                    <span className="text-xs text-slate-400">Max {cat.max_participants} athlètes</span>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button onClick={() => toggleActive(cat.id)}
                    className={`transition-colors ${cat.is_active ? 'text-green-500' : 'text-slate-300'}`}>
                    {cat.is_active ? <ToggleRight size={24} /> : <ToggleLeft size={24} />}
                  </button>
                  <button onClick={() => startEdit(cat)}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-[#1e3a5f] hover:bg-blue-50 transition-colors"><Edit3 size={13} /></button>
                  <button onClick={() => deleteCategory(cat.id)}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-red-500 hover:bg-red-50 transition-colors"><Trash2 size={13} /></button>
                </div>
              </div>
            )}
          </div>
        ))}
        {filtered.length === 0 && (
          <div className="text-center py-10 text-slate-400">
            <Layers size={32} className="mx-auto mb-2 opacity-40" />
            <p className="text-sm">Aucune catégorie pour cette discipline.</p>
          </div>
        )}
      </div>
    </div>
  );
}

// ─── Refereeing Params Tab ─────────────────────────────────────────────────────

function RefereeingTab({ params, setParams }: {
  params: RefereeingParam[];
  setParams: React.Dispatch<React.SetStateAction<RefereeingParam[]>>;
}) {
  const [filterDisc, setFilterDisc] = useState<string>('Tous');

  const filtered = params.filter(p => filterDisc === 'Tous' || p.discipline === filterDisc);
  const grouped = filtered.reduce<Record<string, RefereeingParam[]>>((acc, p) => {
    const key = `${p.discipline} — ${p.category}`;
    if (!acc[key]) acc[key] = [];
    acc[key].push(p);
    return acc;
  }, {});

  const updateParam = useCallback((id: string, value: number | boolean | string) => {
    setParams(prev => prev.map(p => p.id === id ? { ...p, value } : p));
  }, [setParams]);

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-1.5 bg-white border border-slate-200 rounded-xl px-3 py-1.5 w-fit">
        <span className="text-xs text-slate-400 font-medium">Discipline :</span>
        {['Tous', ...DISCIPLINES].map(d => (
          <button key={d} onClick={() => setFilterDisc(d)}
            className={`text-xs px-2.5 py-1 rounded-lg font-semibold transition-all ${filterDisc === d ? 'bg-[#1e3a5f] text-white' : 'text-slate-500 hover:bg-slate-100'}`}>
            {d}
          </button>
        ))}
      </div>

      {Object.entries(grouped).map(([groupKey, groupParams]) => {
        const [disc] = groupKey.split(' — ');
        const accentMap: Record<string, string> = { Kyorugi: 'red', Poomsae: 'blue', Casse: 'amber', Général: 'slate' };
        const iconMap: Record<string, React.ElementType> = { Kyorugi: Swords, Poomsae: Star, Casse: Activity, Général: Shield };
        const GroupIcon = iconMap[disc] || Shield;
        return (
          <SectionCard key={groupKey} title={groupKey} icon={GroupIcon} accent={accentMap[disc] || 'slate'}>
            <div className="space-y-0 divide-y divide-slate-100">
              {groupParams.map(param => (
                <div key={param.id} className="flex items-start justify-between gap-4 py-3">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="text-sm font-semibold text-slate-700">{param.label}</p>
                      {param.locked && <Lock size={11} className="text-slate-400 shrink-0" />}
                    </div>
                    <p className="text-xs text-slate-400 mt-0.5 leading-relaxed">{param.description}</p>
                  </div>
                  <div className="shrink-0">
                    {param.type === 'boolean' ? (
                      <button
                        onClick={() => !param.locked && updateParam(param.id, !param.value)}
                        disabled={param.locked}
                        className={`transition-colors ${param.locked ? 'opacity-40 cursor-not-allowed' : ''} ${param.value ? 'text-[#1e3a5f]' : 'text-slate-300'}`}>
                        {param.value ? <ToggleRight size={28} /> : <ToggleLeft size={28} />}
                      </button>
                    ) : param.type === 'select' ? (
                      <select
                        value={param.value as string}
                        onChange={e => updateParam(param.id, e.target.value)}
                        disabled={param.locked}
                        className="border border-slate-200 rounded-lg px-2 py-1.5 text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-300 bg-white disabled:opacity-40">
                        {param.options?.map(o => <option key={o} value={o}>{o}</option>)}
                      </select>
                    ) : (
                      <div className="flex items-center gap-1.5">
                        <input
                          type="number"
                          value={param.value as number}
                          onChange={e => updateParam(param.id, +e.target.value)}
                          disabled={param.locked}
                          className="w-20 border border-slate-200 rounded-lg px-2 py-1.5 text-sm text-slate-700 text-right focus:outline-none focus:ring-2 focus:ring-blue-300 disabled:opacity-40" />
                        {param.unit && <span className="text-xs text-slate-400 font-medium">{param.unit}</span>}
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </SectionCard>
        );
      })}
    </div>
  );
}

// ─── Main Page ─────────────────────────────────────────────────────────────────

export default function FederationConfigCenterPage() {
  const { isLoading: authLoading } = useStaffGuard();
  const { toasts, addToast, removeToast } = useToast();
  const [activeTab, setActiveTab] = useState<Tab>('competition-rules');
  const [rules, setRules] = useState<CompetitionRule[]>(INITIAL_RULES);
  const [belts, setBelts] = useState<BeltGrade[]>(INITIAL_BELTS);
  const [categories, setCategories] = useState<DisciplineCategory[]>(INITIAL_CATEGORIES);
  const [params, setParams] = useState<RefereeingParam[]>(INITIAL_REFEREEING);
  const [saving, setSaving] = useState(false);

  const handleSave = useCallback(async () => {
    setSaving(true);
    await new Promise(r => setTimeout(r, 800));
    setSaving(false);
    addToast('Configuration enregistrée avec succès.', 'success');
  }, [addToast]);

  if (authLoading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="flex items-center gap-3 text-slate-500">
          <RefreshCw size={20} className="animate-spin" />
          <span className="text-sm font-medium">Chargement…</span>
        </div>
      </div>
    );
  }

  const TABS: { key: Tab; label: string; icon: React.ElementType; count: number }[] = [
    { key: 'competition-rules', label: 'Règlement Compétition', icon: BookOpen, count: rules.length },
    { key: 'wt-rules', label: 'Versions WT', icon: Shield, count: WT_RULE_PROFILE_SEEDS.length },
    { key: 'belt-grades', label: 'Grades Ceintures', icon: Award, count: belts.length },
    { key: 'disciplines', label: 'Catégories Disciplines', icon: Layers, count: categories.length },
    { key: 'refereeing', label: 'Paramètres Arbitrage', icon: Shield, count: params.length },
  ];

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <div className="max-w-6xl mx-auto px-4 py-8">
        {/* Header */}
        <div className="flex items-start justify-between mb-8 gap-4">
          <div>
            <div className="flex items-center gap-2.5 mb-1">
              <div className="w-9 h-9 rounded-xl bg-[#1e3a5f] flex items-center justify-center shadow-sm">
                <Settings2 size={18} className="text-white" />
              </div>
              <h1 className="text-2xl font-bold text-slate-900">Centre de Configuration Fédérale</h1>
            </div>
            <p className="text-sm text-slate-500 ml-11.5">Gérez le règlement, les grades de ceinture, les catégories par discipline et les paramètres d'arbitrage.</p>
          </div>
          <button
            onClick={handleSave}
            disabled={saving}
            className="flex items-center gap-2 bg-[#1e3a5f] text-white text-sm font-semibold px-5 py-2.5 rounded-xl hover:bg-[#162d4a] transition-colors disabled:opacity-60 shadow-sm shrink-0">
            {saving ? <RefreshCw size={15} className="animate-spin" /> : <Save size={15} />}
            {saving ? 'Enregistrement…' : 'Enregistrer'}
          </button>
        </div>

        {/* Info banner */}
        <div className="flex items-start gap-3 bg-blue-50 border border-blue-200 rounded-xl px-4 py-3 mb-6">
          <Info size={15} className="text-blue-500 mt-0.5 shrink-0" />
          <p className="text-xs text-blue-700 leading-relaxed">
            Les profils WT sont versionnés et sélectionnés compétition par compétition; une nouvelle version ne réécrit pas les événements déjà engagés. Les autres paramètres affichés dans ce centre restent des réglages fédéraux distincts.
          </p>
        </div>

        {/* Tabs */}
        <div className="flex flex-wrap gap-2 mb-6 bg-white border border-slate-200 rounded-2xl p-2 shadow-sm">
          {TABS.map(tab => (
            <TabButton
              key={tab.key}
              active={activeTab === tab.key}
              onClick={() => setActiveTab(tab.key)}
              icon={tab.icon}
              label={tab.label}
              count={tab.count}
            />
          ))}
        </div>

        {/* Tab content */}
        <div>
          {activeTab === 'competition-rules' && (
            <CompetitionRulesTab rules={rules} setRules={setRules} />
          )}
          {activeTab === 'wt-rules' && (
            <CompetitionRuleProfilesPanel />
          )}
          {activeTab === 'belt-grades' && (
            <BeltGradesTab belts={belts} setBelts={setBelts} />
          )}
          {activeTab === 'disciplines' && (
            <DisciplineCategoriesTab categories={categories} setCategories={setCategories} />
          )}
          {activeTab === 'refereeing' && (
            <RefereeingTab params={params} setParams={setParams} />
          )}
        </div>
      </div>
    </div>
  );
}
