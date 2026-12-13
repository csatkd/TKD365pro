'use client';
import React, { useState, useEffect, useRef } from 'react';
import Link from '@/lib/next-compat/link';
import Image from '@/lib/next-compat/image';
import { Trophy, Calendar, Users, Shield, ChevronRight, MapPin, Zap, ArrowRight, CheckCircle, QrCode, Scale, GitBranch, UserCheck, Monitor, BarChart2, Tv, Globe, Star, Swords, Activity, ClipboardList, Radio, Settings, ChevronDown, Menu, X, Clock, Target, Database, Wifi } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';

// ─── Types ────────────────────────────────────────────────────────────────────
interface UpcomingEvent {
  id: string;
  title: string;
  type: string;
  date: string;
  city: string;
  venue: string;
  level: string;
  spots: number;
  registered: number;
  image: string;
  alt: string;
  color: string;
  badge: string;
}

interface Feature {
  icon: React.ReactNode;
  title: string;
  description: string;
  tag?: string;
  span?: string;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────
const TYPE_COLORS: Record<string, { color: string; badge: string }> = {
  'Kyorugi':          { color: 'from-orange-600 to-red-700',    badge: 'bg-orange-500' },
  'Poomsae':          { color: 'from-purple-600 to-indigo-700', badge: 'bg-purple-500' },
  'Casse':            { color: 'from-red-600 to-rose-700',      badge: 'bg-red-500' },
  'Démonstration':    { color: 'from-blue-600 to-cyan-700',     badge: 'bg-blue-500' },
  'Formation':        { color: 'from-teal-600 to-green-700',    badge: 'bg-teal-500' },
  'Passage de Grade': { color: 'from-amber-600 to-yellow-700',  badge: 'bg-amber-500' },
};

const TYPE_IMAGES: Record<string, string> = {
  'Kyorugi':          '/assets/images/tkd_kyorugi_poster.png',
  'Poomsae':          '/assets/images/tkd_poomsae_poster.png',
  'Casse':            '/assets/images/tkd_casse_poster.png',
  'Démonstration':    '/assets/images/tkd_demo_poster.png',
  'Formation':        '/assets/images/tkd_formation_poster.png',
  'Passage de Grade': '/assets/images/tkd_grade_poster.png',
};

const TYPE_ALTS: Record<string, string> = {
  'Kyorugi':          'Deux athlètes africains de taekwondo en combat Kyorugi lors d\'un championnat national',
  'Poomsae':          'Athlète africain de taekwondo exécutant une forme Poomsae avec grâce et précision',
  'Casse':            'Athlète africain de taekwondo brisant des planches lors d\'une compétition de casse',
  'Démonstration':    'Groupe d\'athlètes africains de taekwondo réalisant une démonstration synchronisée sur scène',
  'Formation':        'Maître de taekwondo africain dirigeant une formation pour arbitres et entraîneurs',
  'Passage de Grade': 'Cérémonie de remise de ceinture noire lors d\'un passage de grade officiel en Côte d\'Ivoire',
};

const FR_MONTHS = ['janvier','février','mars','avril','mai','juin','juillet','août','septembre','octobre','novembre','décembre'];
const FR_MONTHS_SHORT = ['jan.','fév.','mar.','avr.','mai','juin','juil.','août','sep.','oct.','nov.','déc.'];

function formatEventDate(dateStart: string, dateEnd?: string | null): string {
  const [sy, sm, sd] = dateStart.split('-').map(Number);
  if (!dateEnd || dateEnd === dateStart) {
    return `${sd} ${FR_MONTHS[sm - 1]} ${sy}`;
  }
  const [ey, em, ed] = dateEnd.split('-').map(Number);
  if (sm === em && sy === ey) {
    return `${sd}–${ed} ${FR_MONTHS[sm - 1]} ${sy}`;
  }
  return `${sd} ${FR_MONTHS_SHORT[sm - 1]} – ${ed} ${FR_MONTHS_SHORT[em - 1]} ${ey}`;
}

// ─── Static data (non-events) ─────────────────────────────────────────────────
const typeColors: Record<string, string> = {
  'Kyorugi': 'bg-orange-100 text-orange-700 border-orange-200',
  'Poomsae': 'bg-purple-100 text-purple-700 border-purple-200',
  'Casse': 'bg-red-100 text-red-700 border-red-200',
  'Démonstration': 'bg-blue-100 text-blue-700 border-blue-200',
  'Formation': 'bg-teal-100 text-teal-700 border-teal-200',
  'Passage de Grade': 'bg-amber-100 text-amber-700 border-amber-200',
};

const stats = [
  { value: '12 847', label: 'Athlètes licenciés', icon: <Users className="w-5 h-5" /> },
  { value: '847', label: 'Clubs affiliés', icon: <Shield className="w-5 h-5" /> },
  { value: '320+', label: 'Événements/an', icon: <Calendar className="w-5 h-5" /> },
  { value: '48', label: 'Ligues couvertes', icon: <MapPin className="w-5 h-5" /> },
];

const modules = [
  {
    icon: <QrCode className="w-6 h-6" />,
    title: 'Vérification des Présences',
    description: 'Enregistrement manuel ou scan QR code sur les badges des athlètes. Validation instantanée des présences, pesées et données de participation.',
    tag: 'QR Code',
    color: 'bg-orange-50 border-orange-100',
    iconBg: 'bg-orange-100 text-orange-600',
  },
  {
    icon: <Users className="w-6 h-6" />,
    title: 'Portail d\'Inscription',
    description: 'Inscription en ligne pour clubs et athlètes. Suivi des droits d\'inscription, paiements et validation. Base de données centralisée avec licence, certificat médical, grade, photo ID.',
    tag: 'Inscriptions',
    color: 'bg-blue-50 border-blue-100',
    iconBg: 'bg-blue-100 text-blue-600',
  },
  {
    icon: <Scale className="w-6 h-6" />,
    title: 'Module de Pesée',
    description: 'Enregistrement des données de pesée pour valider la participation effective. Division automatique par âge, sexe, poids (Kyorugi) ou grade (Poomsae).',
    tag: 'Pesée',
    color: 'bg-green-50 border-green-100',
    iconBg: 'bg-green-100 text-green-600',
  },
  {
    icon: <GitBranch className="w-6 h-6" />,
    title: 'Génération de Tableaux',
    description: 'Création automatique des tirages au sort : élimination directe, double élimination, repêchage, Round Robin. Brackets dynamiques mis à jour en temps réel.',
    tag: 'Brackets',
    color: 'bg-purple-50 border-purple-100',
    iconBg: 'bg-purple-100 text-purple-600',
  },
  {
    icon: <UserCheck className="w-6 h-6" />,
    title: 'Affectation des Arbitres',
    description: 'Planification des rotations d\'arbitres par aire de combat. Gestion des convocations, du staff organisationnel et suivi des officiels.',
    tag: 'Arbitrage',
    color: 'bg-teal-50 border-teal-100',
    iconBg: 'bg-teal-100 text-teal-600',
  },
  {
    icon: <Monitor className="w-6 h-6" />,
    title: 'Tableau de Bord Live',
    description: 'Pilotage des scores en direct sur chaque tatami. Tableau d\'affichage public avec points, avertissements Gam-jeom et chronomètre.',
    tag: 'Live Scoring',
    color: 'bg-red-50 border-red-100',
    iconBg: 'bg-red-100 text-red-600',
  },
  {
    icon: <ClipboardList className="w-6 h-6" />,
    title: 'Module de Réclamations',
    description: 'Enregistrement et traitement des recours sur les décisions de combat. Workflow de validation avec historique complet des protestations.',
    tag: 'Réclamations',
    color: 'bg-amber-50 border-amber-100',
    iconBg: 'bg-amber-100 text-amber-600',
  },
  {
    icon: <Radio className="w-6 h-6" />,
    title: 'Diffusion en Direct',
    description: 'Publication des résultats et tableaux de progression sur le web ou application mobile. Suivi en temps réel pour le public et les médias.',
    tag: 'Broadcast',
    color: 'bg-indigo-50 border-indigo-100',
    iconBg: 'bg-indigo-100 text-indigo-600',
  },
  {
    icon: <BarChart2 className="w-6 h-6" />,
    title: 'Statistiques & Rapports',
    description: 'Génération automatique des classements finaux, archivage des données d\'événement. Listes de classement pour meilleure équipe, club et athlète.',
    tag: 'Analytics',
    color: 'bg-slate-50 border-slate-100',
    iconBg: 'bg-slate-100 text-slate-600',
  },
  {
    icon: <Globe className="w-6 h-6" />,
    title: 'Page Résultats Publique',
    description: 'Page de résultats accessible après l\'événement. Classements définitifs, palmarès complets et archives consultables par tous.',
    tag: 'Public',
    color: 'bg-cyan-50 border-cyan-100',
    iconBg: 'bg-cyan-100 text-cyan-600',
  },
  {
    icon: <Tv className="w-6 h-6" />,
    title: 'Mode TV Cérémonie',
    description: 'Affichage optimisé pour grand écran lors des cérémonies de remise des prix. Présentation des podiums, médailles et classements en mode plein écran.',
    tag: 'TV Mode',
    color: 'bg-rose-50 border-rose-100',
    iconBg: 'bg-rose-100 text-rose-600',
  },
  {
    icon: <Wifi className="w-6 h-6" />,
    title: 'Intégration PSS Daedo & KPNP',
    description: 'Interfaçage avec les systèmes PSS Daedo et KPNP pour récupération automatique des données de combat et scoring en direct.',
    tag: 'PSS / KPNP',
    color: 'bg-orange-50 border-orange-100',
    iconBg: 'bg-orange-100 text-orange-600',
  },
];

const highlights = [
  { icon: <Database className="w-5 h-5" />, text: 'Base de données centralisée — licence, passeport fédéral, certificat médical, grade, photo ID' },
  { icon: <Target className="w-5 h-5" />, text: 'Catégorisation automatique par âge, sexe, poids (Kyorugi) ou grade (Poomsae)' },
  { icon: <Activity className="w-5 h-5" />, text: 'Scoring en direct sur chaque tatami avec intégration PSS Daedo et KPNP' },
  { icon: <Trophy className="w-5 h-5" />, text: 'Classements en temps réel — meilleure équipe, club, athlète' },
  { icon: <Shield className="w-5 h-5" />, text: 'Gestion des rôles : athlètes, coaches, arbitres, officiels, administrateurs' },
  { icon: <Clock className="w-5 h-5" />, text: 'Tableau d\'affichage public avec Gam-jeom, chronomètre et avertissements' },
];

// ─── Fallback mock events (shown while loading or if DB empty) ────────────────
const FALLBACK_EVENTS: UpcomingEvent[] = [
  {
    id: 'e1', title: 'Championnat National Kyorugi 2026', type: 'Kyorugi',
    date: '14–16 Mai 2026', city: 'Alger', venue: 'Salle Omnisports Harcha',
    level: 'National', spots: 128, registered: 84,
    image: '/assets/images/tkd_kyorugi_poster.png',
    alt: 'Deux athlètes de taekwondo en combat Kyorugi lors d\'un championnat national',
    color: 'from-orange-600 to-red-700', badge: 'bg-orange-500'
  },
  {
    id: 'e2', title: 'Open International Poomsae', type: 'Poomsae',
    date: '22 Juin 2026', city: 'Oran', venue: 'Palais des Sports',
    level: 'International', spots: 120, registered: 87,
    image: '/assets/images/tkd_poomsae_poster.png',
    alt: 'Athlète de taekwondo exécutant une forme Poomsae avec grâce et précision',
    color: 'from-purple-600 to-indigo-700', badge: 'bg-purple-500'
  },
  {
    id: 'e3', title: 'Compétition de Casse — Coupe Nationale', type: 'Casse',
    date: '5 Juillet 2026', city: 'Constantine', venue: 'Centre Sportif National',
    level: 'National', spots: 60, registered: 38,
    image: '/assets/images/tkd_casse_poster.png',
    alt: 'Athlète de taekwondo brisant des planches lors d\'une compétition de casse',
    color: 'from-red-600 to-rose-700', badge: 'bg-red-500'
  },
  {
    id: 'e4', title: 'Gala de Démonstration Nationale', type: 'Démonstration',
    date: '19 Juillet 2026', city: 'Annaba', venue: 'Salle Ahmed Zemmouri',
    level: 'National', spots: 80, registered: 45,
    image: '/assets/images/tkd_demo_poster.png',
    alt: 'Groupe d\'athlètes de taekwondo réalisant une démonstration synchronisée sur scène',
    color: 'from-blue-600 to-cyan-700', badge: 'bg-blue-500'
  },
  {
    id: 'e5', title: 'Stage National Arbitres & Entraîneurs', type: 'Formation',
    date: '2–4 Août 2026', city: 'Sétif', venue: 'Complexe Sportif Aïn El Fouara',
    level: 'National', spots: 40, registered: 22,
    image: '/assets/images/tkd_formation_poster.png',
    alt: 'Maître de taekwondo dirigeant une formation pour arbitres et entraîneurs',
    color: 'from-teal-600 to-green-700', badge: 'bg-teal-500'
  },
  {
    id: 'e6', title: 'Passage de Grades — Session Nationale', type: 'Passage de Grade',
    date: '30 Août 2026', city: 'Alger', venue: 'Fédération Nationale de Taekwondo',
    level: 'National', spots: 200, registered: 143,
    image: '/assets/images/tkd_grade_poster.png',
    alt: 'Cérémonie de remise de ceinture noire lors d\'un passage de grade officiel',
    color: 'from-amber-600 to-yellow-700', badge: 'bg-amber-500'
  },
];

// ─── Component ────────────────────────────────────────────────────────────────
export default function TKD365LandingPage() {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [upcomingEvents, setUpcomingEvents] = useState<UpcomingEvent[]>(FALLBACK_EVENTS);
  const [eventsLoading, setEventsLoading] = useState(false);
  const [mounted, setMounted] = useState(false);
  const heroRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setMounted(true);
    const handleScroll = () => {
      setScrolled(window.scrollY > 20);
    };
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  // Fetch events from Supabase
  useEffect(() => {
    async function fetchEvents() {
      try {
        const supabase = createClient();
        const today = new Date().toISOString().slice(0, 10);
        const { data, error } = await supabase
          .from('tkd_events')
          .select('id, title, event_type, event_level, event_status, date_start, date_end, city, venue, participant_limit, participants_count')
          .in('event_status', ['publié', 'en cours'])
          .gte('date_start', today)
          .order('date_start', { ascending: true })
          .limit(6);

        if (error) throw error;

        if (data && data.length > 0) {
          const mapped: UpcomingEvent[] = data.map((ev: any) => {
            const typeKey = ev.event_type as string;
            const colors = TYPE_COLORS[typeKey] ?? { color: 'from-gray-600 to-gray-700', badge: 'bg-gray-500' };
            return {
              id: ev.id,
              title: ev.title,
              type: typeKey,
              date: formatEventDate(ev.date_start, ev.date_end),
              city: ev.city ?? 'Algérie',
              venue: ev.venue ?? '',
              level: ev.event_level ?? 'National',
              spots: ev.participant_limit ?? 100,
              registered: ev.participants_count ?? 0,
              image: TYPE_IMAGES[typeKey] ?? '/assets/images/tkd_kyorugi_poster.png',
              alt: TYPE_ALTS[typeKey] ?? `Événement de taekwondo — ${ev.title}`,
              color: colors.color,
              badge: colors.badge,
            };
          });
          setUpcomingEvents(mapped);
        }
        // If no data, fallback events remain
      } catch (err) {
        console.error('Failed to fetch events from Supabase, using fallback data:', err);
        // Fallback events already set as initial state
      } finally {
        setEventsLoading(false);
      }
    }
    fetchEvents();
  }, []);

  const scrollTo = (id: string) => {
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      setMobileMenuOpen(false);
    }
  };

