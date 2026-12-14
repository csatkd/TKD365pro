'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { Plus, Copy, Archive, Calendar, Search, X, Save, RefreshCw, Trophy, Clock, MapPin, Users, ArchiveRestore, Tag, Layers, AlertCircle } from 'lucide-react';

// ─── Types ────────────────────────────────────────────────────────────────────

type ActiveTab = 'instances' | 'templates' | 'archived';

interface Competition {
  id: string;
  name: string;
  comp_type: string;
  status: string;
  date_start: string | null;
  date_end: string | null;
  location: string | null;
  city: string | null;
  venue: string | null;
  organizer: string | null;
  capacity: number | null;
  registration_deadline: string | null;
  registration_open_at: string | null;
  registration_close_at: string | null;
  is_archived: boolean | null;
  archived_at: string | null;
  cloned_from_template_id: string | null;
  instance_notes: string | null;
  level: string | null;
  created_at: string;
}

interface CompetitionTemplate {
  id: string;
  name: string;
  description: string | null;
  comp_type: string;
  level: string | null;
  location: string | null;
  city: string | null;
  venue: string | null;
  organizer: string | null;
  capacity: number | null;
  tatami_count: number | null;
  require_medical_cert: boolean;
  require_licence: boolean;
  registration_duration_days: number | null;
  is_active: boolean;
  created_at: string;
}

interface NewCompForm {
  name: string;
  comp_type: string;
  level: string;
  date_start: string;
  date_end: string;
  location: string;
  city: string;
  venue: string;
  organizer: string;
  capacity: number;
  registration_open_at: string;
  registration_close_at: string;
  registration_deadline: string;
  instance_notes: string;
  require_medical_cert: boolean;
  require_licence: boolean;
}

const EMPTY_FORM: NewCompForm = {
  name: '', comp_type: 'Kyorugi', level: 'national',
  date_start: '', date_end: '', location: '', city: '', venue: '',
  organizer: '', capacity: 200, registration_open_at: '',
  registration_close_at: '', registration_deadline: '',
  instance_notes: '', require_medical_cert: true, require_licence: true,
};

const COMP_TYPES = ['Kyorugi', 'Poomsae', 'Casse'];
const LEVELS = ['local', 'regional', 'national', 'international'];

const statusColor: Record<string, string> = {
  brouillon: 'bg-slate-700 text-slate-200',
  publié: 'bg-emerald-900/60 text-emerald-300',
  archivé: 'bg-amber-900/60 text-amber-300',
  'en cours': 'bg-blue-900/60 text-blue-300',
  terminé: 'bg-purple-900/60 text-purple-300',
};

const typeIcon: Record<string, string> = {
  Kyorugi: '⚔️', Poomsae: '🥋', Casse: '🧱',
};

const inputCls = 'w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-200 placeholder-slate-500 focus:outline-none focus:border-[#c8a84b]';

function FormField({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="block text-xs font-medium text-slate-400 mb-1">{label}</label>
      {children}
    </div>
  );
}

function ModalOverlay({ children, onClose, small }: { children: React.ReactNode; onClose: () => void; small?: boolean }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
      <div className={`bg-[#161b22] border border-slate-700 rounded-2xl p-6 w-full ${small ? 'max-w-sm' : 'max-w-xl'} max-h-[90vh] overflow-y-auto relative`}>
        <button onClick={onClose} className="absolute top-4 right-4 text-slate-500 hover:text-slate-300"><X size={18} /></button>
        {children}
      </div>
    </div>
  );
}

