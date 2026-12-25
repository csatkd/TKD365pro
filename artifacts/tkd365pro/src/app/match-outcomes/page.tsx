'use client';
import { withStandardFooterText } from '@/lib/footerBranding';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { COUNTRY_PROFILE } from '@/lib/countryProfile';
import { Trophy, Plus, FileText, Search, X, Save, CheckCircle2, Clock, AlertCircle, Pencil, Trash2, RefreshCw, Medal, FileSpreadsheet } from 'lucide-react';

// ─── Types ────────────────────────────────────────────────────────────────────
type WinnerSide = 'red' | 'blue' | 'draw';
type MatchStatus = 'pending' | 'in_progress' | 'completed';
type EventType = 'Kyorugi' | 'Poomsae';

interface Competition {
  id: string;
  name: string;
  type: string;
  status: string;
  date_start: string;
  city: string;
}

interface MatchOutcome {
  id: string;
  round_id: string;
  match_number: number;
  athlete_red_name: string;
  athlete_blue_name: string;
  athlete_red_club: string;
  athlete_blue_club: string;
  score_red: number;
  score_blue: number;
  penalties_red: number;
  penalties_blue: number;
  winner_side: WinnerSide | null;
  notes: string;
  created_at: string;
  // joined
  category?: string;
  stage?: string;
  event_type?: EventType;
  competition_name?: string;
  competition_id?: string;
}

interface MatchRound {
  id: string;
  competition_id: string;
  event_type: EventType;
  category: string;
  stage: string;
  round_number: number;
  status: MatchStatus;
}

const stageLabels: Record<string, string> = {
  poules: 'Poules',
  quarts: 'Quarts de finale',
  demis: 'Demi-finales',
  finale: 'Finale',
  petite_finale: 'Petite finale',
};

const winnerColors: Record<string, string> = {
  red: 'bg-red-100 text-red-700',
  blue: 'bg-blue-100 text-blue-700',
  draw: 'bg-gray-100 text-gray-600',
};

const winnerLabels: Record<string, string> = {
  red: 'Rouge',
  blue: 'Bleu',
  draw: 'Nul',
};

const statusConfig: Record<MatchStatus, { label: string; color: string; icon: React.ReactNode }> = {
  pending: { label: 'En attente', color: 'bg-navy-100 text-navy-600', icon: <Clock size={12} /> },
  in_progress: { label: 'En cours', color: 'bg-amber-100 text-amber-700', icon: <AlertCircle size={12} /> },
  completed: { label: 'Terminé', color: 'bg-green-100 text-green-700', icon: <CheckCircle2 size={12} /> },
};

