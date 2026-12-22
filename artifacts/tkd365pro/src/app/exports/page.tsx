'use client';
import React, { useState, useCallback, useEffect, useRef } from 'react';
import TopBar from '@/components/TopBar';
import {
  Download, FileText, Users, Trophy, BookOpen, CheckCircle2, AlertCircle,
  Filter, ChevronDown, FileSpreadsheet, Loader2, Building2, Shield,
  Calendar, FolderOpen, Swords, CalendarDays, Star, Medal,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import localities from '@/data/cote-ivoire-localities.json';
import { getAnnualSeasonLabel, getAnnualSeasonOptions, getCurrentSeasonYear, useCurrentSeasonYear } from '@/lib/annualSeason';

// ─── Types ────────────────────────────────────────────────────────────────────

type ExportFormat = 'csv' | 'pdf';
type ExportStatus = 'idle' | 'loading' | 'done' | 'error';

interface FilterState {
  dateFrom: string;
  dateTo: string;
  ligue: string;
  club: string;
  season: string;
  status: string;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function escapeCSV(val: unknown): string {
  const str = val == null ? '' : String(val);
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function rowsToCSV(headers: string[], rows: Record<string, unknown>[]): string {
  const head = headers.map(escapeCSV).join(',');
  const body = rows.map((r) => headers.map((h) => escapeCSV(r[h])).join(',')).join('\n');
  return `${head}\n${body}`;
}

function downloadCSV(filename: string, content: string) {
  const blob = new Blob(['\uFEFF' + content], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function downloadPDF(filename: string, title: string, headers: string[], rows: Record<string, unknown>[], dateRange?: string) {
  const tableRows = rows
    .map((r) => `<tr>${headers.map((h) => `<td>${r[h] ?? ''}</td>`).join('')}</tr>`)
    .join('');

  const html = `<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="UTF-8"/>
  <title>${title}</title>
  <style>
    body { font-family: Arial, sans-serif; font-size: 11px; margin: 20px; color: #1e293b; }
    h1 { font-size: 16px; margin-bottom: 4px; }
    p.meta { font-size: 10px; color: #64748b; margin-bottom: 16px; text-align: center; }
    table { width: 100%; border-collapse: collapse; }
    th { background: #f1f5f9; text-align: left; padding: 6px 8px; border: 1px solid #cbd5e1; font-size: 10px; text-transform: uppercase; letter-spacing: 0.05em; }
    td { padding: 5px 8px; border: 1px solid #e2e8f0; }
    tr:nth-child(even) td { background: #f8fafc; }
    @media print { body { margin: 0; } }
  </style>
</head>
<body>
  <h1>${title}</h1>
  <p class="meta">Généré le ${new Date().toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' })}${dateRange ? ` — Période : ${dateRange}` : ''} — TKD365 pro</p>
  <table>
    <thead><tr>${headers.map((h) => `<th>${h}</th>`).join('')}</tr></thead>
    <tbody>${tableRows}</tbody>
  </table>
  <script>window.onload = () => { window.print(); }<\/script>
</body>
</html>`;

  const blob = new Blob([html], { type: 'text/html;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  window.open(url, '_blank');
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  void filename;
}

function formatDateRange(from: string, to: string): string {
  if (!from && !to) return '';
  if (from && to) return `${from} → ${to}`;
  if (from) return `Depuis ${from}`;
  return `Jusqu'au ${to}`;
}

// ─── Export Card Component ────────────────────────────────────────────────────

interface ExportCardProps {
  id: string;
  icon: React.ReactNode;
  title: string;
  description: string;
  badge: string;
  badgeColor: string;
  stats: { label: string; value: string }[];
  onExport: (id: string, format: ExportFormat) => void;
  status: ExportStatus;
  accentClass: string;
}

function ExportCard({ id, icon, title, description, badge, badgeColor, stats, onExport, status, accentClass }: ExportCardProps) {
  const isLoading = status === 'loading';
  return (
    <div className="bg-white rounded-2xl border border-navy-100 overflow-hidden card-shadow hover:card-shadow-md transition-all duration-200">
      <div className={`h-1 w-full ${accentClass}`} />
      <div className="p-6">
        <div className="flex items-start justify-between mb-4">
          <div className="flex items-center gap-3">
            <div className={`w-11 h-11 rounded-xl flex items-center justify-center bg-navy-50`}>
              {icon}
            </div>
            <div>
              <h3 className="font-700 text-navy-800 text-base leading-tight">{title}</h3>
              <span className={`inline-block mt-1 text-xs font-600 px-2 py-0.5 rounded-full ${badgeColor}`}>{badge}</span>
            </div>
          </div>
          {status === 'done' && (
            <span className="flex items-center gap-1 text-xs text-green-600 font-600">
              <CheckCircle2 size={13} /> Exporté
            </span>
          )}
          {status === 'error' && (
            <span className="flex items-center gap-1 text-xs text-red-500 font-600">
              <AlertCircle size={13} /> Erreur
            </span>
          )}
        </div>

        <p className="text-sm text-navy-500 mb-5 leading-relaxed">{description}</p>

        <div className="flex gap-3 mb-6">
          {(stats ?? []).map((s) => (
            <div key={s?.label} className="flex-1 bg-navy-50 rounded-xl p-3 text-center">
              <p className="text-lg font-800 text-navy-800">{s?.value}</p>
              <p className="text-xs text-navy-400 mt-0.5">{s?.label}</p>
            </div>
          ))}
        </div>

        <div className="flex gap-2.5">
          <button
            onClick={() => onExport(id, 'csv')}
            disabled={isLoading}
            className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-navy-200 text-navy-700 text-sm font-600 hover:bg-navy-50 hover:border-navy-300 transition-all duration-150 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {isLoading ? <Loader2 size={14} className="animate-spin" /> : <FileSpreadsheet size={14} />}
            CSV
          </button>
          <button
            onClick={() => onExport(id, 'pdf')}
            disabled={isLoading}
            className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-primary-600 text-white text-sm font-600 hover:bg-primary-700 transition-all duration-150 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {isLoading ? <Loader2 size={14} className="animate-spin" /> : <FileText size={14} />}
            PDF
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function ExportsPage() {
  const currentSeasonYear = useCurrentSeasonYear();
  const seasonOptions = getAnnualSeasonOptions(currentSeasonYear);
  const previousCurrentSeasonYear = useRef(currentSeasonYear);
  const supabase = createClient();
  const { toasts, removeToast, success: toastSuccess, error: toastError, warning: toastWarning } = useToast();

  const [counts, setCounts] = useState<Record<string, number | null>>({
    athletes: null,
    clubs: null,
    competitions: null,
    events: null,
    results: null,
    formations: null,
    documents: null,
    kyorugi_regs: null,
    poomsae_regs: null,
    podiums: null,
  });

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      supabase.from('athletes').select('id', { count: 'exact', head: true }),
      supabase.from('clubs').select('id', { count: 'exact', head: true }),
      supabase.from('competitions').select('id', { count: 'exact', head: true }),
      supabase.from('tkd_events').select('id', { count: 'exact', head: true }),
      supabase.from('match_scores').select('id', { count: 'exact', head: true }),
      supabase.from('formations').select('id', { count: 'exact', head: true }),
      supabase.from('federation_documents').select('id', { count: 'exact', head: true }),
      supabase.from('kyorugi_registrations').select('id', { count: 'exact', head: true }),
      supabase.from('poomsae_registrations').select('id', { count: 'exact', head: true }),
      supabase.from('competition_final_results').select('id', { count: 'exact', head: true }),
    ]).then(([ath, cl, comp, ev, ms, form, doc, kyo, poo, pod]) => {
      if (cancelled) return;
      setCounts({
        athletes: ath.error ? null : (ath.count ?? 0),
        clubs: cl.error ? null : (cl.count ?? 0),
        competitions: comp.error ? null : (comp.count ?? 0),
        events: ev.error ? null : (ev.count ?? 0),
        results: ms.error ? null : (ms.count ?? 0),
        formations: form.error ? null : (form.count ?? 0),
        documents: doc.error ? null : (doc.count ?? 0),
        kyorugi_regs: kyo.error ? null : (kyo.count ?? 0),
        poomsae_regs: poo.error ? null : (poo.count ?? 0),
        podiums: pod.error ? null : (pod.count ?? 0),
      });
    });
    return () => { cancelled = true; };
  }, [supabase]);

  const fmtCount = (k: string) => (counts[k] == null ? '—' : counts[k]!.toLocaleString('fr-FR'));

  const [jobs, setJobs] = useState<Record<string, ExportStatus>>({
    athletes: 'idle',
    events: 'idle',
    results: 'idle',
    formations: 'idle',
    documents: 'idle',
    kyorugi_regs: 'idle',
    poomsae_regs: 'idle',
    podiums: 'idle',
  });

  const [filters, setFilters] = useState<FilterState>({
    dateFrom: '',
    dateTo: '',
    ligue: '',
    club: '',
    season: String(getCurrentSeasonYear()),
    status: '',
  });
  useEffect(() => {
    const previousYear = String(previousCurrentSeasonYear.current);
    setFilters((current) => current.season === previousYear
      ? { ...current, season: String(currentSeasonYear) }
      : current);
    previousCurrentSeasonYear.current = currentSeasonYear;
  }, [currentSeasonYear]);

  const [showFilters, setShowFilters] = useState(false);

  const setJobStatus = (id: string, status: ExportStatus) =>
    setJobs((prev) => ({ ...prev, [id]: status }));

  // ── Fetch helpers ──────────────────────────────────────────────────────────

  const fetchAthletes = useCallback(async (): Promise<Record<string, unknown>[]> => {
    let query = supabase
      .from('athletes')
      .select('license_no, full_name:name, club, ligue, belt_level:belt, weight_category:category, status, phone, created_at')
      .order('name');

    if (filters.status) query = query.eq('status', filters.status);
    if (filters.ligue) query = query.ilike('ligue', `%${filters.ligue}%`);
    if (filters.club) query = query.ilike('club', `%${filters.club}%`);
    if (filters.dateFrom) query = query.gte('created_at', filters.dateFrom);
    if (filters.dateTo) query = query.lte('created_at', filters.dateTo + 'T23:59:59');

    const { data, error } = await query;
    if (error) throw error;
    if (!data || data.length === 0) return [];

    return data.map((a) => ({
      'Licence': a.license_no ?? '',
      'Nom complet': a.full_name ?? '',
      'Club': a.club ?? '',
      'Ligue': a.ligue ?? '',
      'Ceinture': a.belt_level ?? '',
      'Catégorie': a.weight_category ?? '',
      'Statut': a.status ?? '',
      'Téléphone': a.phone ?? '',
    }));
  }, [supabase, filters]);

  const fetchEvents = useCallback(async (): Promise<Record<string, unknown>[]> => {
    let query = supabase
      .from('tkd_events')
      .select('title, event_type, start_date:date_start, end_date:date_end, location:city, max_participants, current_participants:participants_count, status, organizer_name:organizer')
      .order('date_start', { ascending: false });

    if (filters.dateFrom) query = query.gte('start_date', filters.dateFrom);
    if (filters.dateTo) query = query.lte('start_date', filters.dateTo);
    if (filters.status) query = query.ilike('status', `%${filters.status}%`);

    const { data, error } = await query;
    if (error) throw error;
    if (!data || data.length === 0) return [];

    return data.map((e) => ({
      'Événement': e.title ?? '',
      'Type': e.event_type ?? '',
      'Date début': e.start_date ?? '',
      'Date fin': e.end_date ?? '',
      'Lieu': e.location ?? '',
      'Participants max': e.max_participants ?? 0,
      'Inscrits': e.current_participants ?? 0,
      'Statut': e.status ?? '',
      'Organisateur': e.organizer_name ?? '',
    }));
  }, [supabase, filters]);

  const fetchResults = useCallback(async (): Promise<Record<string, unknown>[]> => {
    let query = supabase
      .from('match_scores')
      .select(`
        id,
        red_score:score_red,
        blue_score:score_blue,
        winner_corner:winner_side,
        created_at,
        match_rounds ( competition_id, round_name:stage, event_type, competitions ( name, date_start, location ))`)
      .order('created_at', { ascending: false });

    if (filters.dateFrom) query = query.gte('created_at', filters.dateFrom);
    if (filters.dateTo) query = query.lte('created_at', filters.dateTo + 'T23:59:59');

    const { data, error } = await query;
    if (error) throw error;
    if (!data || data.length === 0) return [];

    return data.map((r: Record<string, unknown>) => {
      const round = r.match_rounds as Record<string, unknown> | null;
      const comp = round?.competitions as Record<string, unknown> | null;
      return {
        'Compétition': (comp?.name as string) ?? '',
        'Date': (comp?.date_start as string) ?? '',
        'Lieu': (comp?.location as string) ?? '',
        'Type': (round?.event_type as string) ?? '',
        'Round': (round?.round_name as string) ?? '',
        'Score Rouge': r.red_score ?? 0,
        'Score Bleu': r.blue_score ?? 0,
        'Vainqueur': (r.winner_corner as string) ?? '',
      };
    });
  }, [supabase, filters]);

  const fetchFormations = useCallback(async (): Promise<Record<string, unknown>[]> => {
    let query = supabase
      .from('formations')
      .select('title, start_date, end_date, location, type:formation_type, level, max_attendees, status, instructor')
      .order('start_date', { ascending: false });

    if (filters.dateFrom) query = query.gte('start_date', filters.dateFrom);
    if (filters.dateTo) query = query.lte('start_date', filters.dateTo);
    if (filters.status) query = query.ilike('status', `%${filters.status}%`);

    const { data, error } = await query;
    if (error) throw error;
    if (!data || data.length === 0) return [];

    return data.map((f) => ({
      'Formation': f.title ?? '',
      'Date début': f.start_date ?? '',
      'Date fin': f.end_date ?? '',
      'Lieu': f.location ?? '',
      'Type': f.type ?? '',
      'Niveau': f.level ?? '',
      'Capacité max': f.max_attendees ?? 0,
      'Statut': f.status ?? '',
      'Formateur': f.instructor ?? '',
    }));
  }, [supabase, filters]);

  const fetchDocuments = useCallback(async (): Promise<Record<string, unknown>[]> => {
    let query = supabase
      .from('federation_documents')
      .select('title, category, entity_name:related_entity, created_at, status:doc_status, file_type, file_size')
      .order('created_at', { ascending: false });

    if (filters.dateFrom) query = query.gte('created_at', filters.dateFrom);
    if (filters.dateTo) query = query.lte('created_at', filters.dateTo + 'T23:59:59');
    if (filters.status) query = query.ilike('status', `%${filters.status}%`);

    const { data, error } = await query;
    if (error) throw error;
    if (!data || data.length === 0) return [];

    return data.map((d) => ({
      'Titre': d.title ?? '',
      'Catégorie': d.category ?? '',
      'Athlète/Entité': d.entity_name ?? '',
      'Date création': d.created_at ? new Date(d.created_at).toLocaleDateString('fr-FR') : '',
      'Statut': d.status ?? '',
      'Type fichier': d.file_type ?? '',
      'Taille': d.file_size ? `${Math.round(d.file_size / 1024)} KB` : '',
    }));
  }, [supabase, filters]);

  const fetchKyorugiRegs = useCallback(async (): Promise<Record<string, unknown>[]> => {
    let query = supabase
      .from('kyorugi_registrations')
      .select(`
        athlete_name, athlete_license, club_name, weight_category, gender:athlete_gender, weight:weight_category,
        registration_status, payment_status, created_at,
        competitions ( name )`)
      .order('created_at', { ascending: false });

    if (filters.club) query = query.ilike('club_name', `%${filters.club}%`);
    if (filters.status) query = query.eq('registration_status', filters.status);
    if (filters.dateFrom) query = query.gte('created_at', filters.dateFrom);
    if (filters.dateTo) query = query.lte('created_at', filters.dateTo + 'T23:59:59');

    const { data, error } = await query;
    if (error) throw error;
    if (!data || data.length === 0) return [];

    return data.map((r: Record<string, unknown>) => {
      const comp = r.competitions as Record<string, unknown> | null;
      return {
        'Compétition': (comp?.name as string) ?? '',
        'Athlète': r.athlete_name ?? '',
        'Licence': r.athlete_license ?? '',
        'Club': r.club_name ?? '',
        'Catégorie': r.weight_category ?? '',
        'Genre': r.gender ?? '',
        'Poids': r.weight ? `${r.weight} kg` : '',
        'Statut inscription': r.registration_status ?? '',
        'Paiement': r.payment_status ?? '',
        'Date inscription': r.created_at ? new Date(r.created_at as string).toLocaleDateString('fr-FR') : '',
      };
    });
  }, [supabase, filters]);

  const fetchPoomsaeRegs = useCallback(async (): Promise<Record<string, unknown>[]> => {
    let query = supabase
      .from('poomsae_registrations')
      .select(`
        athlete_name, athlete_license, club_name, registrant_type, belt_grade,
        age_category, poomsae_pattern, registration_status, payment_status, created_at,
        competitions ( name )`)
      .order('created_at', { ascending: false });

    if (filters.club) query = query.ilike('club_name', `%${filters.club}%`);
    if (filters.status) query = query.eq('registration_status', filters.status);
    if (filters.dateFrom) query = query.gte('created_at', filters.dateFrom);
    if (filters.dateTo) query = query.lte('created_at', filters.dateTo + 'T23:59:59');

    const { data, error } = await query;
    if (error) throw error;
    if (!data || data.length === 0) return [];

    return data.map((r: Record<string, unknown>) => {
      const comp = r.competitions as Record<string, unknown> | null;
      return {
        'Compétition': (comp?.name as string) ?? '',
        'Athlète': r.athlete_name ?? '',
        'Licence': r.athlete_license ?? '',
        'Club': r.club_name ?? '',
        'Type': r.registrant_type ?? '',
        'Ceinture': r.belt_grade ?? '',
        'Catégorie âge': r.age_category ?? '',
        'Poomsae': r.poomsae_pattern ?? '',
        'Statut inscription': r.registration_status ?? '',
        'Paiement': r.payment_status ?? '',
        'Date inscription': r.created_at ? new Date(r.created_at as string).toLocaleDateString('fr-FR') : '',
      };
    });
  }, [supabase, filters]);

  const fetchPodiums = useCallback(async (): Promise<Record<string, unknown>[]> => {
    // Kyorugi podiums from kyorugi_matches (Finale + Petite finale)
    const [kyorugiRes, poomsaeRes] = await Promise.all([
      supabase
        .from('kyorugi_matches')
        .select(`
          round_name, red_name, red_club, blue_name, blue_club,
          red_score, blue_score, winner_side, match_status,
          competitions!kyorugi_matches_competition_id_fkey ( name, date_start, comp_type ),
          kyorugi_categories ( name )`)
        .in('round_name', ['Finale', 'Petite finale'])
        .eq('match_status', 'completed')
        .order('created_at', { ascending: false }),
      supabase
        .from('poomsae_scores')
        .select(`
          rank_position, final_score,
          poomsae_registrations ( athlete_name, club_name, age_category, poomsae_pattern,
            competitions ( name, date_start ))`)
        .in('rank_position', [1, 2, 3])
        .order('rank_position'),
    ]);

    let rows: Record<string, unknown>[] = [];

    if (kyorugiRes.data && kyorugiRes.data.length > 0) {
      for (const m of kyorugiRes.data) {
        const comp = (m as Record<string, unknown>).competitions as Record<string, unknown> | null;
        const cat = (m as Record<string, unknown>).kyorugi_categories as Record<string, unknown> | null;
        const winner = m.winner_side === 'red'
          ? { name: m.red_name, club: m.red_club, score: `${m.red_score}-${m.blue_score}` }
          : { name: m.blue_name, club: m.blue_club, score: `${m.blue_score}-${m.red_score}` };
        const loser = m.winner_side === 'red'
          ? { name: m.blue_name, club: m.blue_club }
          : { name: m.red_name, club: m.red_club };

        if (m.round_name === 'Finale') {
          rows.push({ 'Compétition': (comp?.name as string) ?? '', 'Type': 'Kyorugi', 'Catégorie': (cat?.name as string) ?? '', 'Médaille': '🥇 Or', 'Athlète': winner.name ?? '', 'Club': winner.club ?? '', 'Score final': winner.score, 'Date': (comp?.date_start as string) ?? '' });
          rows.push({ 'Compétition': (comp?.name as string) ?? '', 'Type': 'Kyorugi', 'Catégorie': (cat?.name as string) ?? '', 'Médaille': '🥈 Argent', 'Athlète': loser.name ?? '', 'Club': loser.club ?? '', 'Score final': '', 'Date': (comp?.date_start as string) ?? '' });
        } else if (m.round_name === 'Petite finale') {
          rows.push({ 'Compétition': (comp?.name as string) ?? '', 'Type': 'Kyorugi', 'Catégorie': (cat?.name as string) ?? '', 'Médaille': '🥉 Bronze', 'Athlète': winner.name ?? '', 'Club': winner.club ?? '', 'Score final': winner.score, 'Date': (comp?.date_start as string) ?? '' });
        }
      }
    }

    if (poomsaeRes.data && poomsaeRes.data.length > 0) {
      for (const s of poomsaeRes.data) {
        const reg = (s as Record<string, unknown>).poomsae_registrations as Record<string, unknown> | null;
        const comp = reg?.competitions as Record<string, unknown> | null;
        const medal = s.rank_position === 1 ? '🥇 Or' : s.rank_position === 2 ? '🥈 Argent' : '🥉 Bronze';
        rows.push({ 'Compétition': (comp?.name as string) ?? '', 'Type': 'Poomsae', 'Catégorie': `${reg?.age_category ?? ''} — ${reg?.poomsae_pattern ?? ''}`, 'Médaille': medal, 'Athlète': (reg?.athlete_name as string) ?? '', 'Club': (reg?.club_name as string) ?? '', 'Score final': s.final_score ?? '', 'Date': (comp?.date_start as string) ?? '' });
      }
    }

    if (kyorugiRes.error && poomsaeRes.error) throw kyorugiRes.error;
    return rows;
  }, [supabase, filters]);

  // ── Export handler ─────────────────────────────────────────────────────────

  const handleExport = useCallback(
    async (id: string, format: ExportFormat) => {
      setJobStatus(id, 'loading');

      try {
        let headers: string[] = [];
        let rows: Record<string, unknown>[] = [];
        let title = '';
        let filename = '';
        const dateRange = formatDateRange(filters.dateFrom, filters.dateTo);
        const suffix = filters.dateFrom || filters.dateTo
          ? `_${filters.dateFrom || 'debut'}_${filters.dateTo || 'fin'}`
          : `_${filters.season}`;

        if (id === 'athletes') {
          rows = await fetchAthletes();
          headers = Object.keys(rows[0] ?? {});
          title = `Fiches Athlètes${dateRange ? ' — ' + dateRange : ' — Saison ' + filters.season}`;
          filename = `athletes${suffix}.${format}`;
        } else if (id === 'events') {
          rows = await fetchEvents();
          headers = Object.keys(rows[0] ?? {});
          title = `Rapports Événements${dateRange ? ' — ' + dateRange : ' — Saison ' + filters.season}`;
          filename = `evenements${suffix}.${format}`;
        } else if (id === 'results') {
          rows = await fetchResults();
          headers = Object.keys(rows[0] ?? {});
          title = `Résultats Matchs${dateRange ? ' — ' + dateRange : ' — Saison ' + filters.season}`;
          filename = `resultats_matchs${suffix}.${format}`;
        } else if (id === 'formations') {
          rows = await fetchFormations();
          headers = Object.keys(rows[0] ?? {});
          title = `Présences Formations${dateRange ? ' — ' + dateRange : ' — Saison ' + filters.season}`;
          filename = `formations${suffix}.${format}`;
        } else if (id === 'documents') {
          rows = await fetchDocuments();
          headers = Object.keys(rows[0] ?? {});
          title = `Référentiel Documents${dateRange ? ' — ' + dateRange : ' — Saison ' + filters.season}`;
          filename = `documents${suffix}.${format}`;
        } else if (id === 'kyorugi_regs') {
          rows = await fetchKyorugiRegs();
          headers = Object.keys(rows[0] ?? {});
          title = `Inscriptions Kyorugi${dateRange ? ' — ' + dateRange : ' — Saison ' + filters.season}`;
          filename = `inscriptions_kyorugi${suffix}.${format}`;
        } else if (id === 'poomsae_regs') {
          rows = await fetchPoomsaeRegs();
          headers = Object.keys(rows[0] ?? {});
          title = `Inscriptions Poomsae${dateRange ? ' — ' + dateRange : ' — Saison ' + filters.season}`;
          filename = `inscriptions_poomsae${suffix}.${format}`;
        } else if (id === 'podiums') {
          rows = await fetchPodiums();
          headers = Object.keys(rows[0] ?? {});
          title = `Classements & Podiums${dateRange ? ' — ' + dateRange : ' — Saison ' + filters.season}`;
          filename = `podiums_classements${suffix}.${format}`;
        }

        if (rows.length === 0) {
          toastWarning('Aucune donnée à exporter pour cette période. Aucun fichier généré.');
          setJobStatus(id, 'idle');
          return;
        }

        if (format === 'csv') {
          downloadCSV(filename, rowsToCSV(headers, rows));
        } else {
          const dateRange2 = formatDateRange(filters.dateFrom, filters.dateTo);
          downloadPDF(filename, title, headers, rows, dateRange2 || undefined);
        }

        setJobStatus(id, 'done');
        toastSuccess(`Export ${format.toUpperCase()} lancé avec succès — ${rows.length} enregistrements.`);
        setTimeout(() => setJobStatus(id, 'idle'), 3000);
      } catch {
        setJobStatus(id, 'error');
        toastError("Erreur lors de l'export. Veuillez réessayer.");
        setTimeout(() => setJobStatus(id, 'idle'), 3000);
      }
    },
    [fetchAthletes, fetchEvents, fetchResults, fetchFormations, fetchDocuments, fetchKyorugiRegs, fetchPoomsaeRegs, fetchPodiums, filters, toastSuccess, toastError]
  );

  // ── Export card definitions ────────────────────────────────────────────────

  const exportCards: ExportCardProps[] = [
    {
      id: 'athletes',
      icon: <Users size={20} className="text-primary-600" />,
      title: 'Fiches Athlètes',
      description: 'Liste complète des athlètes licenciés avec ceinture, club, ligue, catégorie et statut. Filtrable par date d\'inscription, ligue et club.',
      badge: 'Conformité Fédération',
      badgeColor: 'bg-primary-50 text-primary-700',
      stats: [
        { label: 'Athlètes', value: fmtCount('athletes') },
        { label: 'Clubs', value: fmtCount('clubs') },
      ],
      onExport: handleExport,
      status: jobs.athletes ?? 'idle',
      accentClass: 'gradient-orange',
    },
    {
      id: 'kyorugi_regs',
      icon: <Swords size={20} className="text-red-600" />,
      title: 'Inscriptions Kyorugi',
      description: 'Liste des inscriptions aux compétitions Kyorugi : athlètes, clubs, catégories de poids, statuts d\'inscription et paiements.',
      badge: 'Vérification Club',
      badgeColor: 'bg-red-50 text-red-700',
      stats: [
        { label: 'Inscrits', value: fmtCount('kyorugi_regs') },
      ],
      onExport: handleExport,
      status: jobs.kyorugi_regs ?? 'idle',
      accentClass: 'bg-gradient-to-r from-red-400 to-rose-500',
    },
    {
      id: 'poomsae_regs',
      icon: <Star size={20} className="text-violet-600" />,
      title: 'Inscriptions Poomsae',
      description: 'Inscriptions aux compétitions Poomsae : athlètes, clubs, ceintures, catégories d\'âge, patterns et statuts d\'inscription.',
      badge: 'Vérification Club',
      badgeColor: 'bg-violet-50 text-violet-700',
      stats: [
        { label: 'Inscrits', value: fmtCount('poomsae_regs') },
      ],
      onExport: handleExport,
      status: jobs.poomsae_regs ?? 'idle',
      accentClass: 'bg-gradient-to-r from-violet-400 to-purple-500',
    },
    {
      id: 'podiums',
      icon: <Medal size={20} className="text-yellow-600" />,
      title: 'Classements & Podiums',
      description: 'Palmarès complet Kyorugi et Poomsae : médailles Or, Argent, Bronze par compétition, catégorie et discipline pour dossiers fédéraux.',
      badge: 'Dossiers Fédération',
      badgeColor: 'bg-yellow-50 text-yellow-700',
      stats: [
        { label: 'Résultats', value: fmtCount('podiums') },
        { label: 'Compétitions', value: fmtCount('competitions') },
      ],
      onExport: handleExport,
      status: jobs.podiums ?? 'idle',
      accentClass: 'bg-gradient-to-r from-yellow-400 to-amber-500',
    },
    {
      id: 'results',
      icon: <Trophy size={20} className="text-amber-600" />,
      title: 'Résultats Matchs',
      description: 'Résultats détaillés des matchs et classements par compétition, catégorie et discipline. Inclut scores et vainqueurs.',
      badge: 'Classements & Scores',
      badgeColor: 'bg-amber-50 text-amber-700',
      stats: [
        { label: 'Scores', value: fmtCount('results') },
        { label: 'Compétitions', value: fmtCount('competitions') },
      ],
      onExport: handleExport,
      status: jobs.results ?? 'idle',
      accentClass: 'bg-gradient-to-r from-amber-400 to-orange-500',
    },
    {
      id: 'events',
      icon: <CalendarDays size={20} className="text-emerald-600" />,
      title: 'Rapports Événements',
      description: 'Rapport complet des événements Kyorugi, Poomsae et Casse : dates, lieux, participants, statuts et organisateurs.',
      badge: 'Kyorugi · Poomsae · Casse',
      badgeColor: 'bg-emerald-50 text-emerald-700',
      stats: [
        { label: 'Événements', value: fmtCount('events') },
        { label: 'Clubs', value: fmtCount('clubs') },
      ],
      onExport: handleExport,
      status: jobs.events ?? 'idle',
      accentClass: 'bg-gradient-to-r from-emerald-400 to-teal-500',
    },
    {
      id: 'formations',
      icon: <BookOpen size={20} className="text-blue-600" />,
      title: 'Présences Formations',
      description: 'Feuilles de présence pour toutes les formations : arbitrage, coaching, Poomsae et Kyorugi. Taux de présence inclus.',
      badge: 'Conformité & Suivi',
      badgeColor: 'bg-blue-50 text-blue-700',
      stats: [
        { label: 'Formations', value: fmtCount('formations') },
      ],
      onExport: handleExport,
      status: jobs.formations ?? 'idle',
      accentClass: 'bg-gradient-to-r from-blue-400 to-indigo-500',
    },
    {
      id: 'documents',
      icon: <FolderOpen size={20} className="text-purple-600" />,
      title: 'Référentiel Documents',
      description: 'Inventaire des certificats athlètes, permis événements, résultats de compétitions et documents fédéraux archivés.',
      badge: 'Archivage Fédéral',
      badgeColor: 'bg-purple-50 text-purple-700',
      stats: [
        { label: 'Documents', value: fmtCount('documents') },
      ],
      onExport: handleExport,
      status: jobs.documents ?? 'idle',
      accentClass: 'bg-gradient-to-r from-purple-400 to-violet-500',
    },
  ];

  const hasDateFilter = filters.dateFrom || filters.dateTo;

  return (
    <div className="min-h-screen bg-navy-50/40">
      <TopBar />
      <ToastContainer toasts={toasts} onRemove={removeToast} />

      <main className="max-w-screen-xl mx-auto px-4 lg:px-8 py-8">
        {/* Page header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-8">
          <div>
            <div className="flex items-center gap-2.5 mb-1">
              <div className="w-8 h-8 rounded-lg gradient-orange flex items-center justify-center">
                <Download size={16} className="text-white" />
              </div>
              <h1 className="text-2xl font-800 text-navy-900">Exports & Rapports</h1>
            </div>
            <p className="text-sm text-navy-500 ml-10.5">
              Téléchargez les données fédérales en CSV ou PDF — inscriptions, résultats, podiums et plus.
            </p>
          </div>

          <button
            onClick={() => setShowFilters(!showFilters)}
            className={`flex items-center gap-2 px-4 py-2.5 rounded-xl border text-sm font-600 transition-all duration-150 ${
              showFilters || hasDateFilter
                ? 'border-primary-300 bg-primary-50 text-primary-700' :'border-navy-200 bg-white text-navy-700 hover:bg-navy-50'
            }`}
          >
            <Filter size={14} />
            Filtres
            {hasDateFilter && (
              <span className="w-2 h-2 rounded-full bg-primary-500" />
            )}
            <ChevronDown size={14} className={`transition-transform duration-200 ${showFilters ? 'rotate-180' : ''}`} />
          </button>
        </div>

        {/* Filters panel */}
        {showFilters && (
          <div className="bg-white rounded-2xl border border-navy-100 p-5 mb-6 card-shadow animate-fade-in">
            <p className="text-xs font-700 text-navy-500 uppercase tracking-wider mb-4">Filtres d'export</p>
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5">
                  <Calendar size={11} className="inline mr-1" />
                  Date début
                </label>
                <input
                  type="date"
                  value={filters.dateFrom}
                  onChange={(e) => setFilters((f) => ({ ...f, dateFrom: e.target.value }))}
                  className="w-full px-3 py-2 rounded-lg border border-navy-200 text-sm text-navy-700 bg-white focus:outline-none focus:ring-2 focus:ring-primary-300"
                />
              </div>
              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5">
                  <Calendar size={11} className="inline mr-1" />
                  Date fin
                </label>
                <input
                  type="date"
                  value={filters.dateTo}
                  onChange={(e) => setFilters((f) => ({ ...f, dateTo: e.target.value }))}
                  className="w-full px-3 py-2 rounded-lg border border-navy-200 text-sm text-navy-700 bg-white focus:outline-none focus:ring-2 focus:ring-primary-300"
                />
              </div>
              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5">Saison</label>
                <select
                  value={filters.season}
                  onChange={(e) => setFilters((f) => ({ ...f, season: e.target.value }))}
                  className="w-full px-3 py-2 rounded-lg border border-navy-200 text-sm text-navy-700 bg-white focus:outline-none focus:ring-2 focus:ring-primary-300"
                >
                  {seasonOptions.map((year) => <option key={year} value={year}>{getAnnualSeasonLabel(year)}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5">Ligue / Région</label>
                <select
                  value={filters.ligue}
                  onChange={(e) => setFilters((f) => ({ ...f, ligue: e.target.value }))}
                  className="w-full px-3 py-2 rounded-lg border border-navy-200 text-sm text-navy-700 bg-white focus:outline-none focus:ring-2 focus:ring-primary-300"
                >
                  <option value="">Toutes les ligues / régions</option>
                  {localities.regions.map((region) => (
                    <option key={region} value={region}>{region}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5">Club</label>
                <input
                  type="text"
                  placeholder="Nom du club..."
                  value={filters.club}
                  onChange={(e) => setFilters((f) => ({ ...f, club: e.target.value }))}
                  className="w-full px-3 py-2 rounded-lg border border-navy-200 text-sm text-navy-700 placeholder-navy-300 focus:outline-none focus:ring-2 focus:ring-primary-300"
                />
              </div>
              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5">Statut</label>
                <select
                  value={filters.status}
                  onChange={(e) => setFilters((f) => ({ ...f, status: e.target.value }))}
                  className="w-full px-3 py-2 rounded-lg border border-navy-200 text-sm text-navy-700 bg-white focus:outline-none focus:ring-2 focus:ring-primary-300"
                >
                  <option value="">Tous les statuts</option>
                  <option value="actif">Actif</option>
                  <option value="inactif">Inactif</option>
                  <option value="suspendu">Suspendu</option>
                  <option value="terminée">Terminée</option>
                  <option value="planifiée">Planifiée</option>
                </select>
              </div>
            </div>

            {hasDateFilter && (
              <div className="mt-4 flex items-center gap-2 text-xs text-primary-700 bg-primary-50 rounded-lg px-3 py-2 w-fit">
                <Calendar size={12} />
                <span className="font-600">Période active :</span>
                <span>{formatDateRange(filters.dateFrom, filters.dateTo)}</span>
                <button
                  onClick={() => setFilters((f) => ({ ...f, dateFrom: '', dateTo: '' }))}
                  className="ml-2 text-primary-500 hover:text-primary-700 font-700"
                >
                  ✕ Effacer
                </button>
              </div>
            )}
          </div>
        )}

        {/* Summary KPI bar */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-8">
          {[
            { icon: <Users size={16} className="text-primary-600" />, label: 'Athlètes licenciés', value: fmtCount('athletes'), bg: 'bg-primary-50' },
            { icon: <Trophy size={16} className="text-amber-600" />, label: 'Compétitions saison', value: fmtCount('competitions'), bg: 'bg-amber-50' },
            { icon: <BookOpen size={16} className="text-blue-600" />, label: 'Formations organisée', value: fmtCount('formations'), bg: 'bg-blue-50' },
            { icon: <Building2 size={16} className="text-purple-600" />, label: 'Clubs affiliés', value: fmtCount('clubs'), bg: 'bg-purple-50' },
          ].map((kpi) => (
            <div key={kpi.label} className="bg-white rounded-xl border border-navy-100 p-4 flex items-center gap-3 card-shadow">
              <div className={`w-9 h-9 rounded-lg ${kpi.bg} flex items-center justify-center shrink-0`}>
                {kpi.icon}
              </div>
              <div>
                <p className="text-xl font-800 text-navy-800">{kpi.value}</p>
                <p className="text-xs text-navy-400 leading-tight">{kpi.label}</p>
              </div>
            </div>
          ))}
        </div>

        {/* Section: Registrations & Podiums */}
        <div className="mb-3">
          <div className="flex items-center gap-2 mb-4">
            <div className="w-1 h-5 rounded-full bg-gradient-to-b from-red-500 to-violet-500" />
            <h2 className="text-sm font-700 text-navy-700 uppercase tracking-wider">Inscriptions & Classements</h2>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6 mb-8">
            {exportCards.filter((c) => ['kyorugi_regs', 'poomsae_regs', 'podiums'].includes(c.id)).map((card) => (
              <ExportCard key={card.id} {...card} />
            ))}
          </div>
        </div>

        {/* Section: Federation data */}
        <div className="mb-3">
          <div className="flex items-center gap-2 mb-4">
            <div className="w-1 h-5 rounded-full bg-gradient-to-b from-primary-500 to-emerald-500" />
            <h2 className="text-sm font-700 text-navy-700 uppercase tracking-wider">Données Fédérales</h2>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6 mb-8">
            {exportCards.filter((c) => !['kyorugi_regs', 'poomsae_regs', 'podiums'].includes(c.id)).map((card) => (
              <ExportCard key={card.id} {...card} />
            ))}
          </div>
        </div>

        {/* Usage note */}
        <div className="bg-white rounded-2xl border border-navy-100 p-5 card-shadow">
          <div className="flex items-start gap-3">
            <div className="w-8 h-8 rounded-lg bg-navy-50 flex items-center justify-center shrink-0 mt-0.5">
              <Shield size={15} className="text-navy-500" />
            </div>
            <div>
              <p className="text-sm font-700 text-navy-800 mb-1">Utilisation des exports</p>
              <ul className="text-sm text-navy-500 space-y-1 list-disc list-inside">
                <li><span className="font-600 text-navy-700">CSV</span> — Importable dans Excel, Google Sheets ou tout logiciel de gestion fédérale.</li>
                <li><span className="font-600 text-navy-700">PDF</span> — Ouvre une fenêtre d'impression. Utilisez <kbd className="px-1.5 py-0.5 rounded bg-navy-100 text-xs font-mono">Ctrl+P</kbd> / <kbd className="px-1.5 py-0.5 rounded bg-navy-100 text-xs font-mono">⌘+P</kbd> pour enregistrer en PDF.</li>
                <li><span className="font-600 text-navy-700">Inscriptions</span> — Kyorugi et Poomsae avec statuts d'approbation pour vérification par les clubs.</li>
                <li><span className="font-600 text-navy-700">Podiums</span> — Palmarès complet Kyorugi + Poomsae pour les dossiers de la fédération.</li>
                <li><span className="font-600 text-navy-700">Filtres de date</span> — Sélectionnez une période pour limiter les données exportées à une plage de dates précise.</li>
              </ul>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
