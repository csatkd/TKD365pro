'use client';
import React, { useState, useEffect } from 'react';
import Link from '@/lib/next-compat/link';
import { Trophy, Calendar, Users, Star, Shield, ChevronRight, MapPin, Award, TrendingUp, Globe, Zap, ArrowRight, CheckCircle } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';

// ─── Types ────────────────────────────────────────────────────────────────────

interface FedStats {
  athletes: string;
  clubs: string;
  competitions: string;
  ligues: string;
  gradePassages: string;
}

interface LiveEvent {
  id: string;
  title: string;
  type: string;
  date: string;
  city: string;
  venue: string;
  level: string;
  spots: number;
  registered: number;
  color: string;
  isFallback?: boolean;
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
  if (n >= 1000) return (n / 1000).toFixed(1).replace('.0', '') + ' k';
  return n.toLocaleString('fr-FR');
}

// ─── Static fallback data ─────────────────────────────────────────────────────

const FALLBACK_EVENTS: LiveEvent[] = [
{ id: 'e1', title: 'Championnat National Kyorugi 2026', type: 'Kyorugi', date: '10–12 Avr 2026', city: 'Abidjan', venue: 'Palais des Sports de Treichville', level: 'National', spots: 320, registered: 284, color: 'from-orange-500 to-red-600', isFallback: true },
{ id: 'e2', title: 'Open International Poomsae — Abidjan 2026', type: 'Poomsae', date: '11–13 Avr 2026', city: 'Abidjan', venue: 'Salle Omnisports de Cocody', level: 'International', spots: 200, registered: 156, color: 'from-purple-500 to-indigo-600', isFallback: true },
{ id: 'e3', title: 'Stage National Arbitres & Juges', type: 'Formation', date: '17–18 Mai 2026', city: 'Abidjan', venue: 'Centre Sportif National', level: 'National', spots: 50, registered: 34, color: 'from-teal-500 to-green-600', isFallback: true },
{ id: 'e4', title: 'Coupe des Ligues — Kyorugi Bouaké', type: 'Kyorugi', date: '2–3 Mai 2026', city: 'Bouaké', venue: 'Salle Municipale de Bouaké', level: 'Régional', spots: 160, registered: 98, color: 'from-amber-500 to-orange-600', isFallback: true }];


const FALLBACK_LEADERBOARD: RankedAthlete[] = [
{ rank: 1, name: 'Kouassi Yao Armand', club: 'Club Olympique Abidjan', category: '-58kg', points: 1840, gold: 5, silver: 2 },
{ rank: 2, name: 'Diallo Fatoumata', club: 'Académie TKD Cocody', category: '-49kg', points: 1760, gold: 5, silver: 1 },
{ rank: 3, name: 'N\'Guessan Koffi', club: 'Sporting Club Bouaké', category: '-80kg', points: 1920, gold: 6, silver: 1 },
{ rank: 4, name: 'Ouattara Aminata', club: 'Club Olympique Abidjan', category: '-49kg', points: 1540, gold: 4, silver: 2 },
{ rank: 5, name: 'Traoré Mamadou', club: 'Académie TKD Cocody', category: '-58kg', points: 1620, gold: 4, silver: 3 }];


