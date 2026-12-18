'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { ToastContainer, useToast } from '@/components/ui/Toast';
import { useAuth } from '@/contexts/AuthContext';
import { createClient } from '@/lib/supabase/client';
import { useBracketWriteGuard } from '@/hooks/useBracketWriteGuard';
import { Swords, Star, Zap, RefreshCw, Loader2, Plus, Trash2, Eye, Send, ChevronDown, ChevronUp, Users, Trophy, Shuffle, CheckCircle2, ArrowRight, Shield, BarChart2, X, Edit2, ArrowLeftRight, RotateCcw, Save, AlertCircle } from 'lucide-react';
import { shuffleForDraw } from '@/lib/randomDraw';

export const dynamic = 'force-dynamic';

// ─── Types ────────────────────────────────────────────────────────────────────

type Discipline = 'kyorugi' | 'poomsae' | 'casse';
type SeedingMethod = 'belt_and_category' | 'belt_rank' | 'category' | 'random';
type SessionStatus = 'draft' | 'preview' | 'published' | 'archived';

interface Competition {
  id: string;
  name: string;
  date_start: string | null;
  city: string | null;
  comp_type: string | null;
}

interface AthleteSeed {
  id?: string;
  athlete_name: string;
  athlete_club: string;
  belt_rank: string;
  belt_rank_order: number;
  weight_category: string;
  age_category: string;
  seed_number: number;
  matchup_slot: number;
  is_bye: boolean;
}

interface BracketSession {
  id?: string;
  competition_id: string;
  discipline: Discipline;
  category_name: string;
  seeding_method: SeedingMethod;
  status: SessionStatus;
  total_athletes: number;
  total_matchups: number;
  generation_notes: string;
  seeds: AthleteSeed[];
  isExpanded: boolean;
  isSaving: boolean;
}

interface AthleteForm {
  athlete_name: string;
  athlete_club: string;
  belt_rank: string;
  weight_category: string;
  age_category: string;
}

// ─── Constants ────────────────────────────────────────────────────────────────

const DISCIPLINES: { value: Discipline; label: string; color: string; bg: string; border: string; icon: React.ReactNode }[] = [
  { value: 'kyorugi', label: 'Kyorugi',  color: 'text-red-700',    bg: 'bg-red-50',    border: 'border-red-200',    icon: <Swords size={14} /> },
  { value: 'poomsae', label: 'Poomsae',  color: 'text-violet-700', bg: 'bg-violet-50', border: 'border-violet-200', icon: <Star size={14} /> },
  { value: 'casse',   label: 'Casse',    color: 'text-orange-700', bg: 'bg-orange-50', border: 'border-orange-200', icon: <Zap size={14} /> },
];

const SEEDING_METHODS: { value: SeedingMethod; label: string; desc: string }[] = [
  { value: 'belt_and_category', label: 'Ceinture + Catégorie', desc: 'Tri par grade puis catégorie' },
  { value: 'belt_rank',         label: 'Grade de Ceinture',    desc: 'Tri uniquement par grade' },
  { value: 'category',          label: 'Catégorie',            desc: 'Tri par catégorie d\'âge/poids' },
  { value: 'random',            label: 'Aléatoire',            desc: 'Tirage au sort' },
];

const BELT_RANKS: { label: string; order: number }[] = [
  { label: 'Ceinture Noire 4e Dan', order: 1 },
  { label: 'Ceinture Noire 3e Dan', order: 2 },
  { label: 'Ceinture Noire 2e Dan', order: 3 },
  { label: 'Ceinture Noire 1er Dan', order: 4 },
  { label: 'Ceinture Brune',        order: 5 },
  { label: 'Ceinture Rouge',        order: 6 },
  { label: 'Ceinture Bleue',        order: 7 },
  { label: 'Ceinture Verte',        order: 8 },
  { label: 'Ceinture Jaune',        order: 9 },
  { label: 'Ceinture Blanche',      order: 10 },
];

const STATUS_CONFIG: Record<SessionStatus, { label: string; color: string; bg: string; border: string; icon: React.ReactNode }> = {
  draft:     { label: 'Brouillon',  color: 'text-slate-600',  bg: 'bg-slate-100',  border: 'border-slate-200',  icon: <Edit2 size={12} /> },
  preview:   { label: 'Prévisualisation', color: 'text-blue-700',  bg: 'bg-blue-50',   border: 'border-blue-200',   icon: <Eye size={12} /> },
  published: { label: 'Publié',     color: 'text-emerald-700', bg: 'bg-emerald-50', border: 'border-emerald-200', icon: <CheckCircle2 size={12} /> },
  archived:  { label: 'Archivé',    color: 'text-slate-400',  bg: 'bg-slate-50',   border: 'border-slate-200',  icon: <Shield size={12} /> },
};

const EMPTY_ATHLETE: AthleteForm = {
  athlete_name: '', athlete_club: '', belt_rank: 'Ceinture Noire 1er Dan',
  weight_category: '', age_category: '',
};

// ─── Auto-seeding logic ───────────────────────────────────────────────────────

function autoSeedAthletes(athletes: AthleteForm[], method: SeedingMethod): AthleteSeed[] {
  const withOrder = athletes.map((a) => ({
    ...a,
    belt_rank_order: BELT_RANKS.find(b => b.label === a.belt_rank)?.order ?? 99,
  }));

  let sorted: typeof withOrder;
  if (method === 'belt_rank') {
    sorted = [...withOrder].sort((a, b) => a.belt_rank_order - b.belt_rank_order);
  } else if (method === 'category') {
    sorted = [...withOrder].sort((a, b) =>
      (a.age_category + a.weight_category).localeCompare(b.age_category + b.weight_category)
    );
  } else if (method === 'random') {
    sorted = shuffleForDraw(withOrder);
  } else {
    sorted = [...withOrder].sort((a, b) => {
      if (a.belt_rank_order !== b.belt_rank_order) return a.belt_rank_order - b.belt_rank_order;
      return (a.age_category + a.weight_category).localeCompare(b.age_category + b.weight_category);
    });
  }

  const n = sorted.length;
  return sorted.map((a, i) => {
    const slot = i < Math.ceil(n / 2) ? i + 1 : n - i;
    return {
      athlete_name: a.athlete_name,
      athlete_club: a.athlete_club,
      belt_rank: a.belt_rank,
      belt_rank_order: a.belt_rank_order,
      weight_category: a.weight_category,
      age_category: a.age_category,
      seed_number: i + 1,
      matchup_slot: slot,
      is_bye: false,
    };
  });
}

