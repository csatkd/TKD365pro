'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import Link from '@/lib/next-compat/link';
import { useAuth } from '@/contexts/AuthContext';
import { createClient } from '@/lib/supabase/client';
import { Megaphone, Bell, AlertTriangle, Clock, Send, CheckCircle2, XCircle, Users, Shield, Trophy, Search, Filter, RefreshCw, Loader2, Eye, BarChart2, Target, CheckCheck, Circle, Info, Star, Archive, Plus, X, Activity, TrendingUp, Inbox,  } from 'lucide-react';
import Icon from '@/components/ui/AppIcon';


export const dynamic = 'force-dynamic';

// ─── Types ────────────────────────────────────────────────────────────────────

type BroadcastType = 'announcement' | 'reminder' | 'alert' | 'info';
type BroadcastStatus = 'draft' | 'scheduled' | 'sent' | 'cancelled';
type BroadcastPriority = 'high' | 'medium' | 'low';
type RecipientGroup = 'all' | 'athletes' | 'coaches' | 'staff' | 'federation' | 'ligue' | 'club' | 'arbitre';

interface Broadcast {
  id: string;
  title: string;
  message: string;
  broadcast_type: BroadcastType;
  priority: BroadcastPriority;
  status: BroadcastStatus;
  recipient_groups: RecipientGroup[];
  scheduled_at: string | null;
  sent_at: string | null;
  created_at: string;
  created_by: string | null;
  total_recipients: number;
  delivered_count: number;
  read_count: number;
  competition_id: string | null;
  meta: Record<string, string> | null;
}

interface DeliveryRecord {
  id: string;
  broadcast_id: string;
  recipient_id: string;
  recipient_role: string;
  delivered_at: string | null;
  read_at: string | null;
  status: 'pending' | 'delivered' | 'read' | 'failed';
}

// ─── Config Maps ──────────────────────────────────────────────────────────────

const typeConfig: Record<BroadcastType, { label: string; icon: React.ElementType; color: string; bg: string; border: string; gradient: string }> = {
  announcement: { label: 'Annonce', icon: Megaphone, color: 'text-red-700', bg: 'bg-red-50', border: 'border-red-200', gradient: 'from-red-600 to-rose-600' },
  reminder: { label: 'Rappel', icon: Bell, color: 'text-amber-700', bg: 'bg-amber-50', border: 'border-amber-200', gradient: 'from-amber-500 to-orange-500' },
  alert: { label: 'Alerte', icon: AlertTriangle, color: 'text-orange-700', bg: 'bg-orange-50', border: 'border-orange-200', gradient: 'from-orange-600 to-red-500' },
  info: { label: 'Information', icon: Info, color: 'text-blue-700', bg: 'bg-blue-50', border: 'border-blue-200', gradient: 'from-blue-600 to-indigo-600' },
};

const priorityConfig: Record<BroadcastPriority, { label: string; color: string; dot: string; badge: string }> = {
  high: { label: 'Haute', color: 'text-red-700', dot: 'bg-red-500', badge: 'bg-red-100 text-red-700 border-red-200' },
  medium: { label: 'Moyenne', color: 'text-amber-700', dot: 'bg-amber-500', badge: 'bg-amber-100 text-amber-700 border-amber-200' },
  low: { label: 'Basse', color: 'text-slate-600', dot: 'bg-slate-400', badge: 'bg-slate-100 text-slate-600 border-slate-200' },
};

const statusConfig: Record<BroadcastStatus, { label: string; icon: React.ElementType; color: string; bg: string; border: string }> = {
  draft: { label: 'Brouillon', icon: Circle, color: 'text-slate-600', bg: 'bg-slate-50', border: 'border-slate-200' },
  scheduled: { label: 'Planifié', icon: Clock, color: 'text-blue-700', bg: 'bg-blue-50', border: 'border-blue-200' },
  sent: { label: 'Envoyé', icon: CheckCircle2, color: 'text-emerald-700', bg: 'bg-emerald-50', border: 'border-emerald-200' },
  cancelled: { label: 'Annulé', icon: XCircle, color: 'text-slate-500', bg: 'bg-slate-50', border: 'border-slate-200' },
};

