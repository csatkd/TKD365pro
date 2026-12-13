'use client';
import React, { useState, useEffect, useRef } from 'react';
import TopBar from '@/components/TopBar';

import { Globe, MapPin, Phone, Mail, Calendar, Trophy, Users, Award, TrendingUp, ChevronRight, Shield, Flag, Target, Clock, Star, Download, ChevronLeft, MessageSquare, ExternalLink, UserCheck, Tag } from 'lucide-react';


// ─── Types ────────────────────────────────────────────────────────────────────

interface FederationInfo {
  name: string;
  acronym: string;
  founded: string;
  president: string;
  secretary: string;
  address: string;
  phone: string;
  email: string;
  website: string;
  description: string;
  members_count: number;
  clubs_count: number;
  athletes_count: number;
  coaches_count: number;
}

interface EventItem {
  id: string;
  title: string;
  date: string;
  location: string;
  type: string;
  status: 'upcoming' | 'ongoing' | 'completed';
  registrations?: number;
}

interface Achievement {
  id: string;
  athlete_name: string;
  event: string;
  medal: 'gold' | 'silver' | 'bronze';
  category: string;
  year: string;
  club: string;
}

interface RankingEntry {
  rank: number;
  athlete_name: string;
  club: string;
  category: string;
  points: number;
  medals: { gold: number; silver: number; bronze: number };
}

interface Testimonial {
  id: string;
  athlete_name: string;
  role: string;
  club: string;
  avatar_initial: string;
  quote: string;
  achievement: string;
  rating: number;
}

interface SocialPost {
  id: string;
  platform: 'instagram' | 'twitter' | 'facebook';
  author: string;
  handle: string;
  content: string;
  likes: number;
  date: string;
  image_emoji?: string;
}

// ─── Mock Data ────────────────────────────────────────────────────────────────

const FEDERATION_INFO: FederationInfo = {
  name: 'Fédération Tunisienne de Taekwondo',
  acronym: 'FTT',
  founded: '1972',
  president: 'Dr. Kamel Hajji',
  secretary: 'Mme. Sonia Trabelsi',
  address: 'Cité Olympique, Tunis 1003, Tunisie',
  phone: '+216 71 234 567',
  email: 'contact@ftt.tn',
  website: 'www.ftt.tn',
  description: 'La Fédération Tunisienne de Taekwondo est l\'organe directeur du Taekwondo en Tunisie, affiliée à World Taekwondo et au Comité National Olympique Tunisien. Elle supervise le développement du sport à travers tout le pays, organise les compétitions nationales et internationales, et promeut les valeurs olympiques.',
  members_count: 12450,
  clubs_count: 87,
  athletes_count: 8320,
  coaches_count: 412,
};

const EVENTS: EventItem[] = [
  { id: '1', title: 'Championnat National Senior 2026', date: '15–18 Mai 2026', location: 'Salle Omnisports de Rades', type: 'Championnat', status: 'upcoming', registrations: 342 },
  { id: '2', title: 'Open International de Tunis', date: '22–24 Avril 2026', location: 'Palais des Sports El Menzah', type: 'Open International', status: 'upcoming', registrations: 218 },
  { id: '3', title: 'Coupe de Tunisie Junior', date: '8–9 Mars 2026', location: 'Salle de Sport Sfax', type: 'Coupe', status: 'completed', registrations: 187 },
  { id: '4', title: 'Stage National d\'Arbitrage', date: '1–3 Avril 2026', location: 'Centre Technique National', type: 'Formation', status: 'upcoming', registrations: 64 },
  { id: '5', title: 'Championnat Régional Ligue Nord', date: '12 Avril 2026', location: 'Salle Ariana', type: 'Régional', status: 'ongoing', registrations: 95 },
  { id: '6', title: 'Sélection Équipe Nationale', date: '25–26 Avril 2026', location: 'Centre Technique National', type: 'Sélection', status: 'upcoming', registrations: 48 },
];

const ACHIEVEMENTS: Achievement[] = [
  { id: '1', athlete_name: 'Khalil Jendoubi', event: 'Jeux Olympiques Paris 2024', medal: 'gold', category: '-58kg', year: '2024', club: 'Club TKD Tunis' },
  { id: '2', athlete_name: 'Oussama Oueslati', event: 'Championnat du Monde 2023', medal: 'silver', category: '-80kg', year: '2023', club: 'Club Sfax TKD' },
  { id: '3', athlete_name: 'Dorra Nasri', event: 'Championnat Africain 2024', medal: 'gold', category: '-57kg', year: '2024', club: 'Club Sousse TKD' },
  { id: '4', athlete_name: 'Firas Katoussi', event: 'Grand Prix Romain 2023', medal: 'bronze', category: '-68kg', year: '2023', club: 'Club TKD Monastir' },
  { id: '5', athlete_name: 'Ines Boubakri', event: 'Championnat Méditerranéen 2024', medal: 'gold', category: '-67kg', year: '2024', club: 'Club TKD Tunis' },
  { id: '6', athlete_name: 'Ramzi Salhi', event: 'Open de Paris 2024', medal: 'silver', category: '-87kg', year: '2024', club: 'Club Bizerte TKD' },
];

