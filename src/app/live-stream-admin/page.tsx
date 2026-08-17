'use client';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { Video, Radio, Plus, Pencil, Trash2, Save, X, RefreshCw, AlertTriangle, CheckCircle2, Globe, ToggleLeft, ToggleRight, Search, Wifi, WifiOff, Activity, Monitor, Camera } from 'lucide-react';

// ─── Types ────────────────────────────────────────────────────────────────────

type Platform = 'youtube' | 'facebook' | 'custom';
type StreamQuality = 'SD' | 'HD' | 'FHD' | '4K';
type BroadcastEvent = { streamId: string; label: string; tatami: string; timestamp: string; type: 'start' | 'stop' | 'status' };

interface LiveStream {
  id: string;
  competition_id: string | null;
  competition_name: string;
  tatami_number: number;
  tatami_label: string;
  platform: Platform;
  stream_id: string;
  stream_label: string;
  is_live: boolean;
  is_enabled: boolean;
  viewer_count: number;
  stream_quality: StreamQuality;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

interface Competition {
  id: string;
  name: string;
  status: string;
}

interface StreamFormData {
  competition_id: string;
  competition_name: string;
  tatami_number: number;
  tatami_label: string;
  platform: Platform;
  stream_id: string;
  stream_label: string;
  is_enabled: boolean;
  stream_quality: StreamQuality;
  notes: string;
}

const defaultForm: StreamFormData = {
  competition_id: '',
  competition_name: '',
  tatami_number: 1,
  tatami_label: 'Tatami 1',
  platform: 'youtube',
  stream_id: '',
  stream_label: '',
  is_enabled: true,
  stream_quality: 'HD',
  notes: '',
};

// ─── Platform Icon ─────────────────────────────────────────────────────────────

function PlatformIcon({ platform, className }: { platform: Platform; className?: string }) {
  if (platform === 'youtube') {
    return (
      <svg className={className} viewBox="0 0 24 24" fill="currentColor">
        <path d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z" />
      </svg>
    );
  }
  if (platform === 'facebook') {
    return (
      <svg className={className} viewBox="0 0 24 24" fill="currentColor">
        <path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z" />
      </svg>
    );
  }
  return <Globe className={className} />;
}

// ─── Stats Card ────────────────────────────────────────────────────────────────

function StatCard({ label, value, sub, color }: { label: string; value: string | number; sub?: string; color: string }) {
  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-5 flex flex-col gap-1">
      <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider">{label}</span>
      <span className={`text-3xl font-bold ${color}`}>{value}</span>
      {sub && <span className="text-xs text-slate-400">{sub}</span>}
    </div>
  );
}

// ─── Broadcast Control Panel ───────────────────────────────────────────────────

