'use client';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import TopBar from '@/components/TopBar';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import CompetitionWorkflowBanner from '@/components/CompetitionWorkflowBanner';
import Link from '@/lib/next-compat/link';
import { useRouter } from '@/lib/next-compat/navigation';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { Trophy, Medal, Star, RefreshCw, Download, Bell, BellRing, ChevronDown, Search, Minus, CheckCircle2, AlertCircle, Users, Swords, X, Send, Crown, ArrowUp, ArrowDown, Loader2, Globe } from 'lucide-react';

// ─── Types ────────────────────────────────────────────────────────────────────
interface Competition {
  id: string;
  name: string;
  comp_type: string;
  date_start: string;
  date_end: string | null;
  city: string | null;
  status: string;
}

interface CompetitionResult {
  id: string;
  competition_id: string;
  category_name: string;
  event_type: 'Kyorugi' | 'Poomsae';
  athlete_id: string | null;
  athlete_name: string;
  athlete_club: string | null;
  final_rank: number;
  medal: 'gold' | 'silver' | 'bronze' | null;
  total_score: number | null;
  ranking_points_awarded: number;
  ranking_delta: number;
  previous_rank: number | null;
  new_rank: number | null;
  notification_sent: boolean;
  notes: string | null;
  created_at: string;
}

interface CategoryStanding {
  category_name: string;
  event_type: 'Kyorugi' | 'Poomsae';
  results: CompetitionResult[];
}

