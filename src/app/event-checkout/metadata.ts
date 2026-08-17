import type { Metadata } from 'next';

export const eventCheckoutMetadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000'),
  title: 'Inscription aux Événements — TKD365',
  description: 'Inscrivez vos athlètes aux compétitions de taekwondo. Sélectionnez l\'événement, assignez les athlètes et confirmez votre inscription.',
  alternates: {
    canonical: '/event-checkout',
  },
  openGraph: {
    title: 'Inscription aux Événements',
    description: 'Inscrivez vos athlètes aux compétitions de taekwondo en quelques clics.',
    url: '/event-checkout',
    type: 'website',
    images: [
      {
        url: '/assets/images/app_logo.png',
        width: 1200,
        height: 630,
        alt: 'Inscription aux événements de taekwondo',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Inscription aux Événements',
    description: 'Inscrivez vos athlètes aux compétitions de taekwondo en quelques clics.',
    images: ['/assets/images/app_logo.png'],
  },
};
