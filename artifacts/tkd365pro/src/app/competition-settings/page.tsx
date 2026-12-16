'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { Settings, Trophy, Eye, Save, RefreshCw, Plus, Trash2, Edit2, X, ToggleLeft, ToggleRight, AlertTriangle, Users, Globe, FileText, Palette, Shield, CheckCircle2, Hash, Tag,  } from 'lucide-react';

// ─── Types ────────────────────────────────────────────────────────────────────

type TabKey = 'inscription' | 'affichage' | 'categories' | 'regles';

interface SystemSetting {
  id: string;
  setting_key: string;
  setting_value: string | null;
  setting_type: string | null;
  category: string | null;
  label: string | null;
  description: string | null;
  is_public: boolean | null;
  updated_at: string | null;
}

interface Competition {
  id: string;
  name: string;
  comp_type: 'Kyorugi' | 'Poomsae' | 'Casse';
  status: string;
  date_start: string | null;
  date_end: string | null;
  location: string | null;
  city: string | null;
  capacity: number | null;
  organizer: string | null;
  level: string | null;
  registration_deadline: string | null;
}

interface CompetitionCategory {
  id: string;
  competition_id: string;
  name: string;
  gender: string | null;
  age_group: string | null;
  weight_min: number | null;
  weight_max: number | null;
  bracket_type: string | null;
  max_participants: number | null;
  is_active: boolean | null;
}

interface CompetitionRule {
  id: string;
  competition_id: string;
  rule_type: string | null;
  title: string;
  description: string | null;
  is_mandatory: boolean | null;
  order_index: number | null;
}

interface CategoryForm {
  name: string;
  gender: string;
  age_group: string;
  weight_min: string;
  weight_max: string;
  bracket_type: string;
  max_participants: string;
  is_active: boolean;
}

interface RuleForm {
  rule_type: string;
  title: string;
  description: string;
  is_mandatory: boolean;
  order_index: string;
}

// ─── Constants ────────────────────────────────────────────────────────────────

const TABS: { key: TabKey; label: string; icon: React.ReactNode }[] = [
  { key: 'inscription', label: 'Paramètres d\'Inscription', icon: <FileText size={16} /> },
  { key: 'affichage', label: 'Paramètres d\'Affichage', icon: <Eye size={16} /> },
  { key: 'categories', label: 'Catégories', icon: <Tag size={16} /> },
  { key: 'regles', label: 'Règles de Participation', icon: <Shield size={16} /> },
];

const GENDERS = ['Masculin', 'Féminin', 'Mixte'];
const AGE_GROUPS = ['Pupille', 'Benjamin', 'Minime', 'Cadet', 'Junior', 'Senior', 'Vétéran'];
const BRACKET_TYPES = ['Élimination directe', 'Double élimination', 'Round Robin', 'Poule + Finale'];
const RULE_TYPES = ['Inscription', 'Équipement', 'Conduite', 'Médical', 'Technique', 'Général'];

const INSCRIPTION_SETTINGS_KEYS = [
  { key: 'comp_reg_allow_late', label: 'Autoriser les inscriptions tardives', type: 'boolean', desc: 'Permettre les inscriptions après la date limite' },
  { key: 'comp_reg_require_medical', label: 'Certificat médical obligatoire', type: 'boolean', desc: 'Exiger un certificat médical pour l\'inscription' },
  { key: 'comp_reg_require_license', label: 'Licence fédérale obligatoire', type: 'boolean', desc: 'Exiger une licence fédérale valide' },
  { key: 'comp_reg_max_per_club', label: 'Nombre max d\'athlètes par club', type: 'number', desc: 'Limite d\'inscriptions par club (0 = illimité)' },
  { key: 'comp_reg_allow_individual', label: 'Inscription individuelle autorisée', type: 'boolean', desc: 'Permettre les inscriptions sans club' },
  { key: 'comp_reg_auto_confirm', label: 'Confirmation automatique', type: 'boolean', desc: 'Confirmer automatiquement les inscriptions sans validation manuelle' },
  { key: 'comp_reg_payment_required', label: 'Paiement requis à l\'inscription', type: 'boolean', desc: 'Exiger le paiement pour valider l\'inscription' },
  { key: 'comp_reg_min_age', label: 'Âge minimum de participation', type: 'number', desc: 'Âge minimum requis pour participer (en années)' },
];