function groupMatchups(seeds: AthleteSeed[]): { slot: number; a: AthleteSeed; b: AthleteSeed | null }[] {
  const slots: Record<number, AthleteSeed[]> = {};
  seeds.forEach(s => {
    if (!slots[s.matchup_slot]) slots[s.matchup_slot] = [];
    slots[s.matchup_slot].push(s);
  });
  return Object.entries(slots).map(([slot, pair]) => ({
    slot: Number(slot),
    a: pair[0],
    b: pair[1] ?? null,
  })).sort((a, b) => a.slot - b.slot);
}

// ─── Sub-components ───────────────────────────────────────────────────────────

function DisciplinePill({ discipline }: { discipline: Discipline }) {
  const cfg = DISCIPLINES.find(d => d.value === discipline)!;
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold ${cfg.bg} ${cfg.color} border ${cfg.border}`}>
      {cfg.icon}{cfg.label}
    </span>
  );
}

function StatusBadge({ status }: { status: SessionStatus }) {
  const cfg = STATUS_CONFIG[status];
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold ${cfg.bg} ${cfg.color} border ${cfg.border}`}>
      {cfg.icon}{cfg.label}
    </span>
  );
}

function BeltBadge({ rank }: { rank: string }) {
  const isBlack = rank.includes('Noire');
  const isBrown = rank.includes('Brune');
  const isRed   = rank.includes('Rouge');
  const isBlue  = rank.includes('Bleue');
  const isGreen = rank.includes('Verte');
  const isYellow= rank.includes('Jaune');
  const cls = isBlack ? 'bg-slate-900 text-white': isBrown ? 'bg-amber-800 text-white' : isRed ?'bg-red-600 text-white': isBlue ? 'bg-blue-600 text-white' : isGreen ?'bg-green-600 text-white': isYellow ? 'bg-yellow-400 text-slate-900' : 'bg-slate-100 text-slate-700';
  return (
    <span className={`inline-block px-2 py-0.5 rounded text-xs font-bold ${cls}`}>{rank}</span>
  );
}

// ─── Manual Pairing Adjustment Panel ─────────────────────────────────────────

interface ManualAdjustPanelProps {
  session: BracketSession;
  onSave: (sessionId: string, updatedSeeds: AthleteSeed[]) => Promise<void>;
  onClose: () => void;
  onReset: (sessionId: string) => Promise<void>;
}