interface NotificationPayload {
  athlete_name: string;
  athlete_id: string | null;
  medal: string | null;
  final_rank: number;
  category_name: string;
  competition_name: string;
  ranking_delta: number;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────
const MEDAL_CONFIG = {
  gold:   { label: 'Or',     icon: '🥇', bg: 'bg-yellow-50', border: 'border-yellow-300', text: 'text-yellow-700', badge: 'bg-yellow-100 text-yellow-800' },
  silver: { label: 'Argent', icon: '🥈', bg: 'bg-slate-50',  border: 'border-slate-300',  text: 'text-slate-600',  badge: 'bg-slate-100 text-slate-700' },
  bronze: { label: 'Bronze', icon: '🥉', bg: 'bg-orange-50', border: 'border-orange-300', text: 'text-orange-700', badge: 'bg-orange-100 text-orange-800' },
};

const RANK_SUFFIX = (n: number) => {
  if (n === 1) return 'er';
  return 'ème';
};

function RankDelta({ delta }: { delta: number }) {
  if (delta === 0) return <span className="flex items-center gap-1 text-slate-400 text-xs"><Minus className="w-3 h-3" />—</span>;
  if (delta > 0) return <span className="flex items-center gap-1 text-emerald-600 text-xs font-semibold"><ArrowUp className="w-3 h-3" />+{delta}</span>;
  return <span className="flex items-center gap-1 text-red-500 text-xs font-semibold"><ArrowDown className="w-3 h-3" />{delta}</span>;
}

// ─── PDF Export (real jsPDF) ──────────────────────────────────────────────────
async function exportToPDF(competition: Competition, standings: CategoryStanding[]) {
  const { jsPDF } = await import('jspdf');
  const autoTable = (await import('jspdf-autotable')).default;

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();

  // ── Header ──
  doc.setFillColor(30, 58, 95); // navy
  doc.rect(0, 0, pageW, 32, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(18);
  doc.setFont('helvetica', 'bold');
  doc.text('RÉSULTATS FINAUX — TAEKWONDO', pageW / 2, 13, { align: 'center' });
  doc.setFontSize(11);
  doc.setFont('helvetica', 'normal');
  doc.text(competition.name, pageW / 2, 21, { align: 'center' });
  doc.setFontSize(9);
  const dateStr = new Date(competition.date_start).toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' });
  doc.text(`${dateStr}${competition.city ? ' — ' + competition.city : ''}`, pageW / 2, 28, { align: 'center' });

  // ── Medal summary bar ──
  const gold = standings.flatMap((c) => c.results).filter((r) => r.medal === 'gold').length;
  const silver = standings.flatMap((c) => c.results).filter((r) => r.medal === 'silver').length;
  const bronze = standings.flatMap((c) => c.results).filter((r) => r.medal === 'bronze').length;
  const total = standings.flatMap((c) => c.results).length;

  doc.setFillColor(248, 250, 252);
  doc.rect(10, 36, pageW - 20, 14, 'F');
  doc.setTextColor(30, 58, 95);
  doc.setFontSize(9);
  doc.setFont('helvetica', 'bold');
  doc.text(`Athlètes classés: ${total}   🥇 Or: ${gold}   🥈 Argent: ${silver}   🥉 Bronze: ${bronze}`, 15, 45);

  let yPos = 56;

  standings.forEach((cat) => {
    // Category header
    if (yPos > 260) {
      doc.addPage();
      yPos = 20;
    }

    doc.setFillColor(192, 57, 43); // red accent
    doc.rect(10, yPos - 5, pageW - 20, 8, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(10);
    doc.setFont('helvetica', 'bold');
    doc.text(`${cat.category_name}  (${cat.event_type})`, 14, yPos);
    yPos += 6;

    // Results table
    const tableData = cat.results.map((r) => {
      const medalIcon = r.medal === 'gold' ? '🥇' : r.medal === 'silver' ? '🥈' : r.medal === 'bronze' ? '🥉' : '';
      const delta = r.ranking_delta > 0 ? `+${r.ranking_delta}` : `${r.ranking_delta}`;
      return [
        `${r.final_rank}${r.final_rank === 1 ? 'er' : 'ème'}`,
        `${medalIcon} ${r.athlete_name}`,
        r.athlete_club ?? '—',
        String(r.ranking_points_awarded),
        delta,
      ];
    });

    autoTable(doc, {
      startY: yPos,
      head: [['Rang', 'Athlète', 'Club', 'Points', 'Δ Ranking']],
      body: tableData,
      theme: 'striped',
      headStyles: { fillColor: [30, 58, 95], textColor: 255, fontStyle: 'bold', fontSize: 8 },
      bodyStyles: { fontSize: 8, textColor: [30, 41, 59] },
      columnStyles: {
        0: { cellWidth: 15, halign: 'center' },
        1: { cellWidth: 65 },
        2: { cellWidth: 55 },
        3: { cellWidth: 20, halign: 'center' },
        4: { cellWidth: 20, halign: 'center' },
      },
      margin: { left: 10, right: 10 },
      alternateRowStyles: { fillColor: [248, 250, 252] },
    });

    yPos = (doc as any).lastAutoTable.finalY + 8;
  });

  // ── Footer ──
  const pageCount = doc.getNumberOfPages();
  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i);
    doc.setFontSize(8);
    doc.setTextColor(148, 163, 184);
    doc.setFont('helvetica', 'normal');
    doc.text(
      `Généré le ${new Date().toLocaleString('fr-FR')} — TKD365 Plateforme Fédérale`,
      10,
      doc.internal.pageSize.getHeight() - 8
    );
    doc.text(`Page ${i} / ${pageCount}`, pageW - 10, doc.internal.pageSize.getHeight() - 8, { align: 'right' });
  }

  doc.save(`resultats_${competition.name.replace(/\s+/g, '_')}_${competition.date_start}.pdf`);
}

// ─── Main Component ───────────────────────────────────────────────────────────
export default function CompetitionResultsPage() {
  const supabase = createClient();
  const { user } = useAuth();
  const { toasts, addToast, removeToast } = useToast();

  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [selectedComp, setSelectedComp] = useState<string>('');
  const [standings, setStandings] = useState<CategoryStanding[]>([]);
  const [loading, setLoading] = useState(false);
  const [notifying, setNotifying] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterEvent, setFilterEvent] = useState<'all' | 'Kyorugi' | 'Poomsae'>('all');
  const [expandedCategories, setExpandedCategories] = useState<Set<string>>(new Set());
  const [notifiedIds, setNotifiedIds] = useState<Set<string>>(new Set());
  const [showNotifyModal, setShowNotifyModal] = useState(false);
  const [pendingNotifications, setPendingNotifications] = useState<NotificationPayload[]>([]);
  const [activeComp, setActiveComp] = useState<Competition | null>(null);
  const [publishing, setPublishing] = useState(false);
  const [publishSuccess, setPublishSuccess] = useState(false);
  const router = useRouter();