const DISPLAY_SETTINGS_KEYS = [
  { key: 'comp_display_show_brackets', label: 'Afficher les tableaux publiquement', type: 'boolean', desc: 'Rendre les tableaux de compétition visibles au public' },
  { key: 'comp_display_show_scores', label: 'Afficher les scores en direct', type: 'boolean', desc: 'Afficher les scores en temps réel sur le tableau public' },
  { key: 'comp_display_show_rankings', label: 'Afficher les classements', type: 'boolean', desc: 'Publier les classements et palmarès en ligne' },
  { key: 'comp_display_show_participants', label: 'Afficher la liste des participants', type: 'boolean', desc: 'Rendre la liste des participants visible au public' },
  { key: 'comp_display_show_schedule', label: 'Afficher le programme', type: 'boolean', desc: 'Publier le programme des combats/passages' },
  { key: 'comp_display_logo_on_scoreboard', label: 'Logo sur le tableau d\'affichage', type: 'boolean', desc: 'Afficher le logo de la fédération sur le scoreboard' },
  { key: 'comp_display_club_logos_scoreboard', label: 'Logos des clubs sur les scoreboards', type: 'boolean', desc: 'Afficher ou masquer les logos des clubs sur les tableaux de score' },
  { key: 'comp_display_club_logos_palmares', label: 'Logos des clubs sur les palmarès', type: 'boolean', desc: 'Afficher ou masquer les logos des clubs dans les palmarès' },
  { key: 'comp_display_club_logos_rankings', label: 'Logos des clubs sur les classements', type: 'boolean', desc: 'Afficher ou masquer les logos des clubs dans les classements' },
  { key: 'comp_display_theme', label: 'Thème d\'affichage', type: 'select', desc: 'Thème visuel pour les écrans publics', options: ['Classique', 'Moderne', 'Sombre', 'Fédération'] },
  { key: 'comp_display_lang', label: 'Langue d\'affichage par défaut', type: 'select', desc: 'Langue principale pour les affichages publics', options: ['Français', 'Arabe', 'Anglais', 'Bilingue FR/AR'] },
];

const inputCls = 'w-full border border-navy-200 rounded-lg px-3 py-2 text-sm text-navy-900 focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white';
const selectCls = 'w-full border border-navy-200 rounded-lg px-3 py-2 text-sm text-navy-900 focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white';

// ─── Helpers ──────────────────────────────────────────────────────────────────

function SectionCard({ title, icon, children, accent = 'primary' }: {
  title: string; icon: React.ReactNode; children: React.ReactNode; accent?: string;
}) {
  const accentMap: Record<string, string> = {
    primary: 'bg-primary-100 text-primary-600',
    blue: 'bg-blue-100 text-blue-600',
    purple: 'bg-purple-100 text-purple-600',
    amber: 'bg-amber-100 text-amber-600',
  };
  return (
    <div className="bg-white rounded-2xl border border-navy-100 shadow-sm overflow-hidden">
      <div className="flex items-center gap-3 px-5 py-4 border-b border-navy-50">
        <div className={`w-8 h-8 rounded-lg flex items-center justify-center ${accentMap[accent] || accentMap.primary}`}>
          {icon}
        </div>
        <h3 className="text-sm font-700 text-navy-900">{title}</h3>
      </div>
      <div className="p-5">{children}</div>
    </div>
  );
}

function ToggleSetting({ label, desc, value, onChange }: {
  label: string; desc: string; value: boolean; onChange: (v: boolean) => void;
}) {
  return (
    <div className="flex items-start justify-between gap-4 py-3 border-b border-navy-50 last:border-0">
      <div className="flex-1 min-w-0">
        <p className="text-sm font-600 text-navy-800">{label}</p>
        <p className="text-xs text-navy-400 mt-0.5">{desc}</p>
      </div>
      <button
        type="button"
        onClick={() => onChange(!value)}
        className={`shrink-0 transition-colors ${value ? 'text-primary-600' : 'text-navy-300'}`}
        aria-label={value ? 'Désactiver' : 'Activer'}
      >
        {value ? <ToggleRight size={28} /> : <ToggleLeft size={28} />}
      </button>
    </div>
  );
}

function NumberSetting({ label, desc, value, onChange }: {
  label: string; desc: string; value: string; onChange: (v: string) => void;
}) {
  return (
    <div className="flex items-start justify-between gap-4 py-3 border-b border-navy-50 last:border-0">
      <div className="flex-1 min-w-0">
        <p className="text-sm font-600 text-navy-800">{label}</p>
        <p className="text-xs text-navy-400 mt-0.5">{desc}</p>
      </div>
      <input
        type="number"
        min={0}
        value={value}
        onChange={e => onChange(e.target.value)}
        className="w-24 border border-navy-200 rounded-lg px-3 py-1.5 text-sm text-navy-900 focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white text-right"
      />
    </div>
  );
}

function SelectSetting({ label, desc, value, onChange, options }: {
  label: string; desc: string; value: string; onChange: (v: string) => void; options: string[];
}) {
  return (
    <div className="flex items-start justify-between gap-4 py-3 border-b border-navy-50 last:border-0">
      <div className="flex-1 min-w-0">
        <p className="text-sm font-600 text-navy-800">{label}</p>
        <p className="text-xs text-navy-400 mt-0.5">{desc}</p>
      </div>
      <select
        value={value}
        onChange={e => onChange(e.target.value)}
        className="w-40 border border-navy-200 rounded-lg px-2 py-1.5 text-sm text-navy-900 focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white"
      >
        {options.map(o => <option key={o} value={o}>{o}</option>)}
      </select>
    </div>
  );
}

// ─── Category Modal ───────────────────────────────────────────────────────────

