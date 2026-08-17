import type { Metadata } from 'next';

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000'),
  title: 'Profil Athlète Taekwondo — Statistiques et Historique',
  description: 'Consultez les profils détaillés des athlètes: statistiques de compétition, historique des résultats, ceinture, club et performances.',
  alternates: { canonical: '/athlete-profile' },
  openGraph: {
    title: 'Profil Athlète Taekwondo — Statistiques Complètes',
    description: 'Profil détaillé avec statistiques, résultats et historique de compétition.',
    url: '/athlete-profile',
    type: 'profile',
    images: [{ url: '/assets/images/app_logo.png', width: 1200, height: 630, alt: 'Profil athlète taekwondo' }],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Profil Athlète Taekwondo',
    description: 'Statistiques complètes et historique de compétition.',
    images: ['/assets/images/app_logo.png'],
  },
};