  // ── Fetch competitions ──────────────────────────────────────────────────────
  const fetchCompetitions = useCallback(async () => {
    const { data } = await supabase
      .from('competitions')
      .select('id, name, comp_type, date_start, date_end, city, status')
      .order('date_start', { ascending: false })
      .limit(50);
    if (data) setCompetitions(data as Competition[]);
  }, []);

  // ── Fetch results ───────────────────────────────────────────────────────────
  const fetchResults = useCallback(async (compId: string) => {
    setLoading(true);
    const { data, error } = await supabase
      .from('competition_final_results')
      .select('*')
      .eq('competition_id', compId)
      .order('category_name')
      .order('final_rank');

    if (error) {
      addToast('Erreur lors du chargement des résultats', 'error');
      setLoading(false);
      return;
    }

    const results = (data ?? []) as CompetitionResult[];

    // Group by category
    const grouped: Record<string, CategoryStanding> = {};
    results.forEach((r) => {
      const key = `${r.category_name}__${r.event_type}`;
      if (!grouped[key]) {
        grouped[key] = { category_name: r.category_name, event_type: r.event_type, results: [] };
      }
      grouped[key].results.push(r);
    });

    const cats = Object.values(grouped);
    setStandings(cats);
    // Auto-expand all categories
    setExpandedCategories(new Set(cats.map((c) => `${c.category_name}__${c.event_type}`)));
    setLoading(false);
  }, []);

  useEffect(() => { fetchCompetitions(); }, [fetchCompetitions]);

  useEffect(() => {
    if (selectedComp) {
      const comp = competitions.find((c) => c.id === selectedComp) ?? null;
      setActiveComp(comp);
      fetchResults(selectedComp);
    } else {
      setStandings([]);
      setActiveComp(null);
    }
  }, [selectedComp, competitions, fetchResults]);

  // ── Filtered standings ──────────────────────────────────────────────────────
  const filteredStandings = standings.filter((cat) => {
    const matchEvent = filterEvent === 'all' || cat.event_type === filterEvent;
    const matchSearch = searchQuery === '' ||
      cat.category_name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      cat.results.some((r) => r.athlete_name.toLowerCase().includes(searchQuery.toLowerCase()));
    return matchEvent && matchSearch;
  });

  // ── Medal summary ───────────────────────────────────────────────────────────
  const medalSummary = standings.reduce(
    (acc, cat) => {
      cat.results.forEach((r) => {
        if (r.medal === 'gold') acc.gold++;
        else if (r.medal === 'silver') acc.silver++;
        else if (r.medal === 'bronze') acc.bronze++;
      });
      return acc;
    },
    { gold: 0, silver: 0, bronze: 0 }
  );

  const totalAthletes = standings.reduce((acc, cat) => acc + cat.results.length, 0);

