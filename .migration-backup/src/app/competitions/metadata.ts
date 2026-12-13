import type { Metadata } from 'next';

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000'),
  title: 'Compétitions de Taekwondo — Calendrier et Inscriptions',
  description: 'Découvrez toutes les compétitions de taekwondo: Kyorugi, Poomsae et formations. Calendrier complet, inscriptions en ligne et résultats en direct.',
  alternates: { canonical: '/competitions' },
  openGraph: {
    title: 'Compétitions Taekwondo — Calendrier Complet',
    description: 'Inscrivez-vous aux compétitions. Kyorugi, Poomsae, formations et plus.',
    url: '/competitions',
    type: 'website',
    images: [{ url: '/assets/images/app_logo.png', width: 1200, height: 630, alt: 'Plateforme de gestion des compétitions de taekwondo' }],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Compétitions Taekwondo',
    description: 'Calendrier complet des compétitions et inscriptions en ligne.',
    images: ['/assets/images/app_logo.png'],
  },
};