const testimonials = [
{
  id: 't1',
  name: 'Kouassi Yao Armand',
  role: 'Champion National Kyorugi',
  club: 'Club Olympique Abidjan',
  belt: '2e Dan',
  quote: 'La plateforme FITKD a transformé ma façon de suivre mes performances. Je peux analyser chaque combat, voir mes statistiques en temps réel et planifier mes entraînements avec mon coach depuis n\'importe où.',
  image: "https://img.rocket.new/generatedImages/rocket_gen_img_1aae76709-1778484084496.png",
  alt: 'Portrait de Kouassi Yao Armand, champion national de taekwondo de Côte d\'Ivoire',
  medals: '5 Or · 2 Argent'
},
{
  id: 't2',
  name: 'Diallo Fatoumata',
  role: 'Athlète Nationale Poomsae',
  club: 'Académie TKD Cocody',
  belt: '3e Dan',
  quote: 'Grâce à la gestion numérique des grades et des certifications FITKD, j\'ai pu suivre ma progression de ceinture blanche jusqu\'au 3e Dan avec tous mes résultats documentés. C\'est une vraie révolution pour le taekwondo ivoirien.',
  image: "https://img.rocket.new/generatedImages/rocket_gen_img_1aae76709-1778484084496.png",
  alt: 'Portrait de Diallo Fatoumata, athlète nationale ivoirienne de poomsae',
  medals: '5 Or · 1 Argent'
},
{
  id: 't3',
  name: 'Coach Koné Drissa',
  role: 'Directeur Technique National',
  club: 'FITKD',
  belt: '6e Dan',
  quote: 'En tant que DTN de la FITKD, j\'ai maintenant une vue complète sur tous nos athlètes — leurs forces, leurs faiblesses, leur assiduité. La plateforme me permet de personnaliser chaque programme d\'entraînement pour représenter dignement la Côte d\'Ivoire.',
  image: "https://img.rocket.new/generatedImages/rocket_gen_img_196ac41a9-1763291903162.png",
  alt: 'Portrait du Coach Koné Drissa, Directeur Technique National de la FITKD',
  medals: '15 ans d\'expérience'
}];


// ─── Page ─────────────────────────────────────────────────────────────────────