  // ── Toggle category expand ──────────────────────────────────────────────────
  const toggleCategory = (key: string) => {
    setExpandedCategories((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  // ── Prepare notifications ───────────────────────────────────────────────────
  const prepareNotifications = () => {
    if (!activeComp) return;
    const unnotified: NotificationPayload[] = [];
    standings.forEach((cat) => {
      cat.results.forEach((r) => {
        if (!r.notification_sent && !notifiedIds.has(r.id)) {
          unnotified.push({
            athlete_name: r.athlete_name,
            athlete_id: r.athlete_id,
            medal: r.medal,
            final_rank: r.final_rank,
            category_name: r.category_name,
            competition_name: activeComp.name,
            ranking_delta: r.ranking_delta,
          });
        }
      });
    });
    setPendingNotifications(unnotified);
    setShowNotifyModal(true);
  };

  // ── Send notifications ──────────────────────────────────────────────────────
  const sendNotifications = async () => {
    if (!activeComp || pendingNotifications.length === 0) return;
    setNotifying(true);

    try {
      // Insert notifications into the notifications table
      const notifRows = pendingNotifications.map((n) => ({
        user_id: n.athlete_id,
        title: n.medal
          ? `🏅 Médaille ${n.medal === 'gold' ? "d'Or" : n.medal === 'silver' ? "d'Argent" : 'de Bronze'} — ${n.competition_name}`
          : `Résultats — ${n.competition_name}`,
        message: `Catégorie ${n.category_name} : ${n.final_rank}${RANK_SUFFIX(n.final_rank)} place. Points classement: ${n.ranking_delta > 0 ? '+' : ''}${n.ranking_delta}`,
        type: n.medal ? 'achievement' : 'info',
        is_read: false,
        created_at: new Date().toISOString(),
      }));

      // Only insert rows where user_id is not null
      const validRows = notifRows.filter((r) => r.user_id !== null);
      if (validRows.length > 0) {
        await supabase.from('notifications').insert(validRows);
      }

      // Mark results as notified in DB
      const resultIds = standings
        .flatMap((cat) => cat.results)
        .filter((r) => pendingNotifications.some((n) => n.athlete_name === r.athlete_name && n.category_name === r.category_name))
        .map((r) => r.id);

      if (resultIds.length > 0) {
        await supabase
          .from('competition_final_results')
          .update({ notification_sent: true })
          .in('id', resultIds);
      }

      // Track locally
      setNotifiedIds((prev) => {
        const next = new Set(prev);
        standings.flatMap((c) => c.results).forEach((r) => {
          if (pendingNotifications.some((n) => n.athlete_name === r.athlete_name && n.category_name === r.category_name)) {
            next.add(r.id);
          }
        });
        return next;
      });

      addToast(`${pendingNotifications.length} notification(s) envoyée(s) avec succès`, 'success');
      setShowNotifyModal(false);
      setPendingNotifications([]);
      if (selectedComp) fetchResults(selectedComp);
    } catch {
      addToast('Erreur lors de l\'envoi des notifications', 'error');
    } finally {
      setNotifying(false);
    }
  };

  // ── PDF Export ──────────────────────────────────────────────────────────────
  const handleExportPDF = () => {
    if (!activeComp || standings.length === 0) return;
    exportToPDF(activeComp, filteredStandings);
    addToast('Export PDF généré avec succès', 'success');
  };

  // ─── Auto-publish results to federation + notify athletes & clubs ────────────
  const publishToFederation = async () => {
    if (!activeComp || standings.length === 0) return;
    setPublishing(true);
    try {
      const res = await fetch('/api/competition/auto-publish', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          competition_id: activeComp.id,
          published_by: user?.id,
        }),
      });

      const data = await res.json();

      if (!res.ok || !data.success) {
        throw new Error(data.error ?? 'Erreur lors de la publication');
      }

      setPublishSuccess(true);
      addToast(
        `✅ Résultats publiés — ${data.athletes_notified} athlète(s) et ${data.clubs_notified} club(s) notifié(s)`,
        'success'
      );

      // Redirect to federation-results-publisher after short delay
      setTimeout(() => {
        router.push('/federation-results-publisher');
      }, 1800);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Erreur inconnue';
      addToast(`Erreur : ${message}`, 'error');
    } finally {
      setPublishing(false);
    }
  };

