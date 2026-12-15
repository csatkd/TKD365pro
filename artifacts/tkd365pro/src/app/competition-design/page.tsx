'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useStaffGuard } from '@/hooks/useStaffGuard';
import { canWriteBracketData } from '@/lib/bracketPermissions';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { Trophy, Plus, Save, X, RefreshCw, Pencil, Trash2, Search, ChevronDown, ChevronUp, Swords, Star, Layers, Scale, BookOpen, UserCheck, GitBranch, Settings2, CheckCircle2, AlertCircle, Clock, Globe, FileText, Shield, Flag, Hash, ToggleLeft, ToggleRight, CalendarDays, MapPin, Building2, Timer, Calendar } from 'lucide-react';

// ─── Types ────────────────────────────────────────────────────────────────────

interface Competition {
  id: string;
  name: string;
  comp_type: string;
  status: string;
  date_start: string;
  date_end: string;
  date_display: string;
  location: string;
  venue: string;
  city: string;
  level: string;
  organizer: string;
}

interface CompetitionCategory {
  id: string;
  competition_id: string;
  name: string;
  comp_type: string;
  gender: 'H' | 'F' | 'Mixte';
  age_group: string;
  weight_min: number;
  weight_max: number;
  weight_label: string;
  max_participants: number;
  bracket_type: string;
  is_active: boolean;
  sort_order: number;
}

interface CompetitionRule {
  id: string;
  competition_id: string;
  rule_type: string;
  title: string;
  description: string;
  is_mandatory: boolean;
  sort_order: number;
}

interface JudgeProfile {
  id: string;
  full_name: string;
  judge_grade: string;
  specialization: string;
  license_number: string | null;
  is_active: boolean;
}

interface JudgeAssignment {
  id: string;
  competition_id: string | null;
  judge_name: string;
  judge_role: string;
  tatami_number: number | null;
  session_label: string;
  assignment_status: string;
  conflict_flag: boolean;
}

interface CompetitionBracket {
  id: string;
  competition_id: string | null;
  category_name: string;
  bracket_type: string;
  participants_count: number;
  is_generated: boolean;
  generated_at: string | null;
}

interface TimelineEvent {
  id: string;
  competition_id: string;
  event_label: string;
  event_type: string;
  scheduled_at: string;
  duration_minutes: number;
  location_detail: string;
  notes: string;
  is_confirmed: boolean;
  sort_order: number;
}

type ActiveTab = 'overview' | 'categories' | 'brackets' | 'judges' | 'rules' | 'timeline';

// ─── Constants ────────────────────────────────────────────────────────────────

const BRACKET_TYPES: { value: string; label: string; color: string }[] = [
  { value: 'single_elimination', label: 'Élimination directe', color: 'bg-blue-100 text-blue-700' },
  { value: 'double_elimination', label: 'Double élimination', color: 'bg-purple-100 text-purple-700' },
  { value: 'repechage', label: 'Repêchage', color: 'bg-amber-100 text-amber-700' },
  { value: 'round_robin', label: 'Round Robin', color: 'bg-green-100 text-green-700' },
  { value: 'pool_play', label: 'Poules', color: 'bg-teal-100 text-teal-700' },
];

const AGE_GROUPS = ['U8', 'U10', 'U12', 'U14', 'U16', 'U18', 'Cadet', 'Junior', 'Senior', 'Vétéran'];

const RULE_TYPES: { value: string; label: string; icon: React.ElementType; color: string }[] = [
  { value: 'eligibility',   label: 'Éligibilité',    icon: Shield,    color: 'text-blue-600 bg-blue-50' },
  { value: 'registration',  label: 'Inscription',    icon: FileText,  color: 'text-green-600 bg-green-50' },
  { value: 'weigh_in',      label: 'Pesée',          icon: Scale,     color: 'text-amber-600 bg-amber-50' },
  { value: 'conduct',       label: 'Conduite',       icon: Flag,      color: 'text-purple-600 bg-purple-50' },
  { value: 'bracket',       label: 'Tableau',        icon: GitBranch, color: 'text-teal-600 bg-teal-50' },
  { value: 'protest',       label: 'Protestation',   icon: AlertCircle, color: 'text-red-600 bg-red-50' },
  { value: 'general',       label: 'Général',        icon: BookOpen,  color: 'text-gray-600 bg-gray-50' },
];

const JUDGE_ROLES: { value: string; label: string }[] = [
  { value: 'juge_central',    label: 'Juge Central' },
  { value: 'juge_lateral_1',  label: 'Juge Latéral 1' },
  { value: 'juge_lateral_2',  label: 'Juge Latéral 2' },
  { value: 'juge_poomsae',    label: 'Juge Poomsae' },
  { value: 'superviseur',     label: 'Superviseur' },
];

const TIMELINE_EVENT_TYPES: { value: string; label: string; color: string; icon: React.ElementType }[] = [
  { value: 'accreditation',   label: 'Accréditation',     color: 'bg-blue-100 text-blue-700',    icon: Shield },
  { value: 'weigh_in',        label: 'Pesée',             color: 'bg-amber-100 text-amber-700',  icon: Scale },
  { value: 'opening',         label: 'Cérémonie ouverture', color: 'bg-purple-100 text-purple-700', icon: Star },
  { value: 'kyorugi',         label: 'Kyorugi',           color: 'bg-primary-100 text-primary-700', icon: Swords },
  { value: 'poomsae',         label: 'Poomsae',           color: 'bg-violet-100 text-violet-700', icon: Star },
  { value: 'casse',           label: 'Casse',             color: 'bg-secondary-100 text-secondary-700', icon: Layers },
  { value: 'break',           label: 'Pause',             color: 'bg-gray-100 text-gray-600',    icon: Clock },
  { value: 'medal_ceremony',  label: 'Remise des médailles', color: 'bg-yellow-100 text-yellow-700', icon: Trophy },
  { value: 'closing',         label: 'Cérémonie clôture', color: 'bg-green-100 text-green-700',  icon: CheckCircle2 },
  { value: 'other',           label: 'Autre',             color: 'bg-gray-100 text-gray-600',    icon: CalendarDays },
];

const COMP_STATUS_CONFIG: Record<string, { label: string; color: string; icon: React.ElementType }> = {
  'à venir':  { label: 'À venir',  color: 'bg-blue-100 text-blue-700 border-blue-200',   icon: Clock },
  'en cours': { label: 'En cours', color: 'bg-green-100 text-green-700 border-green-200', icon: Globe },
  'terminée': { label: 'Terminée', color: 'bg-gray-100 text-gray-600 border-gray-200',    icon: CheckCircle2 },
};

const TYPE_CONFIG: Record<string, { icon: React.ElementType; color: string; bg: string }> = {
  Kyorugi: { icon: Swords, color: 'text-primary-700', bg: 'bg-primary-50' },
  Poomsae: { icon: Star,   color: 'text-purple-700',  bg: 'bg-purple-50' },
  Casse:   { icon: Layers, color: 'text-secondary-700', bg: 'bg-secondary-50' },
};

const COMP_LEVELS = ['National', 'Régional', 'Départemental', 'International', 'Club'];

const emptyCategory = (): Omit<CompetitionCategory, 'id' | 'competition_id'> => ({
  name: '', comp_type: 'Kyorugi', gender: 'H', age_group: 'Senior',
  weight_min: 0, weight_max: 999, weight_label: '', max_participants: 32,
  bracket_type: 'single_elimination', is_active: true, sort_order: 0,
});

const emptyRule = (): Omit<CompetitionRule, 'id' | 'competition_id'> => ({
  rule_type: 'eligibility', title: '', description: '', is_mandatory: true, sort_order: 0,
});

const emptyTimeline = (): Omit<TimelineEvent, 'id' | 'competition_id'> => ({
  event_label: '', event_type: 'kyorugi', scheduled_at: '',
  duration_minutes: 60, location_detail: '', notes: '', is_confirmed: false, sort_order: 0,
});

const emptyCompForm = () => ({
  name: '', comp_type: 'Kyorugi', status: 'à venir',
  date_start: '', date_end: '', date_display: '',
  location: '', venue: '', city: '', level: 'National', organizer: '',
});

// ─── Component ────────────────────────────────────────────────────────────────

