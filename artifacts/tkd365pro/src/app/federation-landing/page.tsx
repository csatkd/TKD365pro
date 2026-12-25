'use client';
import React, { useState, useEffect } from 'react';
import Link from '@/lib/next-compat/link';
import { getStandardFooterText } from '@/lib/footerBranding';
import { Trophy, Calendar, Users, Shield, ChevronRight, MapPin, Award, TrendingUp, Globe, Zap, ArrowRight, CheckCircle } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useCurrentSeasonYear } from '@/lib/annualSeason';

// ─── Types ────────────────────────────────────────────────────────────────────

interface FedStats {
  athletes: number | null;
  clubs: number | null;
  competitions: number | null;
  ligues: number | null;
  gradePassages: number | null;
}

interface LiveEvent {
  id: string;
  title: string;
  type: string;
  date: string;
  city: string;
  venue: string;
  level: string;
  spots: number | null;
  registered: number | null;
  color: string;
}

interface RankedAthlete {
  rank: number;
  name: string;
  club: string;
  category: string;
  points: number;
  gold: number;
  silver: number;
}

interface PublicFederationPartner {
  id: string;
  organization_name: string;
  category: string;
  logo_url: string | null;
  website_url: string | null;
  public_sort_order: number;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

const TYPE_COLORS: Record<string, string> = {
  Kyorugi: 'from-orange-500 to-red-600',
  Poomsae: 'from-purple-500 to-indigo-600',
  Formation: 'from-teal-500 to-green-600',
  Casse: 'from-amber-500 to-orange-600'
};

function formatEventDate(start: string, end?: string | null): string {
  const s = new Date(start);
  const day = s.getDate();
  const month = s.toLocaleDateString('fr-FR', { month: 'short' });
  const year = s.getFullYear();
  if (!end || end === start) return `${day} ${month} ${year}`;
  const e = new Date(end);
  return `${day}–${e.getDate()} ${month} ${year}`;
}

function formatCount(n: number): string {
  return n.toLocaleString('fr-FR');
}

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function FederationLandingPage() {
  const currentSeasonYear = useCurrentSeasonYear();
  const [mounted, setMounted] = useState(false);

  const [stats, setStats] = useState<FedStats>({
    athletes: null,
    clubs: null,
    competitions: null,
    ligues: null,
    gradePassages: null
  });
  const [events, setEvents] = useState<LiveEvent[]>([]);
  const [leaderboard, setLeaderboard] = useState<RankedAthlete[]>([]);
  const [loadingStats, setLoadingStats] = useState(true);
  const [loadingEvents, setLoadingEvents] = useState(true);
  const [loadingLeaderboard, setLoadingLeaderboard] = useState(true);
  const [statsError, setStatsError] = useState(false);
  const [eventsError, setEventsError] = useState(false);
  const [leaderboardError, setLeaderboardError] = useState(false);
  const [publicPartners, setPublicPartners] = useState<PublicFederationPartner[]>([]);
  const [publicPartnersLoading, setPublicPartnersLoading] = useState(true);
  const [publicPartnersError, setPublicPartnersError] = useState(false);

  useEffect(() => {
    setMounted(true);
    const supabase = createClient();
    let partnerRequestCancelled = false;
    const fetchPublicPartners = async () => {
      try {
        const { data, error } = await supabase.rpc('list_public_federation_partners');
        if (error) throw error;
        if (partnerRequestCancelled) return;
        setPublicPartners((data ?? []) as PublicFederationPartner[]);
        setPublicPartnersError(false);
      } catch {
        if (partnerRequestCancelled) return;
        setPublicPartners([]);
        setPublicPartnersError(true);
      } finally {
        if (!partnerRequestCancelled) setPublicPartnersLoading(false);
      }
    };
    void fetchPublicPartners();

    // ── Fetch federation stats ──────────────────────────────────────────────
    let cancelled = false;
    async function fetchStats() {
      try {
        const [
        athleteResult,
        clubResult,
        compResult,
        ligueResult,
        gradeResult] =
        await Promise.all([
        supabase.from('athletes').select('id', { count: 'exact', head: true }).eq('status', 'actif'),
        supabase.from('clubs').select('id', { count: 'exact', head: true }).eq('status', 'actif'),
        supabase.from('competitions').select('id', { count: 'exact', head: true })
          .gte('date_start', `${currentSeasonYear}-01-01`)
          .lt('date_start', `${currentSeasonYear + 1}-01-01`),
        supabase.from('ligues').select('id', { count: 'exact', head: true }),
        supabase.from('grade_passages').select('id', { count: 'exact', head: true })
          .gte('exam_date', `${currentSeasonYear}-01-01`)
          .lt('exam_date', `${currentSeasonYear + 1}-01-01`)]
        );

        const athleteCount = athleteResult.count;
        const clubCount = clubResult.count;
        const compCount = compResult.count;
        const ligueCount = ligueResult.count;
        const gradeCount = gradeResult.count;

        if (cancelled) return;
        setStats({
          athletes: athleteResult.error ? null : athleteCount ?? 0,
          clubs: clubResult.error ? null : clubCount ?? 0,
          competitions: compResult.error ? null : compCount ?? 0,
          ligues: ligueResult.error ? null : ligueCount ?? 0,
          gradePassages: gradeResult.error ? null : gradeCount ?? 0
        });
        setStatsError([athleteResult, clubResult, compResult, ligueResult, gradeResult].some((result) => result.error));
      } catch {











































































        if (cancelled) return;
        setStatsError(true);
        setStats({ athletes: null, clubs: null, competitions: null, ligues: null, gradePassages: null });
      } finally {if (!cancelled) setLoadingStats(false);}} // ── Fetch upcoming events ───────────────────────────────────────────────
    async function fetchEvents() {
      try {
        const today = new Date().toISOString().split('T')[0];
        const { data, error } = await supabase
          .from('tkd_events')
          .select('id, title, event_type, event_level, date_start, date_end, city, venue, participant_limit, participants_count')
          .in('event_status', ['publié', 'en cours'])
          .gte('date_start', today)
          .order('date_start', { ascending: true })
          .limit(4);
        if (error) throw error;
        if (cancelled) return;
        setEvents((data ?? []).map((event) => ({
          id: event.id,
          title: event.title,
          type: event.event_type ?? 'Activité',
          date: formatEventDate(event.date_start, event.date_end),
          city: event.city ?? '',
          venue: event.venue ?? '',
          level: event.event_level ?? 'National',
          spots: event.participant_limit,
          registered: event.participants_count,
          color: TYPE_COLORS[event.event_type ?? ''] ?? 'from-orange-500 to-red-600'
        })));
        setEventsError(false);
      } catch {
        if (cancelled) return;
        setEventsError(true);
        setEvents([]);































        // No demonstration data is substituted when the live query fails.
      } finally {if (!cancelled) setLoadingEvents(false);}} // ── Fetch leaderboard ───────────────────────────────────────────────────
    async function fetchLeaderboard() {
      try {
        const { data, error } = await supabase
          .from('season_athlete_rankings')
          .select('rank_position, athlete_name, club_name, category, total_points, gold, silver')
          .eq('season', String(currentSeasonYear))
          .order('rank_position', { ascending: true })
          .limit(5);
        if (error) throw error;
        if (cancelled) return;
        setLeaderboard((data ?? []).map((row, index) => ({
          rank: row.rank_position ?? index + 1,
          name: row.athlete_name,
          club: row.club_name ?? '',
          category: row.category ?? '',
          points: row.total_points ?? 0,
          gold: row.gold ?? 0,
          silver: row.silver ?? 0
        })));
        setLeaderboardError(false);
      } catch {
        if (cancelled) return;
        setLeaderboardError(true);
        setLeaderboard([]);



























        // No demonstration data is substituted when the live query fails.
      } finally {if (!cancelled) setLoadingLeaderboard(false);}
    }

    void fetchStats();
    void fetchEvents();
    void fetchLeaderboard();
    const refreshInterval = window.setInterval(() => {
      void fetchStats();
      void fetchEvents();
      void fetchLeaderboard();
    }, 60_000);
    return () => {
      cancelled = true;
      partnerRequestCancelled = true;
      window.clearInterval(refreshInterval);
    };
  }, [currentSeasonYear]);

  const displayStat = (value: number | null) => loadingStats ? '…' : value === null ? '—' : formatCount(value);
  const statsConfig = [
    { value: displayStat(stats.athletes), label: 'Athlètes actifs', icon: Users, color: 'text-orange-500' },
    { value: displayStat(stats.clubs), label: 'Clubs actifs', icon: Shield, color: 'text-teal-500' },
    { value: displayStat(stats.competitions), label: `Compétitions ${currentSeasonYear}`, icon: Trophy, color: 'text-amber-500' },
    { value: displayStat(stats.ligues), label: 'Ligues', icon: Globe, color: 'text-blue-500' },
    { value: displayStat(stats.gradePassages), label: `Passages de grade ${currentSeasonYear}`, icon: Award, color: 'text-purple-500' }
  ];
  return <div className="min-h-screen bg-slate-50 font-sans">
      {/* Schema markup */}
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify({ '@context': 'https://schema.org', '@type': 'SoftwareApplication', name: 'Fédération Ivoirienne de Taekwondo', description: 'Plateforme de gestion des compétitions, grades, formations et activités de taekwondo', url: `${import.meta.env.VITE_SITE_URL || window.location.origin}/federation-landing`, applicationCategory: 'SportsApplication', offers: { '@type': 'Offer', price: '0', priceCurrency: 'XOF' } }) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify({ '@context': 'https://schema.org', '@type': 'WebPage', name: 'Fédération Ivoirienne de Taekwondo', description: 'Plateforme officielle de la Fédération Ivoirienne de Taekwondo', url: `${import.meta.env.VITE_SITE_URL || window.location.origin}/federation-landing`, publisher: { '@type': 'Organization', name: 'Fédération Ivoirienne de Taekwondo', logo: `${import.meta.env.VITE_SITE_URL || window.location.origin}/assets/images/tkd365-pro_logo-1787957938428.jpg` } }) }} />

      {/* ── Nav ── */}
      <nav className="sticky top-0 z-50 bg-white/90 backdrop-blur-md border-b border-slate-100 shadow-sm">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg gradient-orange flex items-center justify-center">
              <Trophy size={16} className="text-white" />
            </div>
            <div>
              <div className="text-sm font-800 text-slate-800 leading-none">FITKD</div>
              <div className="text-xs text-slate-400 leading-none mt-0.5 hidden sm:block">Fédération Ivoirienne de Taekwondo</div>
            </div>
          </div>
          <div className="hidden md:flex items-center gap-6">
            <a href="#events" className="text-sm font-500 text-slate-500 hover:text-orange-600 transition-colors">Événements</a>
            <a href="#leaderboard" className="text-sm font-500 text-slate-500 hover:text-orange-600 transition-colors">Classements</a>
            <a href="#join" className="text-sm font-500 text-slate-500 hover:text-orange-600 transition-colors">Rejoindre</a>
          </div>
          <div className="flex items-center gap-2">
            <Link href="/sign-up-login-screen" className="px-4 py-2 text-sm font-600 text-slate-600 hover:text-orange-600 transition-colors hidden sm:block">
              Connexion
            </Link>
            <Link href="/sign-up-login-screen?mode=signup" className="px-4 py-2 rounded-xl gradient-orange text-white text-sm font-700 hover:opacity-90 transition-all active:scale-95 shadow-sm">
              S'inscrire
            </Link>
          </div>
        </div>
      </nav>

      {/* ── Hero ── */}
      <section className="relative overflow-hidden bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900 py-12 sm:py-16">
        <div className="absolute inset-0 overflow-hidden pointer-events-none">
          <div className="absolute -top-24 -right-24 w-96 h-96 bg-orange-500/10 rounded-full blur-3xl" />
          <div className="absolute -bottom-24 -left-24 w-96 h-96 bg-teal-500/10 rounded-full blur-3xl" />
          <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[600px] h-[600px] bg-orange-500/5 rounded-full blur-3xl" />
        </div>
        <div className="relative max-w-6xl mx-auto px-4 sm:px-6 bg-[rgba(252,252,252,0)]">
          <div className="max-w-3xl">
            <div className="flex flex-wrap items-center gap-2 mb-6">
              <span className="px-3 py-1 rounded-full bg-orange-500/20 text-orange-300 text-xs font-600 border border-orange-500/30">
                🏆 Saison {currentSeasonYear}
              </span>
              <span className="px-3 py-1 rounded-full bg-teal-500/20 text-teal-300 text-xs font-600 border border-teal-500/30">
                ✓ Plateforme officielle
              </span>
            </div>
            <h1 className="text-3xl sm:text-5xl font-800 leading-tight mb-4 text-white">
              La Fédération Ivoirienne
              <span className="block mt-1 bg-[rgba(250,250,250,0)] text-white">de Taekwondo</span>
            </h1>
            <p className="text-slate-300 text-base sm:text-lg leading-relaxed mb-8 max-w-xl">
              Rejoignez {displayStat(stats.athletes)} athlètes actifs et {displayStat(stats.clubs)} clubs actifs. Consultez le calendrier des compétitions nationales et internationales, suivez vos performances et progressez avec les meilleurs.
            </p>
            <div className="flex flex-wrap gap-3">
              <Link href="/sign-up-login-screen?mode=signup" className="flex items-center gap-2 px-6 py-3 rounded-xl gradient-orange text-white font-700 hover:opacity-90 transition-all active:scale-95 shadow-lg shadow-orange-500/25">
                Rejoindre la fédération <ArrowRight size={16} />
              </Link>
              <a href="#events" className="flex items-center gap-2 px-6 py-3 rounded-xl bg-white/10 border border-white/20 text-white font-600 hover:bg-white/20 transition-all">
                <Calendar size={16} /> Voir les événements
              </a>
            </div>
          </div>
        </div>
      </section>

      {/* ── Social Proof Stats ── */}
      <section className="bg-white border-b border-slate-100 py-6">
        <div className="max-w-6xl mx-auto px-4 sm:px-6">
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4 sm:gap-6">
            {statsConfig.map((s) => {const IconComponent = s.icon;return <div key={s.label} className="text-center">
                  <IconComponent size={20} className={`${s.color} mx-auto mb-2`} />
                  <div className={`text-xl sm:text-2xl font-800 text-slate-800 transition-opacity duration-300 ${loadingStats ? 'opacity-40' : 'opacity-100'}`}>
                    {s.value}
                  </div>
                  <div className="text-xs text-slate-400 font-500 mt-0.5 leading-tight">{s.label}</div>
                </div>;})}
          </div>
          <p role="status" className="mt-4 text-center text-xs text-slate-500">
            {statsError ? 'Certaines statistiques ne sont pas disponibles actuellement.' : 'Données actualisées automatiquement chaque minute.'}
          </p>
        </div>
      </section>

      {/* Public partner logos are sourced solely from the restricted Supabase RPC. */}
      <section aria-label="Partenaires de la fédération" data-testid="section-public-federation-partners" className="border-b border-[#e4e9e4] bg-[#f6f7f2] py-8">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="shrink-0"><p className="text-[10px] font-bold uppercase tracking-[.18em] text-[#bc6040]">À nos côtés</p><h2 className="mt-1 font-display text-lg font-bold text-[#243e43]">Partenaires officiels</h2></div>
            {publicPartnersLoading ? <div data-testid="loading-public-federation-partners" className="flex flex-1 gap-3" aria-label="Chargement des partenaires">{[1, 2, 3].map((item) => <div key={item} className="h-[58px] flex-1 animate-pulse rounded-xl bg-[#e9ede7]" />)}</div>
              : publicPartnersError ? <p role="status" data-testid="status-public-federation-partners-unavailable" className="text-sm text-[#788583]">Les logos des partenaires sont momentanément indisponibles.</p>
                : publicPartners.length === 0 ? <p data-testid="empty-public-federation-partners" className="text-sm text-[#788583]">Aucun logo partenaire publié pour le moment.</p>
                  : <div data-testid="list-public-federation-partners" className="flex min-w-0 flex-wrap items-center gap-3 sm:justify-end">{publicPartners.map((partner) => {
                  const logo = partner.logo_url ? <img src={partner.logo_url} alt={partner.organization_name} loading="lazy" className="h-12 max-w-[160px] object-contain" /> : <span className="text-sm font-bold text-[#496267]">{partner.organization_name}</span>;
                   return partner.website_url ? <a key={partner.id} data-testid={`link-public-partner-${partner.id}`} href={partner.website_url} target="_blank" rel="noopener noreferrer" aria-label={`Site de ${partner.organization_name}`} className="flex h-[62px] min-w-[124px] items-center justify-center rounded-xl border border-[#e1e7e1] bg-white px-4 transition hover:border-[#d4a18a] hover:shadow-sm">{logo}</a>
                     : <div key={partner.id} data-testid={`card-public-partner-${partner.id}`} className="flex h-[62px] min-w-[124px] items-center justify-center rounded-xl border border-[#e1e7e1] bg-white px-4">{logo}</div>;
                })}</div>}
          </div>
        </div>
      </section>

      {/* ── Events ── */}
      <section id="events" className="py-10 sm:py-14">
        <div className="max-w-6xl mx-auto px-4 sm:px-6">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
            <div>
              <div className="text-xs font-700 text-orange-500 uppercase tracking-widest mb-2">Calendrier</div>
              <h2 className="text-2xl sm:text-3xl font-800 text-slate-800">Prochains événements</h2>
              <p className="text-slate-400 text-sm mt-1">Compétitions, stages et formations à venir</p>
            </div>
            <Link href="/events-publics" className="flex items-center gap-1.5 text-sm font-600 text-orange-600 hover:text-orange-700 transition-colors shrink-0">
              Voir tout le calendrier <ChevronRight size={16} />
            </Link>
          </div>

          {loadingEvents ? <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {[...Array(4)].map((_, i) => <div key={i} className="bg-white rounded-2xl border border-slate-100 h-56 animate-pulse" />)}
            </div> : eventsError ? <p role="status" className="rounded-2xl bg-white border border-slate-100 p-6 text-center text-sm text-slate-500">Le calendrier est momentanément indisponible.</p> : events.length === 0 ? <p className="rounded-2xl bg-white border border-slate-100 p-6 text-center text-sm text-slate-500">Aucun événement publié à venir.</p> : <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {events.map((event) => {const pct = event.spots != null && event.registered != null && event.spots > 0 ? Math.min(100, Math.round(event.registered / event.spots * 100)) : 0;return <div key={event.id} className="bg-white rounded-2xl border border-slate-100 overflow-hidden hover:shadow-lg transition-all duration-300 hover:-translate-y-0.5 group">
                    <div className={`h-1.5 bg-gradient-to-r ${event.color}`} />
                    <div className="p-5">
                      <div className="flex items-start justify-between gap-3 mb-3">
                        <span className={`inline-flex items-center px-2.5 py-1 rounded-lg text-xs font-600 bg-gradient-to-r ${event.color} text-white`}>
                          {event.type}
                        </span>
                        <span className="text-xs font-500 text-slate-400 bg-slate-50 px-2 py-1 rounded-lg">{event.level}</span>
                      </div>
                      <h3 className="text-sm font-700 text-slate-800 leading-snug mb-3 group-hover:text-orange-600 transition-colors">{event.title}</h3>
                      <div className="space-y-1.5 mb-4">
                        <div className="flex items-center gap-2 text-xs text-slate-500">
                          <Calendar size={12} className="text-orange-400 shrink-0" />
                          <span>{event.date}</span>
                        </div>
                        {(event.venue || event.city) && <div className="flex items-center gap-2 text-xs text-slate-500">
                            <MapPin size={12} className="text-teal-500 shrink-0" />
                            <span className="truncate">{[event.venue, event.city].filter(Boolean).join(', ')}</span>
                          </div>}
                      </div>
                      {event.spots != null && event.spots > 0 && event.registered != null && <div className="mb-3">
                          <div className="flex justify-between text-xs mb-1.5">
                            <span className="text-slate-500 font-500">{event.registered} inscrits</span>
                            <span className="text-slate-400">{event.spots} places</span>
                          </div>
                          <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
                            <div className={`h-full bg-gradient-to-r ${event.color} rounded-full transition-all duration-500`} style={{ width: `${pct}%` }} />
                          </div>
                        </div>}
                      <Link href={`/events-publics?eventId=${encodeURIComponent(event.id)}`} className="flex items-center justify-center gap-1.5 w-full py-2 rounded-xl bg-slate-50 hover:bg-orange-50 border border-slate-200 hover:border-orange-200 text-xs font-600 text-slate-600 hover:text-orange-600 transition-all duration-200 active:scale-95">
                        Voir l’événement <ArrowRight size={12} />
                      </Link>
                    </div>
                  </div>;})}
            </div>}
        </div>
      </section>

      {/* ── Leaderboard ── */}
      <section id="leaderboard" className="py-10 sm:py-14 bg-white">
        <div className="max-w-6xl mx-auto px-4 sm:px-6">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
            <div>
              <div className="text-xs font-700 text-amber-500 uppercase tracking-widest mb-2">Palmarès</div>
              <h2 className="text-2xl sm:text-3xl font-800 text-slate-800">Classement national</h2>
              <p className="text-slate-400 text-sm mt-1">Top athlètes de la saison {currentSeasonYear}</p>
            </div>
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
            <div className="space-y-2">
              <div className="flex items-center gap-2 mb-4">
                <Trophy size={16} className="text-amber-500" />
                <span className="text-sm font-700 text-slate-700">Top 5 national</span>
              </div>
              {loadingLeaderboard ?
            <div className="space-y-2">
                  {[...Array(5)].map((_, i) =>
              <div key={i} className="h-14 bg-slate-100 rounded-xl animate-pulse" />
              )}
                </div> :

            leaderboardError ? <p role="status" className="rounded-xl bg-slate-50 p-4 text-sm text-slate-500">Le classement est momentanément indisponible.</p> : leaderboard.length === 0 ? <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-500">Aucun classement publié pour la saison {currentSeasonYear}.</p> : leaderboard.map((athlete, index) => {
              const rankColors: Record<number, string> = { 1: 'text-amber-500', 2: 'text-slate-400', 3: 'text-amber-700' };
              const rankBg: Record<number, string> = { 1: 'bg-amber-50 border-amber-200', 2: 'bg-slate-50 border-slate-200', 3: 'bg-amber-50/60 border-amber-100' };
              return (
                <div key={athlete.rank} className={`flex items-center gap-3 p-3 rounded-xl border transition-all duration-200 hover:shadow-sm ${index < 3 ? rankBg[index + 1] : 'bg-white border-slate-100 hover:border-slate-200'}`}>
                      <div className={`w-8 h-8 rounded-lg flex items-center justify-center text-sm font-800 shrink-0 ${index < 3 ? rankColors[index + 1] : 'text-slate-400'} ${index < 3 ? 'bg-white shadow-sm' : ''}`}>
                        {index < 3 ? ['🥇', '🥈', '🥉'][index] : athlete.rank}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="text-sm font-700 text-slate-800 truncate">{athlete.name}</div>
                        <div className="text-xs text-slate-400 truncate">{athlete.club}{athlete.category ? ` · ${athlete.category}` : ''}</div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="text-sm font-800 text-slate-700">{athlete.points.toLocaleString('fr-FR')}</div>
                        <div className="text-xs text-amber-500 font-500">{athlete.gold}🥇 {athlete.silver}🥈</div>
                      </div>
                    </div>);

            })
            }
              <Link href="/public-results" className="flex items-center justify-center gap-2 mt-4 py-2.5 rounded-xl border border-slate-200 text-sm font-600 text-slate-500 hover:text-orange-600 hover:border-orange-200 transition-all">
                Classement complet <ChevronRight size={14} />
              </Link>
            </div>
            {/* Recruitment CTA */}
            <div className="bg-gradient-to-br from-slate-900 to-slate-800 rounded-2xl p-6 sm:p-8 flex flex-col justify-between gap-6">
              <div>
                <div className="w-12 h-12 rounded-xl bg-orange-500/20 flex items-center justify-center mb-4">
                  <TrendingUp size={24} className="text-orange-400" />
                </div>
                <h3 className="text-xl font-800 text-white mb-2">Vous êtes athlète ?</h3>
                <p className="text-slate-300 text-sm leading-relaxed">
                  Rejoignez la fédération pour accéder aux compétitions officielles, suivre vos performances et obtenir vos certifications reconnues.
                </p>
              </div>
              <div className="space-y-2">
                {['Licence officielle reconnue', 'Accès aux compétitions nationales', 'Suivi personnalisé de performance', 'Certifications de grade numériques'].map((item) =>
              <div key={item} className="flex items-center gap-2 text-sm text-slate-300">
                    <CheckCircle size={14} className="text-teal-400 shrink-0" />
                    {item}
                  </div>
              )}
              </div>
              <Link href="/sign-up-login-screen?mode=signup" className="flex items-center justify-center gap-2 py-3 rounded-xl gradient-orange text-white font-700 hover:opacity-90 transition-all active:scale-95">
                Créer mon compte athlète <ArrowRight size={16} />
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* ── Federation Values ── */}
      <section className="py-10 sm:py-14 bg-white">
        <div className="max-w-6xl mx-auto px-4 sm:px-6">
          <div className="text-center mb-10">
            <div className="text-xs font-700 text-purple-500 uppercase tracking-widest mb-2">Notre mission</div>
            <h2 className="text-2xl sm:text-3xl font-800 text-slate-800">Les valeurs de la fédération</h2>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {[
          { icon: Shield, title: 'Excellence sportive', desc: 'Des standards WT internationaux appliqués à chaque compétition nationale.' },
          { icon: Users, title: 'Développement des athlètes', desc: `Suivi personnalisé de ${displayStat(stats.athletes)} athlètes de la ceinture blanche au Dan.` },
          { icon: Globe, title: 'Rayonnement national', desc: `Présence dans ${displayStat(stats.ligues)} ligues avec ${displayStat(stats.clubs)} clubs actifs.` },
          { icon: Zap, title: 'Innovation digitale', desc: 'Plateforme numérique officielle pour la gestion des compétitions et des licences.' }].
          map((v) => {
            const IconComponent = v.icon;
            return (
              <div key={v.title} className="p-5 rounded-2xl border border-slate-100 hover:border-orange-200 hover:shadow-md transition-all duration-300 group">
                  <div className="w-10 h-10 rounded-xl bg-orange-50 group-hover:bg-orange-100 flex items-center justify-center mb-3 transition-colors">
                    <IconComponent size={20} className="text-orange-500" />
                  </div>
                  <h3 className="text-sm font-700 text-slate-800 mb-1.5">{v.title}</h3>
                  <p className="text-xs text-slate-400 leading-relaxed">{v.desc}</p>
                </div>);

          })}
          </div>
        </div>
      </section>

      {/* ── Join CTA ── */}
      <section id="join" className="py-10 sm:py-14 gradient-navy relative overflow-hidden">
        <div className="absolute inset-0 pointer-events-none">
          <div className="absolute top-0 right-0 w-64 h-64 bg-orange-500/10 rounded-full blur-3xl" />
          <div className="absolute bottom-0 left-0 w-64 h-64 bg-teal-500/10 rounded-full blur-3xl" />
        </div>
        <div className="relative max-w-3xl mx-auto px-4 sm:px-6 text-center">
          <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-orange-500/20 border border-orange-500/30 text-orange-300 text-sm font-600 mb-6">
            <Zap size={14} /> Rejoignez la communauté
          </div>
          <h2 className="text-2xl sm:text-4xl font-800 text-white mb-4">
            Prêt à rejoindre la fédération ?
          </h2>
          <p className="text-slate-300 text-base mb-8 max-w-xl mx-auto">
            Créez votre compte, obtenez votre licence officielle et participez aux compétitions nationales dès aujourd'hui.
          </p>
          <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
            <Link href="/sign-up-login-screen?mode=signup" className="w-full sm:w-auto flex items-center justify-center gap-2 px-8 py-3.5 rounded-xl gradient-orange text-white font-700 hover:opacity-90 transition-all active:scale-95 shadow-lg shadow-orange-500/25">
              Créer un compte <ArrowRight size={16} />
            </Link>
            <Link href="/events-publics" className="w-full sm:w-auto flex items-center justify-center gap-2 px-8 py-3.5 rounded-xl bg-white/10 border border-white/20 text-white font-600 hover:bg-white/20 transition-all">
              <Calendar size={16} /> Voir les événements
            </Link>
          </div>
        </div>
      </section>

      {/* ── Footer ── */}
      <footer className="bg-slate-900 py-10 border-t border-slate-800">
        <div className="max-w-6xl mx-auto px-4 sm:px-6">
          <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="flex items-center gap-2.5">
              <div className="w-7 h-7 rounded-lg gradient-orange flex items-center justify-center">
                <Trophy size={14} className="text-white" />
              </div>
              <span className="text-sm font-700 text-white">Fédération Ivoirienne de Taekwondo</span>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-4 sm:gap-6">
              <Link href="/events-publics" className="text-xs text-slate-400 hover:text-white transition-colors">Événements</Link>
              <Link href="/public-results" className="text-xs text-slate-400 hover:text-white transition-colors">Classements</Link>
              <Link href="/clubs-directory" className="text-xs text-slate-400 hover:text-white transition-colors">Clubs</Link>
              <Link href="/sign-up-login-screen" className="text-xs text-slate-400 hover:text-white transition-colors">Connexion</Link>
            </div>
            <div className="text-xs text-slate-500">FITKD · {getStandardFooterText()}</div>
          </div>
        </div>
      </footer>
    </div>;

}