  // ─── Render ────────────────────────────────────────────────────────────────
  return (
    <div className="min-h-screen bg-slate-50 font-[DM_Sans,sans-serif]">
      <TopBar />
      <CompetitionWorkflowBanner
        currentStep="results"
        completedSteps={['enrollment', 'validation', 'draws', 'tatami', 'scoring']}
        showNextStep={false}
      />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      {/* ── Header ─────────────────────────────────────────────────────────── */}
      <div className="bg-white border-b border-slate-200 sticky top-0 z-10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-amber-400 to-orange-500 flex items-center justify-center shadow-sm">
                <Trophy className="w-5 h-5 text-white" />
              </div>
              <div>
                <h1 className="text-lg font-bold text-slate-900 leading-tight">Résultats Finaux</h1>
                <p className="text-xs text-slate-500">Classements, médailles & mises à jour du ranking</p>
              </div>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              {activeComp && standings.length > 0 && (
                <>
                  <button
                    onClick={publishToFederation}
                    disabled={publishing || publishSuccess}
                    className="flex items-center gap-2 px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-medium transition-colors disabled:opacity-60"
                  >
                    {publishing ? (
                      <><Loader2 className="w-4 h-4 animate-spin" />Publication…</>
                    ) : publishSuccess ? (
                      <><CheckCircle2 className="w-4 h-4" />Publié ✓</>
                    ) : (
                      <><Globe className="w-4 h-4" />Publier à la Fédération</>
                    )}
                  </button>
                  <button
                    onClick={prepareNotifications}
                    className="flex items-center gap-2 px-3 py-2 rounded-lg bg-violet-600 hover:bg-violet-700 text-white text-sm font-medium transition-colors"
                  >
                    <BellRing className="w-4 h-4" />
                    Notifier les athlètes
                  </button>
                  <button
                    onClick={handleExportPDF}
                    className="flex items-center gap-2 px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-900 text-white text-sm font-medium transition-colors"
                  >
                    <Download className="w-4 h-4" />
                    Exporter PDF
                  </button>
                  <Link
                    href="/federation-results-publisher"
                    className="flex items-center gap-2 px-3 py-2 rounded-lg bg-amber-500 hover:bg-amber-600 text-white text-sm font-medium transition-colors"
                  >
                    <Star className="w-4 h-4" />
                    Éditeur Fédéral →
                  </Link>
                </>
              )}
            </div>
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6">

        {/* ── Competition Selector ──────────────────────────────────────────── */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
          <label className="block text-sm font-semibold text-slate-700 mb-2">Sélectionner une compétition</label>
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <select
                value={selectedComp}
                onChange={(e) => setSelectedComp(e.target.value)}
                className="w-full appearance-none bg-slate-50 border border-slate-200 rounded-xl px-4 py-2.5 pr-10 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-amber-400 focus:border-transparent"
              >
                <option value="">— Choisir une compétition —</option>
                {competitions.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({new Date(c.date_start).toLocaleDateString('fr-FR')})
                  </option>
                ))}
              </select>
              <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
            </div>
            {selectedComp && (
              <button
                onClick={() => fetchResults(selectedComp)}
                className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-sm font-medium transition-colors"
              >
                <RefreshCw className="w-4 h-4" />
                Actualiser
              </button>
            )}
          </div>
        </div>