const RANKINGS: RankingEntry[] = [
  { rank: 1, athlete_name: 'Khalil Jendoubi', club: 'Club TKD Tunis', category: '-58kg Senior', points: 2840, medals: { gold: 5, silver: 2, bronze: 1 } },
  { rank: 2, athlete_name: 'Dorra Nasri', club: 'Club Sousse TKD', category: '-57kg Senior', points: 2650, medals: { gold: 4, silver: 3, bronze: 2 } },
  { rank: 3, athlete_name: 'Oussama Oueslati', club: 'Club Sfax TKD', category: '-80kg Senior', points: 2410, medals: { gold: 3, silver: 4, bronze: 1 } },
  { rank: 4, athlete_name: 'Ines Boubakri', club: 'Club TKD Tunis', category: '-67kg Senior', points: 2280, medals: { gold: 3, silver: 2, bronze: 3 } },
  { rank: 5, athlete_name: 'Firas Katoussi', club: 'Club TKD Monastir', category: '-68kg Senior', points: 2100, medals: { gold: 2, silver: 3, bronze: 4 } },
  { rank: 6, athlete_name: 'Ramzi Salhi', club: 'Club Bizerte TKD', category: '-87kg Senior', points: 1980, medals: { gold: 2, silver: 4, bronze: 2 } },
  { rank: 7, athlete_name: 'Sarra Belhaj', club: 'Club TKD Nabeul', category: '-49kg Senior', points: 1870, medals: { gold: 2, silver: 2, bronze: 5 } },
  { rank: 8, athlete_name: 'Yassine Triki', club: 'Club Kairouan TKD', category: '+87kg Senior', points: 1750, medals: { gold: 1, silver: 5, bronze: 3 } },
];

const TESTIMONIALS: Testimonial[] = [
  {
    id: 't1',
    athlete_name: 'Khalil Jendoubi',
    role: 'Champion Olympique',
    club: 'Club TKD Tunis',
    avatar_initial: 'K',
    quote: 'La FTT m\'a donné toutes les ressources nécessaires pour atteindre le sommet. Le soutien technique et logistique est exceptionnel. Je suis fier de représenter la Tunisie sur la scène mondiale.',
    achievement: 'Médaille d\'Or — JO Paris 2024',
    rating: 5,
  },
  {
    id: 't2',
    athlete_name: 'Dorra Nasri',
    role: 'Championne d\'Afrique',
    club: 'Club Sousse TKD',
    avatar_initial: 'D',
    quote: 'Grâce aux programmes de formation de la fédération, j\'ai pu progresser rapidement. Les entraîneurs nationaux sont parmi les meilleurs au monde. La FTT investit vraiment dans ses athlètes.',
    achievement: 'Médaille d\'Or — Championnat Africain 2024',
    rating: 5,
  },
  {
    id: 't3',
    athlete_name: 'Oussama Oueslati',
    role: 'Vice-Champion du Monde',
    club: 'Club Sfax TKD',
    avatar_initial: 'O',
    quote: 'Les compétitions nationales organisée par la FTT sont d\'un niveau international. Elles nous préparent parfaitement pour les grandes échéances mondiales. Une organisation exemplaire.',
    achievement: 'Médaille d\'Argent — Championnat du Monde 2023',
    rating: 5,
  },
  {
    id: 't4',
    athlete_name: 'Ines Boubakri',
    role: 'Championne Méditerranéenne',
    club: 'Club TKD Tunis',
    avatar_initial: 'I',
    quote: 'La fédération nous accompagne à chaque étape de notre carrière. Du suivi médical aux stages techniques, tout est mis en place pour notre réussite. Je recommande le Taekwondo tunisien à tous.',
    achievement: 'Médaille d\'Or — Championnat Méditerranéen 2024',
    rating: 5,
  },
  {
    id: 't5',
    athlete_name: 'Firas Katoussi',
    role: 'Athlète International',
    club: 'Club TKD Monastir',
    avatar_initial: 'F',
    quote: 'Depuis mon jeune âge, la FTT m\'a offert des opportunités incroyables. Les infrastructures et le soutien financier permettent à chaque athlète de se concentrer sur sa performance.',
    achievement: 'Médaille de Bronze — Grand Prix Romain 2023',
    rating: 4,
  },
];

const SOCIAL_POSTS: SocialPost[] = [
  {
    id: 'sp1',
    platform: 'instagram',
    author: 'FTT Officiel',
    handle: '@ftt_officielle',
    content: '🥇 Félicitations à Khalil Jendoubi pour sa médaille d\'or aux Jeux Olympiques de Paris 2024! La Tunisie est fière de toi! #TaekwondoTunisie #JO2024 #FTT',
    likes: 4821,
    date: '2024-08-10',
    image_emoji: '🥇',
  },
  {
    id: 'sp2',
    platform: 'twitter',
    author: 'FTT Taekwondo',
    handle: '@FTT_TKD',
    content: '📢 Inscriptions ouvertes pour le Championnat National Senior 2026! 342 athlètes déjà inscrits. Rejoignez-nous du 15 au 18 Mai à Rades. #ChampionnatNational #Taekwondo',
    likes: 1203,
    date: '2026-04-01',
    image_emoji: '🏆',
  },
  {
    id: 'sp3',
    platform: 'facebook',
    author: 'Fédération Tunisienne de Taekwondo',
    handle: 'FTT.Officielle',
    content: '🎉 L\'Open International de Tunis 2026 approche! Plus de 218 participants de 15 pays différents. Venez encourager nos champions! Entrée libre pour le public.',
    likes: 2567,
    date: '2026-04-05',
    image_emoji: '🌍',
  },
  {
    id: 'sp4',
    platform: 'instagram',
    author: 'FTT Officiel',
    handle: '@ftt_officielle',
    content: '💪 Stage national d\'arbitrage en cours au Centre Technique National. 64 arbitres en formation pour élever le niveau de nos compétitions. #Formation #Arbitrage #FTT',
    likes: 987,
    date: '2026-04-02',
    image_emoji: '⚖️',
  },
];

