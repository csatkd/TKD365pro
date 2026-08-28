import React from 'react';
import type { Metadata, Viewport } from 'next';
import '../styles/tailwind.css';
import ClientProviders from '@/components/ClientProviders';
import ServiceWorkerRegistration from '@/components/ServiceWorkerRegistration';
import GoogleAnalyticsTracker from '@/components/GoogleAnalytics';

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
};

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000'),
  title: 'TKD365 pro — Gestion Fédérale Taekwondo',
  description: 'Plateforme complète de gestion des compétitions, grades et formations de taekwondo pour fédérations, ligues et clubs.',
  manifest: '/manifest.json',
  icons: {
    icon: [{ url: '/favicon.ico', type: 'image/x-icon' }],
    apple: [{ url: '/assets/images/tkd365-pro_logo-1787957381126.jpg' }],
  },
  alternates: {
    canonical: '/',
  },
  openGraph: {
    title: 'TKD365 pro — Gestion Taekwondo',
    description: 'Gérez compétitions, grades et formations. 12 847 athlètes, 847 clubs.',
    url: '/',
    siteName: 'TKD365 pro',
    type: 'website',
    images: [
      {
        url: '/assets/images/tkd365-pro_logo-1787957381126.jpg',
        width: 1200,
        height: 630,
        alt: 'TKD365 pro — Plateforme de gestion fédérale de taekwondo',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'TKD365 pro — Gestion Taekwondo',
    description: 'Gérez compétitions, grades et formations. 12 847 athlètes,847 clubs.',
    images: ['/assets/images/tkd365-pro_logo-1787957381126.jpg'],
  },
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="fr">
      <head>
        {/* Preconnect for LCP optimization */}
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        {/* PWA meta tags */}
        <meta name="application-name" content="TKD365 pro" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-status-bar-style" content="default" />
        <meta name="apple-mobile-web-app-title" content="TKD365 pro" />
        <meta name="mobile-web-app-capable" content="yes" />
        <meta name="theme-color" content="#1e3a5f" />
        <link rel="apple-touch-icon" href="/assets/images/tkd365-pro_logo-1787957381126.jpg" />
        {/* Preload critical logo asset for LCP */}
        <link
          rel="preload"
          href="/assets/images/tkd365-pro_logo-1787957381126.jpg"
          as="image"
          type="image/png"
        />
        <script
          type="application/ld+json"
          id="org-schema"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify({
              '@context': 'https://schema.org',
              '@type': 'Organization',
              name: 'Fédération Nationale de Taekwondo',
              url: process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000',
              logo: `${process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000'}/assets/images/tkd365-pro_logo-1787957381126.jpg`,
              description: 'Plateforme complète de gestion des compétitions, grades et formations de taekwondo',
              sameAs: [],
              contactPoint: {
                '@type': 'ContactPoint',
                contactType: 'Customer Service',
                availableLanguage: ['fr', 'en'],
              },
            }),
          }}
        />
        <script
          type="application/ld+json"
          id="website-schema"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify({
              '@context': 'https://schema.org',
              '@type': 'WebSite',
              url: process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000',
              name: 'TKD365 pro',
              description: 'Plateforme de gestion fédérale de taekwondo',
              potentialAction: {
                '@type': 'SearchAction',
                target: {
                  '@type': 'EntryPoint',
                  urlTemplate: `${process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000'}/search?q={search_term_string}`,
                },
                'query-input': 'required name=search_term_string',
              },
            }),
          }}
        />
        <script
          type="application/ld+json"
          id="event-schema"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify({
              '@context': 'https://schema.org',
              '@type': 'Event',
              name: 'Compétitions de Taekwondo',
              description: 'Compétitions officielles de taekwondo: Kyorugi, Poomsae et formations',
              url: `${process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000'}/competitions`,
              eventStatus: 'https://schema.org/EventScheduled',
              eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
              organizer: {
                '@type': 'Organization',
                name: 'Fédération Nationale de Taekwondo',
                url: process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000',
              },
            }),
          }}
        />
        <script
          type="application/ld+json"
          id="breadcrumb-schema"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify({
              '@context': 'https://schema.org',
              '@type': 'BreadcrumbList',
              itemListElement: [
                {
                  '@type': 'ListItem',
                  position: 1,
                  name: 'Accueil',
                  item: process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000',
                },
                {
                  '@type': 'ListItem',
                  position: 2,
                  name: 'Compétitions',
                  item: `${process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000'}/competitions`,
                },
                {
                  '@type': 'ListItem',
                  position: 3,
                  name: 'Classements',
                  item: `${process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000'}/rankings-leaderboards`,
                },
              ],
            }),
          }}
        />

        <script type="module" async src="https://static.rocket.new/rocket-web.js?_cfg=https%3A%2F%2Ftkdplatfor6426back.builtwithrocket.new&_be=https%3A%2F%2Fappanalytics.rocket.new&_v=0.1.20" />
        <script type="module" defer src="https://static.rocket.new/rocket-shot.js?v=0.0.2" /></head>
      <body suppressHydrationWarning>
        <GoogleAnalyticsTracker />
        <ClientProviders>
          {children}
        </ClientProviders>
        <ServiceWorkerRegistration />
      </body>
    </html>
  );
}