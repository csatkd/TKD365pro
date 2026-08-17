import type { Metadata } from 'next';

export const federationLandingMetadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000'),
  title: 'Fédération Nationale de Taekwondo — Rejoignez 12 847 Athlètes',
  description: 'Plateforme officielle de la Fédération Nationale de Taekwondo. Accédez aux compétitions nationales, suivez vos performances et obtenez vos certifications.',
  alternates: {
    canonical: '/federation-landing',
  },
  openGraph: {
    title: 'Fédération Nationale de Taekwondo',
    description: 'Rejoignez 12 847 athlètes. Compétitions, classements et formations.',
    url: '/federation-landing',
    type: 'website',
    images: [
      {
        url: '/assets/images/app_logo.png',
        width: 1200,
        height: 630,
        alt: 'Fédération Nationale de Taekwondo — Plateforme officielle',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Fédération Nationale de Taekwondo',
    description: 'Rejoignez 12 847 athlètes. Compétitions, classements et formations.',
    images: ['/assets/images/app_logo.png'],
  },
};