// ─── Helper Components ────────────────────────────────────────────────────────

function MedalBadge({ type }: { type: 'gold' | 'silver' | 'bronze' }) {
  const config = {
    gold: { bg: 'bg-yellow-50', border: 'border-yellow-300', text: 'text-yellow-700', emoji: '🥇', label: 'Or' },
    silver: { bg: 'bg-gray-50', border: 'border-gray-300', text: 'text-gray-600', emoji: '🥈', label: 'Argent' },
    bronze: { bg: 'bg-orange-50', border: 'border-orange-300', text: 'text-orange-700', emoji: '🥉', label: 'Bronze' },
  }[type];
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-bold border ${config.bg} ${config.border} ${config.text}`}>
      {config.emoji} {config.label}
    </span>
  );
}

function StatusBadge({ status }: { status: EventItem['status'] }) {
  const config = {
    upcoming: { bg: 'bg-blue-50', text: 'text-blue-700', border: 'border-blue-200', label: 'À venir', dot: 'bg-blue-500' },
    ongoing: { bg: 'bg-green-50', text: 'text-green-700', border: 'border-green-200', label: 'En cours', dot: 'bg-green-500' },
    completed: { bg: 'bg-gray-50', text: 'text-gray-600', border: 'border-gray-200', label: 'Terminé', dot: 'bg-gray-400' },
  }[status];
  return (
    <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-xs font-medium border ${config.bg} ${config.text} ${config.border}`}>
      <span className={`w-1.5 h-1.5 rounded-full ${config.dot}`} />
      {config.label}
    </span>
  );
}

function StarRating({ rating }: { rating: number }) {
  return (
    <div className="flex gap-0.5">
      {[1, 2, 3, 4, 5].map((s) => (
        <Star key={s} size={12} className={s <= rating ? 'text-yellow-400 fill-yellow-400' : 'text-gray-200 fill-gray-200'} />
      ))}
    </div>
  );
}

function PlatformIcon({ platform }: { platform: SocialPost['platform'] }) {
  if (platform === 'instagram') return <span className="text-xs font-bold text-pink-600">IG</span>;
  if (platform === 'twitter') return <span className="text-xs font-bold text-sky-500">𝕏</span>;
  return <span className="text-xs font-bold text-blue-600">fb</span>;
}

// ─── Testimonials Carousel ────────────────────────────────────────────────────