function CompForm({ form, setForm }: { form: NewCompForm; setForm: React.Dispatch<React.SetStateAction<NewCompForm>> }) {
  return (
    <div className="space-y-3">
      <FormField label="Nom de la compétition *">
        <input value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} placeholder="Ex: Championnat National 2027" className={inputCls} />
      </FormField>
      <div className="grid grid-cols-2 gap-3">
        <FormField label="Discipline">
          <select value={form.comp_type} onChange={e => setForm(f => ({ ...f, comp_type: e.target.value }))} className={inputCls}>
            {['Kyorugi', 'Poomsae', 'Casse'].map(t => <option key={t}>{t}</option>)}
          </select>
        </FormField>
        <FormField label="Niveau">
          <select value={form.level} onChange={e => setForm(f => ({ ...f, level: e.target.value }))} className={inputCls}>
            {['local', 'regional', 'national', 'international'].map(l => <option key={l}>{l}</option>)}
          </select>
        </FormField>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <FormField label="Date début *">
          <input type="date" value={form.date_start} onChange={e => setForm(f => ({ ...f, date_start: e.target.value }))} className={inputCls} />
        </FormField>
        <FormField label="Date fin">
          <input type="date" value={form.date_end} onChange={e => setForm(f => ({ ...f, date_end: e.target.value }))} className={inputCls} />
        </FormField>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <FormField label="Ville">
          <input value={form.city} onChange={e => setForm(f => ({ ...f, city: e.target.value }))} placeholder="Paris" className={inputCls} />
        </FormField>
        <FormField label="Salle / Venue">
          <input value={form.venue} onChange={e => setForm(f => ({ ...f, venue: e.target.value }))} placeholder="Palais des Sports" className={inputCls} />
        </FormField>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <FormField label="Organisateur">
          <input value={form.organizer} onChange={e => setForm(f => ({ ...f, organizer: e.target.value }))} placeholder="Fédération TKD" className={inputCls} />
        </FormField>
        <FormField label="Capacité">
          <input type="number" value={form.capacity} onChange={e => setForm(f => ({ ...f, capacity: Number(e.target.value) }))} className={inputCls} />
        </FormField>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <FormField label="Ouverture inscriptions">
          <input type="datetime-local" value={form.registration_open_at} onChange={e => setForm(f => ({ ...f, registration_open_at: e.target.value }))} className={inputCls} />
        </FormField>
        <FormField label="Clôture inscriptions">
          <input type="datetime-local" value={form.registration_close_at} onChange={e => setForm(f => ({ ...f, registration_close_at: e.target.value }))} className={inputCls} />
        </FormField>
      </div>
      <FormField label="Date limite (deadline)">
        <input type="date" value={form.registration_deadline} onChange={e => setForm(f => ({ ...f, registration_deadline: e.target.value }))} className={inputCls} />
      </FormField>
      <FormField label="Notes">
        <textarea value={form.instance_notes} onChange={e => setForm(f => ({ ...f, instance_notes: e.target.value }))} rows={2} placeholder="Notes internes..." className={inputCls} />
      </FormField>
      <div className="flex gap-4">
        <label className="flex items-center gap-2 text-sm text-slate-300 cursor-pointer">
          <input type="checkbox" checked={form.require_medical_cert} onChange={e => setForm(f => ({ ...f, require_medical_cert: e.target.checked }))} className="accent-[#c8a84b]" />
          Certificat médical
        </label>
        <label className="flex items-center gap-2 text-sm text-slate-300 cursor-pointer">
          <input type="checkbox" checked={form.require_licence} onChange={e => setForm(f => ({ ...f, require_licence: e.target.checked }))} className="accent-[#c8a84b]" />
          Licence requise
        </label>
      </div>
    </div>
  );
}

// ─── Component ────────────────────────────────────────────────────────────────

