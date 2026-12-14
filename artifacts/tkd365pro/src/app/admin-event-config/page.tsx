'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { Calendar, MapPin, Users, GitBranch, Tag, Plus, Edit2, Trash2, X, Save, Search, Layers, RefreshCw, Settings, Shield, ToggleLeft, ToggleRight, Trophy, UserCheck } from 'lucide-react';

// ─── Types ────────────────────────────────────────────────────────────────────

type TabKey = 'dates' | 'tatamis' | 'judges' | 'brackets' | 'categories';

interface Competition {
  id: string;
  name: string;
  comp_type: string;
  status: string;
  date_start: string;
  date_end: string;
  registration_deadline: string;
  location: string;
  venue: string;
  city: string;
  address: string;
  organizer: string;
  level: string;
  capacity: number;
  tatami_count: number;
  require_medical_cert: boolean;
  require_licence: boolean;
  require_federal_insurance: boolean;
  staging_status: string;
  is_public: boolean;
  contact_email: string;
  contact_phone: string;
}

interface TatamiVenue {
  id: string;
  tatami_number: number;
  tatami_name: string;
  tatami_status: string;
  category_name: string;
}

interface JudgeProfile {
  id: string;
  full_name: string;
  email: string;
  judge_grade: string;
  specialization: string;
  license_number: string;
  license_expiry: string;
  is_active: boolean;
  club_affiliation: string;
  ligue_region: string;
}

interface JudgeAssignment {
  id: string;
  judge_id: string;
  judge_name: string;
  judge_role: string;
  tatami_number: number;
  session_label: string;
  assignment_status: string;
}

interface CompCategory {
  id: string;
  competition_id: string;
  name: string;
  comp_type: string;
  gender: string;
  age_group: string;
  weight_min: number;
  weight_max: number;
  weight_label: string;
  max_participants: number;
  bracket_type: string;
  is_active: boolean;
  sort_order: number;
  category_difficulty: string;
}

interface CompRule {
  id: string;
  competition_id: string;
  rule_type: string;
  title: string;
  description: string;
  is_mandatory: boolean;
  sort_order: number;
}

// ─── Constants ────────────────────────────────────────────────────────────────

const TABS: { key: TabKey; label: string; icon: React.ReactNode }[] = [
  { key: 'dates', label: 'Dates & Infos', icon: <Calendar size={15} /> },
  { key: 'tatamis', label: 'Tatamis & Salles', icon: <MapPin size={15} /> },
  { key: 'judges', label: 'Roster Juges', icon: <Users size={15} /> },
  { key: 'brackets', label: 'Type de Bracket', icon: <GitBranch size={15} /> },
  { key: 'categories', label: 'Catégories Poids/Ceinture', icon: <Tag size={15} /> },
];

const BRACKET_TYPES = [
  { value: 'single_elimination', label: 'Élimination directe', desc: 'Un seul match perdu = éliminé' },
  { value: 'double_elimination', label: 'Double élimination', desc: 'Deux défaites pour être éliminé' },
  { value: 'round_robin', label: 'Round Robin', desc: 'Chaque participant affronte tous les autres' },
  { value: 'pools_elimination', label: 'Poules + Élimination', desc: 'Phase de poules puis élimination directe' },
  { value: 'ranked_individual', label: 'Individuel classé', desc: 'Classement par scores cumulés (Poomsae/Cassé)' },
];

const AGE_GROUPS = ['Pupille', 'Benjamin', 'Minime', 'Cadet', 'Junior', 'Senior', 'Vétéran', 'Mixte'];
const GENDERS = ['H', 'F', 'Mixte'];
const COMP_TYPES = ['Kyorugi', 'Poomsae', 'Casse'];
const JUDGE_ROLES = [
  { value: 'juge_central', label: 'Juge Central' },
  { value: 'juge_lateral_1', label: 'Juge Latéral 1' },
  { value: 'juge_lateral_2', label: 'Juge Latéral 2' },
  { value: 'juge_poomsae', label: 'Juge Poomsae' },
  { value: 'superviseur', label: 'Superviseur' },
];
const RULE_TYPES = ['eligibility', 'registration', 'conduct', 'weigh_in', 'bracket', 'protest', 'general'];
const RULE_TYPE_LABELS: Record<string, string> = {
  eligibility: 'Éligibilité', registration: 'Inscription', conduct: 'Conduite',
  weigh_in: 'Pesée', bracket: 'Tableau', protest: 'Protestation', general: 'Général',
};
const DIFFICULTY_LEVELS = ['local', 'standard', 'regional', 'national', 'international'];
const STAGING_STATUSES = ['draft', 'configured', 'staged', 'open', 'locked'];
const STAGING_LABELS: Record<string, string> = {
  draft: 'Brouillon', configured: 'Configuré', staged: 'Préparé', open: 'Ouvert', locked: 'Verrouillé',
};

const inputCls = 'w-full border border-navy-200 rounded-lg px-3 py-2 text-sm text-navy-900 focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white';
const selectCls = 'w-full border border-navy-200 rounded-lg px-3 py-2 text-sm text-navy-900 focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white';
const labelCls = 'block text-xs font-600 text-navy-600 mb-1';

// ─── Sub-components ───────────────────────────────────────────────────────────

function SectionCard({ title, icon, children, accent = 'primary', action }: {
  title: string; icon: React.ReactNode; children: React.ReactNode; accent?: string; action?: React.ReactNode;
}) {
  const accentMap: Record<string, string> = {
    primary: 'bg-primary-100 text-primary-600',
    blue: 'bg-blue-100 text-blue-600',
    purple: 'bg-purple-100 text-purple-600',
    amber: 'bg-amber-100 text-amber-600',
    green: 'bg-green-100 text-green-600',
    rose: 'bg-rose-100 text-rose-600',
  };
  return (
    <div className="bg-white rounded-2xl border border-navy-100 shadow-sm overflow-hidden">
      <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-navy-50">
        <div className="flex items-center gap-3">
          <div className={`w-8 h-8 rounded-lg flex items-center justify-center ${accentMap[accent] || accentMap.primary}`}>
            {icon}
          </div>
          <h3 className="text-sm font-700 text-navy-900">{title}</h3>
        </div>
        {action && <div>{action}</div>}
      </div>
      <div className="p-5">{children}</div>
    </div>
  );
}