const recipientGroupConfig: Record<RecipientGroup, { label: string; icon: React.ElementType; color: string; bg: string }> = {
  all: { label: 'Tous', icon: Users, color: 'text-slate-700', bg: 'bg-slate-100' },
  athletes: { label: 'Athlètes', icon: Star, color: 'text-emerald-700', bg: 'bg-emerald-100' },
  coaches: { label: 'Coachs', icon: Target, color: 'text-teal-700', bg: 'bg-teal-100' },
  staff: { label: 'Staff', icon: Shield, color: 'text-red-700', bg: 'bg-red-100' },
  federation: { label: 'Fédération', icon: Shield, color: 'text-red-700', bg: 'bg-red-100' },
  ligue: { label: 'Ligue', icon: Activity, color: 'text-violet-700', bg: 'bg-violet-100' },
  club: { label: 'Clubs', icon: Trophy, color: 'text-orange-700', bg: 'bg-orange-100' },
  arbitre: { label: 'Arbitres', icon: CheckCheck, color: 'text-blue-700', bg: 'bg-blue-100' },
};

// ─── Compose Modal ────────────────────────────────────────────────────────────

interface ComposeModalProps {
  onClose: () => void;
  onSend: (data: Partial<Broadcast>) => Promise<void>;
  competitions: { id: string; name: string }[];
}