function CategoryModal({ cat, competitionId, onClose, onSaved }: {
  cat: CompetitionCategory | null; competitionId: string; onClose: () => void; onSaved: () => void;
}) {
  const supabase = createClient();
  const { success, error } = useToast();
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState<CategoryForm>(cat ? {
    name: cat.name,
    gender: cat.gender || 'Masculin',
    age_group: cat.age_group || 'Senior',
    weight_min: cat.weight_min?.toString() || '',
    weight_max: cat.weight_max?.toString() || '',
    bracket_type: cat.bracket_type || 'Élimination directe',
    max_participants: cat.max_participants?.toString() || '',
    is_active: cat.is_active ?? true,
  } : {
    name: '', gender: 'Masculin', age_group: 'Senior', weight_min: '', weight_max: '',
    bracket_type: 'Élimination directe', max_participants: '', is_active: true,
  });

  const set = (k: keyof CategoryForm, v: string | boolean) => setForm(f => ({ ...f, [k]: v }));

  const handleSave = async () => {
    if (!form.name.trim()) { error('Le nom de la catégorie est requis.'); return; }
    setSaving(true);
    try {
      const payload = {
        competition_id: competitionId,
        name: form.name.trim(),
        gender: form.gender,
        age_group: form.age_group,
        weight_min: form.weight_min ? parseFloat(form.weight_min) : null,
        weight_max: form.weight_max ? parseFloat(form.weight_max) : null,
        bracket_type: form.bracket_type,
        max_participants: form.max_participants ? parseInt(form.max_participants) : null,
        is_active: form.is_active,
        updated_at: new Date().toISOString(),
      };
      if (cat) {
        const { error: err } = await supabase.from('competition_categories').update(payload).eq('id', cat.id);
        if (err) throw err;
        success('Catégorie mise à jour');
      } else {
        const { error: err } = await supabase.from('competition_categories').insert({ ...payload, created_at: new Date().toISOString() });
        if (err) throw err;
        success('Catégorie créée');
      }
      setTimeout(() => { onSaved(); onClose(); }, 400);
    } catch (e: any) { error(e?.message || 'Erreur lors de la sauvegarde'); }
    finally { setSaving(false); }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between px-6 py-4 border-b border-navy-100 sticky top-0 bg-white z-10">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-blue-100 flex items-center justify-center">
              <Tag size={15} className="text-blue-600" />
            </div>
            <h2 className="text-base font-700 text-navy-900">{cat ? 'Modifier la catégorie' : 'Nouvelle catégorie'}</h2>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-navy-100 text-navy-400 transition-colors"><X size={16} /></button>
        </div>
        <div className="p-6 space-y-4">
          <div>
            <label className="text-xs font-600 text-navy-700 mb-1.5 block">Nom de la catégorie *</label>
            <input value={form.name} onChange={e => set('name', e.target.value)} className={inputCls} placeholder="ex: Senior Masculin -68kg" />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="text-xs font-600 text-navy-700 mb-1.5 block">Genre</label>
              <select value={form.gender} onChange={e => set('gender', e.target.value)} className={selectCls}>
                {GENDERS.map(g => <option key={g} value={g}>{g}</option>)}
              </select>
            </div>
            <div>
              <label className="text-xs font-600 text-navy-700 mb-1.5 block">Groupe d'âge</label>
              <select value={form.age_group} onChange={e => set('age_group', e.target.value)} className={selectCls}>
                {AGE_GROUPS.map(a => <option key={a} value={a}>{a}</option>)}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="text-xs font-600 text-navy-700 mb-1.5 block">Poids min (kg)</label>
              <input type="number" value={form.weight_min} onChange={e => set('weight_min', e.target.value)} className={inputCls} placeholder="ex: 58" />
            </div>
            <div>
              <label className="text-xs font-600 text-navy-700 mb-1.5 block">Poids max (kg)</label>
              <input type="number" value={form.weight_max} onChange={e => set('weight_max', e.target.value)} className={inputCls} placeholder="ex: 68" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="text-xs font-600 text-navy-700 mb-1.5 block">Type de tableau</label>
              <select value={form.bracket_type} onChange={e => set('bracket_type', e.target.value)} className={selectCls}>
                {BRACKET_TYPES.map(b => <option key={b} value={b}>{b}</option>)}
              </select>
            </div>
            <div>
              <label className="text-xs font-600 text-navy-700 mb-1.5 block">Max participants</label>
              <input type="number" value={form.max_participants} onChange={e => set('max_participants', e.target.value)} className={inputCls} placeholder="ex: 32" />
            </div>
          </div>
          <div className="flex items-center justify-between py-2 border border-navy-100 rounded-xl px-4">
            <div>
              <p className="text-sm font-600 text-navy-800">Catégorie active</p>
              <p className="text-xs text-navy-400">Visible et ouverte aux inscriptions</p>
            </div>
            <button type="button" onClick={() => set('is_active', !form.is_active)} className={`transition-colors ${form.is_active ? 'text-primary-600' : 'text-navy-300'}`}>
              {form.is_active ? <ToggleRight size={28} /> : <ToggleLeft size={28} />}
            </button>
          </div>
        </div>
        <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-navy-100 bg-navy-50/30">
          <button onClick={onClose} className="px-4 py-2 text-sm font-600 text-navy-600 hover:bg-navy-100 rounded-lg transition-colors">Annuler</button>
          <button onClick={handleSave} disabled={saving} className="flex items-center gap-2 px-5 py-2 bg-primary-600 hover:bg-primary-700 text-white text-sm font-600 rounded-lg transition-colors disabled:opacity-60">
            {saving ? <RefreshCw size={14} className="animate-spin" /> : <Save size={14} />}
            {saving ? 'Enregistrement...' : 'Enregistrer'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Rule Modal ───────────────────────────────────────────────────────────────

function RuleModal({ rule, competitionId, onClose, onSaved }: {
  rule: CompetitionRule | null; competitionId: string; onClose: () => void; onSaved: () => void;
}) {
  const supabase = createClient();
  const { success, error } = useToast();
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState<RuleForm>(rule ? {
    rule_type: rule.rule_type || 'Général',
    title: rule.title,
    description: rule.description || '',
    is_mandatory: rule.is_mandatory ?? false,
    order_index: rule.order_index?.toString() || '0',
  } : { rule_type: 'Général', title: '', description: '', is_mandatory: false, order_index: '0' });

  const set = (k: keyof RuleForm, v: string | boolean) => setForm(f => ({ ...f, [k]: v }));

  const handleSave = async () => {
    if (!form.title.trim()) { error('Le titre de la règle est requis.'); return; }
    setSaving(true);
    try {
      const payload = {
        competition_id: competitionId,
        rule_type: form.rule_type,
        title: form.title.trim(),
        description: form.description.trim() || null,
        is_mandatory: form.is_mandatory,
        sort_order: parseInt(form.order_index) || 0,
        updated_at: new Date().toISOString(),
      };
      if (rule) {
        const { error: err } = await supabase.from('competition_rules').update(payload).eq('id', rule.id);
        if (err) throw err;
        success('Règle mise à jour');
      } else {
        const { error: err } = await supabase.from('competition_rules').insert({ ...payload, created_at: new Date().toISOString() });
        if (err) throw err;
        success('Règle créée');
      }
      setTimeout(() => { onSaved(); onClose(); }, 400);
    } catch (e: any) { error(e?.message || 'Erreur lors de la sauvegarde'); }
    finally { setSaving(false); }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between px-6 py-4 border-b border-navy-100 sticky top-0 bg-white z-10">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-purple-100 flex items-center justify-center">
              <Shield size={15} className="text-purple-600" />
            </div>
            <h2 className="text-base font-700 text-navy-900">{rule ? 'Modifier la règle' : 'Nouvelle règle'}</h2>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-navy-100 text-navy-400 transition-colors"><X size={16} /></button>
        </div>
        <div className="p-6 space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="text-xs font-600 text-navy-700 mb-1.5 block">Type de règle</label>
              <select value={form.rule_type} onChange={e => set('rule_type', e.target.value)} className={selectCls}>
                {RULE_TYPES.map(r => <option key={r} value={r}>{r}</option>)}
              </select>
            </div>
            <div>
              <label className="text-xs font-600 text-navy-700 mb-1.5 block">Ordre d'affichage</label>
              <input type="number" min={0} value={form.order_index} onChange={e => set('order_index', e.target.value)} className={inputCls} />
            </div>
          </div>
          <div>
            <label className="text-xs font-600 text-navy-700 mb-1.5 block">Titre *</label>
            <input value={form.title} onChange={e => set('title', e.target.value)} className={inputCls} placeholder="ex: Présentation du certificat médical" />
          </div>
          <div>
            <label className="text-xs font-600 text-navy-700 mb-1.5 block">Description</label>
            <textarea value={form.description} onChange={e => set('description', e.target.value)} rows={3} className={`${inputCls} resize-none`} placeholder="Détails de la règle..." />
          </div>
          <div className="flex items-center justify-between py-2 border border-navy-100 rounded-xl px-4">
            <div>
              <p className="text-sm font-600 text-navy-800">Règle obligatoire</p>
              <p className="text-xs text-navy-400">Les participants doivent obligatoirement respecter cette règle</p>
            </div>
            <button type="button" onClick={() => set('is_mandatory', !form.is_mandatory)} className={`transition-colors ${form.is_mandatory ? 'text-red-500' : 'text-navy-300'}`}>
              {form.is_mandatory ? <ToggleRight size={28} /> : <ToggleLeft size={28} />}
            </button>
          </div>
        </div>
        <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-navy-100 bg-navy-50/30">
          <button onClick={onClose} className="px-4 py-2 text-sm font-600 text-navy-600 hover:bg-navy-100 rounded-lg transition-colors">Annuler</button>
          <button onClick={handleSave} disabled={saving} className="flex items-center gap-2 px-5 py-2 bg-primary-600 hover:bg-primary-700 text-white text-sm font-600 rounded-lg transition-colors disabled:opacity-60">
            {saving ? <RefreshCw size={14} className="animate-spin" /> : <Save size={14} />}
            {saving ? 'Enregistrement...' : 'Enregistrer'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function CompetitionSettingsPage() {
  const supabase = createClient();
  const { user, profile, role } = useAuth();
  const { success, error, toasts, removeToast } = useToast();

  const [activeTab, setActiveTab] = useState<TabKey>('inscription');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // Settings state
  const [settings, setSettings] = useState<Record<string, string>>({});
  const [settingsIds, setSettingsIds] = useState<Record<string, string>>({});

  // Competition selector
  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [selectedCompId, setSelectedCompId] = useState<string>('');

  // Categories & Rules
  const [categories, setCategories] = useState<CompetitionCategory[]>([]);
  const [rules, setRules] = useState<CompetitionRule[]>([]);
  const [catModal, setCatModal] = useState<{ open: boolean; cat: CompetitionCategory | null }>({ open: false, cat: null });
  const [ruleModal, setRuleModal] = useState<{ open: boolean; rule: CompetitionRule | null }>({ open: false, rule: null });
  const [deleting, setDeleting] = useState<string | null>(null);

  const canEdit = role === 'federation' || role === 'ligue' || (profile as any)?.isSuperAdmin;

  // ── Load system settings ──────────────────────────────────────────────────
  const loadSettings = useCallback(async () => {
    try {
      const allKeys = [...INSCRIPTION_SETTINGS_KEYS, ...DISPLAY_SETTINGS_KEYS].map(s => s.key);
      const { data, error: err } = await supabase
        .from('system_settings')
        .select('id, setting_key, setting_value')
        .in('setting_key', allKeys);
      if (err) throw err;
      const map: Record<string, string> = {};
      const idMap: Record<string, string> = {};
      (data || []).forEach((s: any) => {
        map[s.setting_key] = s.setting_value ?? '';
        idMap[s.setting_key] = s.id;
      });
      // Defaults for missing keys
      INSCRIPTION_SETTINGS_KEYS.forEach(s => {
        if (!(s.key in map)) map[s.key] = s.type === 'boolean' ? 'false' : s.type === 'number' ? '0' : '';
      });
      DISPLAY_SETTINGS_KEYS.forEach(s => {
        if (!(s.key in map)) {
          const defaultValue = s.key.startsWith('comp_display_club_logos_') ? 'true' : 'false';
          map[s.key] = s.type === 'boolean' ? defaultValue : s.type === 'select' ? (s.options?.[0] || '') : '';
        }
      });
      setSettings(map);
      setSettingsIds(idMap);
    } catch (e: any) {
      error(e?.message || 'Erreur lors du chargement des paramètres');
    }
  }, [supabase]);

  // ── Load competitions ─────────────────────────────────────────────────────
  const loadCompetitions = useCallback(async () => {
    try {
      const { data, error: err } = await supabase
        .from('competitions')
        .select('id, name, comp_type, status, date_start, date_end, location, city, capacity, organizer, level, registration_deadline')
        .order('created_at', { ascending: false });
      if (err) throw err;
      setCompetitions(data || []);
      if (data && data.length > 0 && !selectedCompId) {
        setSelectedCompId(data[0].id);
      }
    } catch (e: any) {
      error(e?.message || 'Erreur lors du chargement des compétitions');
    }
  }, [supabase, selectedCompId]);

  // ── Load categories & rules for selected competition ──────────────────────
  const loadCategoriesAndRules = useCallback(async () => {
    if (!selectedCompId) return;
    try {
      const [catRes, ruleRes] = await Promise.all([
        supabase.from('competition_categories').select('*').eq('competition_id', selectedCompId).order('name'),
        supabase.from('competition_rules').select('*').eq('competition_id', selectedCompId).order('sort_order'),
      ]);
      if (catRes.error) throw catRes.error;
      if (ruleRes.error) throw ruleRes.error;
      setCategories(catRes.data || []);
      setRules(ruleRes.data || []);
    } catch (e: any) {
      error(e?.message || 'Erreur lors du chargement des données');
    }
  }, [supabase, selectedCompId]);

  // ── Initial load ──────────────────────────────────────────────────────────
  useEffect(() => {
    const init = async () => {
      setLoading(true);
      await Promise.all([loadSettings(), loadCompetitions()]);
      setLoading(false);
    };
    init();
  }, []);

  useEffect(() => {
    if (selectedCompId) loadCategoriesAndRules();
  }, [selectedCompId, loadCategoriesAndRules]);

  // ── Save settings ─────────────────────────────────────────────────────────
  const saveSettings = async (keys: string[]) => {
    if (!canEdit) { error('Accès non autorisé'); return; }
    setSaving(true);
    try {
      const upserts = keys.map(key => ({
        ...(settingsIds[key] ? { id: settingsIds[key] } : {}),
        setting_key: key,
        setting_value: settings[key] ?? '',
        setting_type: INSCRIPTION_SETTINGS_KEYS.find(s => s.key === key)?.type ||
          DISPLAY_SETTINGS_KEYS.find(s => s.key === key)?.type || 'string',
        category: key.startsWith('comp_reg') ? 'competition_registration' : 'competition_display',
        label: INSCRIPTION_SETTINGS_KEYS.find(s => s.key === key)?.label ||
          DISPLAY_SETTINGS_KEYS.find(s => s.key === key)?.label || key,
        is_public: key.startsWith('comp_display'),
        updated_by: user?.id,
        updated_at: new Date().toISOString(),
      }));
      const { error: err } = await supabase.from('system_settings').upsert(upserts, { onConflict: 'setting_key' });
      if (err) throw err;
      await loadSettings();
      success('Paramètres enregistrés avec succès');
    } catch (e: any) {
      error(e?.message || 'Erreur lors de la sauvegarde');
    } finally {
      setSaving(false);
    }
  };

  // ── Delete category ───────────────────────────────────────────────────────
  const deleteCategory = async (id: string) => {
    if (!canEdit) return;
    setDeleting(id);
    try {
      const { error: err } = await supabase.from('competition_categories').delete().eq('id', id);
      if (err) throw err;
      success('Catégorie supprimée');
      await loadCategoriesAndRules();
    } catch (e: any) {
      error(e?.message || 'Erreur lors de la suppression');
    } finally {
      setDeleting(null);
    }
  };

  // ── Delete rule ───────────────────────────────────────────────────────────
  const deleteRule = async (id: string) => {
    if (!canEdit) return;
    setDeleting(id);
    try {
      const { error: err } = await supabase.from('competition_rules').delete().eq('id', id);
      if (err) throw err;
      success('Règle supprimée');
      await loadCategoriesAndRules();
    } catch (e: any) {
      error(e?.message || 'Erreur lors de la suppression');
    } finally {
      setDeleting(null);
    }
  };

  const setSetting = (key: string, value: string) => setSettings(s => ({ ...s, [key]: value }));

  const selectedComp = competitions.find(c => c.id === selectedCompId);

  // ─── Render ───────────────────────────────────────────────────────────────

  return (
    <div className="min-h-screen bg-navy-50/30">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      {/* Header */}
      <div className="bg-white border-b border-navy-100 shadow-sm">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-primary-100 flex items-center justify-center">
                <Settings size={20} className="text-primary-600" />
              </div>
              <div>
                <h1 className="text-xl font-800 text-navy-900">Paramètres des Compétitions</h1>
                <p className="text-sm text-navy-500 mt-0.5">Gestion des paramètres d'inscription et d'affichage</p>
              </div>
            </div>
            {!canEdit && (
              <div className="flex items-center gap-2 px-3 py-2 bg-amber-50 border border-amber-200 rounded-xl text-amber-700 text-xs font-600">
                <AlertTriangle size={14} />
                Lecture seule — accès fédération requis
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6">
        {/* Tabs */}
        <div className="flex gap-1 bg-white border border-navy-100 rounded-xl p-1 shadow-sm mb-6 overflow-x-auto">
          {TABS.map(tab => (
            <button
              key={tab.key}
              onClick={() => setActiveTab(tab.key)}
              className={`flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm font-600 whitespace-nowrap transition-all ${
                activeTab === tab.key
                  ? 'bg-primary-600 text-white shadow-sm'
                  : 'text-navy-500 hover:text-navy-800 hover:bg-navy-50'
              }`}
            >
              {tab.icon}
              {tab.label}
            </button>
          ))}
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-20">
            <RefreshCw size={24} className="animate-spin text-primary-500" />
            <span className="ml-3 text-navy-500 text-sm">Chargement des paramètres...</span>
          </div>
        ) : (
          <>
            {/* ── TAB: Inscription ─────────────────────────────────────────── */}
            {activeTab === 'inscription' && (
              <div className="space-y-5">
                <SectionCard title="Conditions d'Inscription" icon={<FileText size={16} />} accent="primary">
                  {INSCRIPTION_SETTINGS_KEYS.filter(s => s.type === 'boolean').map(s => (
                    <ToggleSetting
                      key={s.key}
                      label={s.label}
                      desc={s.desc}
                      value={settings[s.key] === 'true'}
                      onChange={v => setSetting(s.key, v ? 'true' : 'false')}
                    />
                  ))}
                </SectionCard>

                <SectionCard title="Limites & Quotas" icon={<Hash size={16} />} accent="blue">
                  {INSCRIPTION_SETTINGS_KEYS.filter(s => s.type === 'number').map(s => (
                    <NumberSetting
                      key={s.key}
                      label={s.label}
                      desc={s.desc}
                      value={settings[s.key] || '0'}
                      onChange={v => setSetting(s.key, v)}
                    />
                  ))}
                </SectionCard>

                {canEdit && (
                  <div className="flex justify-end">
                    <button
                      onClick={() => saveSettings(INSCRIPTION_SETTINGS_KEYS.map(s => s.key))}
                      disabled={saving}
                      className="flex items-center gap-2 px-6 py-2.5 bg-primary-600 hover:bg-primary-700 text-white text-sm font-600 rounded-xl transition-colors disabled:opacity-60 shadow-sm"
                    >
                      {saving ? <RefreshCw size={15} className="animate-spin" /> : <Save size={15} />}
                      {saving ? 'Enregistrement...' : 'Enregistrer les paramètres d\'inscription'}
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* ── TAB: Affichage ───────────────────────────────────────────── */}
            {activeTab === 'affichage' && (
              <div className="space-y-5">
                <SectionCard title="Visibilité Publique" icon={<Globe size={16} />} accent="primary">
                  {DISPLAY_SETTINGS_KEYS.filter(s => s.type === 'boolean').map(s => (
                    <ToggleSetting
                      key={s.key}
                      label={s.label}
                      desc={s.desc}
                      value={settings[s.key] === 'true'}
                      onChange={v => setSetting(s.key, v ? 'true' : 'false')}
                    />
                  ))}
                </SectionCard>

                <SectionCard title="Apparence & Langue" icon={<Palette size={16} />} accent="purple">
                  {DISPLAY_SETTINGS_KEYS.filter(s => s.type === 'select').map(s => (
                    <SelectSetting
                      key={s.key}
                      label={s.label}
                      desc={s.desc}
                      value={settings[s.key] || (s.options?.[0] || '')}
                      onChange={v => setSetting(s.key, v)}
                      options={s.options || []}
                    />
                  ))}
                </SectionCard>

                {/* Preview card */}
                <div className="bg-gradient-to-br from-primary-50 to-blue-50 border border-primary-100 rounded-2xl p-5">
                  <div className="flex items-center gap-2 mb-3">
                    <Eye size={16} className="text-primary-600" />
                    <span className="text-sm font-700 text-primary-700">Aperçu des paramètres actifs</span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    {[
                      { label: 'Tableaux publics', active: settings['comp_display_show_brackets'] === 'true' },
                      { label: 'Scores en direct', active: settings['comp_display_show_scores'] === 'true' },
                      { label: 'Classements', active: settings['comp_display_show_rankings'] === 'true' },
                      { label: 'Participants', active: settings['comp_display_show_participants'] === 'true' },
                      { label: 'Logos scoreboard', active: settings['comp_display_club_logos_scoreboard'] === 'true' },
                      { label: 'Logos palmarès', active: settings['comp_display_club_logos_palmares'] === 'true' },
                      { label: 'Logos classements', active: settings['comp_display_club_logos_rankings'] === 'true' },
                    ].map(item => (
                      <div key={item.label} className={`flex items-center gap-2 px-3 py-2 rounded-lg border text-xs font-600 ${item.active ? 'bg-green-50 border-green-200 text-green-700' : 'bg-navy-50 border-navy-200 text-navy-500'}`}>
                        {item.active ? <CheckCircle2 size={12} /> : <X size={12} />}
                        {item.label}
                      </div>
                    ))}
                  </div>
                </div>

                {canEdit && (
                  <div className="flex justify-end">
                    <button
                      onClick={() => saveSettings(DISPLAY_SETTINGS_KEYS.map(s => s.key))}
                      disabled={saving}
                      className="flex items-center gap-2 px-6 py-2.5 bg-primary-600 hover:bg-primary-700 text-white text-sm font-600 rounded-xl transition-colors disabled:opacity-60 shadow-sm"
                    >
                      {saving ? <RefreshCw size={15} className="animate-spin" /> : <Save size={15} />}
                      {saving ? 'Enregistrement...' : 'Enregistrer les paramètres d\'affichage'}
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* ── TAB: Catégories ──────────────────────────────────────────── */}
            {activeTab === 'categories' && (
              <div className="space-y-5">
                {/* Competition selector */}
                <div className="bg-white border border-navy-100 rounded-2xl p-4 shadow-sm">
                  <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                    <div className="flex items-center gap-2 shrink-0">
                      <Trophy size={16} className="text-primary-600" />
                      <span className="text-sm font-600 text-navy-700">Compétition :</span>
                    </div>
                    <select
                      value={selectedCompId}
                      onChange={e => setSelectedCompId(e.target.value)}
                      className="flex-1 border border-navy-200 rounded-lg px-3 py-2 text-sm text-navy-900 focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white"
                    >
                      {competitions.length === 0 && <option value="">Aucune compétition disponible</option>}
                      {competitions.map(c => (
                        <option key={c.id} value={c.id}>{c.name} — {c.comp_type}</option>
                      ))}
                    </select>
                    {canEdit && selectedCompId && (
                      <button
                        onClick={() => setCatModal({ open: true, cat: null })}
                        className="flex items-center gap-2 px-4 py-2 bg-primary-600 hover:bg-primary-700 text-white text-sm font-600 rounded-lg transition-colors shrink-0"
                      >
                        <Plus size={14} />
                        Nouvelle catégorie
                      </button>
                    )}
                  </div>
                </div>

                {/* Categories list */}
                {selectedCompId ? (
                  categories.length === 0 ? (
                    <div className="bg-white border border-navy-100 rounded-2xl p-10 text-center shadow-sm">
                      <Tag size={32} className="text-navy-300 mx-auto mb-3" />
                      <p className="text-navy-500 text-sm font-600">Aucune catégorie définie</p>
                      <p className="text-navy-400 text-xs mt-1">Créez des catégories pour cette compétition</p>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                      {categories.map(cat => (
                        <div key={cat.id} className="bg-white border border-navy-100 rounded-2xl p-4 shadow-sm hover:shadow-md transition-shadow">
                          <div className="flex items-start justify-between gap-2 mb-3">
                            <div className="flex-1 min-w-0">
                              <h4 className="text-sm font-700 text-navy-900 truncate">{cat.name}</h4>
                              <div className="flex items-center gap-1.5 mt-1">
                                <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-600 border ${cat.is_active ? 'bg-green-50 border-green-200 text-green-700' : 'bg-navy-50 border-navy-200 text-navy-500'}`}>
                                  {cat.is_active ? 'Active' : 'Inactive'}
                                </span>
                              </div>
                            </div>
                            {canEdit && (
                              <div className="flex items-center gap-1 shrink-0">
                                <button onClick={() => setCatModal({ open: true, cat })} className="p-1.5 rounded-lg hover:bg-blue-50 text-navy-400 hover:text-blue-600 transition-colors">
                                  <Edit2 size={13} />
                                </button>
                                <button onClick={() => deleteCategory(cat.id)} disabled={deleting === cat.id} className="p-1.5 rounded-lg hover:bg-red-50 text-navy-400 hover:text-red-600 transition-colors disabled:opacity-50">
                                  {deleting === cat.id ? <RefreshCw size={13} className="animate-spin" /> : <Trash2 size={13} />}
                                </button>
                              </div>
                            )}
                          </div>
                          <div className="space-y-1.5 text-xs text-navy-500">
                            <div className="flex items-center gap-1.5"><Users size={11} />{cat.gender} — {cat.age_group}</div>
                            {(cat.weight_min || cat.weight_max) && (
                              <div className="flex items-center gap-1.5">
                                <Hash size={11} />
                                {cat.weight_min ?? '?'}kg — {cat.weight_max ?? '?'}kg
                              </div>
                            )}
                            {cat.bracket_type && <div className="flex items-center gap-1.5"><Trophy size={11} />{cat.bracket_type}</div>}
                            {cat.max_participants && <div className="flex items-center gap-1.5"><Users size={11} />Max {cat.max_participants} participants</div>}
                          </div>
                        </div>
                      ))}
                    </div>
                  )
                ) : (
                  <div className="bg-white border border-navy-100 rounded-2xl p-10 text-center shadow-sm">
                    <Trophy size={32} className="text-navy-300 mx-auto mb-3" />
                    <p className="text-navy-500 text-sm">Sélectionnez une compétition pour gérer ses catégories</p>
                  </div>
                )}
              </div>
            )}

            {/* ── TAB: Règles ──────────────────────────────────────────────── */}
            {activeTab === 'regles' && (
              <div className="space-y-5">
                {/* Competition selector */}
                <div className="bg-white border border-navy-100 rounded-2xl p-4 shadow-sm">
                  <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                    <div className="flex items-center gap-2 shrink-0">
                      <Trophy size={16} className="text-primary-600" />
                      <span className="text-sm font-600 text-navy-700">Compétition :</span>
                    </div>
                    <select
                      value={selectedCompId}
                      onChange={e => setSelectedCompId(e.target.value)}
                      className="flex-1 border border-navy-200 rounded-lg px-3 py-2 text-sm text-navy-900 focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white"
                    >
                      {competitions.length === 0 && <option value="">Aucune compétition disponible</option>}
                      {competitions.map(c => (
                        <option key={c.id} value={c.id}>{c.name} — {c.comp_type}</option>
                      ))}
                    </select>
                    {canEdit && selectedCompId && (
                      <button
                        onClick={() => setRuleModal({ open: true, rule: null })}
                        className="flex items-center gap-2 px-4 py-2 bg-primary-600 hover:bg-primary-700 text-white text-sm font-600 rounded-lg transition-colors shrink-0"
                      >
                        <Plus size={14} />
                        Nouvelle règle
                      </button>
                    )}
                  </div>
                </div>

                {/* Rules list */}
                {selectedCompId ? (
                  rules.length === 0 ? (
                    <div className="bg-white border border-navy-100 rounded-2xl p-10 text-center shadow-sm">
                      <Shield size={32} className="text-navy-300 mx-auto mb-3" />
                      <p className="text-navy-500 text-sm font-600">Aucune règle définie</p>
                      <p className="text-navy-400 text-xs mt-1">Ajoutez des règles de participation pour cette compétition</p>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {rules.map(rule => (
                        <div key={rule.id} className="bg-white border border-navy-100 rounded-2xl p-4 shadow-sm hover:shadow-md transition-shadow">
                          <div className="flex items-start justify-between gap-3">
                            <div className="flex items-start gap-3 flex-1 min-w-0">
                              <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${rule.is_mandatory ? 'bg-red-100' : 'bg-navy-100'}`}>
                                <Shield size={14} className={rule.is_mandatory ? 'text-red-600' : 'text-navy-500'} />
                              </div>
                              <div className="flex-1 min-w-0">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <h4 className="text-sm font-700 text-navy-900">{rule.title}</h4>
                                  {rule.is_mandatory && (
                                    <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-600 bg-red-50 border border-red-200 text-red-700">Obligatoire</span>
                                  )}
                                  {rule.rule_type && (
                                    <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-600 bg-navy-50 border border-navy-200 text-navy-600">{rule.rule_type}</span>
                                  )}
                                </div>
                                {rule.description && <p className="text-xs text-navy-500 mt-1">{rule.description}</p>}
                              </div>
                            </div>
                            {canEdit && (
                              <div className="flex items-center gap-1 shrink-0">
                                <button onClick={() => setRuleModal({ open: true, rule })} className="p-1.5 rounded-lg hover:bg-blue-50 text-navy-400 hover:text-blue-600 transition-colors">
                                  <Edit2 size={13} />
                                </button>
                                <button onClick={() => deleteRule(rule.id)} disabled={deleting === rule.id} className="p-1.5 rounded-lg hover:bg-red-50 text-navy-400 hover:text-red-600 transition-colors disabled:opacity-50">
                                  {deleting === rule.id ? <RefreshCw size={13} className="animate-spin" /> : <Trash2 size={13} />}
                                </button>
                              </div>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )
                ) : (
                  <div className="bg-white border border-navy-100 rounded-2xl p-10 text-center shadow-sm">
                    <Trophy size={32} className="text-navy-300 mx-auto mb-3" />
                    <p className="text-navy-500 text-sm">Sélectionnez une compétition pour gérer ses règles</p>
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </div>

      {/* Modals */}
      {catModal.open && selectedCompId && (
        <CategoryModal
          cat={catModal.cat}
          competitionId={selectedCompId}
          onClose={() => setCatModal({ open: false, cat: null })}
          onSaved={loadCategoriesAndRules}
        />
      )}
      {ruleModal.open && selectedCompId && (
        <RuleModal
          rule={ruleModal.rule}
          competitionId={selectedCompId}
          onClose={() => setRuleModal({ open: false, rule: null })}
          onSaved={loadCategoriesAndRules}
        />
      )}
    </div>
  );
}
