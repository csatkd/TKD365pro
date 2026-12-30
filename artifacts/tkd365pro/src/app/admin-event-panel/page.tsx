'use client';
import { formatCurrencyXOF } from '@/lib/countryProfile';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useStaffGuard } from '@/hooks/useStaffGuard';
import { useAuth } from '@/contexts/AuthContext';
import { canWriteBracketData } from '@/lib/bracketPermissions';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { Trophy, Calendar, Users, GitBranch, Tag, Plus, Edit2, Trash2, X, Save, Search, Clock, CheckCircle2, Globe, Layers, Swords, Star, RefreshCw, ClipboardList, Settings, Lock, UserCheck, AlertTriangle, MessageSquare, ThumbsUp, ThumbsDown, RotateCcw, Shield, CreditCard, ChevronDown } from 'lucide-react';
import Icon from '@/components/ui/AppIcon';
import { useRealtimeBrackets, useRealtimeIndicator } from '@/hooks/useRealtimeBrackets';
import WorkflowStateMachineTab from '@/components/WorkflowStateMachineTab';
import { useSearchParams } from '@/lib/next-compat/navigation';


// ─── Types ────────────────────────────────────────────────────────────────────

type ActiveTab = 'events' | 'competitions' | 'categories' | 'brackets' | 'registrations' | 'review' | 'workflow';

interface TkdEvent {
  id: string;
  title: string;
  event_type: string;
  start_date: string;
  end_date: string;
  location: string | null;
  description: string | null;
  is_public: boolean;
  registration_deadline: string | null;
  max_participants: number | null;
  status: string;
  created_at: string;
}

interface Competition {
  id: string;
  name: string;
  comp_type: string;
  date_start: string;
  date_end: string;
  location: string | null;
  status: string;
  max_participants: number | null;
  registration_deadline: string | null;
  description: string | null;
  created_at: string;
}

interface CompCategory {
  id: string;
  competition_id: string;
  name: string;
  discipline: string;
  gender: string;
  age_group: string;
  weight_class: string | null;
  max_participants: number | null;
  entry_fee: number | null;
  bracket_format: string | null;
  is_active: boolean;
  created_at: string;
  competition?: { name: string };
}

interface Bracket {
  id: string;
  competition_id: string;
  category_name: string;
  bracket_type: string;
  participants_count: number;
  is_generated: boolean;
  generated_at: string | null;
  notes: string | null;
  created_at: string;
  competition?: { name: string };
}

interface EventRegistration {
  id: string;
  event_id: string;
  user_id: string | null;
  full_name: string | null;
  email: string | null;
  phone: string | null;
  status: string;
  registration_date: string;
  notes: string | null;
  event?: { title: string };
}

// ─── Constants ────────────────────────────────────────────────────────────────

const EVENT_TYPES = ['Kyorugi', 'Poomsae', 'Casse'];
const COMP_TYPES = ['Kyorugi', 'Poomsae', 'Casse', 'Mixte'];
const DISCIPLINES = ['Kyorugi', 'Poomsae', 'Casse', 'Mixte'];
const GENDERS = ['M', 'F', 'Mixte'];
const AGE_GROUPS = ['Poussin', 'Benjamin', 'Minime', 'Cadet', 'Junior', 'Senior', 'Vétéran', 'Tous âges'];
const BRACKET_TYPES = [
  { value: 'single_elimination', label: 'Élimination directe' },
  { value: 'double_elimination', label: 'Double élimination' },
  { value: 'round_robin', label: 'Round Robin' },
  { value: 'pool_play', label: 'Poules' },
  { value: 'repechage', label: 'Repêchage' },
];
const COMP_STATUSES = ['brouillon', 'publié', 'en_cours', 'terminé', 'annulé'];
const EVENT_STATUSES = ['brouillon', 'publié', 'en_cours', 'terminé', 'annulé'];
const REG_STATUSES = ['pending', 'confirmed', 'cancelled', 'waitlist'];

const STATUS_COLORS: Record<string, string> = {
  brouillon: 'bg-amber-100 text-amber-700 border-amber-200',
  publié: 'bg-green-100 text-green-700 border-green-200',
  en_cours: 'bg-blue-100 text-blue-700 border-blue-200',
  terminé: 'bg-gray-100 text-gray-600 border-gray-200',
  annulé: 'bg-red-100 text-red-600 border-red-200',
  pending: 'bg-amber-100 text-amber-700 border-amber-200',
  confirmed: 'bg-green-100 text-green-700 border-green-200',
  cancelled: 'bg-red-100 text-red-600 border-red-200',
  waitlist: 'bg-purple-100 text-purple-700 border-purple-200',
};

const DISC_COLORS: Record<string, string> = {
  Kyorugi: 'bg-orange-50 text-orange-700 border-orange-200',
  Poomsae: 'bg-blue-50 text-blue-700 border-blue-200',
  Casse: 'bg-purple-50 text-purple-700 border-purple-200',
  Mixte: 'bg-teal-50 text-teal-700 border-teal-200',
};

// ─── Shared UI Helpers ────────────────────────────────────────────────────────

const inputCls = "w-full px-3 py-2.5 rounded-xl border border-[hsl(var(--border))] bg-white text-sm text-[hsl(var(--foreground))] focus:outline-none focus:ring-2 focus:ring-[hsl(var(--primary))/30] focus:border-[hsl(var(--primary))] transition-all placeholder:text-[hsl(var(--muted-foreground))]";
const selectCls = `${inputCls} appearance-none cursor-pointer`;

function Field({ label, required, children, hint }: { label: string; required?: boolean; children: React.ReactNode; hint?: string }) {
  return (
    <div className="flex flex-col gap-1.5">
      <label className="text-sm font-semibold text-[hsl(var(--foreground))]">
        {label}{required && <span className="text-red-500 ml-0.5">*</span>}
      </label>
      {children}
      {hint && <p className="text-xs text-[hsl(var(--muted-foreground))]">{hint}</p>}
    </div>
  );
}

function StatusBadge({ status }: { status: string }) {
  const cls = STATUS_COLORS[status] ?? 'bg-gray-100 text-gray-600 border-gray-200';
  const labels: Record<string, string> = {
    brouillon: 'Brouillon', publié: 'Publié', en_cours: 'En cours',
    terminé: 'Terminé', annulé: 'Annulé', pending: 'En attente',
    confirmed: 'Confirmé', cancelled: 'Annulé', waitlist: 'Liste d\'attente',
  };
  return (
    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border ${cls}`}>
      {labels[status] ?? status}
    </span>
  );
}

function DiscBadge({ discipline }: { discipline: string }) {
  const cls = DISC_COLORS[discipline] ?? 'bg-gray-50 text-gray-600 border-gray-200';
  const icons: Record<string, React.ReactNode> = {
    Kyorugi: <Swords className="w-3 h-3" />,
    Poomsae: <Star className="w-3 h-3" />,
    Casse: <Layers className="w-3 h-3" />,
    Mixte: <Trophy className="w-3 h-3" />,
  };
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold border ${cls}`}>
      {icons[discipline]}
      {discipline}
    </span>
  );
}

function EmptyState({ icon: Icon, title, sub, onAdd, addLabel }: {
  icon: React.ElementType; title: string; sub: string; onAdd?: () => void; addLabel?: string;
}) {
  return (
    <div className="flex flex-col items-center justify-center py-16 gap-4 text-center">
      <div className="w-16 h-16 rounded-2xl bg-[hsl(var(--muted))] flex items-center justify-center">
        <Icon className="w-8 h-8 text-[hsl(var(--muted-foreground))]" />
      </div>
      <div>
        <p className="font-semibold text-[hsl(var(--foreground))]">{title}</p>
        <p className="text-sm text-[hsl(var(--muted-foreground))] mt-1">{sub}</p>
      </div>
      {onAdd && (
        <button onClick={onAdd} className="flex items-center gap-2 px-4 py-2 rounded-xl bg-[hsl(var(--primary))] text-white text-sm font-semibold hover:opacity-90 transition-opacity">
          <Plus className="w-4 h-4" /> {addLabel}
        </button>
      )}
    </div>
  );
}

// ─── Modal Wrapper ────────────────────────────────────────────────────────────

function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: React.ReactNode; wide?: boolean }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm">
      <div className={`bg-white rounded-2xl shadow-2xl w-full ${wide ? 'max-w-3xl' : 'max-w-2xl'} max-h-[90vh] flex flex-col`}>
        <div className="flex items-center justify-between px-6 py-4 border-b border-[hsl(var(--border))]">
          <h2 className="text-lg font-bold text-[hsl(var(--foreground))]">{title}</h2>
          <button onClick={onClose} className="p-2 rounded-lg hover:bg-gray-100 transition-colors"><X className="w-5 h-5" /></button>
        </div>
        <div className="flex-1 overflow-y-auto p-6">{children}</div>
      </div>
    </div>
  );
}

// ─── Events Tab ───────────────────────────────────────────────────────────────