        {/* ── Stats Bar ────────────────────────────────────────────────────── */}
        {activeComp && standings.length > 0 && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {[
              { label: 'Athlètes classés', value: totalAthletes, icon: <Users className="w-4 h-4" />, color: 'text-slate-700', bg: 'bg-slate-50 border-slate-200' },
              { label: 'Médailles Or', value: medalSummary.gold, icon: <span className="text-base">🥇</span>, color: 'text-yellow-700', bg: 'bg-yellow-50 border-yellow-200' },
              { label: 'Médailles Argent', value: medalSummary.silver, icon: <span className="text-base">🥈</span>, color: 'text-slate-600', bg: 'bg-slate-50 border-slate-200' },
              { label: 'Médailles Bronze', value: medalSummary.bronze, icon: <span className="text-base">🥉</span>, color: 'text-orange-700', bg: 'bg-orange-50 border-orange-200' },
            ].map((stat) => (
              <div key={stat.label} className={`rounded-xl border p-4 ${stat.bg} flex items-center gap-3`}>
                <div className={`${stat.color}`}>{stat.icon}</div>
                <div>
                  <p className={`text-xl font-bold ${stat.color}`}>{stat.value}</p>
                  <p className="text-xs text-slate-500">{stat.label}</p>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* ── Filters ──────────────────────────────────────────────────────── */}
        {standings.length > 0 && (
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
              <input
                type="text"
                placeholder="Rechercher catégorie ou athlète..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-9 pr-4 py-2.5 bg-white border border-slate-200 rounded-xl text-sm text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-400"
              />
            </div>
            <div className="flex gap-2">
              {(['all', 'Kyorugi', 'Poomsae'] as const).map((f) => (
                <button
                  key={f}
                  onClick={() => setFilterEvent(f)}
                  className={`px-4 py-2.5 rounded-xl text-sm font-medium transition-colors border ${
                    filterEvent === f
                      ? 'bg-amber-500 text-white border-amber-500' :'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {f === 'all' ? 'Tous' : f}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* ── Loading ───────────────────────────────────────────────────────── */}
        {loading && (
          <div className="flex items-center justify-center py-16">
            <RefreshCw className="w-6 h-6 text-amber-500 animate-spin" />
            <span className="ml-3 text-slate-500 text-sm">Chargement des résultats...</span>
          </div>
        )}

        {/* ── Empty state ───────────────────────────────────────────────────── */}
        {!loading && !selectedComp && (
          <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center">
            <Trophy className="w-12 h-12 text-slate-300 mx-auto mb-3" />
            <p className="text-slate-500 font-medium">Sélectionnez une compétition pour afficher les résultats finaux</p>
          </div>
        )}

        {!loading && selectedComp && standings.length === 0 && (
          <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center">
            <AlertCircle className="w-12 h-12 text-slate-300 mx-auto mb-3" />
            <p className="text-slate-500 font-medium">Aucun résultat final disponible pour cette compétition</p>
            <p className="text-slate-400 text-sm mt-1">Les résultats apparaîtront ici une fois saisis</p>
          </div>
        )}

        {/* ── Category Standings ────────────────────────────────────────────── */}
        {!loading && filteredStandings.length > 0 && (
          <div className="space-y-4">
            {filteredStandings.map((cat) => {
              const key = `${cat.category_name}__${cat.event_type}`;
              const isExpanded = expandedCategories.has(key);
              const gold = cat.results.find((r) => r.medal === 'gold');
              const silver = cat.results.find((r) => r.medal === 'silver');
              const bronze = cat.results.find((r) => r.medal === 'bronze');

              return (
                <div key={key} className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                  {/* Category Header */}
                  <button
                    onClick={() => toggleCategory(key)}
                    className="w-full flex items-center justify-between px-5 py-4 hover:bg-slate-50 transition-colors"
                  >
                    <div className="flex items-center gap-3">
                      <div className={`w-8 h-8 rounded-lg flex items-center justify-center text-sm ${
                        cat.event_type === 'Kyorugi' ? 'bg-red-100 text-red-600' : 'bg-blue-100 text-blue-600'
                      }`}>
                        {cat.event_type === 'Kyorugi' ? <Swords className="w-4 h-4" /> : <Star className="w-4 h-4" />}
                      </div>
                      <div className="text-left">
                        <p className="font-semibold text-slate-900 text-sm">{cat.category_name}</p>
                        <p className="text-xs text-slate-500">{cat.event_type} · {cat.results.length} athlète(s)</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-3">
                      {/* Medal preview */}
                      <div className="hidden sm:flex items-center gap-2 text-xs text-slate-500">
                        {gold && <span title={gold.athlete_name}>🥇 {gold.athlete_name.split(' ')[0]}</span>}
                        {silver && <span title={silver.athlete_name}>🥈 {silver.athlete_name.split(' ')[0]}</span>}
                        {bronze && <span title={bronze.athlete_name}>🥉 {bronze.athlete_name.split(' ')[0]}</span>}
                      </div>
                      <ChevronDown className={`w-4 h-4 text-slate-400 transition-transform ${isExpanded ? 'rotate-180' : ''}`} />
                    </div>
                  </button>

                  {/* Podium — top 3 */}
                  {isExpanded && (
                    <>
                      {/* Podium visual */}
                      {(gold || silver || bronze) && (
                        <div className="px-5 pb-4 border-b border-slate-100">
                          <div className="flex items-end justify-center gap-3">
                            {/* Silver */}
                            <div className="flex flex-col items-center gap-1 w-28">
                              <div className="w-10 h-10 rounded-full bg-slate-100 border-2 border-slate-300 flex items-center justify-center text-lg">🥈</div>
                              <div className="bg-slate-50 border border-slate-200 rounded-xl px-2 py-2 text-center w-full h-16 flex flex-col justify-center">
                                <p className="text-xs font-semibold text-slate-700 truncate">{silver?.athlete_name ?? '—'}</p>
                                <p className="text-xs text-slate-400 truncate">{silver?.athlete_club ?? ''}</p>
                              </div>
                            </div>
                            {/* Gold */}
                            <div className="flex flex-col items-center gap-1 w-32">
                              <Crown className="w-5 h-5 text-yellow-500" />
                              <div className="w-12 h-12 rounded-full bg-yellow-100 border-2 border-yellow-400 flex items-center justify-center text-xl">🥇</div>
                              <div className="bg-yellow-50 border border-yellow-200 rounded-xl px-2 py-2 text-center w-full h-20 flex flex-col justify-center">
                                <p className="text-xs font-bold text-yellow-800 truncate">{gold?.athlete_name ?? '—'}</p>
                                <p className="text-xs text-yellow-600 truncate">{gold?.athlete_club ?? ''}</p>
                              </div>
                            </div>
                            {/* Bronze */}
                            <div className="flex flex-col items-center gap-1 w-28">
                              <div className="w-10 h-10 rounded-full bg-orange-100 border-2 border-orange-300 flex items-center justify-center text-lg">🥉</div>
                              <div className="bg-orange-50 border border-orange-200 rounded-xl px-2 py-2 text-center w-full h-16 flex flex-col justify-center">
                                <p className="text-xs font-semibold text-orange-800 truncate">{bronze?.athlete_name ?? '—'}</p>
                                <p className="text-xs text-orange-500 truncate">{bronze?.athlete_club ?? ''}</p>
                              </div>
                            </div>
                          </div>
                        </div>
                      )}

                      {/* Full standings table */}
                      <div className="overflow-x-auto">
                        <table className="w-full text-sm">
                          <thead>
                            <tr className="bg-slate-50 border-b border-slate-100">
                              <th className="text-left px-5 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide w-12">Rang</th>
                              <th className="text-left px-3 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Athlète</th>
                              <th className="text-left px-3 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide hidden sm:table-cell">Club</th>
                              <th className="text-center px-3 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Médaille</th>
                              <th className="text-center px-3 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide hidden md:table-cell">Score</th>
                              <th className="text-center px-3 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Pts Ranking</th>
                              <th className="text-center px-3 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Δ Ranking</th>
                              <th className="text-center px-3 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide hidden lg:table-cell">Notifié</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-50">
                            {cat.results.map((r) => (
                              <tr key={r.id} className={`hover:bg-slate-50 transition-colors ${r.medal ? 'bg-opacity-30' : ''}`}>
                                <td className="px-5 py-3">
                                  <span className={`inline-flex items-center justify-center w-7 h-7 rounded-lg text-xs font-bold ${
                                    r.final_rank === 1 ? 'bg-yellow-100 text-yellow-700' :
                                    r.final_rank === 2 ? 'bg-slate-100 text-slate-600' :
                                    r.final_rank === 3 ? 'bg-orange-100 text-orange-700': 'bg-slate-50 text-slate-500'
                                  }`}>
                                    {r.final_rank}
                                  </span>
                                </td>
                                <td className="px-3 py-3">
                                  <p className="font-semibold text-slate-800">{r.athlete_name}</p>
                                </td>
                                <td className="px-3 py-3 hidden sm:table-cell">
                                  <p className="text-slate-500 text-xs">{r.athlete_club ?? '—'}</p>
                                </td>
                                <td className="px-3 py-3 text-center">
                                  {r.medal ? (
                                    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold ${MEDAL_CONFIG[r.medal].badge}`}>
                                      {MEDAL_CONFIG[r.medal].icon} {MEDAL_CONFIG[r.medal].label}
                                    </span>
                                  ) : (
                                    <span className="text-slate-300 text-xs">—</span>
                                  )}
                                </td>
                                <td className="px-3 py-3 text-center hidden md:table-cell">
                                  <span className="text-slate-600 text-xs">{r.total_score !== null ? r.total_score : '—'}</span>
                                </td>
                                <td className="px-3 py-3 text-center">
                                  <span className="font-semibold text-slate-700 text-sm">{r.ranking_points_awarded}</span>
                                </td>
                                <td className="px-3 py-3 text-center">
                                  <RankDelta delta={r.ranking_delta} />
                                </td>
                                <td className="px-3 py-3 text-center hidden lg:table-cell">
                                  {r.notification_sent || notifiedIds.has(r.id) ? (
                                    <CheckCircle2 className="w-4 h-4 text-emerald-500 mx-auto" />
                                  ) : (
                                    <Bell className="w-4 h-4 text-slate-300 mx-auto" />
                                  )}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* ── Notify Modal ─────────────────────────────────────────────────────── */}
      {showNotifyModal && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg max-h-[80vh] flex flex-col">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-violet-100 flex items-center justify-center">
                  <BellRing className="w-5 h-5 text-violet-600" />
                </div>
                <div>
                  <h2 className="font-bold text-slate-900 text-base">Notifications athlètes</h2>
                  <p className="text-xs text-slate-500">{pendingNotifications.length} notification(s) à envoyer</p>
                </div>
              </div>
              <button onClick={() => setShowNotifyModal(false)} className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="overflow-y-auto flex-1 px-6 py-4 space-y-2">
              {pendingNotifications.length === 0 ? (
                <div className="text-center py-8">
                  <CheckCircle2 className="w-10 h-10 text-emerald-400 mx-auto mb-2" />
                  <p className="text-slate-500 text-sm">Tous les athlètes ont déjà été notifiés</p>
                </div>
              ) : (
                pendingNotifications.map((n, i) => (
                  <div key={i} className="flex items-center gap-3 p-3 rounded-xl bg-slate-50 border border-slate-100">
                    <div className="text-xl">{n.medal ? MEDAL_CONFIG[n.medal].icon : '📋'}</div>
                    <div className="flex-1 min-w-0">
                      <p className="font-semibold text-slate-800 text-sm truncate">{n.athlete_name}</p>
                      <p className="text-xs text-slate-500">{n.category_name} · {n.final_rank}{RANK_SUFFIX(n.final_rank)} place</p>
                    </div>
                    <RankDelta delta={n.ranking_delta} />
                  </div>
                ))
              )}
            </div>

            {pendingNotifications.length > 0 && (
              <div className="px-6 py-4 border-t border-slate-100 flex gap-3">
                <button
                  onClick={() => setShowNotifyModal(false)}
                  className="flex-1 px-4 py-2.5 rounded-xl border border-slate-200 text-slate-600 text-sm font-medium hover:bg-slate-50 transition-colors"
                >
                  Annuler
                </button>
                <button
                  onClick={sendNotifications}
                  disabled={notifying}
                  className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-sm font-semibold transition-colors disabled:opacity-60"
                >
                  {notifying ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                  {notifying ? 'Envoi...' : 'Envoyer les notifications'}
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