export default function CompetitionInstanceManagement() {
  const supabase = createClient();
  const { showToast, toasts, removeToast } = useToast();

  const [activeTab, setActiveTab] = useState<ActiveTab>('instances');
  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [templates, setTemplates] = useState<CompetitionTemplate[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterType, setFilterType] = useState('');

  // Modal states
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showCloneModal, setShowCloneModal] = useState(false);
  const [showRegWindowModal, setShowRegWindowModal] = useState(false);
  const [showArchiveConfirm, setShowArchiveConfirm] = useState<string | null>(null);
  const [selectedTemplate, setSelectedTemplate] = useState<CompetitionTemplate | null>(null);
  const [selectedComp, setSelectedComp] = useState<Competition | null>(null);

  const [form, setForm] = useState<NewCompForm>(EMPTY_FORM);
  const [regWindow, setRegWindow] = useState({ open: '', close: '', deadline: '' });
  const [saving, setSaving] = useState(false);

  // ─── Data fetching ─────────────────────────────────────────────────────────

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const [compRes, tplRes] = await Promise.all([
        supabase
          .from('competitions')
          .select('id,name,comp_type,status,date_start,date_end,location,city,venue,organizer,capacity,registration_deadline,registration_open_at,registration_close_at,is_archived,archived_at,cloned_from_template_id,instance_notes,level,created_at')
          .order('created_at', { ascending: false }),
        supabase
          .from('competition_templates')
          .select('*')
          .eq('is_active', true)
          .order('created_at', { ascending: false }),
      ]);
      if (compRes.data) setCompetitions(compRes.data);
      if (tplRes.data) setTemplates(tplRes.data);
    } catch {
      showToast('Erreur lors du chargement des données', 'error');
    } finally {
      setLoading(false);
    }
  }, [supabase, showToast]);

  useEffect(() => { fetchData(); }, [fetchData]);

  // ─── Derived lists ─────────────────────────────────────────────────────────

  const activeComps = competitions.filter(c =>
    !c.is_archived &&
    (filterType ? c.comp_type === filterType : true) &&
    (searchQuery ? c.name.toLowerCase().includes(searchQuery.toLowerCase()) || (c.city || '').toLowerCase().includes(searchQuery.toLowerCase()) : true)
  );

  const archivedComps = competitions.filter(c =>
    c.is_archived &&
    (filterType ? c.comp_type === filterType : true) &&
    (searchQuery ? c.name.toLowerCase().includes(searchQuery.toLowerCase()) : true)
  );

  const filteredTemplates = templates.filter(t =>
    (filterType ? t.comp_type === filterType : true) &&
    (searchQuery ? t.name.toLowerCase().includes(searchQuery.toLowerCase()) : true)
  );

  // ─── Actions ───────────────────────────────────────────────────────────────

  const handleCreate = async () => {
    if (!form.name.trim() || !form.date_start) {
      showToast('Nom et date de début requis', 'error'); return;
    }
    setSaving(true);
    try {
      const { error } = await supabase.from('competitions').insert({
        name: form.name, comp_type: form.comp_type, level: form.level,
        date_start: form.date_start || null, date_end: form.date_end || null,
        location: form.location || null, city: form.city || null,
        venue: form.venue || null, organizer: form.organizer || null,
        capacity: form.capacity, status: 'brouillon',
        registration_open_at: form.registration_open_at || null,
        registration_close_at: form.registration_close_at || null,
        registration_deadline: form.registration_deadline || null,
        instance_notes: form.instance_notes || null,
        require_medical_cert: form.require_medical_cert,
        require_licence: form.require_licence,
        is_archived: false,
      });
      if (error) throw error;
      showToast('Compétition créée avec succès', 'success');
      setShowCreateModal(false);
      setForm(EMPTY_FORM);
      fetchData();
    } catch (e: unknown) {
      showToast((e as Error).message || 'Erreur création', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleCloneFromTemplate = async () => {
    if (!selectedTemplate || !form.name.trim() || !form.date_start) {
      showToast('Nom et date de début requis', 'error'); return;
    }
    setSaving(true);
    try {
      const { error } = await supabase.from('competitions').insert({
        name: form.name, comp_type: selectedTemplate.comp_type,
        level: selectedTemplate.level || 'national',
        date_start: form.date_start || null, date_end: form.date_end || null,
        location: selectedTemplate.location || null,
        city: selectedTemplate.city || null,
        venue: selectedTemplate.venue || null,
        organizer: selectedTemplate.organizer || null,
        capacity: selectedTemplate.capacity,
        status: 'brouillon',
        registration_open_at: form.registration_open_at || null,
        registration_close_at: form.registration_close_at || null,
        registration_deadline: form.registration_deadline || null,
        cloned_from_template_id: selectedTemplate.id,
        instance_notes: `Cloné depuis: ${selectedTemplate.name}`,
        require_medical_cert: selectedTemplate.require_medical_cert,
        require_licence: selectedTemplate.require_licence,
        is_archived: false,
      });
      if (error) throw error;
      showToast(`Instance créée depuis "${selectedTemplate.name}"`, 'success');
      setShowCloneModal(false);
      setSelectedTemplate(null);
      setForm(EMPTY_FORM);
      fetchData();
    } catch (e: unknown) {
      showToast((e as Error).message || 'Erreur clonage', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveRegWindow = async () => {
    if (!selectedComp) return;
    setSaving(true);
    try {
      const { error } = await supabase.from('competitions').update({
        registration_open_at: regWindow.open || null,
        registration_close_at: regWindow.close || null,
        registration_deadline: regWindow.deadline || null,
      }).eq('id', selectedComp.id);
      if (error) throw error;
      showToast('Fenêtre d\'inscription mise à jour', 'success');
      setShowRegWindowModal(false);
      setSelectedComp(null);
      fetchData();
    } catch (e: unknown) {
      showToast((e as Error).message || 'Erreur mise à jour', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleArchive = async (id: string) => {
    setSaving(true);
    try {
      const { error } = await supabase.from('competitions').update({
        is_archived: true, archived_at: new Date().toISOString(), status: 'archivé',
      }).eq('id', id);
      if (error) throw error;
      showToast('Compétition archivée', 'success');
      setShowArchiveConfirm(null);
      fetchData();
    } catch (e: unknown) {
      showToast((e as Error).message || 'Erreur archivage', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleUnarchive = async (id: string) => {
    try {
      const { error } = await supabase.from('competitions').update({
        is_archived: false, archived_at: null, status: 'brouillon',
      }).eq('id', id);
      if (error) throw error;
      showToast('Compétition restaurée', 'success');
      fetchData();
    } catch (e: unknown) {
      showToast((e as Error).message || 'Erreur restauration', 'error');
    }
  };

  const openRegWindow = (comp: Competition) => {
    setSelectedComp(comp);
    setRegWindow({
      open: comp.registration_open_at ? comp.registration_open_at.slice(0, 16) : '',
      close: comp.registration_close_at ? comp.registration_close_at.slice(0, 16) : '',
      deadline: comp.registration_deadline ? comp.registration_deadline.slice(0, 10) : '',
    });
    setShowRegWindowModal(true);
  };

  const openClone = (tpl: CompetitionTemplate) => {
    setSelectedTemplate(tpl);
    setForm({ ...EMPTY_FORM, comp_type: tpl.comp_type });
    setShowCloneModal(true);
  };

  // ─── Helpers ───────────────────────────────────────────────────────────────

  const fmtDate = (d: string | null) => d ? new Date(d).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' }) : '—';
  const fmtDateTime = (d: string | null) => d ? new Date(d).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—';

  const regStatus = (comp: Competition) => {
    const now = new Date();
    if (!comp.registration_open_at && !comp.registration_close_at) return null;
    const open = comp.registration_open_at ? new Date(comp.registration_open_at) : null;
    const close = comp.registration_close_at ? new Date(comp.registration_close_at) : null;
    if (open && now < open) return { label: 'Inscriptions à venir', color: 'text-sky-400' };
    if (close && now > close) return { label: 'Inscriptions fermées', color: 'text-rose-400' };
    return { label: 'Inscriptions ouvertes', color: 'text-emerald-400' };
  };

  // ─── Render ────────────────────────────────────────────────────────────────

  return (
    <div className="min-h-screen bg-[#0d1117] text-slate-100 font-['DM_Sans',sans-serif]">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8">

        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-8">
          <div>
            <h1 className="text-2xl font-bold text-white tracking-tight">Gestion des Instances de Compétition</h1>
            <p className="text-slate-400 text-sm mt-1">Créer, cloner, configurer les fenêtres d'inscription et archiver les compétitions</p>
          </div>
          <div className="flex gap-2">
            <button
              onClick={() => { setForm(EMPTY_FORM); setShowCreateModal(true); }}
              className="flex items-center gap-2 bg-[#c8a84b] hover:bg-[#b8943b] text-[#0d1117] font-semibold px-4 py-2 rounded-lg text-sm transition-colors"
            >
              <Plus size={16} /> Nouvelle Instance
            </button>
            <button onClick={fetchData} className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 transition-colors">
              <RefreshCw size={16} />
            </button>
          </div>
        </div>

        {/* Tabs */}
        <div className="flex gap-1 bg-slate-800/50 rounded-xl p-1 mb-6 w-fit">
          {([
            { key: 'instances', label: 'Instances Actives', count: activeComps.length },
            { key: 'templates', label: 'Templates', count: filteredTemplates.length },
            { key: 'archived', label: 'Archives', count: archivedComps.length },
          ] as { key: ActiveTab; label: string; count: number }[]).map(tab => (
            <button
              key={tab.key}
              onClick={() => setActiveTab(tab.key)}
              className={`px-4 py-2 rounded-lg text-sm font-medium transition-all flex items-center gap-2 ${activeTab === tab.key ? 'bg-[#c8a84b] text-[#0d1117]' : 'text-slate-400 hover:text-slate-200'}`}
            >
              {tab.label}
              <span className={`text-xs px-1.5 py-0.5 rounded-full ${activeTab === tab.key ? 'bg-[#0d1117]/30' : 'bg-slate-700'}`}>{tab.count}</span>
            </button>
          ))}
        </div>

        {/* Filters */}
        <div className="flex flex-col sm:flex-row gap-3 mb-6">
          <div className="relative flex-1 max-w-sm">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
            <input
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              placeholder="Rechercher..."
              className="w-full bg-slate-800 border border-slate-700 rounded-lg pl-9 pr-4 py-2 text-sm text-slate-200 placeholder-slate-500 focus:outline-none focus:border-[#c8a84b]"
            />
          </div>
          <select
            value={filterType}
            onChange={e => setFilterType(e.target.value)}
            className="bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-200 focus:outline-none focus:border-[#c8a84b]"
          >
            <option value="">Toutes disciplines</option>
            {COMP_TYPES.map(t => <option key={t} value={t}>{typeIcon[t]} {t}</option>)}
          </select>
        </div>

        {/* ── Tab: Active Instances ── */}
        {activeTab === 'instances' && (
          <div className="space-y-3">
            {loading ? (
              <div className="text-center py-16 text-slate-500">Chargement...</div>
            ) : activeComps.length === 0 ? (
              <div className="text-center py-16 text-slate-500">
                <Trophy size={40} className="mx-auto mb-3 opacity-30" />
                <p>Aucune instance active</p>
                <button onClick={() => { setForm(EMPTY_FORM); setShowCreateModal(true); }} className="mt-4 text-[#c8a84b] text-sm hover:underline">Créer une instance →</button>
              </div>
            ) : activeComps.map(comp => {
              const rs = regStatus(comp);
              return (
                <div key={comp.id} className="bg-slate-800/60 border border-slate-700/50 rounded-xl p-4 hover:border-slate-600 transition-colors">
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap mb-1">
                        <span className="text-lg">{typeIcon[comp.comp_type] || '🏆'}</span>
                        <h3 className="font-semibold text-white truncate">{comp.name}</h3>
                        <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${statusColor[comp.status] || 'bg-slate-700 text-slate-300'}`}>{comp.status}</span>
                        {comp.cloned_from_template_id && (
                          <span className="text-xs px-2 py-0.5 rounded-full bg-violet-900/50 text-violet-300 flex items-center gap-1"><Copy size={10} /> Cloné</span>
                        )}
                      </div>
                      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-400 mt-1">
                        <span className="flex items-center gap-1"><Calendar size={11} /> {fmtDate(comp.date_start)}{comp.date_end ? ` → ${fmtDate(comp.date_end)}` : ''}</span>
                        {comp.city && <span className="flex items-center gap-1"><MapPin size={11} /> {comp.city}</span>}
                        {comp.capacity && <span className="flex items-center gap-1"><Users size={11} /> {comp.capacity} places</span>}
                        {comp.level && <span className="flex items-center gap-1"><Tag size={11} /> {comp.level}</span>}
                      </div>
                      {rs && (
                        <div className={`mt-2 text-xs font-medium flex items-center gap-1 ${rs.color}`}>
                          <Clock size={11} />
                          {rs.label}
                          {comp.registration_open_at && <span className="text-slate-500 font-normal ml-1">({fmtDateTime(comp.registration_open_at)} → {fmtDateTime(comp.registration_close_at)})</span>}
                        </div>
                      )}
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        onClick={() => openRegWindow(comp)}
                        title="Fenêtre d'inscription"
                        className="flex items-center gap-1.5 text-xs bg-sky-900/40 hover:bg-sky-900/70 text-sky-300 px-3 py-1.5 rounded-lg transition-colors"
                      >
                        <Clock size={13} /> Inscription
                      </button>
                      <button
                        onClick={() => setShowArchiveConfirm(comp.id)}
                        title="Archiver"
                        className="flex items-center gap-1.5 text-xs bg-amber-900/30 hover:bg-amber-900/60 text-amber-300 px-3 py-1.5 rounded-lg transition-colors"
                      >
                        <Archive size={13} /> Archiver
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* ── Tab: Templates ── */}
        {activeTab === 'templates' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {loading ? (
              <div className="col-span-3 text-center py-16 text-slate-500">Chargement...</div>
            ) : filteredTemplates.length === 0 ? (
              <div className="col-span-3 text-center py-16 text-slate-500">
                <Layers size={40} className="mx-auto mb-3 opacity-30" />
                <p>Aucun template disponible</p>
              </div>
            ) : filteredTemplates.map(tpl => (
              <div key={tpl.id} className="bg-slate-800/60 border border-slate-700/50 rounded-xl p-5 flex flex-col gap-3 hover:border-[#c8a84b]/40 transition-colors">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2 mb-1">
                      <span className="text-xl">{typeIcon[tpl.comp_type] || '🏆'}</span>
                      <span className="text-xs px-2 py-0.5 rounded-full bg-slate-700 text-slate-300">{tpl.comp_type}</span>
                      {tpl.level && <span className="text-xs px-2 py-0.5 rounded-full bg-slate-700/50 text-slate-400">{tpl.level}</span>}
                    </div>
                    <h3 className="font-semibold text-white text-sm">{tpl.name}</h3>
                    {tpl.description && <p className="text-xs text-slate-400 mt-1 line-clamp-2">{tpl.description}</p>}
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2 text-xs text-slate-400">
                  {tpl.city && <span className="flex items-center gap-1"><MapPin size={10} /> {tpl.city}</span>}
                  {tpl.capacity && <span className="flex items-center gap-1"><Users size={10} /> {tpl.capacity} places</span>}
                  {tpl.registration_duration_days && <span className="flex items-center gap-1"><Clock size={10} /> {tpl.registration_duration_days}j inscriptions</span>}
                </div>
                <div className="flex gap-1.5 flex-wrap text-xs">
                  {tpl.require_medical_cert && <span className="px-2 py-0.5 rounded-full bg-emerald-900/40 text-emerald-400">Cert. médical</span>}
                  {tpl.require_licence && <span className="px-2 py-0.5 rounded-full bg-blue-900/40 text-blue-400">Licence</span>}
                </div>
                <button
                  onClick={() => openClone(tpl)}
                  className="mt-auto flex items-center justify-center gap-2 bg-[#c8a84b]/10 hover:bg-[#c8a84b]/20 border border-[#c8a84b]/30 text-[#c8a84b] rounded-lg py-2 text-sm font-medium transition-colors"
                >
                  <Copy size={14} /> Créer une instance
                </button>
              </div>
            ))}
          </div>
        )}

        {/* ── Tab: Archived ── */}
        {activeTab === 'archived' && (
          <div className="space-y-3">
            {loading ? (
              <div className="text-center py-16 text-slate-500">Chargement...</div>
            ) : archivedComps.length === 0 ? (
              <div className="text-center py-16 text-slate-500">
                <Archive size={40} className="mx-auto mb-3 opacity-30" />
                <p>Aucune compétition archivée</p>
              </div>
            ) : archivedComps.map(comp => (
              <div key={comp.id} className="bg-slate-800/40 border border-slate-700/30 rounded-xl p-4 opacity-80 hover:opacity-100 transition-opacity">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap mb-1">
                      <span>{typeIcon[comp.comp_type] || '🏆'}</span>
                      <h3 className="font-medium text-slate-300 truncate">{comp.name}</h3>
                      <span className="text-xs px-2 py-0.5 rounded-full bg-amber-900/50 text-amber-300">Archivé</span>
                    </div>
                    <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500">
                      <span className="flex items-center gap-1"><Calendar size={11} /> {fmtDate(comp.date_start)}</span>
                      {comp.city && <span className="flex items-center gap-1"><MapPin size={11} /> {comp.city}</span>}
                      {comp.archived_at && <span className="flex items-center gap-1"><Archive size={11} /> Archivé le {fmtDate(comp.archived_at)}</span>}
                    </div>
                  </div>
                  <button
                    onClick={() => handleUnarchive(comp.id)}
                    className="flex items-center gap-1.5 text-xs bg-slate-700 hover:bg-slate-600 text-slate-300 px-3 py-1.5 rounded-lg transition-colors shrink-0"
                  >
                    <ArchiveRestore size={13} /> Restaurer
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* ── Modal: Create Instance ── */}
      {showCreateModal && (
        <ModalOverlay onClose={() => setShowCreateModal(false)}>
          <h2 className="text-lg font-bold text-white mb-5 flex items-center gap-2"><Plus size={18} className="text-[#c8a84b]" /> Nouvelle Instance de Compétition</h2>
          <CompForm form={form} setForm={setForm} />
          <div className="flex justify-end gap-2 mt-6">
            <button onClick={() => setShowCreateModal(false)} className="px-4 py-2 rounded-lg bg-slate-700 hover:bg-slate-600 text-slate-300 text-sm">Annuler</button>
            <button onClick={handleCreate} disabled={saving} className="px-4 py-2 rounded-lg bg-[#c8a84b] hover:bg-[#b8943b] text-[#0d1117] font-semibold text-sm flex items-center gap-2 disabled:opacity-60">
              <Save size={14} /> {saving ? 'Création...' : 'Créer'}
            </button>
          </div>
        </ModalOverlay>
      )}

      {/* ── Modal: Clone from Template ── */}
      {showCloneModal && selectedTemplate && (
        <ModalOverlay onClose={() => { setShowCloneModal(false); setSelectedTemplate(null); }}>
          <h2 className="text-lg font-bold text-white mb-1 flex items-center gap-2"><Copy size={18} className="text-[#c8a84b]" /> Cloner depuis un Template</h2>
          <div className="mb-4 p-3 bg-violet-900/20 border border-violet-700/30 rounded-lg text-sm text-violet-300">
            Template: <span className="font-semibold">{selectedTemplate.name}</span> — {selectedTemplate.comp_type}
          </div>
          <div className="space-y-3">
            <FormField label="Nom de la nouvelle instance *">
              <input value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} placeholder="Ex: Championnat National 2027" className={inputCls} />
            </FormField>
            <div className="grid grid-cols-2 gap-3">
              <FormField label="Date début *">
                <input type="date" value={form.date_start} onChange={e => setForm(f => ({ ...f, date_start: e.target.value }))} className={inputCls} />
              </FormField>
              <FormField label="Date fin">
                <input type="date" value={form.date_end} onChange={e => setForm(f => ({ ...f, date_end: e.target.value }))} className={inputCls} />
              </FormField>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <FormField label="Ouverture inscriptions">
                <input type="datetime-local" value={form.registration_open_at} onChange={e => setForm(f => ({ ...f, registration_open_at: e.target.value }))} className={inputCls} />
              </FormField>
              <FormField label="Clôture inscriptions">
                <input type="datetime-local" value={form.registration_close_at} onChange={e => setForm(f => ({ ...f, registration_close_at: e.target.value }))} className={inputCls} />
              </FormField>
            </div>
          </div>
          <div className="flex justify-end gap-2 mt-6">
            <button onClick={() => { setShowCloneModal(false); setSelectedTemplate(null); }} className="px-4 py-2 rounded-lg bg-slate-700 hover:bg-slate-600 text-slate-300 text-sm">Annuler</button>
            <button onClick={handleCloneFromTemplate} disabled={saving} className="px-4 py-2 rounded-lg bg-[#c8a84b] hover:bg-[#b8943b] text-[#0d1117] font-semibold text-sm flex items-center gap-2 disabled:opacity-60">
              <Copy size={14} /> {saving ? 'Création...' : 'Créer l\'instance'}
            </button>
          </div>
        </ModalOverlay>
      )}

      {/* ── Modal: Registration Window ── */}
      {showRegWindowModal && selectedComp && (
        <ModalOverlay onClose={() => { setShowRegWindowModal(false); setSelectedComp(null); }}>
          <h2 className="text-lg font-bold text-white mb-1 flex items-center gap-2"><Clock size={18} className="text-[#c8a84b]" /> Fenêtre d'Inscription</h2>
          <p className="text-slate-400 text-sm mb-5">{selectedComp.name}</p>
          <div className="space-y-3">
            <FormField label="Ouverture des inscriptions">
              <input type="datetime-local" value={regWindow.open} onChange={e => setRegWindow(r => ({ ...r, open: e.target.value }))} className={inputCls} />
            </FormField>
            <FormField label="Clôture des inscriptions">
              <input type="datetime-local" value={regWindow.close} onChange={e => setRegWindow(r => ({ ...r, close: e.target.value }))} className={inputCls} />
            </FormField>
            <FormField label="Date limite d'inscription (deadline)">
              <input type="date" value={regWindow.deadline} onChange={e => setRegWindow(r => ({ ...r, deadline: e.target.value }))} className={inputCls} />
            </FormField>
          </div>
          <div className="flex justify-end gap-2 mt-6">
            <button onClick={() => { setShowRegWindowModal(false); setSelectedComp(null); }} className="px-4 py-2 rounded-lg bg-slate-700 hover:bg-slate-600 text-slate-300 text-sm">Annuler</button>
            <button onClick={handleSaveRegWindow} disabled={saving} className="px-4 py-2 rounded-lg bg-[#c8a84b] hover:bg-[#b8943b] text-[#0d1117] font-semibold text-sm flex items-center gap-2 disabled:opacity-60">
              <Save size={14} /> {saving ? 'Sauvegarde...' : 'Enregistrer'}
            </button>
          </div>
        </ModalOverlay>
      )}

      {/* ── Confirm Archive ── */}
      {showArchiveConfirm && (
        <ModalOverlay onClose={() => setShowArchiveConfirm(null)} small>
          <div className="text-center">
            <AlertCircle size={40} className="mx-auto mb-3 text-amber-400" />
            <h3 className="text-lg font-bold text-white mb-2">Archiver cette compétition ?</h3>
            <p className="text-slate-400 text-sm mb-6">La compétition sera déplacée dans les archives. Vous pourrez la restaurer à tout moment.</p>
            <div className="flex justify-center gap-3">
              <button onClick={() => setShowArchiveConfirm(null)} className="px-4 py-2 rounded-lg bg-slate-700 hover:bg-slate-600 text-slate-300 text-sm">Annuler</button>
              <button onClick={() => handleArchive(showArchiveConfirm)} disabled={saving} className="px-4 py-2 rounded-lg bg-amber-600 hover:bg-amber-500 text-white font-semibold text-sm flex items-center gap-2 disabled:opacity-60">
                <Archive size={14} /> {saving ? 'Archivage...' : 'Archiver'}
              </button>
            </div>
          </div>
        </ModalOverlay>
      )}
    </div>
  );
}
