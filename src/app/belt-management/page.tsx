'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { useAuth } from '@/contexts/AuthContext';
import { createClient } from '@/lib/supabase/client';
import { Award, Plus, Edit2, Trash2, Save, X, Check, AlertCircle, Clock, ChevronRight, Star, Palette, RefreshCw, ToggleLeft, ToggleRight, Shield, Users, Calendar, ArrowRight, Info, CheckCircle2 } from 'lucide-react';
import { useStaffGuard } from '@/hooks/useStaffGuard';

// ─── Types ────────────────────────────────────────────────────────────────────

interface BeltConfig {
  id: string;
  belt_id: string;
  label: string;
  category: 'couleur' | 'noire';
  display_order: number;
  hex_color: string;
  text_hex: string;
  border_hex: string;
  dan_level: number | null;
  is_active: boolean;
}

interface GradingRule {
  id: string;
  from_belt_id: string;
  to_belt_id: string;
  min_months: number;
  min_years: number;
  min_age: number | null;
  max_age: number | null;
  requires_coach_approval: boolean;
  requires_federation_approval: boolean;
  min_competitions: number | null;
  notes: string;
  is_active: boolean;
}

type TabKey = 'belts' | 'rules';

// ─── Belt Badge ───────────────────────────────────────────────────────────────