// ─── Main Component ───────────────────────────────────────────────────────────
export default function MatchOutcomesPage() {
  const supabase = createClient();
  const { toasts, addToast, removeToast } = useToast();

  // Data
  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [rounds, setRounds] = useState<MatchRound[]>([]);
  const [outcomes, setOutcomes] = useState<MatchOutcome[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // Filters
  const [filterCompetition, setFilterCompetition] = useState('');
  const [filterEventType, setFilterEventType] = useState<EventType | ''>('');
  const [filterCategory, setFilterCategory] = useState('');
  const [filterWinner, setFilterWinner] = useState('');
  const [searchQuery, setSearchQuery] = useState('');

  // Modal
  const [showModal, setShowModal] = useState(false);
  const [editingOutcome, setEditingOutcome] = useState<MatchOutcome | null>(null);
  const [selectedRoundId, setSelectedRoundId] = useState('');

  // Form
  const emptyForm = {
    competition_id: '',
    round_id: '',
    match_number: 1,
    athlete_red_name: '',
    athlete_blue_name: '',
    athlete_red_club: '',
    athlete_blue_club: '',
    score_red: 0,
    score_blue: 0,
    penalties_red: 0,
    penalties_blue: 0,
    winner_side: '' as WinnerSide | '',
    notes: '',
  };
  const [form, setForm] = useState(emptyForm);
  const [formRounds, setFormRounds] = useState<MatchRound[]>([]);

  // ─── Fetch ──────────────────────────────────────────────────────────────────
  const fetchCompetitions = useCallback(async () => {
    const { data } = await supabase
      .from('competitions')
      .select('id, name, type:comp_type, status, date_start, city')
      .order('date_start', { ascending: false });
    if (data) setCompetitions(data);
  }, [supabase]);

  const fetchOutcomes = useCallback(async () => {
    setLoading(true);
    const { data, error } = await supabase
      .from('match_scores')
      .select(`
        *,
        match_rounds!inner(
          id, competition_id, event_type, category, stage, round_number, status,
          competitions!inner(id, name))`)
      .order('created_at', { ascending: false });

    if (!error && data) {
      const mapped: MatchOutcome[] = data.map((row: any) => ({
        id: row.id,
        round_id: row.round_id,
        match_number: row.match_number,
        athlete_red_name: row.athlete_red_name,
        athlete_blue_name: row.athlete_blue_name,
        athlete_red_club: row.athlete_red_club || '',
        athlete_blue_club: row.athlete_blue_club || '',
        score_red: row.score_red,
        score_blue: row.score_blue,
        penalties_red: row.penalties_red,
        penalties_blue: row.penalties_blue,
        winner_side: row.winner_side || null,
        notes: row.notes || '',
        created_at: row.created_at,
        category: row.match_rounds?.category,
        stage: row.match_rounds?.stage,
        event_type: row.match_rounds?.event_type,
        competition_name: row.match_rounds?.competitions?.name,
        competition_id: row.match_rounds?.competition_id,
      }));
      setOutcomes(mapped);
    }
    setLoading(false);
  }, [supabase]);

  const fetchRoundsForCompetition = useCallback(async (competitionId: string) => {
    if (!competitionId) { setFormRounds([]); return; }
    const { data } = await supabase
      .from('match_rounds')
      .select('*')
      .eq('competition_id', competitionId)
      .order('event_type')
      .order('category');
    if (data) setFormRounds(data);
  }, [supabase]);

  useEffect(() => { fetchCompetitions(); fetchOutcomes(); }, [fetchCompetitions, fetchOutcomes]);
  useEffect(() => { fetchRoundsForCompetition(form.competition_id); }, [form.competition_id, fetchRoundsForCompetition]);

  // ─── Filtered outcomes ──────────────────────────────────────────────────────
  const filtered = outcomes.filter((o) => {
    if (filterCompetition && o.competition_id !== filterCompetition) return false;
    if (filterEventType && o.event_type !== filterEventType) return false;
    if (filterCategory && o.category !== filterCategory) return false;
    if (filterWinner && o.winner_side !== filterWinner) return false;
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      if (
        !o.athlete_red_name.toLowerCase().includes(q) &&
        !o.athlete_blue_name.toLowerCase().includes(q) &&
        !o.athlete_red_club?.toLowerCase().includes(q) &&
        !o.athlete_blue_club?.toLowerCase().includes(q) &&
        !o.competition_name?.toLowerCase().includes(q)
      ) return false;
    }
    return true;
  });

  const categories = [...new Set(outcomes.map((o) => o.category).filter(Boolean))];

  // ─── Save ───────────────────────────────────────────────────────────────────
  const handleSave = async () => {
    if (!form.round_id) { addToast('Veuillez sélectionner un round', 'error'); return; }
    if (!form.athlete_red_name.trim() || !form.athlete_blue_name.trim()) {
      addToast('Veuillez saisir les noms des deux athlètes', 'error'); return;
    }
    setSaving(true);
    const payload = {
      round_id: form.round_id,
      match_number: form.match_number,
      athlete_red_name: form.athlete_red_name.trim(),
      athlete_blue_name: form.athlete_blue_name.trim(),
      athlete_red_club: form.athlete_red_club.trim() || null,
      athlete_blue_club: form.athlete_blue_club.trim() || null,
      score_red: Number(form.score_red),
      score_blue: Number(form.score_blue),
      penalties_red: Number(form.penalties_red),
      penalties_blue: Number(form.penalties_blue),
      winner_side: form.winner_side || null,
      notes: form.notes.trim() || null,
    };

    let saveError;
    if (editingOutcome) {
      const { error } = await supabase.from('match_scores').update(payload).eq('id', editingOutcome.id);
      saveError = error;
    } else {
      const { error } = await supabase.from('match_scores').insert(payload);
      saveError = error;
    }
    setSaving(false);
    if (saveError) { addToast('Erreur lors de la sauvegarde', 'error'); return; }
    addToast(editingOutcome ? 'Résultat mis à jour' : 'Résultat enregistré', 'success');
    setShowModal(false);
    setEditingOutcome(null);
    setForm(emptyForm);
    fetchOutcomes();
  };

  const handleEdit = (outcome: MatchOutcome) => {
    setEditingOutcome(outcome);
    setForm({
      competition_id: outcome.competition_id || '',
      round_id: outcome.round_id,
      match_number: outcome.match_number,
      athlete_red_name: outcome.athlete_red_name,
      athlete_blue_name: outcome.athlete_blue_name,
      athlete_red_club: outcome.athlete_red_club || '',
      athlete_blue_club: outcome.athlete_blue_club || '',
      score_red: outcome.score_red,
      score_blue: outcome.score_blue,
      penalties_red: outcome.penalties_red,
      penalties_blue: outcome.penalties_blue,
      winner_side: outcome.winner_side || '',
      notes: outcome.notes || '',
    });
    setShowModal(true);
  };

  const handleDelete = async (id: string) => {
    if (!confirm('Supprimer ce résultat ?')) return;
    const { error } = await supabase.from('match_scores').delete().eq('id', id);
    if (error) { addToast('Erreur lors de la suppression', 'error'); return; }
    addToast('Résultat supprimé', 'success');
    fetchOutcomes();
  };

  // ─── Export CSV ─────────────────────────────────────────────────────────────
  const exportCSV = () => {
    const headers = [
      'Compétition', 'Type', 'Catégorie', 'Phase', 'Match #',
      'Athlète Rouge', 'Club Rouge', 'Score Rouge', 'Pénalités Rouge',
      'Athlète Bleu', 'Club Bleu', 'Score Bleu', 'Pénalités Bleu',
      'Vainqueur', 'Notes', 'Date'
    ];
    const rows = filtered.map((o) => [
      o.competition_name || '',
      o.event_type || '',
      o.category || '',
      stageLabels[o.stage || ''] || o.stage || '',
      o.match_number,
      o.athlete_red_name,
      o.athlete_red_club || '',
      o.score_red,
      o.penalties_red,
      o.athlete_blue_name,
      o.athlete_blue_club || '',
      o.score_blue,
      o.penalties_blue,
      o.winner_side ? winnerLabels[o.winner_side] : 'N/A',
      o.notes || '',
      new Date(o.created_at).toLocaleDateString('fr-FR'),
    ]);

    const csvContent = [headers, ...rows]
      .map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(','))
      .join('\n');

    const blob = new Blob(['\uFEFF' + csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `resultats-matchs-${new Date().toISOString().split('T')[0]}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    addToast('Export CSV téléchargé', 'success');
  };

  // ─── Export PDF ─────────────────────────────────────────────────────────────
  const exportPDF = () => {
    const printWindow = window.open('', '_blank');
    if (!printWindow) { addToast('Impossible d\'ouvrir la fenêtre d\'impression', 'error'); return; }

    const tableRows = filtered.map((o) => `
      <tr>
        <td>${o.competition_name || '-'}</td>
        <td>${o.event_type || '-'}</td>
        <td>${o.category || '-'}</td>
        <td>${stageLabels[o.stage || ''] || o.stage || '-'}</td>
        <td style="text-align:center">${o.match_number}</td>
        <td>${o.athlete_red_name}<br/><small>${o.athlete_red_club || ''}</small></td>
        <td style="text-align:center;color:#dc2626;font-weight:bold">${o.score_red}</td>
        <td>${o.athlete_blue_name}<br/><small>${o.athlete_blue_club || ''}</small></td>
        <td style="text-align:center;color:#2563eb;font-weight:bold">${o.score_blue}</td>
        <td style="text-align:center">
          ${o.winner_side
            ? `<span style="padding:2px 8px;border-radius:4px;font-size:11px;font-weight:bold;background:${o.winner_side === 'red' ? '#fee2e2' : o.winner_side === 'blue' ? '#dbeafe' : '#f3f4f6'};color:${o.winner_side === 'red' ? '#dc2626' : o.winner_side === 'blue' ? '#2563eb' : '#6b7280'}">${winnerLabels[o.winner_side]}</span>`
            : '-'}
        </td>
        <td>${o.notes || '-'}</td>
      </tr>
    `).join('');

    printWindow.document.write(`
      <!DOCTYPE html>
      <html lang="fr">
      <head>
        <meta charset="UTF-8"/>
        <title>Résultats des Matchs — TKD365 pro</title>
        <style>
          body { font-family: Arial, sans-serif; font-size: 11px; color: #1e293b; margin: 20px; }
          h1 { font-size: 18px; color: #1e293b; margin-bottom: 4px; }
          .subtitle { color: #64748b; font-size: 12px; margin-bottom: 16px; text-align: center; }
          table { width: 100%; border-collapse: collapse; }
          th { background: #f1f5f9; padding: 8px 6px; text-align: left; font-size: 10px; text-transform: uppercase; letter-spacing: 0.5px; border-bottom: 2px solid #e2e8f0; }
          td { padding: 7px 6px; border-bottom: 1px solid #f1f5f9; vertical-align: top; }
          tr:nth-child(even) td { background: #f8fafc; }
          small { color: #94a3b8; font-size: 10px; }
          .footer { margin-top: 20px; font-size: 10px; color: #94a3b8; text-align: center; }
          @media print { body { margin: 10px; } }
        </style>
      </head>
      <body>
        <h1>🥋 Résultats des Matchs</h1>
        <p class="subtitle">TKD365 pro — Exporté le ${new Date().toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' })} — ${filtered.length} résultat(s)</p>
        <table>
          <thead>
            <tr>
              <th>Compétition</th>
              <th>Type</th>
              <th>Catégorie</th>
              <th>Phase</th>
              <th>#</th>
              <th>Athlète Rouge</th>
              <th>Score R</th>
              <th>Athlète Bleu</th>
              <th>Score B</th>
              <th>Vainqueur</th>
              <th>Notes</th>
            </tr>
          </thead>
          <tbody>${tableRows}</tbody>
        </table>
        <div class="footer">${withStandardFooterText(COUNTRY_PROFILE.federation.name)}</div>
        <script>window.onload = () => { window.print(); }</script>
      </body>
      </html>
    `);
    printWindow.document.close();
    addToast('Fenêtre d\'impression ouverte', 'success');
  };

  // ─── KPIs ───────────────────────────────────────────────────────────────────
  const totalMatches = filtered.length;
  const completedMatches = filtered.filter((o) => o.winner_side).length;
  const pendingMatches = filtered.filter((o) => !o.winner_side).length;
  const uniqueCategories = new Set(filtered.map((o) => o.category)).size;

  // ─── Render ─────────────────────────────────────────────────────────────────
  return (
    <div className="min-h-screen bg-navy-50/30">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <main className="max-w-screen-2xl mx-auto px-4 lg:px-8 xl:px-10 2xl:px-16 py-8">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-8">
          <div>
            <div className="flex items-center gap-3 mb-1">
              <div className="w-10 h-10 rounded-xl gradient-orange flex items-center justify-center">
                <Trophy size={20} className="text-white" />
              </div>
              <div>
                <h1 className="text-2xl font-display font-800 text-navy-900">Résultats des Matchs</h1>
                <p className="text-sm text-navy-500">Enregistrement des résultats par le staff fédéral</p>
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <button
              onClick={exportCSV}
              className="flex items-center gap-2 px-4 py-2 rounded-lg border border-green-200 bg-green-50 text-green-700 text-sm font-600 hover:bg-green-100 transition-all"
            >
              <FileSpreadsheet size={15} />
              Export CSV
            </button>
            <button
              onClick={exportPDF}
              className="flex items-center gap-2 px-4 py-2 rounded-lg border border-red-200 bg-red-50 text-red-700 text-sm font-600 hover:bg-red-100 transition-all"
            >
              <FileText size={15} />
              Export PDF
            </button>
            <button
              onClick={() => { setEditingOutcome(null); setForm(emptyForm); setShowModal(true); }}
              className="flex items-center gap-2 px-4 py-2 rounded-lg gradient-orange text-white text-sm font-600 hover:opacity-90 transition-all active:scale-95"
            >
              <Plus size={15} />
              Nouveau résultat
            </button>
          </div>
        </div>

        {/* KPI Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 mb-6">
          {[
            { label: 'Total matchs', value: totalMatches, icon: <Trophy size={18} />, color: 'text-primary-600 bg-primary-50' },
            { label: 'Résultats enregistrés', value: completedMatches, icon: <CheckCircle2 size={18} />, color: 'text-green-600 bg-green-50' },
            { label: 'En attente', value: pendingMatches, icon: <Clock size={18} />, color: 'text-amber-600 bg-amber-50' },
            { label: 'Catégories', value: uniqueCategories, icon: <Medal size={18} />, color: 'text-blue-600 bg-blue-50' },
          ].map((kpi, i) => (
            <div key={i} className="bg-white rounded-xl border border-navy-100 p-3 sm:p-4 card-shadow-sm">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-600 text-navy-500 uppercase tracking-wide leading-snug">{kpi.label}</span>
                <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${kpi.color}`}>{kpi.icon}</div>
              </div>
              <p className="text-xl sm:text-2xl font-display font-800 text-navy-900">{kpi.value}</p>
            </div>
          ))}
        </div>

        {/* Filters */}
        <div className="bg-white rounded-xl border border-navy-100 p-4 mb-6 card-shadow-sm">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:flex lg:flex-wrap gap-3 items-start lg:items-center">
            <div className="relative sm:col-span-2 lg:flex-1 lg:min-w-[200px]">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
              <input
                type="text"
                placeholder="Rechercher un athlète, club..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-9 pr-3 py-2.5 text-sm border border-navy-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-300 min-h-[44px]"
              />
            </div>
            <select
              value={filterCompetition}
              onChange={(e) => setFilterCompetition(e.target.value)}
              className="w-full px-3 py-2.5 text-sm border border-navy-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white min-h-[44px]"
            >
              <option value="">Toutes les compétitions</option>
              {competitions.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
            <select
              value={filterEventType}
              onChange={(e) => setFilterEventType(e.target.value as EventType | '')}
              className="w-full px-3 py-2.5 text-sm border border-navy-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white min-h-[44px]"
            >
              <option value="">Tous les types</option>
              <option value="Kyorugi">Kyorugi</option>
              <option value="Poomsae">Poomsae</option>
            </select>
            <select
              value={filterCategory}
              onChange={(e) => setFilterCategory(e.target.value)}
              className="w-full px-3 py-2.5 text-sm border border-navy-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white min-h-[44px]"
            >
              <option value="">Toutes les catégories</option>
              {categories.map((cat) => (
                <option key={cat} value={cat}>{cat}</option>
              ))}
            </select>
            <select
              value={filterWinner}
              onChange={(e) => setFilterWinner(e.target.value)}
              className="w-full px-3 py-2.5 text-sm border border-navy-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white min-h-[44px]"
            >
              <option value="">Tous les résultats</option>
              <option value="red">Vainqueur Rouge</option>
              <option value="blue">Vainqueur Bleu</option>
              <option value="draw">Nul</option>
            </select>
            <div className="flex gap-2 sm:col-span-2 lg:col-span-1">
              {(filterCompetition || filterEventType || filterCategory || filterWinner || searchQuery) && (
                <button
                  onClick={() => { setFilterCompetition(''); setFilterEventType(''); setFilterCategory(''); setFilterWinner(''); setSearchQuery(''); }}
                  className="flex items-center gap-1.5 px-3 py-2.5 text-sm text-navy-500 hover:text-navy-700 border border-navy-200 rounded-lg hover:bg-navy-50 transition-all min-h-[44px]"
                >
                  <X size={13} /> Réinitialiser
                </button>
              )}
              <button
                onClick={fetchOutcomes}
                className="p-2.5 rounded-lg border border-navy-200 text-navy-500 hover:bg-navy-50 transition-all min-h-[44px] min-w-[44px] flex items-center justify-center"
                title="Actualiser"
              >
                <RefreshCw size={15} />
              </button>
            </div>
          </div>
        </div>

        {/* Table */}
        <div className="bg-white rounded-xl border border-navy-100 card-shadow-sm overflow-hidden">
          <div className="px-4 sm:px-5 py-4 border-b border-navy-100 flex items-center justify-between">
            <h2 className="text-sm font-700 text-navy-800">
              Résultats enregistrés
              <span className="ml-2 px-2 py-0.5 bg-navy-100 text-navy-600 text-xs rounded-full">{filtered.length}</span>
            </h2>
          </div>

          {loading ? (
            <div className="flex items-center justify-center py-16">
              <div className="w-8 h-8 border-2 border-primary-500 border-t-transparent rounded-full animate-spin" />
            </div>
          ) : filtered.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 text-center">
              <Trophy size={40} className="text-navy-200 mb-3" />
              <p className="text-navy-500 font-500">Aucun résultat trouvé</p>
              <p className="text-navy-400 text-sm mt-1">Enregistrez le premier résultat de match</p>
            </div>
          ) : (
            <div className="overflow-x-auto -webkit-overflow-scrolling-touch">
              <table className="w-full text-sm min-w-[700px]">
                <thead>
                  <tr className="bg-navy-50/60">
                    <th className="px-4 py-3 text-left text-xs font-700 text-navy-500 uppercase tracking-wide">Compétition</th>
                    <th className="px-4 py-3 text-left text-xs font-700 text-navy-500 uppercase tracking-wide">Catégorie / Phase</th>
                    <th className="px-4 py-3 text-left text-xs font-700 text-navy-500 uppercase tracking-wide">#</th>
                    <th className="px-4 py-3 text-left text-xs font-700 text-navy-500 uppercase tracking-wide">Athlète Rouge</th>
                    <th className="px-4 py-3 text-center text-xs font-700 text-navy-500 uppercase tracking-wide">Score</th>
                    <th className="px-4 py-3 text-left text-xs font-700 text-navy-500 uppercase tracking-wide">Athlète Bleu</th>
                    <th className="px-4 py-3 text-center text-xs font-700 text-navy-500 uppercase tracking-wide">Vainqueur</th>
                    <th className="px-4 py-3 text-right text-xs font-700 text-navy-500 uppercase tracking-wide">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-navy-50">
                  {filtered.map((outcome) => (
                    <tr key={outcome.id} className="hover:bg-navy-50/40 active:bg-navy-50/60 transition-colors">
                      <td className="px-4 py-3">
                        <p className="font-600 text-navy-800 text-xs">{outcome.competition_name || '—'}</p>
                        <span className="text-xs text-navy-400">{outcome.event_type}</span>
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-600 text-navy-700 text-xs">{outcome.category || '—'}</p>
                        <span className="text-xs text-navy-400">{stageLabels[outcome.stage || ''] || outcome.stage || '—'}</span>
                      </td>
                      <td className="px-4 py-3 text-navy-600 font-600 text-xs">{outcome.match_number}</td>
                      <td className="px-4 py-3">
                        <p className="font-600 text-navy-800">{outcome.athlete_red_name}</p>
                        {outcome.athlete_red_club && <p className="text-xs text-navy-400">{outcome.athlete_red_club}</p>}
                      </td>
                      <td className="px-4 py-3 text-center">
                        <div className="flex items-center justify-center gap-1.5">
                          <span className="text-base font-800 text-red-600">{outcome.score_red}</span>
                          <span className="text-navy-300 font-400">—</span>
                          <span className="text-base font-800 text-blue-600">{outcome.score_blue}</span>
                        </div>
                        {(outcome.penalties_red > 0 || outcome.penalties_blue > 0) && (
                          <p className="text-xs text-navy-400 mt-0.5">
                            Pén: <span className="text-red-500">{outcome.penalties_red}</span> / <span className="text-blue-500">{outcome.penalties_blue}</span>
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-600 text-navy-800">{outcome.athlete_blue_name}</p>
                        {outcome.athlete_blue_club && <p className="text-xs text-navy-400">{outcome.athlete_blue_club}</p>}
                      </td>
                      <td className="px-4 py-3 text-center">
                        {outcome.winner_side ? (
                          <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-700 ${winnerColors[outcome.winner_side]}`}>
                            <Trophy size={10} />
                            {winnerLabels[outcome.winner_side]}
                          </span>
                        ) : (
                          <span className="text-xs text-navy-400">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            onClick={() => handleEdit(outcome)}
                            className="p-1.5 rounded-lg text-navy-400 hover:text-primary-600 hover:bg-primary-50 transition-all"
                            title="Modifier"
                          >
                            <Pencil size={14} />
                          </button>
                          <button
                            onClick={() => handleDelete(outcome.id)}
                            className="p-1.5 rounded-lg text-navy-400 hover:text-red-600 hover:bg-red-50 transition-all"
                            title="Supprimer"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </main>

      {/* Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-navy-900/50 backdrop-blur-sm">
          <div className="bg-white rounded-2xl border border-navy-100 card-shadow-lg w-full max-w-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between p-5 border-b border-navy-100">
              <h3 className="text-base font-700 text-navy-900">
                {editingOutcome ? 'Modifier le résultat' : 'Enregistrer un résultat'}
              </h3>
              <button
                onClick={() => { setShowModal(false); setEditingOutcome(null); setForm(emptyForm); }}
                className="p-1.5 rounded-lg hover:bg-navy-100 text-navy-400 transition-all"
              >
                <X size={16} />
              </button>
            </div>

            <div className="p-5 space-y-4">
              {/* Competition + Round */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-600 text-navy-600 mb-1.5">Compétition *</label>
                  <select
                    value={form.competition_id}
                    onChange={(e) => setForm({ ...form, competition_id: e.target.value, round_id: '' })}
                    className="w-full px-3 py-2 text-sm border border-navy-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white"
                  >
                    <option value="">Sélectionner...</option>
                    {competitions.map((c) => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-600 text-navy-600 mb-1.5">Round / Catégorie *</label>
                  <select
                    value={form.round_id}
                    onChange={(e) => setForm({ ...form, round_id: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-navy-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white"
                    disabled={!form.competition_id}
                  >
                    <option value="">Sélectionner un round...</option>
                    {formRounds.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.event_type} — {r.category} — {stageLabels[r.stage] || r.stage}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5">Numéro de match</label>
                <input
                  type="number"
                  min={1}
                  value={form.match_number}
                  onChange={(e) => setForm({ ...form, match_number: Number(e.target.value) })}
                  className="w-24 px-3 py-2 text-sm border border-navy-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-300"
                />
              </div>

              {/* Athletes */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-3">
                  <h4 className="text-xs font-700 text-red-600 uppercase tracking-wide flex items-center gap-1.5">
                    <span className="w-3 h-3 rounded-full bg-red-500 inline-block" /> Athlète Rouge
                  </h4>
                  <div>
                    <label className="block text-xs font-600 text-navy-600 mb-1">Nom *</label>
                    <input
                      type="text"
                      value={form.athlete_red_name}
                      onChange={(e) => setForm({ ...form, athlete_red_name: e.target.value })}
                      placeholder="Nom complet"
                      className="w-full px-3 py-2 text-sm border border-navy-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-300"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-600 text-navy-600 mb-1">Club</label>
                    <input
                      type="text"
                      value={form.athlete_red_club}
                      onChange={(e) => setForm({ ...form, athlete_red_club: e.target.value })}
                      placeholder="Nom du club"
                      className="w-full px-3 py-2 text-sm border border-navy-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-300"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-xs font-600 text-navy-600 mb-1">Score</label>
                      <input
                        type="number"
                        min={0}
                        value={form.score_red}
                        onChange={(e) => setForm({ ...form, score_red: Number(e.target.value) })}
                        className="w-full px-3 py-2 text-sm border border-navy-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-300"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-600 text-navy-600 mb-1">Pénalités</label>
                      <input
                        type="number"
                        min={0}
                        value={form.penalties_red}
                        onChange={(e) => setForm({ ...form, penalties_red: Number(e.target.value) })}
                        className="w-full px-3 py-2 text-sm border border-navy-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-300"
                      />
                    </div>
                  </div>
                </div>

                <div className="space-y-3">
                  <h4 className="text-xs font-700 text-blue-600 uppercase tracking-wide flex items-center gap-1.5">
                    <span className="w-3 h-3 rounded-full bg-blue-500 inline-block" /> Athlète Bleu
                  </h4>
                  <div>
                    <label className="block text-xs font-600 text-navy-600 mb-1">Nom *</label>
                    <input
                      type="text"
                      value={form.athlete_blue_name}
                      onChange={(e) => setForm({ ...form, athlete_blue_name: e.target.value })}
                      placeholder="Nom complet"
                      className="w-full px-3 py-2 text-sm border border-navy-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-300"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-600 text-navy-600 mb-1">Club</label>
                    <input
                      type="text"
                      value={form.athlete_blue_club}
                      onChange={(e) => setForm({ ...form, athlete_blue_club: e.target.value })}
                      placeholder="Nom du club"
                      className="w-full px-3 py-2 text-sm border border-navy-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-300"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-xs font-600 text-navy-600 mb-1">Score</label>
                      <input
                        type="number"
                        min={0}
                        value={form.score_blue}
                        onChange={(e) => setForm({ ...form, score_blue: Number(e.target.value) })}
                        className="w-full px-3 py-2 text-sm border border-navy-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-300"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-600 text-navy-600 mb-1">Pénalités</label>
                      <input
                        type="number"
                        min={0}
                        value={form.penalties_blue}
                        onChange={(e) => setForm({ ...form, penalties_blue: Number(e.target.value) })}
                        className="w-full px-3 py-2 text-sm border border-navy-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-300"
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Winner */}
              <div>
                <label className="block text-xs font-600 text-navy-600 mb-2">Vainqueur</label>
                <div className="flex gap-3">
                  {(['red', 'blue', 'draw', ''] as const).map((side) => (
                    <button
                      key={side}
                      type="button"
                      onClick={() => setForm({ ...form, winner_side: side })}
                      className={`flex-1 py-2 rounded-lg text-sm font-600 border transition-all ${
                        form.winner_side === side
                          ? side === 'red' ? 'bg-red-500 text-white border-red-500'
                            : side === 'blue' ? 'bg-blue-500 text-white border-blue-500'
                            : side === 'draw'? 'bg-gray-500 text-white border-gray-500' : 'bg-navy-100 text-navy-700 border-navy-200' :'bg-white text-navy-500 border-navy-200 hover:bg-navy-50'
                      }`}
                    >
                      {side === 'red' ? '🔴 Rouge' : side === 'blue' ? '🔵 Bleu' : side === 'draw' ? '🤝 Nul' : '— Non défini'}
                    </button>
                  ))}
                </div>
              </div>

              {/* Notes */}
              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5">Notes</label>
                <textarea
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  placeholder="Observations, incidents..."
                  rows={2}
                  className="w-full px-3 py-2 text-sm border border-navy-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-300 resize-none"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 p-5 border-t border-navy-100">
              <button
                onClick={() => { setShowModal(false); setEditingOutcome(null); setForm(emptyForm); }}
                className="px-4 py-2 rounded-lg border border-navy-200 text-navy-600 text-sm font-600 hover:bg-navy-50 transition-all"
              >
                Annuler
              </button>
              <button
                onClick={handleSave}
                disabled={saving}
                className="flex items-center gap-2 px-5 py-2 rounded-lg gradient-orange text-white text-sm font-600 hover:opacity-90 transition-all active:scale-95 disabled:opacity-60"
              >
                {saving ? <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" /> : <Save size={14} />}
                {editingOutcome ? 'Mettre à jour' : 'Enregistrer'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