function TestimonialsCarousel() {
  const [current, setCurrent] = useState(0);
  const [isAutoPlaying, setIsAutoPlaying] = useState(true);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    if (isAutoPlaying) {
      intervalRef.current = setInterval(() => {
        setCurrent((c) => (c + 1) % TESTIMONIALS.length);
      }, 4000);
    }
    return () => { if (intervalRef.current) clearInterval(intervalRef.current); };
  }, [isAutoPlaying]);

  function goTo(idx: number) {
    setCurrent(idx);
    setIsAutoPlaying(false);
    setTimeout(() => setIsAutoPlaying(true), 8000);
  }

  const t = TESTIMONIALS[current];

  return (
    <div className="bg-gradient-to-br from-primary-900 via-primary-800 to-navy-900 rounded-2xl p-6 text-white relative overflow-hidden">
      {/* Background decoration */}
      <div className="absolute top-0 right-0 w-32 h-32 bg-white/5 rounded-full -translate-y-1/2 translate-x-1/2" />
      <div className="absolute bottom-0 left-0 w-24 h-24 bg-white/5 rounded-full translate-y-1/2 -translate-x-1/2" />

      <div className="relative">
        <div className="flex items-center gap-2 mb-4">
          <MessageSquare size={16} className="text-white/60" />
          <span className="text-xs text-white/60 uppercase tracking-wider font-semibold">Témoignages Athlètes</span>
        </div>

        {/* Quote */}
        <div className="mb-5">
          <p className="text-2xl text-white/20 font-serif leading-none mb-2">"</p>
          <p className="text-sm text-white/90 leading-relaxed italic">{t.quote}</p>
        </div>

        {/* Athlete Info */}
        <div className="flex items-center gap-3 mb-4">
          <div className="w-10 h-10 rounded-full bg-white/20 border border-white/30 flex items-center justify-center text-white font-black text-sm flex-shrink-0">
            {t.avatar_initial}
          </div>
          <div>
            <p className="text-sm font-bold text-white">{t.athlete_name}</p>
            <p className="text-xs text-white/60">{t.role} · {t.club}</p>
          </div>
          <div className="ml-auto">
            <StarRating rating={t.rating} />
          </div>
        </div>

        {/* Achievement Badge */}
        <div className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white/10 border border-white/20 rounded-full text-xs text-white/80 mb-4">
          <Trophy size={11} className="text-yellow-400" />
          {t.achievement}
        </div>

        {/* Navigation */}
        <div className="flex items-center justify-between">
          <div className="flex gap-1.5">
            {TESTIMONIALS.map((_, i) => (
              <button
                key={i}
                onClick={() => goTo(i)}
                className={`h-1.5 rounded-full transition-all ${i === current ? 'w-6 bg-white' : 'w-1.5 bg-white/30 hover:bg-white/50'}`}
              />
            ))}
          </div>
          <div className="flex gap-1.5">
            <button
              onClick={() => goTo((current - 1 + TESTIMONIALS.length) % TESTIMONIALS.length)}
              className="w-7 h-7 rounded-lg bg-white/10 border border-white/20 flex items-center justify-center hover:bg-white/20 transition-colors"
            >
              <ChevronLeft size={13} className="text-white" />
            </button>
            <button
              onClick={() => goTo((current + 1) % TESTIMONIALS.length)}
              className="w-7 h-7 rounded-lg bg-white/10 border border-white/20 flex items-center justify-center hover:bg-white/20 transition-colors"
            >
              <ChevronRight size={13} className="text-white" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Social Feed ──────────────────────────────────────────────────────────────

function SocialFeed() {
  const platformColors = {
    instagram: 'from-pink-500 to-purple-600',
    twitter: 'from-sky-400 to-sky-600',
    facebook: 'from-blue-600 to-blue-800',
  };

  return (
    <div className="bg-white rounded-2xl border border-gray-200 p-5">
      <div className="flex items-center justify-between mb-4">
        <h3 className="text-sm font-bold text-gray-900 flex items-center gap-2">
          <div className="flex gap-1">
            <span className="text-xs font-bold text-pink-500">IG</span>
            <span className="text-xs font-bold text-sky-500">𝕏</span>
            <span className="text-xs font-bold text-blue-600">fb</span>
          </div>
          Fil Social
        </h3>
        <a href="#" className="text-xs text-primary-600 font-medium hover:underline flex items-center gap-1">
          Voir tout <ExternalLink size={10} />
        </a>
      </div>
      <div className="space-y-3">
        {SOCIAL_POSTS.map((post) => (
          <div key={post.id} className="p-3 rounded-xl border border-gray-100 hover:border-gray-200 hover:bg-gray-50/50 transition-all">
            <div className="flex items-center gap-2 mb-2">
              <div className={`w-6 h-6 rounded-lg bg-gradient-to-br ${platformColors[post.platform]} flex items-center justify-center`}>
                <PlatformIcon platform={post.platform} />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-xs font-semibold text-gray-800 truncate">{post.author}</p>
                <p className="text-[10px] text-gray-400">{post.handle}</p>
              </div>
              {post.image_emoji && <span className="text-lg">{post.image_emoji}</span>}
            </div>
            <p className="text-xs text-gray-600 leading-relaxed line-clamp-3">{post.content}</p>
            <div className="flex items-center justify-between mt-2">
              <span className="text-[10px] text-gray-400">{new Date(post.date).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' })}</span>
              <span className="text-[10px] text-gray-500 flex items-center gap-1">
                ❤️ {post.likes.toLocaleString()}
              </span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

// ─── Factsheet Download ───────────────────────────────────────────────────────

function FactsheetDownload() {
  const [downloading, setDownloading] = useState(false);

  function handleDownload() {
    setDownloading(true);
    setTimeout(() => setDownloading(false), 1500);
  }

  return (
    <div className="bg-gradient-to-br from-gray-900 to-gray-800 rounded-2xl p-5 text-white">
      <div className="flex items-start gap-3 mb-4">
        <div className="w-10 h-10 rounded-xl bg-white/10 border border-white/20 flex items-center justify-center flex-shrink-0">
          <Download size={18} className="text-white" />
        </div>
        <div>
          <h3 className="text-sm font-bold text-white">Fiche Fédération</h3>
          <p className="text-xs text-white/60 mt-0.5">Document officiel téléchargeable</p>
        </div>
      </div>

      <div className="space-y-2 mb-4">
        {[
          { label: 'Présentation institutionnelle', icon: '📋' },
          { label: 'Statistiques & chiffres clés', icon: '📊' },
          { label: 'Palmarès international', icon: '🏆' },
          { label: 'Contacts officiels', icon: '📞' },
          { label: 'Calendrier des événements', icon: '📅' },
        ].map((item) => (
          <div key={item.label} className="flex items-center gap-2 text-xs text-white/70">
            <span>{item.icon}</span>
            <span>{item.label}</span>
          </div>
        ))}
      </div>

      <div className="flex items-center gap-2 text-[10px] text-white/40 mb-4">
        <span>PDF · 2.4 MB · Mis à jour Avril 2026</span>
      </div>

      <button
        onClick={handleDownload}
        disabled={downloading}
        className="w-full flex items-center justify-center gap-2 px-4 py-2.5 bg-white text-gray-900 rounded-xl text-sm font-semibold hover:bg-gray-100 transition-colors disabled:opacity-70"
      >
        {downloading ? (
          <>
            <div className="w-4 h-4 border-2 border-gray-400 border-t-gray-900 rounded-full animate-spin" />
            Téléchargement…
          </>
        ) : (
          <>
            <Download size={15} />
            Télécharger la Fiche (PDF)
          </>
        )}
      </button>
    </div>
  );
}

// ─── Event Registration Count ─────────────────────────────────────────────────

function EventRegistrationStats() {
  const totalRegistrations = EVENTS.reduce((sum, e) => sum + (e.registrations || 0), 0);
  const upcomingEvents = EVENTS.filter((e) => e.status !== 'completed');

  return (
    <div className="bg-white rounded-2xl border border-gray-200 p-5">
      <div className="flex items-center justify-between mb-4">
        <h3 className="text-sm font-bold text-gray-900 flex items-center gap-2">
          <UserCheck size={15} className="text-green-600" />
          Inscriptions aux Événements
        </h3>
        <span className="text-xs text-gray-400">Saison 2026</span>
      </div>

      {/* Total */}
      <div className="bg-gradient-to-br from-green-50 to-emerald-50 border border-green-200 rounded-xl p-4 mb-4 text-center">
        <p className="text-3xl font-black text-green-700">{totalRegistrations.toLocaleString()}</p>
        <p className="text-xs text-green-600 font-medium mt-0.5">inscriptions totales cette saison</p>
      </div>

      {/* Per Event */}
      <div className="space-y-2.5">
        {upcomingEvents.map((event) => {
          const pct = Math.min(100, Math.round(((event.registrations || 0) / 400) * 100));
          return (
            <div key={event.id}>
              <div className="flex items-center justify-between mb-1">
                <p className="text-xs text-gray-700 font-medium truncate flex-1 mr-2">{event.title}</p>
                <div className="flex items-center gap-1.5 flex-shrink-0">
                  <StatusBadge status={event.status} />
                  <span className="text-xs font-bold text-gray-800">{event.registrations}</span>
                </div>
              </div>
              <div className="h-1.5 bg-gray-100 rounded-full overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-green-500 to-emerald-400 rounded-full transition-all"
                  style={{ width: `${pct}%` }}
                />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function FederationProfilePage() {
  const [activeTab, setActiveTab] = useState<'overview' | 'events' | 'achievements' | 'rankings' | 'social'>('overview');
  const [eventFilter, setEventFilter] = useState<'all' | 'upcoming' | 'ongoing' | 'completed'>('all');
  const [rankingCategory, setRankingCategory] = useState('all');

  const filteredEvents = eventFilter === 'all' ? EVENTS : EVENTS.filter((e) => e.status === eventFilter);
  const categories = ['all', ...Array.from(new Set(RANKINGS.map((r) => r.category)))];
  const filteredRankings = rankingCategory === 'all' ? RANKINGS : RANKINGS.filter((r) => r.category === rankingCategory);

  const stats = [
    { label: 'Membres', value: FEDERATION_INFO.members_count.toLocaleString(), icon: <Users size={18} />, color: 'text-blue-600 bg-blue-50' },
    { label: 'Clubs', value: FEDERATION_INFO.clubs_count.toString(), icon: <Shield size={18} />, color: 'text-primary-600 bg-primary-50' },
    { label: 'Athlètes', value: FEDERATION_INFO.athletes_count.toLocaleString(), icon: <Target size={18} />, color: 'text-green-600 bg-green-50' },
    { label: 'Entraîneurs', value: FEDERATION_INFO.coaches_count.toString(), icon: <Award size={18} />, color: 'text-purple-600 bg-purple-50' },
  ];

  return (
    <div className="min-h-screen bg-gray-50">
      <TopBar />

      {/* Hero Banner */}
      <div className="bg-gradient-to-br from-primary-900 via-primary-800 to-navy-900 text-white">
        <div className="max-w-7xl mx-auto px-4 py-12">
          <div className="flex flex-col md:flex-row items-start md:items-center gap-6">
            {/* Federation Logo/Badge */}
            <div className="w-20 h-20 rounded-2xl bg-white/10 border border-white/20 flex items-center justify-center flex-shrink-0 backdrop-blur-sm">
              <div className="text-center">
                <p className="text-2xl font-black text-white leading-none">FTT</p>
                <p className="text-[9px] text-white/70 uppercase tracking-wider mt-0.5">Tunisie</p>
              </div>
            </div>
            <div className="flex-1">
              <div className="flex items-center gap-2 mb-1">
                <Flag size={14} className="text-white/60" />
                <span className="text-white/60 text-sm">Fédération Nationale · Affiliée World Taekwondo</span>
              </div>
              <h1 className="text-2xl md:text-3xl font-black text-white mb-2">{FEDERATION_INFO.name}</h1>
              <p className="text-white/70 text-sm leading-relaxed max-w-2xl">{FEDERATION_INFO.description}</p>
              <div className="flex flex-wrap gap-3 mt-4">
                <span className="flex items-center gap-1.5 text-xs text-white/80 bg-white/10 px-3 py-1.5 rounded-full border border-white/20">
                  <Calendar size={12} /> Fondée en {FEDERATION_INFO.founded}
                </span>
                <span className="flex items-center gap-1.5 text-xs text-white/80 bg-white/10 px-3 py-1.5 rounded-full border border-white/20">
                  <MapPin size={12} /> {FEDERATION_INFO.address}
                </span>
                <span className="flex items-center gap-1.5 text-xs text-white/80 bg-white/10 px-3 py-1.5 rounded-full border border-white/20">
                  <Globe size={12} /> {FEDERATION_INFO.website}
                </span>
              </div>
            </div>
          </div>

          {/* Stats Row */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mt-8">
            {stats.map((s) => (
              <div key={s.label} className="bg-white/10 backdrop-blur-sm rounded-xl border border-white/20 p-4 text-center">
                <p className="text-2xl font-black text-white">{s.value}</p>
                <p className="text-xs text-white/70 mt-0.5">{s.label}</p>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="bg-white border-b border-gray-200 sticky top-0 z-10 shadow-sm">
        <div className="max-w-7xl mx-auto px-4">
          <div className="flex gap-0 overflow-x-auto">
            {[
              { value: 'overview', label: 'Présentation', icon: <Shield size={15} /> },
              { value: 'events', label: 'Calendrier', icon: <Calendar size={15} /> },
              { value: 'achievements', label: 'Palmarès', icon: <Trophy size={15} /> },
              { value: 'rankings', label: 'Classements', icon: <TrendingUp size={15} /> },
              { value: 'social', label: 'Preuve Sociale', icon: <Star size={15} /> },
            ].map((tab) => (
              <button
                key={tab.value}
                onClick={() => setActiveTab(tab.value as any)}
                className={`flex items-center gap-2 px-5 py-4 text-sm font-medium border-b-2 transition-all whitespace-nowrap ${activeTab === tab.value ? 'border-primary-600 text-primary-700' : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'}`}
              >
                {tab.icon} {tab.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 py-8">

        {/* ── Overview Tab ── */}
        {activeTab === 'overview' && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Left: Info */}
            <div className="lg:col-span-2 space-y-6">
              {/* About */}
              <div className="bg-white rounded-2xl border border-gray-200 p-6">
                <h2 className="text-base font-bold text-gray-900 mb-4 flex items-center gap-2">
                  <Shield size={16} className="text-primary-600" /> À propos de la Fédération
                </h2>
                <p className="text-sm text-gray-600 leading-relaxed">{FEDERATION_INFO.description}</p>
                <div className="mt-4 grid grid-cols-2 gap-4">
                  {[
                    { label: 'Président', value: FEDERATION_INFO.president },
                    { label: 'Secrétaire Général', value: FEDERATION_INFO.secretary },
                    { label: 'Année de fondation', value: FEDERATION_INFO.founded },
                    { label: 'Affiliation', value: 'World Taekwondo · CNOT' },
                  ].map((item) => (
                    <div key={item.label} className="p-3 bg-gray-50 rounded-xl">
                      <p className="text-[11px] text-gray-400 uppercase tracking-wider">{item.label}</p>
                      <p className="text-sm font-semibold text-gray-800 mt-0.5">{item.value}</p>
                    </div>
                  ))}
                </div>
              </div>

              {/* Recent Achievements Preview */}
              <div className="bg-white rounded-2xl border border-gray-200 p-6">
                <div className="flex items-center justify-between mb-4">
                  <h2 className="text-base font-bold text-gray-900 flex items-center gap-2">
                    <Trophy size={16} className="text-yellow-500" /> Derniers Palmarès
                  </h2>
                  <button onClick={() => setActiveTab('achievements')} className="text-xs text-primary-600 font-medium hover:underline flex items-center gap-1">
                    Voir tout <ChevronRight size={12} />
                  </button>
                </div>
                <div className="space-y-3">
                  {ACHIEVEMENTS.slice(0, 4).map((a) => (
                    <div key={a.id} className="flex items-center gap-3 p-3 rounded-xl bg-gray-50 border border-gray-100">
                      <div className="text-xl">{a.medal === 'gold' ? '🥇' : a.medal === 'silver' ? '🥈' : '🥉'}</div>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-semibold text-gray-900 truncate">{a.athlete_name}</p>
                        <p className="text-xs text-gray-500 truncate">{a.event} · {a.category}</p>
                      </div>
                      <span className="text-xs text-gray-400 flex-shrink-0">{a.year}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Testimonials Carousel */}
              <TestimonialsCarousel />
            </div>

            {/* Right: Contact + Upcoming Events + Social Proof */}
            <div className="space-y-6">
              {/* Contact */}
              <div className="bg-white rounded-2xl border border-gray-200 p-5">
                <h2 className="text-base font-bold text-gray-900 mb-4 flex items-center gap-2">
                  <Mail size={16} className="text-primary-600" /> Contact
                </h2>
                <div className="space-y-3">
                  {[
                    { icon: <MapPin size={14} />, label: 'Adresse', value: FEDERATION_INFO.address },
                    { icon: <Phone size={14} />, label: 'Téléphone', value: FEDERATION_INFO.phone },
                    { icon: <Mail size={14} />, label: 'Email', value: FEDERATION_INFO.email },
                    { icon: <Globe size={14} />, label: 'Site web', value: FEDERATION_INFO.website },
                  ].map((item) => (
                    <div key={item.label} className="flex items-start gap-2.5">
                      <div className="w-7 h-7 rounded-lg bg-primary-50 flex items-center justify-center text-primary-600 flex-shrink-0 mt-0.5">
                        {item.icon}
                      </div>
                      <div>
                        <p className="text-[10px] text-gray-400 uppercase tracking-wider">{item.label}</p>
                        <p className="text-sm text-gray-700">{item.value}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Event Registration Count */}
              <EventRegistrationStats />

              {/* Factsheet Download */}
              <FactsheetDownload />

              {/* Upcoming Events */}
              <div className="bg-white rounded-2xl border border-gray-200 p-5">
                <div className="flex items-center justify-between mb-4">
                  <h2 className="text-base font-bold text-gray-900 flex items-center gap-2">
                    <Calendar size={16} className="text-blue-600" /> Prochains Événements
                  </h2>
                  <button onClick={() => setActiveTab('events')} className="text-xs text-primary-600 font-medium hover:underline flex items-center gap-1">
                    Voir tout <ChevronRight size={12} />
                  </button>
                </div>
                <div className="space-y-2.5">
                  {EVENTS.filter((e) => e.status !== 'completed').slice(0, 4).map((e) => (
                    <div key={e.id} className="p-3 rounded-xl border border-gray-100 hover:border-primary-200 hover:bg-primary-50/30 transition-all">
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-xs font-semibold text-gray-800 leading-tight">{e.title}</p>
                        <StatusBadge status={e.status} />
                      </div>
                      <div className="flex items-center gap-3 mt-1.5 text-[10px] text-gray-500">
                        <span className="flex items-center gap-1"><Clock size={10} /> {e.date}</span>
                        <span className="flex items-center gap-1"><MapPin size={10} /> {e.location}</span>
                      </div>
                      {e.registrations && (
                        <div className="mt-1.5 flex items-center gap-2 text-xs text-green-600 font-medium">
                          <UserCheck size={10} className="text-green-500" />
                          <span>{e.registrations} inscrits</span>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ── Events Tab ── */}
        {activeTab === 'events' && (
          <div>
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-6">
              <div>
                <h2 className="text-lg font-bold text-gray-900">Calendrier des Événements</h2>
                <p className="text-sm text-gray-500">{EVENTS.length} événements au total</p>
              </div>
              <div className="flex gap-1 bg-white rounded-xl p-1 border border-gray-200">
                {[
                  { value: 'all', label: 'Tous' },
                  { value: 'upcoming', label: 'À venir' },
                  { value: 'ongoing', label: 'En cours' },
                  { value: 'completed', label: 'Terminés' },
                ].map((f) => (
                  <button
                    key={f.value}
                    onClick={() => setEventFilter(f.value as any)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${eventFilter === f.value ? 'bg-primary-600 text-white' : 'text-gray-600 hover:bg-gray-50'}`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredEvents.map((event) => (
                <div key={event.id} className="bg-white rounded-2xl border border-gray-200 p-5 hover:shadow-md transition-all">
                  <div className="flex items-start justify-between gap-2 mb-3">
                    <div className="w-10 h-10 rounded-xl bg-primary-50 flex items-center justify-center flex-shrink-0">
                      <Calendar size={18} className="text-primary-600" />
                    </div>
                    <StatusBadge status={event.status} />
                  </div>
                  <h3 className="font-semibold text-gray-900 text-sm mb-2 leading-tight">{event.title}</h3>
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-2 text-xs text-gray-500">
                      <Clock size={12} className="text-gray-400" />
                      <span>{event.date}</span>
                    </div>
                    <div className="flex items-center gap-2 text-xs text-gray-500">
                      <MapPin size={12} className="text-gray-400" />
                      <span>{event.location}</span>
                    </div>
                    <div className="flex items-center gap-2 text-xs text-gray-500">
                      <Tag size={12} className="text-gray-400" />
                      <span>{event.type}</span>
                    </div>
                    {event.registrations && (
                      <div className="flex items-center gap-2 text-xs text-green-600 font-medium">
                        <UserCheck size={12} className="text-green-500" />
                        <span>{event.registrations} inscrits</span>
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ── Achievements Tab ── */}
        {activeTab === 'achievements' && (
          <div>
            <div className="mb-6">
              <h2 className="text-lg font-bold text-gray-900">Palmarès International</h2>
              <p className="text-sm text-gray-500">Résultats des athlètes tunisiens sur la scène internationale</p>
            </div>

            {/* Medal Summary */}
            <div className="grid grid-cols-3 gap-4 mb-6">
              {[
                { type: 'gold', emoji: '🥇', label: 'Médailles d\'Or', count: ACHIEVEMENTS.filter((a) => a.medal === 'gold').length, bg: 'bg-yellow-50', border: 'border-yellow-200', text: 'text-yellow-700' },
                { type: 'silver', emoji: '🥈', label: 'Médailles d\'Argent', count: ACHIEVEMENTS.filter((a) => a.medal === 'silver').length, bg: 'bg-gray-50', border: 'border-gray-200', text: 'text-gray-600' },
                { type: 'bronze', emoji: '🥉', label: 'Médailles de Bronze', count: ACHIEVEMENTS.filter((a) => a.medal === 'bronze').length, bg: 'bg-orange-50', border: 'border-orange-200', text: 'text-orange-700' },
              ].map((m) => (
                <div key={m.type} className={`rounded-2xl border p-5 text-center ${m.bg} ${m.border}`}>
                  <p className="text-3xl mb-1">{m.emoji}</p>
                  <p className={`text-2xl font-black ${m.text}`}>{m.count}</p>
                  <p className={`text-xs font-medium ${m.text} mt-0.5`}>{m.label}</p>
                </div>
              ))}
            </div>

            {/* Achievements List */}
            <div className="bg-white rounded-2xl border border-gray-200 overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead>
                    <tr className="bg-gray-50 border-b border-gray-200">
                      <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wider">Athlète</th>
                      <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wider">Événement</th>
                      <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wider">Catégorie</th>
                      <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wider">Médaille</th>
                      <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wider">Club</th>
                      <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wider">Année</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {ACHIEVEMENTS.map((a) => (
                      <tr key={a.id} className="hover:bg-gray-50 transition-colors">
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2">
                            <div className="w-7 h-7 rounded-full bg-primary-100 flex items-center justify-center text-primary-700 text-xs font-bold flex-shrink-0">
                              {a.athlete_name.charAt(0)}
                            </div>
                            <span className="text-sm font-semibold text-gray-900">{a.athlete_name}</span>
                          </div>
                        </td>
                        <td className="px-4 py-3 text-sm text-gray-700">{a.event}</td>
                        <td className="px-4 py-3 text-sm text-gray-600">{a.category}</td>
                        <td className="px-4 py-3"><MedalBadge type={a.medal} /></td>
                        <td className="px-4 py-3 text-sm text-gray-600">{a.club}</td>
                        <td className="px-4 py-3 text-sm text-gray-500">{a.year}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* ── Rankings Tab ── */}
        {activeTab === 'rankings' && (
          <div>
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-6">
              <div>
                <h2 className="text-lg font-bold text-gray-900">Classements Nationaux</h2>
                <p className="text-sm text-gray-500">Classement par points — Saison 2025/2026</p>
              </div>
              <select
                value={rankingCategory}
                onChange={(e) => setRankingCategory(e.target.value)}
                className="px-3 py-2 rounded-lg border border-gray-200 text-sm bg-white focus:ring-2 focus:ring-primary-500"
              >
                {categories.map((c) => (
                  <option key={c} value={c}>{c === 'all' ? 'Toutes catégories' : c}</option>
                ))}
              </select>
            </div>

            <div className="bg-white rounded-2xl border border-gray-200 overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead>
                    <tr className="bg-gray-50 border-b border-gray-200">
                      <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wider w-12">Rang</th>
                      <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wider">Athlète</th>
                      <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wider">Club</th>
                      <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wider">Catégorie</th>
                      <th className="text-right px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wider">Points</th>
                      <th className="text-center px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wider">Médailles</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {filteredRankings.map((r) => (
                      <tr key={r.rank} className={`hover:bg-gray-50 transition-colors ${r.rank <= 3 ? 'bg-yellow-50/30' : ''}`}>
                        <td className="px-4 py-3">
                          <div className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-black ${r.rank === 1 ? 'bg-yellow-400 text-white' : r.rank === 2 ? 'bg-gray-300 text-gray-700' : r.rank === 3 ? 'bg-orange-400 text-white' : 'bg-gray-100 text-gray-600'}`}>
                            {r.rank}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2">
                            <div className="w-7 h-7 rounded-full bg-primary-100 flex items-center justify-center text-primary-700 text-xs font-bold flex-shrink-0">
                              {r.athlete_name.charAt(0)}
                            </div>
                            <span className="text-sm font-semibold text-gray-900">{r.athlete_name}</span>
                          </div>
                        </td>
                        <td className="px-4 py-3 text-sm text-gray-600">{r.club}</td>
                        <td className="px-4 py-3 text-sm text-gray-600">{r.category}</td>
                        <td className="px-4 py-3 text-right">
                          <span className="text-sm font-bold text-primary-700">{r.points.toLocaleString()}</span>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center justify-center gap-2 text-xs">
                            <span className="flex items-center gap-0.5 text-yellow-600 font-bold">🥇 {r.medals.gold}</span>
                            <span className="flex items-center gap-0.5 text-gray-500 font-bold">🥈 {r.medals.silver}</span>
                            <span className="flex items-center gap-0.5 text-orange-600 font-bold">🥉 {r.medals.bronze}</span>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* ── Social Proof Tab ── */}
        {activeTab === 'social' && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Left: Testimonials full + Registration */}
            <div className="lg:col-span-2 space-y-6">
              {/* Testimonials Carousel */}
              <TestimonialsCarousel />

              {/* All Testimonials Grid */}
              <div>
                <h2 className="text-base font-bold text-gray-900 mb-4 flex items-center gap-2">
                  <Star size={16} className="text-yellow-500" /> Tous les Témoignages
                </h2>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {TESTIMONIALS.map((t) => (
                    <div key={t.id} className="bg-white rounded-2xl border border-gray-200 p-5 hover:shadow-md transition-all">
                      <div className="flex items-center gap-3 mb-3">
                        <div className="w-10 h-10 rounded-full bg-primary-100 flex items-center justify-center text-primary-700 font-black text-sm flex-shrink-0">
                          {t.avatar_initial}
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-bold text-gray-900 truncate">{t.athlete_name}</p>
                          <p className="text-xs text-gray-500 truncate">{t.role}</p>
                        </div>
                        <StarRating rating={t.rating} />
                      </div>
                      <p className="text-xs text-gray-600 leading-relaxed italic mb-3">"{t.quote}"</p>
                      <div className="flex items-center gap-1.5 text-xs text-yellow-700 bg-yellow-50 border border-yellow-200 rounded-full px-2.5 py-1 w-fit">
                        <Trophy size={10} /> {t.achievement}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Event Registration Stats */}
              <EventRegistrationStats />
            </div>

            {/* Right: Social Feed + Factsheet */}
            <div className="space-y-6">
              {/* Social Feed */}
              <SocialFeed />

              {/* Factsheet Download */}
              <FactsheetDownload />

              {/* Quick Stats */}
              <div className="bg-white rounded-2xl border border-gray-200 p-5">
                <h3 className="text-sm font-bold text-gray-900 mb-4 flex items-center gap-2">
                  <TrendingUp size={15} className="text-primary-600" /> Chiffres Clés
                </h3>
                <div className="space-y-3">
                  {[
                    { label: 'Médailles olympiques', value: '3', emoji: '🏅' },
                    { label: 'Titres mondiaux', value: '7', emoji: '🌍' },
                    { label: 'Titres africains', value: '24', emoji: '🌍' },
                    { label: 'Années d\'histoire', value: '54', emoji: '📅' },
                    { label: 'Pays partenaires', value: '18', emoji: '🤝' },
                  ].map((item) => (
                    <div key={item.label} className="flex items-center justify-between py-2 border-b border-gray-50 last:border-0">
                      <div className="flex items-center gap-2">
                        <span className="text-base">{item.emoji}</span>
                        <span className="text-xs text-gray-600">{item.label}</span>
                      </div>
                      <span className="text-sm font-black text-gray-900">{item.value}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