function BeltBadge({ belt, size = 'sm' }: { belt: BeltConfig; size?: 'xs' | 'sm' }) {
  const px = size === 'xs' ? 'px-2 py-0.5 text-xs' : 'px-2.5 py-1 text-xs';
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full font-600 border ${px}`}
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

// ─── Belt Edit Modal ──────────────────────────────────────────────────────────

interface BeltModalProps {
  belt: BeltConfig | null;
  onClose: () => void;
  onSave: (belt: BeltConfig) => void;
}

function BeltModal({ belt, onClose, onSave }: BeltModalProps) {
  const isNew = !belt;
  const [form, setForm] = useState<BeltConfig>(
    belt ?? {
      id: '',
      belt_id: '',
      label: '',
      category: 'couleur',
      display_order: 0,
      hex_color: '#FFFFFF',
      text_hex: '#1e293b',
      border_hex: '#cbd5e1',
      dan_level: null,
      is_active: true,
    }
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const set = <K extends keyof BeltConfig>(k: K, v: BeltConfig[K]) =>
    setForm((f) => ({ ...f, [k]: v }));

  const handleSave = async () => {
    if (!form.belt_id.trim() || !form.label.trim()) {
      setError('L\'identifiant et le libellé sont obligatoires.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const supabase = createClient();
      if (isNew) {
        const { data, error: err } = await supabase
          .from('belt_config')
          .insert({ ...form, id: undefined })
          .select()
          .single();
        if (err) throw err;
        onSave(data);
      } else {
        const { data, error: err } = await supabase
          .from('belt_config')
          .update({
            label: form.label,
            category: form.category,
            display_order: form.display_order,
            hex_color: form.hex_color,
            text_hex: form.text_hex,
            border_hex: form.border_hex,
            dan_level: form.dan_level,
            is_active: form.is_active,
          })
          .eq('id', form.id)
          .select()
          .single();
        if (err) throw err;
        onSave(data);
      }
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Erreur lors de la sauvegarde.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-navy-900/60 backdrop-blur-sm">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden">
        <div className="px-6 py-4 flex items-center justify-between border-b border-navy-100">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl bg-primary-100">
              <Palette size={16} className="text-primary-600" />
            </div>
            <h2 className="text-base font-700 text-navy-800">
              {isNew ? 'Nouvelle ceinture' : 'Modifier la ceinture'}
            </h2>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-navy-100 text-navy-400 transition-colors">
            <X size={16} />
          </button>
        </div>

        <div className="px-6 py-5 space-y-4">
          {error && (
            <div className="flex items-center gap-2 p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm">
              <AlertCircle size={14} /> {error}
            </div>
          )}

          {/* Preview */}
          <div className="flex items-center gap-3 p-3 rounded-xl bg-navy-50 border border-navy-100">
            <span className="text-xs text-navy-500 font-600">Aperçu :</span>
            <BeltBadge belt={form} />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-600 text-navy-600 mb-1.5">
                Identifiant <span className="text-red-500">*</span>
              </label>
              <input
                value={form.belt_id}
                onChange={(e) => set('belt_id', e.target.value)}
                disabled={!isNew}
                placeholder="ex: blanche, 1dan"
                className="w-full px-3 py-2 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300 disabled:bg-navy-50 disabled:text-navy-400"
              />
            </div>
            <div>
              <label className="block text-xs font-600 text-navy-600 mb-1.5">
                Libellé <span className="text-red-500">*</span>
              </label>
              <input
                value={form.label}
                onChange={(e) => set('label', e.target.value)}
                placeholder="ex: Blanche, 1er Dan"
                className="w-full px-3 py-2 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-600 text-navy-600 mb-1.5">Catégorie</label>
              <select
                value={form.category}
                onChange={(e) => set('category', e.target.value as 'couleur' | 'noire')}
                className="w-full px-3 py-2 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300"
              >
                <option value="couleur">Ceinture de couleur</option>
                <option value="noire">Ceinture noire (Dan)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-600 text-navy-600 mb-1.5">Ordre d'affichage</label>
              <input
                type="number"
                min={1}
                value={form.display_order}
                onChange={(e) => set('display_order', parseInt(e.target.value) || 0)}
                className="w-full px-3 py-2 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300"
              />
            </div>
          </div>

          {form.category === 'noire' && (
            <div>
              <label className="block text-xs font-600 text-navy-600 mb-1.5">Niveau Dan</label>
              <input
                type="number"
                min={1}
                max={9}
                value={form.dan_level ?? ''}
                onChange={(e) => set('dan_level', e.target.value ? parseInt(e.target.value) : null)}
                placeholder="1 à 9"
                className="w-full px-3 py-2 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300"
              />
            </div>
          )}

          {/* Color pickers */}
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-600 text-navy-600 mb-1.5">Couleur fond</label>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  value={form.hex_color}
                  onChange={(e) => set('hex_color', e.target.value)}
                  className="w-10 h-9 rounded-lg border border-navy-200 cursor-pointer p-0.5"
                />
                <input
                  value={form.hex_color}
                  onChange={(e) => set('hex_color', e.target.value)}
                  className="flex-1 px-2 py-2 rounded-xl border border-navy-200 text-xs text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300 font-mono"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-600 text-navy-600 mb-1.5">Couleur texte</label>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  value={form.text_hex}
                  onChange={(e) => set('text_hex', e.target.value)}
                  className="w-10 h-9 rounded-lg border border-navy-200 cursor-pointer p-0.5"
                />
                <input
                  value={form.text_hex}
                  onChange={(e) => set('text_hex', e.target.value)}
                  className="flex-1 px-2 py-2 rounded-xl border border-navy-200 text-xs text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300 font-mono"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-600 text-navy-600 mb-1.5">Couleur bordure</label>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  value={form.border_hex}
                  onChange={(e) => set('border_hex', e.target.value)}
                  className="w-10 h-9 rounded-lg border border-navy-200 cursor-pointer p-0.5"
                />
                <input
                  value={form.border_hex}
                  onChange={(e) => set('border_hex', e.target.value)}
                  className="flex-1 px-2 py-2 rounded-xl border border-navy-200 text-xs text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300 font-mono"
                />
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <button
              onClick={() => set('is_active', !form.is_active)}
              className={`flex items-center gap-2 px-3 py-2 rounded-xl border text-sm font-600 transition-colors ${
                form.is_active
                  ? 'bg-green-50 border-green-200 text-green-700' :'bg-navy-50 border-navy-200 text-navy-500'
              }`}
            >
              {form.is_active ? <ToggleRight size={16} /> : <ToggleLeft size={16} />}
              {form.is_active ? 'Active' : 'Inactive'}
            </button>
          </div>
        </div>

        <div className="px-6 py-4 flex items-center justify-end gap-3 border-t border-navy-100 bg-navy-50/50">
          <button
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-navy-200 text-sm font-600 text-navy-600 hover:bg-navy-100 transition-colors"
          >
            Annuler
          </button>
          <button
            onClick={handleSave}
            disabled={saving}
            className="flex items-center gap-2 px-4 py-2 rounded-xl bg-primary-600 text-white text-sm font-600 hover:bg-primary-700 disabled:opacity-50 transition-colors"
          >
            {saving ? <RefreshCw size={14} className="animate-spin" /> : <Save size={14} />}
            {saving ? 'Sauvegarde...' : 'Sauvegarder'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Grading Rule Modal ───────────────────────────────────────────────────────

interface RuleModalProps {
  rule: GradingRule | null;
  belts: BeltConfig[];
  onClose: () => void;
  onSave: (rule: GradingRule) => void;
}

function RuleModal({ rule, belts, onClose, onSave }: RuleModalProps) {
  const isNew = !rule;
  const [form, setForm] = useState<GradingRule>(
    rule ?? {
      id: '',
      from_belt_id: belts[0]?.belt_id ?? 'blanche',
      to_belt_id: belts[1]?.belt_id ?? 'jaune',
      min_months: 3,
      min_years: 0,
      min_age: null,
      max_age: null,
      requires_coach_approval: true,
      requires_federation_approval: false,
      min_competitions: null,
      notes: '',
      is_active: true,
    }
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const set = <K extends keyof GradingRule>(k: K, v: GradingRule[K]) =>
    setForm((f) => ({ ...f, [k]: v }));

  const fromBelt = belts.find((b) => b.belt_id === form.from_belt_id);
  const toBelt = belts.find((b) => b.belt_id === form.to_belt_id);

  const handleSave = async () => {
    if (!form.from_belt_id || !form.to_belt_id) {
      setError('Les ceintures de départ et cible sont obligatoires.');
      return;
    }
    if (form.from_belt_id === form.to_belt_id) {
      setError('Les ceintures de départ et cible doivent être différentes.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const supabase = createClient();
      if (isNew) {
        const { data, error: err } = await supabase
          .from('belt_grading_rules')
          .insert({ ...form, id: undefined })
          .select()
          .single();
        if (err) throw err;
        onSave(data);
      } else {
        const { data, error: err } = await supabase
          .from('belt_grading_rules')
          .update({
            from_belt_id: form.from_belt_id,
            to_belt_id: form.to_belt_id,
            min_months: form.min_months,
            min_years: form.min_years,
            min_age: form.min_age,
            max_age: form.max_age,
            requires_coach_approval: form.requires_coach_approval,
            requires_federation_approval: form.requires_federation_approval,
            min_competitions: form.min_competitions,
            notes: form.notes,
            is_active: form.is_active,
          })
          .eq('id', form.id)
          .select()
          .single();
        if (err) throw err;
        onSave(data);
      }
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Erreur lors de la sauvegarde.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-navy-900/60 backdrop-blur-sm">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden max-h-[90vh] flex flex-col">
        <div className="px-6 py-4 flex items-center justify-between border-b border-navy-100 shrink-0">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl bg-primary-100">
              <Clock size={16} className="text-primary-600" />
            </div>
            <h2 className="text-base font-700 text-navy-800">
              {isNew ? 'Nouvelle règle de passage' : 'Modifier la règle'}
            </h2>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-navy-100 text-navy-400 transition-colors">
            <X size={16} />
          </button>
        </div>

        <div className="px-6 py-5 space-y-4 overflow-y-auto">
          {error && (
            <div className="flex items-center gap-2 p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm">
              <AlertCircle size={14} /> {error}
            </div>
          )}

          {/* Belt transition preview */}
          {fromBelt && toBelt && (
            <div className="flex items-center gap-3 p-3 rounded-xl bg-navy-50 border border-navy-100">
              <BeltBadge belt={fromBelt} />
              <ArrowRight size={14} className="text-navy-400" />
              <BeltBadge belt={toBelt} />
              <span className="ml-auto text-xs text-navy-500 font-600">
                {form.min_months} mois min.
              </span>
            </div>
          )}

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-600 text-navy-600 mb-1.5">Ceinture de départ</label>
              <select
                value={form.from_belt_id}
                onChange={(e) => set('from_belt_id', e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300"
              >
                {belts.map((b) => (
                  <option key={b.belt_id} value={b.belt_id}>{b.label}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-600 text-navy-600 mb-1.5">Ceinture cible</label>
              <select
                value={form.to_belt_id}
                onChange={(e) => set('to_belt_id', e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300"
              >
                {belts.map((b) => (
                  <option key={b.belt_id} value={b.belt_id}>{b.label}</option>
                ))}
              </select>
            </div>
          </div>

          {/* Minimum waiting period */}
          <div className="p-4 rounded-xl bg-blue-50 border border-blue-100 space-y-3">
            <div className="flex items-center gap-2">
              <Clock size={14} className="text-blue-600" />
              <span className="text-sm font-700 text-blue-800">Période minimale d'attente</span>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5">Mois minimum</label>
                <input
                  type="number"
                  min={0}
                  value={form.min_months}
                  onChange={(e) => set('min_months', parseInt(e.target.value) || 0)}
                  className="w-full px-3 py-2 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white"
                />
              </div>
              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5">Années minimum</label>
                <input
                  type="number"
                  min={0}
                  value={form.min_years}
                  onChange={(e) => set('min_years', parseInt(e.target.value) || 0)}
                  className="w-full px-3 py-2 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white"
                />
              </div>
            </div>
            <p className="text-xs text-blue-600">
              <Info size={11} className="inline mr-1" />
              Les deux valeurs s'appliquent simultanément. Ex: 24 mois ET 2 ans.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-600 text-navy-600 mb-1.5">Âge minimum</label>
              <input
                type="number"
                min={0}
                value={form.min_age ?? ''}
                onChange={(e) => set('min_age', e.target.value ? parseInt(e.target.value) : null)}
                placeholder="Aucun"
                className="w-full px-3 py-2 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300"
              />
            </div>
            <div>
              <label className="block text-xs font-600 text-navy-600 mb-1.5">Âge maximum</label>
              <input
                type="number"
                min={0}
                value={form.max_age ?? ''}
                onChange={(e) => set('max_age', e.target.value ? parseInt(e.target.value) : null)}
                placeholder="Aucun"
                className="w-full px-3 py-2 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-600 text-navy-600 mb-1.5">Compétitions minimum requises</label>
            <input
              type="number"
              min={0}
              value={form.min_competitions ?? ''}
              onChange={(e) => set('min_competitions', e.target.value ? parseInt(e.target.value) : null)}
              placeholder="Aucune exigence"
              className="w-full px-3 py-2 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300"
            />
          </div>

          {/* Approvals */}
          <div className="space-y-2">
            <label className="block text-xs font-600 text-navy-600">Approbations requises</label>
            <div className="flex flex-col gap-2">
              <button
                onClick={() => set('requires_coach_approval', !form.requires_coach_approval)}
                className={`flex items-center gap-3 px-3 py-2.5 rounded-xl border text-sm font-600 transition-colors text-left ${
                  form.requires_coach_approval
                    ? 'bg-purple-50 border-purple-200 text-purple-700' :'bg-navy-50 border-navy-200 text-navy-500'
                }`}
              >
                {form.requires_coach_approval ? <ToggleRight size={16} /> : <ToggleLeft size={16} />}
                <Users size={14} />
                Approbation du coach
              </button>
              <button
                onClick={() => set('requires_federation_approval', !form.requires_federation_approval)}
                className={`flex items-center gap-3 px-3 py-2.5 rounded-xl border text-sm font-600 transition-colors text-left ${
                  form.requires_federation_approval
                    ? 'bg-primary-50 border-primary-200 text-primary-700' :'bg-navy-50 border-navy-200 text-navy-500'
                }`}
              >
                {form.requires_federation_approval ? <ToggleRight size={16} /> : <ToggleLeft size={16} />}
                <Shield size={14} />
                Validation fédérale
              </button>
            </div>
          </div>

          <div>
            <label className="block text-xs font-600 text-navy-600 mb-1.5">Notes / Exigences</label>
            <textarea
              value={form.notes}
              onChange={(e) => set('notes', e.target.value)}
              rows={2}
              placeholder="Conditions particulières, poomsae requis, etc."
              className="w-full px-3 py-2 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300 resize-none"
            />
          </div>

          <div className="flex items-center gap-3">
            <button
              onClick={() => set('is_active', !form.is_active)}
              className={`flex items-center gap-2 px-3 py-2 rounded-xl border text-sm font-600 transition-colors ${
                form.is_active
                  ? 'bg-green-50 border-green-200 text-green-700' :'bg-navy-50 border-navy-200 text-navy-500'
              }`}
            >
              {form.is_active ? <ToggleRight size={16} /> : <ToggleLeft size={16} />}
              {form.is_active ? 'Règle active' : 'Règle inactive'}
            </button>
          </div>
        </div>

        <div className="px-6 py-4 flex items-center justify-end gap-3 border-t border-navy-100 bg-navy-50/50 shrink-0">
          <button
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-navy-200 text-sm font-600 text-navy-600 hover:bg-navy-100 transition-colors"
          >
            Annuler
          </button>
          <button
            onClick={handleSave}
            disabled={saving}
            className="flex items-center gap-2 px-4 py-2 rounded-xl bg-primary-600 text-white text-sm font-600 hover:bg-primary-700 disabled:opacity-50 transition-colors"
          >
            {saving ? <RefreshCw size={14} className="animate-spin" /> : <Save size={14} />}
            {saving ? 'Sauvegarde...' : 'Sauvegarder'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function BeltManagementPage() {
  const { user } = useAuth();
  const { isAuthorized, isLoading: guardLoading } = useStaffGuard(['federation', 'ligue', 'maitre']);
  const isSuperAdmin = isAuthorized;
  const [tab, setTab] = useState<TabKey>('belts');
  const [belts, setBelts] = useState<BeltConfig[]>([]);
  const [rules, setRules] = useState<GradingRule[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [beltModal, setBeltModal] = useState<BeltConfig | null | 'new'>(null);
  const [ruleModal, setRuleModal] = useState<GradingRule | null | 'new'>(null);
  const [deleteConfirm, setDeleteConfirm] = useState<{ type: 'belt' | 'rule'; id: string } | null>(null);
  const [toast, setToast] = useState('');

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(''), 3000);
  };

  const fetchData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const supabase = createClient();
      const [beltsRes, rulesRes] = await Promise.all([
        supabase.from('belt_config').select('*').order('display_order'),
        supabase.from('belt_grading_rules').select('*').order('from_belt_id'),
      ]);
      if (beltsRes.error) throw beltsRes.error;
      if (rulesRes.error) throw rulesRes.error;
      setBelts(beltsRes.data ?? []);
      setRules(rulesRes.data ?? []);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Erreur de chargement des données.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const handleBeltSave = (saved: BeltConfig) => {
    setBelts((prev) => {
      const idx = prev.findIndex((b) => b.id === saved.id);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = saved;
        return next.sort((a, b) => a.display_order - b.display_order);
      }
      return [...prev, saved].sort((a, b) => a.display_order - b.display_order);
    });
    setBeltModal(null);
    showToast('Ceinture sauvegardée avec succès.');
  };

  const handleRuleSave = (saved: GradingRule) => {
    setRules((prev) => {
      const idx = prev.findIndex((r) => r.id === saved.id);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = saved;
        return next;
      }
      return [...prev, saved];
    });
    setRuleModal(null);
    showToast('Règle de passage sauvegardée avec succès.');
  };

  const handleDelete = async () => {
    if (!deleteConfirm) return;
    try {
      const supabase = createClient();
      if (deleteConfirm.type === 'belt') {
        const { error: err } = await supabase.from('belt_config').delete().eq('id', deleteConfirm.id);
        if (err) throw err;
        setBelts((prev) => prev.filter((b) => b.id !== deleteConfirm.id));
        showToast('Ceinture supprimée.');
      } else {
        const { error: err } = await supabase.from('belt_grading_rules').delete().eq('id', deleteConfirm.id);
        if (err) throw err;
        setRules((prev) => prev.filter((r) => r.id !== deleteConfirm.id));
        showToast('Règle supprimée.');
      }
    } catch (e: unknown) {
      showToast(e instanceof Error ? e.message : 'Erreur lors de la suppression.');
    } finally {
      setDeleteConfirm(null);
    }
  };

  const toggleBeltActive = async (belt: BeltConfig) => {
    try {
      const supabase = createClient();
      const { data, error: err } = await supabase
        .from('belt_config')
        .update({ is_active: !belt.is_active })
        .eq('id', belt.id)
        .select()
        .single();
      if (err) throw err;
      setBelts((prev) => prev.map((b) => (b.id === belt.id ? data : b)));
      showToast(`Ceinture ${data.is_active ? 'activée' : 'désactivée'}.`);
    } catch (e: unknown) {
      showToast(e instanceof Error ? e.message : 'Erreur.');
    }
  };

  const toggleRuleActive = async (rule: GradingRule) => {
    try {
      const supabase = createClient();
      const { data, error: err } = await supabase
        .from('belt_grading_rules')
        .update({ is_active: !rule.is_active })
        .eq('id', rule.id)
        .select()
        .single();
      if (err) throw err;
      setRules((prev) => prev.map((r) => (r.id === rule.id ? data : r)));
      showToast(`Règle ${data.is_active ? 'activée' : 'désactivée'}.`);
    } catch (e: unknown) {
      showToast(e instanceof Error ? e.message : 'Erreur.');
    }
  };

  const getBelt = (id: string) => belts.find((b) => b.belt_id === id);

  const colorBelts = belts.filter((b) => b.category === 'couleur');
  const blackBelts = belts.filter((b) => b.category === 'noire');
  const activeRules = rules.filter((r) => r.is_active).length;

  const tabs: { key: TabKey; label: string; icon: React.ElementType; count?: number }[] = [
    { key: 'belts', label: 'Ceintures', icon: Palette, count: belts.length },
    { key: 'rules', label: 'Règles de Passage', icon: Clock, count: rules.length },
  ];

  if (guardLoading) {
    return (
      <div className="min-h-screen bg-gray-50">
        <TopBar />
        <div className="flex items-center justify-center h-64">
          <RefreshCw className="w-8 h-8 animate-spin text-blue-600" />
        </div>
      </div>
    );
  }

  if (!isAuthorized) {
    return (
      <div className="min-h-screen bg-gray-50">
        <TopBar />
        <div className="flex items-center justify-center h-64">
          <div className="text-center">
            <Shield className="w-12 h-12 text-red-400 mx-auto mb-3" />
            <p className="text-gray-600 font-medium">Accès réservé aux maîtres et au personnel fédéral</p>
            <p className="text-sm text-gray-400 mt-1">Rôles autorisés : Maître, Fédération, Ligue</p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-navy-50">
      <TopBar />

      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-8 space-y-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-3 mb-1">
              <div className="p-2.5 rounded-xl bg-primary-100">
                <Award size={20} className="text-primary-600" />
              </div>
              <h1 className="text-2xl font-800 text-navy-900">Gestion des Ceintures</h1>
            </div>
            <p className="text-sm text-navy-500 ml-12">
              Configurez les couleurs de ceintures et les périodes minimales de passage de grade
            </p>
          </div>
          <button
            onClick={fetchData}
            className="flex items-center gap-2 px-4 py-2 rounded-xl border border-navy-200 text-sm font-600 text-navy-600 hover:bg-white transition-colors"
          >
            <RefreshCw size={14} /> Actualiser
          </button>
        </div>

        {/* KPI Row */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          {[
            { label: 'Total ceintures', value: belts.length, icon: Award, color: 'text-primary-600', bg: 'bg-primary-50' },
            { label: 'Ceintures couleur', value: colorBelts.length, icon: Palette, color: 'text-yellow-600', bg: 'bg-yellow-50' },
            { label: 'Ceintures noires', value: blackBelts.length, icon: Star, color: 'text-navy-600', bg: 'bg-navy-100' },
            { label: 'Règles actives', value: activeRules, icon: CheckCircle2, color: 'text-green-600', bg: 'bg-green-50' },
          ].map((kpi) => (
            <div key={kpi.label} className="bg-white rounded-2xl p-4 border border-navy-100 card-shadow">
              <div className="flex items-center gap-3">
                <div className={`p-2 rounded-xl ${kpi.bg}`}>
                  <kpi.icon size={16} className={kpi.color} />
                </div>
                <div>
                  <p className="text-2xl font-800 text-navy-900">{kpi.value}</p>
                  <p className="text-xs text-navy-500">{kpi.label}</p>
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* Error */}
        {error && (
          <div className="flex items-center gap-2 p-4 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm">
            <AlertCircle size={16} /> {error}
          </div>
        )}

        {/* Tabs */}
        <div className="bg-white rounded-2xl border border-navy-100 card-shadow overflow-hidden">
          <div className="flex border-b border-navy-100">
            {tabs.map((t) => (
              <button
                key={t.key}
                onClick={() => setTab(t.key)}
                className={`flex items-center gap-2 px-5 py-3.5 text-sm font-600 border-b-2 transition-colors ${
                  tab === t.key
                    ? 'border-primary-500 text-primary-600 bg-primary-50/50' :'border-transparent text-navy-500 hover:text-navy-700 hover:bg-navy-50'
                }`}
              >
                <t.icon size={15} />
                {t.label}
                {t.count !== undefined && (
                  <span className={`px-1.5 py-0.5 rounded-full text-xs font-700 ${
                    tab === t.key ? 'bg-primary-100 text-primary-700' : 'bg-navy-100 text-navy-600'
                  }`}>
                    {t.count}
                  </span>
                )}
              </button>
            ))}
          </div>

          {/* ── Belts Tab ── */}
          {tab === 'belts' && (
            <div className="p-5 space-y-5">
              <div className="flex items-center justify-between">
                <p className="text-sm text-navy-500">
                  Gérez les couleurs, libellés et apparence de chaque grade de ceinture.
                </p>
                {isSuperAdmin && (
                  <button
                    onClick={() => setBeltModal('new')}
                    className="flex items-center gap-2 px-4 py-2 rounded-xl bg-primary-600 text-white text-sm font-600 hover:bg-primary-700 transition-colors"
                  >
                    <Plus size={14} /> Ajouter une ceinture
                  </button>
                )}
              </div>

              {loading ? (
                <div className="flex items-center justify-center py-12">
                  <RefreshCw size={20} className="animate-spin text-primary-500" />
                </div>
              ) : (
                <>
                  {/* Color belts */}
                  <div>
                    <h3 className="text-xs font-700 text-navy-500 uppercase tracking-wider mb-3">
                      Ceintures de couleur ({colorBelts.length})
                    </h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                      {colorBelts.map((belt) => (
                        <div
                          key={belt.id}
                          className={`flex items-center gap-3 p-4 rounded-xl border transition-all ${
                            belt.is_active ? 'bg-white border-navy-100' : 'bg-navy-50 border-navy-100 opacity-60'
                          }`}
                        >
                          {/* Color swatch */}
                          <div
                            className="w-10 h-10 rounded-xl border-2 shrink-0 flex items-center justify-center"
                            style={{ backgroundColor: belt.hex_color, borderColor: belt.border_hex }}
                          >
                            <span style={{ color: belt.text_hex }} className="text-xs font-800">
                              {belt.label.charAt(0)}
                            </span>
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 mb-0.5">
                              <BeltBadge belt={belt} size="xs" />
                              {!belt.is_active && (
                                <span className="text-xs text-navy-400 font-500">Inactive</span>
                              )}
                            </div>
                            <p className="text-xs text-navy-400 font-mono">{belt.hex_color}</p>
                          </div>
                          {isSuperAdmin && (
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                onClick={() => toggleBeltActive(belt)}
                                className="p-1.5 rounded-lg hover:bg-navy-100 text-navy-400 transition-colors"
                                title={belt.is_active ? 'Désactiver' : 'Activer'}
                              >
                                {belt.is_active ? <ToggleRight size={14} className="text-green-500" /> : <ToggleLeft size={14} />}
                              </button>
                              <button
                                onClick={() => setBeltModal(belt)}
                                className="p-1.5 rounded-lg hover:bg-primary-50 text-navy-400 hover:text-primary-600 transition-colors"
                              >
                                <Edit2 size={13} />
                              </button>
                              <button
                                onClick={() => setDeleteConfirm({ type: 'belt', id: belt.id })}
                                className="p-1.5 rounded-lg hover:bg-red-50 text-navy-400 hover:text-red-500 transition-colors"
                              >
                                <Trash2 size={13} />
                              </button>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Black belts */}
                  <div>
                    <h3 className="text-xs font-700 text-navy-500 uppercase tracking-wider mb-3">
                      Ceintures noires — Dan ({blackBelts.length})
                    </h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                      {blackBelts.map((belt) => (
                        <div
                          key={belt.id}
                          className={`flex items-center gap-3 p-4 rounded-xl border transition-all ${
                            belt.is_active ? 'bg-white border-navy-100' : 'bg-navy-50 border-navy-100 opacity-60'
                          }`}
                        >
                          <div
                            className="w-10 h-10 rounded-xl border-2 shrink-0 flex items-center justify-center"
                            style={{ backgroundColor: belt.hex_color, borderColor: belt.border_hex }}
                          >
                            {belt.dan_level && (
                              <div className="flex gap-0.5">
                                {Array.from({ length: Math.min(belt.dan_level, 3) }).map((_, i) => (
                                  <Star key={i} size={6} style={{ color: belt.text_hex }} className="fill-current" />
                                ))}
                              </div>
                            )}
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 mb-0.5">
                              <BeltBadge belt={belt} size="xs" />
                              {!belt.is_active && (
                                <span className="text-xs text-navy-400 font-500">Inactive</span>
                              )}
                            </div>
                            <p className="text-xs text-navy-400 font-mono">{belt.hex_color}</p>
                          </div>
                          {isSuperAdmin && (
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                onClick={() => toggleBeltActive(belt)}
                                className="p-1.5 rounded-lg hover:bg-navy-100 text-navy-400 transition-colors"
                              >
                                {belt.is_active ? <ToggleRight size={14} className="text-green-500" /> : <ToggleLeft size={14} />}
                              </button>
                              <button
                                onClick={() => setBeltModal(belt)}
                                className="p-1.5 rounded-lg hover:bg-primary-50 text-navy-400 hover:text-primary-600 transition-colors"
                              >
                                <Edit2 size={13} />
                              </button>
                              <button
                                onClick={() => setDeleteConfirm({ type: 'belt', id: belt.id })}
                                className="p-1.5 rounded-lg hover:bg-red-50 text-navy-400 hover:text-red-500 transition-colors"
                              >
                                <Trash2 size={13} />
                              </button>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                </>
              )}
            </div>
          )}

          {/* ── Rules Tab ── */}
          {tab === 'rules' && (
            <div className="p-5 space-y-4">
              <div className="flex items-center justify-between">
                <p className="text-sm text-navy-500">
                  Définissez la période minimale d'attente (mois / années) entre chaque passage de grade.
                </p>
                {isSuperAdmin && (
                  <button
                    onClick={() => setRuleModal('new')}
                    className="flex items-center gap-2 px-4 py-2 rounded-xl bg-primary-600 text-white text-sm font-600 hover:bg-primary-700 transition-colors"
                  >
                    <Plus size={14} /> Nouvelle règle
                  </button>
                )}
              </div>

              {loading ? (
                <div className="flex items-center justify-center py-12">
                  <RefreshCw size={20} className="animate-spin text-primary-500" />
                </div>
              ) : rules.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-12 text-navy-400">
                  <Clock size={32} className="mb-3 opacity-40" />
                  <p className="text-sm font-600">Aucune règle de passage configurée</p>
                </div>
              ) : (
                <div className="space-y-3">
                  {rules.map((rule) => {
                    const fromBelt = getBelt(rule.from_belt_id);
                    const toBelt = getBelt(rule.to_belt_id);
                    return (
                      <div
                        key={rule.id}
                        className={`p-4 rounded-xl border transition-all ${
                          rule.is_active ? 'bg-white border-navy-100' : 'bg-navy-50 border-navy-100 opacity-60'
                        }`}
                      >
                        <div className="flex items-start gap-4">
                          {/* Belt transition */}
                          <div className="flex items-center gap-2 shrink-0">
                            {fromBelt ? <BeltBadge belt={fromBelt} size="xs" /> : (
                              <span className="text-xs text-navy-400 font-mono">{rule.from_belt_id}</span>
                            )}
                            <ChevronRight size={12} className="text-navy-300" />
                            {toBelt ? <BeltBadge belt={toBelt} size="xs" /> : (
                              <span className="text-xs text-navy-400 font-mono">{rule.to_belt_id}</span>
                            )}
                          </div>

                          {/* Period badges */}
                          <div className="flex flex-wrap items-center gap-2 flex-1">
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-700 bg-blue-50 text-blue-700 border border-blue-200">
                              <Clock size={10} />
                              {rule.min_months} mois
                            </span>
                            {rule.min_years > 0 && (
                              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-700 bg-indigo-50 text-indigo-700 border border-indigo-200">
                                <Calendar size={10} />
                                {rule.min_years} an{rule.min_years > 1 ? 's' : ''}
                              </span>
                            )}
                            {rule.min_age && (
                              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-600 bg-amber-50 text-amber-700 border border-amber-200">
                                Âge min. {rule.min_age}
                              </span>
                            )}
                            {rule.min_competitions && (
                              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-600 bg-purple-50 text-purple-700 border border-purple-200">
                                {rule.min_competitions} compét.
                              </span>
                            )}
                            {rule.requires_federation_approval && (
                              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-600 bg-primary-50 text-primary-700 border border-primary-200">
                                <Shield size={10} /> Fédération
                              </span>
                            )}
                            {rule.requires_coach_approval && (
                              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-600 bg-navy-50 text-navy-600 border border-navy-200">
                                <Users size={10} /> Coach
                              </span>
                            )}
                            {!rule.is_active && (
                              <span className="px-2.5 py-1 rounded-full text-xs font-600 bg-red-50 text-red-600 border border-red-200">
                                Inactive
                              </span>
                            )}
                          </div>

                          {/* Actions */}
                          {isSuperAdmin && (
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                onClick={() => toggleRuleActive(rule)}
                                className="p-1.5 rounded-lg hover:bg-navy-100 text-navy-400 transition-colors"
                              >
                                {rule.is_active ? <ToggleRight size={14} className="text-green-500" /> : <ToggleLeft size={14} />}
                              </button>
                              <button
                                onClick={() => setRuleModal(rule)}
                                className="p-1.5 rounded-lg hover:bg-primary-50 text-navy-400 hover:text-primary-600 transition-colors"
                              >
                                <Edit2 size={13} />
                              </button>
                              <button
                                onClick={() => setDeleteConfirm({ type: 'rule', id: rule.id })}
                                className="p-1.5 rounded-lg hover:bg-red-50 text-navy-400 hover:text-red-500 transition-colors"
                              >
                                <Trash2 size={13} />
                              </button>
                            </div>
                          )}
                        </div>

                        {rule.notes && (
                          <p className="mt-2 text-xs text-navy-500 pl-0 flex items-start gap-1.5">
                            <Info size={11} className="mt-0.5 shrink-0 text-navy-400" />
                            {rule.notes}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      </main>

      {/* Modals */}
      {beltModal !== null && (
        <BeltModal
          belt={beltModal === 'new' ? null : beltModal}
          onClose={() => setBeltModal(null)}
          onSave={handleBeltSave}
        />
      )}
      {ruleModal !== null && (
        <RuleModal
          rule={ruleModal === 'new' ? null : ruleModal}
          belts={belts}
          onClose={() => setRuleModal(null)}
          onSave={handleRuleSave}
        />
      )}

      {/* Delete Confirm */}
      {deleteConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-navy-900/60 backdrop-blur-sm">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm p-6 space-y-4">
            <div className="flex items-center gap-3">
              <div className="p-2.5 rounded-xl bg-red-100">
                <Trash2 size={18} className="text-red-600" />
              </div>
              <div>
                <h3 className="text-base font-700 text-navy-800">Confirmer la suppression</h3>
                <p className="text-sm text-navy-500">
                  {deleteConfirm.type === 'belt' ?'Cette ceinture sera supprimée définitivement.' :'Cette règle de passage sera supprimée définitivement.'}
                </p>
              </div>
            </div>
            <div className="flex gap-3 justify-end">
              <button
                onClick={() => setDeleteConfirm(null)}
                className="px-4 py-2 rounded-xl border border-navy-200 text-sm font-600 text-navy-600 hover:bg-navy-50 transition-colors"
              >
                Annuler
              </button>
              <button
                onClick={handleDelete}
                className="flex items-center gap-2 px-4 py-2 rounded-xl bg-red-600 text-white text-sm font-600 hover:bg-red-700 transition-colors"
              >
                <Trash2 size={13} /> Supprimer
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Toast */}
      {toast && (
        <div className="fixed bottom-6 right-6 z-50 flex items-center gap-2 px-4 py-3 rounded-xl bg-navy-800 text-white text-sm font-600 shadow-xl animate-fade-in">
          <Check size={14} className="text-green-400" /> {toast}
        </div>
      )}
    </div>
  );
}