function ComposeModal({ onClose, onSend, competitions }: ComposeModalProps) {
  const [form, setForm] = useState({
    title: '',
    message: '',
    broadcast_type: 'announcement' as BroadcastType,
    priority: 'medium' as BroadcastPriority,
    recipient_groups: ['all'] as RecipientGroup[],
    scheduled_at: '',
    competition_id: '',
    schedule: false,
  });
  const [sending, setSending] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const allGroups: RecipientGroup[] = ['all', 'athletes', 'coaches', 'staff', 'federation', 'ligue', 'club', 'arbitre'];

  const toggleGroup = (g: RecipientGroup) => {
    if (g === 'all') {
      setForm(f => ({ ...f, recipient_groups: ['all'] }));
      return;
    }
    setForm(f => {
      const filtered = f.recipient_groups.filter(x => x !== 'all');
      if (filtered.includes(g)) {
        const next = filtered.filter(x => x !== g);
        return { ...f, recipient_groups: next.length ? next : ['all'] };
      }
      return { ...f, recipient_groups: [...filtered, g] };
    });
  };

  const validate = () => {
    const e: Record<string, string> = {};
    if (!form.title.trim()) e.title = 'Le titre est requis';
    if (!form.message.trim()) e.message = 'Le message est requis';
    if (form.message.trim().length < 10) e.message = 'Le message doit contenir au moins 10 caractères';
    if (form.schedule && !form.scheduled_at) e.scheduled_at = 'La date de planification est requise';
    return e;
  };

  const handleSubmit = async (asDraft = false) => {
    if (!asDraft) {
      const e = validate();
      if (Object.keys(e).length) { setErrors(e); return; }
    }
    setSending(true);
    try {
      await onSend({
        title: form.title,
        message: form.message,
        broadcast_type: form.broadcast_type,
        priority: form.priority,
        recipient_groups: form.recipient_groups,
        scheduled_at: form.schedule && form.scheduled_at ? form.scheduled_at : null,
        competition_id: form.competition_id || null,
        status: asDraft ? 'draft' : form.schedule ? 'scheduled' : 'sent',
      });
      onClose();
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto">
        {/* Header */}
        <div className="bg-gradient-to-r from-red-700 via-red-600 to-rose-600 rounded-t-2xl p-5 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 bg-white/20 rounded-xl flex items-center justify-center">
              <Megaphone className="w-5 h-5 text-white" />
            </div>
            <div>
              <h2 className="text-white font-bold text-lg">Nouvelle Diffusion</h2>
              <p className="text-red-100 text-xs">Annonce, rappel ou alerte fédérale</p>
            </div>
          </div>
          <button onClick={onClose} className="w-8 h-8 bg-white/20 hover:bg-white/30 rounded-lg flex items-center justify-center transition-colors">
            <X className="w-4 h-4 text-white" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          {/* Type & Priority */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1.5">Type de diffusion</label>
              <div className="grid grid-cols-2 gap-2">
                {(Object.keys(typeConfig) as BroadcastType[]).map(t => {
                  const cfg = typeConfig[t];
                  const Icon = cfg.icon;
                  return (
                    <button key={t} onClick={() => setForm(f => ({ ...f, broadcast_type: t }))}
                      className={`flex items-center gap-2 p-2.5 rounded-xl border text-sm font-medium transition-all ${form.broadcast_type === t ? `${cfg.bg} ${cfg.border} ${cfg.color}` : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'}`}>
                      <Icon className="w-4 h-4 flex-shrink-0" />
                      <span className="truncate">{cfg.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1.5">Priorité</label>
              <div className="space-y-2">
                {(Object.keys(priorityConfig) as BroadcastPriority[]).map(p => {
                  const cfg = priorityConfig[p];
                  return (
                    <button key={p} onClick={() => setForm(f => ({ ...f, priority: p }))}
                      className={`w-full flex items-center gap-2 p-2.5 rounded-xl border text-sm font-medium transition-all ${form.priority === p ? `${cfg.badge} border` : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'}`}>
                      <span className={`w-2 h-2 rounded-full ${cfg.dot}`} />
                      {cfg.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Title */}
          <div>
            <label className="block text-sm font-semibold text-slate-700 mb-1.5">Titre <span className="text-red-500">*</span></label>
            <input value={form.title} onChange={e => setForm(f => ({ ...f, title: e.target.value }))}
              placeholder="Ex: Rappel — Clôture des inscriptions Championnat National"
              className={`w-full px-4 py-2.5 rounded-xl border text-sm focus:outline-none focus:ring-2 focus:ring-red-300 ${errors.title ? 'border-red-400 bg-red-50' : 'border-slate-200 bg-white'}`} />
            {errors.title && <p className="text-xs text-red-600 mt-1">{errors.title}</p>}
          </div>

          {/* Message */}
          <div>
            <label className="block text-sm font-semibold text-slate-700 mb-1.5">Message <span className="text-red-500">*</span></label>
            <textarea value={form.message} onChange={e => setForm(f => ({ ...f, message: e.target.value }))}
              rows={4} placeholder="Rédigez votre message ici..."
              className={`w-full px-4 py-2.5 rounded-xl border text-sm focus:outline-none focus:ring-2 focus:ring-red-300 resize-none ${errors.message ? 'border-red-400 bg-red-50' : 'border-slate-200 bg-white'}`} />
            <div className="flex items-center justify-between mt-1">
              {errors.message ? <p className="text-xs text-red-600">{errors.message}</p> : <span />}
              <span className="text-xs text-slate-400">{form.message.length} caractères</span>
            </div>
          </div>

          {/* Recipients */}
          <div>
            <label className="block text-sm font-semibold text-slate-700 mb-1.5">Destinataires</label>
            <div className="flex flex-wrap gap-2">
              {allGroups.map(g => {
                const cfg = recipientGroupConfig[g];
                const Icon = cfg.icon;
                const selected = form.recipient_groups.includes(g);
                return (
                  <button key={g} onClick={() => toggleGroup(g)}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-medium transition-all ${selected ? `${cfg.bg} ${cfg.color} border-current` : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'}`}>
                    <Icon className="w-3.5 h-3.5" />
                    {cfg.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Competition Link */}
          {competitions.length > 0 && (
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1.5">Lier à une compétition (optionnel)</label>
              <select value={form.competition_id} onChange={e => setForm(f => ({ ...f, competition_id: e.target.value }))}
                className="w-full px-4 py-2.5 rounded-xl border border-slate-200 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-red-300">
                <option value="">— Aucune compétition —</option>
                {competitions.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
          )}

          {/* Scheduling */}
          <div>
            <div className="flex items-center gap-3 mb-2">
              <button onClick={() => setForm(f => ({ ...f, schedule: !f.schedule }))}
                className={`w-10 h-5 rounded-full transition-colors relative ${form.schedule ? 'bg-red-600' : 'bg-slate-200'}`}>
                <span className={`absolute top-0.5 w-4 h-4 bg-white rounded-full shadow transition-transform ${form.schedule ? 'translate-x-5' : 'translate-x-0.5'}`} />
              </button>
              <label className="text-sm font-semibold text-slate-700">Planifier l'envoi</label>
            </div>
            {form.schedule && (
              <div>
                <input type="datetime-local" value={form.scheduled_at} onChange={e => setForm(f => ({ ...f, scheduled_at: e.target.value }))}
                  className={`w-full px-4 py-2.5 rounded-xl border text-sm focus:outline-none focus:ring-2 focus:ring-red-300 ${errors.scheduled_at ? 'border-red-400 bg-red-50' : 'border-slate-200 bg-white'}`} />
                {errors.scheduled_at && <p className="text-xs text-red-600 mt-1">{errors.scheduled_at}</p>}
              </div>
            )}
          </div>

          {/* Actions */}
          <div className="flex items-center gap-3 pt-2 border-t border-slate-100">
            <button onClick={() => handleSubmit(true)} disabled={sending}
              className="flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 text-slate-700 text-sm font-medium hover:bg-slate-50 transition-colors disabled:opacity-50">
              <Archive className="w-4 h-4" />
              Brouillon
            </button>
            <div className="flex-1" />
            <button onClick={onClose} className="px-4 py-2.5 rounded-xl border border-slate-200 text-slate-600 text-sm font-medium hover:bg-slate-50 transition-colors">
              Annuler
            </button>
            <button onClick={() => handleSubmit(false)} disabled={sending}
              className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-red-700 to-rose-600 text-white text-sm font-semibold hover:from-red-800 hover:to-rose-700 transition-all shadow-sm disabled:opacity-50 min-h-[44px]">
              {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : form.schedule ? <Clock className="w-4 h-4" /> : <Send className="w-4 h-4" />}
              {form.schedule ? 'Planifier' : 'Envoyer'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Delivery Detail Modal ────────────────────────────────────────────────────

interface DeliveryModalProps {
  broadcast: Broadcast;
  deliveries: DeliveryRecord[];
  onClose: () => void;
}

function DeliveryModal({ broadcast, deliveries, onClose }: DeliveryModalProps) {
  const typeCfg = typeConfig[broadcast.broadcast_type];
  const TypeIcon = typeCfg.icon;
  const deliveredCount = deliveries.filter(d => d.status === 'delivered' || d.status === 'read').length;
  const readCount = deliveries.filter(d => d.status === 'read').length;
  const deliveryRate = broadcast.total_recipients > 0 ? Math.round((deliveredCount / broadcast.total_recipients) * 100) : 0;
  const readRate = deliveredCount > 0 ? Math.round((readCount / deliveredCount) * 100) : 0;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg max-h-[85vh] overflow-y-auto">
        <div className={`bg-gradient-to-r ${typeCfg.gradient} rounded-t-2xl p-5 flex items-center justify-between`}>
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 bg-white/20 rounded-xl flex items-center justify-center">
              <TypeIcon className="w-5 h-5 text-white" />
            </div>
            <div>
              <h2 className="text-white font-bold text-base leading-tight">{broadcast.title}</h2>
              <p className="text-white/80 text-xs">{typeCfg.label} — Suivi de livraison</p>
            </div>
          </div>
          <button onClick={onClose} className="w-8 h-8 bg-white/20 hover:bg-white/30 rounded-lg flex items-center justify-center transition-colors">
            <X className="w-4 h-4 text-white" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {/* Stats */}
          <div className="grid grid-cols-3 gap-3">
            {[
              { label: 'Destinataires', value: broadcast.total_recipients, icon: Users, color: 'text-slate-700', bg: 'bg-slate-50' },
              { label: 'Livrés', value: deliveredCount, icon: CheckCircle2, color: 'text-emerald-700', bg: 'bg-emerald-50' },
              { label: 'Lus', value: readCount, icon: Eye, color: 'text-blue-700', bg: 'bg-blue-50' },
            ].map(s => {
              const Icon = s.icon;
              return (
                <div key={s.label} className={`${s.bg} rounded-xl p-3 text-center`}>
                  <Icon className={`w-5 h-5 ${s.color} mx-auto mb-1`} />
                  <div className={`text-xl font-bold ${s.color}`}>{s.value}</div>
                  <div className="text-xs text-slate-500">{s.label}</div>
                </div>
              );
            })}
          </div>

          {/* Progress bars */}
          <div className="space-y-3">
            <div>
              <div className="flex items-center justify-between mb-1">
                <span className="text-xs font-medium text-slate-600">Taux de livraison</span>
                <span className="text-xs font-bold text-emerald-700">{deliveryRate}%</span>
              </div>
              <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                <div className="h-full bg-gradient-to-r from-emerald-500 to-teal-500 rounded-full transition-all" style={{ width: `${deliveryRate}%` }} />
              </div>
            </div>
            <div>
              <div className="flex items-center justify-between mb-1">
                <span className="text-xs font-medium text-slate-600">Taux de lecture</span>
                <span className="text-xs font-bold text-blue-700">{readRate}%</span>
              </div>
              <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                <div className="h-full bg-gradient-to-r from-blue-500 to-indigo-500 rounded-full transition-all" style={{ width: `${readRate}%` }} />
              </div>
            </div>
          </div>

          {/* Message */}
          <div className="bg-slate-50 rounded-xl p-4 border border-slate-100">
            <p className="text-sm text-slate-700 leading-relaxed">{broadcast.message}</p>
          </div>

          {/* Delivery list */}
          {deliveries.length > 0 && (
            <div>
              <h3 className="text-sm font-semibold text-slate-700 mb-2">Détail des livraisons</h3>
              <div className="space-y-2 max-h-48 overflow-y-auto">
                {deliveries.slice(0, 20).map(d => (
                  <div key={d.id} className="flex items-center justify-between py-2 px-3 bg-slate-50 rounded-xl border border-slate-100">
                    <div className="flex items-center gap-2">
                      <div className={`w-2 h-2 rounded-full ${d.status === 'read' ? 'bg-blue-500' : d.status === 'delivered' ? 'bg-emerald-500' : d.status === 'failed' ? 'bg-red-500' : 'bg-slate-300'}`} />
                      <span className="text-xs text-slate-600 capitalize">{d.recipient_role}</span>
                    </div>
                    <span className="text-xs text-slate-400">
                      {d.status === 'read' ? 'Lu' : d.status === 'delivered' ? 'Livré' : d.status === 'failed' ? 'Échec' : 'En attente'}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ─── Broadcast Card ───────────────────────────────────────────────────────────

interface BroadcastCardProps {
  broadcast: Broadcast;
  onViewDelivery: (b: Broadcast) => void;
  onCancel: (id: string) => void;
}

function BroadcastCard({ broadcast, onViewDelivery, onCancel }: BroadcastCardProps) {
  const typeCfg = typeConfig[broadcast.broadcast_type];
  const priorityCfg = priorityConfig[broadcast.priority];
  const statusCfg = statusConfig[broadcast.status];
  const TypeIcon = typeCfg.icon;
  const StatusIcon = statusCfg.icon;
  const deliveryRate = broadcast.total_recipients > 0 ? Math.round((broadcast.delivered_count / broadcast.total_recipients) * 100) : 0;
  const readRate = broadcast.delivered_count > 0 ? Math.round((broadcast.read_count / broadcast.delivered_count) * 100) : 0;

  const formatDate = (d: string | null) => {
    if (!d) return '—';
    return new Date(d).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  };

  return (
    <div className={`bg-white rounded-2xl border ${typeCfg.border} shadow-sm hover:shadow-md transition-all overflow-hidden`}>
      {/* Top stripe */}
      <div className={`h-1 bg-gradient-to-r ${typeCfg.gradient}`} />

      <div className="p-4">
        {/* Header row */}
        <div className="flex items-start gap-3 mb-3">
          <div className={`w-9 h-9 ${typeCfg.bg} rounded-xl flex items-center justify-center flex-shrink-0 mt-0.5`}>
            <TypeIcon className={`w-4.5 h-4.5 ${typeCfg.color}`} />
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap mb-0.5">
              <span className={`text-xs font-semibold px-2 py-0.5 rounded-full border ${priorityCfg.badge}`}>
                <span className={`inline-block w-1.5 h-1.5 rounded-full ${priorityCfg.dot} mr-1`} />
                {priorityCfg.label}
              </span>
              <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${statusCfg.bg} ${statusCfg.color} border ${statusCfg.border} flex items-center gap-1`}>
                <StatusIcon className="w-3 h-3" />
                {statusCfg.label}
              </span>
            </div>
            <h3 className="text-sm font-bold text-slate-800 leading-tight truncate">{broadcast.title}</h3>
          </div>
        </div>

        {/* Message preview */}
        <p className="text-xs text-slate-500 leading-relaxed mb-3 line-clamp-2">{broadcast.message}</p>

        {/* Recipients */}
        <div className="flex flex-wrap gap-1.5 mb-3">
          {broadcast.recipient_groups.map(g => {
            const cfg = recipientGroupConfig[g];
            const Icon = cfg.icon;
            return (
              <span key={g} className={`flex items-center gap-1 text-xs px-2 py-0.5 rounded-full ${cfg.bg} ${cfg.color} font-medium`}>
                <Icon className="w-3 h-3" />
                {cfg.label}
              </span>
            );
          })}
        </div>

        {/* Delivery stats (only for sent) */}
        {broadcast.status === 'sent' && broadcast.total_recipients > 0 && (
          <div className="bg-slate-50 rounded-xl p-3 mb-3 border border-slate-100">
            <div className="grid grid-cols-3 gap-2 text-center mb-2">
              <div>
                <div className="text-sm font-bold text-slate-700">{broadcast.total_recipients}</div>
                <div className="text-xs text-slate-400">Destinataires</div>
              </div>
              <div>
                <div className="text-sm font-bold text-emerald-700">{deliveryRate}%</div>
                <div className="text-xs text-slate-400">Livrés</div>
              </div>
              <div>
                <div className="text-sm font-bold text-blue-700">{readRate}%</div>
                <div className="text-xs text-slate-400">Lus</div>
              </div>
            </div>
            <div className="h-1.5 bg-slate-200 rounded-full overflow-hidden">
              <div className="h-full bg-gradient-to-r from-emerald-500 to-blue-500 rounded-full" style={{ width: `${deliveryRate}%` }} />
            </div>
          </div>
        )}

        {/* Scheduled info */}
        {broadcast.status === 'scheduled' && broadcast.scheduled_at && (
          <div className="flex items-center gap-2 bg-blue-50 rounded-xl px-3 py-2 mb-3 border border-blue-100">
            <Clock className="w-3.5 h-3.5 text-blue-600 flex-shrink-0" />
            <span className="text-xs text-blue-700 font-medium">Planifié : {formatDate(broadcast.scheduled_at)}</span>
          </div>
        )}

        {/* Footer */}
        <div className="flex items-center justify-between pt-2 border-t border-slate-100">
          <span className="text-xs text-slate-400">{formatDate(broadcast.sent_at || broadcast.created_at)}</span>
          <div className="flex items-center gap-2">
            {broadcast.status === 'sent' && (
              <button onClick={() => onViewDelivery(broadcast)}
                className="flex items-center gap-1.5 text-xs font-medium text-blue-700 hover:text-blue-800 bg-blue-50 hover:bg-blue-100 px-2.5 py-1.5 rounded-lg transition-colors min-h-[32px]">
                <BarChart2 className="w-3.5 h-3.5" />
                Suivi
              </button>
            )}
            {(broadcast.status === 'draft' || broadcast.status === 'scheduled') && (
              <button onClick={() => onCancel(broadcast.id)}
                className="flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-red-700 bg-slate-50 hover:bg-red-50 px-2.5 py-1.5 rounded-lg transition-colors min-h-[32px]">
                <XCircle className="w-3.5 h-3.5" />
                Annuler
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function FederationBroadcastCenter() {
  const { user } = useAuth();
  const supabase = createClient();

  const [broadcasts, setBroadcasts] = useState<Broadcast[]>([]);
  const [competitions, setCompetitions] = useState<{ id: string; name: string }[]>([]);
  const [deliveries, setDeliveries] = useState<DeliveryRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [showCompose, setShowCompose] = useState(false);
  const [selectedBroadcast, setSelectedBroadcast] = useState<Broadcast | null>(null);
  const [filterStatus, setFilterStatus] = useState<BroadcastStatus | 'all'>('all');
  const [filterType, setFilterType] = useState<BroadcastType | 'all'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [error, setError] = useState<string | null>(null);

  const fetchData = useCallback(async () => {
    try {
      setError(null);
      const [broadcastsRes, competitionsRes] = await Promise.all([
        supabase.from('federation_broadcasts').select('*').order('created_at', { ascending: false }).limit(100),
        supabase.from('competitions').select('id, name').order('name'),
      ]);

      if (broadcastsRes.error) throw broadcastsRes.error;
      setBroadcasts((broadcastsRes.data as Broadcast[]) || []);
      setCompetitions(competitionsRes.data || []);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erreur lors du chargement';
      setError(msg);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [supabase]);

  useEffect(() => { fetchData(); }, [fetchData]);

  const handleRefresh = () => { setRefreshing(true); fetchData(); };

  const handleSend = async (data: Partial<Broadcast>) => {
    const payload = {
      ...data,
      created_by: user?.id || null,
      total_recipients: 0,
      delivered_count: 0,
      read_count: 0,
      sent_at: data.status === 'sent' ? new Date().toISOString() : null,
    };
    const { error: insertError } = await supabase.from('federation_broadcasts').insert([payload]);
    if (insertError) throw insertError;
    await fetchData();
  };

  const handleCancel = async (id: string) => {
    await supabase.from('federation_broadcasts').update({ status: 'cancelled' }).eq('id', id);
    await fetchData();
  };

  const handleViewDelivery = async (broadcast: Broadcast) => {
    setSelectedBroadcast(broadcast);
    const { data } = await supabase.from('broadcast_deliveries').select('*').eq('broadcast_id', broadcast.id).limit(50);
    setDeliveries((data as DeliveryRecord[]) || []);
  };

  // Filtered broadcasts
  const filtered = broadcasts.filter(b => {
    if (filterStatus !== 'all' && b.status !== filterStatus) return false;
    if (filterType !== 'all' && b.broadcast_type !== filterType) return false;
    if (searchQuery && !b.title.toLowerCase().includes(searchQuery.toLowerCase()) && !b.message.toLowerCase().includes(searchQuery.toLowerCase())) return false;
    return true;
  });

  // KPI stats
  const stats = {
    total: broadcasts.length,
    sent: broadcasts.filter(b => b.status === 'sent').length,
    scheduled: broadcasts.filter(b => b.status === 'scheduled').length,
    drafts: broadcasts.filter(b => b.status === 'draft').length,
    totalRecipients: broadcasts.reduce((s, b) => s + (b.total_recipients || 0), 0),
    avgReadRate: (() => {
      const sentWithRecipients = broadcasts.filter(b => b.status === 'sent' && b.delivered_count > 0);
      if (!sentWithRecipients.length) return 0;
      return Math.round(sentWithRecipients.reduce((s, b) => s + (b.read_count / b.delivered_count) * 100, 0) / sentWithRecipients.length);
    })(),
  };

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />

      {/* Hero Banner */}
      <div className="bg-gradient-to-r from-red-700 via-red-600 to-rose-600 px-4 sm:px-6 lg:px-8 pt-6 pb-8">
        <div className="max-w-7xl mx-auto">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div className="flex items-center gap-4">
              <div className="w-12 h-12 bg-white/20 rounded-2xl flex items-center justify-center flex-shrink-0">
                <Megaphone className="w-6 h-6 text-white" />
              </div>
              <div>
                <h1 className="text-xl sm:text-2xl font-bold text-white">Centre de Diffusion Fédéral</h1>
                <p className="text-red-100 text-sm mt-0.5">Annonces, rappels et alertes — athlètes, coachs & staff</p>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <button onClick={handleRefresh} disabled={refreshing}
                className="flex items-center gap-2 px-4 py-2.5 bg-white/20 hover:bg-white/30 text-white rounded-xl text-sm font-medium transition-colors min-h-[44px]">
                <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
                <span className="hidden sm:inline">Actualiser</span>
              </button>
              <button onClick={() => setShowCompose(true)}
                className="flex items-center gap-2 px-5 py-2.5 bg-white text-red-700 rounded-xl text-sm font-bold hover:bg-red-50 transition-colors shadow-sm min-h-[44px]">
                <Plus className="w-4 h-4" />
                Nouvelle diffusion
              </button>
            </div>
          </div>

          {/* KPI strip */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 mt-6">
            {[
              { label: 'Total', value: stats.total, icon: Inbox, color: 'text-white' },
              { label: 'Envoyés', value: stats.sent, icon: Send, color: 'text-emerald-200' },
              { label: 'Planifiés', value: stats.scheduled, icon: Clock, color: 'text-blue-200' },
              { label: 'Brouillons', value: stats.drafts, icon: Archive, color: 'text-amber-200' },
              { label: 'Destinataires', value: stats.totalRecipients, icon: Users, color: 'text-rose-200' },
              { label: 'Taux lecture', value: `${stats.avgReadRate}%`, icon: TrendingUp, color: 'text-indigo-200' },
            ].map(s => {
              const Icon = s.icon;
              return (
                <div key={s.label} className="bg-white/15 rounded-xl p-3 text-center">
                  <Icon className={`w-4 h-4 ${s.color} mx-auto mb-1`} />
                  <div className="text-lg font-bold text-white">{s.value}</div>
                  <div className="text-xs text-red-100">{s.label}</div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
        {/* Filters */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 mb-6">
          <div className="flex flex-col sm:flex-row gap-3">
            {/* Search */}
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
              <input value={searchQuery} onChange={e => setSearchQuery(e.target.value)}
                placeholder="Rechercher une diffusion..."
                className="w-full pl-9 pr-4 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-sm focus:outline-none focus:ring-2 focus:ring-red-300 focus:bg-white" />
            </div>

            {/* Status filter */}
            <div className="flex items-center gap-2 overflow-x-auto pb-1 sm:pb-0">
              <Filter className="w-4 h-4 text-slate-400 flex-shrink-0" />
              {(['all', 'sent', 'scheduled', 'draft', 'cancelled'] as const).map(s => (
                <button key={s} onClick={() => setFilterStatus(s)}
                  className={`flex-shrink-0 px-3 py-1.5 rounded-xl text-xs font-medium transition-colors ${filterStatus === s ? 'bg-red-600 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}>
                  {s === 'all' ? 'Tous' : statusConfig[s as BroadcastStatus]?.label || s}
                </button>
              ))}
            </div>

            {/* Type filter */}
            <div className="flex items-center gap-2 overflow-x-auto pb-1 sm:pb-0">
              {(['all', 'announcement', 'reminder', 'alert', 'info'] as const).map(t => (
                <button key={t} onClick={() => setFilterType(t)}
                  className={`flex-shrink-0 px-3 py-1.5 rounded-xl text-xs font-medium transition-colors ${filterType === t ? 'bg-slate-700 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}>
                  {t === 'all' ? 'Tous types' : typeConfig[t as BroadcastType]?.label || t}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Error */}
        {error && (
          <div className="bg-red-50 border border-red-200 rounded-2xl p-4 mb-6 flex items-center gap-3">
            <AlertTriangle className="w-5 h-5 text-red-600 flex-shrink-0" />
            <p className="text-sm text-red-700">{error}</p>
          </div>
        )}

        {/* Loading */}
        {loading ? (
          <div className="flex items-center justify-center py-20">
            <div className="text-center">
              <Loader2 className="w-8 h-8 text-red-600 animate-spin mx-auto mb-3" />
              <p className="text-sm text-slate-500">Chargement des diffusions...</p>
            </div>
          </div>
        ) : filtered.length === 0 ? (
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-12 text-center">
            <div className="w-16 h-16 bg-red-50 rounded-2xl flex items-center justify-center mx-auto mb-4">
              <Megaphone className="w-8 h-8 text-red-400" />
            </div>
            <h3 className="text-base font-bold text-slate-700 mb-2">
              {broadcasts.length === 0 ? 'Aucune diffusion créée' : 'Aucun résultat'}
            </h3>
            <p className="text-sm text-slate-500 mb-5">
              {broadcasts.length === 0 ? 'Créez votre première annonce, rappel ou alerte.' : 'Modifiez vos filtres de recherche.'}
            </p>
            {broadcasts.length === 0 && (
              <button onClick={() => setShowCompose(true)}
                className="inline-flex items-center gap-2 px-5 py-2.5 bg-gradient-to-r from-red-700 to-rose-600 text-white rounded-xl text-sm font-semibold hover:from-red-800 hover:to-rose-700 transition-all shadow-sm min-h-[44px]">
                <Plus className="w-4 h-4" />
                Créer une diffusion
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {filtered.map(b => (
              <BroadcastCard key={b.id} broadcast={b} onViewDelivery={handleViewDelivery} onCancel={handleCancel} />
            ))}
          </div>
        )}
      </div>

      {/* Modals */}
      {showCompose && (
        <ComposeModal onClose={() => setShowCompose(false)} onSend={handleSend} competitions={competitions} />
      )}
      {selectedBroadcast && (
        <DeliveryModal broadcast={selectedBroadcast} deliveries={deliveries} onClose={() => setSelectedBroadcast(null)} />
      )}
    </div>
  );
}