export default function CompetitionDesignPage() {
  useStaffGuard();
  const { user, profile, isSuperAdmin } = useAuth();
  const canWriteBrackets = canWriteBracketData(profile, isSuperAdmin);
  const supabase = createClient();
  const { showToast, toasts, removeToast } = useToast();

  // Data
  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [selectedComp, setSelectedComp] = useState<Competition | null>(null);
  const [categories, setCategories] = useState<CompetitionCategory[]>([]);
  const [rules, setRules] = useState<CompetitionRule[]>([]);
  const [judges, setJudges] = useState<JudgeProfile[]>([]);
  const [assignments, setAssignments] = useState<JudgeAssignment[]>([]);
  const [brackets, setBrackets] = useState<CompetitionBracket[]>([]);
  const [timeline, setTimeline] = useState<TimelineEvent[]>([]);

  // UI state
  const [activeTab, setActiveTab] = useState<ActiveTab>('overview');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [searchComp, setSearchComp] = useState('');
  const [compDropOpen, setCompDropOpen] = useState(false);
  const [typeFilter, setTypeFilter] = useState<string>('all');

  // Forms
  const [showCategoryForm, setShowCategoryForm] = useState(false);
  const [editingCategory, setEditingCategory] = useState<CompetitionCategory | null>(null);
  const [categoryForm, setCategoryForm] = useState(emptyCategory());

  const [showRuleForm, setShowRuleForm] = useState(false);
  const [editingRule, setEditingRule] = useState<CompetitionRule | null>(null);
  const [ruleForm, setRuleForm] = useState(emptyRule());

  const [showJudgeAssignForm, setShowJudgeAssignForm] = useState(false);
  const [judgeAssignForm, setJudgeAssignForm] = useState({
    judge_name: '', judge_role: 'juge_central', tatami_number: 1,
    session_label: 'Session 1', assignment_status: 'assigned',
  });

  // Timeline form
  const [showTimelineForm, setShowTimelineForm] = useState(false);
  const [editingTimeline, setEditingTimeline] = useState<TimelineEvent | null>(null);
  const [timelineForm, setTimelineForm] = useState(emptyTimeline());

  // Create Competition modal
  const [showCreateComp, setShowCreateComp] = useState(false);
  const [compForm, setCompForm] = useState(emptyCompForm());

  // ─── Data Loading ──────────────────────────────────────────────────────────

  const loadCompetitions = useCallback(async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('competitions')
        .select('id,name,comp_type,status,date_start,date_end,date_display,location,venue,city,level,organizer')
        .order('date_start', { ascending: false });
      if (error) throw error;
      setCompetitions(data || []);
      if (data && data.length > 0 && !selectedComp) {
        setSelectedComp(data[0]);
      }
    } catch (err: unknown) {
      showToast((err as Error).message || 'Erreur chargement compétitions', 'error');
    } finally {
      setLoading(false);
    }
  }, [supabase, showToast, selectedComp]);

  const loadCompetitionData = useCallback(async (compId: string) => {
    try {
      const [catRes, ruleRes, judgeRes, assignRes, bracketRes, timelineRes] = await Promise.all([
        supabase.from('competition_categories').select('*').eq('competition_id', compId).order('sort_order'),
        supabase.from('competition_rules').select('*').eq('competition_id', compId).order('sort_order'),
        supabase.from('judge_profiles').select('id,full_name,judge_grade,specialization,license_number,is_active').eq('is_active', true),
        supabase.from('judge_assignments').select('*').eq('competition_id', compId),
        supabase.from('competition_brackets').select('*').eq('competition_id', compId),
        supabase.from('competition_timeline_events').select('*').eq('competition_id', compId).order('sort_order').order('scheduled_at'),
      ]);
      setCategories(catRes.data || []);
      setRules(ruleRes.data || []);
      setJudges(judgeRes.data || []);
      setAssignments(assignRes.data || []);
      setBrackets(bracketRes.data || []);
      setTimeline(timelineRes.data || []);
    } catch (err: unknown) {
      showToast((err as Error).message || 'Erreur chargement données', 'error');
    }
  }, [supabase, showToast]);

  useEffect(() => { loadCompetitions(); }, []);
  useEffect(() => { if (selectedComp) loadCompetitionData(selectedComp.id); }, [selectedComp]);

  // ─── Create Competition ────────────────────────────────────────────────────

  const createCompetition = async () => {
    if (!compForm.name.trim() || !compForm.date_start) {
      showToast('Le nom et la date de début sont requis', 'error'); return;
    }
    setSaving(true);
    try {
      const payload = {
        ...compForm,
        date_display: compForm.date_display || `${compForm.date_start}${compForm.date_end ? ` – ${compForm.date_end}` : ''}`,
        created_by: user?.id,
      };
      const { data, error } = await supabase.from('competitions').insert(payload).select().single();
      if (error) throw error;
      showToast('Compétition créée avec succès', 'success');
      setShowCreateComp(false);
      setCompForm(emptyCompForm());
      await loadCompetitions();
      if (data) setSelectedComp(data);
    } catch (err: unknown) {
      showToast((err as Error).message || 'Erreur création', 'error');
    } finally {
      setSaving(false);
    }
  };

  // ─── Category CRUD ─────────────────────────────────────────────────────────

  const openCategoryForm = (cat?: CompetitionCategory) => {
    if (cat) {
      setEditingCategory(cat);
      setCategoryForm({
        name: cat.name, comp_type: cat.comp_type, gender: cat.gender,
        age_group: cat.age_group, weight_min: cat.weight_min, weight_max: cat.weight_max,
        weight_label: cat.weight_label, max_participants: cat.max_participants,
        bracket_type: cat.bracket_type, is_active: cat.is_active, sort_order: cat.sort_order,
      });
    } else {
      setEditingCategory(null);
      setCategoryForm(emptyCategory());
    }
    setShowCategoryForm(true);
  };

  const saveCategory = async () => {
    if (!selectedComp || !categoryForm.name.trim()) {
      showToast('Le nom de la catégorie est requis', 'error'); return;
    }
    setSaving(true);
    try {
      const payload = { ...categoryForm, competition_id: selectedComp.id, created_by: user?.id };
      if (editingCategory) {
        const { error } = await supabase.from('competition_categories').update(payload).eq('id', editingCategory.id);
        if (error) throw error;
        showToast('Catégorie mise à jour', 'success');
      } else {
        const { error } = await supabase.from('competition_categories').insert(payload);
        if (error) throw error;
        showToast('Catégorie créée', 'success');
      }
      setShowCategoryForm(false);
      loadCompetitionData(selectedComp.id);
    } catch (err: unknown) {
      showToast((err as Error).message || 'Erreur sauvegarde', 'error');
    } finally {
      setSaving(false);
    }
  };

  const deleteCategory = async (id: string) => {
    if (!selectedComp) return;
    try {
      const { error } = await supabase.from('competition_categories').delete().eq('id', id);
      if (error) throw error;
      showToast('Catégorie supprimée', 'success');
      loadCompetitionData(selectedComp.id);
    } catch (err: unknown) {
      showToast((err as Error).message || 'Erreur suppression', 'error');
    }
  };

  // ─── Rule CRUD ─────────────────────────────────────────────────────────────

  const openRuleForm = (rule?: CompetitionRule) => {
    if (rule) {
      setEditingRule(rule);
      setRuleForm({ rule_type: rule.rule_type, title: rule.title, description: rule.description, is_mandatory: rule.is_mandatory, sort_order: rule.sort_order });
    } else {
      setEditingRule(null);
      setRuleForm(emptyRule());
    }
    setShowRuleForm(true);
  };

  const saveRule = async () => {
    if (!selectedComp || !ruleForm.title.trim()) {
      showToast('Le titre de la règle est requis', 'error'); return;
    }
    setSaving(true);
    try {
      const payload = { ...ruleForm, competition_id: selectedComp.id, created_by: user?.id };
      if (editingRule) {
        const { error } = await supabase.from('competition_rules').update(payload).eq('id', editingRule.id);
        if (error) throw error;
        showToast('Règle mise à jour', 'success');
      } else {
        const { error } = await supabase.from('competition_rules').insert(payload);
        if (error) throw error;
        showToast('Règle créée', 'success');
      }
      setShowRuleForm(false);
      loadCompetitionData(selectedComp.id);
    } catch (err: unknown) {
      showToast((err as Error).message || 'Erreur sauvegarde', 'error');
    } finally {
      setSaving(false);
    }
  };

  const deleteRule = async (id: string) => {
    if (!selectedComp) return;
    try {
      const { error } = await supabase.from('competition_rules').delete().eq('id', id);
      if (error) throw error;
      showToast('Règle supprimée', 'success');
      loadCompetitionData(selectedComp.id);
    } catch (err: unknown) {
      showToast((err as Error).message || 'Erreur suppression', 'error');
    }
  };

  // ─── Judge Assignment ──────────────────────────────────────────────────────

  const saveJudgeAssignment = async () => {
    if (!selectedComp || !judgeAssignForm.judge_name.trim()) {
      showToast('Le nom du juge est requis', 'error'); return;
    }
    setSaving(true);
    try {
      const { error } = await supabase.from('judge_assignments').insert({
        ...judgeAssignForm,
        competition_id: selectedComp.id,
        assigned_by: user?.id,
      });
      if (error) throw error;
      showToast('Juge affecté avec succès', 'success');
      setShowJudgeAssignForm(false);
      setJudgeAssignForm({ judge_name: '', judge_role: 'juge_central', tatami_number: 1, session_label: 'Session 1', assignment_status: 'assigned' });
      loadCompetitionData(selectedComp.id);
    } catch (err: unknown) {
      showToast((err as Error).message || 'Erreur affectation', 'error');
    } finally {
      setSaving(false);
    }
  };

  const removeAssignment = async (id: string) => {
    if (!selectedComp) return;
    try {
      const { error } = await supabase.from('judge_assignments').delete().eq('id', id);
      if (error) throw error;
      showToast('Affectation supprimée', 'success');
      loadCompetitionData(selectedComp.id);
    } catch (err: unknown) {
      showToast((err as Error).message || 'Erreur suppression', 'error');
    }
  };

  // ─── Bracket Generation ────────────────────────────────────────────────────

  const generateBracket = async (cat: CompetitionCategory) => {
    if (!selectedComp || !canWriteBrackets) return;
    setSaving(true);
    try {
      const existing = brackets.find(b => b.category_name === cat.name);
      if (existing) {
        const { error } = await supabase.from('competition_brackets').update({
          bracket_type: cat.bracket_type as 'single_elimination' | 'double_elimination' | 'repechage' | 'round_robin' | 'pool_play',
          participants_count: cat.max_participants,
          is_generated: true,
          generated_at: new Date().toISOString(),
          generated_by: user?.id,
        }).eq('id', existing.id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from('competition_brackets').insert({
          competition_id: selectedComp.id,
          category_name: cat.name,
          bracket_type: cat.bracket_type as 'single_elimination' | 'double_elimination' | 'repechage' | 'round_robin' | 'pool_play',
          participants_count: cat.max_participants,
          is_generated: true,
          generated_at: new Date().toISOString(),
          generated_by: user?.id,
        });
        if (error) throw error;
      }
      showToast(`Tableau généré pour ${cat.name}`, 'success');
      loadCompetitionData(selectedComp.id);
    } catch (err: unknown) {
      showToast((err as Error).message || 'Erreur génération tableau', 'error');
    } finally {
      setSaving(false);
    }
  };

  // ─── Timeline CRUD ─────────────────────────────────────────────────────────

  const openTimelineForm = (ev?: TimelineEvent) => {
    if (ev) {
      setEditingTimeline(ev);
      setTimelineForm({
        event_label: ev.event_label, event_type: ev.event_type,
        scheduled_at: ev.scheduled_at ? ev.scheduled_at.slice(0, 16) : '',
        duration_minutes: ev.duration_minutes, location_detail: ev.location_detail,
        notes: ev.notes, is_confirmed: ev.is_confirmed, sort_order: ev.sort_order,
      });
    } else {
      setEditingTimeline(null);
      setTimelineForm(emptyTimeline());
    }
    setShowTimelineForm(true);
  };

  const saveTimeline = async () => {
    if (!selectedComp || !timelineForm.event_label.trim()) {
      showToast('Le libellé de l\'événement est requis', 'error'); return;
    }
    setSaving(true);
    try {
      const payload = {
        ...timelineForm,
        competition_id: selectedComp.id,
        scheduled_at: timelineForm.scheduled_at ? new Date(timelineForm.scheduled_at).toISOString() : null,
        created_by: user?.id,
      };
      if (editingTimeline) {
        const { error } = await supabase.from('competition_timeline_events').update(payload).eq('id', editingTimeline.id);
        if (error) throw error;
        showToast('Événement mis à jour', 'success');
      } else {
        const { error } = await supabase.from('competition_timeline_events').insert(payload);
        if (error) throw error;
        showToast('Événement ajouté au calendrier', 'success');
      }
      setShowTimelineForm(false);
      loadCompetitionData(selectedComp.id);
    } catch (err: unknown) {
      showToast((err as Error).message || 'Erreur sauvegarde', 'error');
    } finally {
      setSaving(false);
    }
  };

  const deleteTimeline = async (id: string) => {
    if (!selectedComp) return;
    try {
      const { error } = await supabase.from('competition_timeline_events').delete().eq('id', id);
      if (error) throw error;
      showToast('Événement supprimé', 'success');
      loadCompetitionData(selectedComp.id);
    } catch (err: unknown) {
      showToast((err as Error).message || 'Erreur suppression', 'error');
    }
  };

  // ─── Helpers ───────────────────────────────────────────────────────────────

  const getBracketLabel = (val: string) => BRACKET_TYPES.find(b => b.value === val)?.label || val;
  const getBracketColor = (val: string) => BRACKET_TYPES.find(b => b.value === val)?.color || 'bg-gray-100 text-gray-600';
  const getRuleTypeConfig = (val: string) => RULE_TYPES.find(r => r.value === val) || RULE_TYPES[RULE_TYPES.length - 1];
  const getTimelineTypeConfig = (val: string) => TIMELINE_EVENT_TYPES.find(t => t.value === val) || TIMELINE_EVENT_TYPES[TIMELINE_EVENT_TYPES.length - 1];

  const filteredComps = competitions.filter(c => {
    const matchSearch = c.name.toLowerCase().includes(searchComp.toLowerCase()) ||
      c.city?.toLowerCase().includes(searchComp.toLowerCase());
    const matchType = typeFilter === 'all' || c.comp_type === typeFilter;
    return matchSearch && matchType;
  });

  const kpis = selectedComp ? [
    { label: 'Catégories',    value: categories.length,                  icon: Hash,      color: 'text-primary-600 bg-primary-50' },
    { label: 'Tableaux',      value: brackets.filter(b => b.is_generated).length, icon: GitBranch, color: 'text-purple-600 bg-purple-50' },
    { label: 'Juges affectés',value: assignments.length,                 icon: UserCheck, color: 'text-green-600 bg-green-50' },
    { label: 'Règles',        value: rules.length,                       icon: BookOpen,  color: 'text-amber-600 bg-amber-50' },
    { label: 'Calendrier',    value: timeline.length,                    icon: CalendarDays, color: 'text-teal-600 bg-teal-50' },
  ] : [];

  const allTabs: { key: ActiveTab; label: string; icon: React.ElementType; count?: number }[] = [
    { key: 'overview',    label: 'Vue d\'ensemble',  icon: Trophy },
    { key: 'categories',  label: 'Catégories',       icon: Scale,     count: categories.length },
    { key: 'brackets',    label: 'Tableaux',         icon: GitBranch, count: brackets.length },
    { key: 'judges',      label: 'Juges',            icon: UserCheck, count: assignments.length },
    { key: 'rules',       label: 'Règles',           icon: BookOpen,  count: rules.length },
    { key: 'timeline',    label: 'Calendrier',       icon: CalendarDays, count: timeline.length },
  ];
  const tabs = allTabs.filter((tab) => tab.key !== 'brackets' || canWriteBrackets);

  // ─── Render ────────────────────────────────────────────────────────────────

  return (
    <div className="min-h-screen bg-gray-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">

        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-8">
          <div>
            <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
              <Settings2 className="w-7 h-7 text-primary-600" />
              Conception de Compétitions
            </h1>
            <p className="text-sm text-gray-500 mt-1">
              Créez et gérez les compétitions Kyorugi, Poomsae et Casse — catégories, tableaux, calendrier et règles
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={loadCompetitions}
              className="flex items-center gap-2 px-4 py-2 text-sm text-gray-600 bg-white border border-gray-200 rounded-lg hover:bg-gray-50 transition-colors"
            >
              <RefreshCw className="w-4 h-4" /> Actualiser
            </button>
            <button
              onClick={() => setShowCreateComp(true)}
              className="flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-primary-600 rounded-lg hover:bg-primary-700 transition-colors"
            >
              <Plus className="w-4 h-4" /> Nouvelle compétition
            </button>
          </div>
        </div>

        {/* Type Filter + Competition Selector */}
        <div className="bg-white rounded-xl border border-gray-200 p-4 mb-6 shadow-sm space-y-3">
          {/* Discipline filter pills */}
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-xs font-semibold text-gray-500 uppercase tracking-wide">Discipline :</span>
            {[
              { value: 'all', label: 'Toutes', icon: Trophy },
              { value: 'Kyorugi', label: 'Kyorugi', icon: Swords },
              { value: 'Poomsae', label: 'Poomsae', icon: Star },
              { value: 'Casse', label: 'Casse', icon: Layers },
            ].map(f => {
              const FIcon = f.icon;
              return (
                <button
                  key={f.value}
                  onClick={() => setTypeFilter(f.value)}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium transition-colors ${
                    typeFilter === f.value
                      ? 'bg-primary-600 text-white' :'bg-gray-100 text-gray-600 hover:bg-gray-200'
                  }`}
                >
                  <FIcon className="w-3.5 h-3.5" />
                  {f.label}
                  {f.value !== 'all' && (
                    <span className={`ml-0.5 px-2 py-0.5 rounded-full text-[10px] font-bold ${typeFilter === f.value ? 'bg-white/20 text-white' : 'bg-white text-gray-500'}`}>
                      {competitions.filter(c => c.comp_type === f.value).length}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Competition selector */}
          <div className="flex flex-col sm:flex-row gap-3 items-start sm:items-center">
            <span className="text-sm font-medium text-gray-700 whitespace-nowrap">Compétition :</span>
            <div className="relative flex-1 max-w-md">
              <button
                onClick={() => setCompDropOpen(v => !v)}
                className="w-full flex items-center justify-between gap-2 px-3 py-2 bg-gray-50 border border-gray-200 rounded-lg text-sm hover:bg-gray-100 transition-colors"
              >
                <span className="truncate font-medium text-gray-800">
                  {selectedComp ? selectedComp.name : 'Sélectionner une compétition…'}
                </span>
                {compDropOpen ? <ChevronUp className="w-4 h-4 text-gray-400 flex-shrink-0" /> : <ChevronDown className="w-4 h-4 text-gray-400 flex-shrink-0" />}
              </button>
              {compDropOpen && (
                <div className="absolute z-20 top-full mt-1 w-full bg-white border border-gray-200 rounded-xl shadow-lg overflow-hidden">
                  <div className="p-2 border-b border-gray-100">
                    <div className="relative">
                      <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                      <input
                        type="text"
                        placeholder="Rechercher…"
                        value={searchComp}
                        onChange={e => setSearchComp(e.target.value)}
                        className="w-full pl-8 pr-3 py-1.5 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500"
                      />
                    </div>
                  </div>
                  <div className="max-h-56 overflow-y-auto">
                    {loading ? (
                      <div className="p-4 text-center text-sm text-gray-400">Chargement…</div>
                    ) : filteredComps.length === 0 ? (
                      <div className="p-4 text-center text-sm text-gray-400">Aucune compétition trouvée</div>
                    ) : filteredComps.map(c => {
                      const TypeIcon = TYPE_CONFIG[c.comp_type]?.icon || Trophy;
                      return (
                        <button
                          key={c.id}
                          onClick={() => { setSelectedComp(c); setCompDropOpen(false); setSearchComp(''); setActiveTab('overview'); }}
                          className={`w-full flex items-center gap-3 px-3 py-2.5 text-left hover:bg-gray-50 transition-colors ${selectedComp?.id === c.id ? 'bg-primary-50' : ''}`}
                        >
                          <TypeIcon className={`w-4 h-4 flex-shrink-0 ${TYPE_CONFIG[c.comp_type]?.color || 'text-gray-500'}`} />
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-gray-800 truncate">{c.name}</p>
                            <p className="text-xs text-gray-400">{c.date_display} · {c.city}</p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
            {selectedComp && (
              <div className="flex items-center gap-2 flex-wrap">
                {(() => {
                  const cfg = COMP_STATUS_CONFIG[selectedComp.status] || { label: selectedComp.status, color: 'bg-gray-100 text-gray-600 border-gray-200', icon: Clock };
                  const StatusIcon = cfg.icon;
                  return (
                    <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium border ${cfg.color}`}>
                      <StatusIcon className="w-3 h-3" /> {cfg.label}
                    </span>
                  );
                })()}
                <span className="text-xs text-gray-400">{selectedComp.level} · {selectedComp.organizer}</span>
              </div>
            )}
          </div>
        </div>

        {!selectedComp ? (
          <div className="bg-white rounded-xl border border-gray-200 p-16 text-center shadow-sm">
            <Trophy className="w-12 h-12 text-gray-300 mx-auto mb-4" />
            <p className="text-gray-500 font-medium mb-4">Sélectionnez une compétition pour commencer la conception</p>
            <button
              onClick={() => setShowCreateComp(true)}
              className="inline-flex items-center gap-2 px-5 py-2.5 bg-primary-600 text-white text-sm font-medium rounded-lg hover:bg-primary-700 transition-colors"
            >
              <Plus className="w-4 h-4" /> Créer une nouvelle compétition
            </button>
          </div>
        ) : (
          <>
            {/* KPI Row */}
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-4 mb-6">
              {kpis.map(kpi => {
                const KpiIcon = kpi.icon;
                return (
                  <div key={kpi.label} className="bg-white rounded-xl border border-gray-200 p-4 shadow-sm">
                    <div className="flex items-center gap-3">
                      <div className={`w-10 h-10 rounded-lg flex items-center justify-center ${kpi.color}`}>
                        <KpiIcon className="w-5 h-5" />
                      </div>
                      <div>
                        <p className="text-2xl font-bold text-gray-900">{kpi.value}</p>
                        <p className="text-xs text-gray-500">{kpi.label}</p>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Tabs */}
            <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
              <div className="flex overflow-x-auto border-b border-gray-200">
                {tabs.map(tab => {
                  const TabIcon = tab.icon;
                  return (
                    <button
                      key={tab.key}
                      onClick={() => setActiveTab(tab.key)}
                      className={`flex items-center gap-2 px-5 py-3.5 text-sm font-medium whitespace-nowrap border-b-2 transition-colors ${
                        activeTab === tab.key
                          ? 'border-primary-600 text-primary-700 bg-primary-50/50' :'border-transparent text-gray-500 hover:text-gray-700 hover:bg-gray-50'
                      }`}
                    >
                      <TabIcon className="w-4 h-4" />
                      {tab.label}
                      {tab.count !== undefined && (
                        <span className={`px-1.5 py-0.5 rounded-full text-xs font-semibold ${activeTab === tab.key ? 'bg-primary-100 text-primary-700' : 'bg-gray-100 text-gray-500'}`}>
                          {tab.count}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              <div className="p-6">

                {/* ── Overview Tab ── */}
                {activeTab === 'overview' && (
                  <div className="space-y-6">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                      {/* Competition Info */}
                      <div className="space-y-4">
                        <h3 className="text-sm font-semibold text-gray-700 uppercase tracking-wide">Informations générales</h3>
                        <div className="bg-gray-50 rounded-xl p-4 space-y-3">
                          {[
                            { label: 'Nom', value: selectedComp.name },
                            { label: 'Type', value: selectedComp.comp_type },
                            { label: 'Niveau', value: selectedComp.level },
                            { label: 'Organisateur', value: selectedComp.organizer },
                            { label: 'Dates', value: selectedComp.date_display },
                            { label: 'Lieu', value: `${selectedComp.venue}, ${selectedComp.city}` },
                          ].map(row => (
                            <div key={row.label} className="flex justify-between text-sm">
                              <span className="text-gray-500">{row.label}</span>
                              <span className="font-medium text-gray-800 text-right max-w-[60%]">{row.value}</span>
                            </div>
                          ))}
                        </div>
                      </div>

                      {/* Design Progress */}
                      <div className="space-y-4">
                        <h3 className="text-sm font-semibold text-gray-700 uppercase tracking-wide">Progression de la conception</h3>
                        <div className="space-y-3">
                          {[
                            { label: 'Catégories configurées', done: categories.length > 0, count: categories.length, tab: 'categories' as ActiveTab },
                            { label: 'Tableaux générés', done: brackets.some(b => b.is_generated), count: brackets.filter(b => b.is_generated).length, tab: 'brackets' as ActiveTab },
                            { label: 'Juges affectés', done: assignments.length > 0, count: assignments.length, tab: 'judges' as ActiveTab },
                            { label: 'Règles définies', done: rules.length > 0, count: rules.length, tab: 'rules' as ActiveTab },
                            { label: 'Calendrier configuré', done: timeline.length > 0, count: timeline.length, tab: 'timeline' as ActiveTab },
                          ].map(item => (
                            <button
                              key={item.label}
                              onClick={() => setActiveTab(item.tab)}
                              className="w-full flex items-center gap-3 p-3 bg-gray-50 rounded-xl hover:bg-gray-100 transition-colors text-left"
                            >
                              {item.done
                                ? <CheckCircle2 className="w-5 h-5 text-green-500 flex-shrink-0" />
                                : <AlertCircle className="w-5 h-5 text-amber-400 flex-shrink-0" />
                              }
                              <span className="flex-1 text-sm text-gray-700">{item.label}</span>
                              <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${item.done ? 'bg-green-100 text-green-700' : 'bg-amber-100 text-amber-700'}`}>
                                {item.count}
                              </span>
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* ── Categories Tab ── */}
                {activeTab === 'categories' && (
                  <div className="space-y-4">
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-semibold text-gray-700">Catégories & Divisions de Poids</h3>
                      <button
                        onClick={() => openCategoryForm()}
                        className="flex items-center gap-2 px-4 py-2 bg-primary-600 text-white text-sm font-medium rounded-lg hover:bg-primary-700 transition-colors"
                      >
                        <Plus className="w-4 h-4" /> Ajouter
                      </button>
                    </div>

                    {categories.length === 0 ? (
                      <div className="text-center py-12 text-gray-400">
                        <Scale className="w-10 h-10 mx-auto mb-3 opacity-40" />
                        <p className="text-sm">Aucune catégorie configurée</p>
                      </div>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-sm">
                          <thead>
                            <tr className="border-b border-gray-100">
                              {['Nom', 'Type', 'Genre', 'Âge', 'Poids', 'Format', 'Max', 'Statut', ''].map(h => (
                                <th key={h} className="text-left py-2 px-3 text-xs font-semibold text-gray-500 uppercase tracking-wide">{h}</th>
                              ))}
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-gray-50">
                            {categories.map(cat => {
                              const TypeIcon = TYPE_CONFIG[cat.comp_type]?.icon || Trophy;
                              return (
                                <tr key={cat.id} className="hover:bg-gray-50 transition-colors">
                                  <td className="py-3 px-3 font-medium text-gray-800">{cat.name}</td>
                                  <td className="py-3 px-3">
                                    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${TYPE_CONFIG[cat.comp_type]?.bg || 'bg-gray-100'} ${TYPE_CONFIG[cat.comp_type]?.color || 'text-gray-600'}`}>
                                      <TypeIcon className="w-3 h-3" /> {cat.comp_type}
                                    </span>
                                  </td>
                                  <td className="py-3 px-3">
                                    <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${cat.gender === 'H' ? 'bg-blue-100 text-blue-700' : cat.gender === 'F' ? 'bg-pink-100 text-pink-700' : 'bg-purple-100 text-purple-700'}`}>
                                      {cat.gender}
                                    </span>
                                  </td>
                                  <td className="py-3 px-3 text-gray-600">{cat.age_group}</td>
                                  <td className="py-3 px-3 font-mono text-gray-700">{cat.weight_label || `${cat.weight_min}–${cat.weight_max}kg`}</td>
                                  <td className="py-3 px-3">
                                    <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${getBracketColor(cat.bracket_type)}`}>
                                      {getBracketLabel(cat.bracket_type)}
                                    </span>
                                  </td>
                                  <td className="py-3 px-3 text-gray-600">{cat.max_participants}</td>
                                  <td className="py-3 px-3">
                                    <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${cat.is_active ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-500'}`}>
                                      {cat.is_active ? 'Actif' : 'Inactif'}
                                    </span>
                                  </td>
                                  <td className="py-3 px-3">
                                    <div className="flex items-center gap-1">
                                      <button onClick={() => openCategoryForm(cat)} className="p-1.5 text-gray-400 hover:text-primary-600 hover:bg-primary-50 rounded-lg transition-colors">
                                        <Pencil className="w-3.5 h-3.5" />
                                      </button>
                                      <button onClick={() => deleteCategory(cat.id)} className="p-1.5 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors">
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                    </div>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                )}

                {/* ── Brackets Tab ── */}
                {activeTab === 'brackets' && canWriteBrackets && (
                  <div className="space-y-4">
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-semibold text-gray-700">Génération des Tableaux</h3>
                      <p className="text-xs text-gray-400">Cliquez sur "Générer" pour créer le tableau d'une catégorie</p>
                    </div>

                    {categories.length === 0 ? (
                      <div className="text-center py-12 text-gray-400">
                        <GitBranch className="w-10 h-10 mx-auto mb-3 opacity-40" />
                        <p className="text-sm">Configurez d'abord des catégories</p>
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                        {categories.map(cat => {
                          const bracket = brackets.find(b => b.category_name === cat.name);
                          const TypeIcon = TYPE_CONFIG[cat.comp_type]?.icon || Trophy;
                          return (
                            <div key={cat.id} className="border border-gray-200 rounded-xl p-4 hover:border-primary-200 transition-colors">
                              <div className="flex items-start justify-between mb-3">
                                <div className="flex items-center gap-2">
                                  <TypeIcon className={`w-4 h-4 ${TYPE_CONFIG[cat.comp_type]?.color || 'text-gray-500'}`} />
                                  <span className="text-sm font-semibold text-gray-800 leading-tight">{cat.name}</span>
                                </div>
                                {bracket?.is_generated
                                  ? <CheckCircle2 className="w-4 h-4 text-green-500 flex-shrink-0" />
                                  : <Clock className="w-4 h-4 text-amber-400 flex-shrink-0" />
                                }
                              </div>
                              <div className="space-y-1.5 mb-4">
                                <div className="flex justify-between text-xs text-gray-500">
                                  <span>Format</span>
                                  <span className={`px-1.5 py-0.5 rounded text-xs font-medium ${getBracketColor(cat.bracket_type)}`}>
                                    {getBracketLabel(cat.bracket_type)}
                                  </span>
                                </div>
                                <div className="flex justify-between text-xs text-gray-500">
                                  <span>Participants max</span>
                                  <span className="font-medium text-gray-700">{cat.max_participants}</span>
                                </div>
                                {bracket?.is_generated && (
                                  <div className="flex justify-between text-xs text-gray-500">
                                    <span>Généré le</span>
                                    <span className="font-medium text-gray-700">
                                      {bracket.generated_at ? new Date(bracket.generated_at).toLocaleDateString('fr-FR') : '—'}
                                    </span>
                                  </div>
                                )}
                              </div>
                              <button
                                onClick={() => generateBracket(cat)}
                                disabled={saving}
                                className={`w-full flex items-center justify-center gap-2 py-2 text-xs font-medium rounded-lg transition-colors ${
                                  bracket?.is_generated
                                    ? 'bg-gray-100 text-gray-600 hover:bg-gray-200' :'bg-primary-600 text-white hover:bg-primary-700'
                                }`}
                              >
                                <GitBranch className="w-3.5 h-3.5" />
                                {bracket?.is_generated ? 'Regénérer' : 'Générer le tableau'}
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

                {/* ── Judges Tab ── */}
                {activeTab === 'judges' && (
                  <div className="space-y-4">
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-semibold text-gray-700">Affectation des Juges</h3>
                      <button
                        onClick={() => setShowJudgeAssignForm(true)}
                        className="flex items-center gap-2 px-4 py-2 bg-primary-600 text-white text-sm font-medium rounded-lg hover:bg-primary-700 transition-colors"
                      >
                        <Plus className="w-4 h-4" /> Affecter un juge
                      </button>
                    </div>

                    {judges.length > 0 && (
                      <div className="bg-blue-50 border border-blue-100 rounded-xl p-4">
                        <p className="text-xs font-semibold text-blue-700 mb-2 uppercase tracking-wide">Juges disponibles ({judges.length})</p>
                        <div className="flex flex-wrap gap-2">
                          {judges.map(j => (
                            <span key={j.id} className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-white border border-blue-200 rounded-full text-xs text-blue-800">
                              <UserCheck className="w-3 h-3" />
                              {j.full_name}
                              <span className="text-blue-400">· {j.judge_grade}</span>
                            </span>
                          ))}
                        </div>
                      </div>
                    )}

                    {assignments.length === 0 ? (
                      <div className="text-center py-12 text-gray-400">
                        <UserCheck className="w-10 h-10 mx-auto mb-3 opacity-40" />
                        <p className="text-sm">Aucun juge affecté</p>
                      </div>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-sm">
                          <thead>
                            <tr className="border-b border-gray-100">
                              {['Juge', 'Rôle', 'Tatami', 'Session', 'Statut', 'Conflit', ''].map(h => (
                                <th key={h} className="text-left py-2 px-3 text-xs font-semibold text-gray-500 uppercase tracking-wide">{h}</th>
                              ))}
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-gray-50">
                            {assignments.map(a => (
                              <tr key={a.id} className="hover:bg-gray-50 transition-colors">
                                <td className="py-3 px-3 font-medium text-gray-800">{a.judge_name}</td>
                                <td className="py-3 px-3 text-gray-600 text-xs">{JUDGE_ROLES.find(r => r.value === a.judge_role)?.label || a.judge_role}</td>
                                <td className="py-3 px-3">
                                  <span className="px-2 py-0.5 bg-gray-100 text-gray-700 rounded font-mono text-xs">T{a.tatami_number}</span>
                                </td>
                                <td className="py-3 px-3 text-gray-600 text-xs">{a.session_label}</td>
                                <td className="py-3 px-3">
                                  <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${
                                    a.assignment_status === 'confirmed' ? 'bg-green-100 text-green-700' :
                                    a.assignment_status === 'active' ? 'bg-blue-100 text-blue-700' :
                                    a.assignment_status === 'cancelled'? 'bg-red-100 text-red-700' : 'bg-amber-100 text-amber-700'
                                  }`}>
                                    {a.assignment_status}
                                  </span>
                                </td>
                                <td className="py-3 px-3">
                                  {a.conflict_flag
                                    ? <span className="flex items-center gap-1 text-xs text-red-600"><AlertCircle className="w-3.5 h-3.5" /> Conflit</span>
                                    : <span className="flex items-center gap-1 text-xs text-green-600"><CheckCircle2 className="w-3.5 h-3.5" /> OK</span>
                                  }
                                </td>
                                <td className="py-3 px-3">
                                  <button onClick={() => removeAssignment(a.id)} className="p-1.5 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors">
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                )}

                {/* ── Rules Tab ── */}
                {activeTab === 'rules' && (
                  <div className="space-y-4">
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-semibold text-gray-700">Règles de Participation</h3>
                      <button
                        onClick={() => openRuleForm()}
                        className="flex items-center gap-2 px-4 py-2 bg-primary-600 text-white text-sm font-medium rounded-lg hover:bg-primary-700 transition-colors"
                      >
                        <Plus className="w-4 h-4" /> Ajouter une règle
                      </button>
                    </div>

                    {rules.length === 0 ? (
                      <div className="text-center py-12 text-gray-400">
                        <BookOpen className="w-10 h-10 mx-auto mb-3 opacity-40" />
                        <p className="text-sm">Aucune règle définie</p>
                      </div>
                    ) : (
                      <div className="space-y-3">
                        {RULE_TYPES.map(rt => {
                          const typeRules = rules.filter(r => r.rule_type === rt.value);
                          if (typeRules.length === 0) return null;
                          const RuleIcon = rt.icon;
                          return (
                            <div key={rt.value}>
                              <div className={`flex items-center gap-2 px-3 py-1.5 rounded-lg mb-2 w-fit ${rt.color}`}>
                                <RuleIcon className="w-3.5 h-3.5" />
                                <span className="text-xs font-semibold uppercase tracking-wide">{rt.label}</span>
                              </div>
                              <div className="space-y-2 pl-2">
                                {typeRules.map(rule => (
                                  <div key={rule.id} className="flex items-start gap-3 p-3 bg-gray-50 rounded-xl border border-gray-100 hover:border-gray-200 transition-colors">
                                    <div className="flex-1 min-w-0">
                                      <div className="flex items-center gap-2 mb-1">
                                        <span className="text-sm font-semibold text-gray-800">{rule.title}</span>
                                        {rule.is_mandatory && (
                                          <span className="px-1.5 py-0.5 bg-red-100 text-red-600 text-xs rounded font-medium">Obligatoire</span>
                                        )}
                                      </div>
                                      <p className="text-xs text-gray-500 leading-relaxed">{rule.description}</p>
                                    </div>
                                    <div className="flex items-center gap-1 flex-shrink-0">
                                      <button onClick={() => openRuleForm(rule)} className="p-1.5 text-gray-400 hover:text-primary-600 hover:bg-primary-50 rounded-lg transition-colors">
                                        <Pencil className="w-3.5 h-3.5" />
                                      </button>
                                      <button onClick={() => deleteRule(rule.id)} className="p-1.5 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors">
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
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
                )}

                {/* ── Timeline Tab ── */}
                {activeTab === 'timeline' && (
                  <div className="space-y-4">
                    <div className="flex items-center justify-between">
                      <div>
                        <h3 className="text-sm font-semibold text-gray-700">Calendrier & Planning de la Compétition</h3>
                        <p className="text-xs text-gray-400 mt-0.5">Définissez le déroulement chronologique de l'événement</p>
                      </div>
                      <button
                        onClick={() => openTimelineForm()}
                        className="flex items-center gap-2 px-4 py-2 bg-primary-600 text-white text-sm font-medium rounded-lg hover:bg-primary-700 transition-colors"
                      >
                        <Plus className="w-4 h-4" /> Ajouter un créneau
                      </button>
                    </div>

                    {timeline.length === 0 ? (
                      <div className="text-center py-12 text-gray-400">
                        <CalendarDays className="w-10 h-10 mx-auto mb-3 opacity-40" />
                        <p className="text-sm">Aucun créneau planifié</p>
                        <p className="text-xs mt-1">Ajoutez les étapes clés : pesée, cérémonies, sessions de combat…</p>
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {timeline.map((ev, idx) => {
                          const typeCfg = getTimelineTypeConfig(ev.event_type);
                          const EvIcon = typeCfg.icon;
                          return (
                            <div key={ev.id} className="flex items-start gap-4">
                              {/* Timeline connector */}
                              <div className="flex flex-col items-center shrink-0 pt-1">
                                <div className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold ${typeCfg.color}`}>
                                  <EvIcon className="w-4 h-4" />
                                </div>
                                {idx < timeline.length - 1 && (
                                  <div className="w-0.5 h-6 bg-gray-200 mt-1" />
                                )}
                              </div>
                              {/* Event card */}
                              <div className={`flex-1 border rounded-xl p-4 mb-2 transition-colors ${ev.is_confirmed ? 'border-green-200 bg-green-50/30' : 'border-gray-200 bg-white hover:border-gray-300'}`}>
                                <div className="flex items-start justify-between gap-2">
                                  <div className="flex-1 min-w-0">
                                    <div className="flex items-center gap-2 flex-wrap mb-1">
                                      <span className="text-sm font-semibold text-gray-800">{ev.event_label}</span>
                                      <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${typeCfg.color}`}>
                                        {typeCfg.label}
                                      </span>
                                      {ev.is_confirmed && (
                                        <span className="flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-green-100 text-green-700">
                                          <CheckCircle2 className="w-3 h-3" /> Confirmé
                                        </span>
                                      )}
                                    </div>
                                    <div className="flex items-center gap-4 flex-wrap text-xs text-gray-500">
                                      {ev.scheduled_at && (
                                        <span className="flex items-center gap-1">
                                          <Calendar className="w-3 h-3" />
                                          {new Date(ev.scheduled_at).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })}
                                        </span>
                                      )}
                                      {ev.duration_minutes > 0 && (
                                        <span className="flex items-center gap-1">
                                          <Timer className="w-3 h-3" />
                                          {ev.duration_minutes} min
                                        </span>
                                      )}
                                      {ev.location_detail && (
                                        <span className="flex items-center gap-1">
                                          <MapPin className="w-3 h-3" />
                                          {ev.location_detail}
                                        </span>
                                      )}
                                    </div>
                                    {ev.notes && (
                                      <p className="text-xs text-gray-400 mt-1 italic">{ev.notes}</p>
                                    )}
                                  </div>
                                  <div className="flex items-center gap-1 shrink-0">
                                    <button onClick={() => openTimelineForm(ev)} className="p-1.5 text-gray-400 hover:text-primary-600 hover:bg-primary-50 rounded-lg transition-colors">
                                      <Pencil className="w-3.5 h-3.5" />
                                    </button>
                                    <button onClick={() => deleteTimeline(ev.id)} className="p-1.5 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors">
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

              </div>
            </div>
          </>
        )}
      </div>

      {/* ── Create Competition Modal ── */}
      {showCreateComp && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between p-5 border-b border-gray-100">
              <div>
                <h2 className="text-base font-bold text-gray-900">Nouvelle compétition</h2>
                <p className="text-xs text-gray-400 mt-0.5">Définissez les informations de base de la compétition</p>
              </div>
              <button onClick={() => setShowCreateComp(false)} className="p-2 text-gray-400 hover:text-gray-600 rounded-lg hover:bg-gray-100 transition-colors">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1">Nom de la compétition *</label>
                <input type="text" value={compForm.name} onChange={e => setCompForm(f => ({ ...f, name: e.target.value }))}
                  placeholder="ex: Championnat Régional Île-de-France 2026"
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-gray-600 mb-1">Discipline</label>
                  <select value={compForm.comp_type} onChange={e => setCompForm(f => ({ ...f, comp_type: e.target.value }))}
                    className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500">
                    {['Kyorugi', 'Poomsae', 'Casse'].map(t => (
                      <option key={t} value={t}>{t}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-600 mb-1">Niveau</label>
                  <select value={compForm.level} onChange={e => setCompForm(f => ({ ...f, level: e.target.value }))}
                    className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500">
                    {COMP_LEVELS.map(l => <option key={l} value={l}>{l}</option>)}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-gray-600 mb-1">Date de début *</label>
                  <input type="date" value={compForm.date_start} onChange={e => setCompForm(f => ({ ...f, date_start: e.target.value }))}
                    className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-600 mb-1">Date de fin</label>
                  <input type="date" value={compForm.date_end} onChange={e => setCompForm(f => ({ ...f, date_end: e.target.value }))}
                    className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500" />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1">Affichage des dates</label>
                <input type="text" value={compForm.date_display} onChange={e => setCompForm(f => ({ ...f, date_display: e.target.value }))}
                  placeholder="ex: 14-15 juin 2026 (laissez vide pour auto)"
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-gray-600 mb-1">Salle / Venue</label>
                  <div className="relative">
                    <Building2 className="absolute left-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                    <input type="text" value={compForm.venue} onChange={e => setCompForm(f => ({ ...f, venue: e.target.value }))}
                      placeholder="Palais des Sports"
                      className="w-full pl-8 pr-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500" />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-600 mb-1">Ville</label>
                  <div className="relative">
                    <MapPin className="absolute left-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                    <input type="text" value={compForm.city} onChange={e => setCompForm(f => ({ ...f, city: e.target.value }))}
                      placeholder="Paris"
                      className="w-full pl-8 pr-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500" />
                  </div>
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1">Adresse / Localisation</label>
                <input type="text" value={compForm.location} onChange={e => setCompForm(f => ({ ...f, location: e.target.value }))}
                  placeholder="12 rue des Sports, 75001 Paris"
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1">Organisateur</label>
                <input type="text" value={compForm.organizer} onChange={e => setCompForm(f => ({ ...f, organizer: e.target.value }))}
                  placeholder="Ligue Île-de-France de Taekwondo"
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1">Statut initial</label>
                <select value={compForm.status} onChange={e => setCompForm(f => ({ ...f, status: e.target.value }))}
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500">
                  <option value="à venir">À venir</option>
                  <option value="en cours">En cours</option>
                  <option value="terminée">Terminée</option>
                </select>
              </div>
            </div>
            <div className="flex gap-3 p-5 border-t border-gray-100">
              <button onClick={() => setShowCreateComp(false)} className="flex-1 px-4 py-2 text-sm text-gray-600 bg-gray-100 rounded-lg hover:bg-gray-200 transition-colors">
                Annuler
              </button>
              <button onClick={createCompetition} disabled={saving}
                className="flex-1 flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-white bg-primary-600 rounded-lg hover:bg-primary-700 transition-colors disabled:opacity-60">
                <Save className="w-4 h-4" /> {saving ? 'Création…' : 'Créer la compétition'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Category Form Modal ── */}
      {showCategoryForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between p-5 border-b border-gray-100">
              <h2 className="text-base font-bold text-gray-900">{editingCategory ? 'Modifier la catégorie' : 'Nouvelle catégorie'}</h2>
              <button onClick={() => setShowCategoryForm(false)} className="p-2 text-gray-400 hover:text-gray-600 rounded-lg hover:bg-gray-100 transition-colors">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1">Nom de la catégorie *</label>
                <input type="text" value={categoryForm.name} onChange={e => setCategoryForm(f => ({ ...f, name: e.target.value }))}
                  placeholder="ex: Senior Homme -68kg"
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-gray-600 mb-1">Type</label>
                  <select value={categoryForm.comp_type} onChange={e => setCategoryForm(f => ({ ...f, comp_type: e.target.value }))}
                    className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500">
                    {['Kyorugi', 'Poomsae', 'Casse'].map(t => <option key={t} value={t}>{t}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-600 mb-1">Genre</label>
                  <select value={categoryForm.gender} onChange={e => setCategoryForm(f => ({ ...f, gender: e.target.value as 'H' | 'F' | 'Mixte' }))}
                    className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500">
                    <option value="H">Homme</option>
                    <option value="F">Femme</option>
                    <option value="Mixte">Mixte</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-gray-600 mb-1">Groupe d'âge</label>
                  <select value={categoryForm.age_group} onChange={e => setCategoryForm(f => ({ ...f, age_group: e.target.value }))}
                    className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500">
                    {AGE_GROUPS.map(g => <option key={g} value={g}>{g}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-600 mb-1">Label poids</label>
                  <input type="text" value={categoryForm.weight_label} onChange={e => setCategoryForm(f => ({ ...f, weight_label: e.target.value }))}
                    placeholder="ex: -68kg"
                    className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500" />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-gray-600 mb-1">Poids min (kg)</label>
                  <input type="number" value={categoryForm.weight_min} onChange={e => setCategoryForm(f => ({ ...f, weight_min: Number(e.target.value) }))}
                    className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-600 mb-1">Poids max (kg)</label>
                  <input type="number" value={categoryForm.weight_max} onChange={e => setCategoryForm(f => ({ ...f, weight_max: Number(e.target.value) }))}
                    className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-600 mb-1">Max participants</label>
                  <input type="number" value={categoryForm.max_participants} onChange={e => setCategoryForm(f => ({ ...f, max_participants: Number(e.target.value) }))}
                    className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500" />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1">Format de tableau</label>
                <select value={categoryForm.bracket_type} onChange={e => setCategoryForm(f => ({ ...f, bracket_type: e.target.value }))}
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500">
                  {BRACKET_TYPES.map(b => <option key={b.value} value={b.value}>{b.label}</option>)}
                </select>
              </div>
              <div className="flex items-center gap-3">
                <button onClick={() => setCategoryForm(f => ({ ...f, is_active: !f.is_active }))}
                  className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-sm font-medium transition-colors ${categoryForm.is_active ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-500'}`}>
                  {categoryForm.is_active ? <ToggleRight className="w-4 h-4" /> : <ToggleLeft className="w-4 h-4" />}
                  {categoryForm.is_active ? 'Active' : 'Inactive'}
                </button>
              </div>
            </div>
            <div className="flex gap-3 p-5 border-t border-gray-100">
              <button onClick={() => setShowCategoryForm(false)} className="flex-1 px-4 py-2 text-sm text-gray-600 bg-gray-100 rounded-lg hover:bg-gray-200 transition-colors">
                Annuler
              </button>
              <button onClick={saveCategory} disabled={saving}
                className="flex-1 flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-white bg-primary-600 rounded-lg hover:bg-primary-700 transition-colors disabled:opacity-60">
                <Save className="w-4 h-4" /> {saving ? 'Sauvegarde…' : 'Sauvegarder'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Rule Form Modal ── */}
      {showRuleForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between p-5 border-b border-gray-100">
              <h2 className="text-base font-bold text-gray-900">{editingRule ? 'Modifier la règle' : 'Nouvelle règle'}</h2>
              <button onClick={() => setShowRuleForm(false)} className="p-2 text-gray-400 hover:text-gray-600 rounded-lg hover:bg-gray-100 transition-colors">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1">Type de règle</label>
                <select value={ruleForm.rule_type} onChange={e => setRuleForm(f => ({ ...f, rule_type: e.target.value }))}
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500">
                  {RULE_TYPES.map(rt => <option key={rt.value} value={rt.value}>{rt.label}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1">Titre *</label>
                <input type="text" value={ruleForm.title} onChange={e => setRuleForm(f => ({ ...f, title: e.target.value }))}
                  placeholder="Titre de la règle"
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1">Description</label>
                <textarea value={ruleForm.description} onChange={e => setRuleForm(f => ({ ...f, description: e.target.value }))}
                  rows={4} placeholder="Détails de la règle…"
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500 resize-none" />
              </div>
              <div className="flex items-center gap-3">
                <button onClick={() => setRuleForm(f => ({ ...f, is_mandatory: !f.is_mandatory }))}
                  className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-sm font-medium transition-colors ${ruleForm.is_mandatory ? 'bg-red-100 text-red-700' : 'bg-gray-100 text-gray-500'}`}>
                  {ruleForm.is_mandatory ? <ToggleRight className="w-4 h-4" /> : <ToggleLeft className="w-4 h-4" />}
                  {ruleForm.is_mandatory ? 'Obligatoire' : 'Optionnel'}
                </button>
              </div>
            </div>
            <div className="flex gap-3 p-5 border-t border-gray-100">
              <button onClick={() => setShowRuleForm(false)} className="flex-1 px-4 py-2 text-sm text-gray-600 bg-gray-100 rounded-lg hover:bg-gray-200 transition-colors">
                Annuler
              </button>
              <button onClick={saveRule} disabled={saving}
                className="flex-1 flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-white bg-primary-600 rounded-lg hover:bg-primary-700 transition-colors disabled:opacity-60">
                <Save className="w-4 h-4" /> {saving ? 'Sauvegarde…' : 'Sauvegarder'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Judge Assignment Modal ── */}
      {showJudgeAssignForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md">
            <div className="flex items-center justify-between p-5 border-b border-gray-100">
              <h2 className="text-base font-bold text-gray-900">Affecter un juge</h2>
              <button onClick={() => setShowJudgeAssignForm(false)} className="p-2 text-gray-400 hover:text-gray-600 rounded-lg hover:bg-gray-100 transition-colors">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1">Juge *</label>
                {judges.length > 0 ? (
                  <select value={judgeAssignForm.judge_name} onChange={e => setJudgeAssignForm(f => ({ ...f, judge_name: e.target.value }))}
                    className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500">
                    <option value="">Sélectionner un juge…</option>
                    {judges.map(j => <option key={j.id} value={j.full_name}>{j.full_name} — {j.judge_grade}</option>)}
                  </select>
                ) : (
                  <input type="text" value={judgeAssignForm.judge_name} onChange={e => setJudgeAssignForm(f => ({ ...f, judge_name: e.target.value }))}
                    placeholder="Nom du juge"
                    className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500" />
                )}
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-gray-600 mb-1">Rôle</label>
                  <select value={judgeAssignForm.judge_role} onChange={e => setJudgeAssignForm(f => ({ ...f, judge_role: e.target.value }))}
                    className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500">
                    {JUDGE_ROLES.map(r => <option key={r.value} value={r.value}>{r.label}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-600 mb-1">Tatami N°</label>
                  <input type="number" min={1} value={judgeAssignForm.tatami_number} onChange={e => setJudgeAssignForm(f => ({ ...f, tatami_number: Number(e.target.value) }))}
                    className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500" />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1">Session</label>
                <input type="text" value={judgeAssignForm.session_label} onChange={e => setJudgeAssignForm(f => ({ ...f, session_label: e.target.value }))}
                  placeholder="ex: Session Matin"
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500" />
              </div>
            </div>
            <div className="flex gap-3 p-5 border-t border-gray-100">
              <button onClick={() => setShowJudgeAssignForm(false)} className="flex-1 px-4 py-2 text-sm text-gray-600 bg-gray-100 rounded-lg hover:bg-gray-200 transition-colors">
                Annuler
              </button>
              <button onClick={saveJudgeAssignment} disabled={saving}
                className="flex-1 flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-white bg-primary-600 rounded-lg hover:bg-primary-700 transition-colors disabled:opacity-60">
                <UserCheck className="w-4 h-4" /> {saving ? 'Affectation…' : 'Affecter'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Timeline Event Form Modal ── */}
      {showTimelineForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between p-5 border-b border-gray-100">
              <h2 className="text-base font-bold text-gray-900">{editingTimeline ? 'Modifier le créneau' : 'Nouveau créneau'}</h2>
              <button onClick={() => setShowTimelineForm(false)} className="p-2 text-gray-400 hover:text-gray-600 rounded-lg hover:bg-gray-100 transition-colors">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1">Libellé *</label>
                <input type="text" value={timelineForm.event_label} onChange={e => setTimelineForm(f => ({ ...f, event_label: e.target.value }))}
                  placeholder="ex: Session Kyorugi Senior Hommes"
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1">Type d'événement</label>
                <select value={timelineForm.event_type} onChange={e => setTimelineForm(f => ({ ...f, event_type: e.target.value }))}
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500">
                  {TIMELINE_EVENT_TYPES.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-gray-600 mb-1">Date & heure</label>
                  <input type="datetime-local" value={timelineForm.scheduled_at} onChange={e => setTimelineForm(f => ({ ...f, scheduled_at: e.target.value }))}
                    className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-600 mb-1">Durée (minutes)</label>
                  <input type="number" min={0} value={timelineForm.duration_minutes} onChange={e => setTimelineForm(f => ({ ...f, duration_minutes: Number(e.target.value) }))}
                    className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500" />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1">Lieu / Tatami</label>
                <input type="text" value={timelineForm.location_detail} onChange={e => setTimelineForm(f => ({ ...f, location_detail: e.target.value }))}
                  placeholder="ex: Tatami 1, Salle A"
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1">Notes</label>
                <textarea value={timelineForm.notes} onChange={e => setTimelineForm(f => ({ ...f, notes: e.target.value }))}
                  rows={3} placeholder="Informations complémentaires…"
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500 resize-none" />
              </div>
              <div>
                <button onClick={() => setTimelineForm(f => ({ ...f, is_confirmed: !f.is_confirmed }))}
                  className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-sm font-medium transition-colors ${timelineForm.is_confirmed ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-500'}`}>
                  {timelineForm.is_confirmed ? <ToggleRight className="w-4 h-4" /> : <ToggleLeft className="w-4 h-4" />}
                  {timelineForm.is_confirmed ? 'Confirmé' : 'Non confirmé'}
                </button>
              </div>
            </div>
            <div className="flex gap-3 p-5 border-t border-gray-100">
              <button onClick={() => setShowTimelineForm(false)} className="flex-1 px-4 py-2 text-sm text-gray-600 bg-gray-100 rounded-lg hover:bg-gray-200 transition-colors">
                Annuler
              </button>
              <button onClick={saveTimeline} disabled={saving}
                className="flex-1 flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-white bg-primary-600 rounded-lg hover:bg-primary-700 transition-colors disabled:opacity-60">
                <Save className="w-4 h-4" /> {saving ? 'Sauvegarde…' : 'Sauvegarder'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
