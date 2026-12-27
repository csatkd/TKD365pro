'use client';
import React, { useState, useEffect } from 'react';
import Link from '@/lib/next-compat/link';
import Script from '@/lib/next-compat/script';
import { createClient } from '@/lib/supabase/client';
import { getStandardFooterText } from '@/lib/footerBranding';
import { COUNTRY_PROFILE, formatDateCI, formatNumberCI } from '@/lib/countryProfile';
import { getSiteBaseUrl } from '@/lib/siteUrl';
import MediaImage from '@/components/media/MediaImage';
import { Calendar, MapPin, ChevronRight, Swords, Star, Layers, Trophy, Users, Shield, Archive, BarChart2, FileText, Bell, ArrowRight, Activity, Award } from 'lucide-react';



// ─── Types ────────────────────────────────────────────────────────────────────

interface TkdEvent {
  id: string;
  title: string;
  event_type: string;
  event_status: string;
  event_level: string;
  date_start: string;
  date_end: string | null;
  venue: string | null;
  city: string | null;
}

interface LandingContent {
  id: string;
  section_key: string;
  title: string | null;
  subtitle: string | null;
  body: string | null;
  image_url: string | null;
  image_alt: string | null;
  button_label: string | null;
  button_url: string | null;
  is_active: boolean;
}