export default function FederationLandingPage() {
  const [activeTab, setActiveTab] = useState<'kyorugi' | 'poomsae'>('kyorugi');
  const [mounted, setMounted] = useState(false);

  // Real data state
  const [stats, setStats] = useState<FedStats>({
    athletes: '4 218',
    clubs: '312',
    competitions: '63',
    ligues: '14',
    gradePassages: '1 047'
  });
  const [events, setEvents] = useState<LiveEvent[]>(FALLBACK_EVENTS);
  const [leaderboard, setLeaderboard] = useState<RankedAthlete[]>(FALLBACK_LEADERBOARD);
  const [loadingStats, setLoadingStats] = useState(true);
  const [loadingEvents, setLoadingEvents] = useState(true);
  const [loadingLeaderboard, setLoadingLeaderboard] = useState(true);

  useEffect(() => {
    setMounted(true);
    const supabase = createClient();

    // ── Fetch federation stats ──────────────────────────────────────────────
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
        supabase.from('competitions').select('id', { count: 'exact', head: true }),
        supabase.from('ligues').select('id', { count: 'exact', head: true }),
        supabase.from('grade_passages').select('id', { count: 'exact', head: true })]
        );

        const athleteCount = athleteResult.count;
        const clubCount = clubResult.count;
        const compCount = compResult.count;
        const ligueCount = ligueResult.count;
        const gradeCount = gradeResult.count;

        setStats({
          athletes: athleteCount != null && athleteCount > 0 ? formatCount(athleteCount) : '4 218',
          clubs: clubCount != null && clubCount > 0 ? formatCount(clubCount) : '312',
          competitions: compCount != null && compCount > 0 ? formatCount(compCount) : '63',
          ligues: ligueCount != null && ligueCount > 0 ? formatCount(ligueCount) : '14',
          gradePassages: gradeCount != null && gradeCount > 0 ? formatCount(gradeCount) : '1 047'
        });
      } catch {











































































        // keep fallback values
      } finally {setLoadingStats(false);}} // ── Fetch upcoming events ───────────────────────────────────────────────
    async function fetchEvents() {try {const today = new Date().toISOString().split('T')[0];const { data, error } = await supabase.from('tkd_events').select('id, title, event_type, event_level, date_start, date_end, city, venue, participant_limit, participants_count').in('event_status', ['publié', 'en cours']).gte('date_start', today).order('date_start', { ascending: true }).limit(4);if (!error && data && data.length > 0) {const mapped: LiveEvent[] = data.map((e) => ({ id: e.id, title: e.title, type: e.event_type ?? 'Kyorugi', date: formatEventDate(e.date_start, e.date_end), city: e.city ?? '', venue: e.venue ?? '', level: e.event_level ?? 'National', spots: e.participant_limit ?? 100, registered: e.participants_count ?? 0, color: TYPE_COLORS[e.event_type ?? 'Kyorugi'] ?? 'from-orange-500 to-red-600' }));setEvents(mapped);}} catch {































        // keep fallback
      } finally {setLoadingEvents(false);}} // ── Fetch leaderboard ───────────────────────────────────────────────────
    async function fetchLeaderboard() {try {const currentSeason = '2027';const { data, error } = await supabase.from('season_athlete_rankings').select('rank_position, athlete_name, club_name, category, total_points, gold, silver').eq('season', currentSeason).order('rank_position', { ascending: true }).limit(5);if (!error && data && data.length > 0) {const mapped: RankedAthlete[] = data.map((r, i) => ({ rank: r.rank_position ?? i + 1, name: r.athlete_name, club: r.club_name ?? '', category: r.category ?? '', points: r.total_points ?? 0, gold: r.gold ?? 0, silver: r.silver ?? 0 }));setLeaderboard(mapped);}} catch {



























        // keep fallback
      } finally {setLoadingLeaderboard(false);}}fetchStats();fetchEvents();fetchLeaderboard();}, []);const statsConfig = [{ value: stats.athletes, label: 'Athlètes licenciés', icon: Users, color: 'text-orange-500' }, { value: stats.clubs, label: 'Clubs affiliés', icon: Shield, color: 'text-teal-500' }, { value: stats.competitions, label: 'Compétitions / saison', icon: Trophy, color: 'text-amber-500' }, { value: stats.ligues, label: 'Ligues régionales', icon: Globe, color: 'text-blue-500' }, { value: stats.gradePassages, label: 'Passages de grade', icon: Award, color: 'text-purple-500' }, { value: '97%', label: 'Taux de satisfaction', icon: Star, color: 'text-rose-500' }];return <div className="min-h-screen bg-slate-50 font-sans">
      {/* Schema markup */}
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify({ '@context': 'https://schema.org', '@type': 'SoftwareApplication', name: 'Fédération Ivoirienne de Taekwondo', description: 'Plateforme de gestion des compétitions, grades, formations et activités de taekwondo', url: `${import.meta.env.VITE_SITE_URL || window.location.origin}/federation-landing`, applicationCategory: 'SportsApplication', offers: { '@type': 'Offer', price: '0', priceCurrency: 'DZD' }, aggregateRating: { '@type': 'AggregateRating', ratingValue: '4.8', ratingCount: '847' } }) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify({ '@context': 'https://schema.org', '@type': 'WebPage', name: 'Fédération Ivoirienne de Taekwondo', description: 'Plateforme officielle de la Fédération Ivoirienne de Taekwondo', url: `${import.meta.env.VITE_SITE_URL || window.location.origin}/federation-landing`, publisher: { '@type': 'Organization', name: 'Fédération Ivoirienne de Taekwondo', logo: `${import.meta.env.VITE_SITE_URL || window.location.origin}/assets/images/app_logo.png` } }) }} />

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
            <a href="#testimonials" className="text-sm font-500 text-slate-500 hover:text-orange-600 transition-colors">Témoignages</a>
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
      <section className="relative overflow-hidden bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900 py-16 sm:py-24">
        <div className="absolute inset-0 overflow-hidden pointer-events-none">
          <div className="absolute -top-24 -right-24 w-96 h-96 bg-orange-500/10 rounded-full blur-3xl" />
          <div className="absolute -bottom-24 -left-24 w-96 h-96 bg-teal-500/10 rounded-full blur-3xl" />
          <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[600px] h-[600px] bg-orange-500/5 rounded-full blur-3xl" />
        </div>
        <div className="relative max-w-6xl mx-auto px-4 sm:px-6 bg-[rgba(252,252,252,0)]">
          <div className="max-w-3xl">
            <div className="flex flex-wrap items-center gap-2 mb-6">
              <span className="px-3 py-1 rounded-full bg-orange-500/20 text-orange-300 text-xs font-600 border border-orange-500/30">
                🏆 Saison 2027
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
              Rejoignez {loadingStats ? '...' : stats.athletes} athlètes, {loadingStats ? '...' : stats.clubs} clubs et des centaines de compétitions nationales et internationales. Gérez vos licences, suivez vos performances et progressez avec les meilleurs.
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
      <section className="bg-white border-b border-slate-100 py-10">
        <div className="max-w-6xl mx-auto px-4 sm:px-6">
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4 sm:gap-6">
            {statsConfig.map((s) => {const IconComponent = s.icon;return <div key={s.label} className="text-center">
                  <IconComponent size={20} className={`${s.color} mx-auto mb-2`} />
                  <div className={`text-xl sm:text-2xl font-800 text-slate-800 transition-opacity duration-300 ${loadingStats ? 'opacity-40' : 'opacity-100'}`}>
                    {s.value}
                  </div>
                  <div className="text-xs text-slate-400 font-500 mt-0.5 leading-tight">{s.label}</div>
                </div>;})}
          </div>
        </div>
      </section>

      {/* ── Events ── */}
      <section id="events" className="py-14 sm:py-20">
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
            </div> : <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {events.map((event) => {const pct = event.spots > 0 ? Math.min(100, Math.round(event.registered / event.spots * 100)) : 0;return <div key={event.id} className="bg-white rounded-2xl border border-slate-100 overflow-hidden hover:shadow-lg transition-all duration-300 hover:-translate-y-0.5 group">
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
                      {event.spots > 0 && <div className="mb-3">
                          <div className="flex justify-between text-xs mb-1.5">
                            <span className="text-slate-500 font-500">{event.registered} inscrits</span>
                            <span className="text-slate-400">{event.spots} places</span>
                          </div>
                          <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
                            <div className={`h-full bg-gradient-to-r ${event.color} rounded-full transition-all duration-500`} style={{ width: `${pct}%` }} />
                          </div>
                        </div>}
                      <Link href={event.isFallback ? '/events-publics' : `/events-publics?eventId=${encodeURIComponent(event.id)}`} className="flex items-center justify-center gap-1.5 w-full py-2 rounded-xl bg-slate-50 hover:bg-orange-50 border border-slate-200 hover:border-orange-200 text-xs font-600 text-slate-600 hover:text-orange-600 transition-all duration-200 active:scale-95">
                        {event.isFallback ? 'Voir les événements' : "S'inscrire"} <ArrowRight size={12} />
                      </Link>
                    </div>
                  </div>;})}
            </div>}
        </div>
      </section>

      {/* ── Leaderboard ── */}
      <section id="leaderboard" className="py-14 sm:py-20 bg-white">
        <div className="max-w-6xl mx-auto px-4 sm:px-6">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
            <div>
              <div className="text-xs font-700 text-amber-500 uppercase tracking-widest mb-2">Palmarès</div>
              <h2 className="text-2xl sm:text-3xl font-800 text-slate-800">Classement national</h2>
              <p className="text-slate-400 text-sm mt-1">Top athlètes de la saison 2027</p>
            </div>
            <div className="flex items-center gap-2 bg-slate-100 rounded-xl p-1 self-start sm:self-auto">
              {(['kyorugi', 'poomsae'] as const).map((t) => <button key={t} onClick={() => setActiveTab(t)} className={`px-4 py-1.5 rounded-lg text-sm font-600 transition-all duration-200 capitalize ${activeTab === t ? 'bg-white text-slate-800 shadow-sm' : 'text-slate-400 hover:text-slate-600'}`}>
                  {t.charAt(0).toUpperCase() + t.slice(1)}
                </button>)}
            </div>
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
            <div className="space-y-2">
              <div className="flex items-center gap-2 mb-4">
                <Trophy size={16} className="text-amber-500" />
                <span className="text-sm font-700 text-slate-700">Top 5 — {activeTab === 'kyorugi' ? 'Kyorugi' : 'Poomsae'}</span>
              </div>
              {loadingLeaderboard ?
            <div className="space-y-2">
                  {[...Array(5)].map((_, i) =>
              <div key={i} className="h-14 bg-slate-100 rounded-xl animate-pulse" />
              )}
                </div> :

            leaderboard.map((athlete, index) => {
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

      {/* ── Testimonials ── */}
      <section id="testimonials" className="py-14 sm:py-20 bg-slate-50">
        <div className="max-w-6xl mx-auto px-4 sm:px-6">
          <div className="text-center mb-10">
            <div className="text-xs font-700 text-teal-500 uppercase tracking-widest mb-2">Témoignages</div>
            <h2 className="text-2xl sm:text-3xl font-800 text-slate-800">Ce que disent nos athlètes</h2>
            <p className="text-slate-400 text-sm mt-2 max-w-md mx-auto">Des champions nationaux aux jeunes talents, ils font confiance à la plateforme</p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {testimonials.map((t) =>
          <div key={t.id} className="bg-white rounded-2xl border border-slate-100 p-6 hover:shadow-md transition-all duration-300 flex flex-col gap-4">
                <div className="flex items-start gap-1 text-amber-400">
                  {[...Array(5)].map((_, i) => <Star key={i} size={14} fill="currentColor" />)}
                </div>
                <p className="text-sm text-slate-600 leading-relaxed flex-1 italic">"{t.quote}"</p>
                <div className="flex items-center gap-3 pt-2 border-t border-slate-50">
                  <img src={t.image} alt={t.alt} className="w-10 h-10 rounded-full object-cover ring-2 ring-orange-100" />
                  <div className="min-w-0">
                    <div className="text-sm font-700 text-slate-800 truncate">{t.name}</div>
                    <div className="text-xs text-slate-400 truncate">{t.role} · {t.belt}</div>
                  </div>
                  <span className="ml-auto text-xs font-600 text-orange-600 bg-orange-50 px-2 py-1 rounded-lg shrink-0">{t.medals}</span>
                </div>
              </div>
          )}
          </div>
        </div>
      </section>

      {/* ── Federation Values ── */}
      <section className="py-14 sm:py-20 bg-white">
        <div className="max-w-6xl mx-auto px-4 sm:px-6">
          <div className="text-center mb-10">
            <div className="text-xs font-700 text-purple-500 uppercase tracking-widest mb-2">Notre mission</div>
            <h2 className="text-2xl sm:text-3xl font-800 text-slate-800">Les valeurs de la fédération</h2>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {[
          { icon: Shield, title: 'Excellence sportive', desc: 'Des standards WT internationaux appliqués à chaque compétition nationale.' },
          { icon: Users, title: 'Développement des athlètes', desc: `Suivi personnalisé de ${loadingStats ? '...' : stats.athletes} athlètes de la ceinture blanche au Dan.` },
          { icon: Globe, title: 'Rayonnement national', desc: `Présence dans ${loadingStats ? '...' : stats.ligues} ligues régionales avec ${loadingStats ? '...' : stats.clubs} clubs affiliés actifs.` },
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
      <section id="join" className="py-14 sm:py-20 gradient-navy relative overflow-hidden">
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
            <div className="text-xs text-slate-500">© {mounted ? new Date().getFullYear() : '2026'} FITKD. Tous droits réservés.</div>
          </div>
        </div>
      </footer>
    </div>;

}