function ManualAdjustPanel({ session, onSave, onClose, onReset }: ManualAdjustPanelProps) {
  const [localSeeds, setLocalSeeds] = useState<AthleteSeed[]>(() =>
    session.seeds.map(s => ({ ...s }))
  );
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [hasChanges, setHasChanges] = useState(false);

  const matchups = groupMatchups(localSeeds);
  const discCfg = DISCIPLINES.find(d => d.value === session.discipline)!;

  function handleAthleteClick(seedIdx: number) {
    if (selectedIdx === null) {
      setSelectedIdx(seedIdx);
    } else if (selectedIdx === seedIdx) {
      setSelectedIdx(null);
    } else {
      // Swap the two athletes' matchup_slot and seed_number
      const updated = localSeeds.map(s => ({ ...s }));
      const a = updated[selectedIdx];
      const b = updated[seedIdx];
      // Swap matchup_slot
      const tmpSlot = a.matchup_slot;
      a.matchup_slot = b.matchup_slot;
      b.matchup_slot = tmpSlot;
      // Swap seed_number
      const tmpSeed = a.seed_number;
      a.seed_number = b.seed_number;
      b.seed_number = tmpSeed;
      setLocalSeeds(updated);
      setSelectedIdx(null);
      setHasChanges(true);
    }
  }

  async function handleSave() {
    if (!session.id) return;
    setSaving(true);
    await onSave(session.id, localSeeds);
    setSaving(false);
    setHasChanges(false);
  }

  async function handleReset() {
    if (!session.id) return;
    setResetting(true);
    await onReset(session.id);
    setResetting(false);
    onClose();
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden border border-slate-200">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 bg-gradient-to-r from-indigo-50 to-white shrink-0">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-indigo-600 flex items-center justify-center">
              <ArrowLeftRight size={15} className="text-white" />
            </div>
            <div>
              <h2 className="font-bold text-slate-800 text-sm">Ajustement Manuel des Appariements</h2>
              <p className="text-xs text-slate-500">{session.category_name} — <DisciplinePill discipline={session.discipline} /></p>
            </div>
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600 p-1 rounded-lg hover:bg-slate-100">
            <X size={16} />
          </button>
        </div>

        {/* Instructions */}
        <div className="px-5 py-3 bg-amber-50 border-b border-amber-100 shrink-0">
          <div className="flex items-start gap-2 text-xs text-amber-800">
            <AlertCircle size={14} className="mt-0.5 shrink-0" />
            <span>
              <strong>Comment ajuster :</strong> Cliquez sur un athlète pour le sélectionner (surligné en indigo), puis cliquez sur un autre athlète pour les échanger de matchup. Répétez autant de fois que nécessaire, puis sauvegardez.
            </span>
          </div>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto px-5 py-4">
          {/* Matchup grid */}
          <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-3">
            Appariements — cliquez pour sélectionner et échanger
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-6">
            {matchups.map(m => (
              <div key={m.slot} className={`rounded-xl border p-3 ${discCfg.bg} ${discCfg.border}`}>
                <div className="text-xs font-bold text-slate-500 mb-2 flex items-center gap-1">
                  <Trophy size={11} /> Matchup {m.slot}
                </div>
                <div className="space-y-2">
                  {/* Athlete A */}
                  {(() => {
                    const globalIdx = localSeeds.findIndex(s => s === m.a);
                    const isSelected = selectedIdx === globalIdx;
                    return (
                      <button
                        onClick={() => handleAthleteClick(globalIdx)}
                        className={`w-full flex items-center gap-2 rounded-lg px-3 py-2 border text-left transition-all ${
                          isSelected
                            ? 'bg-indigo-100 border-indigo-400 ring-2 ring-indigo-400 shadow-md'
                            : 'bg-white border-white shadow-sm hover:border-indigo-200 hover:bg-indigo-50'
                        }`}
                      >
                        <span className={`w-5 h-5 rounded-full text-xs font-bold flex items-center justify-center shrink-0 ${isSelected ? 'bg-indigo-600 text-white' : 'bg-indigo-100 text-indigo-700'}`}>
                          {m.a.seed_number}
                        </span>
                        <div className="flex-1 min-w-0">
                          <div className="text-xs font-semibold text-slate-800 truncate">{m.a.athlete_name}</div>
                          <div className="text-xs text-slate-400 truncate">{m.a.athlete_club}</div>
                        </div>
                        <BeltBadge rank={m.a.belt_rank} />
                        {isSelected && <ArrowLeftRight size={12} className="text-indigo-600 shrink-0" />}
                      </button>
                    );
                  })()}

                  <div className="flex items-center gap-2">
                    <div className="flex-1 h-px bg-slate-200" />
                    <span className="text-xs font-bold text-slate-400">VS</span>
                    <div className="flex-1 h-px bg-slate-200" />
                  </div>

                  {/* Athlete B or BYE */}
                  {m.b ? (() => {
                    const globalIdx = localSeeds.findIndex(s => s === m.b);
                    const isSelected = selectedIdx === globalIdx;
                    return (
                      <button
                        onClick={() => handleAthleteClick(globalIdx)}
                        className={`w-full flex items-center gap-2 rounded-lg px-3 py-2 border text-left transition-all ${
                          isSelected
                            ? 'bg-indigo-100 border-indigo-400 ring-2 ring-indigo-400 shadow-md'
                            : 'bg-white border-white shadow-sm hover:border-indigo-200 hover:bg-indigo-50'
                        }`}
                      >
                        <span className={`w-5 h-5 rounded-full text-xs font-bold flex items-center justify-center shrink-0 ${isSelected ? 'bg-indigo-600 text-white' : 'bg-indigo-100 text-indigo-700'}`}>
                          {m.b.seed_number}
                        </span>
                        <div className="flex-1 min-w-0">
                          <div className="text-xs font-semibold text-slate-800 truncate">{m.b.athlete_name}</div>
                          <div className="text-xs text-slate-400 truncate">{m.b.athlete_club}</div>
                        </div>
                        <BeltBadge rank={m.b.belt_rank} />
                        {isSelected && <ArrowLeftRight size={12} className="text-indigo-600 shrink-0" />}
                      </button>
                    );
                  })() : (
                    <div className="flex items-center gap-2 bg-slate-50 rounded-lg px-3 py-2 border border-dashed border-slate-200">
                      <span className="w-5 h-5 rounded-full bg-slate-200 text-slate-400 text-xs font-bold flex items-center justify-center shrink-0">—</span>
                      <span className="text-xs text-slate-400 italic">BYE — Qualification directe</span>
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>

          {/* Seed table */}
          <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-2">
            Tableau de Seeding (après ajustements)
          </h3>
          <div className="border border-slate-200 rounded-xl overflow-hidden">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 border-b border-slate-200">
                <tr>
                  <th className="text-left px-3 py-2 text-slate-500 font-semibold">Seed</th>
                  <th className="text-left px-3 py-2 text-slate-500 font-semibold">Athlète</th>
                  <th className="text-left px-3 py-2 text-slate-500 font-semibold">Club</th>
                  <th className="text-left px-3 py-2 text-slate-500 font-semibold">Grade</th>
                  <th className="text-left px-3 py-2 text-slate-500 font-semibold">Matchup</th>
                </tr>
              </thead>
              <tbody>
                {[...localSeeds].sort((a, b) => a.seed_number - b.seed_number).map((s, i) => (
                  <tr key={i} className="border-b border-slate-100 last:border-0 hover:bg-slate-50">
                    <td className="px-3 py-2">
                      <span className="w-6 h-6 rounded-full bg-indigo-100 text-indigo-700 text-xs font-bold flex items-center justify-center">
                        {s.seed_number}
                      </span>
                    </td>
                    <td className="px-3 py-2 font-medium text-slate-800">{s.athlete_name}</td>
                    <td className="px-3 py-2 text-slate-500">{s.athlete_club}</td>
                    <td className="px-3 py-2"><BeltBadge rank={s.belt_rank} /></td>
                    <td className="px-3 py-2">
                      <span className="flex items-center gap-1 text-slate-500">
                        <ArrowRight size={10} /> Matchup {s.matchup_slot}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Footer actions */}
        <div className="px-5 py-4 border-t border-slate-100 bg-slate-50 flex items-center justify-between gap-3 shrink-0">
          <button
            onClick={handleReset}
            disabled={resetting}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl border border-red-200 bg-red-50 text-red-700 text-xs font-semibold hover:bg-red-100 disabled:opacity-60 transition-all"
          >
            {resetting ? <Loader2 size={12} className="animate-spin" /> : <RotateCcw size={12} />}
            Réinitialiser (Auto-Seeding)
          </button>
          <div className="flex items-center gap-2">
            <button
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 text-sm hover:bg-slate-100 transition-all"
            >
              Fermer
            </button>
            <button
              onClick={handleSave}
              disabled={saving || !hasChanges}
              className="flex items-center gap-2 px-5 py-2 rounded-xl bg-indigo-600 text-white text-sm font-semibold hover:bg-indigo-700 disabled:opacity-60 transition-all shadow-sm"
            >
              {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
              Sauvegarder les Ajustements
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Main Component ───────────────────────────────────────────────────────────

export default function StaffBracketGeneratorPage() {
  const { user } = useAuth();
  const { isAuthorized, isLoading: guardLoading } = useBracketWriteGuard();
  const { toasts, addToast, removeToast } = useToast();
  const supabase = createClient();

  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [selectedCompId, setSelectedCompId] = useState('');
  const [selectedComp, setSelectedComp] = useState<Competition | null>(null);
  const [disciplineFilter, setDisciplineFilter] = useState<Discipline | 'all'>('all');
  const [loadingComps, setLoadingComps] = useState(true);
  const [loadingSessions, setLoadingSessions] = useState(false);

  const [sessions, setSessions] = useState<BracketSession[]>([]);

  // Manual adjust panel
  const [adjustingSession, setAdjustingSession] = useState<BracketSession | null>(null);

  // New session form
  const [showNewForm, setShowNewForm] = useState(false);
  const [newDiscipline, setNewDiscipline] = useState<Discipline>('kyorugi');
  const [newCategory, setNewCategory] = useState('');
  const [newSeedingMethod, setNewSeedingMethod] = useState<SeedingMethod>('belt_and_category');
  const [newNotes, setNewNotes] = useState('');
  const [newAthletes, setNewAthletes] = useState<AthleteForm[]>([{ ...EMPTY_ATHLETE }]);
  const [creatingSession, setCreatingSession] = useState(false);

  // ─── Load competitions ─────────────────────────────────────────────────────

  useEffect(() => {
    async function loadComps() {
      setLoadingComps(true);
      const { data, error } = await supabase
        .from('competitions')
        .select('id, name, date_start, city, comp_type')
        .order('date_start', { ascending: false })
        .limit(30);
      if (!error && data) setCompetitions(data);
      setLoadingComps(false);
    }
    loadComps();
  }, []);

  // ─── Load sessions ─────────────────────────────────────────────────────────

  const loadSessions = useCallback(async (compId: string) => {
    if (!compId) return;
    setLoadingSessions(true);
    const { data: sessData, error: sessErr } = await supabase
      .from('bracket_generation_sessions')
      .select('*')
      .eq('competition_id', compId)
      .order('created_at', { ascending: false });

    if (sessErr) {
      addToast('Erreur chargement sessions', 'error');
      setLoadingSessions(false);
      return;
    }

    const sessionsWithSeeds: BracketSession[] = [];
    for (const s of (sessData ?? [])) {
      const { data: seedData } = await supabase
        .from('bracket_athlete_seeds')
        .select('*')
        .eq('session_id', s.id)
        .order('seed_number', { ascending: true });

      sessionsWithSeeds.push({
        id: s.id,
        competition_id: s.competition_id,
        discipline: s.discipline,
        category_name: s.category_name,
        seeding_method: s.seeding_method,
        status: s.status,
        total_athletes: s.total_athletes,
        total_matchups: s.total_matchups,
        generation_notes: s.generation_notes ?? '',
        seeds: (seedData ?? []).map((sd: any) => ({
          id: sd.id,
          athlete_name: sd.athlete_name,
          athlete_club: sd.athlete_club,
          belt_rank: sd.belt_rank,
          belt_rank_order: sd.belt_rank_order,
          weight_category: sd.weight_category ?? '',
          age_category: sd.age_category ?? '',
          seed_number: sd.seed_number,
          matchup_slot: sd.matchup_slot,
          is_bye: sd.is_bye,
        })),
        isExpanded: false,
        isSaving: false,
      });
    }
    setSessions(sessionsWithSeeds);
    setLoadingSessions(false);
  }, [supabase]);

  useEffect(() => {
    if (selectedCompId) {
      setSelectedComp(competitions.find(c => c.id === selectedCompId) ?? null);
      loadSessions(selectedCompId);
    }
  }, [selectedCompId, competitions, loadSessions]);

  // ─── Create session ────────────────────────────────────────────────────────

  async function handleCreateSession() {
    if (!selectedCompId || !newCategory.trim()) {
      addToast('Sélectionnez une compétition et saisissez une catégorie', 'error');
      return;
    }
    const validAthletes = newAthletes.filter(a => a.athlete_name.trim());
    if (validAthletes.length < 2) {
      addToast('Ajoutez au moins 2 athlètes', 'error');
      return;
    }
    setCreatingSession(true);
    const seeds = autoSeedAthletes(validAthletes, newSeedingMethod);
    const totalMatchups = Math.ceil(seeds.length / 2);

    const { data: sess, error: sessErr } = await supabase
      .from('bracket_generation_sessions')
      .insert({
        competition_id: selectedCompId,
        discipline: newDiscipline,
        category_name: newCategory.trim(),
        seeding_method: newSeedingMethod,
        status: 'draft',
        total_athletes: seeds.length,
        total_matchups: totalMatchups,
        generation_notes: newNotes.trim() || null,
        generated_by: user?.id ?? null,
      })
      .select()
      .single();

    if (sessErr || !sess) {
      addToast('Erreur création session: ' + (sessErr?.message ?? ''), 'error');
      setCreatingSession(false);
      return;
    }

    const seedRows = seeds.map(s => ({
      session_id: sess.id,
      competition_id: selectedCompId,
      discipline: newDiscipline,
      category_name: newCategory.trim(),
      athlete_name: s.athlete_name,
      athlete_club: s.athlete_club,
      belt_rank: s.belt_rank,
      belt_rank_order: s.belt_rank_order,
      weight_category: s.weight_category || null,
      age_category: s.age_category || null,
      seed_number: s.seed_number,
      matchup_slot: s.matchup_slot,
      is_bye: s.is_bye,
    }));

    const { error: seedErr } = await supabase.from('bracket_athlete_seeds').insert(seedRows);
    if (seedErr) {
      addToast('Erreur insertion seeds: ' + seedErr.message, 'error');
      setCreatingSession(false);
      return;
    }

    addToast('Bracket généré avec succès', 'success');
    setShowNewForm(false);
    setNewCategory('');
    setNewNotes('');
    setNewAthletes([{ ...EMPTY_ATHLETE }]);
    setCreatingSession(false);
    loadSessions(selectedCompId);
  }

  // ─── Manual adjust: save ──────────────────────────────────────────────────

  async function handleSaveAdjustments(sessionId: string, updatedSeeds: AthleteSeed[]) {
    // Update each seed row in DB
    const updates = updatedSeeds.map(s =>
      supabase
        .from('bracket_athlete_seeds')
        .update({ seed_number: s.seed_number, matchup_slot: s.matchup_slot })
        .eq('id', s.id!)
    );
    const results = await Promise.all(updates);
    const hasError = results.some(r => r.error);
    if (hasError) {
      addToast('Erreur lors de la sauvegarde des ajustements', 'error');
      return;
    }
    addToast('Appariements ajustés et sauvegardés', 'success');
    // Update local state
    setSessions(prev => prev.map(s =>
      s.id === sessionId ? { ...s, seeds: updatedSeeds } : s
    ));
    // Also update the adjusting session so panel reflects saved state
    setAdjustingSession(prev => prev?.id === sessionId ? { ...prev, seeds: updatedSeeds } : prev);
  }

  // ─── Manual adjust: reset to auto-seeding ─────────────────────────────────

  async function handleResetToAutoSeed(sessionId: string) {
    const session = sessions.find(s => s.id === sessionId);
    if (!session) return;

    // Re-derive athletes from current seeds
    const athletes: AthleteForm[] = session.seeds.map(s => ({
      athlete_name: s.athlete_name,
      athlete_club: s.athlete_club,
      belt_rank: s.belt_rank,
      weight_category: s.weight_category,
      age_category: s.age_category,
    }));

    const reseeded = autoSeedAthletes(athletes, session.seeding_method);

    // Match by athlete_name to preserve IDs
    const updates = session.seeds.map((orig, i) => {
      const newSeed = reseeded.find(r => r.athlete_name === orig.athlete_name);
      if (!newSeed || !orig.id) return null;
      return supabase
        .from('bracket_athlete_seeds')
        .update({ seed_number: newSeed.seed_number, matchup_slot: newSeed.matchup_slot })
        .eq('id', orig.id);
    }).filter(Boolean);

    const results = await Promise.all(updates as any[]);
    const hasError = results.some((r: any) => r.error);
    if (hasError) {
      addToast('Erreur lors de la réinitialisation', 'error');
      return;
    }
    addToast('Appariements réinitialisés selon l\'auto-seeding', 'success');
    loadSessions(selectedCompId);
  }

  // ─── Preview session ───────────────────────────────────────────────────────

  async function handlePreview(sessionId: string) {
    setSessions(prev => prev.map(s => s.id === sessionId ? { ...s, isSaving: true } : s));
    const { error } = await supabase
      .from('bracket_generation_sessions')
      .update({ status: 'preview' })
      .eq('id', sessionId);
    if (error) {
      addToast('Erreur mise en prévisualisation: ' + error.message, 'error');
    } else {
      addToast('Bracket en mode prévisualisation', 'success');
      setSessions(prev => prev.map(s => s.id === sessionId ? { ...s, status: 'preview', isSaving: false } : s));
    }
    setSessions(prev => prev.map(s => s.id === sessionId ? { ...s, isSaving: false } : s));
  }

  // ─── Publish session ───────────────────────────────────────────────────────

  async function handlePublish(sessionId: string) {
    setSessions(prev => prev.map(s => s.id === sessionId ? { ...s, isSaving: true } : s));
    const { error } = await supabase
      .from('bracket_generation_sessions')
      .update({ status: 'published', published_by: user?.id ?? null, published_at: new Date().toISOString() })
      .eq('id', sessionId);
    if (error) {
      addToast('Erreur publication: ' + error.message, 'error');
    } else {
      addToast('Bracket publié aux athlètes et coaches', 'success');
      setSessions(prev => prev.map(s => s.id === sessionId ? { ...s, status: 'published', isSaving: false } : s));
    }
    setSessions(prev => prev.map(s => s.id === sessionId ? { ...s, isSaving: false } : s));
  }

  // ─── Delete session ────────────────────────────────────────────────────────

  async function handleDelete(sessionId: string) {
    const { error } = await supabase.from('bracket_generation_sessions').delete().eq('id', sessionId);
    if (error) {
      addToast('Erreur suppression: ' + error.message, 'error');
    } else {
      addToast('Session supprimée', 'success');
      setSessions(prev => prev.filter(s => s.id !== sessionId));
    }
  }

  // ─── Athlete form helpers ──────────────────────────────────────────────────

  function addAthleteRow() {
    setNewAthletes(prev => [...prev, { ...EMPTY_ATHLETE }]);
  }

  function removeAthleteRow(idx: number) {
    setNewAthletes(prev => prev.filter((_, i) => i !== idx));
  }

  function updateAthleteRow(idx: number, field: keyof AthleteForm, value: string) {
    setNewAthletes(prev => prev.map((a, i) => i === idx ? { ...a, [field]: value } : a));
  }

  // ─── Filtered sessions ─────────────────────────────────────────────────────

  const filteredSessions = sessions.filter(s =>
    disciplineFilter === 'all' || s.discipline === disciplineFilter
  );

  // ─── KPIs ──────────────────────────────────────────────────────────────────

  const kpiTotal      = sessions.length;
  const kpiAthletes   = sessions.reduce((acc, s) => acc + s.total_athletes, 0);
  const kpiPublished  = sessions.filter(s => s.status === 'published').length;
  const kpiMatchups   = sessions.reduce((acc, s) => acc + s.total_matchups, 0);

  // ─── Guard ─────────────────────────────────────────────────────────────────

  if (guardLoading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <Loader2 className="animate-spin text-slate-400" size={32} />
      </div>
    );
  }

  // ─── Render ────────────────────────────────────────────────────────────────

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      {/* Manual Adjust Panel Modal */}
      {adjustingSession && (
        <ManualAdjustPanel
          session={adjustingSession}
          onSave={handleSaveAdjustments}
          onClose={() => setAdjustingSession(null)}
          onReset={handleResetToAutoSeed}
        />
      )}

      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8">

        {/* ── Header ── */}
        <div className="mb-6">
          <div className="flex items-center gap-3 mb-1">
            <div className="w-9 h-9 rounded-xl bg-indigo-600 flex items-center justify-center">
              <Shuffle size={18} className="text-white" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-slate-900 leading-tight">
                Générateur de Brackets & Appariements
              </h1>
              <p className="text-sm text-slate-500">
                Auto-seeding par grade de ceinture et catégorie — Ajustement manuel — Prévisualisation avant publication
              </p>
            </div>
          </div>
        </div>

        {/* ── Competition selector ── */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 mb-6 shadow-sm">
          <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-2">
            Compétition
          </label>
          {loadingComps ? (
            <div className="flex items-center gap-2 text-slate-400 text-sm">
              <Loader2 size={14} className="animate-spin" /> Chargement…
            </div>
          ) : (
            <select
              className="w-full sm:w-96 border border-slate-200 rounded-lg px-3 py-2 text-sm text-slate-800 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-400"
              value={selectedCompId}
              onChange={e => setSelectedCompId(e.target.value)}
            >
              <option value="">— Sélectionner une compétition —</option>
              {competitions.map(c => (
                <option key={c.id} value={c.id}>
                  {c.name}{c.date_start ? ` — ${c.date_start.slice(0, 10)}` : ''}{c.city ? ` (${c.city})` : ''}
                </option>
              ))}
            </select>
          )}
        </div>

        {selectedCompId && (
          <>
            {/* ── KPIs ── */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-6">
              {[
                { label: 'Sessions', value: kpiTotal,     icon: <BarChart2 size={16} className="text-indigo-500" />, bg: 'bg-indigo-50' },
                { label: 'Athlètes',  value: kpiAthletes,  icon: <Users size={16} className="text-blue-500" />,    bg: 'bg-blue-50' },
                { label: 'Matchups',  value: kpiMatchups,  icon: <Swords size={16} className="text-red-500" />,    bg: 'bg-red-50' },
                { label: 'Publiés',   value: kpiPublished, icon: <CheckCircle2 size={16} className="text-emerald-500" />, bg: 'bg-emerald-50' },
              ].map(k => (
                <div key={k.label} className={`${k.bg} rounded-xl p-4 flex items-center gap-3 border border-white shadow-sm`}>
                  <div className="w-8 h-8 rounded-lg bg-white flex items-center justify-center shadow-sm">{k.icon}</div>
                  <div>
                    <div className="text-xl font-bold text-slate-800">{k.value}</div>
                    <div className="text-xs text-slate-500">{k.label}</div>
                  </div>
                </div>
              ))}
            </div>

            {/* ── Toolbar ── */}
            <div className="flex flex-wrap items-center gap-3 mb-5">
              <div className="flex items-center gap-1 bg-white border border-slate-200 rounded-xl p-1 shadow-sm">
                <button
                  onClick={() => setDisciplineFilter('all')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${disciplineFilter === 'all' ? 'bg-indigo-600 text-white shadow' : 'text-slate-500 hover:bg-slate-50'}`}
                >
                  Toutes
                </button>
                {DISCIPLINES.map(d => (
                  <button
                    key={d.value}
                    onClick={() => setDisciplineFilter(d.value)}
                    className={`flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${disciplineFilter === d.value ? `${d.bg} ${d.color} shadow` : 'text-slate-500 hover:bg-slate-50'}`}
                  >
                    {d.icon}{d.label}
                  </button>
                ))}
              </div>

              <div className="flex-1" />

              <button
                onClick={() => loadSessions(selectedCompId)}
                className="flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white text-slate-600 text-sm hover:bg-slate-50 transition-all shadow-sm"
              >
                <RefreshCw size={14} /> Actualiser
              </button>

              <button
                onClick={() => setShowNewForm(true)}
                className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 text-white text-sm font-semibold hover:bg-indigo-700 transition-all shadow-sm"
              >
                <Plus size={14} /> Nouveau Bracket
              </button>
            </div>

            {/* ── New session form ── */}
            {showNewForm && (
              <div className="bg-white rounded-2xl border border-indigo-200 shadow-md mb-6 overflow-hidden">
                <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 bg-indigo-50">
                  <div className="flex items-center gap-2">
                    <Shuffle size={16} className="text-indigo-600" />
                    <span className="font-semibold text-slate-800 text-sm">Créer un nouveau bracket</span>
                  </div>
                  <button onClick={() => setShowNewForm(false)} className="text-slate-400 hover:text-slate-600">
                    <X size={16} />
                  </button>
                </div>

                <div className="p-5 space-y-5">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-slate-500 mb-1">Discipline *</label>
                      <div className="flex gap-2 flex-wrap">
                        {DISCIPLINES.map(d => (
                          <button
                            key={d.value}
                            onClick={() => setNewDiscipline(d.value)}
                            className={`flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-all ${newDiscipline === d.value ? `${d.bg} ${d.color} ${d.border} shadow` : 'bg-white text-slate-500 border-slate-200 hover:bg-slate-50'}`}
                          >
                            {d.icon}{d.label}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-500 mb-1">Catégorie *</label>
                      <input
                        type="text"
                        placeholder="ex: Seniors -68kg Hommes"
                        value={newCategory}
                        onChange={e => setNewCategory(e.target.value)}
                        className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-500 mb-1">Méthode de seeding</label>
                      <select
                        value={newSeedingMethod}
                        onChange={e => setNewSeedingMethod(e.target.value as SeedingMethod)}
                        className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400"
                      >
                        {SEEDING_METHODS.map(m => (
                          <option key={m.value} value={m.value}>{m.label} — {m.desc}</option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <label className="text-xs font-semibold text-slate-500 uppercase tracking-wide">
                        Athlètes ({newAthletes.filter(a => a.athlete_name.trim()).length} valides)
                      </label>
                      <button
                        onClick={addAthleteRow}
                        className="flex items-center gap-1 text-xs text-indigo-600 font-semibold hover:text-indigo-800"
                      >
                        <Plus size={12} /> Ajouter athlète
                      </button>
                    </div>
                    <div className="border border-slate-200 rounded-xl overflow-hidden">
                      <table className="w-full text-xs">
                        <thead className="bg-slate-50 border-b border-slate-200">
                          <tr>
                            <th className="text-left px-3 py-2 text-slate-500 font-semibold">#</th>
                            <th className="text-left px-3 py-2 text-slate-500 font-semibold">Nom Athlète *</th>
                            <th className="text-left px-3 py-2 text-slate-500 font-semibold">Club</th>
                            <th className="text-left px-3 py-2 text-slate-500 font-semibold">Grade Ceinture *</th>
                            <th className="text-left px-3 py-2 text-slate-500 font-semibold">Catégorie Poids</th>
                            <th className="text-left px-3 py-2 text-slate-500 font-semibold">Catégorie Âge</th>
                            <th className="px-3 py-2"></th>
                          </tr>
                        </thead>
                        <tbody>
                          {newAthletes.map((a, i) => (
                            <tr key={i} className="border-b border-slate-100 last:border-0 hover:bg-slate-50">
                              <td className="px-3 py-2 text-slate-400 font-mono">{i + 1}</td>
                              <td className="px-3 py-2">
                                <input
                                  type="text"
                                  placeholder="Prénom Nom"
                                  value={a.athlete_name}
                                  onChange={e => updateAthleteRow(i, 'athlete_name', e.target.value)}
                                  className="w-full border border-slate-200 rounded px-2 py-1 text-xs focus:outline-none focus:ring-1 focus:ring-indigo-400"
                                />
                              </td>
                              <td className="px-3 py-2">
                                <input
                                  type="text"
                                  placeholder="Club"
                                  value={a.athlete_club}
                                  onChange={e => updateAthleteRow(i, 'athlete_club', e.target.value)}
                                  className="w-full border border-slate-200 rounded px-2 py-1 text-xs focus:outline-none focus:ring-1 focus:ring-indigo-400"
                                />
                              </td>
                              <td className="px-3 py-2">
                                <select
                                  value={a.belt_rank}
                                  onChange={e => updateAthleteRow(i, 'belt_rank', e.target.value)}
                                  className="w-full border border-slate-200 rounded px-2 py-1 text-xs focus:outline-none focus:ring-1 focus:ring-indigo-400"
                                >
                                  {BELT_RANKS.map(b => (
                                    <option key={b.label} value={b.label}>{b.label}</option>
                                  ))}
                                </select>
                              </td>
                              <td className="px-3 py-2">
                                <input
                                  type="text"
                                  placeholder="-68kg"
                                  value={a.weight_category}
                                  onChange={e => updateAthleteRow(i, 'weight_category', e.target.value)}
                                  className="w-24 border border-slate-200 rounded px-2 py-1 text-xs focus:outline-none focus:ring-1 focus:ring-indigo-400"
                                />
                              </td>
                              <td className="px-3 py-2">
                                <input
                                  type="text"
                                  placeholder="Seniors"
                                  value={a.age_category}
                                  onChange={e => updateAthleteRow(i, 'age_category', e.target.value)}
                                  className="w-24 border border-slate-200 rounded px-2 py-1 text-xs focus:outline-none focus:ring-1 focus:ring-indigo-400"
                                />
                              </td>
                              <td className="px-3 py-2">
                                <button
                                  onClick={() => removeAthleteRow(i)}
                                  disabled={newAthletes.length <= 1}
                                  className="text-slate-300 hover:text-red-500 disabled:opacity-30 transition-colors"
                                >
                                  <Trash2 size={13} />
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-500 mb-1">Notes (optionnel)</label>
                    <textarea
                      rows={2}
                      placeholder="Remarques sur ce bracket…"
                      value={newNotes}
                      onChange={e => setNewNotes(e.target.value)}
                      className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400 resize-none"
                    />
                  </div>

                  <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-100">
                    <button
                      onClick={() => setShowNewForm(false)}
                      className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 text-sm hover:bg-slate-50"
                    >
                      Annuler
                    </button>
                    <button
                      onClick={handleCreateSession}
                      disabled={creatingSession}
                      className="flex items-center gap-2 px-5 py-2 rounded-xl bg-indigo-600 text-white text-sm font-semibold hover:bg-indigo-700 disabled:opacity-60 transition-all"
                    >
                      {creatingSession ? <Loader2 size={14} className="animate-spin" /> : <Shuffle size={14} />}
                      Générer le Bracket
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* ── Sessions list ── */}
            {loadingSessions ? (
              <div className="flex items-center justify-center py-16 text-slate-400">
                <Loader2 size={24} className="animate-spin mr-2" /> Chargement des brackets…
              </div>
            ) : filteredSessions.length === 0 ? (
              <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center shadow-sm">
                <Shuffle size={36} className="text-slate-300 mx-auto mb-3" />
                <p className="text-slate-500 font-medium">Aucun bracket généré</p>
                <p className="text-slate-400 text-sm mt-1">Cliquez sur « Nouveau Bracket » pour commencer</p>
              </div>
            ) : (
              <div className="space-y-4">
                {filteredSessions.map(session => {
                  const matchups = groupMatchups(session.seeds);
                  const discCfg = DISCIPLINES.find(d => d.value === session.discipline)!;
                  const canAdjust = session.status === 'draft' || session.status === 'preview';
                  return (
                    <div key={session.id} className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                      {/* Session header */}
                      <div className="flex items-center gap-3 px-5 py-4 border-b border-slate-100">
                        <div className={`w-8 h-8 rounded-lg ${discCfg.bg} flex items-center justify-center ${discCfg.color}`}>
                          {discCfg.icon}
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-semibold text-slate-800 text-sm">{session.category_name}</span>
                            <DisciplinePill discipline={session.discipline} />
                            <StatusBadge status={session.status} />
                          </div>
                          <div className="flex items-center gap-3 mt-0.5 text-xs text-slate-400">
                            <span className="flex items-center gap-1"><Users size={11} />{session.total_athletes} athlètes</span>
                            <span className="flex items-center gap-1"><Swords size={11} />{session.total_matchups} matchups</span>
                            <span>{SEEDING_METHODS.find(m => m.value === session.seeding_method)?.label}</span>
                          </div>
                        </div>

                        {/* Actions */}
                        <div className="flex items-center gap-2 shrink-0 flex-wrap justify-end">
                          {/* Manual adjust button — available for draft and preview */}
                          {canAdjust && session.seeds.length > 0 && (
                            <button
                              onClick={() => setAdjustingSession(session)}
                              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-indigo-200 bg-indigo-50 text-indigo-700 text-xs font-semibold hover:bg-indigo-100 transition-all"
                            >
                              <ArrowLeftRight size={12} />
                              Ajuster Appariements
                            </button>
                          )}
                          {session.status === 'draft' && (
                            <button
                              onClick={() => session.id && handlePreview(session.id)}
                              disabled={session.isSaving}
                              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-blue-200 bg-blue-50 text-blue-700 text-xs font-semibold hover:bg-blue-100 disabled:opacity-60 transition-all"
                            >
                              {session.isSaving ? <Loader2 size={12} className="animate-spin" /> : <Eye size={12} />}
                              Prévisualiser
                            </button>
                          )}
                          {session.status === 'preview' && (
                            <button
                              onClick={() => session.id && handlePublish(session.id)}
                              disabled={session.isSaving}
                              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700 text-xs font-semibold hover:bg-emerald-100 disabled:opacity-60 transition-all"
                            >
                              {session.isSaving ? <Loader2 size={12} className="animate-spin" /> : <Send size={12} />}
                              Publier aux Athlètes
                            </button>
                          )}
                          {session.status === 'published' && (
                            <span className="flex items-center gap-1 text-xs text-emerald-600 font-semibold">
                              <CheckCircle2 size={13} /> Publié
                            </span>
                          )}
                          <button
                            onClick={() => session.id && handleDelete(session.id)}
                            className="p-1.5 rounded-lg text-slate-300 hover:text-red-500 hover:bg-red-50 transition-all"
                          >
                            <Trash2 size={13} />
                          </button>
                          <button
                            onClick={() => setSessions(prev => prev.map(s => s.id === session.id ? { ...s, isExpanded: !s.isExpanded } : s))}
                            className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 transition-all"
                          >
                            {session.isExpanded ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                          </button>
                        </div>
                      </div>

                      {/* Expanded: matchup preview */}
                      {session.isExpanded && (
                        <div className="px-5 py-4">
                          {session.status === 'draft' && (
                            <div className="flex items-center gap-2 mb-4 px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-600">
                              <Edit2 size={13} />
                              <span className="font-semibold">Mode Brouillon</span>
                              <span>— Ajustez les appariements manuellement avant de passer en prévisualisation.</span>
                            </div>
                          )}
                          {session.status === 'preview' && (
                            <div className="flex items-center gap-2 mb-4 px-3 py-2 bg-blue-50 border border-blue-200 rounded-xl text-xs text-blue-700">
                              <Eye size={13} />
                              <span className="font-semibold">Mode Prévisualisation</span>
                              <span>— Vérifiez les appariements avant de publier aux athlètes et coaches.</span>
                            </div>
                          )}
                          {session.status === 'published' && (
                            <div className="flex items-center gap-2 mb-4 px-3 py-2 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-700">
                              <CheckCircle2 size={13} />
                              <span className="font-semibold">Bracket publié</span>
                              <span>— Visible par les athlètes et coaches.</span>
                            </div>
                          )}

                          <div className="flex items-center justify-between mb-3">
                            <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wide">
                              Appariements — {matchups.length} matchup{matchups.length > 1 ? 's' : ''}
                            </h3>
                            {canAdjust && session.seeds.length > 0 && (
                              <button
                                onClick={() => setAdjustingSession(session)}
                                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-indigo-200 bg-indigo-50 text-indigo-700 text-xs font-semibold hover:bg-indigo-100 transition-all"
                              >
                                <ArrowLeftRight size={12} />
                                Ajuster Manuellement
                              </button>
                            )}
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            {matchups.map(m => (
                              <div key={m.slot} className={`rounded-xl border p-3 ${discCfg.bg} ${discCfg.border}`}>
                                <div className="text-xs font-bold text-slate-500 mb-2 flex items-center gap-1">
                                  <Trophy size={11} /> Matchup {m.slot}
                                </div>
                                <div className="space-y-2">
                                  <div className="flex items-center gap-2 bg-white rounded-lg px-3 py-2 border border-white shadow-sm">
                                    <span className="w-5 h-5 rounded-full bg-indigo-100 text-indigo-700 text-xs font-bold flex items-center justify-center shrink-0">
                                      {m.a.seed_number}
                                    </span>
                                    <div className="flex-1 min-w-0">
                                      <div className="text-xs font-semibold text-slate-800 truncate">{m.a.athlete_name}</div>
                                      <div className="text-xs text-slate-400 truncate">{m.a.athlete_club}</div>
                                    </div>
                                    <BeltBadge rank={m.a.belt_rank} />
                                  </div>

                                  <div className="flex items-center gap-2">
                                    <div className="flex-1 h-px bg-slate-200" />
                                    <span className="text-xs font-bold text-slate-400">VS</span>
                                    <div className="flex-1 h-px bg-slate-200" />
                                  </div>

                                  {m.b ? (
                                    <div className="flex items-center gap-2 bg-white rounded-lg px-3 py-2 border border-white shadow-sm">
                                      <span className="w-5 h-5 rounded-full bg-indigo-100 text-indigo-700 text-xs font-bold flex items-center justify-center shrink-0">
                                        {m.b.seed_number}
                                      </span>
                                      <div className="flex-1 min-w-0">
                                        <div className="text-xs font-semibold text-slate-800 truncate">{m.b.athlete_name}</div>
                                        <div className="text-xs text-slate-400 truncate">{m.b.athlete_club}</div>
                                      </div>
                                      <BeltBadge rank={m.b.belt_rank} />
                                    </div>
                                  ) : (
                                    <div className="flex items-center gap-2 bg-slate-50 rounded-lg px-3 py-2 border border-dashed border-slate-200">
                                      <span className="w-5 h-5 rounded-full bg-slate-200 text-slate-400 text-xs font-bold flex items-center justify-center shrink-0">—</span>
                                      <span className="text-xs text-slate-400 italic">BYE — Qualification directe</span>
                                    </div>
                                  )}
                                </div>
                              </div>
                            ))}
                          </div>

                          {/* Seed table */}
                          <div className="mt-5">
                            <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-2">
                              Tableau de Seeding
                            </h3>
                            <div className="border border-slate-200 rounded-xl overflow-hidden">
                              <table className="w-full text-xs">
                                <thead className="bg-slate-50 border-b border-slate-200">
                                  <tr>
                                    <th className="text-left px-3 py-2 text-slate-500 font-semibold">Seed</th>
                                    <th className="text-left px-3 py-2 text-slate-500 font-semibold">Athlète</th>
                                    <th className="text-left px-3 py-2 text-slate-500 font-semibold">Club</th>
                                    <th className="text-left px-3 py-2 text-slate-500 font-semibold">Grade</th>
                                    <th className="text-left px-3 py-2 text-slate-500 font-semibold">Matchup</th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {session.seeds.map((s, i) => (
                                    <tr key={i} className="border-b border-slate-100 last:border-0 hover:bg-slate-50">
                                      <td className="px-3 py-2">
                                        <span className="w-6 h-6 rounded-full bg-indigo-100 text-indigo-700 text-xs font-bold flex items-center justify-center">
                                          {s.seed_number}
                                        </span>
                                      </td>
                                      <td className="px-3 py-2 font-medium text-slate-800">{s.athlete_name}</td>
                                      <td className="px-3 py-2 text-slate-500">{s.athlete_club}</td>
                                      <td className="px-3 py-2"><BeltBadge rank={s.belt_rank} /></td>
                                      <td className="px-3 py-2">
                                        <span className="flex items-center gap-1 text-slate-500">
                                          <ArrowRight size={10} /> Matchup {s.matchup_slot}
                                        </span>
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          </div>

                          {/* Publish CTA at bottom of preview */}
                          {session.status === 'preview' && (
                            <div className="mt-4 flex justify-end gap-3">
                              <button
                                onClick={() => setAdjustingSession(session)}
                                className="flex items-center gap-2 px-4 py-2.5 rounded-xl border border-indigo-200 bg-indigo-50 text-indigo-700 text-sm font-semibold hover:bg-indigo-100 transition-all"
                              >
                                <ArrowLeftRight size={14} />
                                Modifier les Appariements
                              </button>
                              <button
                                onClick={() => session.id && handlePublish(session.id)}
                                disabled={session.isSaving}
                                className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 disabled:opacity-60 transition-all shadow-sm"
                              >
                                {session.isSaving ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
                                Confirmer et Publier aux Athlètes
                              </button>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}

        {!selectedCompId && !loadingComps && (
          <div className="bg-white rounded-2xl border border-slate-200 p-16 text-center shadow-sm">
            <Shuffle size={40} className="text-slate-300 mx-auto mb-3" />
            <p className="text-slate-500 font-medium">Sélectionnez une compétition</p>
            <p className="text-slate-400 text-sm mt-1">pour générer et gérer les brackets par discipline</p>
          </div>
        )}
      </div>
    </div>
  );
}