interface PlatformStats {
  competitions: number;
  athletes: number;
  clubs: number;
  events: number;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function formatDate(d: string) {
  return formatDateCI(d, { day: '2-digit', month: 'short', year: 'numeric' });
}

const eventTypeConfig: Record<string, { icon: React.ElementType; color: string; bg: string; border: string }> = {
  Kyorugi: { icon: Swords, color: 'text-red-700', bg: 'bg-red-50', border: 'border-red-200' },
  Poomsae: { icon: Star, color: 'text-purple-700', bg: 'bg-purple-50', border: 'border-purple-200' },
  Casse: { icon: Layers, color: 'text-amber-700', bg: 'bg-amber-50', border: 'border-amber-200' },
};

const statusConfig: Record<string, { label: string; color: string }> = {
  'publié': { label: 'Inscriptions ouvertes', color: 'bg-emerald-100 text-emerald-700' },
  'en cours': { label: 'En cours', color: 'bg-blue-100 text-blue-700' },
  'terminé': { label: 'Terminé', color: 'bg-slate-100 text-slate-600' },
  'brouillon': { label: 'Brouillon', color: 'bg-amber-100 text-amber-700' },
};

const levelColors: Record<string, string> = {
  Local: 'bg-slate-100 text-slate-600',
  Régional: 'bg-blue-100 text-blue-700',
  National: 'bg-primary-100 text-primary-700',
  International: 'bg-purple-100 text-purple-700',
};

// ─── Quick Access Cards ───────────────────────────────────────────────────────

const quickLinks = [
  { label: 'Tableau de bord', href: '/home-dashboard', icon: BarChart2, color: 'bg-primary-600', desc: 'Vue d\'ensemble & KPIs' },
  { label: 'Compétitions', href: '/competitions', icon: Trophy, color: 'bg-red-600', desc: 'Gérer les compétitions' },
  { label: 'Archives', href: '/competition-archive', icon: Archive, color: 'bg-slate-700', desc: 'Historique & exports' },
  { label: 'Athlètes', href: '/athletes', icon: Users, color: 'bg-blue-600', desc: 'Base de données athlètes' },
  { label: 'Résultats Live', href: '/live-match-dashboard', icon: Activity, color: 'bg-emerald-600', desc: 'Matchs en temps réel' },
  { label: 'Classements', href: '/rankings-leaderboards', icon: Award, color: 'bg-amber-600', desc: 'Palmarès & classements' },
  { label: 'Rapports', href: '/event-reports', icon: FileText, color: 'bg-purple-600', desc: 'Exports & rapports' },
  { label: 'Notifications', href: '/notification-feed', icon: Bell, color: 'bg-pink-600', desc: 'Fil d\'actualité' },
];

const siteUrl = getSiteBaseUrl();

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function HomePageClient() {
  const supabase = createClient();

  const [events, setEvents] = useState<TkdEvent[]>([]);
  const [heroContent, setHeroContent] = useState<LandingContent | null>(null);
  const [stats, setStats] = useState<PlatformStats>({ competitions: 0, athletes: 0, clubs: 0, events: 0 });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchData = async () => {
      setLoading(true);
      const [evRes, cRes, statsRes] = await Promise.all([
        supabase
          .from('tkd_events')
          .select('id, title, event_type, event_status, event_level, date_start, date_end, venue, city')
          .in('event_status', ['publié', 'en cours'])
          .order('date_start')
          .limit(6),
        supabase
          .from('landing_content')
          .select('*')
          .eq('section_key', 'hero')
          .eq('is_active', true)
          .maybeSingle(),
        Promise.all([
          supabase.from('competitions').select('id', { count: 'exact', head: true }),
          supabase.from('athletes').select('id', { count: 'exact', head: true }),
          supabase.from('clubs').select('id', { count: 'exact', head: true }),
          supabase.from('tkd_events').select('id', { count: 'exact', head: true }),
        ]),
      ]);

      if (evRes.data) setEvents(evRes.data);
      if (cRes.data) setHeroContent(cRes.data);
      const [compCount, athCount, clubCount, evCount] = statsRes;
      setStats({
        competitions: compCount.count ?? 0,
        athletes: athCount.count ?? 0,
        clubs: clubCount.count ?? 0,
        events: evCount.count ?? 0,
      });
      setLoading(false);
    };
    fetchData();
  }, []);

  // Build schema.org structured data for events
  const eventsSchema = events.map((ev) => ({
    '@type': 'SportsEvent',
    name: ev.title,
    startDate: ev.date_start,
    endDate: ev.date_end || ev.date_start,
    location: {
      '@type': 'Place',
      name: ev.venue || ev.city || 'À confirmer',
      address: {
        '@type': 'PostalAddress',
        addressLocality: ev.city || '',
      },
    },
    sport: 'Taekwondo',
    eventStatus: ev.event_status === 'en cours' ? 'https://schema.org/EventScheduled' : 'https://schema.org/EventScheduled',
    organizer: {
      '@type': 'Organization',
      name: COUNTRY_PROFILE.federation.name,
      url: siteUrl,
    },
    url: `${siteUrl}/events-publics`,
  }));

  const organizationSchema = {
    '@context': 'https://schema.org',
    '@type': 'SportsOrganization',
    name: COUNTRY_PROFILE.federation.name,
    url: siteUrl,
    logo: `${siteUrl}/assets/images/tkd365-pro_logo-1787957938428.jpg`,
    description: 'Plateforme officielle de gestion des compétitions, grades et formations de taekwondo pour fédérations, ligues et clubs.',
    sport: 'Taekwondo',
    memberOf: {
      '@type': 'Organization',
      name: 'World Taekwondo Federation',
    },
    numberOfEmployees: {
      '@type': 'QuantitativeValue',
      value: stats.athletes,
    },
    event: eventsSchema,
  };

  const breadcrumbSchema = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Accueil', item: siteUrl },
      { '@type': 'ListItem', position: 2, name: 'Compétitions', item: `${siteUrl}/competitions` },
      { '@type': 'ListItem', position: 3, name: 'Athlètes', item: `${siteUrl}/athletes` },
      { '@type': 'ListItem', position: 4, name: 'Archives', item: `${siteUrl}/competition-archive` },
    ],
  };

  return (
    <>
      <Script
        id="schema-organization"
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(organizationSchema) }}
        strategy="afterInteractive"
      />
      <Script
        id="schema-breadcrumb"
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbSchema) }}
        strategy="afterInteractive"
      />

      <div className="min-h-screen bg-slate-50">
        {/* ── Nav Bar ── */}
        <nav className="sticky top-0 z-50 bg-white/95 backdrop-blur-sm border-b border-slate-200 shadow-sm" aria-label="Navigation principale">
          <div className="max-w-screen-xl mx-auto px-4 lg:px-8 py-3 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <img src="/assets/images/tkd365-pro_logo-1787957938428.jpg" alt="Logo TKD365 pro" className="h-9 w-auto" />
              <span className="font-800 text-navy-800 text-lg hidden sm:block">TKD365 pro</span>
            </div>
            <div className="flex items-center gap-2 sm:gap-4">
              <Link href="/competition-archive" className="text-sm font-600 text-slate-600 hover:text-primary-600 transition-colors hidden sm:block">
                Archives
              </Link>
              <Link href="/events-publics" className="text-sm font-600 text-slate-600 hover:text-primary-600 transition-colors hidden sm:block">
                Événements
              </Link>
              <Link
                href="/sign-up-login-screen"
                className="flex items-center gap-2 px-4 py-2 rounded-xl bg-primary-600 text-white text-sm font-600 hover:bg-primary-700 transition-all min-h-[40px]"
              >
                Connexion
                <ChevronRight size={14} />
              </Link>
            </div>
          </div>
        </nav>

        {/* ── Hero ── */}
        <section className="relative overflow-hidden gradient-navy" aria-label="Présentation de la plateforme">
          {heroContent?.image_url && (
            <div className="absolute inset-0">
              <MediaImage value={heroContent.image_url} alt={heroContent.image_alt || 'Hero TKD365 pro'} className="w-full h-full object-cover opacity-15" showError={false} />
            </div>
          )}
          <div className="absolute inset-0 opacity-10">
            <div className="absolute top-0 left-1/4 w-96 h-96 bg-primary-500 rounded-full blur-3xl" />
            <div className="absolute bottom-0 right-1/4 w-80 h-80 bg-secondary-600 rounded-full blur-3xl" />
          </div>
          <div className="relative max-w-screen-xl mx-auto px-4 lg:px-8 py-16 lg:py-24">
            <div className="max-w-3xl">
              <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-primary-500/20 border border-primary-400/30 text-primary-300 text-xs font-600 mb-5">
                <Trophy size={12} />
                Plateforme Officielle de Gestion
              </div>
              <h1 className="text-4xl lg:text-5xl xl:text-6xl font-800 text-white mb-4 leading-tight">
                {heroContent?.title || COUNTRY_PROFILE.federation.acronym}
                <span className="block text-gradient-orange">{heroContent?.subtitle || 'de Taekwondo'}</span>
              </h1>
              <p className="text-navy-300 text-lg max-w-2xl mb-8">
                {heroContent?.body || 'Gérez compétitions, athlètes, arbitres et résultats depuis une plateforme unifiée. Kyorugi, Poomsae, Casse — tout en un.'}
              </p>
              <div className="flex flex-wrap gap-3">
                <Link
                  href="/sign-up-login-screen"
                  className="flex items-center gap-2 px-6 py-3 rounded-xl bg-primary-600 text-white font-700 hover:bg-primary-700 transition-all shadow-lg min-h-[48px]"
                >
                  Accéder à mon espace
                  <ArrowRight size={16} />
                </Link>
                <Link
                  href="/competition-archive"
                  className="flex items-center gap-2 px-6 py-3 rounded-xl bg-white/10 border border-white/20 text-white font-600 hover:bg-white/20 transition-all min-h-[48px]"
                >
                  <Archive size={16} />
                  Archives des compétitions
                </Link>
              </div>
            </div>
          </div>

          {/* Stats bar */}
          <div className="relative border-t border-white/10">
            <div className="max-w-screen-xl mx-auto px-4 lg:px-8 py-5 grid grid-cols-2 sm:grid-cols-4 gap-4">
              {[
                { label: 'Compétitions', value: stats.competitions, icon: Trophy },
                { label: 'Athlètes', value: stats.athletes, icon: Users },
                { label: 'Clubs', value: stats.clubs, icon: Shield },
                { label: 'Événements', value: stats.events, icon: Calendar },
              ].map(({ label, value, icon: IconComponent }) => (
                <div key={label} className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-white/10 flex items-center justify-center shrink-0">
                    {React.createElement(IconComponent, { size: 18, className: "text-primary-300" })}
                  </div>
                  <div>
                    <div className="text-2xl font-800 text-white">{loading ? '—' : formatNumberCI(value)}</div>
                    <div className="text-xs text-navy-400 font-500">{label}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* ── Quick Access ── */}
        <section className="max-w-screen-xl mx-auto px-4 lg:px-8 py-10" aria-label="Accès rapide">
          <div className="flex items-center justify-between mb-5">
            <h2 className="text-xl font-800 text-navy-800">Accès rapide</h2>
            <Link href="/home-dashboard" className="text-sm font-600 text-primary-600 hover:text-primary-700 flex items-center gap-1">
              Tableau de bord complet <ChevronRight size={14} />
            </Link>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-3">
            {quickLinks.map(({ label, href, icon: QuickLinkIcon, color, desc }) => (
              <Link
                key={href}
                href={href}
                className="group flex flex-col items-center gap-2 p-4 rounded-2xl bg-white border border-slate-200 hover:border-primary-300 hover:shadow-md transition-all text-center"
                aria-label={`${label} — ${desc}`}
              >
                <div className={`w-12 h-12 rounded-xl ${color} flex items-center justify-center mb-4 group-hover:scale-110 transition-transform`}>
                  {React.createElement(QuickLinkIcon, { size: 22, className: "text-white" })}
                </div>
                <span className="text-xs font-700 text-navy-800 leading-tight">{label}</span>
                <span className="text-xs text-slate-500 hidden sm:block leading-tight">{desc}</span>
              </Link>
            ))}
          </div>
        </section>

        {/* ── Upcoming Events ── */}
        <section className="max-w-screen-xl mx-auto px-4 lg:px-8 pb-10" aria-label="Événements à venir">
          <div className="flex items-center justify-between mb-5">
            <h2 className="text-xl font-800 text-navy-800">Événements à venir</h2>
            <Link href="/events-publics" className="text-sm font-600 text-primary-600 hover:text-primary-700 flex items-center gap-1">
              Voir tous <ChevronRight size={14} />
            </Link>
          </div>
          {loading ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {[1, 2, 3].map((i) => (
                <div key={i} className="bg-white rounded-2xl border border-slate-200 p-5 animate-pulse">
                  <div className="h-4 bg-slate-200 rounded w-3/4 mb-3" />
                  <div className="h-3 bg-slate-100 rounded w-1/2 mb-2" />
                  <div className="h-3 bg-slate-100 rounded w-2/3" />
                </div>
              ))}
            </div>
          ) : events.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center">
              <Calendar size={32} className="text-slate-300 mx-auto mb-3" />
              <p className="text-slate-500 text-sm">Aucun événement à venir pour le moment</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {events.map((event) => {
                const typeConf = eventTypeConfig[event.event_type] ?? eventTypeConfig.Kyorugi;
                const TypeIcon = typeConf.icon;
                const statusConf = statusConfig[event.event_status] ?? { label: event.event_status, color: 'bg-slate-100 text-slate-600' };
                const levelColor = levelColors[event.event_level] ?? 'bg-slate-100 text-slate-600';
                return (
                  <article
                    key={event.id}
                    className={`bg-white rounded-2xl border ${typeConf.border} p-5 hover:shadow-md transition-all`}
                    itemScope
                    itemType="https://schema.org/SportsEvent"
                  >
                    <meta itemProp="sport" content="Taekwondo" />
                    <div className="flex items-start justify-between gap-2 mb-3">
                      <div className={`p-2 rounded-xl ${typeConf.bg}`}>
                        <TypeIcon size={16} className={typeConf.color} />
                      </div>
                      <div className="flex items-center gap-1.5 flex-wrap justify-end">
                        <span className={`text-[10px] font-600 px-2 py-0.5 rounded-full ${levelColor}`}>
                          {event.event_level}
                        </span>
                        <span className={`text-[10px] font-600 px-2 py-0.5 rounded-full ${statusConf.color}`}>
                          {statusConf.label}
                        </span>
                      </div>
                    </div>
                    <h3 className="text-sm font-700 text-navy-800 mb-2 leading-snug" itemProp="name">{event.title}</h3>
                    <div className="space-y-1">
                      <div className="flex items-center gap-1.5 text-xs text-slate-500">
                        <Calendar size={11} className="text-primary-400 shrink-0" />
                        <time itemProp="startDate" dateTime={event.date_start}>{formatDate(event.date_start)}</time>
                        {event.date_end && event.date_end !== event.date_start && (
                          <> — <time itemProp="endDate" dateTime={event.date_end}>{formatDate(event.date_end)}</time></>
                        )}
                      </div>
                      {(event.venue || event.city) && (
                        <div className="flex items-center gap-1.5 text-xs text-slate-500" itemProp="location" itemScope itemType="https://schema.org/Place">
                          <MapPin size={11} className="text-red-400 shrink-0" />
                          <span itemProp="name">{[event.venue, event.city].filter(Boolean).join(', ')}</span>
                        </div>
                      )}
                    </div>
                    <div className="mt-3 pt-3 border-t border-slate-100">
                      <Link
                        href="/events-publics"
                        className="text-xs font-600 text-primary-600 hover:text-primary-700 flex items-center gap-1 transition-colors"
                      >
                        Voir les détails <ChevronRight size={11} />
                      </Link>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        {/* ── Feature Highlights ── */}
        <section className="bg-white border-t border-slate-200 py-12" aria-label="Fonctionnalités">
          <div className="max-w-screen-xl mx-auto px-4 lg:px-8">
            <h2 className="text-xl font-800 text-navy-800 mb-8 text-center">Tout ce dont votre fédération a besoin</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
              {[
                { icon: Trophy, title: 'Gestion des compétitions', desc: 'Kyorugi, Poomsae, Casse — brackets, résultats, classements en temps réel.', href: '/competitions', color: 'text-red-500' },
                { icon: Award, title: 'Grades & formations', desc: 'Suivi des passages de grades, certifications et formations officielles.', href: '/grades', color: 'text-yellow-500' },
                { icon: BarChart2, title: 'Tableaux de bord', desc: 'KPIs fédéraux, statistiques clubs, performances athlètes et rapports.', href: '/home-dashboard', color: 'text-primary-500' },
                { icon: Archive, title: 'Archives & exports', desc: "Historique complet des compétitions avec exports CSV et rapports d'audit.", href: '/competition-archive', color: 'text-slate-500' },
              ].map(({ icon: FeatureItemIcon, title, desc, href, color }) => (
                <Link key={href} href={href} className="group p-5 rounded-2xl border border-slate-200 hover:border-primary-300 hover:shadow-md transition-all">
                  {React.createElement(FeatureItemIcon, { size: 28, className: `${color} mb-3 group-hover:scale-110 transition-transform` })}
                  <h3 className="text-sm font-700 text-navy-800 mb-1.5">{title}</h3>
                  <p className="text-xs text-slate-500 leading-relaxed">{desc}</p>
                </Link>
              ))}
            </div>
          </div>
        </section>

        {/* ── Footer ── */}
        <footer className="bg-navy-900 text-navy-400 py-8" role="contentinfo">
          <div className="max-w-screen-xl mx-auto px-4 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <img src="/assets/images/tkd365-pro_logo-1787957938428.jpg" alt="TKD365 pro logo" className="h-7 w-auto opacity-70" />
              <span className="text-sm font-500">{getStandardFooterText()}</span>
            </div>
            <nav aria-label="Liens de pied de page" className="flex items-center gap-4 text-xs">
              <Link href="/events-publics" className="hover:text-white transition-colors">Événements</Link>
              <Link href="/competition-archive" className="hover:text-white transition-colors">Archives</Link>
              <Link href="/clubs-directory" className="hover:text-white transition-colors">Clubs</Link>
              <Link href="/sign-up-login-screen" className="hover:text-white transition-colors">Connexion</Link>
            </nav>
          </div>
        </footer>
      </div>
    </>
  );
}