function ToggleField({ label, desc, value, onChange }: {
  label: string; desc?: string; value: boolean; onChange: (v: boolean) => void;
}) {
  return (
    <div className="flex items-start justify-between gap-4 py-3 border-b border-navy-50 last:border-0">
      <div className="flex-1 min-w-0">
        <p className="text-sm font-600 text-navy-800">{label}</p>
        {desc && <p className="text-xs text-navy-400 mt-0.5">{desc}</p>}
      </div>
      <button type="button" onClick={() => onChange(!value)}
        className={`shrink-0 transition-colors ${value ? 'text-primary-600' : 'text-navy-300'}`}>
        {value ? <ToggleRight size={28} /> : <ToggleLeft size={28} />}
      </button>
    </div>
  );
}

function StatusBadge({ status }: { status: string }) {
  const map: Record<string, string> = {
    draft: 'bg-gray-100 text-gray-600',
    configured: 'bg-blue-100 text-blue-700',
    staged: 'bg-amber-100 text-amber-700',
    open: 'bg-green-100 text-green-700',
    locked: 'bg-rose-100 text-rose-700',
    'à venir': 'bg-sky-100 text-sky-700',
    'en cours': 'bg-green-100 text-green-700',
    terminée: 'bg-gray-100 text-gray-600',
  };
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-600 ${map[status] || 'bg-gray-100 text-gray-600'}`}>
      {STAGING_LABELS[status] || status}
    </span>
  );
}

// ─── Main Component ───────────────────────────────────────────────────────────

export default function AdminEventConfigPage() {
  const { user } = useAuth();
  const { showToast, toasts, removeToast } = useToast();
  const supabase = createClient();

  const [activeTab, setActiveTab] = useState<TabKey>('dates');
  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [selectedCompId, setSelectedCompId] = useState<string>('');
  const [selectedComp, setSelectedComp] = useState<Competition | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  // Tatamis
  const [tatamis, setTatamis] = useState<TatamiVenue[]>([]);
  const [tatamiForm, setTatamiForm] = useState({ tatami_number: '', tatami_name: '', category_name: '' });
  const [editingTatamiId, setEditingTatamiId] = useState<string | null>(null);

  // Judges
  const [judgeProfiles, setJudgeProfiles] = useState<JudgeProfile[]>([]);
  const [judgeAssignments, setJudgeAssignments] = useState<JudgeAssignment[]>([]);
  const [judgeSearch, setJudgeSearch] = useState('');
  const [assignForm, setAssignForm] = useState({ judge_id: '', judge_role: 'juge_central', tatami_number: '', session_label: '' });

  // Categories
  const [categories, setCategories] = useState<CompCategory[]>([]);
  const [catForm, setCatForm] = useState<Partial<CompCategory>>({
    name: '', comp_type: 'Kyorugi', gender: 'H', age_group: 'Senior',
    weight_min: 0, weight_max: 999, weight_label: '', max_participants: 32,
    bracket_type: 'single_elimination', is_active: true, sort_order: 0, category_difficulty: 'standard',
  });
  const [editingCatId, setEditingCatId] = useState<string | null>(null);
  const [showCatForm, setShowCatForm] = useState(false);

  // Rules
  const [rules, setRules] = useState<CompRule[]>([]);
  const [ruleForm, setRuleForm] = useState({ rule_type: 'eligibility', title: '', description: '', is_mandatory: true, sort_order: 0 });
  const [editingRuleId, setEditingRuleId] = useState<string | null>(null);
  const [showRuleForm, setShowRuleForm] = useState(false);

  // Dates form (mirrors competition fields)
  const [datesForm, setDatesForm] = useState({
    date_start: '', date_end: '', registration_deadline: '',
    location: '', venue: '', city: '', address: '', organizer: '',
    level: 'Régional', capacity: 0, tatami_count: 0,
    require_medical_cert: true, require_licence: true, require_federal_insurance: true,
    staging_status: 'draft', is_public: true, contact_email: '', contact_phone: '',
  });

  // ─── Load competitions ────────────────────────────────────────────────────

  const loadCompetitions = useCallback(async () => {
    setLoading(true);
    const { data, error } = await supabase
      .from('competitions')
      .select('id, name, comp_type, status, date_start, date_end, registration_deadline, location, venue, city, address, organizer, level, capacity, tatami_count, require_medical_cert, require_licence, require_federal_insurance, staging_status, is_public, contact_email, contact_phone')
      .order('created_at', { ascending: false });
    if (error) { showToast('Erreur chargement compétitions', 'error'); }
    else { setCompetitions(data || []); }
    setLoading(false);
  }, [supabase, showToast]);

  useEffect(() => { loadCompetitions(); }, [loadCompetitions]);

  // ─── Select competition ───────────────────────────────────────────────────

  const handleSelectComp = useCallback(async (compId: string) => {
    setSelectedCompId(compId);
    const comp = competitions.find(c => c.id === compId) || null;
    setSelectedComp(comp);
    if (comp) {
      setDatesForm({
        date_start: comp.date_start || '',
        date_end: comp.date_end || '',
        registration_deadline: comp.registration_deadline || '',
        location: comp.location || '',
        venue: comp.venue || '',
        city: comp.city || '',
        address: comp.address || '',
        organizer: comp.organizer || '',
        level: comp.level || 'Régional',
        capacity: comp.capacity || 0,
        tatami_count: comp.tatami_count || 0,
        require_medical_cert: comp.require_medical_cert ?? true,
        require_licence: comp.require_licence ?? true,
        require_federal_insurance: comp.require_federal_insurance ?? true,
        staging_status: comp.staging_status || 'draft',
        is_public: comp.is_public ?? true,
        contact_email: comp.contact_email || '',
        contact_phone: comp.contact_phone || '',
      });
      // Load related data
      await Promise.all([
        loadTatamis(compId),
        loadJudgeAssignments(compId),
        loadCategories(compId),
        loadRules(compId),
      ]);
    }
  }, [competitions]);

  // ─── Tatamis ──────────────────────────────────────────────────────────────

  const loadTatamis = async (compId: string) => {
    const { data } = await supabase
      .from('tatami_sessions')
      .select('id, tatami_number, tatami_name, tatami_status, category_name')
      .eq('competition_id', compId)
      .order('tatami_number');
    setTatamis(data || []);
  };

  const saveTatami = async () => {
    if (!selectedCompId || !tatamiForm.tatami_number) return;
    setSaving(true);
    const payload = {
      competition_id: selectedCompId,
      tatami_number: parseInt(tatamiForm.tatami_number),
      tatami_name: tatamiForm.tatami_name,
      category_name: tatamiForm.category_name,
      tatami_status: 'idle' as const,
    };
    if (editingTatamiId) {
      const { error } = await supabase.from('tatami_sessions').update(payload).eq('id', editingTatamiId);
      if (error) showToast('Erreur mise à jour tatami', 'error');
      else { showToast('Tatami mis à jour', 'success'); setEditingTatamiId(null); }
    } else {
      const { error } = await supabase.from('tatami_sessions').insert(payload);
      if (error) showToast('Erreur ajout tatami', 'error');
      else showToast('Tatami ajouté', 'success');
    }
    setTatamiForm({ tatami_number: '', tatami_name: '', category_name: '' });
    await loadTatamis(selectedCompId);
    setSaving(false);
  };

  const deleteTatami = async (id: string) => {
    const { error } = await supabase.from('tatami_sessions').delete().eq('id', id);
    if (error) showToast('Erreur suppression', 'error');
    else { showToast('Tatami supprimé', 'success'); await loadTatamis(selectedCompId); }
  };

  // ─── Judges ───────────────────────────────────────────────────────────────

  const loadJudgeProfiles = useCallback(async (q: string) => {
    const query = supabase.from('judge_profiles').select('*').eq('is_active', true).order('full_name');
    if (q) query.ilike('full_name', `%${q}%`);
    const { data } = await query.limit(20);
    setJudgeProfiles(data || []);
  }, [supabase]);

  const loadJudgeAssignments = async (compId: string) => {
    const { data } = await supabase
      .from('judge_assignments')
      .select('id, judge_id, judge_name, judge_role, tatami_number, session_label, assignment_status')
      .eq('competition_id', compId)
      .order('tatami_number');
    setJudgeAssignments(data || []);
  };

  useEffect(() => { loadJudgeProfiles(judgeSearch); }, [judgeSearch, loadJudgeProfiles]);

  const assignJudge = async () => {
    if (!selectedCompId || !assignForm.judge_id) return;
    setSaving(true);
    const judge = judgeProfiles.find(j => j.id === assignForm.judge_id);
    const { error } = await supabase.from('judge_assignments').insert({
      competition_id: selectedCompId,
      judge_id: assignForm.judge_id,
      judge_name: judge?.full_name || '',
      judge_role: assignForm.judge_role,
      tatami_number: assignForm.tatami_number ? parseInt(assignForm.tatami_number) : null,
      session_label: assignForm.session_label,
      assignment_status: 'assigned',
      assigned_by: user?.id,
    });
    if (error) showToast('Erreur assignation juge', 'error');
    else { showToast('Juge assigné', 'success'); setAssignForm({ judge_id: '', judge_role: 'juge_central', tatami_number: '', session_label: '' }); }
    await loadJudgeAssignments(selectedCompId);
    setSaving(false);
  };

  const removeJudgeAssignment = async (id: string) => {
    const { error } = await supabase.from('judge_assignments').delete().eq('id', id);
    if (error) showToast('Erreur suppression', 'error');
    else { showToast('Assignation supprimée', 'success'); await loadJudgeAssignments(selectedCompId); }
  };

  // ─── Categories ───────────────────────────────────────────────────────────

  const loadCategories = async (compId: string) => {
    const { data } = await supabase
      .from('competition_categories')
      .select('*')
      .eq('competition_id', compId)
      .order('sort_order');
    setCategories(data || []);
  };

  const saveCategory = async () => {
    if (!selectedCompId || !catForm.name) return;
    setSaving(true);
    const payload = { ...catForm, competition_id: selectedCompId, created_by: user?.id };
    if (editingCatId) {
      const { error } = await supabase.from('competition_categories').update(payload).eq('id', editingCatId);
      if (error) showToast('Erreur mise à jour catégorie', 'error');
      else { showToast('Catégorie mise à jour', 'success'); setEditingCatId(null); setShowCatForm(false); }
    } else {
      const { error } = await supabase.from('competition_categories').insert(payload);
      if (error) showToast('Erreur ajout catégorie', 'error');
      else { showToast('Catégorie ajoutée', 'success'); setShowCatForm(false); }
    }
    setCatForm({ name: '', comp_type: 'Kyorugi', gender: 'H', age_group: 'Senior', weight_min: 0, weight_max: 999, weight_label: '', max_participants: 32, bracket_type: 'single_elimination', is_active: true, sort_order: 0, category_difficulty: 'standard' });
    await loadCategories(selectedCompId);
    setSaving(false);
  };

  const deleteCategory = async (id: string) => {
    const { error } = await supabase.from('competition_categories').delete().eq('id', id);
    if (error) showToast('Erreur suppression', 'error');
    else { showToast('Catégorie supprimée', 'success'); await loadCategories(selectedCompId); }
  };

  const editCategory = (cat: CompCategory) => {
    setCatForm({ ...cat });
    setEditingCatId(cat.id);
    setShowCatForm(true);
  };

  // ─── Rules ────────────────────────────────────────────────────────────────

  const loadRules = async (compId: string) => {
    const { data } = await supabase
      .from('competition_rules')
      .select('*')
      .eq('competition_id', compId)
      .order('sort_order');
    setRules(data || []);
  };

  const saveRule = async () => {
    if (!selectedCompId || !ruleForm.title) return;
    setSaving(true);
    const payload = { ...ruleForm, competition_id: selectedCompId, created_by: user?.id };
    if (editingRuleId) {
      const { error } = await supabase.from('competition_rules').update(payload).eq('id', editingRuleId);
      if (error) showToast('Erreur mise à jour règle', 'error');
      else { showToast('Règle mise à jour', 'success'); setEditingRuleId(null); setShowRuleForm(false); }
    } else {
      const { error } = await supabase.from('competition_rules').insert(payload);
      if (error) showToast('Erreur ajout règle', 'error');
      else { showToast('Règle ajoutée', 'success'); setShowRuleForm(false); }
    }
    setRuleForm({ rule_type: 'eligibility', title: '', description: '', is_mandatory: true, sort_order: 0 });
    await loadRules(selectedCompId);
    setSaving(false);
  };

  const deleteRule = async (id: string) => {
    const { error } = await supabase.from('competition_rules').delete().eq('id', id);
    if (error) showToast('Erreur suppression', 'error');
    else { showToast('Règle supprimée', 'success'); await loadRules(selectedCompId); }
  };

  const editRule = (rule: CompRule) => {
    setRuleForm({ rule_type: rule.rule_type, title: rule.title, description: rule.description, is_mandatory: rule.is_mandatory, sort_order: rule.sort_order });
    setEditingRuleId(rule.id);
    setShowRuleForm(true);
  };

  // ─── Save dates/info ──────────────────────────────────────────────────────

  const saveDates = async () => {
    if (!selectedCompId) return;
    setSaving(true);
    const { error } = await supabase.from('competitions').update({
      date_start: datesForm.date_start,
      date_end: datesForm.date_end,
      registration_deadline: datesForm.registration_deadline,
      location: datesForm.location,
      venue: datesForm.venue,
      city: datesForm.city,
      address: datesForm.address,
      organizer: datesForm.organizer,
      level: datesForm.level,
      capacity: datesForm.capacity,
      tatami_count: datesForm.tatami_count,
      require_medical_cert: datesForm.require_medical_cert,
      require_licence: datesForm.require_licence,
      require_federal_insurance: datesForm.require_federal_insurance,
      staging_status: datesForm.staging_status,
      is_public: datesForm.is_public,
      contact_email: datesForm.contact_email,
      contact_phone: datesForm.contact_phone,
    }).eq('id', selectedCompId);
    if (error) showToast('Erreur sauvegarde', 'error');
    else { showToast('Informations sauvegardées', 'success'); await loadCompetitions(); }
    setSaving(false);
  };

  // ─── Filtered competitions ────────────────────────────────────────────────

  const filteredComps = competitions.filter(c =>
    c.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
    c.comp_type.toLowerCase().includes(searchQuery.toLowerCase())
  );

  // ─── Render ───────────────────────────────────────────────────────────────

  return (
    <div className="min-h-screen bg-navy-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <div className="max-w-7xl mx-auto px-4 py-6">
        {/* Header */}
        <div className="flex items-center justify-between mb-6">
          <div>
            <h1 className="text-2xl font-800 text-navy-900">Configuration Événements</h1>
            <p className="text-sm text-navy-500 mt-0.5">Paramétrez les compétitions avant l&apos;ouverture des inscriptions</p>
          </div>
          {selectedComp && (
            <div className="flex items-center gap-2">
              <StatusBadge status={selectedComp.staging_status} />
              <span className="text-sm font-600 text-navy-700">{selectedComp.name}</span>
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
          {/* Left: Competition selector */}
          <div className="lg:col-span-1">
            <div className="bg-white rounded-2xl border border-navy-100 shadow-sm overflow-hidden">
              <div className="px-4 py-3 border-b border-navy-50 flex items-center gap-2">
                <Trophy size={16} className="text-primary-500" />
                <span className="text-sm font-700 text-navy-900">Compétitions</span>
              </div>
              <div className="p-3">
                <div className="relative mb-3">
                  <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
                  <input
                    type="text"
                    placeholder="Rechercher..."
                    value={searchQuery}
                    onChange={e => setSearchQuery(e.target.value)}
                    className="w-full pl-8 pr-3 py-2 text-xs border border-navy-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white"
                  />
                </div>
                {loading ? (
                  <div className="flex items-center justify-center py-8">
                    <RefreshCw size={18} className="animate-spin text-primary-400" />
                  </div>
                ) : filteredComps.length === 0 ? (
                  <p className="text-xs text-navy-400 text-center py-6">Aucune compétition</p>
                ) : (
                  <div className="space-y-1.5 max-h-[60vh] overflow-y-auto">
                    {filteredComps.map(comp => (
                      <button
                        key={comp.id}
                        onClick={() => handleSelectComp(comp.id)}
                        className={`w-full text-left px-3 py-2.5 rounded-xl transition-all text-xs ${
                          selectedCompId === comp.id
                            ? 'bg-primary-50 border border-primary-200 text-primary-700' :'hover:bg-navy-50 text-navy-700 border border-transparent'
                        }`}
                      >
                        <div className="font-600 truncate">{comp.name}</div>
                        <div className="flex items-center gap-1.5 mt-1">
                          <span className="text-navy-400">{comp.comp_type}</span>
                          <span className="text-navy-300">·</span>
                          <StatusBadge status={comp.staging_status} />
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Right: Config panels */}
          <div className="lg:col-span-3">
            {!selectedComp ? (
              <div className="bg-white rounded-2xl border border-navy-100 shadow-sm flex flex-col items-center justify-center py-20">
                <Settings size={40} className="text-navy-200 mb-4" />
                <p className="text-navy-500 font-600">Sélectionnez une compétition</p>
                <p className="text-navy-400 text-sm mt-1">pour configurer ses paramètres</p>
              </div>
            ) : (
              <>
                {/* Tabs */}
                <div className="flex gap-1 bg-white rounded-2xl border border-navy-100 shadow-sm p-1.5 mb-4 overflow-x-auto">
                  {TABS.map(tab => (
                    <button
                      key={tab.key}
                      onClick={() => setActiveTab(tab.key)}
                      className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-600 whitespace-nowrap transition-all ${
                        activeTab === tab.key
                          ? 'bg-primary-600 text-white shadow-sm'
                          : 'text-navy-500 hover:bg-navy-50'
                      }`}
                    >
                      {tab.icon}
                      {tab.label}
                    </button>
                  ))}
                </div>

                {/* ── Tab: Dates & Infos ── */}
                {activeTab === 'dates' && (
                  <div className="space-y-4">
                    <SectionCard title="Dates de compétition" icon={<Calendar size={16} />} accent="blue">
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                        <div>
                          <label className={labelCls}>Date de début *</label>
                          <input type="date" value={datesForm.date_start} onChange={e => setDatesForm(f => ({ ...f, date_start: e.target.value }))} className={inputCls} />
                        </div>
                        <div>
                          <label className={labelCls}>Date de fin *</label>
                          <input type="date" value={datesForm.date_end} onChange={e => setDatesForm(f => ({ ...f, date_end: e.target.value }))} className={inputCls} />
                        </div>
                        <div>
                          <label className={labelCls}>Clôture inscriptions</label>
                          <input type="date" value={datesForm.registration_deadline} onChange={e => setDatesForm(f => ({ ...f, registration_deadline: e.target.value }))} className={inputCls} />
                        </div>
                      </div>
                    </SectionCard>

                    <SectionCard title="Lieu & Salle" icon={<MapPin size={16} />} accent="purple">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                          <label className={labelCls}>Nom de la salle / venue</label>
                          <input type="text" value={datesForm.venue} onChange={e => setDatesForm(f => ({ ...f, venue: e.target.value }))} className={inputCls} placeholder="Ex: Salle Omnisports de Yaoundé" />
                        </div>
                        <div>
                          <label className={labelCls}>Ville</label>
                          <input type="text" value={datesForm.city} onChange={e => setDatesForm(f => ({ ...f, city: e.target.value }))} className={inputCls} placeholder="Ex: Yaoundé" />
                        </div>
                        <div className="sm:col-span-2">
                          <label className={labelCls}>Adresse complète</label>
                          <input type="text" value={datesForm.address} onChange={e => setDatesForm(f => ({ ...f, address: e.target.value }))} className={inputCls} placeholder="Adresse complète" />
                        </div>
                        <div>
                          <label className={labelCls}>Localisation / Région</label>
                          <input type="text" value={datesForm.location} onChange={e => setDatesForm(f => ({ ...f, location: e.target.value }))} className={inputCls} placeholder="Ex: Centre" />
                        </div>
                        <div>
                          <label className={labelCls}>Nombre de tatamis</label>
                          <input type="number" min={0} value={datesForm.tatami_count} onChange={e => setDatesForm(f => ({ ...f, tatami_count: parseInt(e.target.value) || 0 }))} className={inputCls} />
                        </div>
                      </div>
                    </SectionCard>

                    <SectionCard title="Organisation & Statut" icon={<Settings size={16} />} accent="amber">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-4">
                        <div>
                          <label className={labelCls}>Organisateur</label>
                          <input type="text" value={datesForm.organizer} onChange={e => setDatesForm(f => ({ ...f, organizer: e.target.value }))} className={inputCls} />
                        </div>
                        <div>
                          <label className={labelCls}>Niveau</label>
                          <select value={datesForm.level} onChange={e => setDatesForm(f => ({ ...f, level: e.target.value }))} className={selectCls}>
                            {['Local', 'Régional', 'National', 'International', 'Interclubs'].map(l => <option key={l}>{l}</option>)}
                          </select>
                        </div>
                        <div>
                          <label className={labelCls}>Capacité max athlètes</label>
                          <input type="number" min={0} value={datesForm.capacity} onChange={e => setDatesForm(f => ({ ...f, capacity: parseInt(e.target.value) || 0 }))} className={inputCls} />
                        </div>
                        <div>
                          <label className={labelCls}>Statut de staging</label>
                          <select value={datesForm.staging_status} onChange={e => setDatesForm(f => ({ ...f, staging_status: e.target.value }))} className={selectCls}>
                            {STAGING_STATUSES.map(s => <option key={s} value={s}>{STAGING_LABELS[s]}</option>)}
                          </select>
                        </div>
                        <div>
                          <label className={labelCls}>Email contact</label>
                          <input type="email" value={datesForm.contact_email} onChange={e => setDatesForm(f => ({ ...f, contact_email: e.target.value }))} className={inputCls} />
                        </div>
                        <div>
                          <label className={labelCls}>Téléphone contact</label>
                          <input type="tel" value={datesForm.contact_phone} onChange={e => setDatesForm(f => ({ ...f, contact_phone: e.target.value }))} className={inputCls} />
                        </div>
                      </div>
                      <div className="border-t border-navy-50 pt-3">
                        <ToggleField label="Compétition publique" desc="Visible sur le portail public" value={datesForm.is_public} onChange={v => setDatesForm(f => ({ ...f, is_public: v }))} />
                        <ToggleField label="Certificat médical obligatoire" value={datesForm.require_medical_cert} onChange={v => setDatesForm(f => ({ ...f, require_medical_cert: v }))} />
                        <ToggleField label="Licence fédérale obligatoire" value={datesForm.require_licence} onChange={v => setDatesForm(f => ({ ...f, require_licence: v }))} />
                        <ToggleField label="Assurance fédérale obligatoire" value={datesForm.require_federal_insurance} onChange={v => setDatesForm(f => ({ ...f, require_federal_insurance: v }))} />
                      </div>
                    </SectionCard>

                    <div className="flex justify-end">
                      <button onClick={saveDates} disabled={saving}
                        className="flex items-center gap-2 px-5 py-2.5 bg-primary-600 text-white rounded-xl text-sm font-600 hover:bg-primary-700 disabled:opacity-50 transition-colors">
                        {saving ? <RefreshCw size={15} className="animate-spin" /> : <Save size={15} />}
                        Sauvegarder
                      </button>
                    </div>
                  </div>
                )}

                {/* ── Tab: Tatamis ── */}
                {activeTab === 'tatamis' && (
                  <div className="space-y-4">
                    <SectionCard title="Ajouter / Modifier un Tatami" icon={<MapPin size={16} />} accent="purple">
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-4">
                        <div>
                          <label className={labelCls}>Numéro de tatami *</label>
                          <input type="number" min={1} value={tatamiForm.tatami_number} onChange={e => setTatamiForm(f => ({ ...f, tatami_number: e.target.value }))} className={inputCls} placeholder="1" />
                        </div>
                        <div>
                          <label className={labelCls}>Nom / Libellé</label>
                          <input type="text" value={tatamiForm.tatami_name} onChange={e => setTatamiForm(f => ({ ...f, tatami_name: e.target.value }))} className={inputCls} placeholder="Ex: Tatami A" />
                        </div>
                        <div>
                          <label className={labelCls}>Catégorie assignée</label>
                          <input type="text" value={tatamiForm.category_name} onChange={e => setTatamiForm(f => ({ ...f, category_name: e.target.value }))} className={inputCls} placeholder="Ex: Senior -68kg" />
                        </div>
                      </div>
                      <div className="flex gap-2">
                        <button onClick={saveTatami} disabled={saving || !tatamiForm.tatami_number}
                          className="flex items-center gap-2 px-4 py-2 bg-primary-600 text-white rounded-xl text-sm font-600 hover:bg-primary-700 disabled:opacity-50 transition-colors">
                          {saving ? <RefreshCw size={14} className="animate-spin" /> : <Plus size={14} />}
                          {editingTatamiId ? 'Mettre à jour' : 'Ajouter'}
                        </button>
                        {editingTatamiId && (
                          <button onClick={() => { setEditingTatamiId(null); setTatamiForm({ tatami_number: '', tatami_name: '', category_name: '' }); }}
                            className="flex items-center gap-2 px-4 py-2 bg-navy-100 text-navy-700 rounded-xl text-sm font-600 hover:bg-navy-200 transition-colors">
                            <X size={14} /> Annuler
                          </button>
                        )}
                      </div>
                    </SectionCard>

                    <SectionCard title={`Tatamis configurés (${tatamis.length})`} icon={<Layers size={16} />} accent="blue">
                      {tatamis.length === 0 ? (
                        <div className="text-center py-8 text-navy-400 text-sm">Aucun tatami configuré</div>
                      ) : (
                        <div className="space-y-2">
                          {tatamis.map(t => (
                            <div key={t.id} className="flex items-center justify-between gap-3 p-3 bg-navy-50 rounded-xl">
                              <div className="flex items-center gap-3">
                                <div className="w-8 h-8 rounded-lg bg-primary-100 text-primary-700 flex items-center justify-center text-sm font-700">
                                  {t.tatami_number}
                                </div>
                                <div>
                                  <p className="text-sm font-600 text-navy-800">{t.tatami_name || `Tatami ${t.tatami_number}`}</p>
                                  {t.category_name && <p className="text-xs text-navy-500">{t.category_name}</p>}
                                </div>
                              </div>
                              <div className="flex items-center gap-2">
                                <button onClick={() => { setEditingTatamiId(t.id); setTatamiForm({ tatami_number: String(t.tatami_number), tatami_name: t.tatami_name || '', category_name: t.category_name || '' }); }}
                                  className="p-1.5 text-navy-400 hover:text-primary-600 hover:bg-primary-50 rounded-lg transition-colors">
                                  <Edit2 size={14} />
                                </button>
                                <button onClick={() => deleteTatami(t.id)}
                                  className="p-1.5 text-navy-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors">
                                  <Trash2 size={14} />
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </SectionCard>
                  </div>
                )}

                {/* ── Tab: Judges ── */}
                {activeTab === 'judges' && (
                  <div className="space-y-4">
                    <SectionCard title="Assigner un juge" icon={<UserCheck size={16} />} accent="green">
                      <div className="mb-3">
                        <label className={labelCls}>Rechercher un juge</label>
                        <div className="relative">
                          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
                          <input type="text" value={judgeSearch} onChange={e => setJudgeSearch(e.target.value)}
                            className="w-full pl-8 pr-3 py-2 text-sm border border-navy-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white"
                            placeholder="Nom du juge..." />
                        </div>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-4">
                        <div>
                          <label className={labelCls}>Juge *</label>
                          <select value={assignForm.judge_id} onChange={e => setAssignForm(f => ({ ...f, judge_id: e.target.value }))} className={selectCls}>
                            <option value="">-- Sélectionner --</option>
                            {judgeProfiles.map(j => (
                              <option key={j.id} value={j.id}>{j.full_name} ({j.judge_grade})</option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className={labelCls}>Rôle</label>
                          <select value={assignForm.judge_role} onChange={e => setAssignForm(f => ({ ...f, judge_role: e.target.value }))} className={selectCls}>
                            {JUDGE_ROLES.map(r => <option key={r.value} value={r.value}>{r.label}</option>)}
                          </select>
                        </div>
                        <div>
                          <label className={labelCls}>Tatami n°</label>
                          <input type="number" min={1} value={assignForm.tatami_number} onChange={e => setAssignForm(f => ({ ...f, tatami_number: e.target.value }))} className={inputCls} placeholder="1" />
                        </div>
                        <div>
                          <label className={labelCls}>Session / Label</label>
                          <input type="text" value={assignForm.session_label} onChange={e => setAssignForm(f => ({ ...f, session_label: e.target.value }))} className={inputCls} placeholder="Ex: Matin - Kyorugi" />
                        </div>
                      </div>
                      <button onClick={assignJudge} disabled={saving || !assignForm.judge_id}
                        className="flex items-center gap-2 px-4 py-2 bg-primary-600 text-white rounded-xl text-sm font-600 hover:bg-primary-700 disabled:opacity-50 transition-colors">
                        {saving ? <RefreshCw size={14} className="animate-spin" /> : <Plus size={14} />}
                        Assigner le juge
                      </button>
                    </SectionCard>

                    <SectionCard title={`Roster juges (${judgeAssignments.length})`} icon={<Users size={16} />} accent="blue">
                      {judgeAssignments.length === 0 ? (
                        <div className="text-center py-8 text-navy-400 text-sm">Aucun juge assigné</div>
                      ) : (
                        <div className="space-y-2">
                          {judgeAssignments.map(ja => (
                            <div key={ja.id} className="flex items-center justify-between gap-3 p-3 bg-navy-50 rounded-xl">
                              <div className="flex items-center gap-3">
                                <div className="w-8 h-8 rounded-full bg-green-100 text-green-700 flex items-center justify-center text-xs font-700">
                                  {ja.judge_name.charAt(0)}
                                </div>
                                <div>
                                  <p className="text-sm font-600 text-navy-800">{ja.judge_name}</p>
                                  <div className="flex items-center gap-2 mt-0.5">
                                    <span className="text-xs text-navy-500">{JUDGE_ROLES.find(r => r.value === ja.judge_role)?.label || ja.judge_role}</span>
                                    {ja.tatami_number && <span className="text-xs text-navy-400">· Tatami {ja.tatami_number}</span>}
                                    {ja.session_label && <span className="text-xs text-navy-400">· {ja.session_label}</span>}
                                  </div>
                                </div>
                              </div>
                              <div className="flex items-center gap-2">
                                <span className={`text-xs px-2 py-0.5 rounded-full font-600 ${ja.assignment_status === 'confirmed' ? 'bg-green-100 text-green-700' : 'bg-amber-100 text-amber-700'}`}>
                                  {ja.assignment_status}
                                </span>
                                <button onClick={() => removeJudgeAssignment(ja.id)}
                                  className="p-1.5 text-navy-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors">
                                  <Trash2 size={14} />
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </SectionCard>
                  </div>
                )}

                {/* ── Tab: Brackets ── */}
                {activeTab === 'brackets' && (
                  <div className="space-y-4">
                    <SectionCard title="Type de bracket par défaut" icon={<GitBranch size={16} />} accent="amber">
                      <p className="text-xs text-navy-500 mb-4">Le type de bracket défini ici s&apos;applique par défaut aux nouvelles catégories. Vous pouvez le personnaliser par catégorie dans l&apos;onglet Catégories.</p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {BRACKET_TYPES.map(bt => {
                          const isSelected = categories.some(c => c.bracket_type === bt.value);
                          return (
                            <div key={bt.value} className={`p-4 rounded-xl border-2 transition-all cursor-pointer ${isSelected ? 'border-primary-400 bg-primary-50' : 'border-navy-100 bg-white hover:border-navy-200'}`}>
                              <div className="flex items-start gap-3">
                                <div className={`w-5 h-5 rounded-full border-2 flex items-center justify-center mt-0.5 ${isSelected ? 'border-primary-500 bg-primary-500' : 'border-navy-300'}`}>
                                  {isSelected && <div className="w-2 h-2 rounded-full bg-white" />}
                                </div>
                                <div>
                                  <p className="text-sm font-700 text-navy-800">{bt.label}</p>
                                  <p className="text-xs text-navy-500 mt-0.5">{bt.desc}</p>
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </SectionCard>

                    <SectionCard title="Règles de participation" icon={<Shield size={16} />} accent="rose"
                      action={
                        <button onClick={() => { setShowRuleForm(true); setEditingRuleId(null); setRuleForm({ rule_type: 'eligibility', title: '', description: '', is_mandatory: true, sort_order: 0 }); }}
                          className="flex items-center gap-1.5 px-3 py-1.5 bg-primary-600 text-white rounded-lg text-xs font-600 hover:bg-primary-700 transition-colors">
                          <Plus size={13} /> Ajouter
                        </button>
                      }>
                      {showRuleForm && (
                        <div className="bg-navy-50 rounded-xl p-4 mb-4 border border-navy-100">
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-3">
                            <div>
                              <label className={labelCls}>Type de règle</label>
                              <select value={ruleForm.rule_type} onChange={e => setRuleForm(f => ({ ...f, rule_type: e.target.value }))} className={selectCls}>
                                {RULE_TYPES.map(rt => <option key={rt} value={rt}>{RULE_TYPE_LABELS[rt]}</option>)}
                              </select>
                            </div>
                            <div>
                              <label className={labelCls}>Titre *</label>
                              <input type="text" value={ruleForm.title} onChange={e => setRuleForm(f => ({ ...f, title: e.target.value }))} className={inputCls} placeholder="Titre de la règle" />
                            </div>
                            <div className="sm:col-span-2">
                              <label className={labelCls}>Description</label>
                              <textarea value={ruleForm.description} onChange={e => setRuleForm(f => ({ ...f, description: e.target.value }))} className={`${inputCls} resize-none`} rows={2} placeholder="Description détaillée..." />
                            </div>
                            <div>
                              <label className={labelCls}>Ordre</label>
                              <input type="number" min={0} value={ruleForm.sort_order} onChange={e => setRuleForm(f => ({ ...f, sort_order: parseInt(e.target.value) || 0 }))} className={inputCls} />
                            </div>
                            <div className="flex items-center gap-3 pt-5">
                              <ToggleField label="Obligatoire" value={ruleForm.is_mandatory} onChange={v => setRuleForm(f => ({ ...f, is_mandatory: v }))} />
                            </div>
                          </div>
                          <div className="flex gap-2">
                            <button onClick={saveRule} disabled={saving || !ruleForm.title}
                              className="flex items-center gap-1.5 px-3 py-1.5 bg-primary-600 text-white rounded-lg text-xs font-600 hover:bg-primary-700 disabled:opacity-50 transition-colors">
                              <Save size={13} /> {editingRuleId ? 'Mettre à jour' : 'Ajouter'}
                            </button>
                            <button onClick={() => { setShowRuleForm(false); setEditingRuleId(null); }}
                              className="flex items-center gap-1.5 px-3 py-1.5 bg-navy-100 text-navy-700 rounded-lg text-xs font-600 hover:bg-navy-200 transition-colors">
                              <X size={13} /> Annuler
                            </button>
                          </div>
                        </div>
                      )}
                      {rules.length === 0 ? (
                        <div className="text-center py-6 text-navy-400 text-sm">Aucune règle définie</div>
                      ) : (
                        <div className="space-y-2">
                          {rules.map(rule => (
                            <div key={rule.id} className="flex items-start justify-between gap-3 p-3 bg-navy-50 rounded-xl">
                              <div className="flex-1 min-w-0">
                                <div className="flex items-center gap-2 mb-1">
                                  <span className="text-xs px-2 py-0.5 rounded-full bg-blue-100 text-blue-700 font-600">{RULE_TYPE_LABELS[rule.rule_type]}</span>
                                  {rule.is_mandatory && <span className="text-xs px-2 py-0.5 rounded-full bg-rose-100 text-rose-700 font-600">Obligatoire</span>}
                                </div>
                                <p className="text-sm font-600 text-navy-800">{rule.title}</p>
                                {rule.description && <p className="text-xs text-navy-500 mt-0.5 line-clamp-2">{rule.description}</p>}
                              </div>
                              <div className="flex items-center gap-1 shrink-0">
                                <button onClick={() => editRule(rule)} className="p-1.5 text-navy-400 hover:text-primary-600 hover:bg-primary-50 rounded-lg transition-colors"><Edit2 size={13} /></button>
                                <button onClick={() => deleteRule(rule.id)} className="p-1.5 text-navy-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors"><Trash2 size={13} /></button>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </SectionCard>
                  </div>
                )}

                {/* ── Tab: Categories ── */}
                {activeTab === 'categories' && (
                  <div className="space-y-4">
                    <SectionCard title="Catégories Poids & Ceinture" icon={<Tag size={16} />} accent="primary"
                      action={
                        <button onClick={() => { setShowCatForm(true); setEditingCatId(null); setCatForm({ name: '', comp_type: 'Kyorugi', gender: 'H', age_group: 'Senior', weight_min: 0, weight_max: 999, weight_label: '', max_participants: 32, bracket_type: 'single_elimination', is_active: true, sort_order: 0, category_difficulty: 'standard' }); }}
                          className="flex items-center gap-1.5 px-3 py-1.5 bg-primary-600 text-white rounded-lg text-xs font-600 hover:bg-primary-700 transition-colors">
                          <Plus size={13} /> Nouvelle catégorie
                        </button>
                      }>

                      {showCatForm && (
                        <div className="bg-navy-50 rounded-xl p-4 mb-4 border border-navy-100">
                          <h4 className="text-sm font-700 text-navy-800 mb-3">{editingCatId ? 'Modifier la catégorie' : 'Nouvelle catégorie'}</h4>
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-3">
                            <div className="sm:col-span-2">
                              <label className={labelCls}>Nom de la catégorie *</label>
                              <input type="text" value={catForm.name || ''} onChange={e => setCatForm(f => ({ ...f, name: e.target.value }))} className={inputCls} placeholder="Ex: Senior Masculin -68kg" />
                            </div>
                            <div>
                              <label className={labelCls}>Discipline</label>
                              <select value={catForm.comp_type || 'Kyorugi'} onChange={e => setCatForm(f => ({ ...f, comp_type: e.target.value }))} className={selectCls}>
                                {COMP_TYPES.map(t => <option key={t}>{t}</option>)}
                              </select>
                            </div>
                            <div>
                              <label className={labelCls}>Genre</label>
                              <select value={catForm.gender || 'H'} onChange={e => setCatForm(f => ({ ...f, gender: e.target.value }))} className={selectCls}>
                                {GENDERS.map(g => <option key={g} value={g}>{g === 'H' ? 'Masculin' : g === 'F' ? 'Féminin' : 'Mixte'}</option>)}
                              </select>
                            </div>
                            <div>
                              <label className={labelCls}>Groupe d&apos;âge</label>
                              <select value={catForm.age_group || 'Senior'} onChange={e => setCatForm(f => ({ ...f, age_group: e.target.value }))} className={selectCls}>
                                {AGE_GROUPS.map(a => <option key={a}>{a}</option>)}
                              </select>
                            </div>
                            <div>
                              <label className={labelCls}>Libellé poids</label>
                              <input type="text" value={catForm.weight_label || ''} onChange={e => setCatForm(f => ({ ...f, weight_label: e.target.value }))} className={inputCls} placeholder="Ex: -68kg" />
                            </div>
                            <div>
                              <label className={labelCls}>Poids min (kg)</label>
                              <input type="number" min={0} value={catForm.weight_min ?? 0} onChange={e => setCatForm(f => ({ ...f, weight_min: parseFloat(e.target.value) || 0 }))} className={inputCls} />
                            </div>
                            <div>
                              <label className={labelCls}>Poids max (kg)</label>
                              <input type="number" min={0} value={catForm.weight_max ?? 999} onChange={e => setCatForm(f => ({ ...f, weight_max: parseFloat(e.target.value) || 999 }))} className={inputCls} />
                            </div>
                            <div>
                              <label className={labelCls}>Type de bracket</label>
                              <select value={catForm.bracket_type || 'single_elimination'} onChange={e => setCatForm(f => ({ ...f, bracket_type: e.target.value }))} className={selectCls}>
                                {BRACKET_TYPES.map(bt => <option key={bt.value} value={bt.value}>{bt.label}</option>)}
                              </select>
                            </div>
                            <div>
                              <label className={labelCls}>Max participants</label>
                              <input type="number" min={2} value={catForm.max_participants ?? 32} onChange={e => setCatForm(f => ({ ...f, max_participants: parseInt(e.target.value) || 32 }))} className={inputCls} />
                            </div>
                            <div>
                              <label className={labelCls}>Niveau de difficulté</label>
                              <select value={catForm.category_difficulty || 'standard'} onChange={e => setCatForm(f => ({ ...f, category_difficulty: e.target.value }))} className={selectCls}>
                                {DIFFICULTY_LEVELS.map(d => <option key={d} value={d}>{d.charAt(0).toUpperCase() + d.slice(1)}</option>)}
                              </select>
                            </div>
                            <div>
                              <label className={labelCls}>Ordre d&apos;affichage</label>
                              <input type="number" min={0} value={catForm.sort_order ?? 0} onChange={e => setCatForm(f => ({ ...f, sort_order: parseInt(e.target.value) || 0 }))} className={inputCls} />
                            </div>
                          </div>
                          <div className="flex items-center gap-4 mb-3">
                            <ToggleField label="Catégorie active" value={catForm.is_active ?? true} onChange={v => setCatForm(f => ({ ...f, is_active: v }))} />
                          </div>
                          <div className="flex gap-2">
                            <button onClick={saveCategory} disabled={saving || !catForm.name}
                              className="flex items-center gap-1.5 px-3 py-1.5 bg-primary-600 text-white rounded-lg text-xs font-600 hover:bg-primary-700 disabled:opacity-50 transition-colors">
                              <Save size={13} /> {editingCatId ? 'Mettre à jour' : 'Ajouter'}
                            </button>
                            <button onClick={() => { setShowCatForm(false); setEditingCatId(null); }}
                              className="flex items-center gap-1.5 px-3 py-1.5 bg-navy-100 text-navy-700 rounded-lg text-xs font-600 hover:bg-navy-200 transition-colors">
                              <X size={13} /> Annuler
                            </button>
                          </div>
                        </div>
                      )}

                      {categories.length === 0 ? (
                        <div className="text-center py-8 text-navy-400 text-sm">Aucune catégorie configurée</div>
                      ) : (
                        <div className="overflow-x-auto">
                          <table className="w-full text-xs">
                            <thead>
                              <tr className="border-b border-navy-100">
                                <th className="text-left py-2 px-2 text-navy-500 font-600">Catégorie</th>
                                <th className="text-left py-2 px-2 text-navy-500 font-600">Discipline</th>
                                <th className="text-left py-2 px-2 text-navy-500 font-600">Genre / Âge</th>
                                <th className="text-left py-2 px-2 text-navy-500 font-600">Poids</th>
                                <th className="text-left py-2 px-2 text-navy-500 font-600">Bracket</th>
                                <th className="text-left py-2 px-2 text-navy-500 font-600">Max</th>
                                <th className="text-left py-2 px-2 text-navy-500 font-600">Statut</th>
                                <th className="py-2 px-2"></th>
                              </tr>
                            </thead>
                            <tbody>
                              {categories.map(cat => (
                                <tr key={cat.id} className="border-b border-navy-50 hover:bg-navy-50 transition-colors">
                                  <td className="py-2 px-2 font-600 text-navy-800">{cat.name}</td>
                                  <td className="py-2 px-2 text-navy-600">{cat.comp_type}</td>
                                  <td className="py-2 px-2 text-navy-600">{cat.gender === 'H' ? 'M' : cat.gender} / {cat.age_group}</td>
                                  <td className="py-2 px-2 text-navy-600">{cat.weight_label || `${cat.weight_min}-${cat.weight_max}kg`}</td>
                                  <td className="py-2 px-2 text-navy-600">{BRACKET_TYPES.find(b => b.value === cat.bracket_type)?.label || cat.bracket_type}</td>
                                  <td className="py-2 px-2 text-navy-600">{cat.max_participants}</td>
                                  <td className="py-2 px-2">
                                    <span className={`px-2 py-0.5 rounded-full font-600 ${cat.is_active ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-500'}`}>
                                      {cat.is_active ? 'Active' : 'Inactive'}
                                    </span>
                                  </td>
                                  <td className="py-2 px-2">
                                    <div className="flex items-center gap-1">
                                      <button onClick={() => editCategory(cat)} className="p-1 text-navy-400 hover:text-primary-600 hover:bg-primary-50 rounded transition-colors"><Edit2 size={13} /></button>
                                      <button onClick={() => deleteCategory(cat.id)} className="p-1 text-navy-400 hover:text-rose-600 hover:bg-rose-50 rounded transition-colors"><Trash2 size={13} /></button>
                                    </div>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </SectionCard>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
