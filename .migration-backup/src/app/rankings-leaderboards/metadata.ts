import type { Metadata } from 'next';

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000'),
  title: 'Classements et Leaderboards Taekwondo — Athlètes et Clubs',
  description: 'Consultez les classements en direct des athlètes et clubs. Leaderboards par catégorie, poids et niveau de ceinture.',
  alternates: { canonical: '/rankings-leaderboards' },
  openGraph: {
    title: 'Classements Taekwondo — Leaderboards en Direct',
    description: 'Classements des athlètes et clubs. Statistiques de performance et historique complet.',
    url: '/rankings-leaderboards',
    type: 'website',
    images: [{ url: '/assets/images/app_logo.png', width: 1200, height: 630, alt: 'Leaderboards et classements de taekwondo' }],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Classements Taekwondo',
    description: 'Leaderboards en direct des athlètes et clubs.',
    images: ['/assets/images/app_logo.png'],
  },
};