  return (
    <div suppressHydrationWarning className="min-h-screen bg-[#0A0F1E] text-white font-['Plus_Jakarta_Sans',sans-serif] overflow-x-hidden">

      {/* ── Navbar ── */}
      <nav suppressHydrationWarning className={`fixed top-0 left-0 right-0 z-50 transition-all duration-300 ${scrolled ? 'bg-[#0A0F1E]/95 backdrop-blur-md border-b border-white/10 shadow-lg' : 'bg-transparent'}`}>
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between h-16">
            {/* Logo */}
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl gradient-orange flex items-center justify-center shadow-lg">
                <Swords className="w-5 h-5 text-white" />
              </div>
              <div>
                <span className="text-lg font-bold text-white">TKD</span>
                <span className="text-lg font-bold text-orange-400">365 pro</span>
              </div>
            </div>

            {/* Desktop Nav */}
            <div className="hidden md:flex items-center gap-6">
              {[
                { label: 'Fonctionnalités', id: 'features' },
                { label: 'Événements', id: 'events' },
                { label: 'Modules', id: 'modules' },
                { label: 'À propos', id: 'about' },
              ].map(item => (
                <button
                  key={item.id}
                  onClick={() => scrollTo(item.id)}
                  className="text-sm text-white/70 hover:text-white transition-colors font-medium"
                >
                  {item.label}
                </button>
              ))}
            </div>

            {/* CTA */}
            <div className="hidden md:flex items-center gap-3">
              <Link href="/sign-up-login-screen" className="text-sm text-white/70 hover:text-white transition-colors font-medium px-4 py-2">
                Connexion
              </Link>
              <Link href="/sign-up-login-screen" className="text-sm font-semibold bg-orange-500 hover:bg-orange-600 text-white px-5 py-2 rounded-xl transition-all duration-200 shadow-lg shadow-orange-500/25">
                Inscription
              </Link>
            </div>

            {/* Mobile menu toggle */}
            <button
              className="md:hidden p-2 rounded-lg text-white/70 hover:text-white hover:bg-white/10 transition-colors"
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              aria-label="Menu"
            >
              <Menu className={`w-5 h-5 ${mobileMenuOpen ? 'hidden' : 'block'}`} />
              <X className={`w-5 h-5 ${mobileMenuOpen ? 'block' : 'hidden'}`} />
            </button>
          </div>
        </div>

        {/* Mobile Menu */}
        <div className={`md:hidden bg-[#0A0F1E]/98 backdrop-blur-md border-t border-white/10 px-4 py-4 space-y-2 ${mobileMenuOpen ? 'block' : 'hidden'}`}>
          {[
              { label: 'Fonctionnalités', id: 'features' },
              { label: 'Événements', id: 'events' },
              { label: 'Modules', id: 'modules' },
              { label: 'À propos', id: 'about' },
            ].map(item => (
              <button
                key={item.id}
                onClick={() => scrollTo(item.id)}
                className="block w-full text-left text-white/70 hover:text-white py-2 px-3 rounded-lg hover:bg-white/5 transition-colors text-sm font-medium"
              >
                {item.label}
              </button>
            ))}
            <div className="pt-2 border-t border-white/10 flex flex-col gap-2">
              <Link href="/sign-up-login-screen" className="text-center text-sm text-white/70 hover:text-white py-2 px-3 rounded-lg hover:bg-white/5 transition-colors font-medium">
                Connexion
              </Link>
              <Link href="/sign-up-login-screen" className="text-center text-sm font-semibold bg-orange-500 hover:bg-orange-600 text-white px-5 py-2.5 rounded-xl transition-colors">
                Inscription
              </Link>
            </div>
        </div>
      </nav>

      {/* ── Hero ── */}
      <section ref={heroRef} className="relative min-h-screen flex items-center pt-16 overflow-hidden">
        {/* Background layers */}
        <div className="absolute inset-0 bg-gradient-to-br from-[#0A0F1E] via-[#0D1530] to-[#0A0F1E]" />
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_30%_20%,rgba(249,115,22,0.15),transparent_60%)]" />
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_70%_80%,rgba(22,163,74,0.1),transparent_60%)]" />
        {/* Grid pattern */}
        <div className="absolute inset-0 opacity-[0.03]" style={{ backgroundImage: 'linear-gradient(rgba(255,255,255,0.5) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.5) 1px, transparent 1px)', backgroundSize: '60px 60px' }} />

        <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-24 lg:py-32">
          <div className="grid lg:grid-cols-2 gap-16 items-center">
            {/* Left */}
            <div className="space-y-8">
              <div className="inline-flex items-center gap-2 bg-orange-500/10 border border-orange-500/20 rounded-full px-4 py-1.5">
                <div className="w-2 h-2 rounded-full bg-orange-400 animate-pulse" />
                <span className="text-xs font-semibold text-orange-300 tracking-wide uppercase">Plateforme officielle de gestion tout en un</span>
              </div>

              <h1 className="text-4xl sm:text-5xl lg:text-6xl font-extrabold leading-tight tracking-tight">
                <span className="text-white">La plateforme</span>
                <br />
                <span className="text-gradient-og">tout en un</span>
                <br />
                <span className="text-white">du Taekwondo</span>
              </h1>

              <p className="text-lg text-white/60 leading-relaxed max-w-lg">
                TKD365 pro centralise la gestion complète de vos compétitions Kyorugi, Poomsae, Casse et Démonstration — des inscriptions au scoring en direct, des brackets aux classements finaux.
              </p>

              <div className="flex flex-col sm:flex-row gap-4">
                <Link href="/sign-up-login-screen" className="inline-flex items-center justify-center gap-2 bg-orange-500 hover:bg-orange-600 text-white font-semibold px-8 py-3.5 rounded-xl transition-all duration-200 shadow-xl shadow-orange-500/30 text-sm">
                  Accéder à la plateforme
                  <ArrowRight className="w-4 h-4" />
                </Link>
                <button onClick={() => scrollTo('events')} className="inline-flex items-center justify-center gap-2 bg-white/5 hover:bg-white/10 border border-white/10 text-white font-semibold px-8 py-3.5 rounded-xl transition-all duration-200 text-sm">
                  Voir les événements
                  <ChevronDown className="w-4 h-4" />
                </button>
              </div>

              {/* Mini stats */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-4">
                {stats.map((s, i) => (
                  <div key={i} className="text-center">
                    <div className="text-2xl font-bold text-white">{s.value}</div>
                    <div className="text-xs text-white/40 mt-0.5">{s.label}</div>
                  </div>
                ))}
              </div>
            </div>

            {/* Right — Feature cards mosaic */}
            <div className="hidden lg:grid grid-cols-2 gap-4">
              {[
                { icon: <Swords className="w-6 h-6 text-orange-400" />, title: 'Kyorugi Live', desc: 'Scoring PSS Daedo & KPNP', bg: 'bg-orange-500/10 border-orange-500/20' },
                { icon: <Star className="w-6 h-6 text-purple-400" />, title: 'Poomsae', desc: 'Notation & classements', bg: 'bg-purple-500/10 border-purple-500/20' },
                { icon: <GitBranch className="w-6 h-6 text-blue-400" />, title: 'Brackets Auto', desc: 'Élimination, Round Robin', bg: 'bg-blue-500/10 border-blue-500/20' },
                { icon: <QrCode className="w-6 h-6 text-green-400" />, title: 'QR Présences', desc: 'Scan badge athlète', bg: 'bg-green-500/10 border-green-500/20' },
                { icon: <Monitor className="w-6 h-6 text-red-400" />, title: 'Scoreboard', desc: 'Gam-jeom & chrono', bg: 'bg-red-500/10 border-red-500/20' },
                { icon: <Tv className="w-6 h-6 text-amber-400" />, title: 'Mode TV', desc: 'Cérémonie podium', bg: 'bg-amber-500/10 border-amber-500/20' },
              ].map((card, i) => (
                <div key={i} className={`${card.bg} border rounded-2xl p-4 space-y-2 backdrop-blur-sm`}>
                  <div className="w-10 h-10 rounded-xl bg-white/5 flex items-center justify-center">
                    {card.icon}
                  </div>
                  <div className="text-sm font-semibold text-white">{card.title}</div>
                  <div className="text-xs text-white/50">{card.desc}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* ── Features Strip ── */}
      <section id="features" className="relative bg-[#0D1530] border-y border-white/5 py-20">
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_50%_0%,rgba(249,115,22,0.08),transparent_70%)]" />
        <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center mb-14">
            <div className="inline-flex items-center gap-2 bg-white/5 border border-white/10 rounded-full px-4 py-1.5 mb-4">
              <Zap className="w-3.5 h-3.5 text-orange-400" />
              <span className="text-xs font-semibold text-white/60 uppercase tracking-wide">Fonctionnalités clés</span>
            </div>
            <h2 className="text-3xl sm:text-4xl font-extrabold text-white mb-4">
              Tout ce dont votre fédération a besoin
            </h2>
            <p className="text-white/50 max-w-2xl mx-auto text-base">
              De la pesée au podium, TKD365 pro couvre chaque étape de l'organisation d'une compétition de taekwondo.
            </p>
          </div>

          {/* Highlights grid — asymmetric bento */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {highlights.map((h, i) => (
              <div key={i} className="flex items-start gap-4 bg-white/[0.03] border border-white/[0.07] rounded-2xl p-5 hover:bg-white/[0.06] transition-colors">
                <div className="w-9 h-9 rounded-xl bg-orange-500/15 flex items-center justify-center text-orange-400 shrink-0">
                  {h.icon}
                </div>
                <p className="text-sm text-white/70 leading-relaxed">{h.text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── Upcoming Events ── */}
      <section id="events" className="relative py-24 bg-[#0A0F1E]">
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_80%_50%,rgba(22,163,74,0.07),transparent_60%)]" />
        <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-12">
            <div>
              <div className="inline-flex items-center gap-2 bg-white/5 border border-white/10 rounded-full px-4 py-1.5 mb-4">
                <Calendar className="w-3.5 h-3.5 text-green-400" />
                <span className="text-xs font-semibold text-white/60 uppercase tracking-wide">Prochains événements</span>
              </div>
              <h2 className="text-3xl sm:text-4xl font-extrabold text-white">
                Compétitions & Formations
              </h2>
              <p className="text-white/50 mt-2 text-sm">Kyorugi · Poomsae · Casse · Démonstration · Passages de Grade</p>
            </div>
            <Link href="/events-publics" className="inline-flex items-center gap-2 text-sm text-orange-400 hover:text-orange-300 font-semibold transition-colors shrink-0">
              Tous les événements
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>

          {/* Event Posters Grid */}
          {eventsLoading ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="rounded-2xl overflow-hidden animate-pulse">
                  <div className="h-64 bg-white/10" />
                  <div className="bg-[#111827] border border-white/[0.07] border-t-0 rounded-b-2xl p-4 space-y-3">
                    <div className="h-4 bg-white/10 rounded w-3/4" />
                    <div className="h-3 bg-white/5 rounded w-1/2" />
                    <div className="h-6 bg-white/5 rounded-full" />
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {upcomingEvents.map((event) => {
                const pct = event.spots > 0 ? Math.round((event.registered / event.spots) * 100) : 0;
                return (
                  <Link
                    key={event.id}
                    href="/event-checkout"
                    className="group relative rounded-2xl overflow-hidden cursor-pointer block"
                    aria-label={`S'inscrire à ${event.title}`}
                  >
                    {/* Poster image */}
                    <div className="relative h-64 overflow-hidden">
                      <Image
                        src={event.image}
                        alt={event.alt}
                        fill
                        className="object-cover transition-transform duration-500 group-hover:scale-105"
                        sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
                      />
                      {/* Gradient overlay */}
                      <div className={`absolute inset-0 bg-gradient-to-t ${event.color} opacity-60`} />
                      <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent" />

                      {/* Type badge */}
                      <div className="absolute top-3 left-3">
                        <span className={`${event.badge} text-white text-xs font-bold px-3 py-1 rounded-full shadow-lg`}>
                          {event.type}
                        </span>
                      </div>

                      {/* Level badge */}
                      <div className="absolute top-3 right-3">
                        <span className="bg-black/40 backdrop-blur-sm text-white/80 text-xs font-medium px-2.5 py-1 rounded-full border border-white/10">
                          {event.level}
                        </span>
                      </div>

                      {/* Hover CTA */}
                      <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity duration-300">
                        <div className="bg-white/90 text-gray-900 font-bold text-sm px-6 py-2.5 rounded-xl shadow-xl flex items-center gap-2">
                          S'inscrire
                          <ArrowRight className="w-4 h-4" />
                        </div>
                      </div>
                    </div>

                    {/* Card body */}
                    <div className="bg-[#111827] border border-white/[0.07] border-t-0 rounded-b-2xl p-4 space-y-3">
                      <h3 className="text-sm font-bold text-white leading-snug group-hover:text-orange-300 transition-colors">
                        {event.title}
                      </h3>
                      <div className="flex items-center gap-3 text-xs text-white/50">
                        <span className="flex items-center gap-1">
                          <Calendar className="w-3.5 h-3.5" />
                          {event.date}
                        </span>
                        <span className="flex items-center gap-1">
                          <MapPin className="w-3.5 h-3.5" />
                          {event.city}
                        </span>
                      </div>
                      {event.venue && <div className="text-xs text-white/40">{event.venue}</div>}

                      {/* Registration progress */}
                      {event.spots > 0 && (
                        <div className="space-y-1.5">
                          <div className="flex justify-between text-xs">
                            <span className="text-white/50">{event.registered} inscrits</span>
                            <span className="text-white/50">{event.spots} places</span>
                          </div>
                          <div className="h-1.5 bg-white/10 rounded-full overflow-hidden">
                            <div
                              className={`h-full rounded-full bg-gradient-to-r ${event.color} transition-all duration-500`}
                              style={{ width: `${Math.min(pct, 100)}%` }}
                            />
                          </div>
                          <div className="text-xs text-right text-white/30">{pct}% complet</div>
                        </div>
                      )}
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* ── Modules Grid ── */}
      <section id="modules" className="relative py-24 bg-[#0D1530]">
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_20%_50%,rgba(249,115,22,0.06),transparent_60%)]" />
        <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center mb-14">
            <div className="inline-flex items-center gap-2 bg-white/5 border border-white/10 rounded-full px-4 py-1.5 mb-4">
              <Settings className="w-3.5 h-3.5 text-orange-400" />
              <span className="text-xs font-semibold text-white/60 uppercase tracking-wide">Modules intégrés</span>
            </div>
            <h2 className="text-3xl sm:text-4xl font-extrabold text-white mb-4">
              Une suite complète pour chaque rôle
            </h2>
            <p className="text-white/50 max-w-2xl mx-auto text-base">
              Athlètes, coaches, arbitres, officiels et administrateurs — chaque acteur dispose de son espace dédié.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {modules.map((mod, i) => (
              <div
                key={i}
                className={`${mod.color} border rounded-2xl p-5 space-y-3 hover:shadow-lg transition-all duration-200 hover:-translate-y-0.5`}
              >
                <div className="flex items-start justify-between">
                  <div className={`w-10 h-10 rounded-xl ${mod.iconBg} flex items-center justify-center`}>
                    {mod.icon}
                  </div>
                  {mod.tag && (
                    <span className="text-xs font-semibold text-gray-500 bg-white/60 px-2 py-0.5 rounded-full border border-gray-200">
                      {mod.tag}
                    </span>
                  )}
                </div>
                <h3 className="text-sm font-bold text-gray-900">{mod.title}</h3>
                <p className="text-xs text-gray-600 leading-relaxed">{mod.description}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── About / App Description ── */}
      <section id="about" className="relative py-24 bg-[#0A0F1E]">
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_60%_30%,rgba(22,163,74,0.08),transparent_60%)]" />
        <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid lg:grid-cols-2 gap-16 items-center">
            {/* Left */}
            <div className="space-y-8">
              <div>
                <div className="inline-flex items-center gap-2 bg-white/5 border border-white/10 rounded-full px-4 py-1.5 mb-4">
                  <Shield className="w-3.5 h-3.5 text-green-400" />
                  <span className="text-xs font-semibold text-white/60 uppercase tracking-wide">À propos de TKD365 pro</span>
                </div>
                <h2 className="text-3xl sm:text-4xl font-extrabold text-white mb-4">
                  La gestion du taekwondo,{' '}
                  <span className="text-gradient-og">réinventée</span>
                </h2>
                <p className="text-white/60 leading-relaxed text-base">
                  TKD365 pro est la plateforme numérique de référence pour les fédérations, ligues et clubs de taekwondo. Conçue pour répondre aux exigences des compétitions officielles — du niveau régional à l'international — elle intègre l'ensemble du cycle de vie d'un événement sportif.
                </p>
              </div>

              <div className="space-y-4">
                {[
                  { title: 'Gestion des Inscriptions', desc: 'Portail en ligne pour clubs et athlètes, avec suivi des paiements et validation des droits d\'inscription.' },
                  { title: 'Base de Données Centralisée', desc: 'Numéro de licence, passeport fédéral, certificat médical, grade, photo ID et pièce d\'identité stockés de manière sécurisée.' },
                  { title: 'Gestion des Catégories', desc: 'Division automatique par âge, sexe et poids pour le Kyorugi, ou par grade pour le Poomsae.' },
                  { title: 'Intégration PSS Daedo & KPNP', desc: 'Récupération automatique des données de combat pour un scoring en direct sans saisie manuelle.' },
                ].map((item, i) => (
                  <div key={i} className="flex items-start gap-3">
                    <CheckCircle className="w-5 h-5 text-green-400 shrink-0 mt-0.5" />
                    <div>
                      <div className="text-sm font-semibold text-white">{item.title}</div>
                      <div className="text-xs text-white/50 mt-0.5 leading-relaxed">{item.desc}</div>
                    </div>
                  </div>
                ))}
              </div>

              <Link href="/sign-up-login-screen" className="inline-flex items-center gap-2 bg-green-600 hover:bg-green-700 text-white font-semibold px-7 py-3 rounded-xl transition-colors shadow-lg shadow-green-600/20 text-sm">
                Rejoindre la plateforme
                <ArrowRight className="w-4 h-4" />
              </Link>
            </div>

            {/* Right — Scoreboard mockup */}
            <div className="relative">
              <div className="bg-[#111827] border border-white/10 rounded-3xl p-6 space-y-4 shadow-2xl">
                {/* Scoreboard header */}
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <div className="w-2 h-2 rounded-full bg-red-500 animate-pulse" />
                    <span className="text-xs font-bold text-white/60 uppercase tracking-wide">Live — Tatami 1</span>
                  </div>
                  <span className="text-xs text-white/40">Kyorugi — -68kg Hommes</span>
                </div>

                {/* Timer */}
                <div className="text-center">
                  <div className="text-5xl font-mono font-black text-white tracking-widest">01:42</div>
                  <div className="text-xs text-white/40 mt-1">Round 2 / 3</div>
                </div>

                {/* Scores */}
                <div className="grid grid-cols-2 gap-3">
                  {[
                    { name: 'S. DELI', country: 'CIV', score: 12, gamjeom: 1, color: 'bg-blue-600' },
                    { name: 'D. HERVE', country: 'CIV', score: 8, gamjeom: 0, color: 'bg-red-600' },
                  ].map((fighter, i) => (
                    <div key={i} className={`${fighter.color} rounded-2xl p-4 text-center space-y-1`}>
                      <div className="text-xs font-bold text-white/80">{fighter.country}</div>
                      <div className="text-4xl font-black text-white">{fighter.score}</div>
                      <div className="text-xs font-semibold text-white">{fighter.name}</div>
                      {fighter.gamjeom > 0 && (
                        <div className="inline-flex items-center gap-1 bg-yellow-500/20 text-yellow-300 text-xs px-2 py-0.5 rounded-full">
                          <span>Gam-jeom ×{fighter.gamjeom}</span>
                        </div>
                      )}
                    </div>
                  ))}
                </div>

                {/* Status bar */}
                <div className="flex items-center justify-between text-xs text-white/40 pt-1 border-t border-white/5">
                  <span className="flex items-center gap-1.5">
                    <Wifi className="w-3.5 h-3.5 text-green-400" />
                    PSS Daedo connecté
                  </span>
                  <span>Quart de finale</span>
                </div>
              </div>

              {/* Floating badge */}
              <div className="absolute -top-4 -right-4 bg-orange-500 text-white text-xs font-bold px-3 py-1.5 rounded-xl shadow-lg shadow-orange-500/30 rotate-3">
                Temps réel
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ── CTA Banner ── */}
      <section className="relative py-20 overflow-hidden">
        <div className="absolute inset-0 gradient-orange-green opacity-90" />
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_50%_50%,rgba(0,0,0,0.3),transparent_70%)]" />
        <div className="absolute inset-0 opacity-[0.05]" style={{ backgroundImage: 'linear-gradient(rgba(255,255,255,0.5) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.5) 1px, transparent 1px)', backgroundSize: '40px 40px' }} />

        <div className="relative max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 text-center space-y-6">
          <div className="inline-flex items-center gap-2 bg-white/10 border border-white/20 rounded-full px-4 py-1.5">
            <Trophy className="w-3.5 h-3.5 text-white" />
            <span className="text-xs font-semibold text-white/80 uppercase tracking-wide">Rejoignez TKD365 pro</span>
          </div>
          <h2 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold text-white leading-tight">
            Prêt à digitaliser votre fédération ?
          </h2>
          <p className="text-white/80 text-base max-w-xl mx-auto leading-relaxed">
            Rejoignez les fédérations et clubs qui font confiance à TKD365 pro pour organiser leurs compétitions, gérer leurs athlètes et diffuser leurs résultats en temps réel.
          </p>
          <div className="flex flex-col sm:flex-row gap-4 justify-center">
            <Link href="/sign-up-login-screen" className="inline-flex items-center justify-center gap-2 bg-white text-orange-600 font-bold px-8 py-3.5 rounded-xl hover:bg-white/90 transition-colors shadow-xl text-sm">
              Créer un compte
              <ArrowRight className="w-4 h-4" />
            </Link>
            <Link href="/federation-landing" className="inline-flex items-center justify-center gap-2 bg-white/10 hover:bg-white/20 border border-white/20 text-white font-semibold px-8 py-3.5 rounded-xl transition-colors text-sm">
              Page Fédération
              <ChevronRight className="w-4 h-4" />
            </Link>
          </div>
        </div>
      </section>

      {/* ── Footer ── */}
      <footer className="bg-[#060B18] border-t border-white/5 py-12">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col md:flex-row items-center justify-between gap-6">
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-xl gradient-orange flex items-center justify-center">
                <Swords className="w-4 h-4 text-white" />
              </div>
              <div>
                <span className="text-base font-bold text-white">TKD</span>
                <span className="text-base font-bold text-orange-400">365 pro</span>
                <div className="text-xs text-white/30">est un service de la société sportive ivoirienne: CSA sarl (Confidence Sports Academy)</div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-6 text-xs text-white/40">
              <Link href="/federation-landing" className="hover:text-white/70 transition-colors">Page Fédération</Link>
              <Link href="/events-publics" className="hover:text-white/70 transition-colors">Événements</Link>
              <Link href="/results-rankings" className="hover:text-white/70 transition-colors">Classements</Link>
              <Link href="/clubs-directory" className="hover:text-white/70 transition-colors">Clubs</Link>
              <Link href="/sign-up-login-screen" className="hover:text-white/70 transition-colors">Connexion</Link>
            </div>

            <div className="text-xs text-white/20">
              © 2026 TKD365 pro. Tous droits réservés.
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