function EventsTab() {
  const supabase = createClient();
  const { addToast } = useToast();
  const [events, setEvents] = useState<TkdEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filterStatus, setFilterStatus] = useState('');
  const [filterType, setFilterType] = useState('');
  const [modal, setModal] = useState<{ open: boolean; event: TkdEvent | null }>({ open: false, event: null });
  const [form, setForm] = useState<Partial<TkdEvent>>({});
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const { data, error } = await supabase
      .from('tkd_events')
      .select('*')
      .order('date_start', { ascending: false });
    if (!error) setEvents(data ?? []);
    setLoading(false);
  }, [supabase]);

  useEffect(() => { load(); }, [load]);

  // Realtime: auto-refresh when registrations or events change
  useRealtimeBrackets({ onRegistrationChange: load, onCompetitionChange: load });

  const openCreate = () => {
    setForm({ event_type: 'Kyorugi', status: 'brouillon', is_public: false });
    setModal({ open: true, event: null });
  };

  const openEdit = (ev: TkdEvent) => {
    setForm({
      title: ev.title, event_type: ev.event_type,
      start_date: ev.start_date?.slice(0, 10) ?? '',
      end_date: ev.end_date?.slice(0, 10) ?? '',
      location: ev.location ?? '', description: ev.description ?? '',
      is_public: ev.is_public, status: ev.status,
      registration_deadline: ev.registration_deadline?.slice(0, 10) ?? '',
      max_participants: ev.max_participants ?? undefined,
    });
    setModal({ open: true, event: ev });
  };

  const handleSave = async () => {
    if (!form.title?.trim() || !form.start_date || !form.end_date) {
      addToast({ type: 'error', message: 'Titre, date début et fin sont obligatoires.' });
      return;
    }
    setSaving(true);
    const payload = {
      title: form.title.trim(),
      event_type: form.event_type ?? 'Kyorugi',
      date_start: form.start_date,
      date_end: form.end_date,
      venue: form.location?.trim() || null,
      event_status: form.status ?? 'brouillon',
      registration_deadline: form.registration_deadline || null,
      participant_limit: form.max_participants ? Number(form.max_participants) : null,
    };
    const { error } = modal.event
      ? await supabase.from('tkd_events').update(payload).eq('id', modal.event.id)
      : await supabase.from('tkd_events').insert(payload);
    setSaving(false);
    if (error) { addToast({ type: 'error', message: error.message }); return; }
    addToast({ type: 'success', message: modal.event ? 'Événement mis à jour.' : 'Événement créé.' });
    setModal({ open: false, event: null });
    load();
  };

  const handleDelete = async (id: string) => {
    if (!confirm('Supprimer cet événement ?')) return;
    setDeleting(id);
    const { error } = await supabase.from('tkd_events').delete().eq('id', id);
    setDeleting(null);
    if (error) { addToast({ type: 'error', message: error.message }); return; }
    addToast({ type: 'success', message: 'Événement supprimé.' });
    load();
  };

  const filtered = events.filter(ev => {
    const q = search.toLowerCase();
    const matchQ = !q || ev.title.toLowerCase().includes(q) || (ev.location ?? '').toLowerCase().includes(q);
    const matchS = !filterStatus || ev.status === filterStatus;
    const matchT = !filterType || ev.event_type === filterType;
    return matchQ && matchS && matchT;
  });

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[hsl(var(--muted-foreground))]" />
          <input className={`${inputCls} pl-9`} placeholder="Rechercher un événement..." value={search} onChange={e => setSearch(e.target.value)} />
        </div>
        <select className={`${selectCls} w-40`} value={filterType} onChange={e => setFilterType(e.target.value)}>
          <option value="">Tous types</option>
          {EVENT_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
        </select>
        <select className={`${selectCls} w-40`} value={filterStatus} onChange={e => setFilterStatus(e.target.value)}>
          <option value="">Tous statuts</option>
          {EVENT_STATUSES.map(s => <option key={s} value={s}>{s}</option>)}
        </select>
        <button onClick={openCreate} className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[hsl(var(--primary))] text-white text-sm font-semibold hover:opacity-90 transition-opacity whitespace-nowrap">
          <Plus className="w-4 h-4" /> Nouvel événement
        </button>
      </div>

      {/* Stats row */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {[
          { label: 'Total', val: events.length, color: 'text-[hsl(var(--foreground))]', bg: 'bg-[hsl(var(--muted))]' },
          { label: 'Publiés', val: events.filter(e => e.status === 'publié').length, color: 'text-green-700', bg: 'bg-green-50' },
          { label: 'En cours', val: events.filter(e => e.status === 'en_cours').length, color: 'text-blue-700', bg: 'bg-blue-50' },
          { label: 'Brouillons', val: events.filter(e => e.status === 'brouillon').length, color: 'text-amber-700', bg: 'bg-amber-50' },
        ].map(s => (
          <div key={s.label} className={`${s.bg} rounded-xl p-4`}>
            <p className="text-xs text-[hsl(var(--muted-foreground))] font-medium">{s.label}</p>
            <p className={`text-2xl font-bold mt-1 ${s.color}`}>{s.val}</p>
          </div>
        ))}
      </div>

      {/* Table */}
      {loading ? (
        <div className="flex items-center justify-center py-16">
          <RefreshCw className="w-6 h-6 animate-spin text-[hsl(var(--primary))]" />
        </div>
      ) : filtered.length === 0 ? (
        <EmptyState icon={Calendar} title="Aucun événement" sub="Créez votre premier événement TKD" onAdd={openCreate} addLabel="Nouvel événement" />
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-[hsl(var(--border))]">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-[hsl(var(--muted))] text-[hsl(var(--muted-foreground))]">
                <th className="text-left px-4 py-3 font-semibold">Événement</th>
                <th className="text-left px-4 py-3 font-semibold hidden md:table-cell">Type</th>
                <th className="text-left px-4 py-3 font-semibold hidden lg:table-cell">Dates</th>
                <th className="text-left px-4 py-3 font-semibold hidden lg:table-cell">Lieu</th>
                <th className="text-left px-4 py-3 font-semibold hidden sm:table-cell">Inscription</th>
                <th className="text-left px-4 py-3 font-semibold">Statut</th>
                <th className="text-right px-4 py-3 font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[hsl(var(--border))]">
              {filtered.map(ev => (
                <tr key={ev.id} className="bg-white hover:bg-[hsl(var(--muted))/30] transition-colors">
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      {ev.is_public ? <Globe className="w-3.5 h-3.5 text-green-500 shrink-0" /> : <Lock className="w-3.5 h-3.5 text-gray-400 shrink-0" />}
                      <span className="font-semibold text-[hsl(var(--foreground))] line-clamp-1">{ev.title}</span>
                    </div>
                  </td>
                  <td className="px-4 py-3 hidden md:table-cell">
                    <span className="text-xs px-2 py-0.5 rounded-full bg-[hsl(var(--muted))] text-[hsl(var(--muted-foreground))] font-medium">{ev.event_type}</span>
                  </td>
                  <td className="px-4 py-3 hidden lg:table-cell text-[hsl(var(--muted-foreground))]">
                    {ev.start_date?.slice(0, 10)} → {ev.end_date?.slice(0, 10)}
                  </td>
                  <td className="px-4 py-3 hidden lg:table-cell text-[hsl(var(--muted-foreground))]">
                    {ev.location ?? '—'}
                  </td>
                  <td className="px-4 py-3 hidden sm:table-cell text-[hsl(var(--muted-foreground))]">
                    {ev.registration_deadline ? (
                      <span className="flex items-center gap-1 text-xs">
                        <Clock className="w-3 h-3" />
                        {ev.registration_deadline.slice(0, 10)}
                      </span>
                    ) : '—'}
                  </td>
                  <td className="px-4 py-3"><StatusBadge status={ev.status} /></td>
                  <td className="px-4 py-3">
                    <div className="flex items-center justify-end gap-1">
                      <button onClick={() => openEdit(ev)} className="p-1.5 rounded-lg hover:bg-blue-50 text-blue-600 transition-colors" title="Modifier">
                        <Edit2 className="w-4 h-4" />
                      </button>
                      <button onClick={() => handleDelete(ev.id)} disabled={deleting === ev.id} className="p-1.5 rounded-lg hover:bg-red-50 text-red-500 transition-colors" title="Supprimer">
                        {deleting === ev.id ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Modal */}
      {modal.open && (
        <Modal title={modal.event ? 'Modifier l\'événement' : 'Nouvel événement'} onClose={() => setModal({ open: false, event: null })}>
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2">
                <Field label="Titre de l'événement" required>
                  <input className={inputCls} placeholder="Ex: Championnat National 2026" value={form.title ?? ''} onChange={e => setForm(f => ({ ...f, title: e.target.value }))} />
                </Field>
              </div>
              <Field label="Type d'événement" required>
                <select className={selectCls} value={form.event_type ?? 'Compétition'} onChange={e => setForm(f => ({ ...f, event_type: e.target.value }))}>
                  {EVENT_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
                </select>
              </Field>
              <Field label="Statut" required>
                <select className={selectCls} value={form.status ?? 'brouillon'} onChange={e => setForm(f => ({ ...f, status: e.target.value }))}>
                  {EVENT_STATUSES.map(s => <option key={s} value={s}>{s}</option>)}
                </select>
              </Field>
              <Field label="Date de début" required>
                <input type="date" className={inputCls} value={form.start_date ?? ''} onChange={e => setForm(f => ({ ...f, start_date: e.target.value }))} />
              </Field>
              <Field label="Date de fin" required>
                <input type="date" className={inputCls} value={form.end_date ?? ''} onChange={e => setForm(f => ({ ...f, end_date: e.target.value }))} />
              </Field>
              <Field label="Date limite d'inscription">
                <input type="date" className={inputCls} value={form.registration_deadline ?? ''} onChange={e => setForm(f => ({ ...f, registration_deadline: e.target.value }))} />
              </Field>
              <Field label="Participants max">
                <input type="number" className={inputCls} placeholder="Ex: 200" value={form.max_participants ?? ''} onChange={e => setForm(f => ({ ...f, max_participants: e.target.value ? Number(e.target.value) : undefined }))} />
              </Field>
              <div className="sm:col-span-2">
                <Field label="Lieu">
                  <input className={inputCls} placeholder="Ville, Salle..." value={form.location ?? ''} onChange={e => setForm(f => ({ ...f, location: e.target.value }))} />
                </Field>
              </div>
              <div className="sm:col-span-2">
                <Field label="Description">
                  <textarea className={`${inputCls} resize-none`} rows={3} placeholder="Informations complémentaires..." value={form.description ?? ''} onChange={e => setForm(f => ({ ...f, description: e.target.value }))} />
                </Field>
              </div>
              <div className="sm:col-span-2 flex items-center gap-3 p-3 rounded-xl bg-[hsl(var(--muted))]">
                <button
                  type="button"
                  onClick={() => setForm(f => ({ ...f, is_public: !f.is_public }))}
                  className={`relative w-10 h-6 rounded-full transition-colors ${form.is_public ? 'bg-green-500' : 'bg-gray-300'}`}
                >
                  <span className={`absolute top-0.5 left-0.5 w-5 h-5 bg-white rounded-full shadow transition-transform ${form.is_public ? 'translate-x-4' : ''}`} />
                </button>
                <div>
                  <p className="text-sm font-semibold text-[hsl(var(--foreground))]">Événement public</p>
                  <p className="text-xs text-[hsl(var(--muted-foreground))]">Visible sur le portail public</p>
                </div>
              </div>
            </div>
            <div className="flex justify-end gap-3 pt-2 border-t border-[hsl(var(--border))]">
              <button onClick={() => setModal({ open: false, event: null })} className="px-4 py-2 rounded-xl border border-[hsl(var(--border))] text-sm font-semibold hover:bg-[hsl(var(--muted))] transition-colors">Annuler</button>
              <button onClick={handleSave} disabled={saving} className="flex items-center gap-2 px-5 py-2 rounded-xl bg-[hsl(var(--primary))] text-white text-sm font-semibold hover:opacity-90 transition-opacity disabled:opacity-60">
                {saving ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                {modal.event ? 'Mettre à jour' : 'Créer'}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}

// ─── Competitions Tab ─────────────────────────────────────────────────────────

function CompetitionsTab() {
  const supabase = createClient();
  const { addToast } = useToast();
  const [comps, setComps] = useState<Competition[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filterStatus, setFilterStatus] = useState('');
  const [modal, setModal] = useState<{ open: boolean; comp: Competition | null }>({ open: false, comp: null });
  const [form, setForm] = useState<Partial<Competition>>({});
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const { data, error } = await supabase.from('competitions').select('*').order('date_start', { ascending: false });
    if (!error) setComps(data ?? []);
    setLoading(false);
  }, [supabase]);

  useEffect(() => { load(); }, [load]);

  // Realtime: auto-refresh when competition state changes
  useRealtimeBrackets({ onCompetitionChange: load, onRegistrationChange: load });

  const openCreate = () => {
    setForm({ comp_type: 'Kyorugi', status: 'brouillon' });
    setModal({ open: true, comp: null });
  };

  const openEdit = (c: Competition) => {
    setForm({
      name: c.name, comp_type: c.comp_type,
      date_start: c.date_start?.slice(0, 10) ?? '',
      date_end: c.date_end?.slice(0, 10) ?? '',
      location: c.location ?? '', status: c.status,
      max_participants: c.max_participants ?? undefined,
      registration_deadline: c.registration_deadline?.slice(0, 10) ?? '',
      description: c.description ?? '',
    });
    setModal({ open: true, comp: c });
  };

  const handleSave = async () => {
    if (!form.name?.trim() || !form.date_start || !form.date_end) {
      addToast({ type: 'error', message: 'Nom et dates sont obligatoires.' });
      return;
    }
    setSaving(true);
    const payload = {
      name: form.name.trim(),
      comp_type: form.comp_type ?? 'Kyorugi',
      date_start: form.date_start,
      date_end: form.date_end,
      location: form.location?.trim() || null,
      status: form.status === 'brouillon' ? 'à venir' : form.status ?? 'à venir',
      capacity: form.max_participants ? Number(form.max_participants) : null,
      registration_deadline: form.registration_deadline || null,
    };
    const { error } = modal.comp
      ? await supabase.from('competitions').update(payload).eq('id', modal.comp.id)
      : await supabase.from('competitions').insert(payload);
    setSaving(false);
    if (error) { addToast({ type: 'error', message: error.message }); return; }
    addToast({ type: 'success', message: modal.comp ? 'Compétition mise à jour.' : 'Compétition créée.' });
    setModal({ open: false, comp: null });
    load();
  };

  const handleDelete = async (id: string) => {
    if (!confirm('Supprimer cette compétition ?')) return;
    setDeleting(id);
    const { error } = await supabase.from('competitions').delete().eq('id', id);
    setDeleting(null);
    if (error) { addToast({ type: 'error', message: error.message }); return; }
    addToast({ type: 'success', message: 'Compétition supprimée.' });
    load();
  };

  const filtered = comps.filter(c => {
    const q = search.toLowerCase();
    return (!q || c.name.toLowerCase().includes(q) || (c.location ?? '').toLowerCase().includes(q))
      && (!filterStatus || c.status === filterStatus);
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[hsl(var(--muted-foreground))]" />
          <input className={`${inputCls} pl-9`} placeholder="Rechercher une compétition..." value={search} onChange={e => setSearch(e.target.value)} />
        </div>
        <select className={`${selectCls} w-40`} value={filterStatus} onChange={e => setFilterStatus(e.target.value)}>
          <option value="">Tous statuts</option>
          {COMP_STATUSES.map(s => <option key={s} value={s}>{s}</option>)}
        </select>
        <button onClick={openCreate} className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[hsl(var(--primary))] text-white text-sm font-semibold hover:opacity-90 transition-opacity whitespace-nowrap">
          <Plus className="w-4 h-4" /> Nouvelle compétition
        </button>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {COMP_TYPES.map(t => (
          <div key={t} className={`rounded-xl p-4 border ${DISC_COLORS[t] ?? 'bg-gray-50 border-gray-200'}`}>
            <p className="text-xs font-medium opacity-70">{t}</p>
            <p className="text-2xl font-bold mt-1">{comps.filter(c => c.comp_type === t).length}</p>
          </div>
        ))}
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-16"><RefreshCw className="w-6 h-6 animate-spin text-[hsl(var(--primary))]" /></div>
      ) : filtered.length === 0 ? (
        <EmptyState icon={Trophy} title="Aucune compétition" sub="Créez votre première compétition" onAdd={openCreate} addLabel="Nouvelle compétition" />
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-[hsl(var(--border))]">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-[hsl(var(--muted))] text-[hsl(var(--muted-foreground))]">
                <th className="text-left px-4 py-3 font-semibold">Compétition</th>
                <th className="text-left px-4 py-3 font-semibold hidden md:table-cell">Discipline</th>
                <th className="text-left px-4 py-3 font-semibold hidden lg:table-cell">Dates</th>
                <th className="text-left px-4 py-3 font-semibold hidden lg:table-cell">Inscription limite</th>
                <th className="text-left px-4 py-3 font-semibold hidden sm:table-cell">Participants</th>
                <th className="text-left px-4 py-3 font-semibold">Statut</th>
                <th className="text-right px-4 py-3 font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[hsl(var(--border))]">
              {filtered.map(c => (
                <tr key={c.id} className="bg-white hover:bg-[hsl(var(--muted))/30] transition-colors">
                  <td className="px-4 py-3">
                    <p className="font-semibold text-[hsl(var(--foreground))] line-clamp-1">{c.name}</p>
                    <p className="text-xs text-[hsl(var(--muted-foreground))]">{c.location ?? '—'}</p>
                  </td>
                  <td className="px-4 py-3 hidden md:table-cell"><DiscBadge discipline={c.comp_type} /></td>
                  <td className="px-4 py-3 hidden lg:table-cell text-[hsl(var(--muted-foreground))] text-xs">
                    {c.date_start?.slice(0, 10)} → {c.date_end?.slice(0, 10)}
                  </td>
                  <td className="px-4 py-3 hidden lg:table-cell text-[hsl(var(--muted-foreground))] text-xs">
                    {c.registration_deadline ? (
                      <span className="flex items-center gap-1"><Clock className="w-3 h-3" />{c.registration_deadline.slice(0, 10)}</span>
                    ) : '—'}
                  </td>
                  <td className="px-4 py-3 hidden sm:table-cell text-[hsl(var(--muted-foreground))] text-xs">
                    {c.max_participants ? `Max ${c.max_participants}` : '—'}
                  </td>
                  <td className="px-4 py-3"><StatusBadge status={c.status} /></td>
                  <td className="px-4 py-3">
                    <div className="flex items-center justify-end gap-1">
                      <button onClick={() => openEdit(c)} className="p-1.5 rounded-lg hover:bg-blue-50 text-blue-600 transition-colors"><Edit2 className="w-4 h-4" /></button>
                      <button onClick={() => handleDelete(c.id)} disabled={deleting === c.id} className="p-1.5 rounded-lg hover:bg-red-50 text-red-500 transition-colors">
                        {deleting === c.id ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {modal.open && (
        <Modal title={modal.comp ? 'Modifier la compétition' : 'Nouvelle compétition'} onClose={() => setModal({ open: false, comp: null })}>
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2">
                <Field label="Nom de la compétition" required>
                  <input className={inputCls} placeholder="Ex: Open National Kyorugi 2026" value={form.name ?? ''} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} />
                </Field>
              </div>
              <Field label="Discipline" required>
                <select className={selectCls} value={form.comp_type ?? 'Kyorugi'} onChange={e => setForm(f => ({ ...f, comp_type: e.target.value }))}>
                  {COMP_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
                </select>
              </Field>
              <Field label="Statut">
                <select className={selectCls} value={form.status ?? 'brouillon'} onChange={e => setForm(f => ({ ...f, status: e.target.value }))}>
                  {COMP_STATUSES.map(s => <option key={s} value={s}>{s}</option>)}
                </select>
              </Field>
              <Field label="Date de début" required>
                <input type="date" className={inputCls} value={form.date_start ?? ''} onChange={e => setForm(f => ({ ...f, date_start: e.target.value }))} />
              </Field>
              <Field label="Date de fin" required>
                <input type="date" className={inputCls} value={form.date_end ?? ''} onChange={e => setForm(f => ({ ...f, date_end: e.target.value }))} />
              </Field>
              <Field label="Date limite d'inscription">
                <input type="date" className={inputCls} value={form.registration_deadline ?? ''} onChange={e => setForm(f => ({ ...f, registration_deadline: e.target.value }))} />
              </Field>
              <Field label="Participants max">
                <input type="number" className={inputCls} placeholder="Ex: 300" value={form.max_participants ?? ''} onChange={e => setForm(f => ({ ...f, max_participants: e.target.value ? Number(e.target.value) : undefined }))} />
              </Field>
              <div className="sm:col-span-2">
                <Field label="Lieu">
                  <input className={inputCls} placeholder="Ville, Salle..." value={form.location ?? ''} onChange={e => setForm(f => ({ ...f, location: e.target.value }))} />
                </Field>
              </div>
              <div className="sm:col-span-2">
                <Field label="Description">
                  <textarea className={`${inputCls} resize-none`} rows={3} value={form.description ?? ''} onChange={e => setForm(f => ({ ...f, description: e.target.value }))} />
                </Field>
              </div>
            </div>
            <div className="flex justify-end gap-3 pt-2 border-t border-[hsl(var(--border))]">
              <button onClick={() => setModal({ open: false, comp: null })} className="px-4 py-2 rounded-xl border border-[hsl(var(--border))] text-sm font-semibold hover:bg-[hsl(var(--muted))] transition-colors">Annuler</button>
              <button onClick={handleSave} disabled={saving} className="flex items-center gap-2 px-5 py-2 rounded-xl bg-[hsl(var(--primary))] text-white text-sm font-semibold hover:opacity-90 disabled:opacity-60">
                {saving ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                {modal.comp ? 'Mettre à jour' : 'Créer'}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}

// ─── Categories Tab ───────────────────────────────────────────────────────────

function CategoriesTab() {
  const supabase = createClient();
  const { addToast } = useToast();
  const [cats, setCats] = useState<CompCategory[]>([]);
  const [comps, setComps] = useState<{ id: string; name: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filterComp, setFilterComp] = useState('');
  const [modal, setModal] = useState<{ open: boolean; cat: CompCategory | null }>({ open: false, cat: null });
  const [form, setForm] = useState<Partial<CompCategory>>({});
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const [catResult, compResult] = await Promise.all([
      supabase.from('competition_categories').select('*, competition:competitions(name)').order('created_at', { ascending: false }),
      supabase.from('competitions').select('id, name').order('name'),
    ]);
    setCats(catResult.data ?? []);
    setComps(compResult.data ?? []);
    setLoading(false);
  }, [supabase]);

  useEffect(() => { load(); }, [load]);

  const openCreate = () => {
    setForm({ discipline: 'Kyorugi', gender: 'M', age_group: 'Senior', is_active: true });
    setModal({ open: true, cat: null });
  };

  const openEdit = (c: CompCategory) => {
    setForm({
      competition_id: c.competition_id, name: c.name, discipline: c.discipline,
      gender: c.gender, age_group: c.age_group, weight_class: c.weight_class ?? '',
      max_participants: c.max_participants ?? undefined, entry_fee: c.entry_fee ?? undefined,
      bracket_format: c.bracket_format ?? '', is_active: c.is_active,
    });
    setModal({ open: true, cat: c });
  };

  const handleSave = async () => {
    if (!form.name?.trim() || !form.competition_id) {
      addToast({ type: 'error', message: 'Nom et compétition sont obligatoires.' });
      return;
    }
    setSaving(true);
    const payload = {
      competition_id: form.competition_id,
      name: form.name.trim(),
      comp_type: form.discipline ?? 'Kyorugi',
      gender: form.gender ?? 'M',
      age_group: form.age_group ?? 'Senior',
      weight_label: form.weight_class?.trim() || null,
      max_participants: form.max_participants ? Number(form.max_participants) : null,
      bracket_type: form.bracket_format?.trim() || null,
      is_active: form.is_active ?? true,
    };
    const { error } = modal.cat
      ? await supabase.from('competition_categories').update(payload).eq('id', modal.cat.id)
      : await supabase.from('competition_categories').insert(payload);
    setSaving(false);
    if (error) { addToast({ type: 'error', message: error.message }); return; }
    addToast({ type: 'success', message: modal.cat ? 'Catégorie mise à jour.' : 'Catégorie créée.' });
    setModal({ open: false, cat: null });
    load();
  };

  const handleDelete = async (id: string) => {
    if (!confirm('Supprimer cette catégorie ?')) return;
    setDeleting(id);
    const { error } = await supabase.from('competition_categories').delete().eq('id', id);
    setDeleting(null);
    if (error) { addToast({ type: 'error', message: error.message }); return; }
    addToast({ type: 'success', message: 'Catégorie supprimée.' });
    load();
  };

  const filtered = cats.filter(c => {
    const q = search.toLowerCase();
    return (!q || c.name.toLowerCase().includes(q))
      && (!filterComp || c.competition_id === filterComp);
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[hsl(var(--muted-foreground))]" />
          <input className={`${inputCls} pl-9`} placeholder="Rechercher une catégorie..." value={search} onChange={e => setSearch(e.target.value)} />
        </div>
        <select className={`${selectCls} w-48`} value={filterComp} onChange={e => setFilterComp(e.target.value)}>
          <option value="">Toutes compétitions</option>
          {comps.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <button onClick={openCreate} className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[hsl(var(--primary))] text-white text-sm font-semibold hover:opacity-90 transition-opacity whitespace-nowrap">
          <Plus className="w-4 h-4" /> Nouvelle catégorie
        </button>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-16"><RefreshCw className="w-6 h-6 animate-spin text-[hsl(var(--primary))]" /></div>
      ) : filtered.length === 0 ? (
        <EmptyState icon={Tag} title="Aucune catégorie" sub="Créez des catégories pour vos compétitions" onAdd={openCreate} addLabel="Nouvelle catégorie" />
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-[hsl(var(--border))]">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-[hsl(var(--muted))] text-[hsl(var(--muted-foreground))]">
                <th className="text-left px-4 py-3 font-semibold">Catégorie</th>
                <th className="text-left px-4 py-3 font-semibold hidden md:table-cell">Compétition</th>
                <th className="text-left px-4 py-3 font-semibold hidden sm:table-cell">Discipline</th>
                <th className="text-left px-4 py-3 font-semibold hidden lg:table-cell">Genre / Âge</th>
                <th className="text-left px-4 py-3 font-semibold hidden lg:table-cell">Frais</th>
                <th className="text-left px-4 py-3 font-semibold">Statut</th>
                <th className="text-right px-4 py-3 font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[hsl(var(--border))]">
              {filtered.map(c => (
                <tr key={c.id} className="bg-white hover:bg-[hsl(var(--muted))/30] transition-colors">
                  <td className="px-4 py-3">
                    <p className="font-semibold text-[hsl(var(--foreground))]">{c.name}</p>
                    {c.weight_class && <p className="text-xs text-[hsl(var(--muted-foreground))]">{c.weight_class}</p>}
                  </td>
                  <td className="px-4 py-3 hidden md:table-cell text-[hsl(var(--muted-foreground))] text-xs line-clamp-1">
                    {(c.competition as { name: string } | undefined)?.name ?? '—'}
                  </td>
                  <td className="px-4 py-3 hidden sm:table-cell"><DiscBadge discipline={c.discipline} /></td>
                  <td className="px-4 py-3 hidden lg:table-cell text-[hsl(var(--muted-foreground))] text-xs">
                    {c.gender} · {c.age_group}
                  </td>
                  <td className="px-4 py-3 hidden lg:table-cell text-[hsl(var(--muted-foreground))] text-xs">
                    {c.entry_fee ? formatCurrencyXOF(c.entry_fee) : '—'}
                  </td>
                  <td className="px-4 py-3">
                    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border ${c.is_active ? 'bg-green-100 text-green-700 border-green-200' : 'bg-gray-100 text-gray-500 border-gray-200'}`}>
                      {c.is_active ? 'Active' : 'Inactive'}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center justify-end gap-1">
                      <button onClick={() => openEdit(c)} className="p-1.5 rounded-lg hover:bg-blue-50 text-blue-600 transition-colors"><Edit2 className="w-4 h-4" /></button>
                      <button onClick={() => handleDelete(c.id)} disabled={deleting === c.id} className="p-1.5 rounded-lg hover:bg-red-50 text-red-500 transition-colors">
                        {deleting === c.id ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {modal.open && (
        <Modal title={modal.cat ? 'Modifier la catégorie' : 'Nouvelle catégorie'} onClose={() => setModal({ open: false, cat: null })}>
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2">
                <Field label="Compétition" required>
                  <select className={selectCls} value={form.competition_id ?? ''} onChange={e => setForm(f => ({ ...f, competition_id: e.target.value }))}>
                    <option value="">Sélectionner une compétition</option>
                    {comps.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                </Field>
              </div>
              <div className="sm:col-span-2">
                <Field label="Nom de la catégorie" required>
                  <input className={inputCls} placeholder="Ex: Senior M -80kg" value={form.name ?? ''} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} />
                </Field>
              </div>
              <Field label="Discipline" required>
                <select className={selectCls} value={form.discipline ?? 'Kyorugi'} onChange={e => setForm(f => ({ ...f, discipline: e.target.value }))}>
                  {DISCIPLINES.map(d => <option key={d} value={d}>{d}</option>)}
                </select>
              </Field>
              <Field label="Genre">
                <select className={selectCls} value={form.gender ?? 'M'} onChange={e => setForm(f => ({ ...f, gender: e.target.value }))}>
                  {GENDERS.map(g => <option key={g} value={g}>{g}</option>)}
                </select>
              </Field>
              <Field label="Groupe d'âge">
                <select className={selectCls} value={form.age_group ?? 'Senior'} onChange={e => setForm(f => ({ ...f, age_group: e.target.value }))}>
                  {AGE_GROUPS.map(a => <option key={a} value={a}>{a}</option>)}
                </select>
              </Field>
              <Field label="Classe de poids">
                <input className={inputCls} placeholder="Ex: -80kg, +87kg..." value={form.weight_class ?? ''} onChange={e => setForm(f => ({ ...f, weight_class: e.target.value }))} />
              </Field>
              <Field label="Participants max">
                <input type="number" className={inputCls} placeholder="Ex: 32" value={form.max_participants ?? ''} onChange={e => setForm(f => ({ ...f, max_participants: e.target.value ? Number(e.target.value) : undefined }))} />
              </Field>
              <Field label="Frais d'inscription (FCFA)">
                <input type="number" className={inputCls} placeholder="Ex: 5000" value={form.entry_fee ?? ''} onChange={e => setForm(f => ({ ...f, entry_fee: e.target.value ? Number(e.target.value) : undefined }))} />
              </Field>
              <div className="sm:col-span-2">
                <Field label="Format de tableau">
                  <select className={selectCls} value={form.bracket_format ?? ''} onChange={e => setForm(f => ({ ...f, bracket_format: e.target.value }))}>
                    <option value="">Sélectionner...</option>
                    {BRACKET_TYPES.map(b => <option key={b.value} value={b.value}>{b.label}</option>)}
                  </select>
                </Field>
              </div>
              <div className="sm:col-span-2 flex items-center gap-3 p-3 rounded-xl bg-[hsl(var(--muted))]">
                <button
                  type="button"
                  onClick={() => setForm(f => ({ ...f, is_active: !f.is_active }))}
                  className={`relative w-10 h-6 rounded-full transition-colors ${form.is_active ? 'bg-green-500' : 'bg-gray-300'}`}
                >
                  <span className={`absolute top-0.5 left-0.5 w-5 h-5 bg-white rounded-full shadow transition-transform ${form.is_active ? 'translate-x-4' : ''}`} />
                </button>
                <p className="text-sm font-semibold text-[hsl(var(--foreground))]">Catégorie active</p>
              </div>
            </div>
            <div className="flex justify-end gap-3 pt-2 border-t border-[hsl(var(--border))]">
              <button onClick={() => setModal({ open: false, cat: null })} className="px-4 py-2 rounded-xl border border-[hsl(var(--border))] text-sm font-semibold hover:bg-[hsl(var(--muted))] transition-colors">Annuler</button>
              <button onClick={handleSave} disabled={saving} className="flex items-center gap-2 px-5 py-2 rounded-xl bg-[hsl(var(--primary))] text-white text-sm font-semibold hover:opacity-90 disabled:opacity-60">
                {saving ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                {modal.cat ? 'Mettre à jour' : 'Créer'}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}

// ─── Brackets Tab ─────────────────────────────────────────────────────────────

function BracketsTab() {
  const supabase = createClient();
  const { addToast } = useToast();
  const [brackets, setBrackets] = useState<Bracket[]>([]);
  const [comps, setComps] = useState<{ id: string; name: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filterComp, setFilterComp] = useState('');
  const [modal, setModal] = useState<{ open: boolean; bracket: Bracket | null }>({ open: false, bracket: null });
  const [form, setForm] = useState<Partial<Bracket>>({});
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const [bResult, cResult] = await Promise.all([
      supabase.from('competition_brackets').select('*, competition:competitions(name)').order('created_at', { ascending: false }),
      supabase.from('competitions').select('id, name').order('name'),
    ]);
    setBrackets(bResult.data ?? []);
    setComps(cResult.data ?? []);
    setLoading(false);
  }, [supabase]);

  useEffect(() => { load(); }, [load]);

  // Realtime: auto-refresh when brackets or competition state changes
  useRealtimeBrackets({ onBracketChange: load, onCompetitionChange: load });

  const openCreate = () => {
    setForm({ bracket_type: 'single_elimination', participants_count: 8, is_generated: false });
    setModal({ open: true, bracket: null });
  };

  const openEdit = (b: Bracket) => {
    setForm({
      competition_id: b.competition_id, category_name: b.category_name,
      bracket_type: b.bracket_type, participants_count: b.participants_count,
      is_generated: b.is_generated, notes: b.notes ?? '',
    });
    setModal({ open: true, bracket: b });
  };

  const handleSave = async () => {
    if (!form.category_name?.trim() || !form.competition_id) {
      addToast({ type: 'error', message: 'Catégorie et compétition sont obligatoires.' });
      return;
    }
    setSaving(true);
    const payload = {
      competition_id: form.competition_id,
      category_name: form.category_name.trim(),
      bracket_type: form.bracket_type ?? 'single_elimination',
      participants_count: form.participants_count ? Number(form.participants_count) : 0,
      is_generated: form.is_generated ?? false,
      notes: form.notes?.trim() || null,
    };
    const { error } = modal.bracket
      ? await supabase.from('competition_brackets').update(payload).eq('id', modal.bracket.id)
      : await supabase.from('competition_brackets').insert(payload);
    setSaving(false);
    if (error) { addToast({ type: 'error', message: error.message }); return; }
    addToast({ type: 'success', message: modal.bracket ? 'Tableau mis à jour.' : 'Tableau créé.' });
    setModal({ open: false, bracket: null });
    load();
  };

  const handleDelete = async (id: string) => {
    if (!confirm('Supprimer ce tableau ?')) return;
    setDeleting(id);
    const { error } = await supabase.from('competition_brackets').delete().eq('id', id);
    setDeleting(null);
    if (error) { addToast({ type: 'error', message: error.message }); return; }
    addToast({ type: 'success', message: 'Tableau supprimé.' });
    load();
  };

  const filtered = brackets.filter(b => {
    const q = search.toLowerCase();
    return (!q || b.category_name.toLowerCase().includes(q))
      && (!filterComp || b.competition_id === filterComp);
  });

  const bracketLabel = (type: string) => BRACKET_TYPES.find(b => b.value === type)?.label ?? type;

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[hsl(var(--muted-foreground))]" />
          <input className={`${inputCls} pl-9`} placeholder="Rechercher un tableau..." value={search} onChange={e => setSearch(e.target.value)} />
        </div>
        <select className={`${selectCls} w-48`} value={filterComp} onChange={e => setFilterComp(e.target.value)}>
          <option value="">Toutes compétitions</option>
          {comps.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <button onClick={openCreate} className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[hsl(var(--primary))] text-white text-sm font-semibold hover:opacity-90 transition-opacity whitespace-nowrap">
          <Plus className="w-4 h-4" /> Nouveau tableau
        </button>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
        {[
          { label: 'Total tableaux', val: brackets.length, color: 'text-[hsl(var(--foreground))]', bg: 'bg-[hsl(var(--muted))]' },
          { label: 'Générés', val: brackets.filter(b => b.is_generated).length, color: 'text-green-700', bg: 'bg-green-50' },
          { label: 'En attente', val: brackets.filter(b => !b.is_generated).length, color: 'text-amber-700', bg: 'bg-amber-50' },
        ].map(s => (
          <div key={s.label} className={`${s.bg} rounded-xl p-4`}>
            <p className="text-xs text-[hsl(var(--muted-foreground))] font-medium">{s.label}</p>
            <p className={`text-2xl font-bold mt-1 ${s.color}`}>{s.val}</p>
          </div>
        ))}
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-16"><RefreshCw className="w-6 h-6 animate-spin text-[hsl(var(--primary))]" /></div>
      ) : filtered.length === 0 ? (
        <EmptyState icon={GitBranch} title="Aucun tableau" sub="Créez des tableaux pour vos catégories" onAdd={openCreate} addLabel="Nouveau tableau" />
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-[hsl(var(--border))]">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-[hsl(var(--muted))] text-[hsl(var(--muted-foreground))]">
                <th className="text-left px-4 py-3 font-semibold">Catégorie</th>
                <th className="text-left px-4 py-3 font-semibold hidden md:table-cell">Compétition</th>
                <th className="text-left px-4 py-3 font-semibold hidden sm:table-cell">Format</th>
                <th className="text-left px-4 py-3 font-semibold hidden lg:table-cell">Participants</th>
                <th className="text-left px-4 py-3 font-semibold">Généré</th>
                <th className="text-right px-4 py-3 font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[hsl(var(--border))]">
              {filtered.map(b => (
                <tr key={b.id} className="bg-white hover:bg-[hsl(var(--muted))/30] transition-colors">
                  <td className="px-4 py-3">
                    <p className="font-semibold text-[hsl(var(--foreground))]">{b.category_name}</p>
                    {b.notes && <p className="text-xs text-[hsl(var(--muted-foreground))] line-clamp-1">{b.notes}</p>}
                  </td>
                  <td className="px-4 py-3 hidden md:table-cell text-[hsl(var(--muted-foreground))] text-xs line-clamp-1">
                    {(b.competition as { name: string } | undefined)?.name ?? '—'}
                  </td>
                  <td className="px-4 py-3 hidden sm:table-cell">
                    <span className="text-xs px-2 py-0.5 rounded-full bg-[hsl(var(--muted))] text-[hsl(var(--muted-foreground))] font-medium">
                      {bracketLabel(b.bracket_type)}
                    </span>
                  </td>
                  <td className="px-4 py-3 hidden lg:table-cell text-[hsl(var(--muted-foreground))] text-xs">
                    <span className="flex items-center gap-1"><Users className="w-3 h-3" />{b.participants_count}</span>
                  </td>
                  <td className="px-4 py-3">
                    {b.is_generated ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-green-100 text-green-700 border border-green-200">
                        <CheckCircle2 className="w-3 h-3" /> Généré
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-100 text-amber-700 border border-amber-200">
                        <Clock className="w-3 h-3" /> En attente
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center justify-end gap-1">
                      <button onClick={() => openEdit(b)} className="p-1.5 rounded-lg hover:bg-blue-50 text-blue-600 transition-colors"><Edit2 className="w-4 h-4" /></button>
                      <button onClick={() => handleDelete(b.id)} disabled={deleting === b.id} className="p-1.5 rounded-lg hover:bg-red-50 text-red-500 transition-colors">
                        {deleting === b.id ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {modal.open && (
        <Modal title={modal.bracket ? 'Modifier le tableau' : 'Nouveau tableau'} onClose={() => setModal({ open: false, bracket: null })}>
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2">
                <Field label="Compétition" required>
                  <select className={selectCls} value={form.competition_id ?? ''} onChange={e => setForm(f => ({ ...f, competition_id: e.target.value }))}>
                    <option value="">Sélectionner une compétition</option>
                    {comps.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                </Field>
              </div>
              <div className="sm:col-span-2">
                <Field label="Nom de la catégorie" required>
                  <input className={inputCls} placeholder="Ex: Senior M -80kg" value={form.category_name ?? ''} onChange={e => setForm(f => ({ ...f, category_name: e.target.value }))} />
                </Field>
              </div>
              <Field label="Format de tableau" required>
                <select className={selectCls} value={form.bracket_type ?? 'single_elimination'} onChange={e => setForm(f => ({ ...f, bracket_type: e.target.value }))}>
                  {BRACKET_TYPES.map(b => <option key={b.value} value={b.value}>{b.label}</option>)}
                </select>
              </Field>
              <Field label="Nombre de participants">
                <input type="number" className={inputCls} placeholder="Ex: 16" value={form.participants_count ?? ''} onChange={e => setForm(f => ({ ...f, participants_count: e.target.value ? Number(e.target.value) : undefined }))} />
              </Field>
              <div className="sm:col-span-2">
                <Field label="Notes">
                  <textarea className={`${inputCls} resize-none`} rows={2} placeholder="Notes sur ce tableau..." value={form.notes ?? ''} onChange={e => setForm(f => ({ ...f, notes: e.target.value }))} />
                </Field>
              </div>
              <div className="sm:col-span-2 flex items-center gap-3 p-3 rounded-xl bg-[hsl(var(--muted))]">
                <button
                  type="button"
                  onClick={() => setForm(f => ({ ...f, is_generated: !f.is_generated }))}
                  className={`relative w-10 h-6 rounded-full transition-colors ${form.is_generated ? 'bg-green-500' : 'bg-gray-300'}`}
                >
                  <span className={`absolute top-0.5 left-0.5 w-5 h-5 bg-white rounded-full shadow transition-transform ${form.is_generated ? 'translate-x-4' : ''}`} />
                </button>
                <p className="text-sm font-semibold text-[hsl(var(--foreground))]">Tableau généré</p>
              </div>
            </div>
            <div className="flex justify-end gap-3 pt-2 border-t border-[hsl(var(--border))]">
              <button onClick={() => setModal({ open: false, bracket: null })} className="px-4 py-2 rounded-xl border border-[hsl(var(--border))] text-sm font-semibold hover:bg-[hsl(var(--muted))] transition-colors">Annuler</button>
              <button onClick={handleSave} disabled={saving} className="flex items-center gap-2 px-5 py-2 rounded-xl bg-[hsl(var(--primary))] text-white text-sm font-semibold hover:opacity-90 disabled:opacity-60">
                {saving ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                {modal.bracket ? 'Mettre à jour' : 'Créer'}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}

// ─── Registration Review Tab ──────────────────────────────────────────────────

interface CompetitionEntry {
  id: string;
  competition_id: string | null;
  athlete_id: string | null;
  category_id: string | null;
  entry_status: string;
  payment_status: string;
  submitted_by_role: string | null;
  submitted_by_user_id: string | null;
  belt_verified: boolean;
  fee_confirmed: boolean;
  admin_approval_status: string;
  admin_notes: string | null;
  fee_amount: number;
  submitted_at: string | null;
  created_at: string;
  // joined
  competition?: { name: string; comp_type: string; date_start: string } | null;
  athlete?: { name: string; belt: string; license_no: string; club: string } | null;
  category?: { name: string; discipline: string; gender: string; age_group: string; weight_class: string | null } | null;
}

const APPROVAL_COLORS: Record<string, string> = {
  pending: 'bg-amber-100 text-amber-700 border-amber-200',
  approved: 'bg-green-100 text-green-700 border-green-200',
  rejected: 'bg-red-100 text-red-600 border-red-200',
  changes_requested: 'bg-blue-100 text-blue-700 border-blue-200',
};

const APPROVAL_LABELS: Record<string, string> = {
  pending: 'En attente',
  approved: 'Approuvé',
  rejected: 'Rejeté',
  changes_requested: 'Modif. demandées',
};

const BELT_LABEL: Record<string, string> = {
  blanche: 'Blanche', jaune: 'Jaune', orange: 'Orange', verte: 'Verte',
  bleue: 'Bleue', rouge: 'Rouge', '1dan': '1er Dan', '2dan': '2e Dan',
  '3dan': '3e Dan', '4dan': '4e Dan', '5dan': '5e Dan', '6dan': '6e Dan',
};

function ApprovalBadge({ status }: { status: string }) {
  const cls = APPROVAL_COLORS[status] ?? 'bg-gray-100 text-gray-600 border-gray-200';
  return (
    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border ${cls}`}>
      {APPROVAL_LABELS[status] ?? status}
    </span>
  );
}

function RegistrationReviewTab({ canManageCompetitionEntries }: { canManageCompetitionEntries: boolean }) {
  const supabase = createClient();
  const { addToast } = useToast();
  const [entries, setEntries] = useState<CompetitionEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filterApproval, setFilterApproval] = useState('pending');
  const [filterRole, setFilterRole] = useState('');
  const [updating, setUpdating] = useState<string | null>(null);
  const [notesModal, setNotesModal] = useState<{ open: boolean; entry: CompetitionEntry | null; notes: string }>({ open: false, entry: null, notes: '' });
  const [expandedRow, setExpandedRow] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const { data, error } = await supabase
      .from('athlete_competition_entries')
      .select(`
        *,
        competition:competitions(name, comp_type, date_start),
        athlete:athletes!athlete_competition_entries_athlete_id_fkey(name, belt, license_no, club),
        category:competition_categories(name, discipline:comp_type, gender, age_group, weight_class)`)
      .order('submitted_at', { ascending: false });
    if (!error) setEntries(data ?? []);
    setLoading(false);
  }, [supabase]);

  useEffect(() => { load(); }, [load]);

  // Realtime: auto-refresh on entry changes
  useRealtimeBrackets({ onEntryChange: load });

  const handleApproval = async (id: string, status: string, notes?: string) => {
    if (!canManageCompetitionEntries) { addToast({ type: 'error', message: 'Action réservée au staff actif Federation/Ligue/Super-admin.' }); return; }
    setUpdating(id);
    const updateData: Record<string, string> = { admin_approval_status: status };
    if (notes !== undefined) updateData.admin_notes = notes;
    if (status === 'approved') updateData.entry_status = 'confirmed';
    if (status === 'rejected') updateData.entry_status = 'rejected';

    const { error } = await supabase
      .from('athlete_competition_entries')
      .update(updateData)
      .eq('id', id);
    setUpdating(null);
    if (error) { addToast({ type: 'error', message: error.message }); return; }
    const label = status === 'approved' ? 'Inscription approuvée' : status === 'rejected' ? 'Inscription rejetée' : 'Modifications demandées';
    addToast({ type: 'success', message: label });
    setNotesModal({ open: false, entry: null, notes: '' });
    load();
  };

  const openNotesModal = (entry: CompetitionEntry, targetStatus: string) => {
    setNotesModal({ open: true, entry: { ...entry, admin_approval_status: targetStatus }, notes: entry.admin_notes ?? '' });
  };

  const filtered = entries.filter(e => {
    const athleteName = (e.athlete as { name: string } | null)?.name ?? '';
    const compName = (e.competition as { name: string } | null)?.name ?? '';
    const q = search.toLowerCase();
    return (!q || athleteName.toLowerCase().includes(q) || compName.toLowerCase().includes(q))
      && (!filterApproval || e.admin_approval_status === filterApproval)
      && (!filterRole || e.submitted_by_role === filterRole);
  });

  const stats = {
    pending: entries.filter(e => e.admin_approval_status === 'pending').length,
    approved: entries.filter(e => e.admin_approval_status === 'approved').length,
    rejected: entries.filter(e => e.admin_approval_status === 'rejected').length,
    changes: entries.filter(e => e.admin_approval_status === 'changes_requested').length,
  };

  return (
    <div className="space-y-5">
      {/* KPI Stats */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {[
          { label: 'En attente', val: stats.pending, color: 'text-amber-700', bg: 'bg-amber-50', border: 'border-amber-200', key: 'pending' },
          { label: 'Approuvés', val: stats.approved, color: 'text-green-700', bg: 'bg-green-50', border: 'border-green-200', key: 'approved' },
          { label: 'Rejetés', val: stats.rejected, color: 'text-red-600', bg: 'bg-red-50', border: 'border-red-200', key: 'rejected' },
          { label: 'Modif. demandées', val: stats.changes, color: 'text-blue-700', bg: 'bg-blue-50', border: 'border-blue-200', key: 'changes_requested' },
        ].map(s => (
          <button
            key={s.key}
            onClick={() => setFilterApproval(filterApproval === s.key ? '' : s.key)}
            className={`${s.bg} border ${s.border} rounded-xl p-4 text-left transition-all hover:shadow-sm ${filterApproval === s.key ? 'ring-2 ring-offset-1 ring-current' : ''}`}
          >
            <p className="text-xs text-[hsl(var(--muted-foreground))] font-medium">{s.label}</p>
            <p className={`text-2xl font-bold mt-1 ${s.color}`}>{s.val}</p>
          </button>
        ))}
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[hsl(var(--muted-foreground))]" />
          <input
            className={`${inputCls} pl-9`}
            placeholder="Rechercher par athlète ou compétition..."
            value={search}
            onChange={e => setSearch(e.target.value)}
          />
        </div>
        <select className={`${selectCls} w-48`} value={filterApproval} onChange={e => setFilterApproval(e.target.value)}>
          <option value="">Tous statuts</option>
          <option value="pending">En attente</option>
          <option value="approved">Approuvés</option>
          <option value="rejected">Rejetés</option>
          <option value="changes_requested">Modif. demandées</option>
        </select>
        <select className={`${selectCls} w-40`} value={filterRole} onChange={e => setFilterRole(e.target.value)}>
          <option value="">Tous rôles</option>
          <option value="athlete">Athlète</option>
          <option value="coach">Coach</option>
        </select>
        <button onClick={load} className="flex items-center gap-2 px-4 py-2.5 rounded-xl border border-[hsl(var(--border))] text-sm font-semibold hover:bg-[hsl(var(--muted))] transition-colors whitespace-nowrap">
          <RefreshCw className="w-4 h-4" /> Actualiser
        </button>
      </div>

      {/* Table */}
      {loading ? (
        <div className="flex items-center justify-center py-16">
          <RefreshCw className="w-6 h-6 animate-spin text-[hsl(var(--primary))]" />
        </div>
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={UserCheck}
          title="Aucune inscription à examiner"
          sub={filterApproval === 'pending' ? 'Aucune inscription en attente d\'approbation' : 'Aucune inscription ne correspond aux filtres'}
        />
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-[hsl(var(--border))]">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-[hsl(var(--muted))] text-[hsl(var(--muted-foreground))]">
                <th className="text-left px-4 py-3 font-semibold">Athlète</th>
                <th className="text-left px-4 py-3 font-semibold hidden md:table-cell">Compétition</th>
                <th className="text-left px-4 py-3 font-semibold hidden lg:table-cell">Catégorie</th>
                <th className="text-center px-4 py-3 font-semibold hidden sm:table-cell">Ceinture</th>
                <th className="text-center px-4 py-3 font-semibold hidden sm:table-cell">Frais</th>
                <th className="text-left px-4 py-3 font-semibold">Statut</th>
                <th className="text-right px-4 py-3 font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[hsl(var(--border))]">
              {filtered.map(entry => {
                const athlete = entry.athlete as { name: string; belt: string; license_no: string; club: string } | null;
                const competition = entry.competition as { name: string; comp_type: string; date_start: string } | null;
                const category = entry.category as { name: string; discipline: string; gender: string; age_group: string; weight_class: string | null } | null;
                const isExpanded = expandedRow === entry.id;
                const isUpdating = updating === entry.id;

                return (
                  <React.Fragment key={entry.id}>
                    <tr
                      className={`bg-white hover:bg-[hsl(var(--muted))/30] transition-colors cursor-pointer ${isExpanded ? 'bg-[hsl(var(--muted))/20]' : ''}`}
                      onClick={() => setExpandedRow(isExpanded ? null : entry.id)}
                    >
                      {/* Athlete */}
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <div className="w-8 h-8 rounded-full bg-[hsl(var(--primary))/10] flex items-center justify-center flex-shrink-0">
                            <UserCheck className="w-4 h-4 text-[hsl(var(--primary))]" />
                          </div>
                          <div>
                            <p className="font-semibold text-[hsl(var(--foreground))]">{athlete?.name ?? 'Athlète inconnu'}</p>
                            <div className="flex items-center gap-1.5 mt-0.5">
                              <span className={`text-xs px-1.5 py-0.5 rounded font-medium ${entry.submitted_by_role === 'coach' ? 'bg-purple-100 text-purple-700' : 'bg-blue-100 text-blue-700'}`}>
                                {entry.submitted_by_role === 'coach' ? 'Coach' : 'Athlète'}
                              </span>
                              {athlete?.license_no && (
                                <span className="text-xs text-[hsl(var(--muted-foreground))]">{athlete.license_no}</span>
                              )}
                            </div>
                          </div>
                        </div>
                      </td>

                      {/* Competition */}
                      <td className="px-4 py-3 hidden md:table-cell">
                        <p className="font-medium text-[hsl(var(--foreground))] line-clamp-1">{competition?.name ?? '—'}</p>
                        <p className="text-xs text-[hsl(var(--muted-foreground))]">
                          {competition?.comp_type} · {competition?.date_start?.slice(0, 10) ?? ''}
                        </p>
                      </td>

                      {/* Category */}
                      <td className="px-4 py-3 hidden lg:table-cell">
                        <p className="text-[hsl(var(--foreground))] line-clamp-1">{category?.name ?? '—'}</p>
                        {category && (
                          <p className="text-xs text-[hsl(var(--muted-foreground))]">
                            {category.discipline} · {category.gender} · {category.age_group}
                          </p>
                        )}
                      </td>

                      {/* Belt Verified */}
                      <td className="px-4 py-3 hidden sm:table-cell text-center">
                        <div className="flex flex-col items-center gap-1">
                          {entry.belt_verified ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-green-100 text-green-700 border border-green-200">
                              <Shield className="w-3 h-3" /> Vérifié
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-amber-100 text-amber-700 border border-amber-200">
                              <AlertTriangle className="w-3 h-3" /> Non vérifié
                            </span>
                          )}
                          {athlete?.belt && (
                            <span className="text-xs text-[hsl(var(--muted-foreground))]">
                              {BELT_LABEL[athlete.belt] ?? athlete.belt}
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Fee Status */}
                      <td className="px-4 py-3 hidden sm:table-cell text-center">
                        <div className="flex flex-col items-center gap-1">
                          {entry.fee_confirmed ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-green-100 text-green-700 border border-green-200">
                              <CreditCard className="w-3 h-3" /> Confirmé
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-gray-100 text-gray-600 border border-gray-200">
                              <CreditCard className="w-3 h-3" /> En attente
                            </span>
                          )}
                          {entry.fee_amount > 0 && (
                            <span className="text-xs font-medium text-[hsl(var(--foreground))]">
                              {formatCurrencyXOF(entry.fee_amount)}
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Approval Status */}
                      <td className="px-4 py-3">
                        <ApprovalBadge status={entry.admin_approval_status} />
                      </td>

                      {/* Actions */}
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-end gap-1.5" onClick={e => e.stopPropagation()}>
                          {isUpdating ? (
                            <RefreshCw className="w-4 h-4 animate-spin text-[hsl(var(--primary))]" />
                          ) : (
                            <>
                              {entry.admin_approval_status !== 'approved' && (
                                <button
                                  onClick={() => handleApproval(entry.id, 'approved')}
                                  title="Approuver"
                                  className="p-1.5 rounded-lg bg-green-50 text-green-700 hover:bg-green-100 transition-colors border border-green-200"
                                >
                                  <ThumbsUp className="w-3.5 h-3.5" />
                                </button>
                              )}
                              {entry.admin_approval_status !== 'rejected' && (
                                <button
                                  onClick={() => openNotesModal(entry, 'rejected')}
                                  title="Rejeter"
                                  className="p-1.5 rounded-lg bg-red-50 text-red-600 hover:bg-red-100 transition-colors border border-red-200"
                                >
                                  <ThumbsDown className="w-3.5 h-3.5" />
                                </button>
                              )}
                              {entry.admin_approval_status !== 'changes_requested' && (
                                <button
                                  onClick={() => openNotesModal(entry, 'changes_requested')}
                                  title="Demander des modifications"
                                  className="p-1.5 rounded-lg bg-blue-50 text-blue-700 hover:bg-blue-100 transition-colors border border-blue-200"
                                >
                                  <MessageSquare className="w-3.5 h-3.5" />
                                </button>
                              )}
                              {entry.admin_approval_status !== 'pending' && (
                                <button
                                  onClick={() => handleApproval(entry.id, 'pending')}
                                  title="Remettre en attente"
                                  className="p-1.5 rounded-lg bg-amber-50 text-amber-700 hover:bg-amber-100 transition-colors border border-amber-200"
                                >
                                  <RotateCcw className="w-3.5 h-3.5" />
                                </button>
                              )}
                              <button
                                onClick={() => setExpandedRow(isExpanded ? null : entry.id)}
                                className="p-1.5 rounded-lg bg-gray-50 text-gray-600 hover:bg-gray-100 transition-colors border border-gray-200"
                              >
                                <ChevronDown className={`w-3.5 h-3.5 transition-transform ${isExpanded ? 'rotate-180' : ''}`} />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>

                    {/* Expanded Detail Row */}
                    {isExpanded && (
                      <tr className="bg-[hsl(var(--muted))/30]">
                        <td colSpan={7} className="px-6 py-4">
                          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                            {/* Athlete Details */}
                            <div className="bg-white rounded-xl border border-[hsl(var(--border))] p-4">
                              <p className="text-xs font-bold text-[hsl(var(--muted-foreground))] uppercase tracking-wide mb-3">Athlète</p>
                              <div className="space-y-1.5 text-sm">
                                <div className="flex justify-between">
                                  <span className="text-[hsl(var(--muted-foreground))]">Nom</span>
                                  <span className="font-medium">{athlete?.name ?? '—'}</span>
                                </div>
                                <div className="flex justify-between">
                                  <span className="text-[hsl(var(--muted-foreground))]">Ceinture</span>
                                  <span className="font-medium">{athlete?.belt ? (BELT_LABEL[athlete.belt] ?? athlete.belt) : '—'}</span>
                                </div>
                                <div className="flex justify-between">
                                  <span className="text-[hsl(var(--muted-foreground))]">Licence</span>
                                  <span className="font-medium">{athlete?.license_no ?? '—'}</span>
                                </div>
                                <div className="flex justify-between">
                                  <span className="text-[hsl(var(--muted-foreground))]">Club</span>
                                  <span className="font-medium">{athlete?.club ?? '—'}</span>
                                </div>
                              </div>
                            </div>

                            {/* Verification Status */}
                            <div className="bg-white rounded-xl border border-[hsl(var(--border))] p-4">
                              <p className="text-xs font-bold text-[hsl(var(--muted-foreground))] uppercase tracking-wide mb-3">Vérifications</p>
                              <div className="space-y-2">
                                <div className="flex items-center justify-between">
                                  <span className="text-sm text-[hsl(var(--muted-foreground))]">Ceinture vérifiée</span>
                                  {entry.belt_verified
                                    ? <span className="flex items-center gap-1 text-xs font-semibold text-green-700"><CheckCircle2 className="w-3.5 h-3.5" /> Oui</span>
                                    : <span className="flex items-center gap-1 text-xs font-semibold text-amber-700"><AlertTriangle className="w-3.5 h-3.5" /> Non</span>
                                  }
                                </div>
                                <div className="flex items-center justify-between">
                                  <span className="text-sm text-[hsl(var(--muted-foreground))]">Frais confirmés</span>
                                  {entry.fee_confirmed
                                    ? <span className="flex items-center gap-1 text-xs font-semibold text-green-700"><CheckCircle2 className="w-3.5 h-3.5" /> Oui</span>
                                    : <span className="flex items-center gap-1 text-xs font-semibold text-gray-500"><Clock className="w-3.5 h-3.5" /> Non</span>
                                  }
                                </div>
                                <div className="flex items-center justify-between">
                                  <span className="text-sm text-[hsl(var(--muted-foreground))]">Montant frais</span>
                                  <span className="text-sm font-semibold">{entry.fee_amount > 0 ? formatCurrencyXOF(entry.fee_amount) : '—'}</span>
                                </div>
                                <div className="flex items-center justify-between">
                                  <span className="text-sm text-[hsl(var(--muted-foreground))]">Soumis le</span>
                                  <span className="text-xs text-[hsl(var(--muted-foreground))]">{entry.submitted_at?.slice(0, 16).replace('T', ' ') ?? '—'}</span>
                                </div>
                              </div>
                            </div>

                            {/* Admin Notes */}
                            <div className="bg-white rounded-xl border border-[hsl(var(--border))] p-4">
                              <p className="text-xs font-bold text-[hsl(var(--muted-foreground))] uppercase tracking-wide mb-3">Notes admin</p>
                              {entry.admin_notes ? (
                                <p className="text-sm text-[hsl(var(--foreground))] leading-relaxed">{entry.admin_notes}</p>
                              ) : (
                                <p className="text-sm text-[hsl(var(--muted-foreground))] italic">Aucune note</p>
                              )}
                              <div className="mt-3 pt-3 border-t border-[hsl(var(--border))] flex gap-2">
                                {entry.admin_approval_status !== 'approved' && (
                                  <button
                                    onClick={() => handleApproval(entry.id, 'approved')}
                                    className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-green-600 text-white text-xs font-semibold hover:bg-green-700 transition-colors"
                                  >
                                    <ThumbsUp className="w-3.5 h-3.5" /> Approuver
                                  </button>
                                )}
                                <button
                                  onClick={() => openNotesModal(entry, 'rejected')}
                                  className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-red-50 text-red-700 border border-red-200 text-xs font-semibold hover:bg-red-100 transition-colors"
                                >
                                  <ThumbsDown className="w-3.5 h-3.5" /> Rejeter
                                </button>
                              </div>
                            </div>
                          </div>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Notes / Reason Modal */}
      {notesModal.open && notesModal.entry && (
        <Modal
          title={notesModal.entry.admin_approval_status === 'rejected' ? 'Rejeter l\'inscription' : 'Demander des modifications'}
          onClose={() => setNotesModal({ open: false, entry: null, notes: '' })}
        >
          <div className="space-y-4">
            <div className={`flex items-start gap-3 p-4 rounded-xl ${notesModal.entry.admin_approval_status === 'rejected' ? 'bg-red-50 border border-red-200' : 'bg-blue-50 border border-blue-200'}`}>
              {notesModal.entry.admin_approval_status === 'rejected'
                ? <ThumbsDown className="w-5 h-5 text-red-600 flex-shrink-0 mt-0.5" />
                : <MessageSquare className="w-5 h-5 text-blue-600 flex-shrink-0 mt-0.5" />
              }
              <div>
                <p className={`text-sm font-semibold ${notesModal.entry.admin_approval_status === 'rejected' ? 'text-red-700' : 'text-blue-700'}`}>
                  {notesModal.entry.admin_approval_status === 'rejected' ? 'Rejet de l\'inscription' : 'Demande de modifications'}
                </p>
                <p className="text-xs text-[hsl(var(--muted-foreground))] mt-0.5">
                  Ajoutez une note explicative pour l'athlète ou le coach.
                </p>
              </div>
            </div>
            <Field label="Note / Motif" hint="Cette note sera visible par l'athlète ou le coach.">
              <textarea
                className={`${inputCls} resize-none`}
                rows={4}
                placeholder="Ex: Ceinture insuffisante pour cette catégorie, veuillez vérifier les prérequis..."
                value={notesModal.notes}
                onChange={e => setNotesModal(m => ({ ...m, notes: e.target.value }))}
              />
            </Field>
            <div className="flex justify-end gap-3 pt-2 border-t border-[hsl(var(--border))]">
              <button
                onClick={() => setNotesModal({ open: false, entry: null, notes: '' })}
                className="px-4 py-2 rounded-xl border border-[hsl(var(--border))] text-sm font-semibold hover:bg-[hsl(var(--muted))] transition-colors"
              >
                Annuler
              </button>
              <button
                onClick={() => handleApproval(notesModal.entry!.id, notesModal.entry!.admin_approval_status, notesModal.notes)}
                disabled={updating === notesModal.entry?.id}
                className={`flex items-center gap-2 px-5 py-2 rounded-xl text-white text-sm font-semibold hover:opacity-90 disabled:opacity-60 transition-opacity ${notesModal.entry.admin_approval_status === 'rejected' ? 'bg-red-600' : 'bg-blue-600'}`}
              >
                {updating === notesModal.entry?.id ? <RefreshCw className="w-4 h-4 animate-spin" /> : null}
                {notesModal.entry.admin_approval_status === 'rejected' ? 'Confirmer le rejet' : 'Envoyer la demande'}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}

// ─── Registrations Tab ────────────────────────────────────────────────────────

function RegistrationsTab() {
  const supabase = createClient();
  const { addToast } = useToast();
  const [regs, setRegs] = useState<EventRegistration[]>([]);
  const [events, setEvents] = useState<{ id: string; title: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filterEvent, setFilterEvent] = useState('');
  const [filterStatus, setFilterStatus] = useState('');
  const [updating, setUpdating] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const [rResult, eResult] = await Promise.all([
      supabase.from('event_registrations').select('*, event:tkd_events!event_registrations_event_id_fkey(title)').order('submitted_at', { ascending: false }),
      supabase.from('tkd_events').select('id, title').order('title'),
    ]);
    setRegs(rResult.data ?? []);
    setEvents(eResult.data ?? []);
    setLoading(false);
  }, [supabase]);

  useEffect(() => { load(); }, [load]);

  // Realtime: auto-refresh when registrations change
  useRealtimeBrackets({ onRegistrationChange: load, onEntryChange: load });

  const updateStatus = async (id: string, status: string) => {
    setUpdating(id);
    const mappedStatus = status === 'confirmed' ? 'approved' : status === 'cancelled' ? 'rejected' : status;
    const { error } = await supabase.from('event_registrations').update({ registration_status: mappedStatus }).eq('id', id);
    setUpdating(null);
    if (error) { addToast({ type: 'error', message: error.message }); return; }
    addToast({ type: 'success', message: 'Statut mis à jour.' });
    load();
  };

  const filtered = regs.filter(r => {
    const q = search.toLowerCase();
    return (!q || (r.full_name ?? '').toLowerCase().includes(q) || (r.email ?? '').toLowerCase().includes(q))
      && (!filterEvent || r.event_id === filterEvent)
      && (!filterStatus || r.status === filterStatus);
  });

  const stats = {
    total: regs.length,
    confirmed: regs.filter(r => r.status === 'confirmed').length,
    pending: regs.filter(r => r.status === 'pending').length,
    cancelled: regs.filter(r => r.status === 'cancelled').length,
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[hsl(var(--muted-foreground))]" />
          <input className={`${inputCls} pl-9`} placeholder="Rechercher par nom ou email..." value={search} onChange={e => setSearch(e.target.value)} />
        </div>
        <select className={`${selectCls} w-48`} value={filterEvent} onChange={e => setFilterEvent(e.target.value)}>
          <option value="">Tous événements</option>
          {events.map(e => <option key={e.id} value={e.id}>{e.title}</option>)}
        </select>
        <select className={`${selectCls} w-40`} value={filterStatus} onChange={e => setFilterStatus(e.target.value)}>
          <option value="">Tous statuts</option>
          {REG_STATUSES.map(s => <option key={s} value={s}>{s}</option>)}
        </select>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {[
          { label: 'Total', val: stats.total, color: 'text-[hsl(var(--foreground))]', bg: 'bg-[hsl(var(--muted))]' },
          { label: 'Confirmés', val: stats.confirmed, color: 'text-green-700', bg: 'bg-green-50' },
          { label: 'En attente', val: stats.pending, color: 'text-amber-700', bg: 'bg-amber-50' },
          { label: 'Annulés', val: stats.cancelled, color: 'text-red-600', bg: 'bg-red-50' },
        ].map(s => (
          <div key={s.label} className={`${s.bg} rounded-xl p-4`}>
            <p className="text-xs text-[hsl(var(--muted-foreground))] font-medium">{s.label}</p>
            <p className={`text-2xl font-bold mt-1 ${s.color}`}>{s.val}</p>
          </div>
        ))}
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-16"><RefreshCw className="w-6 h-6 animate-spin text-[hsl(var(--primary))]" /></div>
      ) : filtered.length === 0 ? (
        <EmptyState icon={ClipboardList} title="Aucune inscription" sub="Les inscriptions aux événements apparaîtront ici" />
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-[hsl(var(--border))]">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-[hsl(var(--muted))] text-[hsl(var(--muted-foreground))]">
                <th className="text-left px-4 py-3 font-semibold">Participant</th>
                <th className="text-left px-4 py-3 font-semibold hidden md:table-cell">Événement</th>
                <th className="text-left px-4 py-3 font-semibold hidden lg:table-cell">Contact</th>
                <th className="text-left px-4 py-3 font-semibold hidden sm:table-cell">Date</th>
                <th className="text-left px-4 py-3 font-semibold">Statut</th>
                <th className="text-right px-4 py-3 font-semibold">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[hsl(var(--border))]">
              {filtered.map(r => (
                <tr key={r.id} className="bg-white hover:bg-[hsl(var(--muted))/30] transition-colors">
                  <td className="px-4 py-3">
                    <p className="font-semibold text-[hsl(var(--foreground))]">{r.full_name ?? 'Anonyme'}</p>
                    {r.notes && <p className="text-xs text-[hsl(var(--muted-foreground))] line-clamp-1">{r.notes}</p>}
                  </td>
                  <td className="px-4 py-3 hidden md:table-cell text-[hsl(var(--muted-foreground))] text-xs line-clamp-1">
                    {(r.event as { title: string } | undefined)?.title ?? '—'}
                  </td>
                  <td className="px-4 py-3 hidden lg:table-cell text-[hsl(var(--muted-foreground))] text-xs">
                    <div>{r.email ?? '—'}</div>
                    <div>{r.phone ?? ''}</div>
                  </td>
                  <td className="px-4 py-3 hidden sm:table-cell text-[hsl(var(--muted-foreground))] text-xs">
                    {r.registration_date?.slice(0, 10)}
                  </td>
                  <td className="px-4 py-3"><StatusBadge status={r.status} /></td>
                  <td className="px-4 py-3">
                    <div className="flex items-center justify-end">
                      {updating === r.id ? (
                        <RefreshCw className="w-4 h-4 animate-spin text-[hsl(var(--primary))]" />
                      ) : (
                        <select
                          className="text-xs border border-[hsl(var(--border))] rounded-lg px-2 py-1 bg-white cursor-pointer focus:outline-none focus:ring-1 focus:ring-[hsl(var(--primary))]"
                          value={r.status}
                          onChange={e => updateStatus(r.id, e.target.value)}
                        >
                          {REG_STATUSES.map(s => <option key={s} value={s}>{s}</option>)}
                        </select>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

const TABS: { key: ActiveTab; label: string; icon: React.ElementType }[] = [
  { key: 'events', label: 'Événements', icon: Calendar },
  { key: 'competitions', label: 'Compétitions', icon: Trophy },
  { key: 'categories', label: 'Catégories', icon: Tag },
  { key: 'brackets', label: 'Tableaux', icon: GitBranch },
  { key: 'registrations', label: 'Inscriptions', icon: ClipboardList },
  { key: 'review', label: 'Révision inscriptions', icon: UserCheck },
  { key: 'workflow', label: 'Machine à états', icon: Shield },
];

export default function AdminEventPanel() {
  const searchParams = useSearchParams();
  const { isLoading: authLoading } = useStaffGuard();
  const { profile, isSuperAdmin } = useAuth();
  const canManageCompetitionEntries = profile?.isActive === true && (isSuperAdmin || profile.role === 'federation' || profile.role === 'ligue');
  const canWriteBrackets = canWriteBracketData(profile, isSuperAdmin);
const visibleTabs = TABS.filter(
  (tab) => (!['brackets', 'workflow'].includes(tab.key) || canWriteBrackets) &&
    (!['registrations', 'review'].includes(tab.key) || canManageCompetitionEntries),
);
  const { toasts, removeToast } = useToast();
  const [activeTab, setActiveTab] = useState<ActiveTab>(() => {
    const requestedTab = searchParams.get('tab');
    const requestedTabIsVisible = visibleTabs.some((tab) => tab.key === requestedTab);
    return requestedTabIsVisible ? requestedTab as ActiveTab : 'events';
  });
  const [realtimeIndicator, triggerRealtime] = useRealtimeIndicator();
  const [competitions, setCompetitions] = useState<Array<{ id: string; name: string; status: string }>>([]);

  const supabase = createClient();

  useEffect(() => {
    supabase
      .from('competitions')
      .select('id, name, status')
      .order('created_at', { ascending: false })
      .then(({ data }) => setCompetitions(data ?? []));
  }, []);

  // Global realtime indicator for the header
  useRealtimeBrackets({
    onBracketChange: () => triggerRealtime('brackets'),
    onRegistrationChange: () => triggerRealtime('registrations'),
    onCompetitionChange: () => triggerRealtime('competitions'),
    onEntryChange: () => triggerRealtime('entries'),
  });

  if (authLoading) {
    return (
      <div className="min-h-screen bg-[hsl(var(--background))]">
        <TopBar />
        <div className="flex items-center justify-center min-h-[60vh]">
          <RefreshCw className="w-8 h-8 animate-spin text-[hsl(var(--primary))]" />
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[hsl(var(--background))]">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Header */}
        <div className="mb-8">
          <div className="flex items-center gap-3 mb-2">
            <div className="w-10 h-10 rounded-xl bg-[hsl(var(--primary))] flex items-center justify-center">
              <Settings className="w-5 h-5 text-white" />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-[hsl(var(--foreground))]">Panel Admin — Événements</h1>
              <p className="text-sm text-[hsl(var(--muted-foreground))]">Créer, planifier et gérer les événements, compétitions, catégories, tableaux et inscriptions</p>
              {/* Realtime live indicator */}
              <div className="flex items-center gap-2 mt-1.5">
                <span className="flex items-center gap-1.5 text-xs text-emerald-600 font-medium">
                  <span className="relative flex h-2 w-2">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                    <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500" />
                  </span>
                  Temps réel actif
                </span>
                {realtimeIndicator.hasUpdate && (
                  <span className="text-xs text-amber-600 font-medium animate-pulse">
                    · {realtimeIndicator.lastTable === 'brackets' && 'Tableau mis à jour'}
                    {realtimeIndicator.lastTable === 'registrations' && 'Inscription mise à jour'}
                    {realtimeIndicator.lastTable === 'competitions' && 'Compétition mise à jour'}
                    {realtimeIndicator.lastTable === 'entries' && 'Entrée athlète mise à jour'}
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Tabs */}
        <div className="flex gap-1 p-1 bg-[hsl(var(--muted))] rounded-2xl mb-6 overflow-x-auto scrollbar-hide">
          {visibleTabs.map(tab => {
            const Icon = tab.icon;
            const active = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                onClick={() => setActiveTab(tab.key)}
                className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold whitespace-nowrap transition-all ${
                  active
                    ? 'bg-white text-[hsl(var(--primary))] shadow-sm'
                    : 'text-[hsl(var(--muted-foreground))] hover:text-[hsl(var(--foreground))]'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span className="hidden sm:inline">{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Tab Content */}
        <div className="bg-white rounded-2xl border border-[hsl(var(--border))] p-6 shadow-sm">
          {activeTab === 'events' && <EventsTab />}
          {activeTab === 'competitions' && <CompetitionsTab />}
          {activeTab === 'categories' && <CategoriesTab />}
          {activeTab === 'brackets' && canWriteBrackets && <BracketsTab />}
          {activeTab === 'registrations' && <RegistrationsTab />}
          {activeTab === 'review' && <RegistrationReviewTab canManageCompetitionEntries={canManageCompetitionEntries} />}
          {activeTab === 'workflow' && <WorkflowStateMachineTab competitions={competitions} />}
        </div>
      </div>
    </div>
  );
}