function BroadcastControlPanel({
  streams,
  realtimeConnected,
  broadcastLog,
  onStreamStart,
  onStreamStop,
}: {
  streams: LiveStream[];
  realtimeConnected: boolean;
  broadcastLog: BroadcastEvent[];
  onStreamStart: (id: string) => void;
  onStreamStop: (id: string) => void;
}) {
  const liveStreams = streams.filter(s => s.is_live);
  const enabledStreams = streams.filter(s => s.is_enabled);

  return (
    <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden mb-6">
      {/* Panel Header */}
      <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 bg-gradient-to-r from-slate-50 to-white">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-red-600 flex items-center justify-center">
            <Activity size={16} className="text-white" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-slate-800">Panneau de Contrôle Broadcast</h2>
            <p className="text-xs text-slate-400">État en temps réel des diffusions</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {realtimeConnected ? (
            <span className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 text-emerald-700 text-xs font-semibold border border-emerald-200">
              <Wifi size={12} />
              Realtime connecté
            </span>
          ) : (
            <span className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-50 text-amber-700 text-xs font-semibold border border-amber-200">
              <WifiOff size={12} />
              Connexion…
            </span>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-0 divide-y lg:divide-y-0 lg:divide-x divide-slate-100">
        {/* Camera Feeds / Tatami Display */}
        <div className="p-5">
          <div className="flex items-center gap-2 mb-4">
            <Camera size={15} className="text-slate-400" />
            <span className="text-xs font-bold text-slate-600 uppercase tracking-wider">Flux Caméras — Tatamis</span>
          </div>
          {enabledStreams.length === 0 ? (
            <p className="text-xs text-slate-400 italic">Aucun flux activé</p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {enabledStreams.map(s => (
                <div
                  key={s.id}
                  className={`rounded-xl border p-3 transition-all ${s.is_live ? 'border-green-300 bg-green-50' : 'border-slate-200 bg-slate-50'}`}
                >
                  <div className="flex items-start justify-between gap-2 mb-2">
                    <div>
                      <p className="text-xs font-bold text-slate-700 leading-tight">{s.stream_label || s.tatami_label}</p>
                      <p className="text-xs text-slate-400">{s.tatami_label}</p>
                    </div>
                    <span className={`flex-shrink-0 flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-bold ${s.is_live ? 'bg-green-500 text-white' : 'bg-slate-200 text-slate-500'}`}>
                      <span className={`w-1.5 h-1.5 rounded-full ${s.is_live ? 'bg-white animate-pulse' : 'bg-slate-400'}`} />
                      {s.is_live ? 'LIVE' : 'OFF'}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <PlatformIcon platform={s.platform} className="w-3 h-3 text-slate-400" />
                    <span className="text-xs text-slate-400">{s.stream_quality}</span>
                    {s.viewer_count > 0 && (
                      <span className="ml-auto text-xs text-slate-500 font-medium">{s.viewer_count.toLocaleString('fr-FR')} spectateurs</span>
                    )}
                  </div>
                  {/* stream_start / stream_stop controls */}
                  <div className="flex gap-2 mt-2">
                    {!s.is_live ? (
                      <button
                        onClick={() => onStreamStart(s.id)}
                        className="flex-1 flex items-center justify-center gap-1 py-1.5 rounded-lg bg-green-600 hover:bg-green-700 text-white text-xs font-semibold transition-colors"
                      >
                        <Radio size={11} />
                        Démarrer
                      </button>
                    ) : (
                      <button
                        onClick={() => onStreamStop(s.id)}
                        className="flex-1 flex items-center justify-center gap-1 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold transition-colors"
                      >
                        <X size={11} />
                        Arrêter
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Broadcast Event Log */}
        <div className="p-5">
          <div className="flex items-center gap-2 mb-4">
            <Monitor size={15} className="text-slate-400" />
            <span className="text-xs font-bold text-slate-600 uppercase tracking-wider">Journal Broadcast Realtime</span>
            <span className="ml-auto text-xs text-slate-400">{broadcastLog.length} événement{broadcastLog.length !== 1 ? 's' : ''}</span>
          </div>
          {broadcastLog.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-8 gap-2 text-slate-300">
              <Activity size={24} />
              <p className="text-xs">En attente d'événements broadcast…</p>
            </div>
          ) : (
            <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
              {broadcastLog.map((evt, i) => (
                <div key={i} className={`flex items-start gap-2 p-2 rounded-lg text-xs ${evt.type === 'start' ? 'bg-green-50 border border-green-100' : evt.type === 'stop' ? 'bg-red-50 border border-red-100' : 'bg-blue-50 border border-blue-100'}`}>
                  <span className={`flex-shrink-0 w-2 h-2 rounded-full mt-0.5 ${evt.type === 'start' ? 'bg-green-500' : evt.type === 'stop' ? 'bg-red-500' : 'bg-blue-400'}`} />
                  <div className="flex-1 min-w-0">
                    <p className={`font-semibold truncate ${evt.type === 'start' ? 'text-green-700' : evt.type === 'stop' ? 'text-red-700' : 'text-blue-700'}`}>
                      {evt.type === 'start' ? '▶ stream_start' : evt.type === 'stop' ? '■ stream_stop' : '↻ stream_status'}
                    </p>
                    <p className="text-slate-500 truncate">{evt.label} — {evt.tatami}</p>
                  </div>
                  <span className="flex-shrink-0 text-slate-400 font-mono">{evt.timestamp}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Tatami Display Status Bar */}
      {streams.length > 0 && (
        <div className="px-5 py-3 border-t border-slate-100 bg-slate-50">
          <div className="flex items-center gap-2 mb-2">
            <Monitor size={13} className="text-slate-400" />
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Affichage Tatami</span>
          </div>
          <div className="flex flex-wrap gap-2">
            {streams.map(s => (
              <div
                key={s.id}
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium border ${
                  s.is_live
                    ? 'bg-green-100 border-green-300 text-green-800'
                    : s.is_enabled
                    ? 'bg-slate-100 border-slate-200 text-slate-600' :'bg-slate-50 border-slate-100 text-slate-400'
                }`}
              >
                <span className={`w-1.5 h-1.5 rounded-full ${s.is_live ? 'bg-green-500 animate-pulse' : s.is_enabled ? 'bg-slate-400' : 'bg-slate-300'}`} />
                {s.tatami_label}
                {s.is_live && <span className="text-green-600 font-bold">• LIVE</span>}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Stream Row ────────────────────────────────────────────────────────────────

function StreamRow({
  stream,
  onEdit,
  onDelete,
  onToggleLive,
  onToggleEnabled,
}: {
  stream: LiveStream;
  onEdit: (s: LiveStream) => void;
  onDelete: (id: string) => void;
  onToggleLive: (id: string, val: boolean) => void;
  onToggleEnabled: (id: string, val: boolean) => void;
}) {
  const platformColors: Record<Platform, string> = {
    youtube: 'bg-red-100 text-red-700',
    facebook: 'bg-blue-100 text-blue-700',
    custom: 'bg-slate-100 text-slate-600',
  };
  const platformLabels: Record<Platform, string> = {
    youtube: 'YouTube',
    facebook: 'Facebook',
    custom: 'Personnalisé',
  };

  return (
    <tr className="border-b border-slate-100 hover:bg-slate-50 transition-colors">
      <td className="px-4 py-3">
        <div className="flex flex-col">
          <span className="font-semibold text-slate-800 text-sm">{stream.stream_label || stream.tatami_label}</span>
          <span className="text-xs text-slate-400">{stream.competition_name}</span>
        </div>
      </td>
      <td className="px-4 py-3">
        <span className="text-sm text-slate-600 font-medium">{stream.tatami_label}</span>
      </td>
      <td className="px-4 py-3">
        <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold ${platformColors[stream.platform]}`}>
          <PlatformIcon platform={stream.platform} className="w-3 h-3" />
          {platformLabels[stream.platform]}
        </span>
      </td>
      <td className="px-4 py-3">
        <span className="text-xs font-mono text-slate-500 truncate max-w-[120px] block">
          {stream.stream_id || <span className="text-slate-300 italic">Non configuré</span>}
        </span>
      </td>
      <td className="px-4 py-3">
        <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-bold ${stream.stream_quality === 'FHD' || stream.stream_quality === '4K' ? 'bg-violet-100 text-violet-700' : 'bg-sky-100 text-sky-700'}`}>
          {stream.stream_quality}
        </span>
      </td>
      <td className="px-4 py-3">
        <button
          onClick={() => onToggleLive(stream.id, !stream.is_live)}
          className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold transition-all ${stream.is_live ? 'bg-green-500 text-white shadow-sm shadow-green-200' : 'bg-slate-100 text-slate-500 hover:bg-slate-200'}`}
        >
          <span className={`w-1.5 h-1.5 rounded-full ${stream.is_live ? 'bg-white animate-pulse' : 'bg-slate-400'}`} />
          {stream.is_live ? 'EN DIRECT' : 'Hors ligne'}
        </button>
      </td>
      <td className="px-4 py-3">
        <button
          onClick={() => onToggleEnabled(stream.id, !stream.is_enabled)}
          className="flex items-center gap-1 text-slate-500 hover:text-slate-700 transition-colors"
          title={stream.is_enabled ? 'Désactiver' : 'Activer'}
        >
          {stream.is_enabled
            ? <ToggleRight size={22} className="text-emerald-500" />
            : <ToggleLeft size={22} className="text-slate-400" />}
          <span className="text-xs">{stream.is_enabled ? 'Actif' : 'Inactif'}</span>
        </button>
      </td>
      <td className="px-4 py-3">
        <div className="flex items-center gap-1">
          <button
            onClick={() => onEdit(stream)}
            className="p-1.5 rounded-lg hover:bg-blue-50 text-slate-400 hover:text-blue-600 transition-colors"
            title="Modifier"
          >
            <Pencil size={15} />
          </button>
          <button
            onClick={() => onDelete(stream.id)}
            className="p-1.5 rounded-lg hover:bg-red-50 text-slate-400 hover:text-red-500 transition-colors"
            title="Supprimer"
          >
            <Trash2 size={15} />
          </button>
        </div>
      </td>
    </tr>
  );
}

// ─── Stream Form Modal ─────────────────────────────────────────────────────────

function StreamFormModal({
  open,
  form,
  competitions,
  editId,
  saving,
  onClose,
  onChange,
  onSave,
}: {
  open: boolean;
  form: StreamFormData;
  competitions: Competition[];
  editId: string | null;
  saving: boolean;
  onClose: () => void;
  onChange: (f: Partial<StreamFormData>) => void;
  onSave: () => void;
}) {
  if (!open) return null;

  const platformHelp: Record<Platform, string> = {
    youtube: 'ID vidéo YouTube (ex: dQw4w9WgXcQ)',
    facebook: 'URL complète de la vidéo Facebook Live',
    custom: 'URL complète de la source iframe',
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
          <h2 className="text-lg font-bold text-slate-800">
            {editId ? 'Modifier le flux' : 'Ajouter un flux'}
          </h2>
          <button onClick={onClose} className="p-2 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-slate-600 transition-colors">
            <X size={18} />
          </button>
        </div>
        <div className="px-6 py-5 flex flex-col gap-4">
          {/* Competition */}
          <div>
            <label className="block text-xs font-semibold text-slate-500 mb-1.5 uppercase tracking-wide">Compétition</label>
            {competitions.length > 0 ? (
              <select
                value={form.competition_id}
                onChange={e => {
                  const comp = competitions.find(c => c.id === e.target.value);
                  onChange({ competition_id: e.target.value, competition_name: comp?.name ?? '' });
                }}
                className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-400"
              >
                <option value="">— Sélectionner une compétition —</option>
                {competitions.map(c => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            ) : (
              <input
                type="text"
                value={form.competition_name}
                onChange={e => onChange({ competition_name: e.target.value })}
                placeholder="Nom de la compétition"
                className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-400"
              />
            )}
          </div>

          {/* Tatami */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-500 mb-1.5 uppercase tracking-wide">N° Tatami</label>
              <input
                type="number"
                min={1}
                value={form.tatami_number}
                onChange={e => onChange({ tatami_number: parseInt(e.target.value) || 1, tatami_label: `Tatami ${e.target.value}` })}
                className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-400"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-500 mb-1.5 uppercase tracking-wide">Label Tatami</label>
              <input
                type="text"
                value={form.tatami_label}
                onChange={e => onChange({ tatami_label: e.target.value })}
                placeholder="Tatami 1"
                className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-400"
              />
            </div>
          </div>

          {/* Label */}
          <div>
            <label className="block text-xs font-semibold text-slate-500 mb-1.5 uppercase tracking-wide">Label du flux</label>
            <input
              type="text"
              value={form.stream_label}
              onChange={e => onChange({ stream_label: e.target.value })}
              placeholder="ex: Tatami 1 — Kyorugi U18"
              className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-400"
            />
          </div>

          {/* Platform + Quality */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-500 mb-1.5 uppercase tracking-wide">Plateforme</label>
              <select
                value={form.platform}
                onChange={e => onChange({ platform: e.target.value as Platform })}
                className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-400"
              >
                <option value="youtube">YouTube</option>
                <option value="facebook">Facebook</option>
                <option value="custom">Personnalisé</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-500 mb-1.5 uppercase tracking-wide">Qualité</label>
              <select
                value={form.stream_quality}
                onChange={e => onChange({ stream_quality: e.target.value as StreamQuality })}
                className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-400"
              >
                <option value="SD">SD</option>
                <option value="HD">HD</option>
                <option value="FHD">Full HD</option>
                <option value="4K">4K</option>
              </select>
            </div>
          </div>

          {/* Stream ID */}
          <div>
            <label className="block text-xs font-semibold text-slate-500 mb-1.5 uppercase tracking-wide">
              Identifiant / URL du flux
            </label>
            <input
              type="text"
              value={form.stream_id}
              onChange={e => onChange({ stream_id: e.target.value })}
              placeholder={platformHelp[form.platform]}
              className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-400 font-mono"
            />
            <p className="text-xs text-slate-400 mt-1">{platformHelp[form.platform]}</p>
          </div>

          {/* Enabled */}
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => onChange({ is_enabled: !form.is_enabled })}
              className="flex items-center gap-2 text-sm font-medium text-slate-700"
            >
              {form.is_enabled
                ? <ToggleRight size={24} className="text-emerald-500" />
                : <ToggleLeft size={24} className="text-slate-400" />}
              {form.is_enabled ? 'Flux activé' : 'Flux désactivé'}
            </button>
          </div>

          {/* Notes */}
          <div>
            <label className="block text-xs font-semibold text-slate-500 mb-1.5 uppercase tracking-wide">Notes (optionnel)</label>
            <textarea
              value={form.notes}
              onChange={e => onChange({ notes: e.target.value })}
              rows={2}
              placeholder="Informations supplémentaires..."
              className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-400 resize-none"
            />
          </div>
        </div>
        <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-slate-100">
          <button
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-sm font-semibold text-slate-600 hover:bg-slate-100 transition-colors"
          >
            Annuler
          </button>
          <button
            onClick={onSave}
            disabled={saving}
            className="flex items-center gap-2 px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold transition-colors disabled:opacity-60"
          >
            {saving ? <RefreshCw size={14} className="animate-spin" /> : <Save size={14} />}
            {editId ? 'Enregistrer' : 'Ajouter'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Main Page ─────────────────────────────────────────────────────────────────

export default function LiveStreamAdminPage() {
  const supabase = createClient();

  const [streams, setStreams] = useState<LiveStream[]>([]);
  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [filterPlatform, setFilterPlatform] = useState<'all' | Platform>('all');
  const [filterStatus, setFilterStatus] = useState<'all' | 'live' | 'offline' | 'disabled'>('all');

  const [modalOpen, setModalOpen] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [form, setForm] = useState<StreamFormData>(defaultForm);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<{ msg: string; type: 'success' | 'error' } | null>(null);

  // ─── Realtime state ──────────────────────────────────────────────────────────
  const [realtimeConnected, setRealtimeConnected] = useState(false);
  const [broadcastLog, setBroadcastLog] = useState<BroadcastEvent[]>([]);
  const channelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);

  const showToast = (msg: string, type: 'success' | 'error' = 'success') => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 3000);
  };

  // ─── Broadcast event handlers ────────────────────────────────────────────────

  const handleStreamStart = useCallback((stream: LiveStream) => {
    const evt: BroadcastEvent = {
      streamId: stream.id,
      label: stream.stream_label || stream.tatami_label,
      tatami: stream.tatami_label,
      timestamp: new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
      type: 'start',
    };
    setBroadcastLog(prev => [evt, ...prev].slice(0, 50));
  }, []);

  const handleStreamStop = useCallback((stream: LiveStream) => {
    const evt: BroadcastEvent = {
      streamId: stream.id,
      label: stream.stream_label || stream.tatami_label,
      tatami: stream.tatami_label,
      timestamp: new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
      type: 'stop',
    };
    setBroadcastLog(prev => [evt, ...prev].slice(0, 50));
  }, []);

  const handleStreamStatus = useCallback((stream: LiveStream) => {
    const evt: BroadcastEvent = {
      streamId: stream.id,
      label: stream.stream_label || stream.tatami_label,
      tatami: stream.tatami_label,
      timestamp: new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
      type: 'status',
    };
    setBroadcastLog(prev => [evt, ...prev].slice(0, 50));
  }, []);

  const fetchData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [streamsResult, compsResult] = await Promise.all([
        supabase.from('live_streams').select('*').order('competition_name').order('tatami_number'),
        supabase.from('competitions').select('id, name, status').order('name'),
      ]);
      const streamsData = streamsResult.data;
      const streamsErr = streamsResult.error;
      const compsData = compsResult.data;
      if (streamsErr) throw streamsErr;
      setStreams(streamsData ?? []);
      setCompetitions(compsData ?? []);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Erreur de chargement');
    } finally {
      setLoading(false);
    }
  }, [supabase]);

  useEffect(() => { fetchData(); }, [fetchData]);

  // ─── Supabase Realtime subscription ─────────────────────────────────────────
  useEffect(() => {
    const channel = supabase
      .channel('live_streams_broadcast')
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'live_streams' },
        (payload) => {
          const newStream = payload.new as LiveStream;
          setStreams(prev => {
            const exists = prev.some(s => s.id === newStream.id);
            return exists ? prev : [...prev, newStream].sort((a, b) =>
              a.competition_name.localeCompare(b.competition_name) || a.tatami_number - b.tatami_number
            );
          });
          handleStreamStatus(newStream);
        }
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'live_streams' },
        (payload) => {
          const updated = payload.new as LiveStream;
          const previous = payload.old as Partial<LiveStream>;

          setStreams(prev => prev.map(s => s.id === updated.id ? updated : s));

          // Dispatch to specific handler based on is_live transition
          if (previous.is_live === false && updated.is_live === true) {
            // stream_start: flux passé de hors-ligne à EN DIRECT
            handleStreamStart(updated);
          } else if (previous.is_live === true && updated.is_live === false) {
            // stream_stop: flux passé de EN DIRECT à hors-ligne
            handleStreamStop(updated);
          } else {
            // stream_status: toute autre mise à jour (qualité, enabled, viewer_count…)
            handleStreamStatus(updated);
          }
        }
      )
      .on(
        'postgres_changes',
        { event: 'DELETE', schema: 'public', table: 'live_streams' },
        (payload) => {
          const deleted = payload.old as Partial<LiveStream>;
          if (deleted.id) {
            setStreams(prev => prev.filter(s => s.id !== deleted.id));
          }
        }
      )
      .subscribe((status) => {
        setRealtimeConnected(status === 'SUBSCRIBED');
      });

    channelRef.current = channel;

    return () => {
      supabase.removeChannel(channel);
      channelRef.current = null;
      setRealtimeConnected(false);
    };
  }, [supabase, handleStreamStart, handleStreamStop, handleStreamStatus]);

  // ─── Manual stream_start / stream_stop from control panel ───────────────────

  const handleManualStreamStart = async (id: string) => {
    const { error: err } = await supabase.from('live_streams').update({ is_live: true }).eq('id', id);
    if (err) { showToast(err.message, 'error'); return; }
    // Realtime will pick up the change and call handleStreamStart
  };

  const handleManualStreamStop = async (id: string) => {
    const { error: err } = await supabase.from('live_streams').update({ is_live: false }).eq('id', id);
    if (err) { showToast(err.message, 'error'); return; }
    // Realtime will pick up the change and call handleStreamStop
  };

  const openAdd = () => {
    setEditId(null);
    setForm(defaultForm);
    setModalOpen(true);
  };

  const openEdit = (s: LiveStream) => {
    setEditId(s.id);
    setForm({
      competition_id: s.competition_id ?? '',
      competition_name: s.competition_name,
      tatami_number: s.tatami_number,
      tatami_label: s.tatami_label,
      platform: s.platform,
      stream_id: s.stream_id,
      stream_label: s.stream_label,
      is_enabled: s.is_enabled,
      stream_quality: s.stream_quality,
      notes: s.notes ?? '',
    });
    setModalOpen(true);
  };

  const handleSave = async () => {
    if (!form.competition_name.trim()) { showToast('Le nom de la compétition est requis', 'error'); return; }
    setSaving(true);
    try {
      const payload = {
        competition_id: form.competition_id || null,
        competition_name: form.competition_name,
        tatami_number: form.tatami_number,
        tatami_label: form.tatami_label,
        platform: form.platform,
        stream_id: form.stream_id,
        stream_label: form.stream_label,
        is_enabled: form.is_enabled,
        stream_quality: form.stream_quality,
        notes: form.notes || null,
      };
      if (editId) {
        const { error: err } = await supabase.from('live_streams').update(payload).eq('id', editId);
        if (err) throw err;
        showToast('Flux mis à jour');
      } else {
        const { error: err } = await supabase.from('live_streams').insert({ ...payload, is_live: false, viewer_count: 0 });
        if (err) throw err;
        showToast('Flux ajouté');
      }
      setModalOpen(false);
      // Realtime will update the list automatically; no need to refetch
    } catch (e: unknown) {
      showToast(e instanceof Error ? e.message : 'Erreur lors de la sauvegarde', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm('Supprimer ce flux ?')) return;
    const { error: err } = await supabase.from('live_streams').delete().eq('id', id);
    if (err) { showToast(err.message, 'error'); return; }
    showToast('Flux supprimé');
    // Realtime DELETE event will remove from state
  };

  const handleToggleLive = async (id: string, val: boolean) => {
    const { error: err } = await supabase.from('live_streams').update({ is_live: val }).eq('id', id);
    if (err) { showToast(err.message, 'error'); return; }
    // Realtime UPDATE will handle state update + dispatch to stream_start/stream_stop
    showToast(val ? 'Flux mis EN DIRECT' : 'Flux passé hors ligne');
  };

  const handleToggleEnabled = async (id: string, val: boolean) => {
    const { error: err } = await supabase.from('live_streams').update({ is_enabled: val }).eq('id', id);
    if (err) { showToast(err.message, 'error'); return; }
    // Realtime UPDATE will handle state update + dispatch to stream_status
    showToast(val ? 'Flux activé' : 'Flux désactivé');
  };

  // ─── Filtered streams ──────────────────────────────────────────────────────
  const filtered = streams.filter(s => {
    const q = search.toLowerCase();
    const matchSearch = !q || s.stream_label.toLowerCase().includes(q) || s.competition_name.toLowerCase().includes(q) || s.tatami_label.toLowerCase().includes(q);
    const matchPlatform = filterPlatform === 'all' || s.platform === filterPlatform;
    const matchStatus =
      filterStatus === 'all' ? true :
      filterStatus === 'live' ? s.is_live :
      filterStatus === 'offline' ? (!s.is_live && s.is_enabled) :
      !s.is_enabled;
    return matchSearch && matchPlatform && matchStatus;
  });

  // ─── Stats ─────────────────────────────────────────────────────────────────
  const totalLive = streams.filter(s => s.is_live).length;
  const totalEnabled = streams.filter(s => s.is_enabled).length;
  const totalViewers = streams.reduce((acc, s) => acc + (s.viewer_count ?? 0), 0);
  const totalConfigured = streams.filter(s => s.stream_id.trim() !== '').length;

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />

      {/* Toast */}
      {toast && (
        <div className={`fixed top-20 right-6 z-50 flex items-center gap-2 px-4 py-3 rounded-xl shadow-lg text-sm font-semibold transition-all ${toast.type === 'success' ? 'bg-emerald-600 text-white' : 'bg-red-600 text-white'}`}>
          {toast.type === 'success' ? <CheckCircle2 size={16} /> : <AlertTriangle size={16} />}
          {toast.msg}
        </div>
      )}

      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-8">
          <div>
            <div className="flex items-center gap-3 mb-1">
              <div className="w-10 h-10 rounded-xl bg-red-600 flex items-center justify-center">
                <Radio size={20} className="text-white" />
              </div>
              <h1 className="text-2xl font-bold text-slate-800">Gestion des Diffusions en Direct</h1>
            </div>
            <p className="text-sm text-slate-500 ml-13">Configurez, activez et surveillez les flux live par compétition et tatami</p>
          </div>
          <div className="flex items-center gap-3">
            <button
              onClick={fetchData}
              className="flex items-center gap-2 px-4 py-2 rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 text-sm font-semibold transition-colors"
            >
              <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
              Actualiser
            </button>
            <button
              onClick={openAdd}
              className="flex items-center gap-2 px-5 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-sm font-semibold transition-colors shadow-sm"
            >
              <Plus size={16} />
              Ajouter un flux
            </button>
          </div>
        </div>

        {/* Stats */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-8">
          <StatCard label="En direct" value={totalLive} sub="flux actifs" color="text-green-600" />
          <StatCard label="Flux activés" value={totalEnabled} sub={`sur ${streams.length} total`} color="text-blue-600" />
          <StatCard label="Configurés" value={totalConfigured} sub="avec ID/URL" color="text-violet-600" />
          <StatCard label="Spectateurs" value={totalViewers.toLocaleString('fr-FR')} sub="total estimé" color="text-amber-600" />
        </div>

        {/* Broadcast Control Panel — Realtime */}
        {!loading && (
          <BroadcastControlPanel
            streams={streams}
            realtimeConnected={realtimeConnected}
            broadcastLog={broadcastLog}
            onStreamStart={handleManualStreamStart}
            onStreamStop={handleManualStreamStop}
          />
        )}

        {/* Filters */}
        <div className="bg-white rounded-2xl border border-slate-200 p-4 mb-6 flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Rechercher par flux, compétition, tatami…"
              className="w-full pl-9 pr-4 py-2 border border-slate-200 rounded-xl text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-400"
            />
          </div>
          <select
            value={filterPlatform}
            onChange={e => setFilterPlatform(e.target.value as 'all' | Platform)}
            className="border border-slate-200 rounded-xl px-3 py-2 text-sm text-slate-600 focus:outline-none focus:ring-2 focus:ring-blue-500/30 bg-white"
          >
            <option value="all">Toutes plateformes</option>
            <option value="youtube">YouTube</option>
            <option value="facebook">Facebook</option>
            <option value="custom">Personnalisé</option>
          </select>
          <select
            value={filterStatus}
            onChange={e => setFilterStatus(e.target.value as 'all' | 'live' | 'offline' | 'disabled')}
            className="border border-slate-200 rounded-xl px-3 py-2 text-sm text-slate-600 focus:outline-none focus:ring-2 focus:ring-blue-500/30 bg-white"
          >
            <option value="all">Tous statuts</option>
            <option value="live">En direct</option>
            <option value="offline">Hors ligne</option>
            <option value="disabled">Désactivés</option>
          </select>
        </div>

        {/* Table */}
        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
          {loading ? (
            <div className="flex items-center justify-center py-20 gap-3 text-slate-400">
              <RefreshCw size={20} className="animate-spin" />
              <span className="text-sm">Chargement des flux…</span>
            </div>
          ) : error ? (
            <div className="flex items-center justify-center py-20 gap-3 text-red-500">
              <AlertTriangle size={20} />
              <span className="text-sm">{error}</span>
            </div>
          ) : filtered.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-20 gap-3 text-slate-400">
              <Video size={36} className="text-slate-300" />
              <span className="text-sm font-medium">Aucun flux trouvé</span>
              <button onClick={openAdd} className="text-xs text-blue-600 hover:underline">Ajouter un premier flux</button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left">
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50">
                    {['Flux / Compétition', 'Tatami', 'Plateforme', 'ID / URL', 'Qualité', 'Statut Live', 'Activé', 'Actions'].map(h => (
                      <th key={h} className="px-4 py-3 text-xs font-semibold text-slate-400 uppercase tracking-wider whitespace-nowrap">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {filtered.map(s => (
                    <StreamRow
                      key={s.id}
                      stream={s}
                      onEdit={openEdit}
                      onDelete={handleDelete}
                      onToggleLive={handleToggleLive}
                      onToggleEnabled={handleToggleEnabled}
                    />
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Footer count */}
        {!loading && !error && filtered.length > 0 && (
          <p className="text-xs text-slate-400 mt-3 text-right">
            {filtered.length} flux affiché{filtered.length > 1 ? 's' : ''} sur {streams.length} total
          </p>
        )}
      </div>

      {/* Modal */}
      <StreamFormModal
        open={modalOpen}
        form={form}
        competitions={competitions}
        editId={editId}
        saving={saving}
        onClose={() => setModalOpen(false)}
        onChange={partial => setForm(prev => ({ ...prev, ...partial }))}
        onSave={handleSave}
      />
    </div>
  );
}
